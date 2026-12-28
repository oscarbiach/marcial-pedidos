const {baseURL:testURL}=require('./entorno.cjs');
// Datos que casi no cambian: cuántas veces se piden y cuándo se renuevan. Supabase simulado.
const {test,expect}=require('@playwright/test');
const mock=`window.__canales={};window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){let op='leer';const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table,op}).then(a,b);return ()=>{if(k==='update'||k==='upsert'||k==='insert')op=k;return q}}});return q},
 rpc:(name,args)=>window.__db({name,args}),
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,cb]);return c},subscribe(cb){c.estado=cb;queueMicrotask(()=>cb?.('SUBSCRIBED'));return c}};window.__canales[n]=c;return c},
 removeChannel(){},storage:{from:()=>({})}})};`;
async function abrir(browser,{who='Oscar',permisos={'menu.notas':true}}={}){
 const s={n:{},falla:new Set(),permisos,productos:[{nombre:'Mozzarella',unidad:'unidad',activo:true}],
  clientes:[{nombre:'Cliente ficticio',direccion:'Calle 1'}],
  pedidos:[{id:'p1',cliente:'Cliente ficticio',fecha:'2026-11-20',quien:'Oscar',estado:'Pendiente',pedido_items:[{id:1,producto:'Mozzarella',cantidad:1,orden:0}]}]};
 const page=await browser.newPage({serviceWorkers:'block'});
 await page.clock.install({time:new Date('2026-11-20T15:00:00Z')});
 await page.exposeFunction('__db',async q=>{
  const k=q.name||q.table+(q.op==='leer'?'':':'+q.op);s.n[k]=(s.n[k]||0)+1;
  if(s.falla.has(k))return {error:{message:'corte'}};
  if(k==='marcial_mi_puesto')return {data:s.permisos};
  if(k==='catalogo_aliases')return {data:{}};
  if(k==='stock_es_admin')return {data:false};
  return {data:structuredClone(s[k]||[])};
 });
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);
 await page.evaluate(async w=>{state.who=w;state.pin='ok';document.getElementById('whoModal').classList.remove('open');
  const d=await sbGetAppData();state={...state,...d};ultimoRefresh=Date.now();mostrarApp();},who);
 await page.waitForTimeout(150);
 return {page,s,carga:()=>page.evaluate(async()=>{const d=await sbGetAppData();state={...state,...d};return {p:d.products.map(x=>x.n),c:d.clientes.map(x=>x.n),h:d.hojas.length}})};
}
test('recargar Pedidos reutiliza productos, clientes y hojas durante 5 minutos',async({browser})=>{
 const {page,s,carga}=await abrir(browser);
 for(let i=0;i<4;i++)await carga();
 expect([s.n.productos,s.n.clientes,s.n.hojas_reparto]).toEqual([1,1,1]);expect(s.n.pedidos).toBeGreaterThanOrEqual(5);
 await page.clock.fastForward(301000);await carga();
 expect(s.n.productos).toBeGreaterThanOrEqual(2);await page.close();
});
test('un pedido con producto o cliente nuevo los trae en el momento y una sola vez',async({browser})=>{
 const {page,s,carga}=await abrir(browser);
 s.productos.push({nombre:'Queso nuevo',unidad:'kg',activo:true});s.clientes.push({nombre:'Recién creado'});
 s.pedidos.push({id:'p2',cliente:'Recién creado',fecha:'2026-11-20',estado:'Pendiente',pedido_items:[{id:2,producto:'Queso nuevo',cantidad:1,orden:0}]});
 const d=await carga();expect(d.p).toContain('Queso nuevo');expect(d.c).toContain('Recién creado');
 s.pedidos.push({id:'p3',cliente:'Sin ficha',fecha:'2026-11-20',estado:'Pendiente',pedido_items:[{id:3,producto:'Sin vincular',cantidad:1,orden:0}]});
 await carga();const antes={...s.n};await carga();await carga();
 expect([s.n.productos,s.n.clientes]).toEqual([antes.productos,antes.clientes]);await page.close();
});
test('después de guardar o de tocar Actualizar se vuelve a leer',async({browser})=>{
 const {page,s,carga}=await abrir(browser);
 await page.evaluate(()=>sb.rpc('guardar_pedido',{}));s.clientes.push({nombre:'Cliente del pedido'});
 expect((await carga()).c).toContain('Cliente del pedido');
 await carga();const n=s.n.clientes;expect(n).toBeGreaterThanOrEqual(3);
 await page.clock.fastForward(31000);await carga();const m=s.n.clientes;await carga();expect(s.n.clientes).toBe(m);
 await page.evaluate(()=>reload(true));await expect.poll(()=>s.n.clientes).toBe(m+1);
 const h=s.n.hojas_reparto;await page.evaluate(()=>sbEliminarHoja('x','Oscar'));await carga();expect(s.n.hojas_reparto).toBe(h+1);
 await page.close();
});
test('una lectura fallida no queda guardada',async({browser})=>{
 const {page,s,carga}=await abrir(browser);
 await page.clock.fastForward(301000);s.falla.add('productos');
 await expect(carga()).rejects.toThrow();s.falla.clear();expect((await carga()).p).toEqual(['Mozzarella']);await page.close();
});
test('los permisos no se repiten al volver a la app y se renuevan a los 5 minutos',async({browser})=>{
 const {page,s}=await abrir(browser);const n=s.n.marcial_mi_puesto;
 await page.evaluate(()=>{for(let i=0;i<3;i++){window.dispatchEvent(new Event('focus'));document.dispatchEvent(new Event('visibilitychange'))}});
 await page.clock.runFor(120000);await page.waitForTimeout(100);expect(s.n.marcial_mi_puesto).toBe(n);
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await expect.poll(()=>s.n.marcial_mi_puesto).toBe(n+1);
 s.permisos={'menu.notas':false};await page.clock.runFor(330000);
 await expect.poll(()=>page.evaluate(()=>window.PuestosMarcial.visibleTab('notas'))).toBe(false);
 await page.close();
});
test('si falla la lectura de permisos se reintenta en la próxima vuelta',async({browser})=>{
 const {page,s}=await abrir(browser);s.falla.add('marcial_mi_puesto');
 await page.clock.fastForward(61000);await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await page.waitForTimeout(100);
 s.falla.clear();const n=s.n.marcial_mi_puesto;await page.clock.runFor(31000);
 await expect.poll(()=>s.n.marcial_mi_puesto).toBe(n+1);await page.close();
});
test('Notas usa el aviso en vivo y vuelve a consultar sola si se corta',async({browser})=>{
 const {page,s}=await abrir(browser);
 const aviso=(t,m)=>page.evaluate(([t,m])=>{for(const [k,cb] of window.__canales['notas-oficina'].l)if(k===t)cb(m)},[t,m]);
 await aviso('system',{extension:'postgres_changes',status:'ok'});await page.waitForTimeout(100);
 const n=s.n.notas_leer,a=s.n.catalogo_aliases;
 await page.clock.runFor(200000);await page.waitForTimeout(100);expect([s.n.notas_leer,s.n.catalogo_aliases]).toEqual([n,a]);
 await aviso('postgres_changes',{});await expect.poll(()=>s.n.notas_leer).toBe(n+1);
 await page.evaluate(()=>window.__canales['notas-oficina'].estado('CHANNEL_ERROR'));
 await page.clock.runFor(46000);await expect.poll(()=>s.n.notas_leer).toBeGreaterThan(n+1);
 await page.close();
});
// Las dos pantallas no tienen avisos en vivo: se consulta seguido solo cuando hace falta.
async function pantalla(browser,tab,permisos={}){
 const t=await abrir(browser,{permisos:{'menu.notas':false,'menu.cargar':true,'pedido.crear':true,'pedido.pretoma_ver':true,'comprobantes':true,'menu.comprobantes':true,...permisos}}),{page}=t;
 const errores=[];page.on('pageerror',e=>errores.push(e.message));
 await page.evaluate(async t=>{await PuestosMarcial.actualizar();window.GestionUI={...window.GestionUI,admin:()=>true};goTab(t)},tab);
 const pasar=async ms=>{for(let i=0;i<ms;i+=2000){await page.clock.runFor(Math.min(2000,ms-i));await page.waitForTimeout(8)}};
 return {...t,errores,pasar};
}
test('Comprobantes consulta cada 30 segundos en calma y cada 8 mientras se lee un archivo',async({browser})=>{
 const {page,s,errores,pasar}=await pantalla(browser,'comprobantes');s.cp_resumen={pendientes:0};
 await expect(page.locator('#cp-panel .stats')).toContainText('Confirmados');await pasar(2000);
 let n=s.n.cp_resumen;expect(n).toBeGreaterThanOrEqual(1);await pasar(300000);
 const calma=s.n.cp_resumen-n;expect(calma).toBeGreaterThanOrEqual(8);expect(calma).toBeLessThanOrEqual(10);
 s.cp_resumen={pendientes:1};await pasar(34000);await expect(page.locator('.cp-progress')).toContainText('Analizando archivo');
 n=s.n.cp_resumen;await pasar(64000);const leyendo=s.n.cp_resumen-n;expect(leyendo).toBeGreaterThanOrEqual(7);
 s.cp_resumen={pendientes:0};await pasar(9000);await expect(page.locator('.cp-progress')).toBeEmpty();
 // Una lectura trabada no deja la pantalla consultando seguido para siempre.
 s.cp_resumen={pendientes:2};await pasar(340000);n=s.n.cp_resumen;await pasar(120000);expect(s.n.cp_resumen-n).toBeLessThanOrEqual(4);
 // Al volver a la ventana se actualiza en el momento.
 await pasar(10000);n=s.n.cp_resumen;await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await expect.poll(()=>s.n.cp_resumen).toBe(n+1);
 n=s.n.cp_resumen;await page.evaluate(()=>goTab('pedidos'));await pasar(60000);expect(s.n.cp_resumen).toBe(n);
 console.log('Comprobantes: 5 min en calma',calma,'1 min leyendo',leyendo);expect(errores).toEqual([]);await page.close();
});
test('Pretomas consulta cada 10 segundos en uso y cada 30 si nadie toca la pantalla',async({browser})=>{
 const {page,s,errores,pasar}=await pantalla(browser,'cargar');await pasar(1000);
 let n=s.n.pt_bandeja;expect(n).toBeGreaterThanOrEqual(1);
 for(let i=0;i<6;i++){await page.mouse.move(200+i*5,300);await pasar(10000)}
 const uso=s.n.pt_bandeja-n;expect(uso).toBeGreaterThanOrEqual(5);
 await pasar(130000);n=s.n.pt_bandeja;await pasar(300000);const quieta=s.n.pt_bandeja-n;
 expect(quieta).toBeGreaterThanOrEqual(9);expect(quieta).toBeLessThanOrEqual(11);
 // Una pretoma nueva aparece sola, y al volver a usar la pantalla no se espera.
 s.pt_bandeja=[{id:'a',nombre:'Cliente ficticio',hora:'12:10',vence:new Date('2026-11-22').getTime(),lineas:[{producto:'Mozzarella',cantidad:1,unidad:'unidad'}]}];
 await pasar(32000);await expect(page.locator('.ptr-card')).toHaveCount(1);
 n=s.n.pt_bandeja;await page.keyboard.press('Shift');await expect.poll(()=>s.n.pt_bandeja).toBe(n+1);
 n=s.n.pt_bandeja;await pasar(60000);expect(s.n.pt_bandeja-n).toBeGreaterThanOrEqual(5);
 console.log('Pretomas: 1 min en uso',uso,'5 min sin tocar',quieta);expect(errores).toEqual([]);await page.close();
});
test('Bitácora y Pagos consultan una vez por minuto, y en el momento al volver a la ventana',async({browser})=>{
 for(const [tab,lecturas] of [['bitacora',['bitacora_leer']],['pagos',['proveedores_pagos_leer','cp_pagos_detectados']]]){
  const {page,s,errores,pasar}=await pantalla(browser,tab,{'menu.bitacora':true,'menu.pagos':true});await pasar(3000);
  const total=()=>lecturas.reduce((v,k)=>v+(s.n[k]||0),0),n=total();expect(n).toBeGreaterThanOrEqual(lecturas.length);
  await pasar(300000);const calma=total()-n;expect(calma).toBeGreaterThanOrEqual(4*lecturas.length);expect(calma).toBeLessThanOrEqual(5*lecturas.length);
  const antes=total();await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));await expect.poll(total).toBe(antes+lecturas.length);
  await page.evaluate(()=>goTab('pedidos'));await pasar(2000);const fuera=total();await pasar(120000);expect(total()).toBe(fuera);
  console.log(tab+': 5 min',calma);expect(errores).toEqual([]);await page.close();
 }
});
