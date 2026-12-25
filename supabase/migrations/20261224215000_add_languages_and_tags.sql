alter table public.assistance_posts
  add column if not exists languages text[] not null default '{}',
  add column if not exists assistance_tags text[] not null default '{}';
