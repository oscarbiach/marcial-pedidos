// Copia de fotos a Google Drive, de punta a punta y con datos inventados: base descartable, función del servidor,
// script de Google y un Drive simulado. No sale a internet.
const {Worker,isMainThread,parentPort,workerData,receiveMessageOnPort,MessageChannel}=require('node:worker_threads');
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),{createHash}=require('node:crypto');
const leer=f=>fs.readFileSync(f,'utf8'),sha=t=>createHash('sha256').update(t).digest('hex');
// Foto progresiva, guardada acostada (giro 6), como las que manda WhatsApp.
const ACOSTADA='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';
const guion=globales=>{const c=vm.createContext(globales);for(const f of ['Decodificador','Imagen','Copia'])vm.runInContext(leer('apps-script/fotos/'+f+'.gs'),c,{filename:f});return c;};
// Una foto con dibujo y grano, para que achicarla tenga sentido.
function dibujo(c,w,h){
 const data=new Uint8Array(w*h*3);let r=7;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let k=0;k<3;k++){r=(r*1103515245+12345)&0x7fffffff;data[(y*w+x)*3+k]=Math.min(255,60+k*30+(x*90/w)+((x>>6)+(y>>6)&1)*50+(r>>16)%12);}
 return Buffer.from(c.comprimir_({width:w,height:h,data},92,1));
}
if(isMainThread)principal().catch(e=>{console.error(e);process.exit(1)});else script();

// ── El script de Google, con los servicios de Google simulados ──
function script(){
 const {puerto,aviso}=workerData,llamar=x=>{Atomics.store(aviso,0,0);puerto.postMessage(x);Atomics.wait(aviso,0,0);const r=receiveMessageOnPort(puerto).message;if(r.error)throw Error(r.error);return r;};
 const props=new Map(),drive=[],turnos=[],control={cortar:null,fallar:null,ocupado:false};let numero=0,hora=new Date('2026-12-29T04:10:00Z').getTime();
 const conSigno=b=>Array.from(new Int8Array(b)),blob=(b,tipo,nombre)=>({getBytes:()=>b,tipo,nombre});
 class Fecha extends Date{constructor(...a){a.length?super(...a):super(hora)}static now(){return hora+=200}}
 const c=guion({console:{log(){},warn(){},error(){}},Date:Fecha,
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props.get(k)??null,setProperty:(k,v)=>{assert.ok(v.length<9000,'Google no guarda más de 9 KB por dato');props.set(k,v)},deleteProperty:k=>props.delete(k)})},
  LockService:{getScriptLock:()=>({tryLock:()=>!control.ocupado,releaseLock(){}})},
  ScriptApp:{getProjectTriggers:()=>[...turnos],deleteTrigger:t=>turnos.splice(turnos.indexOf(t),1),
   newTrigger:f=>{const t={f,getHandlerFunction:()=>f};const p=new Proxy({},{get:(_,k)=>k==='create'?()=>{turnos.push(t);return t}:(...a)=>{if(a.length)t[k]=a[0];return p}});return p;}},
  Utilities:{DigestAlgorithm:{SHA_256:1},computeDigest:(_,t)=>conSigno(createHash('sha256').update(t).digest()),getUuid:()=>require('node:crypto').randomUUID(),newBlob:blob,
   formatDate:(d,zona,f)=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zona,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(d).map(x=>[x.type,x.value]));
    return f.replace('yyyy',p.year).replace('MM',p.month).replace('dd',p.day).replace('HH',p.hour).replace('mm',p.minute);}},
  UrlFetchApp:{fetch:(url,o={})=>{const r=llamar({url,o});return {getResponseCode:()=>r.status,getContentText:()=>Buffer.from(r.cuerpo).toString(),getBlob:()=>blob(conSigno(r.cuerpo))};}},
  Drive:{Files:{
   list:({q})=>({files:drive.filter(x=>!x.trashed&&x.appProperties&&q.includes("'"+x.appProperties.foto+"'")).map(x=>({id:x.id}))}),
   get:id=>{const x=drive.find(x=>x.id===id);if(!x)throw Error('File not found: '+id);return {trashed:!!x.trashed}},
   create:(r,b)=>{
    if(b&&control.fallar===r.appProperties.foto)throw Error('Drive no responde');
    const x={...r,id:'d'+ ++numero,bytes:b&&Buffer.from(Int8Array.from(b.getBytes()).buffer),tipo:b?.tipo};drive.push(x);
    if(b&&control.cortar===r.appProperties.foto){control.cortar=null;const e=Error('corte');e.corte=true;c.guardar_=()=>{throw e};throw e;}
    return {id:x.id};}}}});
 parentPort.on('message',({f,args=[],antes})=>{
  Object.assign(control,antes||{});if(antes?.dias)hora+=antes.dias*864e5;if(antes?.borrar)drive.find(x=>x.name===antes.borrar).trashed=true;
  let valor,error;const original=c.guardar_;try{valor=f&&c[f](...args)}catch(e){error=e.message}c.guardar_=original;
  parentPort.postMessage({valor,error,props:Object.fromEntries(props),turnos:turnos.map(t=>({...t,getHandlerFunction:undefined})),
   drive:drive.map(x=>({...x,camino:(function sube(id){const p=drive.find(y=>y.id===id);return p?sube(p.parents?.[0])+'/'+p.name:''})(x.parents?.[0])}))});
 });
}

// ── La base y la función del servidor ──
async function principal(){
 const imagen=guion({console});
 // Achicar: pesa menos, se sigue viendo igual y no se pierde el giro
 {
  const grande=dibujo(imagen,1400,1050),chica=imagen.achicarJpg_(new Uint8Array(grande),750,50);
  assert.ok(chica.length<grande.length/3,`quedó en ${chica.length} de ${grande.length}`);
  const ver=b=>imagen.decode(b,{useTArray:true,formatAsRGBA:false,tolerantDecoding:false}),d=ver(chica);
  assert.deepEqual([d.width,d.height],[1000,750]);
  const ref=imagen.reducir_(ver(new Uint8Array(grande)),1000,750);let suma=0;for(let i=0;i<d.data.length;i++)suma+=Math.abs(d.data[i]-ref.data[i]);
  assert.ok(suma/d.data.length<4,'se parece a la original: '+suma/d.data.length);
  const larga=ver(imagen.achicarJpg_(new Uint8Array(dibujo(imagen,1080,2600)),900,50));assert.deepEqual([larga.width,larga.height],[900,2167],'una captura larga conserva el ancho');
  const acostada=new Uint8Array(Buffer.from(ACOSTADA,'base64'));assert.equal(imagen.giro_(acostada),6);
  const girada=imagen.achicarJpg_(acostada,32,50);assert.equal(imagen.giro_(girada),6);assert.deepEqual([ver(girada).width,ver(girada).height],[48,32]);
  assert.equal(imagen.achicarJpg_(chica,750,50),null,'si no conviene, queda la original');
  assert.throws(()=>imagen.achicarJpg_(new Uint8Array(grande.subarray(0,grande.length/2)),750,50),'una foto cortada no se inventa');
  assert.equal(imagen.achicarJpg_(new Uint8Array([1,2,3,4,5]),750,50),null);
 }
 const {PGlite}=require('@electric-sql/pglite'),db=new PGlite(),SQL=leer('supabase/migrations/20261229090000_copia_fotos.sql');
 await db.exec(`create role anon;create role authenticated;create role service_role;create schema storage;create schema reparto_v2;create schema cp_banco;
 create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text,metadata jsonb,created_at timestamptz);
 create table public.pedidos(id text primary key,cliente text);create table public.pedido_items(id bigint primary key,pedido_id text,producto text);
 create table public.prep_items(item_id bigint primary key,peso numeric,foto text,fotos_extra text[] default '{}',sustituto text,sustituto_peso numeric,sustituto_foto text,sustituto_fotos_extra text[] default '{}');
 create table public.marcial_comprobantes(registro uuid primary key default gen_random_uuid(),cliente text,ordenante text,importe numeric(16,2),moneda text,archivos text[],creado timestamptz default now(),eliminado_en timestamptz);
 create table cp_banco.asignaciones(registro uuid primary key,proveedor text);
 create table public.whatsapp_contacts(contact_key text primary key,linked_client_name text,display_name text,phone_number text);
 create table public.whatsapp_messages(whatsapp_message_id text primary key,contact_key text,direction text,occurred_at timestamptz);
 create table reparto_v2.parada(pedido text primary key,foto text,comprobante text);create table public.feteos(id uuid primary key,cliente text,producto text);
 insert into pedidos values('p1','Kiosco Inventado'),('p2','Almacén: "La/Prueba"');insert into pedido_items values(11,'p1','Jamón cocido'),(12,'p2','Queso cremoso');
 insert into prep_items(item_id,peso,foto,fotos_extra) values(11,4.35,'pedido-p1/11-1-aa.jpg','{pedido-p1/11-2-bb.jpg}');
 insert into prep_items(item_id,peso,foto,sustituto,sustituto_peso,sustituto_foto) values(12,3,'pedido-p2/12-1-aa.jpg','Queso de máquina',1234.5,'pedido-p2/12-9-cc.jpg');
 insert into marcial_comprobantes(registro,cliente,ordenante,importe,moneda,archivos,eliminado_en) values
  ('00000000-0000-4000-8000-000000000001','Cliente de prueba',null,1234567.8,'ARS','{a.jpg}',null),('00000000-0000-4000-8000-000000000002',' ','Ordenante Inventado',500,'USD','{b.pdf}',null),
  ('00000000-0000-4000-8000-000000000003','Borrado','x',1,'ARS','{a.jpg}',now());
 insert into cp_banco.asignaciones values('00000000-0000-4000-8000-000000000002','Proveedor Ficticio');
 insert into whatsapp_contacts values('k1',null,'Contacto Inventado','000');insert into whatsapp_messages values('wamid.A/B+C=','k1','inbound','2026-11-30 23:30-03');
 insert into reparto_v2.parada values('p1','u/v/entrega.jpg','u/v/papel.jpg');insert into feteos values('00000000-0000-4000-8000-0000000000fe','Cliente de feteo','Panceta');`);
 for(let i=0;i<2;i++)await db.exec(SQL); // repetirlo no cambia nada

 const foto=dibujo(imagen,1400,1050),archivos=new Map(),ids={};let n=0;
 const subir=async(balde,ruta,mime='image/jpeg',cuando=`2026-12-28T17:${String(35+n).padStart(2,'0')}:00.123456Z`,bytes=foto)=>{
  n++;archivos.set(balde+'/'+ruta,bytes);ids[ruta]=(await db.query('insert into storage.objects(bucket_id,name,metadata,created_at) values($1,$2,$3,$4) returning id',[balde,ruta,{mimetype:mime},cuando])).rows[0].id;};
 await subir('preparacion','pedido-p1/11-1-aa.jpg');await subir('preparacion','pedido-p1/11-2-bb.jpg','image/jpeg','2026-12-28T17:36:00Z');await subir('preparacion','pedido-p1/11-3-dd.jpg','image/jpeg','2026-12-28T17:36:00Z');
 await subir('preparacion','pedido-p2/12-9-cc.jpg');await subir('preparacion','pedido-p2/99-1-ee.jpg');await subir('preparacion','vieja/77-1.jpg');
 await subir('marcial-comprobantes','a.jpg');await subir('marcial-comprobantes','b.pdf','application/pdf',undefined,Buffer.from('%PDF inventado'));
 await subir('whatsapp-media','1/wamid.A%2FB%2BC%3D');await subir('whatsapp-media','1/audio','audio/ogg');await subir('whatsapp-media','1/sticker','image/webp');
 await subir('marcial-viajes','u/v/entrega.jpg');await subir('marcial-viajes','u/v/papel.jpg');await subir('marcial-viajes','u/v/otra.jpg');
 await subir('marcial-operacion','feteo/00000000-0000-4000-8000-0000000000fe/x.jpg');
 await subir('preparacion','pedido-p1/11-4-ff.jpg','image/jpeg',new Date().toISOString());

 // Permisos: ni la app ni los visitantes; el servidor solo puede leer
 for(const rol of ['anon','authenticated'])await assert.rejects(db.transaction(async t=>{await t.exec('set local role '+rol);await t.query('select * from public.copia_fotos_lista()')}),/permission denied/);
 assert.equal((await db.query("select provolatile v from pg_proc where proname='copia_fotos_lista'")).rows[0].v,'s','la función no puede escribir');

 // Función del servidor, con la base y el almacenamiento simulados
 const registro=[];let atender,caido=false;
 const fijar=(ruta,cuerpo)=>registro.push([ruta,cuerpo]);
 const red=async(url,o)=>{
  const u=new URL(url),q=JSON.parse(o.body);assert.equal(u.origin,'https://base.prueba');assert.equal(o.headers.apikey,'llave-del-servidor');fijar(u.pathname,q);
  if(u.pathname==='/rest/v1/rpc/copia_fotos_lista'){
   const r=await db.transaction(async t=>{await t.exec('set local role service_role');return (await t.query('select to_jsonb(x) j from public.copia_fotos_lista($1,$2,$3) x',[q.p_desde,q.p_id,q.p_limite])).rows.map(x=>x.j)});return Response.json(r);}
  const balde=decodeURIComponent(u.pathname.split('/').pop());assert.equal(q.expiresIn,900);
  return Response.json(q.paths.map(path=>archivos.has(balde+'/'+path)?{path,signedURL:'/object/sign/'+balde+'/'+encodeURIComponent(path)+'?token=x'}:{path,signedURL:null,error:'no está'}));
 };
 const publicar=huella=>{
  const js=require('node:module').stripTypeScriptTypes(leer('supabase/functions/copia-fotos/index.ts').replace('__SHA256_CLAVE__',huella));
  vm.runInNewContext(js,{Deno:{serve:f=>atender=f,env:{get:k=>({SUPABASE_URL:'https://base.prueba',SUPABASE_SERVICE_ROLE_KEY:'llave-del-servidor'})[k]}},fetch:red,Response,crypto:globalThis.crypto,TextEncoder,AbortSignal,console:{error(){}},URL});
 };
 const {port1,port2}=new MessageChannel(),aviso=new Int32Array(new SharedArrayBuffer(4));let bajadas=0;
 port1.on('message',async({url,o})=>{let r;try{
  if(url.endsWith('/functions/v1/copia-fotos')){const x=await atender(new Request(url,{method:'POST',headers:o.headers,body:o.payload}));r={status:x.status,cuerpo:new Uint8Array(await x.arrayBuffer())};}
  else{bajadas++;const p=new URL(url).pathname.replace('/storage/v1/object/sign/','').split('/');r=caido?{status:503,cuerpo:new Uint8Array()}:{status:200,cuerpo:new Uint8Array(archivos.get(p[0]+'/'+decodeURIComponent(p[1])))};}
 }catch(e){r={error:e.message}}port1.postMessage(r);Atomics.store(aviso,0,1);Atomics.notify(aviso,0);});
 const w=new Worker(__filename,{workerData:{puerto:port2,aviso},transferList:[port2]});
 const correr=(f,antes,args)=>new Promise((ok,mal)=>{w.once('error',mal);w.once('message',m=>{w.off('error',mal);ok(m)});w.postMessage({f,antes,args})});

 // Sin la clave correcta no llega a la base
 publicar('__SHA256_CLAVE__');for(const clave of ['','x','a'.repeat(64)])assert.equal((await atender(new Request('https://x/',{method:'POST',headers:{'x-copia-clave':clave},body:'{}'}))).status,401);
 publicar(sha('b'.repeat(64)));assert.equal((await atender(new Request('https://x/',{method:'POST',headers:{'x-copia-clave':'a'.repeat(64)},body:'{}'}))).status,401);
 assert.equal((await atender(new Request('https://x/'))).status,405);assert.equal(registro.length,0);

 let r=await correr('instalar');const huella=r.valor;assert.match(huella,/^[a-f0-9]{64}$/);assert.equal(sha(JSON.parse(r.props.CLAVE)),huella);
 assert.equal((await correr('instalar')).valor,huella,'instalar de nuevo conserva la clave');
 r=await correr();assert.deepEqual(r.turnos,[],'instalar no copia nada solo');await correr('prender');r=await correr('prender');assert.deepEqual(r.turnos.map(t=>[t.f,t.atHour,t.everyDays]),[['copiar',1,1]]);
 r=await correr('copiar');assert.match(r.error,/lista de fotos \(401\)/);assert.equal(r.drive.length,0);
 publicar(huella);

 // Probar copia tres; si la siguiente se corta después de guardar, no queda repetida
 r=await correr('probar');assert.equal(r.error,undefined);
 assert.deepEqual(r.valor,['28-12-2026 14.35 hs - Kiosco Inventado - Jamón cocido 4,350 kg.jpg','28-12-2026 14.36 hs - Kiosco Inventado - Jamón cocido.jpg','28-12-2026 14.36 hs - Kiosco Inventado - Jamón cocido (2).jpg']);
 r=await correr('copiar',{cortar:ids['pedido-p2/12-9-cc.jpg']});assert.match(r.error,/corte/);
 const copias=x=>x.drive.filter(f=>f.bytes);assert.equal(copias(r).length,4);assert.ok(r.turnos.some(t=>t.f==='seguir'),'reintenta la misma noche');
 r=await correr('seguir');assert.equal(r.error,undefined);
 const lista=copias(r).map(f=>f.camino+'/'+f.name),P='/Fotos de Marcial/';
 assert.deepEqual(lista.slice(3),[
  P+'Pedidos/2026-12 Diciembre/28-12-2026 14.38 hs - Almacén La Prueba - Queso de máquina 1.234,500 kg.jpg',
  P+'Pedidos/2026-12 Diciembre/28-12-2026 14.39 hs - Almacén La Prueba.jpg',
  P+'Pedidos/2026-12 Diciembre/28-12-2026 14.40 hs - Sin identificar.jpg',
  P+'Comprobantes/2026-12 Diciembre/28-12-2026 14.41 hs - Cliente de prueba - $ 1.234.567,80.jpg',
  P+'Comprobantes/2026-12 Diciembre/28-12-2026 14.42 hs - Ordenante Inventado - Pago a Proveedor Ficticio - US$ 500.pdf',
  P+'Reparto/2026-12 Diciembre/28-12-2026 14.46 hs - Kiosco Inventado - Entrega.jpg',
  P+'Reparto/2026-12 Diciembre/28-12-2026 14.47 hs - Kiosco Inventado - Comprobante del reparto.jpg',
  P+'Reparto/2026-12 Diciembre/28-12-2026 14.48 hs - Sin identificar - Foto del reparto.jpg',
  P+'Feteo/2026-12 Diciembre/28-12-2026 14.49 hs - Cliente de feteo - Feteo de Panceta.jpg']);
 assert.equal(new Set(copias(r).map(f=>f.appProperties.foto)).size,12,'ninguna repetida; sin chats de WhatsApp ni lo recién subido');
 assert.ok(!r.drive.some(f=>f.name==='WhatsApp'),'las fotos sueltas de los chats no se copian');assert.equal(bajadas,12,'ni se bajan');
 assert.equal(r.drive.filter(f=>f.name==='Fotos de Marcial').length,1);
 const kilos=copias(r).find(f=>f.name.includes('4,350'));assert.ok(kilos.bytes.length<foto.length/3);assert.equal(kilos.modifiedTime,'2026-12-28T17:35:00.123Z');assert.ok(kilos.description.endsWith('preparacion/pedido-p1/11-1-aa.jpg'));
 assert.equal(Buffer.from(copias(r).find(f=>f.name.endsWith('.pdf')).bytes).toString(),'%PDF inventado');
 assert.deepEqual(r.turnos.map(t=>t.f),['copiar'],'al día: no queda ninguna vuelta pendiente');

 // Una noche sin fotos nuevas: una sola consulta y nada más
 registro.length=0;bajadas=0;r=await correr('copiar',{dias:1});assert.deepEqual(registro.map(x=>x[0]),['/rest/v1/rpc/copia_fotos_lista']);assert.equal(bajadas,0);assert.equal(copias(r).length,12);

 // Si lo único nuevo es una foto de un chat, no se baja nada y no se vuelve a mirar
 await subir('whatsapp-media','1/otra','image/jpeg','2026-12-28T19:00:00Z');
 r=await correr('copiar',{dias:1});assert.equal(r.error,undefined);assert.equal(bajadas,0);assert.equal(copias(r).length,12);assert.equal(JSON.parse(r.props.HASTA).id,ids['1/otra']);

 // Si el almacenamiento está caído no se saltea nada; si una foto falla tres noches, sigue con las demás
 for(const [ruta,dia] of [['pedido-p1/11-5-g.jpg','2026-12-28T20:00:00Z'],['pedido-p1/11-6-h.jpg','2026-12-28T20:01:00Z'],['pedido-p1/11-7-i.jpg','2026-12-28T20:02:00Z']])await subir('preparacion',ruta,'image/jpeg',dia);
 archivos.delete('preparacion/pedido-p1/11-5-g.jpg'); // se borró de la app mientras tanto
 caido=true;for(let i=0;i<4;i++)assert.match((await correr(i?'seguir':'copiar')).error,/no se pudo bajar \(503\)/);caido=false;
 const mala=ids['pedido-p1/11-6-h.jpg'];
 r=await correr('copiar',{dias:1,fallar:mala});assert.match(r.error,/Drive no responde/);assert.equal(copias(r).length,12);
 r=await correr('copiar',{dias:1});assert.equal(r.error,undefined);assert.equal(copias(r).length,13);assert.deepEqual(JSON.parse(r.props.SALTEADAS),[mala]);

 // Si borran la carpeta en Drive, se arma otra
 await subir('preparacion','pedido-p1/11-8-j.jpg','image/jpeg','2026-12-28T21:00:00Z');
 r=await correr('copiar',{borrar:'Pedidos'});assert.equal(r.error,undefined);assert.equal(r.drive.filter(f=>f.name==='Pedidos').length,2);assert.ok(!r.drive.find(f=>f.id===copias(r).at(-1).parents[0]).trashed);
 r=await correr('copiar',{ocupado:true});assert.equal(copias(r).length,14);
 await w.terminate();port1.close();
 console.log(`Copia de fotos: bien. Foto de prueba de ${Math.round(foto.length/1024)} KB, copia de ${Math.round(kilos.bytes.length/1024)} KB.`);process.exit(0);
}
