import axios from "axios";

const backendUrl = (process.env.REACT_APP_BACKEND_URL || "").trim().replace(/\/+$/, "");
export const API = `${backendUrl}/api`;

axios.defaults.timeout = 15_000;

export function apiError(e) {
  const detail = e?.response?.data?.detail;
  if (e?.code === "ECONNABORTED") return "The server took too long to respond. Please try again.";
  if (!e?.response && e?.message === "Network Error")
    return "The server could not be reached. Check that the API is running and its address is configured correctly.";
  if (detail == null) return e?.message || "Something went wrong. Please try again.";
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail))
    return detail
      .map((d) => (d && typeof d.msg === "string" ? d.msg.replace(/^Value error, /, "") : JSON.stringify(d)))
      .join(" ");
  if (typeof detail.msg === "string") return detail.msg;
  return String(detail);
}

export const peso = (n) => `₱${Number(n || 0).toLocaleString("en-PH")}`;

export const fmtDate = (iso) =>
  iso ? new Date(iso.length === 10 ? `${iso}T00:00:00` : iso).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "—";

export const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString("en-PH", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—";
