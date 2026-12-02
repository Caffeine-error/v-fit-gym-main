import { createContext, useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";
import { API, hasNativeAccessToken, isNativeApp, setNativeAccessToken } from "@/lib/api";

const AuthContext = createContext(null);
const NATIVE_USER_KEY = "vfit-native-cached-user";

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const check = useCallback(async () => {
    if (isNativeApp() && !hasNativeAccessToken()) {
      setUser(false);
      return;
    }
    if (isNativeApp() && !navigator.onLine) {
      try {
        const cached = JSON.parse(window.localStorage.getItem(NATIVE_USER_KEY) || "null");
        setUser(cached ? { ...cached, offline: true } : false);
      } catch { setUser(false); }
      return;
    }
    try {
      const { data } = await axios.get(`${API}/auth/me`, { withCredentials: true });
      if (isNativeApp()) window.localStorage.setItem(NATIVE_USER_KEY, JSON.stringify(data));
      setUser(data);
    } catch {
      let cached = null;
      if (isNativeApp() && hasNativeAccessToken()) {
        try { cached = JSON.parse(window.localStorage.getItem(NATIVE_USER_KEY) || "null"); } catch { /* Ignore damaged cached identity. */ }
      }
      setUser(cached ? { ...cached, offline: true } : false);
    }
  }, []);

  useEffect(() => {
    const expired = () => setUser(false);
    window.addEventListener("vfit-native-auth-expired", expired);
    check();
    const expiryTimer = window.setInterval(() => {
      if (isNativeApp() && !hasNativeAccessToken()) {
        setNativeAccessToken("");
        setUser(false);
      }
    }, 30_000);
    return () => {
      window.removeEventListener("vfit-native-auth-expired", expired);
      window.clearInterval(expiryTimer);
    };
  }, [check]);

  const login = async (email, password) => {
    const native = isNativeApp();
    const { data } = await axios.post(`${API}/auth/login`, { email, password }, {
      withCredentials: true,
      headers: native ? { "X-VFit-Client": "capacitor" } : undefined,
    });
    if (native) setNativeAccessToken(data.access_token);
    const { access_token, ...userData } = data;
    if (native) window.localStorage.setItem(NATIVE_USER_KEY, JSON.stringify(userData));
    setUser(userData);
  };

  const logout = async () => {
    try { await axios.post(`${API}/auth/logout`, {}, { withCredentials: true }); } catch { /* Local logout must work without a network. */ }
    finally {
      setNativeAccessToken("");
      try { window.localStorage.removeItem(NATIVE_USER_KEY); } catch { /* Ignore unavailable storage. */ }
    }
    setUser(false);
  };

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
