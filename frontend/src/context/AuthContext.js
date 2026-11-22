import { createContext, useCallback, useContext, useEffect, useState } from "react";
import axios from "axios";
import { API, hasNativeAccessToken, isNativeApp, setNativeAccessToken } from "@/lib/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);

  const check = useCallback(async () => {
    if (isNativeApp() && !hasNativeAccessToken()) {
      setUser(false);
      return;
    }
    try {
      const { data } = await axios.get(`${API}/auth/me`, { withCredentials: true });
      setUser(data);
    } catch {
      setUser(false);
    }
  }, []);

  useEffect(() => {
    const expired = () => setUser(false);
    window.addEventListener("vfit-native-auth-expired", expired);
    check();
    return () => window.removeEventListener("vfit-native-auth-expired", expired);
  }, [check]);

  const login = async (email, password) => {
    const native = isNativeApp();
    const { data } = await axios.post(`${API}/auth/login`, { email, password }, {
      withCredentials: true,
      headers: native ? { "X-VFit-Client": "capacitor" } : undefined,
    });
    if (native) setNativeAccessToken(data.access_token);
    const { access_token, ...userData } = data;
    setUser(userData);
  };

  const logout = async () => {
    try { await axios.post(`${API}/auth/logout`, {}, { withCredentials: true }); }
    finally { setNativeAccessToken(""); }
    setUser(false);
  };

  return <AuthContext.Provider value={{ user, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
