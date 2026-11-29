"""Independent invoice layout for integration and optional live acceptance tests."""
from decimal import Decimal
from io import BytesIO

from reportlab.lib.pagesizes import letter
from reportlab.pdfgen import canvas

from invoiceiq.extraction import Invoice


def unseen(number, quantity="7", *, gross=None, vendor="Juniper Ridge Industrial Supply", layout="right"):
    qty = Decimal(quantity)
    net = qty * 1000
    tax = net * Decimal(".18")
    total = net + tax if gross is None else Decimal(gross)
    values = {
        "invoice_number": number, "invoice_date": "2026-09-05", "vendor_name": vendor,
        "vendor_identifier": "SUP-001", "po_number": "PO-1040", "currency": "INR",
        "subtotal": f"{net:.2f}", "tax": f"{tax:.2f}", "grand_total": f"{total:.2f}",
        "tax_basis": "exclusive",
        "line_items": [{"sku": "VLV-40", "description": "Stainless isolation valve DN40", "quantity": quantity,
                        "unit_price": "1000.00", "amount": f"{net:.2f}"}],
    }
    stream = BytesIO()
    output = canvas.Canvas(stream, pagesize=letter, invariant=1)
    header_x = 54 if layout == "left" else 286
    output.setFont("Helvetica-Bold", 18)
    output.drawString(header_x, 735, "Supplier invoice")
    output.setFont("Helvetica", 11)
    output.drawString(header_x, 708, vendor)
    output.drawString(54, 658, f"Invoice no. {number} / Date 2026-09-05")
    output.drawString(54, 630, "Supplier ID SUP-001 / Purchase order PO-1040")
    output.drawString(54, 600, "Bill to Nimbus Foundry Operations / All amounts in INR")
    output.drawString(54, 550, "SKU and item                             Qty        Net price        Net line total")
    output.drawString(54, 527, f"VLV-40 Stainless isolation valve DN40      {quantity}        1000.00        {net:.2f}")
    output.drawString(294, 451, f"Subtotal: INR {net:,.2f}")
    output.drawString(294, 420, f"Tax: INR {tax:,.2f}")
    output.drawString(294, 389, f"Amount payable: INR {total:,.2f}")
    output.drawString(54, 102, "Synthetic integration invoice - accounts receivable copy")
    output.save()
    return stream.getvalue(), Invoice.model_validate(values)
