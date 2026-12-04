import { getOrganizationId, requireUser, withDb } from "./db.js";

function send(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,PUT,POST,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(body);
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request body must be valid JSON");
    error.statusCode = 400;
    throw error;
  }
}

function cleanText(value) { return typeof value === "string" ? value.trim() : ""; }

function requireValue(value, label) {
  const cleaned = cleanText(value);
  if (cleaned) return cleaned;
  const error = new Error(`${label} is required`);
  error.statusCode = 400;
  throw error;
}

function validChoice(value, choices, fallback) { return choices.includes(value) ? value : fallback; }

function asTextArray(value) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") return value.split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
  return [];
}

function validTimezone(value) {
  const timezone = cleanText(value) || "America/Denver";
  try {
    Intl.DateTimeFormat("en-US", { timeZone: timezone });
  } catch {
    const error = new Error("Enter a valid time zone, such as America/Denver");
    error.statusCode = 400;
    throw error;
  }
  return timezone;
}

function validReminderHour(value) {
  const hour = Number(value);
  if (Number.isInteger(hour) && hour >= 0 && hour <= 23) return hour;
  const error = new Error("Choose a reminder time between 12:00 AM and 11:00 PM");
  error.statusCode = 400;
  throw error;
}

async function requireWorkspace(req) {
  const user = await requireUser(req);
  const organizationId = await withDb((db) => getOrganizationId(db, user.id));
  if (organizationId) return { user, organizationId };
  const error = new Error("Complete workspace setup first");
  error.statusCode = 404;
  throw error;
}

async function handleWorkspace(req, res) {
  const user = await requireUser(req);
  if (req.method === "GET") {
    const workspace = await withDb(async (db) => {
      const { rows } = await db.query(
        `select o.id, o.name, m.role
         from organization_members m join organizations o on o.id = m.organization_id
         where m.user_id = $1`,
        [user.id],
      );
      return rows[0] || null;
    });
    if (!workspace) return send(res, 404, { error: "Set up a workspace first" });
    return send(res, 200, { workspace });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const body = await readJson(req);
  const name = requireValue(body.organization_name, "Workspace name");
  const workspace = await withDb(async (db) => {
    await db.query("begin");
    try {
      const existing = await getOrganizationId(db, user.id);
      if (existing) {
        const error = new Error("This account already belongs to a workspace");
        error.statusCode = 409;
        throw error;
      }
      const { rows: organizations } = await db.query(
        "insert into organizations (name) values ($1) returning id, name",
        [name],
      );
      const organization = organizations[0];
      await db.query(
        "insert into organization_members (organization_id, user_id, role) values ($1, $2, 'owner')",
        [organization.id, user.id],
      );
      await db.query("commit");
      return { ...organization, role: "owner" };
    } catch (error) {
      await db.query("rollback");
      throw error;
    }
  });
  return send(res, 201, { workspace });
}

async function handleCrmDashboard(req, res, url) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  const { organizationId } = await requireWorkspace(req);
  const timezone = validTimezone(url.searchParams.get("timezone") || "UTC");
  const data = await withDb(async (db) => {
    const [summary, tasks, companies, activity] = await Promise.all([
      db.query(`select
        (select count(*)::int from crm_companies where organization_id = $1) as companies,
        (select count(*)::int from crm_contacts where organization_id = $1) as contacts,
        (select count(*)::int from crm_tasks where organization_id = $1 and status = 'open' and (due_at at time zone $2)::date < (now() at time zone $2)::date) as overdue,
        (select count(*)::int from crm_tasks where organization_id = $1 and status = 'open' and (due_at at time zone $2)::date = (now() at time zone $2)::date) as due_today`, [organizationId, timezone]),
      db.query(`select t.*, c.name as company_name, concat_ws(' ', ct.first_name, ct.last_name) as contact_name
        from crm_tasks t left join crm_companies c on c.id = t.company_id
        left join crm_contacts ct on ct.id = t.contact_id
        where t.organization_id = $1 and t.status = 'open' order by t.due_at asc limit 12`, [organizationId]),
      db.query(`select c.*,
          (select count(*)::int from crm_contacts ct where ct.company_id = c.id) as contact_count,
          (select max(a.occurred_at) from crm_activities a where a.company_id = c.id) as last_activity_at,
          (select min(t.due_at) from crm_tasks t where t.company_id = c.id and t.status = 'open') as next_followup_at
        from crm_companies c where c.organization_id = $1 order by c.updated_at desc`, [organizationId]),
      db.query(`select a.*, c.name as company_name, concat_ws(' ', ct.first_name, ct.last_name) as contact_name
        from crm_activities a left join crm_companies c on c.id = a.company_id
        left join crm_contacts ct on ct.id = a.contact_id
        where a.organization_id = $1 order by a.occurred_at desc limit 8`, [organizationId]),
    ]);
    return { summary: summary.rows[0], tasks: tasks.rows, companies: companies.rows, activities: activity.rows };
  });
  return send(res, 200, data);
}

async function handleCrmCompanies(req, res, url) {
  const { organizationId } = await requireWorkspace(req);
  if (req.method === "GET") {
    const search = cleanText(url.searchParams.get("q"));
    const { rows } = await withDb((db) => db.query(
      `select c.*, count(ct.id)::int as contact_count from crm_companies c
       left join crm_contacts ct on ct.company_id = c.id
       where c.organization_id = $1 and ($2 = '' or c.name ilike '%' || $2 || '%' or $2 = any(c.tags))
       group by c.id order by c.name`, [organizationId, search],
    ));
    return send(res, 200, { companies: rows });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const body = await readJson(req);
  const name = requireValue(body.name, "Organization name");
  const { rows } = await withDb((db) => db.query(
    `insert into crm_companies (organization_id, name, company_type, relationship_status, website, phone, email, address, notes, tags)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
    [organizationId, name, validChoice(body.company_type, ["agency", "department"], "department"), validChoice(body.relationship_status, ["prospect", "active", "past", "partner", "inactive"], "prospect"), cleanText(body.website) || null, cleanText(body.phone) || null, cleanText(body.email) || null, cleanText(body.address) || null, cleanText(body.notes) || null, asTextArray(body.tags)],
  ));
  return send(res, 201, rows[0]);
}

async function handleCrmCompany(req, res, companyId) {
  const { organizationId } = await requireWorkspace(req);
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  const result = await withDb(async (db) => {
    const { rows } = await db.query("select * from crm_companies where organization_id = $1 and id = $2", [organizationId, companyId]);
    if (!rows[0]) return null;
    const [contacts, tasks, activities] = await Promise.all([
      db.query("select * from crm_contacts where organization_id = $1 and company_id = $2 order by last_name nulls last, first_name", [organizationId, companyId]),
      db.query("select * from crm_tasks where organization_id = $1 and company_id = $2 order by status, due_at", [organizationId, companyId]),
      db.query("select a.*, concat_ws(' ', ct.first_name, ct.last_name) as contact_name from crm_activities a left join crm_contacts ct on ct.id = a.contact_id where a.organization_id = $1 and a.company_id = $2 order by a.occurred_at desc", [organizationId, companyId]),
    ]);
    return { company: rows[0], contacts: contacts.rows, tasks: tasks.rows, activities: activities.rows };
  });
  if (!result) return send(res, 404, { error: "Organization not found" });
  return send(res, 200, result);
}

async function handleCrmContacts(req, res) {
  const { organizationId } = await requireWorkspace(req);
  if (req.method === "GET") {
    const { rows } = await withDb((db) => db.query(
      `select ct.*, c.name as company_name, c.relationship_status as company_relationship_status,
              c.company_type, c.tags as company_tags, c.notes as company_notes
       from crm_contacts ct left join crm_companies c on c.id = ct.company_id
       where ct.organization_id = $1 order by c.name nulls last, ct.last_name nulls last, ct.first_name`,
      [organizationId],
    ));
    return send(res, 200, { contacts: rows });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const body = await readJson(req);
  const firstName = requireValue(body.first_name, "First name");
  const { rows } = await withDb((db) => db.query(
    `insert into crm_contacts (organization_id, company_id, first_name, last_name, title, email, phone, preferred_contact_method, relationship_role, notes, do_not_contact)
     select $1, c.id, $3, $4, $5, $6, $7, $8, $9, $10, $11 from crm_companies c
     where c.organization_id = $1 and c.id = $2 returning *`,
    [organizationId, body.company_id, firstName, cleanText(body.last_name) || null, cleanText(body.title) || null, cleanText(body.email) || null, cleanText(body.phone) || null, validChoice(body.preferred_contact_method, ["email", "phone", "text", "other"], null), cleanText(body.relationship_role) || null, cleanText(body.notes) || null, Boolean(body.do_not_contact)],
  ));
  if (!rows[0]) return send(res, 404, { error: "Organization not found" });
  return send(res, 201, rows[0]);
}

async function handleCrmActivities(req, res) {
  const { organizationId } = await requireWorkspace(req);
  if (req.method === "GET") {
    const { rows } = await withDb((db) => db.query(
      `select a.*, c.name as company_name, concat_ws(' ', ct.first_name, ct.last_name) as contact_name
       from crm_activities a left join crm_companies c on c.id = a.company_id
       left join crm_contacts ct on ct.id = a.contact_id
       where a.organization_id = $1 order by a.occurred_at desc`, [organizationId],
    ));
    return send(res, 200, { activities: rows });
  }
  if (req.method !== "POST") return send(res, 405, { error: "Method not allowed" });
  const body = await readJson(req);
  const summary = requireValue(body.summary, "Activity summary");
  const occurredAt = body.occurred_at ? new Date(body.occurred_at) : new Date();
  if (Number.isNaN(occurredAt.getTime())) return send(res, 400, { error: "Enter a valid activity date" });
  const { rows } = await withDb((db) => db.query(
    `insert into crm_activities (organization_id, company_id, contact_id, activity_type, summary, occurred_at)
     select $1, c.id, ct.id, $4, $5, $6 from crm_companies c
     left join crm_contacts ct on ct.id = $3 and ct.organization_id = $1 and ct.company_id = c.id
     where c.organization_id = $1 and c.id = $2 and ($3::uuid is null or ct.id is not null) returning *`,
    [organizationId, body.company_id, body.contact_id || null, validChoice(body.activity_type, ["call", "email", "meeting", "site_visit", "proposal", "project_update", "note"], "note"), summary, occurredAt.toISOString()],
  ));
  if (!rows[0]) return send(res, 404, { error: "Organization not found" });
  return send(res, 201, rows[0]);
}

async function handleCrmTasks(req, res, taskId, url) {
  const { organizationId } = await requireWorkspace(req);
  if (!taskId && req.method === "GET") {
    const filter = url.searchParams.get("filter") || "open";
    const where = ["t.organization_id = $1", "t.status = 'open'"];
    const parameters = [organizationId];
    if (filter === "overdue" || filter === "today") {
      parameters.push(validTimezone(url.searchParams.get("timezone") || "UTC"));
      where.push(`(t.due_at at time zone $2)::date ${filter === "overdue" ? "<" : "="} (now() at time zone $2)::date`);
    }
    const { rows } = await withDb((db) => db.query(
      `select t.*, c.name as company_name, concat_ws(' ', ct.first_name, ct.last_name) as contact_name
       from crm_tasks t left join crm_companies c on c.id = t.company_id
       left join crm_contacts ct on ct.id = t.contact_id
       where ${where.join(" and ")} order by t.due_at asc`, parameters,
    ));
    return send(res, 200, { tasks: rows });
  }
  if (taskId && req.method === "PUT") {
    const body = await readJson(req);
    const status = validChoice(body.status, ["open", "completed", "skipped"], "open");
    const { rows } = await withDb((db) => db.query(
      `update crm_tasks set status = $3, completed_at = case when $3 = 'completed' then now() else null end, updated_at = now()
       where organization_id = $1 and id = $2 returning *`, [organizationId, taskId, status],
    ));
    if (!rows[0]) return send(res, 404, { error: "Follow-up not found" });
    return send(res, 200, rows[0]);
  }
  if (!taskId && req.method === "POST") {
    const body = await readJson(req);
    const title = requireValue(body.title, "Follow-up title");
    const dueAt = new Date(body.due_at);
    if (Number.isNaN(dueAt.getTime())) return send(res, 400, { error: "Enter a valid follow-up date" });
    const { rows } = await withDb((db) => db.query(
      `insert into crm_tasks (organization_id, company_id, contact_id, title, notes, due_at, priority)
       select $1, c.id, ct.id, $4, $5, $6, $7 from crm_companies c
       left join crm_contacts ct on ct.id = $3 and ct.organization_id = $1 and ct.company_id = c.id
       where c.organization_id = $1 and c.id = $2 and ($3::uuid is null or ct.id is not null) returning *`,
      [organizationId, body.company_id, body.contact_id || null, title, cleanText(body.notes) || null, dueAt.toISOString(), validChoice(body.priority, ["low", "normal", "high"], "normal")],
    ));
    if (!rows[0]) return send(res, 404, { error: "Organization not found" });
    return send(res, 201, rows[0]);
  }
  return send(res, 405, { error: "Method not allowed" });
}

async function handlePushConfig(req, res) {
  if (req.method !== "GET") return send(res, 405, { error: "Method not allowed" });
  return send(res, 200, { publicKey: process.env.VAPID_PUBLIC_KEY || "" });
}

async function handlePushPreferences(req, res) {
  const { user, organizationId } = await requireWorkspace(req);
  if (req.method === "GET") {
    const { rows } = await withDb((db) => db.query(
      `insert into crm_push_preferences (organization_id, user_id) values ($1, $2)
       on conflict (organization_id, user_id) do update set updated_at = crm_push_preferences.updated_at returning *`,
      [organizationId, user.id],
    ));
    return send(res, 200, { preference: rows[0] });
  }
  if (req.method === "PUT") {
    const body = await readJson(req);
    const { rows } = await withDb((db) => db.query(
      `insert into crm_push_preferences (organization_id, user_id, push_enabled, timezone, reminder_hour)
       values ($1, $2, $3, $4, $5)
       on conflict (organization_id, user_id) do update set push_enabled = excluded.push_enabled, timezone = excluded.timezone, reminder_hour = excluded.reminder_hour, updated_at = now()
       returning *`,
      [organizationId, user.id, Boolean(body.push_enabled), validTimezone(body.timezone), validReminderHour(body.reminder_hour)],
    ));
    return send(res, 200, { preference: rows[0] });
  }
  return send(res, 405, { error: "Method not allowed" });
}

async function handlePushSubscriptions(req, res) {
  const { user, organizationId } = await requireWorkspace(req);
  if (req.method === "POST") {
    const body = await readJson(req);
    const endpoint = cleanText(body.endpoint);
    const p256dh = cleanText(body.keys?.p256dh);
    const auth = cleanText(body.keys?.auth);
    if (!endpoint || !p256dh || !auth) return send(res, 400, { error: "This device did not provide a valid notification subscription" });
    try {
      if (new URL(endpoint).protocol !== "https:") throw new Error("not secure");
    } catch {
      return send(res, 400, { error: "This device did not provide a valid notification subscription" });
    }
    const { rows } = await withDb((db) => db.query(
      `insert into crm_push_subscriptions (organization_id, user_id, endpoint, p256dh, auth, user_agent, enabled)
       values ($1, $2, $3, $4, $5, $6, true)
       on conflict (endpoint) do update set organization_id = excluded.organization_id, user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent, enabled = true, updated_at = now()
       returning id, enabled, created_at, updated_at`,
      [organizationId, user.id, endpoint, p256dh, auth, String(req.headers["user-agent"] || "").slice(0, 512) || null],
    ));
    return send(res, 201, { subscription: rows[0] });
  }
  if (req.method === "DELETE") {
    const body = await readJson(req);
    const endpoint = cleanText(body.endpoint);
    if (!endpoint) return send(res, 400, { error: "Choose a device to remove" });
    await withDb((db) => db.query("update crm_push_subscriptions set enabled = false, updated_at = now() where organization_id = $1 and user_id = $2 and endpoint = $3", [organizationId, user.id, endpoint]));
    return send(res, 200, { removed: true });
  }
  return send(res, 405, { error: "Method not allowed" });
}

export async function handleApiRequest(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  if (req.method === "OPTIONS") return send(res, 204, {});
  try {
    if (url.pathname === "/api/workspace") return await handleWorkspace(req, res);
    if (url.pathname === "/api/push/config") return await handlePushConfig(req, res);
    if (url.pathname === "/api/push/preferences") return await handlePushPreferences(req, res);
    if (url.pathname === "/api/push/subscriptions") return await handlePushSubscriptions(req, res);
    if (url.pathname === "/api/crm/dashboard") return await handleCrmDashboard(req, res, url);
    if (url.pathname === "/api/crm/companies") return await handleCrmCompanies(req, res, url);
    if (url.pathname === "/api/crm/contacts") return await handleCrmContacts(req, res);
    if (url.pathname === "/api/crm/activities") return await handleCrmActivities(req, res);
    if (url.pathname === "/api/crm/tasks") return await handleCrmTasks(req, res, null, url);
    const taskRoute = url.pathname.match(/^\/api\/crm\/tasks\/([^/]+)$/);
    if (taskRoute) return await handleCrmTasks(req, res, taskRoute[1], url);
    const companyRoute = url.pathname.match(/^\/api\/crm\/companies\/([^/]+)$/);
    if (companyRoute) return await handleCrmCompany(req, res, companyRoute[1]);
    return send(res, 404, { error: "Not found" });
  } catch (error) {
    console.error(error);
    return send(res, error.statusCode || 500, { error: String(error.message || error) });
  }
}
