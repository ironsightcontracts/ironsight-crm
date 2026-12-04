import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { createCrmActivity, createCrmCompany, createCrmContact, createCrmTask, fetchCrmActivities, fetchCrmContacts, fetchCrmDashboard, fetchCrmTasks, updateCrmTask } from "../lib/api.js";
import { CrmDirectory } from "./CrmPage.jsx";

const actions = [
  { id: "organization", label: "Add an organization", icon: "organization" },
  { id: "contact", label: "Add a contact", icon: "contact" },
  { id: "followup", label: "Schedule a follow-up", icon: "calendar" },
  { id: "activity", label: "Log activity", icon: "activity" },
];

function Icon({ name }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" };
  return <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" {...common}>
    {name === "organization" && <><path d="M4 21h16M6 21V5l6-2 6 2v16M9 8h.01M15 8h.01M9 12h.01M15 12h.01M10 21v-5h4v5" /></>}
    {name === "contact" && <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>}
    {name === "calendar" && <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4M17 3v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01" /></>}
    {name === "activity" && <><path d="M5 4h10l4 4v12H5zM15 4v4h4M8 12h8M8 16h8" /></>}
  </svg>;
}

function dateText(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}
function taskGroup(value) {
  const date = new Date(value); const today = new Date();
  date.setHours(0, 0, 0, 0); today.setHours(0, 0, 0, 0);
  return date < today ? "Overdue" : date.getTime() === today.getTime() ? "Due today" : "Upcoming";
}

function ActivityList({ items }) {
  return items.length ? <div className="home-list">{items.map((item) => <article className="home-list-item" key={item.id}>
    <span className="home-list-icon"><Icon name="activity" /></span><div><strong>{item.summary}</strong><span>{item.company_name || "Organization"} · {dateText(item.occurred_at)}</span></div>
    {item.company_id && <Link to={`/crm/companies/${item.company_id}`} className="home-item-link" aria-label={`Open ${item.company_name || "organization"}`}>View →</Link>}
  </article>)}</div> : <p className="record-empty">No activity logged yet.</p>;
}

function TaskList({ items, onComplete }) {
  return items.length ? <div className="home-list">{items.map((item) => <article className="home-list-item" key={item.id}>
    <div className="home-task-content"><span className={`task-status ${taskGroup(item.due_at) === "Overdue" ? "overdue" : ""}`}>{taskGroup(item.due_at)}</span><strong>{item.title}</strong><span>{item.company_name || "Organization"} · {dateText(item.due_at)}</span></div>
    <button type="button" className="secondary-button" onClick={() => onComplete(item.id)}>Complete</button>
  </article>)}</div> : <p className="record-empty">No open follow-ups. You’re all caught up.</p>;
}

function ActionDialog({ action, companies, onClose, onSaved }) {
  const ref = useRef(null);
  const [values, setValues] = useState({ company_id: "", company_type: "department", relationship_status: "prospect", activity_type: "note" });
  const [error, setError] = useState(""); const [saving, setSaving] = useState(false);
  const title = actions.find((item) => item.id === action)?.label;
  useEffect(() => { ref.current?.showModal(); return () => ref.current?.close(); }, []);
  const update = (field) => (event) => setValues((previous) => ({ ...previous, [field]: event.target.value }));
  async function submit(event) {
    event.preventDefault(); setSaving(true); setError("");
    try {
      if (action === "organization") await createCrmCompany(values);
      if (action === "contact") await createCrmContact(values);
      if (action === "followup") await createCrmTask({ ...values, due_at: new Date(`${values.due_at}T12:00:00`).toISOString() });
      if (action === "activity") await createCrmActivity(values);
      onClose();
      await onSaved(title);
    } catch (err) { setError(err.message || "Could not save. Please try again."); }
    finally { setSaving(false); }
  }
  const needsOrganization = action !== "organization";
  return <dialog className="action-dialog" ref={ref} onCancel={(event) => { event.preventDefault(); if (!saving) onClose(); }}>
    <div className="action-dialog-heading"><h2>{title}</h2><button type="button" className="dialog-close" onClick={onClose} disabled={saving} aria-label="Close">×</button></div>
    {needsOrganization && !companies.length ? <><p className="record-empty">Add an organization first, then return here.</p><button type="button" className="secondary-button" onClick={onClose}>Close</button></> :
      <form className="crm-form" onSubmit={submit}>
        {needsOrganization && <label>Organization<select required value={values.company_id} onChange={update("company_id")}><option value="">Choose an organization</option>{companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}</select></label>}
        {action === "organization" && <><label>Organization name<input required value={values.name || ""} onChange={update("name")} autoFocus /></label><label>Type<select value={values.company_type} onChange={update("company_type")}><option value="agency">Agency</option><option value="department">Department</option></select></label><label>Relationship<select value={values.relationship_status} onChange={update("relationship_status")}><option value="prospect">Lead</option><option value="active">Active</option><option value="past">Past client</option><option value="partner">Partner</option><option value="inactive">Inactive</option></select></label></>}
        {action === "contact" && <><label>First name<input required value={values.first_name || ""} onChange={update("first_name")} /></label><label>Last name<input value={values.last_name || ""} onChange={update("last_name")} /></label><label>Title<input value={values.title || ""} onChange={update("title")} /></label><label>Email<input type="email" value={values.email || ""} onChange={update("email")} /></label><label>Phone<input type="tel" value={values.phone || ""} onChange={update("phone")} /></label></>}
        {action === "followup" && <><label>What needs to happen?<input required value={values.title || ""} onChange={update("title")} /></label><label>Due date<input required type="date" value={values.due_at || ""} onChange={update("due_at")} /></label></>}
        {action === "activity" && <><label>Type<select value={values.activity_type} onChange={update("activity_type")}><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="site_visit">Site visit</option><option value="proposal">Proposal</option></select></label><label>What happened?<textarea required value={values.summary || ""} onChange={update("summary")} /></label></>}
        {error && <p className="status error" role="alert">{error}</p>}
        <div className="dialog-actions"><button className="primary" disabled={saving}>{saving ? "Saving…" : title}</button><button className="secondary-button" type="button" onClick={onClose} disabled={saving}>Cancel</button></div>
      </form>}
  </dialog>;
}

export default function CrmLanding() {
  const [params, setParams] = useSearchParams();
  const rawView = params.get("view");
  const view = rawView === "directory" ? "organizations" : ["organizations", "contacts", "followups", "activity"].includes(rawView) ? rawView : "home";
  const [data, setData] = useState(null); const [contacts, setContacts] = useState(null);
  const [tasks, setTasks] = useState(null); const [activities, setActivities] = useState(null);
  const [loading, setLoading] = useState(false); const [error, setError] = useState(""); const [notice, setNotice] = useState(""); const [action, setAction] = useState(null);
  async function refresh() { const result = await fetchCrmDashboard(); setData(result); }
  useEffect(() => { let cancelled = false; fetchCrmDashboard().then((result) => { if (!cancelled) setData(result); }).catch((err) => { if (!cancelled) setError(err.message); }); return () => { cancelled = true; }; }, []);
  useEffect(() => {
    if (!["organizations", "contacts", "followups", "activity"].includes(view)) return;
    let cancelled = false; setLoading(true); setError("");
    const request = view === "contacts" || view === "organizations" ? fetchCrmContacts() : view === "followups" ? fetchCrmTasks() : fetchCrmActivities();
    request.then((result) => { if (cancelled) return; if (view === "contacts" || view === "organizations") setContacts(result.contacts); else if (view === "followups") setTasks(result.tasks); else setActivities(result.activities); }).catch((err) => { if (!cancelled) setError(err.message); }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [view]);
  async function completeTask(id) {
    try { await updateCrmTask(id, "completed"); await refresh(); if (view === "followups") setTasks((await fetchCrmTasks()).tasks); }
    catch (err) { setError(err.message); }
  }
  if (!data) return <p className={error ? "status error" : "lede"}>{error || "Loading your CRM…"}</p>;
  return <main className="crm-page crm-redesign">
    {error && <p className="status error" role="alert">{error}</p>}
    {notice && <p className="status ok" role="status">{notice}</p>}
    {view === "home" && <div className="home-layout">
      <section className="panel home-actions"><div className="home-heading"><span className="eyebrow">Your CRM</span><h1>Quick actions</h1></div>
        <div className="home-action-list">{actions.map((item) => <button className="home-action" type="button" key={item.id} onClick={() => setAction(item.id)}><span className="home-action-icon"><Icon name={item.icon} /></span><span>{item.label}</span><span className="home-action-arrow" aria-hidden="true">→</span></button>)}</div>
      </section>
      <aside className="home-aside"><section className="panel home-card"><div className="section-heading"><h2>Your follow-ups</h2><Link to="/crm?view=followups">View all →</Link></div><TaskList items={data.tasks.slice(0, 4)} onComplete={completeTask} /></section>
        <section className="panel home-card"><div className="section-heading"><h2>Recent activity</h2><Link to="/crm?view=activity">View all →</Link></div><ActivityList items={data.activities.slice(0, 4)} /></section></aside>
    </div>}
    {(view === "organizations" || view === "contacts") && <><div className="listing-heading"><div><span className="eyebrow">All leads</span><h1>{view === "organizations" ? "Organizations" : "Contacts"}</h1></div><button type="button" className="primary" onClick={() => setAction(view === "organizations" ? "organization" : "contact")}>+ Add {view === "organizations" ? "organization" : "contact"}</button></div><CrmDirectory companies={data.companies} contacts={contacts} loading={loading} activeTab={view} onTabChange={(next) => setParams({ view: next })} /></>}
    {view === "followups" && <><div className="listing-heading"><h1>Follow-ups</h1><button type="button" className="primary" onClick={() => setAction("followup")}>+ Schedule follow-up</button></div><section className="panel home-card">{loading ? <p className="record-empty">Loading follow-ups…</p> : tasks ? <TaskList items={tasks} onComplete={completeTask} /> : !error && <p className="record-empty">No follow-ups to show.</p>}</section></>}
    {view === "activity" && <><div className="listing-heading"><h1>Activity</h1><button type="button" className="primary" onClick={() => setAction("activity")}>+ Log activity</button></div><section className="panel home-card">{loading ? <p className="record-empty">Loading activity…</p> : activities ? <ActivityList items={activities} /> : !error && <p className="record-empty">No activity to show.</p>}</section></>}
    {action && <ActionDialog key={action} action={action} companies={data.companies} onClose={() => setAction(null)} onSaved={async (title) => { setNotice(`${title.replace(/^Add |^Schedule |^Log /, "")} saved.`); setError(""); try { await refresh(); if (view === "contacts") setContacts((await fetchCrmContacts()).contacts); if (view === "followups") setTasks((await fetchCrmTasks()).tasks); if (view === "activity") setActivities((await fetchCrmActivities()).activities); } catch { setError("Saved, but the list could not refresh. Please reload the page."); } }} />}
  </main>;
}
