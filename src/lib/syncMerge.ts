import type { BackupFile } from '../types'

// ============================================================
// 同步合并逻辑（纯函数，可在 Node 下单测）
//
// 规则：
// - 按 id 合并同类记录；时间戳大的胜出（最后写入优先）
// - 时间戳取 updatedAt，缺失时回退 createdAt
// - 删除用墓碑记录：墓碑时间晚于记录时间戳时，该记录被删除
// - 平局时远端胜出，保证两端最终收敛到同一结果
// ============================================================

export type TombstoneKind = 'exercise' | 'plan' | 'workout'

export interface Tombstone {
  kind: TombstoneKind
  id: string
  at: number
}

export interface SyncSnapshot {
  revision: number
  updatedAt: string
  data: BackupFile
  tombstones: Tombstone[]
}

export interface MergeResult {
  data: BackupFile
  tombstones: Tombstone[]
}

type Stamped = { updatedAt?: number; createdAt?: number }

function stampOf(record: Stamped): number {
  return record.updatedAt ?? record.createdAt ?? 0
}

/** 合并多个墓碑列表，同一 (kind,id) 保留最新时间 */
export function mergeTombstones(...lists: Tombstone[][]): Tombstone[] {
  const map = new Map<string, Tombstone>()
  for (const list of lists) {
    for (const item of list) {
      if (!item || typeof item.id !== 'string' || typeof item.at !== 'number') continue
      const key = `${item.kind}:${item.id}`
      const prev = map.get(key)
      if (!prev || item.at > prev.at) map.set(key, { ...item })
    }
  }
  return [...map.values()]
}

function mergeById<T extends { id: string } & Stamped>(
  local: T[],
  remote: T[],
  deleted: Map<string, number>,
): T[] {
  const map = new Map<string, T>()
  for (const item of local) map.set(item.id, item)
  for (const item of remote) {
    const prev = map.get(item.id)
    if (!prev || stampOf(item) >= stampOf(prev)) map.set(item.id, item)
  }
  for (const [id, at] of deleted) {
    const item = map.get(id)
    if (item && at > stampOf(item)) map.delete(id)
  }
  return [...map.values()]
}

function deletedFor(tombstones: Tombstone[], kind: TombstoneKind): Map<string, number> {
  const map = new Map<string, number>()
  for (const t of tombstones) {
    if (t.kind !== kind) continue
    const prev = map.get(t.id)
    if (prev === undefined || t.at > prev) map.set(t.id, t.at)
  }
  return map
}

/**
 * 把本地快照与服务器快照合并成一份收敛结果。
 * 不修改任何入参，不写数据库。
 */
export function mergeSnapshots(
  local: BackupFile,
  remote: BackupFile,
  localTombstones: Tombstone[],
  remoteTombstones: Tombstone[],
): MergeResult {
  const tombstones = mergeTombstones(localTombstones, remoteTombstones)
  return {
    tombstones,
    data: {
      schemaVersion: Math.max(local.schemaVersion, remote.schemaVersion),
      exportedAt: new Date().toISOString(),
      app: remote.app || local.app,
      exercises: mergeById(local.exercises, remote.exercises, deletedFor(tombstones, 'exercise')),
      plans: mergeById(local.plans, remote.plans, deletedFor(tombstones, 'plan')),
      workouts: mergeById(local.workouts, remote.workouts, deletedFor(tombstones, 'workout')),
    },
  }
}
