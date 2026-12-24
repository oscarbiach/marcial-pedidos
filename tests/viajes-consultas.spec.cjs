const {baseURL:testURL}=require('./entorno.cjs');
// Viajes y preparación: avisos en vivo, respaldo y cortes. Supabase simulado.
const {test,expect}=require('@playwright/test');
const mock=`window.__canales=[];window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){let campos='';const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table,campos}).then(a,b);return v=>{if(k==='select')campos=String(v||'');return q}}});return q},
 rpc:(name,args)=>{const p=window.__db({name,args});p.abortSignal=()=>p;return p},
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,f.table,cb]);return c},subscribe(cb){c.estado=cb;queueMicrotask(()=>cb?.('SUBSCRIBED'));return c}};window.__canales.push(c);return c},
 removeChannel(c){window.__canales=window.__canales.filter(x=>x!==c)},storage:{from:()=>({})}})};`;
async function abrir(browser,tab,permisos={}){
 const s={falla:false,estados:0,lista:0,cola:0,etapa:'preparando',total:1,datos:{}};
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1440,height:900}});
 const errores=[];page.on('pageerror',e=>errores.push(e.message));page.errores=errores;
 await page.clock.install({time:new Date('2026-11-20T15:00:00Z')});
 await page.exposeFunction('__db',async q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.enviar':true,'reparto.ruta':true,'mapa.guardar':true,_panel_v2:true,...permisos}};
  if(q.name==='marcial_viajes'){const a=q.args.x.a;if(a==='estados'){s.estados++;if(s.falla)return {error:{message:'corte'}};return {data:s.datos}}
   if(a==='lista'){s.lista++;return {data:{plan:true,oficina:true,hoy:'2026-11-20',viajes:[{id:'v1',nombre:'Ruta',estado:'Preparando',fecha:'2026-11-20',version:1,total:s.total,terminadas:0,avisos:0}],dias:{},libres:[]}}}}
  if(q.name==='catalogo_aliases')return {data:{}};if(q.name==='stock_es_admin')return {data:false};
  if(q.table==='pedidos'&&/prep_cola\(/.test(q.campos)){s.cola++;if(s.falla)return {error:{message:'corte'}};return {data:[{id:'p1',prep_cola:{pedido_id:'p1',etapa:s.etapa,version:1}}]}}
  if(q.table==='pedidos')return {data:[{id:'p1',cliente:'Cliente ficticio',fecha:'2026-11-20',quien:'Oscar',estado:'Pendiente',pedido_items:[]}]};
  return {data:[]};
 });
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);
 await page.evaluate(async()=>{state.who='Oscar';state.pin='ok';document.getElementById('whoModal').classList.remove('open');
  const d=await sbGetAppData();state={...state,...d};ultimoRefresh=Date.now();mostrarApp();await PuestosMarcial.actualizar();RepartoVivo.acceso()});
 await page.evaluate(t=>goTab(t),tab);
 const aviso=(tabla,cambio={})=>page.evaluate(([t,c])=>{for(const x of __canales)if(x.n.startsWith('reparto-vivo-'))for(const [k,f,cb] of x.l)if(t==='system'?k==='system':f===t)cb(c)},[tabla,cambio]);
 await aviso('system',{extension:'postgres_changes',status:'ok'});
 const pasar=async ms=>{for(let i=0;i<ms;i+=2500){await page.clock.runFor(Math.min(2500,ms-i));await page.waitForTimeout(12)}};
 await pasar(9000);
 return {page,s,aviso,pasar};
}
test('Pedidos con avisos activos consulta el respaldo una vez por minuto',async({browser})=>{
 const {page,s,pasar}=await abrir(browser,'pedidos');expect(await page.evaluate(()=>RepartoVivo.enVivo())).toBe(true);
 const a={...s};await pasar(120000);
 expect(s.estados-a.estados).toBeGreaterThanOrEqual(1);expect(s.estados-a.estados).toBeLessThanOrEqual(2);
 expect(s.cola-a.cola).toBeGreaterThanOrEqual(1);expect(s.cola-a.cola).toBeLessThanOrEqual(2);expect(page.errores).toEqual([]);await page.close();
});
test('una ráfaga de avisos en Pedidos se agrupa y muestra el último estado',async({browser})=>{
 const {page,s,aviso,pasar}=await abrir(browser,'pedidos');await pasar(6000);const a=s.estados;
 for(let i=0;i<20;i++){await aviso('reparto_pulso');await page.clock.runFor(250)}
 s.datos={p1:'En la calle'};await aviso('reparto_pulso');await pasar(6000);
 expect(s.estados-a).toBeLessThanOrEqual(4);expect(await page.evaluate(()=>ViajesMarcial.estado('p1'))).toBe('En la calle');await page.close();
});
test('un aviso de preparación se aplica sin volver a leer toda la cola',async({browser})=>{
 const {page,s,aviso}=await abrir(browser,'pedidos');const a=s.cola;
 await aviso('prep_cola',{eventType:'UPDATE',new:{pedido_id:'p1',etapa:'listo',version:2}});
 expect(await page.evaluate(()=>RepartoVivo.etapa('p1'))).toBe('listo');
 await aviso('prep_cola',{eventType:'UPDATE',new:{pedido_id:'p1',etapa:'preparando',version:1}});
 expect(await page.evaluate(()=>RepartoVivo.etapa('p1'))).toBe('listo');
 await aviso('prep_cola',{eventType:'DELETE',old:{pedido_id:'p1'}});expect(await page.evaluate(()=>RepartoVivo.etapa('p1'))).toBe('pendiente');
 await page.clock.runFor(1000);expect(s.cola).toBe(a);
 await aviso('prep_cola',{eventType:'UPDATE',new:{}});await page.clock.runFor(1000);await expect.poll(()=>s.cola).toBe(a+1);await page.close();
});
test('Reparto refleja un aviso enseguida y sin avisos espera el respaldo',async({browser})=>{
 const {page,s,aviso,pasar}=await abrir(browser,'reparto');await expect(page.locator('#tab-reparto')).toContainText('0/1');
 const a=s.lista;await pasar(40000);expect(s.lista-a).toBeLessThanOrEqual(1);
 s.total=2;await aviso('reparto_pulso');await pasar(2500);await expect(page.locator('#tab-reparto')).toContainText('0/2');
 s.total=3;await pasar(65000);await expect(page.locator('#tab-reparto')).toContainText('0/3');await page.close();
});
test('sin avisos en vivo vuelve a consultar seguido',async({browser})=>{
 const {page,s,pasar}=await abrir(browser,'reparto');
 await page.evaluate(()=>{for(const c of __canales)if(c.n.startsWith('reparto-vivo-'))c.estado('CHANNEL_ERROR')});
 expect(await page.evaluate(()=>RepartoVivo.enVivo())).toBe(false);const a=s.lista;await pasar(30000);expect(s.lista-a).toBeGreaterThanOrEqual(3);await page.close();
});
test('pasar de Pedidos a Reparto no espera al temporizador de Pedidos',async({browser})=>{
 const {page,s,aviso,pasar}=await abrir(browser,'reparto');await page.evaluate(()=>goTab('pedidos'));await pasar(2500);await aviso('reparto_pulso');
 s.total=4;await page.evaluate(()=>goTab('reparto'));await pasar(2500);await expect(page.locator('#tab-reparto')).toContainText('0/4');await page.close();
});
test('si falla una lectura con avisos activos reintenta en unos 20 segundos',async({browser})=>{
 const {page,s,aviso,pasar}=await abrir(browser,'pedidos');s.falla=true;s.datos={p1:'En la calle'};
 await aviso('reparto_pulso');await aviso('prep_cola',{eventType:'UPDATE',new:{}});await pasar(6000);
 s.falla=false;s.etapa='listo';await pasar(32000);
 expect(await page.evaluate(()=>[ViajesMarcial.estado('p1'),RepartoVivo.etapa('p1')])).toEqual(['En la calle','listo']);await page.close();
});
test('una pestaña que no usa los avisos no se toma como en vivo',async({browser})=>{
 const {page}=await abrir(browser,'reparto',{'reparto.enviar':false,'reparto.retirar':false,_permisos_v4:true});
 expect(await page.evaluate(()=>RepartoVivo.enVivo())).toBe(true);
 await page.evaluate(()=>goTab('pedidos'));expect(await page.evaluate(()=>[RepartoVivo.envia(),RepartoVivo.enVivo()])).toEqual([false,false]);await page.close();
});
