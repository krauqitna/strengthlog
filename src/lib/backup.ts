import { db } from '../db/database'
import {
  EXERCISE_KINDS,
  MUSCLE_GROUPS,
  SCHEMA_VERSION,
  WORKOUT_STATUSES,
} from '../types'
import type { BackupFile, Exercise, UserSettings, Workout, WorkoutPlan } from '../types'
import { safeFileName } from './utils'
import { applyUserSettings, gatherUserSettings } from './userSettings'
import {
  isFiniteNumber,
  isNonEmptyString,
  isNonNegativeNumber,
  isNullableNonNegativeNumber,
  isObject,
  isOneOf,
  isPositiveInteger,
  isValidDateString,
  isValidId,
  isValidTimeString,
} from './validation'

const APP_TAG = 'StrengthLog'

export interface ValidationResult {
  ok: boolean
  error?: string
  data?: BackupFile
}

// ============================================================
// 运行时字段校验
//
// 每个校验函数返回 null 表示通过，否则返回精确到对象路径与字段的错误说明。
// 只读取和判断，绝不修正、猜测或丢弃数据。
// ============================================================

function validateExercise(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path}：必须是对象`
  if (!isValidId(value.id)) return `${path}.id：必须是非空字符串`
  if (!isNonEmptyString(value.name)) return `${path}.name：必须是非空字符串`
  if (typeof value.muscleGroup !== 'string') return `${path}.muscleGroup：必须是字符串`
  if (!isOneOf(value.kind, EXERCISE_KINDS)) {
    return `${path}.kind：必须是 ${EXERCISE_KINDS.join(' / ')} 之一（当前为 ${String(value.kind)}）`
  }
  if (typeof value.isFavorite !== 'boolean') return `${path}.isFavorite：必须是布尔值`
  if (typeof value.isCustom !== 'boolean') return `${path}.isCustom：必须是布尔值`
  if (!isNonNegativeNumber(value.createdAt)) return `${path}.createdAt：必须是有限的非负数值`
  if (value.updatedAt !== undefined && !isFiniteNumber(value.updatedAt)) {
    return `${path}.updatedAt：必须是有限数值`
  }
  // v2 新增字段：可选，缺失视为旧版本数据；存在时必须类型正确
  const muscleErr = validateMuscleGroups(value.primaryMuscles, `${path}.primaryMuscles`)
  if (muscleErr) return muscleErr
  const secondaryErr = validateMuscleGroups(value.secondaryMuscles, `${path}.secondaryMuscles`)
  if (secondaryErr) return secondaryErr
  if (value.aliases !== undefined) {
    if (!Array.isArray(value.aliases) || value.aliases.some((a) => typeof a !== 'string')) {
      return `${path}.aliases：必须是字符串数组`
    }
  }
  return null
}

/** 部位数组可选校验：undefined 兼容旧数据；存在时必须是合法标签数组 */
function validateMuscleGroups(value: unknown, path: string): string | null {
  if (value === undefined) return null
  if (!Array.isArray(value)) return `${path}：必须是数组`
  for (const item of value) {
    if (!isOneOf(item, MUSCLE_GROUPS)) {
      return `${path}：包含未知部位标签（${String(item)}）`
    }
  }
  return null
}

function validatePlanExercise(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path}：必须是对象`
  if (!isValidId(value.exerciseId)) return `${path}.exerciseId：必须是非空字符串`
  if (!isPositiveInteger(value.targetSets)) return `${path}.targetSets：必须是 >=1 的整数`
  if (value.targetRepsMin !== null && !isNonNegativeNumber(value.targetRepsMin)) {
    return `${path}.targetRepsMin：必须是非负数字或 null`
  }
  if (isFiniteNumber(value.targetRepsMin) && !Number.isInteger(value.targetRepsMin)) {
    return `${path}.targetRepsMin：必须是整数或 null`
  }
  if (value.targetRepsMax !== null && !isNonNegativeNumber(value.targetRepsMax)) {
    return `${path}.targetRepsMax：必须是非负数字或 null`
  }
  if (isFiniteNumber(value.targetRepsMax) && !Number.isInteger(value.targetRepsMax)) {
    return `${path}.targetRepsMax：必须是整数或 null`
  }
  if (typeof value.note !== 'string') return `${path}.note：必须是字符串`
  return null
}

function validatePlan(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path}：必须是对象`
  if (!isValidId(value.id)) return `${path}.id：必须是非空字符串`
  if (!isNonEmptyString(value.name)) return `${path}.name：必须是非空字符串`
  if (!Array.isArray(value.exercises)) return `${path}.exercises：必须是数组`
  if (!isNonNegativeNumber(value.createdAt)) return `${path}.createdAt：必须是有限非负数`
  if (!isNonNegativeNumber(value.updatedAt)) return `${path}.updatedAt：必须是有限非负数`

  for (let i = 0; i < value.exercises.length; i++) {
    const err = validatePlanExercise(value.exercises[i], `${path}.exercises[${i}]`)
    if (err) return err
  }
  return null
}

function validateSet(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path}：必须是对象`
  if (!isValidId(value.id)) return `${path}.id：必须是非空字符串`
  if (!isNullableNonNegativeNumber(value.weight)) {
    return `${path}.weight：必须是非负有限数或 null（不接受 NaN / Infinity）`
  }
  if (!isNullableNonNegativeNumber(value.reps)) {
    return `${path}.reps：必须是非负有限数或 null`
  }
  // 字段缺失会得到 undefined，校验不通过；绝不擅自补成 null
  if (!isNullableNonNegativeNumber(value.rir)) {
    return `${path}.rir：必须是非负有限数或 null`
  }
  return null
}

function validateWorkoutExercise(value: unknown, path: string): string | null {
  if (!isObject(value)) return `${path}：必须是对象`
  // 自由添加的动作没有动作库 id，允许空字符串；但不能是 null / 非字符串
  if (typeof value.exerciseId !== 'string') return `${path}.exerciseId：必须是字符串`
  if (!isNonEmptyString(value.exerciseName)) return `${path}.exerciseName：必须是非空字符串`
  if (!Array.isArray(value.sets)) return `${path}.sets：必须是数组`
  for (let i = 0; i < value.sets.length; i++) {
    const err = validateSet(value.sets[i], `${path}.sets[${i}]`)
    if (err) return err
  }
  return null
}

function validateWorkout(w: unknown, path: string): string | null {
  if (!isObject(w)) return `${path}：必须是对象`
  if (!isValidId(w.id)) return `${path}.id：必须是非空字符串`
  if (!isValidDateString(w.date)) {
    return `${path}.date：必须是真实存在的日期（YYYY-MM-DD）`
  }
  if (!isValidTimeString(w.startTime)) {
    return `${path}.startTime：必须是合法时间（HH:mm，00:00-23:59）`
  }
  if (w.planId !== null && !isValidId(w.planId)) {
    return `${path}.planId：必须是非空字符串或 null`
  }
  if (w.planName !== null && typeof w.planName !== 'string') {
    return `${path}.planName：必须是字符串或 null`
  }
  if (!Array.isArray(w.exercises)) return `${path}.exercises：必须是数组`
  if (!isOneOf(w.status, WORKOUT_STATUSES)) {
    return `${path}.status：必须是 ${WORKOUT_STATUSES.join(' / ')} 之一（当前为 ${String(w.status)}）`
  }
  if (typeof w.note !== 'string') return `${path}.note：必须是字符串`
  if (!isNonNegativeNumber(w.createdAt)) return `${path}.createdAt：必须是有限非负数`
  if (!isNonNegativeNumber(w.updatedAt)) return `${path}.updatedAt：必须是有限非负数`

  for (let i = 0; i < w.exercises.length; i++) {
    const err = validateWorkoutExercise(w.exercises[i], `${path}.exercises[${i}]`)
    if (err) return err
  }
  return null
}

/** 用户设置可选校验：缺失兼容旧备份；存在时字段类型必须正确 */
function validateUserSettings(value: unknown, path: string): string | null {
  if (value === undefined) return null
  if (!isObject(value)) return `${path}：必须是对象`
  if (value.sync !== undefined && value.sync !== null) {
    if (!isObject(value.sync)) return `${path}.sync：必须是对象或 null`
    const s = value.sync
    if (typeof s.url !== 'string') return `${path}.sync.url：必须是字符串`
    if (typeof s.token !== 'string') return `${path}.sync.token：必须是字符串`
    if (typeof s.autoSync !== 'boolean') return `${path}.sync.autoSync：必须是布尔值`
    if (!isNonNegativeNumber(s.intervalSec)) return `${path}.sync.intervalSec：必须是有限非负数`
  }
  if (value.activeWorkoutId !== undefined && value.activeWorkoutId !== null) {
    if (!isNonEmptyString(value.activeWorkoutId)) {
      return `${path}.activeWorkoutId：必须是非空字符串或 null`
    }
  }
  return null
}

/** ID 唯一性：主键重复会导致恢复时 bulkAdd 失败，提前给出明确位置 */
function findDuplicateId(items: unknown[], path: string): string | null {
  const seen = new Set<string>()
  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (!isObject(item) || typeof item.id !== 'string') continue
    if (seen.has(item.id)) {
      return `${path}[${i}].id：id 重复（${item.id}）`
    }
    seen.add(item.id)
  }
  return null
}

/**
 * 严格校验备份文件。任何结构/字段异常都直接拒绝，
 * 不会"猜"着修复，避免把损坏数据写进数据库。
 *
 * 引用关系说明：动作被删除后，计划中的 exerciseId 或训练快照里的 planId 可能
 * 指向已不存在的对象。这是本项目长期存在的合法状态（界面会显示"动作已删除"），
 * 因此不因悬空引用拒绝备份；校验只保证结构、类型、枚举、日期时间与 ID 完整性。
 */
export function validateBackup(raw: unknown): ValidationResult {
  if (!isObject(raw)) return { ok: false, error: '文件根节点必须是 JSON 对象' }
  if (!isPositiveInteger(raw.schemaVersion)) {
    return { ok: false, error: 'schemaVersion：必须是 >=1 的整数' }
  }
  if (raw.schemaVersion > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `备份文件版本(${raw.schemaVersion})高于当前应用支持的版本(${SCHEMA_VERSION})，请先升级应用`,
    }
  }
  if (raw.exportedAt !== undefined) {
    if (!isNonEmptyString(raw.exportedAt) || Number.isNaN(Date.parse(raw.exportedAt))) {
      return { ok: false, error: 'exportedAt：必须是合法的日期时间字符串' }
    }
  }
  if (raw.app !== undefined && typeof raw.app !== 'string') {
    return { ok: false, error: 'app：必须是字符串' }
  }
  if (!Array.isArray(raw.exercises) || !Array.isArray(raw.plans) || !Array.isArray(raw.workouts)) {
    return { ok: false, error: '缺少 exercises / plans / workouts 数组' }
  }
  const settingsErr = validateUserSettings(raw.settings, 'settings')
  if (settingsErr) return { ok: false, error: settingsErr }

  for (let i = 0; i < raw.exercises.length; i++) {
    const err = validateExercise(raw.exercises[i], `exercises[${i}]`)
    if (err) return { ok: false, error: err }
  }
  for (let i = 0; i < raw.plans.length; i++) {
    const err = validatePlan(raw.plans[i], `plans[${i}]`)
    if (err) return { ok: false, error: err }
  }
  for (let i = 0; i < raw.workouts.length; i++) {
    const err = validateWorkout(raw.workouts[i], `workouts[${i}]`)
    if (err) return { ok: false, error: err }
  }

  const dupExercise = findDuplicateId(raw.exercises, 'exercises')
  if (dupExercise) return { ok: false, error: dupExercise }
  const dupPlan = findDuplicateId(raw.plans, 'plans')
  if (dupPlan) return { ok: false, error: dupPlan }
  const dupWorkout = findDuplicateId(raw.workouts, 'workouts')
  if (dupWorkout) return { ok: false, error: dupWorkout }
  for (let i = 0; i < raw.workouts.length; i++) {
    const w = raw.workouts[i]
    if (!isObject(w) || !Array.isArray(w.exercises)) continue
    for (let j = 0; j < w.exercises.length; j++) {
      const ex = w.exercises[j]
      if (!isObject(ex) || !Array.isArray(ex.sets)) continue
      const dupSet = findDuplicateId(ex.sets, `workouts[${i}].exercises[${j}].sets`)
      if (dupSet) return { ok: false, error: dupSet }
    }
  }

  return { ok: true, data: raw as unknown as BackupFile }
}

/** 读取当前全部数据并生成完整备份对象（导出文件与剪贴板复制共用） */
export async function buildBackupPayload(): Promise<BackupFile> {
  const [exercises, plans, workouts] = await Promise.all([
    db.exercises.toArray(),
    db.plans.toArray(),
    db.workouts.toArray(),
  ])
  return {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    app: APP_TAG,
    exercises,
    plans,
    workouts,
    settings: gatherUserSettings(),
  }
}

/** 导出全部数据为 JSON 文件（不影响原数据） */
export async function exportBackup(): Promise<{ fileName: string; workoutCount: number }> {
  const payload = await buildBackupPayload()
  const { workouts } = payload
  const fileName = `${safeFileName('力量训练备份')}-${new Date().toISOString().slice(0, 10)}.json`
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  return { fileName, workoutCount: workouts.length }
}

export interface RestoreResult {
  ok: boolean
  error?: string
  counts?: { exercises: number; plans: number; workouts: number }
}

/**
 * 从备份恢复。校验全部通过后才在一个事务中替换数据；
 * 事务具备原子性：中途出错会自动回滚，原数据不会处于半写入状态。
 */
export async function restoreBackup(text: string): Promise<RestoreResult> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认选择的是有效的备份文件' }
  }

  const check = validateBackup(parsed)
  if (!check.ok || !check.data) return { ok: false, error: check.error }

  const data = check.data
  try {
    await db.transaction('rw', db.exercises, db.plans, db.workouts, async () => {
      await Promise.all([db.exercises.clear(), db.plans.clear(), db.workouts.clear()])
      await db.exercises.bulkAdd(data.exercises as Exercise[])
      await db.plans.bulkAdd(data.plans as WorkoutPlan[])
      await db.workouts.bulkAdd(data.workouts as Workout[])
    })
  } catch (e) {
    return { ok: false, error: `写入数据库失败：${e instanceof Error ? e.message : String(e)}` }
  }

  // 数据库写入成功后才应用用户设置；设置写入失败不影响数据恢复结果。
  applyUserSettings(data.settings as UserSettings | undefined)

  return {
    ok: true,
    counts: {
      exercises: data.exercises.length,
      plans: data.plans.length,
      workouts: data.workouts.length,
    },
  }
}

export interface MergeResult {
  ok: boolean
  error?: string
  counts?: {
    exercisesAdded: number
    plansAdded: number
    workoutsAdded: number
    exercisesSkipped: number
    plansSkipped: number
    workoutsSkipped: number
  }
}

/**
 * 从完整备份合并（与「覆盖恢复」相对）。
 *
 * 语义：按 id 去重，只把本地尚不存在的动作 / 计划 / 训练记录写进来。
 * - 同 id 的现有数据一律保留，绝不覆盖任何字段（包括改名、收藏、部位、组数据）
 * - 不删除任何现有数据
 * - 校验不通过时一个字节都不写
 * - 整个写入在单个事务内完成，中途失败自动回滚
 */
export async function mergeBackup(text: string): Promise<MergeResult> {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, error: 'JSON 解析失败，请确认选择的是有效的备份文件' }
  }

  const check = validateBackup(parsed)
  if (!check.ok || !check.data) return { ok: false, error: check.error }

  const data = check.data
  const counts = {
    exercisesAdded: 0,
    plansAdded: 0,
    workoutsAdded: 0,
    exercisesSkipped: 0,
    plansSkipped: 0,
    workoutsSkipped: 0,
  }

  try {
    await db.transaction('rw', db.exercises, db.plans, db.workouts, async () => {
      const [existingExercises, existingPlans, existingWorkouts] = await Promise.all([
        db.exercises.toArray(),
        db.plans.toArray(),
        db.workouts.toArray(),
      ])

      const exerciseIds = new Set(existingExercises.map((e) => e.id))
      const planIds = new Set(existingPlans.map((p) => p.id))
      const workoutIds = new Set(existingWorkouts.map((w) => w.id))

      const newExercises = data.exercises.filter((e) => !exerciseIds.has(e.id))
      const newPlans = data.plans.filter((p) => !planIds.has(p.id))
      const newWorkouts = data.workouts.filter((w) => !workoutIds.has(w.id))

      if (newExercises.length) await db.exercises.bulkAdd(newExercises as Exercise[])
      if (newPlans.length) await db.plans.bulkAdd(newPlans as WorkoutPlan[])
      if (newWorkouts.length) await db.workouts.bulkAdd(newWorkouts as Workout[])

      counts.exercisesAdded = newExercises.length
      counts.plansAdded = newPlans.length
      counts.workoutsAdded = newWorkouts.length
      counts.exercisesSkipped = data.exercises.length - newExercises.length
      counts.plansSkipped = data.plans.length - newPlans.length
      counts.workoutsSkipped = data.workouts.length - newWorkouts.length
    })
  } catch (e) {
    return { ok: false, error: `合并写入数据库失败：${e instanceof Error ? e.message : String(e)}` }
  }

  return { ok: true, counts }
}
