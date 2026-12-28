"use client";

import { AuthScreen } from "@/components/AuthScreen";
import { BrandMark } from "@/components/BrandMark";
import { ScoutXDashboard } from "@/components/ScoutXDashboard";
import { useAuth } from "@/lib/auth";

export default function HomePage() {
  const { loading, session, recoveryMode } = useAuth();

  if (loading) {
    return (
      <main className="sx-loading" aria-live="polite">
        <span className="sx-loading-mark">
          <BrandMark size={76} />
        </span>
        <p>Getting your workspace ready…</p>
        <span className="sx-spinner" aria-hidden="true" />
      </main>
    );
  }
  if (!session || recoveryMode) return <AuthScreen recoveryMode={recoveryMode} />;
  return <ScoutXDashboard />;
}
