begin;
create table if not exists public.cliente_direcciones(
 id uuid primary key, cliente_id uuid not null references public.clientes(id),
 alias text check(length(alias)<=80), direccion text not null check(length(direccion) between 1 and 300),
 latitud double precision not null check(latitud between -90 and 90),
 longitud double precision not null check(longitud between -180 and 180), creado_en timestamptz not null default now()
);
alter table public.cliente_direcciones enable row level security;
revoke all on public.cliente_direcciones from public,anon,authenticated;
grant select on public.cliente_direcciones to authenticated;
drop policy if exists destinos_lectura on public.cliente_direcciones;
create policy destinos_lectura on public.cliente_direcciones for select to authenticated using(true);
alter table public.pedidos add column if not exists direccion_id uuid references public.cliente_direcciones(id);

-- Una dirección de un pedido no reemplaza la habitual del cliente. Se modifica
-- solo la expresión del upsert, conservando las demás reglas de ambas funciones.
do $$ declare firma text; definicion text; nueva text;
begin
 foreach firma in array array['public.guardar_pedido(jsonb,jsonb)','public.editar_pedido(jsonb,jsonb)'] loop
  definicion:=pg_get_functiondef(firma::regprocedure);
  nueva:=regexp_replace(definicion,$pat$coalesce\(nullif\(excluded\.direccion,\s*''\),\s*clientes\.direccion\)$pat$,
    $txt$coalesce(nullif(clientes.direccion,''), excluded.direccion)$txt$,'g');
  if nueva=definicion and position($txt$coalesce(nullif(clientes.direccion,''), excluded.direccion)$txt$ in definicion)=0 then
    raise exception 'Revisar upsert de dirección en %',firma;
  end if;
  execute nueva;
 end loop;
end $$;

create or replace function public.cliente_direcciones_leer(p_cliente text) returns jsonb
language plpgsql stable security definer set search_path=public as $$
declare c public.clientes;
begin
 if auth.uid() is null then raise exception 'Iniciá sesión' using errcode='42501'; end if;
 select * into c from clientes where nombre_key=lower(btrim(p_cliente)) and eliminado_en is null;
 if not found then return jsonb_build_object('habitual',null,'direcciones','[]'::jsonb); end if;
 return jsonb_build_object('habitual',jsonb_build_object('direccion',c.direccion,'latitud',case when not c.ubicacion_pendiente then c.latitud end,
   'longitud',case when not c.ubicacion_pendiente then c.longitud end),
  'direcciones',coalesce((select jsonb_agg(to_jsonb(d) order by d.alias,d.creado_en) from cliente_direcciones d where d.cliente_id=c.id and d.alias is not null),'[]'::jsonb));
end $$;

create or replace function public.pedido_destino_asignar(p_id text,p_destino jsonb) returns void
language plpgsql security definer set search_path=public as $$
declare p public.pedidos; c public.clientes; d public.cliente_direcciones; destino uuid;
begin
 if auth.uid() is null or coalesce(seg_nombre(),'') not in ('Oscar','Joaquin','Thiago','Juan Marcos') then
  raise exception 'No tenés permiso para cambiar la entrega' using errcode='42501';
 end if;
 select * into p from pedidos where id=p_id and estado='Pendiente' and eliminado_en is null for update;
 if not found then raise exception 'El pedido ya no está pendiente'; end if;
 if p_destino is null or p_destino='null'::jsonb then
  update pedidos set direccion_id=null where id=p_id;return;
 end if;
 select * into c from clientes where (id=p.cliente_id or (p.cliente_id is null and nombre_key=lower(btrim(p.cliente)))) and eliminado_en is null;
 if not found then raise exception 'No se encontró el cliente de la entrega'; end if;
 destino:=(p_destino->>'id')::uuid;
 if destino is null then raise exception 'Falta el identificador del destino'; end if;
 select * into d from cliente_direcciones where id=destino;
 if not found then
  insert into cliente_direcciones(id,cliente_id,alias,direccion,latitud,longitud)
  values(destino,c.id,nullif(btrim(p_destino->>'alias'),''),btrim(p_destino->>'direccion'),
    (p_destino->>'latitud')::double precision,(p_destino->>'longitud')::double precision)
  on conflict(id) do nothing;
  select * into d from cliente_direcciones where id=destino;
 end if;
 if d.cliente_id<>c.id or d.direccion is distinct from p.direccion then
  raise exception 'El destino no corresponde al cliente o a la dirección del pedido';
 end if;
 update pedidos set direccion_id=destino where id=p_id;
end $$;

create or replace function public.pedido_guardar_destino(p jsonb,its jsonb,p_editar boolean default false) returns jsonb
language plpgsql security invoker set search_path=public as $$
declare r jsonb;
begin
 r:=pedido_guardar_turno(p,its,p_editar);
 if coalesce((r->>'ok')::boolean,false) and not coalesce((r->>'yaEstaba')::boolean,false) and p?'destino' then
  perform pedido_destino_asignar(coalesce(r->>'id',p->>'id'),p->'destino');
 end if;
 return r;
end $$;
revoke all on function public.cliente_direcciones_leer(text),public.pedido_destino_asignar(text,jsonb),
 public.pedido_guardar_destino(jsonb,jsonb,boolean) from public,anon;
grant execute on function public.cliente_direcciones_leer(text),public.pedido_destino_asignar(text,jsonb),
 public.pedido_guardar_destino(jsonb,jsonb,boolean) to authenticated;

-- Las rutas pueden incluir una dirección alternativa como parada independiente.
do $$ declare definicion text; nueva text;
begin
 definicion:=pg_get_functiondef('public.ruta_dia_guardar(date,uuid[],integer,integer,integer)'::regprocedure);
 nueva:=replace(definicion,'select 1 from clientes c where c.id = x and c.eliminado_en is null',
  'select 1 from clientes c where c.eliminado_en is null and (c.id = x or exists(select 1 from cliente_direcciones d where d.id=x and d.cliente_id=c.id))');
 if nueva=definicion and position('cliente_direcciones' in definicion)=0 then raise exception 'Revisar validación de paradas'; end if;
 execute nueva;
end $$;

create or replace function public.ruta_no_agregar_despachados() returns trigger
language plpgsql set search_path=public as $$
declare anteriores uuid[] := '{}'; destino uuid; propietario uuid;
begin
 if tg_op='UPDATE' then anteriores:=old.paradas;end if;
 for destino in select unnest(new.paradas) except select unnest(anteriores) loop
  propietario:=coalesce((select cliente_id from cliente_direcciones where id=destino),destino);
  if exists(select 1 from pedidos p join clientes c on c.id=propietario
    where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=new.fecha
     and (p.direccion_id=destino or (p.direccion_id is null and destino=propietario and
       (p.cliente_id=propietario or (p.cliente_id is null and lower(btrim(p.cliente))=lower(btrim(c.nombre)))))) and p.estado='Despachado')
   and not exists(select 1 from pedidos p join clientes c on c.id=propietario
    where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=new.fecha
     and (p.direccion_id=destino or (p.direccion_id is null and destino=propietario and
       (p.cliente_id=propietario or (p.cliente_id is null and lower(btrim(p.cliente))=lower(btrim(c.nombre)))))) and p.estado='Pendiente') then
    raise exception 'Ese destino ya tiene sus pedidos despachados. Actualizá la ruta.' using errcode='40001';
  end if;
 end loop;
 return new;
end $$;
notify pgrst,'reload schema';
commit;
