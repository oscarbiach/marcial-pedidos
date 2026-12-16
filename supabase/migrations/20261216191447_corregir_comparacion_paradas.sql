-- Extraer ambas listas antes de comparar. @> y -> tienen la misma precedencia.
do $fix$
declare
  original text := pg_get_functiondef('marcial_roles.validar_accion()'::regprocedure);
  corregida text;
begin
  corregida := replace(original, $old$coalesce(a->'paradas','[]') @> b->'paradas'$old$,
                               $new$coalesce(a->'paradas','[]') @> (b->'paradas')$new$);
  if corregida = original and strpos(original, $ok$coalesce(a->'paradas','[]') @> (b->'paradas')$ok$) = 0 then
    raise exception 'Revisar la comparación de paradas de validar_accion';
  end if;
  if corregida <> original then execute corregida; end if;
end
$fix$;
