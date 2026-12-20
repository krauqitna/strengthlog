import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import {
  getAllExercises,
  getAllPlans,
  getAllWorkouts,
  putExercise,
  removeExercise,
  saveExerciseWithSync,
  putPlan,
  removePlan,
  putWorkout,
  removeWorkout,
  toggleFavorite as dbToggleFavorite,
} from '../db/queries'
import type { Exercise, Workout, WorkoutPlan } from '../types'
import { uid } from '../lib/utils'
import {
  loadSyncConfig,
  saveSyncConfig,
  syncNow,
  testConnection,
  type SyncConfig,
  type SyncMode,
  type SyncResult,
} from '../lib/sync'
import { runAutoBackupIfDue } from '../lib/autoBackup'

export interface ToastMessage {
  id: string
  text: string
  kind: 'success' | 'error' | 'info'
}

interface AppContextValue {
  exercises: Exercise[]
  plans: WorkoutPlan[]
  workouts: Workout[]
  loading: boolean
  /** 当前正在进行的训练 ID（存于 localStorage，刷新/重启后仍可继续） */
  activeWorkoutId: string | null
  setActiveWorkoutId: (id: string | null) => void
  saveExercise: (e: Exercise) => Promise<void>
  /** 保存动作信息；改名时同步历史记录快照，返回受影响记录数 */
  saveExerciseSynced: (e: Exercise, oldName: string) => Promise<{ renamedWorkouts: number }>
  deleteExercise: (id: string) => Promise<void>
  toggleFavorite: (id: string, value: boolean) => Promise<void>
  savePlan: (p: WorkoutPlan) => Promise<void>
  deletePlan: (id: string) => Promise<void>
  saveWorkout: (w: Workout) => Promise<void>
  deleteWorkout: (id: string) => Promise<void>
  /** 多设备同步 */
  syncConfig: SyncConfig
  syncStatus: {
    syncing: boolean
    lastAt: number | null
    error: string | null
    revision: number | null
  }
  saveSyncSettings: (config: SyncConfig) => void
  runSync: (mode?: SyncMode) => Promise<SyncResult>
  runConnectionTest: () => Promise<SyncResult>
  toasts: ToastMessage[]
  notify: (text: string, kind?: ToastMessage['kind']) => void
  dismissToast: (id: string) => void
}

const AppContext = createContext<AppContextValue | null>(null)

const ACTIVE_KEY = 'strengthlog.activeWorkoutId'

export function AppProvider({ children }: { children: ReactNode }) {
  const exercises = useLiveQuery(() => getAllExercises(), [], undefined)
  const plans = useLiveQuery(() => getAllPlans(), [], undefined)
  const workouts = useLiveQuery(() => getAllWorkouts(), [], undefined)

  const [activeWorkoutId, setActiveId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(ACTIVE_KEY)
    } catch {
      return null
    }
  })
  const [toasts, setToasts] = useState<ToastMessage[]>([])

  const [syncConfig, setSyncConfig] = useState<SyncConfig>(() => loadSyncConfig())
  const [syncStatus, setSyncStatus] = useState<{
    syncing: boolean
    lastAt: number | null
    error: string | null
    revision: number | null
  }>({ syncing: false, lastAt: null, error: null, revision: null })
  const syncingRef = useRef(false)

  const runSync = useCallback(async (mode: SyncMode = 'merge'): Promise<SyncResult> => {
    if (syncingRef.current) return { ok: false, error: '正在同步中，请稍候' }
    syncingRef.current = true
    setSyncStatus((s) => ({ ...s, syncing: true, error: null }))
    const result = await syncNow(mode)
    setSyncStatus((s) => ({
      syncing: false,
      lastAt: result.ok ? Date.now() : s.lastAt,
      error: result.ok ? null : result.error ?? '同步失败',
      revision: result.ok ? result.revision ?? s.revision : s.revision,
    }))
    syncingRef.current = false
    return result
  }, [])

  const saveSettings = useCallback((config: SyncConfig) => {
    saveSyncConfig(config)
    setSyncConfig(config)
    setSyncStatus((s) => ({ ...s, lastAt: null, error: null, revision: null }))
  }, [])

  const runConnectionTest = useCallback(async (): Promise<SyncResult> => {
    const result = await testConnection(loadSyncConfig())
    setSyncStatus((s) => ({ ...s, error: result.ok ? null : result.error ?? '连接失败' }))
    return result
  }, [])

  // 自动同步：启动时、每隔一段时间、以及网络恢复时各同步一次
  useEffect(() => {
    if (!syncConfig.autoSync || !syncConfig.url.trim() || !syncConfig.token.trim()) return
    void runSync()
    const timer = window.setInterval(
      () => void runSync(),
      Math.max(10, syncConfig.intervalSec) * 1000,
    )
    const onOnline = () => void runSync()
    window.addEventListener('online', onOnline)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('online', onOnline)
    }
  }, [syncConfig, runSync])

  const setActiveWorkoutId = useCallback((id: string | null) => {
    setActiveId(id)
    try {
      if (id) localStorage.setItem(ACTIVE_KEY, id)
      else localStorage.removeItem(ACTIVE_KEY)
    } catch {
      // 隐私模式下 localStorage 可能不可用，忽略即可
    }
  }, [])

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const notify = useCallback(
    (text: string, kind: ToastMessage['kind'] = 'info') => {
      const id = uid()
      setToasts((prev) => [...prev, { id, text, kind }])
      window.setTimeout(() => dismissToast(id), 3200)
    },
    [dismissToast],
  )

  // 如果暂存记录已被删除，清掉失效的引用
  useEffect(() => {
    if (workouts && activeWorkoutId && !workouts.some((w) => w.id === activeWorkoutId)) {
      setActiveWorkoutId(null)
    }
  }, [workouts, activeWorkoutId, setActiveWorkoutId])

  // 启动自动备份：应用打开时检查一次，距上次成功备份 >= 24h 才执行。
  // 完全在应用进程内异步进行，不启动任何后台程序/定时任务；关闭软件后什么都不运行。
  // 等数据加载完成后只触发一次（StrictMode 下用 ref 防重复）；失败不提示打扰，下次启动重试。
  const autoBackupRan = useRef(false)
  useEffect(() => {
    const dataReady = exercises !== undefined && plans !== undefined && workouts !== undefined
    if (!dataReady || autoBackupRan.current) return
    autoBackupRan.current = true
    void runAutoBackupIfDue().then((result) => {
      if (result.ok && result.action === 'created') {
        notify(`已自动备份 ${result.counts?.workouts ?? 0} 条训练记录`, 'success')
      }
      // 失败静默：没有人授权目录时属正常情况，设置页会显示状态
    })
  }, [exercises, plans, workouts, notify])

  const value = useMemo<AppContextValue>(
    () => ({
      exercises: exercises ?? [],
      plans: plans ?? [],
      workouts: workouts ?? [],
      loading: exercises === undefined || plans === undefined || workouts === undefined,
      activeWorkoutId,
      setActiveWorkoutId,
      saveExercise: putExercise,
      saveExerciseSynced: saveExerciseWithSync,
      deleteExercise: removeExercise,
      toggleFavorite: dbToggleFavorite,
      savePlan: putPlan,
      deletePlan: removePlan,
      saveWorkout: putWorkout,
      deleteWorkout: removeWorkout,
      syncConfig,
      syncStatus,
      saveSyncSettings: saveSettings,
      runSync,
      runConnectionTest,
      toasts,
      notify,
      dismissToast,
    }),
    [
      exercises,
      plans,
      workouts,
      activeWorkoutId,
      setActiveWorkoutId,
      syncConfig,
      syncStatus,
      saveSettings,
      runSync,
      runConnectionTest,
      toasts,
      notify,
      dismissToast,
    ],
  )

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}
