# Deploy InvoiceIQ

The repository root Dockerfile builds the Vite UI and copies it into a single Python image. The service hosts the SPA and API on the same origin. No Node.js process is required at runtime. Docker Desktop on Windows can build and run the Linux image.

From the project root, after setting your own key and model in `backend/.env`:

```powershell
docker build -t invoiceiq .
docker volume create invoiceiq-data
docker run --name invoiceiq --env-file backend/.env --mount type=volume,source=invoiceiq-data,target=/data -p 127.0.0.1:8000:8000 invoiceiq
```

Open `http://127.0.0.1:8000` and test an upload. For a hosted deployment, build from the root Dockerfile, expose container port 8000 and mount a durable local volume at `/data` writable by UID 10001. Set `GEMINI_API_KEY` and `GEMINI_MODEL` as host secrets. Set `INVOICEIQ_DB_PATH=/data/invoiceiq.sqlite3` if overriding the image default. Keep the service at one instance and one Uvicorn worker. SQLite needs its database and WAL sidecars on the same persistent volume. Use a SQLite backup or stop the service before copying its storage.

Run behind an HTTPS reverse proxy or host ingress. Protect the demo with reviewer access control, and allow enough request body size for a 5 MiB PDF plus multipart overhead. Preserve `X-Workspace-ID` and avoid logging capability headers or request bodies. Configure Gemini rate and project quotas as a second layer beside the app's durable daily attempt limit. Submit synthetic invoices only.

Validate the external link in a new browser session. Check that `/api/health` reports settings present, that directly opening `/purchase-orders` loads the SPA, and that a live happy path completes. Rehearse the four edge cases and confirm that stopping and restarting preserves prior history. Record the five-minute walkthrough and send the reviewer the runnable app link and the recording link.

The same-origin native production service was exercised locally. The Docker daemon was unavailable in the integration environment, so build the image and perform the hosted checks on the recipient's machine.
