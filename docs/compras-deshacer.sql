-- Deshace supabase/migrations/20261229190000_compras.sql.
-- ATENCIÓN: borra las compras y las fotos sin controlar. Si está Alertas, los vencimientos que salieron de una compra quedan ahí. No toca pedidos, productos ni stock.
-- Para solo dejar de mostrar Compras alcanza con sacarle el permiso a los puestos: así no se pierde nada.
-- No hace falta deshacer Alertas ni Ventas y retiros: siguen andando.
begin;
set local lock_timeout='3s';
drop table if exists public.compras,public.compras_pulso cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('op_clave','op_clave_proveedor','op_clave_numero','compra_json','compra_vencimientos','compra_soltar','compra_foto_libre','compra_cargada','compras_avisar','compra_cargar','compras_cargadas','compra_reconocer','compra_guardar','compra_eliminar','compras_leer','compra_foto_permitida') loop
  execute format('drop function %s',f);
 end loop;
end $$;
-- El permiso de las fotos vuelve a ser solo el de Feteo, salvo que Ventas y retiros lo siga usando.
do $do$ begin
 if to_regclass('public.ventas_retiro') is null then
  execute $f$create or replace function public.op_foto_permitida(n text) returns boolean language sql stable security definer set search_path='' as $$
 select n ~ '^feteo/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and public.marcial_puede('menu.feteo') $$$f$;
 end if;
end $do$;
update marcial_roles.puesto set reglas=reglas-'menu.compras'-'compras.controlar';
update marcial_roles.asignacion set excepciones=excepciones-'menu.compras'-'compras.controlar' where excepciones ?| array['menu.compras','compras.controlar'];
delete from marcial_roles.catalogo where clave in ('menu.compras','compras.controlar');
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
