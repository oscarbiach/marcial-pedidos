begin;
create table public.marcial_comprobantes (
  registro uuid primary key default gen_random_uuid(),
  transaccion text check (transaccion is null or btrim(transaccion) <> ''),
  cliente text, importe numeric(16,2) check (importe > 0),
  moneda text check (moneda ~ '^[A-Z]{3}$'), fecha date, hora time,
  ordenante text, destinatario text, origen text, destino text,
  recibido date not null, chat text, otros text,
  revisar boolean not null default true,
  archivos text[] not null check (cardinality(archivos) between 1 and 12),
  creado timestamptz not null default now(), autor uuid not null default auth.uid(),
  version integer not null default 1,
  check (revisar or (transaccion is not null and importe is not null and fecha is not null and moneda is not null and nullif(trim(cliente),'') is not null))
);
create unique index comprobantes_id_unico on public.marcial_comprobantes (upper(regexp_replace(transaccion,'[[:space:]]','','g')));
create index comprobantes_dia on public.marcial_comprobantes (recibido desc,registro);
alter table public.marcial_comprobantes enable row level security;
revoke all on public.marcial_comprobantes from public,anon,authenticated;
grant select,insert(transaccion,cliente,importe,moneda,fecha,hora,ordenante,destinatario,origen,destino,recibido,chat,otros,revisar,archivos),
update(transaccion,cliente,importe,moneda,fecha,hora,ordenante,destinatario,origen,destino,recibido,chat,otros,revisar,version) on public.marcial_comprobantes to authenticated;
create policy comprobantes_admin on public.marcial_comprobantes for all to authenticated using (public.stock_es_admin()) with check (public.stock_es_admin());
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('marcial-comprobantes','marcial-comprobantes',false,15728640,array['image/jpeg','image/png','image/webp','application/pdf']);
create policy comprobantes_ver on storage.objects for select to authenticated using (bucket_id='marcial-comprobantes' and public.stock_es_admin());
create policy comprobantes_subir on storage.objects for insert to authenticated with check (bucket_id='marcial-comprobantes' and public.stock_es_admin() and name ~ '^[a-f0-9]{64}[.](pdf|jpg|png|webp)$');
create function public.comprobantes_validar() returns trigger language plpgsql set search_path='' as $$
declare ruta text;
begin
 if tg_op='UPDATE' then new.version := old.version+1; return new; end if;
 for ruta in select distinct unnest(new.archivos) order by 1 loop
   perform pg_advisory_xact_lock(hashtextextended(ruta,0));
   if not exists(select 1 from storage.objects where bucket_id='marcial-comprobantes' and name=ruta) then raise exception 'Archivo ausente'; end if;
   if exists(select 1 from public.marcial_comprobantes where ruta=any(archivos)) then raise exception 'Archivo ya registrado' using errcode='23505'; end if;
 end loop;
 return new;
end $$;
create trigger comprobantes_validar before insert or update on public.marcial_comprobantes for each row execute function public.comprobantes_validar();
commit;
