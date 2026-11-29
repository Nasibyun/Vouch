# InvoiceIQ

InvoiceIQ is a runnable invoice-to-decision demonstrator for Zamp AI Solutions Analyst PS-1. Upload a PDF, follow the processing timeline, and see the reason for approval, review, rejection or technical failure.

Gemini interprets the invoice. Deterministic rules check supplier identity, purchase order terms, duplicates, arithmetic and remaining authorization. Approved invoices update the workspace ledger in one SQLite transaction. The app ships with 9 fictional suppliers, 18 POs and 20 downloadable invoice PDFs, including two image-only scans.

On Windows, begin with [START_HERE.md](START_HERE.md). Run `setup.bat`, configure your own Gemini key in `backend/.env`, then run `doctor.bat` and `start.bat`. The browser opens at `http://127.0.0.1:8000`. Use `stop.bat` to shut down the local app.

- [Project walkthrough](PROJECT_EXPLAINED.md)
- [Five-minute and interview demos](DEMO_SCRIPT.md)
- [Interview preparation](INTERVIEW_QA.md)
- [External deployment](DEPLOYMENT.md)
- [Integration verification](INTEGRATION_REPORT.md)
- [API and decision policies](backend/API_CONTRACT.md)

The approval policy uses two-way matching. An approval is eligibility for AP processing. Use synthetic documents only for the demo. Live Gemini extraction and public deployment require the recipient's own credentials and hosting access.
