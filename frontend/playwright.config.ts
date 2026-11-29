import { defineConfig } from '@playwright/test'

/**
 * E2E runs against a running frontend (default: Vite dev server proxying to the real backend).
 *   E2E_BASE_URL=http://localhost:5173 npx playwright test
 * Uses the locally installed Microsoft Edge (or set E2E_CHANNEL=chrome / chromium).
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: 0,
  workers: 1,
  reporter: [['list']],
  outputDir: './test-results',
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://localhost:5173',
    channel: process.env.E2E_CHANNEL ?? 'msedge',
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
})
