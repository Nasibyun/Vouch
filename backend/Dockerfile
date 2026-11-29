FROM python:3.13-slim

WORKDIR /app
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 \
    INVOICEIQ_DB_PATH=/data/invoiceiq.sqlite3 INVOICEIQ_FRONTEND_DIST=/app/frontend-dist
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt \
    && mkdir -p /data /app/frontend-dist \
    && useradd --uid 10001 --system invoiceiq \
    && chown invoiceiq /data
COPY invoiceiq ./invoiceiq
COPY fixtures ./fixtures
USER invoiceiq
EXPOSE 8000
CMD ["python", "-m", "uvicorn", "invoiceiq.main:app", "--host", "0.0.0.0", "--port", "8000", "--workers", "1", "--limit-concurrency", "64", "--timeout-graceful-shutdown", "45", "--no-access-log"]
