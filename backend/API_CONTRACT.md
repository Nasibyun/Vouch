# API contract

Base URL for local development is `http://127.0.0.1:8000`. Frontend requests are relative to the serving origin. All paths below begin with `/api`.

| Method | Path | Response |
| --- | --- | --- |
| GET | /health | status and provider_configured |
| GET | /fixtures | items with metadata and download_url |
| GET | /fixtures/{id}/download | PDF attachment |
| GET | /dashboard | Persisted counts, average completed duration, recent_runs |
| GET | /vendors | items with id, name, status and identifier |
| GET | /purchase-orders | items with current balances, line items and related run summaries |
| GET | /purchase-orders/{id} | Single live PO |
| POST | /runs | 202 with id and status, using multipart field file |
| GET | /runs | items with run summaries, newest first |
| GET | /runs/{id} | Summary, stage, events, extraction, candidates, snapshot, checks, decision summary, actions and error |
| GET | /runs/{id}/document | Actual uploaded PDF bytes |

The dashboard, vendors, purchase orders and runs require a private `X-Workspace-ID` UUID v4 header. Each new header lazily initializes an isolated ledger. Run and document lookups return 404 outside the owning workspace. Decimal values are strings, timestamps are ISO 8601 UTC, lists are empty when absent, and unknown scalar values are null.

New submissions return status queued. An optional `Idempotency-Key` can be used to replay the same bytes with the same key and return the original run ID and its current status. Using a key with different bytes returns 409. A fresh request creates a run even for previously uploaded bytes, so financial duplicate checks remain visible. Poll detail until execution completes or fails. Synchronous request errors return `{"error":{"code":"...","message":"...","retryable":false}}`. Accepted malformed or over-page-limit PDF files terminate with a persisted technical error. Unsupported signatures, invalid multipart data, empty bodies and oversized uploads fail synchronously. The detail error is the inner object.

Stages are ingestion, document_extraction, ai_extraction, field_validation, vendor_matching, po_matching, duplicate_check, financial_reconciliation, decision and persistence. Financial decisions are independent of the execution status. A matched PO on a run reflects its balances immediately before that run's ledger change. The live PO endpoints include the resulting balance and linked invoice activity.

Additive response fields include extracted invoice tax_basis and uncertain_fields, PO line remaining_amount, vendor identifier, and fixture expected_decision and prerequisites. Original API field names and status values are preserved.
