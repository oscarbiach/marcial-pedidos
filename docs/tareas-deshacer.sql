-- Deshace supabase/migrations/20261230100000_tareas.sql.
-- ATENCIÓN: borra las tareas cargadas y lo que se marcó como hecho. No toca nada más.
-- Para solo dejar de mostrar Tareas alcanza con apagarlo a cada persona: así no se pierde nada.
begin;
set local lock_timeout='3s';
drop table if exists public.tareas_hechas,public.tareas,public.tareas_pulso cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('tareas_avisar','tarea_toca','tarea_json','tareas_faltan','tareas_de','tareas_puesto','tareas_prendido','tareas_resumir','tareas_resumen','tareas_leer','tareas_anteriores','tarea_guardar','tarea_eliminar','tarea_marcar') loop
  execute format('drop function %s cascade',f);
 end loop;
end $$;
update marcial_roles.puesto set reglas=reglas-'menu.tareas'-'tareas.dar';
update marcial_roles.asignacion set excepciones=excepciones-'menu.tareas'-'tareas.dar' where excepciones ?| array['menu.tareas','tareas.dar'];
delete from marcial_roles.catalogo where clave in ('menu.tareas','tareas.dar');
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
