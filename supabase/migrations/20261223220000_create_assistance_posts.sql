create table if not exists public.assistance_posts (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('request', 'offer')),
  name text not null,
  initials text not null,
  verified boolean not null default false,
  title text not null,
  flight text not null,
  origin text not null,
  destination text not null,
  travel_date date not null,
  departure_time text not null,
  amount numeric(10, 2) not null check (amount >= 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  negotiable boolean not null default true,
  details text not null,
  created_at timestamptz not null default now()
);

alter table public.assistance_posts enable row level security;
