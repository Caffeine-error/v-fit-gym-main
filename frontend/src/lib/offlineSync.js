import axios from "axios";
import { API } from "@/lib/api";
import { applySyncResults, pendingEvents } from "@/lib/offlineStore";

export async function syncOfflineEvents() {
  const events = await pendingEvents();
  if (!events.length) return { synced: 0, pending: 0, errors: [] };
  let synced = 0;
  const errors = [];
  // Preserve the registration-before-check-in order and keep each request bounded.
  for (let offset = 0; offset < events.length; offset += 50) {
    const batch = events.slice(offset, offset + 50);
    const { data } = await axios.post(`${API}/admin/offline-sync`, { events: batch }, { withCredentials: true });
    await applySyncResults(data.results || []);
    for (const result of data.results || []) {
      if (result.status === "synced") synced += 1;
      else errors.push({ event_id: result.event_id, message: result.message || "Sync failed" });
    }
  }
  const remaining = await pendingEvents();
  return { synced, pending: remaining.length, errors };
}
