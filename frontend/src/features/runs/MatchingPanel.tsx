import { Link } from 'react-router-dom'
import { Building2, FileSearch, Info } from 'lucide-react'
import type { PoCandidate, RunDetail } from '@/lib/api/types'
import { formatMoney, formatQuantity } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Field, SectionLabel } from '@/components/ui/primitives'
import { EmptyState } from '@/components/ui/feedback'
import { Badge } from '@/components/ui/status'
import { CheckRow, PoBalancePanel } from './DecisionPanel'
import { hasCode } from './reconciliation'

export function CandidateRanking({ candidates, selectedId }: { candidates: PoCandidate[]; selectedId?: string | null }) {
  const ranked = [...candidates].sort((a, b) => b.score - a.score)
  const max = Math.max(1, ...ranked.map((c) => c.score))
  return (
    <div>
      <p className="flex items-start gap-1.5 border-y border-line bg-subtle/60 px-4 py-2 text-[12px] text-muted">
        <Info className="mt-px size-3.5 shrink-0" aria-hidden />
        Scores rank vendor, item, currency and value checks. They are not probabilities.
      </p>
      <ol className="divide-y divide-line" aria-label="Candidate purchase orders">
        {ranked.map((c, i) => (
          <li key={c.id} className={cn('px-4 py-3', c.id === selectedId && 'bg-ok-soft/50')}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-faint tnum">#{i + 1}</span>
              <Link to={`/purchase-orders/${c.id}`} className="font-mono text-[13px] font-medium text-ink hover:text-accent">
                {c.po_number}
              </Link>
              {c.vendor_name && <span className="text-[12px] text-muted">{c.vendor_name}</span>}
              {c.id === selectedId && <Badge tone="ok">Matched</Badge>}
              <span className="ml-auto inline-flex items-center gap-2">
                <span className="h-1.5 w-20 overflow-hidden rounded-full bg-subtle" aria-hidden>
                  <span className="block h-full bg-accent/70" style={{ width: `${(c.score / max) * 100}%` }} />
                </span>
                <span className="font-mono text-[12px] text-ink-2 tnum" title="Heuristic score, not a probability">
                  score {c.score.toFixed(2)}
                </span>
              </span>
            </div>
            {c.reasons.length > 0 && (
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[12.5px] text-ink-2">
                {c.reasons.map((r, j) => (
                  <li key={j}>{r}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function MatchingTab({ run }: { run: RunDetail }) {
  const inv = run.extracted_invoice
  const vendorChecks = run.checks.filter((c) => hasCode(c, 'VENDOR'))
  const verifiedVendor = vendorChecks.find((c) => c.code === 'VENDOR_VERIFIED' && c.status === 'pass')
  const poChecks = run.checks.filter((c) => hasCode(c, 'PO_', 'PURCHASE_ORDER') && !hasCode(c, 'BALANCE'))
  const po = run.matched_po

  if (!inv && run.po_candidates.length === 0 && !po) {
    return (
      <EmptyState
        icon={FileSearch}
        title={run.status === 'failed' ? 'Matching did not run' : 'Matching has not run yet'}
        description={
          run.status === 'failed'
            ? 'Processing stopped before vendor and purchase-order matching.'
            : 'Vendor and purchase-order matching runs after the invoice has been interpreted.'
        }
      />
    )
  }

  return (
    <div className="space-y-4 p-4">
      <section className="rounded-lg border border-line bg-surface" aria-labelledby="vendor-h">
        <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
          <Building2 className="size-4 text-muted" aria-hidden />
          <h3 id="vendor-h" className="text-[13px] font-semibold text-ink">
            Vendor
          </h3>
        </div>
        <dl className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-3">
          <Field label="Name on invoice" value={inv?.vendor_name} />
          <Field label="Identifier on invoice" value={inv?.vendor_identifier} mono missingLabel="Not stated" />
          <Field label="Matched vendor record" value={verifiedVendor?.actual} missingLabel="No match" />
        </dl>
        {vendorChecks.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {vendorChecks.map((c, i) => (
              <CheckRow key={i} c={c} />
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="po-h">
        <div className="border-b border-line px-4 py-2.5">
          <h3 id="po-h" className="text-[13px] font-semibold text-ink">
            Purchase order
          </h3>
          <p className="text-[12px] text-muted">
            Reference on invoice:{' '}
            {inv?.po_number ? (
              <span className="font-mono text-ink">{inv.po_number}</span>
            ) : (
              <span className="font-medium text-warn">none found</span>
            )}
          </p>
        </div>
        {po ? (
          <div className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-4">
            <Field label="Matched PO" value={po.po_number} mono />
            <Field label="Status" value={po.status} />
            <Field label="PO total" value={formatMoney(po.total, po.currency)} />
            <Field label="Line items" value={`${po.line_items.length}`} />
          </div>
        ) : (
          <p className="px-4 py-3 text-[13px] text-ink-2">
            {run.status === 'completed'
              ? 'No purchase order was matched automatically.'
              : 'Purchase-order matching has not completed yet.'}
          </p>
        )}
        {poChecks.length > 0 && (
          <ul className="divide-y divide-line border-t border-line">
            {poChecks.map((c, i) => (
              <CheckRow key={i} c={c} />
            ))}
          </ul>
        )}
        {run.po_candidates.length > 0 && (
          <div className="border-t border-line">
            <SectionLabel className="px-4 pt-3 pb-2">Candidates considered</SectionLabel>
            <CandidateRanking candidates={run.po_candidates} selectedId={po?.id} />
          </div>
        )}
      </section>

      {po && <PoBalancePanel run={run} />}

      {po && po.line_items.length > 0 && (
        <section className="rounded-lg border border-line bg-surface" aria-labelledby="po-lines-h">
          <h3 id="po-lines-h" className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink">
            PO lines at reconciliation
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-semibold tracking-wide text-faint uppercase">
                  <th scope="col" className="px-4 py-2">Item</th>
                  <th scope="col" className="px-3 py-2 text-right">Ordered</th>
                  <th scope="col" className="px-3 py-2 text-right">Approved</th>
                  <th scope="col" className="px-3 py-2 text-right">Remaining</th>
                  <th scope="col" className="px-4 py-2 text-right">Unit price</th>
                </tr>
              </thead>
              <tbody>
                {po.line_items.map((l, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-4 py-2">
                      <div className="text-ink">{l.description}</div>
                      {l.sku && <div className="font-mono text-[11px] text-faint">{l.sku}</div>}
                    </td>
                    <td className="px-3 py-2 text-right tnum">{formatQuantity(l.quantity)}</td>
                    <td className="px-3 py-2 text-right tnum">{formatQuantity(l.approved_quantity)}</td>
                    <td className="px-3 py-2 text-right font-medium tnum">{formatQuantity(l.remaining_quantity)}</td>
                    <td className="px-4 py-2 text-right tnum">{formatMoney(l.unit_price, po.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  )
}
