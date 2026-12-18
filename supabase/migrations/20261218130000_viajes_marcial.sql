create schema reparto_v2;
revoke all on schema reparto_v2 from public,anon,authenticated;
create table reparto_v2.viaje(
 id uuid primary key default gen_random_uuid(), fecha date not null, nombre text not null,
 prueba boolean not null, version int not null default 1,
 estado text not null default 'Preparando', creado timestamptz default now(), salida timestamptz, cierre timestamptz);
create table reparto_v2.parada(
 pedido text primary key, viaje uuid references reparto_v2.viaje, pos int,
 demo jsonb, instruccion text, importe numeric(14,2), firma text, lineas jsonb,
 controles jsonb not null default '{}', cargas jsonb not null default '{}', llegada timestamptz,
 bajas jsonb not null default '{}', foto text, comprobante text, pago text, resultado text,
 novedad text, confirmado boolean default false, unique(viaje,pos) deferrable initially deferred);
create table reparto_v2.evento(id uuid primary key, viaje uuid, actor uuid, fecha timestamptz default now(), accion text, datos jsonb);
revoke all on all tables in schema reparto_v2 from public,anon,authenticated;

insert into reparto_v2.parada(pedido,demo) values
('PRUEBA-01','{"cliente":"PRUEBA 01 · Hamburguesería","direccion":"Bv. Gálvez 1150, Santa Fe","turno":"manana","items":[{"id":"a","producto":"Cheddar 140 fetas","cantidad":3,"medida":"paquetes"},{"id":"b","producto":"Papas Swift 2 kg","cantidad":2,"medida":"cajas"}]}'),
('PRUEBA-02','{"cliente":"PRUEBA 02 · Pizzería","direccion":"San Martín 2200, Santa Fe","turno":"manana","items":[{"id":"c","producto":"Mozzarella · 5,240 kg","cantidad":1,"medida":"barra"},{"id":"d","producto":"Tomate perita 3 kg","cantidad":6,"medida":"latas"}]}'),
('PRUEBA-03','{"cliente":"PRUEBA 03 · Rotisería","direccion":"Av. Aristóbulo del Valle 5800, Santa Fe","turno":"manana","items":[{"id":"e","producto":"Pan XL Kalis · 30 un.","cantidad":4,"medida":"cajas"},{"id":"f","producto":"Jamón cocido · 4,125 kg","cantidad":1,"medida":"pieza"}]}'),
('PRUEBA-04','{"cliente":"PRUEBA 04 · Bar","direccion":"Av. Freyre 2900, Santa Fe","turno":"tarde","items":[{"id":"g","producto":"Panceta feteada","cantidad":2,"medida":"paquetes"},{"id":"h","producto":"Mayonesa 3 kg","cantidad":1,"medida":"pomo"}]}');

create function reparto_v2.ver(k text) returns jsonb language plpgsql stable security definer set search_path=pg_catalog,public,reparto_v2 as $$
declare r reparto_v2.parada; p public.pedidos; t text; d date; et text; z jsonb; ord int;
begin
select * into r from reparto_v2.parada where pedido=k;
if r.demo is not null then
 return (to_jsonb(r)-'demo')||r.demo||jsonb_build_object('prueba',true,'etapa','listo','remito',true,'pagado',false,'items',coalesce(r.lineas,r.demo->'items'),'vigente',true);
end if;
select * into p from public.pedidos where id=k;
select etapa into et from public.prep_cola where pedido_id=k;
select array_position(paradas,coalesce(p.direccion_id,p.cliente_id)) into ord from public.rutas_turno where fecha=p.fecha_entrega and turno=coalesce(p.turno,'');
return coalesce(to_jsonb(r)-'demo','{}'::jsonb)||jsonb_build_object('pedido',k,'cliente',p.cliente,'direccion',p.direccion,'turno',p.turno,'fecha',p.fecha_entrega,'prueba',false,'mapa',ord,'etapa',et,'remito',p.remito_hecho,'pagado',p.pago_confirmado,'items',coalesce(r.lineas,public.ruta_productos_bajar(k)),'vigente',coalesce(p.estado='Pendiente' and p.eliminado_en is null and p.retiro is not true and et='listo' and p.remito_hecho and (r.firma is null or r.firma=public.prep_firma(k)),false));
end$$;
create function reparto_v2.proteger() returns trigger language plpgsql security definer set search_path=pg_catalog as $$
begin
 if exists(select from reparto_v2.parada r where r.pedido=old.id and r.viaje is not null and r.resultado is null)
 then raise exception 'El pedido está asignado a una ruta. Finalizá la entrega desde Viajes.';end if;
 return new;
end$$;
create trigger viaje_evitar_salida_anticipada before update of estado on public.pedidos for each row when (new.estado='Despachado' and old.estado is distinct from new.estado) execute function reparto_v2.proteger();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('marcial-viajes','marcial-viajes',false,5242880,array['image/jpeg']);
create policy viajes_subir on storage.objects for insert to authenticated with check(bucket_id='marcial-viajes' and (storage.foldername(name))[1]=auth.uid()::text and public.marcial_puede('reparto.foto') and public.marcial_puede('reparto.entregar'));
create policy viajes_leer on storage.objects for select to authenticated using(bucket_id='marcial-viajes' and (public.marcial_puede('reparto.ver_foto') and (public.marcial_puede('pedido.remito') or (storage.foldername(name))[1]=auth.uid()::text)));
create function public.marcial_viajes(x jsonb) returns jsonb language plpgsql security definer set search_path=pg_catalog,public,reparto_v2 as $$
declare a text:=x->>'a'; v uuid:=(x->>'v')::uuid; k text:=x->>'k'; i text:=x->>'i'; op uuid:=(x->>'op')::uuid; u uuid:=auth.uid(); quien text:=public.auditoria_usuario(auth.uid()); hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; h reparto_v2.viaje; r reparto_v2.parada; p public.pedidos; b jsonb; z jsonb; n int:=0; pr boolean; q numeric; c text; l text; otro text; vpago text:=x->>'pago'; inc boolean; fin text; archivo text:=x->>'archivo'; plan boolean:=public.marcial_puede('mapa.guardar') and public.marcial_puede('reparto.enviar'); office boolean:=public.marcial_puede('pedido.remito');
begin
 if u is null or (marcial_roles.efectivos(u)->>'menu.reparto')::boolean is false or not coalesce(plan or office and public.marcial_puede('reparto.control_ver') or public.marcial_puede('reparto.ruta') and public.marcial_puede('reparto.mi_ruta') or public.marcial_puede('reparto.cargar'),false) then raise exception 'Sin acceso a viajes';end if;
 if a='estados' then return coalesce((select jsonb_object_agg(g.pedido,coalesce(g.resultado,w.estado)) from reparto_v2.viaje w join reparto_v2.parada g on g.viaje=w.id where not w.prueba and (w.estado not in ('Cancelado','Rendido') or g.resultado in ('Parcial','No entregado'))),'{}'); end if;
 if a='lista' then
 return jsonb_build_object('plan',plan,'oficina',office,'hoy',hoy,'viajes',coalesce((select jsonb_agg(to_jsonb(w) order by w.creado desc) from reparto_v2.viaje w where w.estado not in ('Rendido','Cancelado') or w.prueba and w.estado='Rendido' or w.creado>now()-interval '48 hours'),'[]'),
 'libres',case when plan then coalesce((select jsonb_agg(reparto_v2.ver(j.id)) from (select t.id from public.pedidos t join public.prep_cola f on f.pedido_id=t.id where t.estado='Pendiente' and t.eliminado_en is null and t.retiro is not true and f.etapa in ('por_preparar','preparando','listo') and t.fecha_entrega=coalesce((x->>'fecha')::date,hoy) and not exists(select from reparto_v2.parada g where g.pedido=t.id and g.viaje is not null) union all select g.pedido from reparto_v2.parada g where g.demo is not null and g.viaje is null) j),'[]') else '[]'::jsonb end);
 end if;
 if a='detalle' then return (select to_jsonb(w)||jsonb_build_object('paradas',coalesce((select jsonb_agg(reparto_v2.ver(g.pedido) order by g.pos) from reparto_v2.parada g where g.viaje=w.id),'[]')) from reparto_v2.viaje w where w.id=v); end if;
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
 if a in ('cancelar','reiniciar') then
 if not coalesce(plan,false) or (a='reiniciar' and not h.prueba) or (not h.prueba and (h.estado<>'Preparando' or exists(select from reparto_v2.parada g where g.viaje=v and g.cargas<>'{}'))) then raise exception 'Solo oficina puede liberar una ruta sin carga o reiniciar pruebas';end if;
 if h.prueba then update reparto_v2.parada set viaje=null,pos=null,instruccion=null,importe=null,firma=null,lineas=null,controles='{}',cargas='{}',llegada=null,bajas='{}',foto=null,comprobante=null,pago=null,resultado=null,novedad=null,confirmado=false where viaje=v;
 else delete from reparto_v2.parada where viaje=v and demo is null;end if;
 update reparto_v2.viaje set estado='Cancelado' where id=v;
 elsif a='consigna' then
 perform public.marcial_exigir('pedido.remito');
 if h.estado not in ('Preparando','En la calle') or r.resultado is not null or coalesce(x->>'modo','') not in ('Cobrar','Cuenta corriente','WhatsApp verificado','Ya pagó') then raise exception 'Revisá la instrucción';end if;
 if x->>'modo'='Cobrar' and (coalesce((x->>'importe')::numeric,0)<=0 or (x->>'importe')::numeric>999999999 or (reparto_v2.ver(k)->>'pagado')::boolean) then raise exception 'Importe inválido o pago ya confirmado';end if;
 update reparto_v2.parada set instruccion=x->>'modo',importe=case when x->>'modo'='Cobrar' then (x->>'importe')::numeric end where pedido=k;
 elsif a='revisar' and h.estado='Preparando' then
 perform public.marcial_exigir('reparto.control');
 if r.cargas<>'{}' and x->>'descargado' is distinct from 'si' then raise exception 'Primero quitá los bultos de la camioneta';end if;
 update reparto_v2.parada set controles='{}',cargas='{}',firma=null,lineas=null where pedido=k;
 elsif a in ('control','carga') and h.estado='Preparando' then
 perform public.marcial_exigir(case when a='control' then 'reparto.control' else 'reparto.cargar' end);
 if not h.prueba then perform 1 from public.pedidos where id=k for update; end if;
 b:=reparto_v2.ver(k);
 if not (b->>'vigente')::boolean then raise exception 'Revisá preparación y remito. Si cambió, reiniciá este control.';end if;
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
 b:=reparto_v2.ver(r.pedido);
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
 if (x->>'efectivo')::numeric is distinct from (select coalesce(sum(g.importe),0) from reparto_v2.parada g where g.viaje=v and g.pago='Efectivo') then raise exception 'El efectivo no coincide. Revisá antes de recibir.';end if;
 if exists(select from reparto_v2.parada g where g.viaje=v and g.pago in ('WhatsApp por verificar','Foto por verificar') and not g.confirmado) then raise exception 'Quedan transferencias por verificar';end if;
 update reparto_v2.viaje set estado='Rendido',cierre=now() where id=v;
 else raise exception 'Acción fuera de etapa';end if;
 update reparto_v2.viaje set version=version+1 where id=v;
 end if;
 insert into reparto_v2.evento(id,viaje,actor,accion,datos) values(op,v,u,a,x);
 return jsonb_build_object('v',v);
end$$;
revoke all on function public.marcial_viajes(jsonb) from public,anon;
grant execute on function public.marcial_viajes(jsonb) to authenticated;
notify pgrst,'reload schema';