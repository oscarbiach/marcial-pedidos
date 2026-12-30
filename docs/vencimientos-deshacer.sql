-- Deshace supabase/migrations/20261230120000_vencimientos.sql (Vencimientos y Alertas).
-- ATENCIÓN: borra los lotes anotados y su historial. No toca pedidos, productos ni stock.
-- Para solo dejar de mostrarlos alcanza con sacarle el permiso a los puestos: así no se pierde nada.
-- No hace falta deshacer Compras: sigue andando y guarda los vencimientos que se cargaron ahí. Si esto vuelve, los toma de nuevo.
begin;
set local lock_timeout='3s';
drop table if exists public.vencimientos,public.vencimientos_config,public.vencimientos_pulso cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('vencimientos_avisar','vencimiento_preparar','vencimiento_tipo','vencimiento_medida','vencimientos_ventas','vencimientos_vendidos','vencimientos_clientes','vencimientos_todo','vencimientos_exigir','vencimiento_terminado',
   'vencimientos_resumen','vencimientos_leer','vencimientos_producto','vencimientos_historial','vencimiento_guardar','vencimiento_terminar','vencimiento_borrar','vencimientos_avisar_antes') loop
  execute format('drop function %s',f);
 end loop;
end $$;
update marcial_roles.puesto set reglas=reglas-'menu.vencimientos'-'menu.alertas';
update marcial_roles.asignacion set excepciones=excepciones-'menu.vencimientos'-'menu.alertas' where excepciones ?| array['menu.vencimientos','menu.alertas'];
delete from marcial_roles.catalogo where clave in ('menu.vencimientos','menu.alertas');
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
