begin;

-- Las condiciones de la app se conservan al reemplazar la planilla de origen.
create table if not exists public.bonif_acuerdos (
  destino text not null,
  clave text not null,
  producto text not null,
  modo text not null check (modo in ('precio','porcentaje')),
  iva numeric check (iva in (10.5,21)),
  lista numeric check (lista > 0),
  objetivo numeric check (objetivo > 0),
  porcentaje numeric not null,
  version uuid not null,
  modificado_en timestamptz not null default now(),
  autor uuid not null,
  primary key (destino,clave)
);
alter table public.bonif_acuerdos enable row level security;
revoke all on public.bonif_acuerdos from public,anon,authenticated;

create or replace function public.bonif_acuerdos_de(c uuid,g bigint)
returns setof public.bonif_acuerdos language sql stable set search_path='' as $$
  select distinct on (b.clave) b.* from public.bonif_acuerdos b
  where b.destino in ('c/'||c,'f/'||g)
  order by b.clave,b.modificado_en desc,b.version;
$$;
revoke all on function public.bonif_acuerdos_de(uuid,bigint) from public,anon,authenticated;

create or replace function public.admin_bonif_ficha_sheet(p_cliente uuid default null,p_gid bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_exigir();
  if (p_cliente is null)=(p_gid is null) then raise exception 'Seleccioná un cliente o una ficha'; end if;
  return (select jsonb_build_object('reglas',e.reglas,'edicion',a.edicion,'nombre',coalesce(f.nombre,c.nombre),
    'titular',coalesce(f.titular,c.nombre),'gid',f.gid,'lineas',coalesce(f.lineas,'[]'::jsonb),
    'acuerdos',coalesce((select jsonb_agg(to_jsonb(b)-'autor'-'destino' order by b.clave)
      from public.bonif_acuerdos_de(c.id,f.gid) b),'[]'::jsonb))
    from public.bonif_fichas_actual a join public.bonif_fichas_ediciones e using(edicion)
    left join public.bonif_fichas_sheet f on f.edicion=a.edicion and (f.cliente_id=p_cliente or f.gid=p_gid)
    left join public.clientes c on c.id=coalesce(p_cliente,f.cliente_id)
    where c.id is not null or f.gid is not null);
end $$;

create or replace function public.admin_bonif_guardar(p_cliente uuid,p_gid bigint,p_edicion text,p_producto text,
  p_modo text,p_iva numeric,p_lista numeric,p_lista_neta boolean,p_valor numeric,p_previa uuid,p_version uuid)
returns void language plpgsql security definer set search_path='' as $$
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
  perform public.admin_exigir();
  if (p_cliente is null)=(p_gid is null) then raise exception 'Elegí una ficha'; end if;
  perform pg_advisory_xact_lock_shared(hashtext('bonificaciones_fichas_sheet'));
  if not exists(select 1 from public.bonif_fichas_actual where edicion=p_edicion) then raise exception 'La planilla cambió. Volvé a abrir la ficha.'; end if;
  select * into ficha from public.bonif_fichas_sheet f where f.edicion=p_edicion and (f.cliente_id=p_cliente or f.gid=p_gid);
  cliente:=coalesce(p_cliente,ficha.cliente_id);
  if (p_gid is not null and ficha.gid is null) or (cliente is not null and not exists(
    select 1 from public.clientes c where c.id=cliente and c.fusionado_en is null and c.eliminado_en is null))
    then raise exception 'Ficha inexistente o inactiva'; end if;
  destino_nuevo:=coalesce('c/'||cliente,'f/'||ficha.gid);
  if rubro='' or length(p_producto)>200 or p_version is null then raise exception 'Revisá el producto'; end if;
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
  if vigente=p_version then return; end if;
  if vigente is distinct from p_previa then raise exception 'Otra persona actualizó este producto. Volvé a abrir la ficha.'; end if;
  insert into public.bonif_acuerdos(destino,clave,producto,modo,iva,lista,objetivo,porcentaje,version,autor)
    values(destino_nuevo,rubro,trim(p_producto),p_modo,p_iva,bruto,final,descuento,p_version,auth.uid())
    on conflict(destino,clave) do update set producto=excluded.producto,modo=excluded.modo,iva=excluded.iva,lista=excluded.lista,
      objetivo=excluded.objetivo,porcentaje=excluded.porcentaje,version=excluded.version,autor=excluded.autor,modificado_en=clock_timestamp();
end $$;

create or replace function public.admin_clientes_con_bonif()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_exigir();
  return (with candidatas as (
    select f.cliente_id as cliente,public.gestion_key(r->>'producto') as clave,(r->>'porcentaje')::numeric as porcentaje,
      case r->>'tipo' when 'manual' then 1 else 2 end prioridad,r->>'fecha' fecha,(r->>'fila')::int fila
    from public.bonif_fichas_actual a join public.bonif_fichas_sheet f using(edicion)
    cross join lateral jsonb_array_elements(f.lineas) r
    where f.cliente_id is not null and r->>'tipo' in ('manual','historial')
    union all
    select c.id,b.clave,b.porcentaje,0,null,0 from public.clientes c
    left join public.bonif_fichas_sheet f on f.cliente_id=c.id and f.edicion=(select edicion from public.bonif_fichas_actual)
    cross join lateral public.bonif_acuerdos_de(c.id,f.gid) b
  ), actuales as (
    select distinct on(cliente,clave) cliente,porcentaje from candidatas order by cliente,clave,prioridad,fecha desc,fila desc
  ) select coalesce(jsonb_agg(distinct cliente),'[]'::jsonb) from actuales where porcentaje>0);
end $$;

revoke all on function public.admin_bonif_guardar(uuid,bigint,text,text,text,numeric,numeric,boolean,numeric,uuid,uuid),
 public.admin_clientes_con_bonif() from public,anon,authenticated;
grant execute on function public.admin_bonif_guardar(uuid,bigint,text,text,text,numeric,numeric,boolean,numeric,uuid,uuid),
 public.admin_clientes_con_bonif() to authenticated;
notify pgrst, 'reload schema';
commit;
