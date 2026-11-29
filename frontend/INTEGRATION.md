# API integration

## Transport

- All requests are relative `/api/...`. In development, Vite proxies them to `INVOICEIQ_API_URL` (default `http://127.0.0.1:8000`). In production the backend serves `dist/` from the same origin.
- `X-Workspace-ID` (UUID v4 from `crypto.randomUUID()`, stored in `localStorage` under `invoiceiq.workspace_id`) is sent on dashboard, vendors, purchase-order and run endpoints. It is not sent on `/api/health` or `/api/fixtures*`. An invalid stored value is replaced.
- **New demo workspace** (sidebar, with confirmation) generates a new ID and drops cached workspace queries. Nothing is deleted server-side. Query keys include the workspace ID, so data from two workspaces can never mix.

## Typed client (`src/lib/api`)

- `types.ts` mirrors the frozen contract. `decode.ts` validates every response at runtime: enums, nullable fields, arrays, and decimal-string format for money and quantities. Violations raise `ApiContractError` and are shown in the UI ("Unexpected response from the service"), never ignored. Additive backend fields are tolerated.
- Errors in the `{ "error": { code, message, retryable } }` envelope become `ApiError`. Connection failures become `NetworkError`.
- Request cancellation: TanStack Query's `AbortSignal` is passed to `fetch`.

## Submission safety

- `POST /api/runs` is multipart with field `file`, and is never retried automatically.
- Each user submission carries a fresh `Idempotency-Key` (a header the backend supports in addition to the contract). If a network error leaves the outcome unknown, pressing "Process invoice" again re-sends the same key, so the backend returns the original run instead of creating a duplicate. Choosing a new file creates a new key.
- A synchronous guard also collapses double clicks into one request.
- Fixture processing downloads the real fixture PDF bytes from `download_url` and submits them through the same `POST /api/runs`. No precomputed outcome is requested or displayed.

## Polling

- `GET /api/runs/{id}` is polled every 900 ms while the run is `queued` or `running`, and polling stops at `completed` or `failed`.
- On transient failures the last known state stays on screen, "Connection interrupted — reconnecting…" is shown, and polling continues every 2 s until it recovers. Contract errors and 404 stop polling.
- A refresh or reopened URL simply reloads the persisted run. A run that finished quickly shows its real historical timeline.
- When a watched run finishes, the dashboard, runs and PO queries are invalidated. The dashboard and run list also poll while any run is active.

## Documents

`GET /api/runs/{id}/document` is fetched with the workspace header as a Blob and rendered with pdf.js; the worker is bundled locally. Object URLs for open and download are revoked on change or unmount. If pdf.js cannot render a file, the viewer falls back to the browser's built-in PDF viewer.

## Verified against the real backend

Using the backend in `../backend` (run from a separate scratch virtualenv and database, port 8010):

- `GET /api/health`, `/api/fixtures`, `/api/fixtures/{id}/download`, `/api/dashboard`, `/api/purchase-orders`, `/api/vendors`, `POST /api/runs`, `GET /api/runs`, `/api/runs/{id}`, `/api/runs/{id}/document`: all decoded without contract errors.
- Workspace isolation confirmed: the same run ID returns 404 under a different workspace header.
- No Gemini key was configured, so real runs terminate at `ai_extraction` with `PROVIDER_NOT_CONFIGURED`. The UI shows this as a technical failure with no decision, and the health banner warns in advance.

## Contract deviations

None. Two compatible observations:

1. The fixture `sequence` value is numbered per scenario (several fixtures have sequence 1), so the fixture library groups by scenario and orders within each group.
2. The backend adds fields such as `expected_decision`, `prerequisites`, `tax_basis` and `uncertain_fields`. The frontend ignores them; `expected_decision` is ignored deliberately.

The final integration pass aligned upload guidance with the 5 MiB and ten-page backend limits, kept different currencies out of the PO amount comparison, and corrected the arithmetic, vendor, line-matching and duplicate evidence displays. See the [root integration report](../INTEGRATION_REPORT.md) for the combined verification.

## Remaining backend requirements for a full demo

- Set `GEMINI_API_KEY` and `GEMINI_MODEL` in `backend/.env` so approvals, reviews and rejections can be produced live.
- Run the backend on `127.0.0.1:8000` (or set `INVOICEIQ_API_URL` for the dev server).
