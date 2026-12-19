// ============================================================
// 动作库「部位大类」筛选
// 这里只做前端分类映射，不改动任何动作数据或数据库结构。
// 大类 → MUSCLE_GROUPS 中已有的细标签，筛选时同时匹配主要/次要部位。
// ============================================================

import type { Exercise, MuscleGroup } from '../types'

/** 部位大类；"全部"为默认不筛选。显示顺序即 UI 顺序。 */
export const MUSCLE_CATEGORIES = ['全部', '胸', '背', '肩', '手臂', '腿', '核心'] as const
export type MuscleCategory = (typeof MUSCLE_CATEGORIES)[number]
export type SelectableCategory = Exclude<MuscleCategory, '全部'>

/**
 * 大类包含的细标签。所有 MUSCLE_GROUPS 标签都归入且仅归入一个大类，
 * 运行时可用 assertCategoryCoverage 校验不会遗漏。
 * 腿类包含臀、侧臀、小腿：日常训练里臀腿按同一区域归类。
 */
export const CATEGORY_MUSCLES: Record<SelectableCategory, readonly MuscleGroup[]> = {
  胸: ['上胸', '中胸', '下胸'],
  背: ['上背', '下背', '背阔'],
  肩: ['肩前束', '肩中束', '肩后束'],
  手臂: ['大臂', '前臂'],
  腿: ['臀', '侧臀', '腿', '小腿'],
  核心: ['腹部', '腰部'],
}

/**
 * 旧数据兜底关键词：极早期动作只有自由文本 muscleGroup（如 "胸"、"腿"），
 * 没有 primaryMuscles / secondaryMuscles 数组，用这些关键词做包含匹配。
 */
export const CATEGORY_TEXT_HINTS: Record<SelectableCategory, readonly string[]> = {
  胸: ['胸'],
  背: ['背'],
  肩: ['肩'],
  手臂: ['手臂', '臂'],
  腿: ['腿', '臀'],
  核心: ['核心', '腹', '腰'],
}

/** 该动作是否属于指定大类。'全部' 恒为 true。 */
export function exerciseMatchesCategory(
  exercise: Pick<Exercise, 'primaryMuscles' | 'secondaryMuscles' | 'muscleGroup'>,
  category: MuscleCategory,
): boolean {
  if (category === '全部') return true

  const muscles = [...(exercise.primaryMuscles ?? []), ...(exercise.secondaryMuscles ?? [])]
  const targets = CATEGORY_MUSCLES[category]

  // 新数据：只要主要或次要部位命中任一细标签即算匹配
  if (muscles.length > 0) {
    return muscles.some((m) => (targets as readonly string[]).includes(m))
  }

  // 旧数据兜底：部位数组为空时用自由文本肌群匹配
  const text = (exercise.muscleGroup ?? '').trim()
  if (!text) return false
  return CATEGORY_TEXT_HINTS[category].some((hint) => text.includes(hint))
}

/**
 * 自检：大类映射是否覆盖了全部细标签（开发期/测试用）。
 * 返回未被归类的标签列表，空数组表示完整覆盖。
 */
export function unassignedMuscleGroups(allGroups: readonly MuscleGroup[]): MuscleGroup[] {
  const assigned = new Set<MuscleGroup>(Object.values(CATEGORY_MUSCLES).flat())
  return allGroups.filter((g) => !assigned.has(g))
}

/** 某动作命中的大类列表（可跨多个大类，用于展示或统计）。 */
export function categoriesOf(
  exercise: Pick<Exercise, 'primaryMuscles' | 'secondaryMuscles' | 'muscleGroup'>,
): SelectableCategory[] {
  return (Object.keys(CATEGORY_MUSCLES) as SelectableCategory[]).filter((c) => exerciseMatchesCategory(exercise, c))
}
