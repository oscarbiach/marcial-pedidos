-- La lectura se configura por puesto o usuario. pt.permiso() sigue protegiendo las acciones.
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible)
values ('pedido.pretoma_ver','Ver pedidos en pretoma','todos',
 'Muestra las pretomas pendientes en Cargar pedido. Requiere acceso a Cargar y crear pedidos. No habilita cambios.',false);

CREATE OR REPLACE FUNCTION public.pt_bandeja()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 solo_lectura boolean := not pt.permiso();
 permisos jsonb := marcial_roles.efectivos(auth.uid());
begin
 if auth.uid() is null
    or not coalesce((permisos->>'pedido.pretoma_ver')::boolean,false)
    or not coalesce((permisos->>'pedido.crear')::boolean,false)
    or not coalesce((permisos->>'menu.cargar')::boolean,true)
    or not exists(select from public.wa_bus_modules where module='pretoma' and enabled)
 then return '[]'::jsonb;end if;
 return (select coalesce(jsonb_agg(f.datos||jsonb_build_object('soloLectura',solo_lectura,'id',f.id,'vence',extract(epoch from greatest(f.inicio+interval '48 hours',pt.fin_revision(coalesce(f.reabierta,f.inicio))+interval '24 hours',f.limite))*1000,'conciliado',f.conciliado is not null,'papelera',f.papelera or f.conciliado is not null,'dia',to_char(f.inicio at time zone 'America/Argentina/Buenos_Aires','YYYY-MM-DD'),'contexto',case when not f.papelera and f.conciliado is null then pt.contexto(f.cliente,f.inicio) end,'nombre',coalesce(c.nombre,pt.nombre(f.contacto),'Contacto'), 'alias_chat',(select jsonb_object_agg(a.alias,a.producto) from pt.alias_chat a where a.contacto=f.contacto and a.creado>now()-interval '180 days'),'agenda',ag.etiqueta,'perfil',ag.perfil,'sinCliente',f.cliente is null,'terminacion',case when f.cliente is null then right(f.contacto,4) end,'hora',to_char(f.inicio at time zone 'America/Argentina/Buenos_Aires','HH24:MI'),
 'coincide',pt.existente(f.cliente,f.inicio),'ocupado',coalesce(f.limite>now() and f.operador<>auth.uid(),false)) order by f.inicio),'[]'::jsonb)
 from pt.fichas f left join (select contacto,coalesce(verificado,agendado) etiqueta,perfil from pt.agenda_chat) ag on ag.contacto=f.contacto left join public.clientes c on c.id=f.cliente
 where (not solo_lectura or (not f.papelera and f.conciliado is null))
 and not f.cerrada and greatest(f.inicio+interval '48 hours',pt.fin_revision(coalesce(f.reabierta,f.inicio))+interval '24 hours',f.limite)>now() and exists(select from jsonb_array_elements(case when jsonb_typeof(f.datos->'lineas')='array' then f.datos->'lineas' else '[]'::jsonb end) l where nullif(trim(l->>'producto'),'') is not null) and not pt.excluido(f.contacto) and pt.cliente(f.contacto) is not distinct from f.cliente
 and (f.pedido is null or (f.limite<now() and not exists(select from public.pedidos p where p.id=f.pedido))));
end $function$
;
