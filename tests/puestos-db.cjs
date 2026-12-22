const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
(async()=>{
 const db=new PGlite();
 const one=async sql=>Object.values((await db.query(sql)).rows[0])[0];
 const migracion=nombre=>readFileSync('supabase/migrations/'+nombre+'.sql','utf8');
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid default gen_random_uuid() primary key,nombre text);
 -- Las claves que vinculan las fichas iniciales de Bitácora y el despacho.
 insert into auth.users values ('dbcd0e59-fc02-4c23-b1d6-aba342da21e8','Oscar'),
 ('e3e52cc0-d8e3-41e0-a641-26e33ffbcde6','Joaquin'),('e11a2d13-2b31-4fc4-bac2-26a882caa51b','Juan Marcos');
 insert into auth.users(nombre) values ('Mateo'),('Thiago'),('PASILLO'),('Charly');
 create function auth.uid() returns uuid language sql stable as $$select current_setting('test.uid',true)::uuid$$;
 create table stock_acceso as select id user_id from auth.users where nombre in ('Oscar','Joaquin');
 create function stock_es_admin() returns boolean language sql stable as $$ select exists(select from public.stock_acceso where user_id=auth.uid()) $$;
 create function auditoria_usuario(uuid) returns text language sql as $$select nombre from auth.users where id=$1$$;
 create function marcial_puede(p_permiso text) returns boolean language sql as $$select false$$;
 create table marcial_permisos_usuario as select id user_id,'pedidos.confirmar_pago' permiso from auth.users where nombre<>'Charly'
 union all select user_id,'pedidos.vaciar_papelera' from public.stock_acceso;
 create table pedidos(cliente text,cliente_id text,direccion text,fecha_entrega date,turno text,retiro boolean,notas text,estado text,eliminado_en timestamp,remito_hecho boolean);
 create table clientes(nombre text,direccion text,observaciones text,vendedor text);
 create table productos(nombre text,unidad text,medidas text,caja_en text,alterna_unidad text,unidades_por_caja int,se_fetea boolean,activo boolean);
 create table app_notas(texto text,cliente text,fecha date,estado text);
 create table proveedores_pagos(importe numeric,proveedor text,fecha_prevista date,estado text,eliminado_en timestamp);
 create table proveedores_llegadas_fijas(id uuid,proveedor text,detalle text,hora time,hasta date);
 create table proveedores_llegadas(fija_id uuid,proveedor text,detalle text,fecha date,fecha_original date,hora time,recibido boolean,eliminado_en timestamp);
 create table marcial_comprobantes(revisar boolean,eliminado_en timestamp,cliente text);
 ${'pedido_items prep_cola ruta_entregas stock_movimientos comprobantes_revisiones'.split(' ').map(t=>'create table '+t+'(id int);').join('')}
 `);
 for(const m of ['20261125_bitacora','20261126_bitacora_calculos','20261126_bitacora_pausas_pagos',
   '20261201_bitacora_eliminar','20261201_bitacora_trabajadores','20261201_bitacora_trabajadores_eliminacion',
   '20261201_bitacora_pago_jornada','20261202_bitacora_dias_trabajados'])await db.exec(migracion(m));
 await db.exec(readFileSync('supabase/migrations/20261214_puestos.sql','utf8'));
 await db.exec(readFileSync('supabase/migrations/20261214_puestos_guardar.sql','utf8'));
 const src=await one("select pg_get_functiondef('public.marcial_guardar_puesto(bigint,text,uuid,text,uuid,jsonb)'::regprocedure)");
 assert.match(src,/update marcial_roles\.control set version=v\+1 where id=true and version=v;/i);
 const login=async n=>one("select set_config('test.uid',(select id::text from auth.users where nombre='"+n+"'),false)");
 await login('Oscar');
 const panel=await one('select marcial_panel_puestos()');
 assert.equal(panel.usuarios.length,7);
 const usuario=n=>panel.usuarios.find(x=>x.nombre===n);
 const save=(version,n,r)=>one(`select marcial_guardar_puesto(${version},'usuario','${usuario(n).id}',null,'${usuario(n).puesto}','${JSON.stringify(r)}')`);
 const v=panel.version;
 await db.exec('begin');
 assert.equal(await one(`select marcial_guardar_puesto(${v},'puesto',null,'Prueba',null,'{}')`),v+1);
 assert.equal(await one(`select marcial_guardar_puesto(${v+1},'puesto',id,'Prueba editada',null,'{}') from marcial_roles.puesto where nombre='Prueba'`),v+2);
 assert.equal(await one('select version from marcial_roles.control where id'),v+2);
 await db.exec('rollback');
 await save(v,'Mateo',{'pedidos.confirmar_pago':false,'menu.pedidos':false,'reparto.mover':false});
 await assert.rejects(save(v,'Mateo',{}),/Otro administrador/);
 await login('Mateo');
 assert.equal(await one("select marcial_puede('pedidos.confirmar_pago')"),false);
 await assert.rejects(one('select marcial_panel_puestos()'),e=>e.code==='42501');
 await assert.rejects(save(v+1,'Mateo',{}),e=>e.code==='42501');
 await assert.rejects(db.exec('insert into prep_cola values (1)'),/puesto/);
 await login('Oscar');
 await save(v+1,'Mateo',{});
 await save(v+2,'Oscar',{'puestos.administrar':false,'comprobantes.confirmar':false});
 await assert.rejects(db.exec('insert into marcial_comprobantes(revisar) values(false)'),/puesto/);
 await login('Joaquin');
 await assert.rejects(save(v+3,'Joaquin',{'puestos.administrar':false}),/administrador activo/);
 await assert.rejects(save(v+3,'Joaquin',{'menu.erp':true}),/Permiso inválido/);
 await login('Mateo');
 assert.equal(await one("select marcial_puede('pedidos.confirmar_pago')"),true);
 assert.equal(await one("select marcial_puede('pedidos.vaciar_papelera')"),false);
 assert.equal(await one('select count(*)::int from marcial_roles.historial'),3);
 await db.exec(`
 create function public.marcial_ver_comprobantes() returns boolean language sql as $$select public.stock_es_admin()$$; create schema storage;create table storage.objects(bucket_id text,name text);
 create policy comprobantes_ver on storage.objects for select using(false);
 create policy revisiones_ver on comprobantes_revisiones for select using(false);
 create function public.ruta_usuario() returns text language sql as $$select public.auditoria_usuario(auth.uid())$$;
 create function public.ruta_puede_editar() returns boolean language sql as $$select public.stock_es_admin()$$;
 create function public.seg_puede_cliente(uuid) returns boolean language sql as $$select $1=auth.uid()$$;
 alter table clientes add column id uuid, add column eliminado_en timestamp,add column latitud numeric,add column longitud numeric,add column ubicacion_pendiente boolean;
 create table rutas_turno(paradas uuid[]);
 create policy rutas_turno_lectura on rutas_turno for select using(false);
 alter table prep_cola add column etapa text;
 create function public.cliente_ubicar(p_id uuid) returns boolean language plpgsql as $$begin if not ruta_puede_editar() then raise insufficient_privilege;end if;return true;end$$;
 create function public.seg_agendar() returns int language plpgsql as $$begin return 1;end$$;
 ${'pedidos_fijos hojas_reparto ruta_llegadas stock_recuentos stock_recuento_items stock_importaciones stock_alias stock_productos prep_productos prep_pedidos prep_items'.split(' ').map(t=>'create table '+t+'(id int);').join('')}
 `);
 await db.exec(readFileSync('supabase/migrations/20261214_puestos_opciones.sql','utf8'));
 await login('Joaquin');
 const datos=await one('select marcial_panel_puestos()');
 assert.ok(Object.keys(datos.catalogo).length>200);
 const jm=usuario('Juan Marcos');
 const reglas={'menu.mapa':true,'seguimiento.agenda':false};
 await save(datos.version,'Juan Marcos',reglas);
 await login('Juan Marcos');
 assert.equal(await one("select marcial_puede('mapa.ubicaciones')"),false);
 await assert.rejects(one('select seg_agendar()'),e=>e.code==='42501');
 await login('Joaquin');
 Object.assign(reglas,{'mapa.ubicaciones':true,'mapa.ubicar':true});
 await save(datos.version+1,'Juan Marcos',reglas);
 await login('Juan Marcos');
 await db.exec("insert into clientes(id) select id from auth.users");
 assert.equal(await one('select cliente_ubicar(auth.uid())'),true);
 await assert.rejects(one(`select cliente_ubicar('${usuario('Oscar').id}')`),e=>e.code==='42501');
 await login('Joaquin');
 const solicitud={p_version:datos.version+2,p_tipo:'usuario',p_id:jm.id,p_nombre:null,p_puesto:jm.puesto,p_reglas:{...reglas,'pedidos.vaciar_papelera':true}};
 await assert.rejects(save(solicitud.p_version,'Juan Marcos',solicitud.p_reglas),/confirm/);
 const revision=await one(`select marcial_revisar_accesos('${JSON.stringify(solicitud)}')`);
 assert.ok(revision.cambios.some(x=>x.clave==='pedidos.vaciar_papelera'));
 const confirmar=(r,palabra)=>one(`select marcial_guardar_puesto(${solicitud.p_version},'usuario','${jm.id}',null,'${jm.puesto}','${JSON.stringify(r)}','${revision.token}','${palabra}')`);
 await assert.rejects(confirmar({...solicitud.p_reglas,'menu.camara':true},'CONFIRMAR'),/confirm/);
 await assert.rejects(confirmar(solicitud.p_reglas,'ERROR'),/confirm/);
 await confirmar(solicitud.p_reglas,'CONFIRMAR');
 await assert.rejects(confirmar(solicitud.p_reglas,'CONFIRMAR'));
 // Servidores de prueba con el mismo control de entrada que las consultas reales.
 await db.exec(`
 alter table pedidos add column id text;
 alter table prep_cola add column pedido_id text unique,add column version integer,
 add column enviado_en timestamptz,add column actualizado_en timestamptz,add column actualizado_por text,add column usuario_id uuid;
 create function public.admin_exigir() returns void language plpgsql as $$begin if not public.stock_es_admin() then raise insufficient_privilege;end if;end$$;
 ${['admin_clientes_listar','admin_pedidos_buscar','admin_pedido_leer','admin_auditoria_leer'].map(n=>'create function public.'+n+'() returns boolean language plpgsql as $$begin perform admin_exigir();return true;end$$;').join('')}
 create function public.catalogo_leer() returns boolean language plpgsql as $$begin if not stock_es_admin() then raise insufficient_privilege;end if;return true;end$$;
 create function public.puesto_pasillo_pin_guardar(text) returns boolean language plpgsql as $$begin if not public.stock_es_admin() then raise insufficient_privilege;end if;return true;end$$;
 `);
 await db.exec(readFileSync('supabase/migrations/20261215_panel_por_permisos.sql','utf8'));
 await db.exec("insert into pedidos(id,estado,retiro) values ('envio','Pendiente',false),('retiro','Pendiente',true)");
 await login('Juan Marcos');
 const sinPermiso=e=>e.code==='42501';
 assert.equal(await one("select marcial_puede('admin.clientes')"),false);
 await assert.rejects(one('select admin_clientes_listar()'),sinPermiso);
 await assert.rejects(one("select marcial_enviar_reparto('envio',0)"),sinPermiso);
 await login('Joaquin');
 const delegar=async reglas=>{
   const v=await one('select version from marcial_roles.control');
   const req={...solicitud,p_version:v,p_reglas:reglas};
   const rev=await one("select marcial_revisar_accesos('"+JSON.stringify(req)+"')");
   if(!rev.token)return save(v,'Juan Marcos',reglas);
   await one(`select marcial_guardar_puesto(${v},'usuario','${jm.id}',null,'${jm.puesto}','${JSON.stringify(reglas)}','${rev.token}','CONFIRMAR')`);
 };
 await delegar({'admin.clientes':true,'reparto.enviar':true,'menu.reparto':false});
 await login('Juan Marcos');
 assert.equal(await one('select admin_clientes_listar()'),true);
 assert.equal(await one('select stock_es_admin()'),false);
 await assert.rejects(one('select marcial_panel_puestos()'),sinPermiso);
 await assert.rejects(one('select admin_auditoria_leer()'),sinPermiso);
 await assert.rejects(one("select marcial_enviar_reparto('retiro',0)"),/disponible/);
 assert.equal(await one("select (marcial_enviar_reparto('envio',0)).usuario_id"),jm.id);
 await assert.rejects(one("select marcial_enviar_reparto('envio',0)"),e=>e.code==='40001');
 await login('Joaquin');await delegar({'admin.clientes':false,'reparto.enviar':false});
 await login('Juan Marcos');await assert.rejects(one('select admin_clientes_listar()'),sinPermiso);
 await assert.rejects(one("select marcial_enviar_reparto('envio',0)"),sinPermiso);
 // Funciones de producción con los permisos personales y de despacho separados
 // de la gestión de horarios y la carga de la camioneta.
 const acciones=migracion('20261215_acciones_panel');
 await db.exec(acciones.slice(acciones.indexOf('create table marcial_roles.efecto_panel('),
   acciones.indexOf('create function pg_temp.ajuste_panel(')));
 await db.exec(`
 alter table pedidos add column fecha_despacho date;
 alter table pedido_items add column pedido_id text,add column producto text,add column cantidad numeric,
   add column orden int,add column cantidad_entregada numeric,add column motivo_faltante text,add column detalle_faltante text;
 alter table prep_items add column item_id int,add column falta boolean,add column enviado numeric,
   add column sustituye numeric,add column peso numeric,add column separado boolean,add column medida_real text;
 create function prep_medida(pedido_items,text) returns text language sql as $$select 'caja'$$;
 alter table prep_pedidos add column pedido_id text unique,add column controlado boolean default false,
   add column cargado boolean default false,add column cargado_por text,add column cargado_en timestamptz,add column reposicion_id text;
 `);
 await db.exec(migracion('20261117_reparto_despacho'));
 await db.exec(migracion('20261127_juan_marcos_despacho'));
 const permisos={'bitacora.horarios':false,'bitacora.fichar':true,'bitacora.pausa':true,
   'pedido.despachar':true,'reparto.cargar':false,'reparto.control':false,'renglones.modificar':true};
 await login('Joaquin');await delegar(permisos);
 await login('Juan Marcos');
 await db.exec(`insert into pedido_items(id,pedido_id,producto,cantidad) values(1,'envio','Producto',2);
   insert into prep_pedidos(pedido_id) values('retiro');`);
 const fichar=accion=>one(`select bitacora_marcar(gen_random_uuid(),'${accion}')`);
 const despacho=()=>one(`select despachar_con_faltantes(array['envio','retiro'],
   '{"envio":{"1":{"cantidadPedida":2,"completo":true}}}','Juan Marcos')`);
 await assert.rejects(fichar('entrada'),/Gestionar asistencia/);
 await assert.rejects(despacho(),/Confirmar carga del vehículo/);
 await db.exec(migracion('20261216_permisos_fichaje_despacho'));
 await db.exec('begin');
 for(const accion of ['entrada','pausa','reanudar','salida']){
   assert.equal((await fichar(accion)).jornada.user_id,jm.id);
 }
 assert.deepEqual((await despacho()).ids,['envio','retiro']);
 assert.equal(await one('select count(*)::int from prep_pedidos where cargado'),2);
 assert.equal(await one('select count(*)::int from marcial_roles.efecto_panel'),0);
 await db.exec('rollback');
 await assert.rejects(db.exec("update prep_pedidos set cargado=true"),/Confirmar carga del vehículo/);
 await assert.rejects(db.exec(`insert into bitacora_jornadas(user_id,entrada) values('${jm.id}',now())`),/Gestionar asistencia/);
 await login('Joaquin');await delegar({...permisos,'bitacora.pausa':false,'pedido.despachar':false});
 await login('Juan Marcos');await fichar('entrada');
 await assert.rejects(fichar('pausa'),/Pausar y reanudar/);
 await fichar('salida');await assert.rejects(despacho(),/Marcar pedido despachado/);
 await login('Joaquin');await delegar({...permisos,'bitacora.fichar':false});
 await login('Juan Marcos');await assert.rejects(fichar('entrada'),/Fichar entrada/);
 // Ejecutar el grafo real de dependencias, incluso sin desplegar los módulos del mapa.
 const v4=migracion('20261216172257_permisos_efectivos');
 await db.exec(v4.slice(v4.indexOf('create function marcial_roles.requisitos'),v4.indexOf('-- Detener la migración'))+
   v4.slice(v4.indexOf('create function marcial_roles.aplicar_requisitos'),v4.indexOf('-- Cambios puntuales')));
 const aplicar=reglas=>one(`select marcial_roles.aplicar_requisitos('${JSON.stringify(reglas)}'::jsonb)`);
 const base={'menu.mapa':true,'mapa.ruta':false,'mapa.entregas':true,'mapa.operar_entregas':true,'reparto.ruta':false,
   'reparto.armado':false,'reparto.foto':true,'reparto.cargar':false,'pedido.despachar':true,'pedido.peso_retiro':true,'reparto.peso':false};
 assert.deepEqual(await aplicar(base),{...base,'mapa.operar_entregas':false});
 const corte=await aplicar({...base,'menu.reparto':false,'menu.mapa':false,'reparto.ruta':true});
 for(const k of ['mapa.entregas','mapa.operar_entregas','reparto.foto'])assert.equal(corte[k],false);
 assert.equal((await aplicar({...base,'reparto.ruta':true}))['mapa.operar_entregas'],true);
 const v5=migracion('20261216180318_permisos_modulos');
 await db.exec(`
  create table notas_acceso as select id user_id from auth.users where nombre='Oscar';
  create table proveedores_pagos_acceso as select id user_id from auth.users where nombre='Joaquin';
  create table seg_usuarios as select id user_id from auth.users where nombre='Juan Marcos';
 `);
 await db.exec(v5.slice(v5.indexOf('create function marcial_roles.contexto'),v5.indexOf('-- Detener la migración'))+
   v5.slice(v5.indexOf('create function marcial_roles.resolver_acceso'),v5.indexOf('-- Oscar conserva')));
 const resolver=reglas=>one(`select marcial_roles.resolver_acceso(auth.uid(),'${JSON.stringify(reglas)}'::jsonb)`);
 const accionesModulos={'notas.crear':true,'notas.avisos':true,'pagos.crear':true,'bitacora.fichar':true,'bitacora.pagos':true};
 const antes=await resolver(accionesModulos);
 assert.equal(antes['notas.crear'],false);assert.equal(antes['pagos.crear'],false);
 const concedido=await resolver({...accionesModulos,'menu.notas':true});
 assert.equal(concedido['notas.crear'],true);assert.equal(concedido['notas.avisos'],true);
 assert.equal(concedido['bitacora.fichar'],true);assert.equal(concedido['bitacora.pagos'],false);
 await login('Oscar');
 assert.equal((await resolver(accionesModulos))['notas.crear'],true);
 assert.equal((await resolver({...accionesModulos,'menu.notas':false}))['notas.avisos'],false);
 await login('Joaquin');
 assert.equal((await resolver(accionesModulos))['pagos.crear'],true);
 assert.equal((await resolver(accionesModulos))['bitacora.fichar'],false);
 // Las operaciones de equipo siguen requiriendo administración y además
 // obedecen su propia excepción. Una versión inválida evita cualquier alta o baja.
 const equipo=migracion('20261221193500_equipo_marcial');
 await db.exec(equipo.slice(equipo.indexOf('create function public.equipo_operar'),equipo.indexOf('revoke all on function public.equipo_operar')));
 await db.exec(migracion('20261221201500_permisos_equipo'));
 const accionesEquipo={alta:'puestos.alta_usuario',usuario:'puestos.baja_usuario',puesto:'puestos.eliminar_puesto'};
 for(const [accion,clave] of Object.entries(accionesEquipo)){
   const heredado=await resolver({'puestos.administrar':true});
   assert.equal(heredado[clave],true);
   assert.equal((await resolver({'puestos.administrar':false,[clave]:true}))[clave],false);
   const intento=()=>one(`select public.equipo_operar('${accion}',auth.uid(),null,-1,'prueba')`);
   for(const permitido of [false,true]){
     const permisos=await resolver({'puestos.administrar':true,[clave]:permitido});
     await db.exec(`update marcial_roles.asignacion set excepciones=excepciones||'{"puestos.administrar":true,"${clave}":${permitido}}'::jsonb where usuario=auth.uid()`);
     assert.equal(permisos[clave],permitido);
     await assert.rejects(intento,permitido?/Los permisos cambiaron/:/permiso para esta acción/);
   }
 }
 console.log('OK',Object.keys(datos.catalogo).length,'reglas, cartera, excepciones y confirmación');
 // Alta por trigger en INSERT y en UPDATE de raw_app_meta_data (flujo GoTrue),
 // idempotencia y exclusión de cuentas huérfanas en marcial_panel_puestos().
 await db.exec(`
  alter table auth.users add column email text, add column raw_app_meta_data jsonb default '{}'::jsonb, add column banned_until timestamptz, add column deleted_at timestamptz;
  create or replace function public.gestion_key(t text) returns text language sql immutable as $$
   select lower(regexp_replace(trim(translate(coalesce(t,''),'ÁÉÍÓÚÜáéíóúü','AEIOUUaeiouu')),'\\s+',' ','g'));
  $$;
 `);
 await db.exec(equipo.slice(equipo.indexOf('create table marcial_roles.cuentas'),equipo.indexOf('create function public.equipo_directorio')));
 await db.exec(equipo.slice(equipo.indexOf('create function marcial_roles.alta_equipo'),equipo.indexOf('create function public.equipo_ingreso')));
 await db.exec(migracion('20261222211332_alta_equipo_metadata'));
 await db.exec(migracion('20261222212406_alta_equipo_idempotente'));
 await login('Oscar');
 const verAlta=await one('select version from marcial_roles.control where id');
 const puestoAlta=await one("select id from marcial_roles.puesto order by nombre limit 1");
 const actorAlta=await one("select id from auth.users where nombre='Oscar'");
 await db.exec(`update marcial_roles.asignacion set excepciones=excepciones||'{"puestos.administrar":true,"puestos.alta_usuario":true}'::jsonb where usuario='${actorAlta}'`);
 const uidMeta='99999999-0000-0000-0000-000000000001';
 await db.exec(`
  insert into auth.users(id,nombre,email,raw_app_meta_data) values('${uidMeta}','TempMeta','meta@test.invalid','{"provider":"email"}'::jsonb);
  update auth.users set raw_app_meta_data=raw_app_meta_data||'${JSON.stringify({equipo:{nombre:'OficinaTest',autor:actorAlta,puesto:puestoAlta,version:verAlta}})}'::jsonb where id='${uidMeta}';
 `);
 assert.equal(await one(`select count(*)::int from marcial_roles.cuentas where usuario='${uidMeta}' and nombre='OficinaTest' and nueva and baja is null`),1);
 assert.equal(await one(`select count(*)::int from marcial_roles.asignacion where usuario='${uidMeta}' and puesto='${puestoAlta}'`),1);
 assert.equal(await one(`select count(*)::int from marcial_roles.historial where destino='${uidMeta}' and tipo='alta_usuario' and version=${verAlta+1}`),1);
 assert.equal(await one('select version from marcial_roles.control where id'),verAlta+1);
 await db.exec(`
  update auth.users set raw_app_meta_data=raw_app_meta_data-'equipo' where id='${uidMeta}';
  update auth.users set raw_app_meta_data=raw_app_meta_data||'${JSON.stringify({equipo:{nombre:'OficinaTest',autor:actorAlta,puesto:puestoAlta,version:verAlta+1}})}'::jsonb where id='${uidMeta}';
 `);
 assert.equal(await one('select version from marcial_roles.control where id'),verAlta+1);
 const uidHuerfana='99999999-0000-0000-0000-000000000002';
 await db.exec(`insert into auth.users(id,nombre,email) values('${uidHuerfana}','Huerfana','huerfana@test.invalid')`);
 const panelAlta=await one('select marcial_panel_puestos()');
 assert.equal(panelAlta.usuarios.some(u=>u.id===uidMeta),true);
 assert.equal(panelAlta.usuarios.some(u=>u.id===uidHuerfana),false);
 console.log('OK alta_equipo metadata, idempotencia y filtro de huérfanas');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message,e.position,e.detail);process.exitCode=1});
