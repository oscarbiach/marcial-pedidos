-- Ruta del día: ubicación de cada cliente y el orden manual de las paradas.
-- Nada se reordena solo: la base guarda exactamente el orden que arma la oficina.
begin;

alter table public.clientes
  add column if not exists latitud double precision,
  add column if not exists longitud double precision;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'clientes_coordenadas_validas') then
    alter table public.clientes add constraint clientes_coordenadas_validas check (
      (latitud is null) = (longitud is null)
      and (latitud is null or (latitud between -90 and 90 and longitud between -180 and 180)));
  end if;
end $$;

create table if not exists public.repartos_del_dia (
  fecha          date primary key,
  estado         text not null default 'armada' check (estado in ('armada','en_curso','terminada')),
  paradas        uuid[] not null default '{}',
  distancia_m    integer check (distancia_m >= 0),
  duracion_s     integer check (duracion_s >= 0),
  version        integer not null default 1,
  creado_en      timestamptz not null default now(),
  actualizado_en timestamptz not null default now(),
  actualizado_por text
);
alter table public.repartos_del_dia enable row level security;
drop policy if exists ruta_leer on public.repartos_del_dia;
create policy ruta_leer on public.repartos_del_dia for select to authenticated using (true);
revoke insert, update, delete on public.repartos_del_dia from anon, authenticated;
grant select on public.repartos_del_dia to authenticated;

-- Arman la ruta los mismos que envían pedidos a reparto.
create or replace function public.ruta_puede_editar() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(seg_nombre(), '') in ('Oscar','Thiago','Joaquin');
$$;

create or replace function public.cliente_ubicar(p_id uuid, p_latitud double precision, p_longitud double precision)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Iniciá sesión nuevamente' using errcode = '42501'; end if;
  if not ruta_puede_editar() then raise exception 'No tenés permiso para ubicar clientes' using errcode = '42501'; end if;
  if (p_latitud is null) <> (p_longitud is null)
     or (p_latitud is not null and not (p_latitud between -90 and 90 and p_longitud between -180 and 180)) then
    raise exception 'Ubicación inválida';
  end if;
  update clientes set latitud = p_latitud, longitud = p_longitud
   where id = p_id and eliminado_en is null;
  if not found then raise exception 'El cliente ya no está disponible'; end if;
  return jsonb_build_object('id', p_id, 'latitud', p_latitud, 'longitud', p_longitud);
end $$;

-- p_version es la versión que tenía la pantalla (0 si no había ruta guardada).
-- Un reintento con el mismo orden devuelve lo guardado en lugar de dar conflicto.
create or replace function public.ruta_dia_guardar(p_fecha date, p_paradas uuid[], p_version integer,
  p_distancia_m integer default null, p_duracion_s integer default null)
returns public.repartos_del_dia language plpgsql security definer set search_path = public as $$
declare fila public.repartos_del_dia; v_paradas uuid[] := coalesce(p_paradas, '{}'); quien text;
begin
  if auth.uid() is null then raise exception 'Iniciá sesión nuevamente' using errcode = '42501'; end if;
  if not ruta_puede_editar() then raise exception 'No tenés permiso para armar la ruta' using errcode = '42501'; end if;
  if p_fecha is null then raise exception 'Falta la fecha de la ruta'; end if;
  if array_position(v_paradas, null) is not null then raise exception 'Hay una parada sin cliente'; end if;
  if cardinality(v_paradas) > 300 then raise exception 'La ruta tiene demasiadas paradas'; end if;
  if (select count(distinct x) from unnest(v_paradas) x) <> cardinality(v_paradas) then
    raise exception 'Un cliente está repetido en la ruta';
  end if;
  if exists (select 1 from unnest(v_paradas) x where not exists
      (select 1 from clientes c where c.id = x and c.eliminado_en is null)) then
    raise exception 'Un cliente de la ruta ya no está disponible. Actualizá y volvé a guardar.';
  end if;
  quien := coalesce(seg_nombre(), '?');
  p_distancia_m := case when p_distancia_m >= 0 then p_distancia_m end;
  p_duracion_s := case when p_duracion_s >= 0 then p_duracion_s end;

  insert into repartos_del_dia (fecha, paradas, distancia_m, duracion_s, actualizado_por)
  values (p_fecha, v_paradas, p_distancia_m, p_duracion_s, quien)
  on conflict (fecha) do nothing returning * into fila;
  if found then return fila; end if;

  select * into fila from repartos_del_dia where fecha = p_fecha for update;
  if fila.paradas = v_paradas then return fila; end if;
  if p_version is null or fila.version <> p_version then
    raise exception 'Otro compañero guardó la ruta de este día. Recargala para ver sus cambios.' using errcode = '40001';
  end if;
  update repartos_del_dia
     set paradas = v_paradas, distancia_m = p_distancia_m, duracion_s = p_duracion_s,
         version = repartos_del_dia.version + 1, actualizado_en = now(), actualizado_por = quien
   where fecha = p_fecha
   returning * into fila;
  return fila;
end $$;

revoke all on function public.ruta_puede_editar(), public.cliente_ubicar(uuid,double precision,double precision),
  public.ruta_dia_guardar(date,uuid[],integer,integer,integer) from public, anon;
grant execute on function public.ruta_puede_editar(), public.cliente_ubicar(uuid,double precision,double precision),
  public.ruta_dia_guardar(date,uuid[],integer,integer,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
