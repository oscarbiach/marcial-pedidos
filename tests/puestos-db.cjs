const {PGlite}=require('@electric-sql/pglite');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
(async()=>{
 const db=new PGlite();
 const one=async sql=>Object.values((await db.query(sql)).rows[0])[0];
 try{
 await db.exec(`
 create role anon;create role authenticated;create schema auth;
 create table auth.users(id uuid default gen_random_uuid() primary key,nombre text);
 insert into auth.users(nombre) values ('Oscar'),('Joaquin'),('Mateo'),('Juan Marcos'),('Thiago'),('PASILLO'),('Charly');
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
 ${'pedido_items prep_cola ruta_entregas bitacora_acceso bitacora_jornadas bitacora_dias bitacora_pagos stock_movimientos comprobantes_revisiones'.split(' ').map(t=>'create table '+t+'(id int);').join('')}
 `);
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
 console.log('OK',Object.keys(panel.catalogo).length,'reglas, excepciones, auditoría, bloqueo y concurrencia');
 }finally{await db.close()}
})().catch(e=>{console.error(e.message,e.position,e.detail);process.exitCode=1});
