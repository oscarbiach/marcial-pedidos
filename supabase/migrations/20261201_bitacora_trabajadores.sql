begin;

-- La ficha conserva su identidad para jornadas, cálculos y pagos. Solo las
-- personas con cuenta pueden identificarse ante las funciones de marcación.
alter table public.bitacora_acceso
  add column solo_bitacora boolean not null default false,
  add constraint bitacora_ficha_trabajador check (not solo_bitacora or rol = 'trabajador');
alter table public.bitacora_acceso
  add column cuenta_id uuid generated always as
    (case when not solo_bitacora then user_id end) stored references auth.users(id),
  drop constraint bitacora_acceso_user_id_fkey;

create or replace function public.bitacora_marcar(p_op uuid,p_accion text) returns jsonb language plpgsql security definer set search_path=public as $$
declare yo bitacora_acceso;j bitacora_jornadas;prev bitacora_operaciones;req jsonb:=jsonb_build_object('accion',p_accion);res jsonb;antes jsonb;pausado boolean;t timestamptz;
begin
 select * into yo from bitacora_acceso where cuenta_id=auth.uid() and rol='trabajador';if not found then raise exception 'Sin permiso para marcar' using errcode='42501';end if;
 if p_op is null or p_accion not in ('entrada','salida','pausa','reanudar') or p_accion is null then raise exception 'Marcación inválida';end if;
 perform pg_advisory_xact_lock(hashtext('bitacora:'||yo.user_id));
 select * into prev from bitacora_operaciones where id=p_op;
 if found then if prev.user_id<>yo.user_id or prev.solicitud<>req then raise exception 'Operación ya utilizada';end if;return prev.resultado;end if;
 select exists(select 1 from bitacora_pausa where user_id=yo.user_id) into pausado;
 select * into j from bitacora_jornadas where user_id=yo.user_id and salida is null for update;
 antes:=case when found then to_jsonb(j) else null end;t:=clock_timestamp();
 if p_accion in ('entrada','reanudar') then
  if j.id is not null then raise exception 'Ya tenés una entrada abierta. Actualizá la pantalla.';end if;
  if p_accion='reanudar' and not pausado then raise exception 'No hay una pausa activa. Actualizá la pantalla.';end if;
  delete from bitacora_pausa where user_id=yo.user_id;
  insert into bitacora_jornadas(user_id,entrada) values(yo.user_id,t) returning * into j;
 elsif p_accion='salida' and pausado and j.id is null then
  delete from bitacora_pausa where user_id=yo.user_id;
  select * into j from bitacora_jornadas where user_id=yo.user_id order by entrada desc limit 1;
  antes:=to_jsonb(j);
 else
  if j.id is null then raise exception 'No tenés una entrada abierta. Actualizá la pantalla.';end if;
  update bitacora_jornadas set salida=t,fin_pausa=(p_accion='pausa'),version=version+1 where id=j.id returning * into j;
  if p_accion='pausa' then insert into bitacora_pausa values(yo.user_id,t);end if;
 end if;
 insert into bitacora_cambios(jornada_id,autor_id,accion,antes,despues) values(j.id,yo.user_id,p_accion,antes,to_jsonb(j));
 res:=jsonb_build_object('ok',true,'jornada',to_jsonb(j));insert into bitacora_operaciones values(p_op,yo.user_id,req,res);return res;
end $$;
create or replace function public.bitacora_leer(p_semana date default null) returns jsonb language plpgsql stable security definer set search_path=public as $$
declare yo bitacora_acceso; lunes date; desde timestamptz; hasta timestamptz;
begin
 select * into yo from bitacora_acceso where cuenta_id=auth.uid();if not found then raise exception 'Sin acceso a la bitácora' using errcode='42501';end if;
 lunes:=date_trunc('week',coalesce(p_semana,(now() at time zone 'America/Argentina/Buenos_Aires')::date)::timestamp)::date;
 desde:=lunes::timestamp at time zone 'America/Argentina/Buenos_Aires';hasta:=(lunes+7)::timestamp at time zone 'America/Argentina/Buenos_Aires';
 return jsonb_build_object('ahora',now(),'semana',lunes,'yo',to_jsonb(yo),
 'personas',(select coalesce(jsonb_agg(jsonb_build_object('user_id',a.user_id,'nombre',a.nombre,
  'pausa_desde',(select bp.desde from bitacora_pausa bp where bp.user_id=a.user_id),'activa',(select to_jsonb(j) from bitacora_jornadas j where j.user_id=a.user_id and j.salida is null),
  'segundos',(select coalesce(sum(greatest(0,extract(epoch from least(coalesce(j.salida,now()),hasta)-greatest(j.entrada,desde)))),0) from bitacora_jornadas j where j.user_id=a.user_id and j.entrada<hasta and coalesce(j.salida,now())>desde),
  'segundos_cerrados',(select coalesce(sum(greatest(0,extract(epoch from least(j.salida,hasta)-greatest(j.entrada,desde)))),0) from bitacora_jornadas j where j.user_id=a.user_id and j.salida is not null and j.entrada<hasta and j.salida>desde)
 ) order by a.nombre),'[]'::jsonb) from bitacora_acceso a where a.rol='trabajador' and (yo.rol='supervisor' or a.user_id=yo.user_id)),
 'jornadas',(select coalesce(jsonb_agg(to_jsonb(j)||jsonb_build_object('nombre',a.nombre,'segundos_semana',greatest(0,extract(epoch from least(coalesce(j.salida,now()),hasta)-greatest(j.entrada,desde)))) order by j.entrada desc),'[]'::jsonb) from bitacora_jornadas j join bitacora_acceso a using(user_id) where (yo.rol='supervisor' or j.user_id=yo.user_id) and j.entrada<hasta and coalesce(j.salida,now())>desde),
 'cambios',(select coalesce(jsonb_agg(x),'[]'::jsonb) from (select c.*,a.nombre as autor from bitacora_cambios c join bitacora_acceso a on a.user_id=c.autor_id join bitacora_jornadas j on j.id=c.jornada_id where yo.rol='supervisor' and c.accion='corregir' and j.entrada<hasta and coalesce(j.salida,now())>desde order by c.en desc limit 100)x));
end $$;

create function public.bitacora_agregar_trabajador(p_op uuid, p_nombre text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  actor uuid := auth.uid();
  nombre_limpio text := trim(regexp_replace(p_nombre, '[[:space:]]+', ' ', 'g'));
  solicitud jsonb := jsonb_build_object('agregar_trabajador', nombre_limpio);
  previa bitacora_operaciones;
  trabajador_id uuid;
  respuesta jsonb;
begin
  if not exists (select 1 from bitacora_acceso where cuenta_id = actor and rol = 'supervisor') then
    raise exception 'Solo Joaquín puede agregar trabajadores' using errcode = '42501';
  end if;
  if p_op is null or nombre_limpio is null or length(nombre_limpio) not between 1 and 80 then
    raise exception 'Ingresá un nombre de hasta 80 caracteres';
  end if;

  -- Serializa altas y reintentos, incluso desde dos pantallas del supervisor.
  perform pg_advisory_xact_lock(hashtext('bitacora:altas'));
  select * into previa from bitacora_operaciones where id = p_op;
  if found then
    if previa.user_id <> actor or previa.solicitud <> solicitud then
      raise exception 'Operación ya utilizada';
    end if;
    return previa.resultado;
  end if;
  if exists (select 1 from bitacora_acceso where lower(nombre) = lower(nombre_limpio)) then
    raise exception 'Ya hay una persona con ese nombre';
  end if;
  insert into bitacora_acceso(user_id, nombre, rol, solo_bitacora)
    values (gen_random_uuid(), nombre_limpio, 'trabajador', true)
    returning user_id into trabajador_id;
  respuesta := jsonb_build_object('user_id', trabajador_id, 'nombre', nombre_limpio);
  insert into bitacora_operaciones(id, user_id, solicitud, resultado)
    values (p_op, actor, solicitud, respuesta);
  return respuesta;
end $$;

revoke all on function public.bitacora_agregar_trabajador(uuid,text) from public, anon;
grant execute on function public.bitacora_agregar_trabajador(uuid,text) to authenticated;
notify pgrst, 'reload schema';
commit;
