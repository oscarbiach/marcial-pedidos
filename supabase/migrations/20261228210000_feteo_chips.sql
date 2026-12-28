-- Feteo: chips de panceta ahumada. Salen de la merma de todos los pedidos del día, por eso es un total por día.
-- Va DESPUÉS de 20261228200000_feteo.sql y ANTES de publicar la pantalla. Se puede correr dos veces sin problema.
-- Solo agrega una tabla y suma ese dato a la lectura que Feteo ya hace: no toca los pedidos ni los pesos cargados, así que no hace falta respaldo.
-- Para volver atrás alcanza con publicar la pantalla anterior: ignora este dato. docs/feteo-deshacer.sql también lo borra.
begin;
set local lock_timeout='3s'; -- si la base está ocupada no espera: falla entera y se prueba más tarde

create table if not exists public.feteo_chips(dia date primary key, kg numeric(10,3) not null check(kg>=0 and kg<=10000), fotos text[] not null default '{}',
 usuario uuid not null, autor text not null, creado_en timestamptz not null default now(), version integer not null default 1, historia jsonb not null default '[]');
alter table public.feteo_chips enable row level security;
revoke all on public.feteo_chips from public,anon,authenticated;
drop trigger if exists feteo_avisar on public.feteo_chips;
create trigger feteo_avisar after insert or update on public.feteo_chips for each row execute function public.feteo_avisar();

create or replace function public.feteo_chips_json(c public.feteo_chips) returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('dia',c.dia,'kg',c.kg,'fotos',c.fotos,'autor',c.autor,'version',c.version) $$;

create or replace function public.feteo_chips_guardar(p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare c public.feteo_chips; d date:=(p->>'dia')::date; k numeric:=round((p->>'kg')::numeric,3); fs text[]:=public.op_fotos(p->'fotos','feteo'); quien text:=public.auditoria_usuario(auth.uid());
begin
 if auth.uid() is null then raise insufficient_privilege using message='Iniciá sesión'; end if;
 perform public.marcial_exigir('menu.feteo');
 if d is null or d>public.op_hoy() then raise exception 'Revisá el día'; end if;
 if k is null or k<0 or k>10000 then raise exception 'Revisá los kilos de chips'; end if;
 insert into public.feteo_chips(dia,kg,fotos,usuario,autor) values(d,k,fs,auth.uid(),quien) on conflict(dia) do nothing returning * into c;
 if not found then
  select * into c from public.feteo_chips where dia=d for update;
  -- Repetir el mismo envío devuelve lo guardado. Lo que se corrige queda en la historia.
  if (c.kg,c.fotos) is distinct from (k,fs) then
   if c.version is distinct from (p->>'version')::integer then raise exception 'Otro compañero cargó los chips de ese día. Cerrá, volvé a abrir y revisalo.' using errcode='40001'; end if;
   update public.feteo_chips set historia=historia||jsonb_build_array(jsonb_build_object('kg',c.kg,'fotos',c.fotos,'autor',c.autor,'hasta',now())),
    kg=k,fotos=fs,usuario=auth.uid(),autor=quien,version=version+1 where dia=d returning * into c;
  end if;
 end if;
 return jsonb_build_object('chips',public.feteo_chips_json(c),'revision',(select revision from public.feteo_pulso));
end $$;

-- La misma lectura de siempre, con los chips del día. No suma consultas.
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
  'chips',(select public.feteo_chips_json(c) from public.feteo_chips c where c.dia=p_dia),
  'feteos',coalesce((select jsonb_agg(public.feteo_json(f,t) order by f.creado_en) from (
    select * from public.feteos where dia=p_dia and anulado_en is null
    union select * from public.feteos where p_dia=h and despues is null and anulado_en is null
    -- Lo feteado otro día para pedidos que siguen a la vista: no hay que volver a fetearlo.
    union select x.* from public.feteo_pedidos e join public.feteos x on x.pedido_id=e.id and x.anulado_en is null
     where p_dia=h and e.eliminado_en is null and (e.listo is null or e.listo=h or e.fecha>=h)
   ) f),'[]'));
end $$;

do $$ declare f regprocedure; begin
 for f in select p.oid::regprocedure from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('feteo_chips_json','feteo_chips_guardar','feteo_jornada') loop
  execute format('revoke all on function %s from public,anon,authenticated',f);
  if f::text !~ 'feteo_chips_json' then execute format('grant execute on function %s to authenticated',f); end if;
 end loop;
end $$;
notify pgrst,'reload schema';
commit;
