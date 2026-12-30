-- =====================================================================
-- Hanindo Dashboard: the whole database setup in one file.
--
-- Replaces the old hand-run files (tracker-setup.sql, pricing-setup.sql,
-- expenses-setup.sql, notes-*-setup.sql, lockdown.sql). Everything below
-- is idempotent: safe to run on the live database (it only adds what is
-- missing) and on a new, empty Supabase project. Run it in the Supabase
-- SQL editor (project mtuteycxdhlqpdupqolb) whenever it changes.
--
-- To change the schema: add a new numbered section at the end, written
-- so it can run again (create ... if not exists, add column if not
-- exists, drop policy if exists ...), and run the whole file.
--
-- Preconditions for section 7 (access): an account exists, signing in
-- works, and "Allow new users to sign up" is OFF (Authentication ->
-- Sign In / Providers), otherwise anyone could create an account with
-- the public key.
--
-- NOT CREATED HERE (TODO): models, transactions, buying_prices, spares,
-- projects, line_items and others (Notes) were made by hand in the
-- Supabase table editor before setup files existed, and their exact
-- definitions were never written down. A new project set up from this
-- file alone will be missing them. To fill the gap, export their schema
-- from Supabase (Database -> Tables, or `supabase db dump --schema-only`)
-- and add a section per table. Until then this file only adds later
-- columns to "others" (if it exists); section 7 still locks all of them.
-- =====================================================================


-- 1. Project Tracker ---------------------------------------------------
create table if not exists public.tracker_projects (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  customer text,
  country text,
  office text,                             -- Singapore | Indonesia | China
  status text not null default 'Enquiry',  -- Enquiry|Quoted|Negotiation|Won|Lost|On hold|Other (free text)
  est_value numeric,
  currency text default 'USD',
  expected_date date,                      -- for a period: the period's last day (overdue checks)
  contact_name text,
  contact_info text,
  notes text
);
alter table public.tracker_projects
  add column if not exists products jsonb,                 -- ["TK180 Plastic", ...] products of interest
  add column if not exists contact_position text,
  add column if not exists payment text,                   -- Not paid | Partially paid | Fully paid (Won)
  add column if not exists expected_period text,           -- "2026-Q3" or "2026-12"
  add column if not exists solution text,                  -- Custom | Posiva | Fire fighting | free text
  add column if not exists next_followup date,
  add column if not exists low_priority boolean not null default false,  -- just waiting: sinks, no Quiet nag
  add column if not exists extra_contacts jsonb;           -- [{name,position,info}] contacts after the first

create table if not exists public.tracker_entries (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  project_id uuid not null references public.tracker_projects(id) on delete cascade,
  entry_date date,
  entry_type text default 'Note',          -- Meeting|Quotation|Call|Email|WhatsApp|Site visit|Payment received|Note
  title text,
  details text,
  attachments jsonb                        -- [{name,url}]
);
alter table public.tracker_entries
  add column if not exists amount numeric; -- Payment received: what came in; Purchase order: the PO's value (project's currency)


-- 2. Purchase Orders (and Fire fighting expense sheets) ----------------
create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  po_number text not null,
  office text,                             -- Indonesia | Shanghai | Singapore
  po_date date,
  vendor text default 'CUSTOM S.p.A.',
  currency text default 'USD',
  total numeric,
  notes text,
  attachments jsonb                        -- [{name,url}]
);
alter table public.purchase_orders
  add column if not exists invoice_no text,
  add column if not exists paid_date date,
  add column if not exists received_date date,
  add column if not exists section text,   -- empty = CUSTOM POs; otherwise an expense sheet (Fire fighting)
  add column if not exists project_id uuid references public.tracker_projects(id) on delete set null;

create table if not exists public.po_lines (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  pn text,
  description text,
  qty numeric,
  unit text,
  unit_price numeric,
  sort_order int
);
alter table public.po_lines
  add column if not exists category text,
  add column if not exists item_group text,
  add column if not exists supplier text,
  add column if not exists actual_total numeric,
  add column if not exists delivery numeric,
  add column if not exists note text;


-- 3. Pricing Calculator ------------------------------------------------
-- The app seeds the three default rules the first time the table is empty.
create table if not exists public.pricing_profiles (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null,
  match text,                              -- comma-separated keywords; empty = fallback rule
  sort_order int not null default 0,
  tiers jsonb not null,                    -- [{"min":1,"mult":1.2,"addon":30}, ...]
  types jsonb not null                     -- [{"name":"End user","markups":[1,0.6,0.6]}, ...]
);


-- 4. Expenses (Notes page) ---------------------------------------------
create table if not exists public.expenses (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz default now(),
  department text not null,                -- e.g. 'Fire fighting office', 'POSIVA'
  entry_date date,                         -- for sorting; a month-only date uses the 1st
  period text,                             -- shown instead of the date: 'Jan–Oct 2026', 'Dec 2025'
  description text not null,
  category text,
  amount numeric not null,
  currency text default 'IDR',
  kind text default 'spent',               -- 'spent' or 'received'
  paid_by text,                            -- company the payment went through
  note text,
  attachments jsonb default '[]'::jsonb
);


-- 5. Notes (table "others", created by hand: only later columns here) --
do $$
begin
  if to_regclass('public.others') is not null then
    alter table public.others
      add column if not exists category text,      -- "CUSTOM visits", "POSIVA updates", ...
      add column if not exists follow_up date,
      add column if not exists attachments jsonb;  -- [{name,url}] files on a note
  else
    raise notice 'Table public.others is missing: Notes columns skipped';
  end if;
end $$;


-- 6. File storage ------------------------------------------------------
-- PDFs and attachments live in the private "documents" bucket
-- (tracker/, po/, notes/ ... paths). The site fetches them with the sign-in.
insert into storage.buckets (id, name, public)
values ('documents', 'documents', false)
on conflict (id) do update set public = false;


-- 7. Access: signed-in people only -------------------------------------
-- Every table in public gets row level security and exactly one policy,
-- signed_in_all, for the authenticated role. Any other policy (such as
-- the old allow-all ones) is dropped. Covers tables created by hand too.
do $$
declare t text; pol record;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
    for pol in select policyname from pg_policies
               where schemaname = 'public' and tablename = t and policyname <> 'signed_in_all' loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    if not exists (select 1 from pg_policies
                   where schemaname = 'public' and tablename = t and policyname = 'signed_in_all') then
      execute format('create policy signed_in_all on public.%I for all to authenticated using (true) with check (true)', t);
    end if;
  end loop;
end $$;

-- Files: only signed-in people may read, upload, replace or delete.
drop policy if exists documents_select on storage.objects;
drop policy if exists documents_insert on storage.objects;
drop policy if exists documents_update on storage.objects;
drop policy if exists documents_delete on storage.objects;
create policy documents_select on storage.objects for select to authenticated using (bucket_id = 'documents');
create policy documents_insert on storage.objects for insert to authenticated with check (bucket_id = 'documents');
create policy documents_update on storage.objects for update to authenticated using (bucket_id = 'documents');
create policy documents_delete on storage.objects for delete to authenticated using (bucket_id = 'documents');


-- 8. Let the site see new columns right away --------------------------
notify pgrst, 'reload schema';


-- 9. Add Project defaults per customer ---------------------------------
-- What Add Project fills in for a known customer; null = leave it blank.
create table if not exists public.customer_defaults (
  customer text primary key,      -- full company name, offered as you type
  short_name text,                -- the name older records use, if different
  country text,
  office text,                    -- China | Indonesia | Singapore
  solution text,
  created_at timestamptz not null default now()
);
alter table public.customer_defaults enable row level security;
drop policy if exists signed_in_all on public.customer_defaults;
create policy signed_in_all on public.customer_defaults
  for all to authenticated using (true) with check (true);
notify pgrst, 'reload schema';


-- 10. Which PO a payment is for ----------------------------------------
-- On Payment received, Invoice and Delivery entries of a project with several POs;
-- null on a payment = oldest unpaid PO first. Deleting the PO entry keeps the payment.
alter table public.tracker_entries
  add column if not exists po_entry_id uuid references public.tracker_entries(id) on delete set null;
notify pgrst, 'reload schema';


-- Check: every public table should list signed_in_all / {authenticated}.
select tablename, policyname, roles from pg_policies where schemaname = 'public' order by tablename;


-- ===== EMERGENCY UNDO (opens every table to the public key again) =====
-- do $$ declare t text; begin
--   for t in select tablename from pg_tables where schemaname = 'public' loop
--     execute format('create policy open_all on public.%I for all to anon using (true) with check (true)', t);
--   end loop; end $$;
