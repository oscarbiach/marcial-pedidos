begin;
set local lock_timeout='5s';

-- Una excepción explícita prevalece sobre el puesto. Sin regla se conserva el acceso previo.
create function public.marcial_ver_comprobantes() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((marcial_roles.efectivos(auth.uid())->>'menu.comprobantes')::boolean,
                  public.stock_es_admin(),false)
$$;
revoke all on function public.marcial_ver_comprobantes() from public,anon;
grant execute on function public.marcial_ver_comprobantes() to authenticated;

alter policy comprobantes_admin on public.marcial_comprobantes
  using ((select public.marcial_ver_comprobantes()))
  with check ((select public.marcial_ver_comprobantes()));
alter policy revisiones_ver on public.comprobantes_revisiones
  using ((select public.marcial_ver_comprobantes()));
alter policy revisiones_crear on public.comprobantes_revisiones
  with check ((select public.marcial_ver_comprobantes()) and (select public.marcial_puede('comprobantes.revisar')));
alter policy comprobantes_ver on storage.objects
  using (bucket_id='marcial-comprobantes' and (select public.marcial_ver_comprobantes()));
alter policy comprobantes_subir on storage.objects
  with check (bucket_id='marcial-comprobantes' and (select public.marcial_ver_comprobantes())
    and (select public.marcial_puede('comprobantes.crear')) and name ~ '^[a-f0-9]{64}[.](pdf|jpg|png|webp)$');

create or replace function public.proveedores_llegadas_acceso() returns boolean
language sql stable security definer set search_path='' as $$
  select coalesce((marcial_roles.efectivos(auth.uid())->>'menu.llegadas')::boolean,
    public.puesto_pasillo_operativo() or auth.uid() in (
      'dbcd0e59-fc02-4c23-b1d6-aba342da21e8'::uuid,
      'e3e52cc0-d8e3-41e0-a641-26e33ffbcde6'::uuid,
      'b8b830b5-2268-4e92-897e-36f8f74135ea'::uuid
    ),false)
$$;

-- El mapa de consulta filtra en origen. No concede edición de rutas ni de ubicaciones.
create function public.marcial_mapa_cartera() returns jsonb
language sql stable security invoker set search_path='' as $$
  select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) from (
    select c.id,c.nombre,c.direccion,c.latitud,c.longitud,c.ubicacion_pendiente
    from public.clientes c where (select public.marcial_puede('menu.mapa'))
      and c.eliminado_en is null and public.seg_puede_cliente(c.id) order by c.nombre
  ) f
$$;
revoke all on function public.marcial_mapa_cartera() from public,anon;
grant execute on function public.marcial_mapa_cartera() to authenticated;
notify pgrst,'reload schema';
commit;
