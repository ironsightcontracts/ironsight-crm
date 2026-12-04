/**
 * Sends one daily CRM reminder for each open task that is due or overdue.
 * Run hourly; recipient time zones and reminder hours are stored in Postgres.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as webpush from "web-push";
import { createClient } from "../server/db.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
let dryRun = false;

function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;
    const key = trimmed.slice(0, separator).trim();
    const value = trimmed.slice(separator + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

function requireSetting(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Set ${name} before sending device notifications`);
  return value;
}

function errorSummary(error) {
  const code = error.statusCode ? `${error.statusCode} ` : "";
  return `${code}${error.body || error.message || "Notification provider rejected the request"}`.slice(0, 500);
}

function reminderPayload(row) {
  const overdue = row.overdue;
  const company = row.company_name || "an organization";
  const contact = row.contact_name ? ` · ${row.contact_name}` : "";
  return JSON.stringify({
    title: overdue ? `Overdue follow-up: ${company}` : `Follow-up due today: ${company}`,
    body: `${row.task_title}${contact}`,
    url: `/crm/companies/${row.company_id}`,
    tag: `crm-follow-up-${row.task_id}`,
  });
}

async function findReminders(db) {
  const { rows } = await db.query(
    `select
       s.id as subscription_id,
       s.endpoint,
       s.p256dh,
       s.auth,
       t.id as task_id,
       t.title as task_title,
       c.id as company_id,
       c.name as company_name,
       nullif(concat_ws(' ', ct.first_name, ct.last_name), '') as contact_name,
       (now() at time zone p.timezone)::date as delivery_date,
       ((t.due_at at time zone p.timezone)::date < (now() at time zone p.timezone)::date) as overdue
     from crm_push_subscriptions s
     join crm_push_preferences p
       on p.organization_id = s.organization_id and p.user_id = s.user_id
     join crm_tasks t
       on t.organization_id = s.organization_id and t.status = 'open'
     join crm_companies c on c.id = t.company_id
     left join crm_contacts ct on ct.id = t.contact_id
     where s.enabled = true
       and p.push_enabled = true
       and extract(hour from now() at time zone p.timezone)::int >= p.reminder_hour
       and (t.due_at at time zone p.timezone)::date <= (now() at time zone p.timezone)::date
     order by s.id, t.due_at`,
  );
  return rows;
}

async function claimDelivery(db, row) {
  const { rows } = await db.query(
    `insert into crm_push_deliveries (subscription_id, task_id, delivery_date)
     values ($1, $2, $3)
     on conflict (subscription_id, task_id, delivery_date) do update
     set status = 'sending', error = null, updated_at = now()
     where crm_push_deliveries.status = 'failed'
     returning id`,
    [row.subscription_id, row.task_id, row.delivery_date],
  );
  return rows[0]?.id || null;
}

async function recordDelivery(db, deliveryId, status, error = null) {
  await db.query(
    `update crm_push_deliveries
     set status = $2,
         error = $3,
         sent_at = case when $2 = 'sent' then now() else null end,
         updated_at = now()
     where id = $1`,
    [deliveryId, status, error],
  );
}

async function main() {
  loadEnv();
  dryRun = process.env.PUSH_DRY_RUN === "true";
  if (!process.env.SUPABASE_CONNECTION_POOLER && !process.env.SUPABASE_CONNECTION_STRING) {
    throw new Error("Set SUPABASE_CONNECTION_POOLER or SUPABASE_CONNECTION_STRING before sending device notifications");
  }
  const subject = requireSetting("VAPID_SUBJECT");
  const publicKey = requireSetting("VAPID_PUBLIC_KEY");
  const privateKey = requireSetting("VAPID_PRIVATE_KEY");
  webpush.setVapidDetails(subject, publicKey, privateKey);

  const db = createClient();
  await db.connect();
  try {
    const reminders = await findReminders(db);
    let sent = 0;
    let skipped = 0;
    let failed = 0;

    for (const row of reminders) {
      if (dryRun) {
        sent += 1;
        continue;
      }
      const deliveryId = await claimDelivery(db, row);
      if (!deliveryId) {
        skipped += 1;
        continue;
      }
      try {
        await webpush.sendNotification(
          { endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } },
          reminderPayload(row),
          { TTL: 60 * 60 * 12, urgency: "high" },
        );
        await recordDelivery(db, deliveryId, "sent");
        sent += 1;
      } catch (error) {
        const summary = errorSummary(error);
        await recordDelivery(db, deliveryId, "failed", summary);
        if (error.statusCode === 404 || error.statusCode === 410) {
          await db.query(
            "update crm_push_subscriptions set enabled = false, updated_at = now() where id = $1",
            [row.subscription_id],
          );
        }
        failed += 1;
        console.error(`Could not send reminder for task ${row.task_id}: ${summary}`);
      }
    }

    const verb = dryRun ? "would send" : "sent";
    console.log(`CRM push reminders: ${sent} ${verb}, ${skipped} already delivered, ${failed} failed.`);
    if (failed) process.exitCode = 1;
  } finally {
    await db.end();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
