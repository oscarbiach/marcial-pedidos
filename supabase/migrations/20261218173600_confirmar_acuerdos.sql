alter table marcial_roles.ac_control add column pendientes jsonb;
create or replace function public.ac_confirmar(p_nonce text,p_total int) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update marcial_roles.ac_control set confirmado=clock_timestamp(),confirmacion=null,escritos=p_total
 where id and reto is null and confirmacion is not null and confirmacion=sha256(convert_to(p_nonce,'UTF8')) and pedido>clock_timestamp()-interval '60 seconds';
 if not found then return false;end if;
 -- Solo avanzar la referencia tras la escritura confirmada por Google.
 delete from marcial_roles.ac_base a using marcial_roles.ac_control c, lateral jsonb_array_elements(c.pendientes) p
 where c.id and a.destino=p->>0 and a.clave=p->>1 and p->2='null'::jsonb;
 insert into marcial_roles.ac_base(destino,clave,datos)
 select p->>0,p->>1,p->2 from marcial_roles.ac_control c, lateral jsonb_array_elements(c.pendientes) p
 where c.id and p->2<>'null'::jsonb
 on conflict(destino,clave) do update set datos=excluded.datos,ausente=false;
 update marcial_roles.ac_control set pendientes=null where id;
 return true;
end $$;
revoke all on function public.ac_confirmar(text,int) from public,anon,authenticated;
grant execute on function public.ac_confirmar(text,int) to anon;
create or replace function public.ac_sincronizar(p_nonce text,p_filas jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
<<estado>>
declare
 ctl marcial_roles.ac_control; r record; a public.bonif_acuerdos; x jsonb; d text; k text; h text; keyname text;
 entrada jsonb:='{}';salida jsonb:='[]';avisos text[]:='{}'; datos jsonb; app jsonb; base jsonb;
 por_enviar jsonb:='[]'; cambio int:=0; faltan text[]:='{}'; ficha public.bonif_fichas_sheet;
begin
 select * into ctl from marcial_roles.ac_control where id for update;
 if ctl.reto is null or ctl.pedido<clock_timestamp()-interval '55 seconds' or
  ctl.reto is distinct from sha256(convert_to(p_nonce,'UTF8')) then raise exception 'Solicitud vencida';end if;
 update marcial_roles.ac_control set reto=null where id;
 if jsonb_array_length(p_filas) not between 1 and 4000 then raise exception 'Lectura incompleta';end if;
 perform pg_advisory_xact_lock_shared(hashtext('bonificaciones_fichas_sheet'));
 lock table public.bonif_acuerdos in share row exclusive mode;
 for x in select * from jsonb_array_elements(p_filas) loop
  h:=trim(x->>'h');k:=public.gestion_key(x->>'p');
  select destino into d from marcial_roles.ac_alias where public.gestion_key(nombre)=public.gestion_key(h);
  if d is null then
   select case when count(*)=1 then 'c/'||min(id::text) end into d from public.clientes
    where public.gestion_key(nombre)=public.gestion_key(h) and eliminado_en is null and fusionado_en is null;
   if d is null then avisos:=array_append(avisos,'Cliente sin identificar: '||left(h,80));continue;end if;
   insert into marcial_roles.ac_alias values(h,d) on conflict do nothing;
  end if;
  if k='' or length(x->>'p')>200 then avisos:=array_append(avisos,'Revisá la fila '||(x->>'n'));continue;end if;
  keyname:=d||':'||k;
  if entrada ? keyname then
    avisos:=array_append(avisos,'Producto repetido: '||h||' · '||k);
    entrada:=entrada||jsonb_build_object(keyname,x||jsonb_build_object('error',true,'dest',d,'k',k));
  else
    entrada:=entrada||jsonb_build_object(keyname,x||jsonb_build_object('dest',d,'k',k));
  end if;
 end loop;
 if not ctl.iniciado then
  if exists(select from public.bonif_acuerdos b where not (entrada ? (b.destino||':'||b.clave))) or cardinality(avisos)>0 then raise exception 'Vinculación inicial incompleta';end if;
  insert into marcial_roles.ac_log(accion,datos) select 'inicio',jsonb_build_object('hoja',p_filas,'app',jsonb_agg(to_jsonb(b))) from public.bonif_acuerdos b;
 end if;
 for r in
   with items as (select value->>'dest' destino,value->>'k' clave,value linea from jsonb_each(entrada)),
   claves as (select destino,clave from items union select destino,clave from public.bonif_acuerdos union select destino,clave from marcial_roles.ac_base)
   select t.destino,t.clave,i.linea,b.datos,b.ausente,coalesce(al.nombre,cl.nombre) cabecera
    from claves t left join items i using(destino,clave) left join marcial_roles.ac_base b using(destino,clave)
    left join marcial_roles.ac_alias al on al.destino=t.destino
    left join public.clientes cl on 'c/'||cl.id=t.destino and cl.eliminado_en is null and cl.fusionado_en is null
    where t.destino='general' or cl.id is not null
 loop
  d:=r.destino;k:=r.clave;x:=r.linea;base:=r.datos;
  select * into a from public.bonif_acuerdos b where b.destino=d and b.clave=k;
  app:=case when a.destino is not null then jsonb_build_array(round(a.porcentaje,8),a.por_caja) end;
  if x is not null and (x?'error' or x->>'d' is null or (x->>'d')::numeric not between 0 and 99.99999999) then
   avisos:=array_append(avisos,'Revisá '||r.cabecera||' · '||k);continue;
  end if;
  datos:=case when x is not null then jsonb_build_array(round((x->>'d')::numeric,8),(x->>'b')::boolean) end;
  if x is null and app is not null and base is null then
   if exists(select from public.clientes c where 'c/'||c.id<>d and public.gestion_key(c.nombre)=public.gestion_key(r.cabecera) and c.eliminado_en is null and c.fusionado_en is null)
    or exists(select from marcial_roles.ac_alias l where l.destino<>d and public.gestion_key(l.nombre)=public.gestion_key(r.cabecera)) then
    avisos:=array_append(avisos,'Cliente ambiguo: '||r.cabecera);continue;
   end if;
   insert into marcial_roles.ac_alias values(r.cabecera,d) on conflict do nothing;
  end if;
  if x is null and app is null then
    delete from marcial_roles.ac_base where destino=d and clave=k;continue;
  end if;
  if base is not null and datos is distinct from base and app is distinct from base and datos is distinct from app then
   avisos:=array_append(avisos,'Cambios simultáneos: '||r.cabecera||' · '||k);continue;
  end if;
  if x is not null and r.ausente then update marcial_roles.ac_base set ausente=false where destino=d and clave=k;end if;
  if x is null and base is not null then
   if not r.ausente or cardinality(avisos)>0 or jsonb_array_length(p_filas)<(select count(*)*.75 from marcial_roles.ac_base) then
    update marcial_roles.ac_base set ausente=true where destino=d and clave=k;
    faltan:=array_append(faltan,'Falta en la hoja: '||r.cabecera||' · '||k);continue;
   end if;
   insert into marcial_roles.ac_log(accion,datos) values('baja',jsonb_build_object('fila',to_jsonb(a),'vinculo',(select to_jsonb(v) from marcial_roles.lista_vinculos v where destino=d and clave=k)));
   if d<>'general' then
    select f.* into ficha from public.bonif_fichas_sheet f join public.bonif_fichas_actual using(edicion) where 'c/'||f.cliente_id=d;
    if found then
     delete from public.bonif_acuerdos where destino='f/'||ficha.gid and clave=k;
     update public.bonif_fichas_sheet set lineas=coalesce((select jsonb_agg(j order by i) from jsonb_array_elements(ficha.lineas) with ordinality t(j,i)
       where public.gestion_key(j->>'producto')<>k),'[]') where edicion=ficha.edicion and gid=ficha.gid;
    end if;
   end if;
   delete from marcial_roles.lista_vinculos where destino=d and clave=k;
   delete from public.bonif_acuerdos where destino=d and clave=k;
   delete from marcial_roles.ac_base where destino=d and clave=k;cambio:=cambio+1;continue;
  end if;
  if x is not null and app is null and base is not null then
   por_enviar:=por_enviar||jsonb_build_array(jsonb_build_array(d,k,null));
   salida:=salida||jsonb_build_array(jsonb_build_object('n',x->'n','borrar',true));continue;
  end if;
  if x is not null and app is null then
   insert into public.bonif_acuerdos(destino,clave,producto,modo,porcentaje,por_caja,costo,lista,objetivo,version,autor)
    values(d,k,trim(x->>'p'),'porcentaje',(datos->>0)::numeric,(datos->>1)::boolean,
      case when not ctl.iniciado then (x->>'c')::numeric end,case when not ctl.iniciado then (x->>'v')::numeric end,
      case when not ctl.iniciado then round((x->>'v')::numeric*(1-(datos->>0)::numeric/100),2) end,gen_random_uuid(),'00000000-0000-0000-0000-000000000000')
    returning * into a;
   cambio:=cambio+1;app:=datos;
  elsif x is not null and datos<>app and (not ctl.iniciado or datos is distinct from base) then
   insert into marcial_roles.ac_log(accion,datos) values('editar',to_jsonb(a));
   update public.bonif_acuerdos set porcentaje=(datos->>0)::numeric,por_caja=(datos->>1)::boolean,
    objetivo=round(lista*(1-(datos->>0)::numeric/100),2),modo='porcentaje',version=gen_random_uuid(),
    autor='00000000-0000-0000-0000-000000000000',modificado_en=clock_timestamp()
    where destino=d and clave=k returning * into a;
   cambio:=cambio+1;app:=datos;
  end if;
  if datos=app then
   insert into marcial_roles.ac_base(destino,clave,datos) values(d,k,app)
    on conflict(destino,clave) do update set datos=excluded.datos,ausente=false;
  else
   por_enviar:=por_enviar||jsonb_build_array(jsonb_build_array(d,k,app));
  end if;
  salida:=salida||jsonb_build_array(jsonb_build_object('n',x->'n','h',r.cabecera,'p',a.producto,'c',a.costo,'v',a.lista,'d',a.porcentaje,'b',a.por_caja));
 end loop;
 update marcial_roles.ac_control set pendientes=por_enviar,recibido=clock_timestamp(),revision=revision+cambio,iniciado=true,avisos=estado.avisos||faltan where id;
 return salida;
end $$;
revoke all on function public.ac_sincronizar(text,jsonb) from public,anon,authenticated;
grant execute on function public.ac_sincronizar(text,jsonb) to anon;
