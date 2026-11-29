import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, FileUp, Inbox, Search, SearchX } from 'lucide-react'
import { useRuns } from '@/lib/api/hooks'
import type { RunSummary } from '@/lib/api/types'
import { cn } from '@/lib/cn'
import { RunsTable } from '@/components/RunsTable'
import { Button, ButtonLink, Card, PageHeader, Skeleton } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { useToast } from '@/components/ui/toast'

export const OUTCOME_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'APPROVED', label: 'Approved' },
  { key: 'REVIEW', label: 'Needs review' },
  { key: 'REJECTED', label: 'Rejected' },
  { key: 'failed', label: 'Technical failure' },
  { key: 'active', label: 'In progress' },
] as const
export type OutcomeFilter = (typeof OUTCOME_FILTERS)[number]['key']

export function matchesOutcome(r: RunSummary, f: OutcomeFilter): boolean {
  switch (f) {
    case 'all':
      return true
    case 'failed':
      return r.status === 'failed'
    case 'active':
      return r.status === 'queued' || r.status === 'running'
    default:
      return r.status === 'completed' && r.decision === f
  }
}

export function matchesSearch(r: RunSummary, q: string): boolean {
  const needle = q.trim().toLowerCase()
  if (!needle) return true
  return [r.invoice_number, r.vendor_name, r.filename, r.id, r.grand_total, r.currency]
    .filter(Boolean)
    .some((v) => String(v).toLowerCase().includes(needle))
}

function downloadCsv(rows: RunSummary[]) {
  const headers = ['Invoice Number', 'Vendor', 'Amount', 'Currency', 'Status', 'Decision', 'Duration (ms)', 'Created At', 'Filename']
  const csvRows = [
    headers.join(','),
    ...rows.map((r) =>
      [
        r.invoice_number ?? '',
        (r.vendor_name ?? '').replace(/,/g, ' '),
        r.grand_total ?? '',
        r.currency ?? '',
        r.status,
        r.decision ?? '',
        r.duration_ms ?? '',
        r.created_at,
        r.filename,
      ]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(','),
    ),
  ]
  const blob = new Blob([csvRows.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `vouch-history-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}

export function HistoryPage() {
  const runs = useRuns()
  const [params, setParams] = useSearchParams()
  const { notify } = useToast()
  const q = params.get('q') ?? ''
  const rawFilter = params.get('outcome') ?? 'all'
  const filter: OutcomeFilter = OUTCOME_FILTERS.some((f) => f.key === rawFilter) ? (rawFilter as OutcomeFilter) : 'all'

  const update = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (!value || value === 'all') next.delete(key)
    else next.set(key, value)
    setParams(next, { replace: true })
  }

  const sorted = useMemo(
    () => [...(runs.data ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [runs.data],
  )
  const filtered = useMemo(
    () => sorted.filter((r) => matchesOutcome(r, filter) && matchesSearch(r, q)),
    [sorted, filter, q],
  )
  const counts = useMemo(() => {
    const m = new Map<OutcomeFilter, number>()
    for (const f of OUTCOME_FILTERS) m.set(f.key, sorted.filter((r) => matchesOutcome(r, f.key)).length)
    return m
  }, [sorted])

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Processing history"
        description="Every submitted invoice in this workspace, with its execution status and financial decision."
        actions={
          <div className="flex items-center gap-2">
            {sorted.length > 0 && (
              <Button
                variant="secondary"
                size="md"
                onClick={() => {
                  downloadCsv(filtered)
                  notify({ tone: 'ok', title: 'Exported CSV', description: `${filtered.length} processing runs downloaded.` })
                }}
              >
                <Download aria-hidden /> Export CSV
              </Button>
            )}
            <ButtonLink to="/process" variant="primary">
              <FileUp aria-hidden /> Process invoice
            </ButtonLink>
          </div>
        }
      />

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => update('q', e.target.value)}
              placeholder="Search invoice, vendor, file, amount…"
              aria-label="Search runs"
              className="h-9 w-full rounded-full border border-line-strong bg-surface pr-4 pl-9 text-[13px] placeholder:text-faint transition-colors focus:border-ink focus:outline-none"
            />
          </div>
          <div role="group" aria-label="Filter by outcome" className="flex flex-wrap gap-1.5">
            {OUTCOME_FILTERS.map((f) => {
              const active = filter === f.key
              return (
                <button
                  key={f.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => update('outcome', f.key)}
                  className={cn(
                    'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-medium transition-colors',
                    active
                      ? 'border-ink bg-ink text-surface'
                      : 'border-line bg-surface text-ink-2 hover:border-line-strong hover:bg-subtle',
                  )}
                >
                  {f.label}
                  <span className={cn('text-[11px] tnum', active ? 'text-surface/75' : 'text-faint')}>
                    {counts.get(f.key) ?? 0}
                  </span>
                </button>
              )
            })}
          </div>
        </div>

        {runs.isPending ? (
          <div className="space-y-2 p-5">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-10" />
            ))}
          </div>
        ) : runs.isError ? (
          <div className="p-5">
            <ErrorState error={runs.error} onRetry={() => void runs.refetch()} />
          </div>
        ) : sorted.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No processing runs yet"
            description="Runs appear here as soon as an invoice is submitted."
            action={
              <ButtonLink to="/process" variant="primary">
                Process an invoice
              </ButtonLink>
            }
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={SearchX}
            title="No runs match these filters"
            action={
              <Button variant="secondary" onClick={() => setParams(new URLSearchParams(), { replace: true })}>
                Clear filters
              </Button>
            }
          />
        ) : (
          <>
            <RunsTable runs={filtered} caption="Processing history" />
            <div className="border-t border-line px-5 py-2.5 text-[12px] text-muted">
              Showing {filtered.length} of {sorted.length} runs
            </div>
          </>
        )}
      </Card>
    </div>
  )
}
