from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import io
import re
import hmac
import random
import secrets
import logging
import asyncio
from datetime import datetime, timezone, timedelta, date
from typing import Annotated, List, Optional, Literal

import bcrypt
import jwt
from bson import ObjectId
import qrcode
from fastapi import APIRouter, BackgroundTasks, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, field_validator
from starlette.middleware.cors import CORSMiddleware

from gym_data import PLANS, PLAN_MAP, COACHING_30, TREADMILL_ADDON
import emails
import sms

client = AsyncIOMotorClient(
    os.environ["MONGO_URL"],
    serverSelectionTimeoutMS=int(os.getenv("MONGO_SERVER_SELECTION_TIMEOUT_MS", "5000")),
)
db = client[os.environ['DB_NAME']]

app = FastAPI(title="V-Fit Gym API")
api = APIRouter(prefix="/api")
logger = logging.getLogger("vfit")
logging.basicConfig(level=logging.INFO)

JWT_ALGORITHM = "HS256"
PH_TZ = timezone(timedelta(hours=8))
COOKIE_SECURE = os.getenv("COOKIE_SECURE", "true").strip().lower() not in {"0", "false", "no"}
COOKIE_SAMESITE = "none" if COOKIE_SECURE else "lax"
REGISTRATION_EMAIL_ENABLED = os.getenv("REGISTRATION_EMAIL_ENABLED", "false").strip().lower() in {"1", "true", "yes", "on"}


def registration_email_ready() -> bool:
    return REGISTRATION_EMAIL_ENABLED and emails.is_configured()


def public_base(request: Request) -> str:
    """Return the configured public frontend origin for QR and email links."""
    return os.environ["FRONTEND_URL"].rstrip("/")


def today_ph() -> date:
    return datetime.now(PH_TZ).date()


# ---------- Mongo helpers ----------
PyObjectId = Annotated[str, BeforeValidator(lambda v: str(v) if isinstance(v, ObjectId) else v)]


class BaseDocument(BaseModel):
    model_config = ConfigDict(populate_by_name=True, extra="ignore")
    id: Optional[PyObjectId] = Field(default=None, alias="_id")

    @classmethod
    def from_mongo(cls, doc: dict):
        return cls.model_validate(doc)

    def to_mongo(self) -> dict:
        data = self.model_dump(by_alias=True, exclude={"id"})
        return data


class EmergencyContact(BaseModel):
    contact_person: str
    mobile: str
    address: str


class Member(BaseDocument):
    ref_code: str
    offline_id: Optional[str] = None
    last_payment_sync_id: Optional[str] = None
    name: str
    address: str
    mobile: str
    email: Optional[str] = None
    birthday: str
    signature: Optional[str] = None
    qr_token: Optional[str] = None
    reminder_sent_for: Optional[str] = None
    email_status: Optional[str] = None
    sms_consent: bool = False
    sms_status: Optional[str] = None
    sms_status_at: Optional[str] = None
    emergency: EmergencyContact
    plan_id: str
    plan_name: str
    treadmill: bool = False
    coaching: bool = False
    total: int
    status: str = "pending"
    start_date: Optional[str] = None
    end_date: Optional[str] = None
    paid_at: Optional[str] = None
    created_at: str
    sample: bool = False


class Payment(BaseDocument):
    sync_event_id: Optional[str] = None
    member_id: Optional[str] = None
    name: str
    label: str
    amount: int
    at: str


class CheckIn(BaseDocument):
    member_id: Optional[str] = None
    sync_event_id: Optional[str] = None
    name: str
    kind: str
    amount: int = 0
    at: str


def retain_current_revenue_payments(payments: List[Payment], checkins: List[dict], member_ids: set[str]) -> List[Payment]:
    """Keep payments backed by a current member or an extant paid walk-in row."""
    def walkin_key(row: dict, is_checkin: bool):
        if row.get("sync_event_id"):
            return ("sync", row["sync_event_id"])
        label = row.get("kind") if is_checkin else row.get("label")
        return ("legacy", row.get("name"), label, row.get("amount", 0), row.get("at"))

    walkin_counts = {}
    for checkin in checkins:
        if checkin.get("kind") == "member" or int(checkin.get("amount", 0) or 0) <= 0:
            continue
        if "sample" in str(checkin.get("name", "")).lower():
            continue
        key = walkin_key(checkin, True)
        walkin_counts[key] = walkin_counts.get(key, 0) + 1

    retained = []
    for payment in payments:
        if payment.member_id:
            if payment.member_id in member_ids:
                retained.append(payment)
            continue
        if "sample" in payment.name.lower():
            continue
        key = walkin_key(payment.model_dump(), False)
        if walkin_counts.get(key, 0) > 0:
            retained.append(payment)
            walkin_counts[key] -= 1
    return retained


def effective_status(m: Member) -> str:
    if m.status == "active" and m.end_date and m.end_date < today_ph().isoformat():
        return "expired"
    return m.status


def member_out(m: Member, include_signature=False) -> dict:
    d = m.model_dump()
    d["status"] = effective_status(m)
    if not include_signature:
        d.pop("signature", None)
    return d


# ---------- Validation ----------
def normalize_mobile(v: str) -> str:
    digits = re.sub(r"\D", "", v or "")
    if digits.startswith("63") and len(digits) == 12:
        digits = "0" + digits[2:]
    if not re.fullmatch(r"09\d{9}", digits):
        raise ValueError("Enter a valid PH mobile number (e.g. 0917 123 4567)")
    return digits


class EmergencyIn(BaseModel):
    contact_person: str = Field(min_length=2, max_length=120)
    mobile: str
    address: str = Field(min_length=3, max_length=300)

    _m = field_validator("mobile")(lambda cls, v: normalize_mobile(v))


class RegistrationIn(BaseModel):
    plan_id: str
    offline_ref_code: Optional[str] = Field(default=None, pattern=r"^VF-[A-Z0-9]{6}$")
    offline_qr_token: Optional[str] = Field(default=None, pattern=r"^[A-Za-z0-9_-]{32}$")
    treadmill: bool = False
    name: str = Field(min_length=2, max_length=120)
    address: str = Field(min_length=3, max_length=300)
    mobile: str
    email: EmailStr
    birthday: str
    signature: str = Field(min_length=50)
    emergency: EmergencyIn
    agreed: bool
    sms_consent: bool = False

    _m = field_validator("mobile")(lambda cls, v: normalize_mobile(v))

    @field_validator("birthday")
    @classmethod
    def check_bday(cls, v):
        try:
            d = date.fromisoformat(v)
        except ValueError:
            raise ValueError("Birthday must be a valid date")
        if d >= today_ph() or d.year < 1900:
            raise ValueError("Birthday must be in the past")
        return v

    @field_validator("signature")
    @classmethod
    def check_sig(cls, v):
        if not v.startswith("data:image/png;base64,") or len(v) > 400_000:
            raise ValueError("Please sign the waiver")
        return v


class MemberUpdateIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    address: str = Field(min_length=3, max_length=300)
    mobile: str
    email: Optional[EmailStr] = None
    birthday: str
    emergency: EmergencyIn
    sms_consent: bool = False

    _m = field_validator("mobile")(lambda cls, v: normalize_mobile(v))

    @field_validator("birthday")
    @classmethod
    def check_bday(cls, v):
        try:
            d = date.fromisoformat(v)
        except ValueError:
            raise ValueError("Birthday must be a valid date")
        if d >= today_ph() or d.year < 1900:
            raise ValueError("Birthday must be in the past")
        return v


def compute_total(plan_id: str, treadmill: bool, coaching: bool) -> int:
    plan = PLAN_MAP[plan_id]
    total = plan["price"]
    if treadmill and plan["treadmill_addon"]:
        total += TREADMILL_ADDON
    if coaching:
        total += COACHING_30["price"]
    return total


def new_ref() -> str:
    return "VF-" + "".join(random.choices("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", k=6))


def new_qr_token() -> str:
    return secrets.token_urlsafe(18)


def qr_url(base: str, token: str) -> str:
    return f"{base}/api/qr/{token}.png"


def nice_date(iso: str) -> str:
    return date.fromisoformat(iso).strftime("%B %d, %Y")


async def deliver_email(member_id: str, kind: str, base: str):
    """Background task: send a templated email to the member on record (never caller-supplied)."""
    if not emails.EMAIL_ENABLED:
        status = "disabled"
        await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {
            "email_status": status, "email_status_at": datetime.now(timezone.utc).isoformat()}})
        return status
    if not emails.is_configured():
        status = "not configured"
        await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {
            "email_status": status, "email_status_at": datetime.now(timezone.utc).isoformat()}})
        return status
    try:
        m = await get_member_or_404(member_id)
        if not m.email or not m.qr_token:
            return
        if kind == "registration":
            subject, html = emails.registration_email(m, qr_url(base, m.qr_token), base)
        elif kind == "activation":
            subject, html = emails.activation_email(m, qr_url(base, m.qr_token), base, nice_date(m.start_date), nice_date(m.end_date))
        else:
            days = (date.fromisoformat(m.end_date) - today_ph()).days
            subject, html = emails.reminder_email(m, qr_url(base, m.qr_token), base, nice_date(m.end_date), days)
        await emails.send_email(to=m.email, subject=subject, html=html)
        status = f"{kind} sent"
    except Exception as e:
        logger.error(f"Email {kind} for {member_id} failed: {getattr(e, 'detail', e)}")
        status = f"{kind} failed"
    await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {
        "email_status": status, "email_status_at": datetime.now(timezone.utc).isoformat()}})
    return status


def sms_message(m: Member, kind: str) -> str:
    first_name = m.name.strip().split()[0]
    if kind == "registration":
        return f"V-Fit Gym: Hi {first_name}, your {m.plan_name} registration is recorded and payment is pending. Ref {m.ref_code}. Please pay at the front desk."
    if kind == "activation":
        return f"V-Fit Gym: Payment confirmed, {first_name}. Your {m.plan_name} membership is active until {nice_date(m.end_date)}. Ref {m.ref_code}."
    return f"V-Fit Gym: Hi {first_name}, your {m.plan_name} membership expires on {nice_date(m.end_date)}. Visit the front desk to renew. Ref {m.ref_code}."


async def deliver_sms(member_id: str, kind: str):
    """Send an opted-in transactional SMS and record its delivery submission status."""
    status = "not configured"
    try:
        m = await get_member_or_404(member_id)
        if not m.sms_consent:
            status = "not requested"
        elif not sms.is_configured():
            status = "not configured"
        else:
            sid = await asyncio.to_thread(sms.send_sms, m.mobile, sms_message(m, kind))
            status = f"{kind} accepted ({sid})"
    except Exception as e:
        logger.error("SMS %s for member %s failed: %s", kind, member_id, e)
        status = f"{kind} failed"
    await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {
        "sms_status": status, "sms_status_at": datetime.now(timezone.utc).isoformat()}})
    return status


# ---------- Auth ----------
def hash_password(p: str) -> str:
    return bcrypt.hashpw(p.encode(), bcrypt.gensalt()).decode()


def verify_password(p: str, h: str) -> bool:
    return bcrypt.checkpw(p.encode(), h.encode())


def create_token(user_id: str, email: str, kind: str, delta: timedelta) -> str:
    payload = {"sub": user_id, "email": email, "type": kind, "exp": datetime.now(timezone.utc) + delta}
    return jwt.encode(payload, os.environ["JWT_SECRET"], algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, user_id: str, email: str):
    response.set_cookie("access_token", create_token(user_id, email, "access", timedelta(hours=8)),
                        httponly=True, secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE, max_age=8 * 3600, path="/")
    response.set_cookie("refresh_token", create_token(user_id, email, "refresh", timedelta(days=7)),
                        httponly=True, secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE, max_age=604800, path="/")


async def get_current_user(request: Request) -> dict:
    token = request.cookies.get("access_token")
    auth = request.headers.get("Authorization", "")
    if not token and auth.startswith("Bearer "):
        token = auth[7:]
    if not token:
        raise HTTPException(401, "Not authenticated")
    try:
        payload = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM])
    except jwt.ExpiredSignatureError:
        raise HTTPException(401, "Token expired")
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid token")
    if payload.get("type") != "access":
        raise HTTPException(401, "Invalid token type")
    user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
    if not user:
        raise HTTPException(401, "User not found")
    return {"id": str(user["_id"]), "email": user["email"], "name": user.get("name"), "role": user.get("role")}


class LoginIn(BaseModel):
    email: str
    password: str


@api.post("/auth/login")
async def login(body: LoginIn, request: Request, response: Response):
    email = body.email.strip().lower()
    ident = f"{request.client.host if request.client else 'x'}:{email}"
    rec = await db.login_attempts.find_one({"identifier": ident})
    now = datetime.now(timezone.utc)
    if rec and rec.get("count", 0) >= 5 and rec.get("locked_until") and rec["locked_until"].replace(tzinfo=timezone.utc) > now:
        raise HTTPException(429, "Too many failed attempts. Try again in 15 minutes.")
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(body.password, user["password_hash"]):
        count = (rec or {}).get("count", 0) + 1
        upd = {"count": count}
        if count >= 5:
            upd["locked_until"] = now + timedelta(minutes=15)
        await db.login_attempts.update_one({"identifier": ident}, {"$set": upd}, upsert=True)
        raise HTTPException(401, "Invalid email or password")
    await db.login_attempts.delete_many({"identifier": ident})
    result = {"id": str(user["_id"]), "email": email, "name": user.get("name"), "role": user.get("role")}
    if request.headers.get("X-VFit-Client") == "capacitor":
        # Capacitor's local app origin and the gym PC's LAN origin are cross-site,
        # so browser cookies are not reliable for this native client. Keep its
        # short-lived token in app memory and use the existing Bearer auth path.
        result["access_token"] = create_token(str(user["_id"]), email, "access", timedelta(hours=8))
    else:
        set_auth_cookies(response, str(user["_id"]), email)
    return result


@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/", secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE)
    response.delete_cookie("refresh_token", path="/", secure=COOKIE_SECURE, samesite=COOKIE_SAMESITE)
    return {"ok": True}


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return user


@api.post("/auth/refresh")
async def refresh(request: Request, response: Response):
    token = request.cookies.get("refresh_token")
    if not token:
        raise HTTPException(401, "No refresh token")
    try:
        payload = jwt.decode(token, os.environ["JWT_SECRET"], algorithms=[JWT_ALGORITHM])
    except jwt.InvalidTokenError:
        raise HTTPException(401, "Invalid refresh token")
    if payload.get("type") != "refresh":
        raise HTTPException(401, "Invalid token type")
    user = await db.users.find_one({"_id": ObjectId(payload["sub"])})
    if not user:
        raise HTTPException(401, "User not found")
    set_auth_cookies(response, str(user["_id"]), user["email"])
    return {"ok": True}


# ---------- Public ----------
@api.get("/")
async def root():
    return {"message": "V-Fit Gym API"}


@api.get("/health")
async def health():
    await db.command("ping")
    return {"status": "ok", "database": "connected"}


@api.get("/plans")
async def plans(_: dict = Depends(get_current_user)):
    return {
        "plans": PLANS,
        "treadmill_addon": TREADMILL_ADDON,
        "email_enabled": registration_email_ready(),
        "sms_enabled": sms.is_configured(),
    }


async def create_registration(body: RegistrationIn, tasks: BackgroundTasks, request: Request, offline_id: Optional[str] = None):
    if not body.agreed:
        raise HTTPException(400, "You must agree to the Waiver and Release")
    if body.plan_id not in PLAN_MAP:
        raise HTTPException(400, "Unknown plan")
    plan = PLAN_MAP[body.plan_id]
    member = Member(
        ref_code=body.offline_ref_code or new_ref(), offline_id=offline_id, name=body.name.strip(), address=body.address.strip(), mobile=body.mobile,
        email=str(body.email).lower(), birthday=body.birthday, signature=body.signature, qr_token=body.offline_qr_token or new_qr_token(),
        emergency=EmergencyContact(**body.emergency.model_dump()),
        plan_id=plan["id"], plan_name=plan["name"],
        treadmill=bool(body.treadmill and plan["treadmill_addon"]), coaching=False,
        total=compute_total(plan["id"], body.treadmill, False),
        created_at=datetime.now(timezone.utc).isoformat(),
        email_status=None if registration_email_ready() else "not configured",
        email_status_at=None if registration_email_ready() else datetime.now(timezone.utc).isoformat(),
        sms_consent=body.sms_consent,
        sms_status="queued" if body.sms_consent and sms.is_configured() else ("not configured" if body.sms_consent else "not requested"),
        sms_status_at=datetime.now(timezone.utc).isoformat(),
    )
    res = await db.members.insert_one(member.to_mongo())
    member.id = str(res.inserted_id)
    if registration_email_ready():
        tasks.add_task(deliver_email, member.id, "registration", public_base(request))
    if body.sms_consent and sms.is_configured():
        tasks.add_task(deliver_sms, member.id, "registration")
    return member_out(member)


@api.post("/registrations")
async def register(body: RegistrationIn, tasks: BackgroundTasks, request: Request, _: dict = Depends(get_current_user)):
    return await create_registration(body, tasks, request)


class OfflineSyncEvent(BaseModel):
    event_id: str = Field(min_length=16, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    kind: Literal["registration", "checkin", "walkin", "mark_paid"]
    data: dict


class OfflineSyncIn(BaseModel):
    events: List[OfflineSyncEvent] = Field(max_length=100)


@api.post("/admin/offline-sync")
async def offline_sync(body: OfflineSyncIn, tasks: BackgroundTasks, request: Request, _: dict = Depends(get_current_user)):
    """Idempotently apply queued tablet registrations/check-ins when network returns."""
    results = []
    for event in body.events:
        try:
            if event.kind == "registration":
                existing = await db.members.find_one({"offline_id": event.event_id}, {"signature": 0})
                if existing:
                    member = member_out(Member.from_mongo(existing))
                else:
                    data = dict(event.data)
                    data.pop("offline_id", None)
                    registration = RegistrationIn.model_validate(data)
                    member = await create_registration(registration, tasks, request, offline_id=event.event_id)
                results.append({"event_id": event.event_id, "kind": event.kind, "status": "synced", "member": member})
                continue

            if event.kind == "mark_paid":
                existing_payment = await db.payments.find_one({"sync_event_id": event.event_id}, {"_id": 1})
                code = str(event.data.get("code", "")).strip()
                token = code[5:] if code.upper().startswith("VFIT:") else code
                doc = await db.members.find_one({"$or": [{"qr_token": token}, {"ref_code": code.upper()}]}, {"signature": 0})
                if not doc:
                    raise HTTPException(404, "Member is not present on the server yet; sync their registration first.")
                member_obj = Member.from_mongo(doc)
                if not existing_payment:
                    member = await activate_member(member_obj, tasks, request, event.event_id)
                else:
                    member = member_out(member_obj)
                results.append({"event_id": event.event_id, "kind": event.kind, "status": "synced", "member": member})
                continue

            checkin_doc = await db.checkins.find_one({"sync_event_id": event.event_id})
            if not checkin_doc:
                now = datetime.now(timezone.utc).isoformat()
                if event.kind == "walkin":
                    name = str(event.data.get("name", "")).strip()
                    walkin_kind = str(event.data.get("kind", ""))
                    if len(name) < 2 or walkin_kind not in OFFLINE_SYNC_WALKIN_KINDS:
                        raise HTTPException(400, "Walk-in details are invalid.")
                    label, amount = OFFLINE_SYNC_WALKIN_KINDS[walkin_kind]
                    checkin = CheckIn(sync_event_id=event.event_id, name=name, kind=label, amount=amount, at=now)
                else:
                    code = str(event.data.get("code", "")).strip()
                    token = code[5:] if code.upper().startswith("VFIT:") else code
                    doc = await db.members.find_one({"$or": [{"qr_token": token}, {"ref_code": code.upper()}]}, {"signature": 0})
                    if not doc:
                        raise HTTPException(404, "Member is not present on the server yet; sync their registration first.")
                    member = Member.from_mongo(doc)
                    if effective_status(member) != "active":
                        raise HTTPException(400, "Membership is not active. Payment must be confirmed before check-in.")
                    checkin = CheckIn(member_id=member.id, sync_event_id=event.event_id, name=member.name, kind="member", at=now)
                inserted = await db.checkins.insert_one(checkin.to_mongo())
                checkin.id = str(inserted.inserted_id)
                checkin_out = checkin.model_dump()
            else:
                checkin_out = CheckIn.from_mongo(checkin_doc).model_dump()
            if event.kind == "walkin" and not await db.payments.find_one({"sync_event_id": event.event_id}, {"_id": 1}):
                pay_info = OFFLINE_SYNC_WALKIN_KINDS[str(event.data["kind"])]
                await db.payments.insert_one(Payment(sync_event_id=event.event_id, name=str(event.data["name"]).strip(), label=pay_info[0], amount=pay_info[1], at=checkin_out["at"]).to_mongo())
            results.append({"event_id": event.event_id, "kind": event.kind, "status": "synced", "checkin": checkin_out})
        except Exception as error:
            detail = error.detail if isinstance(error, HTTPException) else "Could not sync this item. It remains saved on the tablet."
            results.append({"event_id": event.event_id, "kind": event.kind, "status": "error", "message": detail})
    return {"results": results}


class LookupIn(BaseModel):
    mobile: str
    birthday: str


@api.post("/members/lookup")
async def lookup(body: LookupIn, _: dict = Depends(get_current_user)):
    try:
        mobile = normalize_mobile(body.mobile)
    except ValueError as e:
        raise HTTPException(400, str(e))
    docs = await db.members.find({"mobile": mobile, "birthday": body.birthday}).sort("created_at", -1).to_list(20)
    if not docs:
        raise HTTPException(404, "No membership found for that mobile number and birthday")
    members = [Member.from_mongo(d) for d in docs]
    ids = [m.id for m in members]
    checkins = await db.checkins.find({"member_id": {"$in": ids}}).sort("at", -1).to_list(30)
    return {
        "members": [member_out(m) for m in members],
        "checkins": [CheckIn.from_mongo(c).model_dump() for c in checkins],
    }


# ---------- Admin ----------
async def get_member_or_404(member_id: str) -> Member:
    if not ObjectId.is_valid(member_id):
        raise HTTPException(404, "Member not found")
    doc = await db.members.find_one({"_id": ObjectId(member_id)})
    if not doc:
        raise HTTPException(404, "Member not found")
    return Member.from_mongo(doc)


@api.get("/admin/members")
async def admin_members(q: str = "", status: str = "all", _: dict = Depends(get_current_user)):
    query = {}
    if q:
        rx = {"$regex": re.escape(q), "$options": "i"}
        query["$or"] = [{"name": rx}, {"mobile": rx}, {"ref_code": rx}]
    docs = await db.members.find(query, {"signature": 0}).sort("created_at", -1).to_list(1000)
    out = [member_out(Member.from_mongo(d)) for d in docs]
    soon = (today_ph() + timedelta(days=7)).isoformat()
    if status == "expiring":
        out = [m for m in out if m["status"] == "active" and m["end_date"] and m["end_date"] <= soon]
    elif status != "all":
        out = [m for m in out if m["status"] == status]
    return out


@api.get("/admin/members/{member_id}")
async def admin_member(member_id: str, _: dict = Depends(get_current_user)):
    m = await get_member_or_404(member_id)
    return member_out(m, include_signature=True)


@api.patch("/admin/members/{member_id}")
async def update_member(member_id: str, body: MemberUpdateIn, _: dict = Depends(get_current_user)):
    member = await get_member_or_404(member_id)
    updates = {
        "name": body.name.strip(),
        "address": body.address.strip(),
        "mobile": body.mobile,
        "email": str(body.email).lower() if body.email else None,
        "birthday": body.birthday,
        "emergency": body.emergency.model_dump(),
        "sms_consent": body.sms_consent,
    }
    await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": updates, "$unset": {"email_status": ""}})
    # Keep names in past check-in and payment records consistent with the corrected member profile.
    await db.checkins.update_many({"member_id": member_id}, {"$set": {"name": updates["name"]}})
    await db.payments.update_many({"member_id": member_id}, {"$set": {"name": updates["name"]}})
    return member_out(await get_member_or_404(member_id))


async def activate_member(m: Member, tasks: BackgroundTasks, request: Request, sync_event_id: Optional[str] = None):
    member_id = m.id
    if sync_event_id:
        existing_payment = await db.payments.find_one({"sync_event_id": sync_event_id}, {"_id": 1})
        if existing_payment:
            return member_out(await get_member_or_404(member_id))
        if m.last_payment_sync_id == sync_event_id:
            now = m.paid_at or datetime.now(timezone.utc).isoformat()
            label = f"{m.plan_name}" + (" + Treadmill" if m.treadmill else "") + (" + 30 Days Coaching" if m.coaching else "")
            await db.payments.insert_one(Payment(sync_event_id=sync_event_id, member_id=member_id, name=m.name, label=label, amount=m.total, at=now).to_mongo())
            return member_out(await get_member_or_404(member_id))
    if m.status == "active" and effective_status(m) == "active" and not sync_event_id:
        raise HTTPException(400, "Membership is already active.")
    plan = PLAN_MAP[m.plan_id]
    today = today_ph()
    start = today
    if effective_status(m) == "active" and m.end_date:
        start = date.fromisoformat(m.end_date) + timedelta(days=1)
    end = start + timedelta(days=plan["duration_days"] - 1)
    now = datetime.now(timezone.utc).isoformat()
    updates = {"status": "active", "start_date": start.isoformat(), "end_date": end.isoformat(), "paid_at": now}
    if sync_event_id:
        updates["last_payment_sync_id"] = sync_event_id
    # Guard the transition with the state we read. Without this compare-and-set,
    # two staff clicks arriving together can both activate the same membership
    # and create two revenue rows.
    expected_state = {"_id": ObjectId(member_id), "status": m.status, "paid_at": m.paid_at}
    updated = await db.members.update_one(expected_state, {"$set": updates})
    if not updated.modified_count:
        if sync_event_id and await db.payments.find_one({"sync_event_id": sync_event_id}, {"_id": 1}):
            return member_out(await get_member_or_404(member_id))
        raise HTTPException(409, "This membership was updated by another request. Refresh the member list and try again.")
    pay = Payment(sync_event_id=sync_event_id, member_id=member_id, name=m.name, label=f"{m.plan_name}" + (" + Treadmill" if m.treadmill else "") + (" + 30 Days Coaching" if m.coaching else ""), amount=m.total, at=now)
    await db.payments.insert_one(pay.to_mongo())
    tasks.add_task(deliver_email, member_id, "activation", public_base(request))
    if m.sms_consent and sms.is_configured():
        tasks.add_task(deliver_sms, member_id, "activation")
    return member_out(await get_member_or_404(member_id))


class MarkPaidIn(BaseModel):
    sync_event_id: Optional[str] = Field(default=None, min_length=16, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")


@api.post("/admin/members/{member_id}/mark-paid")
async def mark_paid(member_id: str, request: Request, tasks: BackgroundTasks, body: MarkPaidIn = MarkPaidIn(), _: dict = Depends(get_current_user)):
    m = await get_member_or_404(member_id)
    return await activate_member(m, tasks, request, body.sync_event_id)


@api.post("/admin/members/{member_id}/checkin")
async def member_checkin(member_id: str, _: dict = Depends(get_current_user)):
    m = await get_member_or_404(member_id)
    if effective_status(m) != "active":
        raise HTTPException(400, "Membership is not active. Payment first — no payment, no gym.")
    c = CheckIn(member_id=member_id, name=m.name, kind="member", at=datetime.now(timezone.utc).isoformat())
    res = await db.checkins.insert_one(c.to_mongo())
    c.id = str(res.inserted_id)
    return c.model_dump()


@api.post("/admin/members/{member_id}/resend-email")
async def resend_email(member_id: str, request: Request, _: dict = Depends(get_current_user)):
    m = await get_member_or_404(member_id)
    if not m.email:
        raise HTTPException(400, "This member has no email on file.")
    if not emails.EMAIL_ENABLED or not REGISTRATION_EMAIL_ENABLED:
        raise HTTPException(503, "Registration email delivery is disabled. Enable it in backend/.env.")
    if not emails.is_configured():
        raise HTTPException(503, "SMTP is incomplete. Add the SMTP app password and sender settings in backend/.env.")
    last = (await db.members.find_one({"_id": ObjectId(member_id)}, {"email_resent_at": 1})).get("email_resent_at")
    now = datetime.now(timezone.utc)
    if last and now - datetime.fromisoformat(last) < timedelta(seconds=60):
        raise HTTPException(429, "Email was just sent. Please wait a minute before resending.")
    await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {"email_resent_at": now.isoformat()}})
    kind = "activation" if effective_status(m) == "active" else "registration"
    status = await deliver_email(member_id, kind, public_base(request))
    if status and status.endswith("failed"):
        raise HTTPException(502, "Email could not be sent right now. Please try again later.")
    return {"ok": True, "email": m.email, "kind": kind}


@api.post("/admin/members/{member_id}/resend-sms")
async def resend_sms(member_id: str, _: dict = Depends(get_current_user)):
    m = await get_member_or_404(member_id)
    if not m.sms_consent:
        raise HTTPException(400, "The member has not opted in to SMS updates.")
    if not sms.is_configured():
        raise HTTPException(503, "SMS delivery is not configured. Set up the SMS provider first.")
    last = (await db.members.find_one({"_id": ObjectId(member_id)}, {"sms_resent_at": 1})).get("sms_resent_at")
    now = datetime.now(timezone.utc)
    if last and now - datetime.fromisoformat(last) < timedelta(seconds=60):
        raise HTTPException(429, "An SMS was just sent. Please wait a minute before resending.")
    await db.members.update_one({"_id": ObjectId(member_id)}, {"$set": {"sms_resent_at": now.isoformat()}})
    kind = "activation" if effective_status(m) == "active" else "registration"
    status = await deliver_sms(member_id, kind)
    if status.endswith("failed"):
        raise HTTPException(502, "SMS could not be sent right now. Please try again later.")
    return {"ok": True, "mobile": m.mobile, "kind": kind, "status": status}


@api.delete("/admin/members/{member_id}")
async def delete_member(member_id: str, _: dict = Depends(get_current_user)):
    await get_member_or_404(member_id)
    await db.members.delete_one({"_id": ObjectId(member_id)})
    return {"ok": True}


# The front desk supports only regular-session going forward. Keep the removed
# type isolated to offline-sync compatibility so an already queued tablet sale
# can still upload after it reconnects; the online walk-in API rejects it.
WALKIN_KINDS = {"regular-session": ("Regular Session", 99)}
OFFLINE_SYNC_WALKIN_KINDS = {
    **WALKIN_KINDS,
    "weight-training": ("Weight Training (Coach)", 250),
}


class WalkInIn(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    kind: str


@api.post("/admin/walkins")
async def walkin(body: WalkInIn, _: dict = Depends(get_current_user)):
    if body.kind not in WALKIN_KINDS:
        raise HTTPException(400, "Unknown walk-in type")
    label, amount = WALKIN_KINDS[body.kind]
    now = datetime.now(timezone.utc).isoformat()
    c = CheckIn(name=body.name.strip(), kind=label, amount=amount, at=now)
    res = await db.checkins.insert_one(c.to_mongo())
    await db.payments.insert_one(Payment(name=c.name, label=label, amount=amount, at=now).to_mongo())
    c.id = str(res.inserted_id)
    return c.model_dump()


@api.get("/admin/checkins")
async def admin_checkins(_: dict = Depends(get_current_user)):
    docs = await db.checkins.find({}).sort("at", -1).to_list(50)
    return [CheckIn.from_mongo(d).model_dump() for d in docs]


@api.delete("/admin/checkins/{checkin_id}")
async def delete_checkin(checkin_id: str, _: dict = Depends(get_current_user)):
    if not ObjectId.is_valid(checkin_id):
        raise HTTPException(404, "Check-in record not found")
    checkin = await db.checkins.find_one({"_id": ObjectId(checkin_id)})
    if not checkin:
        raise HTTPException(404, "Check-in record not found")
    result = await db.checkins.delete_one({"_id": ObjectId(checkin_id)})
    if not result.deleted_count:
        raise HTTPException(404, "Check-in record not found")
    # A paid walk-in row is the dashboard's source record for that charge.
    # Remove its linked payment too when staff delete the walk-in/check-in entry.
    if checkin.get("kind") != "member" and int(checkin.get("amount", 0) or 0) > 0:
        if checkin.get("sync_event_id"):
            payment_query = {"sync_event_id": checkin["sync_event_id"]}
        else:
            payment_query = {
                "member_id": None,
                "name": checkin.get("name"),
                "label": checkin.get("kind"),
                "amount": checkin.get("amount"),
                "at": checkin.get("at"),
            }
        await db.payments.delete_many(payment_query)
    return {"ok": True}


@api.get("/admin/stats")
async def admin_stats(_: dict = Depends(get_current_user)):
    docs = await db.members.find({}, {"signature": 0}).to_list(5000)
    member_docs = [d for d in docs if not d.get("sample", False)]
    members = [member_out(Member.from_mongo(d)) for d in member_docs]
    t = today_ph()
    soon = (t + timedelta(days=7)).isoformat()
    # Count paid member charges only while their member still exists. A walk-in
    # payment counts only while its paid check-in row exists, so deleting a walk-
    # in/check-in also removes it from overview revenue.
    member_ids = [str(d["_id"]) for d in member_docs]

    def ph_date(iso: str) -> date:
        return datetime.fromisoformat(iso).astimezone(PH_TZ).date()

    monday = t - timedelta(days=t.weekday())
    prev_monday = monday - timedelta(days=7)
    month_start = t.replace(day=1)
    prev_month_end = month_start - timedelta(days=1)
    prev_month_start = prev_month_end.replace(day=1)
    year_start = t.replace(month=1, day=1)
    prev_year_start = year_start.replace(year=year_start.year - 1)
    next_year_start = year_start.replace(year=year_start.year + 1)

    def utc_iso(day: date) -> str:
        return datetime.combine(day, datetime.min.time(), PH_TZ).astimezone(timezone.utc).isoformat()

    payment_start = min(prev_year_start, prev_monday)
    payment_end = max(next_year_start, monday + timedelta(days=7))
    payment_range = {"$gte": utc_iso(payment_start), "$lt": utc_iso(payment_end)}
    revenue_query = {"at": payment_range, "$or": [{"member_id": {"$in": member_ids}}, {"member_id": None}]}
    payment_rows = [Payment.from_mongo(p) for p in await db.payments.find(revenue_query).to_list(100000)]
    walkin_checkins = await db.checkins.find(
        {"at": payment_range, "kind": {"$ne": "member"}, "amount": {"$gt": 0}},
        {"sync_event_id": 1, "name": 1, "kind": 1, "amount": 1, "at": 1},
    ).to_list(100000)
    payments = retain_current_revenue_payments(payment_rows, walkin_checkins, set(member_ids))

    # Older releases could create duplicate rows if two "mark paid" requests
    # raced. A member cannot buy the same plan twice on the same local calendar
    # day through this workflow, so collapse those legacy duplicates in overview
    # totals. Different plans/amounts and payments on different days still count.
    unique_payments = []
    seen_membership_charges = set()
    for payment in sorted(payments, key=lambda item: item.at):
        if payment.member_id:
            natural_key = (payment.member_id, ph_date(payment.at), payment.label, payment.amount)
            if natural_key in seen_membership_charges:
                continue
            seen_membership_charges.add(natural_key)
        unique_payments.append(payment)
    payments = unique_payments

    def total_between(start: date, end: date) -> int:
        return sum(p.amount for p in payments if start <= ph_date(p.at) < end)

    def buckets(start: date, count: int, step_days: int, label_format: Optional[str]):
        result = []
        for index in range(count):
            bucket_start = start + timedelta(days=index * step_days)
            bucket_end = bucket_start + timedelta(days=step_days)
            label = str(bucket_start.day) if label_format is None else bucket_start.strftime(label_format)
            result.append({"date": bucket_start.isoformat(), "label": label,
                           "amount": total_between(bucket_start, bucket_end)})
        return result

    week_data = buckets(monday, 7, 1, "%a")
    # A month view uses one bar per calendar day, so every payment date remains visible.
    month_days = (t.replace(day=28) + timedelta(days=4)).replace(day=1) - month_start
    month_data = buckets(month_start, month_days.days, 1, None)
    year_data = []
    for month_index in range(12):
        start = year_start.replace(month=month_index + 1, day=1)
        end = start.replace(year=start.year + 1, month=1) if month_index == 11 else start.replace(month=month_index + 2)
        year_data.append({"date": start.isoformat(), "label": start.strftime("%b"),
                          "amount": total_between(start, end)})

    revenue_periods = {
        "week": {"total": total_between(monday, monday + timedelta(days=7)),
                 "previous_total": total_between(prev_monday, monday), "data": week_data},
        "month": {"total": total_between(month_start, (month_start.replace(day=28) + timedelta(days=4)).replace(day=1)),
                  "previous_total": total_between(prev_month_start, month_start), "data": month_data},
        "year": {"total": total_between(year_start, next_year_start),
                 "previous_total": total_between(prev_year_start, year_start), "data": year_data},
    }
    revenue_today = total_between(t, t + timedelta(days=1))
    checkins_today = await db.checkins.count_documents({"at": {"$gte": datetime.combine(t, datetime.min.time(), PH_TZ).astimezone(timezone.utc).isoformat()}})
    return {
        "active": sum(1 for m in members if m["status"] == "active"),
        "pending": sum(1 for m in members if m["status"] == "pending"),
        "pending_amount": sum(m["total"] for m in members if m["status"] == "pending"),
        "expired": sum(1 for m in members if m["status"] == "expired"),
        "expiring_soon": sum(1 for m in members if m["status"] == "active" and m["end_date"] and m["end_date"] <= soon),
        "revenue_month": revenue_periods["month"]["total"],
        "revenue_today": revenue_today,
        "checkins_today": checkins_today,
        "revenue_periods": revenue_periods,
    }


@api.api_route("/qr/{token}.png", methods=["GET", "HEAD"])
async def qr_image(token: str):
    if not re.fullmatch(r"[A-Za-z0-9_-]{16,64}", token) or not await db.members.find_one({"qr_token": token}, {"_id": 1}):
        raise HTTPException(404, "QR not found")
    img = qrcode.make(f"VFIT:{token}", box_size=14, border=4)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(content=buf.getvalue(), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


class ScanIn(BaseModel):
    code: str = Field(min_length=3, max_length=200)


@api.post("/admin/scan")
async def scan(body: ScanIn, _: dict = Depends(get_current_user)):
    code = body.code.strip()
    token = code[5:] if code.upper().startswith("VFIT:") else code
    doc = await db.members.find_one({"$or": [{"qr_token": token}, {"ref_code": code.upper()}]}, {"signature": 0})
    if not doc:
        raise HTTPException(404, "QR code not recognised. Not a V-Fit member code.")
    m = Member.from_mongo(doc)
    status = effective_status(m)
    t = today_ph()
    days_left = (date.fromisoformat(m.end_date) - t).days + 1 if m.end_date and status == "active" else 0
    result = {"member": member_out(m), "status": status, "days_left": days_left,
              "expiring_soon": status == "active" and days_left <= 7, "checked_in": False, "already_checked_in": False}
    if status == "active":
        recent = await db.checkins.find_one({"member_id": m.id, "at": {"$gte": (datetime.now(timezone.utc) - timedelta(hours=2)).isoformat()}})
        if recent:
            result["already_checked_in"] = True
            result["checked_in_at"] = recent["at"]
        else:
            c = CheckIn(member_id=m.id, name=m.name, kind="member", at=datetime.now(timezone.utc).isoformat())
            await db.checkins.insert_one(c.to_mongo())
            result["checked_in"] = True
            result["checked_in_at"] = c.at
    return result


async def run_expiry_reminders(base: str):
    target = (today_ph() + timedelta(days=3)).isoformat()
    docs = await db.members.find({"status": "active", "end_date": target,
                                  "reminder_sent_for": {"$ne": target},
                                  "$or": [{"email": {"$ne": None}}, {"sms_consent": True}]}, {"_id": 1}).to_list(1000)
    for d in docs:
        await db.members.update_one({"_id": d["_id"]}, {"$set": {"reminder_sent_for": target}})
        m = await get_member_or_404(str(d["_id"]))
        if m.email:
            await deliver_email(str(d["_id"]), "reminder", base)
        if m.sms_consent and sms.is_configured():
            await deliver_sms(str(d["_id"]), "reminder")
    logger.info(f"Expiry reminders queued for {len(docs)} member(s) ending {target}")


@api.post("/cron/expiry-reminders")
async def cron_expiry_reminders(request: Request, tasks: BackgroundTasks):
    # Cron endpoints must ack 2xx immediately; enqueue/background the actual work.
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer ") or not hmac.compare_digest(auth[7:], os.environ["WEBHOOK_CRON_SECRET"]):
        raise HTTPException(401, "Unauthorized")
    try:
        envelope = await request.json()
    except Exception:
        envelope = {}
    if not isinstance(envelope, dict):
        raise HTTPException(400, "Invalid body")
    run_id = request.headers.get("X-Webhook-Id") or envelope.get("run_id") or f"manual-{datetime.now(timezone.utc).isoformat()}"
    try:
        await db.cron_runs.insert_one({"_id": run_id, "job": "expiry-reminders", "at": datetime.now(timezone.utc).isoformat()})
    except Exception:
        return {"ok": True, "duplicate": True}
    tasks.add_task(run_expiry_reminders, public_base(request))
    return {"ok": True, "accepted": True}


app.include_router(api)

cors_origins = {
    origin.strip().rstrip("/")
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
}
cors_origins.update({
    os.environ["FRONTEND_URL"].rstrip("/"),
    "https://localhost",
    "http://localhost",
})

app.add_middleware(
    CORSMiddleware,
    allow_origins=sorted(cors_origins),
    # The gym PC's private Wi-Fi address can change between networks. Keep
    # browser access available from this app's HTTP port on a 192.168/16 LAN.
    allow_origin_regex=r"^http://192\.168\.\d{1,3}\.\d{1,3}:3000$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


FRONTEND_BUILD_DIR = ROOT_DIR.parent / "frontend" / "build"


@app.get("/{frontend_path:path}", include_in_schema=False)
async def serve_frontend(frontend_path: str):
    """Serve the built single-page app and its APK from the same LAN port as the API."""
    if frontend_path == "api" or frontend_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not found")
    build_root = FRONTEND_BUILD_DIR.resolve()
    requested = (build_root / frontend_path).resolve()
    try:
        requested.relative_to(build_root)
    except ValueError:
        raise HTTPException(status_code=404, detail="Not found")
    target = requested if requested.is_file() else build_root / "index.html"
    if not target.is_file():
        raise HTTPException(status_code=503, detail="Frontend build is missing")
    return FileResponse(target)


# ---------- Startup ----------
async def seed_admin():
    email = os.environ["ADMIN_EMAIL"].lower()
    pwd = os.environ["ADMIN_PASSWORD"]
    existing = await db.users.find_one({"email": email})
    if existing is None:
        await db.users.insert_one({"email": email, "password_hash": hash_password(pwd), "name": "V-Fit Management",
                                   "role": "admin", "created_at": datetime.now(timezone.utc)})
    elif not verify_password(pwd, existing["password_hash"]):
        await db.users.update_one({"email": email}, {"$set": {"password_hash": hash_password(pwd)}})


async def seed_sample_members():
    if await db.members.count_documents({}) > 0:
        return
    t = today_ph()
    samples = [
        ("Juan Dela Cruz", "monthly", True, False, -10, "09171234567", "1995-03-14"),
        ("Maria Santos", "student-senior", False, False, -27, "09281234567", "2003-08-22"),
        ("Mark Villanueva", "3-months", False, True, -40, "09391234567", "1990-11-02"),
        ("Kristine Bautista", "6-months", False, False, -5, "09451234567", "1998-01-30"),
        ("Paolo Garcia", "monthly", False, False, -45, "09561234567", "1988-06-09"),
        ("Ana Reyes", "1-year", False, False, None, "09671234567", "2000-12-25"),
    ]
    for name, pid, tread, coach, start_off, mobile, bday in samples:
        plan = PLAN_MAP[pid]
        created = datetime.now(timezone.utc) - timedelta(days=abs(start_off or 0) + 1)
        m = Member(ref_code=new_ref(), name=name, address="Danao City, Cebu (sample)", mobile=mobile, birthday=bday,
                   qr_token=new_qr_token(), emergency=EmergencyContact(contact_person="Sample Contact", mobile="09170000000", address="Danao City, Cebu"),
                   plan_id=pid, plan_name=plan["name"], treadmill=tread and plan["treadmill_addon"], coaching=coach,
                   total=compute_total(pid, tread, coach), created_at=created.isoformat(), sample=True)
        if start_off is not None:
            s = t + timedelta(days=start_off)
            m.status = "active"
            m.start_date = s.isoformat()
            m.end_date = (s + timedelta(days=plan["duration_days"] - 1)).isoformat()
            paid = datetime.combine(s, datetime.min.time(), PH_TZ).replace(hour=9).astimezone(timezone.utc)
            m.paid_at = paid.isoformat()
        res = await db.members.insert_one(m.to_mongo())
        if m.paid_at:
            await db.payments.insert_one(Payment(member_id=str(res.inserted_id), name=name, label=plan["name"], amount=m.total, at=m.paid_at).to_mongo())
        if m.status == "active" and m.end_date >= t.isoformat():
            for back in (0, 1, 3):
                at = datetime.now(timezone.utc) - timedelta(days=back, hours=random.randint(1, 5))
                await db.checkins.insert_one(CheckIn(member_id=str(res.inserted_id), name=name, kind="member", at=at.isoformat()).to_mongo())
    for back in range(6):
        for _ in range(random.randint(2, 5)):
            at = datetime.now(timezone.utc) - timedelta(days=back, hours=random.randint(0, 6))
            label, amount = random.choice(list(WALKIN_KINDS.values()))
            await db.payments.insert_one(Payment(name="Walk-in (sample)", label=label, amount=amount, at=at.isoformat()).to_mongo())


@app.on_event("startup")
async def startup():
    await db.users.create_index("email", unique=True)
    await db.login_attempts.create_index("identifier")
    await db.members.create_index([("mobile", 1), ("birthday", 1)])
    await db.members.create_index("qr_token")
    await db.members.create_index("offline_id", unique=True, partialFilterExpression={"offline_id": {"$type": "string"}})
    await db.checkins.create_index("sync_event_id", unique=True, partialFilterExpression={"sync_event_id": {"$type": "string"}})
    await db.payments.create_index("sync_event_id", unique=True, partialFilterExpression={"sync_event_id": {"$type": "string"}})
    await seed_admin()
    if os.getenv("SEED_SAMPLE_DATA", "false").strip().lower() in {"1", "true", "yes", "on"}:
        await seed_sample_members()
    async for d in db.members.find({"qr_token": None}, {"_id": 1}):
        await db.members.update_one({"_id": d["_id"]}, {"$set": {"qr_token": new_qr_token()}})


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
