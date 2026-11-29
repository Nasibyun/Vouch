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
│   │   ├── extraction.py    # PyMu
