const {baseURL:testURL}=require('./entorno.cjs');
// Finalizar el reparto desde la PC. Supabase simulado: nunca se envía nada a servicios reales.
const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const SHOTS=process.env.FIN_SHOTS||'';
const shot=async(page,name)=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});await page.waitForTimeout(500);await page.screenshot({path:SHOTS+'/'+name+'.png'})};
const mock=`window.__canales=[];window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:window.__sesion||null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table}).then(a,b);return ()=>q}});return q},
 rpc:(name,args)=>{const p=window.__db({name,args});p.abortSignal=()=>p;return p},
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,f.table,cb]);return c},subscribe(cb){queueMicrotask(()=>cb?.('SUBSCRIBED'));return c}};window.__canales.push(c);return c},
 removeChannel(c){window.__canales=window.__canales.filter(x=>x!==c)},storage:{from:()=>({})}})};`;
const V='10000000-0000-4000-8000-000000000001';
const CLIENTES=['Almacén Ficticio','Despensa Ejemplo','Kiosco Inventado','Rotisería Modelo'];
// Una sola base para la PC y el celular, con las mismas reglas que marcial_viajes.
function base(opciones={}){
 const s={envios:[],ops:new Map(),lecturas:{lista:0,detalle:0},oficina:true,permisos:{},
  viaje:{id:V,version:7,estado:'Regreso',nombre:'Ruta 2 · 20/11',fecha:'2026-11-20',creado:'2026-11-20T11:20:00Z',salida:'2026-11-20T12:00:00Z',finalizado_en:null,retorno_en:null,cierre:null,...opciones.viaje},
  paradas:CLIENTES.map((cliente,j)=>({pos:j+1,pedido:'p'+j,cliente,direccion:'Calle Inventada '+(100+j),geo:[-31.62-j/100,-60.70+j/200],instruccion:'Cobrar',llegada:'2026-11-20T14:00:00Z',
   entrega_en:'2026-11-20T1'+(4+(j>2))+':'+(10+j*9)+':00Z',resultado:'Entregado',pago:j%2?'Efectivo':'Transferencia por verificar',efectivo_cobrado:j%2?15000:null,confirmado:false,vuelta_ok:false,vigente:true,remito:true,etapa:'listo',
   items:[{id:'a'+j,cantidad:2,producto:'Queso de prueba',medida:'un'}],tareas:[],controles:{},cargas:{},bajas:{['a'+j]:{n:2}}}))};
 if(opciones.enCalle){s.viaje.estado='En la calle';Object.assign(s.paradas[3],{resultado:null,pago:null,llegada:null,entrega_en:null,bajas:{}})}
 const error=message=>({error:{code:'P0001',message},status:400});
 s.pedir=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.enviar':true,'reparto.ruta':true,'reparto.volver':true,'reparto.mi_ruta':true,'mapa.guardar':true,'pedido.remito':true,_permisos_v4:true,_panel_v2:true,...s.permisos}};
  if(q.name==='catalogo_aliases')return {data:{}};if(q.name==='stock_es_admin')return {data:false};
  if(q.name!=='marcial_viajes')return {data:[]};
  const x=q.args.x,w=s.viaje;
  if(x.a==='estados')return {data:{}};
  if(x.a==='lista'){s.lecturas.lista++;return {data:{plan:true,oficina:s.oficina,hoy:'2026-11-20',dias:{},libres:[],viajes:w.estado==='Cancelado'?[]:[{...w,total:s.paradas.length,terminadas:s.paradas.filter(p=>p.resultado).length,avisos:0}]}}}
  if(x.a==='detalle'){s.lecturas.detalle++;return {data:structuredClone({...w,separados:[],paradas:s.paradas})}}
  s.envios.push(x);
  if(s.antes){const f=s.antes;s.antes=null;f()}
  if(s.ops.has(x.op))return {data:{v:V}};
  if(x.version!==w.version)return error('El viaje cambió. Actualizá antes de continuar.');
  if(x.a==='finalizar'){
   if(w.finalizado_en)return error('Reparto finalizado. Actualizá la ruta.');
   if(w.estado!=='Regreso'||s.paradas.some(p=>!p.resultado))return error('Todavía hay paradas pendientes');
   w.finalizado_en='2026-11-20T15:00:00Z'
  }else if(x.a==='reabrir')w.finalizado_en=null;
  else if(x.a==='verificar')s.paradas.find(p=>p.pedido===x.k).confirmado=true;
  else if(x.a==='rendir'){if(!w.finalizado_en)return error('El repartidor todavía no finalizó');w.estado='Rendido';w.cierre='2026-11-20T15:10:00Z'}
  else return error('Acción fuera de etapa');
  w.version++;s.ops.set(x.op,x);
  if(s.perder){s.perder=false;return {status:0,error:{message:'Failed to fetch'}}}
  return {data:{v:V,detalle:structuredClone({...w,separados:[],paradas:s.paradas})}}
 };
 return s
}
async function abrir(browser,s,{celular=false,ancho=1440}={}){
 const page=await browser.newPage({serviceWorkers:'block',...(celular?{viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true}:{viewport:{width:ancho,height:900}}),deviceScaleFactor:SHOTS?2:1});
 page.errores=[];page.on('pageerror',e=>page.errores.push(e.message));
 await page.clock.install({time:new Date('2026-11-20T15:00:00Z')});
 await page.exposeFunction('__db',async q=>s.pedir(q));
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);await expect(page.locator('#whoModal')).toHaveClass(/open/);
 await page.evaluate(async()=>{window.__sesion={user:{id:'00000000-0000-4000-8000-000000000001'}};state.who='Oscar';state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');mostrarApp();await PuestosMarcial.actualizar();RepartoVivo.acceso();goTab('reparto')});
 page.avisar=()=>page.evaluate(()=>{for(const x of __canales)if(x.n.startsWith('reparto-vivo-'))for(const [k,f,cb] of x.l){if(k==='system')cb({extension:'postgres_changes',status:'ok'});if(f==='reparto_pulso')cb({})}});
 page.pasar=async ms=>{for(let i=0;i<ms;i+=2500){await page.clock.runFor(Math.min(2500,ms-i));await page.waitForTimeout(12)}};
 await page.avisar();await page.pasar(2500);
 return page
}
const cartel=p=>p.locator('#vj .vj-falta-fin'),boton=p=>p.locator('#vj [data-a2=finalizarPC]'),confirmar=p=>p.locator('#vj-panel [data-a2=confirmarFinalizarPC]');

test('Finalizar desde la PC · avisa en el tablero, finaliza y deja cerrar la rendición',async({browser})=>{
 const s=base(),p=await abrir(browser,s);
 try{
  await expect(cartel(p)).toHaveCount(1);await expect(cartel(p)).toContainText('Falta finalizar el reparto');
  await expect(cartel(p)).toContainText('Las 4 paradas ya están resueltas');await shot(p,'tablero');
  await boton(p).click();await expect(confirmar(p)).toBeVisible();expect(s.envios).toEqual([]);
  await expect(p.locator('#vj-panel')).toContainText('resueltas, la última a las 12:37.');await shot(p,'pregunta');
  await p.locator('#vj-panel button:has-text("Todavía no")').click();
  await expect(p.locator('#vj-panel')).toHaveCount(0);expect(s.viaje.finalizado_en).toBe(null);
  // En la ruta también avisa, en las dos vistas, y ahí todavía no se puede confirmar nada.
  await expect(cartel(p)).toHaveCount(1);await p.locator('#vj [data-a2=etapaPC][data-k=rendicion]').click();
  await expect(cartel(p)).toHaveCount(1);await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(0);await shot(p,'ruta');
  await boton(p).click();await confirmar(p).click();
  await expect(cartel(p)).toHaveCount(0);await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(2);await shot(p,'finalizado');
  expect(s.envios.map(x=>[x.a,x.desde])).toEqual([['finalizar','pc']]);
  for(const k of ['p0','p2'])await p.locator('#vj [data-a2=verificar][data-k='+k+']').click();
  await p.locator('#vj-efectivo').click();for(const n of ['3','0','0','0','0','accept'])await p.locator('[data-np="'+n+'"]').click();
  await p.locator('#vj [data-a2=rendir]').click();await expect.poll(()=>s.viaje.estado).toBe('Rendido');
  expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Finalizar desde la PC · desde la vista En la calle queda en la rendición',async({browser})=>{
 const s=base(),p=await abrir(browser,s);
 try{
  await p.locator('#vj [data-a2=ver]').first().click();await expect(cartel(p)).toHaveCount(1);
  await p.locator('#vj [data-a2=etapaPC][data-k=preparacion]').click();await expect(cartel(p)).toHaveCount(1);
  await boton(p).click();await confirmar(p).click();
  await expect(p.locator('#vj [data-a2=etapaPC][data-k=rendicion]')).toHaveAttribute('aria-pressed','true');
  await expect(p.locator('#vj .cuenta')).toBeVisible();expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Finalizar desde la PC · el cartel aparece solo al terminar la última parada, sin consultas de más',async({browser})=>{
 const s=base({enCalle:true}),p=await abrir(browser,s);
 try{
  await expect(p.locator('#tab-reparto')).toContainText('3/4');await expect(cartel(p)).toHaveCount(0);
  Object.assign(s.paradas[3],{resultado:'Entregado',pago:'Efectivo',efectivo_cobrado:15000});s.viaje.estado='Regreso';s.viaje.version++;
  await p.avisar();await p.pasar(2500);await expect(cartel(p)).toHaveCount(1);
  const antes={...s.lecturas};await p.pasar(60000);
  expect(s.lecturas.lista-antes.lista).toBeLessThanOrEqual(1);expect(s.lecturas.detalle).toBe(antes.detalle);
  // Si lo finaliza el repartidor, el cartel se va solo.
  s.viaje.finalizado_en='2026-11-20T15:00:00Z';s.viaje.version++;await p.avisar();await p.pasar(2500);
  await expect(cartel(p)).toHaveCount(0);expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Finalizar desde la PC · sin permiso avisa pero no ofrece el botón',async({browser})=>{
 for(const permiso of ['reparto.ruta','reparto.volver']){
  const s=base();s.permisos={[permiso]:false};const p=await abrir(browser,s);
  try{await expect(cartel(p)).toContainText('Pedile al repartidor');await expect(boton(p)).toHaveCount(0);expect(p.errores).toEqual([])}finally{await p.close()}
 }
 const s=base();s.oficina=false;const p=await abrir(browser,s);
 try{await expect(p.locator('#tab-reparto')).toContainText('4/4');await expect(cartel(p)).toHaveCount(0)}finally{await p.close()}
});

test('Finalizar desde la PC · el repartidor lo finaliza o marca algo mientras la pregunta está abierta',async({browser})=>{
 for(const caso of ['finaliza','vuelve']){
  const s=base(),p=await abrir(browser,s);
  try{
   await boton(p).click();
   if(caso==='finaliza')s.viaje.finalizado_en='2026-11-20T14:59:00Z';else s.viaje.retorno_en='2026-11-20T14:59:00Z';
   s.viaje.version++;await confirmar(p).click();
   if(caso==='finaliza'){
    await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(2);await expect(p.locator('#vj-aviso')).toBeHidden()
   }else{
    await expect(p.locator('#vj-aviso')).toContainText('El repartidor marcó algo recién');
    await expect(cartel(p)).toContainText('avisó a las 11:59 que volvía');expect(s.viaje.finalizado_en).toBe(null);
    await boton(p).click();await confirmar(p).click();await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(2)
   }
   expect(p.errores).toEqual([])
  }finally{await p.close()}
 }
});

test('Finalizar desde la PC · doble clic y respuesta perdida no lo repiten',async({browser})=>{
 const s=base(),p=await abrir(browser,s);
 try{
  await boton(p).click();s.perder=true;await confirmar(p).dblclick();await p.pasar(5000);
  await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(2);
  expect(s.envios).toHaveLength(2);expect(s.envios[1]).toEqual(s.envios[0]);expect(s.ops.size).toBe(1);
  await expect(p.locator('#vj-incierta')).toBeHidden();expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Finalizar desde la PC · el celular del repartidor lo ve finalizado y lo puede deshacer',async({browser})=>{
 const s=base(),cel=await abrir(browser,s,{celular:true}),p=await abrir(browser,s);
 try{
  await expect(cartel(cel)).toHaveCount(0);await expect(cel.locator('#vj [data-a2=finalizar]')).toBeVisible();
  await boton(p).click();await confirmar(p).click();await expect(p.locator('#vj [data-a2=verificar]')).toHaveCount(2);
  await cel.avisar();await cel.pasar(2500);await expect(cel.locator('#vj .rr-title')).toContainText('Reparto finalizado');await shot(cel,'celular');
  await cel.locator('#vj [data-a2=reabrir]').click();await expect(cel.locator('#vj [data-a2=finalizar]')).toBeVisible();
  await p.avisar();await p.pasar(2500);await expect(cartel(p)).toHaveCount(1);
  expect([...cel.errores,...p.errores]).toEqual([])
 }finally{await cel.close();await p.close()}
});

test('Finalizar desde la PC · en una ventana angosta el cartel no se desborda',async({browser})=>{
 const s=base(),p=await abrir(browser,s,{ancho:760});
 try{await expect(boton(p)).toBeVisible();expect(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth)).toBeLessThanOrEqual(0);await shot(p,'angosta')}finally{await p.close()}
});
