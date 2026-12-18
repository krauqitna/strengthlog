import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ConfirmDialog, EmptyState } from '../components/Common'
import { ExercisePicker } from '../components/ExercisePicker'
import { SetRow } from '../components/SetRow'
import { useApp } from '../context/AppContext'
import { createSet, createSets, createWorkoutExercise } from '../lib/factories'
import { fmtNum } from '../lib/utils'
import { hasSetData, workoutSets, workoutVolume } from '../lib/stats'
import type { Workout, WorkoutExercise, WorkoutSet } from '../types'

export function WorkoutDetailPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { workouts, exercises, saveWorkout, deleteWorkout, setActiveWorkoutId, notify } = useApp()
  const original = workouts.find((w) => w.id === id)

  const [workout, setWorkout] = useState<Workout | null>(original ?? null)
  const [editing, setEditing] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    if (!workout && original) setWorkout(original)
  }, [original, workout])

  if (!original && !workout) {
    return <EmptyState icon="calendar" title="找不到这条训练记录" description="它可能已被删除。" />
  }
  if (!workout) return null

  function patch(patch: Partial<Workout>) {
    setWorkout((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  function patchExercise(index: number, p: Partial<WorkoutExercise>) {
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: prev.exercises.map((ex, i) => (i === index ? { ...ex, ...p } : ex)),
    } : prev)
  }

  function patchSet(exIndex: number, setIndex: number, p: Partial<WorkoutSet>) {
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: prev.exercises.map((ex, i) =>
        i === exIndex
          ? { ...ex, sets: ex.sets.map((s, j) => (j === setIndex ? { ...s, ...p } : s)) }
          : ex,
      ),
    } : prev)
  }

  function addSet(exIndex: number) {
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: prev.exercises.map((ex, i) => {
        if (i !== exIndex) return ex
        const last = [...ex.sets].reverse().find(hasSetData)
        return {
          ...ex,
          sets: [...ex.sets, createSet({ weight: last?.weight ?? null, reps: last?.reps ?? null, rir: last?.rir ?? null })],
        }
      }),
    } : prev)
  }

  function deleteSet(exIndex: number, setIndex: number) {
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: prev.exercises.map((ex, i) =>
        i === exIndex ? { ...ex, sets: ex.sets.filter((_, j) => j !== setIndex) } : ex,
      ),
    } : prev)
  }

  function copyPrevious(exIndex: number, setIndex: number) {
    if (setIndex === 0) return
    setWorkout((prev) => prev ? {
      ...prev,
      exercises: prev.exercises.map((ex, i) => {
        if (i !== exIndex) return ex
        const src = ex.sets[setIndex - 1]
        return {
          ...ex,
          sets: ex.sets.map((s, j) =>
            j === setIndex ? createSet({ weight: src.weight, reps: src.reps, rir: src.rir }) : s,
          ),
        }
      }),
    } : prev)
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
    const saved: Workout = { ...workout, updatedAt: Date.now() }
    await saveWorkout(saved)
    setEditing(false)
    notify('修改已保存', 'success')
  }

  function handleCancel() {
    if (original) setWorkout(original)
    setEditing(false)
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

      {workout.exercises.map((ex, exIndex) => (
        <section key={`${ex.exerciseId}-${exIndex}`} className="card p-3.5">
          <div className="mb-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">{exIndex + 1}</span>
            <button
              onClick={() => navigate(`/exercise/${encodeURIComponent(ex.exerciseName)}`)}
              className="min-w-0 flex-1 truncate text-left font-bold text-slate-800 hover:text-brand-700"
            >
              {ex.exerciseName}
            </button>
            {editing && (
              <button
                onClick={() => patchExercise(exIndex, { sets: [] })}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                title="移除动作"
              >
                <Icon name="trash" className="h-4 w-4" />
              </button>
            )}
          </div>

          {editing ? (
            <div className="space-y-2">
              {ex.sets.map((set, setIndex) => (
                <SetRow
                  key={set.id}
                  set={set}
                  index={setIndex}
                  onChange={(p) => patchSet(exIndex, setIndex, p)}
                  onDelete={() => deleteSet(exIndex, setIndex)}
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

      {/* 操作栏 */}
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
