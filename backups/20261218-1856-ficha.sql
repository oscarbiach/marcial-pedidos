CREATE OR REPLACE FUNCTION reparto_v2.ficha(k text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'reparto_v2'
AS $function$
declare b jsonb:=reparto_v2.ver(k); j jsonb; geo jsonb; p public.pedidos; r reparto_v2.parada; terminado boolean;
begin
select * into r from reparto_v2.parada where pedido=k;
if r.demo is not null then
 select jsonb_agg(t||(coalesce(r.armado->(t->>'id'),'{}'::jsonb)-'ok')||jsonb_build_object('zona',case t->>'id' when 'b' then 'Freezer' when 'a' then 'Frío' when 'c' then 'Frío' when 'f' then 'Frío' when 'g' then 'Frío' else 'Secos' end,'pesar',(t->>'id') in ('c','f','g'),'hecho',r.remito_demo or coalesce((r.armado->(t->>'id')->>'ok')::boolean,false),'imagenes',coalesce(r.armado->(t->>'id')->'imagenes','[]'))) into j from jsonb_array_elements(r.demo->'items') t;
 if r.lineas is null then
  b:=b||jsonb_build_object('items',(select coalesce(jsonb_agg(c.it order by c.ord,c.sub),'[]'::jsonb) from (
   select ord,0 as sub,jsonb_build_object('id',t->>'id','producto',t->>'producto','cantidad',coalesce((t->>'enviado')::numeric,(t->>'cantidad')::numeric),'medida',t->>'medida') as it
   from jsonb_array_elements(j) with ordinality a(t,ord) where coalesce((t->>'enviado')::numeric,(t->>'cantidad')::numeric)>0
   union all
   select ord,1,jsonb_build_object('id',(t->>'id')||':s','producto',t->>'sustituto','cantidad',(t->>'sustituto_cantidad')::numeric,'medida',t->>'sustituto_medida','sustituto_de',t->>'producto')
   from jsonb_array_elements(j) with ordinality a(t,ord) where t->>'sustituto' is not null
  ) c));
 end if;
 terminado:=not exists(select from jsonb_array_elements(j) t where not (t->>'hecho')::boolean);
 geo:=case split_part(k,'/',1) when 'PRUEBA-01' then '[-31.6398,-60.6923]'::jsonb when 'PRUEBA-02' then '[-31.6494,-60.7090]'::jsonb when 'PRUEBA-03' then '[-31.606,-60.686]'::jsonb else '[-31.640,-60.719]'::jsonb end;
 b:=b||jsonb_build_object('etapa',case when terminado then 'listo' else 'preparando' end,'remito',r.remito_demo,'vigente',terminado and r.remito_demo);
else
 select * into p from public.pedidos where id=k;
 if p.direccion_id is not null then select jsonb_build_array(latitud,longitud) into geo from public.cliente_direcciones where id=p.direccion_id;
 else select jsonb_build_array(latitud,longitud) into geo from public.clientes where (id=p.cliente_id or (p.cliente_id is null and nombre_key=lower(trim(p.cliente)))) and eliminado_en is null and not coalesce(ubicacion_pendiente,false) and lower(trim(coalesce(direccion,'')))=lower(trim(coalesce(p.direccion,''))) limit 1; end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id::text,'producto',i.producto,'cantidad',i.cantidad,'medida',coalesce(public.prep_medida(i,s.medida_real),'unidad'),'detalle',concat_ws(' ',case when i.fetear then 'Fetear' end,case when i.sin_cuero then 'Sin cuero' end),'peso',s.peso,'zona',case when i.producto ~* '(papa[s]? |congelad|pom claire|simplot)' then 'Freezer' when coalesce(m.frio,false) or coalesce(m.se_pesa,false) or i.fetear or public.prep_medida(i,s.medida_real)='kg' then 'Frío' else 'Secos' end,'pesar',coalesce(m.se_pesa,i.fetear or public.prep_medida(i,s.medida_real)='kg',false),'hecho',coalesce(s.separado,false),'imagenes',to_jsonb(array_remove(array_prepend(s.foto,coalesce(s.fotos_extra,'{}')),null)),'falta',s.falta,'enviado',case when s.falta then s.enviado end,'sustituto',s.sustituto,'sustituto_cantidad',s.sustituto_cantidad,'sustituto_medida',s.sustituto_medida,'sustituye',s.sustituye,'sustituto_peso',s.sustituto_peso,'subfotos',to_jsonb(array_remove(array_prepend(s.sustituto_foto,coalesce(s.sustituto_fotos_extra,'{}')),null))) order by i.orden,i.id),'[]') into j from public.pedido_items i left join public.prep_items s on s.item_id=i.id left join public.prep_productos m on m.nombre=i.producto where i.pedido_id=k;
 b:=b||jsonb_build_object('notas',p.notas);
end if;
return (b-'armado')||jsonb_build_object('tareas',j,'geo',geo);
end $function$
;
