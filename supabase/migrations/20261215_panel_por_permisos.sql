-- Sólo se modifican las reglas de resolución, nunca las asignaciones.
begin;
set local lock_timeout='5s';
select version from marcial_roles.control where id for update;
update marcial_roles.catalogo set base='panel_original', sensible=true,
 ayuda=case clave
 when 'admin.clientes' then 'Muestra Clientes en la tuerca. Fuera de administración permite consultar el padrón. El seguimiento comercial tiene su propio menú.'
 when 'admin.productos' then 'Muestra el catálogo en la tuerca. Fuera de administración es de consulta.'
 when 'admin.historial' then 'Muestra el historial en la tuerca. Fuera de administración es de consulta.'
 when 'admin.pasillo' then 'Para cambiar el PIN también se requiere Cambiar PIN de PASILLO.'
 when 'admin.precios' then 'Para modificar precios también se requiere Guardar cambios de precios.'
 else ayuda end
 where clave in ('admin.clientes','admin.productos','admin.historial','admin.auditoria','admin.pasillo','admin.precios','admin.pin','precios.editar','precios.historial');
update marcial_roles.catalogo set base='envio_original', sensible=true, titulo='Enviar a Reparto desde Pedidos',
 ayuda='Requiere Pedidos. Permite pasar un pedido pendiente a preparación. No permite quitarlo, despacharlo ni cobrar.'
 where clave='reparto.enviar';
update marcial_roles.catalogo set titulo='Clientes en la tuerca' where clave='admin.clientes';
update marcial_roles.catalogo set titulo='Clientes y seguimiento en el menú' where clave='menu.clientes';

create or replace function marcial_roles.resolver(u uuid,r jsonb) returns jsonb
language sql stable set search_path='' as $$
 with perfil as (select exists(select from public.stock_acceso s where s.user_id=u) as admin,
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
$$;

create or replace function public.marcial_mi_puesto() returns jsonb language sql stable security definer set search_path='' as $$
 select marcial_roles.efectivos(auth.uid()) || jsonb_build_object('puestos.administrar',public.marcial_puede('puestos.administrar'),'_panel_v2',true)
$$;

-- Mantener las consultas, filtros y auditoría existentes. Sustituir sólo el requisito
-- general de las funciones de lectura seleccionadas por su permiso de sección.
do $panel$
declare f record; src text; nuevo text; n int:=0;
begin
 for f in select p.oid,p.proname,v.clave from pg_proc p join (values
 ('admin_clientes_listar','admin.clientes'),('admin_pedidos_buscar','admin.historial'),
 ('admin_pedido_leer','admin.historial'),('admin_auditoria_leer','admin.auditoria'),
 ('catalogo_leer','admin.productos'),('puesto_pasillo_pin_guardar','admin.pasillo')
 ) v(nombre,clave) on p.proname=v.nombre where p.pronamespace='public'::regnamespace loop
  src:=pg_get_functiondef(f.oid);
  if f.proname='catalogo_leer' then
    nuevo:=regexp_replace(src,'if not (public[.])?stock_es_admin[(][)] then','if not public.marcial_puede(''admin.productos'') then','i');
  elsif f.proname='puesto_pasillo_pin_guardar' then
    nuevo:=replace(src,'if not public.stock_es_admin() then','if not (public.marcial_puede(''admin.pasillo'') and public.marcial_puede(''admin.pin'')) then');
  else
    nuevo:=regexp_replace(src,'perform (public[.])?admin_exigir[(][)];',
      format('if public.marcial_puede(%L) is not true then raise insufficient_privilege; end if;',f.clave),'i');
  end if;
  if src=nuevo then raise exception 'Revisar versión de % antes de migrar',f.proname; end if;
  execute nuevo;n:=n+1;
 end loop;
 if n<>6 then raise exception 'Faltan funciones del panel o hay sobrecargas inesperadas';end if;
 src:=pg_get_functiondef('public.marcial_panel_puestos()'::regprocedure);
 nuevo:=replace(src,'public.stock_es_admin() and (public.marcial_puede(''puestos.administrar'') or public.marcial_puede(''admin.puestos_ver''))',
    'public.marcial_puede(''puestos.administrar'') or public.marcial_puede(''admin.puestos_ver'')');
 if nuevo=src then raise exception 'Revisar acceso de lectura a puestos';end if;
 execute nuevo;
end $panel$;

-- No acepta nombre, estado de destino ni identidad enviados por la pantalla.
create function marcial_roles.enviar_reparto(p_id text,p_version integer)
returns public.prep_cola language plpgsql security definer set search_path='' as $$
declare fila public.prep_cola; autor text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null or nullif(trim(autor),'') is null or public.marcial_puede('reparto.enviar') is not true
    or coalesce(public.marcial_mi_puesto()->'menu.pedidos'='false'::jsonb,false) then
   raise insufficient_privilege using message='No tenés permiso para enviar a Reparto';
 end if;
 perform 1 from public.pedidos where id=p_id and estado='Pendiente' and not coalesce(retiro,false) and eliminado_en is null for update;
 if not found then raise exception 'El pedido ya no está disponible para reparto';end if;
 select * into fila from public.prep_cola where pedido_id=p_id for update;
 if coalesce(fila.etapa,'pendiente')<>'pendiente' or coalesce(fila.version,0) is distinct from p_version then
   raise exception 'El pedido cambió. Actualizá antes de reintentar.' using errcode='40001';end if;
 insert into public.prep_cola as cola(pedido_id,etapa,version,enviado_en,actualizado_en,actualizado_por,usuario_id)
 values(p_id,'preparando',1,now(),now(),autor,auth.uid())
 on conflict(pedido_id) do update set etapa='preparando',version=cola.version+1,
 enviado_en=now(),actualizado_en=now(),actualizado_por=autor,usuario_id=auth.uid()
 where cola.etapa='pendiente' and cola.version=p_version returning * into fila;
 if not found then raise exception 'El pedido cambió.' using errcode='40001'; end if;
 return fila;
end $$;
revoke all on function marcial_roles.enviar_reparto(text,integer) from public,anon;
grant execute on function marcial_roles.enviar_reparto(text,integer) to authenticated;
-- Referencia resuelta al crear la función. No se abre el esquema privado.
create function public.marcial_enviar_reparto(p_id text,p_version integer)
returns public.prep_cola language sql security invoker set search_path=''
begin atomic
 select marcial_roles.enviar_reparto(p_id,p_version);
end;
revoke all on function public.marcial_enviar_reparto(text,integer) from public,anon;
grant execute on function public.marcial_enviar_reparto(text,integer) to authenticated;
-- Verificar con reglas sintéticas, sin modificar fichas ni pedidos.
do $verificar$
declare r jsonb;
begin
 r:=marcial_roles.resolver(null,'{"admin.clientes":true,"menu.reparto":false,"reparto.mover":false,"reparto.enviar":true}'::jsonb);
 if not (r @> '{"admin.clientes":true,"admin.productos":false,"admin.historial":false,"admin.pasillo":false,"admin.auditoria":false,"admin.precios":false,"reparto.enviar":true,"reparto.mover":false,"reparto.retirar":false,"menu.reparto":false}'::jsonb)
 or not (marcial_roles.resolver(null,'{"admin.clientes":false,"reparto.enviar":false,"reparto.mover":true}') @> '{"admin.clientes":false,"reparto.enviar":false}'::jsonb)
 then raise exception 'Revisar aislamiento de permisos';end if;
 if has_function_privilege('anon','public.marcial_enviar_reparto(text,integer)','execute')
 or not has_function_privilege('authenticated','public.marcial_enviar_reparto(text,integer)','execute')
 then raise exception 'Revisar permisos de ejecución';end if;
end $verificar$;
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
