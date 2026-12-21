-- Los administradores actuales conservan sus facultades. Cada acción se
-- puede restringir de forma independiente sin delegar la gestión de puestos.
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('puestos.alta_usuario','Crear usuarios','puestos.administrar','Dar de alta una cuenta con un puesto vigente.',true),
 ('puestos.baja_usuario','Dar de baja usuarios','puestos.administrar','Bloquear el ingreso sin borrar la actividad anterior.',true),
 ('puestos.eliminar_puesto','Eliminar puestos','puestos.administrar','Eliminar un puesto sin usuarios asignados.',true);

-- Preservar las dependencias de otros módulos y los controles existentes
-- (versión, último administrador, puesto ocupado y confirmación del nombre).
do $migration$
declare
  funcion text;
  inicio text := '|| marcial_roles.requisitos_v4()';
  control text := 'if v is distinct from version_actual then';
begin
  funcion := pg_get_functiondef('marcial_roles.requisitos()'::regprocedure);
  if strpos(funcion,inicio)=0 then raise exception 'Revisar versión de requisitos'; end if;
  execute replace(funcion,inicio,inicio||$grafo$ || '{
    "puestos.alta_usuario":["puestos.administrar"],
    "puestos.baja_usuario":["puestos.administrar"],
    "puestos.eliminar_puesto":["puestos.administrar"]
  }'::jsonb$grafo$);

  funcion := pg_get_functiondef('public.equipo_operar(text,uuid,uuid,bigint,text)'::regprocedure);
  if strpos(funcion,control)=0 then raise exception 'Revisar versión de equipo_operar'; end if;
  execute replace(funcion,control,$permiso$
 if not coalesce((marcial_roles.efectivos(actor)->>(case accion
   when 'alta' then 'puestos.alta_usuario'
   when 'usuario' then 'puestos.baja_usuario'
   when 'puesto' then 'puestos.eliminar_puesto'
 end))::boolean,false) then
   raise exception 'No tenés permiso para esta acción de equipo';
 end if;
 $permiso$||control);
end $migration$;
