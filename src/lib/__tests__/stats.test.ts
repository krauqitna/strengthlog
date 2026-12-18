import {
  exerciseHistorySets,
  exerciseMaxWeight,
  exerciseSeries,
  hasSetData,
  isCompletedSet,
  volumeByExercise,
  weeklyFrequency,
  workoutSets,
  workoutVolume,
} from '../stats'
import { localDate } from '../utils'
import { makeExercise, makeSet, makeWorkout } from '../../test/fixtures'

const NAME = '哑铃卧推'

describe('统计口径：draft 不污染历史统计', () => {
  const completed = makeWorkout({
    date: '2026-12-10',
    exercises: [makeExercise(NAME, [makeSet(20, 10)])],
  })
  const draft = makeWorkout({
    date: '2026-12-17',
    status: 'draft',
    exercises: [makeExercise(NAME, [makeSet(100, 20)])],
  })

  it('draft 不参与历史最大重量统计', () => {
    expect(exerciseMaxWeight([completed, draft], NAME)).toBe(20)
  })

  it('draft 不参与历史趋势统计', () => {
    const series = exerciseSeries([completed, draft], NAME)
    expect(series).toHaveLength(1)
    expect(series[0]?.date).toBe('2026-12-10')
    expect(series[0]?.volume).toBe(200)
  })

  it('draft 不参与动作历史组明细', () => {
    const history = exerciseHistorySets([completed, draft], NAME)
    expect(history).toHaveLength(1)
    expect(history[0]?.weight).toBe(20)
  })

  it('draft 不参与各动作累计训练量', () => {
    const totals = volumeByExercise([completed, draft])
    expect(totals).toHaveLength(1)
    expect(totals[0]?.volume).toBe(200)
  })

  it('draft 不参与每周训练次数', () => {
    const today = localDate()
    const draftToday = makeWorkout({ date: today, status: 'draft' })
    const completedToday = makeWorkout({ date: today, status: 'completed' })
    const weekly = weeklyFrequency([draftToday], 1)
    expect(weekly[0]?.count).toBe(0)
    expect(weeklyFrequency([completedToday], 1)[0]?.count).toBe(1)
  })
})

describe('同一训练中重复动作的统计', () => {
  const workout = makeWorkout({
    exercises: [
      makeExercise(NAME, [makeSet(20, 10), makeSet(20, 10)]),
      makeExercise(NAME, [makeSet(30, 5)]),
    ],
  })

  it('训练量与组数合并全部同名动作，不遗漏也不重复', () => {
    expect(workoutVolume(workout)).toBe(200 + 200 + 150)
    expect(workoutSets(workout)).toBe(3)
  })

  it('趋势按次聚合时合并同名动作，并取全部组的最大重量', () => {
    const series = exerciseSeries([workout], NAME)
    expect(series).toHaveLength(1)
    expect(series[0]?.volume).toBe(550)
    expect(series[0]?.maxWeight).toBe(30)
    expect(series[0]?.topSetVolume).toBe(200)
  })

  it('累计训练量合并同名动作', () => {
    const totals = volumeByExercise([workout])
    expect(totals).toHaveLength(1)
    expect(totals[0]?.volume).toBe(550)
    expect(totals[0]?.sets).toBe(3)
  })
})

describe('有录入内容 vs 有效完成组', () => {
  const workout = makeWorkout({
    exercises: [
      makeExercise(NAME, [
        makeSet(20, null), // 只有重量
        makeSet(null, 10), // 只有次数
        makeSet(null, null), // 空组
        makeSet(25, 8, 1), // 完整填写
      ]),
    ],
  })

  it('hasSetData 只表示有录入，不代表可统计', () => {
    expect(hasSetData(workout.exercises[0]!.sets[0]!)).toBe(true)
    expect(hasSetData(workout.exercises[0]!.sets[1]!)).toBe(true)
    expect(hasSetData(workout.exercises[0]!.sets[2]!)).toBe(false)
  })

  it('isCompletedSet 要求重量和次数都已合法填写', () => {
    const sets = workout.exercises[0]!.sets
    expect(sets.map(isCompletedSet)).toEqual([false, false, false, true])
  })

  it('不完整填写的组不计入有效训练组数和训练量', () => {
    expect(workoutSets(workout)).toBe(1)
    expect(workoutVolume(workout)).toBe(200)
  })

  it('完整填写的组正常参与统计', () => {
    const completeOnly = makeWorkout({
      exercises: [makeExercise(NAME, [makeSet(12.5, 10, 2), makeSet(0, 20)])],
    })
    // 徒手组重量填 0 是用户明确录入，属于有效完成组，不被改写
    expect(workoutSets(completeOnly)).toBe(2)
    expect(workoutVolume(completeOnly)).toBe(125)
    expect(completeOnly.exercises[0]!.sets[1]?.weight).toBe(0)
  })
})
