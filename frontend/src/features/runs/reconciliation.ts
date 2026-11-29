/**
 * Presentation helpers that arrange backend results for display.
 * They never decide anything: decisions and check outcomes come from the API as-is.
 */
import { dec } from '@/lib/decimal'
import type { BusinessCheck, InvoiceLineItem, PoLineItem, PurchaseOrder, RunDetail } from '@/lib/api/types'

export const hasCode = (c: BusinessCheck, ...fragments: string[]) =>
  fragments.some((f) => c.code.toUpperCase().includes(f))

export const isProblem = (c: BusinessCheck) => c.status === 'fail' || c.status === 'warning'

export function findCheck(run: RunDetail, ...fragments: string[]): BusinessCheck | undefined {
  return run.checks.find((c) => hasCode(c, ...fragments))
}

/** Orders checks for review: blocking failures, review failures, warnings, passes, skipped. */
export function sortChecks(checks: BusinessCheck[]): BusinessCheck[] {
  const rank = (c: BusinessCheck) => {
    if (c.status === 'fail') return c.severity === 'blocking' ? 0 : c.severity === 'review' ? 1 : 2
    if (c.status === 'warning') return 3
    if (c.status === 'pass') return 4
    return 5
  }
  return [...checks].sort((a, b) => rank(a) - rank(b))
}

export function duplicateCheck(run: RunDetail): BusinessCheck | undefined {
  const c = findCheck(run, 'DUPLICATE')
  return c && c.status === 'fail' ? c : undefined
}

export interface PoBalanceView {
  po: PurchaseOrder
  /** Authorised amount on the basis used for consumption (approved + remaining). */
  authorised: string
  basisLabel: string
  previouslyApproved: string
  remaining: string
  /** Value of this invoice on the same basis, when it can be determined. */
  current: string | null
  currentSource: string
  excess: string | null
  balanceCheck: BusinessCheck | undefined
}

const DECIMAL = /^-?\d+(\.\d+)?$/

export function buildPoBalance(run: RunDetail): PoBalanceView | null {
  const po = run.matched_po
  if (!po) return null
  const authorised = dec.add(po.approved_amount, po.remaining_amount) ?? po.total
  let basisLabel = 'Authorised amount'
  if (dec.cmp(authorised, po.subtotal) === 0) basisLabel = 'Authorised (pre-tax subtotal)'
  else if (dec.cmp(authorised, po.total) === 0) basisLabel = 'Authorised (total incl. tax)'

  const balanceCheck = run.checks.find((c) => hasCode(c, 'BALANCE', 'OVERBILL', 'CUMULATIVE'))
  let current: string | null = null
  let currentSource = ''
  const sameCurrency = run.extracted_invoice?.currency === po.currency
  if (sameCurrency && balanceCheck?.actual && DECIMAL.test(balanceCheck.actual.trim())) {
    current = balanceCheck.actual.trim()
    currentSource = `the amount evaluated by the “${balanceCheck.label}” check`
  } else if (sameCurrency && run.extracted_invoice) {
    const inv = run.extracted_invoice
    const useSubtotal = basisLabel.includes('subtotal')
    current = useSubtotal ? inv.subtotal : inv.grand_total
    currentSource = useSubtotal ? 'the invoice net subtotal' : 'the invoice total'
  }
  const diff = current ? dec.sub(current, po.remaining_amount) : null
  const excess = diff && dec.isPositive(diff) ? diff : null
  return {
    po,
    authorised,
    basisLabel,
    previouslyApproved: po.approved_amount,
    remaining: po.remaining_amount,
    current,
    currentSource,
    excess,
    balanceCheck,
  }
}

export interface LineComparison {
  invoice: InvoiceLineItem
  po: PoLineItem | null
  qtyExceedsRemaining: boolean
  priceDiffers: boolean
}

const norm = (s: string | null | undefined) => (s ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

export function arithmeticCheck(run: RunDetail): BusinessCheck | undefined {
  const arithmetic = run.checks.filter((check) =>
    hasCode(check, 'LINE_AMOUNT_MISMATCH', 'SUBTOTAL_MISMATCH', 'GRAND_TOTAL_MISMATCH', 'ARITH'),
  )
  return arithmetic.find(isProblem) ?? arithmetic.find((check) => hasCode(check, 'GRAND_TOTAL')) ?? arithmetic[0]
}

export function compareLines(invoiceLines: InvoiceLineItem[], poLines: PoLineItem[] | undefined): LineComparison[] {
  const pool = poLines ?? []
  return invoiceLines.map((line) => {
    const key = norm(line.sku || line.description)
    const matches = key ? pool.filter((p) => norm(line.sku ? p.sku : p.description) === key) : []
    const po = matches.length === 1 ? matches[0]! : null
    return {
      invoice: line,
      po,
      qtyExceedsRemaining: !!po && dec.cmp(line.quantity, po.remaining_quantity) === 1,
      priceDiffers: !!po && line.unit_price != null && dec.cmp(line.unit_price, po.unit_price) !== 0,
    }
  })
}
