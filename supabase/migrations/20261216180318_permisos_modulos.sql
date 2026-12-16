-- Los accesos previos sirven de valor inicial. Un cambio explícito de la
-- ruedita prevalece. Las funciones de nómina siguen exigiendo el rol laboral.
begin;
set local lock_timeout='5s';
select version from marcial_roles.control where id for update;

create function marcial_roles.contexto(u uuid) returns jsonb
 language sql stable set search_path='' as $$
 with perfil as (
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
      when clave in ('puestos.administrar','admin.precios','precios.editar','precios.historial') and not admin then 'Solo para cuentas administradoras'
    end motivo from marcial_roles.catalogo
  ) c where motivo is not null),'{}'::jsonb))
 from perfil
$$;
revoke all on function marcial_roles.contexto(uuid) from public,anon,authenticated;

-- Conservar las reglas anteriores y completar las relaciones entre pantallas y acciones.
alter function marcial_roles.requisitos() rename to requisitos_v4;
create function marcial_roles.requisitos() returns jsonb
 language sql stable set search_path='' as $$
 select coalesce(jsonb_object_agg(clave,jsonb_build_array('menu.'||split_part(clave,'.',1))),'{}'::jsonb)
   || marcial_roles.requisitos_v4() || '{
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
$$;
revoke all on function marcial_roles.requisitos() from public,anon,authenticated;
alter function marcial_roles.aplicar_requisitos(jsonb) stable;
-- Detener la migración si se usó una clave inexistente o se introdujo un ciclo.
do $$
begin
 if exists (
  with recursive aristas as (
   select key k, jsonb_array_elements_text(value) padre from jsonb_each(marcial_roles.requisitos())
  ), ramas as (
   select k,padre,array[k] ruta from aristas
   union all select r.k,a.padre,r.ruta||r.padre from ramas r join aristas a on a.k=r.padre
   where not r.padre=any(r.ruta)
  ) select from ramas where padre=any(ruta) or not exists(select from marcial_roles.catalogo where clave=k)
     or not exists(select from marcial_roles.catalogo where clave=padre)
 ) then raise exception 'Dependencias de permisos inválidas';end if;
end $$;


-- Un valor forzado por el tipo de cuenta no puede habilitarse desde una excepción.
create function marcial_roles.resolver_acceso(u uuid,r jsonb) returns jsonb
 language sql stable set search_path='' as $$
 with c as materialized (select marcial_roles.contexto(u) datos)
 select marcial_roles.aplicar_requisitos((datos->'iniciales')||marcial_roles.resolver(u,r)||
   coalesce((select jsonb_object_agg(k,false) from jsonb_object_keys(datos->'bloqueos') k),'{}'::jsonb)) from c
$$;
revoke all on function marcial_roles.resolver_acceso(uuid,jsonb) from public,anon,authenticated;

-- Oscar conserva su configuración anterior de pagos. Ahora se puede modificar
-- desde Usuarios sin que la tabla histórica vuelva a bloquear la carga.
update marcial_roles.asignacion a set excepciones='{"pagos.crear":false}'::jsonb||a.excepciones
 from public.proveedores_pagos_acceso p where p.user_id=a.usuario and not p.puede_cargar
 and not (a.excepciones ? 'pagos.crear');
update marcial_roles.catalogo set sensible=true where clave in ('menu.notas','menu.pagos','pagos.crear','pagos.transferir');
update marcial_roles.catalogo set titulo='Abrir Notas' where clave='menu.notas';

create function pg_temp.ajustar(f regprocedure, antes text, despues text)
returns void language plpgsql as $$
declare cuerpo text; ddl text;
begin
 select replace(prosrc,chr(13),''),replace(pg_get_functiondef(oid),chr(13),'')
 into strict cuerpo,ddl from pg_proc where oid=f;
 if cardinality(string_to_array(cuerpo,antes))<>2 or strpos(ddl,cuerpo)=0 then
   raise exception 'Revisar versión de %: %',f,left(antes,60);
 end if;
 execute replace(ddl,cuerpo,replace(cuerpo,antes,despues));
end $$;


select pg_temp.ajustar('marcial_roles.efectivos(uuid)',
 $a$marcial_roles.aplicar_requisitos(marcial_roles.resolver(u,coalesce(p.reglas,'{}') || a.excepciones))$a$,
 $b$marcial_roles.resolver_acceso(u,coalesce(p.reglas,'{}') || a.excepciones)$b$);
select pg_temp.ajustar('marcial_roles.criticos(jsonb)',$a$marcial_roles.resolver(u,$a$,$b$marcial_roles.resolver_acceso(u,$b$);
select pg_temp.ajustar('public.marcial_panel_puestos()',
 $a$'id',u.id,'nombre',public.auditoria_usuario(u.id)$a$,
 $b$'id',u.id,'nombre',public.auditoria_usuario(u.id),'acceso',marcial_roles.contexto(u.id)$b$);
select pg_temp.ajustar('public.marcial_mi_puesto()',$a$'_permisos_v4',true$a$,$b$'_permisos_v4',true,'_modulos_v5',true$b$);

-- notas_autor es el filtro común para SELECT, Realtime y las dos RPC.
create or replace function public.notas_autor() returns text
 language sql stable security definer set search_path='' as $$
 select case when auth.uid() is not null and public.marcial_puede('menu.notas')
    then public.auditoria_usuario(auth.uid()) end
$$;
select pg_temp.ajustar('public.bitacora_leer(date)',
 $a$select * into yo from bitacora_acceso$a$,
 $b$perform public.marcial_exigir('menu.bitacora');
 select * into yo from bitacora_acceso$b$);

-- Las RPC de pagos ya verifican autoría, versión e idempotencia. El permiso de
-- editar es independiente del alta, incluso en el disparador de INSERT.
do $$
declare f regprocedure;
begin
 foreach f in array array['public.proveedores_pagos_leer()'::regprocedure,
   'public.proveedores_pagos_guardar(uuid,uuid,integer,text,jsonb)'::regprocedure] loop
  perform pg_temp.ajustar(f,
   $a$select * into yo from proveedores_pagos_acceso where user_id=auth.uid();
 if not found then raise exception 'No tenés acceso a pagos de proveedores' using errcode='42501';end if;$a$,
   $b$if auth.uid() is null or not public.marcial_puede('menu.pagos') then raise insufficient_privilege;end if;
 yo.user_id:=auth.uid();
 yo.puede_cargar:=public.marcial_puede('pagos.crear');
 yo.puede_transferir:=public.marcial_puede('pagos.transferir') or public.marcial_puede('pagos.reabrir');$b$);
 end loop;
end $$;
select pg_temp.ajustar('public.proveedores_pagos_leer()',
 $a$select p.*,a.nombre as autor,t.nombre as transferido_por_nombre from proveedores_pagos p
   join proveedores_pagos_acceso a on a.user_id=p.creado_por
   left join proveedores_pagos_acceso t on t.user_id=p.transferido_por$a$,
 $b$select p.*,public.auditoria_usuario(p.creado_por) as autor,
    case when p.transferido_por is not null then public.auditoria_usuario(p.transferido_por) end as transferido_por_nombre
   from proveedores_pagos p$b$);
select pg_temp.ajustar('public.proveedores_pagos_guardar(uuid,uuid,integer,text,jsonb)',
 $a$if pago.id is null and not yo.puede_cargar then raise exception 'Solo Joaquín puede cargar pagos' using errcode='42501';end if;$a$,
 $b$perform public.marcial_exigir(case when pago.id is null then 'pagos.crear' else 'pagos.editar' end);$b$);
select pg_temp.ajustar('public.proveedores_pagos_guardar(uuid,uuid,integer,text,jsonb)',
 $a$insert into proveedores_pagos(id,proveedor,importe,fecha_prevista,creado_por)
  values(p_id,trim(p_datos->>'proveedor'),(p_datos->>'importe')::numeric,(p_datos->>'fecha_prevista')::date,yo.user_id)
  on conflict(id) do update set proveedor=excluded.proveedor,importe=excluded.importe,fecha_prevista=excluded.fecha_prevista,actualizado_en=now(),version=proveedores_pagos.version+1
  returning * into pago;$a$,
 $b$if pago.id is null then
   insert into proveedores_pagos(id,proveedor,importe,fecha_prevista,creado_por)
   values(p_id,trim(p_datos->>'proveedor'),(p_datos->>'importe')::numeric,(p_datos->>'fecha_prevista')::date,yo.user_id)
   returning * into pago;
  else
   update proveedores_pagos set proveedor=trim(p_datos->>'proveedor'),importe=(p_datos->>'importe')::numeric,
     fecha_prevista=(p_datos->>'fecha_prevista')::date,actualizado_en=now(),version=version+1
   where id=p_id returning * into pago;
  end if;$b$);

drop function pg_temp.ajustar(regprocedure,text,text);
update marcial_roles.control set version=version+1 where id;
notify pgrst,'reload schema';
commit;
