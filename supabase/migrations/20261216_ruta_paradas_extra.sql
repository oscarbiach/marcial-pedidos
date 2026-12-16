-- Las tareas se guardan en la misma fila y versión que el recorrido del turno.
alter table public.rutas_turno add column extras jsonb not null default '{}'::jsonb;
insert into marcial_roles.catalogo(clave,titulo,base,ayuda) values
 ('mapa.extra','Crear paradas personalizadas','todos','Requiere agregar paradas y guardar la ruta. No crea clientes ni pedidos.'),
 ('mapa.limpiar','Limpiar toda la ruta','todos','Requiere quitar paradas. Solo afecta al turno elegido al guardar.');
update marcial_roles.control set version=version+1 where id;

do $ajustes$
declare src text; nuevo text;
begin
 src:=pg_get_functiondef('public.ruta_turno_guardar(date,text,uuid[],integer,integer,integer)'::regprocedure);
 nuevo:=replace(src,'for destino in select unnest(ids) except select unnest(r.paradas) loop',
 $a$if cardinality(ids)=0 and cardinality(r.paradas)>0 and not public.marcial_puede('mapa.limpiar')
    then raise insufficient_privilege using message='No podés vaciar la ruta';end if;
 for destino in select unnest(ids) except select unnest(r.paradas) loop
  if r.extras ? destino::text then continue;end if;$a$);
 if nuevo=src then raise exception 'Revisar altas de ruta';end if;
 src:=nuevo;
 nuevo:=replace(src,'update rutas_turno set paradas=ids,',
 $a$update rutas_turno set extras=coalesce((select jsonb_object_agg(k,v) from jsonb_each(r.extras) e(k,v) where k::uuid=any(ids)),'{}'::jsonb),paradas=ids,$a$);
 if nuevo=src then raise exception 'Revisar bajas de ruta';end if;
 execute nuevo;
 src:=pg_get_functiondef('public.ruta_repartidor_leer(date,text)'::regprocedure);
 nuevo:=replace(src,'foreach v_parada in array r.paradas loop',
 $a$foreach v_parada in array r.paradas loop
  if r.extras ? v_parada::text then
    resultado:=resultado||jsonb_build_array((r.extras->v_parada::text)||jsonb_build_object('id',v_parada,'extra',true,'pedidos','[]'::jsonb));
    continue;
  end if;$a$);
 if nuevo=src then raise exception 'Revisar lectura de ruta';end if;
 execute nuevo;
end $ajustes$;

create function public.ruta_guardar_con_extras(p_fecha date,p_turno text,p_paradas uuid[],p_version integer,
 p_distancia_m integer,p_duracion_s integer,p_extras jsonb) returns public.rutas_turno
language plpgsql security definer set search_path='' as $$
declare r public.rutas_turno; x jsonb; k uuid; nombre text; dir text; lat float8; lon float8;
begin
 if auth.uid() is null or not coalesce(public.marcial_armar_ruta() and public.marcial_puede('mapa.guardar')
   and public.marcial_puede('mapa.agregar') and public.marcial_puede('mapa.extra'),false)
   then raise insufficient_privilege;end if;
 if jsonb_typeof(p_extras) is distinct from 'array' or jsonb_array_length(p_extras) not between 1 and 300
   or p_paradas is null or array_position(p_paradas,null) is not null then raise exception 'Paradas inválidas';end if;
 insert into public.rutas_turno(fecha,turno,version) values(p_fecha,p_turno,0) on conflict do nothing;
 select * into strict r from public.rutas_turno where fecha=p_fecha and turno=p_turno for update;
 if r.version<>p_version and r.paradas=p_paradas and r.version=p_version+1 then return r;end if;
 if r.version is distinct from p_version then raise exception 'La ruta cambió. Recargala.' using errcode='40001';end if;
 for x in select value from jsonb_array_elements(p_extras) loop
   k:=(x->>'id')::uuid; nombre:=btrim(x->>'nombre');dir:=btrim(coalesce(x->>'direccion',''));
   lat:=(x->>'latitud')::float8;lon:=(x->>'longitud')::float8;
   if k is null or not k=any(p_paradas) or k=any(r.paradas) or r.extras ? k::text
      or exists(select 1 from public.clientes where id=k) or exists(select 1 from public.cliente_direcciones where id=k)
      or coalesce(length(nombre),0) not between 1 and 160 or length(dir)>320
      or (lat is null)<>(lon is null) or lat not between -90 and 90 or lon not between -180 and 180
      then raise exception 'Revisá el nombre y la ubicación de la parada extra';end if;
   r.extras:=r.extras||jsonb_build_object(k::text,jsonb_build_object('nombre',nombre,'direccion',dir,'latitud',lat,'longitud',lon,'hecha',false,'revision',0));
 end loop;
 update public.rutas_turno set extras=r.extras where fecha=p_fecha and turno=p_turno;
 return public.ruta_turno_guardar(p_fecha,p_turno,p_paradas,p_version,p_distancia_m,p_duracion_s);
end $$;

create function public.ruta_extra_marcar(p_fecha date,p_turno text,p_parada uuid,p_hecha boolean,p_revision integer) returns jsonb
language plpgsql security definer set search_path='' as $$
declare x jsonb;
begin
 if auth.uid() is null or p_hecha is null or not coalesce(
    (public.ruta_usuario() in ('Oscar','Joaquin','Thiago','Mateo') or
     (public.marcial_armar_ruta() and public.marcial_puede('mapa.entregas') and public.marcial_puede('mapa.operar_entregas')))
    and public.marcial_puede('reparto.ruta') and public.marcial_puede(case when p_hecha then 'reparto.entregar' else 'reparto.deshacer' end),false)
   then raise insufficient_privilege;end if;
 select extras->p_parada::text into x from public.rutas_turno
   where fecha=p_fecha and turno=p_turno and p_parada=any(paradas) for update;
 if x is null then raise exception 'La parada ya no está en esta ruta';end if;
 if (x->>'hecha')::boolean=p_hecha then return x;end if;
 if (x->>'revision')::int is distinct from p_revision then raise exception 'La tarea cambió. Actualizá la ruta.' using errcode='40001';end if;
 x:=x||jsonb_build_object('hecha',p_hecha,'revision',p_revision+1,'modificada_en',clock_timestamp(),'modificada_por',public.ruta_usuario());
 update public.rutas_turno set extras=jsonb_set(extras,array[p_parada::text],x)
   where fecha=p_fecha and turno=p_turno;
 return x;
end $$;
revoke all on function public.ruta_extra_marcar(date,text,uuid,boolean,integer),public.ruta_guardar_con_extras(date,text,uuid[],integer,integer,integer,jsonb) from public,anon;
grant execute on function public.ruta_extra_marcar(date,text,uuid,boolean,integer),public.ruta_guardar_con_extras(date,text,uuid[],integer,integer,integer,jsonb) to authenticated;
