import { validateBackup, restoreBackup, mergeBackup } from '../backup'
import { db } from '../../db/database'
import { makeBackup, makeWorkout, makeExerciseRecord } from '../../test/fixtures'

beforeEach(async () => {
  await db.transaction('rw', db.exercises, db.plans, db.workouts, async () => {
    await Promise.all([db.exercises.clear(), db.plans.clear(), db.workouts.clear()])
  })
})

describe('备份字段完整性校验', () => {
  it('缺少必填字段的备份被拒绝，并指出具体对象与字段', () => {
    const backup = makeBackup() as unknown as Record<string, unknown>
    const exercise = (backup.exercises as Record<string, unknown>[])[0]!
    delete exercise.muscleGroup

    const result = validateBackup(backup)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('exercises[0].muscleGroup')
  })

  it('缺少组的 RIR 字段也被拒绝', () => {
    const backup = makeBackup() as unknown as Record<string, unknown>
    const w = (backup.workouts as Record<string, unknown>[])[0]!
    const we = (w.exercises as Record<string, unknown>[])[0]!
    const s = (we.sets as Record<string, unknown>[])[0]!
    delete s.rir

    const result = validateBackup(backup)
    expect(result.ok).toBe(false)
    expect(result.error).toContain('.rir')
  })

  it('非法枚举值被拒绝', () => {
    const badKind = makeBackup() as unknown as Record<string, unknown>
    ;(badKind.exercises as Record<string, unknown>[])[0]!.kind = '不存在的类型'
    expect(validateBackup(badKind).error).toContain('kind')

    const badStatus = makeBackup() as unknown as Record<string, unknown>
    ;(badStatus.workouts as Record<string, unknown>[])[0]!.status = 'archived'
    expect(validateBackup(badStatus).error).toContain('status')
  })

  it('NaN / Infinity 被拒绝', () => {
    const backup = makeBackup() as unknown as Record<string, unknown>
    const w = (backup.workouts as Record<string, unknown>[])[0]!
    const we = (w.exercises as Record<string, unknown>[])[0]!
    ;(we.sets as Record<string, unknown>[])[0]!.weight = Number.NaN
    expect(validateBackup(backup).ok).toBe(false)
  })

  it('非法日期与时间被拒绝（与导入路径同标准）', () => {
    const badDate = makeBackup() as unknown as Record<string, unknown>
    ;(badDate.workouts as Record<string, unknown>[])[0]!.date = '2026-13-45'
    expect(validateBackup(badDate).error).toContain('date')

    const badTime = makeBackup() as unknown as Record<string, unknown>
    ;(badTime.workouts as Record<string, unknown>[])[0]!.startTime = '99:99'
    expect(validateBackup(badTime).error).toContain('startTime')
  })

  it('重复 ID 被拒绝', () => {
    const backup = makeBackup() as unknown as Record<string, unknown>
    const exercises = backup.exercises as Record<string, unknown>[]
    exercises.push({ ...exercises[0]! })
    expect(validateBackup(backup).error).toContain('id 重复')
  })

  it('合法旧备份（含 draft、悬空引用、空 exerciseId）仍然通过', () => {
    const backup = makeBackup({
      workouts: [
        makeWorkout({
          status: 'draft',
          planId: 'plan-already-deleted',
          exercises: [
            {
              exerciseId: '',
              exerciseName: '自定义徒手动作',
              sets: [{ id: 's1', weight: 0, reps: 20, rir: null }],
            },
          ],
        }),
      ],
    })
    const result = validateBackup(backup)
    expect(result.error).toBeUndefined()
    expect(result.ok).toBe(true)
  })
})

describe('备份恢复流程', () => {
  it('合法旧备份仍然可以恢复，且数据完整写入', async () => {
    const backup = makeBackup()
    const result = await restoreBackup(JSON.stringify(backup))
    expect(result.ok).toBe(true)
    expect(result.counts).toEqual({ exercises: 1, plans: 1, workouts: 1 })
    expect(await db.exercises.count()).toBe(1)
    expect(await db.plans.count()).toBe(1)
    expect(await db.workouts.count()).toBe(1)
    const restored = await db.workouts.toArray()
    expect(restored[0]?.exercises[0]?.sets[0]?.weight).toBe(20)
  })

  it('校验失败时不修改数据库', async () => {
    await db.workouts.put(makeWorkout())
    const before = await db.workouts.count()
    const bad = makeBackup() as unknown as Record<string, unknown>
    ;(bad.workouts as Record<string, unknown>[])[0]!.date = '2026-02-30'

    const result = await restoreBackup(JSON.stringify(bad))
    expect(result.ok).toBe(false)
    expect(await db.workouts.count()).toBe(before)
  })
})

describe('备份合并流程', () => {
  it('只新增本地缺失的数据，并准确报告新增/跳过数量', async () => {
    const localExercise = makeExerciseRecord({ id: 'ex-local', name: '本地动作' })
    const localWorkout = makeWorkout({ id: 'w-local' })
    await db.exercises.put(localExercise)
    await db.workouts.put(localWorkout)

    const backup = makeBackup({
      exercises: [
        localExercise,
        makeExerciseRecord({ id: 'ex-new', name: '新动作' }),
      ],
      workouts: [
        localWorkout,
        makeWorkout({ id: 'w-new', date: '2026-12-19' }),
      ],
    })

    const result = await mergeBackup(JSON.stringify(backup))
    expect(result.ok).toBe(true)
    expect(result.counts).toEqual({
      exercisesAdded: 1,
      plansAdded: 1,
      workoutsAdded: 1,
      exercisesSkipped: 1,
      plansSkipped: 0,
      workoutsSkipped: 1,
    })
    expect(await db.exercises.count()).toBe(2)
    expect(await db.plans.count()).toBe(1)
    expect(await db.workouts.count()).toBe(2)
  })

  it('同 id 的现有数据完全不被覆盖', async () => {
    const renamed = makeExerciseRecord({ id: 'ex-1', name: '我改过的名字', isFavorite: true })
    const localWorkout = makeWorkout({ id: 'w-1', note: '本地笔记' })
    await db.exercises.put(renamed)
    await db.workouts.put(localWorkout)

    const backup = makeBackup({
      exercises: [makeExerciseRecord({ id: 'ex-1', name: '原始名字', isFavorite: false })],
      plans: [],
      workouts: [makeWorkout({ id: 'w-1', note: '备份笔记', date: '2026-01-01' })],
    })

    const result = await mergeBackup(JSON.stringify(backup))
    expect(result.ok).toBe(true)
    const ex = await db.exercises.get('ex-1')
    expect(ex?.name).toBe('我改过的名字')
    expect(ex?.isFavorite).toBe(true)
    const w = await db.workouts.get('w-1')
    expect(w?.note).toBe('本地笔记')
    expect(w?.date).toBe('2026-12-18')
  })

  it('校验失败时不写入任何数据', async () => {
    await db.workouts.put(makeWorkout({ id: 'w-local' }))
    const before = await db.workouts.count()
    const bad = makeBackup() as unknown as Record<string, unknown>
    ;(bad.workouts as Record<string, unknown>[])[0]!.date = '2026-02-30'

    const result = await mergeBackup(JSON.stringify(bad))
    expect(result.ok).toBe(false)
    expect(await db.workouts.count()).toBe(before)
  })

  it('不会删除本地已有的数据', async () => {
    await db.workouts.put(makeWorkout({ id: 'w-keep' }))
    const backup = makeBackup({ exercises: [], plans: [], workouts: [] })

    const result = await mergeBackup(JSON.stringify(backup))
    expect(result.ok).toBe(true)
    expect(await db.workouts.get('w-keep')).toBeDefined()
  })
})
