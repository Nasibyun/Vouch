import { expect, test, type Page } from '@playwright/test'

/**
 * Visual and behavioural checks of decision screens using TEST-ONLY route mocks shaped exactly like
 * the frozen API contract. Used because real decisions require a configured AI provider. The
 * production bundle contains no mocks.
 */
const shots = process.env.E2E_SCREENSHOTS
const T = (ms: number) => new Date(Date.parse('2026-11-29T10:00:00Z') + ms).toISOString()
const STAGES = [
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
]
const events = STAGES.flatMap((stage, i) => [
  { id: `${stage}-a`, stage, status: 'running', message: 'Started', timestamp: T(i * 300), duration_ms: null, details: {} },
  {
    id: `${stage}-b`,
    stage,
    status: 'completed',
    message: `${stage.replace(/_/g, ' ')} completed.`,
    timestamp: T(i * 300 + 200 + i * 40),
    duration_ms: 200 + i * 40,
    details: stage === 'document_extraction' ? { mode: 'multimodal', page_count: 1 } : {},
  },
])
const po = {
  id: 'po-1040',
  po_number: 'PO-1040',
  vendor_id: 'vendor-01',
  vendor_name: 'Juniper Ridge Industrial Supply',
  currency: 'INR',
  status: 'OPEN',
  subtotal: '100000.00',
  tax: '18000.00',
  total: '118000.00',
  approved_amount: '95000.00',
  remaining_amount: '5000.00',
  line_items: [
    {
      sku: 'VLV-40',
      description: 'Stainless isolation valve DN40',
      quantity: '100',
      unit_price: '1000.00',
      amount: '100000.00',
      approved_quantity: '95',
      remaining_quantity: '5',
    },
  ],
  related_invoices: [],
}
const base = {
  id: 'run-e2',
  filename: 'partial-overrun.pdf',
  invoice_number: 'JR-7714',
  vendor_name: 'Juniper Ridge Industrial Supply',
  currency: 'INR',
  grand_total: '11800.00',
  status: 'completed',
  decision: 'REVIEW',
  created_at: T(0),
  completed_at: T(4200),
  duration_ms: 4200,
  current_stage: 'persistence',
  events,
  extracted_invoice: {
    invoice_number: 'JR-7714',
    invoice_date: '2026-11-20',
    vendor_name: 'Juniper Ridge Industrial Supply',
    vendor_identifier: 'SUP-001',
    po_number: 'PO-1040',
    currency: 'INR',
    subtotal: '10000.00',
    tax: '1800.00',
    grand_total: '11800.00',
    line_items: [
      { sku: 'VLV-40', description: 'Stainless isolation valve DN40', quantity: '10', unit_price: '1000.00', amount: '10000.00' },
    ],
    missing_fields: [],
    evidence: [
      { field: 'grand_total', page: 1, quote: 'Grand total INR 11800.00', verified: true },
      { field: 'po_number', page: 1, quote: 'PO reference: PO-1040', verified: false },
    ],
  },
  po_candidates: [],
  matched_po: po,
  checks: [
    {
      code: 'PO_NET_BALANCE',
      label: 'Remaining PO balance',
      status: 'fail',
      severity: 'review',
      expected: '5000.00',
      actual: '10000.00',
      message: 'Invoice net INR 10,000.00 exceeds the INR 5,000.00 remaining on PO-1040.',
      recommended_action: 'Obtain an authorised PO amendment or a corrected invoice.',
    },
    {
      code: 'LINE_QUANTITY',
      label: 'Line quantity within PO',
      status: 'fail',
      severity: 'review',
      expected: '5',
      actual: '10',
      message: 'VLV-40 invoices 10 units; 5 remain.',
      recommended_action: 'Confirm received quantity.',
    },
    {
      code: 'ARITHMETIC',
      label: 'Invoice arithmetic',
      status: 'pass',
      severity: 'info',
      expected: '11800.00',
      actual: '11800.00',
      message: 'Lines, subtotal, tax and gross reconcile.',
      recommended_action: null,
    },
    {
      code: 'VENDOR_VERIFIED',
      label: 'Approved vendor',
      status: 'pass',
      severity: 'info',
      expected: null,
      actual: null,
      message: 'SUP-001 is an active supplier.',
      recommended_action: null,
    },
  ],
  decision_summary: 'Routed to AP review: cumulative billing would exceed the authorised value of PO-1040.',
  recommended_actions: ['Obtain an authorised PO amendment or a corrected invoice.'],
  error: null,
}

async function mock(page: Page, detail: object) {
  await page.route((url) => url.pathname.startsWith('/api/'), async (route) => {
    const p = new URL(route.request().url()).pathname
    if (p === '/api/health') return route.fulfill({ json: { status: 'ok', provider_configured: true } })
    if (p === '/api/runs') return route.fulfill({ json: { items: [] } })
    if (p.endsWith('/document'))
      return route.fulfill({ path: '../backend/fixtures/partial-overrun.pdf', contentType: 'application/pdf' })
    if (p.startsWith('/api/runs/')) return route.fulfill({ json: detail })
    return route.fulfill({ status: 404, json: { error: { code: 'NOT_FOUND', message: 'Not found', retryable: false } } })
  })
}

test('E2 review: cumulative overbilling', async ({ page }) => {
  await mock(page, base)
  await page.goto('/runs/run-e2')
  await expect(page.getByTestId('decision-hero')).toContainText('Needs review')
  await expect(page.getByRole('region', { name: /Purchase order balance/ })).toContainText('Excess over remaining')
  await expect(page.getByRole('img', { name: /Page 1 of 1 of partial-overrun.pdf/ })).toBeVisible({ timeout: 15_000 })
  if (shots) await page.screenshot({ path: `${shots}/e2.png`, fullPage: true })
  await page.getByRole('tab', { name: /Invoice data/ }).click()
  await expect(page.getByText('Unverified')).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/e2-invoice.png`, fullPage: true })
})

test('E3 ambiguous PO', async ({ page }) => {
  await mock(page, {
    ...base,
    matched_po: null,
    extracted_invoice: { ...base.extracted_invoice, po_number: null },
    po_candidates: [
      {
        id: 'po-1043',
        po_number: 'PO-1043',
        vendor_name: 'Harbor Packaging',
        score: 0.85,
        reasons: ['Open order from verified supplier', 'Exact SKU CTN-60', 'Currency INR matches'],
      },
      {
        id: 'po-1042',
        po_number: 'PO-1042',
        vendor_name: 'Harbor Packaging',
        score: 0.85,
        reasons: ['Open order from verified supplier', 'Exact SKU CTN-60', 'Currency INR matches'],
      },
    ],
    checks: [
      {
        code: 'PO_REFERENCE',
        label: 'PO reference',
        status: 'fail',
        severity: 'review',
        expected: 'Explicit PO reference',
        actual: null,
        message: 'No PO reference; two open POs score at least 0.80.',
        recommended_action: 'Confirm the PO with the requester.',
      },
    ],
    decision_summary: 'Routed to AP review: the PO could not be determined unambiguously.',
    recommended_actions: ['Confirm the PO with the requester.'],
  })
  await page.goto('/runs/run-e2')
  await expect(page.getByText('not probabilities').first()).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/e3.png`, fullPage: true })
})

test('E1 duplicate rejected at phone width without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await mock(page, {
    ...base,
    decision: 'REJECTED',
    matched_po: { ...po, approved_amount: '12000.00', remaining_amount: '88000.00' },
    checks: [
      {
        code: 'DUPLICATE_APPROVED',
        label: 'Duplicate invoice',
        status: 'fail',
        severity: 'blocking',
        expected: 'JR-7714 approved in run 9c1e',
        actual: 'JR-7714 · same fingerprint',
        message: 'An identical invoice from this supplier was already approved.',
        recommended_action: 'Do not pay again; notify the supplier.',
      },
    ],
    decision_summary: 'Rejected: confirmed duplicate of an approved invoice.',
    recommended_actions: [],
  })
  await page.goto('/runs/run-e2')
  await expect(page.getByRole('region', { name: 'Duplicate invoice' })).toBeVisible()
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
  expect(overflow).toBeLessThanOrEqual(1)
  if (shots) await page.screenshot({ path: `${shots}/e1-mobile.png`, fullPage: true })
})
