alter table public.assistance_posts
  add column if not exists request_for text check (request_for in ('self', 'someone_else')),
  add column if not exists traveler_relation text check (
    traveler_relation in (
      'parent',
      'parents',
      'grandparent',
      'relative',
      'spouse',
      'sibling',
      'child',
      'friend',
      'other'
    )
  ),
  add column if not exists traveler_name text check (char_length(traveler_name) <= 80);

alter table public.assistance_posts
  drop constraint if exists assistance_posts_request_for_kind_check,
  add constraint assistance_posts_request_for_kind_check check (
    (kind = 'offer' and request_for is null and traveler_relation is null and traveler_name is null)
    or (
      kind = 'request'
      and (request_for is null or request_for in ('self', 'someone_else'))
      and (
        (request_for = 'someone_else' and traveler_relation is not null)
        or (coalesce(request_for, 'self') = 'self' and traveler_relation is null and traveler_name is null)
      )
    )
  );
