# Design notes

## Who it is for

An AP operations analyst, and the non-technical buyer watching a demo. Neither should need to read JSON or logs to understand why an invoice was approved, held or rejected.

## Information architecture

| Area | Route | Purpose |
| --- | --- | --- |
| Operations dashboard | `/` | Counts by outcome, active runs, measured average duration, recent runs, demo fixtures |
| Process invoice | `/process` | Drag-and-drop or file picker, client pre-checks, PDF preview, fixture library |
| Run workspace | `/runs/:id` | Live execution and the reconciliation workspace in one place, with a reopenable URL |
| History | `/history?q=&outcome=` | Search and outcome filters; the filter state lives in the URL |
| Purchase orders | `/purchase-orders`, `/purchase-orders/:id` | Live balances, line consumption, related invoices |

The app opens directly on the operational dashboard. There is no landing page.

## The run workspace (the core screen)

- **Header:** invoice identity, execution status and financial decision as two separate badges, total, measured duration, and a 10-stage strip driven only by persisted events.
- **Left:** the original PDF (pdf.js canvas) with page and zoom controls, plus open and download. It is fetched with the workspace header and shown through an object URL that is revoked on unmount.
- **Right, in tabs:**
  - **Decision:** a plain-language verdict (copy below), the backend's `decision_summary`, the blocking or review reasons, recommended next steps, edge-case panels, and every check with expected vs. actual, severity and recommended action.
  - **Execution:** a vertical timeline with real timestamps and durations, relative duration bars, and expandable per-event technical details.
  - **Invoice data:** identity, amounts, the independent arithmetic check, line items compared with the PO, and source evidence (page links jump the viewer; "Verified in text" vs. "Unverified" is shown exactly as the backend reports it).
  - **Vendor & PO:** the vendor match, the PO reference (or its absence), ranked candidates, the balance snapshot and PO lines.
- While a run is active, the Execution tab is selected. When the run finishes, the view switches to Decision unless the user has already picked a tab.

### Decision copy

- **Approved:** "passed the configured two-way matching controls and is eligible for AP processing. No payment has been executed."
- **Needs review:** what prevents automatic approval, plus the next corrective action.
- **Rejected:** the confirmed blocking condition.
- **Technical failure:** "no financial decision was made", the stage where it stopped, the error code and message, and "Re-upload to retry" (which creates a new auditable run). Stages the run never reached are labelled "Not reached", not "Pending".

## Edge-case treatments

| Case | UI treatment |
| --- | --- |
| E1 Duplicate | Red "Duplicate invoice" panel with previously processed vs. this submission, why a second approval would double-pay, and "No purchase-order balance was consumed" (stated only when the decision is not APPROVED). |
| E2 Partial / overbilling | Balance panel showing authorised (with its basis: pre-tax subtotal or total incl. tax), previously approved, remaining before this invoice, this invoice, and the excess. A cumulative bar shows approved, this invoice, and an excess segment past the authorised marker. Non-approved amounts are labelled "not consumed". |
| E3 Missing PO / ambiguous | "No PO reference on invoice — N plausible purchase orders", why no automatic selection was made, and ranked candidates with heuristic scores and reasons, captioned "not probabilities". |
| E4 Scanned, inconsistent totals | Original scan in the viewer, extracted amounts, the independent arithmetic check (expected vs. stated), the missing-fields callout, and evidence verification status. |

These are generic renderings of backend checks; nothing is hard-coded per fixture. Panels key on check-code fragments (`DUPLICATE`, `BALANCE`, `ARITH`/`TOTAL`), and every check also appears in the full checks list.

## Principles

- **The backend is the financial source of truth.** The frontend computes nothing that changes a decision. The derived numbers it shows (excess, headroom, bar widths) use BigInt decimal arithmetic on decimal strings and are labelled as presentation.
- **No fabrication.** Unknown values render as "Not found on invoice" or "Not available", never as zero. There are no fake metrics, highlights or bounding boxes. The fixture `expected_decision` field the backend adds is deliberately ignored.
- **Currencies are never combined.** The dashboard shows counts only, and every amount carries its own currency.
- **Execution status ≠ decision.** A technical failure has its own colour (graphite), badge ("No decision") and dashboard tile.

## Visual system

A graphite and slate neutral base with an indigo accent (`#3b5bdb`). Green, amber and red are reserved for pass, review and blocking. Text is 13–14 px with tabular numerals for money, small radii, 1 px borders, and no gradients or illustrations. The layout is desktop-first and collapses to a top navigation bar under 1024 px. Animation is limited to spinners and the live pulse, and `prefers-reduced-motion` disables it.

## Accessibility

There is a skip link, landmarks, and labelled navigation. Tabs follow the WAI-ARIA pattern (arrow, Home and End keys). Status icons have text labels, and live status uses `role="status"`. Charts are `role="img"` with full textual labels, the confirmation dialog uses the native `<dialog>`, and focus rings are visible. Scroll containers are `position: relative`, so screen-reader-only text cannot cause page overflow (a defect found and fixed during browser testing).
