-- Prueba transaccional sin cuentas, pedidos ni fichas persistentes.
do $prueba$
declare
 u uuid:=gen_random_uuid(); c uuid:=gen_random_uuid(); p uuid; c2 uuid:=gen_random_uuid();
 pref text:='PRUEBA INTERNA '||u::text; original text:=pref||' A'; nuevo text:=pref||' B';
 ver timestamptz; datos jsonb; reglas jsonb:='{"admin.clientes":true,"admin.productos":true,"clientes.crear":true,"clientes.editar":true,"clientes.nombre":true,"clientes.direccion":true,"clientes.observaciones":true,"productos.crear":true,"productos.editar":true,"productos.nombre":true,"productos.activar":true,"productos.caja":true,"productos.feteado":true,"productos.medidas":true,"reparto.productos":false,"productos.preparacion":false,"pedido.cliente":false,"productos.alias":false,"clientes.bonif":false,"admin.bonificaciones":false}'::jsonb;
begin
 begin
  insert into auth.users(id) values(u);
  insert into marcial_roles.asignacion(usuario,excepciones) values(u,reglas);
  perform set_config('request.jwt.claim.sub',u::text,true);
  if auth.uid() is distinct from u or public.stock_es_admin() is true or not (public.marcial_mi_puesto() @> '{"_acciones_v3":true}') then raise exception 'Perfil de prueba inválido';end if;
  perform public.admin_cliente_guardar(gen_random_uuid(),c,null,jsonb_build_object('nombre',original));
  perform public.admin_cliente_impacto(c);
  select actualizado_en into strict ver from public.clientes where id=c;
  perform public.admin_cliente_guardar(gen_random_uuid(),c,ver,jsonb_build_object('nombre',nuevo,'observaciones','Prueba'));
  if not exists(select from public.clientes where id=c and nombre=nuevo and observaciones='Prueba') then raise exception 'Falló renombrar';end if;
  perform public.admin_cambios_leer('clientes',c::text);
  perform public.marcial_panel_seguimiento();
  datos:=jsonb_build_object('nombre',pref||' P','unidad','unidad','medidas',jsonb_build_array('unidad'),'unidades_por_caja',5,'activo',true,'frio',false,'se_pesa',true);
  p:=public.catalogo_guardar(null,datos,null);
  datos:=datos||jsonb_build_object('nombre',pref||' R','unidades_por_caja',12,'se_fetea',true);
  perform public.catalogo_guardar(p,datos,null);
  if not exists(select from public.productos where id=p and nombre=pref||' R' and unidades_por_caja=12 and se_fetea) then raise exception 'Falló editar producto';end if;
  if not exists(select from public.prep_productos where nombre=pref||' R' and frio and not se_pesa) then raise exception 'Se alteró preparación';end if;
  perform public.catalogo_guardar(p,datos||'{"medidas":null}'::jsonb,null);
  perform public.catalogo_guardar(p,datos||'{"medidas":null,"unidades_por_caja":7}'::jsonb,null);
  if not exists(select from public.productos where id=p and medidas is null and unidades_por_caja=7) then raise exception 'Medidas vacías';end if;
  begin perform public.admin_cliente_baja(gen_random_uuid(),c,true);raise exception 'Baja sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.catalogo_eliminar(p,false);raise exception 'Eliminación sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.admin_cliente_fusion_impacto(c,c2);raise exception 'Fusión sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.admin_bonif_ficha_sheet(c,null);raise exception 'Acuerdos sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.marcial_panel_puestos();raise exception 'Administración sin permiso';exception when insufficient_privilege then null;end;
  update marcial_roles.asignacion set excepciones=reglas||'{"clientes.baja":true,"productos.eliminar":true,"clientes.fusion":true}'::jsonb where usuario=u;
  perform public.admin_cliente_guardar(gen_random_uuid(),c2,null,jsonb_build_object('nombre',pref||' C'));
  perform public.admin_cliente_fusion_impacto(c,c2);
  perform public.admin_cliente_baja(gen_random_uuid(),c,true);
  perform public.catalogo_eliminar(p,false);
  update marcial_roles.asignacion set excepciones=reglas||'{"clientes.editar":false,"productos.editar":false,"productos.activar":false,"clientes.restaurar":true,"productos.restaurar":true}'::jsonb where usuario=u;
  perform public.admin_cliente_baja(gen_random_uuid(),c,false);
  perform public.catalogo_eliminar(p,true);
  if not exists(select from public.clientes where id=c and eliminado_en is null) or not exists(select from public.productos where id=p and eliminado_en is null and activo) then raise exception 'Falló restaurar';end if;
  update marcial_roles.asignacion set excepciones=reglas||'{"clientes.nombre":false,"productos.nombre":false}'::jsonb where usuario=u;
  select actualizado_en into strict ver from public.clientes where id=c;
  begin perform public.admin_cliente_guardar(gen_random_uuid(),c,ver,jsonb_build_object('nombre',original));raise exception 'Renombró cliente sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.catalogo_guardar(p,datos||jsonb_build_object('nombre',pref||' Z'),null);raise exception 'Renombró producto sin permiso';exception when insufficient_privilege then null;end;
  update marcial_roles.asignacion set excepciones=reglas||'{"admin.clientes":false,"admin.productos":false}'::jsonb where usuario=u;
  begin perform public.admin_cliente_impacto(c);raise exception 'Entró a Clientes sin permiso';exception when insufficient_privilege then null;end;
  begin perform public.catalogo_guardar(p,datos,null);raise exception 'Editó sin acceso a Productos';exception when insufficient_privilege then null;end;
  if exists(select from marcial_roles.efecto_panel where usuario=u) then raise exception 'Quedó un contexto abierto';end if;
  raise sqlstate 'Z2400';
 exception when sqlstate 'Z2400' then null;
 end;
 if exists(select from auth.users where id=u) or exists(select from public.clientes where id in(c,c2)) or exists(select from public.productos where nombre like pref||'%') or exists(select from public.prep_productos where nombre like pref||'%') then raise exception 'No se revirtieron las pruebas';end if;
end $prueba$;