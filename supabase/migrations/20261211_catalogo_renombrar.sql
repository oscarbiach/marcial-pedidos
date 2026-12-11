begin;

create or replace function public.catalogo_guardar(p_id uuid,p_datos jsonb,p_origen text default null) returns uuid language plpgsql security definer set search_path=public as $$
declare pid uuid; nombre_actual text; n text:=trim(p_datos->>'nombre'); u text:=p_datos->>'unidad'; caja integer:=coalesce((p_datos->>'unidades_por_caja')::integer,0); meds text[];
begin
 if not stock_es_admin() then raise exception 'Sin acceso a Productos' using errcode='42501'; end if;
 perform pg_advisory_xact_lock(hashtext('catalogo_guardar'));
 if nullif(n,'') is null or length(n)>200 or u not in ('unidad','caja','kg','tira') or u is null or caja<0 then raise exception 'Revisá nombre, medida y unidades por caja'; end if;
 if exists(select 1 from productos where gestion_key(nombre)=gestion_key(n) and id is distinct from p_id) then raise exception 'Ya existe un producto con ese nombre'; end if;
 if exists(select 1 from catalogo_decisiones where clave=gestion_key(n) and estado='vinculado' and producto_id is distinct from p_id) then
  raise exception 'Ese nombre ya está vinculado a otro producto';
 end if;
 select array_agg(value) into meds from jsonb_array_elements_text(coalesce(p_datos->'medidas','[]'));
 if meds is not null and not meds<@array['unidad','caja','kg','tira'] then raise exception 'Medidas no válidas'; end if;
 if meds is not null and not u=any(meds) then meds:=array_prepend(u,meds); end if;
 if p_id is null then
  insert into productos(nombre,unidad,unidades_por_caja,se_fetea,activo,alterna_unidad,caja_en,medidas)
  values(n,u,caja,coalesce((p_datos->>'se_fetea')::boolean,false),coalesce((p_datos->>'activo')::boolean,true),coalesce((p_datos->>'alterna_unidad')::boolean,false),case when p_datos->>'caja_en'='kg' then 'kg' else 'u' end,meds) returning id into pid;
 else
  select nombre into nombre_actual from productos where id=p_id for update;
  if not found then raise exception 'El producto ya no existe'; end if;
  if p_datos ? 'nombre_anterior' and nombre_actual is distinct from p_datos->>'nombre_anterior' then
   raise exception 'Otro administrador cambió el nombre. Cerrá y volvé a abrir el producto.' using errcode='40001';
  end if;
  if n<>nombre_actual then
   if exists(select 1 from catalogo_decisiones where clave=gestion_key(nombre_actual) and estado='vinculado' and producto_id<>p_id) then
    raise exception 'El nombre anterior está vinculado a otro producto. Revisá el vínculo antes de cambiarlo';
   end if;
   -- Los renglones históricos siguen resolviendo las medidas por el mismo producto.
   perform catalogo_resolver(nombre_actual,'vinculado',p_id);
  end if;
  update productos set nombre=n,unidad=u,unidades_por_caja=caja,se_fetea=coalesce((p_datos->>'se_fetea')::boolean,false),activo=coalesce((p_datos->>'activo')::boolean,true),alterna_unidad=coalesce((p_datos->>'alterna_unidad')::boolean,false),caja_en=case when p_datos->>'caja_en'='kg' then 'kg' else 'u' end,medidas=meds where id=p_id;pid:=p_id;
 end if;
 insert into prep_productos(nombre,frio,se_pesa) values(n,coalesce((p_datos->>'frio')::boolean,true),coalesce((p_datos->>'se_pesa')::boolean,false)) on conflict(nombre) do update set frio=excluded.frio,se_pesa=excluded.se_pesa,actualizado_en=now();
 -- Las preparaciones ya cargadas pueden conservar un nombre anterior.
 update prep_productos m set frio=coalesce((p_datos->>'frio')::boolean,true),
  se_pesa=coalesce((p_datos->>'se_pesa')::boolean,false),actualizado_en=now()
 from catalogo_decisiones d where d.producto_id=pid and d.estado='vinculado' and d.clave=gestion_key(m.nombre);
 if nullif(trim(p_origen),'') is not null then perform catalogo_resolver(p_origen,'vinculado',pid); end if;
 return pid;
end $$;

notify pgrst,'reload schema';
commit;
