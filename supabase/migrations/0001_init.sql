-- Split Pay Web initial schema
-- Run this in Supabase SQL Editor (or via Supabase CLI migrations).

create extension if not exists pgcrypto;

-- 1. Groups
create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  token text not null unique check (char_length(token) >= 22),
  created_at timestamptz not null default now()
);

-- 2. Members
create table if not exists public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 60),
  hidden boolean not null default false,
  qr_path text,
  qr_updated_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_members_group_id on public.members(group_id, created_at, id);

-- 3. Hangouts
create table if not exists public.hangouts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 100),
  date date not null default current_date,
  status text not null default 'open' check (status in ('open', 'settled')),
  created_at timestamptz not null default now()
);

create index if not exists idx_hangouts_group_id on public.hangouts(group_id, date desc, created_at desc);

-- 4. Hangout attendees
create table if not exists public.hangout_members (
  hangout_id uuid not null references public.hangouts(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  primary key (hangout_id, member_id)
);

create index if not exists idx_hangout_members_member on public.hangout_members(member_id);

-- 5. Items (whole kip integers only, never decimals)
create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  hangout_id uuid not null references public.hangouts(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  price_kip bigint not null check (price_kip > 0),
  paid_by uuid not null references public.members(id),
  created_by uuid references public.members(id),
  updated_by uuid references public.members(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_items_hangout_id on public.items(hangout_id, created_at asc);

-- 6. Item sharers
create table if not exists public.item_shares (
  item_id uuid not null references public.items(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  primary key (item_id, member_id)
);

create index if not exists idx_item_shares_member on public.item_shares(member_id);

-- 6b. Item payers (supports multiple people paying custom amounts for one item)
create table if not exists public.item_payers (
  item_id uuid not null references public.items(id) on delete cascade,
  member_id uuid not null references public.members(id),
  amount_kip bigint not null check (amount_kip > 0),
  primary key (item_id, member_id)
);

create index if not exists idx_item_payers_member on public.item_payers(member_id);

-- 7. Payments (stores both rounded amount paid and exact amount cleared)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  hangout_id uuid not null references public.hangouts(id) on delete cascade,
  from_member uuid not null references public.members(id),
  to_member uuid not null references public.members(id),
  amount_kip bigint not null check (amount_kip >= 0),
  cleared_kip bigint not null check (cleared_kip > 0),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_payments_hangout_id on public.payments(hangout_id, created_at desc);

-- 8. Receipts
create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  hangout_id uuid not null references public.hangouts(id) on delete cascade,
  file_path text not null,
  uploaded_by uuid references public.members(id),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists idx_receipts_hangout_id on public.receipts(hangout_id, created_at desc);

-- Security: enable Row Level Security on every table with NO public policies.
-- Only the Next.js server using SUPABASE_SERVICE_ROLE_KEY can read or write data.
alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.hangouts enable row level security;
alter table public.hangout_members enable row level security;
alter table public.items enable row level security;
alter table public.item_shares enable row level security;
alter table public.item_payers enable row level security;
alter table public.payments enable row level security;
alter table public.receipts enable row level security;

-- Private storage bucket for QR codes and receipt photos (no public access).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'split-pay-files',
  'split-pay-files',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update
set
  public = false,
  file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
