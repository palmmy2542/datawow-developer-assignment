"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "./auth";
import type { Role } from "./api";

export function useRequireAuth(role?: Role) {
  const { session, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (loading) return;
    if (!session) {
      router.replace("/");
      return;
    }
    if (role && session.role !== role) {
      router.replace(
        session.role === "ADMIN" ? "/admin/concerts" : "/concerts",
      );
    }
  }, [loading, session, role, router]);

  return {
    session,
    ready: !loading && !!session && (!role || session.role === role),
  };
}
