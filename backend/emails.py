"""Transactional email templates and standard SMTP delivery."""
import asyncio
import os
import re
import ipaddress
import logging
import smtplib
import ssl
from html import escape
from html.parser import HTMLParser
from email.message import EmailMessage
from email.utils import formataddr
from urllib.parse import urlparse

import qrcode
from dotenv import load_dotenv
from fastapi import HTTPException

load_dotenv()
logger = logging.getLogger("vfit.email")

EMAIL_ENABLED = os.getenv("EMAIL_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
EMAIL_FROM_NAME = os.getenv("EMAIL_FROM_NAME", "V-Fit Gym")
EMAIL_FROM_ADDRESS = os.getenv("EMAIL_FROM_ADDRESS", "")
EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO")
SMTP_HOST = os.getenv("SMTP_HOST", "")
SMTP_PORT = int(os.getenv("SMTP_PORT", "587"))
SMTP_USERNAME = os.getenv("SMTP_USERNAME", "")
SMTP_PASSWORD = os.getenv("SMTP_PASSWORD", "")
SMTP_USE_SSL = os.getenv("SMTP_USE_SSL", str(SMTP_PORT == 465)).strip().lower() in {"1", "true", "yes", "on"}
SMTP_STARTTLS = os.getenv("SMTP_STARTTLS", str(SMTP_PORT == 587)).strip().lower() in {"1", "true", "yes", "on"}


def is_configured() -> bool:
    """Whether email delivery is enabled and has the minimum SMTP configuration."""
    return bool(
        EMAIL_ENABLED
        and SMTP_HOST
        and EMAIL_FROM_ADDRESS
        and bool(SMTP_USERNAME) == bool(SMTP_PASSWORD)
    )

# ---------- Guardrail gate (from playbook, unchanged) ----------
_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host)
        return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []

    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []

    def handle_data(self, data):
        if self._href is not None:
            self._text.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan()
    scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms or input fields in email (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body:
            raise ValueError(f"Email asks the recipient for credentials: {p!r} (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")):
            continue
        if not low.startswith("https://"):
            raise ValueError(f"Email links/assets must be absolute https: {url!r} (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError(f"Shortened, numeric-host or credential-bearing URL: {url!r} (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real:
            continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError(f"Anchor text {m.group(1)!r} ≠ real link host {real!r} (G3)")


async def send_email(*, to: str, subject: str, html: str, reply_to: str | None = None) -> str | None:
    _assert_safe_email(subject, html)
    if not EMAIL_ENABLED:
        logger.info("Email delivery is disabled; skipped message to %s", to)
        return None
    if not SMTP_HOST or not EMAIL_FROM_ADDRESS:
        raise HTTPException(status_code=503, detail="Email is enabled but SMTP host or sender address is missing")
    if bool(SMTP_USERNAME) != bool(SMTP_PASSWORD):
        raise HTTPException(status_code=503, detail="SMTP username and password must both be configured")

    message = EmailMessage()
    message["From"] = formataddr((EMAIL_FROM_NAME, EMAIL_FROM_ADDRESS))
    message["To"] = to
    message["Subject"] = subject
    if reply_to or EMAIL_REPLY_TO:
        message["Reply-To"] = reply_to or EMAIL_REPLY_TO
    message.set_content("This message contains HTML content. Please open it in an HTML-capable email client.")
    message.add_alternative(html, subtype="html")

    def deliver():
        if SMTP_USE_SSL:
            with smtplib.SMTP_SSL(SMTP_HOST, SMTP_PORT, timeout=30, context=ssl.create_default_context()) as client:
                if SMTP_USERNAME:
                    client.login(SMTP_USERNAME, SMTP_PASSWORD)
                client.send_message(message)
            return

        with smtplib.SMTP(SMTP_HOST, SMTP_PORT, timeout=30) as client:
            if SMTP_STARTTLS:
                client.starttls(context=ssl.create_default_context())
            if SMTP_USERNAME:
                client.login(SMTP_USERNAME, SMTP_PASSWORD)
            client.send_message(message)

    try:
        await asyncio.to_thread(deliver)
        return None
    except Exception as e:
        logger.error("SMTP email send failed: %s", e)
        raise HTTPException(status_code=502, detail="Failed to send email") from e


# ---------- Templates (server-side only; all interpolation escaped) ----------
RED = "#E12A2A"


def _peso(n: int) -> str:
    return f"₱{n:,}"


def _row(k: str, v: str) -> str:
    return (f'<tr><td style="padding:8px 0;color:#8a8f8d;font-size:12px;text-transform:uppercase;'
            f'letter-spacing:1px;width:150px">{escape(k)}</td>'
            f'<td style="padding:8px 0;color:#111;font-size:15px;font-weight:600">{escape(v)}</td></tr>')


def qr_table(payload: str, module: int = 9) -> str:
    """QR code drawn as an HTML table: needs no image download, so it shows even when
    Gmail/Outlook block or fail to fetch remote images."""
    q = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_M, border=4)
    q.add_data(payload)
    q.make(fit=True)
    cell = f"<td width={module} height={module} bgcolor=#{{}}></td>"
    black, white = cell.format("000000"), cell.format("ffffff")
    rows = "".join("<tr>" + "".join(black if v else white for v in row) + "</tr>" for row in q.get_matrix())
    return (f'<table role="presentation" cellpadding=0 cellspacing=0 border=0 bgcolor=#ffffff '
            f'style="border-collapse:collapse;font-size:0;line-height:0;margin:0 auto">{rows}</table>')


def _layout(title: str, intro: str, rows: list, qr_url: str | None, note: str, app_url: str, qr_token: str | None = None, ref: str = "") -> str:
    qr = ""
    if qr_token:
        backup = (f'<br/><a href="{escape(qr_url)}" style="color:{RED}">Open my QR code as an image</a>'
                  if qr_url and qr_url.startswith("https://") else "")
        qr = (f'<tr><td align="center" style="padding:24px 0 8px">'
              f'<div style="display:inline-block;padding:10px;background:#ffffff;border:2px solid #111">{qr_table("VFIT:" + qr_token)}</div></td></tr>'
              f'<tr><td align="center" style="font-size:13px;color:#555;padding-bottom:16px;line-height:1.6">'
              f'Show this QR code at the front desk every time you check in.<br/>'
              f'Reference: <strong style="font-family:Courier New,monospace;font-size:16px;color:#111">{escape(ref)}</strong>'
              f'{backup}</td></tr>')
    link = (f'<p style="margin:24px 0 0"><a href="{escape(app_url)}/member" style="background:{RED};color:#fff;'
            f'text-decoration:none;padding:12px 22px;font-weight:700;font-size:14px;letter-spacing:1px;'
            f'text-transform:uppercase;display:inline-block">Check my membership</a></p>') if app_url.startswith("https://") else ""
    return (
        f'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f2;padding:24px 0">'
        f'<tr><td align="center"><table role="presentation" width="560" cellpadding="0" cellspacing="0" '
        f'style="max-width:560px;width:100%;background:#ffffff;font-family:Arial,Helvetica,sans-serif">'
        f'<tr><td style="background:#0b0d0e;padding:22px 28px;color:#fff;font-size:24px;font-weight:800;letter-spacing:2px">'
        f'V-FIT <span style="color:{RED}">GYM</span><div style="font-size:11px;letter-spacing:3px;color:#9aa;font-weight:400">'
        f'VILLAMOR FITNESS GYM · DANAO CITY 6004</div></td></tr>'
        f'<tr><td style="padding:28px">'
        f'<h1 style="margin:0 0 8px;font-size:26px;color:#111">{escape(title)}</h1>'
        f'<p style="margin:0 0 16px;font-size:15px;color:#333;line-height:1.5">{intro}</p>'
        f'<table role="presentation" width="100%" style="border-top:2px solid {RED}">{"".join(rows)}</table>'
        f'<table role="presentation" width="100%">{qr}</table>'
        f'<p style="margin:8px 0 0;padding:12px 14px;background:#fff4f4;border-left:4px solid {RED};font-size:13px;color:#333">{note}</p>'
        f'{link}'
        f'</td></tr>'
        f'<tr><td style="padding:18px 28px;background:#f7f7f7;font-size:11px;color:#888;line-height:1.5">'
        f'Sent by {escape(EMAIL_FROM_NAME)} · Villamor Fitness Gym, Danao City 6004, Cebu.<br/>'
        f'Mon–Sat 8AM–8:30PM · Sun 8AM–5:30PM. We never ask for your password or card details by email.'
        f'</td></tr></table></td></tr></table>'
    )


def _plan_label(m) -> str:
    return m.plan_name + (" + Treadmill" if m.treadmill else "") + (" + 30 Days Coaching" if m.coaching else "")


def registration_email(m, qr_url: str, app_url: str):
    rows = [_row("Reference", m.ref_code), _row("Name", m.name), _row("Plan", _plan_label(m)),
            _row("Amount to pay", _peso(m.total)), _row("Mobile No.", m.mobile)]
    note = ("<strong>Payment First Policy: No Payment, No Gym.</strong> Pay at the front desk in cash or via "
            "Metrobank / InstaPay QR (VFitGymDanao). Your membership starts the day staff confirm payment.")
    intro = f"Hi {escape(m.name.split(' ')[0])}, thanks for registering at V-Fit Gym. Your signed Waiver and Release is on file."
    return f"Welcome to V-Fit Gym, your registration {m.ref_code}", _layout("You're registered!", intro, rows, qr_url, note, app_url, m.qr_token, m.ref_code)


def activation_email(m, qr_url: str, app_url: str, start: str, end: str):
    rows = [_row("Reference", m.ref_code), _row("Plan", _plan_label(m)), _row("Amount paid", _peso(m.total)),
            _row("Start date", start), _row("Valid until", end)]
    note = "Keep this QR code handy. Staff will scan it each time you check in."
    intro = f"Hi {escape(m.name.split(' ')[0])}, your payment is confirmed and your membership is now <strong>active</strong>. See you on the floor!"
    return "Your V-Fit Gym membership is active", _layout("Membership active", intro, rows, qr_url, note, app_url, m.qr_token, m.ref_code)


def reminder_email(m, qr_url: str, app_url: str, end: str, days_left: int):
    rows = [_row("Reference", m.ref_code), _row("Plan", _plan_label(m)), _row("Valid until", end),
            _row("Days left", str(days_left))]
    note = "Renew at the front desk before it ends to keep training without a break. Payment first: no payment, no gym."
    intro = f"Hi {escape(m.name.split(' ')[0])}, your V-Fit Gym membership ends in <strong>{days_left} days</strong>."
    return f"Your V-Fit Gym membership ends in {days_left} days", _layout("Renewal reminder", intro, rows, qr_url, note, app_url, m.qr_token, m.ref_code)
