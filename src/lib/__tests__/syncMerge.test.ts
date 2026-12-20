import { mergeSnapshots, mergeTombstones, type Tombstone } from '../syncMerge'
import { makeBackup, makeExerciseRecord, makeWorkout, makeExercise, makeSet } from '../../test/fixtures'

describe('同步合并逻辑', () => {
  it('双方独有的记录都保留，同 id 取时间戳较新的版本', () => {
    const local = makeBackup({
      exercises: [
        makeExerciseRecord({ id: 'ex-a', name: '本机动作', createdAt: 100, updatedAt: 200 }),
      ],
      plans: [],
      workouts: [],
    })
    const remote = makeBackup({
      exercises: [
        makeExerciseRecord({ id: 'ex-a', name: '服务器动作', createdAt: 100, updatedAt: 300 }),
        makeExerciseRecord({ id: 'ex-b', name: '服务器独有', createdAt: 100, updatedAt: 100 }),
      ],
      plans: [],
      workouts: [],
    })

    const result = mergeSnapshots(local, remote, [], [])
    expect(result.data.exercises).toHaveLength(2)
    expect(result.data.exercises.find((e) => e.id === 'ex-a')?.name).toBe('服务器动作')
    expect(result.data.exercises.find((e) => e.id === 'ex-b')?.name).toBe('服务器独有')
  })

  it('缺失 updatedAt 时回退 createdAt 比较', () => {
    const local = makeBackup({
      exercises: [makeExerciseRecord({ id: 'ex-a', name: '旧记录', createdAt: 500 })],
      plans: [],
      workouts: [],
    })
    const remote = makeBackup({
      exercises: [makeExerciseRecord({ id: 'ex-a', name: '新记录', createdAt: 900 })],
      plans: [],
      workouts: [],
    })

    const result = mergeSnapshots(local, remote, [], [])
    expect(result.data.exercises).toHaveLength(1)
    expect(result.data.exercises[0]?.name).toBe('新记录')
  })

  it('训练记录按 id 合并，不同记录不互相覆盖', () => {
    const local = makeBackup({
      exercises: [],
      plans: [],
      workouts: [
        makeWorkout({
          id: 'w-local',
          date: '2026-12-18',
          updatedAt: 200,
          exercises: [makeExercise('深蹲', [makeSet(80, 5)])],
        }),
      ],
    })
    const remote = makeBackup({
      exercises: [],
      plans: [],
      workouts: [
        makeWorkout({
          id: 'w-remote',
          date: '2026-12-19',
          updatedAt: 100,
          exercises: [makeExercise('卧推', [makeSet(60, 8)])],
        }),
      ],
    })

    const result = mergeSnapshots(local, remote, [], [])
    expect(result.data.workouts).toHaveLength(2)
  })

  it('墓碑晚于记录时间戳时删除生效', () => {
    const local = makeBackup({ exercises: [], plans: [], workouts: [] })
    const remote = makeBackup({
      exercises: [],
      plans: [],
      workouts: [makeWorkout({ id: 'w-deleted', updatedAt: 100 })],
    })
    const tombstones: Tombstone[] = [{ kind: 'workout', id: 'w-deleted', at: 200 }]

    const result = mergeSnapshots(local, remote, tombstones, [])
    expect(result.data.workouts).toHaveLength(0)
  })

  it('删除后又被更新的记录不会被墓碑误删', () => {
    const local = makeBackup({
      exercises: [],
      plans: [],
      workouts: [makeWorkout({ id: 'w-1', updatedAt: 300 })],
    })
    const remote = makeBackup({ exercises: [], plans: [], workouts: [] })
    const tombstones: Tombstone[] = [{ kind: 'workout', id: 'w-1', at: 200 }]

    const result = mergeSnapshots(local, remote, tombstones, [])
    expect(result.data.workouts).toHaveLength(1)
  })

  it('多端墓碑合并后保留最新时间且不重复', () => {
    const a: Tombstone[] = [{ kind: 'plan', id: 'p-1', at: 100 }]
    const b: Tombstone[] = [
      { kind: 'plan', id: 'p-1', at: 300 },
      { kind: 'exercise', id: 'e-1', at: 200 },
    ]
    const result = mergeTombstones(a, b)
    expect(result).toHaveLength(2)
    expect(result.find((t) => t.id === 'p-1')?.at).toBe(300)
  })

  it('合并结果稳定：同一组输入重复合并不会新增记录', () => {
    const a = makeBackup({
      exercises: [makeExerciseRecord({ id: 'ex-1', createdAt: 100, updatedAt: 200 })],
      plans: [],
      workouts: [makeWorkout({ id: 'w-1', updatedAt: 200 })],
    })
    const b = makeBackup({
      exercises: [],
      plans: [],
      workouts: [makeWorkout({ id: 'w-2', updatedAt: 100 })],
    })

    const first = mergeSnapshots(a, b, [], [])
    const second = mergeSnapshots(first.data, b, first.tombstones, [])
    expect(second.data.exercises).toHaveLength(first.data.exercises.length)
    expect(second.data.workouts).toHaveLength(first.data.workouts.length)
  })
})
