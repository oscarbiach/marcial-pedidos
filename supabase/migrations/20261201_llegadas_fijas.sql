begin;
create table public.proveedores_llegadas_fijas (
  id uuid primary key,
  proveedor text not null check(length(trim(proveedor)) between 1 and 120),
  detalle text not null default '' check(length(detalle)<=300),
  inicio date not null check(extract(isodow from inicio) between 1 and 5),
  hasta date,
  hora time,
  check(hasta is null or hasta>=inicio)
);
alter table public.proveedores_llegadas_fijas enable row level security;
revoke all on public.proveedores_llegadas_fijas from public,anon,authenticated;
grant select on public.proveedores_llegadas_fijas to authenticated;
create policy llegadas_fijas_leer on public.proveedores_llegadas_fijas for select to authenticated
using ((select public.proveedores_llegadas_acceso()));
alter table public.proveedores_llegadas add column fija_id uuid references public.proveedores_llegadas_fijas(id),
  add column fecha_original date;
alter table public.proveedores_llegadas add constraint llegada_fija_origen check((fija_id is null)=(fecha_original is null));
create unique index llegadas_fijas_excepcion on public.proveedores_llegadas(fija_id,fecha_original) where fija_id is not null;

-- Proyección semanal: no depende de abrir la app ni de una tarea programada.
-- Una excepción reemplaza su fecha original, incluso al moverla a otra semana.
create function public.proveedores_llegadas_leer(p_desde date,p_hasta date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  if p_desde is null or p_hasta is null or p_hasta<p_desde or p_hasta-p_desde>62 then raise exception 'Período inválido'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha,x.proveedor),'[]'::jsonb) into resultado from (
    select l.id,l.proveedor,l.detalle,l.fecha,l.hora,l.recibido,l.version,l.fija_id,l.fecha_original,
      f.hasta as fija_hasta from public.proveedores_llegadas l
      left join public.proveedores_llegadas_fijas f on f.id=l.fija_id
      where l.fecha between p_desde and p_hasta
    union all
    select md5(f.id::text||':'||d.dia::text)::uuid,f.proveedor,f.detalle,d.dia,f.hora,false,0,f.id,d.dia,f.hasta
      from public.proveedores_llegadas_fijas f
      cross join lateral (select p_desde+n as dia from generate_series(0,p_hasta-p_desde) n) d
      where d.dia>=f.inicio and (f.hasta is null or d.dia<=f.hasta)
        and (d.dia-f.inicio)%7=0
        and not exists(select 1 from public.proveedores_llegadas l where l.fija_id=f.id and l.fecha_original=d.dia)
  ) x;
  return resultado;
end $$;

create function public.proveedores_llegadas_fija_crear(p_id uuid,p_proveedor text,p_detalle text,p_fecha date,p_hora time)
returns void language plpgsql security definer set search_path='' as $$
declare f public.proveedores_llegadas_fijas;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  insert into public.proveedores_llegadas_fijas(id,proveedor,detalle,inicio,hora)
    values(p_id,trim(p_proveedor),trim(coalesce(p_detalle,'')),p_fecha,p_hora) on conflict(id) do nothing;
  if found then return; end if;
  select * into f from public.proveedores_llegadas_fijas where id=p_id;
  if (f.proveedor,f.detalle,f.inicio,f.hora) is distinct from (trim(p_proveedor),trim(coalesce(p_detalle,'')),p_fecha,p_hora)
    then raise exception 'La llegada fija cambió. Volvé a abrir el calendario.' using errcode='40001'; end if;
end $$;

create function public.proveedores_llegadas_fija_guardar(p_fija uuid,p_original date,p_proveedor text,p_detalle text,
 p_fecha date,p_hora time,p_recibido boolean,p_version integer,p_detener boolean default false)
returns void language plpgsql security definer set search_path='' as $$
declare f public.proveedores_llegadas_fijas; llegada uuid;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  select * into f from public.proveedores_llegadas_fijas where id=p_fija for update;
  if not found or p_original is null or p_original<f.inicio or (p_original-f.inicio)%7<>0 then raise exception 'Llegada fija inválida'; end if;
  llegada:=md5(f.id::text||':'||p_original::text)::uuid;
  if f.hasta is not null and p_original>f.hasta and not exists(select 1 from public.proveedores_llegadas where id=llegada)
    then raise exception 'Esta repetición ya se detuvo. Actualizá el calendario.' using errcode='40001'; end if;
  perform public.proveedores_llegadas_guardar(llegada,p_proveedor,p_detalle,p_fecha,p_hora,p_recibido,p_version);
  update public.proveedores_llegadas set fija_id=p_fija,fecha_original=p_original where id=llegada;
  if p_detener then
    update public.proveedores_llegadas_fijas set hasta=least(coalesce(hasta,p_original),p_original) where id=p_fija;
  end if;
end $$;
revoke all on function public.proveedores_llegadas_leer(date,date),public.proveedores_llegadas_fija_crear(uuid,text,text,date,time),
 public.proveedores_llegadas_fija_guardar(uuid,date,text,text,date,time,boolean,integer,boolean) from public,anon;
grant execute on function public.proveedores_llegadas_leer(date,date),public.proveedores_llegadas_fija_crear(uuid,text,text,date,time),
 public.proveedores_llegadas_fija_guardar(uuid,date,text,text,date,time,boolean,integer,boolean) to authenticated;
commit;
