import { Link, useNavigate } from 'react-router-dom'
import { cn } from '@/lib/cn'
import type { RunSummary } from '@/lib/api/types'
import { formatDateTime, formatDuration, formatMoney, formatRelative } from '@/lib/format'
import { DecisionBadge, RunStatusBadge } from './ui/status'

export function RunsTable({
  runs,
  dense,
  showFilename = true,
  caption,
}: {
  runs: RunSummary[]
  dense?: boolean
  showFilename?: boolean
  caption?: string
}) {
  const navigate = useNavigate()
  const cell = dense ? 'px-4 py-2.5' : 'px-5 py-3.5'
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[760px] border-collapse text-left text-[13px]">
        {caption && <caption className="sr-only">{caption}</caption>}
        <thead>
          <tr className="border-b border-line text-[11px] font-medium tracking-wider text-faint uppercase">
            <th scope="col" className={cell}>Invoice</th>
            <th scope="col" className={cell}>Vendor</th>
            <th scope="col" className={cn(cell, 'text-right')}>Amount</th>
            <th scope="col" className={cell}>Execution</th>
            <th scope="col" className={cell}>Decision</th>
            <th scope="col" className={cn(cell, 'text-right')}>Duration</th>
            <th scope="col" className={cell}>Created</th>
          </tr>
        </thead>
        <tbody>
          {runs.map((r) => (
            <tr
              key={r.id}
              onClick={(e) => {
                if ((e.target as HTMLElement).closest('a')) return
                navigate(`/runs/${r.id}`)
              }}
              className="cursor-pointer border-b border-line last:border-b-0 transition-colors hover:bg-subtle/60"
            >
              <td className={cn(cell, 'max-w-[260px]')}>
                <Link to={`/runs/${r.id}`} className="block truncate font-medium text-ink hover:text-accent">
                  {r.invoice_number ?? <span className="text-muted italic">No invoice number</span>}
                </Link>
                {showFilename && <div className="truncate text-[12px] text-faint">{r.filename}</div>}
              </td>
              <td className={cn(cell, 'max-w-[220px] truncate text-ink-2')}>
                {r.vendor_name ?? <span className="text-faint">—</span>}
              </td>
              <td className={cn(cell, 'text-right tnum whitespace-nowrap text-ink')}>
                {formatMoney(r.grand_total, r.currency)}
              </td>
              <td className={cell}>
                <RunStatusBadge status={r.status} />
              </td>
              <td className={cell}>
                <DecisionBadge decision={r.decision} status={r.status} />
              </td>
              <td className={cn(cell, 'text-right tnum whitespace-nowrap text-muted')}>{formatDuration(r.duration_ms)}</td>
              <td className={cn(cell, 'whitespace-nowrap text-muted')} title={formatDateTime(r.created_at)}>
                {formatRelative(r.created_at)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
