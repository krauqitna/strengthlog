import { db } from '../db/database'
import { buildBackupPayload, validateBackup } from './backup'
import { mergeSnapshots, type SyncSnapshot, type Tombstone, type TombstoneKind } from './syncMerge'
import type { BackupFile } from '../types'

// ============================================================
// 多设备同步客户端
//
// 数据中心是用户电脑上的同步服务；手机/电脑浏览器各自保留一份
// IndexedDB 作为离线缓存。联网时把本地快照与服务器快照合并。
//
// 所有配置与墓碑存在 localStorage（按 origin 隔离），不进数据库，
// 因此不会影响备份文件格式，也不会被恢复/覆盖操作意外清掉。
// ============================================================

export interface SyncConfig {
  url: string
  token: string
  autoSync: boolean
  intervalSec: number
}

const CONFIG_KEY = 'strengthlog.sync.config'
const TOMB_KEY = 'strengthlog.sync.tombstones'
const REV_KEY = 'strengthlog.sync.revision'
const DEFAULT_CONFIG: SyncConfig = { url: '', token: '', autoSync: true, intervalSec: 60 }

function storageGet(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // 隐私模式等场景下 localStorage 不可用，忽略即可
  }
}

export function loadSyncConfig(): SyncConfig {
  try {
    const parsed = JSON.parse(storageGet(CONFIG_KEY) ?? 'null') as Partial<SyncConfig> | null
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_CONFIG }
    return {
      url: typeof parsed.url === 'string' ? parsed.url : '',
      token: typeof parsed.token === 'string' ? parsed.token : '',
      autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
      intervalSec:
        Number.isFinite(parsed.intervalSec) && (parsed.intervalSec ?? 0) >= 10
          ? (parsed.intervalSec as number)
          : 60,
    }
  } catch {
    return { ...DEFAULT_CONFIG }
  }
}

export function saveSyncConfig(config: SyncConfig): void {
  storageSet(CONFIG_KEY, JSON.stringify(config))
}

export function loadTombstones(): Tombstone[] {
  try {
    const parsed = JSON.parse(storageGet(TOMB_KEY) ?? '[]') as Tombstone[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function saveTombstones(list: Tombstone[]): void {
  // 个人使用场景下墓碑不会太多；限制上限避免 localStorage 无限增长
  const trimmed = list.slice(-2000)
  storageSet(TOMB_KEY, JSON.stringify(trimmed))
}

/** 记录一次删除，供后续同步传播到其他设备 */
export function addTombstone(kind: TombstoneKind, id: string): void {
  const list = loadTombstones().filter((t) => !(t.kind === kind && t.id === id))
  list.push({ kind, id, at: Date.now() })
  saveTombstones(list)
}

export function loadRevision(): number {
  const raw = storageGet(REV_KEY)
  const value = Number(raw)
  return Number.isFinite(value) && value >= 0 ? value : 0
}

function saveRevision(revision: number): void {
  storageSet(REV_KEY, String(revision))
}

export type SyncMode = 'merge' | 'push' | 'pull'

export interface SyncResult {
  ok: boolean
  error?: string
  revision?: number
  counts?: { exercises: number; plans: number; workouts: number }
}

interface ApiError extends Error {
  status?: number
  snapshot?: SyncSnapshot
}

async function apiFetch<T>(config: SyncConfig, endpoint: string, init?: RequestInit): Promise<T> {
  const base = config.url.replace(/\/+$/, '')
  const response = await fetch(`${base}${endpoint}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${config.token}`,
      ...(init?.headers ?? {}),
    },
  })
  const text = await response.text()
  let json: Record<string, unknown> = {}
  try {
    json = text ? (JSON.parse(text) as Record<string, unknown>) : {}
  } catch {
    throw new Error('服务器返回的内容不是合法 JSON')
  }
  if (!response.ok) {
    const error = new Error(
      typeof json.error === 'string' ? json.error : `服务器错误（HTTP ${response.status}）`,
    ) as ApiError
    error.status = response.status
    error.snapshot = json.snapshot as SyncSnapshot | undefined
    throw error
  }
  return json as T
}

async function applySnapshot(snapshot: SyncSnapshot): Promise<void> {
  const check = validateBackup(snapshot.data)
  if (!check.ok || !check.data) {
    throw new Error(`服务器数据校验失败：${check.error ?? '未知原因'}`)
  }
  const data = check.data
  await db.transaction('rw', db.exercises, db.plans, db.workouts, async () => {
    await Promise.all([db.exercises.clear(), db.plans.clear(), db.workouts.clear()])
    await db.exercises.bulkAdd(data.exercises)
    await db.plans.bulkAdd(data.plans)
    await db.workouts.bulkAdd(data.workouts)
  })
  saveTombstones(snapshot.tombstones)
  saveRevision(snapshot.revision)
}

function countsOf(data: BackupFile): SyncResult['counts'] {
  return {
    exercises: data.exercises.length,
    plans: data.plans.length,
    workouts: data.workouts.length,
  }
}

/** 测试服务器连通性与令牌 */
export async function testConnection(config: SyncConfig): Promise<SyncResult> {
  if (!config.url.trim()) return { ok: false, error: '请先填写服务器地址' }
  if (!config.token.trim()) return { ok: false, error: '请先填写访问令牌' }
  try {
    const health = await apiFetch<{ ok: boolean; revision: number }>(config, '/api/health', {
      method: 'GET',
    })
    return {
      ok: health.ok === true,
      error: health.ok === true ? undefined : '服务器返回异常',
      revision: health.revision,
    }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/**
 * 执行一次同步。
 * - merge：默认，本地与服务器双向合并
 * - push：用本机数据覆盖服务器（首次把电脑现有数据设为数据中心）
 * - pull：用服务器数据覆盖本机（新设备首次加入）
 */
export async function syncNow(mode: SyncMode = 'merge'): Promise<SyncResult> {
  const config = loadSyncConfig()
  if (!config.url.trim()) return { ok: false, error: '请先填写服务器地址' }
  if (!config.token.trim()) return { ok: false, error: '请先填写访问令牌' }

  try {
    if (mode === 'pull') {
      const snapshot = await apiFetch<SyncSnapshot>(config, '/api/snapshot', { method: 'GET' })
      await applySnapshot(snapshot)
      return { ok: true, revision: snapshot.revision, counts: countsOf(snapshot.data) }
    }

    const local = await buildBackupPayload()
    const localTombstones = loadTombstones()

    if (mode === 'push') {
      const snapshot = await apiFetch<SyncSnapshot>(config, '/api/replace', {
        method: 'POST',
        body: JSON.stringify({ data: local, tombstones: localTombstones }),
      })
      await applySnapshot(snapshot)
      return { ok: true, revision: snapshot.revision, counts: countsOf(snapshot.data) }
    }

    const baseRevision = loadRevision()
    let snapshot: SyncSnapshot
    try {
      snapshot = await apiFetch<SyncSnapshot>(config, '/api/sync', {
        method: 'POST',
        body: JSON.stringify({ data: local, tombstones: localTombstones, baseRevision }),
      })
    } catch (error) {
      const apiError = error as ApiError
      if (apiError.status !== 409 || !apiError.snapshot) throw error
      // 服务器在离线期间被其他设备更新过：先在本地合并，再重试一次
      const remote = apiError.snapshot
      const merged = mergeSnapshots(local, remote.data, localTombstones, remote.tombstones)
      snapshot = await apiFetch<SyncSnapshot>(config, '/api/sync', {
        method: 'POST',
        body: JSON.stringify({
          data: merged.data,
          tombstones: merged.tombstones,
          baseRevision: remote.revision,
        }),
      })
    }

    await applySnapshot(snapshot)
    return { ok: true, revision: snapshot.revision, counts: countsOf(snapshot.data) }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}
