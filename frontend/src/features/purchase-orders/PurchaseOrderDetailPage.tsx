import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, FileQuestion, Inbox } from 'lucide-react'
import { ApiError } from '@/lib/api/client'
import { usePurchaseOrder } from '@/lib/api/hooks'
import { dec } from '@/lib/decimal'
import { formatMoney, formatQuantity } from '@/lib/format'
import { cn } from '@/lib/cn'
import { ButtonLink, Card, CardHeader, Field, Skeleton } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { PoConsumptionBar } from '@/components/PoConsumptionBar'
import { RunsTable } from '@/components/RunsTable'
import { PoStatusBadge } from './PurchaseOrdersPage'

export function PurchaseOrderDetailPage() {
  const { poId = '' } = useParams()
  const q = usePurchaseOrder(poId)

  if (q.isPending) {
    return (
      <div className="mx-auto max-w-[1400px] space-y-4 p-4 sm:p-6">
        <Skeleton className="h-32" />
        <Skeleton className="h-64" />
      </div>
    )
  }
  if (q.isError) {
    const notFound = q.error instanceof ApiError && q.error.status === 404
    return (
      <div className="mx-auto max-w-[1400px] p-4 sm:p-6">
        {notFound ? (
          <Card>
            <EmptyState
              icon={FileQuestion}
              title="Purchase order not found"
              action={<ButtonLink to="/purchase-orders">All purchase orders</ButtonLink>}
            />
          </Card>
        ) : (
          <ErrorState error={q.error} onRetry={() => void q.refetch()} />
        )}
      </div>
    )
  }

  const po = q.data
  const authorised = dec.add(po.approved_amount, po.remaining_amount) ?? po.total
  const basis =
    dec.cmp(authorised, po.subtotal) === 0
      ? 'pre-tax subtotal'
      : dec.cmp(authorised, po.total) === 0
        ? 'total incl. tax'
        : 'authorised amount'

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div>
        <Link to="/purchase-orders" className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-ink">
          <ArrowLeft className="size-3.5" aria-hidden /> Purchase orders
        </Link>
        <h1 className="mt-0.5 flex flex-wrap items-center gap-2.5 text-lg font-semibold tracking-tight text-ink">
          <span className="font-mono">{po.po_number}</span>
          <PoStatusBadge status={po.status} />
        </h1>
        <p className="text-[13px] text-muted">{po.vendor_name}</p>
      </div>

      <Card>
        <CardHeader
          title="Current live balance"
          description={`Consumption is measured against the ${basis}. Only approved invoices consume balance.`}
        />
        <div className="space-y-4 p-4">
          <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
            <Field label="Subtotal" value={formatMoney(po.subtotal, po.currency)} />
            <Field label="Tax" value={formatMoney(po.tax, po.currency)} />
            <Field label="PO total" value={formatMoney(po.total, po.currency)} />
            <Field label="Approved invoices" value={formatMoney(po.approved_amount, po.currency)} />
            <Field
              label="Remaining authorised"
              value={<span className="font-semibold">{formatMoney(po.remaining_amount, po.currency)}</span>}
            />
            <Field label="Currency" value={po.currency} />
          </dl>
          <PoConsumptionBar authorised={authorised} approved={po.approved_amount} currency={po.currency} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Line items" description="Ordered, approved and remaining quantities." />
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11px] font-semibold tracking-wide text-faint uppercase">
                <th scope="col" className="px-4 py-2.5">Item</th>
                <th scope="col" className="px-4 py-2.5 text-right">Unit price</th>
                <th scope="col" className="px-4 py-2.5 text-right">Ordered</th>
                <th scope="col" className="px-4 py-2.5 text-right">Approved</th>
                <th scope="col" className="px-4 py-2.5 text-right">Remaining</th>
                <th scope="col" className="w-[160px] px-4 py-2.5">Quantity used</th>
                <th scope="col" className="px-4 py-2.5 text-right">Line amount</th>
              </tr>
            </thead>
            <tbody>
              {po.line_items.map((l, i) => {
                const used = Math.min(100, Math.round((dec.ratio(l.approved_quantity, l.quantity) ?? 0) * 100))
                return (
                  <tr key={i} className="border-b border-line last:border-0">
                    <td className="px-4 py-2.5">
                      <div className="text-ink">{l.description}</div>
                      {l.sku && <div className="font-mono text-[11px] text-faint">{l.sku}</div>}
                    </td>
                    <td className="px-4 py-2.5 text-right tnum">{formatMoney(l.unit_price, po.currency)}</td>
                    <td className="px-4 py-2.5 text-right tnum">{formatQuantity(l.quantity)}</td>
                    <td className="px-4 py-2.5 text-right tnum">{formatQuantity(l.approved_quantity)}</td>
                    <td className={cn('px-4 py-2.5 text-right font-medium tnum', dec.isZero(l.remaining_quantity) && 'text-muted')}>
                      {formatQuantity(l.remaining_quantity)}
                    </td>
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-subtle" aria-hidden>
                          <div className="h-full bg-ink-2/70" style={{ width: `${used}%` }} />
                        </div>
                        <span className="w-9 text-right text-[12px] text-muted tnum">{used}%</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right tnum">{formatMoney(l.amount, po.currency)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </Card>

      <Card>
        <CardHeader
          title="Related invoices"
          description="Runs reconciled against this PO. Each run's own page shows the balance snapshot it was evaluated against."
        />
        {po.related_invoices.length === 0 ? (
          <EmptyState icon={Inbox} title="No invoices have been reconciled against this PO yet" className="py-8" />
        ) : (
          <RunsTable runs={po.related_invoices} dense caption="Related invoices" />
        )}
      </Card>
    </div>
  )
}
