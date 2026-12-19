import { useMemo, useState } from 'react'
import { Modal } from './Common'
import { Icon } from './Icon'
import { useApp } from '../context/AppContext'
import { computeExerciseUsage } from '../db/queries'
import type { Exercise, ExerciseKind } from '../types'
import { uid } from '../lib/utils'

type Tab = 'favorite' | 'recent' | 'frequent' | 'all'

const tabs: { key: Tab; label: string }[] = [
  { key: 'favorite', label: '收藏' },
  { key: 'recent', label: '最近使用' },
  { key: 'frequent', label: '常用' },
  { key: 'all', label: '全部' },
]

export function ExercisePicker({
  open,
  onClose,
  onSelect,
}: {
  open: boolean
  onClose: () => void
  onSelect: (exercise: Exercise) => void
}) {
  const { exercises, workouts, saveExercise, toggleFavorite, notify } = useApp()
  const [query, setQuery] = useState('')
  const [adding, setAdding] = useState(false)
  const [newName, setNewName] = useState('')
  const [newGroup, setNewGroup] = useState('')
  const [newKind, setNewKind] = useState<ExerciseKind>('力量')
  // 默认展示用户最可能需要的分类；全新用户没有任何历史时直接展示全部动作，
  // 避免打开选择器却看到一个空列表。
  const [initialTab] = useState<Tab>(() => {
    if (exercises.some((e) => e.isFavorite)) return 'favorite'
    if (workouts.some((w) => w.exercises.length > 0)) return 'recent'
    return 'all'
  })
  const [tab, setTab] = useState<Tab>(initialTab)

  const usage = useMemo(() => computeExerciseUsage(workouts), [workouts])

  const recentNames = useMemo(() => {
    const names: string[] = []
    const sorted = [...workouts].sort((a, b) => (a.date < b.date ? 1 : -1))
    for (const w of sorted) {
      for (const ex of w.exercises) {
        if (!names.includes(ex.exerciseName)) names.push(ex.exerciseName)
      }
    }
    return names
  }, [workouts])

  const byName = useMemo(() => {
    const map = new Map<string, Exercise>()
    for (const e of exercises) map.set(e.name.trim().toLowerCase(), e)
    return map
  }, [exercises])

  const list = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (q) {
      return exercises.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.muscleGroup.toLowerCase().includes(q) ||
          (e.aliases ?? []).some((a) => a.toLowerCase().includes(q)),
      )
    }
    if (tab === 'favorite') return exercises.filter((e) => e.isFavorite)
    if (tab === 'recent') {
      return recentNames
        .map((n) => byName.get(n.toLowerCase()))
        .filter((e): e is Exercise => Boolean(e))
        .slice(0, 15)
    }
    if (tab === 'frequent') {
      const freqNames = usage.slice(0, 15).map((u) => u.name.toLowerCase())
      return freqNames
        .map((n) => byName.get(n))
        .filter((e): e is Exercise => Boolean(e))
    }
    return exercises
  }, [tab, query, exercises, recentNames, byName, usage])

  async function handleAdd() {
    const name = newName.trim()
    if (!name) {
      notify('请输入动作名称', 'error')
      return
    }
    if (exercises.some((e) => e.name.trim().toLowerCase() === name.toLowerCase())) {
      notify('动作库中已存在同名动作', 'error')
      return
    }
    const exercise: Exercise = {
      id: uid(),
      name,
      muscleGroup: newGroup.trim() || '其他',
      kind: newKind,
      isFavorite: true,
      isCustom: true,
      createdAt: Date.now(),
      primaryMuscles: [],
      secondaryMuscles: [],
      aliases: [],
    }
    await saveExercise(exercise)
    setNewName('')
    setNewGroup('')
    setAdding(false)
    notify(`已添加并收藏「${name}」`, 'success')
    onSelect(exercise)
    onClose()
  }

  return (
    <Modal open={open} onClose={onClose} title="选择动作" size="lg">
      {/* 搜索 + 新增 */}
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
        <button className="btn-secondary shrink-0" onClick={() => setAdding((v) => !v)}>
          <Icon name={adding ? 'x' : 'plus'} className="h-4 w-4" />
          <span className="hidden sm:inline">新增动作</span>
        </button>
      </div>

      {adding && (
        <div className="mt-3 rounded-xl border border-brand-200 bg-brand-50/60 p-3">
          <p className="mb-2 text-xs font-semibold text-brand-800">添加自定义动作</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <input className="input" placeholder="动作名称" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <input className="input" placeholder="主要肌群（可选）" value={newGroup} onChange={(e) => setNewGroup(e.target.value)} />
            <div className="flex gap-2">
              <select className="input flex-1" value={newKind} onChange={(e) => setNewKind(e.target.value as ExerciseKind)}>
                {(['力量', '有氧', '核心', '灵活性', '其他'] as ExerciseKind[]).map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
              <button className="btn-primary shrink-0" onClick={handleAdd}>添加</button>
            </div>
          </div>
        </div>
      )}

      {/* 分类 Tab */}
      {!query && (
        <div className="mt-3 flex gap-1 overflow-x-auto border-b border-slate-200">
          {tabs.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`shrink-0 border-b-2 px-3 py-2 text-sm font-medium transition-colors ${
                tab === t.key
                  ? 'border-brand-600 text-brand-700'
                  : 'border-transparent text-slate-500 hover:text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      {/* 动作列表 */}
      <div className="mt-2 divide-y divide-slate-100">
        {list.length === 0 && (
          <div className="py-10 text-center text-sm text-slate-500">
            {query ? '没有找到匹配的动作' : tab === 'favorite' ? '还没有收藏动作。可在动作库收藏，或点上方「新增动作」。' : '暂无数据，先去训练吧'}
          </div>
        )}
        {list.map((exercise) => (
          <div key={exercise.id} className="flex items-center gap-2 py-2.5">
            <button
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
              onClick={() => {
                onSelect(exercise)
                onClose()
              }}
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
                <Icon name="dumbbell" className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-slate-800">{exercise.name}</span>
                <span className="block text-xs text-slate-500">
                  {exercise.muscleGroup} · {exercise.kind}
                  {usage.some((u) => u.name === exercise.name) && (
                    <span className="ml-1 text-brand-600">
                      · {usage.find((u) => u.name === exercise.name)?.sets} 组
                    </span>
                  )}
                </span>
              </span>
            </button>
            <button
              onClick={() => toggleFavorite(exercise.id, !exercise.isFavorite)}
              className={`rounded-lg p-2 ${exercise.isFavorite ? 'text-amber-500' : 'text-slate-300 hover:text-amber-400'}`}
              aria-label={exercise.isFavorite ? '取消收藏' : '收藏'}
            >
              <Icon name="star" className={`h-5 w-5 ${exercise.isFavorite ? 'fill-current' : ''}`} />
            </button>
            <button
              onClick={() => {
                onSelect(exercise)
                onClose()
              }}
              className="rounded-lg p-2 text-brand-600 hover:bg-brand-50"
              aria-label="选择"
            >
              <Icon name="chevronRight" className="h-5 w-5" />
            </button>
          </div>
        ))}
      </div>
    </Modal>
  )
}
