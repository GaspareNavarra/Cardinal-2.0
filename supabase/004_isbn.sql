-- Cardinal: memoria condivisa dei codici ISBN (aggiunta di volumi con la fotocamera).
-- Da eseguire una volta nel SQL Editor del progetto Supabase. Si può rieseguire.
--
-- Quando qualcuno conferma "questo ISBN è il volume N della serie X", la sua conferma finisce qui.
-- Ognuno vede e cambia solo le proprie righe; gli altri ricevono, tramite isbn_lookup(), solo la risposta
-- più confermata (serie, volume, quante conferme), mai chi l'ha data. Con "Elimina account" le righe spariscono.

create table if not exists public.isbn_votes (
  isbn       text        not null check (isbn ~ '^97[89][0-9]{10}$'),
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  anilist_id integer     not null check (anilist_id > 0),
  volume     integer     not null check (volume between 1 and 999),
  updated_at timestamptz not null default now(),
  primary key (isbn, user_id)
);

alter table public.isbn_votes enable row level security;

drop policy if exists "isbn: solo le proprie" on public.isbn_votes;
create policy "isbn: solo le proprie" on public.isbn_votes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- La risposta più confermata per un ISBN (a parità di conferme, la più recente).
create or replace function public.isbn_lookup(p_isbn text)
returns table (anilist_id integer, volume integer, votes integer)
language sql
stable
security definer
set search_path = ''
as $$
  select v.anilist_id, v.volume, count(*)::integer as votes
  from public.isbn_votes v
  where v.isbn = p_isbn
  group by v.anilist_id, v.volume
  order by count(*) desc, max(v.updated_at) desc
  limit 1;
$$;

revoke all on function public.isbn_lookup(text) from public, anon;
grant execute on function public.isbn_lookup(text) to authenticated;
