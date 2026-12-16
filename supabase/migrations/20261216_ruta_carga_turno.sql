-- La lista automática no modifica el orden publicado. Versión cero solo sostiene las llegadas.
create function public.ruta_carga_turno(dia date, franja text) returns uuid[]
language sql stable set search_path='' as $$
 select coalesce(array_agg(destino order by cargado, destino),'{}'::uuid[]) from (
   select coalesce(p.direccion_id,c.id) destino,min(pp.cargado_en) cargado
   from public.pedidos p join public.prep_cola q on q.pedido_id=p.id
   join public.clientes c on c.id=p.cliente_id or (p.cliente_id is null and c.nombre_key=lower(btrim(p.cliente)))
   left join public.prep_pedidos pp on pp.pedido_id=p.id
   where p.estado='Despachado' and q.etapa in ('por_preparar','preparando','listo')
     and p.eliminado_en is null and p.retiro is not true and c.eliminado_en is null
     and coalesce(p.fecha_entrega,p.fecha_despacho)=dia and coalesce(p.turno,'')=franja
   group by 1
 ) t
$$;
revoke all on function public.ruta_carga_turno(date,text) from public,anon,authenticated;

-- Conservar las comprobaciones de acceso instaladas y las firmas de las cuatro operaciones.
do $carga$
declare f record; src text; nuevo text; n int:=0;
begin
 for f in select oid,proname from pg_proc where pronamespace='public'::regnamespace
   and proname in ('ruta_repartidor_leer','ruta_turno_guardar','ruta_llegar','ruta_entrega_marcar')
   and 'p_turno'=any(proargnames) loop
   src:=pg_get_functiondef(f.oid);
   if f.proname='ruta_turno_guardar' then
     nuevo:=replace(src,$a$where p.estado='Pendiente' and p.eliminado_en$a$,
       $b$where p.estado in ('Pendiente','Despachado') and p.eliminado_en$b$);
   elsif f.proname='ruta_repartidor_leer' then
     nuevo:=replace(src,$a$if not found then return jsonb_build_object('fecha',p_fecha,'turno',p_turno,'paradas','[]'::jsonb);end if;$a$,
       $b$if not found or r.version=0 then
         r.version:=0; r.paradas:=public.ruta_carga_turno(p_fecha,p_turno);
       end if;$b$);
     if src=nuevo then raise exception 'Revisar lectura de ruta';end if;
     nuevo:=replace(nuevo,$a$'version',r.version,'paradas'$a$,$b$'version',r.version,'automatica',r.version=0,'paradas'$b$);
   else
     nuevo:=replace(src,$a$perform 1 from rutas_turno where fecha=p_fecha and turno=p_turno and p_parada=any(paradas) for share;$a$,
       $b$if not exists(select 1 from rutas_turno where fecha=p_fecha and turno=p_turno)
          and p_parada=any(public.ruta_carga_turno(p_fecha,p_turno)) then
         insert into rutas_turno(fecha,turno,version) values(p_fecha,p_turno,0) on conflict do nothing;
       end if;
       perform 1 from rutas_turno where fecha=p_fecha and turno=p_turno and
         p_parada=any(case when version=0 then public.ruta_carga_turno(p_fecha,p_turno) else paradas end) for share;$b$);
   end if;
   if nuevo=src then raise exception 'Revisar definición de %',f.proname; end if;
   nuevo:=replace(nuevo,'p.fecha_entrega=p_fecha','coalesce(p.fecha_entrega,case when p.estado=''Despachado'' then p.fecha_despacho end)=p_fecha');
   nuevo:=replace(nuevo,'p.fecha_entrega is distinct from p_fecha','coalesce(p.fecha_entrega,p.fecha_despacho) is distinct from p_fecha');
   execute nuevo;n:=n+1;
 end loop;
 if n<>4 then raise exception 'Faltan operaciones de ruta';end if;
end $carga$;
