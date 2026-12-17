-- Los acuerdos generales son referencias, sin propagación a las fichas individuales.
alter table public.bonif_acuerdos
  add column if not exists costo numeric check (costo >= 0 and costo <= 999999999999),
  add column if not exists por_caja boolean not null default false;

create or replace function public.admin_bonif_general() returns jsonb
language plpgsql stable security definer set search_path='' as $fn$
begin
  perform public.marcial_exigir('admin.bonificaciones');
  perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones');
  return (select jsonb_build_object('edicion',a.edicion,'reglas',e.reglas,'acuerdos',
    coalesce((select jsonb_agg(to_jsonb(b)-'autor'-'destino' order by b.clave)
      from public.bonif_acuerdos b where b.destino='general'),'[]'::jsonb))
    from public.bonif_fichas_actual a join public.bonif_fichas_ediciones e using(edicion));
end $fn$;

CREATE OR REPLACE FUNCTION public.admin_bonif_panel_guardar(p_cliente uuid, p_general boolean, p_edicion text, p_producto text, p_modo text, p_iva numeric, p_lista numeric, p_lista_neta boolean, p_valor numeric, p_previa uuid, p_version uuid, p_costo numeric, p_por_caja boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  ficha public.bonif_fichas_sheet;
  cliente uuid;
  destino_nuevo text;
  rubro text:=public.gestion_key(p_producto);
  vigente uuid;
  bruto numeric;
  final numeric;
  descuento numeric;
begin
 perform public.marcial_exigir('clientes.bonif');
  perform marcial_roles.panel_exigir('admin.clientes','admin.bonificaciones','clientes.bonif');
  if p_general is distinct from (p_cliente is null) then raise exception 'Elegí una ficha'; end if;
  perform pg_advisory_xact_lock_shared(hashtext('bonificaciones_fichas_sheet'));
  if not exists(select 1 from public.bonif_fichas_actual where edicion=p_edicion) then raise exception 'La planilla cambió. Volvé a abrir Bonificaciones.'; end if;
  select * into ficha from public.bonif_fichas_sheet f where f.edicion=p_edicion and f.cliente_id=p_cliente;
  cliente:=coalesce(p_cliente,ficha.cliente_id);
  if (cliente is not null and not exists(
    select 1 from public.clientes c where c.id=cliente and c.fusionado_en is null and c.eliminado_en is null))
    then raise exception 'Ficha inexistente o inactiva'; end if;
  destino_nuevo:=coalesce('c/'||cliente,'general');
  if coalesce(rubro,'')='' or length(p_producto)>200 or p_version is null then raise exception 'Revisá el producto'; end if;
  if p_modo is null or p_modo not in ('precio','porcentaje') or p_valor is null or p_valor::text in ('NaN','Infinity','-Infinity')
    or p_lista::text in ('NaN','Infinity','-Infinity') or p_lista<=0 or p_lista>999999999999
    or (p_iva is not null and p_iva not in (10.5,21)) or ((p_lista is not null or p_lista_neta) and p_iva is null)
    then raise exception 'Revisá los importes y el IVA'; end if;
  bruto:=round(p_lista*(case when p_lista_neta then 1+p_iva/100 else 1 end),2);
  if bruto<=0 then raise exception 'La lista debe ser mayor que cero'; end if;
  if p_modo='precio' then
    if bruto is null or p_valor<=0 or p_valor>999999999999 or p_valor<>round(p_valor,2) then raise exception 'Ingresá lista y precio final con centavos'; end if;
    final:=p_valor;
    descuento:=100*(1-final/bruto);
  else
    if p_valor<0 or p_valor>=100 then raise exception 'La bonificación debe ir de 0 a menos de 100 %%'; end if;
    descuento:=p_valor;
    final:=round(bruto*(1-descuento/100),2);
    if final=0 then raise exception 'El importe final debe ser mayor que cero'; end if;
  end if;
  perform pg_advisory_xact_lock(hashtext(destino_nuevo),hashtext(rubro));
  select b.version into vigente from public.bonif_acuerdos_de(cliente,ficha.gid) b where b.clave=rubro;
  if p_general then
    select b.version into vigente from public.bonif_acuerdos b where b.destino='general' and b.clave=rubro;
  end if;
  if vigente=p_version then return; end if;
  if vigente is distinct from p_previa then raise exception 'Otra persona actualizó este producto. Volvé a abrir Bonificaciones.'; end if;
  insert into public.bonif_acuerdos(destino,clave,producto,modo,iva,lista,objetivo,porcentaje,version,autor,costo,por_caja)
    values(destino_nuevo,rubro,trim(p_producto),p_modo,p_iva,bruto,final,descuento,p_version,auth.uid(),p_costo,p_por_caja)
    on conflict(destino,clave) do update set costo=excluded.costo,por_caja=excluded.por_caja,producto=excluded.producto,modo=excluded.modo,iva=excluded.iva,lista=excluded.lista,
      objetivo=excluded.objetivo,porcentaje=excluded.porcentaje,version=excluded.version,autor=excluded.autor,modificado_en=clock_timestamp();
end $function$
;
revoke all on function public.admin_bonif_general(), public.admin_bonif_panel_guardar(uuid,boolean,text,text,text,numeric,numeric,boolean,numeric,uuid,uuid,numeric,boolean) from public,anon;
grant execute on function public.admin_bonif_general(), public.admin_bonif_panel_guardar(uuid,boolean,text,text,text,numeric,numeric,boolean,numeric,uuid,uuid,numeric,boolean) to authenticated;
