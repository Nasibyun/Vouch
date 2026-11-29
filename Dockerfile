FROM node:24-bookworm-slim AS frontend
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    INVOICEIQ_DB_PATH=/data/invoiceiq.sqlite3 INVOICEIQ_FRONTEND_DIST=/app/frontend-dist
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && mkdir -p /data \
    && useradd --uid 10001 --system invoiceiq \
    && chown invoiceiq /data
COPY backend/invoiceiq ./invoiceiq
COPY backend/fixtures/*.pdf backend/fixtures/manifest.json ./fixtures/
COPY --from=frontend /build/dist ./frontend-dist
USER invoiceiq
EXPOSE 8000
CMD ["sh", "-c", "exec python -m uvicorn invoiceiq.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --limit-concurrency 64 --timeout-graceful-shutdown 45 --no-access-log"]
