import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Icon } from '../components/Icon'
import { useApp } from '../context/AppContext'
import { fmtNum } from '../lib/utils'
import {
  exerciseSeries,
  volumeByExercise,
  weeklyFrequency,
  workoutSets,
  workoutVolume,
} from '../lib/stats'

const COLORS = ['#1b5cf5', '#f97316', '#10b981', '#a855f7']

export function AnalyticsPage() {
  const navigate = useNavigate()
  const { workouts } = useApp()
  const [selected, setSelected] = useState<string[]>([])

  const completed = workouts.filter((w) => w.status === 'completed')
  const weekly = useMemo(() => weeklyFrequency(workouts, 8), [workouts])
  const byExercise = useMemo(() => volumeByExercise(workouts), [workouts])
  const totalSets = completed.reduce((s, w) => s + workoutSets(w), 0)
  const totalVolume = completed.reduce((s, w) => s + workoutVolume(w), 0)
  const avgVolume = completed.length ? Math.round(totalVolume / completed.length) : 0
  const avgSets = completed.length ? Math.round((totalSets / completed.length) * 10) / 10 : 0

  const topVolume = byExercise.slice(0, 8).map((e) => ({ name: e.name, volume: e.volume }))

  const weightChartData = useMemo(() => {
    const seriesList = selected.map((name) => exerciseSeries(workouts, name))
    const dates = [...new Set(seriesList.flatMap((s) => s.map((p) => p.date)))].sort()
    return dates.map((date) => {
      const row: Record<string, string | number | null> = { date }
      selected.forEach((name, i) => {
        const point = seriesList[i]?.find((p) => p.date === date)
        row[name] = point ? point.maxWeight : null
      })
      return row
    })
  }, [selected, workouts])

  function toggle(name: string) {
    setSelected((prev) => {
      if (prev.includes(name)) return prev.filter((n) => n !== name)
      if (prev.length >= 4) return [...prev.slice(1), name]
      return [...prev, name]
    })
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: '累计训练', value: String(completed.length) },
          { label: '累计组数', value: String(totalSets) },
          { label: '累计训练量', value: `${fmtNum(totalVolume / 1000, 1)}t` },
          { label: '场均训练量', value: `${fmtNum(avgVolume, 0)}kg` },
        ].map((item) => (
          <div key={item.label} className="card p-3 text-center">
            <p className="text-lg font-bold text-slate-900">{item.value}</p>
            <p className="text-[11px] text-slate-500">{item.label}</p>
          </div>
        ))}
      </div>

      <section className="card p-4">
        <h3 className="mb-1 text-sm font-bold text-slate-800">每周训练次数</h3>
        <p className="mb-3 text-[11px] text-slate-500">最近 8 周 · 平均 {fmtNum(weekly.reduce((s, w) => s + w.count, 0) / 8, 1)} 次/周</p>
        <div className="h-52 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weekly} margin={{ top: 5, right: 10, left: -25, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="weekStart" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v: string) => v.slice(5)} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#94a3b8' }} />
              <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0' }} formatter={(v) => [`${v} 次`, '训练']} />
              <Bar dataKey="count" fill="#327dff" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-800">各动作累计训练量（前 8）</h3>
        {topVolume.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">暂无数据</p>
        ) : (
          <div className="space-y-2.5">
            {topVolume.map((item) => (
              <button
                key={item.name}
                onClick={() => navigate(`/exercise/${encodeURIComponent(item.name)}`)}
                className="block w-full text-left"
              >
                <div className="mb-1 flex justify-between text-xs">
                  <span className="truncate text-slate-700">{item.name}</span>
                  <span className="shrink-0 text-slate-500">{fmtNum(item.volume, 0)} kg</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                  <div
                    className="h-full rounded-full bg-brand-500"
                    style={{ width: `${(item.volume / (topVolume[0]?.volume || 1)) * 100}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="card p-4">
        <h3 className="mb-1 text-sm font-bold text-slate-800">动作重量变化趋势</h3>
        <p className="mb-3 text-[11px] text-slate-500">最多同时对比 4 个动作，选择后显示每次训练的最大重量</p>
        <div className="mb-3 flex flex-wrap gap-1.5">
          {byExercise.slice(0, 12).map((item) => {
            const active = selected.includes(item.name)
            const colorIndex = selected.indexOf(item.name)
            return (
              <button
                key={item.name}
                onClick={() => toggle(item.name)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active ? 'border-transparent text-white' : 'border-slate-200 bg-white text-slate-600'
                }`}
                style={active ? { backgroundColor: COLORS[colorIndex] ?? COLORS[0] } : undefined}
              >
                {item.name}
              </button>
            )
          })}
        </div>
        {selected.length === 0 ? (
          <p className="py-8 text-center text-sm text-slate-500">点上方动作查看趋势</p>
        ) : (
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={weightChartData} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v: string) => v.slice(5)} />
                <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0' }} />
                {selected.map((name, i) => (
                  <Line
                    key={name}
                    type="monotone"
                    dataKey={name}
                    name={`${name}(kg)`}
                    stroke={COLORS[i] ?? COLORS[0]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
        <Icon name="info" className="h-3.5 w-3.5" />
        场均 {avgSets} 组 · 所有统计均从每组原始数据实时计算
      </div>
    </div>
  )
}
