"""Start the unconfigured production app and verify it over a real HTTP socket."""
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from uuid import uuid4

import httpx


def smoke():
    root = Path(__file__).resolve().parent
    with TemporaryDirectory(dir=root, prefix="tmp-smoke-") as temp:
        environment = os.environ | {
            "INVOICEIQ_DB_PATH": str(Path(temp) / "invoice.sqlite3"),
            "GEMINI_API_KEY": "", "GEMINI_MODEL": "",
        }
        child = subprocess.Popen(
            [sys.executable, "-B", "-m", "uvicorn", "invoiceiq.main:app", "--host", "127.0.0.1",
             "--port", "8000", "--workers", "1", "--no-access-log"],
            cwd=root, env=environment,
        )
        try:
            with httpx.Client(base_url="http://127.0.0.1:8000", trust_env=False) as client:
                deadline = monotonic() + 15
                while True:
                    if child.poll() is not None:
                        raise RuntimeError("Uvicorn exited during startup.")
                    try:
                        health = client.get("/api/health")
                        break
                    except httpx.ConnectError:
                        if monotonic() >= deadline:
                            raise
                        sleep(.10)
                ws = {"X-Workspace-ID": str(uuid4())}
                assert health.json() == {"status": "ok", "provider_configured": False}
                assert len(client.get("/api/vendors", headers=ws).json()["items"]) == 9
                assert len(client.get("/api/purchase-orders", headers=ws).json()["items"]) == 18
                assert len(client.get("/api/fixtures").json()["items"]) == 20
                pdf = client.get("/api/fixtures/scan-total-error/download").content
                accepted = client.post("/api/runs", headers=ws, files={"file": ("scan-total-error.pdf", pdf)})
                assert accepted.status_code == 202, accepted.text
                run_path = "/api/runs/" + accepted.json()["id"]
                deadline = monotonic() + 10
                while True:
                    detail = client.get(run_path, headers=ws).json()
                    if detail["status"] == "failed":
                        break
                    assert monotonic() < deadline, detail
                    sleep(.10)
                assert detail["error"]["code"] == "PROVIDER_NOT_CONFIGURED"
                assert detail["decision"] is None
                assert client.get(run_path + "/document", headers=ws).content == pdf
                assert client.get("/api/dashboard", headers=ws).json()["failed_count"] == 1
                print("HTTP smoke passed: health, workspace data, fixture download, upload, failure, audit and readback.")
        finally:
            child.terminate()
            child.wait(timeout=10)


if __name__ == "__main__":
    smoke()
