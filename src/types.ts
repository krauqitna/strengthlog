// ============================================================
// 全局数据模型定义
// 这里的类型是整个应用的"数据契约"：手动录入、JSON 导入、
// 数据库存储、界面展示全部使用同一套结构。
//  future schema 升级时，通过 schemaVersion 与数据库迁移处理。
// ============================================================

/** 数据库结构版本号（用于导出文件格式与迁移） */
export const SCHEMA_VERSION = 1

/** 动作类型（自定义动作也可归入这些类别） */
export type ExerciseKind = '力量' | '有氧' | '核心' | '灵活性' | '其他'

/** 允许的动作类型取值（运行时校验与 UI 下拉共用，避免两处不一致） */
export const EXERCISE_KINDS: readonly ExerciseKind[] = ['力量', '有氧', '核心', '灵活性', '其他']

/**
 * 身体部位标签：简单直观的区域划分，不涉及具体肌肉学名称。
 * 一个动作可关联多个：primaryMuscles 为主要训练部位，secondaryMuscles 为次要参与部位。
 * 全部动作共用这一套标签，避免同义标签重复。
 */
export const MUSCLE_GROUPS = [
  '上胸', '中胸', '下胸',
  '肩前束', '肩中束', '肩后束',
  '大臂', '前臂',
  '上背', '下背', '背阔',
  '臀', '侧臀', '腿', '小腿',
  '腹部', '腰部',
] as const
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number]

/** 动作库中的动作（字典表） */
export interface Exercise {
  id: string
  name: string
  /** 兼容旧字段：早期版本的自由文本肌群描述，新版本 UI 主要用下面的部位数组 */
  muscleGroup: string
  kind: ExerciseKind
  isFavorite: boolean
  isCustom: boolean
  createdAt: number
  /** 最后修改时间（同步用，旧数据缺失时回退 createdAt） */
  updatedAt?: number
  /** 主要训练部位（v2 新增，可选以兼容旧数据） */
  primaryMuscles?: MuscleGroup[]
  /** 次要参与部位（v2 新增，可选以兼容旧数据） */
  secondaryMuscles?: MuscleGroup[]
  /** 英文名称 / 搜索别名（可选，用于辅助搜索） */
  aliases?: string[]
}

/** 训练计划里的一个动作模板：只存目标，不存实际成绩 */
export interface PlanExercise {
  exerciseId: string
  /** 目标组数 */
  targetSets: number
  /** 目标次数下限；null 表示未设定 */
  targetRepsMin: number | null
  /** 目标次数上限；null 表示未设定 */
  targetRepsMax: number | null
  /** 备注，例如"最后一组力竭" */
  note: string
}

/** 训练计划（模板） */
export interface WorkoutPlan {
  id: string
  name: string
  exercises: PlanExercise[]
  createdAt: number
  updatedAt: number
}

/** 实际训练中的一组：重量、次数、RIR 分别保存，允许为空 */
export interface WorkoutSet {
  id: string
  weight: number | null
  reps: number | null
  rir: number | null
}

/**
 * 训练记录中的动作：这里额外保存一份动作名称快照。
 * 关键设计：计划与记录相互独立。以后即使重命名/删除动作库里的动作，
 * 或修改了训练计划，历史记录里的名称和组数据都不会被改变。
 */
export interface WorkoutExercise {
  exerciseId: string
  exerciseName: string
  sets: WorkoutSet[]
}

/** 训练记录状态：draft=暂存，completed=已完成 */
export type WorkoutStatus = 'draft' | 'completed'

/** 允许的训练状态取值（运行时校验使用） */
export const WORKOUT_STATUSES: readonly WorkoutStatus[] = ['draft', 'completed']

/** 一次训练 */
export interface Workout {
  id: string
  /** 日期 YYYY-MM-DD */
  date: string
  /** 开始时间 HH:mm */
  startTime: string
  /** 使用的计划 ID；自由训练为 null */
  planId: string | null
  /** 计划名称快照；自由训练为 null */
  planName: string | null
  exercises: WorkoutExercise[]
  status: WorkoutStatus
  note: string
  createdAt: number
  updatedAt: number
}

/** 用户设置：不在数据库表里，存在浏览器 localStorage，需随完整备份一起保存 */
export interface UserSettings {
  /** 多设备同步配置（含访问码，属于本机私有信息） */
  sync: {
    url: string
    token: string
    autoSync: boolean
    intervalSec: number
  } | null
  /** 当前正在进行的训练 ID */
  activeWorkoutId: string | null
}

/** 全量备份文件结构 */
export interface BackupFile {
  schemaVersion: number
  exportedAt: string
  app: string
  exercises: Exercise[]
  plans: WorkoutPlan[]
  workouts: Workout[]
  /** 用户设置（v3 新增，可选以兼容旧备份） */
  settings?: UserSettings
}

/** 剪贴板导入的单组 */
export interface ImportedSet {
  weight: number | null
  reps: number | null
  rir: number | null
}

/** 剪贴板导入的单个动作 */
export interface ImportedExercise {
  name: string
  sets: ImportedSet[]
}

/** 剪贴板导入 JSON 结构（type=workout 表示新增一条训练记录） */
export interface ImportedWorkout {
  schemaVersion: number
  type: 'workout'
  date: string
  startTime?: string
  planName?: string
  note?: string
  exercises: ImportedExercise[]
}

/** 导入预览条目：原始输入 + 匹配结果 + 校验信息 */
export interface ImportPreview {
  raw: ImportedWorkout
  matchedExerciseIds: (string | null)[]
  errors: string[]
  warnings: string[]
}

/**
 * 训练记录导出文件：复用 ImportedWorkout（剪贴板导入格式），使导出结果可原样再导入。
 * 与完整备份（BackupFile）是两种不同用途的格式，互不冲突。
 */
export interface WorkoutsExportFile {
  schemaVersion: number
  type: 'workouts'
  exportedAt: string
  app: string
  workouts: ImportedWorkout[]
}
