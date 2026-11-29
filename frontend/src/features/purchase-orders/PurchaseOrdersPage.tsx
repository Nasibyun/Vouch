import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { PackageSearch, Search } from 'lucide-react'
import { usePurchaseOrders, useVendors } from '@/lib/api/hooks'
import { dec } from '@/lib/decimal'
import { formatMoney } from '@/lib/format'
import { Card, PageHeader, Skeleton } from '@/components/ui/primitives'
import { EmptyState, ErrorState } from '@/components/ui/feedback'
import { Badge } from '@/components/ui/status'
import { PoConsumptionBar } from '@/components/PoConsumptionBar'

export function PoStatusBadge({ status }: { status: string }) {
  const s = status.toUpperCase()
  const tone = s === 'OPEN' ? 'accent' : s === 'CLOSED' || s === 'FULLY_CONSUMED' ? 'neutral' : 'warn'
  return <Badge tone={tone}>{s.replace(/_/g, ' ').toLowerCase()}</Badge>
}

export function PurchaseOrdersPage() {
  const pos = usePurchaseOrders()
  const vendors = useVendors()
  const navigate = useNavigate()
  const [q, setQ] = useState('')

  const vendorStatus = useMemo(() => new Map((vendors.data ?? []).map((v) => [v.id, v.status])), [vendors.data])
  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase()
    const list = [...(pos.data ?? [])].sort((a, b) => a.po_number.localeCompare(b.po_number))
    return n ? list.filter((p) => `${p.po_number} ${p.vendor_name}`.toLowerCase().includes(n)) : list
  }, [pos.data, q])

  return (
    <div className="mx-auto max-w-[1360px] space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <PageHeader
        title="Purchase orders"
        description="Live balances in this workspace. Only approved invoices consume authorised value; reviewed, rejected and failed runs never do."
      />
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="relative w-full max-w-xs">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-faint" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search PO number or vendor…"
              aria-label="Search purchase orders"
              className="h-9 w-full rounded-full border border-line-strong bg-surface pr-4 pl-9 text-[13px] placeholder:text-faint transition-colors focus:border-ink focus:outline-none"
            />
          </div>
          <span className="text-[12px] text-muted">Amounts are shown in each PO's own currency and never combined.</span>
        </div>
        {pos.isPending ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 5 }, (_, i) => (
              <Skeleton key={i} className="h-12" />
            ))}
          </div>
        ) : pos.isError ? (
          <div className="p-4">
            <ErrorState error={pos.error} onRetry={() => void pos.refetch()} />
          </div>
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            title={q ? 'No purchase orders match' : 'No purchase orders in this workspace'}
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-[13px]">
              <caption className="sr-only">Purchase orders</caption>
              <thead>
                <tr className="border-b border-line text-[11px] font-semibold tracking-wide text-faint uppercase">
                  <th scope="col" className="px-4 py-2.5">PO</th>
                  <th scope="col" className="px-4 py-2.5">Vendor</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Authorised</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Approved</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Remaining</th>
                  <th scope="col" className="w-[220px] px-4 py-2.5">Consumption</th>
                  <th scope="col" className="px-4 py-2.5 text-right">Invoices</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((p) => {
                  const authorised = dec.add(p.approved_amount, p.remaining_amount) ?? p.total
                  const pct = Math.round((dec.ratio(p.approved_amount, authorised) ?? 0) * 100)
                  const vStatus = vendorStatus.get(p.vendor_id)
                  return (
                    <tr
                      key={p.id}
                      className="cursor-pointer border-b border-line last:border-0 transition-colors hover:bg-subtle/60"
                      onClick={(e) => {
                        if (!(e.target as HTMLElement).closest('a')) navigate(`/purchase-orders/${p.id}`)
                      }}
                    >
                      <td className="px-5 py-3">
                        <Link to={`/purchase-orders/${p.id}`} className="font-mono font-medium text-ink hover:text-accent">
                          {p.po_number}
                        </Link>
                        <div className="mt-0.5">
                          <PoStatusBadge status={p.status} />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="text-ink-2">{p.vendor_name}</div>
                        {vStatus && vStatus.toUpperCase() !== 'ACTIVE' && (
                          <span className="text-[11px] font-medium text-warn">Vendor {vStatus.toLowerCase()}</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right tnum">{formatMoney(authorised, p.currency)}</td>
                      <td className="px-4 py-2.5 text-right tnum">{formatMoney(p.approved_amount, p.currency)}</td>
                      <td className="px-4 py-2.5 text-right font-medium tnum">{formatMoney(p.remaining_amount, p.currency)}</td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2">
                          <div className="flex-1">
                            <PoConsumptionBar authorised={authorised} approved={p.approved_amount} currency={p.currency} compact />
                          </div>
                          <span className="w-9 text-right text-[12px] text-muted tnum">{pct}%</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-right text-muted tnum">{p.related_invoices.length}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  )
}
