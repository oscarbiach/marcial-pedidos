-- Deshace supabase/migrations/20261228200000_feteo.sql y 20261228210000_feteo_chips.sql.
-- ATENCIÓN: borra los pedidos, pesos y chips cargados en Feteo. No toca pedidos, repartos ni ningún otro módulo.
-- Para solo dejar de mostrar Feteo alcanza con sacarle el permiso a los puestos: así no se pierde nada.
-- Las fotos ya subidas quedan guardadas en la carpeta privada marcial-operacion.
begin;
set local lock_timeout='3s';
drop policy if exists operacion_subir on storage.objects;
drop policy if exists operacion_ver on storage.objects;
drop table if exists public.feteo_chips,public.feteos,public.feteo_pedidos,public.feteo_paquetes,public.feteo_faltantes,public.feteo_pulso cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('op_hoy','op_texto','op_fotos','op_foto_permitida','feteo_avisar','feteo_json','feteo_pedido_json','feteo_paquetes_dia','feteo_revisar','feteo_pedido_listo',
   'feteo_pedido','feteo_guardar','feteo_paquete','feteo_jornada','feteo_faltante','feteo_faltantes_leer','feteo_chips_json','feteo_chips_guardar') loop
  execute format('drop function %s',f);
 end loop;
end $$;
update marcial_roles.puesto set reglas=reglas-'menu.feteo'-'feteo.tiempos';
update marcial_roles.asignacion set excepciones=excepciones-'menu.feteo'-'feteo.tiempos' where excepciones ?| array['menu.feteo','feteo.tiempos'];
delete from marcial_roles.catalogo where clave in ('menu.feteo','feteo.tiempos');
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
