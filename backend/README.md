# InvoiceIQ backend

InvoiceIQ reads invoice PDFs, reconciles them against a synthetic procurement ledger and records an explainable AP decision. A completed approval means the invoice passed this demonstrator's two-way controls.

## Run locally

From the repository root in PowerShell:

```powershell
Set-Location backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
Copy-Item .env.example .env
# Set GEMINI_API_KEY and GEMINI_MODEL in backend/.env.
.\.venv\Scripts\python.exe -m uvicorn invoiceiq.main:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

Use Python 3.12 or newer. On Linux/macOS use `python3 -m venv .venv` and `.venv/bin/python`. The API listens at `http://127.0.0.1:8000`. Check `/api/health` and use `/api/docs` for the HTTP explorer. The default SQLite file is `backend/data/invoiceiq.sqlite3`. It is created on startup and seeded per workspace on demand.

Create a server-side Gemini Developer API key in [Google AI Studio](https://aistudio.google.com/apikey). Set `GEMINI_MODEL` to a PDF-capable model with structured output and GenerateContent access on that project. The example uses `gemini-3.8-flash`, shown in Google's [Gemini API documentation](https://ai.google.dev/gemini-api/docs). Verify model access with the live test below. Health only reports whether both settings are present. Without them, a valid new invoice reaches AI extraction and fails explicitly with `PROVIDER_NOT_CONFIGURED`.

The frontend should proxy relative `/api` routes to port 8000 during development. When `../frontend/dist/index.html` exists, FastAPI serves that build and its client routes. No cross-origin API access is enabled by default.

## Tests and fixtures

Run these commands from `backend/` with the environment active:

```powershell
python -m pytest -q -m "not live"
python smoke.py
python generate_fixtures.py
$env:INVOICEIQ_RUN_LIVE = "1"
python -m pytest -s -m live
```

The live test sends eleven synthetic invoices to Gemini, including two independently generated layouts. It prints observed run durations and validates extraction and policy outcomes. See [the demo sequence](DEMO_SCENARIOS.md) and [integration report](../INTEGRATION_REPORT.md).

## Single service deployment

Build the frontend separately so `frontend/dist/index.html` exists. For the Vite project, run `npm ci` and `npm run build` in `frontend/` when the frontend lockfile is available. From the repository root on a host with Docker:

```powershell
docker build -t invoiceiq ./backend
docker volume create invoiceiq-data
docker run --name invoiceiq --env-file ./backend/.env -p 127.0.0.1:8000:8000 --mount "type=volume,source=invoiceiq-data,target=/data" --mount "type=bind,source=$((Resolve-Path ./frontend/dist).Path),target=/app/frontend-dist,readonly" invoiceiq
```

On a host with a shell such as Bash, replace the bind mount source expression with `$(pwd)/frontend/dist`. The image also runs API-only without the bind mount. For a native single-service installation, set `INVOICEIQ_FRONTEND_DIST` to an absolute build path and run the Uvicorn command above. Host with one Uvicorn worker and one instance. Put SQLite and its sidecars on a persistent local volume, writable by container UID 10001, and back up with SQLite's backup API or with the service stopped.

For the recruitment link, place this single service behind a TLS reverse proxy with reviewer access control and limit uploads at the proxy. Pass the workspace header through without logging it. Use synthetic data only, keep the provider key server-side and set the Gemini project budget and quotas separately. No deployment is recorded here.
