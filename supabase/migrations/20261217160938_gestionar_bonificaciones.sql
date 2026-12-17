-- Acciones por cliente. Una referencia retirada tampoco debe reaparecer desde la edición importada.
create function public.admin_bonif_gestionar(p_cliente uuid,p_edicion text,p_producto text,p_previa uuid,
 p_version uuid,p_accion text,p_ref text default null,p_porcentaje numeric default null,
 p_por_caja boolean default null,p_nombre text default null)
returns void language plpgsql security definer set search_path='' as $$
declare
 d text:=coalesce('c/'||p_cliente,'general');
 k text:=public.gestion_key(p_producto);
 nuevo text:=public.gestion_key(p_nombre);
 a public.bonif_acuerdos;
 f public.bonif_fichas_sheet;
begin
 perform public.marcial_exigir('clientes.bonif');
 perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones','clientes.bonif');
 if p_accion is null or p_accion not in ('eliminar','desvincular','cambiar') or p_version is null or coalesce(k,'')='' then raise exception 'Acción inválida';end if;
 perform pg_advisory_xact_lock_shared(hashtext('bonificaciones_fichas_sheet'));
 perform pg_advisory_xact_lock(hashtext('bonif-vincular'),hashtext(d));
 perform pg_advisory_xact_lock(hashtext(d),hashtext(k));
 if not exists(select from public.bonif_fichas_actual where edicion=p_edicion) then raise exception 'La lista cambió. Volvé a abrir Bonificaciones.';end if;
 if p_cliente is not null then
  if not exists(select from public.clientes where id=p_cliente and eliminado_en is null and fusionado_en is null) then raise exception 'Cliente inactivo';end if;
  select * into f from public.bonif_fichas_sheet where cliente_id=p_cliente and edicion=p_edicion for update;
 end if;
 select * into a from public.bonif_acuerdos where destino=d and clave=k for update;
 if p_accion='cambiar' and exists(select from public.bonif_acuerdos where destino=d and clave=nuevo and version=p_version) then return;end if;
 if p_accion='desvincular' and a.version=p_version and a.lista_origen is null then return;end if;
 if a.version is distinct from p_previa then raise exception 'El acuerdo cambió. Volvé a abrir Bonificaciones.';end if;
 if p_accion<>'eliminar' and a.lista_origen is null then raise exception 'El producto no está vinculado';end if;
 delete from marcial_roles.lista_vinculos where destino=d and clave=k;
 if p_accion='desvincular' then
  update public.bonif_acuerdos set lista_origen=null,lista_alerta=null,autor=auth.uid(),version=p_version,modificado_en=clock_timestamp()
   where destino=d and clave=k;
  return;
 end if;
 if p_accion='cambiar' then
  if coalesce(nuevo,'')='' then raise exception 'Falta el nombre del producto';end if;
  perform pg_advisory_xact_lock(hashtext(d),hashtext(nuevo));
  if nuevo<>k and (exists(select from public.bonif_acuerdos where destino=d and clave=nuevo) or
      exists(select from jsonb_array_elements(f.lineas) x where public.gestion_key(x->>'producto')=nuevo))
   then raise exception 'Ese producto ya tiene una bonificación.';end if;
 end if;
 delete from public.bonif_acuerdos where destino=d and clave=k;
 if f.gid is not null then
  delete from public.bonif_acuerdos where destino='f/'||f.gid and clave=k;
  update public.bonif_fichas_sheet set lineas=coalesce((select jsonb_agg(x order by i)
   from jsonb_array_elements(f.lineas) with ordinality t(x,i)
   where public.gestion_key(x->>'producto') is distinct from k),'[]'::jsonb)
  where edicion=p_edicion and cliente_id=p_cliente;
 end if;
 if p_accion='cambiar' then
  perform public.admin_bonif_vincular(p_cliente,p_edicion,p_nombre,p_ref,p_porcentaje,p_por_caja,null,p_version);
 end if;
end $$;
revoke all on function public.admin_bonif_gestionar(uuid,text,text,uuid,uuid,text,text,numeric,boolean,text) from public,anon;
grant execute on function public.admin_bonif_gestionar(uuid,text,text,uuid,uuid,text,text,numeric,boolean,text) to authenticated;
