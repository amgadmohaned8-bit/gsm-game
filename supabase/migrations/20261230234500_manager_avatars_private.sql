-- The manager photos bucket is private now.
--
-- It used to be public: every manager's picture sat at an address built from their user id, and
-- anyone who had the address could download it. The address is written into
-- manager_contracts.avatar at upload time, so nothing stored changes here: the pictures stay
-- exactly where they are, and the app reads them through /api/avatar/legacy, which is the only
-- door left.
--
-- Order matters. This migration must go out WITH the code that reads through that route, not
-- before it: the moment the bucket is private every stored address stops loading, and the app is
-- what turns them back into pictures. Applying it alone blanks every manager photo.
--
-- The policies are the same shape as manager-avatar-assets (20261224103000_manager_avatar.sql):
-- one folder per manager, and only that manager may list, write or delete inside it. Reads for
-- the game itself go through the server, which holds the service role.

update storage.buckets set public = false where id = 'manager-avatars';

-- The live bucket also carries a hand-made read policy the repo never had, "Allow public avatar
-- viewing" (roles {public}, every object in the bucket, no folder check). A private bucket with
-- that policy on it is still readable by anyone, so it goes here, in the same change.
drop policy if exists "Allow public avatar viewing" on storage.objects;

-- The four below are all the bucket needs: nobody but the owner inside it, and the game's own
-- reads through the server.

drop policy if exists "manager avatars own read" on storage.objects;
create policy "manager avatars own read" on storage.objects
  for select to authenticated
  using (bucket_id = 'manager-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "manager avatars own write" on storage.objects;
create policy "manager avatars own write" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'manager-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "manager avatars own update" on storage.objects;
create policy "manager avatars own update" on storage.objects
  for update to authenticated
  using (bucket_id = 'manager-avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'manager-avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "manager avatars own delete" on storage.objects;
create policy "manager avatars own delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'manager-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
