import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ExercisePicker } from '../components/ExercisePicker'
import { ConfirmDialog } from '../components/Common'
import { SetRow } from '../components/SetRow'
import { useApp } from '../context/AppContext'
import { createSet, createSets, createWorkout, createWorkoutExercise } from '../lib/factories'
import { getLastSetsMap } from '../db/queries'
import { fmtNum } from '../lib/utils'
import { hasSetData, workoutSets, workoutVolume } from '../lib/stats'
import type { Workout, WorkoutSet } from '../types'

export function WorkoutPage() {
  const navigate = useNavigate()
  const {
    exercises,
    plans,
    workouts,
    loading,
    activeWorkoutId,
    setActiveWorkoutId,
    saveWorkout,
    deleteWorkout,
    notify,
  } = useApp()

  const [workout, setWorkout] = useState<Workout | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmFinish, setConfirmFinish] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const loadedIdRef = useRef<string | null>(null)

  // 从本地数据库恢复正在进行的训练
  useEffect(() => {
    if (loading || !activeWorkoutId) return
    if (loadedIdRef.current === activeWorkoutId && workout) return
    const found = workouts.find((w) => w.id === activeWorkoutId)
    if (found && found.status === 'draft') {
      setWorkout(found)
      loadedIdRef.current = activeWorkoutId
    } else {
      setActiveWorkoutId(null)
      setWorkout(null)
    }
  }, [loading, activeWorkoutId, workouts, workout, setActiveWorkoutId])

  // 自动暂存：任何修改 400ms 后写入 IndexedDB，刷新/关闭都不丢
  useEffect(() => {
    if (!workout) return
    const timer = window.setTimeout(() => {
      void saveWorkout({ ...workout, updatedAt: Date.now() })
    }, 400)
    return () => window.clearTimeout(timer)
  }, [workout, saveWorkout])

  const lastSetsMap = useMemo(() => {
    if (!workout) return new Map<string, WorkoutSet[]>()
    const others = workouts.filter((w) => w.id !== workout.id)
    return getLastSetsMap(others, workout.exercises.map((e) => e.exerciseName))
  }, [workouts, workout])

  const selectedPlan = workout?.planId ? plans.find((p) => p.id === workout.planId) : null

  function patchWorkout(patch: Partial<Workout>) {
    setWorkout((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  async function startWorkout(planId: string | null) {
    const plan = planId ? plans.find((p) => p.id === planId) ?? null : null
    const w = createWorkout(plan, exercises)
    await saveWorkout(w)
    loadedIdRef.current = w.id
    setWorkout(w)
    setActiveWorkoutId(w.id)
    notify(plan ? `已按「${plan.name}」加载动作` : '已开始自由训练', 'success')
  }

  function patchSet(exIndex: number, setIndex: number, patch: Partial<WorkoutSet>) {
    setWorkout((prev) => {
      if (!prev) return prev
      const list = prev.exercises.map((ex, i) => {
        if (i !== exIndex) return ex
        const sets = ex.sets.map((s, j) => (j === setIndex ? { ...s, ...patch } : s))
        return { ...ex, sets }
      })
      return { ...prev, exercises: list }
    })
  }

  function addSet(exIndex: number) {
    setWorkout((prev) => {
      if (!prev) return prev
      const list = prev.exercises.map((ex, i) => {
        if (i !== exIndex) return ex
        const last = [...ex.sets].reverse().find(hasSetData)
        const fresh = createSet({
          weight: last?.weight ?? null,
          reps: last?.reps ?? null,
          rir: last?.rir ?? null,
        })
        return { ...ex, sets: [...ex.sets, fresh] }
      })
      return { ...prev, exercises: list }
    })
  }

  function deleteSet(exIndex: number, setIndex: number) {
    setWorkout((prev) => {
      if (!prev) return prev
      const list = prev.exercises.map((ex, i) =>
        i === exIndex ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIndex) } : ex,
      )
      return { ...prev, exercises: list }
    })
  }

  function copyPreviousSet(exIndex: number, setIndex: number) {
    setWorkout((prev) => {
      if (!prev) return prev
      const list = prev.exercises.map((ex, i) => {
        if (i !== exIndex || setIndex === 0) return ex
        const source = ex.sets[setIndex - 1]
        const sets = ex.sets.map((s, j) =>
          j === setIndex
            ? createSet({ weight: source.weight, reps: source.reps, rir: source.rir })
            : s,
        )
        return { ...ex, sets }
      })
      return { ...prev, exercises: list }
    })
  }

  function addExercise(exerciseId: string) {
    const ex = exercises.find((e) => e.id === exerciseId)
    if (!ex) return
    const last = lastSetsMap.get(ex.name) ?? []
    const sets = last.length
      ? last.map((s) => createSet({ weight: s.weight, reps: s.reps, rir: s.rir }))
      : createSets(3)
    setWorkout((prev) =>
      prev ? { ...prev, exercises: [...prev.exercises, createWorkoutExercise(ex.name, ex.id, 0)].map((item, i, arr) => (i === arr.length - 1 ? { ...item, sets } : item)) } : prev,
    )
    notify(`已添加「${ex.name}」${last.length ? '，并带出上次成绩' : ''}`, 'success')
  }

  function removeExercise(index: number) {
    setWorkout((prev) =>
      prev ? { ...prev, exercises: prev.exercises.filter((_, i) => i !== index) } : prev,
    )
  }

  function moveExercise(index: number, direction: -1 | 1) {
    setWorkout((prev) => {
      if (!prev) return prev
      const target = index + direction
      if (target < 0 || target >= prev.exercises.length) return prev
      const list = [...prev.exercises]
      const [item] = list.splice(index, 1)
      list.splice(target, 0, item)
      return { ...prev, exercises: list }
    })
  }

  async function finishWorkout() {
    if (!workout) return
    const completed: Workout = { ...workout, status: 'completed', updatedAt: Date.now() }
    await saveWorkout(completed)
    setActiveWorkoutId(null)
    loadedIdRef.current = null
    setWorkout(null)
    setConfirmFinish(false)
    notify('训练已保存', 'success')
    navigate(`/history/${completed.id}`)
  }

  async function discardWorkout() {
    if (!workout) return
    await deleteWorkout(workout.id)
    setActiveWorkoutId(null)
    loadedIdRef.current = null
    setWorkout(null)
    setConfirmDiscard(false)
    notify('已放弃这次训练', 'info')
    navigate('/')
  }

  // ---------- 尚未开始：选择计划或自由训练 ----------
  if (!workout || loading) {
    return (
      <div className="space-y-4">
        <div className="card p-5">
          <h2 className="text-lg font-bold text-slate-900">开始训练</h2>
          <p className="mt-1 text-sm text-slate-500">选择一个计划快速载入动作，或直接自由训练。记录会实时保存在本机。</p>
        </div>

        {activeWorkoutId && loading && (
          <div className="card p-5 text-sm text-slate-500">正在恢复上次的训练记录…</div>
        )}

        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">按计划开始</h3>
          {plans.length === 0 ? (
            <div className="card p-4 text-sm text-slate-500">
              还没有训练计划。你可以先去「计划」页面创建，或直接使用下方的自由训练。
            </div>
          ) : (
            <div className="space-y-2">
              {plans.map((plan) => (
                <button
                  key={plan.id}
                  onClick={() => void startWorkout(plan.id)}
                  className="card flex w-full items-center gap-3 p-4 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Icon name="dumbbell" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-slate-800">{plan.name}</span>
                    <span className="block text-xs text-slate-500">{plan.exercises.length} 个动作</span>
                  </span>
                  <Icon name="chevronRight" className="h-5 w-5 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </section>

        <button
          onClick={() => void startWorkout(null)}
          className="card flex w-full items-center gap-3 border-dashed p-4 text-left transition-colors hover:border-brand-300 hover:bg-brand-50/40"
        >
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="plus" />
          </span>
          <span className="flex-1">
            <span className="block font-semibold text-slate-800">自由训练</span>
            <span className="block text-xs text-slate-500">不按计划，临时选择动作</span>
          </span>
          <Icon name="chevronRight" className="h-5 w-5 text-slate-400" />
        </button>
      </div>
    )
  }

  // ---------- 训练进行中 ----------
  return (
    <div className="space-y-4 pb-4">
      {/* 概览卡 */}
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1.5 text-slate-600">
            <Icon name="calendar" className="h-3.5 w-3.5" />
            <input
              type="date"
              className="bg-transparent outline-none"
              value={workout.date}
              onChange={(e) => patchWorkout({ date: e.target.value })}
            />
          </label>
          <label className="flex items-center gap-1 rounded-lg bg-slate-50 px-2 py-1.5 text-slate-600">
            <Icon name="clock" className="h-3.5 w-3.5" />
            <input
              type="time"
              className="bg-transparent outline-none"
              value={workout.startTime}
              onChange={(e) => patchWorkout({ startTime: e.target.value })}
            />
          </label>
          {workout.planName && <span className="badge bg-brand-50 text-brand-700">{workout.planName}</span>}
          <span className="badge">{workoutSets(workout)} 组</span>
          <span className="badge">{fmtNum(workoutVolume(workout), 0)} kg 训练量</span>
        </div>
        <input
          className="input mt-3"
          placeholder="本次训练备注（可选）"
          value={workout.note}
          onChange={(e) => patchWorkout({ note: e.target.value })}
        />
      </div>

      {/* 动作列表 */}
      {workout.exercises.length === 0 && (
        <div className="card p-8 text-center text-sm text-slate-500">还没有动作，点击下方按钮添加。</div>
      )}

      {workout.exercises.map((ex, exIndex) => {
        const planEx = selectedPlan?.exercises.find((pe) => pe.exerciseId === ex.exerciseId)
        const targetText = planEx
          ? `目标 ${planEx.targetSets} 组 × ${
              planEx.targetRepsMin !== null && planEx.targetRepsMax !== null
                ? planEx.targetRepsMin === planEx.targetRepsMax
                  ? planEx.targetRepsMin
                  : `${planEx.targetRepsMin}-${planEx.targetRepsMax}`
                : '不限'
            } 次`
          : null
        const lastSets = lastSetsMap.get(ex.exerciseName)

        return (
          <section key={`${ex.exerciseId}-${exIndex}`} className="card p-3.5">
            <div className="mb-3 flex items-start gap-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                {exIndex + 1}
              </span>
              <div className="min-w-0 flex-1">
                <h3 className="truncate font-bold text-slate-900">{ex.exerciseName}</h3>
                <p className="text-[11px] text-slate-500">
                  {targetText ?? '自由添加'}
                  {lastSets && lastSets.length > 0 && ` · 上次 ${fmtNum(lastSets[0]?.weight)}kg × ${fmtNum(lastSets[0]?.reps)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-0.5">
                <button onClick={() => moveExercise(exIndex, -1)} disabled={exIndex === 0} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="上移">
                  <Icon name="chevronDown" className="h-4 w-4 rotate-180" />
                </button>
                <button onClick={() => moveExercise(exIndex, 1)} disabled={exIndex === workout.exercises.length - 1} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="下移">
                  <Icon name="chevronDown" className="h-4 w-4" />
                </button>
                <button onClick={() => removeExercise(exIndex)} className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" aria-label="删除动作">
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {ex.sets.map((set, setIndex) => (
                <SetRow
                  key={set.id}
                  set={set}
                  index={setIndex}
                  lastSet={lastSets?.[setIndex] ?? lastSets?.[lastSets.length - 1]}
                  onChange={(patch) => patchSet(exIndex, setIndex, patch)}
                  onDelete={() => deleteSet(exIndex, setIndex)}
                  onCopy={() => copyPreviousSet(exIndex, setIndex)}
                />
              ))}
            </div>

            <button
              onClick={() => addSet(exIndex)}
              className="mt-2 flex w-full items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 py-2.5 text-sm font-medium text-slate-500 transition-colors hover:border-brand-400 hover:text-brand-600"
            >
              <Icon name="plus" className="h-4 w-4" /> 增加一组
            </button>
          </section>
        )
      })}

      <button onClick={() => setPickerOpen(true)} className="btn-secondary w-full">
        <Icon name="plus" className="h-4 w-4" /> 添加动作
      </button>

      {/* 底部操作栏 */}
      <div className="sticky bottom-20 z-20 -mx-4 flex gap-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:bottom-0">
        <button className="btn-secondary flex-1" onClick={() => setConfirmDiscard(true)}>
          放弃
        </button>
        <button className="btn-primary flex-[2]" onClick={() => setConfirmFinish(true)}>
          <Icon name="check" className="h-4 w-4" /> 完成并保存
        </button>
      </div>

      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(exercise) => addExercise(exercise.id)}
      />

      <ConfirmDialog
        open={confirmFinish}
        title="完成训练"
        message={`将保存 ${workoutSets(workout)} 组、训练量 ${fmtNum(workoutVolume(workout), 0)} kg 的记录。空组不会被计入。`}
        confirmText="保存训练"
        onConfirm={() => void finishWorkout()}
        onCancel={() => setConfirmFinish(false)}
      />
      <ConfirmDialog
        open={confirmDiscard}
        title="放弃这次训练"
        message="这次训练的所有记录将被删除，无法恢复。确定要放弃吗？"
        confirmText="放弃"
        danger
        onConfirm={() => void discardWorkout()}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>
  )
}
