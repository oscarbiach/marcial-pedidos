alter table reparto_v2.parada add column armado jsonb not null default '{}',add column remito_demo boolean not null default false,add column incidencia text, add column vuelta_ok boolean default false;
update reparto_v2.parada set remito_demo=true where demo is not null and viaje is not null;
create or replace function reparto_v2.ficha(k text) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,reparto_v2 as $$
declare b jsonb:=reparto_v2.ver(k); j jsonb; geo jsonb; p public.pedidos; r reparto_v2.parada; terminado boolean;
begin
select * into r from reparto_v2.parada where pedido=k;
if r.demo is not null then
 select jsonb_agg(t||jsonb_build_object('zona',case t->>'id' when 'b' then 'Freezer' when 'a' then 'Frío' when 'c' then 'Frío' when 'f' then 'Frío' when 'g' then 'Frío' else 'Secos' end,'pesar',(t->>'id') in ('c','f','g'),'hecho',r.remito_demo or coalesce((r.armado->(t->>'id')->>'ok')::boolean,false),'imagenes',coalesce(r.armado->(t->>'id')->'imagenes','[]'))) into j from jsonb_array_elements(r.demo->'items') t;
 terminado:=not exists(select from jsonb_array_elements(j) t where not (t->>'hecho')::boolean);
 geo:=case k when 'PRUEBA-01' then '[-31.6398,-60.6923]'::jsonb when 'PRUEBA-02' then '[-31.6494,-60.7090]'::jsonb when 'PRUEBA-03' then '[-31.606,-60.686]'::jsonb else '[-31.640,-60.719]'::jsonb end;
 b:=b||jsonb_build_object('etapa',case when terminado then 'listo' else 'preparando' end,'remito',r.remito_demo,'vigente',terminado and r.remito_demo);
else
 select * into p from public.pedidos where id=k;
 if p.direccion_id is not null then select jsonb_build_array(latitud,longitud) into geo from public.cliente_direcciones where id=p.direccion_id;
 else select jsonb_build_array(latitud,longitud) into geo from public.clientes where (id=p.cliente_id or (p.cliente_id is null and nombre_key=lower(trim(p.cliente)))) and eliminado_en is null and not coalesce(ubicacion_pendiente,false) and lower(trim(coalesce(direccion,'')))=lower(trim(coalesce(p.direccion,''))) limit 1; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id::text,'producto',i.producto,'cantidad',i.cantidad,'medida',coalesce(public.prep_medida(i,s.medida_real),'unidad'),'detalle',concat_ws(' ',case when i.fetear then 'Fetear' end,case when i.sin_cuero then 'Sin cuero' end),'peso',s.peso,'zona',case when i.producto ~* '(papa[s]? |congelad|pom claire|simplot)' then 'Freezer' when coalesce(m.frio,false) or coalesce(m.se_pesa,false) or i.fetear or public.prep_medida(i,s.medida_real)='kg' then 'Frío' else 'Secos' end,'pesar',coalesce(m.se_pesa,i.fetear or public.prep_medida(i,s.medida_real)='kg',false),'hecho',coalesce(s.separado,false),'imagenes',to_jsonb(array_remove(array_prepend(s.foto,coalesce(s.fotos_extra,'{}')),null)),'falta',s.falta,'sustituto',s.sustituto) order by i.orden,i.id),'[]') into j from public.pedido_items i left join public.prep_items s on s.item_id=i.id left join public.prep_productos m on m.nombre=i.producto where i.pedido_id=k;
 b:=b||jsonb_build_object('notas',p.notas);
end if;
return (b-'armado')||jsonb_build_object('tareas',j,'geo',geo);
end $$;
revoke all on function reparto_v2.ficha(text) from public,anon,authenticated;
CREATE OR REPLACE FUNCTION public.marcial_viajes(x jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'reparto_v2'
AS $function$
declare a text:=x->>'a'; v uuid:=(x->>'v')::uuid; k text:=x->>'k'; i text:=x->>'i'; op uuid:=(x->>'op')::uuid; u uuid:=auth.uid(); quien text:=public.auditoria_usuario(auth.uid()); hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; h reparto_v2.viaje; r reparto_v2.parada; p public.pedidos; b jsonb; z jsonb; n int:=0; pr boolean; q numeric; c text; l text; otro text; vpago text:=x->>'pago'; inc boolean; fin text; archivo text:=x->>'archivo'; plan boolean:=public.marcial_puede('mapa.guardar') and public.marcial_puede('reparto.enviar'); office boolean:=public.marcial_puede('pedido.remito');
begin
 if u is null or (marcial_roles.efectivos(u)->>'menu.reparto')::boolean is false or not coalesce(plan or office and public.marcial_puede('reparto.control_ver') or public.marcial_puede('reparto.ruta') and public.marcial_puede('reparto.mi_ruta') or public.marcial_puede('reparto.cargar'),false) then raise exception 'Sin acceso a viajes';end if;
 if a='estados' then return coalesce((select jsonb_object_agg(g.pedido,coalesce(g.resultado,w.estado)) from reparto_v2.viaje w join reparto_v2.parada g on g.viaje=w.id where not w.prueba and (w.estado not in ('Cancelado','Rendido') or g.resultado in ('Parcial','No entregado'))),'{}'); end if;
 if a='lista' then
 return jsonb_build_object('plan',plan,'oficina',office,'hoy',hoy,'viajes',coalesce((select jsonb_agg(to_jsonb(w)||jsonb_build_object('total',(select count(*) from reparto_v2.parada g where g.viaje=w.id),'terminadas',(select count(*) from reparto_v2.parada g where g.viaje=w.id and g.resultado is not null),'avisos',(select count(*) from reparto_v2.parada g where g.viaje=w.id and (g.incidencia is not null or g.resultado in ('Parcial','No entregado') or g.pago='Pendiente'))) order by w.creado desc) from reparto_v2.viaje w where w.estado not in ('Rendido','Cancelado') or w.prueba and w.estado='Rendido' or w.creado>now()-interval '48 hours'),'[]'),
 'libres',case when plan then coalesce((select jsonb_agg(reparto_v2.ficha(j.id)) from (select t.id from public.pedidos t join public.prep_cola f on f.pedido_id=t.id where t.estado='Pendiente' and t.eliminado_en is null and t.retiro is not true and f.etapa in ('por_preparar','preparando','listo') and t.fecha_entrega=coalesce((x->>'fecha')::date,hoy) and not exists(select from reparto_v2.parada g where g.pedido=t.id and g.viaje is not null) union all select g.pedido from reparto_v2.parada g where g.demo is not null and g.viaje is null) j),'[]') else '[]'::jsonb end);
 end if;
 if a='detalle' then return (select to_jsonb(w)||jsonb_build_object('paradas',coalesce((select jsonb_agg(reparto_v2.ficha(g.pedido) order by g.pos) from reparto_v2.parada g where g.viaje=w.id),'[]')) from reparto_v2.viaje w where w.id=v); end if;
 if op is null then raise exception 'Falta identificación de operación';end if;
 perform pg_advisory_xact_lock(hashtextextended(op::text,5));
 if exists(select from reparto_v2.evento e where e.id=op and e.actor=u and e.datos=x) then return (select jsonb_build_object('v',e.viaje) from reparto_v2.evento e where e.id=op);end if;
 if a='crear' then
 if not coalesce(plan,false) or coalesce(jsonb_array_length(x->'ids'),0) not between 1 and 100 or nullif(trim(x->>'nombre'),'') is null then raise exception 'Elegí nombre y pedidos de la ruta';end if;
 pr:=coalesce((x->>'prueba')::boolean,false);
 insert into reparto_v2.viaje(fecha,nombre,prueba) values(coalesce((x->>'fecha')::date,hoy),left(trim(x->>'nombre'),70),pr) returning * into h; v:=h.id;
 for otro in select jsonb_array_elements_text(x->'ids') loop
 n:=n+1;
 if pr then
 update reparto_v2.parada set viaje=v,pos=n where pedido=otro and demo is not null and viaje is null;
 if not found then raise exception 'Prueba ya asignada';end if;
 else
 perform 1 from public.pedidos t join public.prep_cola f on t.id=f.pedido_id where t.id=otro and t.fecha_entrega=h.fecha and f.etapa in ('por_preparar','preparando','listo') and t.retiro is not true and t.estado='Pendiente' and t.eliminado_en is null for update of t;
 if not found then raise exception 'Pedido no disponible en esa fecha';end if;
 insert into reparto_v2.parada(pedido,viaje,pos) values(otro,v,n);
 end if;end loop;
 else
 select * into h from reparto_v2.viaje where id=v for update;
 if not found or h.version is distinct from (x->>'version')::int then raise exception 'El viaje cambió. Actualizá antes de continuar.';end if;
 if h.estado='Cancelado' or (h.estado='Rendido' and a<>'reiniciar') then raise exception 'Viaje cerrado';end if;
 select * into r from reparto_v2.parada where pedido=k and viaje=v for update;
 if a not in ('salir','cancelar','rendir','reiniciar') and r.pedido is null then raise exception 'Pedido fuera de esta ruta';end if;
 if a in ('separar','pesada','incidencia','documentar','resolver') and h.estado='Preparando' then
 if r.lineas is not null then raise exception 'Reiniciá el control de este pedido antes de cambiarlo'; end if;
 if not h.prueba then perform 1 from public.pedidos where id=k and estado='Pendiente' and eliminado_en is null and retiro is not true for update;
 if not found then raise exception 'El pedido cambió';end if;end if;
 b:=reparto_v2.ficha(k);
 if a='documentar' then
 perform public.marcial_exigir('pedido.remito');
 if b->>'etapa' is distinct from 'listo' or r.incidencia is not null then raise exception 'Terminá de preparar o resolvé la incidencia';end if;
 if h.prueba then update reparto_v2.parada set remito_demo=true where pedido=k;
 else update public.pedidos set remito_hecho=true where id=k;end if;
 elsif a='incidencia' then
 perform public.marcial_exigir('reparto.faltante');if nullif(trim(x->>'nota'),'') is null then raise exception 'Indicá el problema';end if;
 update reparto_v2.parada set incidencia=left(x->>'nota',400) where pedido=k;
 elsif a='resolver' then
 perform public.marcial_exigir('pedido.remito');update reparto_v2.parada set incidencia=null where pedido=k;
 else
 perform public.marcial_exigir('reparto.armado');
 select value into z from jsonb_array_elements(b->'tareas') where value->>'id'=i;
 if z is null or b->>'etapa' not in ('por_preparar','preparando') or (z->>'hecho')::boolean then raise exception 'Tarea modificada. Actualizá.';end if;
 if not h.prueba and b->>'etapa'='por_preparar' then perform public.marcial_exigir('reparto.mover');perform public.prep_mover(k,'preparando',(select version from public.prep_cola where pedido_id=k),quien);end if;
 if a='pesada' then
 perform public.marcial_exigir('reparto.foto');
 if h.prueba then
 if archivo is not null and not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'Repetí la foto';end if;
 update reparto_v2.parada set armado=armado||jsonb_build_object(i,jsonb_build_object('imagenes',(z->'imagenes')||jsonb_build_array(coalesce(archivo,'simulada')))) where pedido=k;
 else
 if not exists(select from storage.objects where bucket_id='preparacion' and name=archivo and name like 'pedido-'||k||'/%') then raise exception 'Falta la foto de la balanza';end if;
 perform public.prep_foto(i::bigint,archivo,false,false,quien,'{}');
 end if;
 else
 perform public.marcial_exigir('reparto.separar');
 if (z->>'pesar')::boolean and jsonb_array_length(z->'imagenes')=0 then raise exception 'Falta foto de la balanza';end if;
 if (x->>'cantidad')::numeric is distinct from (z->>'cantidad')::numeric then raise exception 'La cantidad no coincide. Revisá el conteo o informá un faltante.';end if;
 if h.prueba then
 update reparto_v2.parada set armado=armado||jsonb_build_object(i,coalesce(armado->i,'{}')||'{"ok":true}'::jsonb) where pedido=k;
 else
 insert into public.prep_items(item_id,separado,quien) values(i::bigint,true,quien) on conflict(item_id) do update set separado=true,quien=excluded.quien,actualizado_en=now();
 if not exists(select from public.pedido_items it left join public.prep_items pi on it.id=pi.item_id where it.pedido_id=k and not coalesce(pi.separado,false)) then
 perform public.marcial_exigir('reparto.listo');perform public.prep_mover(k,'listo',(select version from public.prep_cola where pedido_id=k),quien);end if;
 end if;end if;end if;
 elsif a='recibir' and h.estado='Regreso' then
 perform public.marcial_exigir('pedido.remito');update reparto_v2.parada set vuelta_ok=true where pedido=k;
 elsif a='ordenar' and h.estado='Preparando' then
 if not coalesce(plan,false) or exists(select from reparto_v2.parada g where g.viaje=v and g.cargas<>'{}') or jsonb_array_length(x->'ids') is distinct from (select count(*)::int from reparto_v2.parada g where g.viaje=v) or exists(select from reparto_v2.parada g where g.viaje=v and not ((x->'ids') ? g.pedido)) then raise exception 'Revisá el recorrido antes de cargar';end if;
 update reparto_v2.parada g set pos=j.ord from jsonb_array_elements_text(x->'ids') with ordinality as j(id,ord) where g.viaje=v and g.pedido=j.id;
 elsif a in ('cancelar','reiniciar') then
 if not coalesce(plan,false) or (a='reiniciar' and not h.prueba) or (not h.prueba and (h.estado<>'Preparando' or exists(select from reparto_v2.parada g where g.viaje=v and g.cargas<>'{}'))) then raise exception 'Solo oficina puede liberar una ruta sin carga o reiniciar pruebas';end if;
 if h.prueba then update reparto_v2.parada set armado='{}',remito_demo=false,incidencia=null,vuelta_ok=false,viaje=null,pos=null,instruccion=null,importe=null,firma=null,lineas=null,controles='{}',cargas='{}',llegada=null,bajas='{}',foto=null,comprobante=null,pago=null,resultado=null,novedad=null,confirmado=false where viaje=v;
 else delete from reparto_v2.parada where viaje=v and demo is null;end if;
 update reparto_v2.viaje set estado='Cancelado' where id=v;
 elsif a='consigna' then
 perform public.marcial_exigir('pedido.remito');
 if h.estado not in ('Preparando','En la calle') or r.resultado is not null or coalesce(x->>'modo','') not in ('Cobrar','Cuenta corriente','WhatsApp verificado','Ya pagó') then raise exception 'Revisá la instrucción';end if;
 if x->>'modo'='Cobrar' and (coalesce((x->>'importe')::numeric,0)<=0 or (x->>'importe')::numeric>999999999 or (reparto_v2.ficha(k)->>'pagado')::boolean) then raise exception 'Importe inválido o pago ya confirmado';end if;
 update reparto_v2.parada set instruccion=x->>'modo',importe=case when x->>'modo'='Cobrar' then (x->>'importe')::numeric end where pedido=k;
 elsif a='revisar' and h.estado='Preparando' then
 perform public.marcial_exigir('reparto.control');
 if r.cargas<>'{}' and x->>'descargado' is distinct from 'si' then raise exception 'Primero quitá los bultos de la camioneta';end if;
 update reparto_v2.parada set controles='{}',cargas='{}',firma=null,lineas=null where pedido=k;
 elsif a in ('control','carga') and h.estado='Preparando' then
 perform public.marcial_exigir(case when a='control' then 'reparto.control' else 'reparto.cargar' end);
 if not h.prueba then perform 1 from public.pedidos where id=k for update; end if;
 b:=reparto_v2.ficha(k);
 if r.incidencia is not null or exists(select from reparto_v2.parada g where g.viaje=v and (g.incidencia is not null or (reparto_v2.ficha(g.pedido)->>'remito')::boolean is not true or reparto_v2.ficha(g.pedido)->>'etapa'<>'listo')) then raise exception 'Antes del control completá preparación y remitos de toda la ruta';end if; if not (b->>'vigente')::boolean then raise exception 'Revisá preparación y remito. Si cambió, reiniciá este control.';end if;
 select value into z from jsonb_array_elements(b->'items') where value->>'id'=i;
 if z is null or z is distinct from x->'item' then raise exception 'Producto modificado. Actualizá.';end if;
 if a='control' then
 if not h.prueba then perform public.prep_validar(k);perform public.prep_pesos_revisados(k);end if;
 update reparto_v2.parada set controles=controles||jsonb_build_object(i,true),lineas=b->'items',firma=case when not h.prueba then public.prep_firma(k) end where pedido=k;
 else
 if exists(select from reparto_v2.parada g where g.viaje=v and (g.lineas is null or exists(select from jsonb_array_elements(g.lineas) t where not (g.controles ? (t->>'id')) or (g.pos>r.pos and not (g.cargas ? (t->>'id')))))) then raise exception 'Terminá los controles y cargá desde la última parada';end if;
 update reparto_v2.parada set cargas=cargas||jsonb_build_object(i,true) where pedido=k;
 end if;
 elsif a='salir' and h.estado='Preparando' then
 perform public.marcial_exigir('reparto.cargar');
 for r in select * from reparto_v2.parada g where g.viaje=v loop
 if not h.prueba then perform 1 from public.pedidos where id=r.pedido for update;end if;
 b:=reparto_v2.ficha(r.pedido);
 if r.instruccion is null or r.lineas is null or jsonb_array_length(r.lineas)=0 or not (b->>'vigente')::boolean or exists(select from jsonb_array_elements(r.lineas) t where not (r.cargas ? (t->>'id')) or not (r.controles ? (t->>'id'))) then raise exception 'Falta control, carga o instrucción de cobro para %',b->>'cliente';end if;
 end loop;
 update reparto_v2.viaje set estado='En la calle',salida=now() where id=v;
 elsif a in ('llegue','baja','foto','comprobante','entrega','ausente') and h.estado='En la calle' then
 perform public.marcial_exigir('reparto.ruta');
 if r.resultado is not null or exists(select from reparto_v2.parada g where g.viaje=v and g.pos<r.pos and g.resultado is null) then raise exception 'Revisá la próxima parada';end if;
 if a='llegue' then perform public.marcial_exigir('reparto.llegar');
 update reparto_v2.parada set llegada=coalesce(llegada,now()) where pedido=k;
 elsif r.llegada is null then raise exception 'Primero marcá Llegué';
 else
 perform public.marcial_exigir('reparto.entregar');
 if a='baja' then
 select value into z from jsonb_array_elements(r.lineas) where value->>'id'=i;
 q:=(x->>'cantidad')::numeric;
 if z is null or q is null or q<0 or q>(z->>'cantidad')::numeric or (q<>(z->>'cantidad')::numeric and nullif(btrim(x->>'motivo'),'') is null) then raise exception 'Indicá cantidad recibida y motivo de la diferencia';end if;
 update reparto_v2.parada set bajas=bajas||jsonb_build_object(i,jsonb_build_object('n',q,'motivo',left(x->>'motivo',250))),foto=null where pedido=k;
 elsif a in ('foto','comprobante') then
 perform public.marcial_exigir('reparto.foto');
 if a='comprobante' then perform public.marcial_exigir('reparto.cobrar');end if;
 if not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'No se recibió la foto';end if;
 if a='foto' and exists(select from jsonb_array_elements(r.lineas) t where not (r.bajas ? (t->>'id'))) then raise exception 'Resolvé todos los productos antes de fotografiar';end if;
 update reparto_v2.parada set foto=case when a='foto' then archivo else foto end, comprobante=case when a='comprobante' then archivo else comprobante end where pedido=k;
 else
 if a='ausente' then
 if nullif(btrim(x->>'nota'),'') is null or exists(select from jsonb_each(r.bajas) t where (t.value->>'n')::numeric>0) then raise exception 'Indicá el motivo y revisá lo que bajaste';end if;
 fin:='No entregado';vpago:='Revisar';
 else
 if exists(select from jsonb_array_elements(r.lineas) t where not (r.bajas ? (t->>'id'))) then raise exception 'Faltan productos por resolver';end if;
 inc:=exists(select from jsonb_array_elements(r.lineas) t where (r.bajas->(t->>'id')->>'n')::numeric<>(t->>'cantidad')::numeric);
 if inc then fin:=case when exists(select from jsonb_each(r.bajas) t where (t.value->>'n')::numeric>0) then 'Parcial' else 'No entregado' end;vpago:='Revisar';
 else
 fin:='Entregado';
 if not h.prueba then select * into p from public.pedidos where id=k for update;end if;
 if r.instruccion='Cobrar' and not coalesce(p.pago_confirmado,false) then
 perform public.marcial_exigir('reparto.cobrar');
 if coalesce(vpago,'') not in ('Efectivo','WhatsApp por verificar','Foto por verificar','Pendiente') or (vpago='Foto por verificar' and r.comprobante is null) or (vpago='Pendiente' and nullif(trim(x->>'nota'),'') is null) then raise exception 'Completá el cobro o indicá el motivo';end if;
 else if vpago is distinct from 'Sin cobro' then raise exception 'Pago actualizado. Revisá antes de cobrar.';end if; end if;
 end if; end if;
 update reparto_v2.parada set resultado=fin,pago=vpago,novedad=left(x->>'nota',400) where pedido=k;
 if fin='Entregado' and not h.prueba then
 if public.prep_firma(k) is distinct from r.firma or not coalesce(p.remito_hecho,false) then raise exception 'Pedido modificado. Consultá a oficina.';end if;
 perform public.prep_confirmar(k,r.firma,quien,'control',true);
 perform public.prep_cargar(k,r.firma,quien);
 end if;
 if not exists(select from reparto_v2.parada g where g.viaje=v and g.resultado is null) then update reparto_v2.viaje set estado='Regreso' where id=v;end if;
 end if;end if;
 elsif a='verificar' and r.pago in ('WhatsApp por verificar','Foto por verificar') then
 perform public.marcial_exigir('pedido.remito');
 update reparto_v2.parada set confirmado=true where pedido=k;
 elsif a='rendir' and h.estado='Regreso' then
 perform public.marcial_exigir('pedido.remito');
 if exists(select from reparto_v2.parada g where g.viaje=v and not g.vuelta_ok and (g.resultado<>'Entregado' or g.pago='Pendiente' or nullif(trim(g.novedad),'') is not null)) then raise exception 'Falta revisar novedades del regreso';end if; if (x->>'efectivo')::numeric is distinct from (select coalesce(sum(g.importe),0) from reparto_v2.parada g where g.viaje=v and g.pago='Efectivo') then raise exception 'El efectivo no coincide. Revisá antes de recibir.';end if;
 if exists(select from reparto_v2.parada g where g.viaje=v and g.pago in ('WhatsApp por verificar','Foto por verificar') and not g.confirmado) then raise exception 'Quedan transferencias por verificar';end if;
 update reparto_v2.viaje set estado='Rendido',cierre=now() where id=v;
 else raise exception 'Acción fuera de etapa';end if;
 update reparto_v2.viaje set version=version+1 where id=v;
 end if;
 insert into reparto_v2.evento(id,viaje,actor,accion,datos) values(op,v,u,a,x);
 return jsonb_build_object('v',v);
end$function$
;
notify pgrst,'reload schema';