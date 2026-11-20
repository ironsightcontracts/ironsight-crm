-- CRM follow-up reminders: each user may opt in from one or more devices.

create table public.crm_push_preferences (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  push_enabled boolean not null default true,
  timezone text not null default 'America/Denver',
  reminder_hour smallint not null default 8 check (reminder_hour between 0 and 23),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

create table public.crm_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.crm_push_deliveries (
  id bigserial primary key,
  subscription_id uuid not null references public.crm_push_subscriptions (id) on delete cascade,
  task_id uuid not null references public.crm_tasks (id) on delete cascade,
  delivery_date date not null,
  status text not null default 'sending' check (status in ('sending', 'sent', 'failed')),
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subscription_id, task_id, delivery_date)
);

create index crm_push_subscriptions_user_idx
  on public.crm_push_subscriptions (organization_id, user_id) where enabled;
create index crm_push_deliveries_task_idx
  on public.crm_push_deliveries (task_id, delivery_date);

alter table public.crm_push_preferences enable row level security;
alter table public.crm_push_subscriptions enable row level security;
alter table public.crm_push_deliveries enable row level security;

create policy crm_push_preferences_self on public.crm_push_preferences for all to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.organization_members m
    where m.organization_id = crm_push_preferences.organization_id and m.user_id = auth.uid()
  ))
  with check (user_id = auth.uid() and exists (
    select 1 from public.organization_members m
    where m.organization_id = crm_push_preferences.organization_id and m.user_id = auth.uid()
  ));

create policy crm_push_subscriptions_self on public.crm_push_subscriptions for all to authenticated
  using (user_id = auth.uid() and exists (
    select 1 from public.organization_members m
    where m.organization_id = crm_push_subscriptions.organization_id and m.user_id = auth.uid()
  ))
  with check (user_id = auth.uid() and exists (
    select 1 from public.organization_members m
    where m.organization_id = crm_push_subscriptions.organization_id and m.user_id = auth.uid()
  ));

create policy crm_push_deliveries_member_read on public.crm_push_deliveries for select to authenticated
  using (exists (
    select 1
    from public.crm_push_subscriptions s
    join public.organization_members m on m.organization_id = s.organization_id
    where s.id = crm_push_deliveries.subscription_id and m.user_id = auth.uid()
  ));

grant select, insert, update, delete on public.crm_push_preferences, public.crm_push_subscriptions to authenticated;
grant select on public.crm_push_deliveries to authenticated;
