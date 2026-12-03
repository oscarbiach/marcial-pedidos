begin;
alter table public.proveedores_llegadas add column if not exists eliminado_en timestamptz,
  add column if not exists eliminado_por uuid;

create or replace function public.proveedores_llegadas_leer(p_desde date,p_hasta date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare resultado jsonb;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  if p_desde is null or p_hasta is null or p_hasta<p_desde or p_hasta-p_desde>62 then raise exception 'Período inválido'; end if;
  select coalesce(jsonb_agg(to_jsonb(x) order by x.fecha,x.proveedor),'[]'::jsonb) into resultado from (
    select l.id,l.proveedor,l.detalle,l.fecha,l.hora,l.recibido,l.version,l.fija_id,l.fecha_original,
      f.hasta as fija_hasta from public.proveedores_llegadas l
      left join public.proveedores_llegadas_fijas f on f.id=l.fija_id
      where l.fecha between p_desde and p_hasta and l.eliminado_en is null
    union all
    select md5(f.id::text||':'||d.dia::text)::uuid,f.proveedor,f.detalle,d.dia,f.hora,false,0,f.id,d.dia,f.hasta
      from public.proveedores_llegadas_fijas f
      cross join lateral (select p_desde+n as dia from generate_series(0,p_hasta-p_desde) n) d
      where d.dia>=f.inicio and (f.hasta is null or d.dia<=f.hasta)
        and (d.dia-f.inicio)%7=0
        -- Incluye excepciones eliminadas: esa entrega no debe regenerarse.
        and not exists(select 1 from public.proveedores_llegadas l where l.fija_id=f.id and l.fecha_original=d.dia)
  ) x;
  return resultado;
end $$;

create or replace function public.proveedores_llegadas_eliminar(p_id uuid,p_version integer,
 p_fija uuid default null,p_original date default null,p_eliminar boolean default true)
returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.proveedores_llegadas_fijas; l public.proveedores_llegadas;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  if p_version is null or p_version<0 or p_eliminar is null then raise exception 'Solicitud inválida'; end if;
  -- Mismo orden de bloqueo que al editar una entrega fija.
  if p_fija is not null then
    select * into f from public.proveedores_llegadas_fijas where id=p_fija for update;
    if not found or p_original is null or p_original<f.inicio or (p_original-f.inicio)%7<>0
      or p_id is distinct from md5(f.id::text||':'||p_original::text)::uuid then raise exception 'Llegada fija inválida'; end if;
  elsif p_original is not null then raise exception 'Llegada inválida'; end if;
  select * into l from public.proveedores_llegadas where id=p_id for update;
  if not found then
    if p_fija is null or p_version<>0 or not p_eliminar or (f.hasta is not null and p_original>f.hasta)
      then raise exception 'La llegada cambió. Actualizá el calendario.' using errcode='40001'; end if;
    insert into public.proveedores_llegadas(id,proveedor,detalle,fecha,hora,recibido,version,fija_id,fecha_original,eliminado_en,eliminado_por)
      values(p_id,f.proveedor,f.detalle,p_original,f.hora,false,1,p_fija,p_original,now(),auth.uid()) returning * into l;
    return jsonb_build_object('version',l.version);
  end if;
  if l.fija_id is distinct from p_fija or l.fecha_original is distinct from p_original then raise exception 'Llegada inválida'; end if;
  if l.version=p_version+1 and (l.eliminado_en is not null)=p_eliminar then return jsonb_build_object('version',l.version); end if;
  if l.version<>p_version then raise exception 'La llegada cambió. Cerrá la ficha y volvé a abrirla.' using errcode='40001'; end if;
  update public.proveedores_llegadas set eliminado_en=case when p_eliminar then now() else null end,
    eliminado_por=case when p_eliminar then auth.uid() else null end,version=version+1 where id=p_id returning * into l;
  return jsonb_build_object('version',l.version);
end $$;
revoke all on function public.proveedores_llegadas_eliminar(uuid,integer,uuid,date,boolean) from public,anon;
grant execute on function public.proveedores_llegadas_eliminar(uuid,integer,uuid,date,boolean) to authenticated;

create or replace function public.llegadas_proteger_eliminada() returns trigger
language plpgsql set search_path='' as $$
begin
  if old.eliminado_en is not null and new.eliminado_en is not distinct from old.eliminado_en then
    raise exception 'Esta llegada fue eliminada. Actualizá el calendario.' using errcode='40001';
  end if;
  return new;
end $$;
drop trigger if exists llegadas_proteger_eliminada on public.proveedores_llegadas;
create trigger llegadas_proteger_eliminada before update on public.proveedores_llegadas
  for each row execute function public.llegadas_proteger_eliminada();
commit;
