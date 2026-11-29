"""Local launch and graceful shutdown. The stop command signals only our own server."""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
from threading import Event, Thread
from time import monotonic, sleep, time
from urllib.request import ProxyHandler, build_opener
from uuid import uuid4
import webbrowser

ROOT = Path(__file__).resolve().parents[1]
BACKEND = ROOT / "backend"
STATE = ROOT / ".invoiceiq"
ACTIVE = STATE / "server.json"
STOP = STATE / "stop.txt"
LOG = STATE / "server.log"
PORT = 8000
URL = f"http://127.0.0.1:{PORT}"


def ownership():
    try:
        return json.loads(ACTIVE.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}


def wait_until(condition, seconds):
    deadline = monotonic() + seconds
    while monotonic() < deadline:
        if condition():
            return True
        sleep(.2)
    return False


def port_open():
    try:
        with socket.create_connection(("127.0.0.1", PORT), timeout=.5):
            return True
    except OSError:
        return False


def health():
    try:
        with build_opener(ProxyHandler({})).open(URL + "/api/health", timeout=1.0) as response:
            result = json.load(response)
        return result if isinstance(result, dict) and result.get("status") == "ok" and "provider_configured" in result else None
    except (OSError, ValueError):
        return None


def start():
    if not (ROOT / "frontend" / "dist" / "index.html").is_file():
        print("Frontend build missing. Run setup.bat first.")
        return 1
    if port_open():
        if ownership().get("token") and health():
            print(f"InvoiceIQ is already running at {URL}.")
            webbrowser.open(URL)
            return 0
        print(f"Port {PORT} is in use. Close the other application yourself, then retry.")
        return 1
    STATE.mkdir(exist_ok=True)
    if ACTIVE.exists() and time() - ACTIVE.stat().st_mtime > 90:
        ACTIVE.unlink()
    token = uuid4().hex
    try:
        with ACTIVE.open("x", encoding="utf-8") as state:
            json.dump({"token": token}, state)
    except FileExistsError:
        print("An InvoiceIQ launch is already pending. Wait a moment and run doctor.bat.")
        return 1

    try:
        with LOG.open("w", encoding="utf-8") as log:
            child = subprocess.Popen(
                [sys.executable, "-B", str(Path(__file__).resolve()), "serve", token],
                cwd=BACKEND, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL,
                env=os.environ | {"PYTHONUNBUFFERED": "1"},
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
    except OSError:
        ACTIVE.unlink(missing_ok=True)
        print(f"Could not start InvoiceIQ. See {LOG}.")
        return 1
    ready = wait_until(lambda: child.poll() is not None or health(), 30)
    if not ready or child.poll() is not None:
        print(f"InvoiceIQ did not become ready. See {LOG}.")
        return 1
    print(f"InvoiceIQ is running at {URL}.")
    webbrowser.open(URL)
    return 0


def serve(token):
    if ownership().get("token") != token:
        return 1
    watcher_done = Event()
    try:
        import uvicorn

        if str(BACKEND) not in sys.path:
            sys.path.insert(0, str(BACKEND))
        server = uvicorn.Server(uvicorn.Config(
            "invoiceiq.main:app", host="127.0.0.1", port=PORT, workers=1, access_log=False,
            timeout_graceful_shutdown=45,
        ))

        def watch():
            while not watcher_done.wait(.25):
                try:
                    if STOP.read_text(encoding="utf-8") == token:
                        server.should_exit = True
                        return
                except OSError:
                    pass

        Thread(target=watch, daemon=True, name="shutdown-signal").start()
        server.run()
        return 0
    finally:
        watcher_done.set()
        if ownership().get("token") == token:
            STOP.unlink(missing_ok=True)
            ACTIVE.unlink(missing_ok=True)


def stop():
    token = ownership().get("token")
    if not token:
        print("No InvoiceIQ instance started by start.bat was found.")
        return 0
    STOP.write_text(token, encoding="utf-8")
    print("Stopping InvoiceIQ after active work finishes...")
    if wait_until(lambda: ownership().get("token") != token, 45):
        print("InvoiceIQ stopped.")
        return 0
    print(f"InvoiceIQ is still stopping or its launcher state is stale. See {LOG}.")
    return 1


def doctor(live):
    print(f"Python {sys.version.split()[0]}")
    found_node = shutil.which("node")
    found_build = (ROOT / "frontend" / "dist" / "index.html").is_file()
    print("Node.js found on PATH." if found_node else "Node.js is missing from PATH.")
    print("Frontend build found." if found_build
          else "Frontend build missing. Run setup.bat.")
    try:
        from dotenv import load_dotenv
        from google import genai
        from google.genai import types
        import fastapi  # noqa: F401
    except ImportError:
        print("Python dependencies are missing. Run setup.bat.")
        return 1
    load_dotenv(BACKEND / ".env")
    key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "").strip()
    print(f"GEMINI_API_KEY: {'set' if key else 'missing'}")
    print(f"GEMINI_MODEL: {'set' if model else 'missing'}")
    status = health()
    if status:
        print(f"HTTP health OK at {URL}. Provider settings present: {status['provider_configured']}.")
    elif port_open():
        print(f"Port {PORT} is open, but the InvoiceIQ health endpoint did not respond.")
        return 1
    else:
        print("Local server is stopped. Run start.bat to check HTTP connectivity.")
    if live and key and model:
        try:
            with genai.Client(api_key=key, vertexai=False, http_options=types.HttpOptions(
                timeout=10000, retry_options=types.HttpRetryOptions(attempts=1),
            )) as client:
                client.models.get(model=model)
            print("Gemini model metadata lookup succeeded. Use the live test to verify extraction.")
        except Exception as exc:
            print(f"Gemini metadata lookup failed ({type(exc).__name__}). Check the key, model, project and network.")
            return 1
    return 0 if key and model and found_build else 1


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("start", "stop", "doctor", "serve"))
    parser.add_argument("argument", nargs="?")
    args = parser.parse_args()
    if args.action == "serve":
        sys.exit(serve(args.argument))
    if args.action == "doctor":
        sys.exit(doctor(args.argument == "live"))
    sys.exit(start() if args.action == "start" else stop())
