create table if not exists public.post_interests (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.assistance_posts(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (post_id, user_id)
);

create index if not exists post_interests_user_id_idx on public.post_interests (user_id);
create index if not exists post_interests_post_id_idx on public.post_interests (post_id);

alter table public.post_interests enable row level security;

grant select, insert, update, delete on table public.post_interests to service_role;
