import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Circle,
  CircleDashed,
  CircleSlash,
  Clock,
  Loader2,
  MinusCircle,
  OctagonX,
  XCircle,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import type { CheckStatus, Decision, EventStatus, RunStatus, Severity } from '@/lib/api/types'

type Tone = 'ok' | 'warn' | 'bad' | 'fail' | 'neutral' | 'accent'

const toneClass: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok border-ok-line',
  warn: 'bg-warn-soft text-warn border-warn-line',
  bad: 'bg-bad-soft text-bad border-bad-line',
  fail: 'bg-subtle text-fail border-line-strong',
  neutral: 'bg-subtle text-muted border-line',
  accent: 'bg-accent-soft text-accent border-accent/30',
}

export function Badge({
  tone = 'neutral',
  icon,
  children,
  className,
  title,
}: {
  tone?: Tone
  icon?: ReactNode
  children: ReactNode
  className?: string
  title?: string
}) {
  return (
    <span
      title={title}
      className={cn(
        'inline-flex h-[22px] items-center gap-1 rounded-full border px-2 text-[11.5px] font-medium whitespace-nowrap [&_svg]:size-3',
        toneClass[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  )
}

export const DECISION_META: Record<Decision, { label: string; tone: Tone; icon: ReactNode }> = {
  APPROVED: { label: 'Approved', tone: 'ok', icon: <CheckCircle2 aria-hidden /> },
  REVIEW: { label: 'Needs review', tone: 'warn', icon: <AlertTriangle aria-hidden /> },
  REJECTED: { label: 'Rejected', tone: 'bad', icon: <Ban aria-hidden /> },
}

export function DecisionBadge({ decision, status }: { decision: Decision | null; status: RunStatus }) {
  if (status === 'failed') {
    return (
      <Badge tone="fail" icon={<OctagonX aria-hidden />} title="Technical failure — no financial decision was made">
        No decision
      </Badge>
    )
  }
  if (!decision) {
    return status === 'completed' ? (
      <Badge tone="neutral">No decision</Badge>
    ) : (
      <span className="text-[12px] text-faint">Pending</span>
    )
  }
  const m = DECISION_META[decision]
  return (
    <Badge tone={m.tone} icon={m.icon}>
      {m.label}
    </Badge>
  )
}

export function RunStatusBadge({ status }: { status: RunStatus }) {
  switch (status) {
    case 'queued':
      return (
        <Badge tone="neutral" icon={<Clock aria-hidden />}>
          Queued
        </Badge>
      )
    case 'running':
      return (
        <Badge tone="accent" icon={<Loader2 aria-hidden className="animate-spin" />}>
          Running
        </Badge>
      )
    case 'completed':
      return (
        <Badge tone="neutral" icon={<CheckCircle2 aria-hidden className="text-ok" />}>
          Completed
        </Badge>
      )
    case 'failed':
      return (
        <Badge tone="fail" icon={<XCircle aria-hidden />}>
          Failed
        </Badge>
      )
  }
}

export function EventStatusIcon({ status, className }: { status: EventStatus; className?: string }) {
  const c = cn('size-[18px] shrink-0', className)
  switch (status) {
    case 'completed':
      return <CheckCircle2 aria-label="Completed" className={cn(c, 'text-ok')} />
    case 'running':
      return <Loader2 aria-label="Running" className={cn(c, 'animate-spin text-accent')} />
    case 'failed':
      return <XCircle aria-label="Failed" className={cn(c, 'text-bad')} />
    case 'skipped':
      return <MinusCircle aria-label="Skipped" className={cn(c, 'text-faint')} />
    case 'pending':
      return <CircleDashed aria-label="Pending" className={cn(c, 'text-line-strong')} />
  }
}

export const CHECK_META: Record<CheckStatus, { label: string; tone: Tone; icon: ReactNode }> = {
  pass: { label: 'Pass', tone: 'ok', icon: <CheckCircle2 aria-hidden /> },
  fail: { label: 'Fail', tone: 'bad', icon: <XCircle aria-hidden /> },
  warning: { label: 'Warning', tone: 'warn', icon: <AlertTriangle aria-hidden /> },
  skipped: { label: 'Skipped', tone: 'neutral', icon: <CircleSlash aria-hidden /> },
}

export function CheckStatusBadge({ status }: { status: CheckStatus }) {
  const m = CHECK_META[status]
  return (
    <Badge tone={m.tone} icon={m.icon}>
      {m.label}
    </Badge>
  )
}

export function SeverityTag({ severity }: { severity: Severity }) {
  const map: Record<Severity, { label: string; cls: string }> = {
    info: { label: 'Info', cls: 'text-muted' },
    review: { label: 'Review', cls: 'text-warn' },
    blocking: { label: 'Blocking', cls: 'text-bad' },
  }
  const m = map[severity]
  return <span className={cn('text-[11px] font-semibold tracking-wide uppercase', m.cls)}>{m.label}</span>
}

export function Dot({ tone }: { tone: Tone }) {
  const map: Record<Tone, string> = {
    ok: 'bg-ok',
    warn: 'bg-warn',
    bad: 'bg-bad',
    fail: 'bg-fail',
    neutral: 'bg-faint',
    accent: 'bg-accent',
  }
  return <Circle aria-hidden className={cn('size-2 shrink-0 rounded-full border-0', map[tone])} fill="currentColor" />
}
