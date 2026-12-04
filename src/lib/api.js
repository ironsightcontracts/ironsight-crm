import { authHeaders } from "./auth.js";

async function request(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: { ...(await authHeaders()), ...(options.headers || {}) },
  });
  const data = await res.json();
  if (!res.ok) {
    const error = new Error(data.error || "Request failed");
    error.status = res.status;
    throw error;
  }
  return data;
}

export async function fetchWorkspace() { return request("/api/workspace"); }
export async function completeOnboarding(organizationName) {
  return request("/api/workspace", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ organization_name: organizationName }) });
}

function localTimezone() { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; }
export async function fetchCrmDashboard() { return request(`/api/crm/dashboard?timezone=${encodeURIComponent(localTimezone())}`); }
export async function fetchCrmCompany(companyId) { return request(`/api/crm/companies/${encodeURIComponent(companyId)}`); }
export async function createCrmCompany(company) {
  return request("/api/crm/companies", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(company) });
}
export async function createCrmContact(contact) {
  return request("/api/crm/contacts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contact) });
}
export async function createCrmActivity(activity) {
  return request("/api/crm/activities", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(activity) });
}
export async function fetchCrmActivities() { return request("/api/crm/activities"); }
export async function createCrmTask(task) {
  return request("/api/crm/tasks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(task) });
}
export async function updateCrmTask(taskId, status) {
  return request(`/api/crm/tasks/${encodeURIComponent(taskId)}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
}
export async function fetchCrmContacts() { return request("/api/crm/contacts"); }
export async function fetchCrmTasks(filter = "open") { return request(`/api/crm/tasks?filter=${encodeURIComponent(filter)}&timezone=${encodeURIComponent(localTimezone())}`); }

export async function fetchPushConfig() {
  const res = await fetch("/api/push/config");
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Could not load notification setup");
  return data;
}
export async function fetchPushPreferences() { return request("/api/push/preferences"); }
export async function savePushPreferences(preference) {
  return request("/api/push/preferences", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(preference) });
}
export async function savePushSubscription(subscription) {
  return request("/api/push/subscriptions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(subscription) });
}
export async function removePushSubscription(endpoint) {
  return request("/api/push/subscriptions", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint }) });
}
