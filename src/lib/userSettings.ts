import type { UserSettings } from '../types'

// ============================================================
// 用户设置的备份与恢复
//
// 这些设置存在 localStorage（按 origin 隔离），不在 Dexie 数据库里，
// 因此 buildBackupPayload() 读取数据库时不会自动包含它们。
// 这里集中负责"收集"与"应用"，供完整备份 / 恢复 / 合并共用。
//
// 注意：同步墓碑与版本号属于同步运行时元数据，不纳入备份。
// 恢复后应用会重新与服务器同步并重建这些状态；把它们一起恢复反而
// 可能让已删除记录被误判或同步卡在旧版本。
// ============================================================

const SYNC_CONFIG_KEY = 'strengthlog.sync.config'
const ACTIVE_KEY = 'strengthlog.activeWorkoutId'

function storageGet(key: string): string | null {
  try {
    if (typeof window === 'undefined') return null
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function storageSet(key: string, value: string): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(key, value)
  } catch {
    // 隐私模式等场景下 localStorage 不可用，忽略即可
  }
}

function storageRemove(key: string): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.removeItem(key)
  } catch {
    // 忽略
  }
}

/** 读取当前用户设置，用于写入完整备份 */
export function gatherUserSettings(): UserSettings {
  let sync: UserSettings['sync'] = null
  const raw = storageGet(SYNC_CONFIG_KEY)
  if (raw) {
    try {
      const parsed = JSON.parse(raw) as Partial<NonNullable<UserSettings['sync']>>
      if (parsed && typeof parsed === 'object') {
        sync = {
          url: typeof parsed.url === 'string' ? parsed.url : '',
          token: typeof parsed.token === 'string' ? parsed.token : '',
          autoSync: typeof parsed.autoSync === 'boolean' ? parsed.autoSync : true,
          intervalSec:
            Number.isFinite(parsed.intervalSec) && (parsed.intervalSec ?? 0) >= 10
              ? (parsed.intervalSec as number)
              : 60,
        }
      }
    } catch {
      // 配置损坏时按"未配置"处理，不影响备份其余部分
    }
  }
  return { sync, activeWorkoutId: storageGet(ACTIVE_KEY) }
}

/**
 * 从备份应用用户设置。
 * 只在字段存在时写入，避免把旧备份里缺失的设置误当成"要清空"。
 * 返回是否实际改动了设置（用于提示刷新同步状态）。
 */
export function applyUserSettings(settings: UserSettings | undefined): boolean {
  if (!settings) return false
  let changed = false
  if (settings.sync) {
    storageSet(SYNC_CONFIG_KEY, JSON.stringify(settings.sync))
    changed = true
  }
  if (settings.activeWorkoutId !== undefined) {
    if (settings.activeWorkoutId) storageSet(ACTIVE_KEY, settings.activeWorkoutId)
    else storageRemove(ACTIVE_KEY)
    changed = true
  }
  return changed
}
