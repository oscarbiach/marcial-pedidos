begin;
create table public.comprobantes_revisiones(
 id uuid primary key default gen_random_uuid(),
 dia date not null,
 creado timestamptz not null default now(),
 autor uuid not null default auth.uid(),
 anterior uuid references public.comprobantes_revisiones(id),
 estado text not null check(estado in ('Incompleto','Pendiente','Completo')),
 chats integer not null check(chats>=0),
 hallados integer not null check(hallados>=0),
 incidencias integer not null check(incidencias>=0),
 nota text not null default '' check(length(nota)<=1500),
 semanal boolean not null default false,
 cotejado boolean not null default false,
 unique nulls not distinct(dia,anterior),
 check(estado='Completo' or length(trim(nota))>0),
 check(estado<>'Completo' or (incidencias=0 and cotejado and chats>0 and dia<(creado at time zone 'America/Argentina/Buenos_Aires')::date)),
 check(dia<=(creado at time zone 'America/Argentina/Buenos_Aires')::date)
);
alter table public.comprobantes_revisiones enable row level security;
revoke all on public.comprobantes_revisiones from public,anon,authenticated;
grant select,insert(dia,anterior,estado,chats,hallados,incidencias,nota,semanal,cotejado) on public.comprobantes_revisiones to authenticated;
create policy revisiones_ver on public.comprobantes_revisiones for select to authenticated using(public.stock_es_admin());
create policy revisiones_crear on public.comprobantes_revisiones for insert to authenticated with check(public.stock_es_admin());
create function public.validar_revision_marcial() returns trigger language plpgsql set search_path='' as $$
begin
 if new.anterior is not null and not exists(select 1 from public.comprobantes_revisiones where id=new.anterior and dia=new.dia) then raise exception 'Revisión anterior inválida'; end if;
 if new.estado='Completo' and (select count(*)<>new.hallados or coalesce(bool_or(revisar),false) from public.marcial_comprobantes where recibido=new.dia and eliminado_en is null) then raise exception 'Hay diferencias o comprobantes por revisar'; end if;
 return new;
end $$;
create trigger validar_revision before insert on public.comprobantes_revisiones for each row execute function public.validar_revision_marcial();
commit;
