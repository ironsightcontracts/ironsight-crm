import { useState } from "react";
import { requestPasswordReset, signIn, signUp } from "../lib/auth.js";
import logo from "../../logos/ironsight_logo.svg";

export default function AuthPage({ onAuthenticated }) {
  const [mode, setMode] = useState("sign-in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true); setError(""); setStatus("");
    try {
      if (mode === "forgot") {
        await requestPasswordReset(email);
        setStatus("If an account exists for that email, we sent a password-reset link.");
        return;
      }
      const result = mode === "sign-in" ? await signIn(email, password) : await signUp(email, password);
      if (result.access_token) onAuthenticated();
      else setStatus("Check your email to confirm your account, then sign in.");
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  const isSignIn = mode === "sign-in";
  const isForgot = mode === "forgot";
  return <section className="auth-panel panel">
    <div className="auth-logo-frame"><img src={logo} alt="Ironsight CRM" /></div>
    {!isSignIn && <span className="eyebrow">{isForgot ? "Password reset" : "Get started"}</span>}
    <h1>{isForgot ? "Reset your password." : isSignIn ? "Welcome back" : "Set up your Ironsight CRM account."}</h1>
    <p className="lede">{isForgot ? "Enter your work email and we’ll send a link to create a new password." : isSignIn ? "Keep relationships, leads, and follow-ups moving." : "Create an account for your relationship workspace."}</p>
    <form className="form-grid" onSubmit={submit}>
      <label>Work email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required /></label>
      {!isForgot && <label>Password<input type="password" autoComplete={isSignIn ? "current-password" : "new-password"} minLength="6" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={isSignIn ? "Enter your password" : "At least 6 characters"} required /></label>}
      {isSignIn && <button className="forgot-link" type="button" onClick={() => setMode("forgot")}>Forgot password?</button>}
      <div className="actions"><button className="primary" disabled={busy}>{busy ? "Please wait…" : isForgot ? <><span>Send reset link</span><span aria-hidden="true">→</span></> : isSignIn ? <><span>Sign in</span><span aria-hidden="true">→</span></> : <><span>Create account</span><span aria-hidden="true">→</span></>}</button>{error && <span className="status error">{error}</span>}{status && <span className="status ok">{status}</span>}</div>
    </form>
    <p className="auth-switch">{isForgot ? "Remembered it? " : isSignIn ? "New to Ironsight? " : "Already have an account? "}<button className="link-button" onClick={() => setMode(isForgot ? "sign-in" : isSignIn ? "sign-up" : "sign-in")}>{isForgot ? "Back to sign in" : isSignIn ? "Create an account" : "Sign in"}</button></p>
  </section>;
}
