-- Cardinal: errori dell'app sui dispositivi degli utenti, per accorgersene prima che li segnalino.
-- Da eseguire una volta nel SQL Editor del progetto Supabase. Si può rieseguire senza perdere dati.
--
-- L'app (js/errors.js) manda solo: messaggio dell'errore, file e riga, pila delle chiamate, pagina (senza codici dei
-- link pubblici), versione dell'app e tipo di browser. Niente email, niente dati della libreria.
-- Gli utenti possono solo aggiungere righe proprie: nessuno le rilegge dall'app. Si leggono dal pannello di Supabase
-- (Table Editor › client_errors, o la vista client_errors_summary qui sotto).
-- Le righe più vecchie di 90 giorni si cancellano da sole; con "Elimina account" spariscono (on delete cascade).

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
