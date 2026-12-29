-- Funciones de la pretoma y de los permisos como estaban antes de 20261229150000_permisos_pretoma.sql.
-- Es la única copia en el repositorio de pt_accion y pt_vaciar_papelera. La usa tests/pretoma-permisos-db.cjs.
CREATE OR REPLACE FUNCTION pt.permiso()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(auth.uid() is not null and public.stock_es_admin() and public.marcial_puede('pedido.pretoma_ver')
 and coalesce((marcial_roles.efectivos(auth.uid())->>'menu.cargar')::boolean,true)
 and exists(select from public.wa_bus_modules where module='pretoma' and enabled),false)
$function$;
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
end $function$;
CREATE OR REPLACE FUNCTION public.pt_accion(p_id uuid, p_op text, p_token uuid DEFAULT NULL::uuid, p_nombre text DEFAULT NULL::text, p_revisado boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f pt.fichas; t uuid:=gen_random_uuid(); nom text;
begin
 if not pt.permiso() then raise insufficient_privilege;end if;
 select * into strict f from pt.fichas where id=p_id and not cerrada and (greatest(inicio+interval '48 hours',pt.fin_revision(coalesce(reabierta,inicio))+interval '24 hours',limite)>now() or (limite>now() and operador=auth.uid() and reserva=p_token and p_op in ('liberar','guardar','tomar'))) for update;
 if pt.excluido(f.contacto) or pt.cliente(f.contacto) is distinct from f.cliente then raise exception 'contacto';end if;
 if f.pedido is not null and (f.limite>now() or exists(select from public.pedidos where id=f.pedido)) then raise exception 'ocupado';end if;
 if f.limite>now() and f.operador<>auth.uid() then raise exception 'ocupado';end if;
 if p_op in ('descartar','restaurar') then
 if not coalesce(public.marcial_puede(case when p_op='descartar' then 'pedido.papelera' else 'pedido.restaurar' end),false) then raise insufficient_privilege; end if;
 update pt.fichas set reabierta=case when p_op='restaurar' then now() else reabierta end,archivo_auto=null,conservar=conservar or p_op='restaurar',conciliado=null,papelera=(p_op='descartar'),operador=null,reserva=null,limite=null,pedido=null where id=p_id;
 return '{}'::jsonb;end if;
 if f.papelera or f.conciliado is not null then raise exception 'papelera';end if;
 if p_op='ignorar' then
 insert into pt.exclusiones(contacto,autor) values(f.contacto,auth.uid()) on conflict do nothing;
 update pt.fichas set cerrada=true where contacto=f.contacto and pedido is null;
 update public.wa_bus_jobs set estado='ignorado',turno=null,motivo='excluido' where module='pretoma' and mensaje in(select k from public.wa_bus_events where contact=f.contacto) and estado in ('pendiente','procesando');
 update pt.cola set cuerpo=null,sesion=null,vence=null where k in(select k from public.wa_bus_events where contact=f.contacto);
 return '{}'::jsonb;
 end if;
 if p_op='liberar' and f.operador=auth.uid() and f.reserva=p_token then
 update pt.fichas set limite=null,reserva=null,operador=null where id=p_id;return '{}'::jsonb;end if;
 if p_op='renovar' and f.operador=auth.uid() and f.reserva=p_token and f.pedido is null then
 update pt.fichas set limite=now()+interval '15 minutes' where id=p_id;
 return '{}'::jsonb;end if;
 if p_op='iniciar' then
 update pt.fichas set limite=now()+interval '15 minutes',operador=auth.uid(),reserva=t,pedido=null where id=p_id;
 return jsonb_build_object('token',t);end if;
 if f.cliente is null and p_op='tomar' then
 if nullif(trim(p_nombre),'') is null or length(p_nombre)>180 then raise exception 'cliente';end if;
 begin
 select id,nombre into strict f.asignado,nom from public.clientes where nombre=p_nombre and eliminado_en is null and fusionado_en is null;
 exception when no_data_found then f.asignado:=null;nom:=p_nombre;end;
 elsif f.cliente is null and f.asignado is null then nom:=f.libre;
 else
 select nombre into strict nom from public.clientes where id=coalesce(f.cliente,f.asignado) and eliminado_en is null and fusionado_en is null;
 end if;
 if nom is distinct from p_nombre then raise exception 'cliente';end if;
 if pt.existente(coalesce(f.cliente,f.asignado),f.inicio) and p_revisado is not true then raise exception 'coincidencia';end if;
 if p_op='tomar' then
 update pt.fichas set limite=now()+interval '15 minutes',asignado=f.asignado,libre=case when f.cliente is null and f.asignado is null then nom end,operador=auth.uid(),reserva=t,pedido=null where id=p_id;
 return jsonb_build_object('token',t);
 elsif p_op='guardar' and f.operador=auth.uid() and f.reserva=p_token then
 update pt.fichas set limite=now()+interval '15 minutes',pedido='ped_'||replace(p_id::text,'-','') where id=p_id;
 return jsonb_build_object('id','ped_'||replace(p_id::text,'-',''));
 end if;
 raise exception 'actualizar';
end $function$;
CREATE OR REPLACE FUNCTION public.pt_vaciar_papelera(p_ids uuid[])
 RETURNS uuid[]
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare retiradas uuid[];
begin
 if not pt.permiso() or not coalesce(public.marcial_puede('pedido.papelera'),false) then raise insufficient_privilege;end if;
 if coalesce(cardinality(p_ids),0)=0 then return array[]::uuid[];end if;
 with elegibles as (
 select f.id from pt.fichas f where f.id=any(p_ids) and not f.cerrada and (f.papelera or f.conciliado is not null)
 and f.pedido is null and (f.limite is null or f.limite<=now())
 and not pt.excluido(f.contacto) and pt.cliente(f.contacto) is not distinct from f.cliente
 for update of f skip locked
 ), cerradas as (
 update pt.fichas f set cerrada=true,datos='{}'::jsonb,operador=null,reserva=null,limite=null,libre=null
 from elegibles e where f.id=e.id returning f.id)
 select coalesce(array_agg(id),array[]::uuid[]) into retiradas from cerradas;
 return retiradas;
end $function$;
CREATE OR REPLACE FUNCTION public.pt_chat_para_vincular(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not pt.permiso() or not coalesce(public.marcial_puede('whatsapp.vincular'),false) or not exists(select from public.whatsapp_access where user_id=auth.uid() and can_manage) then return null;end if;
 return (select jsonb_build_object('id',w.contact_key,'numero',w.phone_number)
 from pt.fichas f join public.whatsapp_contacts w on w.phone_number_id||':'||w.phone_number=f.contacto
 where f.id=p_id and not f.papelera and not f.cerrada and f.pedido is null and f.conciliado is null and f.cliente is null and w.linked_client_name is null and not pt.excluido(f.contacto) and coalesce(f.limite,now())<=now() and pt.fin_revision(coalesce(f.reabierta,f.inicio))>now());
end $function$;
CREATE OR REPLACE FUNCTION public.pt_vincular(p_contacto text, p_cliente text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare t text; cid uuid;
begin
 if not pt.permiso() then raise insufficient_privilege;end if;
 perform public.wa_require_manager();
 perform public.marcial_exigir('whatsapp.vincular');
 select phone_number_id||':'||phone_number into strict t from public.whatsapp_contacts where contact_key=p_contacto and linked_client_name is null for update;
 select id into strict cid from public.clientes where nombre=p_cliente and eliminado_en is null and fusionado_en is null;
 perform 1 from pt.fichas where contacto=t and not cerrada for update;
 if exists(select from pt.fichas where contacto=t and limite>now() and pedido is null) then raise exception 'ocupado';end if;
 perform public.wa_review_client_link(p_cliente,p_contacto);
 if pt.cliente(t) is distinct from cid then raise exception 'ambiguo';end if;
 update pt.fichas set cliente=cid,asignado=null,libre=null,limite=null,reserva=null,operador=null where contacto=t and cliente is null and pedido is null and not cerrada and greatest(inicio+interval '48 hours',pt.fin_revision(coalesce(reabierta,inicio))+interval '24 hours',limite)>now();
end $function$;
CREATE OR REPLACE FUNCTION public.wa_review_client_link(p_client text, p_contact text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare current_link text;
begin
 perform public.marcial_exigir('whatsapp.vincular'); 
 perform wa_require_manager();
 perform pg_advisory_xact_lock(hashtext('wa-client:'||coalesce(p_client,'')));
 if not exists(select 1 from wa_client_order_activity where nombre=p_client)
 or (select count(*) from clientes where nombre=p_client)<>1 then
  raise exception 'Customer missing or ambiguous';
 end if;
 select linked_client_name into current_link from whatsapp_contacts where contact_key=p_contact for update;
 if not found then raise exception 'Contact missing'; end if;
 if current_link is not null and current_link<>p_client then
  raise exception 'This number is already linked to another customer' using errcode='40001';
 end if;
 if current_link is distinct from p_client then
  update whatsapp_contacts set linked_client_name=p_client,updated_at=now() where contact_key=p_contact;
  insert into whatsapp_link_log(contact_key,client_name,action,done_by) values(p_contact,p_client,'vincular',auth.uid());
 end if;
 -- Ya vinculado: deja de estar «pospuesto» (si alguna vez se le quitan todos los números, vuelve a la revisión normal).
 update whatsapp_client_review set deferred=false where client_name=p_client and deferred;
end $function$;
CREATE OR REPLACE FUNCTION public.wa_require_manager()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
 if auth.uid() is null or not coalesce((select can_manage from whatsapp_access where user_id=auth.uid()),false) then
  raise exception 'Management permission required' using errcode='42501';
 end if;
end $function$;
CREATE OR REPLACE FUNCTION public.marcial_exigir(k text)
 RETURNS void
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if auth.uid() is not null and not public.marcial_puede(k) then
  raise insufficient_privilege using message='Tu puesto no permite esta acción · '||coalesce((select titulo from marcial_roles.catalogo where clave=k),k);
 end if;
end $function$;
CREATE OR REPLACE FUNCTION marcial_roles.requisitos()
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select coalesce(jsonb_object_agg(clave,jsonb_build_array('menu.'||split_part(clave,'.',1))),'{}'::jsonb)
   || marcial_roles.requisitos_v4() || '{"mapa.vivo":["mapa.ver_todos"]}'::jsonb || '{
    "puestos.alta_usuario":["puestos.administrar"],
    "puestos.baja_usuario":["puestos.administrar"],
    "puestos.eliminar_puesto":["puestos.administrar"]
  }'::jsonb || '{
    "admin.pin":["admin.pasillo"],
    "admin.historial_editar":["admin.historial"],
    "clientes.crear":["admin.clientes"],
    "clientes.editar":["admin.clientes"],
    "clientes.nombre":["clientes.editar"],
    "clientes.direccion":["clientes.editar"],
    "clientes.observaciones":["clientes.editar"],
    "clientes.baja":["admin.clientes"],
    "clientes.restaurar":["admin.clientes"],
    "clientes.fusion":["admin.clientes"],
    "clientes.vendedor":["clientes.editar"],
    "clientes.historial":["admin.clientes"],
    "productos.crear":["admin.productos"],
    "productos.editar":["admin.productos"],
    "productos.eliminar":["admin.productos"],
    "productos.restaurar":["admin.productos"],
    "productos.alias":["admin.productos"],
    "productos.detectar":["admin.productos"],
    "productos.nombre":["productos.editar"],
    "productos.medidas":["productos.editar"],
    "productos.caja":["productos.editar"],
    "productos.feteado":["productos.editar"],
    "productos.activar":["productos.editar"],
    "productos.preparacion":["admin.productos"],
    "pedido.pretoma_ver":["pedido.crear","menu.cargar"],
    "camara.mover":["menu.camara"],
    "camara.elegir":["menu.camara"],
    "camara.configurar":["menu.camara"],
    "precios.editar":["admin.precios"],
    "precios.historial":["admin.precios"],
    "clientes.bonif":["admin.bonificaciones"],
    "precios.mensaje":["precios.consultar"],
    "precios.copiar":["precios.mensaje"],
    "notas.editar":["notas.edicion"],
    "notas.fecha":["notas.edicion"],
    "pagos.editar":["pagos.config"],
    "pagos.proveedor":["pagos.editar"],
    "pagos.importe":["pagos.editar"],
    "pagos.fecha":["pagos.editar"],
    "pagos.eliminar":["pagos.config"],
    "pagos.restaurar":["pagos.config"],
    "stock.monitor":["menu.stock"],
    "bitacora.anular":["bitacora.pagos"],
    "bitacora.corregir":["bitacora.horarios"],
    "bitacora.eliminar":["bitacora.horarios"],
    "bitacora.quitar_dia":["bitacora.horarios"]
   }'::jsonb
 from marcial_roles.catalogo where clave ~ '^(notas|pagos|bitacora|llegadas|comprobantes|whatsapp)\.'
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.requisitos_v4()
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
 select '{
  "pedido.peso_retiro":["menu.pedidos"],
  "pedido.quitar_foto":["menu.pedidos"],
  "pedido.foto_retiro":["menu.pedidos"],
  "pedidos.vaciar_papelera":["menu.pedidos"],
  "reparto.retiros":["menu.pedidos"],
  "mapa.ubicaciones":["menu.mapa"],
  "mapa.entregas":["menu.mapa"],
  "mapa.ver_todos":["menu.mapa"],
  "mapa.alternar":["menu.mapa"],
  "mapa.filtros":["menu.mapa"],
  "mapa.destinos":["mapa.ubicaciones"],
  "mapa.ubicar":["mapa.ubicaciones"],
  "mapa.corregir":["mapa.ubicaciones"],
  "mapa.cambiar_direccion":["mapa.ubicaciones"],
  "mapa.ruta":["mapa.ver_todos"],
  "mapa.guardar":["mapa.ruta"],
  "mapa.agregar":["mapa.ruta"],
  "mapa.quitar":["mapa.ruta"],
  "mapa.orden":["mapa.ruta"],
  "mapa.descartar":["mapa.ruta"],
  "mapa.optimizar":["mapa.orden"],
  "mapa.operar_entregas":["mapa.entregas","reparto.ruta"],
  "seguimiento.etiquetar":["menu.clientes"],
  "seguimiento.etiquetas":["menu.clientes"],
  "seguimiento.borrar_etiqueta":["menu.clientes"],
  "reparto.foto":["menu.reparto"],
  "reparto.armado":["menu.reparto"],
  "reparto.control_ver":["menu.reparto"],
  "reparto.hojas":["menu.reparto"],
  "reparto.quitar_foto":["menu.reparto"],
  "reparto.mover":["menu.reparto"],
  "reparto.volver":["menu.reparto"],
  "reparto.listo":["menu.reparto"],
  "reparto.retirar":["menu.reparto"],
  "reparto.cargar":["reparto.control_ver","reparto.control","pedido.despachar"],
  "reparto.hoja_guardar":["reparto.hojas"],
  "reparto.hoja_copiar":["reparto.hojas"],
  "reparto.hoja_eliminar":["reparto.hojas"],
  "reparto.llegar":["reparto.ruta"],
  "reparto.control":["menu.reparto"],
  "reparto.mi_ruta":["menu.reparto"],
  "bitacora.fichar":["menu.bitacora"],
  "bitacora.pausa":["bitacora.fichar"],
  "pedido.fijo_crear":["pedido.fijos"],
  "pedido.fijo_editar":["pedido.fijos"],
  "pedido.fijo_quitar":["pedido.fijos"],
  "reparto.entregar":["reparto.ruta"],
  "reparto.deshacer":["reparto.ruta"],
  "reparto.cobrar":["reparto.ruta"],
  "comprobantes.revisar":["comprobantes.historial"],
  "comprobantes.restaurar":["comprobantes.papelera"],
  "mapa.extra":["mapa.agregar","mapa.guardar"],
  "mapa.limpiar":["mapa.quitar","mapa.guardar"],
  "reparto.enviar":["menu.pedidos"]
 }'::jsonb
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.contexto(u uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with perfil as materialized (
  select (select rol from public.bitacora_acceso where cuenta_id=u) rol,
    exists(select from public.stock_acceso where user_id=u) admin,
    exists(select from public.seg_usuarios where user_id=u) cartera,
    public.auditoria_usuario(u) nombre
 )
 select jsonb_build_object(
  'iniciales',jsonb_build_object(
    'menu.notas',exists(select from public.notas_acceso where user_id=u),
    'menu.pagos',exists(select from public.proveedores_pagos_acceso where user_id=u),
    'menu.bitacora',rol is not null,
    'menu.clientes',cartera,
    'menu.stock',admin or nombre in ('Juan Marcos','PASILLO'),
    'precios.consultar',cartera and nombre<>'Thiago',
    'menu.whatsapp',cartera and nombre<>'Thiago',
    'menu.comprobantes',admin,
    'menu.llegadas',nombre in ('Oscar','Thiago','Joaquin','PASILLO'),
    'menu.mapa',nombre in ('Oscar','Thiago','Joaquin')),
  'bloqueos',coalesce((select jsonb_object_agg(clave,motivo) from (
    select clave,case
      when clave='menu.bitacora' and rol is null then 'Sin cuenta vinculada en Bitácora'
      when clave in ('bitacora.fichar','bitacora.pausa') and rol='supervisor' then 'Solo para quien registra su propia jornada'
      when clave like 'bitacora.%' and clave not in ('bitacora.dia','bitacora.fichar','bitacora.pausa')
        and rol='trabajador' then 'Solo para supervisión de Bitácora'
      when clave in ('menu.clientes','menu.whatsapp') and not cartera then 'Sin cuenta de seguimiento vinculada'
      when clave like 'stock.%' and clave<>'stock.monitor' and not admin then 'Solo para administración de inventario'
      when clave='puestos.administrar' and not admin then 'Solo para cuentas administradoras'
    end motivo from marcial_roles.catalogo
  ) c where motivo is not null),'{}'::jsonb))
 from perfil
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.resolver(u uuid, r jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with perfil as materialized (select exists(select from public.stock_acceso s where s.user_id=u) as admin,
  public.auditoria_usuario(u) as nombre)
 select coalesce((select jsonb_object_agg(clave,case base
   when 'todos' then true
   when 'ruta' then coalesce(nombre in ('Oscar','Joaquin','Thiago'),false)
   when 'admin' then coalesce((r->>'puestos.administrar')::boolean,false) and admin
   when 'panel_original' then admin
   when 'envio_original' then coalesce(nombre in ('Oscar','Joaquin','Thiago'),false)
     and coalesce((r->>'reparto.mover')::boolean,false)
   else coalesce((r->>base)::boolean,false) end)
 from marcial_roles.catalogo,perfil where base is not null and not (r ? clave)),'{}') || r
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.resolver_acceso(u uuid, r jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with c as materialized (select marcial_roles.contexto(u) datos)
 select marcial_roles.aplicar_requisitos((datos->'iniciales')||marcial_roles.resolver(u,r)||
   coalesce((select jsonb_object_agg(k,false) from jsonb_object_keys(datos->'bloqueos') k),'{}'::jsonb)) from c
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.aplicar_requisitos(r jsonb)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 with recursive aristas as (
   select key k,jsonb_array_elements_text(value) padre from jsonb_each(marcial_roles.requisitos())
 ), bloqueados(k) as (
   select k from aristas where not coalesce((r->>padre)::boolean,padre like 'menu.%')
   union select a.k from aristas a join bloqueados b on b.k=a.padre
 )
 select r||coalesce((select jsonb_object_agg(k,false) from bloqueados where r ? k),'{}'::jsonb)
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.efectivos(u uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select case when exists(select from marcial_roles.cuentas where usuario=u and baja is not null)
 then '{"_baja":true}'::jsonb else coalesce((select marcial_roles.resolver_acceso(u,coalesce(p.reglas,'{}') || a.excepciones)
 from marcial_roles.asignacion a left join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u),'{}'::jsonb) end
$function$;
CREATE OR REPLACE FUNCTION public.marcial_puede(p_permiso text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select (p_permiso <> 'puestos.administrar' or public.stock_es_admin()) and coalesce((marcial_roles.efectivos(auth.uid())->>p_permiso)::boolean,false)
$function$;
CREATE OR REPLACE FUNCTION public.stock_es_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select exists (select 1 from stock_acceso where user_id = auth.uid());
$function$;
CREATE OR REPLACE FUNCTION public.marcial_mi_puesto()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 with perfil as materialized (select marcial_roles.efectivos(auth.uid()) permisos) select (select permisos from perfil) || jsonb_build_object('puestos.administrar',(public.stock_es_admin() and coalesce(((select permisos from perfil)->>'puestos.administrar')::boolean,false)),'_panel_v2',true,'_acciones_v3',true,'_permisos_v4',true,'_modulos_v5',true)
$function$;
CREATE OR REPLACE FUNCTION marcial_roles.marcial_guardar_puesto(p_version bigint, p_tipo text, p_id uuid, p_nombre text, p_puesto uuid, p_reglas jsonb)
 RETURNS bigint
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v bigint; anterior jsonb; posterior jsonb;
begin
 select version into strict v from marcial_roles.control where id for update;
 if not public.marcial_puede('puestos.administrar') then raise insufficient_privilege; end if;
 if v is distinct from p_version then raise exception 'Otro administrador guardó cambios. Volvé a abrir el panel.'; end if;
 if jsonb_typeof(p_reglas) is distinct from 'object' then raise exception 'Reglas inválidas'; end if;
 if exists(select 1 from jsonb_each(p_reglas) j where jsonb_typeof(j.value)<>'boolean' or not exists
 (select 1 from marcial_roles.catalogo c where c.clave=j.key)) then raise exception 'Permiso inválido'; end if;
 if p_tipo='usuario' and p_puesto is null then raise exception 'Seleccioná un puesto'; end if;
 if p_tipo='puesto' then
   if p_id is null then insert into marcial_roles.puesto(nombre,reglas) values(trim(p_nombre),p_reglas) returning id into p_id;
   else select to_jsonb(p) into strict anterior from marcial_roles.puesto p where id=p_id;
   update marcial_roles.puesto set nombre=trim(p_nombre),reglas=p_reglas where id=p_id; end if;
   select to_jsonb(p) into posterior from marcial_roles.puesto p where id=p_id;
 elsif p_tipo='usuario' then
   select to_jsonb(a) into anterior from marcial_roles.asignacion a where usuario=p_id;
   insert into marcial_roles.asignacion values(p_id,p_puesto,p_reglas) on conflict(usuario)
   do update set puesto=excluded.puesto,excepciones=excluded.excepciones;
   select to_jsonb(a) into posterior from marcial_roles.asignacion a where usuario=p_id;
 else raise exception 'Operación desconocida'; end if;
 if not exists(select 1 from auth.users u join public.stock_acceso s on s.user_id=u.id where coalesce((to_jsonb(u)->>'banned_until')::timestamptz,'-infinity')<=now()
 and to_jsonb(u)->>'deleted_at' is null and coalesce((marcial_roles.efectivos(u.id)->>'puestos.administrar')::boolean,false))
 then raise exception 'Debe quedar un administrador activo'; end if;
 update marcial_roles.control set version=v+1 where id=true and version=v;
 insert into marcial_roles.historial(version,autor,tipo,destino,antes,despues)
 values(v+1,auth.uid(),p_tipo,p_id,anterior,posterior);
 return v+1;
end $function$;
