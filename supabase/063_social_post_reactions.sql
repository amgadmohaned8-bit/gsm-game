-- 063_social_post_reactions.sql
-- Likes and comments on the generated posts: the four journalists, the rival coaches and the
-- OraUltras round recap. Those posts are not rows in social_posts - they are built from the
-- career state and carry a stable text id (u-21, j-21-win-samouha), the same id for every
-- manager. Until now their likes and comments lived in the browser's local storage, so one
-- manager's reaction was invisible to everyone else.
--
-- This gives them the same shared, persisted reactions the real manager posts have, with the
-- same visibility rule: me, the managers of my rooms, and my friends (public.social_sees).

create table if not exists public.social_reactions (
  id uuid primary key default gen_random_uuid(),
  -- the generated post's own id, e.g. 'u-21' or 'j-21-win-samouha'
  post_key text not null,
  user_id uuid not null default auth.uid(),
  kind text not null check (kind in ('like', 'comment')),
  body text,
  parent_id uuid references public.social_reactions (id) on delete cascade,
  reply_to text,
  author_name text,
  created_at timestamptz not null default now(),
  -- a comment carries a body, a like does not
  check ((kind = 'like' and body is null) or (kind = 'comment' and body is not null))
);

create index if not exists social_reactions_post_idx on public.social_reactions (post_key, created_at);
create index if not exists social_reactions_user_idx on public.social_reactions (user_id);
-- one like per manager per post
create unique index if not exists social_reactions_one_like
  on public.social_reactions (post_key, user_id) where kind = 'like';

-- a reply must answer a comment on the same post
create or replace function public.social_reaction_parent_ok(pkey text, parent uuid) returns boolean
language sql security definer stable set search_path = public as $$
  select parent is null or exists (
    select 1 from public.social_reactions r
    where r.id = parent and r.post_key = pkey and r.kind = 'comment')
$$;

alter table public.social_reactions enable row level security;

drop policy if exists "social reactions read" on public.social_reactions;
drop policy if exists "social reactions add" on public.social_reactions;
drop policy if exists "social reactions delete" on public.social_reactions;

create policy "social reactions read" on public.social_reactions
  for select to authenticated using (public.social_sees(user_id));

create policy "social reactions add" on public.social_reactions
  for insert to authenticated with check (
    auth.uid() = user_id
    and (kind = 'like' or (kind = 'comment' and length(body) between 1 and 300))
    and public.social_reaction_parent_ok(post_key, parent_id)
  );

create policy "social reactions delete" on public.social_reactions
  for delete to authenticated using (auth.uid() = user_id);
