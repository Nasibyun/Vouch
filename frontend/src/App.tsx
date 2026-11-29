import { lazy, Suspense } from 'react'
import { Route, Routes, useLocation } from 'react-router-dom'
import { FileQuestion } from 'lucide-react'
import { AppShell } from './components/layout/AppShell'
import { ErrorBoundary } from './components/ErrorBoundary'
import { EmptyState } from './components/ui/feedback'
import { ButtonLink, Skeleton } from './components/ui/primitives'
import { DashboardPage } from './features/dashboard/DashboardPage'
import { SubmitPage } from './features/submit/SubmitPage'
import { HistoryPage } from './features/history/HistoryPage'
import { PurchaseOrdersPage } from './features/purchase-orders/PurchaseOrdersPage'
import { PurchaseOrderDetailPage } from './features/purchase-orders/PurchaseOrderDetailPage'

// The run workspace pulls in the PDF renderer; load it on demand.
const RunPage = lazy(() => import('./features/runs/RunPage').then((m) => ({ default: m.RunPage })))

function NotFound() {
  return (
    <EmptyState
      icon={FileQuestion}
      title="Page not found"
      description="This page doesn't exist in Vouch."
      action={<ButtonLink to="/">Go to dashboard</ButtonLink>}
      className="py-24"
    />
  )
}

function PageFallback() {
  return (
    <div className="space-y-3 p-6">
      <Skeleton className="h-6 w-64" />
      <Skeleton className="h-[480px] w-full" />
    </div>
  )
}

export function App() {
  const location = useLocation()
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route
          path="*"
          element={
            <ErrorBoundary resetKey={location.pathname}>
              <Suspense fallback={<PageFallback />}>
                <Routes>
                  <Route index element={<DashboardPage />} />
                  <Route path="process" element={<SubmitPage />} />
                  <Route path="runs/:runId" element={<RunPage />} />
                  <Route path="history" element={<HistoryPage />} />
                  <Route path="purchase-orders" element={<PurchaseOrdersPage />} />
                  <Route path="purchase-orders/:poId" element={<PurchaseOrderDetailPage />} />
                  <Route path="*" element={<NotFound />} />
                </Routes>
              </Suspense>
            </ErrorBoundary>
          }
        />
      </Route>
    </Routes>
  )
}
