begin;

-- El puesto usa una clave propia de alta entropía, sin recibir una sesión
-- authenticated ni heredar los permisos operativos del personal.
create schema if not exists puesto_pasillo_privado;
revoke all on schema puesto_pasillo_privado from public, anon, authenticated;

create table puesto_pasillo_privado.acceso (
  id boolean primary key default true check (id),
  clave_hash bytea not null check (octet_length(clave_hash) = 32)
);
create table puesto_pasillo_privado.retiros (
  pedido_id text primary key references public.pedidos(id) on delete cascade,
  numero bigint generated always as identity unique,
  listo boolean not null default false,
  actualizado_por uuid not null
);

create function puesto_pasillo_privado.cerrar_retiro() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from puesto_pasillo_privado.retiros where pedido_id = new.id;
  return new;
end;
$$;
create trigger puesto_pasillo_cerrar_retiro
after update of estado, retiro, eliminado_en on public.pedidos
for each row when (new.estado is distinct from 'Pendiente' or new.retiro is not true or new.eliminado_en is not null)
execute function puesto_pasillo_privado.cerrar_retiro();

create function puesto_pasillo_privado.items() returns table (
  id bigint, pedido_id text, producto text, cantidad numeric, medida text,
  fetear boolean, sin_cuero boolean, orden integer
)
language sql stable set search_path = '' as $$
  select i.id, i.pedido_id, trim(i.producto), i.cantidad,
    case when i.fetear then 'kg'
      when i.medida is not null then i.medida
      when i.en_unidades and p.unidades_por_caja > 0 and p.unidad in ('caja', 'tira')
        then case when p.unidad = 'caja' and p.caja_en = 'kg' then 'kg' else 'unidad' end
      when i.en_unidades and p.alterna_unidad and p.unidad in ('unidad', 'kg')
        then case when p.unidad = 'kg' then 'unidad' else 'kg' end
      else p.unidad
    end,
    coalesce(i.fetear, false),
    coalesce(i.fetear and i.producto ilike '%panceta%' and i.sin_cuero, false),
    i.orden
  from public.pedido_items i
  left join public.productos p on p.nombre_key = lower(trim(i.producto))
$$;

create function public.puesto_pasillo_tablero(p_clave text, p_vista text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare filas jsonb;
begin
  if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not exists (
    select 1 from puesto_pasillo_privado.acceso
    where clave_hash = sha256(convert_to(p_clave, 'UTF8'))
  ) then
    raise exception 'Acceso del puesto no válido' using errcode = '42501';
  end if;

  if p_vista = 'retiros' then
    select coalesce(jsonb_agg(jsonb_build_object('numero', r.numero, 'listo', r.listo)
      order by r.numero), '[]') into filas
    from puesto_pasillo_privado.retiros r
    join public.pedidos p on p.id = r.pedido_id
    where p.retiro and p.estado = 'Pendiente' and p.eliminado_en is null;
  elsif p_vista = 'pedidos' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'retiro', p.retiro, 'numero', r.numero,
      'listo', r.listo, 'items', coalesce((
        select jsonb_agg(jsonb_build_object('producto', i.producto, 'cantidad', i.cantidad,
          'medida', i.medida, 'fetear', i.fetear, 'sinCuero', i.sin_cuero) order by i.orden, i.id)
        from puesto_pasillo_privado.items() i where i.pedido_id = p.id
      ), '[]')) order by p.fecha_entrega nulls last, p.cliente, p.id), '[]') into filas
    from public.pedidos p
    left join puesto_pasillo_privado.retiros r on r.pedido_id = p.id
    where p.estado = 'Pendiente' and p.eliminado_en is null;
  elsif p_vista = 'stock' then
    select coalesce(jsonb_agg(to_jsonb(s) order by s.fecha nulls last, s.producto, s.medida), '[]') into filas
    from (
      select p.fecha_entrega as fecha, min(i.producto) as producto, sum(i.cantidad) as cantidad,
        i.medida, i.fetear, i.sin_cuero as "sinCuero"
      from public.pedidos p
      join puesto_pasillo_privado.items() i on i.pedido_id = p.id
      where p.estado = 'Pendiente' and p.eliminado_en is null
      group by 1, lower(i.producto), 4, 5, 6
    ) s;
  else
    raise exception 'Vista no válida' using errcode = '22023';
  end if;
  return jsonb_build_object('filas', filas, 'actualizado', now());
end;
$$;
revoke all on function public.puesto_pasillo_tablero(text, text) from public, anon, authenticated;
grant execute on function public.puesto_pasillo_tablero(text, text) to anon;

create function public.puesto_pasillo_retiro(p_pedido text, p_accion text default 'ver') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare turno puesto_pasillo_privado.retiros;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión nuevamente' using errcode = '42501';
  end if;
  if p_accion is null or p_accion not in ('ver', 'registrar', 'listo', 'preparando') then
    raise exception 'Acción de retiro no válida' using errcode = '22023';
  end if;
  perform 1 from public.pedidos where id = p_pedido and retiro
    and estado = 'Pendiente' and eliminado_en is null for update;
  if not found then
    raise exception 'El pedido ya no está disponible para retirar';
  end if;

  if p_accion = 'registrar' then
    insert into puesto_pasillo_privado.retiros (pedido_id, actualizado_por)
    values (p_pedido, auth.uid()) on conflict (pedido_id) do nothing;
  elsif p_accion in ('listo', 'preparando') then
    update puesto_pasillo_privado.retiros
      set listo = p_accion = 'listo', actualizado_por = auth.uid()
      where pedido_id = p_pedido;
    if not found then raise exception 'Primero asigná un número de retiro'; end if;
  end if;

  select * into turno from puesto_pasillo_privado.retiros where pedido_id = p_pedido;
  return jsonb_build_object('numero', turno.numero, 'listo', turno.listo);
end;
$$;
revoke all on function public.puesto_pasillo_retiro(text, text) from public, anon, authenticated;
grant execute on function public.puesto_pasillo_retiro(text, text) to authenticated;

-- Ejecutar desde administración para dar de alta o revocar la clave anterior.
-- Devuelve una vez la clave. En la base solo queda su huella.
create function puesto_pasillo_privado.renovar_clave() returns text
language plpgsql set search_path = '' as $$
declare clave text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into puesto_pasillo_privado.acceso (clave_hash) values (sha256(convert_to(clave, 'UTF8')))
  on conflict (id) do update set clave_hash = excluded.clave_hash;
  return clave;
end;
$$;
revoke all on function puesto_pasillo_privado.renovar_clave() from public, anon, authenticated;

create function public.puesto_pasillo_activar() returns text
language plpgsql security definer set search_path = '' as $$
begin
  if not public.stock_es_admin() then
    raise exception 'No tenés permiso para activar el puesto' using errcode = '42501';
  end if;
  return puesto_pasillo_privado.renovar_clave();
end;
$$;
revoke all on function public.puesto_pasillo_activar() from public, anon, authenticated;
grant execute on function public.puesto_pasillo_activar() to authenticated;

notify pgrst, 'reload schema';
commit;
