-- Acciones de la tuerca. No cambiar asignaciones ni puestos.
begin;
set local lock_timeout='5s';
select version from marcial_roles.control where id for update;
update marcial_roles.catalogo set base='panel_original', sensible=true,
 ayuda='Requiere habilitación expresa en el puesto o en la ficha individual para quienes no administran.'
 where clave in ('clientes.baja','clientes.fusion','productos.eliminar','admin.historial_editar','admin.bonificaciones','clientes.bonif');
update marcial_roles.catalogo set ayuda='Habilita la sección. Cada acción y cada campo se configuran por separado.' where clave in ('admin.clientes','admin.productos','admin.historial');
update marcial_roles.catalogo set ayuda='Requiere abrir la sección y habilitar la edición. No afecta a los datos de un registro nuevo.'
 where clave in ('clientes.nombre','clientes.direccion','clientes.observaciones','productos.nombre','productos.caja','productos.medidas','productos.feteado','productos.activar');
insert into marcial_roles.catalogo(clave,titulo,base,ayuda) values
 ('productos.preparacion','Editar frío y pesaje del producto','panel_original','Sin este permiso se conservan los datos actuales de preparación al editar el catálogo.');
update marcial_roles.catalogo set sensible=true where clave in ('clientes.vendedor','clientes.restaurar','productos.restaurar','productos.alias');

-- Solo funciones internas. El usuario nunca puede crear ni conservar este contexto.
create table marcial_roles.efecto_panel(
 transaccion xid8 not null, usuario uuid not null, operacion text not null,
 primary key(transaccion,usuario,operacion)
);
alter table marcial_roles.efecto_panel enable row level security;
revoke all on marcial_roles.efecto_panel from public,anon,authenticated;
create function marcial_roles.en_panel(op text) returns boolean language sql volatile set search_path='' as $$
 select exists(select from marcial_roles.efecto_panel where transaccion=pg_current_xact_id_if_assigned() and usuario=auth.uid() and operacion=op)
$$;
create function marcial_roles.panel_exigir(variadic claves text[]) returns void language plpgsql set search_path='' as $$
declare k text;
begin
 if auth.uid() is null then raise insufficient_privilege;end if;
 foreach k in array claves loop
   if public.marcial_puede(k) is not true then
    raise insufficient_privilege using message='Falta el permiso «'||coalesce((select titulo from marcial_roles.catalogo where clave=k),k)||'»';
   end if;
 end loop;
end $$;
revoke all on function marcial_roles.panel_exigir(text[]),marcial_roles.en_panel(text) from public,anon,authenticated;

-- Sustituciones estrictas: no modificar una función si la versión no coincide.
create function pg_temp.ajuste_panel(f text,original text,cambio text) returns void language plpgsql as $$
declare cuerpo text; ddl text;
begin
 select replace(p.prosrc,chr(13),''),replace(pg_get_functiondef(p.oid),chr(13),'') into strict cuerpo,ddl
 from pg_proc p where p.pronamespace=split_part(f,'.',1)::regnamespace and p.proname=split_part(f,'.',2) and p.prosecdef;
 if strpos(cuerpo,original)=0 then raise exception 'Revisar versión de %: %',f,left(original,60);end if;
 execute replace(ddl,cuerpo,replace(cuerpo,original,cambio));
end $$;
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_impacto',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','clientes.editar','clientes.nombre');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_baja',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_fusionar',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','clientes.fusion');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_fusion_impacto',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','clientes.fusion');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar_ubicacion',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','clientes.direccion');$nuevo$);
select pg_temp.ajuste_panel('public.admin_pedido_guardar',$antes$perform admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.historial','admin.historial_editar');$nuevo$);
select pg_temp.ajuste_panel('public.admin_bonif_ficha_sheet',$antes$perform public.admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones');$nuevo$);
select pg_temp.ajuste_panel('public.admin_bonif_guardar',$antes$perform public.admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones','clientes.bonif');$nuevo$);
select pg_temp.ajuste_panel('public.admin_clientes_con_bonif',$antes$perform public.admin_exigir();$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cambios_leer',$antes$perform admin_exigir();$antes$,$nuevo$if p_tabla='clientes' then perform marcial_roles.panel_exigir('admin.clientes','clientes.historial');else perform admin_exigir();end if;$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$stock_autor()$antes$,$nuevo$public.auditoria_usuario(auth.uid())$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_baja',$antes$stock_autor()$antes$,$nuevo$public.auditoria_usuario(auth.uid())$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_fusionar',$antes$stock_autor()$antes$,$nuevo$public.auditoria_usuario(auth.uid())$nuevo$);
select pg_temp.ajuste_panel('public.admin_pedido_guardar',$antes$stock_autor()$antes$,$nuevo$public.auditoria_usuario(auth.uid())$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_resolver',$antes$stock_autor()$antes$,$nuevo$public.auditoria_usuario(auth.uid())$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$if nn is null or nn='' or length(nn)>200 then$antes$,$nuevo$perform marcial_roles.panel_exigir('clientes.crear');
  if nn is null or nn='' or length(nn)>200 then$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$if cli.fusionado_en is not null then$antes$,$nuevo$perform marcial_roles.panel_exigir('clientes.editar');
 if cli.fusionado_en is not null then$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$if renombra then$antes$,$nuevo$if renombra then
 perform marcial_roles.panel_exigir('clientes.nombre'); insert into marcial_roles.efecto_panel values(pg_current_xact_id(),auth.uid(),'propagar_nombre');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_guardar',$antes$despues:=despues||jsonb_build_object('actualizados',cont);$antes$,$nuevo$delete from marcial_roles.efecto_panel where transaccion=pg_current_xact_id() and usuario=auth.uid() and operacion='propagar_nombre';
 despues:=despues||jsonb_build_object('actualizados',cont);$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_fusionar',$antes$v_autor:=public.auditoria_usuario(auth.uid());$antes$,$nuevo$v_autor:=public.auditoria_usuario(auth.uid());
 insert into marcial_roles.efecto_panel values(pg_current_xact_id(),auth.uid(),'propagar_nombre');$nuevo$);
select pg_temp.ajuste_panel('public.admin_cliente_fusionar',$antes$res:=jsonb_build_object('destino',admin_cliente_json(d.id)$antes$,$nuevo$delete from marcial_roles.efecto_panel where transaccion=pg_current_xact_id() and usuario=auth.uid() and operacion='propagar_nombre';
 res:=jsonb_build_object('destino',admin_cliente_json(d.id)$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_eliminar',$antes$if not stock_es_admin() then raise exception 'Sin acceso a Productos' using errcode='42501'; end if;$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.productos');$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_resolver',$antes$if not stock_es_admin() then raise exception 'Sin acceso a Productos' using errcode='42501'; end if;$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.productos');$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$if not stock_es_admin() then raise exception 'Sin acceso a Productos' using errcode='42501'; end if;$antes$,$nuevo$perform marcial_roles.panel_exigir('admin.productos');
 perform marcial_roles.panel_exigir(case when p_id is null then 'productos.crear' else 'productos.editar' end);
 if nullif(trim(p_origen),'') is not null then perform marcial_roles.panel_exigir('productos.alias');end if;$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$perform catalogo_resolver(nombre_actual,'vinculado',p_id);$antes$,$nuevo$insert into catalogo_decisiones(clave,texto,estado,producto_id,autor)
   values(gestion_key(nombre_actual),trim(nombre_actual),'vinculado',p_id,public.auditoria_usuario(auth.uid()))
   on conflict(clave) do update set texto=excluded.texto,estado='vinculado',producto_id=excluded.producto_id,autor=excluded.autor,actualizado_en=now();$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$insert into prep_productos(nombre,frio,se_pesa)$antes$,$nuevo$if public.marcial_puede('productos.preparacion') is not true then
   -- El nombre puede cambiar aunque los ajustes de preparación estén bloqueados.
   p_datos:=(p_datos-'frio'-'se_pesa') || coalesce((select jsonb_build_object('frio',frio,'se_pesa',se_pesa)
     from prep_productos where nombre=coalesce(nombre_actual,n)),'{}'::jsonb);
 end if;
 insert into marcial_roles.efecto_panel values(pg_current_xact_id(),auth.uid(),'preparacion_catalogo');
 insert into prep_productos(nombre,frio,se_pesa)$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$if nullif(trim(p_origen),'') is not null then perform catalogo_resolver$antes$,$nuevo$delete from marcial_roles.efecto_panel where transaccion=pg_current_xact_id() and usuario=auth.uid() and operacion='preparacion_catalogo';
 if nullif(trim(p_origen),'') is not null then perform catalogo_resolver$nuevo$);
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$update prep_productos m set frio=coalesce((p_datos->>'frio')::boolean,true),
  se_pesa=coalesce((p_datos->>'se_pesa')::boolean,false),actualizado_en=now()
 from catalogo_decisiones d where d.producto_id=pid and d.estado='vinculado' and d.clave=gestion_key(m.nombre);$antes$,$nuevo$if public.marcial_puede('productos.preparacion') then
 update prep_productos m set frio=coalesce((p_datos->>'frio')::boolean,true),
  se_pesa=coalesce((p_datos->>'se_pesa')::boolean,false),actualizado_en=now()
 from catalogo_decisiones d where d.producto_id=pid and d.estado='vinculado' and d.clave=gestion_key(m.nombre);
 end if;$nuevo$);
select pg_temp.ajuste_panel('marcial_roles.validar_accion',$antes$when 'prep_productos' then k:='reparto.productos';$antes$,$nuevo$when 'prep_productos' then if not marcial_roles.en_panel('preparacion_catalogo') then k:='reparto.productos';end if;$nuevo$);
select pg_temp.ajuste_panel('marcial_roles.validar_accion',$antes$when 'pedidos_fijos' then$antes$,$nuevo$when 'pedidos_fijos' then
  if tg_op='UPDATE' and marcial_roles.en_panel('propagar_nombre') then return new;end if;$nuevo$);
select pg_temp.ajuste_panel('marcial_roles.validar_accion',$antes$when 'prep_pedidos' then$antes$,$nuevo$when 'prep_pedidos' then
  if tg_op='UPDATE' and marcial_roles.en_panel('propagar_nombre') then return new;end if;$nuevo$);
select pg_temp.ajuste_panel('marcial_roles.exigir_detalle',$antes$if k='pedido.remito' and$antes$,$nuevo$if tg_table_name='pedidos' and k in ('pedido.cliente','pedido.remito') and marcial_roles.en_panel('propagar_nombre') then return new;end if;
  if tg_table_name='productos' and k='productos.activar' and (to_jsonb(old)->'eliminado_en') is distinct from (to_jsonb(new)->'eliminado_en') then
    k:=case when to_jsonb(new)->>'eliminado_en' is null then 'productos.restaurar' else 'productos.eliminar' end;
  end if;
  if k='pedido.remito' and$nuevo$);
select pg_temp.ajuste_panel('marcial_roles.controlar_operacion',$antes$if tg_table_name='prep_cola'$antes$,$nuevo$if tg_op='UPDATE' and tg_table_name in ('productos','clientes')
 and to_jsonb(old)->'eliminado_en' is distinct from to_jsonb(new)->'eliminado_en'
 and (to_jsonb(old)-array['eliminado_en','eliminado_por','actualizado_en','activo','nombre_key'])=(to_jsonb(new)-array['eliminado_en','eliminado_por','actualizado_en','activo','nombre_key']) then
    k:=case when to_jsonb(new)->>'eliminado_en' is null then tg_table_name||'.restaurar' when tg_table_name='clientes' then 'clientes.baja' else 'productos.eliminar' end;
 elsif tg_table_name='prep_cola'$nuevo$);
select pg_temp.ajuste_panel('public.marcial_mi_puesto',$antes$'_panel_v2',true$antes$,$nuevo$'_panel_v2',true,'_acciones_v3',true$nuevo$);
select pg_temp.ajuste_panel('public.seg_cliente_vendedor',$antes$perform public.seg_gestor_exigir();$antes$,$nuevo$if not public.seg_es_gestor() then perform marcial_roles.panel_exigir('admin.clientes','clientes.vendedor','clientes.editar');end if;$nuevo$);
select pg_temp.ajuste_panel('public.seg_cliente_etiquetas',$antes$if not public.seg_es_gestor() then$antes$,$nuevo$if not public.seg_es_gestor() and not public.marcial_puede('admin.clientes') then$nuevo$);
-- El panel recibe sólo la información para gestionar las fichas, sin datos de contactos ni agenda.
create function marcial_roles.panel_seguimiento() returns jsonb language plpgsql security definer stable set search_path='' as $$
begin
 perform marcial_roles.panel_exigir('admin.clientes');
 return jsonb_build_object(
 'usuarios',case when public.marcial_puede('clientes.vendedor') then coalesce((select jsonb_agg(jsonb_build_object('nombre',u.nombre) order by u.nombre) from public.seg_usuarios u),'[]') else '[]' end,
 'etiquetas',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'nombre',e.nombre) order by e.nombre) from public.seg_etiquetas e where e.activa),'[]'),
 'clientes',coalesce((select jsonb_agg(jsonb_build_object('cliente_id',c.id,'vendedor',c.vendedor,
 'etiquetas',coalesce((select jsonb_agg(ce.etiqueta_id) from public.clientes_etiquetas ce where ce.cliente_id=c.id),'[]'))) from public.clientes c),'[]'));
end $$;
revoke all on function marcial_roles.panel_seguimiento() from public,anon;
grant execute on function marcial_roles.panel_seguimiento() to authenticated;
create function public.marcial_panel_seguimiento() returns jsonb language sql stable security invoker set search_path=''
begin atomic select marcial_roles.panel_seguimiento(); end;
revoke all on function public.marcial_panel_seguimiento() from public,anon;
grant execute on function public.marcial_panel_seguimiento() to authenticated;
select pg_temp.ajuste_panel('public.catalogo_guardar',$antes$coalesce(p_datos->'medidas','[]')$antes$,$nuevo$coalesce(nullif(p_datos->'medidas','null'::jsonb),'[]')$nuevo$);
drop function pg_temp.ajuste_panel(text,text,text);
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
