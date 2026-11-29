/**
 * Types for the frozen InvoiceIQ API contract.
 * Money and quantities are decimal strings — never parse them into floats for logic.
 */

export type DecimalString = string
export type IsoTimestamp = string

export const RUN_STATUSES = ['queued', 'running', 'completed', 'failed'] as const
export type RunStatus = (typeof RUN_STATUSES)[number]

export const DECISIONS = ['APPROVED', 'REVIEW', 'REJECTED'] as const
export type Decision = (typeof DECISIONS)[number]

export const STAGES = [
  'ingestion',
  'document_extraction',
  'ai_extraction',
  'field_validation',
  'vendor_matching',
  'po_matching',
  'duplicate_check',
  'financial_reconciliation',
  'decision',
  'persistence',
] as const
export type Stage = (typeof STAGES)[number]

export const EVENT_STATUSES = ['pending', 'running', 'completed', 'failed', 'skipped'] as const
export type EventStatus = (typeof EVENT_STATUSES)[number]

export const CHECK_STATUSES = ['pass', 'fail', 'warning', 'skipped'] as const
export type CheckStatus = (typeof CHECK_STATUSES)[number]

export const SEVERITIES = ['info', 'review', 'blocking'] as const
export type Severity = (typeof SEVERITIES)[number]

export const FIXTURE_SCENARIOS = [
  'happy_path',
  'duplicate',
  'partial',
  'ambiguous_po',
  'scanned_discrepancy',
  'additional',
] as const
export type FixtureScenario = (typeof FIXTURE_SCENARIOS)[number]

export interface ApiErrorBody {
  code: string
  message: string
  retryable: boolean
}

export interface Health {
  status: string
  provider_configured: boolean
}

export interface RunSummary {
  id: string
  filename: string
  invoice_number: string | null
  vendor_name: string | null
  currency: string | null
  grand_total: DecimalString | null
  status: RunStatus
  decision: Decision | null
  created_at: IsoTimestamp
  completed_at: IsoTimestamp | null
  duration_ms: number | null
}

export interface RunEvent {
  id: string
  /** Known stage identifier, or an unrecognised string rendered verbatim. */
  stage: string
  status: EventStatus
  message: string
  timestamp: IsoTimestamp
  duration_ms: number | null
  details: Record<string, unknown>
}

export interface BusinessCheck {
  code: string
  label: string
  status: CheckStatus
  severity: Severity
  expected: string | null
  actual: string | null
  message: string
  recommended_action: string | null
}

export interface InvoiceLineItem {
  sku: string | null
  description: string
  quantity: DecimalString | null
  unit_price: DecimalString | null
  amount: DecimalString | null
}

export interface EvidenceItem {
  field: string
  page: number | null
  quote: string | null
  verified: boolean
}

export interface ExtractedInvoice {
  invoice_number: string | null
  invoice_date: string | null
  vendor_name: string | null
  vendor_identifier: string | null
  po_number: string | null
  currency: string | null
  subtotal: DecimalString | null
  tax: DecimalString | null
  grand_total: DecimalString | null
  line_items: InvoiceLineItem[]
  missing_fields: string[]
  evidence: EvidenceItem[]
}

export interface PoCandidate {
  id: string
  po_number: string
  vendor_name: string | null
  score: number
  reasons: string[]
}

export interface PoLineItem {
  sku: string | null
  description: string
  quantity: DecimalString
  unit_price: DecimalString
  amount: DecimalString
  approved_quantity: DecimalString
  remaining_quantity: DecimalString
}

export interface PurchaseOrder {
  id: string
  po_number: string
  vendor_id: string
  vendor_name: string
  currency: string
  status: string
  subtotal: DecimalString
  tax: DecimalString
  total: DecimalString
  approved_amount: DecimalString
  remaining_amount: DecimalString
  line_items: PoLineItem[]
  related_invoices: RunSummary[]
}

export interface RunDetail extends RunSummary {
  current_stage: string | null
  events: RunEvent[]
  extracted_invoice: ExtractedInvoice | null
  po_candidates: PoCandidate[]
  matched_po: PurchaseOrder | null
  checks: BusinessCheck[]
  decision_summary: string | null
  recommended_actions: string[]
  error: ApiErrorBody | null
}

export interface Dashboard {
  total_runs: number
  approved_count: number
  review_count: number
  rejected_count: number
  failed_count: number
  active_count: number
  average_duration_ms: number | null
  recent_runs: RunSummary[]
}

export interface Vendor {
  id: string
  name: string
  status: string
}

export interface Fixture {
  id: string
  filename: string
  title: string
  description: string
  scenario: FixtureScenario
  sequence: number
  download_url: string
}

export interface SubmitRunResponse {
  id: string
  status: RunStatus
}

export interface ItemsResponse<T> {
  items: T[]
}
