drop function if exists public.gps_turno(text,text);
drop function if exists public.gps_overland_recibir(text,timestamptz,timestamptz,double precision,double precision);
drop function if exists public.gps_tramo_ver();
drop function if exists public.gps_tramo_enviar(uuid,text,double precision,double precision);
drop table if exists marcial_roles.overland_actual;
drop table if exists marcial_roles.overland;
drop table if exists marcial_roles.gps_tramo;
