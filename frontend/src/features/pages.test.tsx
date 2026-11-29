import { describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { renderApp } from '@/test/render'
import { baseRoutes, json, mockApi, pdf } from '@/test/mockApi'
import { dashboard, fixture, purchaseOrder, runDetail, runSummary } from '@/test/factories'
import { getWorkspaceId } from '@/lib/workspace'

describe('Dashboard', () => {
  it('shows metrics and recent runs from the API', async () => {
    mockApi({
      ...baseRoutes,
      'GET /api/runs': { items: [] },
      'GET /api/dashboard': dashboard({
        total_runs: 7,
        approved_count: 3,
        review_count: 2,
        rejected_count: 1,
        failed_count: 1,
        average_duration_ms: 5300,
        recent_runs: [
          runSummary(),
          runSummary({ id: 'run-2', invoice_number: 'INV-9', status: 'failed', decision: null }),
        ],
      }),
    })
    renderApp('/')
    expect(await screen.findByText('INV-2041')).toBeInTheDocument()
    expect(screen.getByText('Technical failures').parentElement).toHaveTextContent('1')
    expect(screen.getByText('5.30 s')).toBeInTheDocument()
    expect(screen.getAllByText('₹20,768.00')).toHaveLength(2)
    // Technical failure is shown distinctly from a financial decision.
    const failedRow = screen.getByText('INV-9').closest('tr')!
    expect(within(failedRow).getByText('No decision')).toBeInTheDocument()
    expect(within(failedRow).getByText('Failed')).toBeInTheDocument()
  })

  it('navigates to filtered history when clicking a KPI metric card', async () => {
    mockApi({
      ...baseRoutes,
      'GET /api/runs': {
        items: [
          runSummary({ id: 'a', invoice_number: 'INV-APPROVED', decision: 'APPROVED' }),
          runSummary({ id: 'b', invoice_number: 'INV-REVIEW', decision: 'REVIEW' }),
        ],
      },
      'GET /api/dashboard': dashboard({ total_runs: 2, approved_count: 1, review_count: 1 }),
    })
    renderApp('/')
    const approvedCard = await screen.findByRole('link', { name: /eligible for ap processing/i })
    await userEvent.click(approvedCard)
    expect(screen.getByTestId('location')).toHaveTextContent('/history?outcome=APPROVED')
    expect(await screen.findByText('INV-APPROVED')).toBeInTheDocument()
    expect(screen.queryByText('INV-REVIEW')).not.toBeInTheDocument()
  })

  it('shows a helpful empty state for a new workspace', async () => {
    mockApi({ ...baseRoutes, 'GET /api/runs': { items: [] }, 'GET /api/dashboard': dashboard() })
    renderApp('/')
    expect(await screen.findByText('No invoices processed in this workspace yet')).toBeInTheDocument()
    expect(screen.getByText('No completed runs yet')).toBeInTheDocument()
  })

  it('warns when the AI provider is not configured', async () => {
    mockApi({
      ...baseRoutes,
      'GET /api/health': { status: 'ok', provider_configured: false },
      'GET /api/runs': { items: [] },
      'GET /api/dashboard': dashboard(),
    })
    renderApp('/')
    expect(await screen.findByText('AI provider not configured.')).toBeInTheDocument()
  })

  it('starts a new demo workspace only after confirmation', async () => {
    const m = mockApi({ ...baseRoutes, 'GET /api/runs': { items: [] }, 'GET /api/dashboard': dashboard() })
    renderApp('/')
    const before = getWorkspaceId()
    await userEvent.click((await screen.findAllByRole('button', { name: /new demo workspace/i }))[0]!)
    expect(getWorkspaceId()).toBe(before)
    await userEvent.click(await screen.findByRole('button', { name: 'Start new workspace' }))
    const after = getWorkspaceId()
    expect(after).not.toBe(before)
    await waitFor(() =>
      expect(m.calls('GET /api/dashboard').some((r) => r.headers.get('X-Workspace-ID') === after)).toBe(true),
    )
  })
})

describe('Invoice submission', () => {
  const routes = {
    ...baseRoutes,
    'GET /api/runs': { items: [] },
    'GET /api/runs/run-new': runDetail({ id: 'run-new' }),
    'GET /api/runs/run-new/document': () => pdf(),
  }

  it('rejects non-PDF and corrupted files before upload', async () => {
    const m = mockApi(routes)
    renderApp('/process')
    const input = await screen.findByTestId('file-input')
    await userEvent.upload(input, new File(['hello'], 'notes.txt', { type: 'text/plain' }), { applyAccept: false })
    expect(await screen.findByText(/is not a PDF/)).toBeInTheDocument()
    await userEvent.upload(input, new File(['garbage'], 'fake.pdf', { type: 'application/pdf' }))
    expect(await screen.findByText(/valid PDF header/)).toBeInTheDocument()
    expect(m.calls('POST /api/runs')).toHaveLength(0)
  })

  it('uploads a PDF once and navigates to the run page', async () => {
    const m = mockApi({ ...routes, 'POST /api/runs': () => json({ id: 'run-new', status: 'queued' }, 202) })
    renderApp('/process')
    await userEvent.upload(
      await screen.findByTestId('file-input'),
      new File(['%PDF-1.7 test'], 'invoice.pdf', { type: 'application/pdf' }),
    )
    expect(await screen.findByTestId('selected-file')).toHaveTextContent('invoice.pdf')
    // PDF preview renders through the viewer.
    expect(await screen.findByText('1 / 2')).toBeInTheDocument()
    const btn = screen.getByRole('button', { name: /process invoice/i })
    await userEvent.dblClick(btn)
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/runs/run-new'))
    expect(m.calls('POST /api/runs')).toHaveLength(1)
  })

  it('processes a fixture by downloading its real bytes and using the upload endpoint', async () => {
    const m = mockApi({
      ...routes,
      'GET /api/fixtures': { items: [fixture()] },
      'GET /api/fixtures/fx-happy/download': () => pdf(),
      'POST /api/runs': () => json({ id: 'run-new', status: 'queued' }, 202),
    })
    renderApp('/process')
    await userEvent.click(await screen.findByRole('button', { name: 'Process Network equipment invoice' }))
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/runs/run-new'))
    expect(m.calls('GET /api/fixtures/fx-happy/download')).toHaveLength(1)
    const post = m.calls('POST /api/runs')[0]!
    const file = (post.body as FormData).get('file') as File
    expect(file.name).toBe('branch-network.pdf')
  })

  it('shows backend upload errors', async () => {
    mockApi({
      ...routes,
      'POST /api/runs': () => json({ error: { code: 'FILE_TOO_LARGE', message: 'Upload exceeds limit.', retryable: false } }, 413),
    })
    renderApp('/process')
    await userEvent.upload(
      await screen.findByTestId('file-input'),
      new File(['%PDF-1.7 x'], 'big.pdf', { type: 'application/pdf' }),
    )
    await userEvent.click(await screen.findByRole('button', { name: /process invoice/i }))
    expect(await screen.findByText(/Upload exceeds limit/)).toBeInTheDocument()
  })
})

describe('History', () => {
  it('searches and filters runs', async () => {
    mockApi({
      ...baseRoutes,
      'GET /api/runs': {
        items: [
          runSummary({ id: 'a', invoice_number: 'INV-A', vendor_name: 'Acme Corp', decision: 'APPROVED' }),
          runSummary({ id: 'b', invoice_number: 'INV-B', vendor_name: 'Globex', decision: 'REVIEW' }),
          runSummary({ id: 'c', invoice_number: 'INV-C', vendor_name: 'Initech', status: 'failed', decision: null }),
        ],
      },
    })
    renderApp('/history')
    expect(await screen.findByText('INV-A')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /needs review/i }))
    expect(screen.queryByText('INV-A')).not.toBeInTheDocument()
    expect(screen.getByText('INV-B')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /technical failure/i }))
    expect(screen.getByText('INV-C')).toBeInTheDocument()
    expect(screen.queryByText('INV-B')).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: /^all/i }))
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search runs' }), 'globex')
    expect(screen.getByText('INV-B')).toBeInTheDocument()
    expect(screen.queryByText('INV-A')).not.toBeInTheDocument()
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search runs' }), 'zzz')
    expect(screen.getByText('No runs match these filters')).toBeInTheDocument()
  })
})

describe('Purchase orders', () => {
  it('lists live balances and shows line consumption on detail', async () => {
    const po = purchaseOrder({
      related_invoices: [runSummary({ id: 'r1', invoice_number: 'INV-P1' })],
    })
    mockApi({
      ...baseRoutes,
      'GET /api/purchase-orders': { items: [po] },
      'GET /api/vendors': { items: [{ id: 'v-1', name: 'Northwind', status: 'ACTIVE' }] },
      'GET /api/purchase-orders/po-1040': po,
    })
    renderApp('/purchase-orders')
    const row = (await screen.findByText('PO-1040')).closest('tr')!
    expect(within(row).getByText('₹40,000.00')).toBeInTheDocument()
    expect(within(row).getByText('60%')).toBeInTheDocument()
    await userEvent.click(within(row).getByText('PO-1040'))
    expect(await screen.findByText('Current live balance')).toBeInTheDocument()
    expect(screen.getByText('INV-P1')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Authorised ₹1,00,000.00, previously approved ₹60,000.00/ })).toBeInTheDocument()
  })
})
