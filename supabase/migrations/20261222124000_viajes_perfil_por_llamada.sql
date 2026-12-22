-- Resolver el perfil una vez por llamada y nunca entre pedidos o usuarios.
do $migration$
declare
  original text := pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure);
  nueva text;
  clave text;
  perfil jsonb;
  cuenta uuid;
  anterior text := current_setting('request.jwt.claim.sub',true);
  claves text[] := array['mapa.guardar','reparto.enviar','pedido.remito','reparto.control_ver','reparto.ruta','reparto.mi_ruta','reparto.cargar','pedido.turno'];
begin
  if original like '%perfil_viajes%' then return; end if;
  if strpos(original,'plan boolean:=public.marcial_puede(')=0
    or strpos(original,'marcial_roles.efectivos(u)->>''menu.reparto''')=0 then
    raise exception 'Cambió la función de viajes';
  end if;
  -- Comparar cada permiso de acceso con la función vigente antes del cambio.
  for cuenta in select usuario from marcial_roles.cuentas where baja is null loop
    perform set_config('request.jwt.claim.sub',cuenta::text,true);
    perfil := marcial_roles.efectivos(cuenta);
    foreach clave in array claves loop
      if public.marcial_puede(clave) is distinct from coalesce((perfil->>clave)::boolean,false) then
        raise exception 'Diferencia de autorización en %',clave;
      end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claim.sub',coalesce(anterior,''),true);
  nueva := replace(original,'marcial_roles.efectivos(u)->>''menu.reparto''','perfil_viajes->>''menu.reparto''');
  nueva := replace(nueva,'plan boolean:=public.marcial_puede(','perfil_viajes jsonb:=marcial_roles.efectivos(u); plan boolean:=public.marcial_puede(');
  foreach clave in array claves loop
    if strpos(nueva,format('public.marcial_puede(%L)',clave))=0 then raise exception 'Falta la comprobación de %',clave; end if;
    nueva := replace(nueva,format('public.marcial_puede(%L)',clave),format('coalesce((perfil_viajes->>%L)::boolean,false)',clave));
  end loop;
  execute nueva;
end $migration$;
