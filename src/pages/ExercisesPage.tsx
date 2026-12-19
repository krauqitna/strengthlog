import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { ConfirmDialog, EmptyState } from '../components/Common'
import { ExerciseEditor } from '../components/ExerciseEditor'
import { useApp } from '../context/AppContext'
import { computeExerciseUsage } from '../db/queries'
import { countWorkoutsReferencing } from '../lib/exerciseMutations'
import { exerciseMatchesCategory, MUSCLE_CATEGORIES, type MuscleCategory } from '../lib/muscleCategories'
import type { Exercise, ExerciseKind, MuscleGroup } from '../types'
import { uid } from '../lib/utils'

export function ExercisesPage() {
  const navigate = useNavigate()
  const { exercises, workouts, saveExercise, saveExerciseSynced, deleteExercise, toggleFavorite, notify } = useApp()
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<MuscleCategory>('全部')
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [group, setGroup] = useState('')
  const [kind, setKind] = useState<ExerciseKind>('力量')
  const [toDelete, setToDelete] = useState<Exercise | null>(null)
  const [editing, setEditing] = useState<Exercise | null>(null)

  const usage = useMemo(() => computeExerciseUsage(workouts), [workouts])
  const usageMap = useMemo(() => new Map(usage.map((u) => [u.name, u])), [usage])

  const filtered = exercises.filter((e) => {
    // 部位大类筛选（默认"全部"不过滤）
    if (!exerciseMatchesCategory(e, category)) return false
    const q = query.trim().toLowerCase()
    if (!q) return true
    return (
      e.name.toLowerCase().includes(q) ||
      e.muscleGroup.toLowerCase().includes(q) ||
      (e.aliases ?? []).some((a) => a.toLowerCase().includes(q)) ||
      (e.primaryMuscles ?? []).some((m) => m.toLowerCase().includes(q)) ||
      (e.secondaryMuscles ?? []).some((m) => m.toLowerCase().includes(q))
    )
  })
  const favorites = filtered.filter((e) => e.isFavorite)
  const others = filtered.filter((e) => !e.isFavorite)

  async function handleAdd() {
    const clean = name.trim()
    if (!clean) {
      notify('请输入动作名称', 'error')
      return
    }
    if (exercises.some((e) => e.name.trim().toLowerCase() === clean.toLowerCase())) {
      notify('已存在同名动作', 'error')
      return
    }
    const exercise: Exercise = {
      id: uid(),
      name: clean,
      muscleGroup: group.trim() || '其他',
      kind,
      isFavorite: true,
      isCustom: true,
      createdAt: Date.now(),
      primaryMuscles: [],
      secondaryMuscles: [],
      aliases: [],
    }
    await saveExercise(exercise)
    setName('')
    setGroup('')
    setAdding(false)
    notify(`已添加「${clean}」`, 'success')
  }

  async function handleSaveEdit(next: Exercise) {
    const old = editing
    if (!old) return
    const result = await saveExerciseSynced(next, old.name)
    setEditing(null)
    if (result.renamedWorkouts > 0) {
      notify(`已保存，并同步更新 ${result.renamedWorkouts} 条历史记录的动作名称`, 'success')
    } else {
      notify('动作信息已保存', 'success')
    }
  }

  function muscleLabel(e: Exercise): string {
    const p = (e.primaryMuscles ?? []) as MuscleGroup[]
    const s = (e.secondaryMuscles ?? []) as MuscleGroup[]
    if (p.length === 0 && s.length === 0) return e.muscleGroup
    const main = p.length ? `主:${p.join('、')}` : ''
    const sec = s.length ? `次:${s.join('、')}` : ''
    return [main, sec].filter(Boolean).join('  ')
  }

  function renderItem(e: Exercise) {
    const stat = usageMap.get(e.name)
    return (
      <div key={e.id} className="card flex items-center gap-2 p-3.5">
        <button
          onClick={() => navigate(`/exercise/${encodeURIComponent(e.name)}`)}
          className="flex min-w-0 flex-1 items-center gap-3 text-left"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
            <Icon name="dumbbell" className="h-4 w-4" />
          </span>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold text-slate-800">{e.name}</span>
            <span className="block text-xs text-slate-500">
              {muscleLabel(e)} · {e.kind}
              {stat && <span className="ml-1 text-brand-600">· {stat.sets} 组</span>}
              {e.isCustom && <span className="ml-1 text-slate-400">· 自定义</span>}
            </span>
          </span>
        </button>
        <button
          onClick={() => setEditing(e)}
          className="rounded-lg p-2 text-slate-400 hover:bg-brand-50 hover:text-brand-600"
          aria-label="编辑动作"
          title="编辑动作名称与部位"
        >
          <Icon name="edit" className="h-4 w-4" />
        </button>
        <button
          onClick={() => toggleFavorite(e.id, !e.isFavorite)}
          className={`rounded-lg p-2 ${e.isFavorite ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
          aria-label={e.isFavorite ? '取消收藏' : '收藏'}
        >
          <Icon name="star" className={`h-5 w-5 ${e.isFavorite ? 'fill-current' : ''}`} />
        </button>
        {e.isCustom && (
          <button
            onClick={() => setToDelete(e)}
            className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600"
            aria-label="删除自定义动作"
          >
            <Icon name="trash" className="h-4 w-4" />
          </button>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Icon name="search" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            className="input pl-9"
            placeholder="搜索动作名称或肌群"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>
        <button className="btn-primary shrink-0" onClick={() => setAdding((v) => !v)}>
          <Icon name={adding ? 'x' : 'plus'} className="h-4 w-4" />
          <span className="hidden sm:inline">新增动作</span>
        </button>
      </div>

      {/* 部位大类筛选：平分宽度，常见手机宽度下一行放下、无横向滑动；默认"全部" */}
      <div className="flex max-w-lg gap-1">
        {MUSCLE_CATEGORIES.map((c) => (
          <button
            key={c}
            onClick={() => setCategory(c)}
            className={`min-w-0 flex-1 whitespace-nowrap rounded-full px-1 py-1.5 text-xs font-semibold transition-colors ${
              category === c
                ? 'bg-brand-600 text-white shadow-sm'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
            }`}
          >
            {c}
          </button>
        ))}
      </div>

      {adding && (
        <div className="card space-y-3 border-brand-200 bg-brand-50/40 p-4">
          <p className="text-xs font-semibold text-brand-800">添加自定义动作（会自动收藏）</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <input className="input" placeholder="动作名称" value={name} onChange={(e) => setName(e.target.value)} />
            <input className="input" placeholder="主要肌群（可选）" value={group} onChange={(e) => setGroup(e.target.value)} />
            <div className="flex gap-2">
              <select className="input flex-1" value={kind} onChange={(e) => setKind(e.target.value as ExerciseKind)}>
                {(['力量', '有氧', '核心', '灵活性', '其他'] as ExerciseKind[]).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
              <button className="btn-primary shrink-0" onClick={() => void handleAdd()}>添加</button>
            </div>
          </div>
        </div>
      )}

      {filtered.length === 0 && (
        <EmptyState
          icon="star"
          title="没有找到动作"
          description={category === '全部' ? '换个关键词试试，或添加自定义动作。' : `「${category}」分类下没有动作，试试切换分类或清除搜索词。`}
        />
      )}

      {favorites.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
            {category === '全部' ? '收藏动作' : `收藏 · ${category}`}
          </h3>
          <div className="space-y-2">{favorites.map(renderItem)}</div>
        </section>
      )}

      {others.length > 0 && (
        <section>
          <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
            {query ? '搜索结果' : category === '全部' ? '全部动作' : `${category} · 动作`}
          </h3>
          <div className="space-y-2">{others.map(renderItem)}</div>
        </section>
      )}

      <p className="pt-2 text-center text-[11px] text-slate-400">
        显示 {filtered.length} / {exercises.length} 个动作 · 点击动作查看历史分析
      </p>

      <ConfirmDialog
        open={Boolean(toDelete)}
        title="删除自定义动作"
        message={<>确定从动作库删除「{toDelete?.name}」吗？<br />已保存的训练记录不受影响（记录按动作 ID 与名称快照独立保存）。</>}
        confirmText="删除"
        danger
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (toDelete) {
            await deleteExercise(toDelete.id)
            notify('动作已删除', 'info')
          }
          setToDelete(null)
        }}
      />

      <ExerciseEditor
        open={Boolean(editing)}
        exercise={editing}
        referencedCount={editing ? countWorkoutsReferencing(workouts, editing.id) : 0}
        onClose={() => setEditing(null)}
        onSave={(next) => void handleSaveEdit(next)}
      />
    </div>
  )
}
