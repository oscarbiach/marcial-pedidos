begin;

-- Se conserva el punto anterior, pero deja de usarse cuando cambia la dirección.
alter table public.clientes add column if not exists ubicacion_pendiente boolean not null default false;
create or replace function public.cliente_direccion_revisar_pin() returns trigger
language plpgsql set search_path = public as $$
begin
  if lower(regexp_replace(btrim(coalesce(new.direccion,'')), '\s+', ' ', 'g'))
     is distinct from lower(regexp_replace(btrim(coalesce(old.direccion,'')), '\s+', ' ', 'g')) then
    new.ubicacion_pendiente := true;
  end if;
  return new;
end $$;
drop trigger if exists cliente_direccion_revisar_pin on public.clientes;
create trigger cliente_direccion_revisar_pin before update of direccion on public.clientes
for each row execute function public.cliente_direccion_revisar_pin();

-- Verifica la dirección que vio el operador: no ubica una dirección desactualizada.
create or replace function public.cliente_reubicar(p_id uuid, p_latitud double precision,
  p_longitud double precision, p_direccion text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c public.clientes; resultado jsonb;
begin
  if auth.uid() is null or not ruta_puede_editar() then
    raise exception 'No tenés permiso para ubicar clientes' using errcode='42501';
  end if;
  select * into c from clientes where id=p_id and eliminado_en is null for update;
  if not found then raise exception 'El cliente ya no está disponible'; end if;
  if c.direccion is distinct from p_direccion then
    raise exception 'La dirección cambió. Cerrá y volvé a abrir la ruta antes de ubicarlo.' using errcode='40001';
  end if;
  resultado := cliente_ubicar(p_id,p_latitud,p_longitud);
  update clientes set ubicacion_pendiente=false where id=p_id;
  return resultado;
end $$;
revoke all on function public.cliente_reubicar(uuid,double precision,double precision,text) from public,anon;
grant execute on function public.cliente_reubicar(uuid,double precision,double precision,text) to authenticated;

-- Impide sumar despachados incluso desde una pantalla vieja. Conserva las paradas
-- ya guardadas para que una entrega posterior no borre el historial del recorrido.
create or replace function public.ruta_no_agregar_despachados() returns trigger
language plpgsql set search_path=public as $$
declare anteriores uuid[] := '{}'; id_cliente uuid;
begin
  if tg_op='UPDATE' then anteriores := old.paradas; end if;
  for id_cliente in select unnest(new.paradas) except select unnest(anteriores) loop
    if exists(select 1 from pedidos p join clientes c on c.id=id_cliente
      where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=new.fecha
        and (p.cliente_id=id_cliente or (p.cliente_id is null and lower(btrim(p.cliente))=lower(btrim(c.nombre))))
        and p.estado='Despachado')
    and not exists(select 1 from pedidos p join clientes c on c.id=id_cliente
      where p.eliminado_en is null and p.retiro is not true and p.fecha_entrega=new.fecha
        and (p.cliente_id=id_cliente or (p.cliente_id is null and lower(btrim(p.cliente))=lower(btrim(c.nombre))))
        and p.estado='Pendiente') then
      raise exception 'Ese cliente ya tiene sus pedidos despachados. Actualizá la ruta.' using errcode='40001';
    end if;
  end loop;
  return new;
end $$;
-- AFTER evita validar el intento INSERT que ON CONFLICT descarta en cada guardado.
drop trigger if exists ruta_no_agregar_despachados on public.repartos_del_dia;
create trigger ruta_no_agregar_despachados after insert or update of paradas on public.repartos_del_dia
for each row execute function public.ruta_no_agregar_despachados();

notify pgrst,'reload schema';
commit;
