import { useEffect, useState } from 'react'
import { Modal } from './Common'
import { Icon } from './Icon'
import { MUSCLE_GROUPS } from '../types'
import type { Exercise, MuscleGroup } from '../types'

/** 动作信息编辑弹窗：名称、主要/次要部位、英文别名 */
export function ExerciseEditor({
  open,
  exercise,
  referencedCount,
  onClose,
  onSave,
}: {
  open: boolean
  exercise: Exercise | null
  referencedCount: number
  onClose: () => void
  onSave: (next: Exercise) => void
}) {
  const [name, setName] = useState('')
  const [primary, setPrimary] = useState<MuscleGroup[]>([])
  const [secondary, setSecondary] = useState<MuscleGroup[]>([])
  const [aliases, setAliases] = useState('')

  useEffect(() => {
    if (!exercise) return
    setName(exercise.name)
    setPrimary(exercise.primaryMuscles ?? [])
    setSecondary(exercise.secondaryMuscles ?? [])
    setAliases((exercise.aliases ?? []).join('、'))
  }, [exercise])

  if (!exercise) return null
  // 此处之后 exercise 必非空；固定为非空引用供闭包内使用
  const current: Exercise = exercise

  function toggle(list: MuscleGroup[], set: (v: MuscleGroup[]) => void, g: MuscleGroup) {
    set(list.includes(g) ? list.filter((x) => x !== g) : [...list, g])
  }

  const nameChanged = name.trim() !== current.name

  function handleSave() {
    const clean = name.trim()
    if (!clean) return
    onSave({
      ...current,
      name: clean,
      primaryMuscles: primary,
      secondaryMuscles: secondary.filter((g) => !primary.includes(g)),
      aliases: aliases.split(/[、,，\s]+/).map((s) => s.trim()).filter(Boolean),
    })
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="编辑动作信息"
      size="lg"
      footer={
        <div className="flex justify-end gap-2">
          <button className="btn-secondary" onClick={onClose}>取消</button>
          <button className="btn-primary" onClick={handleSave} disabled={!name.trim()}>
            <Icon name="save" className="h-4 w-4" /> 保存
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">动作名称</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="如：哑铃平板卧推" />
          {nameChanged && (
            <p className="mt-1.5 rounded-lg bg-amber-50 p-2 text-[11px] leading-relaxed text-amber-800">
              <Icon name="warning" className="mr-1 inline h-3.5 w-3.5" />
              保存后，{referencedCount} 条历史训练记录中的该动作名称会同步更新（重量、次数、组数、日期等数据不变）。
            </p>
          )}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">主要训练部位</label>
          <p className="mb-2 text-[11px] text-slate-400">点击选择，可多选</p>
          <div className="flex flex-wrap gap-1.5">
            {MUSCLE_GROUPS.map((g) => (
              <button
                key={g}
                onClick={() => toggle(primary, setPrimary, g)}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                  primary.includes(g)
                    ? 'border-brand-600 bg-brand-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-brand-300'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">次要参与部位</label>
          <div className="flex flex-wrap gap-1.5">
            {MUSCLE_GROUPS.map((g) => (
              <button
                key={g}
                onClick={() => toggle(secondary, setSecondary, g)}
                disabled={primary.includes(g)}
                className={`rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-30 ${
                  secondary.includes(g)
                    ? 'border-emerald-600 bg-emerald-600 text-white'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-emerald-300'
                }`}
              >
                {g}
              </button>
            ))}
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">英文名称 / 搜索别名（可选）</label>
          <input
            className="input"
            value={aliases}
            onChange={(e) => setAliases(e.target.value)}
            placeholder="如：dumbbell bench press、db bench（用顿号或逗号分隔）"
          />
        </div>
      </div>
    </Modal>
  )
}
