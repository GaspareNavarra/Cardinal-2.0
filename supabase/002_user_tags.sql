-- Cardinal: tag univoco del profilo. Da eseguire una volta nel SQL Editor (non tocca le altre tabelle).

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
