begin;

create function public.puesto_pasillo_operativo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from auth.users
    where id = auth.uid() and email = 'pasillo@usuarios.marcial.invalid'
      and raw_app_meta_data->>'marcial_perfil' = 'pasillo'
  )
$$;

insert into public.notas_acceso (user_id, nombre)
select id, 'PASILLO' from auth.users
where email = 'pasillo@usuarios.marcial.invalid' and raw_app_meta_data->>'marcial_perfil' = 'pasillo'
on conflict (user_id) do update set nombre = excluded.nombre;

insert into public.seg_usuarios (user_id, nombre, ve_todo)
select id, 'PASILLO', true from auth.users
where email = 'pasillo@usuarios.marcial.invalid' and raw_app_meta_data->>'marcial_perfil' = 'pasillo'
on conflict (user_id) do update set nombre = excluded.nombre, ve_todo = excluded.ve_todo;

create or replace function public.seg_es_gestor() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.stock_es_admin(), false)
    or (public.seg_es_ve_todo() and not public.puesto_pasillo_operativo())
$$;

create or replace function public.proveedores_llegadas_acceso() returns boolean
language sql stable set search_path = '' as $$
  select public.puesto_pasillo_operativo() or coalesce(auth.uid() in (
    'dbcd0e59-fc02-4c23-b1d6-aba342da21e8'::uuid,
    'e3e52cc0-d8e3-41e0-a641-26e33ffbcde6'::uuid,
    'b8b830b5-2268-4e92-897e-36f8f74135ea'::uuid
  ), false)
$$;

-- Mantener las versiones instaladas de las funciones de reparto y sus reglas.
do $migration$
declare
  firma regprocedure;
  definicion text;
  regla text;
begin
  foreach firma in array array[
    'public.prep_mover(text,text,integer,text)'::regprocedure,
    'public.prep_confirmar(text,text,text,text,boolean)'::regprocedure,
    'public.prep_cargar(text,text,text)'::regprocedure,
    'public.prep_revisar_peso(text,bigint,boolean,numeric,text,text)'::regprocedure,
    'public.despachar_con_faltantes(text[],jsonb,text)'::regprocedure
  ] loop
    definicion := pg_get_functiondef(firma);
    regla := substring(definicion from 'if p_quien is null or p_quien not in \([^)]*\)');
    if regla is null then
      raise exception 'No se reconoce la validación de operadores de %', firma;
    end if;
    execute replace(definicion, regla, replace(left(regla, -1),
      'if p_quien is null or', 'if p_quien is null or (p_quien = ''PASILLO'') <> public.puesto_pasillo_operativo() or')
      || ',''PASILLO'')');
  end loop;
end
$migration$;

create function public.puesto_pasillo_validar_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare validacion jsonb;
begin
  -- Comparte la ventana de intentos con el inicio de sesión anterior.
  validacion := public.puesto_pasillo_iniciar(p_pin);
  if (validacion->>'ok')::boolean then
    perform public.puesto_pasillo_cerrar(validacion->>'clave');
  end if;
  return validacion - 'clave';
end;
$$;

create function public.puesto_pasillo_kiosco() returns text
language plpgsql security definer set search_path = '' as $$
declare clave text;
begin
  if not public.puesto_pasillo_operativo() then
    raise exception 'El kiosco corresponde a PASILLO' using errcode = '42501';
  end if;
  clave := encode(extensions.gen_random_bytes(32), 'hex');
  delete from puesto_pasillo_privado.sesiones where vence <= now();
  insert into puesto_pasillo_privado.sesiones (hash, vence)
    values (sha256(convert_to(clave, 'UTF8')), now() + interval '180 days');
  return clave;
end;
$$;

create or replace function public.puesto_pasillo_pin_guardar(p_pin text) returns void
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
  delete from puesto_pasillo_privado.sesiones where vence > now();
  delete from auth.sessions s using auth.users u
    where s.user_id = u.id and u.email = 'pasillo@usuarios.marcial.invalid'
      and u.raw_app_meta_data->>'marcial_perfil' = 'pasillo';
end;
$$;

revoke all on function public.puesto_pasillo_operativo(), public.puesto_pasillo_kiosco(),
  public.puesto_pasillo_validar_pin(text) from public, anon, authenticated;
grant execute on function public.puesto_pasillo_operativo(), public.puesto_pasillo_kiosco() to authenticated;
grant execute on function public.puesto_pasillo_validar_pin(text) to service_role;

notify pgrst, 'reload schema';
commit;
