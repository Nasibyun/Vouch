import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, ArrowRight, ArrowUpRight, FileUp, Inbox, Info, Timer, X } from 'lucide-react'
import { useDashboard } from '@/lib/api/hooks'
import type { Dashboard } from '@/lib/api/types'
import { formatDuration } from '@/lib/format'
import { cn } from '@/lib/cn'
import { RunsTable } from '@/components/RunsTable'
import { ButtonLink, Card, CardHeader, PageHeader, Skeleton } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { FixtureLibrary } from '@/features/submit/FixtureLibrary'

const NOTE_KEY = 'invoiceiq.hide_architecture_note'

function ArchitectureNote() {
  const [hidden, setHidden] = useState(() => {
    try {
      return localStorage.getItem(NOTE_KEY) === '1'
    } catch {
      return false
    }
  })
  if (hidden) return null
  return (
    <div className="flex items-center gap-3 rounded-xl border border-line bg-surface px-4 py-2.5 text-[13px] text-muted">
      <Info className="size-4 shrink-0 text-faint" aria-hidden />
      <p className="flex-1">
        <span className="font-medium text-ink">Two-stage pipeline:</span> AI extracts invoice fields; deterministic rules
        verify vendor, line-item, and PO balances. Uncertain invoices route for human review.
      </p>
      <button
        type="button"
        aria-label="Dismiss explanation"
        className="rounded-md p-1 text-faint transition-colors hover:bg-subtle hover:text-ink"
        onClick={() => {
          setHidden(true)
          try {
            localStorage.setItem(NOTE_KEY, '1')
          } catch {
            /* ignore */
          }
        }}
      >
        <X className="size-4" />
      </button>
    </div>
  )
}

function HeroMetric({
  label,
  value,
  dot,
  hint,
  to,
}: {
  label: string
  value: string | number
  dot?: string
  hint?: string
  to: string
}) {
  return (
    <Link
      to={to}
      className="group block rounded-xl border border-line bg-surface p-5 transition-all duration-150 hover:border-line-strong hover:shadow-[0_6px_16px_rgba(15,23,42,0.08)] focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="flex items-center justify-between text-[12.5px] font-medium text-muted">
        <span className="inline-flex items-center gap-2">
          {dot && <span aria-hidden className={cn('size-2 rounded-full', dot)} />}
          {label}
        </span>
        <ArrowUpRight
          className="size-3.5 text-faint opacity-0 transition-all duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-ink group-hover:opacity-100"
          aria-hidden
        />
      </div>
      <div className="mt-2 text-[28px] leading-8 font-semibold tracking-[-0.025em] text-ink tnum">{value}</div>
      {hint && <div className="mt-1 text-[12px] text-faint">{hint}</div>}
    </Link>
  )
}

/** Distribution of outcomes + operational telemetry in one calm Ramp/Stripe bar. */
function OperationalStrip({ d }: { d: Dashboard }) {
  const segments = [
    { key: 'Approved', n: d.approved_count, cls: 'bg-ok', to: '/history?outcome=APPROVED' },
    { key: 'Needs review', n: d.review_count, cls: 'bg-warn', to: '/history?outcome=REVIEW' },
    { key: 'Rejected', n: d.rejected_count, cls: 'bg-bad', to: '/history?outcome=REJECTED' },
    { key: 'Technical failure', n: d.failed_count, cls: 'bg-fail', to: '/history?outcome=failed' },
    { key: 'In progress', n: d.active_count, cls: 'bg-accent', to: '/history?outcome=active' },
  ]
  const total = segments.reduce((s, x) => s + x.n, 0)

  return (
    <Card className="overflow-hidden">
      <div className="grid divide-y divide-line sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <Link
          to="/history?outcome=failed"
          className="group block px-5 py-3.5 transition-colors hover:bg-subtle/60"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-muted">
            Technical failures
            <ArrowUpRight className="size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-[18px] font-semibold text-ink tnum">{d.failed_count}</span>
            <span className="text-[11.5px] text-faint">No financial decision</span>
          </div>
        </Link>

        <Link
          to="/history?outcome=active"
          className="group block px-5 py-3.5 transition-colors hover:bg-subtle/60"
        >
          <div className="flex items-center justify-between text-[12px] font-medium text-muted">
            <span className="inline-flex items-center gap-1.5">
              <Activity className={cn('size-3.5', d.active_count > 0 ? 'text-accent' : 'text-faint')} aria-hidden />
              Active
            </span>
            <ArrowUpRight className="size-3.5 text-faint opacity-0 transition-opacity group-hover:opacity-100" aria-hidden />
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-[18px] font-semibold text-ink tnum">{d.active_count}</span>
            <span className="text-[11.5px] text-faint">Queued or running</span>
          </div>
        </Link>

        <div className="px-5 py-3.5">
          <div className="flex items-center gap-1.5 text-[12px] font-medium text-muted">
            <Timer className="size-3.5 text-faint" aria-hidden />
            Avg. processing
          </div>
          <div className="mt-1 flex items-baseline justify-between gap-2">
            <span className="text-[18px] font-semibold text-ink tnum">{formatDuration(d.average_duration_ms)}</span>
            <span className="text-[11.5px] text-faint">
              {d.average_duration_ms == null ? 'No completed runs yet' : 'Measured end-to-end'}
            </span>
          </div>
        </div>
      </div>

      {total > 0 && (
        <div className="border-t border-line bg-subtle/40 px-5 py-3">
          <div
            className="flex h-2 w-full overflow-hidden rounded-full bg-line"
            role="img"
            aria-label={segments.map((s) => `${s.key}: ${s.n}`).join(', ')}
          >
            {segments.map((s) =>
              s.n > 0 ? (
                <Link
                  key={s.key}
                  to={s.to}
                  title={`View ${s.key.toLowerCase()} runs (${s.n})`}
                  aria-label={`View ${s.key.toLowerCase()} runs (${s.n})`}
                  className={cn(s.cls, 'transition-opacity hover:opacity-80')}
                  style={{ width: `${(s.n / total) * 100}%` }}
                />
              ) : null,
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-muted">
            {segments.map((s) => (
              <Link
                key={s.key}
                to={s.to}
                className="inline-flex items-center gap-1.5 rounded px-1 py-0.5 transition-colors hover:bg-surface hover:text-ink"
              >
                <span aria-hidden className={cn('size-2 rounded-full', s.cls)} />
                <span>{s.key}</span>
                <span className="font-medium text-ink tnum">{s.n}</span>
                <span className="text-faint tnum">({Math.round((s.n / total) * 100)}%)</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

export function DashboardPage() {
  const q = useDashboard()

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Operations"
        description="Invoices are interpreted by AI and validated against vendor and purchase-order records with deterministic two-way matching rules."
        actions={
          <ButtonLink to="/process" variant="primary">
            <FileUp aria-hidden /> Process invoice
          </ButtonLink>
        }
      />

      <ArchitectureNote />

      {q.isError && !q.data ? (
        <ErrorState error={q.error} onRetry={() => void q.refetch()} />
      ) : q.isPending ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-16 rounded-xl" />
        </div>
      ) : (
        q.data && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <HeroMetric
                label="Processing runs"
                value={q.data.total_runs}
                hint="All submissions in workspace"
                to="/history"
              />
              <HeroMetric
                label="Approved"
                value={q.data.approved_count}
                dot="bg-ok"
                hint="Eligible for AP processing"
                to="/history?outcome=APPROVED"
              />
              <HeroMetric
                label="Needs review"
                value={q.data.review_count}
                dot="bg-warn"
                hint="Routed to AP team"
                to="/history?outcome=REVIEW"
              />
              <HeroMetric
                label="Rejected"
                value={q.data.rejected_count}
                dot="bg-bad"
                hint="Confirmed blocking issue"
                to="/history?outcome=REJECTED"
              />
            </div>
            <OperationalStrip d={q.data} />
          </div>
        )
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_390px]">
        <Card className="min-w-0">
          <CardHeader
            title="Recent processing runs"
            description="Every run is persisted with its full execution timeline and decision."
            actions={
              <ButtonLink to="/history" variant="ghost" size="sm">
                View all <ArrowRight aria-hidden />
              </ButtonLink>
            }
          />
          {q.isPending ? (
            <div className="space-y-2 p-5">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-10" />
              ))}
            </div>
          ) : q.data && q.data.recent_runs.length > 0 ? (
            <RunsTable runs={q.data.recent_runs} dense caption="Recent processing runs" />
          ) : q.data ? (
            <EmptyState
              icon={Inbox}
              title="No invoices processed in this workspace yet"
              description="Upload a vendor invoice PDF, or run one of the demonstration invoices to see the full pipeline execute."
              action={
                <ButtonLink to="/process" variant="primary">
                  <FileUp aria-hidden /> Process first invoice
                </ButtonLink>
              }
            />
          ) : null}
        </Card>

        <Card className="min-w-0 self-start">
          <CardHeader
            title="Demonstration invoices"
            description="Realistic PDFs processed through the same upload endpoint as any invoice."
          />
          <FixtureLibrary compact />
        </Card>
      </div>
    </div>
  )
}
