-- Cardinal: tabelle per la sincronizzazione.
-- Da eseguire una volta nel SQL Editor del progetto Supabase "Cardinal 2.0".
-- Ogni utente vede e modifica solo le proprie righe (RLS).

-- Si può rieseguire senza perdere dati: crea solo quello che manca.

create table if not exists public.series (
  user_id    uuid    not null default auth.uid() references auth.users (id) on delete cascade,
  id         integer not null,          -- id della serie su AniList
  data       jsonb,                     -- la serie com'è in localStorage (volumi, titoli, copertina…)
  deleted    boolean not null default false,
  updated_at bigint  not null,          -- millisecondi: vince la modifica più recente
  primary key (user_id, id)
);

create table if not exists public.user_settings (
  user_id    uuid   primary key default auth.uid() references auth.users (id) on delete cascade,
  data       jsonb  not null,
  updated_at bigint not null
);

alter table public.series enable row level security;
alter table public.user_settings enable row level security;

drop policy if exists "series: solo le proprie" on public.series;
create policy "series: solo le proprie" on public.series
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "settings: solo le proprie" on public.user_settings;
create policy "settings: solo le proprie" on public.user_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.series, public.user_settings to authenticated;

-- Tag univoco del profilo (#K7QX2): il vincolo unique impedisce a due account di avere lo stesso tag.
create table if not exists public.user_tags (
  user_id    uuid        primary key default auth.uid() references auth.users (id) on delete cascade,
  tag        text        not null unique check (tag ~ '^[A-Z0-9]{3,5}$'),
  updated_at timestamptz not null default now()
);

alter table public.user_tags enable row level security;

drop policy if exists "tags: solo il proprio" on public.user_tags;
create policy "tags: solo il proprio" on public.user_tags
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_tags to authenticated;

-- Elimina account (dal profilo): cancella solo chi la chiama; le righe sopra spariscono con "on delete cascade".
create or replace function public.delete_my_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'non autenticato';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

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

-- ============================================================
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


-- ============================================================
-- 007: immagini del profilo in Storage (vedi 007_profile_images.sql)
-- ============================================================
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

-- ============ 008: errori dell'app sui dispositivi (vedi 008_client_errors.sql) ============
create table if not exists public.client_errors (
  id         bigint generated always as identity primary key,
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  version    text        check (char_length(version) <= 40),
  page       text        check (char_length(page) <= 200),
  message    text        not null check (char_length(message) <= 500),
  source     text        check (char_length(source) <= 300),
  stack      text        check (char_length(stack) <= 2000),
  ua         text        check (char_length(ua) <= 300),
  count      int         not null default 1 check (count between 1 and 1000)
);

create index if not exists client_errors_created on public.client_errors (created_at desc);

alter table public.client_errors enable row level security;

drop policy if exists "errori: solo aggiungere i propri" on public.client_errors;
create policy "errori: solo aggiungere i propri" on public.client_errors
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

-- niente select/update/delete per gli utenti: la tabella si legge solo dal pannello (service role)
revoke select, update, delete on public.client_errors from anon, authenticated;

-- pulizia: a ogni inserimento via le righe oltre i 90 giorni
create or replace function public.client_errors_cleanup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from public.client_errors where created_at < now() - interval '90 days';
  return null;
end $$;

drop trigger if exists client_errors_cleanup on public.client_errors;
create trigger client_errors_cleanup after insert on public.client_errors
  for each statement execute function public.client_errors_cleanup();

-- riassunto da leggere nel pannello: gli errori più frequenti degli ultimi 7 giorni
create or replace view public.client_errors_summary with (security_invoker = true) as
  select message, source, version,
         sum(count) as volte, count(distinct user_id) as utenti,
         min(created_at) as prima, max(created_at) as ultima
  from public.client_errors
  where created_at > now() - interval '7 days'
  group by message, source, version
  order by volte desc;

revoke all on public.client_errors_summary from anon, authenticated;
