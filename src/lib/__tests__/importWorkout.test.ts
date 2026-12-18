import { buildImportWorkout, parseImport } from '../importWorkout'
import { makeExerciseRecord } from '../../test/fixtures'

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
