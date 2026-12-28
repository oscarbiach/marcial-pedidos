const {baseURL:testURL}=require('./entorno.cjs');
// Feteo: quién lo ve, cuántas consultas hace y el aviso de faltantes en la campanita. Supabase simulado.
const {test,expect}=require('@playwright/test');
const mock=`window.__canales={};window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table}).then(a,b);return ()=>q}});return q},
 rpc:(name,args)=>window.__db({name,args}),
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,cb]);return c},subscribe(cb){c.estado=cb;queueMicrotask(()=>{cb?.('SUBSCRIBED');c.emitir('system',{extension:'postgres_changes',status:'ok'})});return c},
  emitir(t,m){for(const [k,f] of c.l)if(k===t)f(m)}};window.__canales[n]=c;return c},
 removeChannel(c){delete window.__canales[c.n]},storage:{from:()=>({})}})};`;
const ADMIN={'menu.feteo':true,'feteo.tiempos':true,'puestos.administrar':true,'menu.notas':true},SOPORTE={'menu.feteo':true,'menu.notas':true};
const ITEM='11111111-1111-4111-8111-111111111111',PED='22222222-2222-4222-8222-222222222222';
async function abrir(browser,{who='Oscar',permisos=ADMIN,viewport={width:1440,height:900}}={}){
 const s={n:{},enviado:[],corte:0,chips:null,faltantes:[],revFaltantes:1,revision:5,
  pedidos:[{id:'p1',cliente:'Cliente ficticio',fecha:'2026-11-20',quien:'Oscar',estado:'Pendiente',pedido_items:[{id:1,producto:'Panceta ficticia',cantidad:3,fetear:true,sin_cuero:true,orden:0}]}],
  jornada:[{id:PED,version:1,cliente:'Cliente ficticio',fecha:'2026-11-20',nota:null,items:[{id:ITEM,producto:'Jamón ficticio',kg:2,sinCuero:false}],autor:'Oscar',eliminado:false}],feteos:[]};
 const page=await browser.newPage({serviceWorkers:'block',viewport});
 const errores=[];page.on('pageerror',e=>errores.push(e.message));page.errores=errores;
 await page.clock.install({time:new Date('2026-11-20T15:00:00Z')});
 await page.exposeFunction('__db',async q=>{
  const k=q.name||q.table;s.n[k]=(s.n[k]||0)+1;
  if(k==='marcial_mi_puesto')return {data:permisos};if(k==='catalogo_aliases')return {data:{}};if(k==='stock_es_admin')return {data:false};
  if(k==='productos')return {data:[{nombre:'Jamón ficticio',unidad:'kg',activo:true,se_fetea:true},{nombre:'Panceta ficticia',unidad:'kg',activo:true,se_fetea:true}]};
  if(k==='clientes')return {data:[{nombre:'Cliente ficticio',direccion:'Calle 1'}]};if(k==='pedidos')return {data:structuredClone(s.pedidos)};
  if(k==='feteo_faltantes_leer')return {data:{faltantes:s.faltantes,revision:s.revFaltantes}};
  if(k==='feteo_jornada')return {data:q.args.p_revision===s.revision?{igual:true,revision:s.revision}:{dia:q.args.p_dia,revision:s.revision,tiempos:!!permisos['feteo.tiempos'],faltantes:[],paquetes:[],pedidos:s.jornada,feteos:s.feteos,chips:s.chips}};
  if(['feteo_pedido','feteo_guardar','feteo_chips_guardar'].includes(k)){
   const p=q.args.p;s.enviado.push([k,p]);if(s.corte){s.corte--;throw Error('corte');}s.revision++;
   if(k==='feteo_chips_guardar')return {data:{revision:s.revision,chips:s.chips={dia:p.dia,kg:p.kg,fotos:p.fotos,autor:who,version:(p.version||0)+1}}};
   if(k==='feteo_pedido')return {data:{revision:s.revision,pedido:{...p,version:1,autor:who,eliminado:false}}};
   return {data:{revision:s.revision,feteo:{...p,version:(p.version||0)+1,autor:who,cliente:'Cliente ficticio',pedido_producto:'Jamón ficticio',pedido_kg:2,dia:'2026-11-20',anulado:false}}};
  }
  return {data:[]};
 });
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);
 await expect(page.locator('#whoModal')).toHaveClass(/open/); // la app terminó de arrancar
 await page.evaluate(async w=>{state.who=w;state.pin='ok';document.getElementById('whoModal').classList.remove('open');
  const d=await sbGetAppData();state={...state,...d};ultimoRefresh=Date.now();mostrarApp();},who);
 await expect.poll(()=>page.evaluate(()=>window.PuestosMarcial.visibleTab('notas'))).toBe(true);
 await page.waitForTimeout(150);
 return {page,s,pulso:(canal,x)=>page.evaluate(([c,x])=>window.__canales[c]?.emitir('postgres_changes',{new:{id:1,...x}}),[canal,x]),
  feteo:async()=>{await page.evaluate(()=>goTab('feteo'));await expect(page.locator('#tab-feteo .ft-total')).toBeVisible();}};
}
const minutos=async(page,n)=>{for(let i=0;i<n;i++)await page.clock.runFor(60000);await page.waitForTimeout(100);};
test('abrir Feteo es una consulta, y otra solo cuando alguien guarda',async({browser})=>{
 const {page,s,pulso,feteo}=await abrir(browser);
 expect(s.n.feteo_jornada).toBeUndefined();await feteo();await expect(page.locator('.ft-tabla')).toContainText('Cliente ficticio');
 expect(s.n.feteo_jornada).toBe(1);await minutos(page,10);expect(s.n.feteo_jornada).toBe(1);
 s.revision=6;s.jornada.push({...s.jornada[0],id:ITEM,cliente:'Llegó en vivo'});await pulso('feteo-vivo',{revision:6,faltantes:1});await page.clock.runFor(1500);
 await expect(page.locator('.ft-tabla')).toContainText('Llegó en vivo');expect(s.n.feteo_jornada).toBe(2);
 await pulso('feteo-vivo',{revision:6,faltantes:1});await page.clock.runFor(1500);expect(s.n.feteo_jornada).toBe(2);
 // Si se cortó la conexión, al volver se fija una vez. En otra pantalla no escucha.
 await page.evaluate(()=>{const c=__canales['feteo-vivo'];c.estado('CHANNEL_ERROR');c.estado('SUBSCRIBED')});await expect.poll(()=>s.n.feteo_jornada).toBe(3);
 await page.evaluate(()=>goTab('pedidos'));expect(await page.evaluate(()=>!!__canales['feteo-vivo'])).toBe(false);await minutos(page,3);expect(s.n.feteo_jornada).toBe(3);
 expect(page.errores).toEqual([]);await page.close();
});
// El segundo caso es la app publicada sin la base de Feteo: ni a un administrador le aparece.
for(const [caso,who,permisos] of [['sin permiso','Thiago',{'menu.feteo':false,'menu.notas':true}],['sin la base de Feteo','Oscar',{'puestos.administrar':true,'menu.notas':true}]])test(caso+' no aparece, no se abre y no consulta',async({browser})=>{
 const {page,s}=await abrir(browser,{who,permisos});
 expect(await page.evaluate(()=>[...document.querySelectorAll('[data-tab="feteo"]')].some(b=>b.offsetParent))).toBe(false);
 await page.evaluate(()=>goTab('feteo'));expect(await page.evaluate(()=>activeTab)).toBe('pedidos');
 await minutos(page,3);expect(Object.keys(s.n).filter(k=>k.startsWith('feteo'))).toEqual([]);expect(page.errores).toEqual([]);await page.close();
});
test('la campanita avisa lo que falta con una consulta por cambio',async({browser})=>{
 const {page,s,pulso}=await abrir(browser);const campana=page.locator('#notas-bell');
 await expect.poll(()=>s.n.feteo_faltantes_leer).toBe(1);await expect(campana).not.toHaveAttribute('title',/Feteo/);
 // Pesos y pedidos no consultan; el reloj tampoco.
 for(let i=6;i<12;i++)await pulso('feteo-faltantes',{revision:i,faltantes:1});await minutos(page,10);expect(s.n.feteo_faltantes_leer).toBe(1);
 s.faltantes=[{clave:'guantes',autor:'Juan Marcos'},{clave:'film',autor:'Juan Marcos'}];s.revFaltantes=2;await pulso('feteo-faltantes',{revision:12,faltantes:2});
 await expect(campana).toHaveAttribute('title',/Feteo: falta guantes y film/);await expect(campana.locator('b')).toHaveText('1');await expect(page.locator('.toast')).toContainText('Feteo: falta guantes y film');expect(s.n.feteo_faltantes_leer).toBe(2);
 await campana.click();const fila=page.locator('#notas-popover [data-g="ver-feteo"]');await expect(fila).toContainText('Lo marcó Juan Marcos.');expect(s.n.feteo_faltantes_leer).toBe(2);
 await fila.click();expect(await page.evaluate(()=>activeTab)).toBe('feteo');
 // Con la app tapada espera, y al volver lee una sola vez.
 await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__tapada});window.__tapada=true;goTab('pedidos')});
 s.faltantes=[];await pulso('feteo-faltantes',{revision:13,faltantes:3});await pulso('feteo-faltantes',{revision:14,faltantes:4});s.revFaltantes=4;await page.waitForTimeout(100);expect(s.n.feteo_faltantes_leer).toBe(2);
 await page.evaluate(()=>{window.__tapada=false;document.dispatchEvent(new Event('visibilitychange'))});await expect(campana).not.toHaveAttribute('title',/Feteo/);expect(s.n.feteo_faltantes_leer).toBe(3);
 expect(page.errores).toEqual([]);await page.close();
});
test('Soporte usa Feteo pero la campanita no le avisa faltantes',async({browser})=>{
 const {page,s,feteo}=await abrir(browser,{who:'Juan Marcos',permisos:SOPORTE,viewport:{width:390,height:844}});
 await feteo();expect(s.n.feteo_faltantes_leer).toBeUndefined();expect(await page.evaluate(()=>!!__canales['feteo-faltantes'])).toBe(false);
 await expect(page.locator('#tab-feteo [data-t="tdiv"]')).toBeHidden();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);await page.close();
});
test('un pedido sin respuesta se reintenta con el mismo número y no se duplica',async({browser})=>{
 const {page,s,feteo}=await abrir(browser);await feteo();
 await page.locator('#tab-feteo .ft-nuevo').click();const hoja=page.locator('.ft-hoja');
 await expect(hoja.locator('.ft-panceta')).toContainText('Panceta feteada en Pedidos');await expect(hoja.locator('.ft-panceta li')).toContainText(['Cliente ficticio']);await expect(hoja.locator('.ft-panceta')).toContainText('Sin cuero');
 await hoja.locator('[name=cliente]').fill('Cliente ficticio');await hoja.locator('[name=cliente]').press('Enter');
 await hoja.locator('[name=producto]').fill('jam');await hoja.locator('.ft-sumar .op-opciones button').click();
 await hoja.locator('.ft-ok-btn').click();await expect(hoja.locator('.ft-error')).toContainText('Faltan los kilos');expect(s.enviado).toEqual([]);
 await hoja.locator('[data-kg]').fill('1,5');s.corte=1;await hoja.locator('.ft-ok-btn').click();await expect(hoja.locator('.ft-error')).toContainText('no se va a duplicar');
 await hoja.locator('.ft-ok-btn').click();await page.clock.runFor(1000);await expect(hoja).toHaveCount(0);
 expect(s.enviado.length).toBe(2);expect(s.enviado[0]).toEqual(s.enviado[1]);expect(s.enviado[1][1].items[0]).toMatchObject({producto:'Jamón ficticio',kg:1.5,sinCuero:false});
 expect(page.errores).toEqual([]);await page.close();
});
test('pesar: primero el peso antes y al terminar el peso después',async({browser})=>{
 const {page,s,feteo}=await abrir(browser);await feteo();
 await page.locator('.ft-tabla tr[data-abre]').click();const v=page.locator('.ft-ventana');
 await v.locator('[name=antes]').fill('2,2');await v.locator('.ft-ok-btn').click();await expect.poll(()=>s.enviado.length).toBe(1);
 expect(s.enviado[0][1]).toMatchObject({antes:2.2,item_id:ITEM,pedido_id:PED,producto:'Jamón ficticio'});expect(s.enviado[0][1].despues??null).toBe(null);await page.clock.runFor(2000);
 if(!await v.count())await page.locator('.ft-tabla tr[data-abre]').first().click();
 await v.locator('[name=despues]').fill('3');await v.locator('.ft-ok-btn').click();await expect(v.locator('.ft-error')).not.toBeEmpty();expect(s.enviado.length).toBe(1);
 await v.locator('[name=despues]').fill('2');await v.locator('.ft-ok-btn').click();await expect.poll(()=>s.enviado.length).toBe(2);
 expect(s.enviado[1][1]).toMatchObject({id:s.enviado[0][1].id,despues:2,version:1});await page.clock.runFor(2000);await expect(page.locator('.ft-tabla')).toContainText('Listo');
 expect(page.errores).toEqual([]);await page.close();
});
const peso=(id,antes,despues,x={})=>({id,version:1,producto:'Panceta ficticia',antes,despues,fotos:[],autor:'Oscar',dia:'2026-11-20',completo:true,anulado:false,...x});
test('los chips salen de la merma de todos los pedidos y se cargan una sola vez',async({browser})=>{
 for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
  const {page,s,pulso,feteo}=await abrir(browser,{viewport});
  s.feteos=[peso('a1',10,9),peso('a2',20,18.5,{cliente:'Otro cliente'}),peso('a3',5,null)];await feteo();
  const barra=page.locator('#tab-feteo .ft-chips');await page.clock.runFor(1500);
  await expect(page.locator('#tab-feteo [data-t=antes]')).toHaveText('30 kg');await expect(page.locator('#tab-feteo [data-t=kg]')).toHaveText('27,5 kg');await expect(barra).toContainText('2,5 kg');await expect(barra).toContainText('Cargar chips');
  await barra.click();const h=page.locator('.ft-hoja');await expect(h.locator('.ft-suma')).toHaveText(/30 kg.*27,5 kg.*2,5 kg/);await expect(h).toContainText('Hay 1 feteo sin terminar');
  // Con la ventana abierta, lo que termina otro compañero entra en la merma y no borra lo escrito.
  await h.locator('[name=kg]').fill('1,5');s.feteos[2]=peso('a3',5,4.5);s.revision++;await pulso('feteo-vivo',{revision:s.revision,faltantes:1});await page.clock.runFor(1500);
  await expect(h.locator('.ft-suma')).toHaveText(/35 kg.*32 kg.*3 kg/);await expect(h.locator('[name=kg]')).toHaveValue('1,5');await expect(h.locator('.ft-abiertos')).toBeHidden();await expect(h).toContainText('Se perdió 1,5 kg · los chips son el 50 % de la merma');
  // Más chips que merma: frena una vez.
  await h.locator('[name=kg]').fill('15');await h.locator('.ft-ok-btn').click();await expect(h.locator('.ft-error')).toContainText('más chips que merma');expect(s.enviado).toEqual([]);
  // Sin respuesta: se reintenta igual.
  await h.locator('[name=kg]').fill('1,5');s.corte=1;await h.locator('.ft-ok-btn').click();await expect(h.locator('.ft-error')).toContainText('no se va a duplicar');
  await h.locator('.ft-ok-btn').click();await page.clock.runFor(1500);await expect(h).toHaveCount(0);expect(s.enviado.length).toBe(2);expect(s.enviado[0]).toEqual(s.enviado[1]);expect(s.enviado[1][1]).toMatchObject({dia:'2026-11-20',kg:1.5,fotos:[]});
  await expect(barra).toContainText('Chips de panceta ahumada1,5 kgSe perdió 1,5 kg');
  // Corregir manda la versión.
  await barra.click();await expect(h.locator('[name=kg]')).toHaveValue('1,5');await h.locator('[name=kg]').fill('2');await h.locator('.ft-ok-btn').click();await page.clock.runFor(1500);expect(s.enviado[2][1]).toMatchObject({kg:2,version:1});await expect(barra).toContainText('Se perdió 1 kg');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(page.errores).toEqual([]);await page.close();
 }
});
test('un envío de chips guardado sin respuesta se cierra solo, y la base vieja no rompe la pantalla',async({browser})=>{
 const {page,s,feteo}=await abrir(browser);s.feteos=[peso('a1',10,9)];s.chips=undefined;await feteo();
 const barra=page.locator('#tab-feteo .ft-chips'),h=page.locator('.ft-hoja');await barra.click();await h.locator('[name=kg]').fill('0,4');
 s.corte=1;s.chips={dia:'2026-11-20',kg:.4,fotos:[],autor:'Oscar',version:1};s.revision++;await h.locator('.ft-ok-btn').click();await page.clock.runFor(1500);
 await expect(h).toHaveCount(0);await expect(barra).toContainText('0,4 kg');await expect(page.locator('#tab-feteo .op-aviso')).toHaveCount(0);expect(s.enviado.length).toBe(1);
 expect(page.errores).toEqual([]);await page.close();
});
