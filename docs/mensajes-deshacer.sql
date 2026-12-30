-- Deshace supabase/migrations/20261231100000_mensajes.sql.
-- ATENCIÓN: borra los chats guardados, la agenda de proveedores y otros y lo anotado de a quién se le escribió para recuperarlo, y saca los avisos puestos sobre pedidos y seguimiento. No toca comprobantes, pedidos, clientes, el seguimiento ni los vínculos ya hechos. Clientes sigue andando solo con los pedidos.
-- Para solo frenarlo alcanza con apagarlo, y no se pierde nada: update public.wa_bus_modules set enabled=false where module='crm';
begin;
set local lock_timeout='3s';
drop table if exists public.crm_pulso cascade;
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname ~ '^crm_(recibir|tomar|anotar|soltar|leer|excluidos|operar|vincular|separar|ordenar|ordenar_deshacer|nota|excluir|incluir|recuperar|mes|configurar)$' loop
  execute format('drop function %s',f);
 end loop;
end $$;
drop schema if exists crm cascade; -- se lleva los disparadores crm_pedido_nuevo, crm_escribir y crm_agendar
update marcial_roles.puesto set reglas=reglas-'menu.mensajes';
update marcial_roles.asignacion set excepciones=excepciones-'menu.mensajes' where excepciones ? 'menu.mensajes';
delete from marcial_roles.catalogo where clave='menu.mensajes';
update marcial_roles.control set version=version+1 where id;
-- El gasto de IA ya anotado queda: por eso el módulo se apaga y no se borra.
update public.wa_bus_modules set enabled=false where module='crm';
notify pgrst,'reload schema';
commit;
