const DB_NAME = "vfit-offline-v1";
const DB_VERSION = 1;
const STORES = { members: "members", checkins: "checkins", outbox: "outbox", settings: "settings" };

function notifyQueueChanged() {
  window.dispatchEvent(new Event("vfit-offline-queue-changed"));
}

let databasePromise;

function database() {
  if (!("indexedDB" in window)) return Promise.reject(new Error("Offline storage is unavailable on this device."));
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORES.members)) db.createObjectStore(STORES.members, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORES.checkins)) db.createObjectStore(STORES.checkins, { keyPath: "id" });
        if (!db.objectStoreNames.contains(STORES.outbox)) db.createObjectStore(STORES.outbox, { keyPath: "event_id" });
        if (!db.objectStoreNames.contains(STORES.settings)) db.createObjectStore(STORES.settings, { keyPath: "key" });
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error || new Error("Could not open offline storage."));
    });
  }
  return databasePromise;
}

async function run(storeName, mode, operation) {
  const db = await database();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    let result;
    try { result = operation(store); } catch (error) { reject(error); return; }
    tx.oncomplete = () => Promise.resolve(result).then(resolve, reject);
    tx.onerror = () => reject(tx.error || new Error("Offline storage operation failed."));
    tx.onabort = () => reject(tx.error || new Error("Offline storage operation was cancelled."));
  });
}

const all = (store) => new Promise((resolve, reject) => {
  const req = store.getAll();
  req.onsuccess = () => resolve(req.result || []);
  req.onerror = () => reject(req.error);
});
const get = (store, key) => new Promise((resolve, reject) => {
  const req = store.get(key);
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
const put = (store, value) => store.put(value);
const remove = (store, key) => store.delete(key);

export async function cachePlans(plans) {
  await run(STORES.settings, "readwrite", (store) => put(store, { key: "plans", value: plans, cached_at: new Date().toISOString() }));
}

export async function getCachedPlans() {
  const record = await run(STORES.settings, "readonly", (store) => get(store, "plans"));
  return record?.value || null;
}

export async function cacheMembers(members) {
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.members, "readwrite");
    const store = tx.objectStore(STORES.members);
    const request = store.getAll();
    request.onsuccess = () => {
      request.result.filter((member) => member.offline_state !== "queued").forEach((member) => store.delete(member.id));
      members.forEach((member) => store.put({ ...member, offline_state: "synced" }));
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not cache the member list."));
  });
}

export async function cacheSetting(key, value) {
  await run(STORES.settings, "readwrite", (store) => put(store, { key, value, cached_at: new Date().toISOString() }));
}

export async function getCachedSetting(key) {
  const record = await run(STORES.settings, "readonly", (store) => get(store, key));
  return record?.value ?? null;
}

export async function getCachedMembers() {
  return run(STORES.members, "readonly", all);
}

export async function getCachedMemberByCode(code) {
  const normalized = String(code || "").trim();
  const token = normalized.toUpperCase().startsWith("VFIT:") ? normalized.slice(5) : normalized;
  const members = await getCachedMembers();
  return members.find((member) => member.qr_token === token || member.ref_code?.toUpperCase() === normalized.toUpperCase()) || null;
}

export async function pendingEvents() {
  return (await run(STORES.outbox, "readonly", all)).sort((a, b) => a.created_at.localeCompare(b.created_at));
}

export async function pendingEventCount() {
  return (await pendingEvents()).length;
}

function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return `${Date.now()}-${Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) => n.toString(16).padStart(2, "0")).join("")}`;
}

function randomCode(length) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, (n) => alphabet[n % alphabet.length]).join("");
}

export async function saveOfflineRegistration(payload, planData) {
  const plan = planData?.plans?.find((item) => item.id === payload.plan_id);
  if (!plan) throw new Error("Cached plan options are missing. Connect once and load the plans before registering offline.");
  const eventId = uid();
  const createdAt = new Date().toISOString();
  const member = {
    id: `local:${eventId}`, offline_id: eventId, ref_code: `VF-${randomCode(6)}`,
    name: payload.name.trim(), address: payload.address.trim(), mobile: payload.mobile,
    email: payload.email, birthday: payload.birthday, signature: payload.signature,
    qr_token: randomCode(32), emergency: payload.emergency, plan_id: plan.id,
    plan_name: plan.name, treadmill: Boolean(payload.treadmill && plan.treadmill_addon), coaching: false,
    total: plan.price + (payload.treadmill && plan.treadmill_addon ? planData.treadmill_addon : 0),
    status: "pending", start_date: null, end_date: null, paid_at: null, created_at: createdAt,
    sms_consent: Boolean(payload.sms_consent), sms_status: "waiting for sync",
    email_status: "waiting for sync", offline_state: "queued",
  };
  const event = { event_id: eventId, kind: "registration", created_at: createdAt, data: { ...payload, offline_id: eventId, offline_ref_code: member.ref_code, offline_qr_token: member.qr_token } };
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.members, STORES.outbox], "readwrite");
    tx.objectStore(STORES.members).put(member);
    tx.objectStore(STORES.outbox).put(event);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not save the offline registration."));
    tx.onabort = () => reject(tx.error || new Error("Offline registration was cancelled."));
  });
  notifyQueueChanged();
  return member;
}

export async function saveOfflineCheckin(member) {
  const db = await database();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  let savedCheckin = null;
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.checkins, STORES.outbox], "readwrite");
    const checkins = tx.objectStore(STORES.checkins);
    const request = checkins.getAll();
    request.onsuccess = () => {
      const existing = request.result.find((row) => row.member_id === member.id && new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(row.at)) === today);
      if (existing) { savedCheckin = { ...existing, already_checked_in: true }; return; }
      const eventId = uid();
      const at = new Date().toISOString();
      const event = { event_id: eventId, kind: "checkin", created_at: at, data: { code: member.qr_token || member.ref_code } };
      savedCheckin = { id: `local:${eventId}`, offline_event_id: eventId, member_id: member.id, name: member.name, kind: "member", amount: 0, at, offline_state: "queued" };
      checkins.put(savedCheckin);
      tx.objectStore(STORES.outbox).put(event);
    };
    request.onerror = () => reject(request.error || new Error("Could not check today’s offline check-in history."));
    tx.oncomplete = () => resolve(savedCheckin);
    tx.onerror = () => reject(tx.error || new Error("Could not save the offline check-in."));
    tx.onabort = () => reject(tx.error || new Error("Offline check-in was cancelled."));
  });
  if (savedCheckin && !savedCheckin.already_checked_in) notifyQueueChanged();
  return savedCheckin;
}

export async function saveOfflineWalkin(name, kind) {
  const prices = { "regular-session": ["Regular Session", 99] };
  const selected = prices[kind];
  if (!selected) throw new Error("Unknown walk-in type.");
  const eventId = uid();
  const at = new Date().toISOString();
  const cleanName = name.trim();
  const event = { event_id: eventId, kind: "walkin", created_at: at, data: { name: cleanName, kind } };
  const checkin = { id: `local:${eventId}`, offline_event_id: eventId, name: cleanName, kind: selected[0], amount: selected[1], at, offline_state: "queued" };
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.checkins, STORES.outbox], "readwrite");
    tx.objectStore(STORES.checkins).put(checkin);
    tx.objectStore(STORES.outbox).put(event);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not save the offline walk-in."));
  });
  notifyQueueChanged();
  return checkin;
}

export async function saveOfflinePayment(member, planData) {
  planData = planData || await getCachedPlans();
  const plan = planData?.plans?.find((item) => item.id === member.plan_id);
  if (!plan) throw new Error("Cached plan details are missing. Reconnect and load plans first.");
  const eventId = uid();
  const paidAt = new Date().toISOString();
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  let start = today;
  if (member.status === "active" && member.end_date && member.end_date >= today) {
    const next = new Date(`${member.end_date}T12:00:00Z`);
    next.setUTCDate(next.getUTCDate() + 1);
    start = next.toISOString().slice(0, 10);
  }
  const endDate = new Date(`${start}T12:00:00Z`);
  endDate.setUTCDate(endDate.getUTCDate() + Number(plan.duration_days || 1) - 1);
  const updated = { ...member, status: "active", start_date: start, end_date: endDate.toISOString().slice(0, 10), paid_at: paidAt, offline_state: "queued" };
  const event = { event_id: eventId, kind: "mark_paid", created_at: paidAt, data: { code: member.qr_token || member.ref_code } };
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.members, STORES.outbox], "readwrite");
    tx.objectStore(STORES.members).put(updated);
    tx.objectStore(STORES.outbox).put(event);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not save the offline payment."));
  });
  notifyQueueChanged();
  return updated;
}

export async function getCachedCheckins() {
  return (await run(STORES.checkins, "readonly", all)).sort((a, b) => b.at.localeCompare(a.at));
}

export async function cacheCheckins(checkins) {
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORES.checkins, "readwrite");
    const store = tx.objectStore(STORES.checkins);
    const request = store.getAll();
    request.onsuccess = () => {
      request.result.filter((checkin) => checkin.offline_state !== "queued").forEach((checkin) => store.delete(checkin.id));
      checkins.forEach((checkin) => store.put({ ...checkin, offline_state: "synced" }));
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not cache check-ins."));
  });
  notifyQueueChanged();
}

export async function applySyncResults(results = []) {
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORES.members, STORES.checkins, STORES.outbox], "readwrite");
    const members = tx.objectStore(STORES.members);
    const checkins = tx.objectStore(STORES.checkins);
    const outbox = tx.objectStore(STORES.outbox);
    results.forEach((result) => {
      if (result.status !== "synced") return;
      outbox.delete(result.event_id);
      if (["registration", "mark_paid"].includes(result.kind) && result.member) {
        const canonical = { ...result.member, offline_state: "synced" };
        members.delete(`local:${result.event_id}`);
        members.put(canonical);
      }
      if (result.kind === "checkin" && result.checkin) {
        checkins.delete(`local:${result.event_id}`);
        checkins.put({ ...result.checkin, offline_state: "synced" });
      }
    });
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not apply sync results."));
  });
}

export async function clearOfflineData() {
  const db = await database();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(Object.values(STORES), "readwrite");
    Object.values(STORES).forEach((name) => tx.objectStore(name).clear());
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error || new Error("Could not clear offline data."));
  });
}
