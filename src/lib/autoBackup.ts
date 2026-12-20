import { db } from '../db/database'
import { buildBackupPayload, validateBackup } from './backup'

// ============================================================
// 自动备份（浏览器 File System Access API）
//
// 核心原则：只在用户打开 StrengthLog 时由应用进程触发，
// 不启动任何后台程序、定时任务或常驻服务。关闭软件后什么都不运行。
//
// 流程：
//   1. 用户授权一个本地文件夹（目录句柄持久化到 IndexedDB）
//   2. 应用启动时检查上次成功备份时间，距上次 >= 24h 才备份
//   3. 生成完整数据 -> 写临时文件 -> 读回校验 -> 原子重命名为正式文件
//   4. 成功后才更新"上次成功备份时间"；清理只保留最近 30 个
//   5. 任何失败都不改动已有备份、不更新时间戳，下次启动重试
// ============================================================

export const AUTO_BACKUP_INTERVAL_MS = 24 * 60 * 60 * 1000
export const BACKUP_KEEP_COUNT = 30

const LAST_AT_KEY = 'strengthlog.autobackup.lastAt'
const DIR_META_KEY = 'autoBackupDir'
const FILE_PREFIX = 'strengthlog-'
const TMP_SUFFIX = '.tmp'

// ---------- 最小文件系统类型（不依赖完整 DOM lib，便于 mock 测试） ----------

export interface BackupWritable {
  write(data: string): Promise<void>
  close(): Promise<void>
  abort?(): Promise<void>
}

export interface BackupFileHandle {
  name: string
  createWritable(): Promise<BackupWritable>
  getFile(): Promise<{ text(): Promise<string>; size: number; lastModified: number }>
  remove?(): Promise<void>
  move?(newName: string): Promise<void>
}

export interface BackupDirectoryHandle {
  name: string
  getFileHandle(name: string, options?: { create?: boolean }): Promise<BackupFileHandle>
  removeEntry(name: string): Promise<void>
  entries(): AsyncIterable<[string, { kind: string; name: string }]>
  queryPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
  requestPermission?(desc: { mode: 'read' | 'readwrite' }): Promise<PermissionState>
}

// ---------- 纯逻辑函数（易测试） ----------

/** 是否该触发自动备份：无历史 → 立即；否则距上次 >= 间隔 */
export function shouldAutoBackup(lastAt: number | null, now: number, intervalMs = AUTO_BACKUP_INTERVAL_MS): boolean {
  if (lastAt === null || !Number.isFinite(lastAt) || lastAt <= 0) return true
  return now - lastAt >= intervalMs
}

/** 生成带时间戳的备份文件名：strengthlog-YYYYMMDDTHHmmss.json（无冒号，兼容 Windows） */
export function makeBackupFileName(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0')
  const ts =
    `${date.getFullYear()}${p(date.getMonth() + 1)}${p(date.getDate())}` +
    `T${p(date.getHours())}${p(date.getMinutes())}${p(date.getSeconds())}`
  return `${FILE_PREFIX}${ts}.json`
}

/** 识别本应用生成的备份文件名（排除临时文件与其他文件） */
export function isBackupFileName(name: string): boolean {
  return new RegExp(`^${FILE_PREFIX}\\d{8}T\\d{6}\\.json$`).test(name) && !name.endsWith(TMP_SUFFIX)
}

/**
 * 从备份文件名列表中挑出需要清理的旧备份（保留最近 keepCount 个）。
 * 文件名含可排序时间戳，字典序即时间序。
 * 保证：即使 keepCount 异常也不会删除全部——始终至少保留 1 个。
 */
export function selectPruneNames(names: string[], keepCount = BACKUP_KEEP_COUNT): string[] {
  const valid = names.filter(isBackupFileName).sort()
  const keep = Math.max(1, Math.floor(keepCount))
  if (valid.length <= keep) return []
  return valid.slice(0, valid.length - keep)
}

// ---------- 时间戳（localStorage） ----------

export function getLastBackupAt(): number | null {
  try {
    if (typeof window === 'undefined') return null
    const raw = window.localStorage.getItem(LAST_AT_KEY)
    if (!raw) return null
    const n = Number(raw)
    return Number.isFinite(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/** 只有备份成功才调用，写入当前时间 */
export function setLastBackupAt(at: number): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(LAST_AT_KEY, String(at))
  } catch {
    // 忽略
  }
}

// ---------- 目录句柄（IndexedDB meta 表） ----------

export async function loadBackupDirHandle(): Promise<BackupDirectoryHandle | null> {
  const rec = await db.meta.get(DIR_META_KEY)
  return (rec?.value as BackupDirectoryHandle) ?? null
}

export async function saveBackupDirHandle(handle: BackupDirectoryHandle): Promise<void> {
  await db.meta.put({ key: DIR_META_KEY, value: handle })
}

export async function clearBackupDirHandle(): Promise<void> {
  await db.meta.delete(DIR_META_KEY)
}

/** 弹出系统目录选择器，返回用户授权的目录句柄（不在此处持久化） */
export async function pickBackupDirectory(): Promise<BackupDirectoryHandle> {
  const picker = (window as unknown as {
    showDirectoryPicker: () => Promise<BackupDirectoryHandle>
  }).showDirectoryPicker
  if (typeof picker !== 'function') {
    throw new Error('当前浏览器不支持文件夹选择（需要 Edge 或 Chrome）')
  }
  return await picker()
}

/** 检查读写权限是否仍然有效 */
export async function hasWritePermission(handle: BackupDirectoryHandle): Promise<boolean> {
  if (!handle.queryPermission) return true
  try {
    return (await handle.queryPermission({ mode: 'readwrite' })) === 'granted'
  } catch {
    return false
  }
}

/** 重新请求读写权限（需要用户手势触发） */
export async function requestWritePermission(handle: BackupDirectoryHandle): Promise<boolean> {
  if (!handle.requestPermission) return true
  try {
    return (await handle.requestPermission({ mode: 'readwrite' })) === 'granted'
  } catch {
    return false
  }
}

// ---------- 原子写入 ----------

/**
 * 原子写入一个备份文件：
 *   1. 写临时文件（.tmp）
 *   2. 读回临时文件并做完整校验（validateBackup）
 *   3. 校验通过后才原子重命名为正式文件
 *
 * 中途任何失败都只可能留下一个 .tmp 文件，绝不破坏已有备份。
 * 若浏览器不支持 move()，降级为"写正式文件→读回校验→删临时文件"。
 */
export async function writeBackupAtomic(
  dir: BackupDirectoryHandle,
  text: string,
  fileName: string,
): Promise<void> {
  const tmpName = `${fileName}${TMP_SUFFIX}`
  const tmpHandle = await dir.getFileHandle(tmpName, { create: true })
  const writable = await tmpHandle.createWritable()
  try {
    await writable.write(text)
    await writable.close()
  } catch (e) {
    try {
      await writable.abort?.()
    } catch {
      // 忽略
    }
    throw e
  }

  // 读回校验：确认临时文件内容是完整且合法的备份
  const tmpFile = await tmpHandle.getFile()
  const written = await tmpFile.text()
  let parsed: unknown
  try {
    parsed = JSON.parse(written)
  } catch {
    throw new Error('备份写入后校验失败：临时文件不是合法 JSON')
  }
  const check = validateBackup(parsed)
  if (!check.ok) throw new Error(`备份写入后校验失败：${check.error}`)

  if (typeof tmpHandle.move === 'function') {
    await tmpHandle.move(fileName)
    return
  }

  // 降级路径：无 move() 时写正式文件并再次校验，最后删临时文件
  const finalHandle = await dir.getFileHandle(fileName, { create: true })
  const finalWritable = await finalHandle.createWritable()
  await finalWritable.write(written)
  await finalWritable.close()
  const finalFile = await finalHandle.getFile()
  const finalCheck = validateBackup(JSON.parse(await finalFile.text()))
  if (!finalCheck.ok) {
    // 正式文件校验失败，尽力删除它，保留临时文件用于排查
    try {
      await finalHandle.remove?.()
    } catch {
      // 忽略
    }
    throw new Error(`备份写入后校验失败：${finalCheck.error}`)
  }
  await dir.removeEntry(tmpName).catch(() => undefined)
}

// ---------- 列举 / 读取 / 清理 ----------

export interface BackupInfo {
  name: string
  size: number
  lastModified: number
}

/** 列举有效备份：逐文件读取并校验，损坏文件不计入有效备份 */
export async function listBackups(dir: BackupDirectoryHandle): Promise<BackupInfo[]> {
  const result: BackupInfo[] = []
  for await (const [name, entry] of dir.entries()) {
    if (entry.kind !== 'file' || !isBackupFileName(name)) continue
    try {
      const file = await dir.getFileHandle(name).then((h) => h.getFile())
      const text = await file.text()
      const check = validateBackup(JSON.parse(text))
      if (!check.ok) continue
      result.push({ name, size: file.size, lastModified: file.lastModified })
    } catch {
      // 损坏或无法读取的文件跳过，不作为有效备份
    }
  }
  return result.sort((a, b) => a.name.localeCompare(b.name))
}

/** 清理过期备份；清理失败不抛出，返回删掉的名字与错误（不影响备份成功） */
export async function pruneOldBackups(
  dir: BackupDirectoryHandle,
  keepCount = BACKUP_KEEP_COUNT,
): Promise<{ deleted: string[]; error?: string }> {
  try {
    const names: string[] = []
    for await (const [name, entry] of dir.entries()) {
      if (entry.kind === 'file' && isBackupFileName(name)) names.push(name)
    }
    const toDelete = selectPruneNames(names, keepCount)
    const deleted: string[] = []
    for (const name of toDelete) {
      try {
        await dir.removeEntry(name)
        deleted.push(name)
      } catch {
        // 单个删除失败继续，不中断清理
      }
    }
    return { deleted }
  } catch (e) {
    return { deleted: [], error: e instanceof Error ? e.message : String(e) }
  }
}

/** 读取一个备份文件的文本，供恢复流程使用（调用方再校验） */
export async function readBackupFile(dir: BackupDirectoryHandle, name: string): Promise<string> {
  if (!isBackupFileName(name)) throw new Error('无效的备份文件名')
  const handle = await dir.getFileHandle(name)
  return await (await handle.getFile()).text()
}

// ---------- 顶层编排 ----------

export interface BackupRunResult {
  ok: boolean
  action?: 'created' | 'skipped'
  reason?: string
  fileName?: string
  counts?: { exercises: number; plans: number; workouts: number }
  pruned?: string[]
  pruneError?: string
  error?: string
}

/**
 * 执行一次"若到期则备份"。由应用启动时调用（异步，不阻塞界面）。
 * 失败不改动已有备份、不更新时间戳；下次启动会重试。
 */
export async function runAutoBackupIfDue(now = Date.now()): Promise<BackupRunResult> {
  const lastAt = getLastBackupAt()
  if (!shouldAutoBackup(lastAt, now)) {
    return { ok: true, action: 'skipped', reason: '距上次备份不足 24 小时' }
  }

  const dir = await loadBackupDirHandle()
  if (!dir) return { ok: false, reason: '未设置备份文件夹', error: '尚未设置备份文件夹' }

  if (!(await hasWritePermission(dir))) {
    return { ok: false, reason: '需要重新授权', error: '备份文件夹权限已失效，请重新授权' }
  }

  try {
    const payload = await buildBackupPayload()
    const text = JSON.stringify(payload, null, 2)
    const fileName = makeBackupFileName(new Date(now))
    await writeBackupAtomic(dir, text, fileName)

    // 备份成功后才更新时间戳
    setLastBackupAt(now)

    const prune = await pruneOldBackups(dir)
    return {
      ok: true,
      action: 'created',
      fileName,
      counts: {
        exercises: payload.exercises.length,
        plans: payload.plans.length,
        workouts: payload.workouts.length,
      },
      pruned: prune.deleted,
      pruneError: prune.error,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}

/** 手动立即备份（忽略 24h 限制，但仍需已授权目录与权限） */
export async function runManualBackup(now = Date.now()): Promise<BackupRunResult> {
  const dir = await loadBackupDirHandle()
  if (!dir) return { ok: false, error: '尚未设置备份文件夹' }
  if (!(await hasWritePermission(dir))) {
    return { ok: false, error: '备份文件夹权限已失效，请重新授权' }
  }
  try {
    const payload = await buildBackupPayload()
    const text = JSON.stringify(payload, null, 2)
    const fileName = makeBackupFileName(new Date(now))
    await writeBackupAtomic(dir, text, fileName)
    setLastBackupAt(now)
    const prune = await pruneOldBackups(dir)
    return {
      ok: true,
      action: 'created',
      fileName,
      counts: {
        exercises: payload.exercises.length,
        plans: payload.plans.length,
        workouts: payload.workouts.length,
      },
      pruned: prune.deleted,
      pruneError: prune.error,
    }
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) }
  }
}
