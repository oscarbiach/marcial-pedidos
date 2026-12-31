-- Ventas y retiros en la puerta: qué se llevó, cuánto es, qué se cobró y quién debe.
-- Va sobre la base con Feteo y Compras ya publicados. Se deshace con docs/retiros-deshacer.sql.
-- Agrega un disparador sobre pedidos, solo para los de retiro: si uno ya anotado vuelve a pendiente, se cancela o va a la papelera, su cobro deja de contar.
-- Los pedidos de reparto no pasan por él.
-- Todo se lee y se escribe por funciones: las tablas quedan cerradas. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde
do $$ begin if to_regprocedure('public.op_hoy()') is null then raise exception 'Primero va el archivo de Feteo'; end if; end $$;

-- ── Permisos ──────────────────────────────────────────────────────
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.retiros','Ventas y retiros',null,'Registrar qué se llevó el cliente y cómo pagó',false),
 ('retiros.anular','Anular ventas y cobros','puestos.administrar','Vuelve atrás una venta, un retiro o un cobro mal cargado',true)
on conflict (clave) do nothing;
update marcial_roles.puesto set reglas=jsonb_build_object('menu.retiros',nombre in ('Administrador','Soporte'))||reglas where not reglas ? 'menu.retiros';
update marcial_roles.control set version=version+1 where id;

-- ── Tablas ────────────────────────────────────────────────────────
-- importe: lo que vale la venta. Vacío = falta un peso o un precio. dia: a qué día va la plata.
-- detalle: con qué precio se calculó cada producto. cambios: cómo estaba el pedido, para poder volver atrás.
create table if not exists public.ventas_retiro(
 id uuid primary key, pedido_id text not null references public.pedidos(id) on delete cascade, sin_pedido boolean not null, cliente text not null,
 dia date not null default public.op_hoy(), importe numeric(14,2) check(importe>=0), cobrado numeric(14,2) not null default 0 check(cobrado>=0), pagado_antes boolean not null default false,
 calculado numeric(14,2), detalle jsonb not null default '[]', cambios jsonb not null default '{}', fotos text[] not null default '{}', nota text,
 solicitud jsonb not null, usuario uuid not null, autor text not null, creado_en timestamptz not null default now(),
 anulado_en timestamptz, anulado_por text, motivo text, check(cobrado<=coalesce(importe,0)));
create unique index if not exists ventas_retiro_pedido on public.ventas_retiro(pedido_id) where anulado_en is null;
create index if not exists ventas_retiro_dia on public.ventas_retiro(dia);
create index if not exists ventas_retiro_deben on public.ventas_retiro(dia) where anulado_en is null and not pagado_antes and (importe is null or cobrado<importe);
-- Cada fila es plata que entró. Una venta puede cobrarse en partes y en días distintos.
create table if not exists public.ventas_retiro_cobros(
 id uuid primary key, retiro_id uuid not null references public.ventas_retiro(id) on delete cascade, dia date not null default public.op_hoy(),
 efectivo numeric(14,2) not null default 0 check(efectivo>=0), transferencia numeric(14,2) not null default 0 check(transferencia>=0),
 solicitud jsonb not null, usuario uuid not null, autor text not null, creado_en timestamptz not null default now(),
 anulado_en timestamptz, anulado_por text, motivo text, check(efectivo+transferencia>0));
create index if not exists ventas_retiro_cobros_retiro on public.ventas_retiro_cobros(retiro_id);
create index if not exists ventas_retiro_cobros_dia on public.ventas_retiro_cobros(dia) where anulado_en is null;
alter table public.ventas_retiro enable row level security;
alter table public.ventas_retiro_cobros enable row level security;
revoke all on public.ventas_retiro,public.ventas_retiro_cobros from public,anon,authenticated;

-- ── Precios ───────────────────────────────────────────────────────
-- Precio de lista por producto. La lista llega sola desde la planilla; se vincula por el código de stock y, si no, por el nombre.
-- «por» dice a qué corresponde el precio; el stock por kilo o por caja manda sobre la medida escrita en la planilla.
create or replace function public.retiro_precio_lista() returns table(producto text,precio numeric,por text,kilo boolean)
language sql stable security definer set search_path='' as $$
 with lista as materialized(
  select x->>'codigo' codigo,public.gestion_key(x->>'descripcion') clave,(x->>'venta')::numeric venta,x->>'medida' medida
  from marcial_roles.lista_control c cross join lateral jsonb_array_elements(coalesce(c.catalogo,'[]')) x where c.id),
 prod as (select p.id,p.nombre,public.gestion_key(p.nombre) clave,s.codigo,s.unidad stock from public.productos p
  left join public.stock_vinculos v on v.producto_id=p.id left join public.stock_productos s on s.id=v.stock_producto_id
  where p.eliminado_en is null and p.activo),
 pares as (select p.id,p.nombre,p.stock,l.venta,l.medida,(l.codigo=p.codigo) is true por_codigo,l.clave=p.clave por_nombre
  from prod p join lista l on l.codigo=p.codigo or l.clave=p.clave),
 mejores as (select *,rank() over(partition by id order by por_codigo desc,por_nombre desc) r from pares)
 -- Si hay dos precios distintos para lo mismo, no se elige ninguno.
 select nombre,round(max(venta)),case when max(medida)='kg' and coalesce(max(stock),'kg')='kg' then 'kg' when max(stock)='caja' or max(medida)='caja' then 'caja' else 'unidad' end,max(medida)='kg'
 from mejores where r=1 group by id,nombre having count(distinct (venta,medida))=1 $$;

-- Si la lista no cambió, contesta solo eso.
create or replace function public.retiro_precios(p_revision text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare r text; l jsonb;
begin
 perform public.marcial_exigir('menu.retiros');
 select coalesce(jsonb_object_agg(producto,jsonb_build_array(precio,por,kilo)),'{}') into l from public.retiro_precio_lista();
 r:=md5(l::text);
 if r=p_revision then return jsonb_build_object('igual',true,'revision',r); end if;
 return jsonb_build_object('revision',r,'precios',l,'al',(select recibido from marcial_roles.lista_control where id));
end $$;

-- Lo que hace falta para atender a un cliente: sus acuerdos (nunca costos) y los pesos ya cargados en «Fotos y pesos».
create or replace function public.retiro_ficha(p_cliente text,p_pedido text default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare c uuid; b jsonb:='{}'; w jsonb:='{}';
begin
 perform public.marcial_exigir('menu.retiros');
 select id into c from public.clientes where nombre_key=lower(btrim(p_cliente)) and eliminado_en is null;
 if c is not null then
  select coalesce(jsonb_object_agg(nombre,jsonb_build_object('pct',porcentaje,'precio',fijo,'caja',por_caja)),'{}') into b from (
   select distinct on(p.id) p.nombre,b.porcentaje,b.por_caja,case when b.modo='precio' and b.lista_origen is null then b.objetivo end fijo
   from public.bonif_acuerdos_de(c,(select f.gid from public.bonif_fichas_sheet f join public.bonif_fichas_actual a using(edicion) where f.cliente_id=c)) b
   left join marcial_roles.lista_vinculos l on l.destino=b.destino and l.clave=b.clave
   join public.productos p on p.eliminado_en is null
   left join public.stock_vinculos v on v.producto_id=p.id left join public.stock_productos s on s.id=v.stock_producto_id
   where (l.codigo=s.codigo) is true or public.gestion_key(p.nombre) in (b.clave,public.gestion_key(l.descripcion))
   order by p.id,((l.codigo=s.codigo) is true) desc,b.modificado_en desc) q where porcentaje<>0 or fijo is not null;
 end if;
 if p_pedido is not null then
  select coalesce(jsonb_object_agg(i.id,x.peso),'{}') into w from public.pedido_items i join public.prep_items x on x.item_id=i.id where i.pedido_id=p_pedido and x.peso>0;
 end if;
 return jsonb_build_object('bonif',b,'pesos',w);
end $$;

-- ── Ventas y retiros ──────────────────────────────────────────────
create or replace function public.retiro_json(v public.ventas_retiro) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',v.id,'pedido_id',v.pedido_id,'sin_pedido',v.sin_pedido,'cliente',v.cliente,'dia',v.dia,'importe',v.importe,'cobrado',v.cobrado,'pagado_antes',v.pagado_antes,'calculado',v.calculado,
  'detalle',v.detalle,'fotos',v.fotos,'nota',v.nota,'autor',v.autor,'creado_en',v.creado_en,'anulado_en',v.anulado_en,'anulado_por',v.anulado_por,'motivo',v.motivo,
  'pago_pedido',(select p.pago_confirmado from public.pedidos p where p.id=v.pedido_id),
  'cobros',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'dia',c.dia,'efectivo',c.efectivo,'transferencia',c.transferencia,'autor',c.autor,'creado_en',c.creado_en) order by c.creado_en)
   from public.ventas_retiro_cobros c where c.retiro_id=v.id and c.anulado_en is null),'[]')) $$;

-- El pedido dice «pagado» solo cuando está todo cobrado. Con dos medios distintos no se anota ninguno.
create or replace function public.retiro_marcar_pago(v public.ventas_retiro) returns void language plpgsql set search_path='' as $$
declare pago boolean:=v.importe is not null and v.cobrado>=v.importe; m text;
begin
 select case when sum(transferencia)=0 then 'efectivo' when sum(efectivo)=0 then 'transferencia' end into m from public.ventas_retiro_cobros where retiro_id=v.id and anulado_en is null;
 if not pago then m:=null; end if;
 update public.pedidos set pago_confirmado=pago,pago_medio=m where id=v.pedido_id and (pago_confirmado,pago_medio) is distinct from (pago,m);
end $$;

-- p: {id,pedido|null,cliente,pagado_antes,importe|null,efectivo,transferencia,calculado,nota,fotos,repetir,items:[{id,pedido,producto,cantidad,medida,peso,precio,por,bonif,importe}]}
create or replace function public.retiro_registrar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.ventas_retiro; o public.pedidos; t jsonb; i public.pedido_items; k uuid:=(p->>'id')::uuid; pid text:=nullif(p->>'pedido',''); nuevo boolean; ya boolean:=false; d date:=public.op_hoy();
 cli text:=public.op_texto(p->>'cliente',200); antes_pago boolean:=coalesce((p->>'pagado_antes')::boolean,false); imp numeric:=round((p->>'importe')::numeric,2);
 ef numeric:=round(coalesce((p->>'efectivo')::numeric,0),2); tr numeric:=round(coalesce((p->>'transferencia')::numeric,0),2); q numeric; n integer:=0; autor_ text:=public.auditoria_usuario(auth.uid()); lleva boolean:=false; idn bigint;
 fs text[]:=public.op_fotos(p->'fotos','retiro'); nota_ text:=public.op_texto(p->>'nota',400); nuevos jsonb:='[]'; previo jsonb:='{}'; det jsonb:='[]'; vistos bigint[]:='{}'; firma text; igual record;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.retiros');
 if k is null then raise exception 'Falta el identificador'; end if;
 perform pg_advisory_xact_lock(hashtextextended('retiro:'||k,0));
 select * into v from public.ventas_retiro where id=k;
 if found then
  if v.solicitud-'repetir' is distinct from p-'repetir' then raise exception 'Esta venta ya se guardó con otros datos. Actualizá la lista.'; end if;
  return public.retiro_json(v);
 end if;
 if ef<0 or tr<0 or imp<0 or imp>999999999 then raise exception 'Revisá los importes'; end if;
 if antes_pago then
  if ef+tr>0 then raise exception 'Ese pedido ya estaba pagado'; end if; imp:=0;
 elsif imp is null then
  if ef+tr>0 then raise exception 'Falta el total de la venta'; end if;
 elsif imp=0 then raise exception 'Ingresá el total de la venta';
 elsif ef+tr>imp then raise exception 'Lo cobrado no puede ser más que el total';
 end if;
 if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 100 then raise exception 'Cargá al menos un producto'; end if;
 nuevo:=pid is null;
 if nuevo then
  if cli is null then raise exception 'Escribí el cliente'; end if;
  if antes_pago then raise exception 'Elegí cómo pagó'; end if;
  -- Dos personas que anotan la misma venta: se pregunta antes de guardar la segunda.
  perform pg_advisory_xact_lock(hashtextextended('retiro-cliente:'||lower(cli),0));
  if not coalesce((p->>'repetir')::boolean,false) then
   select string_agg(x,'|' order by x) into firma from (select concat_ws('·',e->>'producto',round((e->>'cantidad')::numeric,3),e->>'medida') x from jsonb_array_elements(p->'items') e where (e->>'cantidad')::numeric>0) z;
   select x.autor,x.creado_en into igual from public.ventas_retiro x where x.dia=d and x.sin_pedido and x.anulado_en is null and lower(x.cliente)=lower(cli) and x.creado_en>now()-interval '3 hours'
    and firma=(select string_agg(y,'|' order by y) from (select concat_ws('·',e->>'producto',round((e->>'cantidad')::numeric,3),e->>'medida') y from jsonb_array_elements(x.detalle) e) z) order by x.creado_en desc limit 1;
   if found then raise exception '% ya anotó lo mismo para % a las %.',igual.autor,cli,to_char(igual.creado_en at time zone 'America/Argentina/Buenos_Aires','HH24:MI') using errcode='MR001'; end if;
  end if;
  pid:='ret-'||k;
  insert into public.pedidos(id,fecha,quien,cliente,cliente_id,fecha_entrega,fecha_despacho,notas,estado,retiro,pago_confirmado)
   values(pid,d,autor_,cli,(select id from public.clientes where nombre_key=lower(cli) and eliminado_en is null),d,d,nota_,'Despachado',true,false);
 else
  select * into o from public.pedidos where id=pid for update;
  if not found or not o.retiro or o.eliminado_en is not null then raise exception 'El retiro ya no está disponible'; end if;
  if exists(select from public.ventas_retiro where pedido_id=pid and anulado_en is null) then raise exception 'Ese retiro ya está anotado'; end if;
  if o.estado not in ('Pendiente','Despachado') then raise exception 'Ese pedido está cancelado'; end if;
  -- Despachado desde Pedidos sin anotar el cobro: se completa acá y va al día en que salió.
  ya:=o.estado='Despachado'; if ya then d:=coalesce(o.fecha_despacho,d); end if;
  if antes_pago and not o.pago_confirmado then raise exception 'Ese pedido no figura como pagado. Elegí cómo pagó.'; end if;
  if not antes_pago and not ya and o.pago_confirmado then raise exception 'Ese pedido ya figura como pagado'; end if;
  cli:=o.cliente; select coalesce(max(orden),-1)+1 into n from public.pedido_items where pedido_id=pid;
 end if;
 for t in select value from jsonb_array_elements(p->'items') loop
  q:=round((t->>'cantidad')::numeric,3);
  if q is null or q<0 or q>100000 then raise exception 'Revisá la cantidad de %',coalesce(t->>'producto',''); end if;
  if not nuevo and t->>'id' is not null then
   select * into i from public.pedido_items where id=(t->>'id')::bigint and pedido_id=pid for update;
   if i.id is null or i.id=any(vistos) or i.producto is distinct from t->>'producto' or i.cantidad is distinct from (t->>'pedido')::numeric then raise exception 'El pedido cambió. Volvé a cargarlo.' using errcode='40001'; end if;
   vistos:=vistos||i.id;
   -- Se recuerda cómo estaba el renglón por si se anula. Si se llevó más, el renglón pasa a esa cantidad.
   if q is distinct from coalesce(i.cantidad_entregada,i.cantidad) then
    previo:=previo||jsonb_build_object(i.id::text,jsonb_build_object('c',i.cantidad,'e',i.cantidad_entregada,'m',i.motivo_faltante,'d',i.detalle_faltante));
    update public.pedido_items set cantidad=greatest(q,i.cantidad),cantidad_entregada=case when q<i.cantidad then q end,motivo_faltante=case when q<i.cantidad then 'otro' end,
     detalle_faltante=case when q<i.cantidad then 'Se llevó menos en el retiro' end where id=i.id;
   end if;
  else
   if q<=0 then raise exception 'Revisá la cantidad de %',coalesce(t->>'producto',''); end if;
   if coalesce(t->>'medida','') not in ('caja','unidad','kg','tira') then raise exception 'Elegí la medida de %',coalesce(t->>'producto',''); end if;
   insert into public.pedido_items(pedido_id,producto,producto_id,cantidad,en_unidades,medida,orden)
    select pid,nombre,id,q,t->>'medida'='unidad',t->>'medida',n from public.productos where nombre=t->>'producto' and eliminado_en is null returning id into idn;
   if idn is null then raise exception 'Elegí de la lista el producto %',coalesce(t->>'producto',''); end if;
   if not nuevo then nuevos:=nuevos||to_jsonb(idn); end if;
   idn:=null;n:=n+1;
  end if;
  lleva:=lleva or q>0;
  -- Con qué precio se calculó, para poder revisarlo o completarlo después.
  if q>0 then det:=det||jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('producto',t->>'producto','cantidad',q,'medida',left(t->>'medida',10),'peso',round((t->>'peso')::numeric,3),
   'precio',round((t->>'precio')::numeric,2),'por',left(t->>'por',10),'bonif',round((t->>'bonif')::numeric,6),'importe',round((t->>'importe')::numeric,2)))); end if;
 end loop;
 if not lleva then raise exception 'No hay productos entregados'; end if;
 if not nuevo and (select count(*) from public.pedido_items where pedido_id=pid)<>cardinality(vistos)+jsonb_array_length(nuevos) then raise exception 'El pedido cambió. Volvé a cargarlo.' using errcode='40001'; end if;
 if not nuevo and not ya then update public.pedidos set estado='Despachado',fecha_despacho=d where id=pid; end if;
 insert into public.ventas_retiro(id,pedido_id,sin_pedido,cliente,dia,importe,cobrado,pagado_antes,calculado,detalle,cambios,fotos,nota,solicitud,usuario,autor)
  values(k,pid,nuevo,cli,d,imp,ef+tr,antes_pago,round((p->>'calculado')::numeric,2),det,jsonb_build_object('nuevos',nuevos,'antes',previo,'ya',ya,'pago',coalesce(o.pago_confirmado,false),'medio',o.pago_medio),fs,nota_,p,auth.uid(),autor_) returning * into v;
 if ef+tr>0 then insert into public.ventas_retiro_cobros(id,retiro_id,dia,efectivo,transferencia,solicitud,usuario,autor) values(k,k,d,ef,tr,p,auth.uid(),autor_); end if;
 if not antes_pago then perform public.retiro_marcar_pago(v); end if;
 return public.retiro_json(v);
end $$;

-- Cobrar lo que se debe, entero o en partes, y completar el importe si faltaba un peso.
-- p: {id,retiro,efectivo,transferencia,importe|null,detalle:[{n,peso,importe}]}. Sin plata, solo completa el importe.
create or replace function public.retiro_cobrar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.ventas_retiro; c public.ventas_retiro_cobros; k uuid:=(p->>'id')::uuid; ef numeric:=round(coalesce((p->>'efectivo')::numeric,0),2); tr numeric:=round(coalesce((p->>'transferencia')::numeric,0),2);
 imp numeric:=round((p->>'importe')::numeric,2); x jsonb; det jsonb; autor_ text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.retiros');
 if k is null then raise exception 'Falta el identificador'; end if;
 select * into v from public.ventas_retiro where id=(p->>'retiro')::uuid for update;
 if not found then raise exception 'No se encontró la venta'; end if;
 select * into c from public.ventas_retiro_cobros where id=k;
 if found then
  if c.solicitud is distinct from p then raise exception 'Ese cobro ya se guardó con otros datos. Actualizá la lista.'; end if;
  return public.retiro_json(v);
 end if;
 if v.anulado_en is not null then raise exception 'Esa venta está anulada'; end if;
 if v.pagado_antes then raise exception 'Ese pedido ya estaba pagado'; end if;
 if ef<0 or tr<0 or imp<=0 or imp>999999999 then raise exception 'Revisá los importes'; end if;
 if v.importe is null then
  if imp is null then raise exception 'Falta el total de la venta'; end if;
  det:=v.detalle;
  for x in select value from jsonb_array_elements(coalesce(p->'detalle','[]')) loop
   if det->((x->>'n')::integer) is null then raise exception 'Revisá los productos'; end if;
   det:=jsonb_set(det,array[x->>'n'],(det->((x->>'n')::integer))||jsonb_strip_nulls(jsonb_build_object('peso',round((x->>'peso')::numeric,3),'importe',round((x->>'importe')::numeric,2))));
  end loop;
  update public.ventas_retiro set importe=imp,detalle=det where id=v.id returning * into v;
 elsif imp is not null and imp<>v.importe then raise exception 'Otro compañero ya completó el importe. Actualizá la lista.' using errcode='40001';
 elsif ef+tr=0 and imp is null then raise exception 'Ingresá cuánto se cobró';
 end if;
 if ef+tr>v.importe-v.cobrado then raise exception 'Es más de lo que debe. Actualizá la lista y revisá.' using errcode='40001'; end if;
 if ef+tr>0 then
  insert into public.ventas_retiro_cobros(id,retiro_id,efectivo,transferencia,solicitud,usuario,autor) values(k,v.id,ef,tr,p,auth.uid(),autor_);
  update public.ventas_retiro set cobrado=cobrado+ef+tr where id=v.id returning * into v;
  -- Si en Pedidos ya lo habían marcado pagado, un cobro parcial no lo desmarca.
  if v.cobrado>=v.importe then perform public.retiro_marcar_pago(v); end if;
 end if;
 return public.retiro_json(v);
end $$;

create or replace function public.retiro_cobro_anular(p_id uuid,p_motivo text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.ventas_retiro; c public.ventas_retiro_cobros; m text:=public.op_texto(p_motivo,200);
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.retiros');perform public.marcial_exigir('retiros.anular');
 select r.* into v from public.ventas_retiro r where r.id=(select retiro_id from public.ventas_retiro_cobros where id=p_id) for update;
 select * into c from public.ventas_retiro_cobros where id=p_id for update;
 if c.id is null then raise exception 'No se encontró el cobro'; end if;
 if c.anulado_en is null then
  if m is null then raise exception 'Escribí el motivo'; end if;
  if v.anulado_en is not null then raise exception 'Esa venta ya está anulada'; end if;
  update public.ventas_retiro_cobros set anulado_en=now(),anulado_por=public.auditoria_usuario(auth.uid()),motivo=m where id=p_id;
  update public.ventas_retiro set cobrado=cobrado-c.efectivo-c.transferencia where id=v.id returning * into v;
  perform public.retiro_marcar_pago(v);
 end if;
 return public.retiro_json(v);
end $$;

create or replace function public.retiro_anular(p_id uuid,p_motivo text) returns jsonb language plpgsql security definer set search_path='' as $$
declare v public.ventas_retiro; m text:=public.op_texto(p_motivo,200); autor_ text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.retiros');perform public.marcial_exigir('retiros.anular');
 select * into v from public.ventas_retiro where id=p_id for update;
 if not found then raise exception 'No se encontró el retiro'; end if;
 if v.anulado_en is not null then return public.retiro_json(v); end if;
 if m is null then raise exception 'Escribí el motivo'; end if;
 -- Primero se anula la venta: así el disparador de pedidos ya no encuentra nada para hacer.
 update public.ventas_retiro set anulado_en=now(),anulado_por=autor_,motivo=m where id=p_id returning * into v;
 if v.sin_pedido then
  update public.pedidos set eliminado_en=now(),eliminado_por=autor_ where id=v.pedido_id and eliminado_en is null;
 else
  -- El pedido vuelve a como estaba: sin lo agregado en la puerta, con sus cantidades y con el pago que tenía.
  -- Si había salido desde Pedidos, sigue despachado.
  update public.pedidos set estado=case when (v.cambios->>'ya')::boolean then estado else 'Pendiente' end,fecha_despacho=case when (v.cambios->>'ya')::boolean then fecha_despacho end,
   pago_confirmado=coalesce((v.cambios->>'pago')::boolean,false),pago_medio=v.cambios->>'medio' where id=v.pedido_id and estado='Despachado' and eliminado_en is null;
  if found then
   delete from public.pedido_items where pedido_id=v.pedido_id and id in (select value::bigint from jsonb_array_elements_text(coalesce(v.cambios->'nuevos','[]')));
   update public.pedido_items i set cantidad=(x.value->>'c')::numeric,cantidad_entregada=(x.value->>'e')::numeric,motivo_faltante=x.value->>'m',detalle_faltante=x.value->>'d'
    from jsonb_each(coalesce(v.cambios->'antes','{}')) x where i.pedido_id=v.pedido_id and i.id=x.key::bigint;
  end if;
 end if;
 return public.retiro_json(v);
end $$;

-- Si desde Pedidos se vuelve atrás un retiro ya anotado, su cobro se anula solo: el pedido se puede volver a cargar y la plata no queda contada.
-- «old.retiro» deja afuera a los pedidos de reparto: ni el armado ni la entrega ejecutan nada nuevo.
create or replace function public.retiro_seguir_pedido() returns trigger language plpgsql security definer set search_path='' as $$
declare v public.ventas_retiro;
begin
 update public.ventas_retiro set anulado_en=now(),anulado_por=public.auditoria_usuario(auth.uid()),
  motivo=case when new.eliminado_en is not null then 'El pedido se mandó a la papelera' when new.estado='Cancelado' then 'El pedido se canceló' else 'El pedido volvió a pendiente' end
  where pedido_id=old.id and anulado_en is null returning * into v;
 if found then new.pago_confirmado:=coalesce((v.cambios->>'pago')::boolean,false);new.pago_medio:=v.cambios->>'medio'; end if;
 return new;
end $$;
drop trigger if exists retiro_seguir_pedido on public.pedidos;
create trigger retiro_seguir_pedido before update of estado,eliminado_en on public.pedidos for each row
 when (old.retiro and (old.estado='Despachado' and new.estado is distinct from 'Despachado' or old.eliminado_en is null and new.eliminado_en is not null)) execute function public.retiro_seguir_pedido();

-- ── Lecturas ──────────────────────────────────────────────────────
-- El día: ventas, cobros de ventas de otros días, qué retiros ya están anotados en la semana y cuántos deben.
-- Los despachados desde Pedidos sin anotar los encuentra la pantalla con los pedidos que ya tiene cargados.
create or replace function public.retiros_leer(p_dia date) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('menu.retiros');
 return jsonb_build_object('dia',p_dia,
  'ventas',coalesce((select jsonb_agg(public.retiro_json(v) order by v.creado_en desc) from public.ventas_retiro v where v.dia=p_dia),'[]'),
  'cobros',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'cliente',v.cliente,'venta_dia',v.dia,'efectivo',c.efectivo,'transferencia',c.transferencia,'autor',c.autor,'creado_en',c.creado_en) order by c.creado_en desc)
   from public.ventas_retiro_cobros c join public.ventas_retiro v on v.id=c.retiro_id where c.dia=p_dia and c.anulado_en is null and v.anulado_en is null and v.dia<>p_dia),'[]'),
  'anotados',coalesce((select jsonb_agg(v.pedido_id) from public.ventas_retiro v where v.dia between p_dia-7 and p_dia and v.anulado_en is null and not v.sin_pedido),'[]'),
  'desde',(select min(dia) from public.ventas_retiro),
  'deben',(select jsonb_build_object('n',count(*),'total',coalesce(sum(v.importe-v.cobrado),0),'sin_importe',count(*) filter(where v.importe is null)) from public.ventas_retiro v join public.pedidos p on p.id=v.pedido_id
    where v.anulado_en is null and not v.pagado_antes and (v.importe is null or v.cobrado<v.importe) and not p.pago_confirmado));
end $$;

-- Quién debe, de lo más viejo a lo más nuevo. También lo cobrado acá que en Pedidos figura sin pagar, de los últimos 60 días.
create or replace function public.retiros_deben() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('menu.retiros');
 return coalesce((select jsonb_agg(public.retiro_json(v) order by v.dia,v.creado_en) from (
   (select v.* from public.ventas_retiro v join public.pedidos p on p.id=v.pedido_id where v.anulado_en is null and not v.pagado_antes and (v.importe is null or v.cobrado<v.importe) and not p.pago_confirmado order by v.dia limit 300)
   union all (select v.* from public.ventas_retiro v join public.pedidos p on p.id=v.pedido_id where v.dia>public.op_hoy()-60 and v.anulado_en is null and not v.pagado_antes and v.cobrado>=v.importe and not p.pago_confirmado limit 100)) v),'[]');
end $$;

-- ── Fotos ─────────────────────────────────────────────────────────
insert into storage.buckets(id,name,public) values('marcial-operacion','marcial-operacion',false) on conflict(id) do nothing;
-- Cada carpeta la abre su módulo; si ese módulo no está, no se abre. Está igual en Compras y en Ventas y retiros, así pueden ir en cualquier orden.
create or replace function public.op_foto_permitida(n text) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 if (n ~ '^(feteo|retiro|compra)/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$') is not true then return false; end if;
 if n like 'feteo/%' then return public.marcial_puede('menu.feteo'); end if;
 if n like 'retiro/%' then return public.marcial_puede('menu.retiros'); end if;
 if to_regprocedure('public.compra_foto_permitida(text)') is null then return false; end if;
 return public.compra_foto_permitida(n);
end $$;

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('retiro_precio_lista','retiro_precios','retiro_ficha','retiro_json','retiro_marcar_pago','retiro_registrar','retiro_cobrar','retiro_cobro_anular','retiro_anular','retiro_seguir_pedido','retiros_leer','retiros_deben','op_foto_permitida') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  -- Las demás solo se usan adentro de estas.
  if f::text ~ '^(public\.)?(retiro_(precios|ficha|registrar|cobrar|cobro_anular|anular)|retiros_(leer|deben)|op_foto_permitida)\(' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
