import { useMemo } from 'react'
import { useParams } from 'react-router-dom'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts'
import { useApp } from '../context/AppContext'
import { fmtNum } from '../lib/utils'
import {
  exerciseHistorySets,
  exerciseMaxWeight,
  exerciseSeries,
} from '../lib/stats'

export function ExerciseDetailPage() {
  const { name } = useParams()
  const exerciseName = decodeURIComponent(name ?? '')
  const { workouts } = useApp()

  const series = useMemo(() => exerciseSeries(workouts, exerciseName), [workouts, exerciseName])
  const history = useMemo(() => exerciseHistorySets(workouts, exerciseName), [workouts, exerciseName])
  const maxWeight = exerciseMaxWeight(workouts, exerciseName)
  const totalVolume = series.reduce((s, p) => s + p.volume, 0)
  const latest = series[series.length - 1]

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <h2 className="text-lg font-bold text-slate-900">{exerciseName}</h2>
        <p className="mt-0.5 text-xs text-slate-500">基于历史训练记录动态计算</p>
        <div className="mt-4 grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-slate-50 py-3">
            <p className="text-lg font-bold text-brand-700">{fmtNum(maxWeight)}</p>
            <p className="text-[11px] text-slate-500">历史最大重量 kg</p>
          </div>
          <div className="rounded-xl bg-slate-50 py-3">
            <p className="text-lg font-bold text-slate-900">{series.length}</p>
            <p className="text-[11px] text-slate-500">训练次数</p>
          </div>
          <div className="rounded-xl bg-slate-50 py-3">
            <p className="text-lg font-bold text-slate-900">{fmtNum(totalVolume, 0)}</p>
            <p className="text-[11px] text-slate-500">累计训练量 kg</p>
          </div>
        </div>
        {latest && (
          <p className="mt-3 text-xs text-slate-500">
            最近一次（{latest.date}）：最大重量 {fmtNum(latest.maxWeight)} kg · 训练量 {fmtNum(latest.volume, 0)} kg
          </p>
        )}
      </div>

      {series.length === 0 ? (
        <div className="card p-10 text-center text-sm text-slate-500">
          这个动作还没有历史训练数据。记录一次训练后即可查看趋势。
        </div>
      ) : (
        <>
          <section className="card p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-800">最大重量趋势</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={series} margin={{ top: 5, right: 10, left: -20, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0' }} />
                  <Line type="monotone" dataKey="maxWeight" name="最大重量(kg)" stroke="#1b5cf5" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>

          <section className="card p-4">
            <h3 className="mb-3 text-sm font-bold text-slate-800">每次训练量趋势</h3>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={series} margin={{ top: 5, right: 10, left: -10, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#94a3b8' }} tickFormatter={(v: string) => v.slice(5)} />
                  <YAxis tick={{ fontSize: 10, fill: '#94a3b8' }} />
                  <Tooltip contentStyle={{ fontSize: 12, borderRadius: 12, border: '1px solid #e2e8f0' }} />
                  <Bar dataKey="volume" name="训练量(kg)" fill="#327dff" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        </>
      )}

      <section className="card p-4">
        <h3 className="mb-3 text-sm font-bold text-slate-800">历史每组明细</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[360px] text-center text-xs">
            <thead className="border-b border-slate-200 text-slate-500">
              <tr><th className="py-2 text-left">日期</th><th className="py-2">重量 kg</th><th className="py-2">次数</th><th className="py-2">RIR</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.map((h, i) => (
                <tr key={`${h.date}-${i}`} className="text-slate-700">
                  <td className="py-2 text-left text-slate-500">{h.date}</td>
                  <td className="py-2 font-medium tabular-nums">{fmtNum(h.weight)}</td>
                  <td className="py-2 tabular-nums">{fmtNum(h.reps)}</td>
                  <td className="py-2 tabular-nums">{h.rir ?? '-'}</td>
                </tr>
              ))}
              {history.length === 0 && <tr><td colSpan={4} className="py-4 text-slate-400">暂无数据</td></tr>}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
