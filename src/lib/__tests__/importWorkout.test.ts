import { buildImportWorkout, findWorkoutsByDate, parseImport, resolveImportMode } from '../importWorkout'
import { makeExerciseRecord } from '../../test/fixtures'
import { makeWorkout, makeExercise, makeSet } from '../../test/fixtures'

const exercises = [makeExerciseRecord({ id: 'seed-exercise-1', name: '哑铃卧推' })]

function payload(overrides: Record<string, unknown> = {}) {
  return {
    schemaVersion: 1,
    type: 'workout',
    date: '2026-12-18',
    startTime: '10:30',
    exercises: [
      { name: '哑铃卧推', sets: [{ weight: 20, reps: 10, rir: 2 }] },
    ],
    ...overrides,
  }
}

describe('剪贴板 JSON 导入校验', () => {
  it('非法日期被拒绝', () => {
    const result = parseImport(JSON.stringify(payload({ date: '2026-13-45' })), exercises)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('date')
  })

  it('非法时间被拒绝', () => {
    const result = parseImport(JSON.stringify(payload({ startTime: '99:99' })), exercises)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('startTime')
  })

  it('无法识别的动作明确提示，且不会自动写入', () => {
    const result = parseImport(
      JSON.stringify(payload({ exercises: [{ name: '未知动作XYZ', sets: [{ weight: 30, reps: 5 }] }] })),
      exercises,
    )
    expect(result.ok).toBe(true)
    expect(result.preview?.errors.some((e) => e.includes('找不到'))).toBe(true)
    expect(result.preview?.matchedExerciseIds[0]).toBeNull()
  })

  it('合法导入生成 completed 记录，日期与每组数据原样保留', () => {
    const result = parseImport(JSON.stringify(payload()), exercises)
    expect(result.ok).toBe(true)
    expect(result.preview?.errors).toEqual([])
    const workout = buildImportWorkout(result.preview!, exercises, result.preview!.matchedExerciseIds)
    expect(workout.status).toBe('completed')
    expect(workout.date).toBe('2026-12-18')
    expect(workout.exercises[0]?.sets[0]).toMatchObject({ weight: 20, reps: 10, rir: 2 })
  })
})

describe('剪贴板导入模式：新增 / 合并 / 覆盖', () => {
  function incoming(): ReturnType<typeof makeWorkout> {
    return makeWorkout({
      date: '2026-12-18',
      startTime: '10:30',
      exercises: [makeExercise('哑铃卧推', [makeSet(20, 10, 2)])],
    })
  }

  it('findWorkoutsByDate 只返回同日记录且按创建时间升序', () => {
    const older = makeWorkout({ date: '2026-12-18', createdAt: 100 })
    const newer = makeWorkout({ date: '2026-12-18', createdAt: 200 })
    const other = makeWorkout({ date: '2026-12-17', createdAt: 300 })
    expect(findWorkoutsByDate([newer, other, older], '2026-12-18').map((w) => w.createdAt)).toEqual([100, 200])
  })

  it('create 模式始终新建，不碰已有记录', () => {
    const existing = makeWorkout({ date: '2026-12-18', id: 'keep-me' })
    const result = resolveImportMode(incoming(), [existing], 'create')
    expect(result.action).toBe('created')
    expect(result.workout.id).not.toBe('keep-me')
    expect(result.target).toBeUndefined()
    expect(existing.exercises).toEqual([])
  })

  it('同日无记录时，merge 与 overwrite 都退化为新建', () => {
    for (const mode of ['merge', 'overwrite'] as const) {
      const result = resolveImportMode(incoming(), [], mode)
      expect(result.action).toBe('created')
      expect(result.target).toBeUndefined()
    }
  })

  it('merge 把同名动作的组追加到当天最新记录，保留原组', () => {
    const existing = makeWorkout({
      date: '2026-12-18', startTime: '09:00', createdAt: 100,
      exercises: [makeExercise('哑铃卧推', [makeSet(15, 8, 3)])],
    })
    const result = resolveImportMode(incoming(), [existing], 'merge')
    expect(result.action).toBe('merged')
    expect(result.workout.id).toBe(existing.id)
    expect(result.target?.setCount).toBe(1)
    expect(result.workout.exercises).toHaveLength(1)
    expect(result.workout.exercises[0].sets.map((s) => s.weight)).toEqual([15, 20])
    // 原记录对象未被修改
    expect(existing.exercises[0].sets).toHaveLength(1)
  })

  it('merge 遇到新动作时整段加入当天记录', () => {
    const existing = makeWorkout({
      date: '2026-12-18', createdAt: 100,
      exercises: [makeExercise('深蹲', [makeSet(60, 5)])],
    })
    const inc = incoming()
    const result = resolveImportMode(inc, [existing], 'merge')
    expect(result.workout.exercises.map((e) => e.exerciseName)).toEqual(['深蹲', '哑铃卧推'])
  })

  it('merge 作用于多条同日记录中的最新一条', () => {
    const old = makeWorkout({ date: '2026-12-18', createdAt: 100 })
    const latest = makeWorkout({ date: '2026-12-18', createdAt: 200, startTime: '18:00' })
    const result = resolveImportMode(incoming(), [latest, old], 'merge')
    expect(result.target?.startTime).toBe('18:00')
    expect(result.workout.id).toBe(latest.id)
  })

  it('overwrite 替换内容但保留目标 id 与 createdAt（统计连续）', () => {
    const existing = makeWorkout({
      date: '2026-12-18', createdAt: 500,
      exercises: [makeExercise('旧动作', [makeSet(1, 1)])],
      note: '旧备注',
    })
    const result = resolveImportMode(incoming(), [existing], 'overwrite')
    expect(result.action).toBe('overwritten')
    expect(result.workout.id).toBe(existing.id)
    expect(result.workout.createdAt).toBe(500)
    expect(result.workout.exercises[0].exerciseName).toBe('哑铃卧推')
    expect(result.workout.note).toBe('')
    expect(result.target?.exerciseCount).toBe(1)
    // 原记录未被修改
    expect(existing.exercises[0].exerciseName).toBe('旧动作')
  })
})
