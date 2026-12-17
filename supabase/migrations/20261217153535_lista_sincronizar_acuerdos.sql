-- Los acuerdos conservan el porcentaje. Se calcula sobre J, sin sumar el IVA otra vez.
create function public.bonif_recibir_lista(p_nonce text,p_filas jsonb) returns integer
language plpgsql security definer set search_path='' as $$
declare
  fallas integer; procesadas integer;
begin
  if p_nonce is null or length(p_nonce)<>64 then raise insufficient_privilege; end if;
  update marcial_roles.lista_control set reto=null where id and pedido>clock_timestamp()-interval '3 minutes'
    and reto=sha256(convert_to(p_nonce,'UTF8'));
  if not found then raise insufficient_privilege; end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) not between 1 and 12000
    then raise exception 'Lista inválida'; end if;
  perform pg_advisory_xact_lock(hashtext('bonificaciones_fichas_sheet'));
  with fuente as (
    select codigo,descripcion,count(*) n,max(costo) costo,max(venta) venta,max(iva) iva,max(medida) medida
    from jsonb_to_recordset(p_filas) as f(codigo text,descripcion text,costo numeric,venta numeric,iva numeric,medida text)
    group by codigo,descripcion
  ), cambios as (
    select v.destino,v.clave,f.venta,f.costo,f.iva,
      coalesce(f.n=1 and f.medida=v.medida and f.iva in (10.5,21) and f.venta between .01 and 999999999999
        and f.costo between .01 and 999999999999,false) ok
    from marcial_roles.lista_vinculos v left join fuente f using(codigo,descripcion)
  ), aplicados as (
    update public.bonif_acuerdos b set
      costo=case when c.ok then c.costo else b.costo end,
      lista=case when c.ok then c.venta else b.lista end,
      iva=case when c.ok then c.iva else b.iva end,
      objetivo=case when c.ok then round(c.venta*(1-b.porcentaje/100),2) else b.objetivo end,
      lista_alerta=not c.ok,version=gen_random_uuid(),modificado_en=clock_timestamp()
    from cambios c where b.destino=c.destino and b.clave=c.clave and b.lista_origen is not null and
     (b.lista_alerta is distinct from (not c.ok) or (c.ok and (b.costo,b.lista,b.iva,b.objetivo) is distinct from
       (c.costo,c.venta,c.iva,round(c.venta*(1-b.porcentaje/100),2))))
    returning 1
  )
  select count(*) filter(where not ok),count(*) into fallas,procesadas from cambios;
  update marcial_roles.lista_control set recibido=clock_timestamp(),errores=fallas where id;
  return procesadas-fallas;
end $$;
revoke all on function public.bonif_recibir_lista(text,jsonb) from public,authenticated;
grant execute on function public.bonif_recibir_lista(text,jsonb) to anon;

-- No permitir que una pestaña con una lista vieja congele o sustituya el costo.
create function marcial_roles.fijar_porcentaje_lista() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.lista_origen is not null and auth.uid() is not null then
    if new.modo='precio' then
      new.porcentaje:=100*(1-new.objetivo/old.lista);
    end if;
    new.modo:='porcentaje';new.lista:=old.lista;new.costo:=old.costo;new.iva:=old.iva;
    new.objetivo:=round(new.lista*(1-new.porcentaje/100),2);
  end if;
  return new;
end $$;
revoke all on function marcial_roles.fijar_porcentaje_lista() from public,anon,authenticated;
create trigger fijar_precio_lista before update on public.bonif_acuerdos
 for each row execute function marcial_roles.fijar_porcentaje_lista();

create function public.admin_bonif_estado_lista() returns timestamptz
language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('admin.bonificaciones');
 perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones');
 return (select recibido from marcial_roles.lista_control where id);
end $$;
revoke all on function public.admin_bonif_estado_lista() from public,anon;
grant execute on function public.admin_bonif_estado_lista() to authenticated;
