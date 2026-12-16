-- Prueba de integración para la configuración de Marcial. Ejecutar completa.
-- Solo usa pedidos y etiquetas de prueba y revierte todos los cambios.
begin;
do $seed$
declare
  pid text := 'test_'||md5(gen_random_uuid()::text);
  item bigint;
  otro text := 'test_'||md5(gen_random_uuid()::text);
  jm uuid;
begin
  select user_id into strict jm from public.seg_usuarios where nombre='Juan Marcos';
  insert into public.pedidos(id,fecha,cliente,quien,retiro,fecha_entrega)
    values(pid,current_date,'Prueba transitoria de permisos','Oscar',false,current_date);
  insert into public.pedido_items(pedido_id,producto,cantidad,medida)
    values(pid,'Prueba permisos',2,'caja') returning id into item;
  insert into public.prep_items(item_id,separado,quien) values(item,true,'Mateo');
  insert into public.prep_cola(pedido_id,etapa,actualizado_por) values(pid,'listo','Mateo');
  insert into public.prep_pedidos(pedido_id,controlado) values(pid,true);
  insert into public.pedidos(id,fecha,cliente,quien,retiro,fecha_entrega)
    values(otro,current_date,'Prueba fecha permisos','Oscar',false,current_date);
  insert into public.pedido_items(pedido_id,producto,cantidad,medida)
    values(otro,'Prueba permisos',2,'caja');
  insert into public.prep_cola(pedido_id,etapa,actualizado_por) values(otro,'listo','Mateo');
  insert into public.prep_pedidos(pedido_id,controlado) values(otro,true);
  perform set_config('test.otro',otro,true);
  perform set_config('test.pedido',pid,true);
  perform set_config('test.renglon',item::text,true);
  perform set_config('test.firma',public.prep_firma(pid),true);
  perform set_config('request.jwt.claim.sub',jm::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',jm,'role','authenticated')::text,true);
end $seed$;
set local role authenticated;

do $test$
declare
  pid text := current_setting('test.pedido');
  item bigint := current_setting('test.renglon')::bigint;
  otro text := current_setting('test.otro');
  retiro_id text := 'test_'||md5(gen_random_uuid()::text);
  etid uuid := gen_random_uuid();
  resp jsonb;
begin
  perform public.pedido_mover_entrega(otro,current_date+1,current_date);
  if not exists(select from public.pedidos p join public.prep_pedidos c on c.pedido_id=p.id
    where p.id=otro and p.fecha_entrega=current_date+1 and not c.controlado)
    then raise exception 'La fecha o el control no se actualizaron';end if;

  -- La consulta no concede permiso para marcar llegadas.
  perform public.ruta_repartidor_leer(current_date,'manana');
  begin
    perform public.ruta_llegar(current_date,'manana',gen_random_uuid());
    raise exception 'Se permitió modificar la ruta';
  exception when insufficient_privilege then null; end;
  perform public.seg_etiqueta_guardar(etid,jsonb_build_object('nombre','Test '||substr(etid::text,1,8)));
  perform public.seg_etiqueta_guardar(etid,'{"dia_semana":3}');
  perform public.seg_etiqueta_borrar(etid);

  -- Control y preparación manuales siguen restringidos.
  begin
    perform public.prep_mover(pid,'preparando',(select version from public.prep_cola where pedido_id=pid),'Juan Marcos');
    raise exception 'Se permitió devolver manualmente';
  exception when insufficient_privilege then null; end;
  begin
    update public.prep_pedidos set controlado=false where pedido_id=pid;
    raise exception 'Se permitió modificar el control';
  exception when insufficient_privilege then null; end;
  begin
    perform public.prep_foto(item,'pedido-'||pid||'/foto.jpg',false,false,'Juan Marcos','{"peso":3}');
    raise exception 'Se permitió modificar un peso con una foto';
  exception when insufficient_privilege then null; end;

  perform public.prep_confirmar(pid,current_setting('test.firma'),'Juan Marcos','remito',true);
  perform public.prep_foto(item,'pedido-'||pid||'/foto.jpg',false,false,'Juan Marcos','{}');
  if not exists(select from public.prep_items i join public.prep_cola c on c.pedido_id=pid
    join public.pedidos p on p.id=pid where i.item_id=item and i.foto is not null and i.separado
      and c.etapa='listo' and p.remito_hecho) then raise exception 'Foto o remito incorrecto';end if;

  resp:=public.pedido_guardar_turno(jsonb_build_object('id',pid,'cliente','Prueba transitoria de permisos','fecha_entrega',current_date,'retiro',false,'notas','','direccion',''),
    jsonb_build_array(jsonb_build_object('id',item,'producto','Prueba permisos','cantidad',3,'medida','caja','orden',0,'fetear',false,'en_unidades',false,'sin_cuero',false)),true);
  if (resp->>'ok')::boolean is not true or not exists(
    select from public.prep_cola where pedido_id=pid and etapa='preparando'
  ) then raise exception 'No volvió automáticamente a preparación';end if;
  insert into public.pedidos(id,fecha,cliente,quien,retiro,fecha_entrega)
    values(retiro_id,current_date,'Prueba permisos retiro','Juan Marcos',true,current_date);
  insert into public.pedido_items(pedido_id,producto,cantidad,medida)
    values(retiro_id,'Prueba retiro',2,'caja') returning id into item;
  perform public.retiro_evidencia_guardar(item,'Prueba retiro',2,true,1.2,null,null,false,'Juan Marcos');
  if not exists(select from public.prep_items where item_id=item and peso=1.2) then raise exception 'No guardó el peso';end if;
end $test$;
select 'ok' as permisos;
rollback;

-- Interfaz de reparto. Puede preparar y consultar su ruta, sin marcar remitos.
begin;
do $seed$
declare
  pid text := 'test_'||md5(gen_random_uuid()::text);
  item bigint;
  jm uuid;
begin
  select usuario into strict jm from marcial_roles.asignacion where public.auditoria_usuario(usuario)='Mateo';
  insert into public.pedidos(id,fecha,cliente,quien,retiro,fecha_entrega)
    values(pid,current_date,'Prueba transitoria de permisos','Oscar',false,current_date);
  insert into public.pedido_items(pedido_id,producto,cantidad,medida)
    values(pid,'Prueba permisos',2,'caja') returning id into item;
  insert into public.prep_items(item_id,separado,quien) values(item,true,'Mateo');
  insert into public.prep_cola(pedido_id,etapa,actualizado_por) values(pid,'listo','Mateo');
  insert into public.prep_pedidos(pedido_id,controlado) values(pid,true);
  perform set_config('test.pedido',pid,true);
  perform set_config('test.renglon',item::text,true);
  perform set_config('test.firma',public.prep_firma(pid),true);
  perform set_config('request.jwt.claim.sub',jm::text,true);
  perform set_config('request.jwt.claims',jsonb_build_object('sub',jm,'role','authenticated')::text,true);
end $seed$;
set local role authenticated;

do $test$
declare
  pid text := current_setting('test.pedido');
  item bigint := current_setting('test.renglon')::bigint;
begin
  perform public.ruta_repartidor_leer(current_date,'manana');
  begin
    perform public.prep_confirmar(pid,current_setting('test.firma'),'Mateo','remito',true);
    raise exception 'Mateo pudo marcar un remito';
  exception when insufficient_privilege then null; end;
  perform public.prep_foto(item,'pedido-'||pid||'/foto.jpg',false,false,'Mateo','{}');
  perform public.prep_mover(pid,'preparando',(select version from public.prep_cola where pedido_id=pid),'Mateo');
  perform public.prep_mover(pid,'listo',(select version from public.prep_cola where pedido_id=pid),'Mateo');
end $test$;
select 'ok' as permisos;
rollback;
