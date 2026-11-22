import axios from "axios";
import { Capacitor } from "@capacitor/core";

const BACKEND_URL_STORAGE_KEY = "vfit-local-backend-url";
const envBackendUrl = (process.env.REACT_APP_BACKEND_URL || "").trim();
const normalizeBackendUrl = (value) => value.trim().replace(/\/+$/, "").replace(/\/api$/i, "");
const storedBackendUrl = (() => {
  try { return window.localStorage.getItem(BACKEND_URL_STORAGE_KEY) || ""; } catch { return ""; }
})();
const localBrowserHost = !Capacitor.isNativePlatform() && ["localhost", "127.0.0.1"].includes(window.location.hostname);
const resolveBackendUrl = (value) => {
  const normalized = normalizeBackendUrl(value);
  if (!localBrowserHost || !normalized) return normalized;
  try {
    const url = new URL(normalized);
    // Keep browser cookie auth same-site when the web app is opened on this PC.
    // Native APKs and browsers opened through the PC's LAN address still use the LAN API URL.
    if (!["localhost", "127.0.0.1"].includes(url.hostname)) url.hostname = window.location.hostname;
    return url.origin;
  } catch {
    return normalized;
  }
};
let backendUrl = resolveBackendUrl(storedBackendUrl || envBackendUrl);
export let API = `${backendUrl}/api`;
let nativeAccessToken = "";

export const isNativeApp = () => Capacitor.isNativePlatform();
export const getBackendUrl = () => backendUrl;
export const saveBackendUrl = (value) => {
  const trimmed = value.trim();
  let parsed;
  try { parsed = new URL(trimmed.includes("://") ? trimmed : `http://${trimmed}`); }
  catch { throw new Error("Enter the gym computer's address and port, such as http://192.168.1.10:8000"); }
  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname || parsed.port !== "8000" || parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Enter the gym computer address with port 8000, such as http://192.168.1.10:8000.");
  }
  if (parsed.pathname && parsed.pathname !== "/" && parsed.pathname.toLowerCase() !== "/api") {
    throw new Error("Enter only the backend address, without an API route.");
  }
  backendUrl = resolveBackendUrl(parsed.origin);
  API = `${backendUrl}/api`;
  window.localStorage.setItem(BACKEND_URL_STORAGE_KEY, backendUrl);
  return backendUrl;
};
export const setNativeAccessToken = (token) => { nativeAccessToken = token || ""; };
export const hasNativeAccessToken = () => Boolean(nativeAccessToken);

axios.interceptors.request.use((config) => {
  if (Capacitor.isNativePlatform() && nativeAccessToken) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${nativeAccessToken}`;
  }
  return config;
});

axios.interceptors.response.use((response) => response, (error) => {
  if (Capacitor.isNativePlatform() && error?.response?.status === 401) {
    nativeAccessToken = "";
    window.dispatchEvent(new Event("vfit-native-auth-expired"));
  }
  return Promise.reject(error);
});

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
