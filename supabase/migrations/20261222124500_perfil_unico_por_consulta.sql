-- Los perfiles son locales a la consulta. No se guardan entre sesiones.
do $perfil$
declare
  definicion text;
  firma text;
  usuario_id uuid;
  perfiles jsonb := '{}'::jsonb;
  previo text := current_setting('request.jwt.claim.sub',true);
begin
  for usuario_id in select usuario from marcial_roles.cuentas where baja is null loop
    perform set_config('request.jwt.claim.sub',usuario_id::text,true);
    if auth.uid() is distinct from usuario_id then raise exception 'No se pudo comprobar la identidad'; end if;
    perfiles := perfiles || jsonb_build_object(usuario_id::text,public.marcial_mi_puesto());
  end loop;
  foreach firma in array array['marcial_roles.contexto(uuid)','marcial_roles.resolver(uuid,jsonb)'] loop
    definicion := pg_get_functiondef(firma::regprocedure);
    if strpos(definicion,'with perfil as (')=0 then raise exception 'Revisar %',firma; end if;
    execute replace(definicion,'with perfil as (','with perfil as materialized (');
  end loop;
  definicion := pg_get_functiondef('public.marcial_mi_puesto()'::regprocedure);
  if strpos(definicion,'select marcial_roles.efectivos(auth.uid()) ||')=0
     or strpos(definicion,'public.marcial_puede(''puestos.administrar'')')=0 then
    raise exception 'Revisar la consulta del puesto';
  end if;
  definicion := replace(definicion,'select marcial_roles.efectivos(auth.uid()) ||',
    'with perfil as materialized (select marcial_roles.efectivos(auth.uid()) permisos) select (select permisos from perfil) ||');
  execute replace(definicion,'public.marcial_puede(''puestos.administrar'')',
    '(public.stock_es_admin() and coalesce(((select permisos from perfil)->>''puestos.administrar'')::boolean,false))');
  for usuario_id in select usuario from marcial_roles.cuentas where baja is null loop
    perform set_config('request.jwt.claim.sub',usuario_id::text,true);
    if public.marcial_mi_puesto() is distinct from (perfiles->usuario_id::text) then
      raise exception 'Cambió un perfil de acceso';
    end if;
  end loop;
  perform set_config('request.jwt.claim.sub',coalesce(previo,''),true);
end $perfil$;
