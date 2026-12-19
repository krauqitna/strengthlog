import { SCHEMA_VERSION } from '../types'
import type { ImportedWorkout, Workout, WorkoutsExportFile } from '../types'

const APP_TAG = 'StrengthLog'

/**
 * 把内部 Workout 转成剪贴板导入格式（ImportedWorkout）。
 * 与 importWorkout.ts 的解析格式一一对应，保证"导出即可再导入"。
 * 字段含义保持不变：weight/reps/rir 为 null 表示空，动作名用当前快照名。
 */
export function toImportedWorkout(w: Workout): ImportedWorkout {
  return {
    schemaVersion: SCHEMA_VERSION,
    type: 'workout',
    date: w.date,
    startTime: w.startTime,
    ...(w.planName ? { planName: w.planName } : {}),
    ...(w.note ? { note: w.note } : {}),
    exercises: w.exercises.map((ex) => ({
      name: ex.exerciseName,
      sets: ex.sets.map((s) => ({
        weight: s.weight,
        reps: s.reps,
        rir: s.rir,
      })),
    })),
  }
}

/**
 * 生成训练记录导出文件（包含全部记录，含 draft）。
 * 使用独立的 type='workouts'，与完整备份（含动作库/计划）格式区分，互不冲突。
 */
export function buildWorkoutsExport(workouts: Workout[]): WorkoutsExportFile {
  return {
    schemaVersion: SCHEMA_VERSION,
    type: 'workouts',
    exportedAt: new Date().toISOString(),
    app: APP_TAG,
    workouts: workouts.map(toImportedWorkout),
  }
}

/** 生成完整、合法的 JSON 字符串（供剪贴板复制 / 手动复制降级使用） */
export function serializeWorkoutsExport(workouts: Workout[]): string {
  return JSON.stringify(buildWorkoutsExport(workouts), null, 2)
}
