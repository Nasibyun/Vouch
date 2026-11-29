import { useState, useEffect } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { Moon, RotateCcw, ServerCrash, Sun, TriangleAlert } from 'lucide-react'
import { cn } from '@/lib/cn'
import { useDashboard, useHealth } from '@/lib/api/hooks'
import { useWorkspace } from '@/lib/workspace-context'
import { Button } from '@/components/ui/primitives'
import { ConfirmDialog } from '@/components/ui/dialog'

const NAV = [
  { to: '/', label: 'Overview', end: true },
  { to: '/process', label: 'Process invoice', end: false },
  { to: '/history', label: 'History', end: false },
  { to: '/purchase-orders', label: 'Purchase orders', end: false },
]

function Logo() {
  return (
    <NavLink to="/" className="flex items-center gap-2.5 focus-visible:rounded-md">
      <div className="grid size-7 place-items-center rounded-lg bg-ink text-surface">
        <svg viewBox="0 0 20 20" className="size-4" aria-hidden>
          <path d="M5.5 3.5h6l3 3v10h-9z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
          <path
            d="M8 11.2l1.6 1.6 3-3.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      <span className="text-[15px] font-semibold tracking-[-0.02em] text-ink">Vouch</span>
    </NavLink>
  )
}

function DarkModeToggle() {
  const [dark, setDark] = useState(() => {
    try {
      const saved = localStorage.getItem('invoiceiq.theme')
      if (saved === 'dark') return true
      if (saved === 'light') return false
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
    } catch {
      return false
    }
  })

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', dark)
    root.classList.toggle('light', !dark)
    try {
      localStorage.setItem('invoiceiq.theme', dark ? 'dark' : 'light')
    } catch {
      /* ignore */
    }
  }, [dark])

  return (
    <button
      type="button"
      onClick={() => setDark(!dark)}
      className="grid size-8 place-items-center rounded-full border border-transparent text-muted transition-colors hover:border-line hover:bg-subtle hover:text-ink"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      title={dark ? 'Switch to light mode' : 'Switch to dark mode'}
    >
      {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
    </button>
  )
}

function HeaderSummary() {
  const q = useDashboard()
  if (!q.data || q.data.total_runs === 0) return null
  const decided = q.data.approved_count + q.data.review_count + q.data.rejected_count
  const rate = decided > 0 ? Math.round((q.data.approved_count / decided) * 100) : null
  return (
    <div className="hidden items-center gap-2 border-r border-line pr-3 text-[12px] text-muted xl:flex">
      <NavLink to="/history" className="transition-colors hover:text-ink">
        <span className="tnum font-medium text-ink">{q.data.total_runs}</span> runs
      </NavLink>
      {rate != null && (
        <>
          <span aria-hidden className="text-line-strong">·</span>
          <NavLink to="/history?outcome=APPROVED" className="transition-colors hover:text-ink">
            <span className="tnum font-medium text-ok">{rate}%</span> approved
          </NavLink>
        </>
      )}
    </div>
  )
}

function HealthBanner() {
  const health = useHealth()
  if (health.isError && !health.data) {
    return (
      <div role="status" className="border-b border-bad-line bg-bad-soft px-4 py-2 text-[13px] text-bad">
        <div className="mx-auto flex max-w-[1360px] items-center gap-2">
          <ServerCrash className="size-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-semibold">Processing service unreachable.</strong>{' '}
            <span className="text-ink-2">Invoices cannot be submitted until the backend at /api is available.</span>
          </span>
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void health.refetch()}>
            Check again
          </Button>
        </div>
      </div>
    )
  }
  if (health.data && !health.data.provider_configured) {
    return (
      <div role="status" className="border-b border-warn-line bg-warn-soft px-4 py-2 text-[13px] text-warn">
        <div className="mx-auto flex max-w-[1360px] items-center gap-2">
          <TriangleAlert className="size-4 shrink-0" aria-hidden />
          <span>
            <strong className="font-semibold">AI provider not configured.</strong>{' '}
            <span className="text-ink-2">
              Invoice interpretation will fail technically until the backend has a model API key. No decisions will be
              fabricated.
            </span>
          </span>
        </div>
      </div>
    )
  }
  return null
}

function WorkspaceControl({ compact }: { compact?: boolean }) {
  const { startNewWorkspace } = useWorkspace()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button variant="ghost" size="sm" className="text-muted" onClick={() => setOpen(true)}>
        <RotateCcw aria-hidden />
        <span className={compact ? 'hidden sm:inline' : ''}>New demo workspace</span>
      </Button>
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title="Start a new demo workspace?"
        description="You'll switch to a freshly initialised workspace with the original vendor and purchase-order master data, and no processing history."
        footer={
          <>
            <Button variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => {
                startNewWorkspace()
                setOpen(false)
                navigate('/')
              }}
            >
              Start new workspace
            </Button>
          </>
        }
      >
        <p className="text-[13px] text-ink-2">
          Nothing is deleted — the previous workspace remains on the server, but this browser will no longer show it.
        </p>
      </ConfirmDialog>
    </>
  )
}

export function AppShell() {
  const location = useLocation()
  return (
    <div className="flex min-h-full flex-col bg-canvas">
      <a
        href="#main"
        className="sr-only z-50 rounded bg-surface px-3 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-[1360px] items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-7">
            <Logo />
            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {NAV.map(({ to, label, end }) => (
                <NavLink
                  key={to}
                  to={to}
                  end={end}
                  className={({ isActive }) =>
                    cn(
                      'relative inline-flex h-14 items-center px-3 text-[13.5px] font-medium transition-colors',
                      isActive ? 'text-ink' : 'text-muted hover:text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {label}
                      {isActive && <span className="absolute inset-x-3 bottom-0 h-[2px] rounded-t-full bg-ink" />}
                    </>
                  )}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <HeaderSummary />
            <WorkspaceControl compact />
            <DarkModeToggle />
          </div>
        </div>

        {/* Secondary scrollable nav on mobile/tablet */}
        <nav aria-label="Primary mobile" className="flex gap-1 overflow-x-auto border-t border-line px-4 py-1.5 md:hidden">
          {NAV.map(({ to, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'shrink-0 rounded-full px-3 py-1 text-[13px] font-medium transition-colors',
                  isActive ? 'bg-ink text-surface' : 'text-muted hover:bg-subtle hover:text-ink',
                )
              }
            >
              {label}
            </NavLink>
          ))}
        </nav>
      </header>

      <HealthBanner />

      <main id="main" className="min-w-0 flex-1">
        <div key={location.pathname} className="animate-fade-in">
          <Outlet />
        </div>
      </main>
    </div>
  )
}
