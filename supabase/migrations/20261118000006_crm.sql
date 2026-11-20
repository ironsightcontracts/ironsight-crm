-- CRM MVP: organizations, contacts, relationship activity, and follow-up tasks.

create table public.crm_companies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  company_type text not null default 'customer' check (company_type in ('customer', 'agency', 'partner', 'subcontractor', 'vendor', 'other')),
  relationship_status text not null default 'prospect' check (relationship_status in ('prospect', 'active', 'past', 'partner', 'inactive')),
  website text,
  phone text,
  email text,
  address text,
  notes text,
  tags text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name)
);

create table public.crm_contacts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete set null,
  first_name text not null,
  last_name text,
  title text,
  email text,
  phone text,
  preferred_contact_method text check (preferred_contact_method in ('email', 'phone', 'text', 'other')),
  relationship_role text,
  notes text,
  do_not_contact boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.crm_activities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  activity_type text not null check (activity_type in ('call', 'email', 'meeting', 'site_visit', 'proposal', 'project_update', 'note')),
  summary text not null,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table public.crm_tasks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  company_id uuid references public.crm_companies (id) on delete cascade,
  contact_id uuid references public.crm_contacts (id) on delete set null,
  title text not null,
  notes text,
  due_at timestamptz not null,
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high')),
  status text not null default 'open' check (status in ('open', 'completed', 'skipped')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index crm_companies_org_name_idx on public.crm_companies (organization_id, name);
create index crm_contacts_org_company_idx on public.crm_contacts (organization_id, company_id, last_name, first_name);
create index crm_activities_org_company_idx on public.crm_activities (organization_id, company_id, occurred_at desc);
create index crm_tasks_org_due_idx on public.crm_tasks (organization_id, status, due_at);

alter table public.crm_companies enable row level security;
alter table public.crm_contacts enable row level security;
alter table public.crm_activities enable row level security;
alter table public.crm_tasks enable row level security;

create policy crm_companies_member_all on public.crm_companies for all to authenticated
  using (exists (select 1 from public.organization_members m where m.organization_id = crm_companies.organization_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.organization_members m where m.organization_id = crm_companies.organization_id and m.user_id = auth.uid()));
create policy crm_contacts_member_all on public.crm_contacts for all to authenticated
  using (exists (select 1 from public.organization_members m where m.organization_id = crm_contacts.organization_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.organization_members m where m.organization_id = crm_contacts.organization_id and m.user_id = auth.uid()));
create policy crm_activities_member_all on public.crm_activities for all to authenticated
  using (exists (select 1 from public.organization_members m where m.organization_id = crm_activities.organization_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.organization_members m where m.organization_id = crm_activities.organization_id and m.user_id = auth.uid()));
create policy crm_tasks_member_all on public.crm_tasks for all to authenticated
  using (exists (select 1 from public.organization_members m where m.organization_id = crm_tasks.organization_id and m.user_id = auth.uid()))
  with check (exists (select 1 from public.organization_members m where m.organization_id = crm_tasks.organization_id and m.user_id = auth.uid()));

grant select, insert, update, delete on public.crm_companies, public.crm_contacts, public.crm_activities, public.crm_tasks to authenticated;
