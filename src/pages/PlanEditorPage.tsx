import { useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ConfirmDialog, EmptyState } from '../components/Common'
import { ExercisePicker } from '../components/ExercisePicker'
import { useApp } from '../context/AppContext'
import { createPlanExercise } from '../lib/factories'
import type { PlanExercise, WorkoutPlan } from '../types'

export function PlanEditorPage() {
  const { id } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const { plans, exercises, savePlan, deletePlan, notify } = useApp()

  const incoming = (location.state as { plan?: WorkoutPlan } | null)?.plan
  const [plan, setPlan] = useState<WorkoutPlan | null>(
    () => incoming ?? plans.find((p) => p.id === id) ?? null,
  )
  const [pickerOpen, setPickerOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  if (!plan) {
    return <EmptyState icon="dumbbell" title="找不到这个计划" description="它可能已被删除。" />
  }

  function patch(patch: Partial<WorkoutPlan>) {
    setPlan((prev) => (prev ? { ...prev, ...patch } : prev))
  }

  function patchItem(index: number, patch: Partial<PlanExercise>) {
    setPlan((prev) => {
      if (!prev) return prev
      return {
        ...prev,
        exercises: prev.exercises.map((item, i) => (i === index ? { ...item, ...patch } : item)),
      }
    })
  }

  function move(index: number, direction: -1 | 1) {
    setPlan((prev) => {
      if (!prev) return prev
      const target = index + direction
      if (target < 0 || target >= prev.exercises.length) return prev
      const list = [...prev.exercises]
      const [item] = list.splice(index, 1)
      list.splice(target, 0, item)
      return { ...prev, exercises: list }
    })
  }

  function addExercise(exerciseId: string) {
    if (plan?.exercises.some((item) => item.exerciseId === exerciseId)) {
      notify('这个动作已经在计划里了', 'error')
      return
    }
    setPlan((prev) =>
      prev ? { ...prev, exercises: [...prev.exercises, createPlanExercise(exerciseId)] } : prev,
    )
  }

  async function handleSave() {
    if (!plan) return
    if (!plan.name.trim()) {
      notify('请输入计划名称', 'error')
      return
    }
    await savePlan({ ...plan, name: plan.name.trim(), updatedAt: Date.now() })
    notify('计划已保存', 'success')
    navigate('/plans')
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="card space-y-3 p-4">
        <div>
          <label className="label" htmlFor="plan-name">计划名称</label>
          <input
            id="plan-name"
            className="input"
            value={plan.name}
            onChange={(e) => patch({ name: e.target.value })}
            placeholder="例如：上推下拉"
          />
        </div>
        <p className="text-xs text-slate-500">
          这里设置的是目标值。真正训练时填写的成绩会单独保存为训练记录，修改计划不会改动历史。
        </p>
      </div>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">动作顺序与目标（{plan.exercises.length}）</h3>
        </div>

        {plan.exercises.length === 0 && (
          <div className="card p-6 text-center text-sm text-slate-500">还没有动作，点击下方添加。</div>
        )}

        {plan.exercises.map((item, index) => {
          const ex = exercises.find((e) => e.id === item.exerciseId)
          return (
            <div key={`${item.exerciseId}-${index}`} className="card p-3.5">
              <div className="mb-3 flex items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-xs font-bold text-white">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate font-bold text-slate-800">
                  {ex?.name ?? '（动作已从动作库删除）'}
                </span>
                <button onClick={() => move(index, -1)} disabled={index === 0} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="上移">
                  <Icon name="chevronDown" className="h-4 w-4 rotate-180" />
                </button>
                <button onClick={() => move(index, 1)} disabled={index === plan.exercises.length - 1} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 disabled:opacity-30" aria-label="下移">
                  <Icon name="chevronDown" className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setPlan((p) => p ? { ...p, exercises: p.exercises.filter((_, i) => i !== index) } : p)}
                  className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="移除动作"
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <label>
                  <span className="label">目标组数</span>
                  <input
                    type="number"
                    min="1"
                    className="input px-2 text-center"
                    value={item.targetSets}
                    onChange={(e) => patchItem(index, { targetSets: Math.max(1, Number(e.target.value) || 1) })}
                  />
                </label>
                <label>
                  <span className="label">次数下限</span>
                  <input
                    type="number"
                    min="0"
                    className="input px-2 text-center"
                    placeholder="不限"
                    value={item.targetRepsMin ?? ''}
                    onChange={(e) => patchItem(index, { targetRepsMin: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                </label>
                <label>
                  <span className="label">次数上限</span>
                  <input
                    type="number"
                    min="0"
                    className="input px-2 text-center"
                    placeholder="不限"
                    value={item.targetRepsMax ?? ''}
                    onChange={(e) => patchItem(index, { targetRepsMax: e.target.value === '' ? null : Number(e.target.value) })}
                  />
                </label>
              </div>
              <input
                className="input mt-2"
                placeholder="备注（可选），例如：最后一组力竭"
                value={item.note}
                onChange={(e) => patchItem(index, { note: e.target.value })}
              />
            </div>
          )
        })}

        <button className="btn-secondary w-full" onClick={() => setPickerOpen(true)}>
          <Icon name="plus" className="h-4 w-4" /> 添加动作
        </button>
      </section>

      {/* 底部操作栏 */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur md:sticky md:bottom-0 md:mx-0">
        <div className="mx-auto flex max-w-5xl gap-2">
          <button className="btn-primary flex-1" onClick={() => void handleSave()}>
            <Icon name="save" className="h-4 w-4" /> 保存计划
          </button>
          <button className="btn-danger" onClick={() => setConfirmDelete(true)}>
            <Icon name="trash" className="h-4 w-4" />
          </button>
        </div>
      </div>

      <ExercisePicker
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={(exercise) => addExercise(exercise.id)}
      />
      <ConfirmDialog
        open={confirmDelete}
        title="删除训练计划"
        message="确定删除这个计划吗？已保存的训练记录不会受影响。"
        confirmText="删除计划"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={async () => {
          await deletePlan(plan.id)
          notify('计划已删除', 'info')
          navigate('/plans')
        }}
      />
    </div>
  )
}
