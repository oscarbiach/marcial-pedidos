begin;

-- Dirección y pin en una única operación: todo se guarda o nada se guarda.
create or replace function public.cliente_direccion_ubicar(p_id uuid,p_anterior text,p_direccion text,
  p_latitud double precision,p_longitud double precision) returns jsonb
language plpgsql security definer set search_path=public as $$
declare c public.clientes; d text := nullif(btrim(p_direccion),'');
begin
  if auth.uid() is null or not ruta_puede_editar() then
    raise exception 'No tenés permiso para ubicar clientes' using errcode='42501';
  end if;
  if d is null or length(d)>300 then raise exception 'Escribí una dirección (hasta 300 letras)'; end if;
  if p_latitud is null or p_longitud is null or not(p_latitud between -90 and 90 and p_longitud between -180 and 180) then
    raise exception 'Confirmá el pin en el mapa';
  end if;
  select * into c from clientes where id=p_id and eliminado_en is null for update;
  if not found then raise exception 'El cliente ya no está disponible'; end if;
  if c.direccion=d and c.latitud=p_latitud and c.longitud=p_longitud and not c.ubicacion_pendiente then
    return jsonb_build_object('id',c.id,'direccion',c.direccion,'latitud',c.latitud,'longitud',c.longitud);
  end if;
  if c.direccion is distinct from p_anterior then
    raise exception 'Otro compañero cambió la dirección. Cerrá y volvé a abrir la ruta.' using errcode='40001';
  end if;
  update clientes set direccion=d,actualizado_en=clock_timestamp() where id=p_id;
  perform cliente_reubicar(p_id,p_latitud,p_longitud,d);
  return jsonb_build_object('id',p_id,'direccion',d,'latitud',p_latitud,'longitud',p_longitud);
end $$;

-- Conserva los permisos, auditoría y control de versión del panel administrador.
create or replace function public.admin_cliente_guardar_ubicacion(p_op uuid,p_id uuid,p_version timestamptz,
  p_datos jsonb,p_latitud double precision,p_longitud double precision) returns jsonb
language plpgsql security definer set search_path=public as $$
declare r jsonb; d text;
begin
  perform admin_exigir();
  if p_latitud is null or p_longitud is null or not(p_latitud between -90 and 90 and p_longitud between -180 and 180) then
    raise exception 'Confirmá el pin en el mapa';
  end if;
  r:=admin_cliente_guardar(p_op,p_id,p_version,p_datos);
  select direccion into d from clientes where id=p_id for update;
  if d is distinct from nullif(btrim(p_datos->>'direccion'),'') then
    raise exception 'La dirección cambió. Recargá el cliente.' using errcode='40001';
  end if;
  perform cliente_reubicar(p_id,p_latitud,p_longitud,d);
  return r;
end $$;
revoke all on function public.cliente_direccion_ubicar(uuid,text,text,double precision,double precision),
 public.admin_cliente_guardar_ubicacion(uuid,uuid,timestamptz,jsonb,double precision,double precision) from public,anon;
grant execute on function public.cliente_direccion_ubicar(uuid,text,text,double precision,double precision),
 public.admin_cliente_guardar_ubicacion(uuid,uuid,timestamptz,jsonb,double precision,double precision) to authenticated;
notify pgrst,'reload schema';
commit;
