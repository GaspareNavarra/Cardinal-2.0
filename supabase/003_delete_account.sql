-- Cardinal: "Elimina account" dal profilo. Da eseguire una volta nel SQL Editor del progetto Supabase.
-- La funzione cancella l'utente che la chiama (e solo lui): le sue righe in series, user_settings e user_tags
-- spariscono da sole grazie a "on delete cascade". Gira con i permessi del proprietario (security definer)
-- perché un utente normale non può toccare auth.users.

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
