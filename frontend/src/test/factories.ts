/** Test-only data factories shaped exactly like the frozen API contract. Never imported by app code. */
import type {
  BusinessCheck,
  Dashboard,
  ExtractedInvoice,
  Fixture,
  PurchaseOrder,
  RunDetail,
  RunEvent,
  RunSummary,
  Stage,
} from '@/lib/api/types'
import { STAGES } from '@/lib/api/types'

const T0 = Date.parse('2026-11-29T10:00:00.000Z')
const iso = (offsetMs: number) => new Date(T0 + offsetMs).toISOString()

export function runSummary(over: Partial<RunSummary> = {}): RunSummary {
  return {
    id: 'run-1',
    filename: 'branch-network.pdf',
    invoice_number: 'INV-2041',
    vendor_name: 'Northwind Networks Pvt Ltd',
    currency: 'INR',
    grand_total: '20768.00',
    status: 'completed',
    decision: 'APPROVED',
    created_at: iso(0),
    completed_at: iso(4200),
    duration_ms: 4200,
    ...over,
  }
}

export function events(upTo: number, opts: { running?: Stage; failed?: Stage; skipped?: Stage[] } = {}): RunEvent[] {
  const out: RunEvent[] = []
  STAGES.slice(0, upTo).forEach((stage, i) => {
    const status = opts.failed === stage ? 'failed' : opts.skipped?.includes(stage) ? 'skipped' : 'completed'
    out.push({
      id: `ev-${stage}-start`,
      stage,
      status: 'running',
      message: `Started ${stage}`,
      timestamp: iso(i * 400),
      duration_ms: null,
      details: {},
    })
    out.push({
      id: `ev-${stage}-end`,
      stage,
      status,
      message: status === 'failed' ? `Stage ${stage} failed` : `Finished ${stage}`,
      timestamp: iso(i * 400 + 350),
      duration_ms: 350,
      details: stage === 'document_extraction' ? { mode: 'native_text', pages: 1 } : {},
    })
  })
  if (opts.running) {
    const i = STAGES.indexOf(opts.running)
    out.push({
      id: `ev-${opts.running}-run`,
      stage: opts.running,
      status: 'running',
      message: `Working on ${opts.running}`,
      timestamp: iso(i * 400),
      duration_ms: null,
      details: {},
    })
  }
  return out
}

export function extracted(over: Partial<ExtractedInvoice> = {}): ExtractedInvoice {
  return {
    invoice_number: 'INV-2041',
    invoice_date: '2026-11-20',
    vendor_name: 'Northwind Networks Pvt Ltd',
    vendor_identifier: '29ABCDE1234F1Z5',
    po_number: 'PO-1040',
    currency: 'INR',
    subtotal: '17600.00',
    tax: '3168.00',
    grand_total: '20768.00',
    line_items: [
      { sku: 'SW-24', description: '24-port switch', quantity: '2', unit_price: '8000.00', amount: '16000.00' },
      { sku: 'CAB-6', description: 'Cat6 cable', quantity: '4', unit_price: '400.00', amount: '1600.00' },
    ],
    missing_fields: [],
    evidence: [
      { field: 'grand_total', page: 1, quote: 'Total INR 20,768.00', verified: true },
      { field: 'invoice_date', page: 1, quote: '20 Nov 2026', verified: false },
    ],
    ...over,
  }
}

export function purchaseOrder(over: Partial<PurchaseOrder> = {}): PurchaseOrder {
  return {
    id: 'po-1040',
    po_number: 'PO-1040',
    vendor_id: 'v-1',
    vendor_name: 'Northwind Networks Pvt Ltd',
    currency: 'INR',
    status: 'OPEN',
    subtotal: '100000.00',
    tax: '18000.00',
    total: '118000.00',
    approved_amount: '60000.00',
    remaining_amount: '40000.00',
    line_items: [
      {
        sku: 'SW-24',
        description: '24-port switch',
        quantity: '10',
        unit_price: '8000.00',
        amount: '80000.00',
        approved_quantity: '6',
        remaining_quantity: '4',
      },
      {
        sku: 'CAB-6',
        description: 'Cat6 cable',
        quantity: '50',
        unit_price: '400.00',
        amount: '20000.00',
        approved_quantity: '30',
        remaining_quantity: '20',
      },
    ],
    related_invoices: [],
    ...over,
  }
}

export function check(over: Partial<BusinessCheck> = {}): BusinessCheck {
  return {
    code: 'ARITHMETIC_TOTALS',
    label: 'Invoice arithmetic',
    status: 'pass',
    severity: 'info',
    expected: null,
    actual: null,
    message: 'Line items, subtotal, tax and total reconcile.',
    recommended_action: null,
    ...over,
  }
}

export function runDetail(over: Partial<RunDetail> = {}): RunDetail {
  return {
    ...runSummary(),
    current_stage: 'persistence',
    events: events(10),
    extracted_invoice: extracted(),
    po_candidates: [],
    matched_po: purchaseOrder(),
    checks: [check(), check({ code: 'VENDOR_APPROVED', label: 'Approved vendor', message: 'Vendor is active.' })],
    decision_summary: 'All two-way matching controls passed.',
    recommended_actions: [],
    error: null,
    ...over,
  }
}

export function activeRun(stage: Stage, index: number): RunDetail {
  return runDetail({
    status: 'running',
    decision: null,
    completed_at: null,
    duration_ms: null,
    current_stage: stage,
    events: events(index, { running: stage }),
    extracted_invoice: index > 2 ? extracted() : null,
    matched_po: null,
    checks: [],
    decision_summary: null,
  })
}

export function dashboard(over: Partial<Dashboard> = {}): Dashboard {
  return {
    total_runs: 0,
    approved_count: 0,
    review_count: 0,
    rejected_count: 0,
    failed_count: 0,
    active_count: 0,
    average_duration_ms: null,
    recent_runs: [],
    ...over,
  }
}

export function fixture(over: Partial<Fixture> = {}): Fixture {
  return {
    id: 'fx-happy',
    filename: 'branch-network.pdf',
    title: 'Network equipment invoice',
    description: 'Clean invoice matching PO-1040.',
    scenario: 'happy_path',
    sequence: 1,
    download_url: '/api/fixtures/fx-happy/download',
    ...over,
  }
}

export const PDF_BYTES = new TextEncoder().encode('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')
