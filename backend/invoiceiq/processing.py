"""Execution lifecycle and atomic approval."""
import logging
from time import monotonic

from .extraction import Invoice, Problem, inspect
from .rules import Evaluation, identity_fingerprint, normalized
from .seed import money
from .store import dump, elapsed, event, fail, now, purchase_order, unpack

log = logging.getLogger(__name__)


def process(store, provider, workspace, run_id, max_pages, daily_attempts):
    key = (workspace, run_id)
    try:
        with store.tx(write=True) as db:
            row = db.execute("""SELECT r.*, f.body FROM runs r JOIN documents f USING(workspace, sha256)
                                WHERE r.workspace=? AND r.id=? AND r.status='queued'""", key).fetchone()
            if row is None:
                return
            db.execute("UPDATE runs SET status='running' WHERE workspace=? AND id=?", key)
            event(db, *key, "document_extraction", "running", "Inspecting the PDF and selecting an extraction route.")
        started = monotonic()
        document = inspect(row["body"], max_pages)
        with store.tx(write=True) as db:
            event(db, *key, "document_extraction", "completed", "PDF inspection completed.",
                  round((monotonic() - started) * 1000),
                  {"mode": document.mode, "page_count": len(document.pages)})
            cached = db.execute("""SELECT r.extracted_invoice FROM runs r JOIN approvals a
                                   ON r.workspace=a.workspace AND r.id=a.run_id
                                   WHERE r.workspace=? AND r.sha256=? LIMIT 1""",
                                (workspace, row["sha256"])).fetchone()
            event(db, *key, "ai_extraction", "skipped" if cached else "running",
                  "Reusing persisted extraction for identical approved bytes." if cached
                  else "Extracting invoice fields from the document.")
        if cached:
            payload = unpack(cached[0])
            # The persisted evidence includes our verification flag, which is outside the provider schema.
            raw = {**payload, "evidence": [{k: v for k, v in e.items() if k != "verified"}
                                          for e in payload["evidence"]]}
            invoice = Invoice.model_validate(raw)
        else:
            started = monotonic()
            if provider.configured:
                store.reserve_model_attempt(daily_attempts)
            invoice = provider.extract(document)
            payload = invoice.public(document.pages)
        with store.tx(write=True) as db:
            if not cached:
                event(db, *key, "ai_extraction", "completed", "Structured invoice fields received and validated.",
                      round((monotonic() - started) * 1000))
            db.execute("UPDATE runs SET extracted_invoice=? WHERE workspace=? AND id=?", (dump(payload), *key))
            event(db, *key, "field_validation", "running", "Checking mandatory invoice information.")
        evaluation = Evaluation(invoice)
        started = monotonic()
        evaluation.fields()
        if document.mode == "native_text":
            evaluation.source_totals(document.pages)
        with store.tx(write=True) as db:
            event(db, *key, "field_validation", "completed", "Mandatory field checks recorded.",
                  round((monotonic() - started) * 1000))
        decide(store, row, evaluation)
    except Exception as exc:
        problem = exc if isinstance(exc, Problem) else Problem(
            "INTERNAL_ERROR", "Processing could not finish. Resubmit the PDF to retry.", True
        )
        if not isinstance(exc, Problem):
            log.error("Invoice processing error (%s)", type(exc).__name__)
        with store.tx(write=True) as db:
            current = db.execute("SELECT * FROM runs WHERE workspace=? AND id=?", key).fetchone()
            if current and current["status"] in ("running", "queued"):
                fail(db, current, problem)


def decide(store, row, evaluation):
    """The writer lock serializes the latest ledger read, all controls and ledger writes."""
    workspace, run_id = row["workspace"], row["id"]
    key = workspace, run_id
    invoice = evaluation.invoice
    with store.tx(write=True) as db:
        started = monotonic()
        vendors = [unpack(v[0]) for v in db.execute("SELECT data FROM vendors WHERE workspace=?", (workspace,))]
        vendor = evaluation.vendor(vendors)
        event(db, *key, "vendor_matching", "completed", "Vendor master checks recorded.",
              round((monotonic() - started) * 1000))

        started = monotonic()
        ids = db.execute("SELECT id FROM orders WHERE workspace=? ORDER BY id", (workspace,)).fetchall()
        orders = [purchase_order(db, workspace, item[0]) for item in ids]
        po, candidates = evaluation.purchase_order(orders, vendor)
        event(db, *key, "po_matching", "completed", "PO controls and candidate ranking completed.",
              round((monotonic() - started) * 1000), {"candidate_count": len(candidates)})

        started = monotonic()
        invoice_key = normalized(invoice.invoice_number) or None
        vendor_id = vendor["id"] if vendor else None
        fingerprint = dump(identity_fingerprint(invoice)) if vendor_id and invoice_key else None
        exact = db.execute("""SELECT json_extract(r.extracted_invoice, '$.invoice_number') AS invoice_number
                              FROM runs r JOIN approvals a
                              ON a.workspace=r.workspace AND a.run_id=r.id
                              WHERE r.workspace=? AND r.sha256=? LIMIT 1""",
                           (workspace, row["sha256"])).fetchone()
        identity_rows = db.execute("""SELECT d.decision,d.fingerprint,
                                     json_extract(r.extracted_invoice, '$.invoice_number') AS invoice_number
                                     FROM decisions d JOIN runs r ON d.workspace=r.workspace AND d.run_id=r.id
                                     WHERE d.workspace=? AND d.vendor_id=? AND d.invoice_key=?""",
                                  (workspace, vendor_id, invoice_key)).fetchall()
        evaluation.duplicates(exact, identity_rows, fingerprint)
        event(db, *key, "duplicate_check", "completed", "Document hash and supplier invoice identity checked.",
              round((monotonic() - started) * 1000))

        started = monotonic()
        net, allocations = evaluation.reconcile(po if po and invoice.currency == po["currency"] else None)
        event(db, *key, "financial_reconciliation", "completed", "Arithmetic and current PO balances checked.",
              round((monotonic() - started) * 1000))
        outcome = evaluation.outcome()
        po_id = po["id"] if po else None
        messages = {
            "APPROVED": "Eligible for AP processing under the two-way invoice and purchase order policy.",
            "REVIEW": "An AP reviewer must resolve the listed exceptions before processing.",
            "REJECTED": "A confirmed blocking control prevents this invoice from being processed.",
        }
        result = dict(po_candidates=candidates, matched_po=po, checks=evaluation.checks,
                      decision_summary=messages[outcome], recommended_actions=list(dict.fromkeys(
                          c["recommended_action"] for c in evaluation.checks if c["recommended_action"]
                      )))
        event(db, *key, "decision", "completed", messages[outcome], details={"decision": outcome})
        db.execute("INSERT INTO decisions VALUES (?,?,?,?,?,?,?,?,?)",
                   (*key, outcome, po_id, vendor_id, invoice_key, fingerprint, dump(result), now()))
        if outcome == "APPROVED":
            db.execute("INSERT INTO approvals VALUES (?,?,?,?,?,?)",
                       (*key, vendor_id, invoice_key, po_id, money(net)))
            db.executemany("INSERT INTO consumption VALUES (?,?,?,?,?,?)", [
                (*key, po_id, n, format(qty, "f"), money(amount))
                for n, (qty, amount) in allocations.items()
            ])
        event(db, *key, "persistence", "completed", "Run, decision and audit records saved atomically.")
        end = now()
        db.execute("""UPDATE runs SET status='completed', completed_at=?, duration_ms=?
                      WHERE workspace=? AND id=?""", (end, elapsed(row["created_at"], end), *key))
