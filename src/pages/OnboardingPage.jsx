import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { completeOnboarding } from "../lib/api.js";

export default function OnboardingPage() {
  const [organizationName, setOrganizationName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();

  async function submit(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      await completeOnboarding(organizationName);
      navigate("/crm", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return <section className="onboarding-page">
    <div className="onboarding-intro">
      <span className="eyebrow">Welcome to Ironsight CRM</span>
      <h1>Set up your workspace.</h1>
      <p className="lede">Give your team workspace a name. You can begin tracking organizations, contacts, and follow-ups right away.</p>
    </div>
    <form className="panel onboarding-form form-grid" onSubmit={submit}>
      <label>Workspace name<span className="hint">Usually your company or team name.</span><input value={organizationName} onChange={(event) => setOrganizationName(event.target.value)} placeholder="Acme Construction" required autoFocus /></label>
      <div className="actions"><button className="primary" disabled={saving}>{saving ? "Setting up…" : "Create workspace"}</button>{error && <span className="status error">{error}</span>}</div>
    </form>
  </section>;
}
