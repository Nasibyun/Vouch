# Five-minute demo script

Use the [final combined demo script](../DEMO_SCRIPT.md) for the handover recording and interview rehearsal.

**Before recording:** start the backend with `GEMINI_API_KEY` and `GEMINI_MODEL` set, run `npm run dev` (or serve `dist/` from the backend), and open the app. Click **New demo workspace → Start new workspace** for clean history. If the yellow "AI provider not configured" banner shows, stop and fix the key first.

## 0:00 – 0:30 · Orientation (Dashboard)

- "This is InvoiceIQ, an AP workspace. AI interprets invoices, deterministic rules validate the money, and uncertain cases are routed to a human." Point at the dismissible note.
- Point out that the tiles separate **Needs review**, **Rejected** and **Technical failures**: a crash is never presented as a financial decision.

## 0:30 – 2:00 · Happy path, live

1. In **Demonstration invoices → Happy path**, click **Process** on *Branch network deployment*.
2. The run page opens on **Execution**. Narrate the 10 stages as they complete (ingestion, PDF read, AI interpretation, validation, vendor, PO, duplicates, reconciliation, decision, persistence). Times come from the persisted log, not an animation.
3. It flips to **Decision: Approved**. "Eligible for AP processing; no payment executed."
4. Left pane: the original PDF. **Invoice data** tab: fields, the independent arithmetic check, line items vs. PO, and evidence with **Verified in text**. Click **p. 1** to jump the viewer.

## 2:00 – 3:30 · Edge case E2: partial invoicing and overbilling

1. Back on the dashboard, under **E2**, process steps **1 → 2 → 3** in order (*First, Second, Third valve delivery*). Each is approved and consumes PO-1040.
2. Process step **4**, *Final delivery exceeds balance*. It ends in **Needs review**.
3. The **Purchase order balance** panel shows authorised, previously approved, remaining before this invoice, this invoice, and the excess in red, with the bar crossing the authorised marker.
4. Click **View current live balance →** and point out that the live PO did not move: review decisions never consume balance.

## 3:30 – 4:30 · Edge case E1: duplicate (or E3 / E4 if time allows)

- **E1:** process *Valve shipment original*, then *Same invoice, restyled* (a different file and layout). The second is **Rejected**. The **Duplicate invoice** panel shows the matching identity and "No purchase-order balance was consumed."
- **E3:** *Cartons with no PO reference* ends in **Needs review**, with ranked PO-1042 and PO-1043 candidates, their reasons, and "scores are not probabilities".
- **E4:** *Scanned calibration with incorrect gross* ends in **Needs review**. Show the scan in the viewer, then **Invoice data → Independent arithmetic check**: the stated gross vs. the calculated gross.

## 4:30 – 5:00 · History and close

- **History:** filter by **Needs review** and search a vendor. Every run reopens with its full timeline.
- Close: "Every decision is explainable, every number traces to the source document, and anything uncertain goes to a person."

## Live-interview contingencies

- **Provider outage:** a run fails with a technical-failure panel naming the stage and error code. Show that no decision or PO consumption occurred, then use **Re-upload to retry**.
- **Rerunning stateful scenarios:** start a **New demo workspace** to reset the PO balances.
