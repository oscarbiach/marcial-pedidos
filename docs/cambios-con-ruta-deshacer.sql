-- Deshace 20261230150000_cambios_con_ruta.sql. Re-ejecutable.
-- No toca pedidos, rutas ni entregas: lo que ya salió de una ruta sigue afuera.
begin;
drop trigger if exists ruta_cambio_retiro on public.pedidos;
drop function if exists reparto_v2.cambio_retiro();
drop index if exists reparto_v2.evento_a_retiro;
do $migra$
declare d text; viejo text; nuevo text; n int;
begin
 d:=replace(pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure),E'\r\n',E'\n');
 for n in 1..2 loop
  if n=1 then
   nuevo:=$t$ if public.prep_firma(k) is distinct from r.firma or not coalesce(p.remito_hecho,false) then raise exception 'Pedido modificado. Consultá a oficina.';end if;
 perform public.prep_confirmar(k,r.firma,quien,'control',true);
 perform public.prep_cargar(k,r.firma,quien);
$t$;
   viejo:=$t$ if public.prep_firma(k) is not distinct from r.firma and coalesce(p.remito_hecho,false) then
 perform public.prep_confirmar(k,r.firma,quien,'control',true);
 perform public.prep_cargar(k,r.firma,quien);
 else
 -- Oficina cambió el pedido después de salir. Lo que pasó en la puerta se anota siempre.
 c:=case when not coalesce(p.remito_hecho,false) then 'Oficina cambió este pedido después de salir. Revisá el remito.' end;
 begin
 if p.estado is distinct from 'Pendiente' or p.eliminado_en is not null or p.retiro is true or public.ruta_productos_bajar(k) is distinct from r.lineas then raise exception 'Pedido modificado';end if;
 l:=public.prep_firma(k);
 perform public.prep_confirmar(k,l,quien,'control',true);
 perform public.prep_cargar(k,l,quien);
 exception when raise_exception then
 c:='Oficina cambió este pedido después de salir. Se entregó: falta cerrarlo en Pedidos.';
 end;
 if c is not null then update reparto_v2.parada set novedad=concat_ws(' · ',nullif(trim(novedad),''),c) where pedido=k;end if;
 end if;
$t$;
  else
   nuevo:=$t$'separados',
 case when w.estado='Preparando' then$t$;
   viejo:=$t$'a_retiro',
 case when w.estado='Preparando' then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'k',e.datos->'k','cliente',e.datos->'cliente','cargado',e.datos->'cargado') order by e.fecha) from reparto_v2.evento e
 where e.viaje=w.id and e.accion='aRetiro' and not exists(select from reparto_v2.parada g where g.viaje=w.id and g.pedido=e.datos->>'k')),'[]'::jsonb) else '[]'::jsonb end,
'separados',
 case when w.estado='Preparando' then$t$;
  end if;
  viejo:=replace(viejo,E'\r\n',E'\n');nuevo:=replace(nuevo,E'\r\n',E'\n');
  if position(viejo in d)>0 then d:=replace(d,viejo,nuevo);
  elsif position(nuevo in d)=0 then raise exception 'marcial_viajes cambió: revisar antes de deshacer';end if;
 end loop;
 execute d;
end $migra$;
commit;
