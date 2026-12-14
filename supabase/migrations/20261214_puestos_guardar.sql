-- Acotar el UPDATE a la versión bloqueada por el guardado del panel.
begin;
set local lock_timeout='5s';
do $fix$
declare
  src text := pg_get_functiondef('public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb)'::regprocedure);
  anterior text := 'update marcial_roles.control set version=v+1;';
  nuevo text := 'update marcial_roles.control set version=v+1 where id=true and version=v;';
begin
  if strpos(src,anterior)>0 then
    execute replace(src,anterior,nuevo);
  elsif strpos(src,nuevo)=0 then
    raise exception 'La función de puestos cambió. Revisar antes de aplicar.';
  end if;
end $fix$;
commit;
