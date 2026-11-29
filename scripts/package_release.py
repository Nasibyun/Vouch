"""Build the handover ZIP from an explicit source allowlist."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "release" / "InvoiceIQ_Handover.zip"
CANDIDATE_GUIDE = "ASA Case Study \u2014 Candidate Guide.pdf"
ROOT_FILES = (
    ".gitignore", ".dockerignore", "Dockerfile", "README.md", "START_HERE.md", "DEPLOYMENT.md",
    "PROJECT_EXPLAINED.md", "INTERVIEW_QA.md", "DEMO_SCRIPT.md", "INTEGRATION_REPORT.md",
    "setup.bat", "start.bat", "stop.bat", "doctor.bat", CANDIDATE_GUIDE,
)
BACKEND_FILES = (
    ".gitignore", ".dockerignore", ".env.example", "Dockerfile", "requirements.txt",
    "pytest.ini", "smoke.py", "generate_fixtures.py", "README.md", "ARCHITECTURE.md",
    "API_CONTRACT.md", "ASSUMPTIONS.md", "BUSINESS_RULES.md", "DEMO_SCENARIOS.md", "TEST_REPORT.md",
)
FRONTEND_FILES = (
    ".gitignore", "package.json", "package-lock.json", "vite.config.ts", "vitest.config.ts",
    "playwright.config.ts", "tsconfig.json", "tsconfig.app.json", "tsconfig.node.json", "index.html",
    "README.md", "INTEGRATION.md", "DESIGN_NOTES.md", "DEMO_SCRIPT.md", "TEST_REPORT.md",
)
SOURCE_TREES = {
    "backend/invoiceiq": {".py"},
    "backend/tests": {".py"},
    "backend/fixtures": {".pdf", ".json"},
    "frontend/src": {".ts", ".tsx", ".css"},
    "frontend/e2e": {".ts"},
    "frontend/public": {".svg"},
    "scripts": {".py"},
}


def source_files():
    sources = [ROOT / name for name in ROOT_FILES]
    sources.extend(ROOT / "backend" / name for name in BACKEND_FILES)
    sources.extend(ROOT / "frontend" / name for name in FRONTEND_FILES)
    for folder, allowed in SOURCE_TREES.items():
        origin = ROOT / folder
        sources.extend(p for p in origin.rglob("*")
                       if p.is_file() and not p.is_symlink() and p.suffix in allowed
                       and all(not part.startswith(".") for part in p.relative_to(origin).parts))
    return sorted(sources)


if __name__ == "__main__":
    OUTPUT.parent.mkdir(exist_ok=True)
    files = source_files()
    with ZipFile(OUTPUT, "w", compression=ZIP_DEFLATED, compresslevel=9) as archive:
        for path in files:
            archive.write(path, "InvoiceIQ/" + path.relative_to(ROOT).as_posix())
    with ZipFile(OUTPUT) as archive:
        assert archive.testzip() is None
        assert len(archive.namelist()) == len(files)
        assert sum(name.startswith("InvoiceIQ/backend/fixtures/") and name.endswith(".pdf")
                   for name in archive.namelist()) == 20
        print(f"{OUTPUT} | {len(files)} source files | {OUTPUT.stat().st_size:,} bytes")
