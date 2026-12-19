import type { Exercise, Workout, WorkoutPlan } from '../types'

/**
 * 动作改名同步：按稳定的 exerciseId 关联，把训练记录快照与计划中的动作名同步为新名称。
 *
 * 设计要点：
 * - 只改名称字符串，绝不触碰重量/次数/RIR/组数/日期等任何训练数据。
 * - 历史记录快照存有 exerciseId，用它匹配而非字符串比较，因此改名前后的统计归属一致。
 * - 历史遗留数据中 exerciseId 为空的记录无法可靠关联，保持不变（不猜测、不误改）。
 * - 返回全新的对象数组，不修改入参（便于测试与取消编辑语义）。
 */
export function renameExerciseInData(
  exercises: Exercise[],
  plans: WorkoutPlan[],
  workouts: Workout[],
  exerciseId: string,
  newName: string,
): { exercises: Exercise[]; plans: WorkoutPlan[]; workouts: Workout[] } {
  const clean = newName.trim()
  if (!clean || !exerciseId) {
    return { exercises, plans, workouts }
  }

  const renamedExercises = exercises.map((e) =>
    e.id === exerciseId ? { ...e, name: clean } : e,
  )

  const renamedWorkouts = workouts.map((w) => {
    let touched = false
    const nextExercises = w.exercises.map((ex) => {
      if (ex.exerciseId === exerciseId && ex.exerciseName !== clean) {
        touched = true
        return { ...ex, exerciseName: clean }
      }
      return ex
    })
    return touched ? { ...w, exercises: nextExercises } : w
  })

  // 计划只存 exerciseId，不存名称快照，无需改动；保持原样返回。
  return { exercises: renamedExercises, plans, workouts: renamedWorkouts }
}

/**
 * 统计改名会受到影响的历史记录条数（用于编辑动作时的提示）。
 */
export function countWorkoutsReferencing(workouts: Workout[], exerciseId: string): number {
  return workouts.filter((w) => w.exercises.some((ex) => ex.exerciseId === exerciseId)).length
}
