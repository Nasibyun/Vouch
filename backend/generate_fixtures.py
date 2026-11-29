"""Generate the fictional invoice PDFs and the public demo manifest."""
from decimal import Decimal
from io import BytesIO
import json
from pathlib import Path

import pymupdf
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

from invoiceiq.seed import money, orders, vendors

ROOT = Path(__file__).resolve().parent / "fixtures"
PO = {p["po_number"]: p for p in orders()}
VENDORS = {v["id"]: v for v in vendors()}
# Expected outcomes are scenario labels established before executing the application.
CASES = [
    ("branch-network", "Branch network deployment", "happy_path", 1, "PO-1044", (2, 8), "APPROVED", {}),
    ("duplicate-original", "Valve shipment original", "duplicate", 1, "PO-1041", (12,), "APPROVED", {"number": "JR-2026-071"}),
    ("duplicate-restyled", "Same invoice, restyled", "duplicate", 2, "PO-1041", (12,), "REJECTED", {"number": "JR-2026-071"}),
    ("partial-25000", "First valve delivery", "partial", 1, "PO-1040", (25,), "APPROVED", {}),
    ("partial-35000", "Second valve delivery", "partial", 2, "PO-1040", (35,), "APPROVED", {}),
    ("partial-next-35000", "Third valve delivery", "partial", 3, "PO-1040", (35,), "APPROVED", {}),
    ("partial-overrun", "Final delivery exceeds balance", "partial", 4, "PO-1040", (10,), "REVIEW", {}),
    ("ambiguous-cartons", "Cartons with no PO reference", "ambiguous_po", 1, "PO-1042", (20,), "REVIEW", {"no_po": True}),
    ("scan-total-error", "Scanned calibration with incorrect gross", "scanned_discrepancy", 1, "PO-1048", (6,), "REVIEW", {"scan": True, "offset": "570"}),
    ("cooling-bundle", "Cooling maintenance bundle", "additional", 1, "PO-1046", (2,), "APPROVED", {}),
    ("canvas-folded-tax", "Canvas with net amounts and inclusive tax", "additional", 2, "PO-1050", (4,), "APPROVED", {"inclusive": True}),
    ("pallet-delivery", "Regional pallet delivery", "additional", 3, "PO-1052", (9,), "APPROVED", {}),
    ("scan-clean", "Scanned office equipment invoice", "additional", 4, "PO-1054", (3,), "APPROVED", {"scan": True}),
    ("blocked-seals", "Hydraulic kits from blocked supplier", "additional", 5, "PO-1056", (6,), "REJECTED", {}),
    ("closed-order", "Equipment against closed PO", "additional", 6, "PO-1055", (2,), "REVIEW", {}),
    ("missing-number", "Invoice number omitted", "additional", 7, "PO-1051", (4,), "REVIEW", {"no_number": True}),
    ("wrong-currency", "Carton invoice presented in USD", "additional", 8, "PO-1043", (4,), "REVIEW", {"currency": "USD"}),
    ("unapproved-vendor", "Unrecognized supplier", "additional", 9, "PO-1049", (4,), "REVIEW", {"unknown": True}),
    ("identity-conflict", "Same invoice number with changed amounts", "additional", 10, "PO-1041", (11,), "REVIEW", {"number": "JR-2026-071", "after": ["duplicate-original"]}),
    ("priced-above-po", "Calibration above the agreed unit price", "additional", 11, "PO-1049", (5,), "REVIEW", {"price_delta": "100"}),
]


def render(data, layout, title):
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer, pagesize=A4, invariant=1, pageCompression=1)
    pdf.setTitle(title)
    width, height = A4
    palette = ("#113B42", "#26385C", "#64392B", "#2E493D")
    accent = colors.HexColor(palette[layout])

    def line(text, x, y, size=10, bold=False):
        pdf.setFont("Helvetica-Bold" if bold else "Helvetica", size)
        pdf.drawString(x, y, text)

    pdf.setFillColor(accent)
    if layout == 0:
        pdf.rect(0, height - 127, width, 127, fill=1, stroke=0)
        pdf.setFillColor(colors.white)
        line(data["vendor_name"], 46, height - 58, 20, True)
        line("TAX INVOICE", 46, height - 85, 12, True)
    elif layout == 1:
        pdf.rect(39, height - 127, 5, 85, fill=1, stroke=0)
        line("INVOICE", 56, height - 66, 30, True)
        line(data["vendor_name"], 56, height - 99, 15)
    elif layout == 2:
        line("Supplier billing statement", 349, height - 56, 15, True)
        line(data["vendor_name"], 46, height - 100, 22, True)
        pdf.line(46, height - 125, width - 46, height - 125)
    else:
        line(data["vendor_name"], 46, height - 60, 22, True)
        line("ACCOUNTS RECEIVABLE / INVOICE", 46, height - 99, 12, True)
        pdf.rect(46, height - 122, width - 92, 2, fill=1, stroke=0)

    pdf.setFillColor(colors.HexColor("#18242D"))
    for label, value, x, y in (
        ("Invoice number", data["invoice_number"], 46 if layout % 2 == 0 else 335, 678),
        ("Invoice date", data["invoice_date"], 46 if layout % 2 == 0 else 335, 655),
        ("PO reference", data["po_number"], 46 if layout % 2 == 0 else 335, 632),
        ("Supplier ID", data["vendor_identifier"], 335 if layout % 2 == 0 else 46, 678),
        ("Currency", data["currency"], 335 if layout % 2 == 0 else 46, 655),
        ("Bill to", "Nimbus Foundry Operations", 335 if layout % 2 == 0 else 46, 632),
    ):
        if value is not None:
            line(f"{label}: {value}", x, y)
    pdf.setFillColor(accent)
    pdf.rect(46, 569, width - 92, 28, fill=1, stroke=0)
    pdf.setFillColor(colors.white)
    columns = (54, 116, 345, 395, 477)
    for label, x in zip(("Item", "Description", "Qty", "Net unit", "Net amount"), columns):
        line(label, x, 579, 10, True)
    pdf.setFillColor(colors.HexColor("#18242D"))
    for index, item in enumerate(data["line_items"]):
        y = 548 - 26 * index
        for key, x in zip(("sku", "description", "quantity", "unit_price", "amount"), columns):
            line(str(item[key]), x, y)
        pdf.setStrokeColor(colors.HexColor("#D4DCE0"))
        pdf.line(46, y - 8, width - 46, y - 8)
    y = 449
    totals = [("Net subtotal", data["subtotal"]), ("GST / tax", data["tax"]), ("Grand total", data["grand_total"])]
    for label, value in totals:
        line(label, 333, y, 11, label == "Grand total")
        pdf.drawRightString(544, y, f"{data['currency']} {value}")
        y -= 27
    if data["tax_basis"] == "inclusive_net_shown":
        line("Grand total includes tax. The item table and subtotal show values before tax.", 46, 352)
    line("Payment terms: 30 days from invoice date.", 46, 172)
    line("Synthetic business document for the InvoiceIQ demonstration.", 46, 69, 9)
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def scan(pdf):
    with pymupdf.open(stream=pdf, filetype="pdf") as source, pymupdf.open() as output:
        for page in source:
            image = page.get_pixmap(matrix=pymupdf.Matrix(1.8, 1.8), colorspace=pymupdf.csGRAY)
            scanned = output.new_page(width=page.rect.width, height=page.rect.height)
            scanned.insert_image(scanned.rect, stream=image.tobytes("jpeg", jpg_quality=86))
        return output.tobytes(garbage=4, deflate=True, no_new_id=True)


def generate():
    ROOT.mkdir(exist_ok=True)
    manifest, truth = [], {}
    for index, (ident, title, scenario, sequence, po_number, quantities, outcome, options) in enumerate(CASES):
        po = PO[po_number]
        vendor = VENDORS[po["vendor_id"]]
        lines = []
        for item, quantity in zip(po["line_items"], quantities, strict=True):
            price = Decimal(item["unit_price"]) + Decimal(options.get("price_delta", "0"))
            lines.append(dict(sku=item["sku"], description=item["description"], quantity=str(quantity),
                              unit_price=money(price), amount=money(quantity * price)))
        net = sum(Decimal(item["amount"]) for item in lines)
        tax = (net * Decimal(".18")).quantize(Decimal(".01"))
        data = dict(invoice_number=None if options.get("no_number") else options.get("number", f"AP-26-{500+index}"),
                    invoice_date="2026-07-14", vendor_name="Windlass Grove Inspection" if options.get("unknown") else vendor["name"],
                    vendor_identifier="SUP-999" if options.get("unknown") else vendor["identifier"],
                    po_number=None if options.get("no_po") else po_number, currency=options.get("currency", "INR"),
                    subtotal=money(net), tax=money(tax), grand_total=money(net + tax + Decimal(options.get("offset", "0"))),
                    tax_basis="inclusive_net_shown" if options.get("inclusive") else "exclusive", line_items=lines)
        filename = ident + ".pdf"
        pdf = render(data, index % 4, title)
        (ROOT / filename).write_bytes(scan(pdf) if options.get("scan") else pdf)
        description = {
            "happy_path": "Two matched installation lines and separately stated tax.",
            "duplicate": "The same supplier invoice number, date and financial terms appear in two different layouts.",
            "partial": f"{money(net)} INR before tax. Upload in sequence against the INR 100,000.00 purchase order.",
            "ambiguous_po": "The vendor has two open carton orders that both fit.",
            "scanned_discrepancy": "Image-only PDF. Printed gross exceeds net plus tax by INR 570.00.",
        }.get(scenario, title + ".")
        manifest.append(dict(id=ident, filename=filename, title=title, description=description, scenario=scenario,
                             sequence=sequence, download_url=f"/api/fixtures/{ident}/download", expected_decision=outcome,
                             prerequisites=options.get("after", [])))
        truth[ident] = {"decision": outcome, "fields": data}
    (ROOT / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    (ROOT / "expected.json").write_text(json.dumps(truth, indent=2) + "\n", encoding="utf-8")


if __name__ == "__main__":
    generate()
