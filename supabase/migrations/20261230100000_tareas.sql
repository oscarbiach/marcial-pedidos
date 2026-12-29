-- Tareas: cosas para hacer una vez, cosas fijas que vuelven solas y responsabilidades de cada puesto.
-- Va sobre la base con Feteo ya publicado. No necesita los otros módulos. Se deshace con docs/tareas-deshacer.sql.
-- Solo agrega: no cambia pedidos, productos, clientes ni Notas. Arranca apagado para todos: se prende por persona en Administración.
-- Todo se lee y se escribe por funciones: las tablas quedan cerradas. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde
do $$ begin if to_regprocedure('public.op_hoy()') is null then raise exception 'Primero va el archivo de Feteo'; end if; end $$;

-- ── Permisos ──────────────────────────────────────────────────────
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.tareas','Tareas',null,'Ver sus tareas, marcarlas como hechas y anotarse otras',false),
 ('tareas.dar','Dar tareas a otros',null,'Cargarle tareas al equipo y ver qué hizo cada uno',false)
on conflict (clave) do nothing;
-- Lo que un administrador ya haya elegido se respeta.
update marcial_roles.puesto set reglas='{"menu.tareas":false,"tareas.dar":false}'::jsonb||reglas where not reglas ?& array['menu.tareas','tareas.dar'];
update marcial_roles.control set version=version+1 where id;

-- ── Tablas ────────────────────────────────────────────────────────
-- una: para una fecha (dia). fija: vuelve los días elegidos (dias, 1 es lunes) desde una fecha (dia). puesto: siempre a la vista de quien tenga ese puesto, sin «Listo».
create table if not exists public.tareas(
 id uuid primary key, texto text not null, tipo text not null check(tipo in ('una','fija','puesto')),
 persona uuid, puesto uuid references marcial_roles.puesto on delete cascade, dia date, dias smallint[],
 usuario uuid not null, autor text not null, creado_en timestamptz not null default now(),
 actualizado_en timestamptz not null default now(), actualizado_por text, version integer not null default 1, eliminado_en timestamptz,
 check(case tipo when 'puesto' then puesto is not null and persona is null and dia is null else persona is not null and puesto is null and dia is not null end),
 check((tipo='fija')=(dias is not null)), check(cardinality(dias)>0 and dias<@array[1,2,3,4,5,6,7]::smallint[]));
create index if not exists tareas_persona on public.tareas(persona) where eliminado_en is null;
create index if not exists tareas_puesto on public.tareas(puesto) where puesto is not null;
-- dia: a qué día corresponde. Una sola vez por tarea y día, aunque se toque «Listo» de nuevo. Guarda el texto de ese momento.
create table if not exists public.tareas_hechas(
 tarea uuid not null references public.tareas on delete cascade, dia date not null, texto text not null,
 persona uuid not null, autor text not null, hecha_en timestamptz not null default now(), primary key(tarea,dia));
create index if not exists tareas_hechas_persona on public.tareas_hechas(persona,hecha_en desc);
-- Aviso en vivo: viaja solo un número. Quien ya lo tiene no vuelve a consultar.
create table if not exists public.tareas_pulso(id smallint primary key check(id=1), revision bigint not null);
insert into public.tareas_pulso values(1,1) on conflict (id) do nothing;

alter table public.tareas enable row level security;
alter table public.tareas_hechas enable row level security;
alter table public.tareas_pulso enable row level security;
revoke all on public.tareas,public.tareas_hechas,public.tareas_pulso from public,anon,authenticated;
grant select on public.tareas_pulso to authenticated;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists tareas_pulso_ver on public.tareas_pulso;
create policy tareas_pulso_ver on public.tareas_pulso for select to authenticated using((select public.marcial_puede('menu.tareas')));
do $$ begin
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='tareas_pulso') then
  alter publication supabase_realtime add table public.tareas_pulso;
 end if;
end $$;
create or replace function public.tareas_avisar() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select from cambiados) then update public.tareas_pulso set revision=revision+1 where id=1; end if;
 return null;
end $$;
do $$ declare t text; begin
 foreach t in array array['tareas','tareas_hechas'] loop
  execute format('drop trigger if exists tareas_avisar_alta on public.%I',t);
  execute format('create trigger tareas_avisar_alta after insert on public.%I referencing new table as cambiados for each statement execute function public.tareas_avisar()',t);
  execute format('drop trigger if exists tareas_avisar_cambio on public.%I',t);
  execute format('create trigger tareas_avisar_cambio after update on public.%I referencing new table as cambiados for each statement execute function public.tareas_avisar()',t);
  execute format('drop trigger if exists tareas_avisar_baja on public.%I',t);
  execute format('create trigger tareas_avisar_baja after delete on public.%I referencing old table as cambiados for each statement execute function public.tareas_avisar()',t);
 end loop;
end $$;

-- ── Ayudas, solo para adentro ─────────────────────────────────────
-- La última vez que tocaba una fija, mirando una semana para atrás. Así, la de los lunes que no se hizo se ve hasta el domingo, y una de todos los días no se amontona.
create or replace function public.tarea_toca(dias smallint[],desde date,h date) returns date language sql immutable set search_path='' as $$
 select max(h-n) from generate_series(0,6) n where h-n>=desde and extract(isodow from h-n)::smallint=any(dias) $$;
create or replace function public.tarea_json(t public.tareas) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',t.id,'version',t.version,'texto',t.texto,'tipo',t.tipo,'persona',t.persona,'puesto',t.puesto,'dia',t.dia,'dias',t.dias,'autor',t.autor,'propia',t.persona is not null and t.usuario=t.persona) $$;
create or replace function public.tareas_faltan(u uuid,h date) returns table(t public.tareas,toca date) language sql stable set search_path='' as $$
 select t,x.toca from public.tareas t cross join lateral (select case t.tipo when 'una' then t.dia else public.tarea_toca(t.dias,t.dia,h) end toca) x
 where t.persona=u and t.eliminado_en is null and x.toca is not null
  and not exists(select from public.tareas_hechas e where e.tarea=t.id and e.dia=x.toca) $$;
create or replace function public.tareas_de(u uuid,h date) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object(
  'faltan',coalesce((select jsonb_agg(public.tarea_json(f.t)||jsonb_build_object('toca',f.toca) order by f.toca,(f.t).creado_en) from public.tareas_faltan(u,h) f),'[]'),
  'hechas',coalesce((select jsonb_agg(jsonb_build_object('id',e.tarea,'dia',e.dia,'texto',e.texto,'hecha_en',e.hecha_en) order by e.hecha_en desc) from public.tareas_hechas e
   where e.persona=u and e.hecha_en>=h::timestamp at time zone 'America/Argentina/Buenos_Aires'),'[]'),
  'fijas',coalesce((select jsonb_agg(public.tarea_json(t) order by t.creado_en) from public.tareas t where t.persona=u and t.tipo='fija' and t.eliminado_en is null),'[]')) $$;
create or replace function public.tareas_puesto(p uuid) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(public.tarea_json(t) order by t.creado_en),'[]') from public.tareas t where t.puesto=p and t.eliminado_en is null $$;
create or replace function public.tareas_prendido(u uuid) returns boolean language sql stable set search_path='' as $$
 select exists(select from marcial_roles.cuentas where usuario=u and baja is null) and coalesce((marcial_roles.efectivos(u)->>'menu.tareas')::boolean,false) $$;
-- Para la campanita: cuántas hay para hoy y cuál fue la última que le dieron.
create or replace function public.tareas_resumir(u uuid,h date) returns jsonb language sql stable set search_path='' as $$
 with f as (select (t).texto,(t).creado_en,(t).autor,(t).usuario,toca from public.tareas_faltan(u,h))
 select jsonb_build_object('hoy',h,'revision',(select revision from public.tareas_pulso),
  'atrasadas',(select count(*) from f where toca<h),'para_hoy',(select count(*) from f where toca=h),
  'textos',coalesce((select jsonb_agg(texto order by toca,creado_en) from (select * from f where toca<=h order by toca,creado_en limit 2) x),'[]'),
  'ultima',(select jsonb_build_object('texto',texto,'autor',autor,'en',creado_en) from f where usuario<>u order by creado_en desc limit 1)) $$;

-- ── Funciones ─────────────────────────────────────────────────────
create or replace function public.tareas_resumen() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas'); return public.tareas_resumir(auth.uid(),public.op_hoy());
end $$;

create or replace function public.tareas_leer(p_equipo boolean default false) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare u uuid:=auth.uid(); h date:=public.op_hoy(); r jsonb;
begin
 if u is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas');
 r:=jsonb_build_object('hoy',h,'equipo',p_equipo,'resumen',public.tareas_resumir(u,h));
 if not p_equipo then
  return r||public.tareas_de(u,h)||jsonb_build_object('puesto',(select jsonb_build_object('nombre',p.nombre,'tareas',public.tareas_puesto(p.id)) from marcial_roles.asignacion a join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u));
 end if;
 perform public.marcial_exigir('tareas.dar');
 -- Quien tiene el módulo prendido. Si se lo apagaron y le quedó algo sin hacer, también se ve, para poder pasárselo a otro.
 return r||(with c as materialized (select usuario id,public.tareas_prendido(usuario) prendido from marcial_roles.cuentas where usuario<>u),
  p as (select c.id,c.prendido,public.auditoria_usuario(c.id) nombre,a.puesto from c left join marcial_roles.asignacion a on a.usuario=c.id
   where c.prendido or exists(select from public.tareas t where t.persona=c.id and t.eliminado_en is null and (t.tipo='fija' or not exists(select from public.tareas_hechas e where e.tarea=t.id and e.dia=t.dia))))
  select jsonb_build_object(
   'personas',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'nombre',p.nombre,'prendido',p.prendido,'puesto',p.puesto)||public.tareas_de(p.id,h) order by p.nombre) from p),'[]'),
   'puestos',coalesce((select jsonb_agg(jsonb_build_object('id',q.id,'nombre',q.nombre,'tareas',public.tareas_puesto(q.id)) order by q.nombre) from marcial_roles.puesto q
     where exists(select from p where p.puesto=q.id and p.prendido) or exists(select from public.tareas t where t.puesto=q.id and t.eliminado_en is null)),'[]')));
end $$;

-- Los siete días anteriores: qué hizo y qué fija quedó sin hacer. Se pide solo al abrirlo.
create or replace function public.tareas_anteriores(p_persona uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h date:=public.op_hoy();
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas'); perform public.marcial_exigir('tareas.dar');
 return coalesce((select jsonb_agg(jsonb_build_object('dia',d,'hechas',hechas,'faltaron',faltaron) order by d desc) from (select h-n d,
   (select coalesce(jsonb_agg(e.texto order by e.hecha_en),'[]') from public.tareas_hechas e where e.persona=p_persona and (e.hecha_en at time zone 'America/Argentina/Buenos_Aires')::date=h-n) hechas,
   (select coalesce(jsonb_agg(t.texto order by t.creado_en),'[]') from public.tareas t where t.persona=p_persona and t.tipo='fija' and extract(isodow from h-n)::smallint=any(t.dias) and h-n>=t.dia
     and (t.eliminado_en is null or h-n<(t.eliminado_en at time zone 'America/Argentina/Buenos_Aires')::date)
     and not exists(select from public.tareas_hechas e where e.tarea=t.id and e.dia=h-n) and (t.eliminado_en is not null or h-n is distinct from public.tarea_toca(t.dias,t.dia,h))) faltaron
  from generate_series(1,7) n) x where hechas<>'[]' or faltaron<>'[]'),'[]');
end $$;

-- Guardar devuelve la pantalla al día: no hace falta otra consulta.
create or replace function public.tarea_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.tareas; u uuid:=auth.uid(); h date:=public.op_hoy(); k uuid:=(p->>'id')::uuid; ti text:=p->>'tipo'; x text:=public.op_texto(p->>'texto',300);
 quien uuid; pu uuid; d date; ds smallint[]; nombre text;
begin
 if u is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas');
 if k is null then raise exception 'Falta el identificador'; end if;
 if ti is null or ti not in ('una','fija','puesto') then raise exception 'Elegí para cuándo es'; end if;
 select * into r from public.tareas where id=k for update;
 if ti='puesto' then pu:=(p->>'puesto')::uuid; else quien:=coalesce((p->>'persona')::uuid,u); end if;
 -- Cada uno maneja lo que se anotó. Lo demás, solo quien puede dar tareas.
 if quien is distinct from u or r.id is not null and (r.persona is distinct from u or r.usuario<>u) then perform public.marcial_exigir('tareas.dar'); end if;
 if r.eliminado_en is not null then raise exception 'Esa tarea ya se eliminó. Actualizá la pantalla.' using errcode='40001'; end if;
 if x is null then raise exception 'Escribí qué hay que hacer'; end if;
 if ti='puesto' then
  if not exists(select from marcial_roles.puesto where id=pu) then raise exception 'Elegí el puesto'; end if;
 else
  if quien is distinct from r.persona and not public.tareas_prendido(quien) then raise exception 'Esa persona no tiene Tareas prendido'; end if;
  if ti='una' then
   d:=(p->>'dia')::date;
   if d is null then raise exception 'Elegí el día'; end if;
   if d<h and d is distinct from r.dia then raise exception 'Ese día ya pasó'; end if;
   if d>h+730 then raise exception 'Revisá el día'; end if;
  else
   select array_agg(distinct v::smallint order by v::smallint) into ds from jsonb_array_elements_text(case jsonb_typeof(p->'dias') when 'array' then p->'dias' else '[]' end) v;
   if ds is null or not ds<@array[1,2,3,4,5,6,7]::smallint[] then raise exception 'Elegí qué días'; end if;
   -- Si cambian los días o la persona, empieza hoy: no cuenta para atrás.
   d:=case when r.tipo='fija' and r.dias=ds and r.persona=quien then r.dia else h end;
  end if;
 end if;
 nombre:=public.auditoria_usuario(u);
 if r.id is null then
  insert into public.tareas(id,texto,tipo,persona,puesto,dia,dias,usuario,autor) values(k,x,ti,quien,pu,d,ds,u,nombre) on conflict(id) do nothing returning * into r;
  if r.id is null then raise exception 'Esa tarea ya estaba guardada. Actualizá la pantalla.' using errcode='40001'; end if;
 -- Repetir el mismo envío no cambia nada.
 elsif (r.texto,r.tipo,r.persona,r.puesto,r.dia,r.dias) is distinct from (x,ti,quien,pu,d,ds) then
  if r.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió esta tarea. Actualizá y revisala.' using errcode='40001'; end if;
  if r.tipo='una' and exists(select from public.tareas_hechas where tarea=k and dia=r.dia) then raise exception 'Esa tarea ya está hecha.'; end if;
  update public.tareas set texto=x,tipo=ti,persona=quien,puesto=pu,dia=d,dias=ds,version=version+1,actualizado_en=now(),actualizado_por=nombre where id=k;
 end if;
 return public.tareas_leer(coalesce((p->>'equipo')::boolean,false));
end $$;

create or replace function public.tarea_eliminar(p_id uuid,p_version integer,p_equipo boolean default false) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.tareas; u uuid:=auth.uid();
begin
 if u is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas');
 select * into r from public.tareas where id=p_id for update;
 if not found then raise exception 'No se encontró la tarea'; end if;
 if r.persona is distinct from u or r.usuario<>u then perform public.marcial_exigir('tareas.dar'); end if;
 if r.eliminado_en is null then
  if r.version is distinct from p_version then raise exception 'Otro compañero cambió esta tarea. Actualizá y revisala.' using errcode='40001'; end if;
  update public.tareas set eliminado_en=now(),version=version+1,actualizado_en=now(),actualizado_por=public.auditoria_usuario(u) where id=p_id;
 end if;
 return public.tareas_leer(p_equipo);
end $$;

-- «Listo» y volver atrás. Solo la persona a la que le toca, y volver atrás solo el mismo día.
create or replace function public.tarea_marcar(p_id uuid,p_dia date,p_hecha boolean) returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.tareas; u uuid:=auth.uid(); h date:=public.op_hoy();
begin
 if u is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.tareas');
 if p_dia is null or p_hecha is null then raise exception 'Revisá los datos'; end if;
 select * into r from public.tareas where id=p_id for share;
 if not found or r.eliminado_en is not null then raise exception 'Esa tarea ya no está. Actualizá la pantalla.' using errcode='40001'; end if;
 if r.persona is distinct from u then raise insufficient_privilege using message='Esa tarea es de otra persona'; end if;
 if not p_hecha then
  delete from public.tareas_hechas where tarea=p_id and dia=p_dia and persona=u and hecha_en>=h::timestamp at time zone 'America/Argentina/Buenos_Aires';
 elsif not exists(select from public.tareas_hechas where tarea=p_id and dia=p_dia) then
  if (case r.tipo when 'una' then p_dia<>r.dia else p_dia not between greatest(r.dia,h-6) and h or not extract(isodow from p_dia)::smallint=any(r.dias) end) then
   raise exception 'Esa tarea cambió. Actualizá la pantalla.' using errcode='40001'; end if;
  insert into public.tareas_hechas(tarea,dia,texto,persona,autor) values(p_id,p_dia,r.texto,u,public.auditoria_usuario(u)) on conflict do nothing;
 end if;
 return public.tareas_leer(false);
end $$;

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('tareas_avisar','tarea_toca','tarea_json','tareas_faltan','tareas_de','tareas_puesto','tareas_prendido','tareas_resumir','tareas_resumen','tareas_leer','tareas_anteriores','tarea_guardar','tarea_eliminar','tarea_marcar') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  -- Las demás solo se usan adentro de estas.
  if f::text ~ '^(public\.)?(tareas_(resumen|leer|anteriores)|tarea_(guardar|eliminar|marcar))\(' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
