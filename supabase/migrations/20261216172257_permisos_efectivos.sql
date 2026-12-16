-- Permisos efectivos compartidos por la app, la tuerca y los controles de escritura.
begin;
set local lock_timeout='5s';
select version from marcial_roles.control where id for update;

-- Una acción desactivada nunca se vuelve a activar por habilitar su requisito.
-- Los permisos administrativos de ficha se validan por separado en panel_exigir:
-- crear clientes al cargar pedidos no requiere acceso a la tuerca.
create function marcial_roles.requisitos() returns jsonb language sql immutable set search_path='' as $$
 select '{
  "pedido.peso_retiro":["menu.pedidos"],
  "pedido.quitar_foto":["menu.pedidos"],
  "pedido.foto_retiro":["menu.pedidos"],
  "pedidos.vaciar_papelera":["menu.pedidos"],
  "reparto.retiros":["menu.pedidos"],
  "mapa.ubicaciones":["menu.mapa"],
  "mapa.entregas":["menu.mapa"],
  "mapa.ver_todos":["menu.mapa"],
  "mapa.alternar":["menu.mapa"],
  "mapa.filtros":["menu.mapa"],
  "mapa.destinos":["mapa.ubicaciones"],
  "mapa.ubicar":["mapa.ubicaciones"],
  "mapa.corregir":["mapa.ubicaciones"],
  "mapa.cambiar_direccion":["mapa.ubicaciones"],
  "mapa.ruta":["mapa.ver_todos"],
  "mapa.guardar":["mapa.ruta"],
  "mapa.agregar":["mapa.ruta"],
  "mapa.quitar":["mapa.ruta"],
  "mapa.orden":["mapa.ruta"],
  "mapa.descartar":["mapa.ruta"],
  "mapa.optimizar":["mapa.orden"],
  "mapa.operar_entregas":["mapa.entregas","reparto.ruta"],
  "seguimiento.etiquetar":["menu.clientes"],
  "seguimiento.etiquetas":["menu.clientes"],
  "seguimiento.borrar_etiqueta":["menu.clientes"],
  "reparto.foto":["menu.reparto"],
  "reparto.armado":["menu.reparto"],
  "reparto.control_ver":["menu.reparto"],
  "reparto.hojas":["menu.reparto"],
  "reparto.quitar_foto":["menu.reparto"],
  "reparto.mover":["menu.reparto"],
  "reparto.volver":["menu.reparto"],
  "reparto.listo":["menu.reparto"],
  "reparto.retirar":["menu.reparto"],
  "reparto.cargar":["reparto.control_ver","reparto.control","pedido.despachar"],
  "reparto.hoja_guardar":["reparto.hojas"],
  "reparto.hoja_copiar":["reparto.hojas"],
  "reparto.hoja_eliminar":["reparto.hojas"],
  "reparto.llegar":["reparto.ruta"],
  "reparto.control":["menu.reparto"],
  "reparto.mi_ruta":["menu.reparto"],
  "bitacora.fichar":["menu.bitacora"],
  "bitacora.pausa":["bitacora.fichar"],
  "pedido.fijo_crear":["pedido.fijos"],
  "pedido.fijo_editar":["pedido.fijos"],
  "pedido.fijo_quitar":["pedido.fijos"],
  "reparto.entregar":["reparto.ruta"],
  "reparto.deshacer":["reparto.ruta"],
  "reparto.cobrar":["reparto.ruta"],
  "comprobantes.revisar":["comprobantes.historial"],
  "comprobantes.restaurar":["comprobantes.papelera"],
  "mapa.extra":["mapa.agregar","mapa.guardar"],
  "mapa.limpiar":["mapa.quitar","mapa.guardar"],
  "reparto.enviar":["menu.pedidos"]
 }'::jsonb
$$;
revoke all on function marcial_roles.requisitos() from public,anon,authenticated;

-- Detener la migración si se usó una clave inexistente o se introdujo un ciclo.
do $$
begin
 if exists (
  with recursive aristas as (
   select key k, jsonb_array_elements_text(value) padre from jsonb_each(marcial_roles.requisitos())
  ), ramas as (
   select k,padre,array[k] ruta from aristas
   union all select r.k,a.padre,r.ruta||r.padre from ramas r join aristas a on a.k=r.padre
   where not r.padre=any(r.ruta)
  ) select from ramas where padre=any(ruta) or not exists(select from marcial_roles.catalogo where clave=k)
     or not exists(select from marcial_roles.catalogo where clave=padre)
 ) then raise exception 'Dependencias de permisos inválidas';end if;
end $$;

create function marcial_roles.aplicar_requisitos(r jsonb) returns jsonb language sql immutable set search_path='' as $$
 with recursive aristas as (
   select key k,jsonb_array_elements_text(value) padre from jsonb_each(marcial_roles.requisitos())
 ), bloqueados(k) as (
   select k from aristas where not coalesce((r->>padre)::boolean,padre like 'menu.%')
   union select a.k from aristas a join bloqueados b on b.k=a.padre
 )
 select r||coalesce((select jsonb_object_agg(k,false) from bloqueados where r ? k),'{}'::jsonb)
$$;
revoke all on function marcial_roles.aplicar_requisitos(jsonb) from public,anon,authenticated;

-- Cambios puntuales con control de versión. Se conservan firmas, propietarios y permisos.
create function pg_temp.ajustar(f regprocedure, antes text, despues text)
returns void language plpgsql as $$
declare cuerpo text; ddl text;
begin
 select replace(prosrc,chr(13),''),replace(pg_get_functiondef(oid),chr(13),'')
 into strict cuerpo,ddl from pg_proc where oid=f;
 if cardinality(string_to_array(cuerpo,antes))<>2 or strpos(ddl,cuerpo)=0 then
   raise exception 'Revisar versión de %: %',f,left(antes,60);
 end if;
 execute replace(ddl,cuerpo,replace(cuerpo,antes,despues));
end $$;

select pg_temp.ajustar('marcial_roles.efectivos(uuid)',
 $a$marcial_roles.resolver(u,coalesce(p.reglas,'{}') || a.excepciones)$a$,
 $b$marcial_roles.aplicar_requisitos(marcial_roles.resolver(u,coalesce(p.reglas,'{}') || a.excepciones))$b$);
select pg_temp.ajustar('public.marcial_panel_puestos()',
 $a$'catalogo',(select jsonb_object_agg(clave,titulo)$a$,
 $b$'requisitos',marcial_roles.requisitos(),'catalogo',(select jsonb_object_agg(clave,titulo)$b$);
select pg_temp.ajustar('public.marcial_mi_puesto()',$a$'_acciones_v3',true$a$,$b$'_acciones_v3',true,'_permisos_v4',true$b$);

-- Únicamente el reinicio automático producido por otro trigger. Una acción
-- iniciada directamente (incluidas las RPC de reparto) sigue exigiendo su permiso.
select pg_temp.ajustar('marcial_roles.controlar_operacion()',
 $a$k:=case when new.etapa='pendiente'$a$,
 $b$if pg_trigger_depth()>1 and tg_op='UPDATE' and old.etapa='listo' and new.etapa='preparando'
      and old.pedido_id=new.pedido_id then return new;end if;
   k:=case when new.etapa='pendiente'$b$);
select pg_temp.ajustar('marcial_roles.validar_accion()',
 $a$then perform public.marcial_exigir('reparto.control');end if;$a$,
 $b$and not (pg_trigger_depth()>1 and tg_op='UPDATE' and a->>'controlado'='true'
     and b->>'controlado'='false' and a->>'pedido_id'=b->>'pedido_id' and b->>'control_firma' is null)
   then perform public.marcial_exigir('reparto.control');end if;$b$);
select pg_temp.ajustar('marcial_roles.exigir_detalle()',
 $a$then k:='pedido.desmarcar_remito';end if;$a$,
 $b$then
    if pg_trigger_depth()>1 or (to_jsonb(old)->'cliente',to_jsonb(old)->'notas',to_jsonb(old)->'direccion')
       is distinct from (to_jsonb(new)->'cliente',to_jsonb(new)->'notas',to_jsonb(new)->'direccion') then return new;end if;
    k:='pedido.desmarcar_remito';
  end if;$b$);

-- Los retiros guardan la misma evidencia pero no son una preparación de reparto.
select pg_temp.ajustar('public.retiro_evidencia_guardar(bigint,text,numeric,boolean,numeric,numeric,text,boolean,text)',
 $a$select pedido_id into pid from public.pedido_items$a$,
 $b$if p_cambiar_peso then perform public.marcial_exigir('pedido.peso_retiro');end if;
 if p_ruta is not null then perform public.marcial_exigir(case when p_quitar then 'pedido.quitar_foto' else 'pedido.foto_retiro' end);end if;
 select pedido_id into pid from public.pedido_items$b$);
select pg_temp.ajustar('marcial_roles.validar_accion()',
 $a$then perform public.marcial_exigir('reparto.peso');end if;$a$,
 $b$then
    perform public.marcial_exigir(case when a->>'sustituto_peso' is not distinct from b->>'sustituto_peso'
      and exists(select from public.pedido_items i join public.pedidos p on p.id=i.pedido_id
        where i.id=new.item_id and p.retiro) then 'pedido.peso_retiro' else 'reparto.peso' end);
  end if;$b$);

-- Las plantillas originales marcaban para todos opciones que la aplicación
-- reservaba a administración o al chofer. Conservar el alcance previo antes
-- de retirar esas listas fijas. No pisar ninguna excepción individual.
update marcial_roles.puesto p set reglas=reglas||'{"pedido.remito":false}'::jsonb
 where nombre in ('Repartidor','Puesto PASILLO','Acceso anterior','Ventas','Soporte')
 and not exists(select from marcial_roles.historial h where h.destino=p.id);
update marcial_roles.catalogo set base='panel_original', sensible=true
 where clave in ('seguimiento.etiquetar','seguimiento.etiquetas','seguimiento.borrar_etiqueta');
update marcial_roles.catalogo set base=null,sensible=true where clave='reparto.mi_ruta';
update marcial_roles.puesto set reglas=jsonb_build_object('reparto.mi_ruta',nombre='Repartidor')||reglas;
update marcial_roles.asignacion a set excepciones=
 '{"pedido.remito":true,"seguimiento.etiquetar":true,"seguimiento.etiquetas":true,"seguimiento.borrar_etiqueta":true}'::jsonb||a.excepciones
 from public.seg_usuarios s where s.user_id=a.usuario and s.nombre='Juan Marcos';
update marcial_roles.control set version=version+1 where id;

-- La gestión de etiquetas es independiente del acceso a la cartera de otros
-- vendedores. Se conserva la exigencia de una cuenta de seguimiento.
select pg_temp.ajustar(f,$a$perform public.seg_gestor_exigir();$a$,
 $b$if auth.uid() is null or public.seg_es_editor() is not true then raise insufficient_privilege;end if;$b$)
 from unnest(array['public.seg_etiqueta_guardar(uuid,jsonb)'::regprocedure,'public.seg_etiqueta_borrar(uuid)'::regprocedure]) f;
create or replace function public.seg_puede_etiquetar() returns boolean
 language sql stable security definer set search_path='' as $$
 select public.seg_es_editor() and public.marcial_puede('seguimiento.etiquetar')
$$;

-- Consulta sin planificación ni operación. El chofer conserva la entrada
-- desde su vista de reparto. Ambas firmas de las RPC usan el mismo control.
create function marcial_roles.entregas(operar boolean) returns boolean
 language sql stable set search_path='' as $$
 select auth.uid() is not null and coalesce(
  (public.marcial_puede('reparto.mi_ruta') or
   (public.marcial_mapa_permiso('mapa.entregas') and (not operar or public.marcial_puede('mapa.operar_entregas'))))
  and (not operar or public.marcial_puede('reparto.ruta')),false)
$$;
revoke all on function marcial_roles.entregas(boolean) from public,anon,authenticated;
do $$
declare f regprocedure; trecho text;
begin
 foreach f in array array['public.ruta_repartidor_leer(date)'::regprocedure,
   'public.ruta_repartidor_leer(date,text)'::regprocedure,
   'public.ruta_entrega_marcar(date,uuid,text,integer,boolean,text)'::regprocedure,
   'public.ruta_entrega_marcar(date,text,uuid,text,integer,boolean,text)'::regprocedure,
   'public.ruta_llegar(date,text,uuid)'::regprocedure] loop
   select substring(prosrc from 'if auth.uid\(\) is null or [^;]+? then') into trecho from pg_proc where oid=f and prosecdef;
   if trecho is null or position('ruta_usuario()' in trecho)=0 then raise exception 'Revisar %',f;end if;
   perform pg_temp.ajustar(f,trecho,'if not marcial_roles.entregas('||
     case when f::text like '%ruta_repartidor_leer%' then 'false' else 'true' end||') then');
 end loop;
end $$;
select pg_temp.ajustar('public.ruta_extra_marcar(date,text,uuid,boolean,integer)',
 $a$(public.ruta_usuario() in ('Oscar','Joaquin','Thiago','Mateo') or
     (public.marcial_armar_ruta() and public.marcial_puede('mapa.entregas') and public.marcial_puede('mapa.operar_entregas')))$a$,
 $b$marcial_roles.entregas(true)$b$);
alter policy ruta_entregas_leer on public.ruta_entregas using
 ((select public.marcial_mapa_permiso('mapa.entregas') or public.marcial_puede('reparto.mi_ruta')));
alter policy ruta_llegadas_lectura on public.ruta_llegadas using
 ((select public.marcial_mapa_permiso('mapa.entregas') or public.marcial_puede('reparto.mi_ruta')));
alter policy rutas_turno_lectura on public.rutas_turno using
 ((select public.marcial_armar_ruta() or public.marcial_puede('reparto.mi_ruta')));

-- Una foto por sí sola no incluye edición de cantidades, peso ni estado.
select pg_temp.ajustar('public.prep_foto(bigint,text,boolean,boolean,text,jsonb)',
 $a$for k in select jsonb_object_keys(p_cambios) loop$a$,
 $b$if coalesce(p_cambios,'{}')<>'{}'::jsonb then perform public.marcial_exigir('reparto.armado');end if;
 for k in select jsonb_object_keys(p_cambios) loop$b$);


-- Identidad comprobada por la sesión, autorización por las reglas de la acción.
do $$
declare f regprocedure; trecho text;
begin
 foreach f in array array['public.prep_confirmar(text,text,text,text,boolean)'::regprocedure,
  'public.prep_mover(text,text,integer,text)'::regprocedure,
  'public.prep_cargar(text,text,text)'::regprocedure,
  'public.despachar_con_faltantes(text[],jsonb,text)'::regprocedure] loop
  select substring(prosrc from 'if p_quien is null or [^;]+ then raise exception ''Operador inválido''; end if;')
   into trecho from pg_proc where oid=f and prosecdef;
  if trecho is null then raise exception 'Revisar validación de %',f;end if;
  perform pg_temp.ajustar(f,trecho,
    $b$if p_quien is null or p_quien is distinct from public.auditoria_usuario(auth.uid())
      or (p_quien='PASILLO') <> public.puesto_pasillo_operativo() then
     raise exception 'Operador inválido' using errcode='42501'; end if;$b$);
 end loop;
 select substring(replace(prosrc,chr(13),'') from 'operador:=case auth.uid\(\).*?end;')
  into trecho from pg_proc where oid='public.prep_mover(text,text,integer,text)'::regprocedure;
 if trecho is null then raise exception 'Revisar operador de reparto';end if;
 perform pg_temp.ajustar('public.prep_mover(text,text,integer,text)',trecho,
   $b$perform public.marcial_exigir(case when p_etapa='pendiente' then 'reparto.retirar' else 'reparto.enviar' end);
  operador:=public.auditoria_usuario(auth.uid());$b$);
end $$;
select pg_temp.ajustar('public.prep_foto(bigint,text,boolean,boolean,text,jsonb)',
 $a$select pedido_id into pid from pedido_items where id=p_item;$a$,
 $b$if p_quien is distinct from public.auditoria_usuario(auth.uid()) then raise insufficient_privilege;end if;
 select pedido_id into pid from pedido_items where id=p_item;
 if not public.marcial_puede('reparto.armado') and not exists(
  select from public.prep_cola where pedido_id=pid and etapa in ('preparando','listo')
 ) then raise exception 'El pedido no está en preparación o listo';end if;$b$);

-- Un cambio exclusivo de fotos no desarma un pedido listo. Si cambia la firma,
-- el control se vuelve a revisar como en las demás ediciones.
select pg_temp.ajustar('public.prep_al_editar()',
 $a$if es_retiro then return new; end if;$a$,
 $b$if es_retiro then return new; end if;
 -- El INSERT vacío de prep_foto ejecuta el BEFORE aun cuando haya conflicto.
 if tg_op='INSERT' and jsonb_strip_nulls(to_jsonb(new)-array['item_id','actualizado_en'])
   = '{"falta":false,"juntado":false,"separado":false,"revisar_edicion":false,"fotos_extra":[],"sustituto_fotos_extra":[]}'::jsonb
 then return new;end if;
 if tg_op='UPDATE' and (to_jsonb(new)-array['foto','fotos_extra','sustituto_foto','sustituto_fotos_extra','quien','actualizado_en'])
   =(to_jsonb(old)-array['foto','fotos_extra','sustituto_foto','sustituto_fotos_extra','quien','actualizado_en'])
   and (new.foto,new.fotos_extra,new.sustituto_foto,new.sustituto_fotos_extra) is distinct from
       (old.foto,old.fotos_extra,old.sustituto_foto,old.sustituto_fotos_extra) then
   update prep_pedidos set controlado=false,control_firma=null where pedido_id=pid and controlado;
   return new;
 end if;$b$);

drop function pg_temp.ajustar(regprocedure,text,text);
notify pgrst,'reload schema';
commit;
