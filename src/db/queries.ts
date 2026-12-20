import { db } from './database'
import type { Exercise, Workout, WorkoutPlan, WorkoutSet } from '../types'
import { isCompletedSet, isCompletedWorkout } from '../lib/workoutRules'
import { renameExerciseInData } from '../lib/exerciseMutations'
import { addTombstone } from '../lib/sync'

// ============ 动作库 ============

export async function getAllExercises(): Promise<Exercise[]> {
  return db.exercises.orderBy('name').toArray()
}

export async function putExercise(exercise: Exercise): Promise<void> {
  await db.exercises.put({ ...exercise, updatedAt: Date.now() })
}

export async function removeExercise(id: string): Promise<void> {
  await db.exercises.delete(id)
  addTombstone('exercise', id)
}

/** 收藏 / 取消收藏 */
export async function toggleFavorite(id: string, favorite: boolean): Promise<void> {
  await db.exercises.update(id, { isFavorite: favorite, updatedAt: Date.now() })
}

/**
 * 保存动作信息（名称、部位、别名）。名称变化时，在同一个事务里同步所有历史记录
 * 与计划里引用该 id 的名称快照——只改名称字符串，训练数据原样保留。
 */
export async function saveExerciseWithSync(
  exercise: Exercise,
  oldName: string,
): Promise<{ renamedWorkouts: number }> {
  const nameChanged = oldName.trim() !== exercise.name.trim()
  await db.transaction('rw', db.exercises, db.plans, db.workouts, async () => {
    await db.exercises.put({ ...exercise, updatedAt: Date.now() })
    if (!nameChanged) return
    const [plans, workouts] = await Promise.all([
      db.plans.toArray(),
      db.workouts.toArray(),
    ])
    const synced = renameExerciseInData(
      [exercise],
      plans,
      workouts,
      exercise.id,
      exercise.name,
    )
    await Promise.all(
      synced.workouts.map((w) =>
        db.workouts.update(w.id, { exercises: w.exercises, updatedAt: Date.now() }),
      ),
    )
  })
  const workouts = await db.workouts.toArray()
  const renamedWorkouts = nameChanged
    ? workouts.filter((w) => w.exercises.some((ex) => ex.exerciseId === exercise.id)).length
    : 0
  return { renamedWorkouts }
}

// ============ 训练计划 ============

export async function getAllPlans(): Promise<WorkoutPlan[]> {
  return db.plans.orderBy('updatedAt').reverse().toArray()
}

export async function putPlan(plan: WorkoutPlan): Promise<void> {
  await db.plans.put({ ...plan, updatedAt: Date.now() })
}

export async function removePlan(id: string): Promise<void> {
  await db.plans.delete(id)
  addTombstone('plan', id)
}

// ============ 训练记录 ============

export async function getAllWorkouts(): Promise<Workout[]> {
  // date 是 YYYY-MM-DD 字符串，字典序即时间序；reverse 得到最新在前
  return db.workouts.orderBy('date').reverse().toArray()
}

export async function putWorkout(workout: Workout): Promise<void> {
  await db.workouts.put({ ...workout, updatedAt: Date.now() })
}

export async function removeWorkout(id: string): Promise<void> {
  await db.workouts.delete(id)
  addTombstone('workout', id)
}

// ============ 派生查询（从历史记录动态计算） ============
// 统一口径：只统计 completed 训练，且只计有效完成组（重量+次数均合法填写）。

export interface UsageStat {
  name: string
  exerciseId: string
  /** 出现的训练次数（同一训练里重复动作只算一次） */
  sessions: number
  /** 累计完成组数（同一训练里重复动作的组会合并） */
  sets: number
  /** 最近一次出现的日期 */
  lastDate: string
}

/**
 * 按动作统计历史使用情况，用于"常用动作"和"最近使用"。
 * 统计基于实际训练记录（快照名称），不依赖动作库，因此动作库变化也不影响统计。
 */
export function computeExerciseUsage(workouts: Workout[]): UsageStat[] {
  const map = new Map<string, UsageStat>()
  const sorted = [...workouts]
    .filter(isCompletedWorkout)
    .sort((a, b) => (a.date < b.date ? 1 : -1))

  for (const w of sorted) {
    // 同一训练中可能出现多个同名动作：session 只加一次，组数全部合并
    const countedThisWorkout = new Set<string>()
    for (const ex of w.exercises) {
      const completedSets = ex.sets.filter(isCompletedSet)
      if (completedSets.length === 0) continue
      const key = ex.exerciseName
      const stat = map.get(key) ?? {
        name: key,
        exerciseId: ex.exerciseId,
        sessions: 0,
        sets: 0,
        lastDate: w.date,
      }
      if (!countedThisWorkout.has(key)) {
        stat.sessions += 1
        countedThisWorkout.add(key)
      }
      stat.sets += completedSets.length
      map.set(key, stat)
    }
  }
  return [...map.values()].sort((a, b) => b.sets - a.sets)
}

/**
 * 一次性查多个动作"上一次训练时的组数据"，用于训练页自动带出上次成绩。
 * 只从 completed 训练中获取；draft 正在录入的内容不会成为"上次成绩"。
 * 返回 Map<动作名, 上次完成的组>。
 */
export function getLastSetsMap(
  workouts: Workout[],
  names: string[],
): Map<string, WorkoutSet[]> {
  const result = new Map<string, WorkoutSet[]>()
  const wanted = new Set(names)
  const sorted = [...workouts]
    .filter(isCompletedWorkout)
    .sort((a, b) => {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1
      return a.startTime < b.startTime ? 1 : -1
    })

  for (const w of sorted) {
    // 每次训练内先收集，避免 find() 只取第一个同名动作；找到后不再看更早的训练
    const collected = new Map<string, WorkoutSet[]>()
    for (const ex of w.exercises) {
      if (!wanted.has(ex.exerciseName) || result.has(ex.exerciseName)) continue
      const filled = ex.sets.filter(isCompletedSet)
      if (filled.length === 0) continue
      collected.set(ex.exerciseName, [
        ...(collected.get(ex.exerciseName) ?? []),
        ...filled.map((s) => ({ ...s, id: `${s.id}-copy-${Math.random()}` })),
      ])
    }
    for (const [name, sets] of collected) result.set(name, sets)
  }
  return result
}
