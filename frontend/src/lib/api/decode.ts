/**
 * Minimal runtime decoders for API responses.
 * Contract violations raise ApiContractError instead of being silently ignored.
 */
import {
  CHECK_STATUSES,
  DECISIONS,
  EVENT_STATUSES,
  FIXTURE_SCENARIOS,
  RUN_STATUSES,
  SEVERITIES,
  type ApiErrorBody,
  type BusinessCheck,
  type Dashboard,
  type EvidenceItem,
  type ExtractedInvoice,
  type Fixture,
  type Health,
  type InvoiceLineItem,
  type PoCandidate,
  type PoLineItem,
  type PurchaseOrder,
  type RunDetail,
  type RunEvent,
  type RunSummary,
  type SubmitRunResponse,
  type Vendor,
} from './types'

export class ApiContractError extends Error {
  readonly path: string
  constructor(path: string, problem: string) {
    super(`API contract mismatch at ${path}: ${problem}`)
    this.name = 'ApiContractError'
    this.path = path
  }
}

type Decoder<T> = (value: unknown, path: string) => T

function describe(value: unknown): string {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function obj(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ApiContractError(path, `expected object, received ${describe(value)}`)
  }
  return value as Record<string, unknown>
}

const str: Decoder<string> = (v, p) => {
  if (typeof v !== 'string') throw new ApiContractError(p, `expected string, received ${describe(v)}`)
  return v
}
const num: Decoder<number> = (v, p) => {
  if (typeof v !== 'number' || Number.isNaN(v)) throw new ApiContractError(p, `expected number, received ${describe(v)}`)
  return v
}
const bool: Decoder<boolean> = (v, p) => {
  if (typeof v !== 'boolean') throw new ApiContractError(p, `expected boolean, received ${describe(v)}`)
  return v
}
const DECIMAL_RE = /^-?\d+(\.\d+)?$/
const decimal: Decoder<string> = (v, p) => {
  // Contract: decimal strings. Tolerate JSON numbers only by failing loudly — floats lose precision.
  const s = str(v, p)
  if (!DECIMAL_RE.test(s.trim())) throw new ApiContractError(p, `expected decimal string, received "${s}"`)
  return s.trim()
}

function nullable<T>(d: Decoder<T>): Decoder<T | null> {
  return (v, p) => (v === null || v === undefined ? null : d(v, p))
}
function arr<T>(d: Decoder<T>): Decoder<T[]> {
  return (v, p) => {
    if (!Array.isArray(v)) throw new ApiContractError(p, `expected array, received ${describe(v)}`)
    return v.map((item, i) => d(item, `${p}[${i}]`))
  }
}
function oneOf<T extends string>(values: readonly T[]): Decoder<T> {
  return (v, p) => {
    const s = str(v, p)
    if (!(values as readonly string[]).includes(s)) {
      throw new ApiContractError(p, `unexpected value "${s}" (allowed: ${values.join(', ')})`)
    }
    return s as T
  }
}
function field<T>(o: Record<string, unknown>, key: string, d: Decoder<T>, path: string): T {
  return d(o[key], `${path}.${key}`)
}

export const decodeApiErrorBody: Decoder<ApiErrorBody> = (v, p) => {
  const o = obj(v, p)
  return {
    code: field(o, 'code', str, p),
    message: field(o, 'message', str, p),
    retryable: o.retryable === undefined ? false : field(o, 'retryable', bool, p),
  }
}

export const decodeHealth: Decoder<Health> = (v, p) => {
  const o = obj(v, p)
  return { status: field(o, 'status', str, p), provider_configured: field(o, 'provider_configured', bool, p) }
}

export const decodeRunSummary: Decoder<RunSummary> = (v, p) => {
  const o = obj(v, p)
  return {
    id: field(o, 'id', str, p),
    filename: field(o, 'filename', str, p),
    invoice_number: field(o, 'invoice_number', nullable(str), p),
    vendor_name: field(o, 'vendor_name', nullable(str), p),
    currency: field(o, 'currency', nullable(str), p),
    grand_total: field(o, 'grand_total', nullable(decimal), p),
    status: field(o, 'status', oneOf(RUN_STATUSES), p),
    decision: field(o, 'decision', nullable(oneOf(DECISIONS)), p),
    created_at: field(o, 'created_at', str, p),
    completed_at: field(o, 'completed_at', nullable(str), p),
    duration_ms: field(o, 'duration_ms', nullable(num), p),
  }
}

const decodeEvent: Decoder<RunEvent> = (v, p) => {
  const o = obj(v, p)
  const details = o.details === null || o.details === undefined ? {} : obj(o.details, `${p}.details`)
  return {
    id: field(o, 'id', str, p),
    stage: field(o, 'stage', str, p),
    status: field(o, 'status', oneOf(EVENT_STATUSES), p),
    message: field(o, 'message', str, p),
    timestamp: field(o, 'timestamp', str, p),
    duration_ms: field(o, 'duration_ms', nullable(num), p),
    details,
  }
}

const decodeCheck: Decoder<BusinessCheck> = (v, p) => {
  const o = obj(v, p)
  return {
    code: field(o, 'code', str, p),
    label: field(o, 'label', str, p),
    status: field(o, 'status', oneOf(CHECK_STATUSES), p),
    severity: field(o, 'severity', oneOf(SEVERITIES), p),
    expected: field(o, 'expected', nullable(str), p),
    actual: field(o, 'actual', nullable(str), p),
    message: field(o, 'message', str, p),
    recommended_action: field(o, 'recommended_action', nullable(str), p),
  }
}

const decodeInvoiceLine: Decoder<InvoiceLineItem> = (v, p) => {
  const o = obj(v, p)
  return {
    sku: field(o, 'sku', nullable(str), p),
    description: field(o, 'description', nullable(str), p) ?? '',
    quantity: field(o, 'quantity', nullable(decimal), p),
    unit_price: field(o, 'unit_price', nullable(decimal), p),
    amount: field(o, 'amount', nullable(decimal), p),
  }
}

const decodeEvidence: Decoder<EvidenceItem> = (v, p) => {
  const o = obj(v, p)
  return {
    field: field(o, 'field', str, p),
    page: field(o, 'page', nullable(num), p),
    quote: field(o, 'quote', nullable(str), p),
    verified: field(o, 'verified', bool, p),
  }
}

const decodeExtracted: Decoder<ExtractedInvoice> = (v, p) => {
  const o = obj(v, p)
  return {
    invoice_number: field(o, 'invoice_number', nullable(str), p),
    invoice_date: field(o, 'invoice_date', nullable(str), p),
    vendor_name: field(o, 'vendor_name', nullable(str), p),
    vendor_identifier: field(o, 'vendor_identifier', nullable(str), p),
    po_number: field(o, 'po_number', nullable(str), p),
    currency: field(o, 'currency', nullable(str), p),
    subtotal: field(o, 'subtotal', nullable(decimal), p),
    tax: field(o, 'tax', nullable(decimal), p),
    grand_total: field(o, 'grand_total', nullable(decimal), p),
    line_items: field(o, 'line_items', arr(decodeInvoiceLine), p),
    missing_fields: field(o, 'missing_fields', arr(str), p),
    evidence: field(o, 'evidence', arr(decodeEvidence), p),
  }
}

const decodeCandidate: Decoder<PoCandidate> = (v, p) => {
  const o = obj(v, p)
  return {
    id: field(o, 'id', str, p),
    po_number: field(o, 'po_number', str, p),
    vendor_name: field(o, 'vendor_name', nullable(str), p),
    score: field(o, 'score', num, p),
    reasons: field(o, 'reasons', arr(str), p),
  }
}

const decodePoLine: Decoder<PoLineItem> = (v, p) => {
  const o = obj(v, p)
  return {
    sku: field(o, 'sku', nullable(str), p),
    description: field(o, 'description', str, p),
    quantity: field(o, 'quantity', decimal, p),
    unit_price: field(o, 'unit_price', decimal, p),
    amount: field(o, 'amount', decimal, p),
    approved_quantity: field(o, 'approved_quantity', decimal, p),
    remaining_quantity: field(o, 'remaining_quantity', decimal, p),
  }
}

export const decodePurchaseOrder: Decoder<PurchaseOrder> = (v, p) => {
  const o = obj(v, p)
  return {
    id: field(o, 'id', str, p),
    po_number: field(o, 'po_number', str, p),
    vendor_id: field(o, 'vendor_id', str, p),
    vendor_name: field(o, 'vendor_name', str, p),
    currency: field(o, 'currency', str, p),
    status: field(o, 'status', str, p),
    subtotal: field(o, 'subtotal', decimal, p),
    tax: field(o, 'tax', decimal, p),
    total: field(o, 'total', decimal, p),
    approved_amount: field(o, 'approved_amount', decimal, p),
    remaining_amount: field(o, 'remaining_amount', decimal, p),
    line_items: field(o, 'line_items', arr(decodePoLine), p),
    related_invoices: o.related_invoices === undefined ? [] : field(o, 'related_invoices', arr(decodeRunSummary), p),
  }
}

export const decodeRunDetail: Decoder<RunDetail> = (v, p) => {
  const o = obj(v, p)
  return {
    ...decodeRunSummary(v, p),
    current_stage: field(o, 'current_stage', nullable(str), p),
    events: field(o, 'events', arr(decodeEvent), p),
    extracted_invoice: field(o, 'extracted_invoice', nullable(decodeExtracted), p),
    po_candidates: field(o, 'po_candidates', arr(decodeCandidate), p),
    matched_po: field(o, 'matched_po', nullable(decodePurchaseOrder), p),
    checks: field(o, 'checks', arr(decodeCheck), p),
    decision_summary: field(o, 'decision_summary', nullable(str), p),
    recommended_actions: field(o, 'recommended_actions', arr(str), p),
    error: field(o, 'error', nullable(decodeApiErrorBody), p),
  }
}

export const decodeDashboard: Decoder<Dashboard> = (v, p) => {
  const o = obj(v, p)
  return {
    total_runs: field(o, 'total_runs', num, p),
    approved_count: field(o, 'approved_count', num, p),
    review_count: field(o, 'review_count', num, p),
    rejected_count: field(o, 'rejected_count', num, p),
    failed_count: field(o, 'failed_count', num, p),
    active_count: field(o, 'active_count', num, p),
    average_duration_ms: field(o, 'average_duration_ms', nullable(num), p),
    recent_runs: field(o, 'recent_runs', arr(decodeRunSummary), p),
  }
}

export const decodeVendor: Decoder<Vendor> = (v, p) => {
  const o = obj(v, p)
  return { id: field(o, 'id', str, p), name: field(o, 'name', str, p), status: field(o, 'status', str, p) }
}

export const decodeFixture: Decoder<Fixture> = (v, p) => {
  const o = obj(v, p)
  return {
    id: field(o, 'id', str, p),
    filename: field(o, 'filename', str, p),
    title: field(o, 'title', str, p),
    description: field(o, 'description', str, p),
    scenario: field(o, 'scenario', oneOf(FIXTURE_SCENARIOS), p),
    sequence: field(o, 'sequence', num, p),
    download_url: field(o, 'download_url', str, p),
  }
}

export const decodeSubmitRun: Decoder<SubmitRunResponse> = (v, p) => {
  const o = obj(v, p)
  return { id: field(o, 'id', str, p), status: field(o, 'status', oneOf(RUN_STATUSES), p) }
}

export function decodeItems<T>(d: Decoder<T>): Decoder<T[]> {
  return (v, p) => field(obj(v, p), 'items', arr(d), p)
}
