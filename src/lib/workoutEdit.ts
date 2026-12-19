import type { Workout, WorkoutExercise, WorkoutSet } from '../types'
import { isNullableNonNegativeNumber, isValidDateString, isValidTimeString } from './validation'

/**
 * 训练编辑相关的纯函数。所有操作返回新对象，不修改入参，
 * 以保证"取消编辑不影响原记录"的语义。
 */

/** 保存前校验：返回错误说明数组，空数组表示可保存 */
export function validateWorkoutForSave(w: Workout): string[] {
  const errors: string[] = []
  if (!isValidDateString(w.date)) errors.push('日期必须是真实存在的日期（YYYY-MM-DD）')
  if (!isValidTimeString(w.startTime)) errors.push('开始时间必须在 00:00-23:59 之间')
  w.exercises.forEach((ex, i) => {
    if (!ex.exerciseName.trim()) errors.push(`第 ${i + 1} 个动作缺少名称`)
    ex.sets.forEach((s, j) => {
      if (!isNullableNonNegativeNumber(s.weight)) {
        errors.push(`「${ex.exerciseName}」第 ${j + 1} 组的重量必须是非负数或空`)
      }
      if (!isNullableNonNegativeNumber(s.reps)) {
        errors.push(`「${ex.exerciseName}」第 ${j + 1} 组的次数必须是非负数或空`)
      }
      if (!isNullableNonNegativeNumber(s.rir)) {
        errors.push(`「${ex.exerciseName}」第 ${j + 1} 组的 RIR 必须是非负数或空`)
      }
    })
  })
  return errors
}

/** 上移/下移动作，返回新数组；越界时原样返回 */
export function moveExercise(list: WorkoutExercise[], index: number, direction: -1 | 1): WorkoutExercise[] {
  const target = index + direction
  if (index < 0 || target < 0 || target >= list.length) return list
  const next = [...list]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  return next
}

/** 删除动作（真正移除，而非清空组） */
export function removeExerciseAt(list: WorkoutExercise[], index: number): WorkoutExercise[] {
  if (index < 0 || index >= list.length) return list
  return list.filter((_, i) => i !== index)
}

/** 修改某动作的名称与关联 id（编辑记录内改用动作库其他动作） */
export function renameExerciseInWorkout(
  w: Workout,
  index: number,
  name: string,
  exerciseId: string,
): Workout {
  if (index < 0 || index >= w.exercises.length) return w
  return {
    ...w,
    exercises: w.exercises.map((ex, i) =>
      i === index ? { ...ex, exerciseName: name, exerciseId } : ex,
    ),
  }
}

/** 更新某组数据 */
export function updateSet(
  w: Workout,
  exIndex: number,
  setIndex: number,
  patch: Partial<WorkoutSet>,
): Workout {
  return {
    ...w,
    exercises: w.exercises.map((ex, i) =>
      i === exIndex
        ? { ...ex, sets: ex.sets.map((s, j) => (j === setIndex ? { ...s, ...patch } : s)) }
        : ex,
    ),
  }
}

/** 删除某组 */
export function deleteSetAt(w: Workout, exIndex: number, setIndex: number): Workout {
  return {
    ...w,
    exercises: w.exercises.map((ex, i) =>
      i === exIndex ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIndex) } : ex,
    ),
  }
}
