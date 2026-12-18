import type { Workout, WorkoutSet } from '../types'
import { isFiniteNumber, isNonNegativeNumber } from './validation'

/**
 * 统一的训练数据统计口径。
 *
 * 一个"组"有三个层次，务必区分：
 * 1. 空组：重量和次数都没填 → 不参与任何统计，但原始数据保留。
 * 2. 有录入但未完成的组（hasSetData）：只填了重量或只填了次数 →
 *    界面上算"用户正在录入"，不参与训练量、完成组数、趋势等任何统计。
 * 3. 有效完成组（isCompletedSet）：重量和次数都已填写且均为合法非负数 →
 *    统计训练量和完成组数的唯一依据。
 *
 * 徒手/辅助动作不在此处改写成 0kg：如果重量确实填写了 0，那是一个有效完成组；
 * 如果用户没有填重量，则保持未统计，绝不猜测补零。
 */

/** 是否有录入内容（仅用于界面展示/保留数据判断，不能用于统计） */
export function hasSetData(set: WorkoutSet): boolean {
  return isFiniteNumber(set.weight) || isFiniteNumber(set.reps)
}

/** 是否为有效完成组：重量与次数均已填写且均为合法数值 */
export function isCompletedSet(
  set: WorkoutSet,
): set is WorkoutSet & { weight: number; reps: number } {
  return isNonNegativeNumber(set.weight) && isNonNegativeNumber(set.reps)
}

/**
 * 只有已完成的训练参与历史统计。
 * draft 是实时暂存状态，允许查看和继续编辑，但绝不能污染统计口径。
 */
export function isCompletedWorkout(workout: Workout): boolean {
  return workout.status === 'completed'
}
