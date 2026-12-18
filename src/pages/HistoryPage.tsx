import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { useApp } from '../context/AppContext'
import { fmtNum } from '../lib/utils'
import { workoutSets, workoutVolume } from '../lib/stats'

type Filter = 'all' | 'completed' | 'draft'

export function HistoryPage() {
  const navigate = useNavigate()
  const { workouts } = useApp()
  const [filter, setFilter] = useState<Filter>('all')

  const list = workouts.filter((w) =>
    filter === 'all' ? true : w.status === filter,
  )

  // 按日期分组
  const groups: { date: string; items: typeof list }[] = []
  for (const w of list) {
    const g = groups.find((x) => x.date === w.date)
    if (g) g.items.push(w)
    else groups.push({ date: w.date, items: [w] })
  }

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {(
          [
            ['all', '全部'],
            ['completed', '已完成'],
            ['draft', '暂存'],
          ] as [Filter, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setFilter(key)}
            className={`rounded-xl px-3.5 py-2 text-sm font-medium transition-colors ${
              filter === key ? 'bg-brand-600 text-white' : 'border border-slate-200 bg-white text-slate-600'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {list.length === 0 && (
        <div className="card p-10 text-center">
          <Icon name="calendar" className="mx-auto mb-3 h-8 w-8 text-slate-300" />
          <p className="text-sm font-semibold text-slate-700">没有符合条件的训练记录</p>
          <p className="mt-1 text-xs text-slate-500">完成一次训练后，记录会出现在这里。</p>
        </div>
      )}

      {groups.map((group) => (
        <section key={group.date}>
          <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-400">
            <Icon name="calendar" className="h-3.5 w-3.5" />
            {group.date}
          </h3>
          <div className="space-y-2">
            {group.items.map((w) => (
              <button
                key={w.id}
                onClick={() => navigate(`/history/${w.id}`)}
                className="card flex w-full items-center gap-3 p-4 text-left transition-colors hover:border-brand-300"
              >
                <span className={`h-10 w-1.5 shrink-0 rounded-full ${w.status === 'draft' ? 'bg-amber-400' : 'bg-brand-500'}`} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-bold text-slate-800">{w.planName ?? '自由训练'}</span>
                    {w.status === 'draft' && <span className="badge bg-amber-50 text-amber-700">暂存</span>}
                  </span>
                  <span className="mt-0.5 block text-xs text-slate-500">
                    {w.startTime} · {w.exercises.length} 个动作 · {workoutSets(w)} 组
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-bold text-slate-800">{fmtNum(workoutVolume(w), 0)}</span>
                  <span className="block text-[10px] text-slate-400">kg 训练量</span>
                </span>
                <Icon name="chevronRight" className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        </section>
      ))}
    </div>
  )
}
