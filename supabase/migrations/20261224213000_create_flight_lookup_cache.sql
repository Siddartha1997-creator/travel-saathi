create table if not exists public.flight_lookup_cache (
  flight_number text not null,
  travel_date date not null,
  payload jsonb not null,
  fetched_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (flight_number, travel_date)
);

alter table public.flight_lookup_cache enable row level security;
