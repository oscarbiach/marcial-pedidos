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
