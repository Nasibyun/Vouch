"""SQLite storage, scoped queries and transactional ledger projections."""
from contextlib import contextmanager
from datetime import UTC, datetime
from decimal import Decimal
import json
from pathlib import Path
import sqlite3
from uuid import uuid4

from .extraction import Problem
from .seed import money, orders, vendors

DDL = """
CREATE TABLE IF NOT EXISTS workspaces (
    id TEXT PRIMARY KEY, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS vendors (
    workspace TEXT REFERENCES workspaces(id), id TEXT, data TEXT NOT NULL,
    PRIMARY KEY (workspace, id)
);
CREATE TABLE IF NOT EXISTS orders (
    workspace TEXT, id TEXT, vendor_id TEXT NOT NULL, data TEXT NOT NULL,
    PRIMARY KEY (workspace, id),
    FOREIGN KEY (workspace, vendor_id) REFERENCES vendors(workspace, id)
);
CREATE TABLE IF NOT EXISTS order_lines (
    workspace TEXT, po_id TEXT, line_no INTEGER, data TEXT NOT NULL,
    PRIMARY KEY (workspace, po_id, line_no),
    FOREIGN KEY (workspace, po_id) REFERENCES orders(workspace, id)
);
CREATE TABLE IF NOT EXISTS documents (
    workspace TEXT REFERENCES workspaces(id), sha256 TEXT, body BLOB NOT NULL,
    created_at TEXT NOT NULL, PRIMARY KEY (workspace, sha256)
);
CREATE TABLE IF NOT EXISTS runs (
    workspace TEXT, id TEXT, sha256 TEXT NOT NULL, filename TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN ('queued','running','completed','failed')),
    current_stage TEXT NOT NULL, created_at TEXT NOT NULL, completed_at TEXT,
    duration_ms INTEGER, extracted_invoice TEXT, error TEXT, idempotency_key TEXT,
    PRIMARY KEY (workspace, id), UNIQUE (workspace, idempotency_key),
    FOREIGN KEY (workspace, sha256) REFERENCES documents(workspace, sha256)
);
CREATE TABLE IF NOT EXISTS events (
    seq INTEGER PRIMARY KEY, workspace TEXT NOT NULL, run_id TEXT NOT NULL,
    data TEXT NOT NULL, FOREIGN KEY (workspace, run_id) REFERENCES runs(workspace, id)
);
CREATE INDEX IF NOT EXISTS events_run ON events(workspace, run_id, seq);
CREATE TABLE IF NOT EXISTS decisions (
    workspace TEXT, run_id TEXT, decision TEXT NOT NULL, po_id TEXT,
    vendor_id TEXT, invoice_key TEXT, fingerprint TEXT, data TEXT NOT NULL,
    created_at TEXT NOT NULL, PRIMARY KEY (workspace, run_id),
    FOREIGN KEY (workspace, run_id) REFERENCES runs(workspace, id),
    FOREIGN KEY (workspace, po_id) REFERENCES orders(workspace, id),
    FOREIGN KEY (workspace, vendor_id) REFERENCES vendors(workspace, id)
);
CREATE INDEX IF NOT EXISTS decisions_identity ON decisions(workspace, vendor_id, invoice_key);
CREATE INDEX IF NOT EXISTS decisions_po ON decisions(workspace, po_id);
CREATE TABLE IF NOT EXISTS approvals (
    workspace TEXT, run_id TEXT, vendor_id TEXT NOT NULL, invoice_key TEXT NOT NULL,
    po_id TEXT NOT NULL, amount TEXT NOT NULL,
    PRIMARY KEY (workspace, run_id), UNIQUE (workspace, vendor_id, invoice_key),
    UNIQUE (workspace, run_id, po_id),
    FOREIGN KEY (workspace, run_id) REFERENCES decisions(workspace, run_id),
    FOREIGN KEY (workspace, po_id) REFERENCES orders(workspace, id),
    FOREIGN KEY (workspace, vendor_id) REFERENCES vendors(workspace, id)
);
CREATE INDEX IF NOT EXISTS approvals_po ON approvals(workspace, po_id);
CREATE TABLE IF NOT EXISTS consumption (
    workspace TEXT, run_id TEXT, po_id TEXT, line_no INTEGER,
    quantity TEXT NOT NULL, amount TEXT NOT NULL,
    PRIMARY KEY(workspace, run_id, line_no),
    FOREIGN KEY (workspace, run_id, po_id) REFERENCES approvals(workspace, run_id, po_id),
    FOREIGN KEY (workspace, po_id, line_no) REFERENCES order_lines(workspace, po_id, line_no)
);
CREATE TABLE IF NOT EXISTS model_usage (day TEXT PRIMARY KEY, attempts INTEGER NOT NULL);
"""

RUN_QUERY = """SELECT r.*, d.decision FROM runs r LEFT JOIN decisions d
               ON d.workspace=r.workspace AND d.run_id=r.id"""


def now():
    return datetime.now(UTC).isoformat(timespec="milliseconds")


def elapsed(start, end):
    return max(0, round((datetime.fromisoformat(end) - datetime.fromisoformat(start)).total_seconds() * 1000))


def dump(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def unpack(value):
    return json.loads(value) if value is not None else None


class Store:
    def __init__(self, path: Path):
        self.path = path

    @contextmanager
    def tx(self, write=False):
        connection = sqlite3.connect(self.path, timeout=10, isolation_level=None)
        connection.row_factory = sqlite3.Row
        try:
            connection.execute("PRAGMA foreign_keys=ON")
            connection.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield connection
            connection.commit()
        except BaseException:
            connection.rollback()
            raise
        finally:
            connection.close()

    def start(self):
        self.path.parent.mkdir(parents=True, exist_ok=True)
        from contextlib import closing
        with closing(sqlite3.connect(self.path)) as connection:
            connection.execute("PRAGMA journal_mode=WAL")
            connection.executescript(DDL)
        with self.tx(write=True) as db:
            for row in db.execute("SELECT * FROM runs WHERE status IN ('queued','running')").fetchall():
                fail(db, row, Problem("PROCESS_INTERRUPTED", "Processing was interrupted. Resubmit the PDF.", True))

    def ensure_workspace(self, workspace, limit):
        with self.tx() as db:
            if db.execute("SELECT 1 FROM workspaces WHERE id=?", (workspace,)).fetchone():
                return
        with self.tx(write=True) as db:
            if db.execute("SELECT 1 FROM workspaces WHERE id=?", (workspace,)).fetchone():
                return
            if db.execute("SELECT COUNT(*) FROM workspaces").fetchone()[0] >= limit:
                raise Problem("WORKSPACE_LIMIT", "The demo workspace limit has been reached.", False, 503)
            db.execute("INSERT INTO workspaces VALUES (?,?)", (workspace, now()))
            db.executemany("INSERT INTO vendors VALUES (?,?,?)",
                           [(workspace, v["id"], dump(v)) for v in vendors()])
            for order in orders():
                lines = order.pop("line_items")
                db.execute("INSERT INTO orders VALUES (?,?,?,?)",
                           (workspace, order["id"], order["vendor_id"], dump(order)))
                db.executemany("INSERT INTO order_lines VALUES (?,?,?,?)",
                               [(workspace, order["id"], i, dump(line)) for i, line in enumerate(lines)])

    def reserve_model_attempt(self, limit):
        with self.tx(write=True) as db:
            day = now()[:10]
            count = db.execute("SELECT attempts FROM model_usage WHERE day=?", (day,)).fetchone()
            if count and count[0] >= limit:
                raise Problem("MODEL_BUDGET_EXHAUSTED", "The demo model budget resets at midnight UTC.", True)
            db.execute("""INSERT INTO model_usage VALUES (?,1)
                          ON CONFLICT(day) DO UPDATE SET attempts=attempts+1""", (day,))


def event(db, workspace, run_id, stage, status, message, duration_ms=None, details=None):
    data = dict(id=str(uuid4()), stage=stage, status=status, message=message,
                timestamp=now(), duration_ms=duration_ms, details=details or {})
    db.execute("INSERT INTO events(workspace, run_id, data) VALUES (?,?,?)",
               (workspace, run_id, dump(data)))
    db.execute("UPDATE runs SET current_stage=? WHERE workspace=? AND id=?", (stage, workspace, run_id))


def fail(db, row, problem):
    end = now()
    event(db, row["workspace"], row["id"], row["current_stage"], "failed", str(problem),
          details={"code": problem.payload["code"]})
    db.execute("""UPDATE runs SET status='failed', error=?, completed_at=?, duration_ms=?
                  WHERE workspace=? AND id=?""",
               (dump(problem.payload), end, elapsed(row["created_at"], end), row["workspace"], row["id"]))


def summary(row):
    result = {key: row[key] for key in ("id", "filename", "status", "decision",
                                       "created_at", "completed_at", "duration_ms")}
    invoice = unpack(row["extracted_invoice"]) or {}
    result.update({key: invoice.get(key) for key in ("invoice_number", "vendor_name", "currency", "grand_total")})
    return result


def purchase_order(db, workspace, po_id, related=False):
    row = db.execute("SELECT data FROM orders WHERE workspace=? AND id=?", (workspace, po_id)).fetchone()
    if row is None:
        return None
    order = unpack(row[0])
    approved = sum((Decimal(row[0]) for row in db.execute(
        "SELECT amount FROM approvals WHERE workspace=? AND po_id=?", (workspace, po_id)
    )), Decimal(0))
    order.update(approved_amount=money(approved), remaining_amount=money(Decimal(order["subtotal"]) - approved))
    consumption = {}
    for row in db.execute("SELECT line_no, quantity, amount FROM consumption WHERE workspace=? AND po_id=?",
                          (workspace, po_id)):
        qty, amount = consumption.get(row[0], (Decimal(0), Decimal(0)))
        consumption[row[0]] = (qty + Decimal(row[1]), amount + Decimal(row[2]))
    lines = []
    for index, data in db.execute("SELECT line_no,data FROM order_lines WHERE workspace=? AND po_id=? ORDER BY line_no",
                                  (workspace, po_id)):
        line = unpack(data)
        used_qty, used_amount = consumption.get(index, (Decimal(0), Decimal(0)))
        line.update(approved_quantity=format(used_qty, "f"),
                    remaining_quantity=format(Decimal(line["quantity"]) - used_qty, "f"),
                    remaining_amount=money(Decimal(line["amount"]) - used_amount))
        lines.append(line)
    order["line_items"] = lines
    order["related_invoices"] = [
        summary(r) for r in db.execute(RUN_QUERY + " WHERE r.workspace=? AND d.po_id=? ORDER BY r.created_at,r.rowid",
                                       (workspace, po_id))
    ] if related else []
    return order
