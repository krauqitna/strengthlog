import type { Workout } from '../types'
import {
  isCompletedSet,
  isCompletedWorkout,
} from './workoutRules'

// hasSetData 原先从本模块导出，保留再导出以兼容现有页面调用
export { hasSetData, isCompletedSet, isCompletedWorkout } from './workoutRules'

/** 单次训练训练量 = Σ(重量 × 次数)，只计有效完成组 */
export function workoutVolume(workout: Workout): number {
  return workout.exercises.reduce(
    (total, ex) =>
      total +
      ex.sets.reduce(
        (sub, s) => sub + (isCompletedSet(s) ? s.weight * s.reps : 0),
        0,
      ),
    0,
  )
}

/** 单次训练的完成组数，只计有效完成组 */
export function workoutSets(workout: Workout): number {
  return workout.exercises.reduce(
    (total, ex) => total + ex.sets.filter(isCompletedSet).length,
    0,
  )
}

export interface WeeklyPoint {
  weekStart: string
  count: number
}

/** 按 ISO 周（周一为起点）统计训练次数，返回最近 weeks 周 */
export function weeklyFrequency(workouts: Workout[], weeks = 8): WeeklyPoint[] {
  const counts = new Map<string, number>()
  const today = new Date()
  today.setHours(0, 0, 0, 0)

  for (const w of workouts) {
    if (!isCompletedWorkout(w)) continue
    const d = new Date(`${w.date}T00:00:00`)
    if (Number.isNaN(d.getTime())) continue
    const day = (d.getDay() + 6) % 7
    d.setDate(d.getDate() - day)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    counts.set(key, (counts.get(key) ?? 0) + 1)
  }

  const result: WeeklyPoint[] = []
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(today)
    d.setDate(d.getDate() - i * 7)
    const day = (d.getDay() + 6) % 7
    d.setDate(d.getDate() - day)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    result.push({ weekStart: key, count: counts.get(key) ?? 0 })
  }
  return result
}

export interface ExercisePoint {
  date: string
  volume: number
  maxWeight: number
  topSetVolume: number
}

/**
 * 某动作按训练日期聚合的训练量与最大重量。
 * 只统计 completed 训练；同一训练里可能出现多个同名动作，全部合并后再计算，
 * 避免只用 find() 取到第一个而漏算后面的组。
 */
export function exerciseSeries(workouts: Workout[], exerciseName: string): ExercisePoint[] {
  const points: ExercisePoint[] = []
  const sorted = [...workouts]
    .filter(isCompletedWorkout)
    .sort((a, b) => (a.date < b.date ? -1 : 1))

  for (const w of sorted) {
    const matched = w.exercises.filter((e) => e.exerciseName === exerciseName)
    if (matched.length === 0) continue
    const sets = matched.flatMap((e) => e.sets).filter(isCompletedSet)
    if (sets.length === 0) continue
    const volume = sets.reduce((sum, s) => sum + s.weight * s.reps, 0)
    const maxWeight = Math.max(...sets.map((s) => s.weight))
    const topSetVolume = Math.max(...sets.map((s) => s.weight * s.reps))
    points.push({ date: w.date, volume, maxWeight, topSetVolume })
  }
  return points
}

/** 某动作历史最大重量（只统计 completed 训练） */
export function exerciseMaxWeight(workouts: Workout[], exerciseName: string): number {
  let max = 0
  for (const w of workouts) {
    if (!isCompletedWorkout(w)) continue
    for (const ex of w.exercises) {
      if (ex.exerciseName !== exerciseName) continue
      for (const s of ex.sets) {
        if (isCompletedSet(s)) max = Math.max(max, s.weight)
      }
    }
  }
  return max
}

export interface ExerciseTotal {
  name: string
  volume: number
  sets: number
}

/** 各动作累计训练量（降序），只统计 completed 训练 */
export function volumeByExercise(workouts: Workout[]): ExerciseTotal[] {
  const map = new Map<string, ExerciseTotal>()
  for (const w of workouts) {
    if (!isCompletedWorkout(w)) continue
    for (const ex of w.exercises) {
      const entry = map.get(ex.exerciseName) ?? { name: ex.exerciseName, volume: 0, sets: 0 }
      for (const s of ex.sets) {
        if (!isCompletedSet(s)) continue
        entry.volume += s.weight * s.reps
        entry.sets += 1
      }
      map.set(ex.exerciseName, entry)
    }
  }
  return [...map.values()].sort((a, b) => b.volume - a.volume)
}

/** 某动作所有历史组（按日期倒序，只统计 completed 训练），用于动作详情 */
export interface HistoricalSet {
  date: string
  weight: number | null
  reps: number | null
  rir: number | null
}

export function exerciseHistorySets(workouts: Workout[], exerciseName: string): HistoricalSet[] {
  const result: HistoricalSet[] = []
  const sorted = [...workouts]
    .filter(isCompletedWorkout)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
  for (const w of sorted) {
    for (const ex of w.exercises) {
      if (ex.exerciseName !== exerciseName) continue
      for (const s of ex.sets) {
        if (!isCompletedSet(s)) continue
        result.push({ date: w.date, weight: s.weight, reps: s.reps, rir: s.rir })
      }
    }
  }
  return result
}
