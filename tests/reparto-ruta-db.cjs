const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict');
const OSCAR='00000000-0000-0000-0000-000000000001',MATEO='00000000-0000-0000-0000-000000000009';
const A='10000000-0000-0000-0000-00000000000a',B='10000000-0000-0000-0000-00000000000b',C='10000000-0000-0000-0000-00000000000c',BAJA='10000000-0000-0000-0000-0000000000ba';
(async()=>{
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('test.uid',true),'')::uuid$$;
 create table seg_usuarios(user_id uuid,nombre text);insert into seg_usuarios values('${OSCAR}','Oscar'),('${MATEO}','Mateo');
 create function seg_nombre() returns text language sql stable as $$select nombre from seg_usuarios where user_id=auth.uid()$$;
 create table clientes(id uuid primary key,nombre text,direccion text,eliminado_en timestamptz,actualizado_en timestamptz default now());
 insert into clientes(id,nombre) values('${A}','Cliente A'),('${B}','Cliente B'),('${C}','Cliente C');
 insert into clientes(id,nombre,eliminado_en) values('${BAJA}','De baja',now());`);
 const migration=fs.readFileSync('supabase/migrations/20261211_reparto_ruta_del_dia.sql','utf8');
 await db.exec(migration);await db.exec(migration); // Idempotente: se puede volver a aplicar.
 const como=uid=>db.query("select set_config('test.uid',$1,false)",[uid]);
 const ubicar=(id,lat,lng)=>db.query('select cliente_ubicar($1,$2,$3) as r',[id,lat,lng]);
 const guardar=async(paradas,version,dist=null,dur=null)=>(await db.query('select (ruta_dia_guardar($1::date,$2::uuid[],$3,$4,$5)).* ',['2026-12-11',paradas,version,dist,dur])).rows[0];

 await como(OSCAR);
 const antes=(await db.query('select actualizado_en from clientes where id=$1',[A])).rows[0].actualizado_en;
 await ubicar(A,-34.6,-58.4);
 const a=(await db.query('select latitud,longitud,actualizado_en from clientes where id=$1',[A])).rows[0];
 assert.deepEqual([a.latitud,a.longitud],[-34.6,-58.4]);
 assert.equal(+a.actualizado_en,+antes,'ubicar no debe invalidar la versión que usa Administración');
 await assert.rejects(ubicar(A,-34.6,null),/Ubicación inválida/);
 await assert.rejects(ubicar(A,95,10),/Ubicación inválida/);
 await assert.rejects(ubicar(BAJA,-34,-58),/ya no está disponible/);
 await ubicar(A,null,null);assert.equal((await db.query('select latitud from clientes where id=$1',[A])).rows[0].latitud,null);
 await assert.rejects(db.exec(`update clientes set latitud=10 where id='${B}'`),/clientes_coordenadas_validas/);

 // Orden manual exacto, versión y reintentos.
 let r=await guardar([C,A,B],0,12500,1800);
 assert.deepEqual(r.paradas,[C,A,B]);assert.equal(r.version,1);assert.equal(r.estado,'armada');assert.equal(r.actualizado_por,'Oscar');
 r=await guardar([C,A,B],0);assert.equal(r.version,1,'un reintento del mismo guardado no da conflicto');
 r=await guardar([A,C],1,-5,null);assert.deepEqual(r.paradas,[A,C]);assert.equal(r.version,2);assert.equal(r.distancia_m,null);
 await assert.rejects(guardar([B],1),/Otro compañero guardó/);
 assert.deepEqual((await guardar([A,C],1)).paradas,[A,C]);
 await assert.rejects(guardar([A,A],2),/repetido/);
 await assert.rejects(guardar([A,BAJA],2),/ya no está disponible/);
 await assert.rejects(guardar([A,null],2),/sin cliente/);
 r=await guardar([],2);assert.deepEqual(r.paradas,[]);assert.equal(r.version,3);

 // Permisos.
 await como(MATEO);
 await assert.rejects(guardar([A],3),/No tenés permiso/);await assert.rejects(ubicar(A,-34,-58),/No tenés permiso/);
 await como('');await assert.rejects(guardar([A],3),/Iniciá sesión/);
 const g=await db.query(`select has_function_privilege('anon','ruta_dia_guardar(date,uuid[],integer,integer,integer)','execute') anon,
   has_function_privilege('authenticated','ruta_dia_guardar(date,uuid[],integer,integer,integer)','execute') auth,
   has_function_privilege('anon','cliente_ubicar(uuid,double precision,double precision)','execute') anon_ubicar,
   has_table_privilege('authenticated','repartos_del_dia','update') escribe,has_table_privilege('authenticated','repartos_del_dia','select') lee`);
 assert.deepEqual(g.rows[0],{anon:false,auth:true,anon_ubicar:false,escribe:false,lee:true});
 await db.close();console.log('OK: ruta del día con orden manual, ubicaciones válidas, reintentos, conflictos y permisos.');
})().catch(e=>{console.error(e);process.exit(1)});
