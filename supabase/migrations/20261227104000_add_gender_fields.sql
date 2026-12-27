alter table public.assistance_posts
  add column if not exists gender text check (
    gender in ('female', 'male', 'non_binary', 'prefer_not_to_say')
  ),
  add column if not exists preferred_gender text check (
    preferred_gender in ('any', 'female', 'male')
  );
