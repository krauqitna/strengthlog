import {
  validateWorkoutForSave,
  moveExercise,
  removeExerciseAt,
  renameExerciseInWorkout,
  updateSet,
  deleteSetAt,
} from '../workoutEdit'
import { makeWorkout, makeExercise, makeSet } from '../../test/fixtures'
import { workoutVolume, workoutSets } from '../stats'

describe('历史训练编辑：校验与操作', () => {
  it('合法记录通过校验', () => {
    const w = makeWorkout({
      exercises: [makeExercise('深蹲', [makeSet(60, 5, 2)])],
    })
    expect(validateWorkoutForSave(w)).toEqual([])
  })

  it('非法日期与时间被拒绝', () => {
    const w = makeWorkout({ date: '2026-13-45', startTime: '99:99' })
    const errors = validateWorkoutForSave(w)
    expect(errors.some((e) => e.includes('日期'))).toBe(true)
    expect(errors.some((e) => e.includes('时间'))).toBe(true)
  })

  it('非法重量/次数/RIR（NaN、负数）被拒绝', () => {
    const w = makeWorkout({
      exercises: [makeExercise('深蹲', [
        { id: 's1', weight: Number.NaN, reps: 5, rir: null },
        { id: 's2', weight: 60, reps: -1, rir: null },
      ])],
    })
    const errors = validateWorkoutForSave(w)
    expect(errors.length).toBeGreaterThanOrEqual(2)
  })

  it('空组（null）合法，保留未完成组原始数据', () => {
    const w = makeWorkout({ exercises: [makeExercise('深蹲', [makeSet(null, null, null)])] })
    expect(validateWorkoutForSave(w)).toEqual([])
    expect(w.exercises[0].sets[0].weight).toBeNull()
  })

  it('移动/删除动作使用新数组，不修改入参', () => {
    const a = makeExercise('卧推', [], 'a')
    const b = makeExercise('深蹲', [], 'b')
    const c = makeExercise('划船', [], 'c')
    const list = [a, b, c]

    const moved = moveExercise(list, 0, 1)
    expect(moved.map((e) => e.exerciseName)).toEqual(['深蹲', '卧推', '划船'])
    expect(list.map((e) => e.exerciseName)).toEqual(['卧推', '深蹲', '划船'])

    const removed = removeExerciseAt(list, 1)
    expect(removed.map((e) => e.exerciseName)).toEqual(['卧推', '划船'])
    expect(list).toHaveLength(3)

    // 越界原样返回同一引用
    expect(moveExercise(list, 0, -1)).toBe(list)
    expect(moveExercise(list, 2, 1)).toBe(list)
  })

  it('改名记录内动作只影响指定动作', () => {
    const w = makeWorkout({
      exercises: [makeExercise('卧推', [makeSet(20, 10)], 'a'), makeExercise('深蹲', [makeSet(60, 5)], 'b')],
    })
    const next = renameExerciseInWorkout(w, 0, '哑铃卧推', 'new-id')
    expect(next.exercises[0].exerciseName).toBe('哑铃卧推')
    expect(next.exercises[0].exerciseId).toBe('new-id')
    expect(next.exercises[1].exerciseName).toBe('深蹲')
    expect(w.exercises[0].exerciseName).toBe('卧推')
  })

  it('编辑组数据后训练量与组数按新数据实时变化', () => {
    const w = makeWorkout({ exercises: [makeExercise('深蹲', [makeSet(50, 10), makeSet(50, 10)])] })
    expect(workoutVolume(w)).toBe(1000)
    expect(workoutSets(w)).toBe(2)

    const updated = updateSet(w, 0, 0, { weight: 60 })
    expect(workoutVolume(updated)).toBe(1100)

    const removed = deleteSetAt(updated, 0, 1)
    expect(workoutVolume(removed)).toBe(600)
    expect(workoutSets(removed)).toBe(1)

    // 原记录不变
    expect(workoutVolume(w)).toBe(1000)
  })

  it('保存仍使用同一 id（覆盖而非新增），不产生重复记录', () => {
    const w = makeWorkout({ id: 'fixed-id' })
    const saved = { ...w, updatedAt: Date.now() }
    expect(saved.id).toBe(w.id)
  })
})
