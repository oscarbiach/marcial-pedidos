-- Deshace 20261230160000_orden_en_calle.sql. Re-ejecutable. No toca pedidos ni rutas.
begin;
do $migra$
declare d text; viejo text; nuevo text; n int;
begin
 d:=replace(pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure),E'\r\n',E'\n');
 for n in 1..2 loop
  if n=1 then
   nuevo:=$t$  perform public.marcial_exigir('reparto.mi_ruta');
  perform public.marcial_exigir('reparto.llegar');
  if h.estado<>'En la calle'$t$;
   viejo:=$t$  if not coalesce(plan,false) then
  perform public.marcial_exigir('reparto.mi_ruta');
  perform public.marcial_exigir('reparto.llegar');
  end if;
  if h.estado<>'En la calle'$t$;
  else
   nuevo:=$t$ return jsonb_build_object('plan',plan,$t$;
   viejo:=$t$ return jsonb_build_object('orden_calle',coalesce(plan and public.marcial_puede('reparto.ruta'),false),'plan',plan,$t$;
  end if;
  viejo:=replace(viejo,E'\r\n',E'\n');nuevo:=replace(nuevo,E'\r\n',E'\n');
  if position(viejo in d)>0 then d:=replace(d,viejo,nuevo);
  elsif position(nuevo in d)=0 then raise exception 'marcial_viajes cambió: revisar antes de deshacer';end if;
 end loop;
 execute d;
end $migra$;
commit;
