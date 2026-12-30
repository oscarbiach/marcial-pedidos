-- Un cambio de oficina en un pedido que ya está en una ruta no frena a nadie.
-- 1) Envío a retiro: el pedido sale solo de la ruta del día.
--    · Preparando: se saca la parada, esté cargada o no, y queda anotado para avisar en el iPad.
--    · En la calle y sin llegar: queda «No entregado · Pasó a retiro», así la mercadería se recibe al volver.
--    · Con la parada empezada o resuelta: no se toca nada de lo anotado.
--    Si vuelve a envío mientras el viaje sigue en la calle, la parada se retoma al final de la ruta.
-- 2) Entrega: si oficina cambió el pedido en el camino, la entrega se anota igual.
--    Con los mismos productos se cierra sola; si no se puede cerrar, queda para revisar en la rendición.
-- Aplicarlo no cambia ningún pedido ni ruta guardada. Primero se publica la app y después esto:
-- con la app anterior, un pedido que sale de la ruta deja trabadas las marcas sin guardar del iPad.
-- Re-ejecutable. Si la función publicada no es la esperada, se frena sin tocar nada.
-- Volver atrás: docs/cambios-con-ruta-deshacer.sql
begin;

create or replace function reparto_v2.cambio_retiro() returns trigger
language plpgsql security definer set search_path to 'pg_catalog' as $f$
declare h reparto_v2.viaje; g reparto_v2.parada; quedan int;
begin
 select w.* into h from reparto_v2.viaje w join reparto_v2.parada r on r.viaje=w.id
  where r.pedido=new.id and r.demo is null and not w.prueba for update of w;
 if not found or h.estado not in ('Preparando','En la calle','Regreso') or h.finalizado_en is not null or h.retorno_en is not null or h.cierre is not null then return null;end if;
 select * into g from reparto_v2.parada where pedido=new.id and viaje=h.id for update;
 if not found then return null;end if;

 if new.retiro and h.estado='Preparando' and g.resultado is null then
  delete from reparto_v2.parada where pedido=new.id;
  if not exists(select from reparto_v2.parada where viaje=h.id and extra is null) then delete from reparto_v2.parada where viaje=h.id;end if;
 elsif new.retiro and h.estado='En la calle' and g.resultado is null and g.llegada is null then
  update reparto_v2.parada set resultado='No entregado',pago='Revisar',novedad='Pasó a retiro',entrega_en=clock_timestamp() where pedido=new.id;
 elsif new.retiro is not true and h.estado<>'Preparando' and g.resultado='No entregado' and g.novedad='Pasó a retiro' and g.llegada is null and g.vuelta_ok is not true then
  update reparto_v2.parada set resultado=null,pago=null,novedad=null,entrega_en=null,
   pos=(select max(pos)+1 from reparto_v2.parada where viaje=h.id) where pedido=new.id;
 else return null;
 end if;

 -- Lo resuelto queda adelante y lo pendiente conserva su orden.
 with orden as (select pedido,row_number() over(order by resultado is null,pos) n from reparto_v2.parada where viaje=h.id)
 update reparto_v2.parada p set pos=o.n from orden o where p.pedido=o.pedido and p.pos is distinct from o.n;
 insert into reparto_v2.evento(id,viaje,actor,accion,datos) values(gen_random_uuid(),h.id,auth.uid(),case when new.retiro then 'aRetiro' else 'aEnvio' end,
  jsonb_build_object('k',new.id,'cliente',new.cliente,'cargado',g.cargas<>'{}','parada',to_jsonb(g)));
 if h.estado='Preparando' then
  select count(*) into quedan from reparto_v2.parada where viaje=h.id;
  update reparto_v2.viaje set version=version+1,estado=case when quedan=0 then 'Cancelado' else estado end where id=h.id;
 else
  -- En la calle no sube la versión: lo que el repartidor esté por guardar en otra parada sigue valiendo.
  -- La actualización del viaje es la que avisa a los equipos.
  update reparto_v2.viaje set estado=case when exists(select from reparto_v2.parada where viaje=h.id and resultado is null) then 'En la calle' else 'Regreso' end where id=h.id;
 end if;
 return null;
end $f$;
revoke all on function reparto_v2.cambio_retiro() from public;

-- El detalle de la ruta busca estos avisos en cada lectura.
create index if not exists evento_a_retiro on reparto_v2.evento(viaje) where accion='aRetiro';

drop trigger if exists ruta_cambio_retiro on public.pedidos;
create trigger ruta_cambio_retiro after update of retiro on public.pedidos for each row
 when (coalesce(new.retiro,false) is distinct from coalesce(old.retiro,false))
 execute function reparto_v2.cambio_retiro();

do $migra$
declare d text; viejo text; nuevo text; n int;
begin
 d:=replace(pg_get_functiondef('public.marcial_viajes(jsonb)'::regprocedure),E'\r\n',E'\n');
 for n in 1..2 loop
  if n=1 then
   viejo:=$t$ if public.prep_firma(k) is distinct from r.firma or not coalesce(p.remito_hecho,false) then raise exception 'Pedido modificado. Consultá a oficina.';end if;
 perform public.prep_confirmar(k,r.firma,quien,'control',true);
 perform public.prep_cargar(k,r.firma,quien);
$t$;
   nuevo:=$t$ if public.prep_firma(k) is not distinct from r.firma and coalesce(p.remito_hecho,false) then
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
   viejo:=$t$'separados',
 case when w.estado='Preparando' then$t$;
   nuevo:=$t$'a_retiro',
 case when w.estado='Preparando' then coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'k',e.datos->'k','cliente',e.datos->'cliente','cargado',e.datos->'cargado') order by e.fecha) from reparto_v2.evento e
 where e.viaje=w.id and e.accion='aRetiro' and not exists(select from reparto_v2.parada g where g.viaje=w.id and g.pedido=e.datos->>'k')),'[]'::jsonb) else '[]'::jsonb end,
'separados',
 case when w.estado='Preparando' then$t$;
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
