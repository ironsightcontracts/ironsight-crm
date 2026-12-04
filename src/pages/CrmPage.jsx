import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { createCrmActivity, createCrmCompany, createCrmTask, fetchCrmCompany, fetchCrmContacts, fetchCrmDashboard, fetchCrmTasks, updateCrmTask } from "../lib/api.js";

function dateText(value) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function dueDateIso(value) { return new Date(`${value}T12:00:00`).toISOString(); }

function directoryDate(value) { return value ? dateText(value) : "—"; }
function titleCase(value) { return String(value || "").replace(/_/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase()); }

function searchableText(values) {
  return values.flatMap((value) => Array.isArray(value) ? value : [value])
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
}

function searchRank(values, query) {
  if (!query) return 3;
  const fields = searchableText(values);
  const joined = fields.join(" ");
  const terms = query.split(/\s+/).filter(Boolean);
  if (!terms.every((term) => joined.includes(term))) return null;
  if (fields.some((field) => field === query)) return 0;
  if (fields.some((field) => field.startsWith(query))) return 1;
  if (joined.includes(query)) return 2;
  return 3;
}

function CrmDirectory({ companies, contacts, loading }) {
  const [search, setSearch] = useState("");
  const [leadsOnly, setLeadsOnly] = useState(false);
  const [activeTab, setActiveTab] = useState("organizations");
  const [expandedOrganizationId, setExpandedOrganizationId] = useState(null);
  const [organizationDetails, setOrganizationDetails] = useState({});
  const [detailsLoadingId, setDetailsLoadingId] = useState(null);
  const [detailsErrors, setDetailsErrors] = useState({});
  const normalizedSearch = search.trim().toLowerCase();
  const visibleCompanies = useMemo(() => companies.map((item) => ({
    item,
    rank: searchRank([item.name, item.relationship_status, item.company_type, item.notes, item.tags], normalizedSearch),
  })).filter(({ item, rank }) => (!leadsOnly || item.relationship_status === "prospect") && rank !== null)
    .sort((a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name)).map(({ item }) => item), [companies, leadsOnly, normalizedSearch]);
  const visibleContacts = useMemo(() => (contacts || []).map((item) => ({
    item,
    rank: searchRank([item.first_name, item.last_name, `${item.first_name || ""} ${item.last_name || ""}`, item.title, item.email, item.phone, item.relationship_role, item.notes, item.company_name, item.company_relationship_status, item.company_type, item.company_tags, item.company_notes], normalizedSearch),
  })).filter(({ rank }) => rank !== null)
    .sort((a, b) => a.rank - b.rank || `${a.item.last_name || ""} ${a.item.first_name || ""}`.localeCompare(`${b.item.last_name || ""} ${b.item.first_name || ""}`)).map(({ item }) => item), [contacts, normalizedSearch]);
  async function openOrganization(id) {
    setExpandedOrganizationId(id);
    if (organizationDetails[id]) return;
    setDetailsErrors((current) => {
      const { [id]: ignored, ...remaining } = current;
      return remaining;
    });
    setDetailsLoadingId(id);
    try {
      const details = await fetchCrmCompany(id);
      setOrganizationDetails((current) => ({ ...current, [id]: details }));
    } catch (error) {
      setDetailsErrors((current) => ({ ...current, [id]: error.message }));
    } finally {
      setDetailsLoadingId((current) => current === id ? null : current);
    }
  }
  async function toggleOrganization(id) {
    if (expandedOrganizationId === id) { setExpandedOrganizationId(null); return; }
    await openOrganization(id);
  }

  return <section className="crm-directory-layout">
    <nav className="crm-directory-tabs" aria-label="All leads sections">
      <button type="button" className={activeTab === "organizations" ? "active" : ""} onClick={() => setActiveTab("organizations")}>Organizations<span>{companies.length}</span></button>
      <button type="button" className={activeTab === "contacts" ? "active" : ""} onClick={() => setActiveTab("contacts")}>Contacts<span>{contacts?.length || 0}</span></button>
    </nav>
    <div className="crm-directory">
      <div className="crm-directory-controls">
        <label className="crm-search">Search {activeTab === "organizations" ? "organizations" : "contacts"}<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={activeTab === "organizations" ? "Name, type, status, or keyword" : "Name, organization, title, phone, or email"} autoFocus /></label>
        {activeTab === "organizations" && <label className="crm-leads-toggle"><input type="checkbox" checked={leadsOnly} onChange={(event) => setLeadsOnly(event.target.checked)} /> Show leads only</label>}
      </div>
      {activeTab === "organizations" ? <section className="panel crm-panel crm-table-panel"><div className="section-heading"><h2>{leadsOnly ? "Leads" : "Organizations"}</h2><span>{visibleCompanies.length} shown</span></div><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>Organization</th><th>Status</th><th>Type</th><th>Contacts</th><th>Last activity</th><th>Next follow-up</th></tr></thead><tbody>{visibleCompanies.map((item) => <Fragment key={item.id}><tr className={expandedOrganizationId === item.id ? "crm-table-row-expanded" : ""}><td><button type="button" className="crm-table-organization" onClick={() => toggleOrganization(item.id)} aria-expanded={expandedOrganizationId === item.id}>{item.name}<span>{expandedOrganizationId === item.id ? "Hide details" : "Show details"}</span></button></td><td>{titleCase(item.relationship_status)}</td><td>{titleCase(item.company_type)}</td><td>{item.contact_count}</td><td>{directoryDate(item.last_activity_at)}</td><td>{directoryDate(item.next_followup_at)}</td></tr>{expandedOrganizationId === item.id && <tr className="crm-expanded-row"><td colSpan="6"><div className="crm-expanded-content"><div><strong>Contact details</strong><span>{item.email || "No email"}{item.phone ? ` · ${item.phone}` : ""}</span>{item.website && <a href={item.website} target="_blank" rel="noreferrer">Visit website ↗</a>}</div>{item.address && <div><strong>Address</strong><span>{item.address}</span></div>}{item.notes && <div><strong>Notes</strong><span>{item.notes}</span></div>}{item.tags?.length > 0 && <div><strong>Tags</strong><span>{item.tags.join(", ")}</span></div>}<div className="crm-expanded-events"><strong>Logged activity</strong>{detailsLoadingId === item.id ? <span>Loading activity…</span> : detailsErrors[item.id] ? <span className="status error">{detailsErrors[item.id]}</span> : organizationDetails[item.id]?.activities?.length ? <div>{organizationDetails[item.id].activities.map((activity) => <article key={activity.id}><span className="activity-type">{activity.activity_type.replace("_", " ")}</span><b>{activity.summary}</b><small>{activity.contact_name ? `${activity.contact_name} · ` : ""}{dateText(activity.occurred_at)}</small></article>)}</div> : <span>No activity has been logged yet.</span>}</div><Link className="secondary-button" to={`/crm/companies/${item.id}`}>Open full organization record</Link></div></td></tr>}</Fragment>)}{!visibleCompanies.length && <tr><td colSpan="6" className="crm-empty-cell">No organizations match that search.</td></tr>}</tbody></table></div></section> : <section className="panel crm-panel crm-table-panel"><div className="section-heading"><h2>Contacts</h2><span>{loading ? "Loading…" : `${visibleContacts.length} shown`}</span></div><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>Contact</th><th>Organization</th><th>Title</th><th>Email</th><th>Phone</th></tr></thead><tbody>{!loading && visibleContacts.map((item) => <tr key={item.id}><td>{[item.first_name, item.last_name].filter(Boolean).join(" ")}</td><td>{item.company_id ? <button type="button" className="crm-table-link" onClick={() => { setSearch(""); setLeadsOnly(false); setActiveTab("organizations"); openOrganization(item.company_id); }}>{item.company_name || "View organization"}</button> : "—"}</td><td>{item.title || "—"}</td><td>{item.email || "—"}</td><td>{item.phone || "—"}</td></tr>)}{!loading && !visibleContacts.length && <tr><td colSpan="5" className="crm-empty-cell">No contacts match that search.</td></tr>}</tbody></table></div></section>}
    </div>
  </section>;
}

export default function CrmPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [company, setCompany] = useState({ name: "", company_type: "department", relationship_status: "prospect" });
  const [task, setTask] = useState({ company_id: "", title: "", due_at: "", priority: "normal" });
  const [activity, setActivity] = useState({ company_id: "", activity_type: "note", summary: "" });
  const [detail, setDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const detailRequestRef = useRef(0);
  const [directoryContacts, setDirectoryContacts] = useState(null);
  const [directoryLoading, setDirectoryLoading] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get("view") === "directory" ? "directory" : "dashboard";

  async function refresh() {
    try { setData(await fetchCrmDashboard()); } catch (err) { setError(err.message); }
  }
  useEffect(() => { refresh(); }, []);
  useEffect(() => {
    if (view !== "directory") return;
    let cancelled = false;
    setDirectoryLoading(true);
    fetchCrmContacts().then((result) => {
      if (!cancelled) setDirectoryContacts(result.contacts);
    }).catch((err) => {
      if (!cancelled) setError(err.message);
    }).finally(() => {
      if (!cancelled) setDirectoryLoading(false);
    });
    return () => { cancelled = true; };
  }, [view]);

  async function addCompany(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await createCrmCompany(company); setCompany({ name: "", company_type: "department", relationship_status: "prospect" }); await refresh(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function addTask(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await createCrmTask({ ...task, due_at: dueDateIso(task.due_at) }); setTask({ company_id: "", title: "", due_at: "", priority: "normal" }); await refresh(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function completeTask(id) {
    try { await updateCrmTask(id, "completed"); await refresh(); } catch (err) { setError(err.message); }
  }
  async function addActivity(event) {
    event.preventDefault(); setBusy(true); setError("");
    try { await createCrmActivity(activity); setActivity({ company_id: "", activity_type: "note", summary: "" }); await refresh(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  async function openDetail(type) {
    const requestId = ++detailRequestRef.current;
    setDetailLoading(true); setError("");
    try {
      if (type === "companies") { if (requestId === detailRequestRef.current) setDetail({ type, items: data.companies }); }
      if (type === "contacts") { const result = await fetchCrmContacts(); if (requestId === detailRequestRef.current) setDetail({ type, items: result.contacts }); }
      if (type === "overdue" || type === "today") { const result = await fetchCrmTasks(type); if (requestId === detailRequestRef.current) setDetail({ type, items: result.tasks }); }
    } catch (err) { if (requestId === detailRequestRef.current) setError(err.message); } finally { if (requestId === detailRequestRef.current) setDetailLoading(false); }
  }
  function closeDetail() { detailRequestRef.current += 1; setDetail(null); setDetailLoading(false); }
  function changeView(nextView) {
    setSearchParams(nextView === "directory" ? { view: "directory" } : {});
    setError("");
  }

  if (!data) return <p className={error ? "status error" : "lede"}>{error || "Loading your CRM…"}</p>;
  const { summary, companies, tasks, activities } = data;
  return <section className="crm-page">
    <div className="crm-heading"><div><span className="eyebrow">Relationship CRM</span><h1>Keep relationships moving.</h1></div><div className="crm-view-toggle" aria-label="CRM view"><button type="button" className={view === "dashboard" ? "active" : ""} onClick={() => changeView("dashboard")}>Dashboard</button><button type="button" className={view === "directory" ? "active" : ""} onClick={() => changeView("directory")}>All leads</button></div></div>
    {error && <p className="status error">{error}</p>}
    {view === "directory" ? <CrmDirectory companies={companies} contacts={directoryContacts} loading={directoryLoading} /> : <>
    <div className="crm-summary">
      <button type="button" className="crm-summary-card" onClick={() => openDetail("companies")}><strong>{summary.companies}</strong><span>Organizations</span><small>View list →</small></button><button type="button" className="crm-summary-card" onClick={() => openDetail("contacts")}><strong>{summary.contacts}</strong><span>Contacts</span><small>View list →</small></button><button type="button" className={`crm-summary-card ${summary.overdue ? "urgent" : ""}`} onClick={() => openDetail("overdue")}><strong>{summary.overdue}</strong><span>Overdue</span><small>View follow-ups →</small></button><button type="button" className="crm-summary-card" onClick={() => openDetail("today")}><strong>{summary.due_today}</strong><span>Due today</span><small>View follow-ups →</small></button>
    </div>
    {detail || detailLoading ? <section className="panel crm-panel crm-detail-panel"><div className="section-heading"><h2>{detail?.type === "companies" ? "All organizations" : detail?.type === "contacts" ? "All contacts" : detail?.type === "overdue" ? "Overdue follow-ups" : "Follow-ups due today"}</h2><button type="button" className="secondary-button" onClick={closeDetail}>Close</button></div>{detailLoading ? <p className="record-empty">Loading…</p> : detail?.items.length ? <div className="crm-list">{detail.items.map((item) => detail.type === "companies" ? <Link className="crm-company" to={`/crm/companies/${item.id}`} key={item.id}><span><strong>{item.name}</strong><span>{item.relationship_status} · {item.contact_count} contact{item.contact_count === 1 ? "" : "s"}</span></span><span className="crm-open">Open organization →</span></Link> : detail.type === "contacts" ? <Link className="crm-detail-item" to={`/crm/companies/${item.company_id}`} key={item.id}><strong>{[item.first_name, item.last_name].filter(Boolean).join(" ")}</strong><span>{item.title || "Contact"}{item.company_name ? ` · ${item.company_name}` : ""}</span></Link> : <Link className="crm-detail-item" to={`/crm/companies/${item.company_id}`} key={item.id}><strong>{item.title}</strong><span>{item.company_name || "No organization"}{item.contact_name ? ` · ${item.contact_name}` : ""} · due {dateText(item.due_at)}</span></Link>)}</div> : <p className="record-empty">Nothing to show here.</p>}</section> : null}
    <div className="crm-primary-grid">
      <section className="panel crm-panel crm-companies">
        <div className="section-heading"><div><h2>Organizations</h2></div></div>
        {companies.length ? <div className="crm-list">{companies.map((item) => <Link className="crm-company" to={`/crm/companies/${item.id}`} key={item.id} aria-label={`Open ${item.name}`}><span><strong>{item.name}</strong><span>{item.relationship_status} · {item.contact_count} contact{item.contact_count === 1 ? "" : "s"}</span></span><span className="crm-open">Open organization →</span></Link>)}</div> : <p className="record-empty">Add your first organization below to start building the CRM.</p>}
      </section>
      <section className="panel crm-panel">
        <div className="section-heading"><div><h2>Recent activity</h2></div></div>
        {activities.length ? <div className="crm-list">{activities.map((item) => <article className="crm-activity" key={item.id}><span className="activity-type">{item.activity_type.replace("_", " ")}</span><strong>{item.summary}</strong><span>{item.company_name || "General"} · {dateText(item.occurred_at)}</span></article>)}</div> : <p className="record-empty">Use “Log activity” below after a call, meeting, or email.</p>}
      </section>
    </div>
    <section className="panel crm-panel crm-followups"><div className="section-heading"><div><h2>Follow-ups that need attention</h2></div><span>{tasks.length} open</span></div>
      {tasks.length ? <div className="crm-list">{tasks.map((item) => <article className="crm-task" key={item.id}><div><strong>{item.title}</strong><span>{item.company_name || "No organization"} · due {dateText(item.due_at)}</span></div><button className="secondary-button" type="button" onClick={() => completeTask(item.id)}>Mark complete</button></article>)}</div> : <p className="record-empty">No open follow-ups. You are all caught up.</p>}
    </section>
    <section className="crm-actions-section"><div><span className="eyebrow">Quick actions</span><h2>What would you like to do?</h2></div>
      <div className="crm-actions-grid">
        <section className="panel crm-panel"><h3>Add an organization</h3><form className="crm-form" onSubmit={addCompany}><label>Organization name<input value={company.name} onChange={(e) => setCompany({ ...company, name: e.target.value })} required placeholder="Example Public Works" /></label><label>Type<select value={company.company_type} onChange={(e) => setCompany({ ...company, company_type: e.target.value })}><option value="agency">Agency</option><option value="department">Department</option></select></label><label>Relationship<select value={company.relationship_status} onChange={(e) => setCompany({ ...company, relationship_status: e.target.value })}><option value="prospect">Lead</option><option value="active">Active</option><option value="past">Past client</option><option value="partner">Partner</option><option value="inactive">Inactive</option></select></label><button className="primary" disabled={busy}>Add organization</button></form></section>
        <section className="panel crm-panel"><h3>Schedule a follow-up</h3><form className="crm-form" onSubmit={addTask}><label>Organization<select required value={task.company_id} onChange={(e) => setTask({ ...task, company_id: e.target.value })}><option value="">Choose an organization</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>What needs to happen?<input required value={task.title} onChange={(e) => setTask({ ...task, title: e.target.value })} placeholder="Call to check on project timeline" /></label><label>Due date<input required type="date" value={task.due_at} onChange={(e) => setTask({ ...task, due_at: e.target.value })} /></label><button className="primary" disabled={busy}>Schedule follow-up</button></form></section>
        <section className="panel crm-panel"><h3>Log activity</h3><form className="crm-form" onSubmit={addActivity}><label>Organization<select required value={activity.company_id} onChange={(e) => setActivity({ ...activity, company_id: e.target.value })}><option value="">Choose an organization</option>{companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Type<select value={activity.activity_type} onChange={(e) => setActivity({ ...activity, activity_type: e.target.value })}><option value="note">Note</option><option value="call">Call</option><option value="email">Email</option><option value="meeting">Meeting</option><option value="site_visit">Site visit</option><option value="proposal">Proposal</option></select></label><label>What happened?<textarea required value={activity.summary} onChange={(e) => setActivity({ ...activity, summary: e.target.value })} placeholder="Briefly capture the conversation or next context." /></label><button className="primary" disabled={busy}>Log activity</button></form></section>
      </div>
    </section>
    </>}
  </section>;
}
