# Vouch (InvoiceIQ) — Autonomous Accounts Payable & 2-Way PO Matching Engine

[![Live Demo](https://img.shields.io/badge/Live_Demo-vouch--o0e0.onrender.com-10b981?style=for-the-badge&logo=render)](https://vouch-o0e0.onrender.com)
[![Python](https://img.shields.io/badge/Python-3.12+-3776AB?style=for-the-badge&logo=python&logoColor=white)](https://www.python.org/)
[![FastAPI](https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white)](https://fastapi.tiangolo.com/)
[![React](https://img.shields.io/badge/React_19-TypeScript-61DAFB?style=for-the-badge&logo=react&logoColor=black)](https://react.dev/)
[![Gemini API](https://img.shields.io/badge/Gemini_API-Structured_Multimodal-8E75B2?style=for-the-badge&logo=google&logoColor=white)](https://ai.google.dev/)

**Vouch** (presented in the UI as **InvoiceIQ**) is a full-stack, deterministic-first accounts payable (AP) automation engine built for **Zamp AI Solutions Analyst (PS-1)**. It transforms unstructured vendor PDFs—both native digital documents and rasterized image-only scans—into auditable financial decisions (**Approved**, **Needs review**, **Rejected**, or **Technical failure**) with real-time 10-stage execution telemetry and linked PDF source verification.

> **Live Deployment Note:** Hosted at [https://vouch-o0e0.onrender.com](https://vouch-o0e0.onrender.com) on Render's free tier; the first request after inactivity may take ~30–40 seconds for container cold-start.

---

## Why This Architecture Matters (Core Design Philosophy)

Most naive LLM document workflows let generative models make approval decisions directly—introducing hallucinated math, prompt-injection vulnerabilities, and race conditions on financial ledgers. **Vouch enforces a strict separation between AI perception and financial authority:**

* **AI handles semantic normalization:** PyMuPDF inspects each PDF and routes native text layers as text or image-only scans as multimodal PDF pages to **Google Gemini**, extracting fields into a strict Pydantic schema (`extra="forbid"`) with zero tool or database access.
* **Deterministic Python owns financial policy:** Every validation rule, two-way Purchase Order (PO) reconciliation, and tax/subtotal check runs in pure Python using exact `decimal.Decimal` (`ROUND_HALF_UP`) arithmetic with zero overrun tolerance.
* **ACID transactions guard the ledger:** SQLite (`WAL` mode) serializes decision commitment and PO balance consumption inside a single writer-locked transaction (`BEGIN IMMEDIATE`), preventing concurrent invoices from double-spending the same PO.

---

## Key Capabilities & Engineering Highlights

* **Hybrid Native-Text & Multimodal PDF Pipeline:** Automatically classifies PDF text density via PyMuPDF (`fitz`). For native PDFs, verifies every extracted field against exact text substrings (`Verified in text` with `pdf.js` page-jump links) and cross-checks labelled totals via independent regex rules against prompt injection.
* **Deterministic 2-Way PO Matching & Candidate Ranking:** Reconciles vendor status, currency, SKU/description line items, unit prices, remaining line quantities, and pre-tax PO net balances. When a vendor omits a PO reference, ranks open orders via a weighted multi-factor heuristic without ever auto-approving.
* **Cross-Layout Duplicate Detection:** Defeats restyled PDF resubmissions (which bypass simple binary SHA-256 checks) using a normalized supplier-scoped financial fingerprint (`SHA256(supplier_id | norm(inv_no) | date | currency | net_amount)`).
* **Real-Time 10-Stage Execution Telemetry:** Streams granular backend stage events (`Ingest` $\rightarrow$ `Read PDF` $\rightarrow$ `AI interpret` $\rightarrow$ `Validate` $\rightarrow$ `Vendor` $\rightarrow$ `PO match` $\rightarrow$ `Duplicates` $\rightarrow$ `Reconcile` $\rightarrow$ `Decide` $\rightarrow$ `Persist`) to the React workspace while separating infrastructure crashes (`Technical failure`, `decision = null`) from policy rejections.
* **Zero-Collision Multi-Workspace Sandbox:** Isolates each session via `X-Workspace-Id` (UUIDv4), lazily seeding **9 synthetic suppliers**, **18 purchase orders**, and **20 downloadable test PDFs** (including happy paths, cumulative partial billing, ambiguous POs, and faulty image scans).

---

## System Architecture

```mermaid
flowchart TB
    subgraph Client ["Frontend SPA (React 19 + TypeScript + Vite 8)"]
        UI_Ops["Operations & Fixture Launcher"]
        UI_Run["Split-Pane Run Workspace (pdf.js + 10-Stage Timeline)"]
        UI_Ledger["Audit History & Live PO Consumption Ledger"]
        Query["TanStack Query (750ms Event Polling)"]
        UI_Ops & UI_Run & UI_Ledger --> Query
    end

    subgraph API ["Backend API & Bounded Worker (FastAPI + Python 3.12)"]
        Router["REST API (/api/runs, /api/fixtures, /api/purchase-orders)"]
        Pool["Bounded Async Worker Pool"]
        Inspector["PyMuPDF Inspector + Native Regex Guard"]
        Gemini["Gemini Developer API (Strict JSON Schema, Zero Tools)"]
        Engine["Deterministic Policy Engine (Decimal Arithmetic)"]

        Router -- "2. Enqueue Run" --> Pool
        Pool --> Inspector
        Inspector -- "Native Text" --> Gemini
        Inspector -- "Image-Only Scan" --> Gemini
        Gemini -- "Pydantic Validated" --> Engine
    end

    subgraph Storage ["Persistence Layer"]
        Blob["Immutable Raw PDF Store"]
        SQLite[("SQLite WAL (BEGIN IMMEDIATE Writer Lock)")]
    end

    Query <-- "HTTP / JSON + Binary PDF" --> Router
    Router -- "1. Persist PDF & Queue" --> Blob
    Pool -- "3. Emit Stage Events" --> SQLite
    Engine -- "4. Atomic Decision + PO Debit" --> SQLite
```

### Decision Precedence & Isolation Hierarchy

```mermaid
flowchart LR
    Input["Uploaded PDF"] --> T{"Technical / Schema /<br/>Provider Error?"}
    T -- "Yes" --> Fail["Technical failure<br/>(decision = null, retryable)"]
    T -- "No" --> R{"Blocked Vendor or<br/>Approved Duplicate?"}
    R -- "Yes" --> Rej["Rejected<br/>(Policy blocker, 0 debit)"]
    R -- "No" --> N{"Missing PO, Math Error,<br/>Overrun, or Unmatched Line?"}
    N -- "Yes" --> Rev["Needs review<br/>(Ranked candidates + next steps)"]
    N -- "No" --> App["Approved<br/>(ACID commit + pre-tax PO debit)"]
```

---

## Tech Stack & Repository Structure

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, TypeScript (strict), Tailwind CSS 4, TanStack Query 5, React Router 7, `pdf.js` 6 |
| **Backend** | Python 3.12+, FastAPI, Pydantic v2, PyMuPDF (`fitz`), RapidFuzz, SQLite (WAL mode), Uvicorn |
| **AI & Extraction** | Google Gemini API (structured JSON schema + multimodal PDF vision) |
| **QA & DevOps** | `pytest` (unit + live Gemini suites), Vitest, Playwright (E2E), ReportLab (fixture generator), Docker |

```text
Vouch/
├── backend/
│   ├── invoiceiq/
│   │   ├── main.py          # FastAPI routes, upload limits, workspace scoping & SPA hosting
│   │   ├── extraction.py    # PyMuPDF inspection, Gemini adapter, quote & regex verification
│   │   ├── processing.py    # 10-stage async worker pipeline & telemetry emitter
│   │   ├── rules.py         # Deterministic 2-way matching, candidate scoring, Decimal math
│   │   ├── store.py         # SQLite schema, BEGIN IMMEDIATE transactions, event log
│   │   └── seed.py          # Idempotent workspace seeding (9 suppliers, 18 POs)
│   ├── fixtures/            # 20 synthetic PDFs (native + scanned) & expected outcomes
│   ├── tests/               # Unit, policy, live Gemini, and unseen layout test suites
│   └── BUSINESS_RULES.md    # Formal specification of matching & tolerance policies
├── frontend/
│   ├── src/
│   │   ├── features/        # Dashboard, Submit/Fixture Library, Run Workspace, History, POs
│   │   └── lib/api/         # Strict API types, runtime decoders, TanStack Query hooks
│   └── e2e/                 # Playwright end-to-end browser specs
├── setup.bat / start.bat    # One-click Windows environment setup & server launcher
├── doctor.bat / stop.bat    # Local & live Gemini health diagnostics and graceful shutdown
└── Dockerfile               # Multi-stage build bundling Vite UI + FastAPI on port 8000
```

---

## Quick Start & Deployment

### Option 1: One-Click Windows Setup
```bat
:: 1. Create venv, install Python/Node dependencies, build UI, and initialize backend\.env
setup.bat

:: 2. Add GEMINI_API_KEY in backend\.env, then verify local & live Gemini health
doctor.bat live

:: 3. Launch unified UI + API server at http://127.0.0.1:8000
start.bat
```

### Option 2: Linux / macOS Local Development
```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
cp .env.example .env   # Configure GEMINI_API_KEY and GEMINI_MODEL
.venv/bin/uvicorn invoiceiq.main:app --host 127.0.0.1 --port 8000 --workers 1
```

### Option 3: Single-Container Docker Deployment
```bash
docker build -t vouch .
docker volume create vouch-data
docker run --name vouch --env-file backend/.env \
  --mount type=volume,source=vouch-data,target=/data \
  -p 127.0.0.1:8000:8000 vouch
```

---

## Built-In Benchmark Scenarios & Edge Cases

Launch any scenario directly from **Operations → Demonstration invoices** (click **New demo workspace** to reset PO balances):

| Scenario | Fixture Sequence | Expected Decision & Financial Control Behavior |
| :--- | :--- | :--- |
| **Happy Path** | *Branch network deployment* (`branch-network.pdf`) | **Approved** — Reconciles 2 line items against `PO-1044` and atomically debits ₹17,600.00 pre-tax. |
| **E1: Restyled Duplicate** | *Valve shipment original* $\rightarrow$ *Same invoice, restyled* | **Approved**, then **Rejected** — Defeats layout restyling via normalized financial fingerprint; `PO-1041` debited once. |
| **E2: Cumulative Partial Billing** | *1st, 2nd, 3rd valve delivery* $\rightarrow$ *Final overrun delivery* | Three **Approvals** (₹95,000 against `PO-1040`'s ₹100k cap), then **Needs review** on the ₹10,000 overrun. |
| **E3: Missing / Ambiguous PO** | *Cartons with no PO reference* (`ambiguous-cartons.pdf`) | **Needs review** — Ranks `PO-1042` and `PO-1043` equally (`score 1.00`) without auto-selecting or debiting balance. |
| **E4: Scanned Arithmetic Error** | *Scanned calibration with incorrect gross* (`scan-total-error.pdf`) | **Needs review** — Extracts rasterized scan via multimodal vision, then flags ₹570 gross math discrepancy. |

---

## Automated Verification & Test Suites

```bash
# Backend deterministic unit & policy engine tests
cd backend && .venv/bin/python -m pytest -q -m "not live"

# Live Gemini integration suite (11 synthetic invoices including unseen vendor layouts)
INVOICEIQ_RUN_LIVE=1 .venv/bin/python -m pytest -s -m live

# Frontend component tests & Playwright E2E browser specs
cd frontend && npm test && npx playwright test
```

---

## Resume-Ready Project Summary (Copy-Paste Bullets)

> **Vouch (InvoiceIQ) — AI-Powered Accounts Payable & 2-Way PO Reconciliation System** | *Python, FastAPI, React, TypeScript, SQLite, Gemini API, Docker* | [Live Demo](https://vouch-o0e0.onrender.com)
> * Architected an end-to-end invoice processing pipeline decoupling multimodal LLM document extraction (**Gemini API + PyMuPDF**) from deterministic **Python (`Decimal`)** financial policy enforcement and **SQLite (`WAL`)** ACID transactions.
> * Engineered hybrid PDF routing that verifies native-text source quotes via substring/regex guards against prompt injection while routing rasterized scans to multimodal vision, surfacing real-time 10-stage execution telemetry in a **React/TypeScript** workspace.
> * Implemented cross-layout duplicate detection via SHA-256 financial fingerprinting, weighted candidate PO ranking for missing references, and writer-locked (`BEGIN IMMEDIATE`) balance debits validated across unit, Playwright E2E, and live LLM test suites.

---

## Documentation Index & Scope

* **[START_HERE.md](START_HERE.md)** — Setup instructions, environment variables, and troubleshooting.
* **[PROJECT_EXPLAINED.md](PROJECT_EXPLAINED.md)** — End-to-end architecture walkthrough and design trade-offs.
* **[backend/BUSINESS_RULES.md](backend/BUSINESS_RULES.md)** — Formal tolerances, scoring weights, and duplicate fingerprinting rules.
* **[backend/API_CONTRACT.md](backend/API_CONTRACT.md)** — REST endpoints, request/response schemas, and status codes.
* **[DEPLOYMENT.md](DEPLOYMENT.md)** — Containerization and production hosting guidelines.

**Scope Note:** Performs two-way invoice-to-purchase-order matching using synthetic fixtures (`X-Workspace-Id` ledger isolation). Goods receipt (3-way) matching, SSO/RBAC authentication, and live ERP webhooks are intentional next-phase extensions.
