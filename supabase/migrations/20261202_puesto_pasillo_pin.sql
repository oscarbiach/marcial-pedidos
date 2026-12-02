begin;

create table puesto_pasillo_privado.pin (
  id boolean primary key default true check (id),
  hash text not null,
  intentos integer not null default 0,
  ventana timestamptz not null default now()
);

create table puesto_pasillo_privado.sesiones (
  hash bytea primary key check (octet_length(hash) = 32),
  vence timestamptz not null
);

create function public.puesto_pasillo_pin_guardar(p_pin text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.stock_es_admin() then
    raise exception 'No tenés permiso para configurar PASILLO' using errcode = '42501';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    raise exception 'El PIN de PASILLO debe tener 6 números' using errcode = '22023';
  end if;

  insert into puesto_pasillo_privado.pin (hash)
    values (extensions.crypt(p_pin, extensions.gen_salt('bf', 10)))
  on conflict (id) do update set hash = excluded.hash, intentos = 0, ventana = now();
  delete from puesto_pasillo_privado.sesiones;
end;
$$;

create function public.puesto_pasillo_iniciar(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  perfil puesto_pasillo_privado.pin;
  ahora timestamptz;
  clave text;
begin
  if p_pin is null or p_pin !~ '^[0-9]{6}$' then
    return jsonb_build_object('ok', false, 'error', 'El PIN son 6 números');
  end if;

  -- Una ventana compartida impide saltar el límite cambiando de navegador.
  select * into perfil from puesto_pasillo_privado.pin where id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'Todavía falta configurar el PIN de PASILLO en Administración.');
  end if;
  ahora := clock_timestamp();
  if perfil.ventana + interval '15 minutes' <= ahora then
    perfil.intentos := 0;
    perfil.ventana := ahora;
  end if;
  if perfil.intentos >= 5 then
    return jsonb_build_object('ok', false, 'error', 'Demasiados intentos. Volvé a probar en unos minutos.');
  end if;

  if extensions.crypt(p_pin, perfil.hash) is distinct from perfil.hash then
    update puesto_pasillo_privado.pin set intentos = perfil.intentos + 1, ventana = perfil.ventana where id;
    return jsonb_build_object('ok', false, 'error', 'PIN incorrecto para PASILLO');
  end if;

  update puesto_pasillo_privado.pin set intentos = 0, ventana = ahora where id;
  clave := encode(extensions.gen_random_bytes(32), 'hex');
  delete from puesto_pasillo_privado.sesiones where vence <= ahora;
  insert into puesto_pasillo_privado.sesiones (hash, vence)
  values (sha256(convert_to(clave, 'UTF8')), ahora + interval '180 days');
  return jsonb_build_object('ok', true, 'clave', clave);
end;
$$;

create function public.puesto_pasillo_cerrar(p_clave text) returns void
language sql security definer set search_path = '' as $$
  delete from puesto_pasillo_privado.sesiones
  where p_clave ~ '^[a-f0-9]{64}$' and hash = sha256(convert_to(p_clave, 'UTF8'))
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
      'cliente', p.cliente, 'fecha', p.fecha_entrega, 'listo', r.listo,
      'items', puesto_pasillo_privado.items_json(p.id)) order by r.numero), '[]') into filas
    from puesto_pasillo_privado.retiros r
    join public.pedidos p on p.id = r.pedido_id
    where p.retiro and p.estado = 'Pendiente' and p.eliminado_en is null;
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

revoke all on function public.puesto_pasillo_activar() from public, anon, authenticated;
revoke all on function public.puesto_pasillo_pin_guardar(text), public.puesto_pasillo_iniciar(text),
  public.puesto_pasillo_cerrar(text), public.puesto_pasillo_tablero(text, text) from public, anon, authenticated;
grant execute on function public.puesto_pasillo_pin_guardar(text) to authenticated;
grant execute on function public.puesto_pasillo_iniciar(text), public.puesto_pasillo_cerrar(text),
  public.puesto_pasillo_tablero(text, text) to anon;

notify pgrst, 'reload schema';
commit;
