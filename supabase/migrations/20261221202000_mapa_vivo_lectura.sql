-- Consultar recorridos activos es independiente de armar y guardar rutas.
-- Conservar los accesos vigentes al instalar esta versión.
do $migration$
declare
  anterior uuid[];
  actual uuid[];
  funcion text;
  marca text := '|| marcial_roles.requisitos_v4()';
  lectura text := $old$if a='mapaVivo' then
  perform public.marcial_exigir('mapa.ver_todos');
  perform public.marcial_exigir('mapa.ruta');$old$;
begin
  select array_agg(usuario order by usuario) into anterior
  from marcial_roles.cuentas where baja is null and (marcial_roles.efectivos(usuario)->>'mapa.ruta')::boolean;

  insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
    ('mapa.vivo','Ver rutas en vivo','ruta',
     'Ver paradas y entregas en el mapa de la cartera. No habilita armar ni modificar rutas.', true);

  funcion := pg_get_functiondef('marcial_roles.requisitos()'::regprocedure);
  if strpos(funcion,marca)=0 then raise exception 'Revisar versión de requisitos'; end if;
  execute replace(funcion,marca,marca||$deps$ || '{"mapa.vivo":["mapa.ver_todos"]}'::jsonb$deps$);

  funcion := pg_get_functiondef('public.reparto_gestion_paradas(jsonb)'::regprocedure);
  if strpos(funcion,lectura)=0 then raise exception 'Revisar versión de mapa en vivo'; end if;
  execute replace(funcion,lectura,replace(lectura,'mapa.ruta','mapa.vivo'));

  select array_agg(usuario order by usuario) into actual
  from marcial_roles.cuentas where baja is null and (marcial_roles.efectivos(usuario)->>'mapa.vivo')::boolean;
  if anterior is distinct from actual then raise exception 'Revisar accesos de mapa antes de migrar'; end if;
end $migration$;
