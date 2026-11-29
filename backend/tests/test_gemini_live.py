"""Opt-in network test using only the project's synthetic documents."""
from decimal import Decimal
import os

from fastapi.testclient import TestClient
import pytest

from invoiceiq.main import create_app
from test_invoiceiq import TRUTH, headers, run, settings, submit, wait
from unseen import unseen


@pytest.mark.live
def test_live_gemini_candidate_demo(settings):
    if os.getenv("INVOICEIQ_RUN_LIVE") != "1":
        pytest.skip("Set INVOICEIQ_RUN_LIVE=1 to make billable calls.")
    with TestClient(create_app(settings)) as client:
        assert client.get("/api/health").json()["provider_configured"], "Set GEMINI_API_KEY and GEMINI_MODEL"
        ws = headers()
        sequence = ("branch-network", "duplicate-original", "duplicate-restyled", "partial-25000",
                    "partial-35000", "partial-next-35000", "partial-overrun",
                    "ambiguous-cartons", "scan-total-error")
        for ident in sequence:
            result = run(client, ws, ident)
            print(ident, result["status"], result["decision"], result["duration_ms"], "ms")
            assert result["status"] == "completed", result["error"]
            truth = TRUTH[ident]
            assert result["decision"] == truth["decision"], result["checks"]
            actual = result["extracted_invoice"]
            for field in ("invoice_number", "invoice_date", "vendor_name", "vendor_identifier", "currency", "po_number"):
                assert actual[field] == truth["fields"][field], field
            for field in ("subtotal", "tax", "grand_total"):
                assert Decimal(actual[field]) == Decimal(truth["fields"][field]), field
            assert len(actual["line_items"]) == len(truth["fields"]["line_items"])
            for got, want in zip(actual["line_items"], truth["fields"]["line_items"], strict=True):
                assert got["sku"] == want["sku"]
                for field in ("quantity", "unit_price", "amount"):
                    assert Decimal(got[field]) == Decimal(want[field]), field
            if ident == "scan-total-error":
                assert any(check["code"] == "GRAND_TOTAL_MISMATCH" and check["status"] == "fail"
                           for check in result["checks"])
                assert not any(e["verified"] for e in actual["evidence"])

        independent_workspace = headers()
        for number, gross, decision in (
            ("OUTSIDE-LIVE-171", None, "APPROVED"),
            ("OUTSIDE-LIVE-172", "8290.00", "REVIEW"),
        ):
            pdf, expected = unseen(number, gross=gross)
            response = submit(client, independent_workspace, pdf, number + ".pdf")
            assert response.status_code == 202
            result = wait(client, independent_workspace, response.json()["id"])
            print(number, result["status"], result["decision"], result["duration_ms"], "ms")
            assert result["status"] == "completed", result["error"]
            assert result["decision"] == decision, result["checks"]
            assert Decimal(result["extracted_invoice"]["grand_total"]) == expected.grand_total
