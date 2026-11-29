import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/render'
import { baseRoutes, mockApi, NetworkDown, pdf } from '@/test/mockApi'
import { activeRun, check, events, extracted, purchaseOrder, runDetail } from '@/test/factories'
import { getWorkspaceId } from '@/lib/workspace'
import type { RunDetail } from '@/lib/api/types'

function routesFor(detail: RunDetail | (() => unknown) | unknown[]) {
  return {
    ...baseRoutes,
    'GET /api/runs': { items: [] },
    'GET /api/runs/run-1': detail as never,
    'GET /api/runs/run-1/document': () => pdf(),
  }
}

describe('Live execution', () => {
  it('polls while running, then shows the completed decision and stops polling', async () => {
    const m = mockApi(
      routesFor([activeRun('ai_extraction', 2), activeRun('po_matching', 5), runDetail()]),
    )
    renderApp('/runs/run-1')
    expect(await screen.findByText(/AI interpretation in progress · live/)).toBeInTheDocument()
    // Execution tab is selected while active.
    expect(screen.getByRole('tab', { name: /execution/i })).toHaveAttribute('aria-selected', 'true')
    expect(await screen.findByText(/Purchase order matching in progress/, {}, { timeout: 3000 })).toBeInTheDocument()
    expect(await screen.findByTestId('decision-hero', {}, { timeout: 3000 })).toHaveTextContent('Approved')
    expect(screen.getByRole('tab', { name: /decision/i })).toHaveAttribute('aria-selected', 'true')
    const calls = m.calls('GET /api/runs/run-1').length
    await new Promise((r) => setTimeout(r, 1500))
    expect(m.calls('GET /api/runs/run-1').length).toBe(calls)
    // Every poll carries the workspace header.
    for (const r of m.calls('GET /api/runs/run-1')) expect(r.headers.get('X-Workspace-ID')).toBe(getWorkspaceId())
  })

  it('resumes the live view after a browser refresh mid-execution', async () => {
    mockApi(routesFor([activeRun('vendor_matching', 4), runDetail()]))
    renderApp('/runs/run-1')
    expect(await screen.findByText(/Vendor matching in progress/)).toBeInTheDocument()
    const timeline = screen.getByRole('list', { name: 'Execution timeline' })
    expect(within(timeline).getAllByLabelText('Completed').length).toBe(4)
    expect(within(timeline).getByLabelText('Running')).toBeInTheDocument()
    expect(await screen.findByTestId('decision-hero', {}, { timeout: 3000 })).toBeInTheDocument()
  })

  it('keeps data visible and reconnects after temporary API failures', async () => {
    mockApi(
      routesFor([
        activeRun('ai_extraction', 2),
        () => new NetworkDown(),
        () => new NetworkDown(),
        () => new NetworkDown(),
        runDetail(),
      ]),
    )
    renderApp('/runs/run-1')
    expect(await screen.findByText(/AI interpretation in progress/)).toBeInTheDocument()
    expect(await screen.findByText(/Connection interrupted/, {}, { timeout: 5000 })).toBeInTheDocument()
    // Last known state stays on screen while reconnecting.
    expect(screen.getByRole('list', { name: 'Execution timeline' })).toBeInTheDocument()
    expect(await screen.findByTestId('decision-hero', {}, { timeout: 8000 })).toHaveTextContent('Approved')
    expect(screen.queryByText(/Connection interrupted/)).not.toBeInTheDocument()
  }, 15000)

  it('renders the original PDF fetched with the workspace header', async () => {
    const m = mockApi(routesFor(runDetail()))
    renderApp('/runs/run-1')
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    expect(m.calls('GET /api/runs/run-1/document')[0]!.headers.get('X-Workspace-ID')).toBe(getWorkspaceId())
    expect(screen.getByRole('link', { name: /download/i })).toHaveAttribute('download', 'branch-network.pdf')
  })

  it('shows a workspace-aware not found state', async () => {
    mockApi({ ...baseRoutes, 'GET /api/runs': { items: [] } })
    renderApp('/runs/run-404')
    expect(await screen.findByText('Run not found in this workspace')).toBeInTheDocument()
  })
})

describe('Decisions', () => {
  it('explains an approval without implying payment', async () => {
    mockApi(routesFor(runDetail()))
    renderApp('/runs/run-1')
    const hero = await screen.findByTestId('decision-hero')
    expect(hero).toHaveTextContent('eligible for AP processing')
    expect(hero).toHaveTextContent('No payment has been executed')
    expect(hero).toHaveTextContent('All two-way matching controls passed.')
  })

  it('E2: shows cumulative PO consumption and the excess for a review decision', async () => {
    mockApi(
      routesFor(
        runDetail({
          decision: 'REVIEW',
          grand_total: '11800.00',
          extracted_invoice: extracted({ subtotal: '10000.00', tax: '1800.00', grand_total: '11800.00', line_items: [] }),
          matched_po: purchaseOrder({ approved_amount: '95000.00', remaining_amount: '5000.00' }),
          checks: [
            check({
              code: 'PO_BALANCE_EXCEEDED',
              label: 'Remaining PO balance',
              status: 'fail',
              severity: 'review',
              expected: '5000.00',
              actual: '10000.00',
              message: 'Invoice exceeds authorised remaining balance.',
              recommended_action: 'Obtain an authorised PO amendment.',
            }),
          ],
          recommended_actions: ['Obtain an authorised PO amendment.'],
          decision_summary: 'Routed to AP review: cumulative billing would exceed PO-1040.',
        }),
      ),
    )
    renderApp('/runs/run-1')
    expect(await screen.findByTestId('decision-hero')).toHaveTextContent('Needs review')
    const panel = screen.getByRole('region', { name: /purchase order balance/i })
    expect(within(panel).getByText('₹95,000.00')).toBeInTheDocument()
    expect(within(panel).getByText('Excess over remaining')).toBeInTheDocument()
    expect(within(panel).getAllByText('₹5,000.00').length).toBeGreaterThanOrEqual(2)
    expect(within(panel).getByText('₹10,000.00')).toBeInTheDocument()
    expect(screen.getAllByText(/Obtain an authorised PO amendment/).length).toBeGreaterThan(0)
    expect(screen.getByRole('img', { name: /exceeds remaining by ₹5,000.00/ })).toBeInTheDocument()
  })

  it('E1: explains a rejected duplicate and that no PO balance was consumed', async () => {
    mockApi(
      routesFor(
        runDetail({
          decision: 'REJECTED',
          checks: [
            check({
              code: 'DUPLICATE_INVOICE',
              label: 'Duplicate invoice',
              status: 'fail',
              severity: 'blocking',
              expected: 'INV-2041 approved in run 3f2a',
              actual: 'INV-2041 · Northwind Networks',
              message: 'This invoice was already approved.',
              recommended_action: 'Do not process again.',
            }),
          ],
        }),
      ),
    )
    renderApp('/runs/run-1')
    expect(await screen.findByTestId('decision-hero')).toHaveTextContent('Rejected')
    const dup = screen.getByRole('region', { name: 'Duplicate invoice' })
    expect(dup).toHaveTextContent('INV-2041 approved in run 3f2a')
    expect(dup).toHaveTextContent('No purchase-order balance was consumed')
  })

  it('E3: ranks PO candidates, explains scores are not probabilities', async () => {
    mockApi(
      routesFor(
        runDetail({
          decision: 'REVIEW',
          matched_po: null,
          extracted_invoice: extracted({ po_number: null }),
          po_candidates: [
            { id: 'po-1043', po_number: 'PO-1043', vendor_name: 'Carton Co', score: 0.82, reasons: ['Same item'] },
            { id: 'po-1042', po_number: 'PO-1042', vendor_name: 'Carton Co', score: 0.86, reasons: ['Exact SKU match'] },
          ],
          checks: [
            check({
              code: 'PO_REFERENCE_MISSING',
              label: 'PO reference',
              status: 'fail',
              severity: 'review',
              message: 'Two open POs fit equally well.',
              recommended_action: 'Confirm the PO with the requester.',
            }),
          ],
        }),
      ),
    )
    renderApp('/runs/run-1')
    const region = await screen.findByRole('region', { name: /ranked purchase orders/i })
    expect(region).toHaveTextContent('No PO reference on invoice')
    expect(region).toHaveTextContent('not probabilities')
    const items = within(region).getAllByRole('listitem')
    expect(items[0]).toHaveTextContent('PO-1042')
    expect(items[0]).toHaveTextContent('score 0.86')
  })

  it('E4: shows the independent arithmetic check and missing fields on the invoice tab', async () => {
    mockApi(
      routesFor(
        runDetail({
          decision: 'REVIEW',
          extracted_invoice: extracted({ grand_total: '11190.00', missing_fields: ['vendor_identifier'] }),
          checks: [
            check({
              code: 'ARITHMETIC_GROSS',
              label: 'Gross total arithmetic',
              status: 'fail',
              severity: 'review',
              expected: '10620.00',
              actual: '11190.00',
              message: 'Stated gross does not equal subtotal plus tax.',
              recommended_action: 'Request a corrected invoice.',
            }),
          ],
        }),
      ),
    )
    renderApp('/runs/run-1')
    await userEvent.click(await screen.findByRole('tab', { name: /invoice data/i }))
    expect(screen.getByText(/Missing or unreadable fields/)).toBeInTheDocument()
    expect(screen.getByText('Vendor identifier', { selector: 'span' })).toBeInTheDocument()
    expect(screen.getByText(/expected 10620.00 · stated 11190.00/)).toBeInTheDocument()
    // Evidence verification is shown honestly.
    expect(screen.getByText('Verified in text')).toBeInTheDocument()
    expect(screen.getByText('Unverified')).toBeInTheDocument()
  })

  it('shows a technical failure as distinct from a financial decision', async () => {
    mockApi(
      routesFor(
        runDetail({
          status: 'failed',
          decision: null,
          extracted_invoice: null,
          matched_po: null,
          checks: [],
          decision_summary: null,
          current_stage: 'ai_extraction',
          events: events(3, { failed: 'ai_extraction' }),
          error: { code: 'PROVIDER_NOT_CONFIGURED', message: 'No model API key is configured.', retryable: false },
        }),
      ),
    )
    renderApp('/runs/run-1')
    expect(await screen.findByText('Technical failure — no financial decision was made')).toBeInTheDocument()
    expect(screen.getByText(/during ai interpretation/i)).toBeInTheDocument()
    expect(screen.getByText('PROVIDER_NOT_CONFIGURED')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /re-upload to retry/i })).toHaveAttribute('href', '/process')
    await userEvent.click(screen.getByRole('tab', { name: /invoice data/i }))
    expect(screen.getByText('No invoice data was extracted')).toBeInTheDocument()
  })

  it('surfaces API contract violations instead of hiding them', async () => {
    mockApi(routesFor({ ...runDetail(), grand_total: 20768 } as unknown as RunDetail))
    renderApp('/runs/run-1')
    expect(await screen.findByText('Unexpected response from the service')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByText(/grand_total/)).toBeInTheDocument())
  })
})
