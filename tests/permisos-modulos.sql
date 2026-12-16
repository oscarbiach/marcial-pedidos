-- Ejecutar completo en el proyecto de Marcial. No persiste notas ni pagos.
-- Contrasta las RPC con las reglas de cada cuenta sin devolver datos de negocio.
begin;
do $prueba$
declare perfil record; estado jsonb; esperado jsonb; r jsonb; dif text; salida jsonb:='{}'; id uuid;
begin
 for perfil in select a.usuario,public.auditoria_usuario(a.usuario) nombre from marcial_roles.asignacion a loop
   perform set_config('request.jwt.claim.sub',perfil.usuario::text,true);
   perform set_config('request.jwt.claims',jsonb_build_object('sub',perfil.usuario,'role','authenticated')::text,true);
   execute 'set local role authenticated';
   estado:='{}';
   r:=public.marcial_mi_puesto();
   begin perform public.notas_leer(); estado:=estado||'{"notas":true}';exception when others then estado:=estado||jsonb_build_object('notas',sqlstate);end;
   begin
    id:=gen_random_uuid();
    perform public.notas_guardar(id,0,'','Prueba transitoria',current_date,'pendiente');
    perform public.notas_guardar(id,1,'','Prueba cambio',current_date+1,'resuelta');
    perform public.notas_guardar(id,2,'','Prueba cambio',current_date+1,'pendiente');
    perform public.notas_guardar(id,3,'','Prueba cambio',current_date+1,'archivada');
    estado:=estado||'{"editar_notas":true}';
   exception when others then estado:=estado||jsonb_build_object('editar_notas',sqlstate);end;
   begin perform public.proveedores_pagos_leer(); estado:=estado||'{"pagos":true}';exception when others then estado:=estado||jsonb_build_object('pagos',sqlstate);end;
   begin
    id:=gen_random_uuid();
    perform public.proveedores_pagos_guardar(gen_random_uuid(),id,0,'guardar',jsonb_build_object('proveedor','Prueba transitoria','importe','1','fecha_prevista',current_date));
    estado:=estado||'{"crear_pago":true}';
   exception when others then estado:=estado||jsonb_build_object('crear_pago',sqlstate);end;
   begin perform public.bitacora_leer(null); estado:=estado||'{"bitacora":true}'; exception when others then estado:=estado||jsonb_build_object('bitacora',sqlstate);end;
   begin perform public.proveedores_llegadas_leer(current_date,current_date);estado:=estado||'{"llegadas":true}'; exception when others then estado:=estado||jsonb_build_object('llegadas',sqlstate);end;
   begin perform public.ruta_repartidor_leer(current_date,'manana');estado:=estado||'{"ruta":true}'; exception when others then estado:=estado||jsonb_build_object('ruta',sqlstate);end;
   begin estado:=estado||jsonb_build_object('clientes',public.seg_es_editor()); exception when others then estado:=estado||jsonb_build_object('clientes',sqlstate);end;
   begin estado:=estado||jsonb_build_object('comprobantes',public.marcial_ver_comprobantes()); exception when others then estado:=estado||jsonb_build_object('comprobantes',sqlstate);end;
   esperado:=jsonb_build_object(
      'notas',r->'menu.notas','editar_notas',r @> '{"notas.crear":true,"notas.editar":true,"notas.fecha":true,"notas.resolver":true,"notas.reabrir":true,"notas.archivar":true}',
      'pagos',r->'menu.pagos','crear_pago',r->'pagos.crear','bitacora',r->'menu.bitacora',
      'comprobantes',r->'menu.comprobantes','llegadas',r->'menu.llegadas','clientes',r->'menu.clientes',
      'ruta', r @> '{"mapa.entregas":true}' or r @> '{"reparto.mi_ruta":true}');
   select string_agg(k,', ') into dif from jsonb_each(esperado) e(k,v)
    where (estado->k is distinct from v and not (v='false' and estado->>k='42501'));
   if dif is not null then raise exception 'Diferencias con la ruedita para % en %',perfil.nombre,dif;end if;
   execute 'reset role';
   salida:=salida||jsonb_build_object(perfil.nombre,estado);
 end loop;
 perform set_config('test.acciones',salida::text,true);
end $prueba$;
select current_setting('test.acciones')::jsonb as resultados;
rollback;
