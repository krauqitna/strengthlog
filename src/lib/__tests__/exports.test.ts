import { serializeWorkoutsExport, buildWorkoutsExport, toImportedWorkout } from '../workoutsExport'
import { makeWorkout, makeExercise, makeSet } from '../../test/fixtures'

describe('训练记录 JSON 导出', () => {
  const w = makeWorkout({
    id: 'w1',
    date: '2026-12-18',
    startTime: '10:30',
    planName: '上推下拉',
    note: '状态不错',
    exercises: [
      makeExercise('哑铃卧推', [makeSet(20, 10, 2), makeSet(22.5, 8, 1)], 'ex-1'),
      makeExercise('深蹲', [makeSet(60, 5, 0)], 'ex-8'),
    ],
  })

  it('导出内容是合法完整 JSON', () => {
    const text = serializeWorkoutsExport([w])
    expect(() => JSON.parse(text)).not.toThrow()
    const parsed = JSON.parse(text)
    expect(parsed.type).toBe('workouts')
    expect(parsed.schemaVersion).toBe(1)
    expect(Array.isArray(parsed.workouts)).toBe(true)
  })

  it('包含日期、动作、组、重量、次数、RIR、备注等必要字段', () => {
    const imported = toImportedWorkout(w)
    expect(imported.date).toBe('2026-12-18')
    expect(imported.startTime).toBe('10:30')
    expect(imported.planName).toBe('上推下拉')
    expect(imported.note).toBe('状态不错')
    expect(imported.exercises).toHaveLength(2)
    expect(imported.exercises[0].name).toBe('哑铃卧推')
    expect(imported.exercises[0].sets[0]).toEqual({ weight: 20, reps: 10, rir: 2 })
  })

  it('导出格式与剪贴板导入格式兼容（每条可被导入器识别）', () => {
    const payload = buildWorkoutsExport([w])
    const one = payload.workouts[0]
    expect(one.type).toBe('workout')
    expect(one.schemaVersion).toBe(1)
  })

  it('空组与 null 值原样保留，不改变字段含义', () => {
    const draft = makeWorkout({
      exercises: [makeExercise('卧推', [makeSet(null, null, null), makeSet(30, 8, null)])],
    })
    const imported = toImportedWorkout(draft)
    expect(imported.exercises[0].sets[0]).toEqual({ weight: null, reps: null, rir: null })
    expect(imported.exercises[0].sets[1]).toEqual({ weight: 30, reps: 8, rir: null })
  })

  it('多条记录全部导出，draft 也包含', () => {
    const draft = makeWorkout({ id: 'w2', status: 'draft' })
    const payload = buildWorkoutsExport([w, draft])
    expect(payload.workouts).toHaveLength(2)
  })
})

describe('剪贴板复制降级', () => {
  it('writeText 不存在时返回失败（触发 UI 降级）', async () => {
    const { copyTextToClipboard } = await import('../clipboard')
    const original = globalThis.navigator?.clipboard
    // 模拟不支持 clipboard 的环境
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: undefined,
    })
    const result = await copyTextToClipboard('{}')
    expect(result.ok).toBe(false)
    expect(result.error).toContain('不支持')
    // 恢复
    if (original !== undefined) {
      Object.defineProperty(globalThis.navigator, 'clipboard', { configurable: true, value: original })
    }
  })

  it('writeText 成功时返回成功', async () => {
    const { copyTextToClipboard } = await import('../clipboard')
    const mockWrite = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: mockWrite },
    })
    const result = await copyTextToClipboard('{"a":1}')
    expect(result.ok).toBe(true)
    expect(mockWrite).toHaveBeenCalledWith('{"a":1}')
  })

  it('writeText 抛错时返回失败信息', async () => {
    const { copyTextToClipboard } = await import('../clipboard')
    Object.defineProperty(globalThis.navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockRejectedValue(new Error('权限被拒绝')) },
    })
    const result = await copyTextToClipboard('{}')
    expect(result.ok).toBe(false)
    expect(result.error).toContain('权限被拒绝')
  })
})
