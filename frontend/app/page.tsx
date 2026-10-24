"use client";

import { AuthScreen } from "@/components/AuthScreen";
import { ScoutXDashboard } from "@/components/ScoutXDashboard";
import { useAuth } from "@/lib/auth";

export default function HomePage() {
  const { loading, session, recoveryMode } = useAuth();

  if (loading) {
    return <main className="auth-loading"><span className="brand-mark">S</span><span className="auth-loading-spinner" />Loading your workspace…</main>;
  }
  if (!session || recoveryMode) return <AuthScreen recoveryMode={recoveryMode} />;
  return <ScoutXDashboard />;
}
