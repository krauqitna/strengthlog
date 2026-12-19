import { SCHEMA_VERSION } from '../types'
import type { Exercise, ImportedWorkout, ImportPreview, Workout } from '../types'
import { createSet, createWorkoutExercise } from './factories'
import { localTime, uid } from './utils'
import {
  isNonEmptyString,
  isNullableNonNegativeNumber,
  isObject,
  isValidDateString,
  isValidTimeString,
} from './validation'

/**
 * 剪贴板导入用的 JSON 格式规范（第一版）：
 *
 * {
 *   "schemaVersion": 1,
 *   "type": "workout",
 *   "date": "2026-12-18",          // 必填，YYYY-MM-DD
 *   "startTime": "10:30",          // 可选，HH:mm
 *   "planName": "上推下拉",         // 可选，仅作标签，不引用/修改计划
 *   "note": "今天状态不错",         // 可选
 *   "exercises": [
 *     {
 *       "name": "哑铃卧推",         // 必填，需与动作库名称匹配（或在预览里手动映射）
 *       "sets": [
 *         { "weight": 20, "reps": 10, "rir": 2 }  // weight/reps 至少填一个，rir 可选
 *       ]
 *     }
 *   ]
 * }
 *
 * 说明：
 * - 导入只新增一条训练记录(status=completed)，不会覆盖任何已有记录、计划或动作库。
 * - 动作名称严格匹配；无法识别时会明确提示，必须由用户在预览中手动选择映射，绝不擅自写入。
 */

export interface ParseImportResult {
  ok: boolean
  error?: string
  preview?: ImportPreview
}

/** 导入模式：新增一条 / 合并到当天记录 / 覆盖当天记录 */
export type ImportMode = 'create' | 'merge' | 'overwrite'

/** 找出与指定日期相同的已有记录，按创建时间升序 */
export function findWorkoutsByDate(workouts: Workout[], date: string): Workout[] {
  return workouts
    .filter((w) => w.date === date)
    .sort((a, b) => a.createdAt - b.createdAt)
}

export interface ResolveImportResult {
  workout: Workout
  action: 'created' | 'merged' | 'overwritten'
  /** 被合并/覆盖的目标记录信息（用于提示用户） */
  target?: { id: string; startTime: string; exerciseCount: number; setCount: number }
}

/**
 * 根据导入模式算出最终要保存的记录。纯函数，不写数据库。
 * - create：始终新建（保持原有行为）
 * - merge：追加到当天最新一条记录的同名动作组；无同日记录则新建
 * - overwrite：用导入内容替换当天最新一条记录，但保留其 id 与 createdAt（统计连续）
 */
export function resolveImportMode(
  incoming: Workout,
  workouts: Workout[],
  mode: ImportMode,
): ResolveImportResult {
  const sameDay = findWorkoutsByDate(workouts, incoming.date)
  const target = sameDay[sameDay.length - 1]

  if (mode === 'create' || !target) {
    return { workout: incoming, action: 'created' }
  }

  const targetInfo = {
    id: target.id,
    startTime: target.startTime,
    exerciseCount: target.exercises.length,
    setCount: target.exercises.reduce((n, ex) => n + ex.sets.length, 0),
  }
  const now = Date.now()

  if (mode === 'overwrite') {
    return {
      workout: {
        ...incoming,
        id: target.id,
        createdAt: target.createdAt,
        updatedAt: now,
      },
      action: 'overwritten',
      target: targetInfo,
    }
  }

  // merge：同名动作追加组，新动作整段加入；组沿用 incoming 已生成的新 id
  const mergedExercises = target.exercises.map((ex) => ({ ...ex, sets: [...ex.sets] }))
  incoming.exercises.forEach((inc) => {
    const existing = mergedExercises.find((e) => e.exerciseName === inc.exerciseName)
    if (existing) {
      existing.sets.push(...inc.sets.map((s) => ({ ...s })))
    } else {
      mergedExercises.push({ ...inc, sets: inc.sets.map((s) => ({ ...s })) })
    }
  })

  return {
    workout: {
      ...target,
      exercises: mergedExercises,
      updatedAt: now,
    },
    action: 'merged',
    target: targetInfo,
  }
}

/** 解析并校验剪贴板 JSON，生成预览（不会写入数据库） */
export function parseImport(text: string, exercises: Exercise[]): ParseImportResult {
  if (!text.trim()) return { ok: false, error: '剪贴板为空' }

  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch (e) {
    return { ok: false, error: `JSON 解析失败：${e instanceof Error ? e.message : String(e)}` }
  }

  if (!isObject(raw)) return { ok: false, error: 'JSON 根节点必须是对象' }
  if (typeof raw.schemaVersion !== 'number' || raw.schemaVersion !== SCHEMA_VERSION) {
    return {
      ok: false,
      error: `schemaVersion 必须为 ${SCHEMA_VERSION}（当前为 ${String(raw.schemaVersion)}）`,
    }
  }
  if (raw.type !== 'workout') {
    return { ok: false, error: 'type 必须为 "workout"（只支持导入单条训练记录）' }
  }
  // 与备份恢复共用同一套日期/时间校验：不仅查格式，还检查真实日历与范围
  if (!isValidDateString(raw.date)) {
    return { ok: false, error: 'date 必须为真实存在的日期（YYYY-MM-DD）' }
  }
  if (raw.startTime !== undefined && !isValidTimeString(raw.startTime)) {
    return { ok: false, error: 'startTime 必须为合法时间（HH:mm，00:00-23:59）' }
  }
  if (!Array.isArray(raw.exercises) || raw.exercises.length === 0) {
    return { ok: false, error: 'exercises 必须是非空数组' }
  }

  const errors: string[] = []
  const warnings: string[] = []
  const matchedExerciseIds: (string | null)[] = []

  raw.exercises.forEach((item, exIndex) => {
    const label = `第 ${exIndex + 1} 个动作`
    if (!isObject(item)) {
      errors.push(`${label}：格式不正确`)
      matchedExerciseIds.push(null)
      return
    }
    if (!isNonEmptyString(item.name)) {
      errors.push(`${label}：缺少有效的 name`)
      matchedExerciseIds.push(null)
    } else {
      const key = item.name.trim().toLowerCase()
      const match = exercises.find((e) => e.name.trim().toLowerCase() === key)
      if (match) {
        matchedExerciseIds.push(match.id)
      } else {
        errors.push(`${label}「${item.name}」：动作库中找不到，请手动映射（不会自动猜测写入）`)
        matchedExerciseIds.push(null)
      }
    }

    if (!Array.isArray(item.sets) || item.sets.length === 0) {
      errors.push(`${label}：sets 必须是非空数组`)
      return
    }
    item.sets.forEach((s, setIndex) => {
      const setLabel = `${label}第 ${setIndex + 1} 组`
      if (!isObject(s)) {
        errors.push(`${setLabel}：格式不正确`)
        return
      }
      if (!isNullableNonNegativeNumber(s.weight) || !isNullableNonNegativeNumber(s.reps)) {
        errors.push(`${setLabel}：weight / reps 必须是非负有限数或 null（不接受 NaN / Infinity）`)
        return
      }
      if (s.weight === null && s.reps === null) {
        errors.push(`${setLabel}：weight 和 reps 不能同时为 null`)
      }
      if (s.rir !== undefined && !isNullableNonNegativeNumber(s.rir)) {
        errors.push(`${setLabel}：rir 必须是非负有限数或 null`)
      }
      if (s.rir === undefined) warnings.push(`${setLabel}：未提供 RIR，将保存为空`)
    })
  })

  return {
    ok: true,
    preview: {
      raw: raw as unknown as ImportedWorkout,
      matchedExerciseIds,
      errors,
      warnings,
    },
  }
}

/**
 * 根据预览（及用户手动映射结果）生成训练记录。
 * 始终是全新 id，不覆盖已有数据；动作名称使用动作库匹配项的当前名称，
 * 若用户选择"按原名新建"则记录原名快照。
 */
export function buildImportWorkout(
  preview: ImportPreview,
  exercises: Exercise[],
  mappedIds: (string | null)[],
): Workout {
  const raw = preview.raw
  const now = Date.now()
  const workoutExercises = raw.exercises.map((ex, i) => {
    const mapped = mappedIds[i] ? exercises.find((e) => e.id === mappedIds[i]) : null
    const name = mapped?.name ?? ex.name.trim()
    const we = createWorkoutExercise(name, mapped?.id ?? '')
    we.sets = ex.sets.map((s) =>
      createSet({
        weight: s.weight ?? null,
        reps: s.reps ?? null,
        rir: s.rir ?? null,
      }),
    )
    return we
  })

  return {
    id: uid(),
    date: raw.date,
    startTime: raw.startTime ?? localTime(),
    planId: null,
    planName: raw.planName ?? null,
    exercises: workoutExercises,
    status: 'completed',
    note: raw.note ?? '',
    createdAt: now,
    updatedAt: now,
  }
}
