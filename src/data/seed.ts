import type { Exercise, ExerciseKind, MuscleGroup } from '../types'

/**
 * 动作定义。字段：[显式id, 名称, 主要部位, 次要部位, 类型, 英文/搜索别名]
 *
 * 命名规范：以国内健身房常用的中文标准名称为主，英文作为别名辅助搜索。
 * 需要区分器械/姿势/变式时在名称里明确体现（如"哑铃平板卧推""反手引体向上"）。
 * primaryMuscles / secondaryMuscles 使用 types.ts 的统一部位标签。
 *
 * 【兼容性关键】seed-exercise-1..16 的 id 与名称严格保持项目最初的版本不变，
 * 因为老用户的训练计划按 exerciseId 引用动作、历史快照按名称显示。
 * 新增动作一律使用 seed-exercise-17 及之后的 id。
 */
type SeedDef = [
  id: string,
  name: string,
  primary: MuscleGroup[],
  secondary: MuscleGroup[],
  kind: ExerciseKind,
  aliases: string[],
]

const SEED_DEFS: SeedDef[] = [
  // ===== 原初始 16 个动作（id 与名称严格不变）=====
  ['seed-exercise-1', '哑铃卧推', ['中胸'], ['大臂', '肩前束'], '力量', ['哑铃平板卧推', 'dumbbell bench press', 'db bench']],
  ['seed-exercise-2', '上斜哑铃卧推', ['上胸'], ['大臂', '肩前束'], '力量', ['incline dumbbell press']],
  ['seed-exercise-3', '杠铃卧推', ['中胸'], ['大臂', '肩前束'], '力量', ['杠铃平板卧推', 'barbell bench press', 'bench press']],
  ['seed-exercise-4', '引体向上', ['背阔', '上背'], ['大臂', '前臂'], '力量', ['pull up', 'pullup']],
  ['seed-exercise-5', '高位下拉', ['背阔'], ['大臂', '前臂'], '力量', ['高位下拉宽握', 'lat pulldown']],
  ['seed-exercise-6', '坐姿划船', ['上背', '背阔'], ['大臂', '前臂'], '力量', ['seated row', 'cable row']],
  ['seed-exercise-7', '哑铃侧平举', ['肩中束'], [], '力量', ['侧平举', 'lateral raise']],
  ['seed-exercise-8', '深蹲', ['腿'], ['臀', '腰部'], '力量', ['杠铃深蹲', 'barbell squat', 'squat']],
  ['seed-exercise-9', '罗马尼亚硬拉', ['腿', '臀'], ['下背'], '力量', ['RDL', 'romanian deadlift']],
  ['seed-exercise-10', '单腿罗马尼亚硬拉', ['腿', '臀'], ['下背'], '力量', ['single leg RDL']],
  ['seed-exercise-11', '保加利亚分腿蹲', ['腿', '臀'], [], '力量', ['保加利亚蹲', 'bulgarian split squat']],
  ['seed-exercise-12', '臀推', ['臀'], ['腿', '下背'], '力量', ['杠铃臀推', 'hip thrust']],
  ['seed-exercise-13', '山羊挺身', ['下背', '臀'], [], '力量', ['背伸', 'back extension']],
  ['seed-exercise-14', '髋外展', ['侧臀'], [], '力量', ['臀外展机', 'hip abduction']],
  ['seed-exercise-15', '站姿提踵', ['小腿'], [], '力量', ['standing calf raise']],
  ['seed-exercise-16', '坐姿提踵', ['小腿'], [], '力量', ['seated calf raise']],

  // ===== 胸部扩充 =====
  ['seed-exercise-17', '下斜哑铃卧推', ['下胸'], ['大臂'], '力量', ['decline dumbbell press']],
  ['seed-exercise-18', '上斜杠铃卧推', ['上胸'], ['大臂', '肩前束'], '力量', ['incline bench press']],
  ['seed-exercise-19', '下斜杠铃卧推', ['下胸'], ['大臂'], '力量', ['decline bench press']],
  ['seed-exercise-20', '哑铃飞鸟', ['中胸'], ['肩前束'], '力量', ['哑铃仰卧飞鸟', 'dumbbell fly']],
  ['seed-exercise-21', '上斜哑铃飞鸟', ['上胸'], ['肩前束'], '力量', ['incline dumbbell fly']],
  ['seed-exercise-22', '绳索夹胸', ['中胸'], ['肩前束'], '力量', ['龙门架夹胸', 'cable fly', 'cable crossover']],
  ['seed-exercise-23', '蝴蝶机夹胸', ['中胸'], [], '力量', ['蝴蝶机', 'pec deck']],
  ['seed-exercise-24', '俯卧撑', ['中胸'], ['大臂', '肩前束', '腹部'], '力量', ['push up', 'pushup']],
  ['seed-exercise-25', '双杠臂屈伸', ['下胸'], ['大臂', '肩前束'], '力量', ['dip', '平行杠臂屈伸']],

  // ===== 背部扩充 =====
  ['seed-exercise-26', '反手引体向上', ['背阔', '下背'], ['大臂', '前臂'], '力量', ['chin up', 'chinup']],
  ['seed-exercise-27', '窄握高位下拉', ['背阔', '下背'], ['大臂'], '力量', ['close grip pulldown']],
  ['seed-exercise-28', '杠铃划船', ['上背', '背阔'], ['下背', '大臂', '前臂'], '力量', ['俯身杠铃划船', 'barbell row']],
  ['seed-exercise-29', '哑铃划船', ['上背', '背阔'], ['下背', '大臂'], '力量', ['单臂哑铃划船', 'dumbbell row']],
  ['seed-exercise-30', 'T杠划船', ['上背', '背阔'], ['下背', '大臂'], '力量', ['T bar row']],
  ['seed-exercise-31', '直臂下压', ['背阔'], ['大臂'], '力量', ['直臂下拉', 'straight arm pulldown']],
  ['seed-exercise-32', '面拉', ['肩后束', '上背'], ['背阔'], '力量', ['绳索面拉', 'face pull']],
  ['seed-exercise-33', '硬拉', ['下背', '臀', '腿'], ['上背', '前臂'], '力量', ['传统硬拉', 'deadlift']],

  // ===== 肩部扩充 =====
  ['seed-exercise-34', '哑铃推举', ['肩中束', '肩前束'], ['大臂'], '力量', ['哑铃肩上推举', 'dumbbell shoulder press']],
  ['seed-exercise-35', '杠铃推举', ['肩中束', '肩前束'], ['大臂'], '力量', ['杠铃肩上推举', 'overhead press', 'military press']],
  ['seed-exercise-36', '哑铃前平举', ['肩前束'], [], '力量', ['前平举', 'front raise']],
  ['seed-exercise-37', '俯身反向飞鸟', ['肩后束', '上背'], [], '力量', ['俯身侧平举', 'reverse fly']],
  ['seed-exercise-38', '绳索侧平举', ['肩中束'], [], '力量', ['cable lateral raise']],
  ['seed-exercise-39', '耸肩', ['上背'], ['前臂'], '力量', ['哑铃耸肩', 'shrug']],

  // ===== 手臂（大臂 / 前臂）=====
  ['seed-exercise-40', '哑铃弯举', ['大臂'], ['前臂'], '力量', ['dumbbell curl']],
  ['seed-exercise-41', '杠铃弯举', ['大臂'], ['前臂'], '力量', ['barbell curl']],
  ['seed-exercise-42', '锤式弯举', ['大臂', '前臂'], [], '力量', ['hammer curl']],
  ['seed-exercise-43', '绳索弯举', ['大臂'], ['前臂'], '力量', ['cable curl']],
  ['seed-exercise-44', '牧师凳弯举', ['大臂'], [], '力量', ['preacher curl']],
  ['seed-exercise-45', '绳索下压', ['大臂'], [], '力量', ['三头下压', 'triceps pushdown']],
  ['seed-exercise-46', '哑铃臂屈伸', ['大臂'], [], '力量', ['哑铃过顶臂屈伸', 'overhead triceps extension']],
  ['seed-exercise-47', '窄握卧推', ['大臂', '中胸'], ['肩前束'], '力量', ['窄距卧推', 'close grip bench press']],
  ['seed-exercise-48', '俯身臂屈伸', ['大臂'], [], '力量', ['triceps kickback']],
  ['seed-exercise-49', '腕弯举', ['前臂'], [], '力量', ['wrist curl']],
  ['seed-exercise-50', '反向腕弯举', ['前臂'], [], '力量', ['reverse wrist curl']],
  ['seed-exercise-51', '农夫行走', ['前臂'], ['腰部', '腿'], '力量', ['farmer walk', 'farmer carry']],

  // ===== 腿部扩充 =====
  ['seed-exercise-52', '史密斯机深蹲', ['腿'], ['臀'], '力量', ['smith machine squat']],
  ['seed-exercise-53', '哑铃深蹲', ['腿'], ['臀', '腰部'], '力量', ['高脚杯深蹲', 'goblet squat']],
  ['seed-exercise-54', '前蹲', ['腿'], ['臀', '腰部'], '力量', ['杠铃前蹲', 'front squat']],
  ['seed-exercise-55', '腿举', ['腿'], ['臀'], '力量', ['倒蹬', 'leg press']],
  ['seed-exercise-56', '腿屈伸', ['腿'], [], '力量', ['leg extension']],
  ['seed-exercise-57', '坐姿腿弯举', ['腿'], [], '力量', ['腿弯举', 'seated leg curl']],
  ['seed-exercise-58', '俯卧腿弯举', ['腿'], ['臀'], '力量', ['lying leg curl']],
  ['seed-exercise-59', '哑铃箭步蹲', ['腿', '臀'], [], '力量', ['弓步蹲', 'walking lunge']],
  ['seed-exercise-60', '腿后侧提拉', ['腿', '臀'], ['下背'], '力量', ['good morning']],

  // ===== 臀部扩充 =====
  ['seed-exercise-61', '绳索后踢腿', ['臀'], [], '力量', ['后踢腿', 'cable kickback']],
  ['seed-exercise-62', '相扑硬拉', ['臀', '腿'], ['下背'], '力量', ['sumo deadlift']],

  // ===== 核心 =====
  ['seed-exercise-63', '卷腹', ['腹部'], [], '核心', ['仰卧起坐', 'crunch', 'sit up']],
  ['seed-exercise-64', '平板支撑', ['腹部', '腰部'], [], '核心', ['plank']],
  ['seed-exercise-65', '悬垂举腿', ['腹部'], ['前臂'], '核心', ['悬垂抬腿', 'hanging leg raise']],
  ['seed-exercise-66', '仰卧抬腿', ['腹部'], [], '核心', ['leg raise']],
  ['seed-exercise-67', '俄罗斯转体', ['腹部', '腰部'], [], '核心', ['russian twist']],
  ['seed-exercise-68', '死虫', ['腹部'], [], '核心', ['dead bug']],
  ['seed-exercise-69', '鸟狗', ['腰部', '腹部'], ['臀'], '核心', ['bird dog']],
  ['seed-exercise-70', '抗旋转推举', ['腹部', '腰部'], [], '核心', ['pallof press', '绳索抗旋转']],

  // ===== 其他常见自重 / 综合 =====
  ['seed-exercise-71', '壶铃摆动', ['臀', '腿'], ['下背', '腰部'], '力量', ['kettlebell swing']],
  ['seed-exercise-72', '壶铃高脚杯深蹲', ['腿'], ['臀'], '力量', ['kettlebell goblet squat']],
  ['seed-exercise-73', '战绳', ['肩前束'], ['腹部', '前臂'], '有氧', ['battle rope']],
  ['seed-exercise-74', '划船机', ['背阔', '腿'], ['大臂', '腹部'], '有氧', ['rowing machine', '划船器']],
  ['seed-exercise-75', '登山跑', ['腹部', '腿'], ['肩前束'], '有氧', ['mountain climber']],
]

/** 生成完整初始动作库（全新数据库首次 populate 时写入） */
export function buildInitialExercises(): Exercise[] {
  const now = Date.now()
  return SEED_DEFS.map(([id, name, primary, secondary, kind, aliases], index) => ({
    id,
    name,
    muscleGroup: primary.join('/') || kind,
    kind,
    isFavorite: false,
    isCustom: false,
    createdAt: now + index,
    primaryMuscles: primary,
    secondaryMuscles: secondary,
    aliases,
  }))
}

/**
 * 老数据库升级用：新增动作（id >= 17）。
 * 用于 Dexie v1→v2 迁移时补齐动作库，不触碰原 16 个动作（收藏、自定义改动都保留）。
 */
export function buildAddedExercises(): Exercise[] {
  return buildInitialExercises().filter((e) => {
    const n = Number(e.id.replace('seed-exercise-', ''))
    return Number.isFinite(n) && n >= 17
  })
}
