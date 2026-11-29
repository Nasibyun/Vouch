import { expect, test, type Page } from '@playwright/test'

/**
 * Runs against the REAL backend through the frontend's /api proxy. No mocks.
 * Each test uses a fresh workspace so results are isolated.
 */
async function freshWorkspace(page: Page) {
  await page.goto('/')
  await page.evaluate(() => localStorage.setItem('invoiceiq.workspace_id', crypto.randomUUID()))
  await page.reload()
}

const shots = process.env.E2E_SCREENSHOTS

test('dashboard loads real data for a new workspace', async ({ page }) => {
  await freshWorkspace(page)
  await expect(page.getByRole('heading', { name: 'Operations' })).toBeVisible()
  await expect(page.getByText('No invoices processed in this workspace yet')).toBeVisible()
  await expect(page.getByRole('region', { name: /Happy path/ })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/dashboard-empty.png`, fullPage: true })
})

test('process a fixture end-to-end and inspect the run', async ({ page }) => {
  await freshWorkspace(page)
  const health = await (await page.request.get('/api/health')).json()
  await page.getByRole('button', { name: 'Process Branch network deployment' }).first().click()
  await expect(page).toHaveURL(/\/runs\/[0-9a-f-]+$/)
  const runUrl = page.url()

  if (health.provider_configured) {
    await expect(page.getByTestId('decision-hero')).toBeVisible({ timeout: 90_000 })
  } else {
    // Without a model key the backend fails explicitly: no financial decision is fabricated.
    await expect(page.getByText('Technical failure — no financial decision was made')).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/PROVIDER_NOT_CONFIGURED/)).toBeVisible()
  }
  // Original PDF rendered by pdf.js.
  await expect(page.getByRole('img', { name: /Page 1 of 1 of branch-network.pdf/ })).toBeVisible({ timeout: 15_000 })
  await page.getByRole('tab', { name: /Execution/ }).click()
  await expect(page.getByRole('list', { name: 'Execution timeline' })).toContainText('Document ingestion')
  if (shots) await page.screenshot({ path: `${shots}/run-real.png`, fullPage: true })

  // Run URL can be reopened (refresh).
  await page.goto(runUrl)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // History lists it; dashboard counts it.
  await page.getByRole('navigation', { name: 'Primary' }).first().getByRole('link', { name: 'History' }).click()
  await expect(page.getByRole('cell', { name: /branch-network.pdf/ })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/history.png`, fullPage: true })
  await page.goto('/')
  await expect(page.getByText('Processing runs', { exact: true }).locator('..')).toContainText('1')
})

test('purchase orders show live balances', async ({ page }) => {
  await freshWorkspace(page)
  await page.goto('/purchase-orders')
  await expect(page.getByRole('link', { name: 'PO-1040' })).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/pos.png`, fullPage: true })
  await page.getByRole('link', { name: 'PO-1040' }).click()
  await expect(page.getByText('Current live balance')).toBeVisible()
  if (shots) await page.screenshot({ path: `${shots}/po-detail.png`, fullPage: true })
})

test('upload page validates and previews', async ({ page }) => {
  await freshWorkspace(page)
  await page.goto('/process')
  await page.getByTestId('file-input').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('hi') })
  await expect(page.getByText(/is not a PDF/)).toBeVisible()
  await page.getByRole('button', { name: 'Preview Branch network deployment' }).click()
  await expect(page.getByTestId('selected-file')).toHaveText('branch-network.pdf')
  await expect(page.getByRole('img', { name: /Page 1 of 1/ })).toBeVisible({ timeout: 15_000 })
  if (shots) await page.screenshot({ path: `${shots}/process.png`, fullPage: true })
})

test('narrow viewport has no horizontal page overflow', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await freshWorkspace(page)
  for (const path of ['/', '/process', '/history', '/purchase-orders']) {
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect(overflow, `horizontal overflow on ${path}`).toBeLessThanOrEqual(1)
  }
  if (shots) await page.screenshot({ path: `${shots}/mobile-dashboard.png`, fullPage: true })
})
