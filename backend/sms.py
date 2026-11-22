"""Optional transactional SMS delivery through the textbee.dev Android gateway."""

import json
import os
import urllib.error
import urllib.request


SMS_ENABLED = os.getenv("SMS_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}
SMS_PROVIDER = os.getenv("SMS_PROVIDER", "textbee").strip().lower()
TEXTBEE_API_BASE = "https://api.textbee.dev/api/v1"


def is_configured() -> bool:
    return bool(
        SMS_ENABLED
        and SMS_PROVIDER == "textbee"
        and os.getenv("TEXTBEE_API_KEY", "").strip()
    )


def to_e164(ph_mobile: str) -> str:
    digits = "".join(ch for ch in (ph_mobile or "") if ch.isdigit())
    if digits.startswith("63") and len(digits) == 12:
        return f"+{digits}"
    if digits.startswith("09") and len(digits) == 11:
        return f"+63{digits[1:]}"
    raise ValueError("SMS recipient must be a valid Philippine mobile number")


def send_sms(to: str, body: str) -> str:
    """Submit one SMS to textbee; its Android gateway sends it through the selected SIM."""
    if not is_configured():
        raise RuntimeError("TextBee SMS is not configured")

    payload = {"recipients": [to_e164(to)], "message": body}
    device_id = os.getenv("TEXTBEE_DEVICE_ID", "").strip()
    if device_id:
        payload["deviceId"] = device_id

    request = urllib.request.Request(
        f"{TEXTBEE_API_BASE}/gateway/send-sms",
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "x-api-key": os.environ["TEXTBEE_API_KEY"].strip(),
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            result = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as error:
        try:
            details = json.loads(error.read().decode("utf-8"))
            reason = details.get("message") or details.get("error") or "TextBee rejected the request"
        except Exception:
            reason = "TextBee rejected the request"
        raise RuntimeError(f"TextBee HTTP {error.code}: {reason}") from error

    data = result.get("data") or {}
    if result.get("success") is False or data.get("success") is False:
        raise RuntimeError(result.get("message") or data.get("message") or "TextBee did not accept the SMS")
    return str(data.get("smsBatchId") or result.get("smsBatchId") or "accepted")
