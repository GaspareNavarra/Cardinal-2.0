-- Cardinal: immagini del profilo (immagine e sfondo dell'intestazione) in Supabase Storage.
-- Da eseguire una volta nel SQL Editor del progetto Supabase.
-- Contenitore "profile", pubblico in lettura (l'indirizzo dell'immagine sta nel profilo).
-- Ognuno scrive e cancella solo nella sua cartella: <id utente>/avatar-....jpg, <id utente>/banner-....jpg

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile', 'profile', true, 3145728, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "profile: leggo le mie" on storage.objects;
drop policy if exists "profile: carico nelle mie" on storage.objects;
drop policy if exists "profile: cambio le mie" on storage.objects;
drop policy if exists "profile: cancello le mie" on storage.objects;

-- serve per elencare e cancellare i propri file (la lettura pubblica passa dall'indirizzo pubblico)
create policy "profile: leggo le mie" on storage.objects for select to authenticated
  using (bucket_id = 'profile' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "profile: carico nelle mie" on storage.objects for insert to authenticated
  with check (bucket_id = 'profile' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "profile: cambio le mie" on storage.objects for update to authenticated
  using (bucket_id = 'profile' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "profile: cancello le mie" on storage.objects for delete to authenticated
  using (bucket_id = 'profile' and (storage.foldername(name))[1] = (select auth.uid())::text);
