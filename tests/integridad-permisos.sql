-- Control de integridad de los permisos. No modifica datos.
do $audit$
declare
  grafo jsonb := marcial_roles.requisitos();
  fallo text;
  perfil record;
  reglas jsonb;
begin
  with recursive aristas as (
    select key hijo,jsonb_array_elements_text(value) padre from jsonb_each(grafo)
  ), rutas as (
    select hijo,padre,array[hijo] camino from aristas
    union all
    select r.hijo,a.padre,r.camino||a.hijo from rutas r join aristas a on a.hijo=r.padre
    where not r.padre=any(r.camino)
  )
  select concat(hijo,' -> ',padre) into fallo from rutas r
  where padre=any(camino)
     or not exists(select from marcial_roles.catalogo where clave=r.padre)
     or not exists(select from marcial_roles.catalogo where clave=r.hijo)
  limit 1;
  if fallo is not null then raise exception 'Dependencia inválida %',fallo; end if;
  with usadas as (
    select jsonb_object_keys(reglas_p.reglas) clave from marcial_roles.puesto reglas_p
    union select jsonb_object_keys(excepciones) from marcial_roles.asignacion
  )
  select clave into fallo from usadas where clave not in (select clave from marcial_roles.catalogo) limit 1;
  if fallo is not null then raise exception 'Clave desconocida %',fallo; end if;
  for perfil in select usuario from marcial_roles.cuentas where baja is null loop
    reglas:=marcial_roles.efectivos(perfil.usuario);
    if reglas<>marcial_roles.aplicar_requisitos(reglas) then
      raise exception 'Hay requisitos sin resolver';
    end if;
  end loop;
  -- Una única denegación debe bloquear incluso los permisos indirectos.
  for perfil in select key hijo,jsonb_array_elements_text(value) padre from jsonb_each(grafo) loop
    select jsonb_object_agg(clave,true) into reglas from marcial_roles.catalogo;
    reglas:=marcial_roles.aplicar_requisitos(reglas||jsonb_build_object(perfil.padre,false));
    if (reglas->>perfil.hijo)::boolean is distinct from false then
      raise exception 'Falta bloquear % al denegar %',perfil.hijo,perfil.padre;
    end if;
  end loop;
  if (marcial_roles.aplicar_requisitos('{"admin.productos":false,"productos.editar":true,"productos.nombre":true}') ->> 'productos.nombre')::boolean is distinct from false
    then raise exception 'Revisar la herencia de Productos'; end if;
end $audit$;
