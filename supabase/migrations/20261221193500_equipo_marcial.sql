create table marcial_roles.cuentas(
 usuario uuid primary key references auth.users(id), nombre text not null,
 nueva boolean not null default false, baja timestamptz
);
create unique index cuentas_nombre on marcial_roles.cuentas(lower(nombre));
alter table marcial_roles.cuentas enable row level security;
revoke all on marcial_roles.cuentas from public,anon,authenticated;
insert into marcial_roles.cuentas(usuario,nombre)
select usuario,public.auditoria_usuario(usuario) from marcial_roles.asignacion;

create table marcial_roles.sello(id boolean primary key check(id),valor text not null);
alter table marcial_roles.sello enable row level security;
revoke all on marcial_roles.sello from public,anon,authenticated;
insert into marcial_roles.sello values(true,gen_random_uuid()::text);

create function public.equipo_directorio() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('nombre',nombre,'nueva',nueva) order by nombre),'[]')
 from marcial_roles.cuentas where baja is null and nombre<>'Charly'
$$;
revoke all on function public.equipo_directorio() from public;
grant execute on function public.equipo_directorio() to anon,authenticated;

CREATE OR REPLACE FUNCTION public.auditoria_usuario(p_id uuid)
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
 select case when p_id is null then 'Sistema' else coalesce(
 (select nombre from marcial_roles.cuentas where usuario=p_id and nueva),
 (select nombre from bitacora_acceso where user_id=p_id),
 (select nombre from notas_acceso where user_id=p_id),
 (select nombre from stock_acceso where user_id=p_id),
 (select initcap(split_part(email,'@',1)) from auth.users where id=p_id),'Usuario '||left(p_id::text,8)) end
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
CREATE OR REPLACE FUNCTION public.marcial_panel_puestos()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if not (public.marcial_puede('puestos.administrar') or public.marcial_puede('admin.puestos_ver')) then raise insufficient_privilege; end if;
 return jsonb_build_object('version',(select version from marcial_roles.control),
 'requisitos',marcial_roles.requisitos(),'catalogo',(select jsonb_object_agg(clave,titulo) from marcial_roles.catalogo),
 'detalle',(select jsonb_object_agg(clave,jsonb_build_object('base',base,'ayuda',ayuda,'sensible',sensible)) from marcial_roles.catalogo),
 'puestos',(select jsonb_agg(to_jsonb(p) order by nombre) from marcial_roles.puesto p),
 'usuarios',(select jsonb_agg(jsonb_build_object('id',u.id,'nombre',public.auditoria_usuario(u.id),'acceso',marcial_roles.contexto(u.id),
 'admin',exists(select from public.stock_acceso s where s.user_id=u.id),
 'puesto',a.puesto,'excepciones',coalesce(a.excepciones,'{}')) order by public.auditoria_usuario(u.id))
 from auth.users u left join marcial_roles.asignacion a on a.usuario=u.id
 where not exists(select from marcial_roles.cuentas c where c.usuario=u.id and c.baja is not null)));
end $function$;

-- Solo el servicio de cuentas, después de validar el token del administrador.
create function public.equipo_operar(accion text,actor uuid,objetivo uuid,version_actual bigint,etiqueta text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v bigint; anterior jsonb; nombre_actual text;
begin
 select version into v from marcial_roles.control where id for update;
 if not exists(select from public.stock_acceso where user_id=actor)
 or not coalesce((marcial_roles.efectivos(actor)->>'puestos.administrar')::boolean,false)
 then raise exception 'No tenés permiso para gestionar cuentas'; end if;
 if v is distinct from version_actual then raise exception 'Los permisos cambiaron. Volvé a abrir el panel.'; end if;
 if accion='alta' then
   if not exists(select from marcial_roles.puesto where id=objetivo) then raise exception 'Elegí un puesto vigente'; end if;
   if exists(select from marcial_roles.cuentas where public.gestion_key(nombre)=public.gestion_key(etiqueta))
    or public.gestion_key(etiqueta) in ('sistema','admin','administrador','constructor','prototype')
   then raise exception 'Ese nombre ya está reservado. Elegí uno diferente.';end if;
   return jsonb_build_object('sello',(select valor from marcial_roles.sello));
 elsif accion='puesto' then
   select nombre,to_jsonb(p) into nombre_actual,anterior from marcial_roles.puesto p where id=objetivo;
   if nombre_actual is null or etiqueta is distinct from nombre_actual then raise exception 'Revisá el nombre del puesto';end if;
   if exists(select from marcial_roles.asignacion where puesto=objetivo) then raise exception 'Primero reasigná a los usuarios del puesto';end if;
   if (select count(*) from marcial_roles.puesto)<=1 then raise exception 'Debe quedar un puesto';end if;
   delete from marcial_roles.puesto where id=objetivo;
 elsif accion='usuario' then
   if objetivo=actor then raise exception 'No podés eliminar tu propio acceso';end if;
   select nombre into nombre_actual from marcial_roles.cuentas where usuario=objetivo and baja is null;
   if nombre_actual is null or etiqueta is distinct from nombre_actual then raise exception 'Revisá el usuario';end if;
   if not exists(select from public.stock_acceso s join auth.users u on s.user_id=u.id
      where s.user_id<>objetivo and (u.banned_until is null or u.banned_until<now()) and u.deleted_at is null
      and (marcial_roles.efectivos(u.id)->>'puestos.administrar')::boolean)
      then raise exception 'Debe quedar un administrador activo';end if;
   select to_jsonb(a) into anterior from marcial_roles.asignacion a where usuario=objetivo;
   update marcial_roles.cuentas set baja=now() where usuario=objetivo;
   delete from marcial_roles.asignacion where usuario=objetivo;
 else raise exception 'Acción inválida';end if;
 update marcial_roles.control set version=v+1 where id;
 insert into marcial_roles.historial(version,autor,tipo,destino,antes,despues)
 values(v+1,actor,'baja_'||accion,objetivo,anterior,jsonb_build_object('nombre',nombre_actual,'baja',true));
 return '{"ok":true}';
end $$;
revoke all on function public.equipo_operar(text,uuid,uuid,bigint,text) from public,anon,authenticated;
grant execute on function public.equipo_operar(text,uuid,uuid,bigint,text) to service_role;

create function marcial_roles.alta_equipo() returns trigger language plpgsql security definer set search_path='' as $$
declare meta jsonb:=new.raw_app_meta_data->'equipo'; actor uuid:=(meta->>'autor')::uuid; rol uuid:=(meta->>'puesto')::uuid; v bigint:=(meta->>'version')::bigint;
begin
 perform public.equipo_operar('alta',actor,rol,v,meta->>'nombre');
 insert into marcial_roles.cuentas(usuario,nombre,nueva) values(new.id,meta->>'nombre',true);
 insert into marcial_roles.asignacion(usuario,puesto,excepciones) values(new.id,rol,'{}');
 update marcial_roles.control set version=v+1 where id;
 insert into marcial_roles.historial(version,autor,tipo,destino,antes,despues) values(v+1,actor,'alta_usuario',new.id,'{}',meta);
 return new;
end $$;
revoke all on function marcial_roles.alta_equipo() from public,anon,authenticated;
create trigger marcial_alta_equipo after insert on auth.users for each row
 when (new.raw_app_meta_data->'equipo' is not null) execute function marcial_roles.alta_equipo();

create function public.equipo_ingreso(alias text,origen text) returns jsonb language plpgsql security definer set search_path='' as $$
declare intento bigint; correo text;
begin
 perform pg_advisory_xact_lock(hashtext('ingreso:'||alias));
 if (select count(*) from public.intentos_pin where creado_en>now()-interval '15 minutes' and not exito and (ip=origen or quien=alias))>=12
 then return '{"esperar":true}';end if;
 select u.email into correo from marcial_roles.cuentas c join auth.users u on u.id=c.usuario
 where c.nueva and c.baja is null and c.nombre=alias;
 if correo is null then return '{}';end if;
 insert into public.intentos_pin(ip,exito,quien) values(origen,false,alias) returning id into intento;
 return jsonb_build_object('correo',correo,'intento',intento,'sello',(select valor from marcial_roles.sello));
end $$;
revoke all on function public.equipo_ingreso(text,text) from public,anon,authenticated;
grant execute on function public.equipo_ingreso(text,text) to service_role;

-- Los JWT emitidos antes de una baja no pueden seguir consultando la API.
create function public.equipo_vigente() returns void language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is not null and exists(select from marcial_roles.cuentas where usuario=auth.uid() and baja is not null)
 and current_setting('request.path',true) is distinct from '/rpc/marcial_mi_puesto'
 then raise insufficient_privilege using message='Cuenta dada de baja';end if;
end $$;
revoke all on function public.equipo_vigente() from public;
grant execute on function public.equipo_vigente() to anon,authenticated,service_role;
alter role authenticator set pgrst.db_pre_request='public.equipo_vigente';
notify pgrst,'reload config';
update marcial_roles.control set version=version+1 where id;
