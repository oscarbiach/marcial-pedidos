begin;

alter table public.bitacora_calculos
  add column modalidad text not null default 'hora' check (modalidad in ('hora','dia')),
  add column valor_dia numeric(12,2) not null default 0 check (valor_dia >= 0);
alter table public.bitacora_pagos
  add column modalidad text not null default 'hora' check (modalidad in ('hora','dia')),
  add column valor_dia numeric(12,2) not null default 0 check (valor_dia >= 0),
  add column jornadas numeric check (jornadas >= 0);

create function public.bitacora_jornadas_pagables(p_usuario uuid,p_semana date)
returns integer language sql stable set search_path=public as $$
 select count(distinct (j.entrada at time zone 'America/Argentina/Buenos_Aires')::date)
                from bitacora_jornadas j where j.user_id=p_usuario and j.eliminado_en is null and j.salida is not null
                  and j.entrada >= p_semana::timestamp at time zone 'America/Argentina/Buenos_Aires'
                  and j.entrada < (p_semana+7)::timestamp at time zone 'America/Argentina/Buenos_Aires';
$$;
revoke all on function public.bitacora_jornadas_pagables(uuid,date) from public,anon,authenticated;

create or replace function public.bitacora_calculos_leer(p_semana date)
returns jsonb language plpgsql stable security definer set search_path=public as $$
begin
 if not exists(select 1 from bitacora_acceso where cuenta_id=auth.uid() and rol='supervisor') then
   raise exception 'Solo Joaquín puede consultar cálculos' using errcode='42501';
 end if;
 return (select coalesce(jsonb_agg(jsonb_build_object(
   'usuario', a.user_id, 'modalidad', coalesce(c.modalidad,'hora'),
   'valor_hora', coalesce(c.valor_hora,0), 'valor_dia', coalesce(c.valor_dia,0),
   'bonos', case when c.semana=p_semana then c.bonos else '[]'::jsonb end,
   'version', case when c.semana=p_semana then c.version else 0 end,
   'pago', (select to_jsonb(p) from bitacora_pagos p where p.usuario=a.user_id and p.semana=p_semana and p.anulado_en is null),
   'jornadas', public.bitacora_jornadas_pagables(a.user_id,p_semana)
  )), '[]'::jsonb) from bitacora_acceso a
  left join lateral (select v.* from bitacora_calculos v where v.usuario=a.user_id and v.semana<=p_semana
                     order by v.semana desc limit 1)c on true
  where a.rol='trabajador');
end $$;

create or replace function public.bitacora_calculos_guardar(p_usuario uuid,p_semana date,p_tarifa numeric,p_bonos jsonb,p_version integer,p_modalidad text) returns jsonb language plpgsql security definer set search_path=public as $$
declare c bitacora_calculos;b jsonb;modo text;
begin
 if not exists(select 1 from bitacora_acceso where user_id=auth.uid() and rol='supervisor') then raise exception 'Solo Joaquín puede guardar cálculos' using errcode='42501';end if;
 if not exists(select 1 from bitacora_acceso where user_id=p_usuario and rol='trabajador') then raise exception 'Persona inválida';end if;
 if p_semana is null or extract(isodow from p_semana)<>1 or p_tarifa is null or p_tarifa<0 or p_tarifa>9999999999 or p_tarifa::text in ('NaN','Infinity','-Infinity') or p_bonos is null or jsonb_typeof(p_bonos)<>'array' then raise exception 'Revisá los importes y la semana';end if;
 if jsonb_array_length(p_bonos)>30 then raise exception 'Demasiadas bonificaciones';end if;
 for b in select * from jsonb_array_elements(p_bonos) loop
  if jsonb_typeof(b->'importe') is distinct from 'number' or (b->>'importe')::numeric<0 or (b->>'importe')::numeric>9999999999 or length(coalesce(b->>'detalle',''))>200 then raise exception 'Revisá las bonificaciones';end if;
 end loop;
 perform pg_advisory_xact_lock(hashtext('bitacora-calculo:'||p_usuario||p_semana));
 if exists(select 1 from bitacora_pagos where usuario=p_usuario and semana=p_semana and anulado_en is null) then raise exception 'La semana está pagada. Volvé a pendiente antes de cambiar el cálculo.';end if;
 select * into c from bitacora_calculos where usuario=p_usuario and semana=p_semana for update;
 if coalesce(c.version,0) is distinct from p_version then raise exception 'El cálculo cambió. Cerrá y volvé a abrirlo antes de guardar.';end if;
 -- Los clientes anteriores solo entienden tarifas por hora.
 if p_modalidad is null and coalesce((select v.modalidad from bitacora_calculos v
    where v.usuario=p_usuario and v.semana<=p_semana order by v.semana desc limit 1),'hora')='dia' then
   raise exception 'Actualizá la app para modificar un pago por jornada';
 end if;
 modo:=coalesce(p_modalidad,'hora');
 if modo not in ('hora','dia') then raise exception 'Modalidad inválida'; end if;
 insert into bitacora_calculos(usuario,semana,modalidad,valor_hora,valor_dia,bonos,autor)
 values(p_usuario,p_semana,modo,case when modo='hora' then p_tarifa else 0 end,
        case when modo='dia' then p_tarifa else 0 end,p_bonos,auth.uid())
 on conflict(usuario,semana) do update set modalidad=excluded.modalidad,valor_hora=excluded.valor_hora,
   valor_dia=excluded.valor_dia,bonos=excluded.bonos,version=bitacora_calculos.version+1,
   actualizado=now(),autor=auth.uid() returning * into c;
 return jsonb_build_object('ok',true,'calculo',to_jsonb(c));
end $$;

create or replace function public.bitacora_calculos_guardar(p_usuario uuid,p_semana date,p_valor_hora numeric,p_bonos jsonb,p_version integer)
returns jsonb language sql set search_path=public as $$
 select public.bitacora_calculos_guardar(p_usuario,p_semana,p_valor_hora,p_bonos,p_version,null::text);
$$;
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
 if exists(select 1 from bitacora_jornadas where eliminado_en is null and user_id=p_usuario and salida is null and entrada<fin and now()>ini) then raise exception 'Hay una jornada abierta en esa semana. Cerrala antes de marcar pagada.';end if;
 select coalesce(sum(greatest(0,extract(epoch from least(salida,fin)-greatest(entrada,ini)))),0) into seg from bitacora_jornadas where eliminado_en is null and user_id=p_usuario and salida is not null and entrada<fin and salida>ini;
 if seg is distinct from p_segundos then raise exception 'Las horas cambiaron. Actualizá antes de marcar pagada.';end if;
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

create or replace function public.bitacora_pago_marcar(p_op uuid,p_usuario uuid,p_semana date,p_version integer,p_segundos numeric)
returns jsonb language sql set search_path=public as $$
 select public.bitacora_pago_marcar(p_op,p_usuario,p_semana,p_version,p_segundos,null::numeric);
$$;

revoke all on function public.bitacora_calculos_guardar(uuid,date,numeric,jsonb,integer,text),
  public.bitacora_pago_marcar(uuid,uuid,date,integer,numeric,numeric) from public,anon;
grant execute on function public.bitacora_calculos_guardar(uuid,date,numeric,jsonb,integer,text),
  public.bitacora_pago_marcar(uuid,uuid,date,integer,numeric,numeric) to authenticated;
notify pgrst,'reload schema';
commit;
