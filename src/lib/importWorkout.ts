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
