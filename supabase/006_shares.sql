-- Cardinal: link pubblici in sola lettura (volumi mancanti, una lista, la libreria intera).
-- Da eseguire una volta nel SQL Editor del progetto Supabase, DOPO 005_lists.sql. Si può rieseguire senza perdere dati.
--
-- Ogni link è una riga con un codice casuale (token, 128 bit) e una copia di quello che si vede (data):
-- titoli, copertine, volumi, nome utente e tag di chi condivide. Mai l'email.
-- La copia la prepara e la aggiorna l'app di chi condivide, quando salva online.
-- Il proprietario vede e cambia solo i suoi link (RLS). Chi apre il link non legge la tabella:
-- passa da shared_get(token), che restituisce solo la riga con quel codice.
-- Revocare = cancellare la riga. Con "Elimina account" spariscono (on delete cascade).

create table if not exists public.shares (
  token      text   primary key check (token ~ '^[A-Za-z0-9_-]{20,64}$'),
  user_id    uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text   not null check (kind in ('missing', 'library', 'list')),
  list_id    text   check (list_id is null or list_id ~ '^[a-z0-9]{6,40}$'),
  data       jsonb  not null check (octet_length(data::text) < 1000000),
  updated_at bigint not null,
  check ((kind = 'list') = (list_id is not null))
);

-- un solo link per cosa condivisa (la libreria, i mancanti, ogni lista)
create unique index if not exists shares_one_per_thing on public.shares (user_id, kind, coalesce(list_id, ''));

alter table public.shares enable row level security;

drop policy if exists "link: solo i propri" on public.shares;
create policy "link: solo i propri" on public.shares
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.shares to authenticated;

-- Lettura pubblica di un link. Una lista eliminata (lapide in user_lists) non si vede più, anche prima
-- che l'app di chi l'ha condivisa cancelli il link.
create or replace function public.shared_get(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object('kind', s.kind, 'data', s.data, 'updated_at', s.updated_at)
  from public.shares s
  where s.token = p_token
    and not exists (
      select 1 from public.user_lists l
      where s.kind = 'list' and l.user_id = s.user_id and l.id = s.list_id and l.deleted
    );
$$;

revoke all on function public.shared_get(text) from public;
grant execute on function public.shared_get(text) to anon, authenticated;
