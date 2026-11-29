"""Deterministic AP policy. Inputs are validated invoice data and current master records."""
from collections import defaultdict
from decimal import Decimal, ROUND_HALF_UP
import re
import unicodedata

from rapidfuzz.fuzz import ratio

from .seed import money

CENT = Decimal(".01")
D = Decimal
CRITICAL = {"invoice_number", "invoice_date", "vendor_name", "vendor_identifier",
            "currency", "subtotal", "tax", "grand_total", "po_number",
            "line_items", "tax_basis"}

LABELLED_TOTALS = {
    "subtotal": r"(?:net subtotal|sub[ -]?total)",
    "grand_total": r"(?:grand total|invoice total|total (?:amount )?due|amount payable)",
}

def normalized(value):
    return "".join(c for c in unicodedata.normalize("NFKC", value or "").casefold() if c.isalnum())


def rounded(value):
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


class Evaluation:
    def __init__(self, invoice):
        self.invoice = invoice
        self.checks = []

    def check(self, ok, code, label, message, action, *, expected=None, actual=None, blocking=False):
        self.checks.append(dict(
            code=code, label=label, status="pass" if ok else "fail",
            severity="info" if ok else "blocking" if blocking else "review",
            expected=None if expected is None else str(expected),
            actual=None if actual is None else str(actual),
            message=f"{label} check passed." if ok else message,
            recommended_action=None if ok else action,
        ))

    def fields(self):
        i = self.invoice
        fields = ("invoice_number", "invoice_date", "vendor_name", "currency",
                  "subtotal", "tax", "grand_total")
        for field in fields:
            value = getattr(i, field)
            if field == "vendor_name" and not value and i.vendor_identifier:
                continue
            self.check(value is not None and (not isinstance(value, str) or bool(normalized(value))),
                       "MANDATORY_FIELD", field.replace("_", " ").capitalize(),
                       f"The source does not establish {field.replace('_', ' ')}.",
                       "Obtain a complete invoice or verify the source.", actual=value)
        flagged = [
            name for name in i.missing_fields + i.uncertain_fields
            if re.split(r"[.\[]", name.casefold())[0] in CRITICAL
            and not (name == "vendor_name" and not i.vendor_name and i.vendor_identifier)
        ]
        self.check(not flagged, "EXTRACTION_UNCERTAIN", "Field reliability",
                   "The extraction reports missing or uncertain financial fields.",
                   "Verify the listed fields against the invoice.", actual=", ".join(dict.fromkeys(flagged)) or None)
        self.check(bool(i.line_items), "LINES_REQUIRED", "Invoice line items",
                   "No itemized or bundled priced rows were established.", "Obtain the priced line breakdown.")
        self.check(i.tax_basis != "inclusive_unclear", "TAX_BASIS_UNCLEAR", "Net tax basis",
                   "Net line values or tax cannot be established for gross pricing.",
                   "Request a net and tax breakdown.")
        self.check(all(value is None or (value >= 0 and value == rounded(value))
                       for value in (i.subtotal, i.tax, i.grand_total)),
                   "UNSUPPORTED_MONEY", "Money format", "Negative totals or sub-cent invoice totals require review.",
                   "Confirm the currency amounts and use the credit note workflow if applicable.")

    def vendor(self, vendors):
        i = self.invoice
        key = normalized(i.vendor_name)
        names = [v for v in vendors if key and normalized(v["name"]) == key]
        identifier = normalized(i.vendor_identifier)
        ids = [v for v in vendors if identifier and normalized(v["identifier"]) == identifier]
        options = ids if i.vendor_identifier else names
        vendor = options[0] if len(options) == 1 else None
        conflict = bool(vendor and key and normalized(vendor["name"]) != key)
        if not vendor or conflict:
            close = sorted(vendors, key=lambda v: -ratio(key, normalized(v["name"])))
            suggestions = [v["name"] for v in close[:3] if ratio(key, normalized(v["name"])) >= 65]
            self.check(False, "VENDOR_UNVERIFIED", "Vendor identity",
                       "Vendor identity is unknown or conflicts with the supplier identifier."
                       + (" Suggestions: " + ", ".join(suggestions) + "." if suggestions else ""),
                       "Verify the supplier against the approved vendor master.")
            return None
        self.check(True, "VENDOR_VERIFIED", "Vendor identity", "", "", actual=vendor["name"])
        status = vendor["status"]
        self.check(status == "ACTIVE", "VENDOR_BLOCKED" if status == "BLOCKED" else "VENDOR_INACTIVE",
                   "Vendor status", f"Vendor is {status.lower()}.", "Contact supplier governance.",
                   expected="ACTIVE", actual=status, blocking=status == "BLOCKED")
        return vendor

    def source_totals(self, pages):
        """Corroborate explicitly labelled native totals when the layout allows it."""
        for field, labels in LABELLED_TOTALS.items():
            value = getattr(self.invoice, field)
            if value is None:
                continue
            pattern = re.compile(
                rf"^\s*{labels}[\s:\t]*[\s:]*"
                r"(?:[A-Z]{3}\s*|[₹$€£]\s*)?(-?\d[\d,]*(?:\.\d+)?)\s*$", re.I,
            )
            values = {
                D(match[1].replace(",", ""))
                for page in pages for line in page.splitlines() if (match := pattern.fullmatch(line))
            }
            if values:
                self.check(values == {value}, "SOURCE_TOTAL_CONFLICT",
                           f"Printed {field.replace('_', ' ')}",
                           "The interpreted amount does not agree with the clearly labelled native PDF text.",
                           "Compare the printed amounts with the extraction before processing.",
                           expected=", ".join(money(v) for v in sorted(values)), actual=money(value))

    def purchase_order(self, orders, vendor):
        i = self.invoice
        if not i.po_number:
            ranked = self.rank(orders, vendor)
            plausible = [candidate for candidate in ranked if candidate["score"] >= .80]
            ambiguous = len(plausible) >= 2
            self.check(False, "PO_AMBIGUOUS" if ambiguous else "PO_REFERENCE_MISSING",
                       "Explicit PO reference",
                       "Multiple open orders fit this invoice." if ambiguous else "The invoice has no explicit PO reference.",
                       "Confirm the PO with procurement and obtain an invoice with the correct reference.")
            return None, ranked
        key = normalized(i.po_number)
        matches = [order for order in orders if key and normalized(order["po_number"]) == key]
        po = matches[0] if len(matches) == 1 else None
        self.check(po is not None, "PO_NOT_FOUND", "Purchase order reference",
                   "The purchase order does not exist or the reference is ambiguous.",
                   "Confirm the PO number with procurement.", actual=i.po_number)
        if po:
            self.check(bool(vendor and vendor["id"] == po["vendor_id"]), "PO_VENDOR_MISMATCH", "PO vendor",
                       "The PO belongs to a different or unverified vendor.", "Resolve the supplier and PO reference.",
                       expected=po["vendor_name"], actual=vendor["name"] if vendor else None)
            self.check(po["status"] == "OPEN", "PO_NOT_OPEN", "PO status",
                       "The purchase order is closed.", "Confirm the PO status with procurement.",
                       expected="OPEN", actual=po["status"])
            self.check(po["currency"] == i.currency, "CURRENCY_MISMATCH", "PO currency",
                       "The invoice and purchase order currencies differ.", "Request a corrected invoice in the PO currency.",
                       expected=po["currency"], actual=i.currency)
            self.check(i.currency in {"INR", "USD", "EUR", "GBP"}, "CURRENCY_UNSUPPORTED", "Currency rounding policy",
                       "Currency has no configured minor-unit policy.", "Confirm currency and configure its minor units.",
                       actual=i.currency)
        return po, []

    def rank(self, orders, vendor):
        if not vendor:
            return []
        i = self.invoice
        candidates = []
        for po in orders:
            if po["vendor_id"] != vendor["id"] or po["status"] != "OPEN":
                continue
            similarity = 0.0
            if i.line_items and po["line_items"]:
                scores = [
                    max(
                        100 if line.sku and normalized(line.sku) == normalized(p["sku"])
                        else ratio(normalized(line.description), normalized(p["description"]))
                        for p in po["line_items"]
                    ) for line in i.line_items
                ]
                similarity = sum(scores) / (100 * len(scores))
            currency_fit = i.currency == po["currency"]
            value_fit = currency_fit and i.subtotal is not None and 0 < i.subtotal <= D(po["remaining_amount"])
            score = .20 + .50 * similarity + .15 * currency_fit + .15 * value_fit
            reasons = ["Verified vendor and open PO", f"Average item similarity heuristic: {similarity:.0%}",
                       "Currency matches" if currency_fit else "Currency does not match",
                       f"Net amount fits remaining {po['remaining_amount']} {po['currency']}"
                       if value_fit else "Net amount compatibility not established"]
            candidates.append(dict(id=po["id"], po_number=po["po_number"], vendor_name=po["vendor_name"],
                                   score=round(score, 3), reasons=reasons))
        return sorted(candidates, key=lambda c: (-c["score"], c["po_number"]))[:5]

    def duplicates(self, exact_approval, identities, fingerprint):
        same_identity = next((
            row for row in identities
            if row["decision"] == "APPROVED" and fingerprint is not None and row["fingerprint"] == fingerprint
        ), None)
        approved = exact_approval or same_identity
        if approved:
            self.check(False, "DUPLICATE_APPROVED", "Duplicate invoice",
                       "This invoice was already approved in this workspace.",
                       "Use the existing approval and stop this submission.", blocking=True,
                       expected=approved["invoice_number"], actual=self.invoice.invoice_number)
        else:
            conflict = any(row["fingerprint"] != fingerprint for row in identities)
            self.check(not conflict, "INVOICE_IDENTITY_CONFLICT", "Invoice identity",
                       "An earlier invoice uses this supplier and invoice number with different details.",
                       "Compare both documents and resolve whether this is a correction or an identity collision.")

    def reconcile(self, po):
        i = self.invoice
        line_sum = D(0)
        allocations = defaultdict(lambda: (D(0), D(0)))
        all_amounts = bool(i.line_items)
        for index, line in enumerate(i.line_items, 1):
            label = f"Invoice row {index}"
            qty, unit, amount = line.quantity, line.unit_price, line.amount
            if amount is None:
                all_amounts = False
            else:
                line_sum += amount
            complete = qty is not None and unit is not None and amount is not None
            valid = bool(complete and qty > 0 and unit >= 0 and amount >= 0 and amount == rounded(amount)
                         and (normalized(line.sku) or normalized(line.description)))
            self.check(valid, "LINE_FIELDS_INVALID", f"{label} details",
                       "The row lacks a usable item identifier, positive quantity or valid net prices.",
                       "Verify the line item and request a corrected breakdown.")
            if not valid:
                continue
            calculated = rounded(qty * unit)
            self.arithmetic(calculated, amount, "LINE_AMOUNT_MISMATCH", f"{label} extension")
            if not po:
                continue
            key = normalized(line.sku or line.description)
            property_name = "sku" if line.sku else "description"
            matches = [(n, p) for n, p in enumerate(po["line_items"]) if normalized(p[property_name]) == key]
            self.check(len(matches) == 1, "PO_LINE_UNMATCHED", f"{label} PO item",
                       "This invoice row cannot be matched uniquely to a PO line.",
                       "Confirm SKU or the exact item description with procurement.", actual=line.sku or line.description)
            if len(matches) != 1:
                continue
            n, p = matches[0]
            self.check(D(p["unit_price"]) == unit, "UNIT_PRICE_MISMATCH", f"{label} unit price",
                       "The unit price differs from the authorized PO price.", "Request a correction or an approved amendment.",
                       expected=p["unit_price"], actual=unit)
            previous_qty, previous_amount = allocations[n]
            allocations[n] = (previous_qty + qty, previous_amount + max(amount, calculated))
        if all_amounts and i.subtotal is not None:
            self.arithmetic(line_sum, i.subtotal, "SUBTOTAL_MISMATCH", "Net subtotal")
        if None not in (i.subtotal, i.tax, i.grand_total):
            self.arithmetic(i.subtotal + i.tax, i.grand_total, "GRAND_TOTAL_MISMATCH", "Gross total")
        net = max(i.subtotal or D(0), sum((value for _, value in allocations.values()), D(0)))
        if po:
            self.balance(D(po["remaining_amount"]), net, "PO_BALANCE_EXCEEDED", "Remaining PO balance", True)
            for n, (qty, amount) in allocations.items():
                line = po["line_items"][n]
                self.balance(D(line["remaining_quantity"]), qty, "PO_QUANTITY_EXCEEDED", f"{line['sku']} remaining quantity")
                self.balance(D(line["remaining_amount"]), amount, "PO_LINE_BALANCE_EXCEEDED",
                             f"{line['sku']} remaining net value", True)
        return net, allocations

    def arithmetic(self, expected, actual, code, label):
        self.check(abs(expected - actual) <= CENT, code, label,
                   f"Reported value differs from the calculation by {money(abs(expected - actual))}.",
                   "Verify the arithmetic and request a corrected invoice.",
                   expected=money(expected), actual=money(actual))

    def balance(self, remaining, actual, code, label, monetary=False):
        fmt = money if monetary else lambda value: format(value, "f")
        self.check(actual <= remaining, code, label,
                   f"Invoice exceeds the remaining authorization by {fmt(max(actual - remaining, D(0)))}.",
                   "Obtain an authorized PO amendment or a corrected invoice.",
                   expected=fmt(remaining), actual=fmt(actual))

    def outcome(self):
        severities = {c["severity"] for c in self.checks}
        if "blocking" in severities:
            return "REJECTED"
        if "review" in severities:
            return "REVIEW"
        return "APPROVED"


def identity_fingerprint(invoice):
    """Ignore appearance and row order, preserve invoice terms and financial differences."""
    def number(value):
        return format(value.normalize(), "f") if value is not None else None

    rows = [
        (normalized(line.sku or line.description), number(line.quantity), number(line.unit_price), number(line.amount))
        for line in invoice.line_items
    ]
    return [str(invoice.invoice_date), normalized(invoice.po_number), invoice.currency,
            number(invoice.subtotal), number(invoice.tax), number(invoice.grand_total), sorted(rows, key=repr)]
