# InvoiceIQ — frontend

The operator workspace for InvoiceIQ, an accounts-payable automation process: upload a vendor invoice PDF, watch each processing stage execute, and get a transparent decision (Approved, Needs review, Rejected) or a clearly separated technical failure.

React 19 · Vite 8 · TypeScript (strict) · Tailwind CSS 4 · TanStack Query 5 · React Router 7 · pdf.js 6 · Vitest · Playwright.

## Run locally

Start the backend first (see `../backend/README.md`). It listens on `http://127.0.0.1:8000`.

```powershell
cd frontend
npm ci
npm run dev            # http://localhost:5173, proxies /api -> 127.0.0.1:8000
```

To point the dev proxy at another backend address:

```powershell
$env:INVOICEIQ_API_URL = "http://127.0.0.1:8010"; npm run dev
```

## Build

```powershell
npm run build          # tsc -b (type check) + vite build -> dist/
npm run preview        # serves dist/ on :4173 with the same /api proxy
```

The backend serves `frontend/dist` itself when that folder exists, so a single service on port 8000 hosts both the UI and the API (same-origin, no CORS).

## Test

```powershell
npm test                                   # Vitest unit + component tests (jsdom)
$env:E2E_BASE_URL = "http://localhost:5173"; npx playwright test   # browser E2E
```

E2E uses the locally installed Microsoft Edge (`channel: msedge`), so no browser download is needed. Set `E2E_CHANNEL=chrome` to use Chrome instead. `e2e/real-backend.spec.ts` runs against the real API with no mocks.

## Structure

```
src/
  lib/api/        types.ts (frozen contract), decode.ts (runtime validation), client.ts, hooks.ts
  lib/            workspace id, decimal-safe helpers, formatting, stage model
  components/     app shell, UI primitives, runs table, PO consumption bar
  features/
    dashboard/    operations overview
    submit/       upload, validation, PDF preview, demonstration fixture library
    runs/         live execution + reconciliation workspace (decision, timeline, invoice data, vendor & PO)
    history/      searchable, filterable run history
    purchase-orders/  live PO balances and detail
    pdf/          pdf.js viewer (lazy-loaded)
  test/           test-only factories, fetch mock, render helpers (never bundled)
e2e/              Playwright specs
```

See also: [DESIGN_NOTES.md](DESIGN_NOTES.md), [INTEGRATION.md](INTEGRATION.md), [TEST_REPORT.md](TEST_REPORT.md), [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
