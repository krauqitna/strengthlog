import { Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Icon, type IconName } from './Icon'
import { useApp } from '../context/AppContext'

const navItems: { to: string; icon: IconName; label: string }[] = [
  { to: '/', icon: 'home', label: '首页' },
  { to: '/plans', icon: 'dumbbell', label: '计划' },
  { to: '/exercises', icon: 'star', label: '动作' },
  { to: '/history', icon: 'calendar', label: '历史' },
  { to: '/analytics', icon: 'chart', label: '统计' },
]

function titleFor(pathname: string): string {
  if (pathname === '/') return '力量训练记录'
  if (pathname === '/workout') return '训练中'
  if (pathname.startsWith('/plans')) return '训练计划'
  if (pathname.startsWith('/exercises')) return '动作库'
  if (pathname.startsWith('/history')) return '历史记录'
  if (pathname.startsWith('/exercise/')) return '动作分析'
  if (pathname.startsWith('/analytics')) return '数据分析'
  if (pathname.startsWith('/data')) return '数据管理'
  return '力量训练记录'
}

export function Layout() {
  const location = useLocation()
  const navigate = useNavigate()
  const { toasts, dismissToast, syncConfig, syncStatus } = useApp()
  const isHome = location.pathname === '/'
  const title = titleFor(location.pathname)

  return (
    <div className="min-h-dvh bg-slate-100">
      {/* 顶部栏 */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-5xl items-center gap-3 px-4">
          {!isHome && (
            <button
              className="-ml-1 rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              onClick={() => navigate(-1)}
              aria-label="返回"
            >
              <Icon name="chevronLeft" />
            </button>
          )}
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-white">
              <Icon name="dumbbell" className="h-5 w-5" />
            </span>
            <h1 className="truncate text-base font-bold text-slate-900">{title}</h1>
            {syncConfig.url && (
              <button
                onClick={() => navigate('/data')}
                className="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium"
                title="查看同步状态"
              >
                <span
                  className={
                    syncStatus.syncing
                      ? 'text-blue-600'
                      : syncStatus.error
                        ? 'text-red-600'
                        : 'text-emerald-600'
                  }
                >
                  {syncStatus.syncing ? '同步中' : syncStatus.error ? '同步异常' : '已同步'}
                </span>
              </button>
            )}
          </div>
          {/* 电脑端顶部导航 */}
          <nav className="ml-auto hidden items-center gap-1 md:flex">
            {navItems.map((item) => (
              <button
                key={item.to}
                onClick={() => navigate(item.to)}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  location.pathname === item.to ||
                  (item.to !== '/' && location.pathname.startsWith(item.to))
                    ? 'bg-brand-50 text-brand-700'
                    : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                {item.label}
              </button>
            ))}
            <button
              onClick={() => navigate('/data')}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                location.pathname.startsWith('/data')
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              数据
            </button>
          </nav>
        </div>
      </header>

      {/* 主内容 */}
      <main className="mx-auto max-w-5xl px-4 pb-28 pt-4 md:pb-10">
        <Outlet />
      </main>

      {/* 手机端底部导航（拇指可达区域） */}
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {navItems.map((item) => {
            const active =
              location.pathname === item.to ||
              (item.to !== '/' && location.pathname.startsWith(item.to))
            return (
              <button
                key={item.to}
                onClick={() => navigate(item.to)}
                className={`flex flex-col items-center gap-0.5 py-2.5 text-[11px] font-medium transition-colors ${
                  active ? 'text-brand-600' : 'text-slate-500'
                }`}
              >
                <Icon name={item.icon} className="h-5 w-5" />
                {item.label}
              </button>
            )
          })}
        </div>
      </nav>

      {/* 轻提示 */}
      <div className="pointer-events-none fixed left-1/2 top-16 z-50 flex w-full max-w-sm -translate-x-1/2 flex-col gap-2 px-4">
        {toasts.map((t) => (
          <button
            key={t.id}
            onClick={() => dismissToast(t.id)}
            className={`pointer-events-auto flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-medium text-white shadow-lg ${
              t.kind === 'error'
                ? 'bg-red-600'
                : t.kind === 'success'
                  ? 'bg-emerald-600'
                  : 'bg-slate-800'
            }`}
          >
            <Icon
              name={t.kind === 'error' ? 'warning' : t.kind === 'success' ? 'check' : 'info'}
              className="h-4 w-4 shrink-0"
            />
            <span className="text-left">{t.text}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
