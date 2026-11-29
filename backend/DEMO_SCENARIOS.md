# Demo sequence

Use a fresh workspace UUID for a new rehearsal. For dependent sequences, wait for each result before uploading the next document. Fixtures are downloadable from `/api/fixtures`.

| Demo | Upload in order | Expected result |
| --- | --- | --- |
| Happy path | branch-network.pdf | APPROVED. Show two line matches, net INR 17,600.00 and gross INR 20,768.00. |
| E1 | duplicate-original.pdf, duplicate-restyled.pdf | APPROVED then REJECTED. Show the same supplier and invoice number across two layouts. PO-1041 stays at INR 12,000.00 approved. |
| E2 | partial-25000.pdf, partial-35000.pdf, partial-next-35000.pdf, partial-overrun.pdf | Three approvals consume INR 95,000.00. The last invoice asks for INR 10,000.00 with INR 5,000.00 remaining and is routed to REVIEW. |
| E3 | ambiguous-cartons.pdf | REVIEW. PO-1042 and PO-1043 both fit the known supplier and identical catalog item. |
| E4 | scan-total-error.pdf | REVIEW. Show multimodal mode, a reported gross of INR 11,190.00 and a calculated gross of INR 10,620.00. |

For the five-minute candidate video, show the happy path and one edge case first. Show the run timeline, the check that determined the decision and the PO balance. For the interview, rehearse all four edge cases using the live provider. The additional fixtures exercise closed POs, blocked suppliers, missing identity, price drift, bundles, currency mismatch, an altered invoice identity and a clean scan.
