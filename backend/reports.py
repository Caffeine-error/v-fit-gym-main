"""Front-desk reports (daily / monthly / yearly) as Excel workbooks."""
import io
from datetime import datetime, timedelta, timezone

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

PH_TZ = timezone(timedelta(hours=8))
RED = "E12A2A"
HEAD_FILL = PatternFill("solid", fgColor="111111")
HEAD_FONT = Font(bold=True, color="FFFFFF")
PESO = '"₱"#,##0'


def _ph(iso: str) -> datetime:
    return datetime.fromisoformat(iso).astimezone(PH_TZ)


def _sheet(wb, title, headers, rows, money_cols=(), widths=None, count_cols=()):
    ws = wb.create_sheet(title)
    ws.append(headers)
    for c in ws[1]:
        c.fill, c.font = HEAD_FILL, HEAD_FONT
        c.alignment = Alignment(vertical="center")
    for r in rows:
        ws.append(r)
    for col in money_cols:
        for cell in ws[get_column_letter(col)][1:]:
            cell.number_format = PESO
    if rows and (money_cols or count_cols):
        total_row = ws.max_row + 1
        ws.cell(total_row, 1, "TOTAL").font = Font(bold=True)
        for col in (*count_cols, *money_cols):
            L = get_column_letter(col)
            c = ws.cell(total_row, col, f"=SUM({L}2:{L}{total_row - 1})")
            c.font = Font(bold=True, color=RED)
            if col in money_cols:
                c.number_format = PESO
    for i, w in enumerate(widths or [], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    if not rows:
        ws.append(["No records for this period"])
    return ws


def period_label(period: str, start) -> str:
    if period == "daily":
        return start.strftime("%A, %B %d, %Y")
    if period == "monthly":
        return start.strftime("%B %Y")
    return start.strftime("Year %Y")


def _breakdown(period, start, end, checkins, payments, regs):
    """Per-day rows for a month, per-month rows for a year."""
    buckets = []
    if period == "monthly":
        d = start
        while d < end:
            buckets.append((d.strftime("%b %d (%a)"), lambda x, d=d: x.date() == d))
            d += timedelta(days=1)
    else:
        for mth in range(1, 13):
            buckets.append((start.replace(month=mth).strftime("%B"), lambda x, mth=mth: x.month == mth))
    rows = []
    for label, match in buckets:
        ci = [c for c in checkins if match(_ph(c["at"]))]
        pay = [p for p in payments if match(_ph(p["at"]))]
        rows.append([label, sum(1 for c in ci if c["kind"] == "member"), sum(1 for c in ci if c["kind"] != "member"),
                     sum(1 for m in regs if match(_ph(m["created_at"]))),
                     sum(p["amount"] for p in pay if p.get("member_id")),
                     sum(p["amount"] for p in pay if not p.get("member_id")),
                     sum(p["amount"] for p in pay)])
    return rows


def build_report(period, start, end, checkins, payments, regs) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Summary"
    member_ci = [c for c in checkins if c["kind"] == "member"]
    walkins = [c for c in checkins if c["kind"] != "member"]
    ws["A1"] = f"V-Fit Gym · Villamor Fitness Gym · {period.capitalize()} Report"
    ws["A1"].font = Font(bold=True, size=14, color=RED)
    ws["A2"] = period_label(period, start)
    ws["A2"].font = Font(bold=True)
    summary = [
        ("Total check-ins", len(checkins), False),
        ("Member check-ins (QR / desk)", len(member_ci), False),
        ("Walk-ins", len(walkins), False),
        ("New registrations", len(regs), False),
        ("Payments received", len(payments), False),
        ("Total collected", sum(p["amount"] for p in payments), True),
        ("  from memberships", sum(p["amount"] for p in payments if p.get("member_id")), True),
        ("  from walk-ins", sum(p["amount"] for p in payments if not p.get("member_id")), True),
    ]
    for i, (k, v, money) in enumerate(summary, start=4):
        ws.cell(i, 1, k)
        c = ws.cell(i, 2, v)
        c.font = Font(bold=True)
        if money:
            c.number_format = PESO
    ws.cell(4 + len(summary) + 1, 1, f"Generated {datetime.now(PH_TZ).strftime('%b %d, %Y %I:%M %p')} (Philippine time)").font = Font(italic=True, color="888888")
    ws.column_dimensions["A"].width = 34
    ws.column_dimensions["B"].width = 18

    if period != "daily":
        _sheet(wb, "By day" if period == "monthly" else "By month",
               ["Day" if period == "monthly" else "Month", "Member check-ins", "Walk-ins", "New registrations",
                "Membership income", "Walk-in income", "Total income"],
               _breakdown(period, start, end, checkins, payments, regs), money_cols=(5, 6, 7), count_cols=(2, 3, 4),
               widths=[18, 18, 12, 18, 20, 16, 16])

    when = (lambda iso: _ph(iso).strftime("%I:%M %p")) if period == "daily" else (lambda iso: _ph(iso).strftime("%b %d, %Y %I:%M %p"))
    tw = 12 if period == "daily" else 22
    _sheet(wb, "Check-ins", ["Time", "Name", "Type", "Reference"],
           [[when(c["at"]), c["name"], "Member" if c["kind"] == "member" else c["kind"], c.get("ref_code", "")] for c in checkins],
           widths=[tw, 30, 26, 14])
    _sheet(wb, "Payments", ["Time", "Name", "For", "Amount"],
           [[when(p["at"]), p["name"], p["label"], p["amount"]] for p in payments], money_cols=(4,),
           widths=[tw, 30, 40, 14])
    _sheet(wb, "Walk-ins", ["Time", "Name", "Type", "Amount"],
           [[when(c["at"]), c["name"], c["kind"], c.get("amount", 0)] for c in walkins], money_cols=(4,),
           widths=[tw, 30, 26, 14])
    _sheet(wb, "New registrations", ["Time", "Reference", "Name", "Mobile No.", "Email", "Plan", "Amount", "Status"],
           [[when(m["created_at"]), m["ref_code"], m["name"], m["mobile"], m.get("email") or "", m["plan"], m["total"], m["status"]] for m in regs],
           money_cols=(7,), widths=[tw, 14, 28, 16, 30, 34, 12, 12])
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
