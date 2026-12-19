import { MUSCLE_GROUPS } from '../../types'
import {
  CATEGORY_MUSCLES,
  MUSCLE_CATEGORIES,
  categoriesOf,
  exerciseMatchesCategory,
  unassignedMuscleGroups,
} from '../muscleCategories'
import type { Exercise } from '../../types'

// 只取筛选函数需要的字段，避免每次构造完整 Exercise
function ex(partial: Partial<Exercise> = {}): Exercise {
  return {
    id: 'x',
    name: '测试动作',
    muscleGroup: '',
    kind: '力量',
    isFavorite: false,
    isCustom: false,
    createdAt: 0,
    ...partial,
  }
}

describe('动作库部位大类筛选', () => {
  it('大类映射覆盖全部细部位标签，无遗漏', () => {
    // 用户新增标签后如果忘记归类，这里会失败，避免筛选"漏动作"
    expect(unassignedMuscleGroups(MUSCLE_GROUPS)).toEqual([])
  })

  it('默认"全部"匹配任何动作', () => {
    expect(exerciseMatchesCategory(ex(), '全部')).toBe(true)
    expect(exerciseMatchesCategory(ex({ primaryMuscles: ['中胸'] }), '全部')).toBe(true)
  })

  it('主要部位命中即匹配对应大类', () => {
    const e = ex({ primaryMuscles: ['中胸'], secondaryMuscles: [] })
    expect(exerciseMatchesCategory(e, '胸')).toBe(true)
    expect(exerciseMatchesCategory(e, '背')).toBe(false)
  })

  it('次要部位命中也匹配对应大类', () => {
    // 哑铃卧推：主中胸，次大臂/肩前束 → 胸、手臂、肩 都应命中
    const e = ex({ primaryMuscles: ['中胸'], secondaryMuscles: ['大臂', '肩前束'] })
    expect(exerciseMatchesCategory(e, '胸')).toBe(true)
    expect(exerciseMatchesCategory(e, '手臂')).toBe(true)
    expect(exerciseMatchesCategory(e, '肩')).toBe(true)
  })

  it('一个动作可归入多个大类', () => {
    const e = ex({ primaryMuscles: ['腿', '臀'], secondaryMuscles: ['下背'] })
    expect(categoriesOf(e)).toEqual(['背', '腿'])
  })

  it('深蹲的主次部位归入腿与核心（腰部）', () => {
    const squat = ex({ primaryMuscles: ['腿'], secondaryMuscles: ['臀', '腰部'] })
    expect(exerciseMatchesCategory(squat, '腿')).toBe(true)
    expect(exerciseMatchesCategory(squat, '核心')).toBe(true)
    expect(exerciseMatchesCategory(squat, '胸')).toBe(false)
  })

  it('旧数据：无部位数组时用 muscleGroup 文本兜底', () => {
    expect(exerciseMatchesCategory(ex({ muscleGroup: '胸' }), '胸')).toBe(true)
    expect(exerciseMatchesCategory(ex({ muscleGroup: '胸' }), '腿')).toBe(false)
    expect(exerciseMatchesCategory(ex({ muscleGroup: '手臂' }), '手臂')).toBe(true)
    expect(exerciseMatchesCategory(ex({ muscleGroup: '小腿' }), '腿')).toBe(true)
  })

  it('完全无部位信息的动作只出现在"全部"', () => {
    const e = ex({ muscleGroup: '' })
    expect(categoriesOf(e)).toEqual([])
    expect(exerciseMatchesCategory(e, '全部')).toBe(true)
  })

  it('大类顺序与常量一致，且包含全部', () => {
    expect(MUSCLE_CATEGORIES[0]).toBe('全部')
    expect(Object.keys(CATEGORY_MUSCLES)).toEqual(['胸', '背', '肩', '手臂', '腿', '核心'])
  })
})
