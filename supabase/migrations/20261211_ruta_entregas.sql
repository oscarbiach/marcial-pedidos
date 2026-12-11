begin;
-- Mateo tiene cuenta operativa, sin acceso al seguimiento de clientes.
create or replace function public.ruta_usuario() returns text
language sql stable security definer set search_path=public as $$
 select case when exists(select 1 from auth.users where id=auth.uid() and email='mateo@marcial.app')
  then 'Mateo' else public.seg_nombre() end
$$;
revoke all on function public.ruta_usuario() from public,anon;
grant execute on function public.ruta_usuario() to authenticated;
alter table public.pedidos add column if not exists pago_medio text check(pago_medio in ('efectivo','transferencia'));
create table if not exists public.ruta_entregas(
 pedido_id text primary key references public.pedidos(id), fecha date not null, parada uuid not null,
 entregado boolean not null default false, cobro text not null check(cobro in ('efectivo','transferencia','no_cobrado','registrado')),
 version integer not null default 1, actualizado_en timestamptz not null default now(), actualizado_por text not null
);
alter table public.ruta_entregas enable row level security;
revoke all on public.ruta_entregas from public,anon,authenticated;
grant select on public.ruta_entregas to authenticated;
drop policy if exists ruta_entregas_leer on public.ruta_entregas;
create policy ruta_entregas_leer on public.ruta_entregas for select to authenticated
 using(coalesce(public.ruta_usuario(),'') in ('Oscar','Joaquin','Thiago','Mateo'));

create or replace function public.ruta_repartidor_leer(p_fecha date) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare r repartos_del_dia; resultado jsonb:='[]'; parada uuid; c clientes; d cliente_direcciones; lista jsonb;
begin
 if auth.uid() is null or coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') then
  raise exception 'No tenés permiso para ver la ruta' using errcode='42501';end if;
 select * into r from repartos_del_dia where fecha=p_fecha;
 if not found then return jsonb_build_object('fecha',p_fecha,'paradas','[]'::jsonb);end if;
 foreach parada in array r.paradas loop
  select * into d from cliente_direcciones where id=parada;
  select * into c from clientes where id=coalesce(d.cliente_id,parada) and eliminado_en is null;
  if not found then continue;end if;
  select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'estado',p.estado,'pago_confirmado',p.pago_confirmado,'pago_medio',p.pago_medio,
    'entrega',(select to_jsonb(e) from ruta_entregas e where e.pedido_id=p.id),
    'productos',(select coalesce(jsonb_agg(jsonb_build_object('producto',i.producto,'cantidad',i.cantidad,'medida',i.medida) order by i.orden),'[]'::jsonb) from pedido_items i where i.pedido_id=p.id)) order by p.id),'[]'::jsonb)
   into lista from pedidos p where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=p_fecha and p.estado in ('Pendiente','Despachado')
    and (p.direccion_id=parada or (p.direccion_id is null and d.id is null and (p.cliente_id=c.id or (p.cliente_id is null and lower(btrim(p.cliente))=c.nombre_key))));
  resultado:=resultado||jsonb_build_array(jsonb_build_object('id',parada,'nombre',c.nombre,'alias',d.alias,
   'direccion',coalesce(d.direccion,c.direccion),'latitud',case when d.id is not null then d.latitud when not c.ubicacion_pendiente then c.latitud end,
   'longitud',case when d.id is not null then d.longitud when not c.ubicacion_pendiente then c.longitud end,'pedidos',lista));
 end loop;
 return jsonb_build_object('fecha',p_fecha,'version',r.version,'paradas',resultado);
end $$;

create or replace function public.ruta_entrega_marcar(p_fecha date,p_parada uuid,p_pedido text,p_version integer,p_entregado boolean,p_cobro text)
returns jsonb language plpgsql security definer set search_path=public as $$
declare p pedidos; e ruta_entregas; cli uuid; destino uuid; previo integer;
begin
 if auth.uid() is null or coalesce(ruta_usuario(),'') not in ('Oscar','Joaquin','Thiago','Mateo') then
  raise exception 'No tenés permiso para registrar entregas' using errcode='42501';end if;
 if p_cobro is null or p_cobro not in ('efectivo','transferencia','no_cobrado','registrado') or p_entregado is null then
  raise exception 'Elegí efectivo, transferencia o no cobrado';end if;
 perform 1 from repartos_del_dia where fecha=p_fecha and p_parada=any(paradas) for share;
 if not found then raise exception 'La ruta cambió. Actualizá antes de marcar la entrega.' using errcode='40001';end if;
 select * into p from pedidos where id=p_pedido and eliminado_en is null and retiro is not true for update;
 if not found or p.estado<>'Despachado' or p.fecha_entrega is distinct from p_fecha then
  raise exception 'El pedido todavía no salió o ya cambió de fecha';end if;
 cli:=coalesce(p.cliente_id,(select id from clientes where nombre_key=lower(btrim(p.cliente)) and eliminado_en is null));
 destino:=coalesce(p.direccion_id,cli);
 if destino is distinct from p_parada then raise exception 'El pedido no corresponde a esa parada';end if;
 select * into e from ruta_entregas where pedido_id=p_pedido for update;
 previo:=coalesce(e.version,0);
 if previo=p_version+1 and e.entregado=p_entregado and e.cobro=p_cobro then return to_jsonb(e);end if;
 if p_version is null or p_version<>previo then raise exception 'Otro compañero actualizó la entrega. Actualizá y reintentá.' using errcode='40001';end if;
 if p_cobro='registrado' and not p.pago_confirmado then raise exception 'Este pedido no tiene un pago registrado';end if;
 insert into ruta_entregas(pedido_id,fecha,parada,entregado,cobro,version,actualizado_por)
  values(p_pedido,p_fecha,p_parada,p_entregado,p_cobro,previo+1,ruta_usuario())
 on conflict(pedido_id) do update set fecha=excluded.fecha,parada=excluded.parada,entregado=excluded.entregado,cobro=excluded.cobro,
  version=excluded.version,actualizado_en=clock_timestamp(),actualizado_por=excluded.actualizado_por returning * into e;
 update pedidos set pago_confirmado=p_cobro<>'no_cobrado',pago_medio=case when p_cobro in ('efectivo','transferencia') then p_cobro when p_cobro='registrado' then pago_medio end where id=p_pedido;
 return to_jsonb(e);
end $$;
revoke all on function public.ruta_repartidor_leer(date),public.ruta_entrega_marcar(date,uuid,text,integer,boolean,text) from public,anon;
grant execute on function public.ruta_repartidor_leer(date),public.ruta_entrega_marcar(date,uuid,text,integer,boolean,text) to authenticated;
do $$ declare t text;begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['ruta_entregas','repartos_del_dia'] loop
   if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);end if;
  end loop;
 end if;
end $$;
notify pgrst,'reload schema';
commit;
