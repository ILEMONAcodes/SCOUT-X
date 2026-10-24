"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, LockKeyhole, Mail, Sparkles } from "lucide-react";
import { useAuth } from "@/lib/auth";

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

  const title = mode === "sign_up" ? "Create your account" : mode === "reset_password" ? "Reset your password" : mode === "new_password" ? "Choose a new password" : "Welcome back";
  const subtitle = mode === "sign_up"
    ? "Create a secure workspace for your go-to-market research."
    : mode === "reset_password"
      ? "We’ll email you a link to reset your password."
      : mode === "new_password"
        ? "Choose a new password for your SCOUT-X account."
        : "Sign in to continue to your SCOUT-X workspace.";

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
          setNotice("Your account was created. Check your email to confirm your address, then sign in.");
        }
      } else if (mode === "reset_password") {
        await sendPasswordReset(email.trim());
        setNotice("If an account exists for that email, a password reset link is on its way.");
      } else {
        await updatePassword(password);
        finishPasswordRecovery();
        setNotice("Your password has been updated.");
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "We couldn’t complete that request. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-brand-panel">
        <div className="auth-brand"><span className="brand-mark">S</span><span className="brand-name">SCOUT-X<span>.</span></span></div>
        <div className="auth-brand-copy">
          <div className="auth-spark"><Sparkles size={19} /></div>
          <p className="eyebrow">Go-to-market intelligence</p>
          <h1>Find the right accounts.<br />Start better conversations.</h1>
          <p>Discover companies, understand their signals, find decision-makers, and prepare relevant outreach in one focused workspace.</p>
        </div>
        <p className="auth-brand-foot">Research with context. Reach out with purpose.</p>
      </section>

      <section className="auth-form-panel">
        <div className="auth-form-wrap">
          <p className="eyebrow">SCOUT-X workspace</p>
          <h2>{title}</h2>
          <p className="auth-subtitle">{subtitle}</p>

          {(configurationError || error) && <div className="auth-alert auth-alert-error" role="alert">{configurationError || error}</div>}
          {notice && <div className="auth-alert auth-alert-success" role="status">{notice}</div>}

          <form className="auth-form" onSubmit={handleSubmit}>
            {mode !== "new_password" && <div className="auth-field">
              <label htmlFor="auth-email">Email address</label>
              <span className="auth-input"><Mail size={17} /><input id="auth-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@company.com" required /></span>
            </div>}

            {mode !== "reset_password" && <div className="auth-field">
              <label htmlFor="auth-password">{mode === "new_password" ? "New password" : "Password"}</label>
              <span className="auth-input"><LockKeyhole size={17} /><input id="auth-password" type={showPassword ? "text" : "password"} autoComplete={mode === "sign_up" || mode === "new_password" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={mode === "new_password" ? "At least 8 characters" : "Enter your password"} minLength={8} required /><button type="button" className="password-toggle" onClick={() => setShowPassword((visible) => !visible)} aria-label={showPassword ? "Hide password" : "Show password"}>{showPassword ? <EyeOff size={16} /> : <Eye size={16} />}</button></span>
            </div>}

            {mode === "sign_in" && <button type="button" className="auth-inline-link auth-forgot" onClick={() => switchMode("reset_password")}>Forgot password?</button>}

            <button className="primary-button auth-submit" type="submit" disabled={busy}>
              {busy ? <span className="button-spinner" /> : null}
              {mode === "sign_in" ? "Sign in" : mode === "sign_up" ? "Create account" : mode === "reset_password" ? "Send reset link" : "Update password"}
              {!busy && <ArrowRight size={16} />}
            </button>
          </form>

          {mode === "sign_in" && <p className="auth-switch">New to SCOUT-X? <button className="auth-inline-link" onClick={() => switchMode("sign_up")}>Create an account</button></p>}
          {mode === "sign_up" && <p className="auth-switch">Already have an account? <button className="auth-inline-link" onClick={() => switchMode("sign_in")}>Sign in</button></p>}
          {(mode === "reset_password" || mode === "new_password") && <button className="auth-back" onClick={() => switchMode("sign_in")}><ArrowLeft size={14} /> Back to sign in</button>}
          <p className="auth-legal">By continuing, you agree to use SCOUT-X responsibly and keep your account secure.</p>
        </div>
      </section>
    </main>
  );
}
