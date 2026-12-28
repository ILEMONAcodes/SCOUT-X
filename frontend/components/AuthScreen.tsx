"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Building2, Eye, EyeOff, LockKeyhole, Mail, PenLine, Users } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { BrandLockup, BrandMark } from "@/components/BrandMark";

type AuthMode = "sign_in" | "sign_up" | "reset_password" | "new_password";

export function AuthScreen({ recoveryMode = false }: { recoveryMode?: boolean }) {
  const { signIn, signUp, sendPasswordReset, updatePassword, finishPasswordRecovery, configurationError } = useAuth();
  const [mode, setMode] = useState<AuthMode>(recoveryMode ? "new_password" : "sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (recoveryMode) setMode("new_password");
  }, [recoveryMode]);

  const title =
    mode === "sign_up"
      ? "Create your account"
      : mode === "reset_password"
        ? "Forgot your password?"
        : mode === "new_password"
          ? "Choose a new password"
          : "Welcome back";
  const subtitle =
    mode === "sign_up"
      ? "Set up your workspace in a minute — then tell us who you’re looking for."
      : mode === "reset_password"
        ? "No worries. We’ll email you a link to set a new one."
        : mode === "new_password"
          ? "Pick something you’ll remember, and you’re back in."
          : "Sign in and pick up right where you left off.";

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode);
    setPassword("");
    setError(null);
    setNotice(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "sign_in") {
        await signIn(email.trim(), password);
      } else if (mode === "sign_up") {
        const hasSession = await signUp(email.trim(), password);
        if (!hasSession) {
          switchMode("sign_in");
          setNotice("Your account is ready. Check your email to confirm your address, then sign in.");
        }
      } else if (mode === "reset_password") {
        await sendPasswordReset(email.trim());
        setNotice("If an account exists for that email, a password reset link is on its way.");
      } else {
        await updatePassword(password);
        finishPasswordRecovery();
        setNotice("Your password has been updated. Welcome back!");
      }
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "We couldn’t complete that just now. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sx-auth">
      <section className="sx-auth-intro">
        <BrandLockup />
        <div className="sx-auth-intro-copy">
          <h1>
            Find the right companies.
            <br />
            Start friendlier conversations.
          </h1>
          <p>
            Tell SCOUT-X who you’re hoping to reach. We’ll find matching companies, the people
            worth talking to, and what’s new with them — then draft your first email.
          </p>
          <ul className="sx-auth-steps">
            <li>
              <span className="sx-auth-step-icon sx-tint-mint" aria-hidden="true"><Building2 size={20} /></span>
              <span><strong>Describe your ideal customer</strong><small>In plain words, no forms to wrestle with.</small></span>
            </li>
            <li>
              <span className="sx-auth-step-icon sx-tint-amber" aria-hidden="true"><Users size={20} /></span>
              <span><strong>Meet the decision-makers</strong><small>With the signals that make outreach timely.</small></span>
            </li>
            <li>
              <span className="sx-auth-step-icon sx-tint-coral" aria-hidden="true"><PenLine size={20} /></span>
              <span><strong>Review a ready-made draft</strong><small>Edit it, copy it, send it your way.</small></span>
            </li>
          </ul>
        </div>
        <div className="sx-auth-radar" aria-hidden="true">
          <BrandMark size={190} />
        </div>
      </section>

      <section className="sx-auth-panel">
        <div className="sx-auth-card">
          <div className="sx-auth-mobile-brand">
            <BrandLockup size={38} />
          </div>
          <h2>{title}</h2>
          <p className="sx-auth-subtitle">{subtitle}</p>

          {(configurationError || error) && (
            <div className="sx-alert sx-alert-error" role="alert">
              <div><p>{configurationError || error}</p></div>
            </div>
          )}
          {notice && (
            <div className="sx-alert sx-alert-success" role="status">
              <div><p>{notice}</p></div>
            </div>
          )}

          <form className="sx-auth-form" onSubmit={handleSubmit}>
            {mode !== "new_password" && (
              <div className="sx-field">
                <label htmlFor="auth-email">Email address</label>
                <span className="sx-input-shell">
                  <Mail size={19} aria-hidden="true" />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    placeholder="you@company.com"
                    required
                  />
                </span>
              </div>
            )}

            {mode !== "reset_password" && (
              <div className="sx-field">
                <label htmlFor="auth-password">{mode === "new_password" ? "New password" : "Password"}</label>
                <span className="sx-input-shell">
                  <LockKeyhole size={19} aria-hidden="true" />
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "sign_up" || mode === "new_password" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    placeholder={mode === "new_password" ? "At least 8 characters" : "Enter your password"}
                    minLength={8}
                    required
                  />
                  <button
                    type="button"
                    className="sx-password-toggle"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    {showPassword ? <EyeOff size={19} aria-hidden="true" /> : <Eye size={19} aria-hidden="true" />}
                  </button>
                </span>
              </div>
            )}

            {mode === "sign_in" && (
              <button type="button" className="sx-text-link sx-auth-forgot" onClick={() => switchMode("reset_password")}>
                Forgot your password?
              </button>
            )}

            <button className="sx-button sx-button-primary sx-button-big sx-auth-submit" type="submit" disabled={busy}>
              {busy ? <span className="sx-spinner" aria-hidden="true" /> : null}
              {mode === "sign_in"
                ? "Sign in"
                : mode === "sign_up"
                  ? "Create my account"
                  : mode === "reset_password"
                    ? "Send me a reset link"
                    : "Save my new password"}
              {!busy && <ArrowRight size={19} aria-hidden="true" />}
            </button>
          </form>

          {mode === "sign_in" && (
            <p className="sx-auth-switch">
              New to SCOUT-X?{" "}
              <button type="button" className="sx-text-link" onClick={() => switchMode("sign_up")}>
                Create an account
              </button>
            </p>
          )}
          {mode === "sign_up" && (
            <p className="sx-auth-switch">
              Already have an account?{" "}
              <button type="button" className="sx-text-link" onClick={() => switchMode("sign_in")}>
                Sign in
              </button>
            </p>
          )}
          {(mode === "reset_password" || mode === "new_password") && (
            <button type="button" className="sx-auth-back" onClick={() => switchMode("sign_in")}>
              <ArrowLeft size={16} aria-hidden="true" /> Back to sign in
            </button>
          )}
          <p className="sx-auth-legal">
            Please use SCOUT-X responsibly, and keep your password to yourself.
          </p>
        </div>
      </section>
    </main>
  );
}
