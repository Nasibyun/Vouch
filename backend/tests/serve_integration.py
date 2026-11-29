"""Local browser harness. It uses controlled interpretation and the production API and ledger."""
from pathlib import Path
import sys

import uvicorn

from invoiceiq.main import Settings, create_app
from test_invoiceiq import TRUTH, TestProvider, document, fields

if __name__ == "__main__":
    provider = TestProvider()
    provider.responses = {document(name): fields(name) for name in TRUTH}
    app = create_app(Settings(db_path=Path(sys.argv[1]).resolve()), provider)
    uvicorn.run(app, host="127.0.0.1", port=8001, access_log=False)
