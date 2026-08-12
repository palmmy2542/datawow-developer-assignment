"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, registerUnauthorizedHandler, type Role } from "./api";

interface Session {
  token: string;
  userId: string;
  role: Role;
}

interface AuthContextValue {
  session: Session | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function decodeToken(token: string): Session | null {
  try {
    const payload = token.split(".")[1];
    const base64 = payload.replace(/-/g, "+").replace(/_/g, "/");
    const json = JSON.parse(atob(base64));
    return { token, userId: json.sub, role: json.role };
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    // Deliberate one-time hydration-safe read of a browser-only store: rendering
    // null on the server and syncing the real value after mount avoids a hydration
    // mismatch, which is exactly what this effect (and its setState) is for.
    const token = localStorage.getItem("token");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (token) setSession(decodeToken(token));
    setLoading(false);
  }, []);

  const applyToken = (token: string) => {
    localStorage.setItem("token", token);
    setSession(decodeToken(token));
  };

  const login = async (email: string, password: string) => {
    const { accessToken } = await api.login(email, password);
    applyToken(accessToken);
  };

  const register = async (email: string, password: string) => {
    await api.register(email, password);
    await login(email, password);
  };

  // Stable so the api layer can register it once as the global 401 handler.
  // It closes over only setSession (stable) and localStorage (global), so an
  // empty dep list is correct.
  const logout = useCallback(() => {
    localStorage.removeItem("token");
    setSession(null);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
    return () => registerUnauthorizedHandler(null);
  }, [logout]);

  return (
    <AuthContext.Provider value={{ session, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within AuthProvider");
  return ctx;
}
