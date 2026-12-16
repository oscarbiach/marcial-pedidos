-- Un fichaje propio no es una corrección de horarios. El despacho de Pedidos
-- sincroniza la carga, sin dar al operador acceso a la carga de Reparto.
begin;
set local lock_timeout = '5s';

-- Conservar las validaciones, firmas y permisos de las funciones instaladas.
-- Abortar toda la migración si un punto de cambio falta o aparece dos veces.
create function pg_temp.ajustar_operacion(f regprocedure, antes text, despues text)
returns void language plpgsql as $$
declare cuerpo text; ddl text;
begin
 select replace(prosrc,chr(13),''),replace(pg_get_functiondef(oid),chr(13),'')
 into strict cuerpo,ddl from pg_proc where oid=f and prosecdef;
 if cardinality(string_to_array(cuerpo,antes)) <> 2 or strpos(ddl,cuerpo)=0 then
   raise exception 'Revisar versión de %',f;
 end if;
 execute replace(ddl,cuerpo,replace(cuerpo,antes,despues));
end $$;

-- Contexto privado, ligado a transacción, cuenta y fila. Se crea después de
-- validar la cuenta y la operación, y se retira antes de devolver el resultado.
-- Si falla la escritura, PostgreSQL también revierte el contexto.
select pg_temp.ajustar_operacion('public.bitacora_marcar(uuid,text)',
 $a$if p_accion in ('entrada','reanudar') then$a$,
 $b$insert into marcial_roles.efecto_panel values
   (pg_current_xact_id(),auth.uid(),'fichaje:'||yo.user_id||':'||p_accion);
 if p_accion in ('entrada','reanudar') then$b$);
select pg_temp.ajustar_operacion('public.bitacora_marcar(uuid,text)',
 $a$insert into bitacora_cambios(jornada_id,autor_id,accion,antes,despues)$a$,
 $b$delete from marcial_roles.efecto_panel where transaccion=pg_current_xact_id()
   and usuario=auth.uid() and operacion='fichaje:'||yo.user_id||':'||p_accion;
 insert into bitacora_cambios(jornada_id,autor_id,accion,antes,despues)$b$);
select pg_temp.ajustar_operacion('marcial_roles.controlar_operacion()',
 $a$perform public.marcial_exigir(k);$a$,
 $b$if tg_table_name='bitacora_jornadas' and tg_op in ('INSERT','UPDATE') then
   if marcial_roles.en_panel('fichaje:'||new.user_id||case when tg_op='INSERT' then ':entrada' else ':salida' end) then
     k:='bitacora.fichar';
   elsif marcial_roles.en_panel('fichaje:'||new.user_id||case when tg_op='INSERT' then ':reanudar' else ':pausa' end) then
     k:='bitacora.pausa';
   end if;
 end if;
 perform public.marcial_exigir(k);$b$);

-- El alta y la actualización por conflicto de prep_pedidos son efectos del
-- mismo despacho. Fuera de esa escritura se sigue exigiendo reparto.cargar.
select pg_temp.ajustar_operacion('public.despachar_con_faltantes(text[],jsonb,text)',
 $a$insert into prep_pedidos(pedido_id,cargado,cargado_por,cargado_en,reposicion_id)$a$,
 $b$insert into marcial_roles.efecto_panel values
    (pg_current_xact_id(),auth.uid(),'despacho:'||p.id);
  insert into prep_pedidos(pedido_id,cargado,cargado_por,cargado_en,reposicion_id)$b$);
select pg_temp.ajustar_operacion('public.despachar_con_faltantes(text[],jsonb,text)',
 $a$hechos:=hechos||jsonb_build_array(p.id);$a$,
 $b$delete from marcial_roles.efecto_panel where transaccion=pg_current_xact_id()
    and usuario=auth.uid() and operacion='despacho:'||p.id;
  hechos:=hechos||jsonb_build_array(p.id);$b$);
select pg_temp.ajustar_operacion('marcial_roles.validar_accion()',
 $a$then perform public.marcial_exigir('reparto.cargar');end if;$a$,
 $b$then
    perform public.marcial_exigir(case when b->>'cargado'='true'
      and marcial_roles.en_panel('despacho:'||(b->>'pedido_id'))
      then 'pedido.despachar' else 'reparto.cargar' end);
  end if;$b$);

drop function pg_temp.ajustar_operacion(regprocedure,text,text);
commit;
