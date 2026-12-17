-- Se reutiliza la lectura autenticada de la hoja. Evita pedir datos a Google desde el navegador.
alter table marcial_roles.lista_control add column catalogo jsonb;

do $m$
declare src text:=pg_get_functiondef('public.bonif_recibir_lista(text,jsonb)'::regprocedure);
begin
 if strpos(src,'  with fuente as (')=0 then raise exception 'Revisar sincronización de la lista';end if;
 execute replace(src,'  with fuente as (',$body$
  with datos as (
    select f.*,count(*) over(partition by codigo,descripcion) n
    from jsonb_to_recordset(p_filas) f(codigo text,descripcion text,costo numeric,venta numeric,iva numeric,medida text)
  ), validas as (
    select descripcion,jsonb_build_object('codigo',codigo,'descripcion',descripcion,'medida',medida,
      'costo',costo,'venta',venta,'iva',iva) fila
    from datos where n=1 and codigo is not null and length(trim(descripcion)) between 1 and 200
      and medida in ('kg','unidad','caja') and iva in (10.5,21)
      and venta between 0.01 and 999999999999 and costo between 0.01 and 999999999999
  )
  update marcial_roles.lista_control set catalogo=coalesce(
    (select jsonb_agg(fila||jsonb_build_object('ref',encode(sha256(convert_to(fila::text,'UTF8')),'hex'))
      order by descripcion) from validas),'[]'::jsonb) where id;
  with fuente as ($body$);
end $m$;

create function public.admin_bonif_catalogo() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('clientes.bonif');
 perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones','clientes.bonif');
 return (select catalogo from marcial_roles.lista_control where id and recibido>now()-interval '15 minutes');
end $$;

create function public.admin_bonif_vincular(p_cliente uuid,p_edicion text,p_producto text,p_ref text,
 p_porcentaje numeric,p_por_caja boolean,p_previa uuid,p_version uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
 d text:=coalesce('c/'||p_cliente,'general');
 k text:=public.gestion_key(p_producto);
 f record;
 anterior public.bonif_acuerdos;
begin
 perform public.marcial_exigir('clientes.bonif');
 perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones','clientes.bonif');
 perform pg_advisory_xact_lock_shared(hashtext('bonificaciones_fichas_sheet'));
 perform pg_advisory_xact_lock(hashtext('bonif-vincular'),hashtext(d));
 perform pg_advisory_xact_lock(hashtext(d),hashtext(k));
 select * into anterior from public.bonif_acuerdos where destino=d and clave=k;
 if anterior.version=p_version and anterior.lista_origen is not null then return;end if;
 if anterior.lista_origen is not null then raise exception 'Este producto ya está vinculado. Volvé a abrir Bonificaciones.';end if;
 select * into f from jsonb_to_recordset(public.admin_bonif_catalogo())
   as t(ref text,codigo text,descripcion text,medida text,costo numeric,venta numeric,iva numeric)
   where t.ref=p_ref;
 if not found then raise exception 'La lista cambió o está demorada. Volvé a elegir el producto de la hoja 1.';end if;
 if exists(select from marcial_roles.lista_vinculos v where v.destino=d and v.codigo=f.codigo and v.descripcion=f.descripcion)
   then raise exception 'Ya hay una bonificación vinculada a este producto para este cliente.';end if;
 perform public.admin_bonif_panel_guardar(p_cliente,p_cliente is null,p_edicion,p_producto,
   'porcentaje',f.iva,f.venta,false,p_porcentaje,p_previa,p_version,f.costo,p_por_caja);
 insert into marcial_roles.lista_vinculos(destino,clave,codigo,descripcion,medida)
   values(d,k,f.codigo,f.descripcion,f.medida);
 update public.bonif_acuerdos set lista=f.venta,objetivo=round(f.venta*(1-p_porcentaje/100),2),
   lista_origen=concat_ws(' · ',nullif(f.codigo,''),f.descripcion,f.medida),lista_alerta=false
   where destino=d and clave=k and version=p_version;
 if not found then raise exception 'No se pudo asociar la referencia';end if;
end $$;
revoke all on function public.admin_bonif_catalogo(),public.admin_bonif_vincular(uuid,text,text,text,numeric,boolean,uuid,uuid) from public,anon;
grant execute on function public.admin_bonif_catalogo(),public.admin_bonif_vincular(uuid,text,text,text,numeric,boolean,uuid,uuid) to authenticated;
