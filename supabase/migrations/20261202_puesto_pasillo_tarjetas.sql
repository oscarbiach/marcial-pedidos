begin;

create function puesto_pasillo_privado.items_json(p_pedido text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'producto', i.producto, 'cantidad', i.cantidad, 'medida', i.medida,
    'fetear', i.fetear, 'sinCuero', i.sin_cuero) order by i.orden, i.id), '[]')
  from puesto_pasillo_privado.items() i where i.pedido_id = p_pedido
$$;

create or replace function public.puesto_pasillo_tablero(p_clave text, p_vista text) returns jsonb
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
  elsif p_vista = 'retiros_tarjetas' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'listo', r.listo,
      'items', puesto_pasillo_privado.items_json(p.id)) order by r.numero), '[]') into filas
    from puesto_pasillo_privado.retiros r
    join public.pedidos p on p.id = r.pedido_id
    where p.retiro and p.estado = 'Pendiente' and p.eliminado_en is null;
  elsif p_vista = 'pedidos' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'retiro', p.retiro, 'numero', r.numero,
      'listo', r.listo, 'items', puesto_pasillo_privado.items_json(p.id)) order by p.fecha_entrega nulls last, p.cliente, p.id), '[]') into filas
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
notify pgrst, 'reload schema';
commit;
