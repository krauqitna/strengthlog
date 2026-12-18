import { lazy, Suspense } from 'react'
import { HashRouter, Route, Routes } from 'react-router-dom'
import { AppProvider } from './context/AppContext'
import { Layout } from './components/Layout'
import { HomePage } from './pages/HomePage'
import { WorkoutPage } from './pages/WorkoutPage'
import { PlansPage } from './pages/PlansPage'
import { PlanEditorPage } from './pages/PlanEditorPage'
import { ExercisesPage } from './pages/ExercisesPage'
import { HistoryPage } from './pages/HistoryPage'
import { WorkoutDetailPage } from './pages/WorkoutDetailPage'
import { DataPage } from './pages/DataPage'

// 图表相关的页面按需加载，避免首次打开应用就下载整个 Recharts
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
)
const ExerciseDetailPage = lazy(() =>
  import('./pages/ExerciseDetailPage').then((m) => ({ default: m.ExerciseDetailPage })),
)

function Loading() {
  return <div className="card p-10 text-center text-sm text-slate-500">加载中…</div>
}

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Suspense fallback={<Loading />}>
          <Routes>
            <Route element={<Layout />}>
              <Route index element={<HomePage />} />
              <Route path="workout" element={<WorkoutPage />} />
              <Route path="plans" element={<PlansPage />} />
              <Route path="plans/:id" element={<PlanEditorPage />} />
              <Route path="exercises" element={<ExercisesPage />} />
              <Route path="exercise/:name" element={<ExerciseDetailPage />} />
              <Route path="history" element={<HistoryPage />} />
              <Route path="history/:id" element={<WorkoutDetailPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="data" element={<DataPage />} />
              <Route path="*" element={<HomePage />} />
            </Route>
          </Routes>
        </Suspense>
      </HashRouter>
    </AppProvider>
  )
}
