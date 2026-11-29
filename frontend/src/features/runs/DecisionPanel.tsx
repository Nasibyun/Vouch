import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  CheckCircle2,
  CopyX,
  FileUp,
  ListChecks,
  Loader2,
  OctagonX,
  Wallet,
} from 'lucide-react'
import type { BusinessCheck, RunDetail } from '@/lib/api/types'
import { dec } from '@/lib/decimal'
import { formatMoney } from '@/lib/format'
import { stageLabel } from '@/lib/stages'
import { cn } from '@/lib/cn'
import { ButtonLink, SectionLabel } from '@/components/ui/primitives'
import { Callout } from '@/components/ui/feedback'
import { CheckStatusBadge, SeverityTag } from '@/components/ui/status'
import { PoConsumptionBar } from '@/components/PoConsumptionBar'
import { buildPoBalance, duplicateCheck, isProblem, sortChecks } from './reconciliation'
import { CandidateRanking } from './MatchingPanel'

const DECISION_COPY = {
  APPROVED: {
    title: 'Approved',
    body: 'This invoice passed the configured two-way matching controls and is eligible for AP processing. No payment has been executed.',
    icon: CheckCircle2,
    cls: 'border-ok-line bg-ok-soft',
    iconCls: 'text-ok',
  },
  REVIEW: {
    title: 'Needs review',
    body: 'Automatic approval was withheld. An AP team member should resolve the items below before this invoice can proceed.',
    icon: AlertTriangle,
    cls: 'border-warn-line bg-warn-soft',
    iconCls: 'text-warn',
  },
  REJECTED: {
    title: 'Rejected',
    body: 'A confirmed blocking condition prevents this invoice from being processed.',
    icon: Ban,
    cls: 'border-bad-line bg-bad-soft',
    iconCls: 'text-bad',
  },
} as const

function failedStage(run: RunDetail): string | null {
  const f = [...run.events].reverse().find((e) => e.status === 'failed')
  return f?.stage ?? run.current_stage
}

export function DecisionHero({ run }: { run: RunDetail }) {
  if (run.status === 'queued' || run.status === 'running') {
    return (
      <div className="flex items-start gap-3 rounded-lg border border-accent/25 bg-accent-soft px-4 py-3">
        <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-accent" aria-hidden />
        <div>
          <p className="text-[14px] font-semibold text-ink">
            {run.status === 'queued' ? 'Queued for processing' : `Processing — ${stageLabel(run.current_stage)}`}
          </p>
          <p className="mt-0.5 text-[13px] text-ink-2">
            No decision yet. This view updates from the persisted execution log as each stage completes.
          </p>
        </div>
      </div>
    )
  }
  if (run.status === 'failed') {
    const stage = failedStage(run)
    return (
      <div className="rounded-lg border border-line-strong bg-subtle px-4 py-3">
        <div className="flex items-start gap-3">
          <OctagonX className="mt-0.5 size-5 shrink-0 text-fail" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-ink">Technical failure — no financial decision was made</p>
            <p className="mt-0.5 text-[13px] text-ink-2">
              Processing stopped{stage ? ` during ${stageLabel(stage).toLowerCase()}` : ''}. The invoice was not
              approved or rejected, and no purchase-order balance was consumed.
            </p>
            {run.error && (
              <div className="mt-2 rounded border border-line bg-surface px-3 py-2 text-[12.5px]">
                <span className="font-mono text-[12px] text-faint">{run.error.code}</span>
                <p className="text-ink-2">{run.error.message}</p>
              </div>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <ButtonLink to="/process" variant="secondary" size="sm">
                <FileUp aria-hidden /> Re-upload to retry
              </ButtonLink>
              <span className="text-[12px] text-muted">
                {run.error?.retryable
                  ? 'The service marked this failure as retryable. A retry creates a new auditable run.'
                  : 'Retrying requires re-uploading the original PDF and creates a new auditable run.'}
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }
  if (!run.decision) {
    return (
      <Callout tone="warn" icon={AlertTriangle} title="Completed without a decision">
        The service reported completion but returned no decision. Treat this invoice as requiring review.
      </Callout>
    )
  }
  const c = DECISION_COPY[run.decision]
  const Icon = c.icon
  return (
    <div className={cn('rounded-lg border px-4 py-3', c.cls)} data-testid="decision-hero">
      <div className="flex items-start gap-3">
        <Icon className={cn('mt-0.5 size-5 shrink-0', c.iconCls)} aria-hidden />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-ink">{c.title}</p>
          <p className="mt-0.5 text-[13px] text-ink-2">{c.body}</p>
          {run.decision_summary && (
            <p className="mt-2 border-t border-black/5 pt-2 text-[13px] text-ink">{run.decision_summary}</p>
          )}
        </div>
      </div>
    </div>
  )
}

function ValuePair({ label, value, tone }: { label: string; value: string | null; tone?: 'bad' | 'ok' }) {
  return (
    <div className="min-w-0">
      <div className="text-[11px] text-faint">{label}</div>
      <div
        className={cn(
          'font-mono text-[12.5px] break-words',
          value == null ? 'text-faint' : tone === 'bad' ? 'text-bad' : 'text-ink',
        )}
      >
        {value ?? 'Not available'}
      </div>
    </div>
  )
}

export function CheckRow({ c }: { c: BusinessCheck }) {
  const problem = isProblem(c)
  return (
    <li className={cn('px-4 py-3', problem && c.status === 'fail' && 'bg-bad-soft/40')}>
      <div className="flex flex-wrap items-center gap-2">
        <CheckStatusBadge status={c.status} />
        <span className="text-[13px] font-medium text-ink">{c.label}</span>
        <SeverityTag severity={c.severity} />
        {problem && <span className="ml-auto font-mono text-[11px] text-faint">{c.code}</span>}
      </div>
      <p className="mt-1 text-[13px] text-ink-2">{c.message}</p>
      {(c.expected != null || c.actual != null) && (
        <div className="mt-2 grid max-w-xl grid-cols-2 gap-3 rounded border border-line bg-surface px-3 py-2">
          <ValuePair label="Expected" value={c.expected} />
          <ValuePair label="Actual" value={c.actual} tone={c.status === 'fail' ? 'bad' : undefined} />
        </div>
      )}
      {c.recommended_action && problem && (
        <p className="mt-2 flex items-start gap-1.5 text-[12.5px] text-ink">
          <ArrowRight className="mt-0.5 size-3.5 shrink-0 text-accent" aria-hidden />
          <span>
            <span className="font-medium">Recommended action: </span>
            {c.recommended_action}
          </span>
        </p>
      )}
    </li>
  )
}

export function ChecksList({ run }: { run: RunDetail }) {
  const sorted = sortChecks(run.checks)
  if (sorted.length === 0) {
    return (
      <p className="px-4 py-6 text-center text-[13px] text-muted">
        {run.status === 'completed' || run.status === 'failed'
          ? 'No business checks were recorded for this run.'
          : 'Checks appear once validation stages run.'}
      </p>
    )
  }
  const counts = {
    pass: run.checks.filter((c) => c.status === 'pass').length,
    fail: run.checks.filter((c) => c.status === 'fail').length,
    warning: run.checks.filter((c) => c.status === 'warning').length,
    skipped: run.checks.filter((c) => c.status === 'skipped').length,
  }
  const attention = sorted.filter(isProblem)
  const other = sorted.filter((check) => !isProblem(check))
  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-b border-line px-4 py-2 text-[12px] text-muted">
        <span>
          <span className="font-semibold text-ok tnum">{counts.pass}</span> passed
        </span>
        <span>
          <span className="font-semibold text-bad tnum">{counts.fail}</span> failed
        </span>
        <span>
          <span className="font-semibold text-warn tnum">{counts.warning}</span> warnings
        </span>
        <span>
          <span className="font-semibold text-faint tnum">{counts.skipped}</span> skipped
        </span>
      </div>
      {attention.length > 0 && (
        <ul className="divide-y divide-line" aria-label="Checks requiring attention">
          {attention.map((c, i) => <CheckRow key={`${c.code}-${i}`} c={c} />)}
        </ul>
      )}
      {other.length > 0 && (
        <details className="border-t border-line">
          <summary className="cursor-pointer px-4 py-3 text-[13px] font-medium text-ink transition-colors hover:bg-subtle/60">
            Show {other.length} {attention.length ? 'other ' : ''}validation checks
          </summary>
          <ul className="divide-y divide-line border-t border-line" aria-label="Validation checks">
            {other.map((c, i) => <CheckRow key={`${c.code}-${i}`} c={c} />)}
          </ul>
        </details>
      )}
    </div>
  )
}

function DuplicatePanel({ run, check }: { run: RunDetail; check: BusinessCheck }) {
  return (
    <section className="rounded-lg border border-bad-line bg-surface" aria-labelledby="dup-h">
      <div className="flex items-center gap-2 border-b border-bad-line bg-bad-soft px-4 py-2.5">
        <CopyX className="size-4 text-bad" aria-hidden />
        <h3 id="dup-h" className="text-[13px] font-semibold text-ink">
          Duplicate invoice
        </h3>
      </div>
      <div className="space-y-2 px-4 py-3 text-[13px] text-ink-2">
        <p>{check.message}</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <ValuePair label="Previously processed" value={check.expected} />
          <ValuePair label="This submission" value={check.actual} tone="bad" />
        </div>
        <p>
          A second approval could lead to a duplicate payment, even when the file name or layout differs.
        </p>
        {run.decision !== 'APPROVED' && (
          <p className="flex items-start gap-1.5 text-ink">
            <Wallet className="size-4 shrink-0 text-muted" aria-hidden /> No purchase-order balance was consumed by this
            submission — only approved invoices consume PO balance.
          </p>
        )}
      </div>
    </section>
  )
}

export function PoBalancePanel({ run }: { run: RunDetail }) {
  const v = buildPoBalance(run)
  if (!v) return null
  const { po } = v
  const exceeded = !!v.excess
  const approved = run.decision === 'APPROVED'
  const tone =
    exceeded ? 'warn' : run.decision === 'APPROVED' ? 'ok' : run.decision === 'REVIEW' ? 'warn' : 'accent'
  return (
    <section className="rounded-lg border border-line bg-surface" aria-labelledby="po-bal-h">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        <h3 id="po-bal-h" className="text-[13px] font-semibold text-ink">
          Purchase order balance · <span className="font-mono">{po.po_number}</span>
        </h3>
        <Link to={`/purchase-orders/${po.id}`} className="text-[12px] font-medium text-accent hover:underline">
          View current live balance →
        </Link>
      </div>
      <div className="space-y-3 px-4 py-3">
        <dl className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-5">
          <div>
            <dt className="text-[11px] text-faint">{v.basisLabel}</dt>
            <dd className="text-[13px] font-medium text-ink tnum">{formatMoney(v.authorised, po.currency)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">Previously approved</dt>
            <dd className="text-[13px] font-medium text-ink tnum">{formatMoney(v.previouslyApproved, po.currency)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">Remaining before this invoice</dt>
            <dd className="text-[13px] font-medium text-ink tnum">{formatMoney(v.remaining, po.currency)}</dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">{approved ? 'This invoice (consumed)' : 'This invoice (not consumed)'}</dt>
            <dd className="text-[13px] font-medium text-ink tnum">
              {v.current ? formatMoney(v.current, po.currency) : 'Not available'}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] text-faint">
              {exceeded ? 'Excess over remaining' : approved ? 'Remaining after' : 'Headroom if approved'}
            </dt>
            <dd className={cn('text-[13px] font-semibold tnum', exceeded ? 'text-bad' : 'text-ink')}>
              {exceeded
                ? formatMoney(v.excess, po.currency)
                : v.current
                  ? formatMoney(dec.sub(v.remaining, v.current), po.currency)
                  : '—'}
            </dd>
          </div>
        </dl>
        <PoConsumptionBar
          authorised={v.authorised}
          approved={v.previouslyApproved}
          current={v.current}
          currency={po.currency}
          currentTone={tone}
          currentLabel={approved ? 'This invoice' : 'This invoice (requested, not consumed)'}
        />
        <p className="text-[11.5px] text-faint">
          Balances are a snapshot taken immediately before this run's decision.
          {v.current ? ` This invoice's value is ${v.currentSource}.` : ''} Figures come from the processing service;
          the bar is illustrative.
        </p>
      </div>
    </section>
  )
}

function AmbiguousPoPanel({ run }: { run: RunDetail }) {
  const missingRef = run.extracted_invoice && !run.extracted_invoice.po_number
  return (
    <section className="rounded-lg border border-warn-line bg-surface" aria-labelledby="amb-h">
      <div className="flex items-center gap-2 border-b border-warn-line bg-warn-soft px-4 py-2.5">
        <ListChecks className="size-4 text-warn" aria-hidden />
        <h3 id="amb-h" className="text-[13px] font-semibold text-ink">
          {missingRef ? 'No PO reference on invoice — ' : ''}
          {run.po_candidates.length} ranked purchase order{run.po_candidates.length === 1 ? '' : 's'}
        </h3>
      </div>
      <div className="px-4 py-3 text-[13px] text-ink-2">
        <p>
          No purchase order was selected automatically. Choosing the wrong PO would consume the wrong authorisation, so
          the invoice is routed to AP to confirm the correct PO with the supplier or requester.
        </p>
      </div>
      <CandidateRanking candidates={run.po_candidates} />
    </section>
  )
}

export function DecisionTab({ run }: { run: RunDetail }) {
  const dup = duplicateCheck(run)
  const problems = sortChecks(run.checks.filter(isProblem))
  const ambiguous = !run.matched_po && run.po_candidates.length > 0 && run.status === 'completed'
  const terminal = run.status === 'completed' || run.status === 'failed'

  return (
    <div className="space-y-4 p-4">
      <DecisionHero run={run} />

      {terminal && problems.length > 0 && run.status === 'completed' && (
        <section aria-labelledby="attn-h">
          <SectionLabel>
            <span id="attn-h">{run.decision === 'REJECTED' ? 'Why this invoice was rejected' : 'What prevents automatic approval'}</span>
          </SectionLabel>
          <ul className="mt-2 space-y-1.5">
            {problems.map((c, i) => (
              <li key={`${c.code}-${i}`} className="flex items-start gap-2 text-[13px]">
                <span
                  aria-hidden
                  className={cn('mt-1.5 size-2 shrink-0 rounded-full', c.status === 'fail' ? 'bg-bad' : 'bg-warn')}
                />
                <span>
                  <span className="font-medium text-ink">{c.label}:</span>{' '}
                  <span className="text-ink-2">{c.message}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {run.recommended_actions.length > 0 && (
        <section aria-labelledby="actions-h" className="rounded-lg border border-line bg-surface px-4 py-3">
          <h3 id="actions-h" className="text-[13px] font-semibold text-ink">
            Recommended next steps
          </h3>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-[13px] text-ink-2">
            {run.recommended_actions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ol>
        </section>
      )}

      {dup && <DuplicatePanel run={run} check={dup} />}
      {ambiguous && <AmbiguousPoPanel run={run} />}
      {run.matched_po && <PoBalancePanel run={run} />}

      {(run.checks.length > 0 || terminal) && (
        <section className="rounded-lg border border-line bg-surface" aria-labelledby="checks-h">
          <div className="border-b border-line px-4 py-2.5">
            <h3 id="checks-h" className="text-[13px] font-semibold text-ink">
              Validation checks
            </h3>
            <p className="text-[12px] text-muted">Deterministic rules evaluated by the processing service.</p>
          </div>
          <ChecksList run={run} />
        </section>
      )}
    </div>
  )
}
