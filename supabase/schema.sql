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
