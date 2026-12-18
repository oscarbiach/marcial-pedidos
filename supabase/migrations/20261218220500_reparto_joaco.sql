-- Clasificación por identidad de producto; control íntegro, desmarcar remito y recorrido en calle.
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
 select coalesce(jsonb_agg(jsonb_build_object('id',i.id::text,'producto',i.producto,'cantidad',i.cantidad,'medida',coalesce(public.prep_medida(i,s.medida_real),'unidad'),'detalle',concat_ws(' ',case when i.fetear then 'Fetear' end,case when i.sin_cuero then 'Sin cuero' end),'peso',s.peso,'zona',case when i.producto ~* '(papa[s]? |congelad|pom claire|simplot)' then 'Freezer' when coalesce(exacto.frio,canon.frio,m.frio,false) or coalesce(exacto.se_pesa,canon.se_pesa,m.se_pesa,false) or i.producto ~* '\m(roquefort|roquefor|queso azul)\M' or i.fetear or public.prep_medida(i,s.medida_real)='kg' then 'Frío' else 'Secos' end,'pesar',coalesce(exacto.se_pesa,canon.se_pesa,m.se_pesa,i.producto ~* '\m(roquefort|roquefor|queso azul)\M' or i.fetear or public.prep_medida(i,s.medida_real)='kg',false),'hecho',coalesce(s.separado,false),'imagenes',to_jsonb(array_remove(array_prepend(s.foto,coalesce(s.fotos_extra,'{}')),null)),'falta',s.falta,'enviado',case when s.falta then s.enviado end,'sustituto',s.sustituto,'sustituto_cantidad',s.sustituto_cantidad,'sustituto_medida',s.sustituto_medida,'sustituye',s.sustituye,'sustituto_peso',s.sustituto_peso,'subfotos',to_jsonb(array_remove(array_prepend(s.sustituto_foto,coalesce(s.sustituto_fotos_extra,'{}')),null))) order by i.orden,i.id),'[]') into j from public.pedido_items i left join public.prep_items s on s.item_id=i.id left join public.productos cat on cat.id=i.producto_id
 left join public.prep_productos exacto on exacto.nombre=i.producto
 left join public.prep_productos canon on canon.nombre=cat.nombre
 left join lateral (
  select cfg.frio,cfg.se_pesa from public.prep_productos cfg
  where exacto.nombre is null and canon.nombre is null and (
    lower(btrim(cfg.nombre))=lower(btrim(i.producto))
    or (length(btrim(cfg.nombre))>=6 and starts_with(lower(btrim(i.producto)),lower(btrim(cfg.nombre))||' ')))
  order by (lower(btrim(cfg.nombre))=lower(btrim(i.producto))) desc,
    length(cfg.nombre) desc,cfg.nombre
  limit 1
 ) m on true where i.pedido_id=k;
 b:=b||jsonb_build_object('notas',p.notas);
end if;
return (b-'armado')||jsonb_build_object('tareas',j,'geo',geo);
end $function$;

CREATE OR REPLACE FUNCTION public.marcial_viajes(x jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'reparto_v2'
AS $function$
declare efectivo_real numeric; enviado_real numeric; reemplazo text; cant_sub numeric; unidad_sub text; cubre numeric; foto_sub boolean; cambia_orig boolean; cambia_sub boolean; a text:=x->>'a'; v uuid:=(x->>'v')::uuid; k text:=x->>'k'; i text:=x->>'i'; op uuid:=(x->>'op')::uuid; u uuid:=auth.uid(); quien text:=public.auditoria_usuario(auth.uid()); hoy date:=(now() at time zone 'America/Argentina/Buenos_Aires')::date; h reparto_v2.viaje; r reparto_v2.parada; p public.pedidos; b jsonb; z jsonb; n int:=0; pr boolean; q numeric; c text; l text; otro text; vpago text:=x->>'pago'; inc boolean; fin text; archivo text:=x->>'archivo'; plan boolean:=public.marcial_puede('mapa.guardar') and public.marcial_puede('reparto.enviar'); office boolean:=public.marcial_puede('pedido.remito');
begin
 if u is null or (marcial_roles.efectivos(u)->>'menu.reparto')::boolean is false or not coalesce(plan or office and public.marcial_puede('reparto.control_ver') or public.marcial_puede('reparto.ruta') and public.marcial_puede('reparto.mi_ruta') or public.marcial_puede('reparto.cargar'),false) then raise exception 'Sin acceso a viajes';end if;
 if a='estados' then return coalesce((select jsonb_object_agg(g.pedido,coalesce(g.resultado,w.estado)) from reparto_v2.viaje w join reparto_v2.parada g on g.viaje=w.id where not w.prueba and (w.estado not in ('Cancelado','Rendido') or g.resultado in ('Parcial','No entregado'))),'{}'); end if;
 if a='lista' then
 return jsonb_build_object('plan',plan,'oficina',office,'hoy',hoy,'viajes',coalesce((select jsonb_agg(to_jsonb(w)||jsonb_build_object('total',(select count(*) from reparto_v2.parada g where g.viaje=w.id),'terminadas',(select count(*) from reparto_v2.parada g where g.viaje=w.id and g.resultado is not null),'avisos',(select count(*) from reparto_v2.parada g where g.viaje=w.id and (g.incidencia is not null or (not g.vuelta_ok and (g.resultado in ('Parcial','No entregado') or g.pago='Pendiente' or nullif(trim(g.novedad),'') is not null)) or (g.pago in ('WhatsApp por verificar','Foto por verificar','Mixto por verificar','Transferencia por verificar') and not g.confirmado)))) order by w.creado desc) from reparto_v2.viaje w where w.estado not in ('Rendido','Cancelado') or w.prueba and w.estado='Rendido' or w.creado>now()-interval '48 hours'),'[]'),
 'puede_turno',coalesce(plan and public.marcial_puede('pedido.turno'),false),
 'dias',case when plan then coalesce((select jsonb_object_agg(j.dia,j.cant) from (
 select coalesce(t.fecha_entrega,hoy) dia,count(*) cant from public.pedidos t join public.prep_cola f on f.pedido_id=t.id
 where t.estado='Pendiente' and t.eliminado_en is null and t.retiro is not true and f.etapa in ('por_preparar','preparando','listo') and not exists(select from reparto_v2.parada g where g.pedido=t.id and g.viaje is not null)
 group by 1) j),'{}'::jsonb) else '{}'::jsonb end,
 'libres',case when plan then coalesce((select jsonb_agg(reparto_v2.ficha(j.id) order by j.id) from (select t.id from public.pedidos t join public.prep_cola f on f.pedido_id=t.id where t.estado='Pendiente' and t.eliminado_en is null and t.retiro is not true and f.etapa in ('por_preparar','preparando','listo') and coalesce(t.fecha_entrega,hoy)=coalesce((x->>'fecha')::date,hoy) and not exists(select from reparto_v2.parada g where g.pedido=t.id and g.viaje is not null) union all select g.pedido from reparto_v2.parada g where g.demo is not null and g.viaje is null) j),'[]') else '[]'::jsonb end);
 end if;
 if a='detalle' then return (select to_jsonb(w)||jsonb_build_object('separados',
 case when w.estado='Preparando' then coalesce((select jsonb_agg(jsonb_build_array(hist.ped,hist.item) order by hist.ts desc) from
 (select e.datos->>'k' ped,e.datos->>'i' item,max(e.fecha) ts from reparto_v2.evento e where e.viaje=w.id and e.accion='separar' group by 1,2) hist),'[]'::jsonb) else '[]'::jsonb end,
 'paradas',coalesce((select jsonb_agg(reparto_v2.ficha(g.pedido) order by g.pos) from reparto_v2.parada g where g.viaje=w.id),'[]')) from reparto_v2.viaje w where w.id=v); end if;
 if a='turnoLibre' then
 if not coalesce(plan and public.marcial_puede('pedido.turno'),false) then raise exception 'Sin permiso para cambiar el turno';end if;
 if coalesce(x->>'turno','') not in ('manana','tarde') or coalesce(x->>'anterior','?') not in ('','manana','tarde') then raise exception 'Revisá el turno';end if;
 if (x->>'prueba')::boolean is true then
  update reparto_v2.parada set demo=jsonb_set(demo,'{turno}',to_jsonb(x->>'turno'))
  where pedido=k and demo is not null and viaje is null and coalesce(demo->>'turno','')=x->>'anterior';
  if not found then raise exception 'El pedido cambió o ya pertenece a otra ruta';end if;
  insert into public.reparto_pulso(id,revision) values(1,1) on conflict(id) do update set revision=public.reparto_pulso.revision+1;
  return jsonb_build_object('ok',true);
 end if;
 perform 1 from public.pedidos t join public.prep_cola f on t.id=f.pedido_id
 where t.id=k and t.estado='Pendiente' and t.eliminado_en is null and t.retiro is not true and coalesce(t.fecha_entrega,hoy)=(x->>'fecha')::date
 and f.etapa in ('por_preparar','preparando','listo') and t.turno=x->>'anterior' for update of t,f;
 if not found or exists(select 1 from reparto_v2.parada g where g.pedido=k and (g.viaje is not null or g.demo is not null)) then
  raise exception 'El pedido cambió o ya pertenece a otra ruta';
 end if;
 return public.pedido_cambiar_turno(k,x->>'turno',x->>'anterior');
 end if;
 if op is null then raise exception 'Falta identificación de operación';end if;
 perform pg_advisory_xact_lock(hashtextextended(op::text,5));
 if exists(select from reparto_v2.evento e where e.id=op and e.actor=u and e.datos=x) then return (select jsonb_build_object('v',e.viaje) from reparto_v2.evento e where e.id=op);end if;
 if a='crear' then
 if not coalesce(plan,false) or coalesce(jsonb_array_length(x->'ids'),0) not between 1 and 100 or nullif(trim(x->>'nombre'),'') is null then raise exception 'Elegí nombre y pedidos de la ruta';end if;
 pr:=coalesce((x->>'prueba')::boolean,false);
 insert into reparto_v2.viaje(fecha,nombre,prueba) values(coalesce((x->>'fecha')::date,hoy),left(trim(x->>'nombre'),70),pr) returning * into h; v:=h.id;
 for otro in select jsonb_array_elements_text(x->'ids') loop
 n:=n+1;
 if pr then
 update reparto_v2.parada set viaje=v,pos=n where pedido=otro and demo is not null and viaje is null and (not (x ? 'turnos') or coalesce(demo->>'turno','')=x->'turnos'->>otro);
 if not found then raise exception 'Prueba ya asignada';end if;
 else
 perform 1 from public.pedidos t join public.prep_cola f on t.id=f.pedido_id where t.id=otro and coalesce(t.fecha_entrega,hoy)=h.fecha and f.etapa in ('por_preparar','preparando','listo') and t.retiro is not true and t.estado='Pendiente' and t.eliminado_en is null and (not (x ? 'turnos') or coalesce(t.turno,'')=x->'turnos'->>otro) for update of t;
 if not found then raise exception 'El pedido cambió de turno o ya no está disponible';end if;
 insert into reparto_v2.parada(pedido,viaje,pos) values(otro,v,n);
 end if;end loop;
 else
 select * into h from reparto_v2.viaje where id=v for update;
 if not found or h.version is distinct from (x->>'version')::int then raise exception 'El viaje cambió. Actualizá antes de continuar.';end if;
 if h.estado='Cancelado' or (h.estado='Rendido' and a<>'reiniciar') then raise exception 'Viaje cerrado';end if;
 select * into r from reparto_v2.parada where pedido=k and viaje=v for update;
 if a not in ('salir','cancelar','rendir','reiniciar','finalizar','ordenar','incorporar','ordenarCalle','retornar','reabrir') and r.pedido is null then raise exception 'Pedido fuera de esta ruta';end if;
 if a in ('separar','pesada','ajustar','incidencia','documentar','resolver','reabrirProducto') and h.estado='Preparando' then
 if r.lineas is not null then raise exception 'Reiniciá el control de este pedido antes de cambiarlo'; end if;
 if not h.prueba then perform 1 from public.pedidos where id=k and estado='Pendiente' and eliminado_en is null and retiro is not true for update;
 if not found then raise exception 'El pedido cambió';end if;end if;
 b:=reparto_v2.ficha(k);
 if a='documentar' then
 perform public.marcial_exigir('pedido.remito');
 if b->>'etapa' is distinct from 'listo' or r.incidencia is not null then raise exception 'Terminá de preparar o resolvé la incidencia';end if;
 if exists(select from jsonb_array_elements(b->'tareas') t where (t->>'hecho')::boolean is not true) then raise exception 'Faltan productos de preparar en algún sector';end if;
 if not h.prueba then perform public.prep_validar(k);end if;
 if h.prueba then update reparto_v2.parada set remito_demo=true where pedido=k;
 else update public.pedidos set remito_hecho=true where id=k;end if;
 elsif a='reabrirProducto' then
 perform public.marcial_exigir('reparto.armado');perform public.marcial_exigir('reparto.separar');
 select value into z from jsonb_array_elements(b->'tareas') where value->>'id'=i;
 if (z->>'hecho')::boolean is not true or b->>'etapa' not in ('preparando','listo') or r.incidencia is not null or not exists(select from reparto_v2.evento e where e.viaje=v and e.accion='separar' and e.datos->>'k'=k and e.datos->>'i'=i) then raise exception 'Este producto cambió. Revisá el armado.';end if;
 if h.prueba then
 update reparto_v2.parada set armado=jsonb_set(armado,array[i],coalesce(armado->i,'{}'::jsonb)||'{"ok":false}'::jsonb),remito_demo=false where pedido=k;
 else
 if (b->>'remito')::boolean and b->>'etapa'<>'listo' then raise exception 'Oficina debe desmarcar el remito antes de corregir.';end if;
 update public.prep_items pi set separado=false,quien=public.auditoria_usuario(u),actualizado_en=now()
 from public.pedido_items it where pi.item_id=it.id and it.pedido_id=k and it.id=i::bigint and pi.separado;
 if not found then raise exception 'El producto cambió';end if;
 end if;
 elsif a='incidencia' then
 perform public.marcial_exigir('reparto.faltante');if nullif(trim(x->>'nota'),'') is null then raise exception 'Indicá el problema';end if;
 update reparto_v2.parada set incidencia=left(x->>'nota',400) where pedido=k;
 elsif a='resolver' then
 perform public.marcial_exigir('pedido.remito');update reparto_v2.parada set incidencia=null where pedido=k;
 else
 perform public.marcial_exigir('reparto.armado');
 select value into z from jsonb_array_elements(b->'tareas') where value->>'id'=i;
 if z is null or b->>'etapa' not in ('por_preparar','preparando') or (z->>'hecho')::boolean then raise exception 'Tarea modificada. Actualizá.';end if;
 if not h.prueba and b->>'etapa'='por_preparar' then perform public.marcial_exigir('reparto.mover');perform public.prep_mover(k,'preparando',(select version from public.prep_cola where pedido_id=k),quien);end if;
 if a='ajustar' then
 perform public.marcial_exigir('reparto.faltante');
 enviado_real:=(x->>'enviado')::numeric;
 reemplazo:=nullif(btrim(x->>'sustituto'),'');
 if enviado_real is null or enviado_real<0 or enviado_real>(z->>'cantidad')::numeric or enviado_real<>round(enviado_real,3) then raise exception 'Revisá cuánto se envía del producto original';end if;
 if reemplazo is not null or z->>'sustituto' is not null then perform public.marcial_exigir('reparto.sustituir');end if;
 if reemplazo is not null then
  cant_sub:=(x->>'cant_sub')::numeric; unidad_sub:=x->>'unidad_sub';cubre:=(x->>'cubre')::numeric;
  if length(reemplazo)>160 or lower(reemplazo)=lower(trim(z->>'producto')) or coalesce(unidad_sub,'') not in ('unidad','kg','caja','tira') or coalesce(cant_sub,0)<=0 or cant_sub>999999 or cant_sub<>round(cant_sub,3) or coalesce(cubre,0)<=0 or cubre>(z->>'cantidad')::numeric-enviado_real or cubre<>round(cubre,3) then raise exception 'Revisá el sustituto y la cantidad que reemplaza';end if;
 end if;
 cambia_orig:=coalesce((z->>'enviado')::numeric,(z->>'cantidad')::numeric) is distinct from enviado_real;
 cambia_sub:=(z->>'sustituto',(z->>'sustituto_cantidad')::numeric,z->>'sustituto_medida') is distinct from (reemplazo,cant_sub,unidad_sub);
 if h.prueba then
  update reparto_v2.parada set armado=armado||jsonb_build_object(i,jsonb_build_object(
    'falta',enviado_real<(z->>'cantidad')::numeric,'enviado',enviado_real,
    'sustituto',reemplazo,'sustituto_cantidad',cant_sub,'sustituto_medida',unidad_sub,'sustituye',cubre,
    'imagenes',case when cambia_orig then '[]'::jsonb else z->'imagenes' end,
    'subfotos',case when cambia_sub then '[]'::jsonb else coalesce(z->'subfotos','[]') end)) where pedido=k;
 else
  insert into public.prep_items(item_id) values(i::bigint) on conflict(item_id) do nothing;
  update public.prep_items set falta=enviado_real<(z->>'cantidad')::numeric,enviado=case when enviado_real<(z->>'cantidad')::numeric then enviado_real end,
    sustituto=reemplazo,sustituto_cantidad=cant_sub,sustituto_medida=unidad_sub,sustituye=cubre,
    peso=case when not cambia_orig then peso end,peso_revision=case when not cambia_orig then peso_revision end,
    foto=case when not cambia_orig then foto end,fotos_extra=case when cambia_orig then '{}' else fotos_extra end,
    sustituto_peso=case when not cambia_sub then sustituto_peso end,sustituto_peso_revision=case when not cambia_sub then sustituto_peso_revision end,
    sustituto_foto=case when not cambia_sub then sustituto_foto end,sustituto_fotos_extra=case when cambia_sub then '{}' else sustituto_fotos_extra end,
    quien=public.auditoria_usuario(u),actualizado_en=now() where item_id=i::bigint;
  if (cambia_orig or cambia_sub) and (b->>'remito')::boolean then update public.pedidos set remito_hecho=false where id=k;end if;
 end if;
 elsif a='pesada' then
 foto_sub:=coalesce((x->>'sub')::boolean,false);
 if foto_sub and z->>'sustituto' is null then raise exception 'Primero elegí el sustituto';end if;
 perform public.marcial_exigir('reparto.foto');
 if h.prueba then
 if archivo is not null and not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'Repetí la foto';end if;
 update reparto_v2.parada set armado=armado||jsonb_build_object(i,coalesce(armado->i,'{}')||jsonb_build_object(case when foto_sub then 'subfotos' else 'imagenes' end,coalesce(z->(case when foto_sub then 'subfotos' else 'imagenes' end),'[]')||jsonb_build_array(coalesce(archivo,'simulada')))) where pedido=k;
 else
 if not exists(select from storage.objects where bucket_id='preparacion' and name=archivo and name like 'pedido-'||k||'/%') then raise exception 'Falta la foto de la balanza';end if;
 perform public.prep_foto(i::bigint,archivo,foto_sub,false,quien,'{}');
 end if;
 else
 perform public.marcial_exigir('reparto.separar');
 if coalesce((z->>'enviado')::numeric,(z->>'cantidad')::numeric)>0 and coalesce(jsonb_array_length(z->'imagenes'),0)=0 then raise exception 'Falta la foto del producto';end if;
 if z->>'sustituto' is not null and coalesce(jsonb_array_length(z->'subfotos'),0)=0 then raise exception 'Falta la foto del sustituto';end if;
 if jsonb_array_length(b->'items')=0 then raise exception 'No hay productos para enviar. Avisá a oficina o agregá un sustituto.';end if;
 if (x->>'cantidad')::numeric is distinct from (z->>'cantidad')::numeric then raise exception 'La cantidad no coincide. Revisá el conteo o informá un faltante.';end if;
 if h.prueba then
 update reparto_v2.parada set armado=armado||jsonb_build_object(i,coalesce(armado->i,'{}')||'{"ok":true}'::jsonb) where pedido=k;
 else
 insert into public.prep_items(item_id,separado,quien) values(i::bigint,true,quien) on conflict(item_id) do update set separado=true,quien=excluded.quien,actualizado_en=now();
 if not exists(select from public.pedido_items it left join public.prep_items pi on it.id=pi.item_id where it.pedido_id=k and not coalesce(pi.separado,false)) then
 perform public.marcial_exigir('reparto.listo');perform public.prep_mover(k,'listo',(select version from public.prep_cola where pedido_id=k),quien);end if;
 end if;end if;end if;
 elsif a='recibir' and h.estado='Regreso' then
 perform public.marcial_exigir('pedido.remito');update reparto_v2.parada set vuelta_ok=true where pedido=k;
 elsif a='completarArmado' and h.estado='Preparando' and not h.prueba then
  perform public.marcial_exigir('reparto.armado');
  perform public.marcial_exigir('reparto.listo');
  perform 1 from public.pedidos where id=k for update;
  b:=reparto_v2.ficha(k);
  if r.lineas is not null or r.incidencia is not null or b->>'etapa' not in ('por_preparar','preparando') or coalesce(jsonb_array_length(b->'items'),0)=0
    or exists(select 1 from jsonb_array_elements(b->'tareas') t where (t->>'hecho')::boolean is not true) then raise exception 'Revisá los productos pendientes';end if;
  if b->>'etapa'='por_preparar' then
   perform public.marcial_exigir('reparto.mover');
   perform public.prep_mover(k,'preparando',(select version from public.prep_cola where pedido_id=k),quien);
  end if;
  perform public.prep_mover(k,'listo',(select version from public.prep_cola where pedido_id=k),quien);
 elsif a in ('ordenar','incorporar') then
  if not coalesce(plan,false) then raise exception 'Sin permiso para organizar la ruta';end if;
  if h.estado<>'Preparando' or h.salida is not null or exists(select from reparto_v2.parada g where g.viaje=v and (g.llegada is not null or g.resultado is not null)) then raise exception 'La ruta ya salió';end if;
  if jsonb_typeof(x->'ids') is distinct from 'array' or jsonb_array_length(x->'ids') not between 1 and 100 or
     exists(select 1 from jsonb_array_elements(x->'ids') j where jsonb_typeof(j)<>'string') then raise exception 'Revisá las paradas';end if;
  n:=jsonb_array_length(x->'ids');
  if n<>(select count(distinct j.id) from jsonb_array_elements_text(x->'ids') j(id)) or
     n<>(select count(*) from reparto_v2.parada g where g.viaje=v)+(case when a='incorporar' then 1 else 0 end) or
     exists(select from reparto_v2.parada g where g.viaje=v and not ((x->'ids') ? g.pedido)) then raise exception 'Faltan o se repiten pedidos';end if;
  -- La camioneta se carga al revés. El tramo iniciado conserva su orden desde el fondo.
  if exists(select from reparto_v2.parada g join jsonb_array_elements_text(x->'ids') with ordinality j(id,ord) on j.id=g.pedido
    where g.viaje=v and g.pos>=(select min(f.pos) from reparto_v2.parada f where f.viaje=v and f.cargas<>'{}')
    and j.ord<>g.pos+(case when a='incorporar' then 1 else 0 end)) then raise exception 'La carga empezó. Mantené al final las paradas con carga';end if;
  if a='incorporar' then
   if h.prueba or k is null or not ((x->'ids') ? k) or h.fecha is distinct from (x->>'fecha')::date then raise exception 'Revisá el pedido y la fecha';end if;
   perform 1 from public.pedidos t join public.prep_cola f on f.pedido_id=t.id where t.id=k and t.estado='Pendiente'
     and t.eliminado_en is null and t.retiro is not true and coalesce(t.fecha_entrega,hoy)=h.fecha
     and coalesce(t.turno,'')=x->>'turno' and f.etapa in ('por_preparar','preparando','listo') for update of t,f;
   if not found then raise exception 'El pedido cambió o salió de Reparto';end if;
   if not exists(select from public.pedido_items it where it.pedido_id=k) then raise exception 'El pedido no tiene productos';end if;
   if exists(select from reparto_v2.parada g where g.pedido=k) then raise exception 'El pedido ya está asignado a una ruta';end if;
   insert into reparto_v2.parada(pedido,viaje,pos) select k,v,j.ord from jsonb_array_elements_text(x->'ids') with ordinality j(id,ord) where j.id=k;
  end if;
  update reparto_v2.parada g set pos=j.ord from jsonb_array_elements_text(x->'ids') with ordinality as j(id,ord)
    where g.viaje=v and g.pedido=j.id and g.pos is distinct from j.ord;
 elsif a in ('cancelar','reiniciar') then
 if not coalesce(plan,false) or (a='reiniciar' and not h.prueba) or (not h.prueba and (h.estado<>'Preparando' or exists(select from reparto_v2.parada g where g.viaje=v and g.cargas<>'{}'))) then raise exception 'Solo oficina puede liberar una ruta sin carga o reiniciar pruebas';end if;
 if h.prueba then update reparto_v2.parada set armado='{}',remito_demo=false,incidencia=null,vuelta_ok=false,viaje=null,pos=null,instruccion=null,importe=null,efectivo_cobrado=null,firma=null,lineas=null,controles='{}',cargas='{}',llegada=null,entrega_en=null,bajas='{}',foto=null,comprobante=null,pago=null,resultado=null,novedad=null,confirmado=false where viaje=v;
 else delete from reparto_v2.parada where viaje=v and demo is null;end if;
 update reparto_v2.viaje set estado='Cancelado' where id=v;
 elsif a='desmarcarRemito' then
  b:=reparto_v2.ficha(k);
  perform public.marcial_exigir('pedido.desmarcar_remito');
  if h.estado<>'Preparando' or h.salida is not null or r.resultado is not null or r.llegada is not null or r.cargas<>'{}' then raise exception 'No se puede desmarcar el remito después de iniciar la carga de este pedido';end if;
  if (b->>'remito')::boolean is not true then raise exception 'El remito ya estaba pendiente';end if;
  if h.prueba then update reparto_v2.parada set remito_demo=false where pedido=k;
  else
   update public.pedidos set remito_hecho=false where id=k and estado='Pendiente' and eliminado_en is null and retiro is not true and remito_hecho is true;
   if not found then raise exception 'El pedido cambió';end if;
  end if;
  update reparto_v2.parada set controles='{}',firma=null,lineas=null where pedido=k;
 elsif a='ordenarCalle' then
  perform public.marcial_exigir('reparto.ruta');
  perform public.marcial_exigir('reparto.mi_ruta');
  perform public.marcial_exigir('reparto.llegar');
  if h.estado<>'En la calle' or h.salida is null or h.finalizado_en is not null then raise exception 'La ruta ya no está en la calle';end if;
  if x->>'carga_confirmada' is distinct from 'si' then raise exception 'Confirmá que podés acceder a la mercadería en el nuevo orden';end if;
  if jsonb_typeof(x->'ids') is distinct from 'array' or jsonb_array_length(x->'ids') not between 1 and 100 or exists(select from jsonb_array_elements(x->'ids') j where jsonb_typeof(j)<>'string') then raise exception 'Revisá las paradas';end if;
  n:=jsonb_array_length(x->'ids');
  if n<>(select count(distinct j.id) from jsonb_array_elements_text(x->'ids') j(id)) or n<>(select count(*) from reparto_v2.parada g where g.viaje=v) or exists(select from reparto_v2.parada g where g.viaje=v and not (x->'ids' ? g.pedido)) then raise exception 'Faltan o se repiten pedidos';end if;
  if exists(select from reparto_v2.parada g join jsonb_array_elements_text(x->'ids') with ordinality j(id,ord) on j.id=g.pedido
    where g.viaje=v and (g.resultado is not null or g.llegada is not null or g.bajas<>'{}') and j.ord<>g.pos) then raise exception 'Las entregas realizadas o iniciadas no se pueden mover';end if;
  update reparto_v2.parada g set pos=j.ord from jsonb_array_elements_text(x->'ids') with ordinality j(id,ord)
    where g.viaje=v and g.pedido=j.id and g.pos is distinct from j.ord;
 elsif a='consigna' then
 perform public.marcial_exigir('pedido.remito');
 if h.estado not in ('Preparando','En la calle') or r.resultado is not null or coalesce(x->>'modo','') not in ('Cobrar','No cobrar') then raise exception 'Revisá la instrucción';end if;
 if x->>'modo'='Cobrar' and coalesce((reparto_v2.ficha(k)->>'pagado')::boolean,false) then raise exception 'El pago ya está confirmado';end if;
 if x->>'documentar'='si' then
 b:=reparto_v2.ficha(k);
 if h.estado<>'Preparando' or r.incidencia is not null or r.lineas is not null or reparto_v2.ficha(k)->>'etapa' is distinct from 'listo' then raise exception 'Revisá el pedido antes del remito';end if;
 if exists(select from jsonb_array_elements(b->'tareas') t where (t->>'hecho')::boolean is not true) then raise exception 'Faltan productos de preparar en algún sector';end if;
 if not h.prueba then perform public.prep_validar(k);end if;
 if h.prueba then update reparto_v2.parada set remito_demo=true where pedido=k;
 else update public.pedidos set remito_hecho=true where id=k and estado='Pendiente' and eliminado_en is null and retiro is not true;
 if not found then raise exception 'El pedido cambió';end if;end if;
 end if;
 update reparto_v2.parada set instruccion=x->>'modo',importe=null where pedido=k;
 elsif a='revisar' and h.estado='Preparando' then
 perform public.marcial_exigir('reparto.control');
 if r.cargas<>'{}' and x->>'descargado' is distinct from 'si' then raise exception 'Primero quitá los bultos de la camioneta';end if;
 update reparto_v2.parada set controles='{}',cargas='{}',firma=null,lineas=null where pedido=k;
 elsif a in ('control','carga','controlPedido','cargaPedido','cargaParcial') and h.estado='Preparando' then
 perform public.marcial_exigir(case when a in ('control','controlPedido') then 'reparto.control' else 'reparto.cargar' end);
 if not h.prueba then perform 1 from public.pedidos where id=k for update; end if;
 b:=reparto_v2.ficha(k);
 if r.incidencia is not null or exists(select from reparto_v2.parada g where g.viaje=v and (g.incidencia is not null or (reparto_v2.ficha(g.pedido)->>'remito')::boolean is not true or reparto_v2.ficha(g.pedido)->>'etapa'<>'listo' or exists(select from jsonb_array_elements(reparto_v2.ficha(g.pedido)->'tareas') t where (t->>'hecho')::boolean is not true))) then raise exception 'Antes del control completá preparación y remitos de toda la ruta';end if; if not (b->>'vigente')::boolean then raise exception 'Revisá preparación y remito. Si cambió, reiniciá este control.';end if;
 if a in ('controlPedido','cargaPedido','cargaParcial') then
 if b->'items' is distinct from x->'items' or coalesce(jsonb_array_length(b->'items'),0)=0 then raise exception 'Cambió el pedido. Revisá la lista.';end if;
 select jsonb_object_agg(t->>'id',true) into z from jsonb_array_elements(b->'items') t;
 else
 select value into z from jsonb_array_elements(b->'items') where value->>'id'=i;
 if z is null or z is distinct from x->'item' then raise exception 'Producto modificado. Actualizá.';end if;
 z:=jsonb_build_object(i,true);
 end if;
 if a in ('control','controlPedido') then
 if not h.prueba then perform public.prep_validar(k);perform public.prep_pesos_revisados(k);end if;
 update reparto_v2.parada set controles=controles||z,lineas=b->'items',firma=case when not h.prueba then public.prep_firma(k) end where pedido=k;
 else
 if exists(select from reparto_v2.parada g where g.viaje=v and (g.lineas is null or exists(select from jsonb_array_elements(g.lineas) t where not (g.controles ? (t->>'id')) or (g.pos>r.pos and not (g.cargas ? (t->>'id')))))) then raise exception 'Terminá los controles y cargá desde la última parada';end if;
 if a='cargaParcial' then
  if jsonb_typeof(x->'marcas') is distinct from 'object' or exists(
    select from jsonb_each(x->'marcas') j where not (z ? j.key) or j.value<>'true'::jsonb
  ) then raise exception 'Revisá los productos cargados';end if;
  -- Las marcas de la pantalla inmovilizan la parada. Solo Siguiente confirma la carga.
  update reparto_v2.parada set cargas=(cargas-'_parcial')||
    (case when x->'marcas'='{}'::jsonb then '{}'::jsonb else jsonb_build_object('_parcial',x->'marcas') end) where pedido=k;
 else
  update reparto_v2.parada set cargas=(cargas-'_parcial')||z where pedido=k;
 end if;
 end if;
 elsif a='salir' and h.estado='Preparando' then
 perform public.marcial_exigir('reparto.cargar');
 for r in select * from reparto_v2.parada g where g.viaje=v loop
 if not h.prueba then perform 1 from public.pedidos where id=r.pedido for update;end if;
 b:=reparto_v2.ficha(r.pedido);
 if r.incidencia is not null or r.instruccion is null or r.lineas is null or jsonb_array_length(r.lineas)=0 or (b->>'vigente')::boolean is not true or exists(select from jsonb_array_elements(r.lineas) t where not (r.cargas ? (t->>'id')) or not (r.controles ? (t->>'id'))) then raise exception 'Falta control, carga o instrucción de cobro para %',b->>'cliente';end if;
 end loop;
 update reparto_v2.viaje set estado='En la calle',salida=now() where id=v;
 elsif a in ('llegue','baja','bajaPedido','foto','comprobante','entrega','ausente') and h.estado='En la calle' then
 perform public.marcial_exigir('reparto.ruta');
 if r.resultado is not null or exists(select from reparto_v2.parada g where g.viaje=v and g.pos<r.pos and g.resultado is null) then raise exception 'Revisá la próxima parada';end if;
 if a='llegue' then perform public.marcial_exigir('reparto.llegar');
 update reparto_v2.parada set llegada=coalesce(llegada,now()) where pedido=k;
 elsif r.llegada is null then raise exception 'Primero marcá Llegué';
 else
 perform public.marcial_exigir('reparto.entregar');
 if a='bajaPedido' then
 if r.lineas is distinct from x->'items' or coalesce(jsonb_array_length(r.lineas),0)=0 or jsonb_typeof(x->'bajas') is distinct from 'object' then raise exception 'Revisá los productos';end if;
 b:='{}'::jsonb;
 for z in select value from jsonb_array_elements(r.lineas) loop
 i:=z->>'id';q:=(x->'bajas'->i->>'n')::numeric;
 if q is null or q<0 or q>(z->>'cantidad')::numeric or q<>round(q,3) and q<>(z->>'cantidad')::numeric then raise exception 'Revisá cuánto bajaste de %',z->>'producto';end if;
 b:=b||jsonb_build_object(i,jsonb_build_object('n',q));
 end loop;
 update reparto_v2.parada set bajas=b,foto=case when bajas=b then foto end where pedido=k;
 elsif a='baja' then
 select value into z from jsonb_array_elements(r.lineas) where value->>'id'=i;
 q:=(x->>'cantidad')::numeric;
 if z is null or q is null or q<0 or q>(z->>'cantidad')::numeric then raise exception 'Revisá la cantidad recibida';end if;
 update reparto_v2.parada set bajas=bajas||jsonb_build_object(i,jsonb_build_object('n',q,'motivo',left(x->>'motivo',250))),foto=null where pedido=k;
 elsif a in ('foto','comprobante') then
 perform public.marcial_exigir('reparto.foto');
 if a='comprobante' then perform public.marcial_exigir('reparto.cobrar');end if;
 if not exists(select from storage.objects where bucket_id='marcial-viajes' and name=archivo and split_part(name,'/',1)=u::text and split_part(name,'/',2)=v::text) then raise exception 'No se recibió la foto';end if;
 if a='foto' and exists(select from jsonb_array_elements(r.lineas) t where not (r.bajas ? (t->>'id'))) then raise exception 'Resolvé todos los productos antes de fotografiar';end if;
 update reparto_v2.parada set foto=case when a='foto' then archivo else foto end, comprobante=case when a='comprobante' then archivo else comprobante end where pedido=k;
 else
 if a='ausente' then
 if exists(select from jsonb_each(r.bajas) t where (t.value->>'n')::numeric>0) then raise exception 'Revisá lo que ya bajaste';end if;
 fin:='No entregado';vpago:='Revisar';
 else
 if exists(select from jsonb_array_elements(r.lineas) t where not (r.bajas ? (t->>'id'))) then raise exception 'Faltan productos por resolver';end if;
 inc:=exists(select from jsonb_array_elements(r.lineas) t where (r.bajas->(t->>'id')->>'n')::numeric<>(t->>'cantidad')::numeric);
 fin:=case when not inc then 'Entregado' when exists(select from jsonb_each(r.bajas) t where (t.value->>'n')::numeric>0) then 'Parcial' else 'No entregado' end;
 if fin='No entregado' then vpago:='Revisar';
 else
 if not h.prueba then select * into p from public.pedidos where id=k for update;end if;
 if r.instruccion='Cobrar' and not coalesce(p.pago_confirmado,false) then
 perform public.marcial_exigir('reparto.cobrar');
 if coalesce(vpago,'') not in ('Efectivo','Transferencia por verificar','Mixto por verificar','Foto por verificar','Pendiente') or (vpago='Foto por verificar' and r.comprobante is null) then raise exception 'Elegí cómo pagó el cliente';end if;
 if vpago in ('Efectivo','Mixto por verificar') then
 efectivo_real:=(x->>'efectivo')::numeric;
 if efectivo_real is null or efectivo_real<=0 or efectivo_real>999999999 or efectivo_real<>round(efectivo_real,2) then raise exception 'Ingresá el efectivo recibido en la versión actual de la app';end if;
 end if;
 else if vpago is distinct from 'Sin cobro' then raise exception 'Pago actualizado. Revisá antes de cobrar.';end if;end if;
 end if;end if;
 update reparto_v2.parada set resultado=fin,entrega_en=clock_timestamp(),pago=vpago,efectivo_cobrado=efectivo_real,novedad=left(x->>'nota',400) where pedido=k;
 if fin='Entregado' and not h.prueba then
 if public.prep_firma(k) is distinct from r.firma or not coalesce(p.remito_hecho,false) then raise exception 'Pedido modificado. Consultá a oficina.';end if;
 perform public.prep_confirmar(k,r.firma,quien,'control',true);
 perform public.prep_cargar(k,r.firma,quien);
 end if;
 if not exists(select from reparto_v2.parada g where g.viaje=v and g.resultado is null) then update reparto_v2.viaje set estado='Regreso' where id=v;end if;
 end if;end if;
 elsif a='verificar' and r.pago in ('WhatsApp por verificar','Foto por verificar','Mixto por verificar','Transferencia por verificar') then
 perform public.marcial_exigir('pedido.remito');
 update reparto_v2.parada set confirmado=true where pedido=k;
 elsif a='retornar' and h.estado='Regreso' and h.retorno_en is null and h.finalizado_en is null then
 perform public.marcial_exigir('reparto.ruta');perform public.marcial_exigir('reparto.volver');
 if exists(select from reparto_v2.parada g where g.viaje=v and g.resultado is null) then raise exception 'Quedan entregas pendientes';end if;
 update reparto_v2.viaje set retorno_en=clock_timestamp() where id=v;
 elsif a='reabrir' and h.estado='Regreso' and h.finalizado_en is not null and h.cierre is null then
 perform public.marcial_exigir('reparto.ruta');perform public.marcial_exigir('reparto.volver');
 update reparto_v2.viaje set finalizado_en=null where id=v;
 elsif a='finalizar' and h.estado='Regreso' then

 perform public.marcial_exigir('reparto.ruta');
 perform public.marcial_exigir('reparto.volver');
 if h.finalizado_en is not null then raise exception 'Reparto finalizado. Actualizá la ruta.';end if;
 if not exists(select from reparto_v2.parada g where g.viaje=v) or exists(select from reparto_v2.parada g where g.viaje=v and g.resultado is null) then raise exception 'Todavía hay paradas pendientes';end if;
 update reparto_v2.viaje set finalizado_en=now() where id=v;
 elsif a='rendir' and h.estado='Regreso' then
 if h.finalizado_en is null then raise exception 'El repartidor todavía no finalizó';end if;
 perform public.marcial_exigir('pedido.remito');
 if exists(select from reparto_v2.parada g where g.viaje=v and not g.vuelta_ok and (g.resultado<>'Entregado' or g.pago='Pendiente' or nullif(trim(g.novedad),'') is not null)) then raise exception 'Falta revisar devoluciones o cobros';end if; if (x->>'efectivo')::numeric is distinct from (select coalesce(sum(coalesce(g.efectivo_cobrado,case when g.pago='Efectivo' then g.importe end)),0) from reparto_v2.parada g where g.viaje=v and g.pago in ('Efectivo','Mixto por verificar')) then raise exception 'El efectivo no coincide. Revisá antes de recibir.';end if;
 if exists(select from reparto_v2.parada g where g.viaje=v and g.pago in ('WhatsApp por verificar','Foto por verificar','Mixto por verificar','Transferencia por verificar') and not g.confirmado) then raise exception 'Quedan transferencias por verificar';end if;
 update reparto_v2.viaje set estado='Rendido',cierre=now() where id=v;
 else raise exception 'Acción fuera de etapa';end if;
 update reparto_v2.viaje set version=version+1 where id=v;
 end if;
 insert into reparto_v2.evento(id,viaje,actor,accion,datos) values(op,v,u,a,x);
 if x->>'detalle'='si' and a not in ('cancelar','reiniciar') then
 return jsonb_build_object('v',v,'detalle',public.marcial_viajes(jsonb_build_object('a','detalle','v',v)));
 end if;
 return jsonb_build_object('v',v);
end$function$;
