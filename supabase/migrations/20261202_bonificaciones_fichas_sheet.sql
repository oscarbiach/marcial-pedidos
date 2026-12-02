-- Fichas de referencia privadas. Cada edición conserva los valores de su fuente.
begin;
create table if not exists public.bonif_fichas_ediciones (
  edicion text primary key, reglas jsonb not null check(jsonb_typeof(reglas)='array'),
  cargada_en timestamptz not null default now()
);
create table if not exists public.bonif_fichas_sheet (
  edicion text not null references public.bonif_fichas_ediciones, gid bigint not null,
  nombre text not null, titular text not null, cliente_id uuid references public.clientes,
  lineas jsonb not null check(jsonb_typeof(lineas)='array'),
  primary key(edicion,gid), unique(edicion,cliente_id)
);
create table if not exists public.bonif_fichas_actual (
  unica boolean primary key check(unica), edicion text not null references public.bonif_fichas_ediciones
);
alter table public.bonif_fichas_ediciones enable row level security;
alter table public.bonif_fichas_sheet enable row level security;
alter table public.bonif_fichas_actual enable row level security;
revoke all on public.bonif_fichas_ediciones,public.bonif_fichas_sheet,public.bonif_fichas_actual from public,anon,authenticated;

create or replace function public.admin_bonif_fichas_indice()
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_exigir();
  return coalesce((select jsonb_agg(jsonb_build_object('gid',f.gid,'nombre',f.nombre,'vinculada',f.cliente_id is not null) order by lower(f.nombre))
    from public.bonif_fichas_sheet f join public.bonif_fichas_actual a using(edicion)), '[]'::jsonb);
end $$;

create or replace function public.admin_bonif_ficha_sheet(p_cliente uuid default null,p_gid bigint default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  perform public.admin_exigir();
  if (p_cliente is null)=(p_gid is null) then raise exception 'Seleccioná un cliente o una ficha'; end if;
  return (select jsonb_build_object('reglas',e.reglas,'nombre',f.nombre,'titular',f.titular,'gid',f.gid,'lineas',coalesce(f.lineas,'[]'::jsonb))
    from public.bonif_fichas_actual a join public.bonif_fichas_ediciones e using(edicion)
    left join public.bonif_fichas_sheet f on f.edicion=a.edicion and (f.cliente_id=p_cliente or f.gid=p_gid));
end $$;
revoke all on function public.admin_bonif_fichas_indice(),public.admin_bonif_ficha_sheet(uuid,bigint) from public,anon,authenticated;
grant execute on function public.admin_bonif_fichas_indice(),public.admin_bonif_ficha_sheet(uuid,bigint) to authenticated;
commit;
