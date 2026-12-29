-- Cada acción de la pretoma (los pedidos flotantes de Cargar) pasa a tener su permiso en Puestos y permisos.
-- Antes todas exigían además estar en la lista fija de cuentas administradoras (stock_acceso), que no se ve en esa pantalla:
-- un puesto podía figurar con todo permitido y tener la pretoma en «Solo lectura».
-- Valor inicial de los seis permisos: «panel_original», o sea esa misma lista. Nadie pierde ni gana nada,
-- salvo Soporte, que desde ahora puede hacer todo lo de la pretoma. Vincular desde la pretoma alcanza solo a contactos
-- con un pedido flotante sin cliente: no abre la vinculación de Clientes ni la de WhatsApp, que siguen como estaban.
-- Volver atrás: docs/permisos-pretoma-deshacer.sql. Se puede repetir sin cambiar nada.
begin;
set local lock_timeout='3s';

insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('pedido.pretoma_cargar','Pasar pedidos de la pretoma a la carga','panel_original','Usar APLICAR en un pedido flotante para completarlo y guardarlo.',false),
 ('pedido.pretoma_borrar','Borrar pedidos flotantes de la pretoma','panel_original','Los manda a la papelera de la pretoma. No borra pedidos ya guardados.',false),
 ('pedido.pretoma_restaurar','Ver y restaurar la papelera de la pretoma','panel_original','Recuperar un pedido flotante borrado.',false),
 ('pedido.pretoma_vaciar','Vaciar la papelera de la pretoma','panel_original','Elimina para siempre los pedidos flotantes borrados. No toca pedidos ya guardados.',true),
 ('pedido.pretoma_ignorar','Ignorar un contacto en la pretoma','panel_original','Los mensajes de ese contacto dejan de aparecer como pedidos flotantes.',true),
 ('pedido.pretoma_vincular','Asignar cliente a un pedido flotante','panel_original','Vincula el WhatsApp de un pedido flotante sin cliente a una ficha, para ese y los próximos pedidos. No habilita vincular desde Clientes.',true)
on conflict(clave) do nothing;

create or replace function pt.puede(p_op text) returns boolean language sql stable set search_path to '' as $$
 select coalesce(auth.uid() is not null
  and exists(select from public.wa_bus_modules where module='pretoma' and enabled)
  and (marcial_roles.efectivos(auth.uid())->>case p_op
   when 'descartar' then 'pedido.pretoma_borrar'
   when 'restaurar' then 'pedido.pretoma_restaurar'
   when 'vaciar' then 'pedido.pretoma_vaciar'
   when 'ignorar' then 'pedido.pretoma_ignorar'
   when 'vincular' then 'pedido.pretoma_vincular'
   else 'pedido.pretoma_cargar' end)::boolean,false)
$$;
revoke all on function pt.puede(text) from public,anon,authenticated;

-- Lo mismo que hace public.wa_review_client_link después de su control de permisos. Solo la llama pt_vincular, que ya controló.
create or replace function pt.vincular_ficha(p_cliente text,p_contacto text) returns void language plpgsql set search_path to '' as $$
begin
 perform pg_advisory_xact_lock(hashtext('wa-client:'||coalesce(p_cliente,'')));
 if not exists(select from public.wa_client_order_activity where nombre=p_cliente) or (select count(*) from public.clientes where nombre=p_cliente)<>1 then
  raise exception 'Customer missing or ambiguous';
 end if;
 update public.whatsapp_contacts set linked_client_name=p_cliente,updated_at=now() where contact_key=p_contacto and linked_client_name is null;
 if not found then raise exception 'This number is already linked to another customer' using errcode='40001';end if;
 insert into public.whatsapp_link_log(contact_key,client_name,action,done_by) values(p_contacto,p_cliente,'vincular',auth.uid());
 update public.whatsapp_client_review set deferred=false where client_name=p_cliente and deferred;
end $$;
revoke all on function pt.vincular_ficha(text,text) from public,anon,authenticated;

-- Se cambia solo la línea del permiso de cada función. Si el texto vigente no es el esperado, no se aplica nada.
do $migracion$
declare c record; f text; hechos int:=0;
begin
 for c in select * from (values
  ('marcial_roles.requisitos()','pedido.pretoma_borrar',
   '|| marcial_roles.requisitos_v4()',
   $n$|| marcial_roles.requisitos_v4() || '{
    "pedido.pretoma_cargar":["pedido.pretoma_ver"],
    "pedido.pretoma_borrar":["pedido.pretoma_ver"],
    "pedido.pretoma_restaurar":["pedido.pretoma_ver"],
    "pedido.pretoma_vaciar":["pedido.pretoma_restaurar"],
    "pedido.pretoma_ignorar":["pedido.pretoma_ver"],
    "pedido.pretoma_vincular":["pedido.pretoma_ver"]
  }'::jsonb$n$),
  ('public.pt_accion(uuid,text,uuid,text,boolean)','pt.puede(',
   'if not pt.permiso() then raise insufficient_privilege;end if;',
   'if not pt.puede(p_op) then raise insufficient_privilege;end if;'),
  ('public.pt_accion(uuid,text,uuid,text,boolean)','if p_op in (''descartar'',''restaurar'') then'||chr(10)||' update',
   $v$ if not coalesce(public.marcial_puede(case when p_op='descartar' then 'pedido.papelera' else 'pedido.restaurar' end),false) then raise insufficient_privilege; end if;$v$||chr(10),
   ''),
  ('public.pt_vaciar_papelera(uuid[])','pt.puede(',
   $v$if not pt.permiso() or not coalesce(public.marcial_puede('pedido.papelera'),false) then raise insufficient_privilege;end if;$v$,
   $n$if not pt.puede('vaciar') then raise insufficient_privilege;end if;$n$),
  ('public.pt_bandeja()','ve_papelera boolean',
   ' solo_lectura boolean := not pt.permiso();'||chr(10)||' permisos jsonb := marcial_roles.efectivos(auth.uid());',
   $n$ permisos jsonb := marcial_roles.efectivos(auth.uid());
 solo_lectura boolean := not coalesce((permisos->>'pedido.pretoma_cargar')::boolean,false);
 ve_papelera boolean := coalesce((permisos->>'pedido.pretoma_restaurar')::boolean,false);$n$),
  ('public.pt_bandeja()','where (ve_papelera or (',
   'where (not solo_lectura or (','where (ve_papelera or ('),
  ('public.pt_chat_para_vincular(uuid)','pt.puede(',
   $v$if not pt.permiso() or not coalesce(public.marcial_puede('whatsapp.vincular'),false) or not exists(select from public.whatsapp_access where user_id=auth.uid() and can_manage) then return null;end if;$v$,
   $n$if not pt.puede('vincular') then return null;end if;$n$),
  ('public.pt_vincular(text,text)','general boolean','declare t text; cid uuid;','declare t text; cid uuid; general boolean;'),
  ('public.pt_vincular(text,text)','general:=',
   $v$ if not pt.permiso() then raise insufficient_privilege;end if;
 perform public.wa_require_manager();
 perform public.marcial_exigir('whatsapp.vincular');$v$,
   $n$ general:=pt.permiso() and coalesce(public.marcial_puede('whatsapp.vincular'),false) and exists(select from public.whatsapp_access where user_id=auth.uid() and can_manage);
 -- Sin el permiso general de WhatsApp, solo el contacto de una pretoma abierta que todavía no tiene cliente.
 if not general and not exists(select from pt.fichas f where not f.cerrada
  and f.contacto=(select phone_number_id||':'||phone_number from public.whatsapp_contacts where contact_key=p_contacto)
  and public.pt_chat_para_vincular(f.id)->>'id'=p_contacto) then raise insufficient_privilege;end if;$n$),
  ('public.pt_vincular(text,text)','pt.vincular_ficha(',
   ' perform public.wa_review_client_link(p_cliente,p_contacto);',
   $n$ if general then perform public.wa_review_client_link(p_cliente,p_contacto);
 else perform pt.vincular_ficha(p_cliente,p_contacto);end if;$n$)
 ) v(funcion,ya,antes,despues) loop
  f:=pg_get_functiondef(c.funcion::regprocedure);
  if strpos(f,c.ya)>0 then continue;end if;
  if (length(f)-length(replace(f,c.antes,'')))<>length(c.antes) then raise exception 'La función % cambió: revisar antes de aplicar',c.funcion;end if;
  execute replace(f,c.antes,c.despues);
  hechos:=hechos+1;
 end loop;
 if hechos not in (0,10) then raise exception 'Quedó a medias (% de 10): no se aplica nada',hechos;end if;
end $migracion$;

-- Lo único nuevo: Soporte puede hacer todo lo de la pretoma. Si ya se eligió otra cosa en Puestos, se respeta.
-- revisado: sin tabla de respaldo porque solo agrega claves que antes no existían; deshacer las saca y deja todo como estaba.
update marcial_roles.puesto set reglas='{"pedido.pretoma_cargar":true,"pedido.pretoma_borrar":true,"pedido.pretoma_restaurar":true,
 "pedido.pretoma_vaciar":true,"pedido.pretoma_ignorar":true,"pedido.pretoma_vincular":true}'::jsonb||reglas where nombre='Soporte';
-- Un panel de Puestos abierto desde antes tiene que volver a abrirse para guardar.
update marcial_roles.control set version=version+1 where id;
commit;
