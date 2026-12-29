// Compras (supabase/migrations/20261229190000_compras.sql) sobre una base descartable con datos inventados.
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict'),{randomUUID:U}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8');
const PUESTOS={Oscar:'Administrador',Joaquin:'Administrador',Thiago:'Administrador','Juan Marcos':'Soporte',Mateo:'Repartidor',PASILLO:'Puesto PASILLO'};
const sql=leer('supabase/migrations/20261229190000_compras.sql');
(async()=>{
 const db=new PGlite(),uno=async(s,p)=>(await db.query(s,p)).rows[0];
 await db.exec(`create role anon;create role authenticated;create schema auth;create schema storage;create schema marcial_roles;create publication supabase_realtime;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid',true),'')::uuid $$;
 create table storage.buckets(id text primary key,name text,public boolean);create table storage.objects(bucket_id text,name text);alter table storage.objects enable row level security;
 grant usage on schema auth,storage to authenticated,anon;grant select,insert on storage.objects to authenticated;
 create table marcial_roles.catalogo(clave text primary key,titulo text not null,base text,ayuda text,sensible boolean not null default false);
 create table marcial_roles.puesto(id uuid primary key default gen_random_uuid(),nombre text unique,reglas jsonb not null);
 create table marcial_roles.cuentas(usuario uuid primary key,nombre text,baja timestamptz);
 create table marcial_roles.asignacion(usuario uuid primary key,puesto uuid references marcial_roles.puesto,excepciones jsonb not null default '{}');
 create table marcial_roles.control(id boolean primary key,version bigint not null);insert into marcial_roles.control values(true,7);
 insert into marcial_roles.puesto(nombre,reglas) values('Administrador','{"puestos.administrar":true}'),('Soporte','{}'),('Repartidor','{}'),('Puesto PASILLO','{}');
 create function marcial_roles.efectivos(u uuid) returns jsonb language sql stable set search_path='' as $$ select p.reglas||a.excepciones from marcial_roles.asignacion a join marcial_roles.puesto p on p.id=a.puesto where a.usuario=u $$;
 create function public.marcial_puede(p text) returns boolean language sql stable security definer set search_path='' as $$ select coalesce((marcial_roles.efectivos(auth.uid())->>p)::boolean,false) $$;
 create function public.marcial_exigir(p text) returns void language plpgsql stable security definer set search_path='' as $$ begin
  if not public.marcial_puede(p) then raise insufficient_privilege using message='Tu puesto no permite esta acción: '||coalesce((select titulo from marcial_roles.catalogo where clave=p),p); end if; end $$;
 create function public.auditoria_usuario(u uuid) returns text language sql stable security definer set search_path='' as $$ select nombre from marcial_roles.cuentas where usuario=u $$;
 create table public.productos(nombre text primary key,eliminado_en timestamptz);insert into public.productos values('Jamón ficticio',null),('Panceta ficticia',null),('Queso ficticio',null),('Queso borrado',now());
 create table public.llegadas_proveedores(nombre text);insert into public.llegadas_proveedores values('Lácteos Ficticios');`);
 const ids={};for(const [n,p] of Object.entries(PUESTOS)){ids[n]=U();await db.query('insert into marcial_roles.cuentas values($1,$2)',[ids[n],n]);await db.query('insert into marcial_roles.asignacion(usuario,puesto) select $1,id from marcial_roles.puesto where nombre=$2',[ids[n],p]);}
 const correr=async s=>{try{await db.exec(s)}catch(e){await db.exec('rollback').catch(()=>{});throw e}};
 await assert.rejects(correr(sql),/Primero va el archivo de Feteo/);
 for(const f of ['20261228200000_feteo.sql','20261228210000_feteo_chips.sql','20261229190000_compras.sql'])await correr(leer('supabase/migrations/'+f));
 const como=(quien,q,par=[])=>db.transaction(async t=>{await t.query("select set_config('test.uid',$1,true)",[ids[quien]]);await t.exec('set local role authenticated');return (await t.query(q,par)).rows;});
 const rpc=async(q,f,...a)=>(await como(q,`select public.${f}(${a.map((_,i)=>'$'+(i+1))}) r`,a.map(x=>x&&typeof x==='object'?JSON.stringify(x):x)))[0].r;
 const falla=(p,re)=>assert.rejects(p,e=>{assert.match(e.message,re);return true});
 const dia=n=>uno('select (op_hoy()+$1::int)::text f',[n]).then(x=>x.f),hoy=await dia(0),JM='Juan Marcos',OS='Oscar',[p1,p2,p3]=['Jamón ficticio','Panceta ficticia','Queso ficticio'];
 const g=x=>rpc(OS,'compra_guardar',x),lista=(b=null,a=null)=>rpc(OS,'compras_leer',b,a),pulso=()=>uno('select revision::int r from compras_pulso').then(x=>x.r),version=id=>uno('select version v from compras where id=$1',[id]).then(x=>x.v);
 const linea=(producto,cantidad,precio=null,vence=null,unidad='caja')=>({id:U(),producto,cantidad,unidad,precio,vence});
 const nueva=(mas={})=>({id:U(),tipo:'Factura',proveedor:'Lácteos Ficticios',numero:'0001-00012345',fecha:hoy,total:1000,con_iva:true,nota:'',fotos:[],huellas:[],remitos:[],items:[linea(p1,4,100)],...mas});
 const foto=(id,carpeta='compra',ext='jpg')=>`${carpeta}/${id}/${U()}.${ext}`,huella=()=>U().replaceAll('-','')+U().replaceAll('-',''),ve=(q,n)=>como(q,'select op_foto_permitida($1) r',[n]).then(x=>x[0].r),mias=q=>rpc(q,'compras_cargadas');
 const mandar=async q=>{const id=U(),x={id,fotos:[foto(id)],huellas:[huella()]};return {...x,r:await rpc(q,'compra_cargar',x)}};
 const permiso=(q,o)=>db.query('update marcial_roles.asignacion set excepciones=$2 where usuario=$1',[ids[q],JSON.stringify(o)]);

 // ── Quién puede: la foto, administradores y Soporte; el control y los costos, solo administradores ──
 assert.deepEqual((await db.query("select nombre,reglas->'menu.compras' f,reglas->'compras.controlar' c from marcial_roles.puesto order by nombre")).rows.map(x=>[x.nombre,x.f,x.c]),[['Administrador',true,true],['Puesto PASILLO',false,false],['Repartidor',false,false],['Soporte',true,false]]);
 for(const q of ['Mateo','PASILLO']){await falla(mias(q),/no permite/);await falla(rpc(q,'compra_cargar',{id:U(),fotos:[foto(U())],huellas:[]}),/no permite/);assert.equal(await ve(q,foto(U())),false);}
 for(const [fn,...a] of [['compras_leer',null,null],['compra_reconocer','x',[]],['compra_guardar',nueva()]])await falla(rpc(JM,fn,...a),/no permite/);
 for(const q of ['select * from compras','update compras_pulso set revision=0',"select op_clave('x')",'select compra_foto_libre(null,null)'])await falla(como(OS,q),/permission denied/);

 // ── Las fotos: cada uno ve las suyas, quien controla las ve todas, y Feteo sigue igual ──
 const mj=await mandar(JM),mo=await mandar(OS);assert.deepEqual(Object.keys(mj.r).sort(),['autor','controlada','creado_en','fotos','id','version'],'no viajan costos');
 assert.deepEqual((await mias(JM)).map(x=>x.id),[mj.id]);assert.equal((await mias(OS)).length,2);
 assert.deepEqual([await ve(JM,mj.fotos[0]),await ve(JM,mo.fotos[0]),await ve(OS,mj.fotos[0])],[true,false,true]);
 assert.deepEqual([await ve(JM,foto(U(),'feteo')),await ve('Mateo',foto(U(),'feteo')),await ve(OS,foto(U(),'retiro')),await ve(OS,'compra/x.jpg'),await ve(OS,foto(U(),'compra','pdf'))],[true,false,false,false,true]);
 const subir=(q,n)=>como(q,"insert into storage.objects values('marcial-operacion',$1)",[n]);await subir(JM,mj.fotos[0]);await subir(JM,foto(U(),'feteo'));await falla(subir(JM,mo.fotos[0]),/row-level security/);await falla(subir('Mateo',foto(U())),/row-level security/);assert.equal((await como(JM,'select * from storage.objects')).length,2);
 assert.equal((await como(JM,'select * from compras_pulso')).length,0,'quien no controla no recibe los avisos');assert.equal((await como(OS,'select * from compras_pulso')).length,1);

 // ── Repetir un envío no duplica; la misma foto no entra dos veces ──
 let pu=await pulso();assert.equal((await rpc(JM,'compra_cargar',{...mj,r:undefined})).id,mj.id);assert.equal(await pulso(),pu);assert.equal((await mias(JM)).length,1);
 await falla(rpc(OS,'compra_cargar',{id:U(),fotos:[foto(U())],huellas:mj.huellas}),/Esa foto ya está cargada: la cargó Juan Marcos el/);
 const dos={...mj,r:undefined,fotos:[...mj.fotos,foto(mj.id)],huellas:[...mj.huellas,huella()]};assert.equal((await rpc(JM,'compra_cargar',dos)).fotos.length,2,'se suma la hoja que faltaba');assert.equal(await pulso(),pu+1);
 await falla(rpc(JM,'compra_eliminar',mo.id,1,null),/tus fotos/);

 // ── Controlar: falta un dato, se guarda, otro la cambió antes ──
 for(const [mas,re] of [[{tipo:'x'},/Factura o Remito/],[{proveedor:' '},/proveedor/],[{fecha:null},/fecha/],[{total:0},/total/],[{con_iva:null},/con o sin IVA/],[{items:[]},/foto o cargá/],[{items:[linea('Queso borrado',1)]},/lista/],[{items:[linea(p1,0)]},/cantidad/],[{items:[linea(p1,1,0)]},/precio/],[{huellas:['x']},/Foto/]])await falla(g(nueva(mas)),re);
 const mc=nueva({id:mj.id,version:1,proveedor:'Quesera Inventada',numero:'9-1',fotos:dos.fotos,huellas:dos.huellas,items:[{...linea(p1,3,50),texto:'QUESO BARRA X 4',codigo:'Q-1',kilos:31.4},{...linea('QUESILLO TRENZADO',1,20),texto:'QUESILLO TRENZADO'}]});
 let r=await g(mc);assert.deepEqual([r.autor,r.controlada_por,r.version,+r.items[0].kilos],[JM,OS,2,31.4]);assert.equal((await g(mc)).version,2,'repetir no cambia');await falla(g({...mc,nota:'x',version:9}),/Otro compañero/);
 let s=await lista();assert.deepEqual(s.pendientes.map(x=>x.id),[mo.id]);assert.equal(s.revision,await pulso());assert.deepEqual((await lista('trenzado')).compras.map(x=>x.id),[mj.id]);
 const suya=(await mias(JM))[0];assert.equal(suya.controlada,true);assert.ok(!/total|proveedor|precio|items/.test(JSON.stringify(suya)),'sigue sin ver costos');await falla(rpc(JM,'compra_eliminar',mj.id,2,'x'),/Ya la controlaron/);
 assert.deepEqual(await rpc(OS,'compra_reconocer','Quesera Inventada SRL',[{codigo:null,texto:'Queso  barra x-4'},{codigo:'Q-1',texto:'QU3SO B'},{codigo:null,texto:'OTRA COSA'}]),[p1,p1,null]);

 // ── Repetidas: el mismo número no entra; si se parece, pregunta ──
 const a=nueva();await g(a);await falla(g(nueva({proveedor:'LACTEOS FICTICIOS S.A.',numero:'1-12345',total:null})),/ya está cargada \(la cargó Oscar\)/);
 const sin=nueva({numero:''});await falla(g(sin),/Se parece a una ya cargada: factura 0001-00012345 de Lácteos Ficticios .*total \$ 1\.000,00/);assert.equal((await g({...sin,repetir:true})).version,1);
 assert.equal((await g(nueva({numero:'3-1',fecha:'2012-12-27'}))).fecha,'2012-12-27','una fecha rara no frena');

 // ── Aumentos: se compara con IVA contra con IVA ──
 const pr='Fiambres Inventados',f=(n,precio,con_iva,d)=>dia(d).then(fecha=>g(nueva({proveedor:pr,numero:'7-'+n,fecha,total:n*10,con_iva,items:[linea(p2,1,precio)]})));
 await f(1,121,true,-20);await f(2,100,false,-10);await f(3,133.1,true,-5);await f(4,110,false,0);
 assert.deepEqual((await lista()).compras.filter(c=>c.proveedor===pr).map(c=>[+c.items[0].precio,c.con_iva,c.items[0].previo&&+c.items[0].previo.precio]),[[110,false,100],[133.1,true,121],[100,false,undefined],[121,true,undefined]]);

 // ── Una factura junta sus remitos y al borrarla quedan sueltos. Los vencimientos se guardan sin necesitar Alertas ──
 const vence=await dia(20),r1=nueva({tipo:'Remito',proveedor:pr,numero:'5-1',total:null,con_iva:null,items:[linea(p1,3,null,vence)]}),rx=nueva({tipo:'Remito',proveedor:'Ajeno',numero:'5-3',total:null});for(const x of [r1,rx])await g(x);
 const fa=nueva({proveedor:pr,numero:'8-1',total:700,remitos:[r1.id],items:[{...r1.items[0],precio:50},linea(p3,1,60)]});await falla(g({...fa,remitos:[rx.id]}),/otro proveedor/);await falla(g({...fa,tipo:'Remito'}),/Solo una factura/);
 r=await g(fa);assert.deepEqual([r.remitos.map(x=>x.numero),r.items[0].vence],[['5-1'],vence]);s=await lista();assert.ok(!s.compras.some(x=>x.id===r1.id));assert.deepEqual((await lista('5-1')).compras.map(x=>x.id),[fa.id]);
 await falla(rpc(OS,'compra_eliminar',r1.id,2,'x'),/ya está en una factura/);await falla(rpc(OS,'compra_eliminar',fa.id,1,''),/motivo/);await rpc(OS,'compra_eliminar',fa.id,1,'Repetida');await rpc(OS,'compra_eliminar',fa.id,1,'Repetida');assert.ok((await lista()).remitos.some(x=>x.id===r1.id));

 // ── De a treinta ──
 for(let i=0;i<35;i++)await g(nueva({proveedor:'Muchas',numero:'20-'+(i+1),total:i+1,fecha:await dia(-(i%7)),items:[linea(p1,1,10)]}));
 const total=(await uno('select count(*)::int n from compras where tipo is not null and eliminado_en is null and factura_id is null')).n;s=await lista();assert.deepEqual([s.compras.length,s.mas],[30,true]);
 const todas=[...s.compras];while(s.mas){s=await lista(null,todas.at(-1).id);assert.ok(!('proveedores' in s));todas.push(...s.compras);}assert.equal(new Set(todas.map(x=>x.id)).size,total);assert.equal(todas.length,total);

 // ── Se le puede dar a otra persona, y volver a correr el archivo respeta lo elegido ──
 await permiso('Mateo',{'menu.compras':true});assert.equal((await mandar('Mateo')).r.autor,'Mateo');await permiso(JM,{'compras.controlar':true});assert.ok((await rpc(JM,'compras_leer',null,null)).compras.length);await permiso(JM,{});
 await db.query("update marcial_roles.puesto set reglas=reglas||'{\"menu.compras\":false}' where nombre='Soporte'");await correr(sql);await falla(mias(JM),/no permite/);assert.equal((await lista()).compras.length,30,'no se pierde nada');

 // ── El lector: lo ya leído vuelve sin pagarlo de nuevo, solo a quien controla, y se mide contra lo corregido ──
 await db.exec("create role service_role bypassrls;create table marcial_comprobantes(archivos text[],revisar boolean,eliminado_en timestamptz,importe numeric,fecha date,transaccion text,ordenante text,destinatario text);insert into marcial_comprobantes values('{f.jpg}',false,null,10,'2026-12-28','A1','Uno','Dos')");
 const lector=['20261229230000_lecturas_ia.sql','20261229230100_compra_lectura.sql'].map(f=>leer('supabase/migrations/'+f));await falla(correr(lector[1]),/Primero van/);for(let n=0;n<2;n++)for(const x of lector)await correr(x);
 const servicio=(q,par=[])=>db.transaction(async t=>{await t.exec('set local role service_role');return (await t.query(q,par)).rows;}),pasos=JSON.stringify([{nivel:'economico',uso:{modelo:'modelo-a',usd:.0003}}]),anotar=(m,ref,h,l)=>servicio('insert into lecturas_ia(modulo,referencia,huella,lectura,pasos,usd) values($1,$2,$3,$4,$5,.0003)',[m,ref,h,JSON.stringify(l),pasos]);
 for(const q of ['select * from lecturas_ia','select lecturas_ia_resumen()','select compra_lectura_aciertos()',"insert into lecturas_ia(modulo,referencia) values('compras','x')"])await falla(como(OS,q),/permission denied/);await falla(servicio('delete from lecturas_ia'),/permission denied/);
 const li=U(),lectura={proveedor:'Leída',items:[{texto:'PAN X 6',cantidad:2,unidad:'caja',precio:10,vence:null},{texto:'SAL X 1',cantidad:1,unidad:'caja',precio:5,vence:null}]};await anotar('compras',li,'h1',lectura);await falla(anotar('compras',li,'h1',lectura),/duplicate key/);
 const previa=(q,h)=>rpc(q,'compra_lectura_previa',li,h);assert.deepEqual([await previa(OS,'h1'),await previa(OS,'h2')],[{lectura,puede:true},{lectura:null,puede:true}]);for(const q of [JM,'PASILLO','Mateo'])await falla(previa(q,'h1'),/no permite/);
 await g(nueva({id:li,version:0,proveedor:'Leída',numero:'77-1',items:[{...linea('PAN X 6',2,10,null,'unidad'),texto:'PAN X 6'}]}));
 assert.deepEqual((await servicio('select compra_lectura_aciertos() r'))[0].r,[{proveedor:'Leída',modelo:'modelo-a',renglones:2,sacados:1,cantidad:1,unidad:0,precio:1,vence:1}]);
 await anotar('comprobantes','f.jpg','',{importe:'10.00',fecha:'2026-12-28',transaccion:'a1',ordenante:'Uno',destinatario:'Otro'});
 r=(await servicio('select lecturas_ia_resumen() r'))[0].r;assert.deepEqual(r.uso.map(x=>[x.modulo,x.lecturas,x.usd]),[['compras',1,.0003],['comprobantes',1,.0003]]);assert.deepEqual(r.comprobantes,[{modelo:'modelo-a',revisados:1,importe:1,fecha:1,transaccion:1,ordenante:1,destinatario:0}]);
 await db.query("insert into lecturas_ia(modulo,referencia) select 'compras',i::text from generate_series(1,200) i");assert.equal((await previa(OS,'h2')).puede,false,'tope por día');assert.deepEqual((await previa(OS,'h1')).lectura,lectura);
 await correr(leer('docs/lector-deshacer.sql'));assert.equal((await uno("select to_regclass('public.lecturas_ia') t")).t,null);assert.ok((await lista()).compras.length,'Compras sigue');

 // ── Se deshace del todo: no quedan permisos ni funciones, y Feteo sigue abriendo sus fotos ──
 await correr(leer('docs/compras-deshacer.sql'));assert.equal((await uno("select to_regclass('public.compras') t")).t,null);
 assert.equal((await db.query("select 1 from marcial_roles.puesto where reglas ?| array['menu.compras','compras.controlar'] union all select 1 from marcial_roles.asignacion where excepciones ?| array['menu.compras','compras.controlar'] union all select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and proname like 'compra%'")).rows.length,0);
 assert.deepEqual([await ve(OS,foto(U(),'feteo')),await ve(OS,foto(U()))],[true,false]);await rpc(OS,'feteo_jornada',hoy,null);await correr(sql);assert.equal((await mias(OS)).length,0,'y se puede volver a poner');
 console.log('OK · Compras: quién manda la foto y quién controla, fotos de cada uno, repetidas, precios con y sin IVA, remitos con su factura, registro del lector y vuelta atrás.');process.exit();
})().catch(e=>{console.error(e);process.exit(1)});
