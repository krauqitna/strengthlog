import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ConfirmDialog } from '../components/Common'
import { useApp } from '../context/AppContext'
import { createWorkout } from '../lib/factories'
import { fmtDateTime } from '../lib/utils'
import type { WorkoutPlan } from '../types'

export function PlansPage() {
  const navigate = useNavigate()
  const { plans, exercises, saveWorkout, deletePlan, setActiveWorkoutId, notify } = useApp()
  const [toDelete, setToDelete] = useState<WorkoutPlan | null>(null)

  async function startPlan(plan: WorkoutPlan) {
    const w = createWorkout(plan, exercises)
    await saveWorkout(w)
    setActiveWorkoutId(w.id)
    navigate('/workout')
  }

  function newPlan() {
    const plan: WorkoutPlan = {
      id: `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: '新训练计划',
      exercises: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    navigate(`/plans/${plan.id}`, { state: { isNew: true, plan } })
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-slate-500">计划是训练模板，修改计划不会影响已经保存的历史记录。</p>
        <button className="btn-primary shrink-0" onClick={newPlan}>
          <Icon name="plus" className="h-4 w-4" /> 新建
        </button>
      </div>

      {plans.length === 0 ? (
        <div className="card p-10 text-center">
          <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
            <Icon name="dumbbell" className="h-6 w-6" />
          </span>
          <p className="text-sm font-semibold text-slate-700">还没有训练计划</p>
          <p className="mt-1 text-xs text-slate-500">创建一个计划，开始训练时就能一键载入全部动作。</p>
          <button className="btn-primary mt-4" onClick={newPlan}>
            <Icon name="plus" className="h-4 w-4" /> 创建第一个计划
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {plans.map((plan) => (
            <div key={plan.id} className="card p-4">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <Icon name="dumbbell" />
                </span>
                <div className="min-w-0 flex-1">
                  <button
                    onClick={() => navigate(`/plans/${plan.id}`)}
                    className="block truncate text-left text-base font-bold text-slate-900 hover:text-brand-700"
                  >
                    {plan.name}
                  </button>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {plan.exercises.length} 个动作 · 更新于 {fmtDateTime(plan.updatedAt)}
                  </p>
                </div>
                <button
                  onClick={() => setToDelete(plan)}
                  className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
                  aria-label="删除计划"
                >
                  <Icon name="trash" className="h-4 w-4" />
                </button>
              </div>

              {plan.exercises.length > 0 && (
                <ol className="mt-3 space-y-1 border-t border-slate-100 pt-3">
                  {plan.exercises.slice(0, 6).map((pe, i) => {
                    const ex = exercises.find((e) => e.id === pe.exerciseId)
                    return (
                      <li key={`${pe.exerciseId}-${i}`} className="flex items-center gap-2 text-xs text-slate-600">
                        <span className="w-4 text-slate-400">{i + 1}.</span>
                        <span className="flex-1 truncate">{ex?.name ?? '（动作已删除）'}</span>
                        <span className="text-slate-400">
                          {pe.targetSets} 组 ×{' '}
                          {pe.targetRepsMin !== null && pe.targetRepsMax !== null
                            ? `${pe.targetRepsMin}-${pe.targetRepsMax}`
                            : '不限'}
                        </span>
                      </li>
                    )
                  })}
                  {plan.exercises.length > 6 && (
                    <li className="text-xs text-slate-400">…还有 {plan.exercises.length - 6} 个动作</li>
                  )}
                </ol>
              )}

              <div className="mt-3 flex gap-2">
                <button className="btn-primary flex-1" onClick={() => void startPlan(plan)}>
                  <Icon name="play" className="h-4 w-4 fill-current" /> 开始训练
                </button>
                <button className="btn-secondary" onClick={() => navigate(`/plans/${plan.id}`)}>
                  <Icon name="edit" className="h-4 w-4" /> 编辑
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="删除训练计划"
        message={<>确定删除「{toDelete?.name}」吗？<br />这只删除计划模板，已经完成的训练记录不会被删除。</>}
        confirmText="删除计划"
        danger
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete) {
            await deletePlan(toDelete.id)
            notify('计划已删除', 'info')
          }
          setToDelete(null)
        }}
      />
    </div>
  )
}
