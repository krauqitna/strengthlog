import { useNavigate } from 'react-router-dom'
import { Icon, type IconName } from '../components/Icon'
import { useApp } from '../context/AppContext'
import { fmtNum } from '../lib/utils'
import { workoutVolume } from '../lib/stats'
import { weeklyFrequency } from '../lib/stats'

const shortcuts: { to: string; icon: IconName; label: string; hintKey: 'plans' | 'exercises' | 'analytics' | 'data' }[] = [
  { to: '/plans', icon: 'dumbbell', label: '训练计划', hintKey: 'plans' },
  { to: '/exercises', icon: 'star', label: '动作库', hintKey: 'exercises' },
  { to: '/analytics', icon: 'chart', label: '数据分析', hintKey: 'analytics' },
  { to: '/data', icon: 'database', label: '数据管理', hintKey: 'data' },
]

export function HomePage() {
  const navigate = useNavigate()
  const { workouts, plans, exercises, activeWorkoutId } = useApp()

  const recent = workouts.slice(0, 5)
  const thisWeek = weeklyFrequency(workouts, 1)[0]?.count ?? 0
  const completed = workouts.filter((w) => w.status === 'completed')
  const totalVolume = completed.reduce((sum, w) => sum + workoutVolume(w), 0)

  const hints: Record<string, string> = {
    plans: `${plans.length} 个计划`,
    exercises: `${exercises.length} 个动作`,
    analytics: '重量与训练量趋势',
    data: '备份与导入',
  }

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 p-5 text-white shadow-lg">
        <div className="relative z-10">
          {activeWorkoutId ? (
            <>
              <span className="badge bg-white/20 text-white">有未完成的训练</span>
              <h2 className="mt-2 text-xl font-bold">继续上次的训练</h2>
              <p className="mt-1 text-xs text-brand-100">记录已自动暂存，点这里接着记。</p>
            </>
          ) : (
            <>
              <h2 className="text-xl font-bold">今天练什么？</h2>
              <p className="mt-1 text-xs text-brand-100">按计划开始，或自由记录。所有数据只存在这台设备上。</p>
            </>
          )}
          <button
            onClick={() => navigate('/workout')}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-bold text-brand-700 shadow-sm transition-colors hover:bg-brand-50"
          >
            <Icon name="play" className="h-4 w-4 fill-current" />
            {activeWorkoutId ? '继续训练' : '开始训练'}
          </button>
        </div>
        <Icon name="dumbbell" className="absolute -bottom-6 -right-4 h-40 w-40 text-white/10" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="card p-3 text-center">
          <p className="text-xl font-bold text-slate-900">{thisWeek}</p>
          <p className="text-[11px] text-slate-500">本周训练</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-xl font-bold text-slate-900">{completed.length}</p>
          <p className="text-[11px] text-slate-500">累计训练</p>
        </div>
        <div className="card p-3 text-center">
          <p className="text-xl font-bold text-slate-900">{fmtNum(totalVolume / 1000, 1)}t</p>
          <p className="text-[11px] text-slate-500">累计训练量</p>
        </div>
      </div>

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-800">最近训练</h3>
          <button onClick={() => navigate('/history')} className="flex items-center text-xs text-brand-600">
            全部 <Icon name="chevronRight" className="h-3.5 w-3.5" />
          </button>
        </div>
        {recent.length === 0 ? (
          <div className="card p-6 text-center text-sm text-slate-500">还没有训练记录。点击上方「开始训练」记录第一次吧。</div>
        ) : (
          <div className="space-y-2">
            {recent.map((w) => (
              <button
                key={w.id}
                onClick={() => navigate(`/history/${w.id}`)}
                className="card flex w-full items-center gap-3 p-3.5 text-left transition-colors hover:border-brand-300"
              >
                <span className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl text-white ${
                  w.status === 'draft' ? 'bg-amber-500' : 'bg-brand-600'
                }`}>
                  <span className="text-sm font-bold leading-none">{w.date.slice(8)}</span>
                  <span className="text-[9px] leading-tight">{w.date.slice(5, 7)}月</span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-slate-800">
                    {w.planName ?? '自由训练'}
                    {w.status === 'draft' && <span className="ml-2 text-[10px] text-amber-600">暂存</span>}
                  </span>
                  <span className="block text-xs text-slate-500">
                    {w.exercises.length} 个动作 · {w.startTime} · {fmtNum(workoutVolume(w), 0)} kg
                  </span>
                </span>
                <Icon name="chevronRight" className="h-4 w-4 text-slate-400" />
              </button>
            ))}
          </div>
        )}
      </section>

      <section>
        <h3 className="mb-2 text-sm font-bold text-slate-800">快捷入口</h3>
        <div className="grid grid-cols-2 gap-2">
          {shortcuts.map((item) => (
            <button
              key={item.to}
              onClick={() => navigate(item.to)}
              className="card flex items-center gap-3 p-3.5 text-left transition-colors hover:border-brand-300"
            >
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
                <Icon name={item.icon} className="h-4 w-4" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold text-slate-800">{item.label}</span>
                <span className="block truncate text-[11px] text-slate-500">{hints[item.hintKey]}</span>
              </span>
            </button>
          ))}
        </div>
      </section>

      <p className="pt-2 text-center text-[11px] text-slate-400">
        当前：{plans.length} 个计划 · {exercises.length} 个动作 · {workouts.length} 条记录
      </p>
    </div>
  )
}
