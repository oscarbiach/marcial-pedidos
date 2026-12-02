begin;

create table public.bitacora_dias (
 id uuid primary key,
 usuario uuid not null references public.bitacora_acceso(user_id),
 fecha date not null,
 autor uuid not null references public.bitacora_acceso(user_id),
 registrado_en timestamptz not null default now(),
 quitado_por uuid references public.bitacora_acceso(user_id),
 quitado_en timestamptz
);
create unique index bitacora_dia_vigente on public.bitacora_dias(usuario,fecha) where quitado_en is null;
alter table public.bitacora_dias enable row level security;
revoke all on public.bitacora_dias from public,anon,authenticated;

create function public.bitacora_modalidad(p_usuario uuid,p_fecha date)
returns text language sql stable set search_path=public as $$
 select coalesce((select modalidad from bitacora_calculos where usuario=p_usuario and semana<=p_fecha
                  order by semana desc limit 1),'hora');
$$;

-- Un día puede provenir de la marca por fecha o de horarios cerrados anteriores.
create function public.bitacora_fechas_trabajadas(p_usuario uuid,p_semana date)
returns table(fecha date,marca uuid) language sql stable set search_path=public as $$
 with marcas as (
   select d.fecha,d.id from bitacora_dias d where d.usuario=p_usuario and d.quitado_en is null
   and d.fecha>=p_semana and d.fecha<p_semana+7
 ), horarios as (
   select distinct (j.entrada at time zone 'America/Argentina/Buenos_Aires')::date as fecha
   from bitacora_jornadas j where j.user_id=p_usuario and j.eliminado_en is null and j.salida is not null
   and j.entrada>=p_semana::timestamp at time zone 'America/Argentina/Buenos_Aires'
   and j.entrada<(p_semana+7)::timestamp at time zone 'America/Argentina/Buenos_Aires'
 )
 select coalesce(m.fecha,h.fecha),m.id from marcas m full join horarios h using(fecha);
$$;
revoke all on function public.bitacora_modalidad(uuid,date), public.bitacora_fechas_trabajadas(uuid,date)
 from public,anon,authenticated;

create or replace function public.bitacora_jornadas_pagables(p_usuario uuid,p_semana date)
returns integer language sql stable set search_path=public as $$
 select count(*)::integer from public.bitacora_fechas_trabajadas(p_usuario,p_semana);
$$;

create function public.bitacora_registrar_dia(p_op uuid,p_usuario uuid,p_fecha date,p_quitar uuid default null)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
 actor bitacora_acceso;
 hoy date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
 lunes date := date_trunc('week',p_fecha::timestamp)::date;
 solicitud jsonb := jsonb_build_object('dia',p_fecha,'trabajador',p_usuario,'quitar',p_quitar);
 previa bitacora_operaciones;
 resultado jsonb := jsonb_build_object('ok',true);
begin
 select * into actor from bitacora_acceso where cuenta_id=auth.uid();
 if not found or (actor.rol<>'supervisor' and
    (actor.user_id is distinct from p_usuario or p_quitar is not null or p_fecha is distinct from hoy)) then
   raise exception 'Sin permiso para registrar ese día' using errcode='42501';
 end if;
 if p_op is null or p_fecha is null or not isfinite(p_fecha) or p_fecha>hoy then
   raise exception 'Elegí una fecha trabajada hasta hoy';
 end if;
 if not exists(select 1 from bitacora_acceso where user_id=p_usuario and rol='trabajador') then
   raise exception 'Trabajador inválido';
 end if;
 perform pg_advisory_xact_lock(hashtext('bitacora:'||p_usuario));
 perform pg_advisory_xact_lock(hashtext('bitacora-calculo:'||p_usuario||lunes));
 select * into previa from bitacora_operaciones where id=p_op;
 if found then
   if previa.user_id<>actor.user_id or previa.solicitud<>solicitud then raise exception 'Operación ya utilizada'; end if;
   return previa.resultado;
 end if;
 if exists(select 1 from bitacora_pagos where usuario=p_usuario and semana=lunes and anulado_en is null) then
   raise exception 'La semana está pagada. Volvé a pendiente antes de cambiar la asistencia.';
 end if;
 if p_quitar is not null then
   update bitacora_dias set quitado_en=now(),quitado_por=actor.user_id
   where id=p_quitar and usuario=p_usuario and fecha=p_fecha and quitado_en is null;
   if not found then raise exception 'El registro cambió. Actualizá la asistencia.'; end if;
 else
   if public.bitacora_modalidad(p_usuario,p_fecha)<>'dia' then
     raise exception 'El trabajador cobra por hora en esa fecha.';
   end if;
   if not exists(select 1 from public.bitacora_fechas_trabajadas(p_usuario,lunes) d where d.fecha=p_fecha) then
     insert into bitacora_dias(id,usuario,fecha,autor) values(p_op,p_usuario,p_fecha,actor.user_id);
   end if;
 end if;
 insert into bitacora_operaciones(id,user_id,solicitud,resultado) values(p_op,actor.user_id,solicitud,resultado);
 return resultado;
end $$;
revoke all on function public.bitacora_registrar_dia(uuid,uuid,date,uuid) from public,anon;
grant execute on function public.bitacora_registrar_dia(uuid,uuid,date,uuid) to authenticated;

create function public.bitacora_validar_alta_horaria()
returns trigger language plpgsql set search_path=public as $$
begin
 if public.bitacora_modalidad(new.user_id,(new.entrada at time zone 'America/Argentina/Buenos_Aires')::date)='dia' then
   raise exception 'El trabajador cobra por día. Actualizá la bitácora y registrá la fecha trabajada.';
 end if;
 return new;
end $$;
revoke all on function public.bitacora_validar_alta_horaria() from public,anon,authenticated;
create trigger bitacora_validar_alta_horaria before insert on public.bitacora_jornadas
 for each row execute function public.bitacora_validar_alta_horaria();

create or replace function public.bitacora_leer(p_semana date default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare yo bitacora_acceso; lunes date; desde timestamptz; hasta timestamptz;
begin
 select * into yo from bitacora_acceso where cuenta_id=auth.uid();if not found then raise exception 'Sin acceso a la bitácora' using errcode='42501';end if;
 lunes:=date_trunc('week',coalesce(p_semana,(now() at time zone 'America/Argentina/Buenos_Aires')::date)::timestamp)::date;
 desde:=lunes::timestamp at time zone 'America/Argentina/Buenos_Aires';hasta:=(lunes+7)::timestamp at time zone 'America/Argentina/Buenos_Aires';
 return jsonb_build_object('ahora',now(),'semana',lunes,'yo',to_jsonb(yo),
 'personas',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'nombre',a.nombre,
  'modalidad',public.bitacora_modalidad(a.user_id,lunes),
  'dias',(select coalesce(jsonb_agg(to_jsonb(d) order by d.fecha),'[]'::jsonb) from public.bitacora_fechas_trabajadas(a.user_id,lunes) d),
  'pausa_desde',(select bp.desde from bitacora_pausa bp where bp.user_id=a.user_id),'activa',(select to_jsonb(j) from bitacora_jornadas j where j.eliminado_en is null and j.user_id=a.user_id and j.salida is null),
  'segundos',(select coalesce(sum(greatest(0,extract(epoch from least(coalesce(j.salida,now()),hasta)-greatest(j.entrada,desde)))),0) from bitacora_jornadas j where j.eliminado_en is null and j.user_id=a.user_id and j.entrada<hasta and coalesce(j.salida,now())>desde),
  'segundos_cerrados',(select coalesce(sum(greatest(0,extract(epoch from least(j.salida,hasta)-greatest(j.entrada,desde)))),0) from bitacora_jornadas j where j.eliminado_en is null and j.user_id=a.user_id and j.salida is not null and j.entrada<hasta and j.salida>desde)
 ) order by a.nombre),'[]'::jsonb) from bitacora_acceso a where a.rol='trabajador' and (yo.rol='supervisor' or a.user_id=yo.user_id)),
 'jornadas',(select coalesce(jsonb_agg(to_jsonb(j)||jsonb_build_object('nombre',a.nombre,'segundos_semana',greatest(0,extract(epoch from least(coalesce(j.salida,now()),hasta)-greatest(j.entrada,desde)))) order by j.entrada desc),'[]'::jsonb) from bitacora_jornadas j join bitacora_acceso a using(user_id) where j.eliminado_en is null and (yo.rol='supervisor' or j.user_id=yo.user_id) and j.entrada<hasta and coalesce(j.salida,now())>desde),
 'cambios',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select c.*,a.nombre as autor from bitacora_cambios c join bitacora_acceso a on a.user_id=c.autor_id join bitacora_jornadas j on j.id=c.jornada_id where yo.rol='supervisor' and c.accion in ('corregir','eliminar') and j.entrada<hasta and coalesce(j.salida,now())>desde order by c.en desc limit 100)x));
end $$;

create or replace function public.bitacora_pago_marcar(p_op uuid,p_usuario uuid,p_semana date,p_version integer,p_segundos numeric,p_jornadas numeric) returns jsonb language plpgsql security definer set search_path=public as $$
declare c bitacora_calculos;p bitacora_pagos;seg numeric;ini timestamptz;fin timestamptz;extra numeric;dias numeric;importe numeric;
begin
 if not exists(select 1 from bitacora_acceso where user_id=auth.uid() and rol='supervisor') then raise exception 'Solo Joaquín puede registrar pagos' using errcode='42501';end if;
 if p_op is null or p_semana is null or extract(isodow from p_semana)<>1 then raise exception 'Semana inválida';end if;
 perform pg_advisory_xact_lock(hashtext('bitacora:'||p_usuario));
 perform pg_advisory_xact_lock(hashtext('bitacora-calculo:'||p_usuario||p_semana));
 select * into p from bitacora_pagos where id=p_op;
 if found then if p.usuario<>p_usuario or p.semana<>p_semana then raise exception 'Operación ya utilizada';end if;return jsonb_build_object('ok',true,'pago',to_jsonb(p));end if;
 select * into c from bitacora_calculos where usuario=p_usuario and semana=p_semana;
 if not found or greatest(c.valor_hora,c.valor_dia)<=0 then raise exception 'Guardá primero la tarifa y el cálculo semanal';end if;
 if c.version is distinct from p_version then raise exception 'El cálculo cambió. Actualizá antes de marcar pagada.';end if;
 if exists(select 1 from bitacora_pagos where usuario=p_usuario and semana=p_semana and anulado_en is null) then raise exception 'La semana ya está pagada. Actualizá la pantalla.';end if;
 ini:=p_semana::timestamp at time zone 'America/Argentina/Buenos_Aires';fin:=(p_semana+7)::timestamp at time zone 'America/Argentina/Buenos_Aires';
 if c.modalidad='hora' and exists(select 1 from bitacora_jornadas where eliminado_en is null and user_id=p_usuario and salida is null and entrada<fin and now()>ini) then raise exception 'Hay una jornada abierta en esa semana. Cerrala antes de marcar pagada.';end if;
 select coalesce(sum(greatest(0,extract(epoch from least(salida,fin)-greatest(entrada,ini)))),0) into seg from bitacora_jornadas where eliminado_en is null and user_id=p_usuario and salida is not null and entrada<fin and salida>ini;
 if c.modalidad='hora' and seg is distinct from p_segundos then raise exception 'Las horas cambiaron. Actualizá antes de marcar pagada.';end if;
 select coalesce(sum((b->>'importe')::numeric),0) into extra from jsonb_array_elements(c.bonos)b;
 if c.modalidad='dia' then
   dias:=public.bitacora_jornadas_pagables(p_usuario,p_semana);
   if dias is distinct from p_jornadas then raise exception 'Las jornadas cambiaron. Actualizá antes de marcar pagada.'; end if;
   importe:=dias*c.valor_dia;
 else
   if p_jornadas is not null then raise exception 'La modalidad cambió. Actualizá la pantalla.'; end if;
   importe:=seg/3600*c.valor_hora;
 end if;
 insert into bitacora_pagos(id,usuario,semana,modalidad,valor_hora,valor_dia,jornadas,bonos,segundos,total,autor)
 values(p_op,p_usuario,p_semana,c.modalidad,c.valor_hora,c.valor_dia,dias,c.bonos,seg,round(importe+extra,2),auth.uid()) returning * into p;
 return jsonb_build_object('ok',true,'pago',to_jsonb(p));
end $$;

notify pgrst,'reload schema';
commit;
