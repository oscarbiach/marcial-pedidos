// Feteo (supabase/migrations/20261228200000_feteo.sql y 20261228210000_feteo_chips.sql) sobre una base descartable con datos inventados.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8'),FETEO=leer('supabase/migrations/20261228200000_feteo.sql'),CHIPS=leer('supabase/migrations/20261228210000_feteo_chips.sql');
const PUESTOS={Oscar:'Administrador','Juan Marcos':'Soporte',Mateo:'Repartidor'};
(async()=>{
 const db=new PGlite(),uno=async(s,p)=>(await db.query(s,p)).rows[0];
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema marcial_roles;create publication supabase_realtime;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;grant select,insert on storage.objects to authenticated;
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(nombre text primary key,reglas jsonb not null);create table marcial_roles.asignacion(usuario uuid primary key,nombre text,puesto text,excepciones jsonb not null default '{}');
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 insert into marcial_roles.puesto values('Administrador','{"puestos.administrar":true}'),('Soporte','{"puestos.administrar":false}'),('Repartidor','{}'),('Ventas','{"menu.feteo":true}');
 create function public.marcial_puede(p text) returns boolean language sql stable security definer set search_path='' as $$
  select coalesce((select (p.reglas->>$1)::boolean from marcial_roles.asignacion a join marcial_roles.puesto p on p.nombre=a.puesto where a.usuario=auth.uid()),false) $$;
 create function public.marcial_exigir(p text) returns void language plpgsql stable security definer set search_path='' as $$ begin if not public.marcial_puede(p) then raise insufficient_privilege using message='Tu puesto no permite esta acción'; end if; end $$;
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.asignacion where usuario=u $$;
 create table public.productos(nombre text primary key,eliminado_en timestamptz);insert into public.productos values('Jamón ficticio',null),('Panceta ficticia',null),('Queso borrado',now());
 create table public.pedidos(id text primary key,cliente text);insert into public.pedidos values('p1','Cliente ficticio');`);
 const ids={};for(const [n,p] of Object.entries(PUESTOS)){ids[n]=U();await db.query('insert into marcial_roles.asignacion(usuario,nombre,puesto) values($1,$2,$3)',[ids[n],n,p]);}
 for(let i=0;i<2;i++)await db.exec(FETEO); // repetirlo no cambia nada
 for(let i=0;i<2;i++)await db.exec(CHIPS);

 const como=(quien,sql,par=[],rol='authenticated')=>db.transaction(async t=>{
  await t.query("select set_config('test.uid',$1,true)",[ids[quien]||'']);await t.exec('set local role '+rol);return (await t.query(sql,par)).rows;});
 const rpc=async(q,f,...a)=>(await como(q,`select public.${f}(${a.map((_,i)=>'$'+(i+1))}) r`,a.map(x=>x&&typeof x==='object'?JSON.stringify(x):x)))[0].r;
 const falla=(p,re)=>assert.rejects(p,e=>{assert.match(e.message,re);return true});
 const JM='Juan Marcos',prod='Jamón ficticio',otro='Panceta ficticia',hoy=(await uno('select op_hoy()::text h')).h;

 // Permisos: solo Administrador y Soporte, y lo ya elegido se respeta
 const reglas=Object.fromEntries((await db.query('select nombre,reglas from marcial_roles.puesto')).rows.map(x=>[x.nombre,[x.reglas['menu.feteo'],x.reglas['feteo.tiempos']]]));
 assert.deepEqual(reglas,{Administrador:[true,true],Soporte:[true,false],Repartidor:[false,false],Ventas:[true,false]});
 assert.equal(+(await uno('select version v from marcial_roles.control')).v,9,'un panel abierto antes no puede pisar los permisos');
 for(const t of ['feteos','feteo_pedidos','feteo_paquetes','feteo_faltantes','feteo_chips'])for(const q of ['Oscar',JM])await falla(como(q,'select * from '+t),/permission denied/);
 for(const f of ["feteo_jornada(op_hoy())","feteo_faltantes_leer()","feteo_guardar('{}')","feteo_pedido('{}')","feteo_paquete('{}')","feteo_chips_guardar('{}')","feteo_faltante('film',true)"])await falla(como('',`select ${f}`,[],'anon'),/permission denied/);
 await falla(como(JM,"select feteo_pedido_listo(gen_random_uuid())"),/permission denied/);

 // Feteo sin pedido
 const f={id:U(),producto:prod,antes:10,despues:null,fotos:[]},g=(q,x)=>rpc(q,'feteo_guardar',x).then(r=>r.feteo);
 let r=await g(JM,f);assert.equal(r.despues,null);assert.equal(r.autor,JM);assert.ok(!('desde' in r),'Soporte no recibe horas');
 assert.equal((await g(JM,f)).version,1,'repetir no cambia');
 await falla(g(JM,{...f,despues:11,version:1}),/no puede ser mayor/);
 r=await g(JM,{...f,despues:9.75,version:1});assert.equal(+r.despues,9.75);
 r=await g(JM,{...f,despues:9.5,version:2});assert.equal(r.corregido,true);
 await falla(g(JM,{...f,despues:9.4,version:2}),/Otro compañero/);await falla(g(JM,{...f,id:U(),producto:'Queso borrado'}),/lista/);
 await falla(g('Mateo',{...f,id:U()}),/no permite/);

 // Pedido de Feteo, y un peso con otro producto que el anotado
 const it={id:U(),producto:prod,kg:4,sinCuero:false},pf={id:U(),cliente:'Cliente de feteo',fecha:hoy,nota:'',items:[it]},fp=(q,x)=>rpc(q,'feteo_pedido',x).then(r=>r.pedido);
 await falla(fp('Mateo',pf),/no permite/);await falla(fp(JM,{...pf,cliente:' '}),/cliente/);await falla(fp(JM,{...pf,items:[]}),/producto/);await falla(fp(JM,{...pf,fecha:'2020-01-01'}),/cuándo/);
 await falla(fp(JM,{...pf,items:[{...it,producto:'nada'}]}),/lista/);await falla(fp(JM,{...pf,items:[{...it,kg:0}]}),/kilos/);
 assert.equal((await fp(JM,pf)).version,1);assert.equal((await fp(JM,pf)).version,1,'repetir no duplica');
 assert.equal((await fp(JM,{...pf,nota:'Finito',version:1})).version,2);await falla(fp('Oscar',{...pf,nota:'x',version:1}),/Otro compañero/);
 await falla(g(JM,{...f,id:U(),item_id:U(),pedido_id:pf.id}),/ya no está para fetear/);
 const h={id:U(),item_id:it.id,pedido_id:pf.id,producto:otro,antes:4,despues:null,fotos:[],completo:true};
 r=await g(JM,h);assert.deepEqual([r.cliente,r.pedido_producto,r.producto,+r.pedido_kg],[pf.cliente,prod,otro,4]);
 r=await g(JM,{...h,despues:3.8,completo:false,version:1});assert.equal(r.completo,false);
 let jo=await rpc('Oscar','feteo_jornada',hoy,null);assert.equal(jo.feteos.length,2);assert.ok(jo.tiempos&&jo.feteos[0].desde&&jo.feteos[0].hasta);
 assert.deepEqual(await rpc('Oscar','feteo_jornada',hoy,jo.revision),{igual:true,revision:jo.revision},'si nada cambió no viaja la jornada');
 jo=await rpc(JM,'feteo_jornada',hoy,null);assert.equal(jo.tiempos,false);assert.ok(!JSON.stringify(jo).includes('desde'));await falla(rpc('Mateo','feteo_jornada',hoy,null),/no permite/);
 // Lo de ayer para un pedido pendiente sigue figurando; lo suelto de ayer, no.
 await db.exec('update feteos set dia=dia-1');jo=await rpc(JM,'feteo_jornada',hoy,null);assert.deepEqual(jo.feteos.map(x=>x.id),[h.id]);
 r=await rpc(JM,'feteo_guardar',{...h,anular:true,version:2});assert.equal(r.feteo.anulado,true);assert.equal(r.revision,jo.revision+1,'cada cambio suma uno');
 assert.equal((await rpc(JM,'feteo_guardar',{...h,anular:true,version:2})).revision,r.revision);

 // Pedido listo, editar y eliminar
 const listo=()=>uno('select listo::text l from feteo_pedidos where id=$1',[pf.id]).then(x=>x.l),pz={...h,id:U(),antes:4.2,despues:4,completo:false},w={...h,id:U(),antes:1,despues:.9};
 r=await rpc(JM,'feteo_guardar',pz);assert.equal(await listo(),null,'falta otra pieza');
 const r2=await rpc(JM,'feteo_guardar',w);assert.equal(await listo(),hoy);assert.equal(r2.revision,r.revision+1,'quedar listo no suma otro aviso');
 await falla(fp(JM,{...pf,nota:'Finito',items:[{...it,id:U()}],version:2}),/no se puede sacar/);await falla(fp(JM,{id:pf.id,eliminar:true,version:2}),/pesos cargados/);
 assert.equal((await fp(JM,{...pf,items:[it,{id:U(),producto:otro,kg:2,sinCuero:true}],version:2})).items.length,2);assert.equal(await listo(),null,'con un producto más vuelve a estar pendiente');
 for(const x of [pz,w])await rpc(JM,'feteo_guardar',{...x,anular:true,version:1});
 for(let i=0;i<2;i++)assert.equal((await fp(JM,{id:pf.id,eliminar:true,version:3})).eliminado,true);
 assert.deepEqual((await rpc(JM,'feteo_jornada',hoy,null)).pedidos,[]);

 // Paquetitos listos: no avisan a los administradores
 const pulso=()=>uno('select revision::int r,faltantes::int f from feteo_pulso'),pu=await pulso(),pq={id:U(),producto:prod,kg:.5};
 r=await rpc(JM,'feteo_paquete',pq);assert.deepEqual(r.paquetes,[pq]);assert.equal((await rpc(JM,'feteo_paquete',pq)).revision,r.revision,'repetir no duplica');assert.deepEqual(await pulso(),{r:pu.r+1,f:pu.f});
 await falla(rpc(JM,'feteo_paquete',{...pq,id:U(),kg:250}),/kilos/);await falla(rpc('Mateo','feteo_paquete',{...pq,id:U()}),/no permite/);
 for(let i=0;i<2;i++)assert.deepEqual((await rpc(JM,'feteo_paquete',{id:pq.id,quitar:true})).paquetes,[]);

 // Chips de panceta ahumada: un total por día, dentro de la misma lectura. Repetir el script con datos no los toca.
 const ch={id:U(),dia:hoy,kg:1.25,fotos:[`feteo/${U()}/${U()}.jpg`]},cg=(q,x)=>rpc(q,'feteo_chips_guardar',x),pc=await pulso();
 assert.equal((await rpc(JM,'feteo_jornada',hoy,null)).chips,null);
 r=await cg(JM,ch);assert.deepEqual(r.chips,{dia:hoy,kg:1.25,fotos:ch.fotos,autor:JM,version:1});assert.equal((await cg(JM,ch)).revision,r.revision,'repetir no cambia');assert.deepEqual(await pulso(),{r:pc.r+1,f:pc.f});
 await falla(cg('Oscar',{...ch,kg:2}),/Otro compañero/);assert.equal((await cg('Oscar',{...ch,kg:2,version:1})).chips.version,2);await falla(cg(JM,{...ch,kg:3,version:1}),/Otro compañero/);
 for(const [x,re] of [[{kg:-1},/kilos/],[{kg:null},/kilos/],[{dia:'2999-01-01'},/día/],[{fotos:['otra/x.jpg']},/foto/i]])await falla(cg(JM,{...ch,version:2,...x}),re);
 await falla(cg('Mateo',ch),/no permite/);await falla(como(JM,'select feteo_chips_json(null)'),/permission denied/);
 const cuantos=()=>uno('select (select count(*)::int from feteos) f,(select count(*)::int from feteo_pedidos) p,(select kg::float from feteo_chips) c'),antes=await cuantos();await db.exec(CHIPS);assert.deepEqual(await cuantos(),antes);
 assert.equal((await rpc(JM,'feteo_jornada',hoy,null)).chips.kg,2);assert.equal((await rpc(JM,'feteo_jornada','2020-01-01',null)).chips,null);
 assert.deepEqual((await uno('select historia h from feteo_chips')).h.map(x=>[x.kg,x.autor]),[[1.25,JM]]);

 // Faltantes: el aviso es solo de los administradores
 r=await rpc(JM,'feteo_faltante','guantes',true);assert.deepEqual(r.faltantes,['guantes']);assert.equal((await rpc(JM,'feteo_faltante','guantes',true)).revision,r.revision,'repetir no avisa');
 await falla(rpc(JM,'feteo_faltante','cinta',true),/check/);await falla(rpc('Mateo','feteo_faltante','film',true),/no permite/);
 assert.deepEqual(await rpc('Oscar','feteo_faltantes_leer'),{faltantes:[{clave:'guantes',autor:JM}],revision:pu.f+1});
 await falla(rpc(JM,'feteo_faltantes_leer'),/no permite/);await falla(rpc('Mateo','feteo_faltantes_leer'),/no permite/);
 assert.deepEqual((await rpc('Oscar','feteo_faltante','guantes',false)).faltantes,[]);assert.equal((await pulso()).f,pu.f+2);
 assert.equal((await como(JM,'select revision from feteo_pulso')).length,1);assert.equal((await como('Mateo','select revision from feteo_pulso')).length,0);
 await falla(como(JM,'update feteo_pulso set revision=0'),/permission denied/);
 assert.deepEqual((await db.query("select tablename t from pg_publication_tables where pubname='supabase_realtime'")).rows,[{t:'feteo_pulso'}]);

 // Fotos: carpeta privada y solo rutas de Feteo
 const subir=(q,n)=>como(q,"insert into storage.objects values('marcial-operacion',$1)",[n]),ruta=`feteo/${U()}/${U()}.jpg`;
 await subir(JM,ruta);await falla(subir(JM,'otra/cosa.jpg'),/row-level security/);await falla(subir('Mateo',ruta),/row-level security/);
 assert.equal((await como('Oscar','select * from storage.objects')).length,1);assert.equal((await como('Mateo','select * from storage.objects')).length,0);
 assert.equal((await uno("select public p from storage.buckets where id='marcial-operacion'")).p,false);
 await falla(g(JM,{...f,id:U(),fotos:['feteo/x.jpg']}),/foto/i);

 // Deshacer
 await db.exec("update marcial_roles.asignacion set excepciones='{\"menu.feteo\":true,\"otro\":false}' where nombre='Mateo'");
 await db.exec(leer('docs/feteo-deshacer.sql'));
 assert.equal(+(await uno("select count(*) n from pg_class where relname like 'feteo%'")).n,0);assert.equal(+(await uno("select count(*) n from pg_proc where proname ~ '^(feteo_|op_)'")).n,0);
 assert.deepEqual((await uno("select reglas r from marcial_roles.puesto where nombre='Administrador'")).r,{'puestos.administrar':true});assert.deepEqual((await uno("select excepciones e from marcial_roles.asignacion where nombre='Mateo'")).e,{otro:false});
 assert.equal(+(await uno('select count(*) n from marcial_roles.catalogo')).n,0);assert.equal(+(await uno('select count(*) n from pedidos')).n,1);
 console.log('Feteo: ok');await db.close();
})().catch(e=>{console.error(e);process.exit(1)});
