begin;
set local lock_timeout='5s';
create schema marcial_roles;
revoke all on schema marcial_roles from public,anon,authenticated;
create table marcial_roles.puesto (
 id uuid primary key default gen_random_uuid(), nombre text not null check(length(trim(nombre)) between 1 and 80),
 reglas jsonb not null default '{}'
);
create unique index puesto_nombre on marcial_roles.puesto(lower(trim(nombre)));
create table marcial_roles.asignacion (
 usuario uuid primary key references auth.users(id) on delete cascade,
 puesto uuid references marcial_roles.puesto, excepciones jsonb not null default '{}'
);
create table marcial_roles.control (id boolean primary key check(id), version bigint not null);
insert into marcial_roles.control values(true,1);
create table marcial_roles.historial (version bigint primary key, fecha timestamptz default now(),
 autor uuid not null, tipo text not null, destino uuid not null, antes jsonb, despues jsonb);
create table marcial_roles.catalogo (clave text primary key, titulo text not null);

insert into marcial_roles.catalogo values
 ('menu.cargar','Cargar pedido'),('menu.pedidos','Pedidos'),('menu.reparto','Reparto'),
 ('menu.mapa','Mapa de reparto'),('menu.clientes','Clientes y seguimiento'),('menu.whatsapp','Precios'),
 ('menu.stock','Stock'),('menu.llegadas','Llegadas de proveedores'),('menu.comprobantes','Comprobantes de transferencia'),
 ('menu.bitacora','Bitácora'),('menu.pagos','Pagos a proveedores'),('menu.notas','Notas'),('menu.camara','Botón de cámaras'),
 ('reparto.mover','Enviar, mover y retirar del reparto'),('reparto.ruta','Registrar entregas y cobros'),
 ('comprobantes.crear','Cargar comprobante'),('comprobantes.editar','Editar comprobante'),
 ('comprobantes.confirmar','Confirmar comprobante'),('comprobantes.eliminar','Eliminar o restaurar comprobante'),
 ('comprobantes.revisar','Registrar revisiones de WhatsApp'),
 ('bitacora.personal','Gestionar trabajadores'),('bitacora.horarios','Registrar jornadas, días y horarios'),
 ('bitacora.pagos','Registrar pagos al personal'),('stock.movimientos','Registrar movimientos de stock'),
 ('puestos.administrar','Administrar puestos y permisos'),
 ('pedidos.confirmar_pago','Confirmar o desmarcar pago'),
 ('pedidos.vaciar_papelera','Vaciar papelera');
insert into marcial_roles.catalogo values
 ('pedido.crear','Crear pedidos'),('renglones.modificar','Agregar, editar y quitar renglones'),
 ('clientes.crear','Crear clientes'),('clientes.editar','Editar clientes'),
 ('productos.crear','Crear productos'),('productos.editar','Editar productos');
create function marcial_roles.efectivos(u uuid) returns jsonb language sql stable as $$
 select coalesce((select coalesce(p.reglas,'{}') || a.excepciones from marcial_roles.asignacion a
 left join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u),'{}'::jsonb)
$$;
insert into marcial_roles.catalogo values
 ('pedido.cliente','Cambiar el cliente del pedido'),
 ('pedido.direccion','Cambiar dirección de entrega'),
 ('pedido.fecha_entrega','Reprogramar fecha de entrega'),
 ('pedido.turno','Cambiar turno de entrega'),
 ('pedido.retiro','Cambiar entre retiro y reparto'),
 ('pedido.notas','Editar observaciones del pedido'),
 ('pedido.despachar','Marcar pedido despachado'),
 ('pedido.cancelar','Cancelar pedido'),
 ('pedido.reabrir','Volver un pedido a pendiente'),
 ('pedido.papelera','Enviar pedido a la papelera'),
 ('pedido.restaurar','Restaurar pedido de la papelera'),
 ('pedido.remito','Marcar remito hecho'),
 ('clientes.nombre','Renombrar cliente'),
 ('clientes.direccion','Editar dirección del cliente'),
 ('clientes.observaciones','Editar observaciones del cliente'),
 ('clientes.vendedor','Asignar o cambiar vendedor'),
 ('productos.nombre','Renombrar producto'),
 ('productos.medidas','Editar unidad y medidas de venta'),
 ('productos.caja','Cambiar unidades por caja'),
 ('productos.feteado','Cambiar opción de feteado'),
 ('productos.activar','Activar o desactivar producto'),
 ('notas.crear','Crear nota'),
 ('notas.editar','Editar el texto o cliente de la nota'),
 ('notas.fecha','Reprogramar nota'),
 ('notas.resolver','Resolver nota'),
 ('notas.archivar','Archivar nota'),
 ('notas.reabrir','Reabrir nota'),
 ('pagos.crear','Cargar pago a proveedor'),
 ('pagos.importe','Modificar importe de pago'),
 ('pagos.proveedor','Cambiar proveedor del pago'),
 ('pagos.fecha','Reprogramar pago'),
 ('pagos.transferir','Marcar pago transferido'),
 ('pagos.reabrir','Volver pago a pendiente'),
 ('pagos.eliminar','Eliminar pago'),
 ('pagos.restaurar','Restaurar pago');
insert into marcial_roles.catalogo values
 ('llegadas.crear','Programar llegada puntual'),
 ('llegadas.editar','Editar proveedor y mercadería de una llegada'),
 ('llegadas.fecha','Cambiar día u horario de llegada'),
 ('llegadas.recibir','Marcar mercadería recibida'),
 ('llegadas.pendiente','Volver una recepción a pendiente'),
 ('llegadas.eliminar','Eliminar una llegada'),
 ('llegadas.restaurar','Restaurar una llegada'),
 ('llegadas.fija_crear','Crear pedido fijo semanal'),
 ('llegadas.fija_detener','Detener o desactivar un pedido fijo'),
 ('llegadas.fija_reactivar','Reactivar un pedido fijo');

-- Los permisos operativos complementan las políticas de cada módulo.
insert into marcial_roles.puesto(nombre,reglas)
select nombre,jsonb_object_agg(clave,case
 when clave in ('puestos.administrar','pedidos.vaciar_papelera') then nombre='Administrador'
 when clave='pedidos.confirmar_pago' then nombre<>'Acceso anterior'
 else true end)
from (values ('Administrador'),('Repartidor'),('Ventas'),('Soporte'),('Puesto PASILLO'),('Acceso anterior')) r(nombre)
cross join marcial_roles.catalogo where clave not like 'menu.%' group by nombre;

insert into marcial_roles.asignacion(usuario,puesto)
select u.id,p.id from auth.users u join marcial_roles.puesto p on p.nombre=case
 when exists(select 1 from public.stock_acceso s where s.user_id=u.id) then 'Administrador'
 when public.auditoria_usuario(u.id)='Mateo' then 'Repartidor'
 when public.auditoria_usuario(u.id)='Juan Marcos' then 'Ventas'
 when public.auditoria_usuario(u.id)='Thiago' then 'Soporte'
 when public.auditoria_usuario(u.id)='PASILLO' then 'Puesto PASILLO'
 else 'Acceso anterior' end;

-- Migrar diferencias individuales, sin otorgar permisos por coincidencias de nombres.
update marcial_roles.asignacion a set excepciones=coalesce((
 select jsonb_object_agg(k.clave,granted) from marcial_roles.catalogo k
 cross join lateral (select exists(select 1 from public.marcial_permisos_usuario g
 where g.user_id=a.usuario and g.permiso=k.clave) as granted) t
 where k.clave like 'pedidos.%' and (p.reglas->>k.clave)::boolean is distinct from granted
),'{}') from marcial_roles.puesto p where a.puesto=p.id;
do $$ begin
 if (select count(*) from public.stock_acceso)<>2 or exists(select from public.stock_acceso
 where public.auditoria_usuario(user_id) not in ('Oscar','Joaquin')) or exists(
 select from public.marcial_permisos_usuario where permiso not in ('pedidos.confirmar_pago','pedidos.vaciar_papelera'))
 then raise exception 'Revisar accesos existentes antes de migrar'; end if;
end $$;
revoke all on function public.marcial_puede(text) from public,anon;
create or replace function public.marcial_puede(p_permiso text) returns boolean
 language sql stable security definer set search_path='' as $$
 select (p_permiso <> 'puestos.administrar' or public.stock_es_admin()) and coalesce((marcial_roles.efectivos(auth.uid())->>p_permiso)::boolean,false)
$$;
create function marcial_roles.controlar_operacion() returns trigger
 language plpgsql security definer set search_path='' as $$
declare permiso text;
begin
 permiso=case when tg_op='INSERT' then tg_argv[0] else tg_argv[1] end;
 if auth.uid() is not null and not public.marcial_puede(permiso) then
   raise insufficient_privilege using message='Tu puesto no permite esta operación';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
create trigger marcial_puesto_crear before insert on public.pedidos for each row
 execute function marcial_roles.controlar_operacion('pedido.crear');
create trigger marcial_puesto_renglones before insert or update or delete on public.pedido_items for each row
 execute function marcial_roles.controlar_operacion('renglones.modificar','renglones.modificar');
create trigger marcial_puesto_clientes before insert or update on public.clientes for each row
 execute function marcial_roles.controlar_operacion('clientes.crear','clientes.editar');
create trigger marcial_puesto_productos before insert or update on public.productos for each row
 execute function marcial_roles.controlar_operacion('productos.crear','productos.editar');
create function public.marcial_mi_puesto() returns jsonb language sql stable security definer set search_path='' as $$
 select marcial_roles.efectivos(auth.uid()) || jsonb_build_object('puestos.administrar',public.marcial_puede('puestos.administrar'))
$$;
create function public.marcial_panel_puestos() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.marcial_puede('puestos.administrar') then raise insufficient_privilege; end if;
 return jsonb_build_object('version',(select version from marcial_roles.control),
 'catalogo',(select jsonb_object_agg(clave,titulo) from marcial_roles.catalogo),
 'puestos',(select jsonb_agg(to_jsonb(p) order by nombre) from marcial_roles.puesto p),
 'usuarios',(select jsonb_agg(jsonb_build_object('id',u.id,'nombre',coalesce(public.auditoria_usuario(u.id),'Sin nombre'),
 'puesto',a.puesto,'excepciones',coalesce(a.excepciones,'{}')) order by public.auditoria_usuario(u.id))
 from auth.users u left join marcial_roles.asignacion a on a.usuario=u.id));
end $$;
create function public.marcial_guardar_puesto(p_version bigint,p_tipo text,p_id uuid,p_nombre text,p_puesto uuid,p_reglas jsonb)
 returns bigint language plpgsql security definer set search_path='' as $$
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
 update marcial_roles.control set version=v+1;
 insert into marcial_roles.historial(version,autor,tipo,destino,antes,despues)
 values(v+1,auth.uid(),p_tipo,p_id,anterior,posterior);
 return v+1;
end $$;
revoke all on function public.marcial_mi_puesto(),public.marcial_panel_puestos(),public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb) from public,anon;
grant execute on function public.marcial_mi_puesto(),public.marcial_panel_puestos(),public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb) to authenticated;
create function marcial_roles.exigir_detalle() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not public.marcial_puede(tg_argv[0]) then
   raise insufficient_privilege using message='Tu puesto no permite: ' || tg_argv[1];
 end if;
 return new;
end $$;
revoke all on function marcial_roles.exigir_detalle() from public,anon,authenticated;

create trigger rol_pedido_cliente_update before update on public.pedidos for each row
 when (old.cliente is distinct from new.cliente or old.cliente_id is distinct from new.cliente_id)
 execute function marcial_roles.exigir_detalle('pedido.cliente','Cambiar el cliente del pedido');

create trigger rol_pedido_direccion_update before update on public.pedidos for each row
 when (old.direccion is distinct from new.direccion)
 execute function marcial_roles.exigir_detalle('pedido.direccion','Cambiar dirección de entrega');

create trigger rol_pedido_fecha_entrega_update before update on public.pedidos for each row
 when (old.fecha_entrega is distinct from new.fecha_entrega)
 execute function marcial_roles.exigir_detalle('pedido.fecha_entrega','Reprogramar fecha de entrega');

create trigger rol_pedido_turno_update before update on public.pedidos for each row
 when (old.turno is distinct from new.turno)
 execute function marcial_roles.exigir_detalle('pedido.turno','Cambiar turno de entrega');

create trigger rol_pedido_retiro_update before update on public.pedidos for each row
 when (old.retiro is distinct from new.retiro)
 execute function marcial_roles.exigir_detalle('pedido.retiro','Cambiar entre retiro y reparto');

create trigger rol_pedido_notas_update before update on public.pedidos for each row
 when (old.notas is distinct from new.notas)
 execute function marcial_roles.exigir_detalle('pedido.notas','Editar observaciones del pedido');

create trigger rol_pedido_despachar_insert before insert on public.pedidos for each row
 when (new.estado = 'Despachado')
 execute function marcial_roles.exigir_detalle('pedido.despachar','Marcar pedido despachado');

create trigger rol_pedido_despachar_update before update on public.pedidos for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'Despachado')
 execute function marcial_roles.exigir_detalle('pedido.despachar','Marcar pedido despachado');

create trigger rol_pedido_cancelar_insert before insert on public.pedidos for each row
 when (new.estado = 'Cancelado')
 execute function marcial_roles.exigir_detalle('pedido.cancelar','Cancelar pedido');

create trigger rol_pedido_cancelar_update before update on public.pedidos for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'Cancelado')
 execute function marcial_roles.exigir_detalle('pedido.cancelar','Cancelar pedido');

create trigger rol_pedido_reabrir_update before update on public.pedidos for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'Pendiente')
 execute function marcial_roles.exigir_detalle('pedido.reabrir','Volver un pedido a pendiente');

create trigger rol_pedido_papelera_insert before insert on public.pedidos for each row
 when (new.eliminado_en is not null)
 execute function marcial_roles.exigir_detalle('pedido.papelera','Enviar pedido a la papelera');

create trigger rol_pedido_papelera_update before update on public.pedidos for each row
 when ((old.eliminado_en is distinct from new.eliminado_en) and new.eliminado_en is not null)
 execute function marcial_roles.exigir_detalle('pedido.papelera','Enviar pedido a la papelera');

create trigger rol_pedido_restaurar_update before update on public.pedidos for each row
 when ((old.eliminado_en is distinct from new.eliminado_en) and new.eliminado_en is null)
 execute function marcial_roles.exigir_detalle('pedido.restaurar','Restaurar pedido de la papelera');

create trigger rol_pedido_remito_insert before insert on public.pedidos for each row
 when (new.remito_hecho)
 execute function marcial_roles.exigir_detalle('pedido.remito','Marcar remito hecho');

create trigger rol_pedido_remito_update before update on public.pedidos for each row
 when (old.remito_hecho is distinct from new.remito_hecho)
 execute function marcial_roles.exigir_detalle('pedido.remito','Marcar remito hecho');

create trigger rol_clientes_nombre_update before update on public.clientes for each row
 when (old.nombre is distinct from new.nombre)
 execute function marcial_roles.exigir_detalle('clientes.nombre','Renombrar cliente');

create trigger rol_clientes_direccion_update before update on public.clientes for each row
 when (old.direccion is distinct from new.direccion)
 execute function marcial_roles.exigir_detalle('clientes.direccion','Editar dirección del cliente');

create trigger rol_clientes_observaciones_update before update on public.clientes for each row
 when (old.observaciones is distinct from new.observaciones)
 execute function marcial_roles.exigir_detalle('clientes.observaciones','Editar observaciones del cliente');

create trigger rol_clientes_vendedor_update before update on public.clientes for each row
 when (old.vendedor is distinct from new.vendedor)
 execute function marcial_roles.exigir_detalle('clientes.vendedor','Asignar o cambiar vendedor');

create trigger rol_productos_nombre_update before update on public.productos for each row
 when (old.nombre is distinct from new.nombre)
 execute function marcial_roles.exigir_detalle('productos.nombre','Renombrar producto');

create trigger rol_productos_medidas_update before update on public.productos for each row
 when (old.unidad is distinct from new.unidad or old.medidas is distinct from new.medidas or old.caja_en is distinct from new.caja_en or old.alterna_unidad is distinct from new.alterna_unidad)
 execute function marcial_roles.exigir_detalle('productos.medidas','Editar unidad y medidas de venta');

create trigger rol_productos_caja_update before update on public.productos for each row
 when (old.unidades_por_caja is distinct from new.unidades_por_caja)
 execute function marcial_roles.exigir_detalle('productos.caja','Cambiar unidades por caja');

create trigger rol_productos_feteado_update before update on public.productos for each row
 when (old.se_fetea is distinct from new.se_fetea)
 execute function marcial_roles.exigir_detalle('productos.feteado','Cambiar opción de feteado');

create trigger rol_productos_activar_update before update on public.productos for each row
 when (old.activo is distinct from new.activo)
 execute function marcial_roles.exigir_detalle('productos.activar','Activar o desactivar producto');

create trigger rol_notas_crear_insert before insert on public.app_notas for each row
 execute function marcial_roles.exigir_detalle('notas.crear','Crear nota');

create trigger rol_notas_editar_update before update on public.app_notas for each row
 when (old.texto is distinct from new.texto or old.cliente is distinct from new.cliente)
 execute function marcial_roles.exigir_detalle('notas.editar','Editar el texto o cliente de la nota');

create trigger rol_notas_fecha_update before update on public.app_notas for each row
 when (old.fecha is distinct from new.fecha)
 execute function marcial_roles.exigir_detalle('notas.fecha','Reprogramar nota');

create trigger rol_notas_resolver_insert before insert on public.app_notas for each row
 when (new.estado = 'resuelta')
 execute function marcial_roles.exigir_detalle('notas.resolver','Resolver nota');

create trigger rol_notas_resolver_update before update on public.app_notas for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'resuelta')
 execute function marcial_roles.exigir_detalle('notas.resolver','Resolver nota');

create trigger rol_notas_archivar_insert before insert on public.app_notas for each row
 when (new.estado = 'archivada')
 execute function marcial_roles.exigir_detalle('notas.archivar','Archivar nota');

create trigger rol_notas_archivar_update before update on public.app_notas for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'archivada')
 execute function marcial_roles.exigir_detalle('notas.archivar','Archivar nota');

create trigger rol_notas_reabrir_update before update on public.app_notas for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'pendiente')
 execute function marcial_roles.exigir_detalle('notas.reabrir','Reabrir nota');

create trigger rol_pagos_crear_insert before insert on public.proveedores_pagos for each row
 execute function marcial_roles.exigir_detalle('pagos.crear','Cargar pago a proveedor');

create trigger rol_pagos_importe_update before update on public.proveedores_pagos for each row
 when (old.importe is distinct from new.importe)
 execute function marcial_roles.exigir_detalle('pagos.importe','Modificar importe de pago');

create trigger rol_pagos_proveedor_update before update on public.proveedores_pagos for each row
 when (old.proveedor is distinct from new.proveedor)
 execute function marcial_roles.exigir_detalle('pagos.proveedor','Cambiar proveedor del pago');

create trigger rol_pagos_fecha_update before update on public.proveedores_pagos for each row
 when (old.fecha_prevista is distinct from new.fecha_prevista)
 execute function marcial_roles.exigir_detalle('pagos.fecha','Reprogramar pago');

create trigger rol_pagos_transferir_insert before insert on public.proveedores_pagos for each row
 when (new.estado = 'transferido')
 execute function marcial_roles.exigir_detalle('pagos.transferir','Marcar pago transferido');

create trigger rol_pagos_transferir_update before update on public.proveedores_pagos for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'transferido')
 execute function marcial_roles.exigir_detalle('pagos.transferir','Marcar pago transferido');

create trigger rol_pagos_reabrir_update before update on public.proveedores_pagos for each row
 when ((old.estado is distinct from new.estado) and new.estado = 'pendiente')
 execute function marcial_roles.exigir_detalle('pagos.reabrir','Volver pago a pendiente');

create trigger rol_pagos_eliminar_insert before insert on public.proveedores_pagos for each row
 when (new.eliminado_en is not null)
 execute function marcial_roles.exigir_detalle('pagos.eliminar','Eliminar pago');

create trigger rol_pagos_eliminar_update before update on public.proveedores_pagos for each row
 when ((old.eliminado_en is distinct from new.eliminado_en) and new.eliminado_en is not null)
 execute function marcial_roles.exigir_detalle('pagos.eliminar','Eliminar pago');

create trigger rol_pagos_restaurar_update before update on public.proveedores_pagos for each row
 when ((old.eliminado_en is distinct from new.eliminado_en) and new.eliminado_en is null)
 execute function marcial_roles.exigir_detalle('pagos.restaurar','Restaurar pago');
create or replace function public.proveedores_llegadas_fija_guardar(p_fija uuid,p_original date,p_proveedor text,p_detalle text,
 p_fecha date,p_hora time,p_recibido boolean,p_version integer,p_detener boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare f public.proveedores_llegadas_fijas; llegada uuid;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  select * into f from public.proveedores_llegadas_fijas where id=p_fija for update;
  if not found or p_original is null or p_original<f.inicio or (p_original-f.inicio)%7<>0 then raise exception 'Llegada fija inválida'; end if;
  llegada:=md5(f.id::text||':'||p_original::text)::uuid;
  if f.hasta is not null and p_original>f.hasta and not exists(select 1 from public.proveedores_llegadas where id=llegada)
    then raise exception 'Esta repetición ya se detuvo. Actualizá el calendario.' using errcode='40001'; end if;
  -- Una fecha semanal existe en el calendario antes de tener fila propia.
  -- Conserva su origen desde la primera escritura para evaluar solo el cambio solicitado.
  if p_version=0 then
    insert into public.proveedores_llegadas(id,proveedor,detalle,fecha,hora,recibido,fija_id,fecha_original)
      values(llegada,trim(p_proveedor),trim(coalesce(p_detalle,'')),p_fecha,p_hora,p_recibido,p_fija,p_original)
      on conflict(id) do nothing;
  end if;
  if p_version is distinct from 0 or not found then
    perform public.proveedores_llegadas_guardar(llegada,p_proveedor,p_detalle,p_fecha,p_hora,p_recibido,p_version);
  end if;
  update public.proveedores_llegadas set fija_id=p_fija,fecha_original=p_original where id=llegada;
  if p_detener then
    update public.proveedores_llegadas_fijas set hasta=least(coalesce(hasta,p_original),p_original) where id=p_fija;
  end if;
end $$;

create function marcial_roles.controlar_llegada() returns trigger
language plpgsql security definer set search_path='' as $$
declare anterior public.proveedores_llegadas; fija public.proveedores_llegadas_fijas;
 permisos text[]:='{}'; faltante text;
begin
 if auth.uid() is null then return new; end if;
 if tg_op='UPDATE' then anterior:=old;
 elsif new.fija_id is not null then
   select * into strict fija from public.proveedores_llegadas_fijas where id=new.fija_id;
   anterior.proveedor:=fija.proveedor; anterior.detalle:=fija.detalle;
   anterior.fecha:=new.fecha_original; anterior.hora:=fija.hora; anterior.recibido:=false;
 else
   permisos:=array_append(permisos,'llegadas.crear');
   anterior:=new; anterior.recibido:=false; anterior.eliminado_en:=null;
 end if;
 if (new.proveedor,new.detalle) is distinct from (anterior.proveedor,anterior.detalle) then
   permisos:=array_append(permisos,'llegadas.editar');
 end if;
 if (new.fecha,new.hora) is distinct from (anterior.fecha,anterior.hora) then
   permisos:=array_append(permisos,'llegadas.fecha');
 end if;
 if new.recibido is distinct from anterior.recibido then
   permisos:=array_append(permisos,case when new.recibido then 'llegadas.recibir' else 'llegadas.pendiente' end);
 end if;
 if (new.eliminado_en is null)<>(anterior.eliminado_en is null) then
   permisos:=array_append(permisos,case when new.eliminado_en is null then 'llegadas.restaurar' else 'llegadas.eliminar' end);
 end if;
 select c.titulo into faltante from marcial_roles.catalogo c where c.clave=any(permisos)
   and not public.marcial_puede(c.clave) order by c.clave limit 1;
 if found then raise insufficient_privilege using message='Tu puesto no permite: '||faltante; end if;
 return new;
end $$;
revoke all on function marcial_roles.controlar_llegada() from public,anon,authenticated;
create trigger rol_llegadas_cambio after insert or update on public.proveedores_llegadas
 for each row execute function marcial_roles.controlar_llegada();
create trigger rol_llegadas_fija_crear after insert on public.proveedores_llegadas_fijas
 for each row execute function marcial_roles.exigir_detalle('llegadas.fija_crear','Crear pedido fijo semanal');
create trigger rol_llegadas_fija_detener after update on public.proveedores_llegadas_fijas
 for each row when (new.hasta is distinct from old.hasta and new.hasta is not null)
 execute function marcial_roles.exigir_detalle('llegadas.fija_detener','Detener un pedido fijo');
create trigger rol_llegadas_fija_reactivar after update on public.proveedores_llegadas_fijas
 for each row when (new.hasta is distinct from old.hasta and new.hasta is null)
 execute function marcial_roles.exigir_detalle('llegadas.fija_reactivar','Reactivar un pedido fijo');
create trigger puesto_operacion after insert or update or delete on public.prep_cola for each row
 execute function marcial_roles.controlar_operacion('reparto.mover','reparto.mover');
create trigger puesto_operacion after insert or update or delete on public.ruta_entregas for each row
 execute function marcial_roles.controlar_operacion('reparto.ruta','reparto.ruta');
create trigger puesto_operacion after insert or update or delete on public.bitacora_acceso for each row
 execute function marcial_roles.controlar_operacion('bitacora.personal','bitacora.personal');
create trigger puesto_operacion after insert or update or delete on public.bitacora_jornadas for each row
 execute function marcial_roles.controlar_operacion('bitacora.horarios','bitacora.horarios');
create trigger puesto_operacion after insert or update or delete on public.bitacora_dias for each row
 execute function marcial_roles.controlar_operacion('bitacora.horarios','bitacora.horarios');
create trigger puesto_operacion after insert or update or delete on public.bitacora_pagos for each row
 execute function marcial_roles.controlar_operacion('bitacora.pagos','bitacora.pagos');
create trigger puesto_operacion after insert or update or delete on public.stock_movimientos for each row
 execute function marcial_roles.controlar_operacion('stock.movimientos','stock.movimientos');
create trigger puesto_operacion after insert on public.comprobantes_revisiones for each row
 execute function marcial_roles.controlar_operacion('comprobantes.revisar','comprobantes.revisar');
create trigger puesto_operacion after insert on public.marcial_comprobantes for each row
 execute function marcial_roles.controlar_operacion('comprobantes.crear','comprobantes.crear');

create trigger puesto_editar after update on public.marcial_comprobantes for each row
 when ((to_jsonb(new)-array['version','revisar','eliminado_en','actualizado_en','actualizado_por'])
 is distinct from (to_jsonb(old)-array['version','revisar','eliminado_en','actualizado_en','actualizado_por']))
 execute function marcial_roles.exigir_detalle('comprobantes.editar','Editar comprobante');
create trigger puesto_eliminar after update on public.marcial_comprobantes for each row
 when (new.eliminado_en is distinct from old.eliminado_en)
 execute function marcial_roles.exigir_detalle('comprobantes.eliminar','Eliminar o restaurar comprobante');
create trigger puesto_confirmar after update on public.marcial_comprobantes for each row
 when (new.revisar is distinct from old.revisar)
 execute function marcial_roles.exigir_detalle('comprobantes.confirmar','Cambiar confirmación');
create trigger puesto_confirmar_alta after insert on public.marcial_comprobantes for each row
 when (not new.revisar)
 execute function marcial_roles.exigir_detalle('comprobantes.confirmar','Confirmar comprobante');
revoke all on all functions in schema marcial_roles from public,anon,authenticated;
-- Verificar antes de confirmar que cada usuario conserva sus controles previos.
do $$ declare u record; k text; begin
 for u in select id from auth.users loop
  foreach k in array array['pedidos.confirmar_pago','pedidos.vaciar_papelera'] loop
   if (marcial_roles.efectivos(u.id)->>k)::boolean is distinct from
    (exists(select from public.marcial_permisos_usuario where user_id=u.id and permiso=k))
   then raise exception 'No se conservaron los permisos previos'; end if;
  end loop;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
