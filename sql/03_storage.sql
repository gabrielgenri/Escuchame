-- ============================================================================
-- SUPABASE STORAGE - BUCKET PARA PORTADAS DE HISTORIAS
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'portadas-historias',
  'portadas-historias',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do nothing;

drop policy if exists "portadas_public_read" on storage.objects;
create policy "portadas_public_read"
  on storage.objects for select
  using (bucket_id = 'portadas-historias');

drop policy if exists "portadas_auth_insert" on storage.objects;
create policy "portadas_auth_insert"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'portadas-historias'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "portadas_auth_update" on storage.objects;
create policy "portadas_auth_update"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'portadas-historias'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "portadas_auth_delete" on storage.objects;
create policy "portadas_auth_delete"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'portadas-historias'
    and (storage.foldername(name))[1] = auth.uid()::text
  );
