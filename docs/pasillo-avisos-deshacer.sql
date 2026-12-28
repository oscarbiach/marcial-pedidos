-- Deshace docs/pasillo-avisos.sql. Pasillo vuelve solo a consultar cada 10 segundos.
begin;
set local lock_timeout = '3s';
drop trigger if exists pasillo_avisar on public.pedidos;
drop trigger if exists pasillo_avisar on public.pedido_items;
drop trigger if exists pasillo_avisar on puesto_pasillo_privado.retiros;
drop function if exists puesto_pasillo_privado.avisar();
drop table if exists public.pasillo_avisos;
commit;
