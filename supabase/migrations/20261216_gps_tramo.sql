-- Solo la última posición de cada conductor. No se replica al cliente como tabla.
create unlogged table marcial_roles.gps_tramo (
 conductor uuid primary key, sesion uuid not null, turno text not null, lat double precision, lng double precision,
 actualizado timestamptz not null default now()
);
alter table marcial_roles.gps_tramo enable row level security;
revoke all on marcial_roles.gps_tramo from public,anon,authenticated;
create function public.gps_tramo_enviar(p_sesion uuid,p_turno text,p_lat double precision,p_lng double precision)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or public.ruta_usuario() is distinct from 'Mateo' or p_sesion is null then raise insufficient_privilege;end if;
 if p_lat is null and p_lng is null then
   update marcial_roles.gps_tramo set lat=null,lng=null,actualizado=now() where conductor=auth.uid() and sesion=p_sesion;
   return true;
 end if;
 if not coalesce(public.marcial_puede('reparto.ruta') and p_turno in ('','manana','tarde')
    and p_lat between -90 and 90 and p_lng between -180 and 180,false) then raise insufficient_privilege;end if;
 insert into marcial_roles.gps_tramo as g values(auth.uid(),p_sesion,p_turno,p_lat,p_lng,now())
 on conflict(conductor) do update set sesion=p_sesion,turno=p_turno,lat=p_lat,lng=p_lng,actualizado=now()
 where g.sesion<>p_sesion or g.lat is not null;
 return found;
end $$;
create function public.gps_tramo_ver() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not coalesce(public.stock_es_admin() and public.marcial_puede('mapa.entregas') and public.marcial_armar_ruta(),false) then raise insufficient_privilege;end if;
 return (select jsonb_build_object('turno',turno,'lat',lat,'lng',lng,'edad',extract(epoch from now()-actualizado))
 from marcial_roles.gps_tramo where lat is not null and actualizado>now()-interval '25 seconds' order by actualizado desc limit 1);
end $$;
revoke all on function public.gps_tramo_enviar(uuid,text,double precision,double precision),public.gps_tramo_ver() from public,anon;
grant execute on function public.gps_tramo_enviar(uuid,text,double precision,double precision),public.gps_tramo_ver() to authenticated;
select cron.schedule('marcial-gps-caducar','* * * * *',$job$delete from marcial_roles.gps_tramo where actualizado<now()-interval '30 seconds'$job$);
