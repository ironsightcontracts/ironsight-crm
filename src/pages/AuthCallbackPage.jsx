import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { captureSessionFromUrl } from "../lib/auth.js";

export default function AuthCallbackPage({ onAuthenticated }) {
  const [error, setError] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    const session = captureSessionFromUrl();
    if (!session) { setError("This confirmation link is invalid or has expired."); return; }
    onAuthenticated();
    navigate("/", { replace: true });
  }, [navigate, onAuthenticated]);
  return <section className="auth-panel panel"><p className={error ? "status error" : "lede"}>{error || "Confirming your account…"}</p></section>;
}
