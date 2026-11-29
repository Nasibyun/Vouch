import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileQuestion, WifiOff } from 'lucide-react'
import { ApiError } from '@/lib/api/client'
import { isActiveStatus, useRun, useRunDocument } from '@/lib/api/hooks'
import type { RunDetail } from '@/lib/api/types'
import { formatDateTime, formatDuration, formatMoney, shortId } from '@/lib/format'
import { cn } from '@/lib/cn'
import { stageLabel } from '@/lib/stages'
import { ButtonLink, Card, Skeleton } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { DecisionBadge, RunStatusBadge } from '@/components/ui/status'
import { TabPanel, Tabs, type TabDef } from '@/components/ui/tabs'
import { useToast } from '@/components/ui/toast'
import { PdfViewer, type PageRequest } from '@/features/pdf/PdfViewer'
import { ExecutionTimeline, StageStepper } from './ExecutionTimeline'
import { DecisionTab } from './DecisionPanel'
import { InvoiceDataTab } from './InvoiceDataPanel'
import { MatchingTab } from './MatchingPanel'

type TabKey = 'decision' | 'execution' | 'invoice' | 'matching'

function LiveIndicator({ run, reconnecting }: { run: RunDetail; reconnecting: boolean }) {
  if (reconnecting) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-warn" role="status">
        <WifiOff className="size-3.5" aria-hidden /> Connection interrupted — reconnecting…
      </span>
    )
  }
  if (isActiveStatus(run.status)) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] font-medium text-accent" role="status">
        <span aria-hidden className="size-2 animate-pulse-dot rounded-full bg-accent" />
        {run.status === 'queued' ? 'Queued' : `${stageLabel(run.current_stage)} in progress`} · live from execution log
      </span>
    )
  }
  return null
}

function RunHeader({ run, reconnecting }: { run: RunDetail; reconnecting: boolean }) {
  return (
    <Card className="px-4 pt-3 pb-3.5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to="/history" className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-ink">
            <ArrowLeft className="size-3.5" aria-hidden /> History
          </Link>
          <h1 className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-lg font-semibold tracking-tight text-ink">
            <span className="truncate">{run.invoice_number ?? run.filename}</span>
            <RunStatusBadge status={run.status} />
            <DecisionBadge decision={run.decision} status={run.status} />
          </h1>
          <p className="mt-0.5 flex flex-wrap gap-x-3 text-[12.5px] text-muted">
            <span>{run.vendor_name ?? 'Vendor not yet identified'}</span>
            {run.invoice_number && <span className="truncate">{run.filename}</span>}
            <span>Run {shortId(run.id)}</span>
          </p>
        </div>
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-right">
          <div>
            <dt className="text-[11px] text-faint">Invoice total</dt>
            <dd className="text-[15px] font-semibold text-ink tnum">{formatMoney(run.grand_total, run.currency)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">Processing time</dt>
            <dd className="text-[15px] font-semibold text-ink tnum">
              {run.duration_ms != null ? formatDuration(run.duration_ms) : isActiveStatus(run.status) ? '…' : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">Submitted</dt>
            <dd className="text-[13px] text-ink-2">{formatDateTime(run.created_at)}</dd>
          </div>
        </dl>
      </div>
      <div className="mt-3">
        <StageStepper run={run} />
      </div>
      <div className="mt-2 min-h-[18px]">
        <LiveIndicator run={run} reconnecting={reconnecting} />
      </div>
    </Card>
  )
}

function DocumentPane({ run, pageRequest }: { run: RunDetail; pageRequest: PageRequest | null }) {
  const doc = useRunDocument(run.id)
  return (
    <Card className="flex min-h-[520px] flex-col overflow-hidden lg:sticky lg:top-20 lg:h-[calc(100vh-6rem)]">
      <div className="flex items-center justify-between gap-2 border-b border-line px-3 py-2">
        <h2 className="truncate text-[13px] font-semibold text-ink">Original document</h2>
        <span className="truncate text-[12px] text-faint">{run.filename}</span>
      </div>
      <PdfViewer
        className="min-h-0 flex-1"
        blob={doc.data}
        isLoading={doc.isPending}
        error={doc.isError ? doc.error : undefined}
        onRetry={() => void doc.refetch()}
        filename={run.filename}
        pageRequest={pageRequest}
      />
    </Card>
  )
}

function RunWorkspace({ run }: { run: RunDetail }) {
  const active = isActiveStatus(run.status)
  const [tab, setTab] = useState<TabKey>(active ? 'execution' : 'decision')
  const userChoseTab = useRef(false)
  const wasActive = useRef(active)
  const [pageRequest, setPageRequest] = useState<PageRequest | null>(null)
  const { notify } = useToast()

  // When a live run finishes, bring the decision forward unless the user navigated elsewhere.
  useEffect(() => {
    if (wasActive.current && !active) {
      if (!userChoseTab.current) setTab('decision')
      if (run.status === 'failed') {
        notify({
          tone: 'bad',
          title: 'Invoice processing failed',
          description: run.invoice_number ?? run.filename,
        })
      } else if (run.decision === 'APPROVED') {
        notify({
          tone: 'ok',
          title: 'Invoice approved',
          description: `${run.invoice_number ?? run.filename} passed all matching checks.`,
        })
      } else if (run.decision === 'REVIEW') {
        notify({
          tone: 'warn',
          title: 'Invoice routed for review',
          description: `${run.invoice_number ?? run.filename} requires AP review.`,
        })
      } else if (run.decision === 'REJECTED') {
        notify({
          tone: 'bad',
          title: 'Invoice rejected',
          description: `${run.invoice_number ?? run.filename} has a blocking discrepancy.`,
        })
      }
    }
    wasActive.current = active
  }, [active, notify, run.decision, run.filename, run.invoice_number, run.status])

  const problems = run.checks.filter((c) => c.status === 'fail' || c.status === 'warning').length
  const tabs: TabDef<TabKey>[] = [
    {
      key: 'decision',
      label: 'Decision',
      badge:
        problems > 0 ? (
          <span className="rounded bg-warn-soft px-1 text-[11px] font-semibold text-warn tnum">{problems}</span>
        ) : undefined,
    },
    { key: 'execution', label: 'Execution', badge: <span className="text-[11px] text-faint tnum">{run.events.length}</span> },
    { key: 'invoice', label: 'Invoice data' },
    { key: 'matching', label: 'Vendor & PO' },
  ]
  const idPrefix = `run-${run.id}`

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="order-2 min-w-0 lg:order-1">
        <DocumentPane run={run} pageRequest={pageRequest} />
      </div>
      <Card className="order-1 min-w-0 self-start lg:order-2">
        <Tabs
          tabs={tabs}
          value={tab}
          idPrefix={idPrefix}
          onChange={(k) => {
            userChoseTab.current = true
            setTab(k)
          }}
        />
        <TabPanel idPrefix={idPrefix} tabKey="decision" active={tab === 'decision'}>
          <DecisionTab run={run} />
        </TabPanel>
        <TabPanel idPrefix={idPrefix} tabKey="execution" active={tab === 'execution'} className="p-4">
          <ExecutionTimeline run={run} />
        </TabPanel>
        <TabPanel idPrefix={idPrefix} tabKey="invoice" active={tab === 'invoice'}>
          <InvoiceDataTab run={run} onJumpToPage={(page) => setPageRequest({ page, nonce: Date.now() })} />
        </TabPanel>
        <TabPanel idPrefix={idPrefix} tabKey="matching" active={tab === 'matching'}>
          <MatchingTab run={run} />
        </TabPanel>
      </Card>
    </div>
  )
}

export function RunPage() {
  const { runId = '' } = useParams()
  const q = useRun(runId)

  if (q.isPending) {
    return (
      <div className="mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6">
        <Skeleton className="h-28 w-full" />
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-[520px]" />
          <Skeleton className="h-[520px]" />
        </div>
      </div>
    )
  }

  if (q.isError && !q.data) {
    const notFound = q.error instanceof ApiError && q.error.status === 404
    return (
      <div className="mx-auto max-w-[1600px] p-4 sm:p-6">
        {notFound ? (
          <Card>
            <EmptyState
              icon={FileQuestion}
              title="Run not found in this workspace"
              description="Runs belong to the demo workspace they were submitted in. If you started a new workspace, earlier runs are no longer visible from this browser."
              action={<ButtonLink to="/history">Open history</ButtonLink>}
            />
          </Card>
        ) : (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        )}
      </div>
    )
  }

  const run = q.data!
  // Previous data is kept on screen while polling errors are retried.
  const reconnecting = q.isError || (q.failureCount > 0 && q.fetchStatus === 'fetching')

  return (
    <div className={cn('mx-auto max-w-[1600px] space-y-4 p-4 sm:p-6')}>
      <RunHeader run={run} reconnecting={reconnecting} />
      <RunWorkspace key={run.id} run={run} />
    </div>
  )
}
