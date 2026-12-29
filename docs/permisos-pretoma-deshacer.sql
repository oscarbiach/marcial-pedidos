-- Deshace supabase/migrations/20261229150000_permisos_pretoma.sql: la pretoma vuelve a depender de la lista fija de administradores.
-- No borra pedidos ni pretomas. Para sacarle el permiso a un puesto alcanza con Administración, Puestos y permisos.
-- La app publicada sigue andando igual: sin estos permisos usa la marca «Solo lectura» de antes.
begin;
set local lock_timeout='3s';
do $deshacer$
declare c record; f text;
begin
 for c in select * from (values
  ('public.pt_accion(uuid,text,uuid,text,boolean)',
   'if not pt.puede(p_op) then raise insufficient_privilege;end if;',
   'if not pt.permiso() then raise insufficient_privilege;end if;'),
  ('public.pt_accion(uuid,text,uuid,text,boolean)',
   ' if p_op in (''descartar'',''restaurar'') then'||chr(10),
   ' if p_op in (''descartar'',''restaurar'') then'||chr(10)||$n$ if not coalesce(public.marcial_puede(case when p_op='descartar' then 'pedido.papelera' else 'pedido.restaurar' end),false) then raise insufficient_privilege; end if;$n$||chr(10)),
  ('public.pt_vaciar_papelera(uuid[])',
   $v$if not pt.puede('vaciar') then raise insufficient_privilege;end if;$v$,
   $n$if not pt.permiso() or not coalesce(public.marcial_puede('pedido.papelera'),false) then raise insufficient_privilege;end if;$n$),
  ('public.pt_bandeja()',
   $v$ permisos jsonb := marcial_roles.efectivos(auth.uid());
 solo_lectura boolean := not coalesce((permisos->>'pedido.pretoma_cargar')::boolean,false);
 ve_papelera boolean := coalesce((permisos->>'pedido.pretoma_restaurar')::boolean,false);$v$,
   ' solo_lectura boolean := not pt.permiso();'||chr(10)||' permisos jsonb := marcial_roles.efectivos(auth.uid());'),
  ('public.pt_bandeja()','where (ve_papelera or (','where (not solo_lectura or ('),
  ('public.pt_chat_para_vincular(uuid)',
   $v$if not pt.puede('vincular') then return null;end if;$v$,
   $n$if not pt.permiso() or not coalesce(public.marcial_puede('whatsapp.vincular'),false) or not exists(select from public.whatsapp_access where user_id=auth.uid() and can_manage) then return null;end if;$n$),
  ('public.pt_vincular(text,text)',
   $v$ if general then perform public.wa_review_client_link(p_cliente,p_contacto);
 else perform pt.vincular_ficha(p_cliente,p_contacto);end if;$v$,
   ' perform public.wa_review_client_link(p_cliente,p_contacto);'),
  ('public.pt_vincular(text,text)',
   $v$ general:=pt.permiso() and coalesce(public.marcial_puede('whatsapp.vincular'),false) and exists(select from public.whatsapp_access where user_id=auth.uid() and can_manage);
 -- Sin el permiso general de WhatsApp, solo el contacto de una pretoma abierta que todavía no tiene cliente.
 if not general and not exists(select from pt.fichas f where not f.cerrada
  and f.contacto=(select phone_number_id||':'||phone_number from public.whatsapp_contacts where contact_key=p_contacto)
  and public.pt_chat_para_vincular(f.id)->>'id'=p_contacto) then raise insufficient_privilege;end if;$v$,
   $n$ if not pt.permiso() then raise insufficient_privilege;end if;
 perform public.wa_require_manager();
 perform public.marcial_exigir('whatsapp.vincular');$n$),
  ('public.pt_vincular(text,text)','declare t text; cid uuid; general boolean;','declare t text; cid uuid;'),
  ('marcial_roles.requisitos()',$v$ || '{
    "pedido.pretoma_cargar":["pedido.pretoma_ver"],
    "pedido.pretoma_borrar":["pedido.pretoma_ver"],
    "pedido.pretoma_restaurar":["pedido.pretoma_ver"],
    "pedido.pretoma_vaciar":["pedido.pretoma_restaurar"],
    "pedido.pretoma_ignorar":["pedido.pretoma_ver"],
    "pedido.pretoma_vincular":["pedido.pretoma_ver"]
  }'::jsonb$v$,'')
 ) v(funcion,antes,despues) loop
  f:=pg_get_functiondef(c.funcion::regprocedure);
  if (length(f)-length(replace(f,c.antes,'')))<>length(c.antes) then raise exception 'La función % cambió: revisar antes de deshacer',c.funcion;end if;
  execute replace(f,c.antes,c.despues);
 end loop;
end $deshacer$;
drop function pt.puede(text); -- revisado: función nueva de este cambio, sin datos
drop function pt.vincular_ficha(text,text); -- revisado: función nueva de este cambio, sin datos
update marcial_roles.puesto set reglas=reglas-array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar','pedido.pretoma_vincular'] where reglas ?| array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar','pedido.pretoma_vincular']; -- revisado: saca solo los permisos nuevos
update marcial_roles.asignacion set excepciones=excepciones-array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar','pedido.pretoma_vincular'] where excepciones ?| array['pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar','pedido.pretoma_vincular']; -- revisado: saca solo los permisos nuevos
delete from marcial_roles.catalogo where clave in ('pedido.pretoma_cargar','pedido.pretoma_borrar','pedido.pretoma_restaurar','pedido.pretoma_vaciar','pedido.pretoma_ignorar','pedido.pretoma_vincular');
update marcial_roles.control set version=version+1 where id;
commit;
