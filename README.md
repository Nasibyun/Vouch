# Vouch

**Live Demo:** [https://vouch-o0e0.onrender.com](https://vouch-o0e0.onrender.com)

**Vouch** is an end-to-end, runnable invoice-to-decision demonstrator built for **Zamp AI Solutions Analyst PS-1**. It pairs multimodal LLM document extraction with deterministic financial controls to automate accounts payable (AP) two-way matching—surfacing a live processing timeline, original PDF evidence, and transparent reasoning behind every **Approved**, **Needs review**, **Rejected**, or **Technical failure** outcome.

*(Note: The live instance runs on Render's free tier and may take ~30–40 seconds to wake up on the first request after inactivity.)*

---

## Key Capabilities

* **Multimodal Document Extraction:** Inspects uploaded PDFs via PyMuPDF and routes native-text invoices as text or image-only scans as inline PDFs to the **Gemini Developer API**, returning Pydantic-validated structured fields, line items, and verified source quotes.
* **Deterministic Two-Way Matching:** Enforces strict financial controls using `Decimal` arithmetic (`ROUND_HALF_UP`), validating supplier identity, open purchase order (PO) terms, line-item SKU/description matches, exact unit pricing, arithmetic accuracy (1-cent rounding tolerance), and zero overrun tolerance on PO authorization.
* **Duplicate & Fraud Prevention:** Blocks double-spending across restyled invoice layouts using SHA-256 file hashes and order-independent invoice identity fingerprints.
* **Atomic Ledger Persistence:** Commits decisions, audit snapshots, and PO balance consumption inside a single SQLite write transaction, with workspace isolation (`X-Workspace-ID`) for clean demo runs.
* **Built-In Synthetic Dataset:** Ships ready to test with **9 fictional suppliers**, **18 purchase orders**, and **20 downloadable invoice PDFs** (including happy paths, edge cases, and two image-only scans).

---

## System Architecture

```
┌───────────────┐   POST /api/runs    ┌────────────────────────────────────────┐
│   React SPA   │ ──────────────────▶ │             FastAPI Service            │
│ (Vite + TS)   │ ◀── Poll Events ─── │  (Validation, Bounded Queue & Worker)  │
└───────────────┘                     └───────────────────┬────────────────────┘
                                                          │
                                         ┌────────────────┴────────────────┐
                                         ▼ (Native Text)                   ▼ (Image Scan)
                                  ┌─────────────┐                   ┌─────────────┐
                                  │   PyMuPDF   │                   │  Raw PDF    │
                                  │ Text + Trap │                   │   Bytes     │
                                  └──────┬──────┘                   └──────┬──────┘
                                         └────────────────┬────────────────┘
                                                          ▼
                                         ┌─────────────────────────────────┐
                                         │      Gemini Developer API       │
                                         │ (Structured JSON + Quote Check) │
                                         └────────────────┬────────────────┘
                                                          ▼
                                         ┌─────────────────────────────────┐
                                         │    Deterministic Policy Engine  │
                                         │ • Vendor & PO 2-Way Match       │
                                         │ • SHA-256 & Identity Fingerprint│
                                         │ • Decimal Math & Zero Overrun   │
                                         └────────────────┬────────────────┘
                                                          ▼
                                         ┌─────────────────────────────────┐
                                         │     SQLite Write Transaction    │
                                         │  (Decision + Audit + PO Debit)  │
                                         └─────────────────────────────────┘
```

### Decision Precedence & Isolation
1. **Technical Failure (No Financial Decision):** Upload validation errors, corrupted/encrypted PDFs, missing API keys, or provider timeouts persist as retryable failures without touching the financial ledger.
2. **Rejected (Blocking Controls):** Confirmed approved duplicates (matching SHA-256 hash or normalized identity fingerprint) and explicitly blocked suppliers are immediately rejected.
3. **Needs Review (Exception Routing):** Missing PO references, ambiguous PO candidates, arithmetic discrepancies (> $0.01), PO balance overruns, credit notes, or unverified extractions route to AP review with ranked candidates and corrective actions.
4. **Approved (Atomic Commit):** Passing all controls acquires a SQLite writer lock, verifies remaining PO line/order balances, and atomically records the decision, snapshot, and ledger consumption.

---

## Tech Stack & Project Layout

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, TypeScript (strict), Tailwind CSS 4, TanStack Query 5, React Router 7, `pdf.js` 6 |
| **Backend** | Python 3.12+, FastAPI, Pydantic, PyMuPDF, RapidFuzz, SQLite (WAL mode), Uvicorn |
| **Testing & Ops** | `pytest`, Vitest, Playwright (Edge/Chrome), ReportLab, Docker |

```text
Vouch/
├── backend/
│   ├── invoiceiq/
│   │   ├── main.py          # FastAPI routes, upload limits, static SPA hosting
│   │   ├── extraction.py    # PyMuPDF inspection, Gemini adapter, quote verification
│   │   ├── processing.py    # Async worker pipeline & decision orchestration
│   │   ├── rules.py         # Deterministic 2-way matching, fuzzy scoring, Decimal math
│   │   ├── store.py         # SQLite schema, atomic ledger transactions, event log
│   │   └── seed.py          # Workspace seeding (9 suppliers, 18 POs)
│   ├── fixtures/            # 20 synthetic PDFs (native + scanned) & expected outcomes
│   ├── tests/               # Unit, policy, live Gemini, and unseen layout tests
│   └── BUSINESS_RULES.md    # Formal specification of matching & tolerance policies
├── frontend/
│   ├── src/
│   │   ├── features/        # Dashboard, Submit/Fixture Library, Run Workspace, History, POs
│   │   └── lib/api/         # Frozen API types, runtime decoders, TanStack Query hooks
│   └── e2e/                 # Playwright end-to-end specs
├── setup.bat / start.bat    # One-click Windows 11 environment setup & launcher
├── doctor.bat / stop.bat    # Health diagnostics (local & live Gemini) and graceful stop
└── Dockerfile               # Multi-stage build serving UI + API on port 8000
```

---

## Quick Start (Windows)

For full prerequisites and troubleshooting, see [START_HERE.md](START_HERE.md).

1. **Install Dependencies & Build UI**
   Extract the archive to a local directory and run the setup script from Command Prompt:
   ```bat
   setup.bat
   ```
   *(Creates `backend\.venv`, installs Python and Node packages, builds `frontend\dist`, and initializes `backend\.env`.)*

2. **Configure Your Gemini API Key**
   Open `backend\.env` and add your credentials from [Google AI Studio](https://aistudio.google.com/apikey):
   ```dotenv
   GEMINI_API_KEY=your_gemini_api_key_here
   GEMINI_MODEL=gemini-3.8-flash
   GEMINI_TIMEOUT_MS=30000
   INVOICEIQ_DAILY_MODEL_ATTEMPTS=80
   ```

3. **Verify & Launch**
   Run diagnostics (`doctor.bat live` also verifies live Gemini model access without uploading a PDF), then start the unified local server:
   ```bat
   doctor.bat
   start.bat
   ```
   The application serves both the UI and API at **`http://127.0.0.1:8000`**.

4. **Stop the Server**
   ```bat
   stop.bat
   ```

---

## Manual Setup & Docker Deployment

### Local Development (Linux / macOS / Windows)
```bash
# 1. Start the backend
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env   # Add GEMINI_API_KEY and GEMINI_MODEL
.venv/bin/uvicorn invoiceiq.main:app --host 127.0.0.1 --port 8000 --workers 1

# 2. (Optional) Run frontend dev server with hot-reload on :5173
cd ../frontend
npm ci
npm run dev
```

### Single-Container Deployment
The root `Dockerfile` builds the Vite frontend and bundles it into a single Python service:
```bash
docker build -t vouch .
docker volume create vouch-data
docker run --name vouch --env-file backend/.env \
  --mount type=volume,source=vouch-data,target=/data \
  -p 127.0.0.1:8000:8000 vouch
```
See [DEPLOYMENT.md](DEPLOYMENT.md) for reverse-proxy, TLS, and persistent volume guidelines.

---

## Demo Scenarios & Edge Cases

Open **Operations → Demonstration invoices** (click **New demo workspace** between sequences to reset PO balances):

| Scenario | Fixture Sequence | Expected Outcome |
| :--- | :--- | :--- |
| **Happy Path** | *Branch network deployment* | **Approved** — Supplier, PO terms, line items, and totals reconcile cleanly. |
| **E1: Restyled Duplicate** | *Valve shipment original* → *Same invoice, restyled* | **Approved**, then **Rejected** — Duplicate identity blocked; PO-1041 debited once. |
| **E2: Cumulative Overbilling** | *First, Second, Third valve delivery* → *Final delivery exceeds balance* | Three **Approvals** (INR 95,000), then **Needs review** on the final INR 10,000 invoice (INR 5,000 remaining). |
| **E3: Ambiguous PO** | *Cartons with no PO reference* | **Needs review** — Ranks PO-1042 and PO-1043 equally without auto-selecting. |
| **E4: Scanned Arithmetic Error** | *Scanned calibration with incorrect gross* | **Needs review** — Flags mismatch between printed gross (INR 11,190) and calculated gross (INR 10,620). |

---

## Testing & Verification

```bash
# Backend unit & policy suite
cd backend && .venv/bin/python -m pytest -q -m "not live"

# Live Gemini integration suite (11 synthetic invoices including unseen layouts)
INVOICEIQ_RUN_LIVE=1 .venv/bin/python -m pytest -s -m live

# Frontend unit tests & Playwright E2E
cd frontend && npm test
npx playwright test
```

---

## Documentation Index

* **[START_HERE.md](START_HERE.md)** — Step-by-step Windows setup, environment configuration, and troubleshooting.
* **[PROJECT_EXPLAINED.md](PROJECT_EXPLAINED.md)** — End-to-end walkthrough, code map, and design trade-offs.
* **[DEMO_SCRIPT.md](DEMO_SCRIPT.md)** — Guided 5-minute walkthrough and live interview demonstration script.
* **[INTERVIEW_QA.md](INTERVIEW_QA.md)** — Technical deep-dive Q&A covering extraction reliability, SQLite locking, and edge cases.
* **[backend/BUSINESS_RULES.md](backend/BUSINESS_RULES.md)** — Exact matching tolerances, candidate scoring weights, and duplicate fingerprinting rules.
* **[backend/API_CONTRACT.md](backend/API_CONTRACT.md)** — HTTP endpoints, payload schemas, and decision status codes.
* **[DEPLOYMENT.md](DEPLOYMENT.md)** — Docker build instructions and production hosting checklist.
* **[INTEGRATION_REPORT.md](INTEGRATION_REPORT.md)** — Verification results across unit, browser E2E, and live Gemini suites.

---

## Scope & Usage Notes

* **Two-Way Matching Only:** Approvals signify eligibility for AP processing based on invoice-to-PO reconciliation (goods receipts and ERP integration are out of scope for this demonstrator).
* **Synthetic Data Only:** Do not upload real vendor invoices or PII. Live extraction and hosted deployments require your own Gemini API credentials and hosting infrastructure[cite: 1, 9].
