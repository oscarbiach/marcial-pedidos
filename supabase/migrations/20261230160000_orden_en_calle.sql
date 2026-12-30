-- Quien ya puede organizar las rutas antes de salir también puede cambiar el orden con la ruta en la calle.
-- Hasta ahora pedía además «Abrir la ruta asignada», que es un permiso del repartidor.
-- El repartidor conserva lo que ya podía hacer. No da ningún otro permiso ni cambia pedidos o rutas guardados.
-- La lista avisa con «orden_calle» para que la app muestre el botón solo cuando la base lo acepta.
-- Re-ejecutable. Si la función publicada no es la esperada, se frena sin tocar nada.
-- Volver atrás: docs/orden-en-calle-deshacer.sql
begin;
do $migra$
declare d text; viejo text; nuevo text; n int;
begin
 d:=replace(pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure),E'\r\n',E'\n');
 for n in 1..2 loop
  if n=1 then
   viejo:=$t$  perform public.marcial_exigir('reparto.mi_ruta');
  perform public.marcial_exigir('reparto.llegar');
  if h.estado<>'En la calle'$t$;
   nuevo:=$t$  if not coalesce(plan,false) then
  perform public.marcial_exigir('reparto.mi_ruta');
  perform public.marcial_exigir('reparto.llegar');
  end if;
  if h.estado<>'En la calle'$t$;
  else
   viejo:=$t$ return jsonb_build_object('plan',plan,$t$;
   nuevo:=$t$ return jsonb_build_object('orden_calle',coalesce(plan and public.marcial_puede('reparto.ruta'),false),'plan',plan,$t$;
  end if;
  viejo:=replace(viejo,E'\r\n',E'\n');nuevo:=replace(nuevo,E'\r\n',E'\n');
  if position(nuevo in d)=0 then
   if (length(d)-length(replace(d,viejo,'')))<>length(viejo) then raise exception 'marcial_viajes cambió: revisar antes de aplicar';end if;
   d:=replace(d,viejo,nuevo);
  end if;
 end loop;
 execute d;
end $migra$;
commit;
