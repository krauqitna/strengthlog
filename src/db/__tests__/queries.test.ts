import { computeExerciseUsage, getLastSetsMap } from '../queries'
import { makeExercise, makeSet, makeWorkout } from '../../test/fixtures'

describe('自动带出上次成绩', () => {
  it('draft 不影响自动带出上次成绩', () => {
    const completed = makeWorkout({
      date: '2026-12-10',
      startTime: '09:00',
      exercises: [makeExercise('哑铃卧推', [makeSet(20, 10)])],
    })
    const draft = makeWorkout({
      date: '2026-12-17',
      startTime: '18:00',
      status: 'draft',
      exercises: [makeExercise('哑铃卧推', [makeSet(99, 1)])],
    })

    const map = getLastSetsMap([draft, completed], ['哑铃卧推'])
    expect(map.get('哑铃卧推')).toHaveLength(1)
    expect(map.get('哑铃卧推')?.[0]?.weight).toBe(20)
    expect(map.get('哑铃卧推')?.[0]?.reps).toBe(10)
  })

  it('上次训练里不完整的组不会被当成成绩带出', () => {
    const completed = makeWorkout({
      exercises: [makeExercise('深蹲', [makeSet(60, null), makeSet(70, 5)])],
    })
    const map = getLastSetsMap([completed], ['深蹲'])
    expect(map.get('深蹲')).toHaveLength(1)
    expect(map.get('深蹲')?.[0]?.weight).toBe(70)
  })

  it('同一训练里的多个同名动作会合并带出', () => {
    const completed = makeWorkout({
      exercises: [
        makeExercise('哑铃卧推', [makeSet(20, 10)]),
        makeExercise('哑铃卧推', [makeSet(22.5, 8)]),
      ],
    })
    const map = getLastSetsMap([completed], ['哑铃卧推'])
    expect(map.get('哑铃卧推')?.map((s) => s.weight)).toEqual([20, 22.5])
  })
})

describe('常用动作排序', () => {
  it('draft 不影响常用动作排序', () => {
    const completed = makeWorkout({
      date: '2026-12-10',
      exercises: [makeExercise('深蹲', [makeSet(80, 5), makeSet(80, 5)])],
    })
    const draft = makeWorkout({
      date: '2026-12-17',
      status: 'draft',
      exercises: [
        makeExercise('卧推', [
          makeSet(100, 10),
          makeSet(100, 10),
          makeSet(100, 10),
          makeSet(100, 10),
        ]),
      ],
    })

    const usage = computeExerciseUsage([draft, completed])
    expect(usage).toHaveLength(1)
    expect(usage[0]?.name).toBe('深蹲')
    expect(usage[0]?.sets).toBe(2)
    expect(usage[0]?.sessions).toBe(1)
  })

  it('同一训练中重复的同名动作只算一次训练，但组数全部合并', () => {
    const workout = makeWorkout({
      exercises: [
        makeExercise('哑铃卧推', [makeSet(20, 10), makeSet(20, 10)]),
        makeExercise('哑铃卧推', [makeSet(22.5, 8)]),
      ],
    })
    const usage = computeExerciseUsage([workout])
    expect(usage).toHaveLength(1)
    expect(usage[0]?.sessions).toBe(1)
    expect(usage[0]?.sets).toBe(3)
  })

  it('只有部分填写的组不参与频率计算', () => {
    const workout = makeWorkout({
      exercises: [makeExercise('深蹲', [makeSet(80, null), makeSet(null, 5)])],
    })
    expect(computeExerciseUsage([workout])).toHaveLength(0)
  })
})
