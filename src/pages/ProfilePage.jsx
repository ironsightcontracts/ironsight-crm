import { useEffect, useState } from "react";
import { fetchWorkspace } from "../lib/api.js";
import NotificationPreferences from "./NotificationsPage.jsx";

export default function ProfilePage() {
  const [workspace, setWorkspace] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetchWorkspace().then((data) => setWorkspace(data.workspace)).catch((err) => setError(err.message));
  }, []);

  if (!workspace && !error) return <p className="lede">Loading profile…</p>;
  if (error) return <p className="status error">{error}</p>;

  return <section className="profile-page">
    <div className="profile-intro">
      <span className="eyebrow">Your profile</span>
      <h1>{workspace.name}</h1>
      <p className="lede">Manage your personal follow-up reminder settings for this CRM workspace.</p>
    </div>
    <NotificationPreferences />
  </section>;
}
