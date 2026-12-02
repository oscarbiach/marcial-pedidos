begin;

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

  -- Las sesiones vencidas ya no autorizan consultas y se limpian al iniciar.
  delete from puesto_pasillo_privado.sesiones where vence > now();
end;
$$;

notify pgrst, 'reload schema';
commit;
