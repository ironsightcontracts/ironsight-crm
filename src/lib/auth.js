const SESSION_KEY = "ironsight-crm.supabase.session";

function config() {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase Auth is not configured for this app");
  return { url: url.replace(/\/$/, ""), key };
}

export function getSession() {
  try {
    const session = JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
    if (!session?.access_token) return null;
    return session;
  } catch {
    return null;
  }
}

function saveSession(session) {
  if (!session?.access_token) return null;
  const expiresAt = session.expires_at || Math.floor(Date.now() / 1000) + Number(session.expires_in || 3600);
  const normalized = { ...session, expires_at: expiresAt };
  localStorage.setItem(SESSION_KEY, JSON.stringify(normalized));
  return normalized;
}

async function authRequest(path, body) {
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/${path}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error_description || data.msg || "Authentication failed");
  return data.access_token ? saveSession(data) : data;
}

export function signIn(email, password) {
  return authRequest("token?grant_type=password", { email, password });
}

export function signUp(email, password) {
  return authRequest("signup", {
    email,
    password,
    email_redirect_to: `${window.location.origin}/auth/callback`,
  });
}

export async function requestPasswordReset(email) {
  return authRequest("recover", {
    email,
    redirect_to: `${window.location.origin}/reset-password`,
  });
}

export function captureSessionFromUrl() {
  const params = new URLSearchParams(window.location.hash.slice(1));
  const accessToken = params.get("access_token");
  if (!accessToken) return null;
  const session = saveSession({
    access_token: accessToken,
    refresh_token: params.get("refresh_token"),
    expires_in: Number(params.get("expires_in") || 3600),
    token_type: params.get("token_type") || "bearer",
  });
  window.history.replaceState({}, document.title, window.location.pathname + window.location.search);
  return session;
}

let refreshInFlight = null;

async function refreshSession(session) {
  if (!session?.refresh_token) return null;
  if (!refreshInFlight) {
    refreshInFlight = authRequest("token?grant_type=refresh_token", {
      refresh_token: session.refresh_token,
    }).catch(() => {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }).finally(() => { refreshInFlight = null; });
  }
  return refreshInFlight;
}

export async function getValidSession() {
  const session = getSession();
  if (!session) return null;
  const expiresAt = Number(session.expires_at || 0);
  if (!expiresAt || expiresAt > Math.floor(Date.now() / 1000) + 60) return session;
  return refreshSession(session);
}

export async function updatePassword(password) {
  const session = await getValidSession();
  if (!session) throw new Error("This password reset link has expired. Request a new one.");
  const { url, key } = config();
  const response = await fetch(`${url}/auth/v1/user`, {
    method: "PUT",
    headers: {
      apikey: key,
      Authorization: `Bearer ${session.access_token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password }),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || data.error_description || "Could not update password");
  return data;
}

export async function signOut() {
  const session = getSession();
  if (session?.access_token) {
    try {
      const { url, key } = config();
      await fetch(`${url}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${session.access_token}` },
      });
    } catch {
      // Clear the local session even if the network is unavailable.
    }
  }
  localStorage.removeItem(SESSION_KEY);
}

export async function authHeaders() {
  const token = (await getValidSession())?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}
