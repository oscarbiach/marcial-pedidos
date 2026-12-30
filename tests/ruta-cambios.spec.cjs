const {baseURL:testURL}=require('./entorno.cjs');
// Oficina cambia un pedido que ya está en una ruta. Supabase simulado: nunca se envía nada a servicios reales.
const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const SHOTS=process.env.RUTA_SHOTS||'';
const shot=async(page,name)=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});await page.waitForTimeout(700);await page.screenshot({path:SHOTS+'/'+name+'.png',animations:'disabled'})};
const mock=`window.__canales=[];window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:window.__sesion||null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const q=new Proxy({},{get(_,k){if(k==='then')return (a,b)=>window.__db({table}).then(a,b);return ()=>q}});return q},
 rpc:(name,args)=>{const p=window.__db({name,args});p.abortSignal=()=>p;return p},
 channel(n){const c={n,l:[],on(t,f,cb){c.l.push([t,f.table,cb]);return c},subscribe(cb){queueMicrotask(()=>cb?.('SUBSCRIBED'));return c}};window.__canales.push(c);return c},
 removeChannel(c){window.__canales=window.__canales.filter(x=>x!==c)},storage:{from:()=>({upload:async()=>({error:null})})}})};`;
const V='10000000-0000-4000-8000-000000000001',CLIENTES=['Almacén Ficticio','Despensa Ejemplo','Kiosco Inventado'];
// Las mismas reglas que la base. «retiroSale» es el cambio nuevo: sin él, el pedido queda en la ruta.
function base({estado='Preparando',listo=estado!=='Preparando',retiroSale=true,ordenan=true}={}){
 const s={envios:[],rechazos:[],lecturas:0,retiros:[],
  viaje:{id:V,version:7,estado,nombre:'Ruta 1',fecha:'2026-11-20',creado:'2026-11-20T11:20:00Z',salida:listo&&estado!=='Preparando'?'2026-11-20T12:00:00Z':null,finalizado_en:null,retorno_en:null,cierre:null,a_retiro:[]},
  paradas:CLIENTES.map((cliente,j)=>{const items=[1,2].map(n=>({id:'a'+j+n,cantidad:n,producto:'Producto '+(j*2+n),medida:'unidad'})),todo=Object.fromEntries(items.map(t=>[t.id,true]));
   return {pos:j+1,pedido:'p'+j,cliente,direccion:'Calle Inventada '+(100+j),geo:null,instruccion:'Cobrar',llegada:null,entrega_en:null,resultado:null,pago:null,novedad:null,confirmado:false,vuelta_ok:false,
    vigente:listo,remito:listo,etapa:listo?'listo':'preparando',items,tareas:items.map(t=>({...t,zona:'Secos',hecho:listo,imagenes:[]})),controles:listo?todo:{},cargas:estado==='Preparando'?{}:todo,bajas:{}}})};
 const error=message=>{s.rechazos.push(message);return {error:{code:'P0001',message},status:400}};
 const en=k=>s.paradas.find(p=>p.pedido===k),ordenar=()=>{s.paradas.sort((a,b)=>!a.resultado-!b.resultado||a.pos-b.pos).forEach((p,j)=>p.pos=j+1)};
 // Lo que hace oficina al guardar «Retira por el local».
 s.aRetiro=k=>{
  const p=en(k),w=s.viaje;s.retiros.push(k);if(!retiroSale)return;
  if(w.estado==='Preparando'){s.paradas=s.paradas.filter(q=>q!==p);w.a_retiro.push({id:'e-'+k,k,cliente:p.cliente,cargado:Object.keys(p.cargas).length>0});w.version++}
  else if(!p.resultado&&!p.llegada)Object.assign(p,{resultado:'No entregado',pago:'Revisar',novedad:'Pasó a retiro',entrega_en:'2026-11-20T14:00:00Z'});
  ordenar();if(w.estado!=='Preparando'&&!s.paradas.some(q=>!q.resultado))w.estado='Regreso'
 };
 s.ordenar=ids=>{for(const q of s.paradas)q.pos=ids.indexOf(q.pedido)+1;s.paradas.sort((a,b)=>a.pos-b.pos)};
 s.pedir=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.separar':true,'reparto.foto':true,'reparto.listo':true,'reparto.control':true,'reparto.cargar':true,'reparto.ruta':true,'reparto.mi_ruta':true,'reparto.llegar':true,'reparto.entregar':true,'reparto.cobrar':true,_permisos_v4:true,_panel_v2:true,...s.permisos}};
  if(q.name==='catalogo_aliases')return {data:{}};if(q.name==='stock_es_admin')return {data:false};
  if(q.name!=='marcial_viajes')return {data:[]};
  const x=q.args.x,w=s.viaje,leer=()=>structuredClone({...w,separados:[],paradas:s.paradas});
  if(x.a==='estados')return {data:{}};
  if(x.a==='lista')return {data:{plan:!!s.permisos?.['mapa.guardar'],oficina:!!s.permisos?.['pedido.remito'],...(ordenan?{orden_calle:!!s.permisos?.['mapa.guardar']}:{}),hoy:'2026-11-20',dias:{},libres:[],viajes:[{...w,total:s.paradas.length,terminadas:0,avisos:0}]}};
  if(x.a==='detalle'){s.lecturas++;return {data:leer()}}
  if(x.version!==w.version)return error('El viaje cambió. Actualizá antes de continuar.');
  const p=en(x.k);
  if(x.k&&!p)return error('Pedido fuera de esta ruta');
  const t=p?.tareas.find(t=>t.id===x.i);
  if(['pesada','separar'].includes(x.a)){
   if(s.retiros.includes(x.k))return error('El pedido cambió');
   if(x.a==='pesada')t.imagenes.push(x.archivo);else{t.hecho=true;if(p.tareas.every(t=>t.hecho))p.etapa='listo'}
  }else if(x.a==='cargaParcial')p.cargas={_parcial:x.marcas};
  else if(x.a==='cargaPedido')p.cargas=Object.fromEntries(p.items.map(t=>[t.id,true]));
  else if(x.a==='salir'){w.estado='En la calle';w.salida='2026-11-20T12:00:00Z'}
  else if(x.a==='llegue'){if(p.resultado||s.paradas.some(q=>q.pos<p.pos&&!q.resultado))return error('Revisá la próxima parada');p.llegada='2026-11-20T14:10:00Z'}
  else if(x.a==='bajaPedido')p.bajas=x.bajas;
  else if(x.a==='ordenarCalle'){
   if(!(ordenan&&s.permisos?.['mapa.guardar'])&&s.permisos?.['reparto.mi_ruta']===false)return error('Tu puesto no permite esta acción');
   if(s.paradas.some(q=>(q.resultado||q.llegada)&&x.ids[q.pos-1]!==q.pedido))return error('Las entregas realizadas o iniciadas no se pueden mover');
   s.ordenar(x.ids)
  }
  else return error('Acción fuera de etapa');
  s.envios.push([x.a,x.k,x.version]);w.version++;
  return {data:{v:V,...(x.detalle==='si'?{detalle:leer()}:{})}}
 };
 return s
}
const EQUIPOS={ipad:{viewport:{width:1024,height:768},userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true},iphone:{viewport:{width:390,height:664},userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true},pc:{viewport:{width:1440,height:900}}};
async function abrir(browser,s,equipo,antes){
 const page=await browser.newPage({serviceWorkers:'block',...EQUIPOS[equipo],deviceScaleFactor:SHOTS?2:1});
 page.errores=[];page.on('pageerror',e=>page.errores.push(e.message));
 await page.clock.install({time:new Date('2026-11-20T14:00:00Z')});
 await page.exposeFunction('__db',async q=>s.pedir(q));
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mock,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 14:00:00 GMT'},body:''}));
 page.entrar=async()=>{
  await page.goto(testURL);await expect(page.locator('#whoModal')).toHaveClass(/open/);
  await antes?.(page);
  await page.evaluate(async()=>{window.__sesion={user:{id:'00000000-0000-4000-8000-000000000001'}};state.who='Oscar';state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');mostrarApp();await PuestosMarcial.actualizar();RepartoVivo.acceso();goTab('reparto')});
  await page.avisar();await page.pasar(2500)
 };
 page.avisar=()=>page.evaluate(()=>{for(const x of __canales)if(x.n.startsWith('reparto-vivo-'))for(const [k,f,cb] of x.l){if(k==='system')cb({extension:'postgres_changes',status:'ok'});if(f==='reparto_pulso')cb({})}});
 page.pasar=async ms=>{for(let i=0;i<ms;i+=500){await page.clock.runFor(Math.min(500,ms-i));await page.waitForTimeout(12)}};
 await page.entrar();return page
}
const fuera=p=>p.locator('#vj-fuera'),cola=p=>p.locator('#vj-cola'),main=p=>p.locator('#vj-main');
async function sinFreno(p){
 await expect(cola(p)).toHaveText('Sin pendientes');await expect(p.locator('#vj-panel')).toHaveCount(0);
 expect(await p.locator('#vj').innerText()).not.toMatch(/conflicto|Revisar el pedido|reiniciá/i);expect(p.errores).toEqual([])
}
const foto=async p=>{
 const inicio=main(p).locator('[data-a2=iniciarPedido]');if(await inicio.count())await inicio.first().click();
 await main(p).locator('input[data-f=pesada]').first().setInputFiles({name:'foto.png',mimeType:'image/png',buffer:await p.locator('#vj-titulo').screenshot()})
};
const ver=async p=>{await p.avisar();await p.pasar(3500)};

// 30/12: oficina pasó un pedido a retiro, quedó en la ruta y cada foto terminaba en «Revisar el pedido de…».
for(const retiroSale of [false,true])test('Armando un pedido que pasa a retiro · '+(retiroSale?'sale solo de la ruta':'con la base anterior'),async({browser})=>{
 const s=base({retiroSale}),p=await abrir(browser,s,'ipad');
 try{
  await expect(main(p)).toContainText(CLIENTES[0]);
  await main(p).locator('[data-a2=iniciarPedido]').click();
  s.aRetiro('p0');await foto(p);await p.pasar(4000);
  await sinFreno(p);expect(s.envios).toEqual([]);
  await expect(fuera(p)).toContainText(CLIENTES[0]);
  if(retiroSale){
   await expect(fuera(p)).toHaveText(CLIENTES[0]+' pasó a retiro y salió de esta ruta. Seguí con los demás.Entendido');
   await expect(main(p)).not.toContainText(CLIENTES[0]);await expect(main(p)).toContainText(CLIENTES[1]);await shot(p,'ipad-armando');
   await foto(p);await p.pasar(2500);expect(s.envios.map(e=>e.slice(0,2))).toEqual([['pesada','p1']]);await sinFreno(p);
   await fuera(p).getByText('Entendido').click();await expect(fuera(p)).toBeHidden();
   await p.entrar();await expect(main(p)).toContainText(CLIENTES[1]);await expect(fuera(p)).toBeHidden()
  }else{
   await expect(fuera(p)).toContainText('ya no va en esta ruta: oficina cambió el pedido');
   await fuera(p).getByText('Entendido').click();await expect(fuera(p)).toBeHidden()
  }
 }finally{await p.close()}
});

test('Sin señal: se guardan las marcas de los demás y se sueltan solo las del que pasó a retiro',async({browser})=>{
 const s=base({listo:true}),p=await abrir(browser,s,'ipad');
 try{
  const filas=main(p).locator('.bulto'),sigue=p.locator('[data-a2=continuar]');
  await expect(main(p)).toContainText(CLIENTES[2]);await p.context().setOffline(true);
  for(let k=0;k<2;k++){for(const f of await filas.all())await f.click();await sigue.click();await p.pasar(400)}
  await expect(cola(p)).toContainText('Sin conexión');s.aRetiro('p1');
  await p.context().setOffline(false);await p.pasar(5000);
  await sinFreno(p);expect(s.paradas.map(q=>[q.pedido,q.pos,Object.keys(q.cargas).length])).toEqual([['p0',1,0],['p2',2,2]]);
  await expect(fuera(p)).toContainText(CLIENTES[1]+' pasó a retiro');await expect(main(p)).toContainText(CLIENTES[0])
 }finally{await p.close()}
});

test('Ya cargado: avisa que hay que bajarlo y la ruta puede salir',async({browser})=>{
 const s=base({listo:true});for(const q of s.paradas)q.cargas=Object.fromEntries(q.items.map(t=>[t.id,true]));
 const p=await abrir(browser,s,'ipad');
 try{
  s.aRetiro('p1');await ver(p);
  await expect(fuera(p)).toHaveText(CLIENTES[1]+' pasó a retiro. Bajá sus productos de la camioneta.Ya los bajé');await shot(p,'ipad-cargado');
  await p.locator('[data-a2=salir]').click();await p.pasar(1500);
  const si=p.locator('#vj-panel [data-a2]').filter({hasText:/salir|iniciar|confirm/i});if(await si.count()){await si.first().click();await p.pasar(1500)}
  expect(s.viaje.estado).toBe('En la calle');expect(s.paradas.map(q=>q.pedido)).toEqual(['p0','p2']);await sinFreno(p)
 }finally{await p.close()}
});

test('En la calle: se saltea la parada, no se corta lo que está haciendo y sabe qué traer',async({browser})=>{
 const s=base({estado:'En la calle'}),p=await abrir(browser,s,'iphone');
 try{
  await expect(main(p)).toContainText(CLIENTES[0]);
  // Oficina lo cambia justo antes de que el repartidor toque: su paso entra igual.
  s.aRetiro('p1');await main(p).locator('[data-a2=llegue]').click();await p.pasar(3000);
  expect(s.rechazos).toEqual([]);expect(s.envios).toEqual([['llegue','p0',7]]);
  await expect(fuera(p)).toHaveText(CLIENTES[1]+' pasó a retiro: no vayas. Traé sus productos al depósito.Entendido');await shot(p,'celular-calle');
  await p.locator('[data-a2=miRuta]').first().click();await expect(p.locator('#vj-panel .itinerario li').first()).toContainText(CLIENTES[1]);await expect(p.locator('#vj-panel .itinerario li').first()).toContainText('Pasó a retiro');
  await p.locator('#vj-panel [data-a2=cerrar],#vj-panel .cerrar,#vj-panel button[aria-label=Cerrar]').first().click();
  s.paradas.find(q=>q.pedido==='p0').resultado='Entregado';await ver(p);await expect(main(p)).toContainText(CLIENTES[2]);
  // Era la que seguía y es la última que queda: pasa derecho a la vuelta y el aviso no se pierde.
  await fuera(p).getByText('Entendido').click();await expect(fuera(p)).toBeHidden();
  s.aRetiro('p2');await ver(p);expect(s.viaje.estado).toBe('Regreso');await expect(fuera(p)).toContainText(CLIENTES[2]+' pasó a retiro: no vayas.');
  await sinFreno(p)
 }finally{await p.close()}
});

test('En la PC también se ve, y un aviso trabado con la versión anterior se va solo',async({browser})=>{
 const s=base({estado:'En la calle'});s.permisos={'mapa.guardar':true,'reparto.enviar':true,'pedido.remito':true};
 let p=await abrir(browser,s,'pc');
 try{s.aRetiro('p2');await p.evaluate(()=>ViajesMarcial.pedido('p0'));await p.pasar(3000);
  await expect(fuera(p)).toContainText(CLIENTES[2]+' pasó a retiro. Sus productos vuelven al depósito con el reparto.');expect(p.errores).toEqual([])
 }finally{await p.close()}
 const t=base();
 p=await abrir(browser,t,'ipad',page=>page.evaluate(()=>new Promise((ok,mal)=>{
  const req=indexedDB.open('marcial-preparacion-v1',1);
  req.onupgradeneeded=()=>{req.result.createObjectStore('colas');req.result.createObjectStore('fotos')};req.onerror=mal;
  req.onsuccess=()=>{const cuenta=JSON.stringify(['00000000-0000-4000-8000-000000000001','Oscar']),tx=req.result.transaction('colas','readwrite');
   tx.objectStore('colas').put([{id:'vieja',v:'10000000-0000-4000-8000-000000000001',base:{cliente:'Pedido Viejo'},x:{a:'pesada',k:'p9',i:'z',archivo:'z.jpg'},conflicto:'El pedido cambió'}],cuenta);
   tx.oncomplete=()=>{req.result.close();ok()}}
 })));
 try{await sinFreno(p);await expect(fuera(p)).toContainText('Pedido Viejo ya no va en esta ruta')}finally{await p.close()}
});

// 30/12: con la ruta en la calle solo el repartidor podía cambiar el orden. Dos administradores no tienen «Abrir la ruta asignada».
const OFICINA={'mapa.guardar':true,'reparto.enviar':true,'pedido.remito':true,'reparto.mi_ruta':false};
const orden=s=>s.paradas.map(q=>q.pedido).join(),avisoTexto=p=>p.locator('#vj-aviso');
async function editor(p,movil){
 if(movil)await p.locator('[data-a2=miRuta]').first().click();
 else{await p.evaluate(()=>ViajesMarcial.pedido('p0'));await p.pasar(1500);await p.locator('[data-a2=etapaPC][data-k=recorrido]').click();await p.pasar(500)}
 await p.locator('[data-a2=editarOrdenCalle]').click()
}
const subir=async(p,k,veces=1)=>{for(let i=0;i<veces;i++){await p.locator('#vj-orden-calle [data-orden='+k+']').focus();await p.keyboard.press('ArrowUp')}};
const guardar=async p=>{await p.locator('[data-a2=guardarOrdenCalle]').click();await p.pasar(2500)};

for(const equipo of ['pc','iphone'])test('Un administrador cambia el orden con la ruta en la calle · '+equipo,async({browser})=>{
 const s=base({estado:'En la calle'});s.permisos=OFICINA;const p=await abrir(browser,s,equipo),preguntas=[];
 p.on('dialog',d=>{preguntas.push(d.message());d.accept()});
 try{
  await editor(p,equipo==='iphone');await subir(p,'p2',2);await shot(p,equipo+'-ordenar');await guardar(p);
  expect(orden(s)).toBe('p2,p0,p1');expect(s.rechazos).toEqual([]);expect(preguntas).toHaveLength(1);
  if(equipo==='pc')expect(preguntas[0]).toContain('puede estar yendo a '+CLIENTES[0]+'. Con este cambio sigue '+CLIENTES[2]);
  await expect(fuera(p)).toBeHidden();expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Con la base anterior el botón no aparece a quien no puede usarlo',async({browser})=>{
 const s=base({estado:'En la calle',ordenan:false});s.permisos=OFICINA;const p=await abrir(browser,s,'pc');
 try{await p.evaluate(()=>ViajesMarcial.pedido('p0'));await p.pasar(1500);await p.locator('[data-a2=etapaPC][data-k=recorrido]').click();await p.pasar(500);
  await expect(main(p)).toContainText('Orden de entrega');await expect(p.locator('[data-a2=editarOrdenCalle]')).toHaveCount(0)
 }finally{await p.close()}
});

test('Dos personas a la vez: no se pisan, y si solo avanzó el repartidor se guarda igual',async({browser})=>{
 const s=base({estado:'En la calle'});s.permisos=OFICINA;const p=await abrir(browser,s,'pc');p.on('dialog',d=>d.accept());
 try{
  // El repartidor llega a la primera mientras oficina mueve las otras dos.
  await editor(p);await subir(p,'p2');s.paradas[0].llegada='2026-11-20T14:05:00Z';s.viaje.version++;await guardar(p);
  expect(orden(s)).toBe('p0,p2,p1');await expect(avisoTexto(p)).toBeHidden();
  // Otra persona guardó un orden distinto en el medio.
  s.paradas[0].llegada=null;s.viaje.version++;await ver(p);
  await p.locator('[data-a2=editarOrdenCalle]').click();await subir(p,'p1',2);s.ordenar(['p2','p0','p1']);s.viaje.version++;await guardar(p);
  expect(orden(s)).toBe('p2,p0,p1');await expect(avisoTexto(p)).toContainText('Otra persona cambió el orden recién');
  // El repartidor llegó justo a la parada que se quería mover.
  await p.locator('[data-a2=editarOrdenCalle]').click();await subir(p,'p1',2);s.paradas[0].llegada='2026-11-20T14:06:00Z';s.viaje.version++;await guardar(p);
  expect(orden(s)).toBe('p2,p0,p1');await expect(avisoTexto(p)).toContainText('El repartidor avanzó');expect(p.errores).toEqual([])
 }finally{await p.close()}
});

test('Al repartidor le llega el orden nuevo y puede seguir donde está',async({browser})=>{
 const s=base({estado:'En la calle'}),p=await abrir(browser,s,'iphone');
 const cambia=ids=>{s.ordenar(ids);s.viaje.version++};
 try{
  await expect(main(p)).toContainText(CLIENTES[0]);
  cambia(['p2','p0','p1']);await ver(p);
  await expect(fuera(p)).toContainText('Cambiaron el orden de entrega. Ahora sigue '+CLIENTES[2]+'.');await expect(main(p)).toContainText(CLIENTES[2]);await shot(p,'celular-orden');
  // Se cerró la app sin leerlo: el aviso sigue.
  await p.entrar();await expect(fuera(p)).toContainText('Ahora sigue '+CLIENTES[2]);
  // Ya estaba en la puerta de la anterior.
  await fuera(p).getByText('Ya estoy en '+CLIENTES[0]).click();await p.pasar(2500);
  expect(orden(s)).toBe('p0,p2,p1');expect(s.paradas[0].llegada).toBeTruthy();await expect(fuera(p)).toBeHidden();
  // En plena entrega cambian las que siguen: su paso entra igual.
  cambia(['p0','p1','p2']);for(const f of await main(p).locator('.bulto').all())await f.click();
  await p.locator('[data-a2=continuar]').click();await p.pasar(2500);
  expect(Object.keys(s.paradas[0].bajas)).toHaveLength(2);await expect(fuera(p)).toContainText('Seguís con '+CLIENTES[0]+' y después va '+CLIENTES[1]);
  await fuera(p).getByText('Entendido').click();await expect(fuera(p)).toBeHidden();await sinFreno(p)
 }finally{await p.close()}
});

test('Toca «Llegué» con el orden viejo o sin señal: se le pregunta y sigue',async({browser})=>{
 const s=base({estado:'En la calle'}),p=await abrir(browser,s,'iphone');p.on('dialog',d=>d.accept());
 try{
  s.ordenar(['p1','p0','p2']);s.viaje.version++;await main(p).locator('[data-a2=llegue]').click();await p.pasar(1500);
  const pregunta=p.locator('#vj-panel');await expect(pregunta).toContainText('Ahora sigue '+CLIENTES[1]+'. ¿Ya estás en '+CLIENTES[0]+'?');await shot(p,'celular-pregunta');
  await pregunta.getByText('No, voy a '+CLIENTES[1]).click();await expect(main(p)).toContainText(CLIENTES[1]);expect(s.paradas.some(q=>q.llegada)).toBe(false);
  await fuera(p).getByText('Entendido').click();
  // Sin señal: el paso queda en el celular y al volver la conexión entra aunque el orden haya cambiado.
  await p.context().setOffline(true);await main(p).locator('[data-a2=llegue]').click();await p.pasar(500);
  s.ordenar(['p2','p1','p0']);s.viaje.version++;await p.context().setOffline(false);
  await p.locator('#vj-local').getByText('Revisar y enviar').click();await p.pasar(2000);
  await pregunta.getByText('Sí, estoy en '+CLIENTES[1]).click();await p.pasar(2500);
  expect(orden(s)).toBe('p1,p2,p0');expect(s.paradas[0].llegada).toBeTruthy();await expect(fuera(p)).toBeHidden();await sinFreno(p)
 }finally{await p.close()}
});
