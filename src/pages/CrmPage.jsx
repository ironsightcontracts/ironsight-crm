import { Fragment, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { fetchCrmCompany } from "../lib/api.js";

function dateText(value) {
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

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

function CrmDirectory({ companies, contacts, loading, activeTab, onTabChange }) {
  const [search, setSearch] = useState("");
  const [leadsOnly, setLeadsOnly] = useState(false);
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
    <div className="crm-directory">
      <div className="crm-directory-controls">
        <label className="crm-search">Search {activeTab === "organizations" ? "organizations" : "contacts"}<input value={search} onChange={(event) => setSearch(event.target.value)} placeholder={activeTab === "organizations" ? "Name, type, status, or keyword" : "Name, organization, title, phone, or email"} autoFocus /></label>
        {activeTab === "organizations" && <label className="crm-leads-toggle"><input type="checkbox" checked={leadsOnly} onChange={(event) => setLeadsOnly(event.target.checked)} /> Show leads only</label>}
      </div>
      {activeTab === "organizations" ? <section className="panel crm-panel crm-table-panel"><div className="section-heading"><h2>{leadsOnly ? "Leads" : "Organizations"}</h2><span>{visibleCompanies.length} shown</span></div><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>Organization</th><th>Status</th><th>Type</th><th>Contacts</th><th>Last activity</th><th>Next follow-up</th></tr></thead><tbody>{visibleCompanies.map((item) => <Fragment key={item.id}><tr className={expandedOrganizationId === item.id ? "crm-table-row-expanded" : ""}><td><button type="button" className="crm-table-organization" onClick={() => toggleOrganization(item.id)} aria-expanded={expandedOrganizationId === item.id}>{item.name}<span>{expandedOrganizationId === item.id ? "Hide details" : "Show details"}</span></button></td><td>{titleCase(item.relationship_status)}</td><td>{titleCase(item.company_type)}</td><td>{item.contact_count}</td><td>{directoryDate(item.last_activity_at)}</td><td>{directoryDate(item.next_followup_at)}</td></tr>{expandedOrganizationId === item.id && <tr className="crm-expanded-row"><td colSpan="6"><div className="crm-expanded-content"><div><strong>Contact details</strong><span>{item.email || "No email"}{item.phone ? ` · ${item.phone}` : ""}</span>{item.website && <a href={item.website} target="_blank" rel="noreferrer">Visit website ↗</a>}</div>{item.address && <div><strong>Address</strong><span>{item.address}</span></div>}{item.notes && <div><strong>Notes</strong><span>{item.notes}</span></div>}{item.tags?.length > 0 && <div><strong>Tags</strong><span>{item.tags.join(", ")}</span></div>}<div className="crm-expanded-events"><strong>Logged activity</strong>{detailsLoadingId === item.id ? <span>Loading activity…</span> : detailsErrors[item.id] ? <span className="status error">{detailsErrors[item.id]}</span> : organizationDetails[item.id]?.activities?.length ? <div>{organizationDetails[item.id].activities.map((activity) => <article key={activity.id}><span className="activity-type">{activity.activity_type.replace("_", " ")}</span><b>{activity.summary}</b><small>{activity.contact_name ? `${activity.contact_name} · ` : ""}{dateText(activity.occurred_at)}</small></article>)}</div> : <span>No activity has been logged yet.</span>}</div><Link className="secondary-button" to={`/crm/companies/${item.id}`}>Open full organization record</Link></div></td></tr>}</Fragment>)}{!visibleCompanies.length && <tr><td colSpan="6" className="crm-empty-cell">No organizations match that search.</td></tr>}</tbody></table></div></section> : <section className="panel crm-panel crm-table-panel"><div className="section-heading"><h2>Contacts</h2><span>{loading ? "Loading…" : `${visibleContacts.length} shown`}</span></div><div className="crm-table-wrap"><table className="crm-table"><thead><tr><th>Contact</th><th>Organization</th><th>Title</th><th>Email</th><th>Phone</th></tr></thead><tbody>{!loading && visibleContacts.map((item) => <tr key={item.id}><td>{[item.first_name, item.last_name].filter(Boolean).join(" ")}</td><td>{item.company_id ? <button type="button" className="crm-table-link" onClick={() => { setSearch(""); setLeadsOnly(false); onTabChange("organizations"); openOrganization(item.company_id); }}>{item.company_name || "View organization"}</button> : "—"}</td><td>{item.title || "—"}</td><td>{item.email || "—"}</td><td>{item.phone || "—"}</td></tr>)}{!loading && !visibleContacts.length && <tr><td colSpan="5" className="crm-empty-cell">No contacts match that search.</td></tr>}</tbody></table></div></section>}
    </div>
  </section>;
}

export { CrmDirectory };
