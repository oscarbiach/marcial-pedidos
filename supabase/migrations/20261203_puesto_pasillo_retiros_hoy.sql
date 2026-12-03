begin;

drop trigger puesto_pasillo_cerrar_retiro on public.pedidos;
create trigger puesto_pasillo_cerrar_retiro
after update of estado, retiro, eliminado_en, fecha_entrega on public.pedidos
for each row when (
  new.estado is distinct from 'Pendiente' or new.retiro is not true or new.eliminado_en is not null
  or new.fecha_entrega is distinct from old.fecha_entrega
)
execute function puesto_pasillo_privado.cerrar_retiro();

create or replace function public.puesto_pasillo_retiro(p_pedido text, p_accion text default 'ver') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  entrega date;
  es_hoy boolean;
  turno puesto_pasillo_privado.retiros;
begin
  if auth.uid() is null then
    raise exception 'Iniciá sesión nuevamente' using errcode = '42501';
  end if;
  if p_accion is null or p_accion not in ('ver', 'registrar', 'listo', 'preparando') then
    raise exception 'Acción de retiro no válida' using errcode = '22023';
  end if;
  select p.fecha_entrega into entrega from public.pedidos p
    where p.id = p_pedido and p.retiro and p.estado = 'Pendiente' and p.eliminado_en is null for update;
  if not found then
    raise exception 'El pedido ya no está disponible para retirar';
  end if;

  es_hoy := entrega is not distinct from timezone('America/Argentina/Buenos_Aires', now())::date;
  if not es_hoy then
    return jsonb_build_object('es_hoy', false, 'numero', null, 'listo', false);
  end if;

  -- Se conserva registrar para los navegadores que todavía tienen la versión anterior.
  if p_accion = 'registrar' then
    insert into puesto_pasillo_privado.retiros (pedido_id, actualizado_por)
      values (p_pedido, auth.uid()) on conflict (pedido_id) do nothing;
  elsif p_accion in ('listo', 'preparando') then
    insert into puesto_pasillo_privado.retiros (pedido_id, listo, actualizado_por)
      values (p_pedido, p_accion = 'listo', auth.uid())
      on conflict (pedido_id) do update set listo = excluded.listo, actualizado_por = excluded.actualizado_por;
  end if;

  select * into turno from puesto_pasillo_privado.retiros where pedido_id = p_pedido;
  return jsonb_build_object('es_hoy', true, 'numero', turno.numero, 'listo', coalesce(turno.listo, false));
end;
$$;

create or replace function public.puesto_pasillo_tablero(p_clave text, p_vista text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare filas jsonb;
begin
  if p_clave is null or p_clave !~ '^[a-f0-9]{64}$' or not exists (
    select 1 from puesto_pasillo_privado.sesiones
    where hash = sha256(convert_to(p_clave, 'UTF8')) and vence > now()
  ) then
    raise exception 'Acceso del puesto no válido' using errcode = '42501';
  end if;

  if p_vista = 'retiros_tarjetas' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'listo', coalesce(r.listo, false),
      'items', puesto_pasillo_privado.items_json(p.id)) order by p.cliente, p.id), '[]') into filas
    from public.pedidos p
    left join puesto_pasillo_privado.retiros r on r.pedido_id = p.id
    where p.retiro and p.estado = 'Pendiente' and p.eliminado_en is null
      and p.fecha_entrega = timezone('America/Argentina/Buenos_Aires', now())::date;
  elsif p_vista = 'stock_consulta' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'retiro', p.retiro,
      'items', puesto_pasillo_privado.items_json(p.id)) order by p.fecha_entrega nulls last, p.cliente, p.id), '[]') into filas
    from public.pedidos p
    where p.estado = 'Pendiente' and p.eliminado_en is null;
  else
    raise exception 'Vista no válida' using errcode = '22023';
  end if;
  return jsonb_build_object('filas', filas, 'actualizado', now());
end;
$$;

notify pgrst, 'reload schema';
commit;
