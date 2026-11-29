# Demo script

## Preflight

Use synthetic documents. Start InvoiceIQ with the deployment project's Gemini key, run the live acceptance suite, and check that the browser shows no provider warning. Keep test files ready. Click **New demo workspace** to reset the rehearsal ledger. Do not record a controlled-provider test as a live demo.

## Five-minute recording

| Time | Show and say |
| --- | --- |
| 0:00–0:30 | Open Operations. Explain the repetitive AP task and the four visible outcomes. A technical failure is recorded separately from a financial decision. |
| 0:30–1:50 | Click **Process Branch network deployment** live. Narrate the execution timeline and original PDF. On approval, show the two matched line items and the PO balance. The approval makes the invoice eligible for AP processing. |
| 1:50–3:15 | Process **Cartons with no PO reference**. Show the two candidate POs and their reasons. Explain why a high similarity score cannot authorize a charge against a PO. |
| 3:15–4:30 | If the first two runs finished on schedule, process **Scanned calibration with incorrect gross**. In **Invoice data**, show the printed gross of INR 11,190 and the calculated INR 10,620. Explain that the model reads the document and Python checks the arithmetic. Slow provider responses can use this time for the prior invoice's evidence and timeline. |
| 4:30–5:00 | Open History, filter review runs and reopen one. Close by explaining what AP can do with the next action and audit record. |

Keep the video within five minutes. The guide asks for a live happy path and at least one edge case. Show an execution failure as such if it occurs and resolve it before recording the submission.

## Longer interview demonstration

1. Start with the happy path and follow the live event timeline. Show the source PDF and why the invoice is eligible for AP processing.
2. **E1** Process **Valve shipment original**, then **Same invoice, restyled**. Show the duplicate invoice number and the unchanged INR 12,000 consumption on PO-1041. Explain byte hashing and supplier-scoped identity.
3. **E2** Process **First valve delivery**, **Second valve delivery**, then **Third valve delivery**. Show the balance after INR 60,000 and after INR 95,000. Process **Final delivery exceeds balance** and show INR 10,000 requested, INR 5,000 remaining and INR 5,000 excess. Open the live PO and show the review created no ledger change.
4. **E3** Process **Cartons with no PO reference**. Inspect PO-1042 and PO-1043 and explain the role of the score and the procurement next action.
5. **E4** Process **Scanned calibration with incorrect gross**. Show the image preview and multimodal route, then the failed gross check. Explain that image-only quotes cannot be verified against native text.
6. Finish in History. Open an old partial run and compare its snapshot to the current PO. Explain what would change for goods receipts and workflow approvals in production.
