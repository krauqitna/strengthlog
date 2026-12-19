import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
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
