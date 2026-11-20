-- CRM wording: use Agency or Department as the organization type.

update public.crm_companies
set company_type = case when company_type = 'agency' then 'agency' else 'department' end;

alter table public.crm_companies
  drop constraint if exists crm_companies_company_type_check;

alter table public.crm_companies
  alter column company_type set default 'department';

alter table public.crm_companies
  add constraint crm_companies_company_type_check
  check (company_type in ('agency', 'department'));
