-- Un dispositivo por conductor. La clave solo habilita el envío de puntos.
create table marcial_roles.overland (
 conductor uuid primary key references auth.users(id) on delete cascade,
 huella bytea unique not null, turno text, desde timestamptz, hasta timestamptz, viaje timestamptz
);
create unlogged table marcial_roles.overland_actual (
 conductor uuid primary key references marcial_roles.overland(conductor) on delete cascade,
 lat double precision not null,lng double precision not null, instante timestamptz not null
);
alter table marcial_roles.overland enable row level security;
alter table marcial_roles.overland_actual enable row level security;
revoke all on marcial_roles.overland,marcial_roles.overland_actual from public,anon,authenticated;

create function public.gps_turno(p_accion text,p_turno text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); clave text; d marcial_roles.overland; limite timestamptz;
begin
 if u is null or public.ruta_usuario() is distinct from 'Mateo' or
 (p_accion not in ('detener','desvincular') and public.marcial_puede('reparto.ruta') is not true)
 then raise insufficient_privilege;end if;
 if p_accion='vincular' then
  clave:=encode(extensions.gen_random_bytes(32),'hex');
  insert into marcial_roles.overland(conductor,huella) values(u,sha256(convert_to(clave,'UTF8')))
  on conflict(conductor) do update set huella=excluded.huella,desde=null,hasta=null,viaje=null,turno=null;
 elsif p_accion='iniciar' then
  if p_turno is null or p_turno not in ('manana','tarde','') then raise exception 'Turno inválido';end if;
  limite:=least(now()+interval '8 hours',((now() at time zone 'America/Argentina/Buenos_Aires')::date+1)::timestamp at time zone 'America/Argentina/Buenos_Aires');
  update marcial_roles.overland set turno=p_turno,desde=now(),hasta=limite,viaje=null where conductor=u;
  if not found then raise exception 'Vinculá el iPhone primero';end if;
 elsif p_accion='detener' then
  update marcial_roles.overland set desde=null,hasta=null,viaje=null,turno=null where conductor=u;
 elsif p_accion='desvincular' then
  delete from marcial_roles.overland where conductor=u;
 elsif p_accion is distinct from 'estado' then raise exception 'Acción inválida';
 end if;
 if p_accion<>'estado' then delete from marcial_roles.overland_actual where conductor=u;end if;
 select * into d from marcial_roles.overland where conductor=u;
 return jsonb_build_object('clave',clave,'vinculado',d.conductor is not null,'turno',d.turno,
 'hasta',case when d.hasta>now() then d.hasta end,
 'senal',exists(select 1 from marcial_roles.overland_actual where conductor=u and instante>now()-interval '25 seconds'));
end $$;

create function public.gps_overland_recibir(p_hash text,p_inicio timestamptz,p_instante timestamptz,p_lat double precision,p_lng double precision)
returns boolean language plpgsql security definer set search_path='' as $$
declare d marcial_roles.overland;
begin
 select * into d from marcial_roles.overland where huella=decode(p_hash,'hex') for update;
 if not found then return false;end if;
 if d.hasta is null or d.hasta<=now() then return true;end if;
 if p_inicio is null then
  if d.viaje is not null then
   update marcial_roles.overland set hasta=null,desde=null,viaje=null,turno=null where conductor=d.conductor;
   delete from marcial_roles.overland_actual where conductor=d.conductor;
  end if;
  return true;
 end if;
 if p_inicio<d.desde-interval '5 seconds' or p_inicio>now()+interval '5 seconds'
   or (d.viaje is not null and p_inicio<>d.viaje)
   or not coalesce(p_instante between greatest(now()-interval '25 seconds',d.desde,p_inicio) and now()+interval '5 seconds'
   and p_lat between -90 and 90 and p_lng between -180 and 180,false) then return true;end if;
 if not coalesce((marcial_roles.efectivos(d.conductor)->>'reparto.ruta')::boolean,false) then return true;end if;
 if d.viaje is null then update marcial_roles.overland set viaje=p_inicio where conductor=d.conductor;end if;
 insert into marcial_roles.overland_actual as g values(d.conductor,p_lat,p_lng,least(now(),p_instante))
 on conflict(conductor) do update set lat=excluded.lat,lng=excluded.lng,instante=excluded.instante where g.instante<excluded.instante;
 return true;
end $$;

create or replace function public.gps_tramo_ver() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.stock_es_admin() and public.marcial_puede('mapa.entregas') and public.marcial_armar_ruta(),false) then raise insufficient_privilege;end if;
 return (select jsonb_build_object('turno',turno,'lat',lat,'lng',lng,'edad',extract(epoch from now()-actualizado))
 from (
  select turno,lat,lng,instante actualizado,1 prioridad from marcial_roles.overland_actual join marcial_roles.overland using(conductor) where hasta>now()
  union all select turno,lat,lng,actualizado,0 from marcial_roles.gps_tramo
 ) p where lat is not null and actualizado>now()-interval '25 seconds' order by prioridad desc,actualizado desc limit 1);
end $$;
revoke all on function public.gps_turno(text,text),public.gps_overland_recibir(text,timestamptz,timestamptz,double precision,double precision) from public,anon,authenticated;
grant execute on function public.gps_turno(text,text) to authenticated;
grant execute on function public.gps_overland_recibir(text,timestamptz,timestamptz,double precision,double precision) to service_role;
select cron.schedule('marcial-overland-caducar','* * * * *',$job$delete from marcial_roles.overland_actual where instante<now()-interval '30 seconds'$job$);
