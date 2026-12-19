import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ConfirmDialog, EmptyState, Modal } from '../components/Common'
import { ExercisePicker } from '../components/ExercisePicker'
import { SetRow } from '../components/SetRow'
import { useApp } from '../context/AppContext'
import { createSet, createSets, createWorkoutExercise } from '../lib/factories'
import { fmtNum } from '../lib/utils'
import { hasSetData, workoutSets, workoutVolume } from '../lib/stats'
import {
  deleteSetAt,
  moveExercise,
  removeExerciseAt,
  renameExerciseInWorkout,
  updateSet,
  validateWorkoutForSave,
} from '../lib/workoutEdit'
import type { Workout, WorkoutSet } from '../types'

export function WorkoutDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { workouts, exercises, saveWorkout, deleteWorkout, setActiveWorkoutId, notify } = useApp()
  const original = workouts.find((w) => w.id === id)

  const [workout, setWorkout] = useState<Workout | null>(original ?? null)
  const [editing, setEditing] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [renameIndex, setRenameIndex] = useState<number | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [validationErrors, setValidationErrors] = useState<string[]>([])

  useEffect(() => {
    if (!workout && original) setWorkout(original)
  }, [original, workout])

  if (!original && !workout) {
    return <EmptyState icon="calendar" title="找不到这条训练记录" description="它可能已被删除。" />
  }
  if (!workout) return null

  function patch(p: Partial<Workout>) {
    setWorkout((prev) => (prev ? { ...prev, ...p } : prev))
  }

  function addSet(exIndex: number) {
    setWorkout((prev) => {
      if (!prev) return prev
      const ex = prev.exercises[exIndex]
      const last = [...ex.sets].reverse().find(hasSetData)
      return {
        ...prev,
        exercises: prev.exercises.map((e, i) =>
          i === exIndex
            ? { ...e, sets: [...e.sets, createSet({ weight: last?.weight ?? null, reps: last?.reps ?? null, rir: last?.rir ?? null })] }
            : e,
        ),
      }
    })
  }

  function copyPrevious(exIndex: number, setIndex: number) {
    if (setIndex === 0) return
    setWorkout((prev) => {
      if (!prev) return prev
      const src = prev.exercises[exIndex].sets[setIndex - 1]
      return updateSet(prev, exIndex, setIndex, { weight: src.weight, reps: src.reps, rir: src.rir })
    })
  }

  function addExercise(exerciseId: string) {
    const ex = exercises.find((e) => e.id === exerciseId)
    if (!ex || !workout) return
    if (workout.exercises.some((item) => item.exerciseName === ex.name)) {
      notify('这个动作已经在记录里了', 'error')
      return
    }
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: [...prev.exercises, { ...createWorkoutExercise(ex.name, ex.id), sets: createSets(3) }],
    } : prev)
  }

  async function handleSave() {
    if (!workout) return
    const errors = validateWorkoutForSave(workout)
    setValidationErrors(errors)
    if (errors.length > 0) {
      notify(`保存失败：${errors[0]}`, 'error')
      return
    }
    // putWorkout 使用同一 id 覆盖，不会产生重复记录
    await saveWorkout({ ...workout, updatedAt: Date.now() })
    setEditing(false)
    setValidationErrors([])
    notify('修改已保存，统计数据已更新', 'success')
  }

  function handleCancel() {
    if (original) setWorkout(original)
    setEditing(false)
    setValidationErrors([])
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {editing ? (
            <>
              <input type="date" className="input w-auto py-1.5" value={workout.date} onChange={(e) => patch({ date: e.target.value })} />
              <input type="time" className="input w-auto py-1.5" value={workout.startTime} onChange={(e) => patch({ startTime: e.target.value })} />
            </>
          ) : (
            <>
              <span className="badge bg-brand-50 text-brand-700">{workout.date}</span>
              <span className="badge"><Icon name="clock" className="mr-1 h-3 w-3" />{workout.startTime}</span>
            </>
          )}
          {workout.planName && <span className="badge">{workout.planName}</span>}
          <span className={`badge ${workout.status === 'draft' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}`}>
            {workout.status === 'draft' ? '暂存' : '已完成'}
          </span>
        </div>
        {editing ? (
          <input className="input mt-3" placeholder="本次训练备注（可选）" value={workout.note} onChange={(e) => patch({ note: e.target.value })} />
        ) : (
          workout.note && <p className="mt-3 rounded-lg bg-slate-50 p-2.5 text-xs text-slate-600">{workout.note}</p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-center">
          <div><p className="text-lg font-bold text-slate-900">{workoutSets(workout)}</p><p className="text-[11px] text-slate-500">完成组数</p></div>
          <div><p className="text-lg font-bold text-slate-900">{fmtNum(workoutVolume(workout), 0)}</p><p className="text-[11px] text-slate-500">训练量 kg</p></div>
        </div>
      </div>

      {validationErrors.length > 0 && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
          <p className="font-bold">请先修正以下问题：</p>
          <ul className="mt-1 list-inside list-disc space-y-0.5">
            {validationErrors.slice(0, 6).map((e, i) => <li key={i}>{e}</li>)}
            {validationErrors.length > 6 && <li>…还有 {validationErrors.length - 6} 项</li>}
          </ul>
        </div>
      )}

      {workout.exercises.map((ex, exIndex) => (
        <section key={`${ex.exerciseId}-${exIndex}`} className="card p-3.5">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">{exIndex + 1}</span>
            <button
              onClick={() => !editing && navigate(`/exercise/${encodeURIComponent(ex.exerciseName)}`)}
              className="min-w-0 flex-1 truncate text-left font-bold text-slate-800"
            >
              {ex.exerciseName}
            </button>
            {editing && (
              <>
                <button
                  onClick={() => setRenameIndex(exIndex)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-brand-50 hover:text-brand-600"
                  title="更换动作"
                  aria-label="更换动作"
                >
                  <Icon name="edit" className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setWorkout((prev) => prev ? { ...prev, exercises: moveExercise(prev.exercises, exIndex, -1) } : prev)}
                  disabled={exIndex === 0}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                  title="上移"
                  aria-label="上移动作"
                >
                  <Icon name="arrowUp" className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setWorkout((prev) => prev ? { ...prev, exercises: moveExercise(prev.exercises, exIndex, 1) } : prev)}
                  disabled={exIndex === workout.exercises.length - 1}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30"
                  title="下移"
                  aria-label="下移动作"
                >
                  <Icon name="arrowDown" className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setWorkout((prev) => prev ? { ...prev, exercises: removeExerciseAt(prev.exercises, exIndex) } : prev)}
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  title="移除动作"
                  aria-label="移除动作"
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </>
            )}
          </div>

          {editing ? (
            <div className="space-y-2">
              {ex.sets.map((set, setIndex) => (
                <SetRow
                  key={set.id}
                  set={set}
                  index={setIndex}
                  onChange={(p: Partial<WorkoutSet>) => setWorkout((prev) => prev ? updateSet(prev, exIndex, setIndex, p) : prev)}
                  onDelete={() => setWorkout((prev) => prev ? deleteSetAt(prev, exIndex, setIndex) : prev)}
                  onCopy={() => copyPrevious(exIndex, setIndex)}
                />
              ))}
              <button className="btn-secondary w-full py-2" onClick={() => addSet(exIndex)}>
                <Icon name="plus" className="h-4 w-4" /> 增加一组
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <table className="w-full text-center text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr><th className="py-2 text-left pl-3">组</th><th className="py-2">重量 kg</th><th className="py-2">次数</th><th className="py-2">RIR</th></tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {ex.sets.map((s, i) => (
                    <tr key={s.id} className={hasSetData(s) ? 'text-slate-800' : 'text-slate-300'}>
                      <td className="py-2 text-left pl-3 font-medium">{i + 1}</td>
                      <td className="py-2 tabular-nums">{fmtNum(s.weight)}</td>
                      <td className="py-2 tabular-nums">{fmtNum(s.reps)}</td>
                      <td className="py-2 tabular-nums">{s.rir ?? '-'}</td>
                    </tr>
                  ))}
                  {ex.sets.length === 0 && <tr><td colSpan={4} className="py-3 text-slate-400">没有组数据</td></tr>}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ))}

      {editing && (
        <button className="btn-secondary w-full" onClick={() => setPickerOpen(true)}>
          <Icon name="plus" className="h-4 w-4" /> 添加动作
        </button>
      )}

      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:sticky md:bottom-0">
        <div className="mx-auto flex max-w-5xl gap-2">
          {editing ? (
            <>
              <button className="btn-primary flex-1" onClick={() => void handleSave()}>
                <Icon name="save" className="h-4 w-4" /> 保存修改
              </button>
              <button className="btn-secondary" onClick={handleCancel}>取消</button>
            </>
          ) : (
            <>
              <button className="btn-secondary flex-1" onClick={() => setEditing(true)}>
                <Icon name="edit" className="h-4 w-4" /> 编辑记录
              </button>
              {workout.status === 'draft' && (
                <button
                  className="btn-primary flex-1"
                  onClick={() => {
                    setActiveWorkoutId(workout.id)
                    navigate('/workout')
                  }}
                >
                  <Icon name="play" className="h-4 w-4 fill-current" /> 继续训练
                </button>
              )}
              <button className="btn-danger" onClick={() => setConfirmDelete(true)} aria-label="删除记录">
                <Icon name="trash" className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      <ExercisePicker open={pickerOpen} onClose={() => setPickerOpen(false)} onSelect={(e) => addExercise(e.id)} />

      {/* 更换某个动作：从动作库选一个，仅改当前记录内的这组动作名与 id */}
      <Modal open={renameIndex !== null} onClose={() => setRenameIndex(null)} title="更换动作" size="lg">
        <div className="divide-y divide-slate-100">
          {exercises.map((e) => (
            <button
              key={e.id}
              onClick={() => {
                if (renameIndex !== null) {
                  setWorkout((prev) => prev ? renameExerciseInWorkout(prev, renameIndex, e.name, e.id) : prev)
                }
                setRenameIndex(null)
              }}
              className="flex w-full items-center gap-2 py-2.5 text-left"
            >
              <Icon name="dumbbell" className="h-4 w-4 text-slate-400" />
              <span className="flex-1 text-sm text-slate-700">{e.name}</span>
              <Icon name="chevronRight" className="h-4 w-4 text-slate-300" />
            </button>
          ))}
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="删除训练记录"
        message="确定删除这条训练记录吗？删除后无法恢复，建议先在「数据管理」里备份。"
        confirmText="删除记录"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deleteWorkout(workout.id)
          setConfirmDelete(false)
          notify('记录已删除', 'info')
          navigate('/history')
        }}
      />
    </div>
  )
}
