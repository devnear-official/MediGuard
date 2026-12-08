-- MediBox — 0011: Storage buckets and policies
-- Medical files are in a PRIVATE bucket. Clients only ever get short-lived signed URLs.
-- Path convention: medical-records/{family_member_id}/{uuid}.{ext}

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('medical-records', 'medical-records', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf']),
  ('avatars', 'avatars', false, 2097152, array['image/jpeg', 'image/png', 'image/webp']),
  ('article-covers', 'article-covers', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- medical-records: access follows the family member in the first path segment.
create policy "medical records: read" on storage.objects for select to authenticated
  using (bucket_id = 'medical-records' and public.can_view_member(public.try_uuid((storage.foldername(name))[1])));
create policy "medical records: upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'medical-records' and public.can_edit_member(public.try_uuid((storage.foldername(name))[1])));
create policy "medical records: update" on storage.objects for update to authenticated
  using (bucket_id = 'medical-records' and public.can_edit_member(public.try_uuid((storage.foldername(name))[1])))
  with check (bucket_id = 'medical-records' and public.can_edit_member(public.try_uuid((storage.foldername(name))[1])));
create policy "medical records: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'medical-records' and public.can_manage_member(public.try_uuid((storage.foldername(name))[1])));

-- avatars: {user_id}/...
create policy "avatars: own" on storage.objects for all to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- article covers: public read (bucket is public), staff write.
create policy "article covers: staff write" on storage.objects for insert to authenticated
  with check (bucket_id = 'article-covers' and public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
create policy "article covers: staff update" on storage.objects for update to authenticated
  using (bucket_id = 'article-covers' and public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
create policy "article covers: staff delete" on storage.objects for delete to authenticated
  using (bucket_id = 'article-covers' and public.has_any_role(array['super_admin', 'admin', 'content_manager']::public.app_role[]));
