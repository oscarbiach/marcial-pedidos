begin;
-- Conserva los nombres para próximas cargas, incluso al corregir una llegada.
create table if not exists public.llegadas_proveedores (
  clave text primary key,
  nombre text not null check(length(trim(nombre)) between 1 and 120)
);
alter table public.llegadas_proveedores enable row level security;
revoke all on public.llegadas_proveedores from public,anon,authenticated;
grant select on public.llegadas_proveedores to authenticated;
drop policy if exists llegadas_proveedores_leer on public.llegadas_proveedores;
create policy llegadas_proveedores_leer on public.llegadas_proveedores for select to authenticated
  using ((select public.proveedores_llegadas_acceso()));

insert into public.llegadas_proveedores(clave,nombre)
select lower(trim(proveedor)),min(trim(proveedor)) from (
  select proveedor from public.proveedores_llegadas
  union all select proveedor from public.proveedores_llegadas_fijas
) p group by lower(trim(proveedor)) on conflict(clave) do nothing;

create or replace function public.llegadas_proveedor_recordar() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into public.llegadas_proveedores(clave,nombre) values(lower(trim(new.proveedor)),trim(new.proveedor))
    on conflict(clave) do nothing;
  return new;
end $$;
revoke all on function public.llegadas_proveedor_recordar() from public,anon,authenticated;
drop trigger if exists llegada_recordar_proveedor on public.proveedores_llegadas;
create trigger llegada_recordar_proveedor after insert or update of proveedor on public.proveedores_llegadas
  for each row execute function public.llegadas_proveedor_recordar();
drop trigger if exists llegada_fija_recordar_proveedor on public.proveedores_llegadas_fijas;
create trigger llegada_fija_recordar_proveedor after insert or update of proveedor on public.proveedores_llegadas_fijas
  for each row execute function public.llegadas_proveedor_recordar();

-- Espacio para varios productos, manteniendo los pedidos anteriores sin convertirlos.
alter table public.proveedores_llegadas drop constraint if exists proveedores_llegadas_detalle_check;
alter table public.proveedores_llegadas add constraint proveedores_llegadas_detalle_check check(length(detalle)<=3000);
alter table public.proveedores_llegadas_fijas drop constraint if exists proveedores_llegadas_fijas_detalle_check;
alter table public.proveedores_llegadas_fijas add constraint proveedores_llegadas_fijas_detalle_check check(length(detalle)<=3000);
commit;
