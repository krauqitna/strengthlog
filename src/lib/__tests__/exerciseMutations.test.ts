import { renameExerciseInData, countWorkoutsReferencing } from '../exerciseMutations'
import { makeExerciseRecord, makeWorkout, makeExercise, makeSet } from '../../test/fixtures'
import { exerciseSeries, exerciseMaxWeight, volumeByExercise } from '../stats'

describe('动作改名同步（按 exerciseId 关联历史）', () => {
  const ex = makeExerciseRecord({ id: 'ex-1', name: '哑铃卧推' })

  it('同步所有历史记录的快照名称，只改名称不改训练数据', () => {
    const w1 = makeWorkout({
      id: 'w1',
      exercises: [makeExercise('哑铃卧推', [makeSet(20, 10, 2)], 'ex-1')],
    })
    const w2 = makeWorkout({
      id: 'w2', date: '2026-12-20',
      exercises: [
        makeExercise('哑铃卧推', [makeSet(22.5, 8, 1)], 'ex-1'),
        makeExercise('深蹲', [makeSet(60, 5, 2)], 'ex-8'),
      ],
    })
    const originalFirstSet = { ...w1.exercises[0].sets[0] }

    const result = renameExerciseInData([ex], [], [w1, w2], 'ex-1', '哑铃平板卧推')

    expect(result.exercises[0].name).toBe('哑铃平板卧推')
    // 记录 1 已改名
    expect(result.workouts[0].exercises[0].exerciseName).toBe('哑铃平板卧推')
    // 记录 2 里该动作改名，其他动作不变
    expect(result.workouts[1].exercises[0].exerciseName).toBe('哑铃平板卧推')
    expect(result.workouts[1].exercises[1].exerciseName).toBe('深蹲')
    // 训练数据原样保留
    expect(result.workouts[0].exercises[0].sets[0]).toEqual(originalFirstSet)
    // 不修改入参
    expect(w1.exercises[0].exerciseName).toBe('哑铃卧推')
  })

  it('exerciseId 为空的历史记录不被误改', () => {
    const w = makeWorkout({
      exercises: [makeExercise('哑铃卧推', [makeSet(20, 10)], '')],
    })
    const result = renameExerciseInData([ex], [], [w], 'ex-1', '新名字')
    expect(result.workouts[0].exercises[0].exerciseName).toBe('哑铃卧推')
  })

  it('改名为空或 id 为空时不产生任何变化', () => {
    const w = makeWorkout({ exercises: [makeExercise('哑铃卧推', [makeSet(20, 10)], 'ex-1')] })
    expect(renameExerciseInData([ex], [], [w], 'ex-1', '   ').workouts[0].exercises[0].exerciseName).toBe('哑铃卧推')
    expect(renameExerciseInData([ex], [], [w], '', '新名字').workouts[0].exercises[0].exerciseName).toBe('哑铃卧推')
  })

  it('改名后历史统计仍然连续（最大重量、趋势、训练量不拆分）', () => {
    const w1 = makeWorkout({
      id: 'w1', date: '2026-12-10',
      exercises: [makeExercise('哑铃卧推', [makeSet(20, 10), makeSet(22.5, 8)], 'ex-1')],
    })
    const w2 = makeWorkout({
      id: 'w2', date: '2026-12-20',
      exercises: [makeExercise('哑铃卧推', [makeSet(25, 6)], 'ex-1')],
    })
    const before = {
      max: exerciseMaxWeight([w1, w2], '哑铃卧推'),
      points: exerciseSeries([w1, w2], '哑铃卧推').length,
      volume: volumeByExercise([w1, w2]).find((x) => x.name === '哑铃卧推')?.volume ?? 0,
    }
    const result = renameExerciseInData([ex], [], [w1, w2], 'ex-1', '哑铃平板卧推')
    const after = {
      max: exerciseMaxWeight(result.workouts, '哑铃平板卧推'),
      points: exerciseSeries(result.workouts, '哑铃平板卧推').length,
      volume: volumeByExercise(result.workouts).find((x) => x.name === '哑铃平板卧推')?.volume ?? 0,
    }
    expect(after).toEqual(before)
    // 旧名字下不再有统计（数据整体迁移，没有拆成两个动作）
    expect(volumeByExercise(result.workouts).find((x) => x.name === '哑铃卧推')).toBeUndefined()
  })

  it('countWorkoutsReferencing 正确统计关联记录数', () => {
    const w1 = makeWorkout({ exercises: [makeExercise('哑铃卧推', [], 'ex-1')] })
    const w2 = makeWorkout({ exercises: [makeExercise('深蹲', [], 'ex-8')] })
    const w3 = makeWorkout({ exercises: [makeExercise('哑铃卧推', [], 'ex-1'), makeExercise('哑铃卧推', [], 'ex-1')] })
    expect(countWorkoutsReferencing([w1, w2, w3], 'ex-1')).toBe(2)
  })

  it('改名不影响收藏状态与部位关联', () => {
    const fav = makeExerciseRecord({
      id: 'ex-1', name: '哑铃卧推', isFavorite: true,
      primaryMuscles: ['中胸'], secondaryMuscles: ['大臂'], aliases: ['db bench'],
    })
    const result = renameExerciseInData([fav], [], [], 'ex-1', '哑铃平板卧推')
    expect(result.exercises[0].isFavorite).toBe(true)
    expect(result.exercises[0].primaryMuscles).toEqual(['中胸'])
    expect(result.exercises[0].secondaryMuscles).toEqual(['大臂'])
    expect(result.exercises[0].aliases).toEqual(['db bench'])
  })
})

describe('扩充动作库数据（部位关联与兼容性）', () => {
  it('原 16 个 seed 动作的 id 与名称保持不变', async () => {
    const { buildInitialExercises } = await import('../../data/seed')
    const all = buildInitialExercises()
    const originals: [string, string][] = [
      ['seed-exercise-1', '哑铃卧推'],
      ['seed-exercise-2', '上斜哑铃卧推'],
      ['seed-exercise-3', '杠铃卧推'],
      ['seed-exercise-4', '引体向上'],
      ['seed-exercise-5', '高位下拉'],
      ['seed-exercise-6', '坐姿划船'],
      ['seed-exercise-7', '哑铃侧平举'],
      ['seed-exercise-8', '深蹲'],
      ['seed-exercise-9', '罗马尼亚硬拉'],
      ['seed-exercise-10', '单腿罗马尼亚硬拉'],
      ['seed-exercise-11', '保加利亚分腿蹲'],
      ['seed-exercise-12', '臀推'],
      ['seed-exercise-13', '山羊挺身'],
      ['seed-exercise-14', '髋外展'],
      ['seed-exercise-15', '站姿提踵'],
      ['seed-exercise-16', '坐姿提踵'],
    ]
    for (const [id, name] of originals) {
      expect(all.find((e) => e.id === id)?.name).toBe(name)
    }
  })

  it('动作库足够丰富，且每个动作有合法部位标签', async () => {
    const { buildInitialExercises } = await import('../../data/seed')
    const { MUSCLE_GROUPS } = await import('../../types')
    const all = buildInitialExercises()
    expect(all.length).toBeGreaterThan(60)
    for (const e of all) {
      expect(e.primaryMuscles).toBeDefined()
      for (const g of e.primaryMuscles ?? []) {
        expect(MUSCLE_GROUPS as readonly string[]).toContain(g)
      }
      for (const g of e.secondaryMuscles ?? []) {
        expect(MUSCLE_GROUPS as readonly string[]).toContain(g)
      }
    }
  })

  it('一个动作可关联多个主要部位', async () => {
    const { buildInitialExercises } = await import('../../data/seed')
    const all = buildInitialExercises()
    const deadlift = all.find((e) => e.name === '硬拉')
    expect(deadlift?.primaryMuscles?.length).toBeGreaterThan(1)
    expect(deadlift?.primaryMuscles).toContain('臀')
    expect(deadlift?.primaryMuscles).toContain('腿')
  })

  it('新增动作函数只返回 id>=17 的动作（迁移不覆盖原 16 个）', async () => {
    const { buildAddedExercises } = await import('../../data/seed')
    const added = buildAddedExercises()
    expect(added.length).toBeGreaterThan(0)
    expect(added.every((e) => Number(e.id.replace('seed-exercise-', '')) >= 17)).toBe(true)
    expect(added.some((e) => e.id === 'seed-exercise-1')).toBe(false)
  })
})
