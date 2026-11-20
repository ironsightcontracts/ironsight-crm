# Ironsight CRM

Ironsight CRM is a standalone relationship-management workspace for tracking organizations, contacts, activities, and follow-ups. It includes optional installed-web-app notifications for follow-ups that are due or overdue.

## What is included

- Separate Supabase authentication and CRM database
- Multi-tenant workspace data model with row-level security
- CRM dashboard, lead directory, organization records, contacts, activities, and follow-ups
- Per-device web-push reminders from the Profile page
- Hourly GitHub Actions sender that honors each person's time zone and reminder hour
- Vercel-ready React frontend and API functions

## Local setup

```bash
cp .env.example .env
npm install
npm run migrate
npm run dev
```

The web app runs at `http://localhost:5173`; its local API runs at `http://localhost:8787`.

## Create the Supabase project

1. Create a new Supabase project for Ironsight CRM. Do not reuse the opportunity-finder project.
2. In **Authentication → Providers**, enable Email.
3. Set the Site URL to the deployed CRM URL when it is available. Add local and production callback URLs:
   - `http://localhost:5173/auth/callback`
   - `http://localhost:5173/reset-password`
   - `https://YOUR-VERCEL-DOMAIN/auth/callback`
   - `https://YOUR-VERCEL-DOMAIN/reset-password`
4. Put the new project's connection pooler URL, project URL, and anonymous key in `.env`.
5. Run `npm run migrate` to create the workspace, CRM, and push-notification tables.

## Environment values

| Name | Used by | Notes |
| --- | --- | --- |
| `SUPABASE_CONNECTION_POOLER` | API, migrations, GitHub reminder job | Use the new CRM Supabase project's pooler URI. |
| `SUPABASE_URL` | API | New CRM Supabase project URL. |
| `SUPABASE_ANON_KEY` | API | New CRM anonymous/publishable key. |
| `VITE_SUPABASE_URL` | Browser | Same CRM project URL; safe to expose. |
| `VITE_SUPABASE_ANON_KEY` | Browser | Same CRM anonymous/publishable key; safe to expose. |
| `VAPID_SUBJECT` | API and reminder job | One app-owner contact, such as `mailto:support@example.com`. |
| `VAPID_PUBLIC_KEY` | API and reminder job | Safe to expose to subscribed browsers. |
| `VAPID_PRIVATE_KEY` | GitHub reminder job | Keep secret. Never put this in browser variables or source. |

Generate the VAPID key pair once:

```bash
npm run push:keys
```

## Deploy to Vercel

1. Import the public `ironsight-crm` GitHub repository into Vercel.
2. Keep the detected Vite build settings: `npm run build`, output directory `dist`.
3. Add the following Vercel environment variables for **Production**, **Preview**, and **Development**: `SUPABASE_CONNECTION_POOLER`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VAPID_SUBJECT`, and `VAPID_PUBLIC_KEY`.
4. Deploy. Copy its production URL into the Supabase Auth redirect URLs above, then redeploy if Vite environment values changed.

Vercel provides HTTPS, which is required for installed web-app notifications outside local development.

## GitHub reminder job

The reminder sender runs hourly from `.github/workflows/crm-push.yml`. Add these GitHub repository secrets:

- `SUPABASE_CONNECTION_POOLER`
- `VAPID_SUBJECT`
- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY`

The job sends each subscribed person one reminder per open follow-up per day. It uses that person's saved time zone and selected reminder hour. The VAPID subject identifies the app owner; it is not the recipient.

## Data migration

This repository intentionally starts with a fresh database. Existing CRM records from the opportunity-finder Supabase project should be exported and imported only after the new CRM project has been tested. The two applications remain independent.
