-- Deshace supabase/migrations/20261231140000_retiros.sql.
-- ATENCIÓN: borra las ventas y los cobros anotados. Los pedidos quedan como están: los despachados siguen despachados.
-- Para solo dejar de mostrar Ventas y retiros alcanza con sacarle el permiso a los puestos: así no se pierde nada.
-- No hace falta deshacer Compras: sigue andando, con sus fotos.
begin;
set local lock_timeout='3s';
drop trigger if exists retiro_seguir_pedido on public.pedidos;
drop table if exists public.ventas_retiro_cobros,public.ventas_retiro cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('retiro_precio_lista','retiro_precios','retiro_ficha','retiro_json','retiro_marcar_pago','retiro_registrar','retiro_cobrar','retiro_cobro_anular','retiro_anular','retiro_seguir_pedido','retiros_leer','retiros_deben') loop
  execute format('drop function %s',f);
 end loop;
end $$;
-- El permiso de las fotos vuelve a ser solo el de Feteo, salvo que Compras lo siga usando.
do $do$ begin
 if to_regclass('public.compras') is null then
  execute $f$create or replace function public.op_foto_permitida(n text) returns boolean language sql stable security definer set search_path='' as $$
 select n ~ '^feteo/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and public.marcial_puede('menu.feteo') $$$f$;
 end if;
end $do$;
update marcial_roles.puesto set reglas=reglas-'menu.retiros'-'retiros.anular';
update marcial_roles.asignacion set excepciones=excepciones-'menu.retiros'-'retiros.anular' where excepciones ?| array['menu.retiros','retiros.anular'];
delete from marcial_roles.catalogo where clave in ('menu.retiros','retiros.anular');
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
