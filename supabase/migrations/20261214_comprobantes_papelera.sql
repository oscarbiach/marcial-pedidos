begin;
alter table public.marcial_comprobantes add column eliminado_en timestamptz;
grant update(eliminado_en) on public.marcial_comprobantes to authenticated;
commit;
