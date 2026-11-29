import { AlertTriangle, FileSearch, Quote, ShieldCheck, ShieldQuestion } from 'lucide-react'
import type { EvidenceItem, RunDetail } from '@/lib/api/types'
import { formatBusinessDate, formatMoney, formatQuantity, humanizeKey } from '@/lib/format'
import { cn } from '@/lib/cn'
import { Field } from '@/components/ui/primitives'
import { Callout, EmptyState } from '@/components/ui/feedback'
import { arithmeticCheck, compareLines } from './reconciliation'

function EvidenceList({ evidence, onJump }: { evidence: EvidenceItem[]; onJump: (page: number) => void }) {
  if (evidence.length === 0) {
    return <p className="px-4 py-3 text-[13px] text-muted">No source evidence was returned for this invoice.</p>
  }
  return (
    <ul className="divide-y divide-line">
      {evidence.map((e, i) => (
        <li key={`${e.field}-${i}`} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-4 py-2.5">
          <span className="w-36 shrink-0 text-[12px] font-medium text-ink-2">{humanizeKey(e.field)}</span>
          <div className="min-w-0 flex-1">
            {e.quote ? (
              <blockquote className="flex items-start gap-1.5 font-mono text-[12px] break-words text-ink">
                <Quote className="mt-0.5 size-3 shrink-0 text-faint" aria-hidden />
                {/* Rendered as text — never as HTML. */}
                <span>{e.quote}</span>
              </blockquote>
            ) : (
              <span className="text-[12px] text-faint italic">No quote available</span>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {e.page != null ? (
              <button
                type="button"
                onClick={() => onJump(e.page!)}
                className="rounded border border-line px-1.5 py-0.5 text-[11px] font-medium text-accent hover:bg-accent-soft"
                aria-label={`Show page ${e.page} in the document viewer`}
              >
                p. {e.page}
              </button>
            ) : (
              <span className="text-[11px] text-faint">page unknown</span>
            )}
            {e.verified ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok" title="Quote found in the document text">
                <ShieldCheck className="size-3.5" aria-hidden /> Verified in text
              </span>
            ) : (
              <span
                className="inline-flex items-center gap-1 text-[11px] font-medium text-warn"
                title="The service could not confirm this quote in the document text"
              >
                <ShieldQuestion className="size-3.5" aria-hidden /> Unverified
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  )
}

export function InvoiceDataTab({ run, onJumpToPage }: { run: RunDetail; onJumpToPage: (page: number) => void }) {
  const inv = run.extracted_invoice
  if (!inv) {
    return (
      <EmptyState
        icon={FileSearch}
        title={run.status === 'failed' ? 'No invoice data was extracted' : 'Invoice not interpreted yet'}
        description={
          run.status === 'failed'
            ? 'Processing failed before structured fields were produced. Nothing shown here is inferred.'
            : 'Fields appear after the AI interpretation stage completes.'
        }
      />
    )
  }
  const cur = inv.currency
  const lines = compareLines(inv.line_items, run.matched_po?.line_items)
  const arithmetic = arithmeticCheck(run)
  const anyLineFlag = lines.some((l) => l.qtyExceedsRemaining || l.priceDiffers)

  return (
    <div className="space-y-4 p-4">
      {inv.missing_fields.length > 0 && (
        <Callout tone="warn" icon={AlertTriangle} title="Missing or unreadable fields">
          <p>
            The following could not be found on the invoice and were not guessed:{' '}
            <span className="font-medium text-ink">{inv.missing_fields.map(humanizeKey).join(', ')}</span>.
          </p>
        </Callout>
      )}

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="ident-h">
        <h3 id="ident-h" className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink">
          Invoice identity
        </h3>
        <dl className="grid grid-cols-2 gap-4 px-4 py-3 sm:grid-cols-3">
          <Field label="Invoice number" value={inv.invoice_number} mono />
          <Field label="Invoice date" value={inv.invoice_date ? formatBusinessDate(inv.invoice_date) : null} />
          <Field label="PO reference" value={inv.po_number} mono missingLabel="Not stated on invoice" />
          <Field label="Vendor" value={inv.vendor_name} />
          <Field label="Vendor identifier" value={inv.vendor_identifier} mono missingLabel="Not stated" />
          <Field label="Currency" value={inv.currency} />
        </dl>
      </section>

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="amounts-h">
        <h3 id="amounts-h" className="border-b border-line px-4 py-2.5 text-[13px] font-semibold text-ink">
          Amounts
        </h3>
        <dl className="grid grid-cols-3 gap-4 px-4 py-3">
          <Field label="Subtotal" value={inv.subtotal ? formatMoney(inv.subtotal, cur) : null} />
          <Field label="Tax" value={inv.tax ? formatMoney(inv.tax, cur) : null} />
          <Field
            label="Invoice total"
            value={inv.grand_total ? <span className="font-semibold">{formatMoney(inv.grand_total, cur)}</span> : null}
          />
        </dl>
        {arithmetic && (
          <div
            className={cn(
              'mx-4 mb-3 rounded border px-3 py-2 text-[12.5px]',
              arithmetic.status === 'pass' ? 'border-ok-line bg-ok-soft' : arithmetic.status === 'skipped' ? 'border-line bg-subtle' : 'border-warn-line bg-warn-soft',
            )}
          >
            <div className="font-medium text-ink">Independent arithmetic check · {arithmetic.label}</div>
            <p className="text-ink-2">{arithmetic.message}</p>
            {(arithmetic.expected || arithmetic.actual) && (
              <p className="mt-1 font-mono text-[12px] text-ink-2">
                expected {arithmetic.expected ?? '—'} · stated {arithmetic.actual ?? '—'}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="lines-h">
        <div className="border-b border-line px-4 py-2.5">
          <h3 id="lines-h" className="text-[13px] font-semibold text-ink">
            Line items {run.matched_po && <span className="font-normal text-muted">vs. {run.matched_po.po_number}</span>}
          </h3>
          {anyLineFlag && (
            <p className="text-[12px] text-muted">
              Highlighted cells differ from the PO. They are visual aids — the decision comes from the validation checks.
            </p>
          )}
        </div>
        {lines.length === 0 ? (
          <p className="px-4 py-3 text-[13px] text-muted">No itemised lines on this invoice (it may be billed as a bundle).</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-[12.5px]">
              <thead>
                <tr className="border-b border-line text-left text-[11px] font-semibold tracking-wide text-faint uppercase">
                  <th scope="col" className="px-4 py-2">Item</th>
                  <th scope="col" className="px-3 py-2 text-right">Invoiced qty</th>
                  <th scope="col" className="px-3 py-2 text-right">PO remaining</th>
                  <th scope="col" className="px-3 py-2 text-right">Invoice price</th>
                  <th scope="col" className="px-3 py-2 text-right">PO price</th>
                  <th scope="col" className="px-4 py-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l, i) => (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-4 py-2">
                      <div className="text-ink">{l.invoice.description || '—'}</div>
                      <div className="font-mono text-[11px] text-faint">
                        {l.invoice.sku ?? 'no SKU'}
                        {!l.po && run.matched_po && <span className="ml-2 font-sans text-warn">not on PO</span>}
                      </div>
                    </td>
                    <td className={cn('px-3 py-2 text-right tnum', l.qtyExceedsRemaining && 'bg-warn-soft font-semibold text-warn')}>
                      {formatQuantity(l.invoice.quantity)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted tnum">{l.po ? formatQuantity(l.po.remaining_quantity) : '—'}</td>
                    <td className={cn('px-3 py-2 text-right tnum', l.priceDiffers && 'bg-warn-soft font-semibold text-warn')}>
                      {formatMoney(l.invoice.unit_price, cur)}
                    </td>
                    <td className="px-3 py-2 text-right text-muted tnum">
                      {l.po ? formatMoney(l.po.unit_price, run.matched_po?.currency) : '—'}
                    </td>
                    <td className="px-4 py-2 text-right font-medium tnum">{formatMoney(l.invoice.amount, cur)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="rounded-lg border border-line bg-surface" aria-labelledby="evidence-h">
        <div className="border-b border-line px-4 py-2.5">
          <h3 id="evidence-h" className="text-[13px] font-semibold text-ink">
            Source evidence
          </h3>
          <p className="text-[12px] text-muted">
            Text quoted by the interpreter for each field. “Verified” means the service found the quote in the document text.
          </p>
        </div>
        <EvidenceList evidence={inv.evidence} onJump={onJumpToPage} />
      </section>
    </div>
  )
}
