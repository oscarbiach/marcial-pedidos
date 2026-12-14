begin;
set local lock_timeout='5s';
alter table marcial_roles.catalogo add column base text, add column ayuda text, add column sensible boolean not null default false;
insert into marcial_roles.catalogo(clave,titulo,base,ayuda) values
 ('mapa.ubicaciones','Ubicaciones de clientes','ruta','Abrir el listado y buscar direcciones de la cartera autorizada.'),
 ('mapa.ubicar','Ubicar clientes sin pin','ruta','Marcar el primer punto en el mapa.'),
 ('mapa.corregir','Corregir un pin existente','ruta','Mover la ubicación ya guardada de un cliente.'),
 ('mapa.destinos','Ubicar direcciones alternativas','ruta','Editar el pin de una entrega sin cambiar la dirección habitual.'),
 ('mapa.ruta','Armar la ruta del turno','ruta','Ordenar paradas. No habilita por sí solo guardar cambios.'),
 ('mapa.optimizar','Optimizar el recorrido','ruta',''),
 ('mapa.guardar','Guardar la ruta del turno','ruta','Reemplaza el recorrido compartido del turno.'),
 ('mapa.descartar','Deshacer el orden de paradas','ruta',''),
 ('mapa.operar_entregas','Registrar entregas desde el mapa','ruta','Para usuarios sin reparto propio. También se aplican los permisos de llegada, entrega y cobro de Reparto.'),
 ('mapa.entregas','Ver entregas y cobros de la ruta','ruta',''),
 ('mapa.filtros','Filtrar por fecha, turno o pedido','todos',''),
 ('mapa.agregar','Agregar paradas','ruta',''),
 ('mapa.quitar','Quitar paradas','ruta',''),
 ('mapa.orden','Reordenar paradas','ruta',''),
 ('pedido.editar','Abrir el editor de pedidos','todos',''),
 ('pedido.multiple','Despachar varios pedidos','todos',''),
 ('pedido.historial','Consultar pedidos despachados','todos',''),
 ('pedido.ver_papelera','Ver la papelera','todos',''),
 ('pedido.desmarcar_pago','Desmarcar un pago','pedidos.confirmar_pago',''),
 ('pedido.desmarcar_remito','Desmarcar un remito','pedido.remito',''),
 ('pedido.fijos','Ver pedidos fijos','todos',''),
 ('pedido.fijo_crear','Crear pedidos fijos','todos',''),
 ('pedido.fijo_editar','Editar pedidos fijos','todos',''),
 ('pedido.fijo_quitar','Quitar pedidos fijos','todos',''),
 ('pedido.faltantes','Registrar faltantes al despachar','todos',''),
 ('pedido.foto_retiro','Adjuntar fotos del retiro','todos',''),
 ('pedido.quitar_foto','Quitar fotos del retiro','todos',''),
 ('pedido.peso_retiro','Registrar peso del retiro','todos',''),
 ('pedido.direccion_nueva','Agregar dirección de entrega','todos',''),
 ('pedido.pendientes','Cargar pedidos de la bandeja','todos',''),
 ('pedido.descartar','Descartar pedidos de la bandeja','todos',''),
 ('pedido.calendario','Cambiar entre día y semana','todos',''),
 ('reparto.enviar','Enviar al reparto','reparto.mover',''),
 ('reparto.retirar','Sacar del reparto','reparto.mover',''),
 ('reparto.listo','Marcar listo','reparto.mover',''),
 ('reparto.volver','Devolver a preparación','reparto.mover',''),
 ('reparto.armado','Abrir preparación','todos',''),
 ('reparto.peso','Cargar o modificar pesos','todos',''),
 ('reparto.foto','Agregar fotos de preparación','todos',''),
 ('reparto.quitar_foto','Quitar fotos de preparación','todos',''),
 ('reparto.ver_foto','Ver fotos de preparación','todos',''),
 ('reparto.faltante','Anotar faltantes','todos',''),
 ('reparto.sustituir','Sustituir productos','todos',''),
 ('reparto.control','Confirmar el control de pedidos','todos',''),
 ('reparto.revision','Revisar pesos','todos',''),
 ('reparto.cargar','Confirmar carga del vehículo','todos',''),
 ('reparto.hojas','Consultar hojas de reparto','todos',''),
 ('reparto.hoja_guardar','Guardar hojas de reparto','todos',''),
 ('reparto.hoja_copiar','Copiar hojas de reparto','todos',''),
 ('reparto.hoja_eliminar','Eliminar hojas de reparto','todos',''),
 ('reparto.mi_ruta','Abrir la ruta asignada','todos',''),
 ('reparto.llegar','Registrar llegada a una parada','todos',''),
 ('reparto.entregar','Confirmar entrega','reparto.ruta',''),
 ('reparto.deshacer','Deshacer entrega','reparto.ruta',''),
 ('reparto.cobrar','Elegir forma de cobro','reparto.ruta',''),
 ('comprobantes.restaurar','Restaurar de la papelera','comprobantes.eliminar',''),
 ('comprobantes.reabrir','Volver a Por revisar','comprobantes.confirmar',''),
 ('comprobantes.archivos','Abrir fotos y PDF originales','todos',''),
 ('comprobantes.historial','Consultar historial de revisiones','todos',''),
 ('comprobantes.planilla','Abrir el enlace a la planilla','todos','Google Drive conserva los permisos de la hoja.'),
 ('comprobantes.papelera','Consultar comprobantes eliminados','todos',''),
 ('bitacora.fichar','Fichar entrada y salida propias','bitacora.horarios',''),
 ('bitacora.pausa','Pausar y reanudar jornada','bitacora.horarios',''),
 ('bitacora.corregir','Agregar y corregir horarios','bitacora.horarios',''),
 ('bitacora.eliminar','Eliminar un registro horario','bitacora.horarios',''),
 ('bitacora.dia','Marcar un día trabajado','bitacora.horarios',''),
 ('bitacora.quitar_dia','Quitar un día trabajado','bitacora.horarios',''),
 ('bitacora.calcular','Calcular remuneraciones y bonos','todos',''),
 ('bitacora.anular','Anular un pago al personal','bitacora.pagos',''),
 ('bitacora.historial','Ver historial de pagos al personal','todos',''),
 ('bitacora.exportar','Exportar asistencia','todos',''),
 ('bitacora.diaria','Abrir vista diaria','todos',''),
 ('bitacora.semanal','Abrir vista semanal','todos',''),
 ('stock.monitor','Abrir pantalla de stock comprometido','todos',''),
 ('stock.recuento','Abrir un recuento','todos',''),
 ('stock.contar','Registrar cantidades y equivalencias','todos',''),
 ('stock.cerrar','Cerrar recuento','todos',''),
 ('stock.anular','Anular recuento','todos',''),
 ('stock.borrar','Eliminar movimientos','stock.movimientos',''),
 ('stock.importar','Importar stock y ventas','todos',''),
 ('stock.anular_importacion','Anular importaciones','todos',''),
 ('stock.vincular','Vincular productos','todos',''),
 ('stock.crear','Crear producto de stock','todos',''),
 ('stock.exportar','Descargar ajuste de stock','todos',''),
 ('seguimiento.ficha','Abrir ficha de cliente','todos',''),
 ('seguimiento.etiquetar','Asignar etiquetas a clientes','todos',''),
 ('seguimiento.etiquetas','Crear y editar etiquetas','todos',''),
 ('seguimiento.borrar_etiqueta','Eliminar etiquetas','todos',''),
 ('seguimiento.agenda','Mover o quitar clientes de la agenda','todos',''),
 ('seguimiento.contacto','Anotar resultados de contacto','todos',''),
 ('seguimiento.escribi','Marcar contacto realizado','todos',''),
 ('seguimiento.decision','Pausar o resolver seguimiento','todos',''),
 ('seguimiento.reactivar','Reactivar seguimiento','todos',''),
 ('seguimiento.regla','Configurar reemplazos y excepciones','todos',''),
 ('seguimiento.cerrar_regla','Deshacer reglas de producto','todos',''),
 ('seguimiento.semana','Preparar mensajes semanales','todos',''),
 ('seguimiento.copiar','Copiar mensajes para WhatsApp','todos',''),
 ('clientes.baja','Dar de baja clientes','todos',''),
 ('clientes.restaurar','Restaurar clientes','todos',''),
 ('clientes.fusion','Fusionar clientes','todos',''),
 ('clientes.bonif','Editar bonificaciones y acuerdos','todos',''),
 ('productos.eliminar','Eliminar productos del catálogo','todos',''),
 ('productos.restaurar','Restaurar productos del catálogo','todos',''),
 ('productos.alias','Vincular nombres y resolver coincidencias','todos',''),
 ('productos.detectar','Detectar productos pendientes','todos',''),
 ('precios.mensaje','Preparar mensajes de precios','todos',''),
 ('precios.copiar','Copiar el mensaje de precios','todos',''),
 ('precios.editar','Guardar cambios de precios','todos',''),
 ('precios.historial','Ver historial de precios','todos',''),
 ('whatsapp.leer','Abrir conversaciones','todos',''),
 ('whatsapp.leido','Marcar como leído o no leído','todos',''),
 ('whatsapp.vincular','Vincular y desvincular contactos','todos',''),
 ('whatsapp.foto','Actualizar foto de contacto','todos',''),
 ('whatsapp.agenda','Importar agenda de contactos','todos',''),
 ('whatsapp.reclamo','Registrar reclamos','todos',''),
 ('admin.productos','Abrir catálogo de productos','todos',''),
 ('admin.clientes','Abrir administración de clientes','todos',''),
 ('admin.precios','Abrir lista de precios','todos',''),
 ('admin.historial','Abrir historial de pedidos','todos',''),
 ('admin.auditoria','Consultar auditoría de cambios','todos',''),
 ('admin.pasillo','Administrar puesto PASILLO','todos',''),
 ('admin.pin','Cambiar PIN de PASILLO','todos',''),
 ('admin.kiosco','Abrir modo kiosco','todos',''),
 ('admin.historial_editar','Editar pedidos del historial','todos',''),
 ('camara.mover','Mover la cámara','todos',''),
 ('camara.elegir','Cambiar de cámara','todos',''),
 ('camara.configurar','Configurar la conexión del visor','todos',''),
 ('pagos.editar','Abrir edición de pagos','todos',''),
 ('pagos.config','Abrir herramientas y papelera de pagos','todos',''),
 ('notas.avisos','Consultar avisos de notas','todos',''),
 ('llegadas.fijas','Consultar pedidos semanales','todos',''),
 ('llegadas.editor','Abrir editor de llegadas','todos',''),
 ('llegadas.proveedor','Consultar sugerencias de proveedores','todos',''),
 ('reparto.productos','Configurar frío y pesaje','todos',''),
 ('reparto.juntar','Marcar productos reunidos','todos',''),
 ('reparto.separar','Marcar productos separados','todos',''),
 ('reparto.deshacer_preparacion','Deshacer preparación de un producto','todos',''),
 ('reparto.retiros','Cambiar estado de retiros de PASILLO','todos',''),
 ('reparto.control_ver','Abrir control de carga','todos',''),
 ('seguimiento.historial','Consultar historial de contactos','todos',''),
 ('comprobantes.buscar','Buscar y filtrar transferencias','todos',''),
 ('notas.edicion','Abrir el editor de notas','todos',''),
 ('pedido.hoja','Armar una hoja de reparto','todos',''),
 ('pedido.habilitar_retiro','Elegir retiro al cargar','todos',''),
 ('mapa.alternar','Ver clientes sin pedido','todos',''),
 ('mapa.ver_todos','Consultar el mapa de toda la cartera','ruta','Solo afecta al mapa. No cambia la cartera de Seguimiento.'),
 ('mapa.cambiar_direccion','Cambiar la dirección junto al pin','ruta',''),
 ('clientes.historial','Ver auditoría de fichas','todos',''),
 ('admin.bonificaciones','Ver bonificaciones y acuerdos','todos',''),
 ('admin.puestos_ver','Consultar puestos y excepciones','admin','Permite revisar los accesos sin modificarlos.');
update marcial_roles.catalogo set sensible=true where clave=any(string_to_array('puestos.administrar pedidos.vaciar_papelera clientes.fusion clientes.baja clientes.vendedor clientes.bonif productos.eliminar admin.auditoria admin.pin admin.pasillo admin.historial_editar precios.editar stock.anular_importacion stock.anular stock.borrar bitacora.personal bitacora.pagos bitacora.anular bitacora.eliminar pagos.transferir pagos.reabrir pagos.eliminar menu.pagos menu.bitacora menu.comprobantes menu.camara comprobantes.confirmar comprobantes.eliminar comprobantes.reabrir comprobantes.archivos reparto.hoja_eliminar reparto.deshacer mapa.guardar mapa.entregas mapa.operar_entregas camara.configurar whatsapp.agenda mapa.ver_todos mapa.ruta admin.puestos_ver admin.bonificaciones',' '));
update marcial_roles.catalogo c set titulo=x.t from (values
 ('puestos.administrar','Administrar puestos y permisos'),('pedidos.confirmar_pago','Confirmar un pago'),
 ('comprobantes.eliminar','Enviar a papelera'),('comprobantes.confirmar','Confirmar comprobante'),
 ('reparto.mover','Mover entre columnas'),('reparto.ruta','Operar entregas y cobros'),
 ('bitacora.personal','Agregar y gestionar trabajadores'),('bitacora.horarios','Gestionar asistencia'),
 ('menu.mapa','Abrir Mapa'),('menu.comprobantes','Abrir Comprobantes'),('menu.camara','Abrir visor de cámaras')
) x(k,t) where c.clave=x.k;

-- No modificar ningún puesto guardado. Las reglas nuevas heredan el comportamiento previo.
create function marcial_roles.resolver(u uuid, r jsonb) returns jsonb
language sql stable set search_path='' as $$
 with perfil as (select exists(select from public.stock_acceso s where s.user_id=u) as admin,
  public.auditoria_usuario(u) in ('Oscar','Joaquin','Thiago') as ruta)
 select coalesce((select jsonb_object_agg(clave,case base
   when 'todos' then true when 'ruta' then coalesce(ruta,false)
   when 'admin' then coalesce((r->>'puestos.administrar')::boolean,false) and admin
   else coalesce((r->>base)::boolean,false) end)
 from marcial_roles.catalogo,perfil where base is not null and not (r ? clave)),'{}') || r
$$;
create or replace function marcial_roles.efectivos(u uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce((select marcial_roles.resolver(u,coalesce(p.reglas,'{}') || a.excepciones)
 from marcial_roles.asignacion a left join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u),'{}'::jsonb)
$$;
-- El perfil de administrador de la base sigue siendo requisito para abrir la configuración.
create or replace function public.marcial_panel_puestos() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not (public.stock_es_admin() and (public.marcial_puede('puestos.administrar') or public.marcial_puede('admin.puestos_ver'))) then raise insufficient_privilege; end if;
 return jsonb_build_object('version',(select version from marcial_roles.control),
 'catalogo',(select jsonb_object_agg(clave,titulo) from marcial_roles.catalogo),
 'detalle',(select jsonb_object_agg(clave,jsonb_build_object('base',base,'ayuda',ayuda,'sensible',sensible)) from marcial_roles.catalogo),
 'puestos',(select jsonb_agg(to_jsonb(p) order by nombre) from marcial_roles.puesto p),
 'usuarios',(select jsonb_agg(jsonb_build_object('id',u.id,'nombre',public.auditoria_usuario(u.id),
 'admin',exists(select from public.stock_acceso s where s.user_id=u.id),
 'puesto',a.puesto,'excepciones',coalesce(a.excepciones,'{}')) order by public.auditoria_usuario(u.id))
 from auth.users u left join marcial_roles.asignacion a on a.usuario=u.id));
end $$;

-- Vincular la revisión al operador, la versión y el contenido exacto del cambio.
create table marcial_roles.revision(autor uuid primary key, token uuid not null, vence timestamptz not null, solicitud jsonb not null);
alter table marcial_roles.revision enable row level security;
revoke all on marcial_roles.revision from public,anon,authenticated;
create function marcial_roles.criticos(s jsonb) returns jsonb language plpgsql stable set search_path='' as $$
declare antes jsonb:='{}'; despues jsonb:=s->'p_reglas'; u uuid:=(s->>'p_id')::uuid; previo jsonb;
begin
 if s->>'p_tipo'='usuario' then
   select excepciones into previo from marcial_roles.asignacion where usuario=u;
   antes:=marcial_roles.efectivos(u);
   despues:=marcial_roles.resolver(u,coalesce((select reglas from marcial_roles.puesto where id=(s->>'p_puesto')::uuid),'{}')||despues);
 else
   select reglas into antes from marcial_roles.puesto where id=u;
   previo:=antes;
 end if;
 return coalesce((select jsonb_agg(jsonb_build_object('clave',clave,'titulo',titulo,'valor',despues->clave) order by titulo)
   from marcial_roles.catalogo where sensible and (
    (antes->clave is distinct from despues->clave or previo->clave is distinct from (s->'p_reglas')->clave)
    and (u is not null or despues->clave='true'::jsonb)
    or (s->>'p_tipo'='usuario' and (s->>'p_puesto')::uuid is distinct from
       (select puesto from marcial_roles.asignacion where usuario=u) and despues->clave='true'::jsonb)
   )),'[]'::jsonb);
end $$;
create function public.marcial_revisar_accesos(p_solicitud jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare t uuid:=gen_random_uuid(); lista jsonb;
begin
 if not public.marcial_puede('puestos.administrar') then raise insufficient_privilege; end if;
 if (p_solicitud->>'p_version')::bigint is distinct from (select version from marcial_roles.control)
 then raise exception 'Otro administrador guardó cambios. Volvé a abrir el panel.'; end if;
 lista:=marcial_roles.criticos(p_solicitud);
 if lista='[]'::jsonb then return jsonb_build_object('cambios',lista);end if;
 insert into marcial_roles.revision values(auth.uid(),t,clock_timestamp()+interval '5 minutes',p_solicitud)
 on conflict(autor) do update set token=excluded.token,vence=excluded.vence,solicitud=excluded.solicitud;
 return jsonb_build_object('cambios',lista,'token',t);
end $$;

alter function public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb) set schema marcial_roles;
revoke all on function marcial_roles.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb) from public,anon,authenticated;
create function public.marcial_guardar_puesto(p_version bigint,p_tipo text,p_id uuid,p_nombre text,p_puesto uuid,p_reglas jsonb,
 p_revision uuid default null,p_confirmacion text default null) returns bigint language plpgsql security definer set search_path='' as $$
declare s jsonb:=jsonb_build_object('p_version',p_version,'p_tipo',p_tipo,'p_id',p_id,'p_nombre',p_nombre,'p_puesto',p_puesto,'p_reglas',p_reglas);
begin
 if not public.marcial_puede('puestos.administrar') then raise insufficient_privilege;end if;
 perform 1 from marcial_roles.control where id for update;
 if marcial_roles.criticos(s)<>'[]'::jsonb then
  delete from marcial_roles.revision where autor=auth.uid() and token=p_revision and solicitud=s
   and vence>clock_timestamp() and p_confirmacion='CONFIRMAR';
  if not found then raise exception 'Revisá y confirmá nuevamente los permisos sensibles.';end if;
 end if;
 return marcial_roles.marcial_guardar_puesto(p_version,p_tipo,p_id,p_nombre,p_puesto,p_reglas);
end $$;
revoke all on function public.marcial_revisar_accesos(jsonb),public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb,uuid,text) from public,anon;
grant execute on function public.marcial_revisar_accesos(jsonb),public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb,uuid,text) to authenticated;
update marcial_roles.control set version=version+1 where id;

-- Cada operación del mapa usa su propio permiso y, salvo permiso de cartera completa,
-- la misma restricción por cliente que Seguimiento.
create function public.marcial_mapa_permiso(k text) returns boolean language sql stable security definer set search_path='' as $$
 select coalesce((r->>'menu.mapa')::boolean,public.ruta_puede_editar(),false) and coalesce((r->>k)::boolean,false)
 from (select marcial_roles.efectivos(auth.uid()) r) f
$$;
create function public.marcial_pin_permitido(p_cliente uuid, destino boolean default false)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.clientes c where c.id=p_cliente and c.eliminado_en is null
   and public.marcial_mapa_permiso('mapa.ubicaciones')
   and (public.marcial_mapa_permiso('mapa.ver_todos') or public.seg_puede_cliente(c.id))
   and public.marcial_puede(case when destino then 'mapa.destinos'
     when c.latitud is null or c.longitud is null or c.ubicacion_pendiente then 'mapa.ubicar' else 'mapa.corregir' end))
$$;
create function public.marcial_armar_ruta() returns boolean language sql stable security definer set search_path='' as $$
 select public.marcial_mapa_permiso('mapa.ruta') and public.marcial_puede('mapa.ver_todos')
$$;
revoke all on function public.marcial_mapa_permiso(text),public.marcial_pin_permitido(uuid,boolean),public.marcial_armar_ruta() from public,anon;
grant execute on function public.marcial_mapa_permiso(text),public.marcial_pin_permitido(uuid,boolean),public.marcial_armar_ruta() to authenticated;
alter policy rutas_turno_lectura on public.rutas_turno using (coalesce(public.ruta_usuario(),'') in ('Oscar','Joaquin','Thiago','Mateo') or (select public.marcial_armar_ruta()));
create or replace function public.marcial_mapa_cartera() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) from (
  select c.id,c.nombre,c.direccion,c.latitud,c.longitud,c.ubicacion_pendiente from public.clientes c
  where (select public.marcial_mapa_permiso('mapa.ver_todos') or public.marcial_puede('menu.mapa') or
    (public.ruta_puede_editar() and not (public.marcial_mi_puesto() ? 'menu.mapa')))
  and c.eliminado_en is null and ((select public.marcial_mapa_permiso('mapa.ver_todos')) or public.seg_puede_cliente(c.id))
  order by c.nombre) f
$$;

-- Conservar validaciones, versiones y auditoría de las operaciones ya instaladas.
do $map$
declare f record; src text; cambio text;
begin
 for f in select p.oid,p.proname from pg_proc p where pronamespace='public'::regnamespace and proname in
 ('cliente_ubicar','cliente_direccion_ubicar','cliente_reubicar','cliente_destino_ubicar','ruta_turno_guardar','ruta_repartidor_leer','ruta_llegar','ruta_entrega_marcar') loop
  src:=pg_get_functiondef(f.oid);
  if f.proname in ('ruta_repartidor_leer','ruta_llegar','ruta_entrega_marcar') then
    if strpos(src,'p_turno text')=0 then continue; end if;
    cambio:=replace(src,$from$coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo')$from$,
     $to$(coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') and not (public.marcial_armar_ruta() and public.marcial_puede('mapa.entregas')))$to$);
    if f.proname<>'ruta_repartidor_leer' then
      cambio:=replace(cambio,$from$public.marcial_puede('mapa.entregas')$from$,
        $to$public.marcial_puede('mapa.entregas') and public.marcial_puede('mapa.operar_entregas')$to$);
    end if;
  elsif f.proname='ruta_turno_guardar' then
    cambio:=replace(src,'not ruta_puede_editar()', $to$not (public.marcial_armar_ruta() and public.marcial_puede('mapa.guardar'))$to$);
  elsif f.proname='cliente_destino_ubicar' then
    cambio:=replace(src,'not ruta_puede_editar()', 'not public.marcial_pin_permitido((select cliente_id from public.cliente_direcciones where id=p_id),true)');
  else
    cambio:=replace(src,'not ruta_puede_editar()', 'not (public.marcial_pin_permitido(p_id))');
    if f.proname='cliente_direccion_ubicar' then
      cambio:=replace(cambio,'update clientes set direccion=d,',
       $to$if c.direccion is distinct from d and not public.marcial_puede('mapa.cambiar_direccion') then raise insufficient_privilege using message='No podés cambiar la dirección';end if;
  update clientes set direccion=d,$to$);
    end if;
  end if;
  if src=cambio then raise exception 'Revisar definición de %',f.proname; end if;
  execute cambio;
 end loop;
end $map$;

-- Las restricciones de escritura se comprueban también dentro de las operaciones de la base.
create function public.marcial_exigir(k text) returns void language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is not null and not public.marcial_puede(k) then
  raise insufficient_privilege using message='Tu puesto no permite esta acción · '||coalesce((select titulo from marcial_roles.catalogo where clave=k),k);
 end if;
end $$;
revoke all on function public.marcial_exigir(text) from public,anon;
grant execute on function public.marcial_exigir(text) to authenticated;
create or replace function public.seg_pago_confirmado_guard() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if coalesce(auth.role(),'') in ('anon','authenticated') and new.pago_confirmado is distinct from
 (case when tg_op='UPDATE' then old.pago_confirmado else false end) and not public.marcial_puede(
 case when new.pago_confirmado then 'pedidos.confirmar_pago' else 'pedido.desmarcar_pago' end) then
  raise insufficient_privilege using message='Tu puesto no permite cambiar este pago';
 end if;
 return new;
end $$;
create or replace function marcial_roles.exigir_detalle() returns trigger language plpgsql security definer set search_path='' as $$
declare k text:=tg_argv[0];
begin
 if tg_op='UPDATE' then
  if k='pedido.remito' and to_jsonb(new)->>'remito_hecho'='false' then k:='pedido.desmarcar_remito';end if;
  if k='comprobantes.confirmar' and to_jsonb(new)->>'revisar'='true' then k:='comprobantes.reabrir';end if;
  if k='comprobantes.eliminar' and to_jsonb(new)->>'eliminado_en' is null then k:='comprobantes.restaurar';end if;
 end if;
 perform public.marcial_exigir(k);return new;
end $$;
create or replace function marcial_roles.controlar_operacion() returns trigger
language plpgsql security definer set search_path='' as $$
declare k text:=case when tg_op='INSERT' then tg_argv[0] else tg_argv[1] end;
begin
 if tg_table_name='prep_cola' and tg_op<>'DELETE' then
   k:=case when new.etapa='pendiente' then 'reparto.retirar'
    when new.etapa='listo' then 'reparto.listo'
    when tg_op='INSERT' or old.etapa='pendiente' then 'reparto.enviar'
    when old.etapa='listo' then 'reparto.volver' else 'reparto.mover' end;
 elsif tg_table_name='stock_movimientos' and tg_op='DELETE' then k:='stock.borrar';
 elsif tg_table_name='bitacora_pagos' and tg_op='UPDATE' then k:='bitacora.anular';
 end if;
 perform public.marcial_exigir(k);
 if tg_op='DELETE' then return old;end if;return new;
end $$;
create function marcial_roles.validar_accion() returns trigger
language plpgsql security definer set search_path='' as $$
declare a jsonb:=coalesce(to_jsonb(old),'{}'); b jsonb:=to_jsonb(new); k text;
begin
 if auth.uid() is null then return new;end if;
 case tg_table_name
 when 'pedido_items' then
  if b->>'motivo_faltante' is not null and (a->>'motivo_faltante' is distinct from b->>'motivo_faltante'
    or a->>'detalle_faltante' is distinct from b->>'detalle_faltante' or a->>'cantidad_entregada' is distinct from b->>'cantidad_entregada')
    then k:='pedido.faltantes';end if;
 when 'pedidos_fijos' then
  k:=case when tg_op='INSERT' then 'pedido.fijo_crear' when b->>'eliminado_en' is not null or b->>'activo'='false' then 'pedido.fijo_quitar'
   when (a - array['ultima_semana','ultimo_pedido','ultimo_error','actualizado_en']) is distinct from (b - array['ultima_semana','ultimo_pedido','ultimo_error','actualizado_en']) then 'pedido.fijo_editar' end;
 when 'hojas_reparto' then k:=case when tg_op='INSERT' then 'reparto.hoja_guardar' else 'reparto.hoja_eliminar' end;
 when 'ruta_llegadas' then k:='reparto.llegar';
 when 'ruta_entregas' then
   k:=case when b->>'entregado'='true' then 'reparto.entregar' else 'reparto.deshacer' end;
   if b->>'cobro' in ('transferencia','efectivo') and a->>'cobro' is distinct from b->>'cobro' then perform public.marcial_exigir('reparto.cobrar');end if;
 when 'rutas_turno' then
  if a->'paradas' is distinct from b->'paradas' then
   if not (coalesce(a->'paradas','[]') @> b->'paradas') then perform public.marcial_exigir('mapa.agregar');end if;
   if not (b->'paradas' @> coalesce(a->'paradas','[]')) then perform public.marcial_exigir('mapa.quitar');end if;
   if (select jsonb_agg(x order by i) from jsonb_array_elements_text(a->'paradas') with ordinality t(x,i) where b->'paradas' ? x)
     is distinct from (select jsonb_agg(x order by i) from jsonb_array_elements_text(b->'paradas') with ordinality t(x,i) where a->'paradas' ? x)
     then perform public.marcial_exigir('mapa.orden');end if;
  end if;
 when 'stock_recuentos' then k:=case b->>'estado' when 'cerrado' then 'stock.cerrar' when 'anulado' then 'stock.anular' else 'stock.recuento' end;
 when 'stock_recuento_items' then k:='stock.contar';
 when 'stock_importaciones' then k:=case when b->>'anulada'='true' then 'stock.anular_importacion' else 'stock.importar' end;
 when 'stock_alias' then k:='stock.vincular';
 when 'stock_productos' then if tg_op='INSERT' then k:='stock.crear';end if;
 when 'prep_productos' then k:='reparto.productos';
 when 'prep_pedidos' then
  if coalesce(a->>'controlado','false') is distinct from b->>'controlado' then perform public.marcial_exigir('reparto.control');end if;
  if coalesce(a->>'cargado','false') is distinct from b->>'cargado' then perform public.marcial_exigir('reparto.cargar');end if;
 when 'prep_items' then
  if pg_trigger_depth()>1 then return new; end if;
  if a->>'peso' is distinct from b->>'peso' or a->>'sustituto_peso' is distinct from b->>'sustituto_peso' then perform public.marcial_exigir('reparto.peso');end if;
  if a->>'sustituto' is distinct from b->>'sustituto' then perform public.marcial_exigir('reparto.sustituir');end if;
  if coalesce(a->>'falta','false') is distinct from b->>'falta' then perform public.marcial_exigir('reparto.faltante');end if;
  if coalesce(a->>'juntado','false') is distinct from b->>'juntado' then perform public.marcial_exigir('reparto.juntar');end if;
  if coalesce(a->>'separado','false') is distinct from b->>'separado' then perform public.marcial_exigir('reparto.separar');end if;
 end case;
 if k is not null then perform public.marcial_exigir(k);end if;
 return new;
end $$;
do $$ declare t text;begin
 foreach t in array string_to_array('pedido_items pedidos_fijos hojas_reparto ruta_llegadas ruta_entregas rutas_turno stock_recuentos stock_recuento_items stock_importaciones stock_alias stock_productos prep_productos prep_pedidos prep_items',' ') loop
   execute format('create trigger permisos_accion after insert or update on public.%I for each row execute function marcial_roles.validar_accion()',t);
 end loop;
end $$;

-- Añadir comprobaciones puntuales sin cambiar las firmas ni los permisos anteriores.
do $rpc$
declare f record; src text; nuevo text; condicion text;
begin
 for f in select p.oid,p.proname,p.prosrc,per.k from pg_proc p join pg_language l on l.oid=p.prolang join (values
 ('seg_etiqueta_guardar','seguimiento.etiquetas'),
 ('seg_etiqueta_borrar','seguimiento.borrar_etiqueta'),
 ('seg_cliente_etiquetas','seguimiento.etiquetar'),
 ('seg_cliente_vendedor','clientes.vendedor'),
 ('seg_agendar','seguimiento.agenda'),
 ('seg_escribi','seguimiento.escribi'),
 ('seg_decidir','seguimiento.decision'),
 ('seg_cerrar_decision','seguimiento.reactivar'),
 ('seg_contacto_registrar','seguimiento.contacto'),
 ('seg_contactos_leer','seguimiento.historial'),
 ('seg_regla_crear','seguimiento.regla'),
 ('seg_regla_cerrar','seguimiento.cerrar_regla'),
 ('admin_cliente_fusionar','clientes.fusion'),
 ('admin_bonif_guardar','clientes.bonif'),
 ('admin_bonif_ficha_sheet','admin.bonificaciones'),
 ('admin_pedido_guardar','admin.historial_editar'),
 ('admin_auditoria_leer','admin.auditoria'),
 ('admin_cambios_leer','clientes.historial'),
 ('admin_pedidos_buscar','admin.historial'),
 ('admin_clientes_listar','admin.clientes'),
 ('catalogo_leer','admin.productos'),
 ('catalogo_resolver','productos.alias'),
 ('bitacora_agregar_trabajador','bitacora.personal'),
 ('bitacora_corregir','bitacora.corregir'),
 ('bitacora_eliminar','bitacora.eliminar'),
 ('bitacora_pago_anular','bitacora.anular'),
 ('bitacora_calculos_guardar','bitacora.calcular'),
 ('bitacora_calculos_leer','bitacora.calcular'),
 ('bitacora_pagos_historial','bitacora.historial'),
 ('puesto_pasillo_pin_guardar','admin.pin'),
 ('puesto_pasillo_retiro','reparto.retiros'),
 ('prep_revisar_peso','reparto.revision'),
 ('prep_cargar','reparto.cargar'),
 ('wa_mark_seen','whatsapp.leido'),
 ('wa_mark_all_seen','whatsapp.leido'),
 ('wa_mark_unread','whatsapp.leido'),
 ('wa_review_client_link','whatsapp.vincular'),
 ('wa_unlink_contact','whatsapp.vincular'),
 ('wa_set_photo','whatsapp.foto'),
 ('wa_import_agenda_names','whatsapp.agenda'),
 ('wa_messages_page','whatsapp.leer'),
 ('stock_importar_ventas','stock.importar'),
 ('stock_importar_dubix','stock.importar'),
 ('catalogo_eliminar',''),
 ('admin_cliente_baja',''),
 ('bitacora_marcar',''),
 ('prep_foto',''),
 ('bitacora_registrar_dia','')
 ) per(n,k) on per.n=p.proname where p.pronamespace='public'::regnamespace and l.lanname='plpgsql' loop
  condicion:=case f.proname
    when 'catalogo_eliminar' then $a$case when p_restaurar then 'productos.restaurar' else 'productos.eliminar' end$a$
    when 'admin_cliente_baja' then $a$case when p_baja then 'clientes.baja' else 'clientes.restaurar' end$a$
    when 'bitacora_marcar' then $a$case when p_accion in ('pausa','reanudar') then 'bitacora.pausa' else 'bitacora.fichar' end$a$
    when 'bitacora_registrar_dia' then $a$case when p_quitar is null then 'bitacora.dia' else 'bitacora.quitar_dia' end$a$
    when 'prep_foto' then $a$case when p_quitar then 'reparto.quitar_foto' else 'reparto.foto' end$a$
    else quote_literal(f.k) end;
  src:=pg_get_functiondef(f.oid);
  nuevo:=replace(src,f.prosrc,regexp_replace(f.prosrc,'(?i)\mbegin\M',E'begin\n perform public.marcial_exigir('||condicion||'); '));
  if src=nuevo then raise exception 'Revisar inicio de %',f.proname;end if;
  execute nuevo;
 end loop;
end $rpc$;
alter policy comprobantes_ver on storage.objects using (bucket_id='marcial-comprobantes'
 and (select public.marcial_ver_comprobantes()) and (select public.marcial_puede('comprobantes.archivos')));
alter policy revisiones_ver on public.comprobantes_revisiones using ((select public.marcial_ver_comprobantes())
 and (select public.marcial_puede('comprobantes.historial')));
revoke all on all functions in schema marcial_roles from public,anon,authenticated;
notify pgrst,'reload schema';
commit;
