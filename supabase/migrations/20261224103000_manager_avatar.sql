/* The manager's own avatar: a head taken from a photo or a generated cartoon, composited onto a
   body in the club's colours, kept in a private bucket only that manager can reach.

   Additive on purpose. The old public `avatar` column and the public `manager-avatars` bucket are
   untouched, so every manager who already has a photo keeps loading it exactly as before; the new
   path is only ever written by the avatar page and only ever read through the server. */

alter table public.manager_contracts
  add column if not exists avatar_head_path text,
  add column if not exists avatar_body_path text,
  add column if not exists avatar_thumb_path text,
  add column if not exists avatar_status text not null default 'none',
  add column if not exists avatar_updated_at timestamptz;

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'manager_contracts_avatar_status_check') then
    alter table public.manager_contracts
      add constraint manager_contracts_avatar_status_check
      check (avatar_status in ('none', 'ready', 'approved'));
  end if;
end $$;

/* Private: no public URL, no anonymous read, one folder per manager. */
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'manager-avatar-assets',
  'manager-avatar-assets',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = 8388608,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

drop policy if exists "avatar assets own read" on storage.objects;
create policy "avatar assets own read" on storage.objects
  for select to authenticated
  using (bucket_id = 'manager-avatar-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar assets own write" on storage.objects;
create policy "avatar assets own write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'manager-avatar-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar assets own update" on storage.objects;
create policy "avatar assets own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'manager-avatar-assets' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'manager-avatar-assets' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatar assets own delete" on storage.objects;
create policy "avatar assets own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'manager-avatar-assets' and (storage.foldername(name))[1] = auth.uid()::text);
