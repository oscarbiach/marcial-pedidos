begin;
-- Ubicar después de cargar: nunca modifica la dirección habitual ni el texto
-- histórico del pedido. Usa los mismos permisos de quienes administran la ruta.
create or replace function public.cliente_destino_ubicar(p_id uuid,p_anterior text,p_latitud double precision,p_longitud double precision)
returns jsonb language plpgsql security definer set search_path=public as $$
declare d public.cliente_direcciones;
begin
 if auth.uid() is null or not ruta_puede_editar() then raise exception 'No tenés permiso para ubicar destinos' using errcode='42501';end if;
 if p_latitud is null or p_longitud is null or not(p_latitud between -90 and 90 and p_longitud between -180 and 180) then raise exception 'Confirmá el pin en el mapa';end if;
 select * into d from cliente_direcciones where id=p_id for update;
 if not found or not exists(select 1 from clientes where id=d.cliente_id and eliminado_en is null) then raise exception 'El destino ya no está disponible';end if;
 if d.direccion is distinct from p_anterior then raise exception 'La dirección cambió. Actualizá el mapa.' using errcode='40001';end if;
 update cliente_direcciones set latitud=p_latitud,longitud=p_longitud where id=p_id;
 return jsonb_build_object('id',p_id,'direccion',d.direccion,'latitud',p_latitud,'longitud',p_longitud);
end $$;
revoke all on function public.cliente_destino_ubicar(uuid,text,double precision,double precision) from public,anon;
grant execute on function public.cliente_destino_ubicar(uuid,text,double precision,double precision) to authenticated;
notify pgrst,'reload schema';
commit;
