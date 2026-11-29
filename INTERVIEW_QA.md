# Interview questions and answers

Use these to rehearse the implementation and your reasoning. Answer from the actual app and show the relevant run when possible.

1. **What problem does this solve?** AP teams repeatedly read supplier PDFs and compare them with procurement data. InvoiceIQ performs that check and shows the reviewer exactly why an invoice can proceed or needs attention.
2. **Why use an AI model at all?** Invoice layouts, scans and wording vary. Gemini interprets that unstructured input into a consistent schema so a rules engine can evaluate it.
3. **Why keep the approval outside Gemini?** Authorization must be explainable and repeatable against current PO balances. Python owns that policy. Gemini has no ledger access or tools.
4. **What is two-way matching?** It compares an invoice with its purchase order. Three-way matching adds evidence of receipt. This demonstrator has no receipt feed.
5. **What does Approved mean?** The invoice passed this app's controls and can enter AP processing. It does not release a payment.
6. **How do Review and Rejected differ?** Review needs clarification or intervention. Rejected identifies a confirmed blocker such as a duplicate of an approved invoice or a blocked vendor.
7. **What happens if Gemini is unavailable?** The run fails technically. The invoice has a null financial decision, with a reason and retry guidance in the timeline.
8. **How do native and scanned PDFs differ?** PyMuPDF checks page text. Usable native text is sent as text. Scans and unsuitable pages trigger inline PDF interpretation.
9. **What happens to missing document facts?** The extraction can report null and uncertainty. Critical unknowns prevent approval. Unknown fields never become zero in the UI.
10. **How do you handle instructions embedded in a PDF?** The system message treats the whole document as input data. The adapter offers no tools, checks schema shape, and passes only interpreted fields to deterministic rules.
11. **What does a verified quote prove?** The normalized phrase occurs in the specified PDF page's extracted text. It does not authenticate the document or guarantee the entire field's meaning.
12. **How did you address model transcription errors?** The app compares clearly labelled native subtotal and gross values with interpreted amounts. For example, an independent test made the interpreter silently repair a bad gross and the service held it for review.
13. **How do you identify a vendor?** Use the declared registered ID when available, otherwise an exact normalized name. If a supplied name conflicts with the ID's master record, require review.
14. **Where does fuzzy matching help?** It suggests similar vendors and ranks likely POs. Uncertain vendor names and missing PO references still require a person.
15. **How is the PO score calculated?** Verified vendor and open status contribute 20%, item similarity up to 50%, currency agreement 15% and available net value 15%.
16. **Why review a missing PO even when the score is 1.00?** The score describes fit. It cannot establish which authorization the supplier actually intended to bill.
17. **What if the invoice currency differs?** The app raises a currency mismatch and continues independent document arithmetic. It skips PO monetary comparisons across currencies.
18. **Why Decimal?** Decimal gives exact base-ten values for money. The API also sends amounts and quantities as strings so JavaScript clients don't lose precision.
19. **How do you handle rounding?** The engine rounds extensions to cents with half-up rounding and tolerates one cent on invoice arithmetic. PO consumption cannot exceed authorization by any amount.
20. **How do you handle tax-inclusive invoices?** Accept them when reliable net lines, net subtotal and tax are available. The engine reconciles gross arithmetic and leaves tax compliance to the appropriate process.
21. **Why use pre-tax PO consumption?** Net values keep quantities and agreed prices comparable. Tax is reconciled separately against the invoice gross.
22. **What prevents identical-file duplicates?** SHA-256 matches document bytes in the workspace. If those bytes were already approved, the run rejects the duplicate.
23. **What about a supplier changing the PDF layout?** The engine matches supplier and normalized invoice number, then compares financial terms and lines independently of layout and row order.
24. **What if the same invoice number has different amounts?** A different financial fingerprint can be a correction or a collision. The invoice goes to review.
25. **Are idempotency and duplicate detection the same?** Idempotency returns the original run on a retransmitted request. Financial duplicate detection applies to separate submissions and records rejected duplicates in the run history.
26. **How is a race for the last PO balance handled?** SQLite takes a writer lock before reading balances. The candidate decision, approvals and consumption commit in one transaction so only one run can use the remaining balance.
27. **What evidence do you have for concurrency?** Two independently generated INR 60,000 invoices were submitted concurrently against INR 100,000. The controlled test recorded one approval, one review and INR 60,000 consumed.
28. **Why SQLite?** It gives transactional persistence and easy handover for a modest demo. A shared database and coordinated worker model would be needed for multiple service instances.
29. **What happens after a process restart?** Completed decisions remain in SQLite. Queued or running executions left behind become explicit retryable failures.
30. **How is the timeline generated?** The service inserts events as work runs. The browser polls. Fast financial stages become visible together when their transaction commits.
31. **How do you isolate reviewers?** Each browser carries a random UUID v4 as a workspace capability. Queries scope financial records and uploaded files to it. Production needs authenticated tenancy.
32. **How is the AI budget bounded?** The service caps uploads, page and file size, concurrent work and output tokens. The daily model attempt count is persisted in SQLite. The deployment project should also have provider quotas.
33. **How did you test without credentials?** Playwright drove a production bundle against the real HTTP API and ledger with an injected test-only interpreter. A separate real-app check confirmed the missing-key path. Neither proves Gemini accuracy.
34. **How did you avoid relying on fixture names?** The production pipeline does not read fixture expectations. Tests generated an independent invoice layout with new invoice numbers and arbitrary PDF filenames.
35. **What is the most important check before submission?** Run the opt-in live Gemini suite with the deployment project's key, then process a real sample in the hosted UI. Confirm the result and persisted history through the link a reviewer will use.
36. **What would you add first for an AP rollout?** Add a receipt feed and a review workflow tied to the ERP. Use authenticated roles, retention and a representative invoice evaluation set before broadening automated eligibility.
