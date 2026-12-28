const {baseURL:testURL}=require('./entorno.cjs');
// Mapa: cuántas consultas hace al abrir, en calma, con avisos y sin ellos. Supabase simulado.
const {test,expect}=require('@playwright/test');
const mock=`window.__canales=[];window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const f=[];const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table,f}).then(a,b);return (...v)=>{f.push([k,...v]);return q}}});return q},
 rpc:(name,args)=>{const p=window.__db({name,args});p.abortSignal=()=>p;return p},
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,f.table,cb]);return c},subscribe(cb){queueMicrotask(()=>cb?.('SUBSCRIBED'));return c}};window.__canales.push(c);return c},
 removeChannel(c){window.__canales=window.__canales.filter(x=>x!==c)},storage:{from:()=>({})}})};`;
const HOY='2026-11-20',A='c-a',B='c-b',C='c-c';
const cliente=(id,nombre,k)=>({id,nombre,direccion:'Calle '+k,latitud:-31.64+k*.01,longitud:-60.70,ubicacion_pendiente:false,eliminado_en:null});
const pedido=(id,cliente_id,cliente,mas={})=>({id,cliente_id,cliente,estado:'Pendiente',direccion_id:null,turno:'manana',fecha_entrega:HOY,fecha_despacho:null,retiro:false,eliminado_en:null,...mas});
function filtrar(filas,f){
 return filas.filter(r=>f.every(([op,k,v,w])=>op==='eq'||op==='is'?r[k]===v:op==='in'?v.includes(r[k]):op==='not'?r[k]!==w:true));
}
async function abrir(browser,{completo=true,conectar=true,clientesEnVivo=true}={}){
 const s={clientes:[cliente(A,'Almacén',1),cliente(B,'Bar',2)],direcciones:[],pedidos:[pedido('p1',A,'Almacén')],vivo:[],cartera:[A,B],falla:false,n:{},demora:null};
 const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1360,height:800}}),errores=[];
 page.on('pageerror',e=>errores.push(e.message));
 await page.clock.install({time:new Date(HOY+'T15:00:00Z')});
 await page.exposeFunction('__db',async q=>{
  const clave=q.name==='reparto_gestion_paradas'?q.args.x.a:q.name||q.table;s.n[clave]=(s.n[clave]||0)+1;
  if(s.falla)return {error:{message:'corte'}};
  if(clave==='mapaVivo')return {data:s.vivo};
  if(clave==='marcial_mapa_cartera')return {data:s.clientes.filter(c=>s.cartera.includes(c.id))};
  if(clave==='clientes')return {data:structuredClone(filtrar(s.clientes,q.f))};
  if(clave==='cliente_direcciones')return {data:structuredClone(s.direcciones)};
  if(clave==='pedidos'){const data=structuredClone(filtrar(s.pedidos,q.f));if(s.demora)await s.demora;return {data}}
  return {data:[]};
 });
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);await expect(page.locator('#whoModal')).toHaveClass(/open/);
 // Se prueba el Mapa solo: las otras pantallas tienen sus propias mediciones.
 await page.evaluate(completo=>{
  state.who='Oscar';state.pin='ok';document.getElementById('whoModal').classList.remove('open');mostrarApp();
  window.PuestosMarcial={...window.PuestosMarcial,habilitado:()=>true,valor:k=>k==='mapa.ver_todos'||k==='mapa.vivo'?completo:true,accion:()=>true};
  document.querySelectorAll('.tab-panel,.tab-content').forEach(x=>x.classList.remove('active'));
  document.getElementById('tab-mapa').classList.add('active');
 },completo);
 s.n={};
 await page.evaluate(()=>RepartoMapa.abrir());
 const llamar=(prefijo,tabla,m)=>page.evaluate(([p,t,m])=>{for(const x of __canales)if(x.n.startsWith(p))for(const [k,f,cb] of x.l)if(t==='system'?k==='system':f===t)cb(m)},[prefijo,tabla,m]);
 const estado=(p,ok)=>llamar(p,'system',{extension:'postgres_changes',status:ok?'ok':'error'});
 const aviso=(tabla,m)=>llamar(tabla==='clientes'||tabla==='cliente_direcciones'?'mapa-clientes-':'mapa-vivo-',tabla,m);
 const pasar=async ms=>{for(let i=0;i<ms;i+=5000){await page.clock.runFor(Math.min(5000,ms-i));await page.waitForTimeout(10)}};
 const contar=()=>{const n={...s.n},total=['clientes','cliente_direcciones','pedidos','mapaVivo','marcial_mapa_cartera'].reduce((v,k)=>v+(n[k]||0),0);s.n={};return {total,...n}};
 const pin=n=>page.locator(`.leaflet-marker-icon[title="${n}"] .rm-pin`);
 await expect(pin('Almacén')).toHaveClass(/pendiente/);
 const apertura=contar();
 if(conectar){await estado('mapa-vivo-',true);await estado('mapa-clientes-',clientesEnVivo);await pasar(500)}
 const conexion=contar();
 return {page,s,errores,aviso,estado,pasar,contar,pin,apertura,conexion};
}

test('Mapa en calma: abre con cinco consultas y después hace dos por minuto',async({browser})=>{
 for(const clientesEnVivo of [true,false]){
  const t=await abrir(browser,{clientesEnVivo});
  expect(t.apertura.total).toBe(5);
  // Una lectura al quedar conectado, por lo que pudo cambiar mientras se conectaba.
  expect(t.conexion.total).toBe(clientesEnVivo?5:3);
  await t.pasar(600000);const n=t.contar();
  console.log('Mapa en calma, 10 minutos, avisos de clientes '+(clientesEnVivo?'sí':'no')+':',JSON.stringify(n));
  expect(n.total).toBeLessThanOrEqual(22);expect(n.mapaVivo).toBeGreaterThanOrEqual(9);expect(n.pedidos).toBeGreaterThanOrEqual(8);
  expect(t.errores).toEqual([]);await t.page.close();
 }
});

test('Mapa: un pedido que cambia se ve sin consultar la base',async({browser})=>{
 const t=await abrir(browser),{pin,aviso,pasar,contar,s}=t;
 const p1=s.pedidos[0],cambiar=async m=>{await aviso('pedidos',{errors:null,...m});await pasar(200)};
 await cambiar({eventType:'UPDATE',new:{...p1,estado:'Despachado',fecha_despacho:HOY},old:{id:'p1'}});await expect(pin('Almacén')).toHaveClass(/entregado/);
 await cambiar({eventType:'INSERT',new:pedido('p2',B,'Bar',{turno:'tarde'}),old:{}});await expect(pin('Bar')).toHaveClass(/pendiente/);
 // Cambiar de turno tampoco consulta.
 await t.page.locator('[data-rm="turno"]').selectOption('manana');await expect(pin('Bar')).toHaveClass(/libre/);
 await t.page.locator('[data-rm="turno"]').selectOption('todos');await expect(pin('Bar')).toHaveClass(/pendiente/);
 // Sale del mapa si pasa a otro día, a retiro, se elimina o se borra.
 for(const mas of [{fecha_entrega:'2026-11-21'},{retiro:true},{eliminado_en:HOY},{estado:'Cancelado'}]){
  await cambiar({eventType:'UPDATE',new:pedido('p2',B,'Bar',mas),old:{id:'p2'}});await expect(pin('Bar')).toHaveClass(/libre/);
  await cambiar({eventType:'UPDATE',new:pedido('p2',B,'Bar'),old:{id:'p2'}});await expect(pin('Bar')).toHaveClass(/pendiente/);
 }
 await cambiar({eventType:'DELETE',new:{},old:{id:'p2'}});await expect(pin('Bar')).toHaveClass(/libre/);
 // Despachado sin fecha de entrega: cuenta el día del despacho.
 await cambiar({eventType:'UPDATE',new:pedido('p2',B,'Bar',{fecha_entrega:null,estado:'Despachado',fecha_despacho:HOY}),old:{id:'p2'}});await expect(pin('Bar')).toHaveClass(/entregado/);
 expect(contar().total).toBe(0);
 // Un aviso incompleto no se inventa: se releen los pedidos, una vez por tanda.
 for(let i=0;i<5;i++)await aviso('pedidos',{eventType:'UPDATE',new:{id:'p1'},old:{id:'p1'}});
 await pasar(1000);const n=contar();expect(n.pedidos).toBe(2);expect(n.total).toBe(2);
 expect(t.errores).toEqual([]);await t.page.close();
});

test('Mapa: el aviso que llega durante una lectura no se pierde',async({browser})=>{
 const t=await abrir(browser);let soltar;t.s.demora=new Promise(r=>soltar=r);
 await t.page.locator('[data-rm="recargar"]').first().click();
 await expect.poll(()=>t.s.n.pedidos).toBe(2);
 await t.aviso('pedidos',{eventType:'UPDATE',new:{...t.s.pedidos[0],estado:'Despachado'},old:{id:'p1'}});await t.pasar(200);
 soltar();await t.page.waitForTimeout(100);await t.pasar(200);
 await expect(t.pin('Almacén')).toHaveClass(/entregado/);
 expect(t.errores).toEqual([]);await t.page.close();
});

test('Mapa: clientes y direcciones se actualizan solo cuando cambian',async({browser})=>{
 const t=await abrir(browser),{pin,aviso,pasar,contar,s}=t;
 await aviso('clientes',{eventType:'INSERT',new:cliente(C,'Club',3),old:{}});await pasar(200);await expect(pin('Club')).toHaveCount(1);
 await aviso('clientes',{eventType:'UPDATE',new:{...cliente(C,'Club',3),ubicacion_pendiente:true},old:{id:C}});await pasar(200);await expect(pin('Club')).toHaveCount(0);
 await aviso('cliente_direcciones',{eventType:'INSERT',new:{id:'d1',cliente_id:A,alias:'Depósito',direccion:'Otra',latitud:-31.6,longitud:-60.71},old:{}});await pasar(200);await expect(pin('Almacén · Depósito')).toHaveCount(1);
 await aviso('clientes',{eventType:'UPDATE',new:{...cliente(B,'Bar',2),eliminado_en:HOY},old:{id:B}});await pasar(200);await expect(pin('Bar')).toHaveCount(0);
 expect(contar().total).toBe(0);
 // Pedido de un cliente que el Mapa no conoce: se busca una sola vez.
 s.clientes.push(cliente('c-n','Nuevo',4));
 const nuevo=pedido('p9','c-n','Nuevo');
 await aviso('pedidos',{eventType:'INSERT',new:nuevo,old:{}});await pasar(3000);await expect(pin('Nuevo')).toHaveClass(/pendiente/);
 expect(contar()).toMatchObject({total:2,clientes:1});
 for(const id of ['x1','x2'])await aviso('pedidos',{eventType:'INSERT',new:pedido(id,'fantasma','Nadie'),old:{}});
 await pasar(3000);await aviso('pedidos',{eventType:'UPDATE',new:pedido('x1','fantasma','Nadie',{turno:'tarde'}),old:{id:'x1'}});await pasar(3000);
 expect(contar().clientes).toBe(1);
 expect(t.errores).toEqual([]);await t.page.close();
});

test('Mapa: con cartera limitada un aviso no muestra clientes ajenos',async({browser})=>{
 const t=await abrir(browser,{completo:false}),{pin,aviso,pasar,contar}=t;
 expect(t.apertura.total).toBe(4);
 t.s.clientes.push(cliente(C,'Ajeno',3));
 await aviso('clientes',{eventType:'INSERT',new:cliente(C,'Ajeno',3),old:{}});
 await aviso('pedidos',{eventType:'INSERT',new:pedido('p3',C,'Ajeno'),old:{}});await pasar(3000);
 await expect(pin('Ajeno')).toHaveCount(0);await expect(pin('Almacén')).toHaveCount(1);
 expect(contar()).toMatchObject({marcial_mapa_cartera:1,total:2});
 expect(t.errores).toEqual([]);await t.page.close();
});

test('Mapa sin avisos: revisa cada 30 segundos y se recupera solo',async({browser})=>{
 const t=await abrir(browser,{conectar:false}),{pin,pasar,contar,s}=t;
 s.pedidos[0].estado='Despachado';await pasar(35000);await expect(pin('Almacén')).toHaveClass(/entregado/);
 contar();await pasar(300000);const n=contar();console.log('Mapa sin avisos, 5 minutos:',JSON.stringify(n));
 expect(n.total).toBeLessThanOrEqual(32);expect(n.mapaVivo).toBeGreaterThanOrEqual(8);
 // Un corte conserva lo que se veía, avisa y se limpia al volver.
 s.falla=true;await pasar(40000);await expect(t.page.locator('.rm-aviso')).toContainText('No se pudieron cargar');await expect(pin('Almacén')).toHaveCount(1);
 s.falla=false;await pasar(40000);await expect(t.page.locator('.rm-aviso')).toBeEmpty();
 // Al volver los avisos lee una vez y baja el ritmo.
 contar();await t.estado('mapa-vivo-',true);await pasar(500);expect(contar().total).toBe(3);
 await pasar(240000);expect(contar().total).toBeLessThanOrEqual(10);
 // Cerrado no consulta ni deja conexiones propias.
 await t.page.evaluate(()=>RepartoMapa.cerrar());contar();await pasar(180000);expect(contar().total).toBe(0);
 expect(await t.page.evaluate(()=>__canales.filter(c=>c.n.startsWith('mapa-')).length)).toBe(0);
 expect(t.errores).toEqual([]);await t.page.close();
});

test('Mapa: el pin corregido queda aunque llegue una lectura anterior',async({browser})=>{
 const t=await abrir(browser);
 await t.page.evaluate(()=>{window.UbicacionCliente={elegir:async()=>({latitud:-31.6,longitud:-60.75,direccion:'Nueva 1'})}});
 await t.page.getByRole('textbox',{name:'Buscar ubicación de cliente'}).fill('Bar');
 await t.page.getByRole('button',{name:'Corregir pin'}).click();
 await expect.poll(()=>t.s.n.cliente_direccion_ubicar).toBe(1);
 await expect(t.page.locator('.rm-sin-lista')).toContainText('Nueva 1');
 await t.aviso('pedidos',{eventType:'INSERT',new:pedido('p2',B,'Bar'),old:{}});await t.pasar(200);
 await expect(t.page.locator('.rm-sin-lista')).toContainText('Nueva 1');
 // Si la base lo rechaza, vuelve al dato anterior.
 t.s.falla=true;await t.page.evaluate(()=>{window.UbicacionCliente={elegir:async()=>({latitud:-31.5,longitud:-60.7,direccion:'Mala 2'})}});
 await t.page.getByRole('button',{name:'Corregir pin'}).click();await expect(t.page.locator('.rm-sin-lista')).toContainText('Nueva 1');await expect(t.page.locator('.rm-sin-lista')).not.toContainText('Mala 2');
 expect(t.errores).toEqual([]);await t.page.close();
});
