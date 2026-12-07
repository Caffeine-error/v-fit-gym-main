import { Capacitor } from "@capacitor/core";
import { CapacitorSQLite, SQLiteConnection } from "@capacitor-community/sqlite";
import { sendTabletCheckinSms, sendTabletRegistrationMessages } from "@/lib/tabletNotifications";

const DATABASE = "vfit_gym_tablet";
const SESSION_KEY = "vfit-tablet-session";
const SESSION_MS = 8 * 60 * 60 * 1000;
const sqlite = new SQLiteConnection(CapacitorSQLite);
let databasePromise;
const memberCheckinQueues = new Map();

export const isTabletLocalMode = () => Capacitor.getPlatform() === "android";

export async function tabletDb() {
  if (!isTabletLocalMode()) throw new Error("Tablet SQLite is only available inside the Android app.");
  if (!databasePromise) {
    databasePromise = (async () => {
      await sqlite.checkConnectionsConsistency();
      const exists = await sqlite.isConnection(DATABASE, false);
      const db = exists.result
        ? await sqlite.retrieveConnection(DATABASE, false)
        : await sqlite.createConnection(DATABASE, false, "no-encryption", 1, false);
      if (!(await db.isDBOpen()).result) await db.open();
      await db.execute(`
        CREATE TABLE IF NOT EXISTS members (id TEXT PRIMARY KEY, ref_code TEXT NOT NULL UNIQUE, qr_token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS checkins (id TEXT PRIMARY KEY, member_id TEXT, name TEXT NOT NULL, kind TEXT NOT NULL, amount INTEGER NOT NULL DEFAULT 0, at TEXT NOT NULL, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS payments (id TEXT PRIMARY KEY, member_id TEXT, checkin_id TEXT, name TEXT NOT NULL, label TEXT NOT NULL, amount INTEGER NOT NULL, at TEXT NOT NULL, data TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS local_admin (email TEXT PRIMARY KEY, salt TEXT NOT NULL, password_hash TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS idx_members_created ON members(created_at);
        CREATE INDEX IF NOT EXISTS idx_checkins_at ON checkins(at);
        CREATE INDEX IF NOT EXISTS idx_payments_at ON payments(at);
      `);
      return db;
    })().catch((error) => { databasePromise = null; throw error; });
  }
  return databasePromise;
}

const randomHex = (length) => Array.from(crypto.getRandomValues(new Uint8Array(length)), (n) => n.toString(16).padStart(2, "0")).join("");
const uid = () => crypto.randomUUID ? crypto.randomUUID() : randomHex(16);
const rows = async (sql, values = []) => (await (await tabletDb()).query(sql, values)).values || [];
const run = async (sql, values = []) => (await tabletDb()).run(sql, values);
const json = (value) => JSON.stringify(value);
const parseRows = (items) => items.map((item) => JSON.parse(item.data));
const getMember = async (id, includeSignature = true) => {
  const record = (await rows("SELECT data FROM members WHERE id = ?", [id]))[0];
  if (!record) return null;
  const member = JSON.parse(record.data);
  if (!includeSignature) delete member.signature;
  return member;
};
const saveMember = async (member) => {
  await run("INSERT OR REPLACE INTO members (id, ref_code, qr_token, created_at, data) VALUES (?, ?, ?, ?, ?)", [member.id, member.ref_code, member.qr_token, member.created_at, json(member)]);
  return member;
};
const isDeliveryDone = (channel, status) => status === "sent" || status === "not requested" || status === "historical record" || (channel === "sms" && status === "accepted");
const ensureNotificationStatuses = (member) => {
  if (member.notification_statuses) return member.notification_statuses;
  // Older tablet builds only kept a single status pair. Active members had
  // those fields reset on payment, so treat their existing history as done
  // rather than replaying old registration messages on every login.
  if (member.status === "active" || member.paid_at) {
    member.notification_statuses = {
      registration: { email: "sent", sms: member.sms_consent ? "accepted" : "not requested" },
      activation: { email: "sent", sms: member.sms_consent ? "accepted" : "not requested" },
    };
  } else {
    member.notification_statuses = {
      registration: {
        email: member.email ? (member.email_status || "queued") : "not requested",
        sms: member.sms_consent ? (member.sms_status || "queued") : "not requested",
      },
    };
  }
  return member.notification_statuses;
};
const deliverMemberMessages = async (member, channels = {}) => {
  const stage = channels.stage || (member.paid_at ? "activation" : "registration");
  const statuses = ensureNotificationStatuses(member);
  statuses[stage] ||= { email: member.email ? "queued" : "not requested", sms: member.sms_consent ? "queued" : "not requested" };
  try {
    const delivery = await sendTabletRegistrationMessages(member, { ...channels, stage });
    if (!channels.smsOnly) {
      member.email_status = delivery.emailStatus || "not sent";
      statuses[stage].email = member.email_status;
    }
    if (!channels.emailOnly) {
      member.sms_status = delivery.smsStatus || "not sent";
      statuses[stage].sms = member.sms_status;
    }
  } catch (error) {
    if (!channels.smsOnly) {
      member.email_status = `failed: ${error.message || "delivery failed"}`;
      statuses[stage].email = member.email_status;
    }
    if (!channels.emailOnly) {
      member.sms_status = member.sms_consent ? `failed: ${error.message || "delivery failed"}` : "not requested";
      statuses[stage].sms = member.sms_status;
    }
  }
  await saveMember(member);
  return member;
};
const getMembers = async () => parseRows(await rows("SELECT data FROM members ORDER BY created_at DESC"));
const getCheckins = async () => parseRows(await rows("SELECT data FROM checkins ORDER BY at DESC"));
const nowIso = () => new Date().toISOString();
const phDay = (date = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
const statusOf = (member) => member.status === "active" && member.end_date && member.end_date < phDay() ? "expired" : member.status;
const plans = [
  { id: "regular-session", name: "Regular Session", price: 99, unit: "/ session", duration_days: 1, treadmill_addon: false, tag: null, notes: [] },
  { id: "monthly", name: "Monthly", price: 899, unit: "/ month", duration_days: 30, treadmill_addon: true, tag: null, notes: ["(+50 Treadmill)"] },
  { id: "student-senior", name: "Student/Senior Rates", price: 799, unit: "/ month", duration_days: 30, treadmill_addon: true, tag: null, notes: ["(+50 Treadmill)", "No Valid ID No Discount"] },
  { id: "2-months", name: "2 Months", price: 1800, unit: "", duration_days: 60, treadmill_addon: true, tag: "Hot Deals", notes: ["(+50 Treadmill)"] },
  { id: "3-months", name: "3 Months", price: 2500, unit: "", duration_days: 90, treadmill_addon: true, tag: null, notes: ["(+50 Treadmill)"] },
  { id: "6-months", name: "6 Months Membership", price: 4800, unit: "", duration_days: 180, treadmill_addon: false, tag: null, notes: ["FREE WiFi", "FREE Treadmill"] },
  { id: "1-year", name: "1 Year Membership", price: 9500, unit: "", duration_days: 365, treadmill_addon: false, tag: null, notes: ["FREE WiFi", "FREE Treadmill"] },
];
const planById = Object.fromEntries(plans.map((plan) => [plan.id, plan]));
const normalizeMobile = (input) => {
  let digits = String(input || "").replace(/\D/g, "");
  if (digits.startsWith("63") && digits.length === 12) digits = `0${digits.slice(2)}`;
  if (!/^09\d{9}$/.test(digits)) throw new Error("Enter a valid Philippine mobile number.");
  return digits;
};
const randomCode = (length) => {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (value) => alphabet[value % alphabet.length]).join("");
};
const dayFromIso = (iso) => new Date(`${iso}T12:00:00+08:00`);
const addDays = (iso, count) => { const date = dayFromIso(iso); date.setDate(date.getDate() + count); return phDay(date); };
const recordCheckin = async ({ id = uid(), member_id = null, name, kind, amount = 0, at = nowIso() }) => {
  const checkin = { id, member_id, name, kind, amount, at };
  await run("INSERT INTO checkins (id, member_id, name, kind, amount, at, data) VALUES (?, ?, ?, ?, ?, ?, ?)", [id, member_id, name, kind, amount, at, json(checkin)]);
  return checkin;
};
const recordPayment = async ({ id = uid(), member_id = null, checkin_id = null, name, label, amount, at = nowIso() }) => {
  const payment = { id, member_id, name, label, amount, at };
  await run("INSERT INTO payments (id, member_id, checkin_id, name, label, amount, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", [id, member_id, checkin_id, name, label, amount, at, json(payment)]);
  return payment;
};

async function hashPassword(password, salt) {
  if (!crypto.subtle) throw new Error("Secure password hashing is unavailable on this Android version.");
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: Uint8Array.from(salt.match(/../g), (byte) => parseInt(byte, 16)), iterations: 210000 }, key, 256);
  return Array.from(new Uint8Array(bits), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hasTabletAdmin() {
  return (await rows("SELECT email FROM local_admin LIMIT 1")).length > 0;
}

export async function setupTabletAdmin(email, password) {
  if (await hasTabletAdmin()) throw new Error("This tablet already has a staff account.");
  if (password.length < 10) throw new Error("Choose a password with at least 10 characters.");
  const normalizedEmail = email.trim().toLowerCase();
  const salt = randomHex(24);
  await run("INSERT INTO local_admin (email, salt, password_hash) VALUES (?, ?, ?)", [normalizedEmail, salt, await hashPassword(password, salt)]);
  await setTabletSession({ email: normalizedEmail, role: "admin" });
  return { email: normalizedEmail, role: "admin", local: true };
}

export async function tabletLogin(email, password) {
  const normalizedEmail = email.trim().toLowerCase();
  const account = (await rows("SELECT email, salt, password_hash FROM local_admin WHERE email = ?", [normalizedEmail]))[0];
  if (!account || await hashPassword(password, account.salt) !== account.password_hash) throw new Error("Email or password is incorrect.");
  await setTabletSession({ email: normalizedEmail, role: "admin" });
  return { email: normalizedEmail, role: "admin", local: true };
}

async function setTabletSession(user) {
  window.localStorage.setItem(SESSION_KEY, json({ ...user, expires_at: Date.now() + SESSION_MS }));
}

export async function getTabletSession() {
  await tabletDb();
  try {
    const session = JSON.parse(window.localStorage.getItem(SESSION_KEY) || "null");
    if (session?.email && session.expires_at > Date.now()) return { email: session.email, role: session.role, local: true };
  } catch { /* A missing or damaged local session means staff must sign in again. */ }
  window.localStorage.removeItem(SESSION_KEY);
  return false;
}

export async function tabletLogout() { window.localStorage.removeItem(SESSION_KEY); }

export async function handleTabletApi(config) {
  const url = new URL(config.url, config.baseURL || window.location.origin);
  const path = url.pathname.replace(/^.*\/api(?=\/|$)/, "") || "/";
  const method = (config.method || "get").toLowerCase();
  const body = typeof config.data === "string" ? JSON.parse(config.data || "{}") : (config.data || {});
  const params = config.params || Object.fromEntries(url.searchParams.entries());
  const members = () => getMembers();
  const notFound = () => { const error = new Error("Record not found."); error.status = 404; throw error; };

  if (path === "/plans" && method === "get") return { plans, treadmill_addon: 50, email_enabled: false, sms_enabled: false, tablet_local: true };
  if (path === "/auth/me" && method === "get") return getTabletSession();
  if (path === "/auth/logout" && method === "post") { await tabletLogout(); return { ok: true }; }
  if (path === "/admin/members" && method === "get") {
    const term = String(params.q || "").trim().toLowerCase();
    const filter = String(params.status || "all");
    const soon = addDays(phDay(), 7);
    return (await members()).filter((member) => {
      member.status = statusOf(member);
      const matchesTerm = !term || [member.name, member.mobile, member.ref_code].some((value) => String(value || "").toLowerCase().includes(term));
      const matchesStatus = filter === "all" || member.status === filter || (filter === "expiring" && member.status === "active" && member.end_date && member.end_date <= soon);
      return matchesTerm && matchesStatus;
    }).map((member) => { delete member.signature; return member; });
  }
  if (path === "/admin/members/import-old" && method === "post") {
    const plan = planById[body.plan_id];
    const registrationDate = String(body.registration_date || "");
    if (!body.agreed) { const error = new Error("The signed waiver is required."); error.status = 400; throw error; }
    if (!plan) { const error = new Error("Unknown membership plan."); error.status = 400; throw error; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(registrationDate) || registrationDate > phDay() || Number.isNaN(Date.parse(`${registrationDate}T12:00:00+08:00`))) {
      const error = new Error("Enter a valid historical registration date that is not in the future."); error.status = 400; throw error;
    }
    const id = uid();
    const qr_token = randomCode(32);
    const historicalAt = `${registrationDate}T12:00:00+08:00`;
    const total = plan.price + (body.treadmill && plan.treadmill_addon ? 50 : 0);
    const endDate = addDays(registrationDate, Number(plan.duration_days || 1) - 1);
    const status = endDate < phDay() ? "expired" : "active";
    const member = {
      id, ref_code: `VF-${randomCode(6)}`, qr_token,
      name: String(body.name || "").trim(), address: String(body.address || "").trim(), mobile: normalizeMobile(body.mobile),
      email: String(body.email || "").trim().toLowerCase(), birthday: body.birthday, signature: body.signature || null, emergency: body.emergency,
      plan_id: plan.id, plan_name: plan.name, treadmill: Boolean(body.treadmill && plan.treadmill_addon), coaching: false, total,
      status, start_date: registrationDate, end_date: endDate, paid_at: historicalAt, registration_date: registrationDate,
      created_at: historicalAt, sms_consent: Boolean(body.sms_consent), email_status: "historical record", sms_status: "historical record", tablet_local: true, legacy_import: true,
      notification_statuses: { registration: { email: "historical record", sms: "historical record" }, activation: { email: "historical record", sms: "historical record" } },
    };
    await saveMember(member);
    try {
      await recordPayment({ member_id: member.id, name: member.name, label: `${member.plan_name}${member.treadmill ? " + Treadmill" : ""}`, amount: total, at: historicalAt });
    } catch (error) {
      await run("DELETE FROM members WHERE id = ?", [member.id]);
      throw error;
    }
    const emailStage = status === "active" ? "activation" : "historical";
    member.notification_statuses[emailStage] = {
      email: member.email ? "queued" : "not requested",
      sms: "historical record",
    };
    await saveMember(member);
    return deliverMemberMessages(member, { stage: emailStage, emailOnly: true });
  }
  let match = path.match(/^\/admin\/members\/([^/]+)(?:\/(mark-paid|checkin|resend-sms|resend-email))?$/);
  if (match) {
    const [, memberId, action] = match;
    const member = await getMember(decodeURIComponent(memberId), !action);
    if (!member) notFound();
    member.status = statusOf(member);
    if (!action && method === "get") return member;
    if (!action && method === "patch") {
      Object.assign(member, { name: body.name.trim(), address: body.address.trim(), mobile: normalizeMobile(body.mobile), email: body.email ? body.email.trim().toLowerCase() : null, birthday: body.birthday, emergency: body.emergency, sms_consent: Boolean(body.sms_consent) });
      await saveMember(member);
      const checkins = await getCheckins();
      for (const checkin of checkins.filter((row) => row.member_id === memberId)) {
        checkin.name = member.name;
        await run("UPDATE checkins SET name = ?, data = ? WHERE id = ?", [checkin.name, json(checkin), checkin.id]);
      }
      return member;
    }
    if (action === "mark-paid" && method === "post") {
      if (member.status === "active") { const error = new Error("Membership is already active."); error.status = 400; throw error; }
      const plan = planById[member.plan_id];
      if (!plan) throw new Error("Membership plan was not found.");
      const start = member.status === "expired" && member.end_date ? addDays(member.end_date, 1) : phDay();
      const end = addDays(start, Number(plan.duration_days || 1) - 1);
      const paidAt = nowIso();
      ensureNotificationStatuses(member);
      member.notification_statuses.activation = { email: member.email ? "queued" : "not requested", sms: member.sms_consent ? "queued" : "not requested" };
      Object.assign(member, { status: "active", start_date: start, end_date: end, paid_at: paidAt });
      await saveMember(member);
      await recordPayment({ member_id: member.id, name: member.name, label: `${member.plan_name}${member.treadmill ? " + Treadmill" : ""}${member.coaching ? " + 30 Days Coaching" : ""}`, amount: member.total, at: paidAt });
      return deliverMemberMessages(member, { stage: "activation" });
    }
    if (action === "checkin" && method === "post") return recordMemberCheckin(member);
    if ((action === "resend-sms" || action === "resend-email") && method === "post") {
      const stage = member.legacy_import && member.status !== "active" ? "historical" : member.paid_at ? "activation" : "registration";
      const updated = await deliverMemberMessages(member, { stage, smsOnly: action === "resend-sms", emailOnly: action === "resend-email" });
      return updated;
    }
    if (!action && method === "delete") {
      await run("DELETE FROM members WHERE id = ?", [memberId]);
      return { ok: true };
    }
  }
  if (path === "/registrations" && method === "post") {
    const plan = planById[body.plan_id];
    if (!body.agreed) { const error = new Error("You must agree to the Waiver and Release."); error.status = 400; throw error; }
    if (!plan) { const error = new Error("Unknown membership plan."); error.status = 400; throw error; }
    const id = uid();
    const qr_token = randomCode(32);
    const member = {
      id, ref_code: `VF-${randomCode(6)}`, qr_token, name: String(body.name || "").trim(), address: String(body.address || "").trim(), mobile: normalizeMobile(body.mobile),
      email: String(body.email || "").trim().toLowerCase(), birthday: body.birthday, signature: body.signature || null, emergency: body.emergency,
      plan_id: plan.id, plan_name: plan.name, treadmill: Boolean(body.treadmill && plan.treadmill_addon), coaching: false,
      total: plan.price + (body.treadmill && plan.treadmill_addon ? 50 : 0), status: "pending", start_date: null, end_date: null, paid_at: null,
      created_at: nowIso(), sms_consent: Boolean(body.sms_consent), email_status: "not sent in tablet-only mode", sms_status: body.sms_consent ? "not sent in tablet-only mode" : "not requested", tablet_local: true,
      notification_statuses: { registration: { email: body.email ? "queued" : "not requested", sms: body.sms_consent ? "queued" : "not requested" } },
    };
    await saveMember(member);
    return deliverMemberMessages(member);
  }
  if (path === "/admin/notifications/retry" && method === "post") {
    const allMembers = await members();
    let sent = 0;
    let attempted = 0;
    for (const member of allMembers) {
      const statuses = ensureNotificationStatuses(member);
      const stages = Object.keys(statuses);
      for (const stage of stages) {
        const state = statuses[stage];
        const emailPending = !isDeliveryDone("email", state.email) && Boolean(member.email);
        const smsPending = !isDeliveryDone("sms", state.sms) && Boolean(member.sms_consent);
        if (!emailPending && !smsPending) continue;
        attempted += 1;
        const updated = await deliverMemberMessages(member, { stage, smsOnly: !emailPending, emailOnly: !smsPending });
        const updatedState = updated.notification_statuses[stage];
        if ((emailPending && isDeliveryDone("email", updatedState.email)) || (smsPending && isDeliveryDone("sms", updatedState.sms))) sent += 1;
      }
      await saveMember(member);
    }
    return { ok: true, attempted, sent, message: attempted ? `Checked ${attempted} pending notification(s).` : "No pending notifications." };
  }
  if (path === "/admin/checkins" && method === "get") return (await getCheckins()).slice(0, 50);
  match = path.match(/^\/admin\/checkins\/([^/]+)$/);
  if (match && method === "delete") {
    const id = decodeURIComponent(match[1]);
    const checkin = (await rows("SELECT data FROM checkins WHERE id = ?", [id]))[0];
    if (!checkin) notFound();
    await run("DELETE FROM checkins WHERE id = ?", [id]);
    await run("DELETE FROM payments WHERE checkin_id = ?", [id]);
    return { ok: true };
  }
  if (path === "/admin/walkins" && method === "post") {
    if (body.kind !== "regular-session") { const error = new Error("Unknown walk-in type."); error.status = 400; throw error; }
    const name = String(body.name || "").trim();
    if (name.length < 2) { const error = new Error("Enter the walk-in name."); error.status = 400; throw error; }
    const at = nowIso();
    const checkin = await recordCheckin({ name, kind: "Regular Session", amount: 99, at });
    await recordPayment({ checkin_id: checkin.id, name, label: "Regular Session", amount: 99, at });
    return checkin;
  }
  if (path === "/admin/scan" && method === "post") {
    const code = String(body.code || "").trim();
    const token = code.toUpperCase().startsWith("VFIT:") ? code.slice(5) : code;
    const member = (await members()).find((row) => row.qr_token === token || row.ref_code.toUpperCase() === code.toUpperCase());
    if (!member) { const error = new Error("QR code not recognised. Not a V-Fit member code."); error.status = 404; throw error; }
    member.status = statusOf(member);
    const daysLeft = member.status === "active" && member.end_date ? Math.max(0, Math.ceil((dayFromIso(member.end_date) - dayFromIso(phDay())) / 86400000) + 1) : 0;
    const result = { member, status: member.status, days_left: daysLeft, expiring_soon: member.status === "active" && daysLeft <= 7, checked_in: false, already_checked_in: false };
    if (member.status === "active") {
      const checkin = await recordMemberCheckin(member);
      result.already_checked_in = Boolean(checkin.already_checked_in);
      result.checked_in = !result.already_checked_in;
      result.checked_in_at = checkin.at;
      result.sms_status = checkin.sms_status;
    }
    return result;
  }
  if (path === "/admin/stats" && method === "get") return createStats();
  if (path === "/members/lookup" && method === "post") {
    const mobile = normalizeMobile(body.mobile);
    const found = (await members()).filter((member) => member.mobile === mobile && member.birthday === body.birthday).sort((a, b) => b.created_at.localeCompare(a.created_at));
    if (!found.length) { const error = new Error("No membership found for that mobile number and birthday."); error.status = 404; throw error; }
    const checkins = (await getCheckins()).filter((item) => found.some((member) => member.id === item.member_id)).slice(0, 30);
    return { members: found.map(({ signature, ...member }) => member), checkins };
  }
  const error = new Error(`This tablet does not provide ${method.toUpperCase()} ${path}.`);
  error.status = 404;
  throw error;
}

function recordMemberCheckin(member) {
  const previous = memberCheckinQueues.get(member.id) || Promise.resolve();
  const next = previous.catch(() => {}).then(() => recordMemberCheckinOnce(member));
  memberCheckinQueues.set(member.id, next);
  return next.finally(() => {
    if (memberCheckinQueues.get(member.id) === next) memberCheckinQueues.delete(member.id);
  });
}

async function recordMemberCheckinOnce(member) {
  if (statusOf(member) !== "active") { const error = new Error("Membership is not active. Payment first — no payment, no gym."); error.status = 400; throw error; }
  const today = phDay();
  const existing = (await getCheckins()).find((row) => row.member_id === member.id && phDay(new Date(row.at)) === today);
  if (existing) return { ...existing, already_checked_in: true };
  const checkin = await recordCheckin({ member_id: member.id, name: member.name, kind: "member", amount: 0 });
  if (!member.sms_consent) {
    checkin.sms_status = "not requested";
    await run("UPDATE checkins SET data = ? WHERE id = ?", [json(checkin), checkin.id]);
    return checkin;
  }

  checkin.sms_status = "queued";
  await run("UPDATE checkins SET data = ? WHERE id = ?", [json(checkin), checkin.id]);
  try {
    const delivery = await sendTabletCheckinSms(member);
    checkin.sms_status = delivery.smsStatus || "not sent";
  } catch (error) {
    checkin.sms_status = `failed: ${error.message || "delivery failed"}`;
  }
  await run("UPDATE checkins SET data = ? WHERE id = ?", [json(checkin), checkin.id]);
  return checkin;
}

async function createStats() {
  const allMembers = (await getMembers()).filter((member) => !member.sample);
  allMembers.forEach((member) => { member.status = statusOf(member); });
  const ids = new Set(allMembers.map((member) => member.id));
  const checkins = await getCheckins();
  // Membership revenue comes from confirmed payment records. Walk-in revenue
  // comes from the extant paid walk-in check-in itself (the canonical source
  // of whether that visit was paid). This prevents orphaned payment rows from
  // contributing revenue after their walk-in record was removed.
  const memberPayments = parseRows(await rows("SELECT data FROM payments ORDER BY at ASC"))
    .filter((payment) => payment.member_id && ids.has(payment.member_id));
  const walkinPayments = checkins
    .filter((item) => !item.member_id && item.kind === "Regular Session" && Number(item.amount) > 0)
    .map((item) => ({ id: item.id, name: item.name, label: item.kind, amount: item.amount, at: item.at }));
  const payments = [...memberPayments, ...walkinPayments];
  const dateOf = (iso) => phDay(new Date(iso));
  const unique = [];
  const seen = new Set();
  for (const payment of payments) {
    if (payment.member_id) {
      const key = `${payment.member_id}|${dateOf(payment.at)}|${payment.label}|${payment.amount}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    unique.push(payment);
  }
  const today = phDay();
  const todayDate = dayFromIso(today);
  const weekStart = new Date(todayDate); weekStart.setDate(weekStart.getDate() - ((weekStart.getDay() + 6) % 7));
  const week = phDay(weekStart);
  const previousWeek = addDays(week, -7);
  const month = `${today.slice(0, 7)}-01`;
  const previousMonth = addDays(month, -1).slice(0, 7) + "-01";
  const year = `${today.slice(0, 4)}-01-01`;
  const previousYear = `${Number(today.slice(0, 4)) - 1}-01-01`;
  const monthEnd = addDays(`${today.slice(0, 7)}-${new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate()}`, 1);
  const yearEnd = `${Number(today.slice(0, 4)) + 1}-01-01`;
  const sumBetween = (start, end) => unique.filter((payment) => dateOf(payment.at) >= start && dateOf(payment.at) < end).reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
  const bucketDays = (start, count, format) => Array.from({ length: count }, (_, index) => {
    const date = addDays(start, index);
    return { date, label: format === "weekday" ? new Date(`${date}T12:00:00+08:00`).toLocaleDateString("en-US", { weekday: "short", timeZone: "Asia/Manila" }) : String(Number(date.slice(-2))), amount: sumBetween(date, addDays(date, 1)) };
  });
  const daysInMonth = Number(monthEnd.slice(-2)) === 1 ? new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate() : new Date(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0).getDate();
  const yearData = Array.from({ length: 12 }, (_, index) => {
    const start = `${today.slice(0, 4)}-${String(index + 1).padStart(2, "0")}-01`;
    const end = index === 11 ? yearEnd : `${today.slice(0, 4)}-${String(index + 2).padStart(2, "0")}-01`;
    return { date: start, label: new Date(`${start}T12:00:00+08:00`).toLocaleDateString("en-US", { month: "short", timeZone: "Asia/Manila" }), amount: sumBetween(start, end) };
  });
  const endSoon = addDays(today, 7);
  const memberStatus = (status) => allMembers.filter((member) => member.status === status).length;
  const todayCheckins = checkins.filter((item) => dateOf(item.at) === today).length;
  return {
    active: memberStatus("active"), pending: memberStatus("pending"), pending_amount: allMembers.filter((member) => member.status === "pending").reduce((sum, member) => sum + Number(member.total || 0), 0),
    expired: memberStatus("expired"), expiring_soon: allMembers.filter((member) => member.status === "active" && member.end_date && member.end_date <= endSoon).length,
    revenue_month: sumBetween(month, monthEnd), revenue_today: sumBetween(today, addDays(today, 1)), checkins_today: todayCheckins,
    revenue_periods: {
      week: { total: sumBetween(week, addDays(week, 7)), previous_total: sumBetween(previousWeek, week), data: bucketDays(week, 7, "weekday") },
      month: { total: sumBetween(month, monthEnd), previous_total: sumBetween(previousMonth, month), data: bucketDays(month, daysInMonth) },
      year: { total: sumBetween(year, yearEnd), previous_total: sumBetween(previousYear, year), data: yearData },
    },
  };
}
