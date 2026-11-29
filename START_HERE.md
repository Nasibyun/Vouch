# Start here on Windows 11

## 1. Install Python and Node.js

1. Install 64-bit **Python 3.13** from [Python downloads for Windows](https://www.python.org/downloads/windows/). If the installer offers **Add Python to PATH**, select it. The backend supports Python 3.12 and above, and the Windows setup script selects 3.13 when the Python launcher is installed.
2. Install **Node.js 24 LTS** from [Node.js downloads](https://nodejs.org/en/download). Keep the npm option selected.
3. Close old terminal windows. Open Command Prompt and run `python --version`, `node --version` and `npm --version` to check the installations.

## 2. Extract the project and install dependencies

1. Right-click the handover ZIP and choose **Extract All**. Pick a folder you own, for example `C:\Projects` if you can write to it. Avoid launching from inside the ZIP or from a synced network directory.
2. Open the extracted `InvoiceIQ` folder. From that folder, run `setup.bat` in Command Prompt. It creates a Python virtual environment, installs dependencies, builds the frontend and creates `backend\.env` from the example if needed. The first setup requires internet access. The script preserves an existing `.env`.
3. Wait for **Setup complete**. If it fails, run the script from Command Prompt so its error remains visible.

## 3. Configure your own Gemini key

1. Sign in to [Google AI Studio API Keys](https://aistudio.google.com/apikey). Choose or create a project and create an API key. Confirm that the project has access and quota for the selected Gemini model.
2. From the project folder, run `notepad backend\.env`. Replace the empty key value with your own key. Leave the example model if your project supports it. Otherwise use a model identifier available to your project that supports PDFs and structured JSON with GenerateContent. See the [Gemini model docs](https://ai.google.dev/gemini-api/docs/models).

```dotenv
GEMINI_API_KEY=paste_your_own_key_here
GEMINI_MODEL=gemini-3.8-flash
GEMINI_TIMEOUT_MS=30000
INVOICEIQ_DAILY_MODEL_ATTEMPTS=80
```

The first two settings are required for extraction. The timeout and daily attempt limit are optional and shown at their defaults. Keep the key in `backend\.env` or in the host's secret settings. Restart the app after changing either required setting.

## 4. Launch and process an invoice

1. Run `doctor.bat`. It reports whether settings exist and whether the local endpoint responds. `doctor.bat live` also checks access to the configured model without uploading a PDF.
2. Run `start.bat`. It starts the backend and the compiled frontend together, then opens [InvoiceIQ](http://127.0.0.1:8000) in your default browser. If the browser does not open, paste the address into Edge or Chrome.
3. On **Operations**, find **Demonstration invoices**, open **Happy path**, and click **Process** on **Branch network deployment**.
4. Wait for the run to finish. The expected outcome is **Approved**. Check **Execution** for timestamps and **Invoice data** for the interpreted document fields. Open **Purchase orders** to see the ledger.
5. Run `stop.bat` when done. It requests graceful shutdown only for the instance started by this project. Run data persists in `backend\data\invoiceiq.sqlite3`.

## 5. Try the four edge cases

Click **New demo workspace** before rehearsing a clean sequence. Wait for each result before starting the next invoice in a dependent sequence.

| Edge case | In the fixture library | Expected |
| --- | --- | --- |
| E1 Restyled duplicate | Valve shipment original, then Same invoice, restyled | Approved, then Rejected. PO-1041 consumes INR 12,000 once. |
| E2 Cumulative overbilling | First, Second, Third valve delivery, then Final delivery exceeds balance | Three approvals consume INR 95,000. Review holds the last INR 10,000 invoice, with INR 5,000 left. |
| E3 Ambiguous PO | Cartons with no PO reference | Review with PO-1042 and PO-1043 ranked. |
| E4 Scanned invoice | Scanned calibration with incorrect gross | Review. Gross printed at INR 11,190, calculated at INR 10,620. |

## 6. Troubleshoot

| What you see | What to do |
| --- | --- |
| `python`, `py` or `npm` unavailable | Install the versions above, reopen Command Prompt and check PATH. Disable the Windows Python Store alias if it intercepts an installed Python. |
| npm cannot remove a native module | Close Vite and other terminals using the project. Run setup again from a freshly extracted copy if Windows still locks a file. |
| `PROVIDER_NOT_CONFIGURED` | Check both settings in `backend\.env`. Make sure Notepad saved `.env`, rather than `.env.txt`. Restart. |
| `PROVIDER_ERROR` or timeout | Run `doctor.bat live`. Verify key, model permissions, project quota and network. Resubmit only after checking the cause. |
| Model budget exhausted | The local daily allowance resets at midnight UTC. Review the configured limit and provider quotas before adjusting it. |
| Port 8000 in use | Close the app that owns the port or use a different port with the manual Uvicorn command. The scripts leave unrelated services alone. |
| Browser opens but pages do not load | Run `doctor.bat`, then look at `.invoiceiq\server.log`. Rerun setup if the frontend build is missing. |
| PDF too large, corrupted, encrypted or unsupported | Use one readable, unlocked PDF up to 5 MiB and ten pages. |
| Previous rehearsal affects decisions | Use **New demo workspace** for fresh balances. Existing records stay in the database. |

## 7. Rehearse live, then deploy externally

Use your own key. Before sharing, run the extraction tests from the project root in Command Prompt.

```bat
set INVOICEIQ_RUN_LIVE=1
cd backend
.venv\Scripts\python.exe -m pytest -s -m live
```

This calls Gemini with synthetic demo PDFs and prints real durations. Then follow [DEPLOYMENT.md](DEPLOYMENT.md) to build the service, attach persistent storage, supply secrets, expose it with HTTPS and test the reviewer link.
