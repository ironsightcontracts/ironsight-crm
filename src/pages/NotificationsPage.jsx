import { useEffect, useMemo, useState } from "react";
import {
  fetchPushConfig,
  fetchPushPreferences,
  removePushSubscription as removeStoredSubscription,
  savePushPreferences,
  savePushSubscription,
} from "../lib/api.js";
import {
  hasPushSubscription,
  removePushSubscription,
  subscribeToPush,
  supportsPushNotifications,
} from "../lib/push.js";

const hours = Array.from({ length: 24 }, (_, hour) => hour);

function hourLabel(hour) {
  const suffix = hour < 12 ? "AM" : "PM";
  const display = hour % 12 || 12;
  return `${display}:00 ${suffix}`;
}

function defaultTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Denver";
}

function isAppleMobile() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent)
    || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isInstalled() {
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

export default function NotificationPreferences() {
  const supported = useMemo(() => supportsPushNotifications(), []);
  const [preferences, setPreferences] = useState({
    push_enabled: true,
    timezone: defaultTimezone(),
    reminder_hour: 8,
  });
  const [publicKey, setPublicKey] = useState("");
  const [subscribed, setSubscribed] = useState(false);
  const [state, setState] = useState("loading");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchPushPreferences(), fetchPushConfig(), supported ? hasPushSubscription() : false])
      .then(([saved, config, deviceSubscribed]) => {
        if (cancelled) return;
        setPreferences(saved.preference || preferences);
        setPublicKey(config.publicKey || "");
        setSubscribed(Boolean(deviceSubscribed));
        setState("ready");
      })
      .catch((error) => {
        if (cancelled) return;
        setMessage(error.message || "Could not load notification settings.");
        setState("error");
      });
    return () => { cancelled = true; };
  }, [supported]);

  async function saveSchedule(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    try {
      const data = await savePushPreferences(preferences);
      setPreferences(data.preference);
      setMessage("Reminder schedule saved.");
    } catch (error) {
      setMessage(error.message || "Could not save the reminder schedule.");
    } finally {
      setSaving(false);
    }
  }

  async function enableDevice() {
    setSaving(true);
    setMessage("");
    try {
      const subscription = await subscribeToPush(publicKey);
      await savePushSubscription(subscription);
      const data = await savePushPreferences({ ...preferences, push_enabled: true });
      setPreferences(data.preference);
      setSubscribed(true);
      setMessage("Notifications are enabled on this device.");
    } catch (error) {
      setMessage(error.message || "Could not enable notifications.");
    } finally {
      setSaving(false);
    }
  }

  async function removeDevice() {
    setSaving(true);
    setMessage("");
    try {
      const endpoint = await removePushSubscription();
      if (endpoint) await removeStoredSubscription(endpoint);
      setSubscribed(false);
      setMessage("This device will no longer receive Ironsight reminders.");
    } catch (error) {
      setMessage(error.message || "Could not remove this device.");
    } finally {
      setSaving(false);
    }
  }

  const appleNeedsInstall = typeof navigator !== "undefined" && isAppleMobile() && !isInstalled();
  const notConfigured = !publicKey;

  return (
    <section className="panel notification-preferences">
      <div className="notification-preferences-intro">
        <p className="eyebrow">CRM reminders</p>
        <h2>Follow-up reminders</h2>
        <p className="muted-copy">Get one daily reminder for each open follow-up that is due or overdue.</p>
      </div>

      {appleNeedsInstall && (
        <section className="notification-note">
          <strong>Using an iPhone or iPad?</strong>
          <p>First add Ironsight to your Home Screen, then open it from that icon and turn on notifications here.</p>
        </section>
      )}

      <div className="notifications-grid">
        <section className="notification-panel">
          <p className="eyebrow">This device</p>
          <h2>Device notifications</h2>
          {state === "loading" ? <p className="muted-copy">Checking this device…</p> : (
            <>
              <p className="muted-copy">
                {subscribed ? "This device can receive follow-up reminders." : "Turn this on to receive CRM follow-up reminders here."}
              </p>
              {!supported && <p className="status error">This browser does not support device notifications.</p>}
              {notConfigured && !subscribed && state === "ready" && <p className="status error">Notifications have not been configured yet. Ask an administrator to finish setup.</p>}
              {subscribed ? (
                <button className="secondary-button" type="button" onClick={removeDevice} disabled={saving}>Remove this device</button>
              ) : (
                <button className="primary" type="button" onClick={enableDevice} disabled={saving || !supported || notConfigured}>
                  {saving ? "Enabling…" : "Enable notifications"}
                </button>
              )}
            </>
          )}
        </section>

        <section className="notification-panel">
          <p className="eyebrow">Daily schedule</p>
          <h2>When to remind me</h2>
          <form className="notification-form" onSubmit={saveSchedule}>
            <label className="notification-switch">
              <input
                type="checkbox"
                checked={preferences.push_enabled}
                onChange={(event) => setPreferences({ ...preferences, push_enabled: event.target.checked })}
              />
              <span>Send follow-up reminders</span>
            </label>
            <label>
              Reminder time
              <select
                value={preferences.reminder_hour}
                onChange={(event) => setPreferences({ ...preferences, reminder_hour: Number(event.target.value) })}
              >
                {hours.map((hour) => <option value={hour} key={hour}>{hourLabel(hour)}</option>)}
              </select>
            </label>
            <label>
              Time zone
              <input
                type="text"
                value={preferences.timezone}
                onChange={(event) => setPreferences({ ...preferences, timezone: event.target.value })}
                placeholder="America/Denver"
              />
            </label>
            <button className="primary" type="submit" disabled={saving || state !== "ready"}>{saving ? "Saving…" : "Save schedule"}</button>
          </form>
        </section>
      </div>
      {message && <p className={`status ${message.includes("saved") || message.includes("enabled") || message.includes("no longer") ? "ok" : "error"}`}>{message}</p>}
    </section>
  );
}
