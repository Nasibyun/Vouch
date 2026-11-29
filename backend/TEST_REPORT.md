# Test report

This report records the standalone backend handoff. The [final integration report](../INTEGRATION_REPORT.md) has the newer suite and browser results.

Verified on Windows with CPython 3.13.14, FastAPI 0.165.0, SQLite through Python, PyMuPDF 2.2 and google-genai 3.6.1.

- `python -m pytest -q -p no:cacheprovider --basetemp .test-tmp-final` completed with **32 passed, 1 skipped, 0 failed** in 15.62 seconds. The skip was the opt-in live Gemini test.
- Offline scenarios submitted all 20 generated PDFs via the actual multipart API and used a test-only extraction provider with fields labelled before execution. Happy path and all four primary edge cases passed deterministic validation. The concurrent race issued two 60,000 INR requests against a 100,000 INR balance and recorded exactly one approval. The partial sequence asserted each historical balance, verified that the fourth invoice was 5,000 INR over the remainder, and confirmed that the overrun consumed nothing.
- Tests also covered workspace isolation, exact-byte and restyled duplicates, conflicting identity, idempotency, persisted approval history, interrupted-run recovery, live stage visibility, queue capacity, durable model budget, tax and balance tolerances, prompt separation and evidence verification, upload/page limits, SDK timeout and invalid structured JSON. SDK response and transport failures were simulated locally.
- `python smoke.py` started the production app via Uvicorn at `127.0.0.1:8000`. It checked HTTP health, workspace seeding, fixture download, upload, polling, failed technical execution, document readback and dashboard counts. The real app reported unconfigured Gemini and persisted the failure with a null decision.
- All 20 PDFs rendered and were visually checked. The two scan PDFs had image content and no embedded invoice text. A same-environment regeneration reproduced the PDF SHA-256 hashes.

No Gemini runtime key or model was configured. Live extraction for E4, model accuracy and model latency remain unverified. Run the opt-in live suite with a credential from its target deployment project to verify all primary scenarios. No public deployment was performed. The Docker client was available but its engine was unavailable, so the container build and run could not be exercised.
