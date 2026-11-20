import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { captureSessionFromUrl, getSession, updatePassword } from "../lib/auth.js";

export default function ResetPasswordPage({ onAuthenticated }) {
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    captureSessionFromUrl();
    if (!getSession()) setError("This password reset link is invalid or has expired. Request a new link to continue.");
    else setReady(true);
  }, []);

  async function submit(event) {
    event.preventDefault();
    if (password.length < 6) return setError("Use at least 6 characters for your password.");
    if (password !== confirmation) return setError("The passwords do not match.");
    setSaving(true); setError("");
    try {
      await updatePassword(password);
      onAuthenticated();
      navigate("/", { replace: true });
    } catch (err) { setError(err.message); } finally { setSaving(false); }
  }

  return <section className="auth-panel panel">
    <span className="eyebrow">Password reset</span><h1>Choose a new password.</h1>
    <p className="lede">Use a new password with at least six characters.</p>
    {ready && <form className="form-grid" onSubmit={submit}>
      <label>New password<input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
      <label>Confirm new password<input type="password" autoComplete="new-password" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} required /></label>
      <div className="actions"><button className="primary" disabled={saving}><span>{saving ? "Saving…" : "Save new password"}</span><span aria-hidden="true">→</span></button>{error && <span className="status error">{error}</span>}</div>
    </form>}
    {!ready && <p className="status error">{error}</p>}
  </section>;
}
