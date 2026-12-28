-- Feteo en la app: pedidos propios, pesos antes y después, paquetitos listos y faltantes.
-- Va ANTES de publicar la pantalla: sin esto, Feteo no aparece y nada más cambia. Se deshace con docs/feteo-deshacer.sql.
-- Solo agrega: no cambia tablas ni datos de pedidos, repartos, clientes, productos ni stock.
-- Todo se lee y se escribe por funciones: las tablas quedan cerradas. Se puede correr dos veces sin problema.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde

-- ── Permisos ──────────────────────────────────────────────────────
insert into marcial_roles.catalogo(clave,titulo,base,ayuda,sensible) values
 ('menu.feteo','Feteo',null,'Cargar pedidos de feteo y el peso antes y después',false),
 ('feteo.tiempos','Ver tiempos de feteo',null,'Cuánto tiempo llevó cada feteo y la jornada',true)
on conflict (clave) do nothing;
-- Solo agrega dos permisos a cada puesto: no hace falta respaldo, deshacer los quita. Lo que un administrador ya haya elegido se respeta. La versión nueva evita que un panel abierto pise estos permisos.
update marcial_roles.puesto set reglas=jsonb_build_object('menu.feteo',nombre in ('Administrador','Soporte'),'feteo.tiempos',nombre='Administrador')||reglas
 where not reglas ?& array['menu.feteo','feteo.tiempos'];
update marcial_roles.control set version=version+1 where id;

-- ── Ayudas ────────────────────────────────────────────────────────
create or replace function public.op_hoy() returns date language sql stable set search_path='' as
$$ select (now() at time zone 'America/Argentina/Buenos_Aires')::date $$;
create or replace function public.op_texto(t text,maximo integer) returns text language sql immutable set search_path='' as
$$ select nullif(left(regexp_replace(btrim(coalesce(t,'')),'\s+',' ','g'),maximo),'') $$;
-- Fotos: solo rutas de la carpeta del módulo.
create or replace function public.op_fotos(j jsonb,carpeta text) returns text[] language plpgsql immutable set search_path='' as $$
declare r text[];
begin
 select coalesce(array_agg(value),'{}') into r from jsonb_array_elements_text(coalesce(j,'[]'));
 if cardinality(r)>10 then raise exception 'Se pueden guardar hasta 10 fotos'; end if;
 if exists(select from unnest(r) f where f !~ ('^'||carpeta||'/[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|pdf)$')) then raise exception 'Foto inválida'; end if;
 return r;
end $$;

-- ── Tablas ────────────────────────────────────────────────────────
-- items: [{id,producto,kg,sinCuero}]. listo es el día en que se terminó de fetear.
create table if not exists public.feteo_pedidos(id uuid primary key, cliente text not null, fecha date not null, nota text, items jsonb not null,
 version integer not null default 1, usuario uuid not null, autor text not null, creado_en timestamptz not null default now(),
 actualizado_en timestamptz not null default now(), listo date, eliminado_en timestamptz, eliminado_por text);
create index if not exists feteo_pedidos_vista on public.feteo_pedidos(fecha) where eliminado_en is null;

-- pedido_producto y pedido_kg son una copia de lo pedido: siguen aunque después se edite el pedido.
create table if not exists public.feteos(
 id uuid primary key, producto text not null,
 antes numeric(10,3) not null check(antes>0 and antes<=10000),
 despues numeric(10,3) check(despues>0 and despues<=antes),
 nota text, fotos text[] not null default '{}', usuario uuid not null, autor text not null,
 creado_en timestamptz not null default now(), terminado_en timestamptz,
 version integer not null default 1, historia jsonb not null default '[]', anulado_en timestamptz,
 pedido_id uuid, item_id text, cliente text, pedido_producto text, pedido_kg numeric(10,3),
 completo boolean not null default true, dia date not null default public.op_hoy());
create index if not exists feteos_dia on public.feteos(dia);
create index if not exists feteos_abiertos on public.feteos(creado_en) where despues is null and anulado_en is null;
create index if not exists feteos_pedido on public.feteos(pedido_id) where pedido_id is not null and anulado_en is null;

-- Cada fila es un paquetito: repetir un envío no lo duplica y dos personas pueden anotar a la vez.
create table if not exists public.feteo_paquetes(id uuid primary key, producto text not null, kg numeric(6,3) not null check(kg>0 and kg<=50),
 dia date not null default public.op_hoy(), autor text not null, creado_en timestamptz not null default now(), quitado_en timestamptz);
create index if not exists feteo_paquetes_dia on public.feteo_paquetes(dia) where quitado_en is null;

create table if not exists public.feteo_faltantes(clave text primary key check(clave in ('guantes','alcohol','bolsas','etiquetas','film')),
 autor text not null, desde timestamptz not null default now());

-- Aviso en vivo: viajan solo dos números. Quien ya los tiene no vuelve a consultar.
create table if not exists public.feteo_pulso(id smallint primary key check(id=1), revision bigint not null, faltantes bigint not null default 1);
insert into public.feteo_pulso(id,revision) values(1,1) on conflict (id) do nothing;

alter table public.feteo_pedidos enable row level security;
alter table public.feteos enable row level security;
alter table public.feteo_paquetes enable row level security;
alter table public.feteo_faltantes enable row level security;
alter table public.feteo_pulso enable row level security;
revoke all on public.feteo_pedidos,public.feteos,public.feteo_paquetes,public.feteo_faltantes,public.feteo_pulso from public,anon,authenticated;
grant select on public.feteo_pulso to authenticated;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists feteo_pulso_ver on public.feteo_pulso;
create policy feteo_pulso_ver on public.feteo_pulso for select to authenticated using((select public.marcial_puede('menu.feteo')));
do $$ begin
 if not exists(select from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='feteo_pulso') then
  alter publication supabase_realtime add table public.feteo_pulso;
 end if;
end $$;

create or replace function public.feteo_avisar() returns trigger language plpgsql security definer set search_path='' as $$
begin update public.feteo_pulso set revision=revision+1,faltantes=faltantes+(tg_table_name='feteo_faltantes')::integer where id=1; return null; end $$;
drop trigger if exists feteo_avisar on public.feteos;
create trigger feteo_avisar after insert or update on public.feteos for each row execute function public.feteo_avisar();
drop trigger if exists feteo_avisar on public.feteo_faltantes;
create trigger feteo_avisar after insert or delete on public.feteo_faltantes for each row execute function public.feteo_avisar();
drop trigger if exists feteo_avisar on public.feteo_paquetes;
create trigger feteo_avisar after insert or update on public.feteo_paquetes for each row execute function public.feteo_avisar();
-- Marcar un pedido como listo no suma otro aviso: ya avisó el peso que lo completó.
drop trigger if exists feteo_avisar on public.feteo_pedidos;
create trigger feteo_avisar after insert or update of version on public.feteo_pedidos for each row execute function public.feteo_avisar();

-- ── Funciones ─────────────────────────────────────────────────────
-- Las horas salen solo para quien puede ver los tiempos.
create or replace function public.feteo_json(f public.feteos,tiempos boolean) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',f.id,'version',f.version,'producto',f.producto,'antes',f.antes,'despues',f.despues,'nota',f.nota,'fotos',f.fotos,'autor',f.autor,
  'pedido_id',f.pedido_id,'item_id',f.item_id,'cliente',f.cliente,'pedido_producto',f.pedido_producto,'pedido_kg',f.pedido_kg,'completo',f.completo,'dia',f.dia,
  'anulado',f.anulado_en is not null,'corregido',jsonb_array_length(f.historia)>0)||
  case when tiempos then jsonb_build_object('desde',f.creado_en,'hasta',f.terminado_en) else '{}' end $$;
create or replace function public.feteo_pedido_json(e public.feteo_pedidos) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('id',e.id,'version',e.version,'cliente',e.cliente,'fecha',e.fecha,'nota',e.nota,'items',e.items,'autor',e.autor,'eliminado',e.eliminado_en is not null) $$;
create or replace function public.feteo_paquetes_dia(d date) returns jsonb language sql stable set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',id,'producto',producto,'kg',kg) order by creado_en),'[]') from public.feteo_paquetes where dia=d and quitado_en is null $$;

create or replace function public.feteo_revisar(prod text,previo text,a numeric,d numeric) returns void language plpgsql stable set search_path='' as $$
begin
 if prod is distinct from previo and not exists(select from public.productos where nombre=prod and eliminado_en is null) or prod is null then raise exception 'Elegí un producto de la lista'; end if;
 if a is null or a<=0 or a>10000 then raise exception 'Revisá el peso antes de fetear'; end if;
 if d is not null and (d<=0 or d>a) then raise exception 'El peso después no puede ser mayor que el peso antes'; end if;
end $$;

create or replace function public.feteo_pedido_listo(k uuid) returns void language plpgsql set search_path='' as $$
declare ok boolean;
begin
 if k is null then return; end if;
 select not exists(select from jsonb_array_elements(e.items) x where not exists(select from public.feteos f
   where f.pedido_id=k and f.item_id=x->>'id' and f.anulado_en is null and f.despues is not null and f.completo)) into ok from public.feteo_pedidos e where e.id=k;
 update public.feteo_pedidos set listo=case when ok then public.op_hoy() end where id=k and (listo is not null)<>ok;
end $$;

create or replace function public.feteo_pedido(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare e public.feteo_pedidos; k uuid:=(p->>'id')::uuid; cli text:=public.op_texto(p->>'cliente',200); d date:=(p->>'fecha')::date; n text:=public.op_texto(p->>'nota',400);
 quien text:=public.auditoria_usuario(auth.uid()); its jsonb; x jsonb; t text;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.feteo');
 if k is null then raise exception 'Falta el identificador'; end if;
 select * into e from public.feteo_pedidos where id=k for update;
 if coalesce((p->>'eliminar')::boolean,false) then
  if e.id is null then raise exception 'Ese pedido no existe'; end if;
  if e.eliminado_en is null then
   if e.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió este pedido. Volvé a abrirlo y revisalo.' using errcode='40001'; end if;
   if exists(select from public.feteos where pedido_id=k and anulado_en is null) then raise exception 'Ese pedido ya tiene pesos cargados. Anulalos primero.'; end if;
   update public.feteo_pedidos set eliminado_en=now(),eliminado_por=quien,version=version+1 where id=k returning * into e;
  end if;
 else
  if cli is null then raise exception 'Falta el cliente'; end if;
  if d is null or d>public.op_hoy()+90 or d<public.op_hoy() and d is distinct from e.fecha then raise exception 'Revisá para cuándo es'; end if;
  if jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items') not between 1 and 40 then raise exception 'Agregá al menos un producto'; end if;
  select jsonb_agg(jsonb_build_object('id',i->>'id','producto',i->>'producto','kg',round((i->>'kg')::numeric,3),'sinCuero',coalesce((i->>'sinCuero')::boolean,false)) order by o) into its
   from jsonb_array_elements(p->'items') with ordinality a(i,o);
  if (select count(distinct i->>'id') from jsonb_array_elements(its) i where i->>'id' ~ '^[0-9a-f-]{36}$')<>jsonb_array_length(its) then raise exception 'Revisá los productos'; end if;
  for x in select * from jsonb_array_elements(its) loop
   if not exists(select from public.productos where nombre=x->>'producto' and eliminado_en is null)
    and not coalesce(e.items @> jsonb_build_array(jsonb_build_object('id',x->>'id','producto',x->>'producto')),false) then raise exception 'Elegí un producto de la lista'; end if;
   if coalesce((x->>'kg')::numeric,0)<=0 or (x->>'kg')::numeric>1000 then raise exception 'Revisá los kilos de %',x->>'producto'; end if;
  end loop;
  if e.id is null then
   insert into public.feteo_pedidos(id,cliente,fecha,nota,items,usuario,autor) values(k,cli,d,n,its,auth.uid(),quien) on conflict(id) do nothing returning * into e;
   if e.id is null then raise exception 'Ese pedido ya estaba guardado. Actualizá la pantalla.' using errcode='40001'; end if;
  -- Repetir el mismo envío devuelve lo guardado.
  elsif e.eliminado_en is not null or (e.cliente,e.fecha,e.nota,e.items) is distinct from (cli,d,n,its) then
   if e.eliminado_en is not null then raise exception 'Ese pedido fue eliminado'; end if;
   if e.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió este pedido. Volvé a abrirlo y revisalo.' using errcode='40001'; end if;
   select i->>'producto' into t from jsonb_array_elements(e.items) i where exists(select from public.feteos where pedido_id=k and item_id=i->>'id' and anulado_en is null)
    and not its @> jsonb_build_array(jsonb_build_object('id',i->>'id','producto',i->>'producto')) limit 1;
   if t is not null then raise exception '% ya tiene peso cargado: no se puede sacar',t; end if;
   update public.feteo_pedidos set cliente=cli,fecha=d,nota=n,items=its,actualizado_en=now(),version=version+1 where id=k returning * into e;
   perform public.feteo_pedido_listo(k);
  end if;
 end if;
 return jsonb_build_object('pedido',public.feteo_pedido_json(e),'revision',(select revision from public.feteo_pulso));
end $$;

create or replace function public.feteo_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare f public.feteos; k uuid:=(p->>'id')::uuid; a numeric:=round((p->>'antes')::numeric,3); d numeric:=round((p->>'despues')::numeric,3);
 prod text:=public.op_texto(p->>'producto',200); n text:=public.op_texto(p->>'nota',400); it text:=p->>'item_id'; pe uuid:=(p->>'pedido_id')::uuid; ok boolean:=coalesce((p->>'completo')::boolean,true);
 fs text[]:=public.op_fotos(p->'fotos','feteo'); anula boolean:=coalesce((p->>'anular')::boolean,false); quien text:=public.auditoria_usuario(auth.uid()); r record;
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.feteo');
 if k is null then raise exception 'Falta el identificador'; end if;
 select * into f from public.feteos where id=k for update;
 if not found then
  if anula then raise exception 'Ese feteo no existe'; end if;
  perform public.feteo_revisar(prod,null,a,d);
  if it is not null then
   select e.id pedido_id,x->>'producto' producto,(x->>'kg')::numeric cantidad,e.cliente into r
    from public.feteo_pedidos e cross join lateral jsonb_array_elements(e.items) x
    where e.id=pe and x->>'id'=it and e.eliminado_en is null for update of e;
   if not found then raise exception 'Ese producto ya no está para fetear en el pedido'; end if;
   insert into public.feteos(id,producto,antes,despues,nota,fotos,usuario,autor,terminado_en,completo,item_id,pedido_id,pedido_producto,pedido_kg,cliente)
    values(k,prod,a,d,n,fs,auth.uid(),quien,case when d is not null then now() end,ok,it,r.pedido_id,r.producto,r.cantidad,r.cliente) on conflict(id) do nothing returning * into f;
  else
   insert into public.feteos(id,producto,antes,despues,nota,fotos,usuario,autor,terminado_en)
    values(k,prod,a,d,n,fs,auth.uid(),quien,case when d is not null then now() end) on conflict(id) do nothing returning * into f;
  end if;
  if not found then select * into f from public.feteos where id=k for update; end if;
 end if;
 -- Siempre se toma primero el pedido y después el aviso: así dos personas guardando a la vez no se traban entre sí.
 perform from public.feteo_pedidos where id=f.pedido_id for update;
 -- Repetir el mismo envío devuelve lo guardado.
 if not (anula and f.anulado_en is not null or not anula and f.anulado_en is null and (f.producto,f.antes,f.despues,f.nota,f.fotos,f.completo) is not distinct from (prod,a,d,n,fs,case when f.item_id is null then f.completo else ok end)) then
  if f.anulado_en is not null then raise exception 'Ese feteo está anulado'; end if;
  if f.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cambió este feteo. Volvé a abrirlo y revisalo.' using errcode='40001'; end if;
  if anula then
   update public.feteos set anulado_en=now(),version=version+1,historia=historia||jsonb_build_array(jsonb_build_object('anulado',true,'autor',quien,'en',now())) where id=k returning * into f;
  else
   perform public.feteo_revisar(prod,f.producto,a,d);
   if f.despues is not null and d is null then raise exception 'Cargá el peso después'; end if;
   -- Lo terminado se puede corregir: el valor anterior queda en la historia.
   update public.feteos set
    historia=case when f.despues is null then historia else historia||jsonb_build_array(jsonb_build_object('producto',f.producto,'antes',f.antes,'despues',f.despues,'nota',f.nota,'autor',quien,'en',now())) end,
    producto=prod,antes=a,despues=d,nota=n,fotos=fs,completo=case when f.item_id is null then completo else ok end,
    dia=case when f.despues is null and d is not null then public.op_hoy() else dia end,
    terminado_en=case when d is not null then coalesce(terminado_en,now()) end,version=version+1 where id=k returning * into f;
  end if;
 end if;
 perform public.feteo_pedido_listo(f.pedido_id);
 return jsonb_build_object('feteo',public.feteo_json(f,public.marcial_puede('feteo.tiempos')),'revision',(select revision from public.feteo_pulso));
end $$;

create or replace function public.feteo_paquete(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare k uuid:=(p->>'id')::uuid; q public.feteo_paquetes; prod text:=public.op_texto(p->>'producto',200); peso numeric:=round((p->>'kg')::numeric,3);
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.feteo');
 if k is null then raise exception 'Falta el identificador'; end if;
 if coalesce((p->>'quitar')::boolean,false) then
  update public.feteo_paquetes set quitado_en=now() where id=k and quitado_en is null;
 else
  if prod is null or not exists(select from public.productos where nombre=prod and eliminado_en is null) then raise exception 'Elegí un producto de la lista'; end if;
  if peso is null or peso<=0 or peso>50 then raise exception 'Revisá el peso: va en kilos'; end if;
  insert into public.feteo_paquetes(id,producto,kg,autor) values(k,prod,peso,public.auditoria_usuario(auth.uid())) on conflict(id) do nothing;
  select * into q from public.feteo_paquetes where id=k;
  if (q.producto,q.kg) is distinct from (prod,peso) then raise exception 'Ese paquetito ya estaba anotado'; end if;
 end if;
 return jsonb_build_object('dia',public.op_hoy(),'paquetes',public.feteo_paquetes_dia(public.op_hoy()),'revision',(select revision from public.feteo_pulso));
end $$;

-- Una sola consulta por pantalla. Si nada cambió desde p_revision, contesta solo eso.
create or replace function public.feteo_jornada(p_dia date,p_revision bigint default null) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare h date:=public.op_hoy(); v bigint; t boolean;
begin
 perform public.marcial_exigir('menu.feteo');
 select revision into v from public.feteo_pulso;
 if v=p_revision then return jsonb_build_object('igual',true,'revision',v); end if;
 t:=public.marcial_puede('feteo.tiempos');
 return jsonb_build_object('dia',p_dia,'revision',v,'tiempos',t,
  'faltantes',coalesce((select jsonb_agg(clave) from public.feteo_faltantes),'[]'),
  'pedidos',case when p_dia=h then coalesce((select jsonb_agg(public.feteo_pedido_json(e) order by e.fecha,e.creado_en) from public.feteo_pedidos e
    where e.eliminado_en is null and (e.listo is null or e.listo=h or e.fecha>=h)),'[]') else '[]' end,
  'paquetes',public.feteo_paquetes_dia(p_dia),
  'feteos',coalesce((select jsonb_agg(public.feteo_json(f,t) order by f.creado_en) from (
    select * from public.feteos where dia=p_dia and anulado_en is null
    union select * from public.feteos where p_dia=h and despues is null and anulado_en is null
    -- Lo feteado otro día para pedidos que siguen a la vista: no hay que volver a fetearlo.
    union select x.* from public.feteo_pedidos e join public.feteos x on x.pedido_id=e.id and x.anulado_en is null
     where p_dia=h and e.eliminado_en is null and (e.listo is null or e.listo=h or e.fecha>=h)
   ) f),'[]'));
end $$;

create or replace function public.feteo_faltante(p_clave text,p_falta boolean) returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.feteo');
 if p_falta then insert into public.feteo_faltantes(clave,autor) values(p_clave,public.auditoria_usuario(auth.uid())) on conflict do nothing;
 else delete from public.feteo_faltantes where clave=p_clave; end if;
 return jsonb_build_object('faltantes',coalesce((select jsonb_agg(clave) from public.feteo_faltantes),'[]'),'revision',(select revision from public.feteo_pulso));
end $$;

-- La campanita de los administradores. El número dice si cambió un faltante, sin volver a consultar.
create or replace function public.feteo_faltantes_leer() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform public.marcial_exigir('menu.feteo');perform public.marcial_exigir('puestos.administrar');
 return jsonb_build_object('faltantes',coalesce((select jsonb_agg(jsonb_build_object('clave',clave,'autor',autor) order by desde,clave) from public.feteo_faltantes),'[]'),
  'revision',(select faltantes from public.feteo_pulso));
end $$;

-- ── Fotos ─────────────────────────────────────────────────────────
insert into storage.buckets(id,name,public) values('marcial-operacion','marcial-operacion',false) on conflict(id) do nothing;
create or replace function public.op_foto_permitida(n text) returns boolean language sql stable security definer set search_path='' as $$
 select n ~ '^feteo/[0-9a-f-]{36}/[0-9a-f-]{36}\.jpg$' and public.marcial_puede('menu.feteo') $$;
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists operacion_subir on storage.objects;
create policy operacion_subir on storage.objects for insert to authenticated with check(bucket_id='marcial-operacion' and public.op_foto_permitida(name));
-- revisado: es de este mismo archivo y se vuelve a crear
drop policy if exists operacion_ver on storage.objects;
create policy operacion_ver on storage.objects for select to authenticated using(bucket_id='marcial-operacion' and public.op_foto_permitida(name));

-- ── Quién puede llamar cada función ───────────────────────────────
do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and
  p.proname in ('op_hoy','op_texto','op_fotos','op_foto_permitida','feteo_avisar','feteo_json','feteo_pedido_json','feteo_paquetes_dia','feteo_revisar','feteo_pedido_listo',
   'feteo_pedido','feteo_guardar','feteo_paquete','feteo_jornada','feteo_faltante','feteo_faltantes_leer') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  -- Las demás solo se usan adentro de estas.
  if f::text ~ '^(public\.)?(feteo_(pedido\(jsonb\)|guardar|paquete\(|jornada|faltante\(|faltantes_leer)|op_foto_permitida)' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
