begin;

-- La ruta anterior queda conservada. Cada turno tiene su propio orden y versión.
create table if not exists public.rutas_turno (
 fecha date not null, turno text not null check(turno in ('manana','tarde','')),
 paradas uuid[] not null default '{}', version integer not null default 1,
 distancia_m integer, duracion_s integer, actualizado_en timestamptz not null default now(), actualizado_por text,
 primary key(fecha,turno)
);
alter table public.rutas_turno enable row level security;
revoke all on public.rutas_turno from public,anon,authenticated;
grant select on public.rutas_turno to authenticated;
drop policy if exists rutas_turno_lectura on public.rutas_turno;
create policy rutas_turno_lectura on public.rutas_turno for select to authenticated
 using(coalesce(public.ruta_usuario(),'') in ('Oscar','Joaquin','Thiago','Mateo'));

insert into public.rutas_turno(fecha,turno,paradas,actualizado_por)
select r.fecha,t.turno,array_agg(u.parada order by u.orden),r.actualizado_por
 from public.repartos_del_dia r cross join unnest(array['manana','tarde','']) t(turno)
 cross join lateral unnest(r.paradas) with ordinality u(parada,orden)
 where exists(select 1 from public.pedidos p join public.clientes c on c.id=p.cliente_id or (p.cliente_id is null and c.nombre_key=lower(btrim(p.cliente)))
  where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=r.fecha and coalesce(p.turno,'')=t.turno
   and p.estado in ('Pendiente','Despachado') and coalesce(p.direccion_id,p.cliente_id,c.id)=u.parada)
 group by r.fecha,t.turno,r.actualizado_por on conflict(fecha,turno) do nothing;

create or replace function public.ruta_turno_guardar(p_fecha date,p_turno text,p_paradas uuid[],p_version integer,
 p_distancia_m integer default null,p_duracion_s integer default null) returns public.rutas_turno
language plpgsql security definer set search_path=public as $$
declare r rutas_turno; ids uuid[]:=coalesce(p_paradas,'{}'); destino uuid;
begin
 if auth.uid() is null or not ruta_puede_editar() then raise exception 'No tenés permiso para armar la ruta' using errcode='42501';end if;
 if p_fecha is null or p_turno is null or p_turno not in ('manana','tarde','') then raise exception 'Elegí fecha y turno';end if;
 if cardinality(ids)>300 or array_position(ids,null) is not null or
   (select count(distinct x) from unnest(ids) x)<>cardinality(ids) then raise exception 'Revisá las paradas de la ruta';end if;
 insert into rutas_turno(fecha,turno,version) values(p_fecha,p_turno,0) on conflict(fecha,turno) do nothing;
 select * into r from rutas_turno where fecha=p_fecha and turno=p_turno for update;
 if r.version>0 and r.paradas=ids then return r;end if;
 if p_version is distinct from r.version then raise exception 'Otro compañero guardó la ruta de este turno. Recargala.' using errcode='40001';end if;
 for destino in select unnest(ids) except select unnest(r.paradas) loop
  if not exists(select 1 from pedidos p join clientes c on c.id=p.cliente_id or (p.cliente_id is null and c.nombre_key=lower(btrim(p.cliente)))
    join prep_cola q on q.pedido_id=p.id and q.etapa in ('por_preparar','preparando','listo')
    where p.estado='Pendiente' and p.eliminado_en is null and c.eliminado_en is null and p.retiro is not true
     and p.fecha_entrega=p_fecha and coalesce(p.turno,'')=p_turno
     and coalesce(p.direccion_id,p.cliente_id,c.id)=destino) then
   raise exception 'Solo podés agregar pedidos EN REPARTO de este turno. Actualizá la ruta.' using errcode='40001';
  end if;
 end loop;
 update rutas_turno set paradas=ids,version=r.version+1,distancia_m=case when p_distancia_m>=0 then p_distancia_m end,duracion_s=case when p_duracion_s>=0 then p_duracion_s end,
  actualizado_en=clock_timestamp(),actualizado_por=ruta_usuario() where fecha=p_fecha and turno=p_turno returning * into r;
 return r;
end $$;

create table if not exists public.ruta_llegadas(
 fecha date not null,turno text not null,parada uuid not null,llegada_en timestamptz not null default now(),llegada_por text not null,
 primary key(fecha,turno,parada),foreign key(fecha,turno) references public.rutas_turno(fecha,turno)
);
alter table public.ruta_llegadas enable row level security;
revoke all on public.ruta_llegadas from public,anon,authenticated;
grant select on public.ruta_llegadas to authenticated;
drop policy if exists ruta_llegadas_lectura on public.ruta_llegadas;
create policy ruta_llegadas_lectura on public.ruta_llegadas for select to authenticated
 using(coalesce(public.ruta_usuario(),'') in ('Oscar','Joaquin','Thiago','Mateo'));

create or replace function public.ruta_llegar(p_fecha date,p_turno text,p_parada uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r ruta_llegadas;
begin
 if auth.uid() is null or coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') then raise exception 'No tenés permiso para registrar llegadas' using errcode='42501';end if;
 perform 1 from rutas_turno where fecha=p_fecha and turno=p_turno and p_parada=any(paradas) for share;
 if not found then raise exception 'La ruta cambió. Actualizá antes de marcar la llegada.' using errcode='40001';end if;
 insert into ruta_llegadas(fecha,turno,parada,llegada_por) values(p_fecha,p_turno,p_parada,ruta_usuario()) on conflict do nothing;
 select * into r from ruta_llegadas where fecha=p_fecha and turno=p_turno and parada=p_parada;
 return to_jsonb(r);
end $$;

-- Lo que efectivamente se baja: cantidades preparadas, sustitutos y kilos reales.
create or replace function public.ruta_productos_bajar(p_id text) returns jsonb
language sql stable security definer set search_path=public as $$
 with base as (
  select i.*,x.falta,x.enviado,x.peso,x.sustituto,x.sustituto_cantidad,x.sustituto_medida,x.sustituto_peso,
   coalesce(prep_medida(i,x.medida_real),'unidad') as unidad_real
  from pedido_items i left join prep_items x on x.item_id=i.id where i.pedido_id=p_id
 ), filas as (
  select id::text as id,producto,
   case when falta and coalesce(enviado,0)<=0 then 0 when unidad_real='kg' and peso>0 then peso when falta then coalesce(enviado,0) else coalesce(cantidad_entregada,cantidad) end as cantidad,
   unidad_real as medida,peso,case when fetear then 'Feteado' when sin_cuero then 'Sin cuero' end as detalle,
   null::text as sustituto_de,orden,0 as sub from base
  union all
  select id::text||':s',sustituto,case when sustituto_medida='kg' and sustituto_peso>0 then sustituto_peso else sustituto_cantidad end,
   sustituto_medida,sustituto_peso,null,producto,orden,1 from base where nullif(btrim(sustituto),'') is not null
 ) select coalesce(jsonb_agg(to_jsonb(f)-'orden'-'sub' order by orden,id,sub),'[]'::jsonb) from filas f where cantidad>0
$$;
revoke all on function public.ruta_productos_bajar(text) from public,anon,authenticated;

create or replace function public.ruta_repartidor_leer(p_fecha date,p_turno text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare r rutas_turno; resultado jsonb:='[]'; v_parada uuid; c clientes; d cliente_direcciones; lista jsonb;
begin
 if auth.uid() is null or coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') then raise exception 'No tenés permiso para ver la ruta' using errcode='42501';end if;
 if p_turno is null or p_turno not in ('manana','tarde','') then raise exception 'Elegí un turno';end if;
 select * into r from rutas_turno where fecha=p_fecha and turno=p_turno;
 if not found then return jsonb_build_object('fecha',p_fecha,'turno',p_turno,'paradas','[]'::jsonb);end if;
 foreach v_parada in array r.paradas loop
  select * into d from cliente_direcciones where id=v_parada;
  select * into c from clientes where id=coalesce(d.cliente_id,v_parada) and eliminado_en is null;
  if not found then continue;end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'estado',p.estado,'pago_confirmado',p.pago_confirmado,'pago_medio',p.pago_medio,
   'entrega',(select to_jsonb(e) from ruta_entregas e where e.pedido_id=p.id),'productos',ruta_productos_bajar(p.id)) order by p.id),'[]'::jsonb)
   into lista from pedidos p where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=p_fecha and coalesce(p.turno,'')=p_turno
    and (p.estado='Despachado' or (p.estado='Pendiente' and exists(select 1 from prep_cola q where q.pedido_id=p.id and q.etapa in ('por_preparar','preparando','listo'))))
    and (p.direccion_id=v_parada or (p.direccion_id is null and d.id is null and (p.cliente_id=c.id or (p.cliente_id is null and lower(btrim(p.cliente))=c.nombre_key))));
  if jsonb_array_length(lista)=0 then continue;end if;
  resultado:=resultado||jsonb_build_array(jsonb_build_object('id',v_parada,'nombre',c.nombre,'alias',d.alias,'direccion',coalesce(d.direccion,c.direccion),
   'latitud',case when d.id is not null then d.latitud when not c.ubicacion_pendiente then c.latitud end,
   'longitud',case when d.id is not null then d.longitud when not c.ubicacion_pendiente then c.longitud end,
   'llegada_en',(select l.llegada_en from ruta_llegadas l where l.fecha=p_fecha and l.turno=p_turno and l.parada=v_parada),'pedidos',lista));
 end loop;
 return jsonb_build_object('fecha',p_fecha,'turno',p_turno,'version',r.version,'paradas',resultado);
end $$;

-- Conserva el control de despacho y las versiones; no despacha desde la ruta.
create or replace function public.ruta_entrega_marcar(p_fecha date,p_turno text,p_parada uuid,p_pedido text,p_version integer,p_entregado boolean,p_cobro text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p pedidos;e ruta_entregas;cli uuid;previo integer;
begin
 if auth.uid() is null or coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') then raise exception 'No tenés permiso para registrar entregas' using errcode='42501';end if;
 if p_cobro is null or p_cobro not in ('efectivo','transferencia','no_cobrado','registrado') or p_entregado is null then raise exception 'Elegí cómo se cobró';end if;
 perform 1 from rutas_turno where fecha=p_fecha and turno=p_turno and p_parada=any(paradas) for share;
 if not found then raise exception 'La ruta cambió. Actualizá antes de marcar la entrega.' using errcode='40001';end if;
 select * into p from pedidos where id=p_pedido and eliminado_en is null and retiro is not true for update;
 if not found or p.estado<>'Despachado' or p.fecha_entrega is distinct from p_fecha or coalesce(p.turno,'') is distinct from p_turno then raise exception 'El pedido todavía no salió o cambió de fecha o turno';end if;
 cli:=coalesce(p.cliente_id,(select id from clientes where nombre_key=lower(btrim(p.cliente)) and eliminado_en is null));
 if coalesce(p.direccion_id,cli) is distinct from p_parada then raise exception 'El pedido no corresponde a esa parada';end if;
 select * into e from ruta_entregas where pedido_id=p_pedido for update;previo:=coalesce(e.version,0);
 if previo=p_version+1 and e.entregado=p_entregado and e.cobro=p_cobro then return to_jsonb(e);end if;
 if p_version is null or p_version<>previo then raise exception 'Otro compañero actualizó la entrega. Actualizá y reintentá.' using errcode='40001';end if;
 if p_cobro='registrado' and not p.pago_confirmado then raise exception 'Este pedido no tiene un pago registrado';end if;
 insert into ruta_entregas(pedido_id,fecha,parada,entregado,cobro,version,actualizado_por)
 values(p_pedido,p_fecha,p_parada,p_entregado,p_cobro,previo+1,ruta_usuario())
 on conflict(pedido_id) do update set fecha=excluded.fecha,parada=excluded.parada,entregado=excluded.entregado,cobro=excluded.cobro,version=excluded.version,
  actualizado_en=clock_timestamp(),actualizado_por=excluded.actualizado_por returning * into e;
 update pedidos set pago_confirmado=p_cobro<>'no_cobrado',pago_medio=case when p_cobro in ('efectivo','transferencia') then p_cobro when p_cobro='registrado' then pago_medio end where id=p_pedido;
 return to_jsonb(e);
end $$;
revoke all on function public.ruta_turno_guardar(date,text,uuid[],integer,integer,integer),public.ruta_llegar(date,text,uuid),
 public.ruta_repartidor_leer(date,text),public.ruta_entrega_marcar(date,text,uuid,text,integer,boolean,text) from public,anon;
grant execute on function public.ruta_turno_guardar(date,text,uuid[],integer,integer,integer),public.ruta_llegar(date,text,uuid),
 public.ruta_repartidor_leer(date,text),public.ruta_entrega_marcar(date,text,uuid,text,integer,boolean,text) to authenticated;
do $$ declare t text;begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['rutas_turno','ruta_llegadas'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then execute format('alter publication supabase_realtime add table public.%I',t);end if;
  end loop;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
