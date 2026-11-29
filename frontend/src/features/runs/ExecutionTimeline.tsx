import { useState } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { RunDetail, RunEvent } from '@/lib/api/types'
import { buildStageViews, isKnownStage, STAGE_SHORT, type StageView } from '@/lib/stages'
import { formatDuration, formatTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import { EventStatusIcon } from '@/components/ui/status'

const statusText: Record<StageView['status'], string> = {
  pending: 'Pending',
  running: 'Running',
  completed: 'Completed',
  failed: 'Failed',
  skipped: 'Skipped',
}

/** Compact horizontal stage strip shown in the run header. */
export function StageStepper({ run }: { run: RunDetail }) {
  const stages = buildStageViews(run)
  return (
    <ol className="relative flex items-stretch gap-1 overflow-x-auto pb-0.5" aria-label="Processing stages">
      {stages.map((s, i) => (
        <li key={s.stage} className="min-w-[76px] flex-1" title={`${s.label}: ${statusText[s.status]}`}>
          <div
            className={cn(
              'h-1.5 rounded-full',
              s.status === 'completed' && 'bg-ok',
              s.status === 'running' && 'animate-pulse-dot bg-accent',
              s.status === 'failed' && 'bg-bad',
              s.status === 'skipped' && 'bg-line-strong',
              s.status === 'pending' && 'bg-line',
            )}
          />
          <div className="mt-1.5 flex items-center gap-1">
            <EventStatusIcon status={s.status} className="size-3.5" />
            <span
              className={cn(
                'truncate text-[11px]',
                s.status === 'running' ? 'font-semibold text-ink' : s.status === 'pending' ? 'text-faint' : 'text-muted',
              )}
            >
              <span className="sr-only">Stage {i + 1}: {s.label}</span>
              <span aria-hidden>{isKnownStage(s.stage) ? STAGE_SHORT[s.stage] : s.label}</span>
              <span className="sr-only"> — {statusText[s.status]}</span>
            </span>
          </div>
        </li>
      ))}
    </ol>
  )
}

function DetailsBlock({ details }: { details: Record<string, unknown> }) {
  const entries = Object.entries(details)
  if (entries.length === 0) return null
  return (
    <dl className="mt-1.5 grid gap-x-4 gap-y-1 rounded border border-line bg-subtle/60 p-2 text-[12px] sm:grid-cols-[max-content_1fr]">
      {entries.map(([k, v]) => (
        <div key={k} className="contents">
          <dt className="font-mono text-faint">{k}</dt>
          <dd className="min-w-0 font-mono break-words whitespace-pre-wrap text-ink-2">
            {typeof v === 'string' ? v : JSON.stringify(v, null, 2)}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function EventRow({ e }: { e: RunEvent }) {
  return (
    <li className="py-1.5">
      <div className="flex items-start gap-2 text-[12px]">
        <span className="w-[92px] shrink-0 font-mono text-faint tnum">{formatTime(e.timestamp)}</span>
        <EventStatusIcon status={e.status} className="mt-px size-3.5" />
        <span className="min-w-0 flex-1 text-ink-2">{e.message}</span>
        {e.duration_ms != null && <span className="shrink-0 text-faint tnum">{formatDuration(e.duration_ms)}</span>}
      </div>
      <div className="pl-[116px]">
        <DetailsBlock details={e.details} />
      </div>
    </li>
  )
}

function StageRow({ s, maxMs, index, isLast }: { s: StageView; maxMs: number; index: number; isLast: boolean }) {
  const [open, setOpen] = useState(s.status === 'failed')
  const hasEvents = s.events.length > 0
  const widthPct = s.durationMs != null && maxMs > 0 ? Math.max(2, (s.durationMs / maxMs) * 100) : 0
  return (
    <li className="relative flex gap-3">
      <div className="flex flex-col items-center">
        <div className="grid size-7 place-items-center rounded-full border border-line bg-surface">
          <EventStatusIcon status={s.status} />
        </div>
        {!isLast && (
          <div className={cn('w-px flex-1', s.status === 'completed' || s.status === 'skipped' ? 'bg-line-strong' : 'bg-line')} />
        )}
      </div>
      <div className={cn('min-w-0 flex-1 pb-4', s.status === 'pending' && 'opacity-60')}>
        <button
          type="button"
          className="flex w-full items-start gap-2 rounded text-left disabled:cursor-default"
          onClick={() => setOpen((o) => !o)}
          disabled={!hasEvents}
          aria-expanded={hasEvents ? open : undefined}
        >
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-[11px] text-faint tnum">{String(index + 1).padStart(2, '0')}</span>
              <span className={cn('text-[13px] font-medium', s.status === 'failed' ? 'text-bad' : 'text-ink')}>
                {s.label}
              </span>
              <span
                className={cn(
                  'text-[12px]',
                  s.status === 'running' && 'font-medium text-accent',
                  s.status === 'failed' && 'font-medium text-bad',
                  s.status === 'skipped' && 'text-faint',
                  (s.status === 'completed' || s.status === 'pending') && 'text-faint',
                )}
              >
                {s.notReached ? 'Not reached' : statusText[s.status]}
              </span>
            </div>
            <p className="mt-0.5 text-[12.5px] text-muted">
              {s.notReached ? 'Processing stopped before this stage.' : (s.latestMessage ?? s.description)}
            </p>
          </div>
          <div className="w-[150px] shrink-0 text-right">
            <div className="text-[12px] text-ink-2 tnum">
              {s.status === 'running' ? 'in progress' : formatDuration(s.durationMs)}
            </div>
            {s.startedAt && <div className="font-mono text-[11px] text-faint tnum">{formatTime(s.startedAt)}</div>}
            {widthPct > 0 && (
              <div className="mt-1 ml-auto h-1 w-full rounded-full bg-subtle" aria-hidden>
                <div
                  className={cn('ml-auto h-1 rounded-full', s.status === 'failed' ? 'bg-bad' : 'bg-accent/60')}
                  style={{ width: `${widthPct}%` }}
                />
              </div>
            )}
          </div>
          {hasEvents && (
            <span className="mt-0.5 text-faint">
              {open ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
              <span className="sr-only">{open ? 'Hide' : 'Show'} events</span>
            </span>
          )}
        </button>
        {open && hasEvents && (
          <ul className="mt-2 divide-y divide-line rounded-md border border-line bg-surface px-2.5">
            {s.events.map((e) => (
              <EventRow key={e.id} e={e} />
            ))}
          </ul>
        )}
      </div>
    </li>
  )
}

export function ExecutionTimeline({ run }: { run: RunDetail }) {
  const stages = buildStageViews(run)
  const maxMs = Math.max(0, ...stages.map((s) => s.durationMs ?? 0))
  const done = stages.filter((s) => s.status === 'completed' || s.status === 'skipped').length
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[12px] text-muted">
        <span>
          {done} of {stages.length} stages finished · {run.events.length} persisted events
        </span>
        <span>Times are recorded by the processing service. Expand a stage for technical details.</span>
      </div>
      <ol aria-label="Execution timeline">
        {stages.map((s, i) => (
          <StageRow key={s.stage} s={s} maxMs={maxMs} index={i} isLast={i === stages.length - 1} />
        ))}
      </ol>
    </div>
  )
}
