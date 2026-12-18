import type { Exercise, ExerciseKind } from '../types'

type SeedDef = [name: string, muscleGroup: string, kind: ExerciseKind]

/** 初始动作库（用户可完全自定义、增补） */
const SEED_DEFS: SeedDef[] = [
  ['哑铃卧推', '胸', '力量'],
  ['上斜哑铃卧推', '胸', '力量'],
  ['杠铃卧推', '胸', '力量'],
  ['引体向上', '背', '力量'],
  ['高位下拉', '背', '力量'],
  ['坐姿划船', '背', '力量'],
  ['哑铃侧平举', '肩', '力量'],
  ['深蹲', '腿', '力量'],
  ['罗马尼亚硬拉', '腿/臀', '力量'],
  ['单腿罗马尼亚硬拉', '腿/臀', '力量'],
  ['保加利亚分腿蹲', '腿/臀', '力量'],
  ['臀推', '臀', '力量'],
  ['山羊挺身', '下背/臀', '力量'],
  ['髋外展', '臀', '力量'],
  ['站姿提踵', '小腿', '力量'],
  ['坐姿提踵', '小腿', '力量'],
]

/** 生成初始动作库，使用稳定的 id，避免重复初始化产生重复动作 */
export function buildInitialExercises(): Exercise[] {
  const now = Date.now()
  return SEED_DEFS.map(([name, muscleGroup, kind], index) => ({
    id: `seed-exercise-${index + 1}`,
    name,
    muscleGroup,
    kind,
    isFavorite: false,
    isCustom: false,
    createdAt: now + index,
  }))
}
