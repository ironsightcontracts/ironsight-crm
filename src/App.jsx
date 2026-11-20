import { useEffect, useState } from "react";
import { NavLink, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import AuthPage from "./pages/AuthPage.jsx";
import AuthCallbackPage from "./pages/AuthCallbackPage.jsx";
import ResetPasswordPage from "./pages/ResetPasswordPage.jsx";
import OnboardingPage from "./pages/OnboardingPage.jsx";
import ProfilePage from "./pages/ProfilePage.jsx";
import CrmPage from "./pages/CrmPage.jsx";
import CrmCompanyPage from "./pages/CrmCompanyPage.jsx";
import { getSession, signOut } from "./lib/auth.js";
import { fetchWorkspace } from "./lib/api.js";
import logo from "../logos/ironsight_logo.svg";

function WorkspaceGate({ children }) {
  const [state, setState] = useState("loading");
  const navigate = useNavigate();
  useEffect(() => {
    let cancelled = false;
    fetchWorkspace().then(() => !cancelled && setState("ready")).catch((error) => {
      if (cancelled) return;
      if (error.status === 404) navigate("/onboarding", { replace: true });
      else setState("error");
    });
    return () => { cancelled = true; };
  }, [navigate]);
  if (state === "loading") return <p className="lede">Loading your workspace…</p>;
  if (state === "error") return <p className="status error">Could not load your workspace. Please sign out and try again.</p>;
  return children;
}

export default function App() {
  const [session, setSession] = useState(getSession());
  async function leave() { await signOut(); setSession(null); }
  const authenticated = () => setSession(getSession());
  if (!session) return <div className="app-shell"><Routes>
    <Route path="/auth/callback" element={<AuthCallbackPage onAuthenticated={authenticated} />} />
    <Route path="/reset-password" element={<ResetPasswordPage onAuthenticated={authenticated} />} />
    <Route path="*" element={<AuthPage onAuthenticated={authenticated} />} />
  </Routes></div>;
  return <div className="app-shell">
    <header className="topbar">
      <NavLink to="/crm" className="brand"><span className="brand-logo-frame"><img src={logo} alt="Ironsight CRM" /></span></NavLink>
      <nav className="nav"><NavLink to="/crm">CRM</NavLink><NavLink to="/profile">Profile</NavLink><button className="link-button" onClick={leave}>Sign out</button></nav>
    </header>
    <Routes>
      <Route path="/crm" element={<WorkspaceGate><CrmPage /></WorkspaceGate>} />
      <Route path="/crm/companies/:companyId" element={<WorkspaceGate><CrmCompanyPage /></WorkspaceGate>} />
      <Route path="/profile" element={<WorkspaceGate><ProfilePage /></WorkspaceGate>} />
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="*" element={<Navigate to="/crm" replace />} />
    </Routes>
  </div>;
}
