-- APLICADO el 28/12/2026 a las 10:31, con el OK de Oscar.
-- Avisos en vivo para Pasillo: la base avisa que algo cambió y la pantalla deja de preguntar cada 10 segundos.
-- La tabla solo tiene números. Pasillo entra sin usuario, por eso puede leerla cualquiera con la clave pública de la app:
-- no muestra pedidos, clientes ni productos. No modifica ningún dato existente.
-- Se puede correr dos veces sin problema. Se deshace con docs/pasillo-avisos-deshacer.sql.
begin;
set local lock_timeout = '3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde

-- Varias filas para que dos personas que guardan a la vez no se esperen entre sí.
create table if not exists public.pasillo_avisos(
  id smallint primary key check (id between 0 and 15),
  revision bigint not null default 1
);
alter table public.pasillo_avisos enable row level security;
revoke all on public.pasillo_avisos from public, anon, authenticated;
grant select on public.pasillo_avisos to anon, authenticated;
drop policy if exists pasillo_avisos_leer on public.pasillo_avisos;
create policy pasillo_avisos_leer on public.pasillo_avisos for select to anon, authenticated using (true);

create or replace function puesto_pasillo_privado.avisar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  -- Un solo aviso por operación aunque cambien varias tablas.
  if coalesce(current_setting('marcial.pasillo_avisado', true), '') <> pg_catalog.txid_current()::text then
    insert into public.pasillo_avisos as a(id) values (pg_catalog.pg_backend_pid() % 16)
    on conflict (id) do update set revision = a.revision + 1;
    perform pg_catalog.set_config('marcial.pasillo_avisado', pg_catalog.txid_current()::text, true);
  end if;
  return null;
exception when others then
  -- Un aviso que falla nunca puede impedir que se guarde un pedido.
  raise warning 'pasillo avisar: %', sqlerrm;
  return null;
end $$;
revoke all on function puesto_pasillo_privado.avisar() from public, anon, authenticated;

drop trigger if exists pasillo_avisar on public.pedidos;
create trigger pasillo_avisar after insert or update or delete on public.pedidos
  for each statement execute function puesto_pasillo_privado.avisar();
drop trigger if exists pasillo_avisar on public.pedido_items;
create trigger pasillo_avisar after insert or update or delete on public.pedido_items
  for each statement execute function puesto_pasillo_privado.avisar();
drop trigger if exists pasillo_avisar on puesto_pasillo_privado.retiros;
create trigger pasillo_avisar after insert or update or delete on puesto_pasillo_privado.retiros
  for each statement execute function puesto_pasillo_privado.avisar();

do $$ begin
  if not exists(select 1 from pg_publication_tables
    where pubname='supabase_realtime' and schemaname='public' and tablename='pasillo_avisos') then
    alter publication supabase_realtime add table public.pasillo_avisos;
  end if;
end $$;
commit;
