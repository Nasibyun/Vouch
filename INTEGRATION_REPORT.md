# Integration verification

The dashboard, original PDF viewer, upload, run history and purchase-order views were tested together. The same application serves the compiled UI and API on one origin. All four financial scenarios passed under controlled extraction. Live Gemini verification is still required before a recruitment submission.

| Check | Measured result |
| --- | --- |
| Backend pytest on Python 3.13.14 | 33 passed. The live Gemini test was skipped. |
| Frontend Vitest on Node 24.21.0 | 37 passed across four test files. |
| Vite and TypeScript production build | Passed. The compiled assets were served by FastAPI. |
| Edge against Vite development proxy | 8 passed. Five used the actual unconfigured backend and three exercised specific visual states with request mocks. Includes phone-width overflow checks. |
| Edge against compiled UI and real HTTP ledger | 4 passed. Happy path and E1–E4 covered using a test-only extraction adapter. This suite made real API and SQLite calls. |
| Unconfigured production API | Accepted a valid PDF, persisted a technical failure with a null decision, returned the original bytes and retained the run in history. |
| Windows start, doctor and stop scripts | Passed startup, same-origin SPA and API checks, missing-key detection, and graceful stop and restart. Run history survived. Stop left the separate test-only listener running. |
| Clean Windows handover ZIP | Extracted into a new folder. `setup.bat` installed Python dependencies, installed the locked Node dependencies from the local npm cache, built the UI and created the environment template. The extracted app started, served the SPA and listed all 20 fixtures. `stop.bat` shut it down. |
| Docker | The client was installed but no engine was running. The image build and external deployment remain unverified. |

The backend suite processed invoice bytes produced in a separate layout with new business identities. It approved the first invoice and rejected the restyled duplicate, held a mismatched supplier name, and detected that a controlled interpretation silently repaired a printed gross total. The tests also raced two independent INR 60,000 invoices against a INR 100,000 balance. Exactly one was approved.

Integration changes kept the frozen API stable. The upload limit now matches the backend, decimal JSON uses fixed notation, duplicate evidence includes both invoice references, and the UI uses the failed reconciliation check for the scanned discrepancy. The PO panel compares amounts only in the same currency. The reviewer sees exceptions first and can expand the other checks. The PDF preview reports rendering until a page is ready.

The production build uses Gemini with no simulated fallback. The ledger browser harness is kept in the test tree and excluded from the production image. Configure the recipient's API key and model, then run the opt-in live test. It covers the happy path, four edge cases and two independent PDFs. Live extraction accuracy, provider latency and public hosting have not been measured here.

The candidate guide asks for a runnable reviewer link and a five-minute recording. Once the live tests pass, deploy on the recipient's account and record the walkthrough using [DEMO_SCRIPT.md](DEMO_SCRIPT.md).
