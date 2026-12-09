-- Cardinal: liste con nome ("Da comprare a Lucca", "Consigliati a Marco"…).
-- Da eseguire una volta nel SQL Editor del progetto Supabase. Si può rieseguire senza perdere dati.
--
-- Funziona come la tabella series: una riga per lista, vince la modifica più recente (updated_at in ms),
-- le liste eliminate restano come lapidi (deleted = true) così la rimozione arriva agli altri dispositivi.
-- Ognuno vede e cambia solo le proprie righe. Con "Elimina account" spariscono (on delete cascade).

create table if not exists public.user_lists (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         text    not null check (id ~ '^[a-z0-9]{6,40}$'),
  data       jsonb   check (data is null or octet_length(data::text) < 200000),
  deleted    boolean not null default false,
  updated_at bigint  not null,
  primary key (user_id, id)
);

alter table public.user_lists enable row level security;

drop policy if exists "liste: solo le proprie" on public.user_lists;
create policy "liste: solo le proprie" on public.user_lists
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_lists to authenticated;
