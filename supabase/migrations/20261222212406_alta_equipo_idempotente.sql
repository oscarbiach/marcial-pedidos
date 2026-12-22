create or replace function marcial_roles.alta_equipo() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  meta jsonb := new.raw_app_meta_data->'equipo';
  actor uuid := (meta->>'autor')::uuid;
  rol uuid := (meta->>'puesto')::uuid;
  v bigint := (meta->>'version')::bigint;
begin
  if exists (select 1 from marcial_roles.cuentas where usuario = new.id) then
    return new;
  end if;
  perform public.equipo_operar('alta', actor, rol, v, meta->>'nombre');
  insert into marcial_roles.cuentas(usuario, nombre, nueva) values(new.id, meta->>'nombre', true);
  insert into marcial_roles.asignacion(usuario, puesto, excepciones) values(new.id, rol, '{}');
  update marcial_roles.control set version = v + 1 where id;
  insert into marcial_roles.historial(version, autor, tipo, destino, antes, despues)
  values(v + 1, actor, 'alta_usuario', new.id, '{}', meta);
  return new;
end $$;
revoke all on function marcial_roles.alta_equipo() from public, anon, authenticated;
