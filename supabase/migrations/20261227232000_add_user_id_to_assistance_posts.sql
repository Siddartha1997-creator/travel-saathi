alter table public.assistance_posts
  add column if not exists user_id uuid references auth.users(id) on delete set null;

create index if not exists assistance_posts_user_flight_date_idx
  on public.assistance_posts (user_id, travel_date);
