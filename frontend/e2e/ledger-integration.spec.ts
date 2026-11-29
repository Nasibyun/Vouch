import { expect, test, type Page } from '@playwright/test'

// No browser routing mocks. Run against the local test-only provider or explicitly enabled live Gemini.
test.skip(process.env.E2E_LEDGER !== '1', 'Requires a controlled integration backend or a live Gemini key')
test.setTimeout(180_000)

async function processInvoice(page: Page, title: string, expected: 'APPROVED' | 'REVIEW' | 'REJECTED') {
  await page.goto('/')
  const response = page.waitForResponse((r) => r.url().endsWith('/api/runs') && r.request().method() === 'POST')
  await page.getByRole('button', { name: `Process ${title}`, exact: true }).click()
  expect((await response).status()).toBe(202)
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]+$/)
  const label = { APPROVED: 'Approved', REVIEW: 'Needs review', REJECTED: 'Rejected' }[expected]
  await expect(page.getByTestId('decision-hero')).toContainText(label, { timeout: 55_000 })
  const workspace = await page.evaluate(() => localStorage.getItem('invoiceiq.workspace_id')!)
  const detail = await page.request.get(`/api${new URL(page.url()).pathname}`, { headers: { 'X-Workspace-ID': workspace } })
  expect(await detail.json()).toMatchObject({ status: 'completed', decision: expected, error: null })
}

const shots = process.env.E2E_SCREENSHOTS

test('happy path and restyled duplicate use the real ledger', async ({ page }) => {
  await processInvoice(page, 'Branch network deployment', 'APPROVED')
  await processInvoice(page, 'Valve shipment original', 'APPROVED')
  await processInvoice(page, 'Same invoice, restyled', 'REJECTED')
  const panel = page.getByRole('region', { name: 'Duplicate invoice' })
  await expect(panel.getByText('JR-2026-071', { exact: true })).toHaveCount(2)
  await expect(panel).toContainText('No purchase-order balance was consumed')
  if (shots) await page.screenshot({ path: `${shots}/browser-duplicate.png`, fullPage: true })
})

test('partial invoices consume the live PO and an overrun is held', async ({ page }) => {
  for (const title of ['First valve delivery', 'Second valve delivery', 'Third valve delivery']) {
    await processInvoice(page, title, 'APPROVED')
  }
  await processInvoice(page, 'Final delivery exceeds balance', 'REVIEW')
  const panel = page.getByRole('region', { name: /Purchase order balance/ })
  await expect(panel).toContainText('Excess over remaining')
  await expect(panel).toContainText('5,000.00')
  await expect(page.getByRole('img', { name: /partial-overrun.pdf/ })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/browser-overrun.png`, fullPage: true })
  await panel.getByRole('link', { name: /View current live balance/ }).click()
  await expect(page.getByText(/95,000\.00/).first()).toBeVisible()
})

test('missing PO shows both candidates without selecting one', async ({ page }) => {
  await processInvoice(page, 'Cartons with no PO reference', 'REVIEW')
  const panel = page.getByRole('region', { name: /2 ranked purchase orders/ })
  await expect(panel.getByRole('link', { name: 'PO-1042' })).toBeVisible()
  await expect(panel.getByRole('link', { name: 'PO-1043' })).toBeVisible()
  await expect(panel).toContainText('No purchase order was selected automatically')
  if (shots) await page.screenshot({ path: `${shots}/browser-ambiguous.png`, fullPage: true })
})

test('scanned invoice displays its failed arithmetic check and source PDF', async ({ page }) => {
  await processInvoice(page, 'Scanned calibration with incorrect gross', 'REVIEW')
  await page.getByRole('tab', { name: 'Invoice data' }).click()
  await expect(page.getByText('Independent arithmetic check · Gross total')).toBeVisible()
  await expect(page.getByText(/expected 10620\.00 · stated 11190\.00/)).toBeVisible()
  await expect(page.getByRole('img', { name: /scan-total-error.pdf/ })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/browser-scan.png`, fullPage: true })
})
