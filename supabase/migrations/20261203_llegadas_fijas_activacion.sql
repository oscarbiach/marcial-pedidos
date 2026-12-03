begin;
-- Permite desactivar una repetición antes de su primera llegada.
alter table public.proveedores_llegadas_fijas drop constraint if exists proveedores_llegadas_fijas_check;
create or replace function public.proveedores_llegadas_fija_activar(p_id uuid,p_activo boolean,p_anterior date)
returns void language plpgsql security definer set search_path='' as $$
declare f public.proveedores_llegadas_fijas;
begin
  if not public.proveedores_llegadas_acceso() then raise exception 'Sin permiso para gestionar llegadas' using errcode='42501'; end if;
  if p_activo is null then raise exception 'Estado inválido'; end if;
  select * into f from public.proveedores_llegadas_fijas where id=p_id for update;
  if not found then raise exception 'El pedido fijo ya no existe'; end if;
  -- Idempotencia ante una respuesta perdida, sin invertir el estado al reintentar.
  if (f.hasta is null)=p_activo then return; end if;
  if f.hasta is distinct from p_anterior then raise exception 'El pedido fijo cambió. Volvé a abrir la lista.' using errcode='40001'; end if;
  update public.proveedores_llegadas_fijas set hasta=case when p_activo then null else (now() at time zone 'America/Argentina/Buenos_Aires')::date end where id=p_id;
end $$;
revoke all on function public.proveedores_llegadas_fija_activar(uuid,boolean,date) from public,anon;
grant execute on function public.proveedores_llegadas_fija_activar(uuid,boolean,date) to authenticated;
commit;
