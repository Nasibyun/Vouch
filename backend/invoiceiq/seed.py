"""Fictional procurement master. Values are net of tax unless labelled otherwise."""
from decimal import Decimal

VENDOR_NAMES = (
    "Juniper Ridge Industrial Supply", "Meridian Bay Packaging", "Cobalt Finch Networks",
    "Asterline Facility Services", "Red Dune Calibration", "Orchard Loom Textiles",
    "Harbor Kite Logistics", "Slate Fern Office Systems", "Copper Vale Trade",
)
CATALOG = (
    ("VLV-40", "Stainless isolation valve DN40", "1000.00"),
    ("PK-24", "Double wall carton pack", "250.00"),
    ("NET-R", "Branch router installation", "8000.00"),
    ("FAC-B", "Quarterly cooling maintenance bundle", "12500.00"),
    ("CAL-P", "Pressure gauge calibration", "1500.00"),
    ("TXT-C", "Cotton canvas roll", "4000.00"),
    ("LOG-P", "Regional pallet delivery", "2200.00"),
    ("OFF-S", "Network scanner", "12000.00"),
    ("TRD-K", "Hydraulic seal kit", "750.00"),
)


def money(value):
    return format(value, ".2f")


def vendors():
    for index, name in enumerate(VENDOR_NAMES):
        yield {
            "id": f"vendor-{index + 1:02}", "identifier": f"SUP-{index + 1:03}",
            "name": name, "status": "BLOCKED" if index == 8 else "ACTIVE",
        }


def orders():
    for index, vendor in enumerate(vendors()):
        sku, description, price = CATALOG[index]
        for revision in range(2):
            number = f"PO-{1040 + 2 * index + revision}"
            quantity = 100 if index == 0 and revision == 0 else 50
            lines = [dict(sku=sku, description=description, quantity=str(quantity),
                          unit_price=price, amount=money(Decimal(price) * quantity))]
            if index == 2 and revision == 0:
                lines.append(dict(sku="NET-M", description="Wall mounting bracket",
                                  quantity="50", unit_price="200.00", amount="10000.00"))
            subtotal = sum(Decimal(line["amount"]) for line in lines)
            tax = (subtotal * Decimal(".18")).quantize(Decimal(".01"))
            yield dict(id=number.lower(), po_number=number, vendor_id=vendor["id"],
                       vendor_name=vendor["name"], currency="INR",
                       status="CLOSED" if (index, revision) == (7, 1) else "OPEN",
                       subtotal=money(subtotal), tax=money(tax), total=money(subtotal + tax),
                       line_items=lines)
