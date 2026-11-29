import { dec } from '@/lib/decimal'
import { formatMoney } from '@/lib/format'
import { cn } from '@/lib/cn'

/**
 * Visualises cumulative PO consumption. Widths are computed from decimal strings and are
 * illustrative only; every figure is printed alongside.
 */
export function PoConsumptionBar({
  authorised,
  approved,
  current,
  currency,
  currentTone = 'accent',
  currentLabel = 'This invoice',
  compact,
}: {
  currentLabel?: string
  authorised: string
  approved: string
  current?: string | null
  currency: string
  currentTone?: 'accent' | 'ok' | 'warn' | 'bad'
  compact?: boolean
}) {
  const committed = current ? dec.add(approved, current) ?? approved : approved
  const scaleMax = dec.max(authorised, committed)
  const pct = (v: string | null | undefined) => Math.max(0, Math.min(100, (dec.ratio(v, scaleMax) ?? 0) * 100))

  const approvedPct = pct(approved)
  const remaining = dec.sub(authorised, approved)
  const withinRemaining = current && remaining ? (dec.cmp(current, remaining) === 1 ? (dec.isPositive(remaining) ? remaining : '0') : current) : null
  const excess = current && remaining ? dec.sub(current, withinRemaining ?? '0') : null
  const currentPct = pct(withinRemaining)
  const excessPct = excess && dec.isPositive(excess) ? pct(excess) : 0
  const authorisedPct = pct(authorised)
  const toneCls = { accent: 'bg-accent', ok: 'bg-ok', warn: 'bg-warn', bad: 'bg-bad' }[currentTone]

  const label = [
    `Authorised ${formatMoney(authorised, currency)}`,
    `previously approved ${formatMoney(approved, currency)}`,
    current ? `this invoice ${formatMoney(current, currency)}` : null,
    excessPct > 0 && excess ? `exceeds remaining by ${formatMoney(excess, currency)}` : null,
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <div>
      <div className={cn('relative w-full', compact ? 'h-2' : 'h-4')} role="img" aria-label={label}>
        <div className="absolute inset-y-0 left-0 rounded-sm bg-subtle ring-1 ring-line ring-inset" style={{ width: `${authorisedPct}%` }} />
        <div className="absolute inset-0 flex overflow-hidden rounded-sm">
          <div className="bg-ink-2/70" style={{ width: `${approvedPct}%` }} />
          {currentPct > 0 && <div className={toneCls} style={{ width: `${currentPct}%` }} />}
          {excessPct > 0 && (
            <div
              className="bg-bad"
              style={{
                width: `${excessPct}%`,
                backgroundImage:
                  'repeating-linear-gradient(135deg, rgba(255,255,255,.35) 0 4px, transparent 4px 8px)',
              }}
            />
          )}
        </div>
        {excessPct > 0 && (
          <div
            aria-hidden
            className="absolute -top-1 -bottom-1 w-0.5 bg-ink"
            style={{ left: `calc(${authorisedPct}% - 1px)` }}
            title="Authorised limit"
          />
        )}
      </div>
      {!compact && (
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-ink-2/70" /> Previously approved
          </span>
          {current && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className={cn('size-2 rounded-sm', toneCls)} /> {currentLabel}
            </span>
          )}
          {excessPct > 0 && (
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-sm bg-bad" /> Exceeds authorisation
            </span>
          )}
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden className="size-2 rounded-sm bg-subtle ring-1 ring-line" /> Unconsumed
          </span>
        </div>
      )}
    </div>
  )
}
