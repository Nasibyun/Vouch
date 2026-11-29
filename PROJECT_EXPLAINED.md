# How InvoiceIQ works

An accounts payable analyst normally reads each invoice, identifies the supplier and PO, checks the numbers, searches for duplicates and records what to do next. InvoiceIQ automates that sequence for vendor PDF invoices and puts the evidence and exceptions in one place for AP review.

## From upload to decision

1. The browser sends original PDF bytes and a workspace UUID to FastAPI. The API validates the upload envelope, stores the document and queues a run.
2. A bounded worker uses PyMuPDF to inspect pages. Documents with suitable native text go to Gemini as text. Scans and unsuitable text go to Gemini as inline PDF.
3. Gemini returns a Pydantic-shaped record of invoice fields, rows, uncertainty and source quotes. Missing values may be null. Exact quotes found in native text are marked verified. Native text also provides an independent contradiction check for clearly labelled net and gross values.
4. Python checks required fields, matches vendors and PO references, checks duplicates and reconciles line quantities, prices, totals and balance. A financial decision follows a documented rule order.
5. SQLite commits the decision, snapshot and ledger consumption together. The browser polls persisted events and renders the result. Technical failures have no financial decision.

## Why this stack

| Tool | Reason |
| --- | --- |
| React, Vite, TypeScript and TanStack Query | Typed UI, fast production build, and explicit polling and error handling. |
| FastAPI and Pydantic | Small HTTP service and structured model output validation. |
| PyMuPDF and pdf.js | Server-side document inspection and browser-side original PDF preview. |
| Gemini Developer API | A single adapter handles native text and scans through structured extraction. |
| RapidFuzz and Decimal | Fuzzy candidate suggestions and exact financial arithmetic. |
| SQLite and Uvicorn | Persistent transactions and a single service with little infrastructure. |
| ReportLab, pytest, Vitest and Playwright | Reproducible PDFs and independent checks from policy through browser. |

## Where to read the code

- `backend/invoiceiq/main.py` has application startup, API routes, upload limits and SPA serving.
- `backend/invoiceiq/extraction.py` has `inspect`, `Gemini.extract`, response validation and source quote verification.
- `backend/invoiceiq/processing.py` has `process` and `decide`, including the decision transaction.
- `backend/invoiceiq/rules.py` contains `Evaluation`, vendor and PO policies, arithmetic and duplicate fingerprints.
- `backend/invoiceiq/store.py` contains schema, transactions, events, interruption recovery and PO balance queries.
- `frontend/src/lib/api` validates the HTTP responses and drives queries and polling. `frontend/src/features/runs` renders decisions, original invoice data and PO evidence.
- `backend/generate_fixtures.py` builds the official samples. `backend/tests/unseen.py` generates separate test inputs in a different layout. The controlled browser harness lives under `backend/tests` and is excluded from the production image.

## Decisions and data

A confirmed approved duplicate or blocked vendor yields **Rejected**. Otherwise a failed or uncertain control yields **Needs review**. Passing all checks yields **Approved**. Missing PO references always go to review, even with one strong candidate. The approval transaction takes a SQLite writer lock before reading balances, then records the decision, approved identity and line consumption. Arithmetic allows one cent for document rounding, while authorization permits zero overrun.

SQLite stores workspaces, supplier and PO records, PO lines, PDF bytes by hash, runs, ordered events, decision snapshots, approvals and line consumption. Financial balances are calculated from approved records. The unique approved identity is scoped to workspace, supplier and normalized invoice number. The SQLite workspace capability separates demo ledgers.

| Edge case | Result |
| --- | --- |
| E1 Same invoice in different layouts | First approval consumes once. Subsequent confirmed duplicate is rejected. |
| E2 Split delivery exceeds remainder | The first three consume INR 95,000. The fourth asks for INR 10,000 and is held with INR 5,000 available. |
| E3 Missing PO | Two candidates rank equally. No PO is selected automatically. |
| E4 Scan with wrong gross | Printed INR 11,190 differs from calculated INR 10,620. AP review is required. |

See [INTEGRATION_REPORT.md](INTEGRATION_REPORT.md) for measured integration results and the status of live extraction. [BUSINESS_RULES.md](backend/BUSINESS_RULES.md) specifies the decision controls in more detail.

## Limitations and next steps

Gemini can still misread documents. Quote verification checks text presence, and the native totals safeguard covers only clearly labelled amounts. Scans have no independently verified native quotes. Tax validation is arithmetic. Production would add receipt matching, authenticated supplier and tenant access, review and correction workflows, retention and access controls, and an evaluation set of representative layouts. Test live Gemini with the deployment project before recording or sharing the demo.
