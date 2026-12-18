import { validateBackup, restoreBackup } from '../backup'
import { db } from '../../db/database'
import { makeBackup, makeWorkout } from '../../test/fixtures'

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
