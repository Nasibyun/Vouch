"""InvoiceIQ HTTP interface. Run with a single Uvicorn worker."""
from concurrent.futures import ThreadPoolExecutor
from asyncio import timeout
from contextlib import asynccontextmanager
from dataclasses import dataclass
from hashlib import sha256
import json
import logging
import os
from pathlib import Path
from python_multipart.exceptions import MultipartParseError
import re
from threading import BoundedSemaphore, Lock
from time import monotonic
from uuid import UUID, uuid4

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, Header, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse, Response
from starlette.concurrency import run_in_threadpool
from starlette.datastructures import UploadFile
from starlette.exceptions import HTTPException
from starlette.formparsers import MultiPartException, MultiPartParser
from starlette.requests import ClientDisconnect

from .extraction import Gemini, Problem
from .processing import process
from .store import RUN_QUERY, Store, event, now, purchase_order, summary, unpack

ROOT = Path(__file__).resolve().parents[1]
load_dotenv(ROOT / ".env")
log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Settings:
    db_path: Path = ROOT / "data" / "invoiceiq.sqlite3"
    frontend: Path = ROOT.parent / "frontend" / "dist"
    fixtures: Path = ROOT / "fixtures"
    max_bytes: int = 5 * 1024 * 1024
    max_pages: int = 10
    workers: int = 2
    capacity: int = 8
    daily_attempts: int = 80
    max_workspaces: int = 200
    max_runs: int = 300
    max_workspace_runs: int = 60
    max_storage: int = 256 * 1024 * 1024

    @classmethod
    def from_env(cls):
        return cls(
            db_path=Path(os.getenv("INVOICEIQ_DB_PATH", str(cls.db_path))),
            frontend=Path(os.getenv("INVOICEIQ_FRONTEND_DIST", str(cls.frontend))),
            daily_attempts=max(1, int(os.getenv("INVOICEIQ_DAILY_MODEL_ATTEMPTS", "80"))),
        )


class Rate:
    def __init__(self):
        self.lock = Lock()
        self.minute = -1
        self.total = self.uploads = 0

    def check(self, upload):
        minute = int(monotonic() // 60)
        with self.lock:
            if minute != self.minute:
                self.minute, self.total, self.uploads = minute, 0, 0
            if self.total >= 1800 or (upload and self.uploads >= 30):
                return False
            self.total += 1
            self.uploads += int(upload)
            return True


def pdf_response(body, filename, inline=False, headers=None):
    disposition = "inline" if inline else "attachment"
    response_headers = {
        "Content-Disposition": f'{disposition}; filename="{filename}"',
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "no-store",
        "Content-Security-Policy": "sandbox",
    }
    return Response(body, media_type="application/pdf", headers={**response_headers, **(headers or {})})


def problem_response(exc):
    return JSONResponse({"error": exc.payload}, status_code=exc.http)


def filename_safe(value):
    name = (value or "invoice.pdf").replace("\\", "/").rsplit("/", 1)[-1]
    return re.sub(r"[^A-Za-z0-9_. -]", "_", name)[:160].strip(". ") or "invoice.pdf"


async def read_pdf(request, max_bytes):
    content_type = request.headers.get("content-type", "")
    if not content_type.lower().startswith("multipart/form-data;"):
        raise Problem("MULTIPART_REQUIRED", "Submit a multipart form with a PDF in the file field.", False, 415)
    # Bound the entire body, even when a client omits or falsifies Content-Length.
    total = 0
    body_limit = max_bytes + 32 * 1024
    class BodyTooLarge(MultiPartException):
        pass

    async def bounded_stream():
        nonlocal total
        async for chunk in request.stream():
            total += len(chunk)
            if total > body_limit:
                raise BodyTooLarge("The upload exceeds the file size limit.")
            yield chunk

    parser = MultiPartParser(request.headers, bounded_stream(), max_files=1, max_fields=0)
    parser.spool_max_size = body_limit
    # Starlette versions before the spool_max_size rename used max_file_size.
    parser.max_file_size = body_limit
    try:
        async with timeout(20):
            form = await parser.parse()
    except BodyTooLarge as exc:
        raise Problem("UPLOAD_TOO_LARGE", str(exc), False, 413) from exc
    except TimeoutError as exc:
        raise Problem("UPLOAD_TIMEOUT", "The upload did not finish in time.", True, 408) from exc
    except (MultiPartException, MultipartParseError, ClientDisconnect) as exc:
        raise Problem("INVALID_MULTIPART", "Submit exactly one multipart file field named file.") from exc
    try:
        upload = form.get("file")
        if not isinstance(upload, UploadFile):
            raise Problem("FILE_REQUIRED", "Include a PDF in the file field.")
        body = await upload.read(max_bytes + 1)
        if len(body) > max_bytes:
            raise Problem("UPLOAD_TOO_LARGE", "The upload exceeds the file size limit.", False, 413)
        if not body:
            raise Problem("EMPTY_UPLOAD", "The uploaded file is empty.")
        if not body.startswith(b"%PDF-"):
            raise Problem("UNSUPPORTED_DOCUMENT", "Upload a PDF document.", False, 415)
        return filename_safe(upload.filename), body
    finally:
        await form.close()


def create_app(settings=None, provider=None):
    settings = settings or Settings.from_env()
    provider = provider or Gemini(os.getenv("GEMINI_API_KEY", "").strip(), os.getenv("GEMINI_MODEL", "").strip(),
                                  int(os.getenv("GEMINI_TIMEOUT_MS", "30000")))
    store = Store(settings.db_path)
    slots = BoundedSemaphore(settings.capacity)
    rate = Rate()

    @asynccontextmanager
    async def lifespan(app):
        store.start()
        app.state.manifest = json.loads((settings.fixtures / "manifest.json").read_text(encoding="utf-8"))
        with ThreadPoolExecutor(max_workers=settings.workers, thread_name_prefix="invoice") as pool:
            app.state.executor = pool
            yield

    app = FastAPI(title="Vouch", version="1.0.0", lifespan=lifespan,
                  docs_url="/api/docs", redoc_url=None, openapi_url="/api/openapi.json")

    @app.middleware("http")
    async def request_controls(request, call_next):
        is_api = request.url.path == "/api" or request.url.path.startswith("/api/")
        upload = request.method == "POST" and request.url.path.rstrip("/") == "/api/runs"
        if is_api and request.url.path != "/api/health" and not rate.check(upload):
            return problem_response(Problem("RATE_LIMITED", "Too many requests. Try again shortly.", True, 429))
        try:
            response = await call_next(request)
        except Exception as exc:
            log.error("Request processing error (%s)", type(exc).__name__)
            response = problem_response(Problem("INTERNAL_ERROR", "The request could not be completed.", True, 500))
        if is_api:
            response.headers["Cache-Control"] = "no-store"
            response.headers["X-Content-Type-Options"] = "nosniff"
        return response

    @app.exception_handler(Problem)
    async def problem_handler(_request, exc):
        return problem_response(exc)

    @app.exception_handler(RequestValidationError)
    async def validation_handler(_request, _exc):
        return problem_response(Problem("INVALID_REQUEST", "Check the request parameters.", False, 422))

    @app.exception_handler(HTTPException)
    async def http_handler(_request, exc):
        return problem_response(Problem("NOT_FOUND" if exc.status_code == 404 else "HTTP_ERROR",
                                        "Resource not found." if exc.status_code == 404 else "Request could not be served.",
                                        False, exc.status_code))

    def workspace_id(value):
        try:
            uid = UUID(value or "")
            if uid.version != 4 or str(uid) != (value or "").lower():
                raise ValueError
        except ValueError as exc:
            raise Problem("INVALID_WORKSPACE", "Supply a UUID v4 in X-Workspace-ID.") from exc
        return str(uid)

    def workspace(x_workspace_id: str | None = Header(default=None)):
        identifier = workspace_id(x_workspace_id)
        store.ensure_workspace(identifier, settings.max_workspaces)
        return identifier

    def load_run(db, ws, run_id):
        row = db.execute(RUN_QUERY + " WHERE r.workspace=? AND r.id=?", (ws, run_id)).fetchone()
        if not row:
            raise Problem("RUN_NOT_FOUND", "Run not found in this workspace.", False, 404)
        return row

    @app.get("/api/health")
    def health():
        return {"status": "ok", "provider_configured": provider.configured}

    @app.get("/api/fixtures")
    def list_fixtures(request: Request):
        return {"items": request.app.state.manifest}

    @app.get("/api/fixtures/{id}/download")
    def fixture_download(request: Request, id: str):
        fixture = next((item for item in request.app.state.manifest if item["id"] == id), None)
        if fixture is None:
            raise Problem("FIXTURE_NOT_FOUND", "Fixture not found.", False, 404)
        return pdf_response((settings.fixtures / fixture["filename"]).read_bytes(), fixture["filename"])

    @app.get("/api/vendors")
    def list_vendors(ws: str = Depends(workspace)):
        with store.tx() as db:
            return {"items": [unpack(row[0]) for row in db.execute(
                "SELECT data FROM vendors WHERE workspace=? ORDER BY id", (ws,)
            )]}

    @app.get("/api/purchase-orders")
    def list_orders(ws: str = Depends(workspace)):
        with store.tx() as db:
            rows = db.execute("SELECT id FROM orders WHERE workspace=? ORDER BY id", (ws,)).fetchall()
            return {"items": [purchase_order(db, ws, row[0], related=True) for row in rows]}

    @app.get("/api/purchase-orders/{id}")
    def get_order(id: str, ws: str = Depends(workspace)):
        with store.tx() as db:
            order = purchase_order(db, ws, id, related=True)
            if not order:
                raise Problem("PO_NOT_FOUND", "Purchase order not found.", False, 404)
            return order

    def save_run(ws, filename, body, idempotency):
        digest = sha256(body).hexdigest()
        with store.tx(write=True) as db:
            if idempotency:
                existing = db.execute("SELECT id,status,sha256 FROM runs WHERE workspace=? AND idempotency_key=?",
                                      (ws, idempotency)).fetchone()
                if existing:
                    if existing["sha256"] != digest:
                        raise Problem("IDEMPOTENCY_CONFLICT", "This key was used for a different document.", False, 409)
                    return {"id": existing["id"], "status": existing["status"]}, False
            counts = db.execute("SELECT COUNT(*), COUNT(CASE WHEN workspace=? THEN 1 END) FROM runs", (ws,)).fetchone()
            if counts[0] >= settings.max_runs or counts[1] >= settings.max_workspace_runs:
                raise Problem("RUN_LIMIT", "The demo run storage limit has been reached.", False, 429)
            known = db.execute("SELECT 1 FROM documents WHERE workspace=? AND sha256=?", (ws, digest)).fetchone()
            if not known:
                storage = db.execute("SELECT COALESCE(SUM(length(body)),0) FROM documents").fetchone()[0]
                if storage + len(body) > settings.max_storage:
                    raise Problem("DOCUMENT_STORAGE_LIMIT", "The demo document storage limit has been reached.", False, 503)
                db.execute("INSERT INTO documents VALUES (?,?,?,?)", (ws, digest, body, now()))
            run_id = str(uuid4())
            db.execute("""INSERT INTO runs(workspace,id,sha256,filename,status,current_stage,created_at,idempotency_key)
                          VALUES (?,?,?,?,'queued','ingestion',?,?)""",
                       (ws, run_id, digest, filename, now(), idempotency))
            event(db, ws, run_id, "ingestion", "completed", "Document stored and run queued.",
                  details={"sha256": digest, "size_bytes": len(body)})
        return {"id": run_id, "status": "queued"}, True

    @app.post("/api/runs", status_code=202, openapi_extra={"requestBody": {"required": True, "content": {
        "multipart/form-data": {"schema": {"type": "object", "required": ["file"],
                                          "properties": {"file": {"type": "string", "format": "binary"}}}}
    }}})
    async def submit(request: Request, x_workspace_id: str | None = Header(default=None),
                     idempotency_key: str | None = Header(default=None)):
        ws = workspace_id(x_workspace_id)
        if idempotency_key is not None and not re.fullmatch(r"[A-Za-z0-9_.:-]{1,128}", idempotency_key):
            raise Problem("INVALID_IDEMPOTENCY_KEY", "Supply a 1–128 character idempotency key.")
        if not slots.acquire(blocking=False):
            raise Problem("QUEUE_FULL", "All processing slots are busy. Try again shortly.", True, 429)
        scheduled = False
        try:
            filename, body = await read_pdf(request, settings.max_bytes)
            await run_in_threadpool(store.ensure_workspace, ws, settings.max_workspaces)
            result, created = await run_in_threadpool(save_run, ws, filename, body, idempotency_key)
            if created:
                future = request.app.state.executor.submit(process, store, provider, ws, result["id"],
                                                           settings.max_pages, settings.daily_attempts)
                future.add_done_callback(lambda _future: slots.release())
                scheduled = True
            return result
        finally:
            if not scheduled:
                slots.release()

    @app.get("/api/runs")
    def list_runs(ws: str = Depends(workspace)):
        with store.tx() as db:
            return {"items": [summary(row) for row in db.execute(
                RUN_QUERY + " WHERE r.workspace=? ORDER BY r.created_at DESC,r.rowid DESC", (ws,)
            )]}

    @app.get("/api/runs/{id}")
    def get_run(id: str, ws: str = Depends(workspace)):
        with store.tx() as db:
            row = load_run(db, ws, id)
            decision = db.execute("SELECT data FROM decisions WHERE workspace=? AND run_id=?", (ws, id)).fetchone()
            result = dict(po_candidates=[], matched_po=None, checks=[], decision_summary=None, recommended_actions=[])
            if decision:
                result.update(unpack(decision[0]))
            return dict(**summary(row), **result, current_stage=row["current_stage"],
                        extracted_invoice=unpack(row["extracted_invoice"]), error=unpack(row["error"]),
                        events=[unpack(e[0]) for e in db.execute(
                            "SELECT data FROM events WHERE workspace=? AND run_id=? ORDER BY seq", (ws, id)
                        )])

    @app.get("/api/runs/{id}/document")
    def get_document(id: str, ws: str = Depends(workspace)):
        with store.tx() as db:
            row = load_run(db, ws, id)
            body = db.execute("SELECT body FROM documents WHERE workspace=? AND sha256=?",
                              (ws, row["sha256"])).fetchone()[0]
            return pdf_response(body, row["filename"], inline=True)

    @app.get("/api/dashboard")
    def dashboard(ws: str = Depends(workspace)):
        with store.tx() as db:
            runs = [summary(r) for r in db.execute(
                RUN_QUERY + " WHERE r.workspace=? ORDER BY r.created_at DESC,r.rowid DESC", (ws,)
            )]
        durations = [r["duration_ms"] for r in runs if r["status"] == "completed" and r["duration_ms"] is not None]
        return dict(total_runs=len(runs), approved_count=sum(r["decision"] == "APPROVED" for r in runs),
                    review_count=sum(r["decision"] == "REVIEW" for r in runs),
                    rejected_count=sum(r["decision"] == "REJECTED" for r in runs),
                    failed_count=sum(r["status"] == "failed" for r in runs),
                    active_count=sum(r["status"] in ("queued", "running") for r in runs),
                    average_duration_ms=round(sum(durations) / len(durations)) if durations else None,
                    recent_runs=runs[:10])

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        if path == "api" or path.startswith("api/"):
            raise Problem("NOT_FOUND", "API resource not found.", False, 404)
        root = settings.frontend.resolve()
        target = (root / path).resolve()
        if target.is_relative_to(root) and target.is_file():
            return FileResponse(target)
        if target.is_relative_to(root) and not Path(path).suffix and (root / "index.html").is_file():
            return FileResponse(root / "index.html")
        raise Problem("NOT_FOUND", "Resource not found.", False, 404)

    return app


app = create_app()
