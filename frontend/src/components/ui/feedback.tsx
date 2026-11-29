import { AlertCircle, RefreshCw, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { describeError } from '@/lib/api/client'
import { Button } from './primitives'

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon
  title: string
  description?: ReactNode
  action?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}>
      <div className="mb-3 grid size-10 place-items-center rounded-full border border-line bg-subtle text-muted">
        <Icon className="size-5" aria-hidden />
      </div>
      <p className="text-sm font-medium text-ink">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] text-muted">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}

export function ErrorState({
  error,
  onRetry,
  className,
  compact,
}: {
  error: unknown
  onRetry?: () => void
  className?: string
  compact?: boolean
}) {
  const e = describeError(error)
  return (
    <div
      role="alert"
      className={cn(
        'flex items-start gap-3 rounded-md border border-bad-line bg-bad-soft text-bad',
        compact ? 'px-3 py-2' : 'px-4 py-3',
        className,
      )}
    >
      <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-semibold">{e.title}</p>
        <p className="mt-0.5 text-[13px] break-words text-ink-2">{e.message}</p>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          <RefreshCw aria-hidden /> Retry
        </Button>
      )}
    </div>
  )
}

export function Callout({
  tone,
  icon: Icon,
  title,
  children,
  className,
}: {
  tone: 'ok' | 'warn' | 'bad' | 'fail' | 'info'
  icon?: LucideIcon
  title?: ReactNode
  children?: ReactNode
  className?: string
}) {
  const map = {
    ok: 'border-ok-line bg-ok-soft [--c:var(--color-ok)]',
    warn: 'border-warn-line bg-warn-soft [--c:var(--color-warn)]',
    bad: 'border-bad-line bg-bad-soft [--c:var(--color-bad)]',
    fail: 'border-line-strong bg-subtle [--c:var(--color-fail)]',
    info: 'border-line bg-subtle [--c:var(--color-ink)]',
  }
  return (
    <div className={cn('flex gap-3 rounded-md border px-3.5 py-3', map[tone], className)}>
      {Icon && <Icon className="mt-0.5 size-4 shrink-0 text-(--c)" aria-hidden />}
      <div className="min-w-0 flex-1 text-[13px] text-ink-2">
        {title && <p className="font-semibold text-ink">{title}</p>}
        {children && <div className={cn(title && 'mt-0.5')}>{children}</div>}
      </div>
    </div>
  )
}
