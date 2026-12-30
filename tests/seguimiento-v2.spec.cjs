const {baseURL:testURL}=require('./entorno.cjs');
// Clientes: Hoy, Personas, Semana y la ficha, sin permiso para ver los chats (solo los pedidos). Supabase simulado: nunca se envía nada a servicios reales.
// Con los chats, las pantallas se prueban en marcial-prueba-codigo (pruebas/pantallas.cjs).
// Con SEG_SHOTS=<carpeta> guarda capturas (deviceScaleFactor 1).
const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const SHOTS=process.env.SEG_SHOTS||'';
const shot=async(page,name,opts={})=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});await page.addStyleTag({content:'#installBar{display:none!important}'});await page.screenshot({path:`${SHOTS}/v3-${name}.png`,animations:'disabled',...opts});};
const mockClient=`window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const filters=[];const q={select(){return q},eq(k,v){filters.push(['eq',k,v]);return q},neq(){return q},is(){return q},in(){return q},order(){return q},limit(){return q},range(){return q},or(){return q},upsert(){return q},update(){return q},then(a,b){return window.__db({table,filters,who:typeof state==='undefined'?null:state.who}).then(a,b)}};return q},
 rpc:(name,args)=>window.__db({name,args,who:typeof state==='undefined'?null:state.who}),
 channel(){return {on(){return this},subscribe(cb){queueMicrotask(()=>cb?.('SUBSCRIBED'));return this}}},removeChannel(){},storage:{from:()=>({})}
})};`;
const norm=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toLowerCase();
const HOY='2026-11-24';   // martes
const sumar=(f,n)=>{const d=new Date(f+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
function pedidoDb(id,cliente,fecha,extra={}){return {id,cliente,fecha,fecha_pedido:null,quien:'Oscar',direccion:'San Martín 123',notas:'',estado:'Despachado',fecha_entrega:null,fecha_despacho:fecha,retiro:false,eliminado_en:null,eliminado_por:null,remito_hecho:true,creado_en:fecha+'T12:00:00+00:00',actualizado_en:'2026-11-20T10:00:00.000001+00:00',pedido_items:[{id:1,producto:'Mozzarella',cantidad:2,orden:0},{id:2,producto:'Aceite',cantidad:1,orden:1}],...extra};}
const semanal=(cliente,ultimo,n)=>Array.from({length:n},(_,i)=>pedidoDb(`${norm(cliente).replace(/\W/g,'')}${i}`,cliente,sumar(ultimo,-7*i)));
const YO={'Juan Marcos':{nombre:'Juan Marcos',ve_todo:false,ve_sin_vendedor:true,gestor:false,puede_etiquetar:true},Joaquin:{nombre:'Joaquin',ve_todo:true,gestor:true},Oscar:{nombre:'Oscar',ve_todo:false,gestor:true},Thiago:{nombre:'Thiago',ve_todo:false,gestor:false}};
function setup(opts={}){
 const clientes=[['c1','Almacén Norte','Thiago'],['c2','Kiosco Sur','Thiago'],['c3','Sauce Mercado','Oscar'],['c4','Santo Tomé Kiosco','Juan Marcos'],['c5','Cliente sin dueño',null],['c6','Única Compra Vieja','Thiago'],['c7','Dejó Hace Rato','Juan Marcos']]
  .map(([id,nombre,vendedor])=>({id,nombre,direccion:'Calle '+id+' 123, Santa Fe',eliminado_en:null,observaciones:id==='c2'?'Cierra a las 13':null,vendedor}));
 const db={clientes,productos:[{nombre:'Mozzarella',unidad:'unidad',activo:true},{nombre:'Aceite',unidad:'caja',activo:true}],
  pedidos:[...semanal('Almacén Norte','2026-11-16',6),...semanal('Kiosco Sur','2026-11-17',6),...semanal('Sauce Mercado','2026-11-13',6),...semanal('Santo Tomé Kiosco','2026-11-23',6),...semanal('Cliente sin dueño','2026-11-17',6),
   pedidoDb('u1','Única Compra Vieja','2026-11-01'),...semanal('Dejó Hace Rato','2026-10-05',6)],
  etiquetas:[],clienteEt:new Map(),agenda:new Map(),contactos:[],llamadas:[],ops:new Set(),instalado:opts.instalado!==false,sinYo:!!opts.sinYo};
 const ctl={colgar:false,perderRespuesta:false,tick:0};
 const err=(message,code)=>({error:{message,code}});
 const safeAliases=()=>db.aliases||[];
 const who2=q=>YO[q.who]||null;
 const clienteDe=id=>db.clientes.find(c=>c.id===id);
 const puede=(q,id)=>{const y=who2(q);return !!y&&(y.ve_todo||norm(clienteDe(id)?.vendedor)===norm(y.nombre)||(y.ve_sin_vendedor&&clienteDe(id)&&!norm(clienteDe(id).vendedor)));};
 const sinPermiso=()=>err('Ese cliente no está asignado a tu usuario','42501');
 async function request(q){
  const y=who2(q);
  if(q.name==='seg_clientes_aliases')return {data:safeAliases()};
  if(q.name==='seg_es_editor')return {data:!!y};
  if(q.name==='seg_yo'){if(!db.instalado)return err('Could not find the function public.seg_yo','PGRST202');return {data:db.sinYo?null:y};}
  if(q.name==='seg_clientes_meta'){
   if(!y)return err('No tenés permiso','42501');
   const et=db.etiquetas.filter(e=>e.activa!==false).map(({id,nombre,dia_semana,siempre})=>({id,nombre,dia_semana,siempre}));
   const filas=db.clientes.filter(c=>y.gestor||puede(q,c.id)).map(c=>({cliente_id:c.id,nombre:c.nombre,vendedor:c.vendedor,etiquetas:(db.clienteEt.get(c.id)||[]).filter(id=>et.some(e=>e.id===id)),
    contacto:db.contactos.filter(k=>k.cliente_id===c.id).sort((a,b)=>b.creado_en.localeCompare(a.creado_en))[0]||null})).filter(f=>y.ve_sin_vendedor||f.vendedor||f.etiquetas.length||f.contacto);
   return {data:{etiquetas:et,usuarios:y.gestor?Object.values(YO).map(u=>({nombre:u.nombre,ve_todo:u.ve_todo})):[],clientes:filas}};
  }
  if(q.name==='seg_agendar'||q.name==='seg_escribi'){
   const a=q.args;db.llamadas.push({f:q.name,...a});
   if(!puede(q,a.p_cliente_id))return sinPermiso();
   const f=db.agenda.get(a.p_cliente_id)||{cliente_id:a.p_cliente_id,fecha:null,ciclo:null,escrito_en:null};
   if(q.name==='seg_agendar'){f.fecha=a.p_fecha;f.ciclo=a.p_ciclo;}else f.escrito_en=a.p_fecha;
   db.agenda.set(a.p_cliente_id,f);
   if(ctl.colgar)return new Promise(()=>{});
   return {data:{ok:true}};
  }
  if(q.name==='seg_contacto_registrar'){
   const a=q.args;db.llamadas.push({f:'contacto',...a});
   if(!puede(q,a.p_cliente_id))return sinPermiso();
   let res={ok:true,id:a.p_id};
   if(db.contactos.some(k=>k.id===a.p_id))res={ok:true,id:a.p_id,yaEstaba:true};
   else{
    db.contactos.push({id:a.p_id,cliente_id:a.p_cliente_id,resultado:a.p_resultado,volver_el:a.p_resultado==='no_contesto'?null:a.p_volver_el,nota:a.p_nota,autor:y.nombre,creado_en:new Date(Date.now()+(++ctl.tick)*1000).toISOString()});
    const f=db.agenda.get(a.p_cliente_id)||{cliente_id:a.p_cliente_id,fecha:null,ciclo:null,escrito_en:null};
    if(a.p_resultado==='no_contesto')f.escrito_en=null;else if(a.p_volver_el){f.fecha=a.p_volver_el;f.ciclo=a.p_ciclo;f.escrito_en=null;}
    db.agenda.set(a.p_cliente_id,f);
   }
   if(ctl.perderRespuesta){ctl.perderRespuesta=false;return new Promise(()=>{});}
   return {data:res};
  }
  if(q.name==='seg_contactos_leer'){
   if(!puede(q,q.args.p_cliente_id))return sinPermiso();
   return {data:db.contactos.filter(k=>k.cliente_id===q.args.p_cliente_id).sort((a,b)=>b.creado_en.localeCompare(a.creado_en)).slice(0,30)};
  }
  if(q.name==='seg_etiqueta_guardar'){
   const a=q.args;db.llamadas.push({f:'etiqueta',id:a.p_id,datos:a.p_datos});
   if(!y||!y.gestor)return err('Solo quien administra puede cambiar etiquetas y vendedores','42501');
   if(db.etiquetas.some(e=>e.id!==a.p_id&&e.activa!==false&&norm(e.nombre)===norm(a.p_datos.nombre)))return {data:{ok:false,error:'Ya hay una etiqueta con ese nombre'}};
   let e=db.etiquetas.find(x=>x.id===a.p_id);if(!e){e={id:a.p_id};db.etiquetas.push(e);}
   Object.assign(e,{nombre:a.p_datos.nombre,dia_semana:a.p_datos.dia_semana??null,siempre:!!a.p_datos.siempre,activa:true});
   return {data:{ok:true,etiqueta:{id:e.id,nombre:e.nombre,dia_semana:e.dia_semana,siempre:e.siempre}}};
  }
  if(q.name==='seg_etiqueta_borrar'){if(!y||!y.gestor)return err('Solo quien administra','42501');const e=db.etiquetas.find(x=>x.id===q.args.p_id);if(e)e.activa=false;return {data:{ok:true}};}
  if(q.name==='seg_cliente_etiquetas'){
   const a=q.args;db.llamadas.push({f:'cliente_etiquetas',cliente:a.p_cliente_id,etiquetas:a.p_etiquetas});
   if(!y||!(y.gestor||(y.puede_etiquetar&&puede(q,a.p_cliente_id))))return err('Solo quien administra','42501');
   db.clienteEt.set(a.p_cliente_id,a.p_etiquetas.filter(id=>db.etiquetas.some(e=>e.id===id)));return {data:{ok:true,etiquetas:db.clienteEt.get(a.p_cliente_id)}};
  }
  if(q.name==='seg_cliente_vendedor'){
   const a=q.args;db.llamadas.push({f:'vendedor',cliente:a.p_cliente_id,vendedor:a.p_vendedor});
   if(!y||!y.gestor)return err('Solo quien administra','42501');
   const c=clienteDe(a.p_cliente_id);c.vendedor=a.p_vendedor?Object.values(YO).find(u=>norm(u.nombre)===norm(a.p_vendedor)).nombre:null;return {data:{ok:true,vendedor:c.vendedor}};
  }
  if(q.name==='seg_decidir'){
   const a=q.args;if(!puede(q,a.p_cliente_id))return sinPermiso();
   db.decisiones=db.decisiones||[];db.decisiones.forEach(d=>{if(d.cliente_id===a.p_cliente_id)d.vigente=false;});
   const d={id:'d'+(db.decisiones.length+1)+'-0000-0000-0000-000000000000',cliente_id:a.p_cliente_id,cliente_nombre:clienteDe(a.p_cliente_id).nombre,tipo:a.p_tipo,motivo:a.p_motivo,nota:a.p_nota,revision_en:a.p_revision,pedidos_conocidos:a.p_conocidos,desde:a.p_desde,version:1,autor:y.nombre,creado_en:new Date().toISOString(),vigente:true};
   db.decisiones.push(d);return {data:{ok:true,id:d.id}};
  }
  if(q.name==='seg_cerrar_decision'){const a=q.args;(db.decisiones||[]).forEach(d=>{if(d.cliente_id===a.p_cliente_id)d.vigente=false;});return {data:{ok:true}};}
  if(q.name==='admin_clientes_listar'){
   return {data:db.clientes.filter(c=>!q.args.p_q||norm(c.nombre).includes(norm(q.args.p_q))).map(c=>({id:c.id,nombre:c.nombre,direccion:c.direccion,observaciones:c.observaciones,eliminado_en:null,fusionado_en:null,version:'2026-11-01T10:00:00.000001+00:00',pedidos:6,ultimo_pedido:'2026-11-17',telefonos:[]}))};
  }
  if(q.name)return {data:[]};
  if(q.table==='pedidos')return {data:structuredClone(db.pedidos)};
  if(q.table==='clientes')return {data:db.clientes.map(c=>({id:c.id,nombre:c.nombre,direccion:c.direccion,eliminado_en:c.eliminado_en,observaciones:c.observaciones}))};
  if(q.table==='productos')return {data:db.productos};
  if(q.table==='seg_decisiones')return {data:(db.decisiones||[]).filter(d=>d.vigente&&puede(q,d.cliente_id))};
  if(q.table==='seg_agenda')return {data:[...db.agenda.values()].filter(f=>puede(q,f.cliente_id))};
  return {data:[]};
 }
 return {db,ctl,request};
}
async function abrir(browser,s,who,{viewport={width:1440,height:1000},contexto={},hora='2026-11-24T15:00:00Z'}={}){
 const ctx=await browser.newContext({viewport,serviceWorkers:'block',...contexto});
 const page=await ctx.newPage();
 page.setDefaultTimeout(5000);const errors=[];page.on('pageerror',e=>errors.push(e.message));page.errors=errors;
 await page.clock.install({time:new Date(hora)});
 await page.exposeFunction('__db',s.request);
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mockClient,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:new Date(hora).toUTCString()},body:''}));
 await page.addInitScript(()=>{window.abiertas=[];window.open=u=>{window.abiertas.push(String(u));return null;};});   // WhatsApp no se abre: queda anotado
 await page.goto(testURL);
 await expect(page.locator('#whoModal')).toHaveClass(/open/);
 await page.evaluate(async({w})=>{state.who=w;state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');
  const d=await sbGetAppData();state={...state,...d,who:w,pin:'ok'};mostrarApp();},{w:who});
 return page;
}
const ir=async(page,k)=>{await page.locator(`#cl-raiz [data-op="tab"][data-k="${k}"]`).click();await expect(page.locator(`#cl-raiz [data-op="tab"][data-k="${k}"]`)).toHaveAttribute('aria-current','page');};
async function entrar(browser,s,who,o){const page=await abrir(browser,s,who,o);await page.evaluate(()=>goTab('clientes'));await expect(page.locator('#cl-raiz .cl-cols')).toBeVisible();return page;}
const col=(page,k)=>page.locator('#cl-raiz .cl-c-'+k+'.cl-col'),nombres=async(page,k)=>(await page.locator('#cl-raiz .cl-col'+(k?'.cl-c-'+k:'')+' .cl-tj .cl-abre b').allTextContents()).sort();
const tarjeta=(page,n)=>page.locator('#cl-raiz .cl-tj',{hasText:n}),ficha=page=>page.locator('#cl-ficha');
const buscar=async(page,q)=>{await page.locator('#cl-q').fill(q);},filas=page=>page.locator('#cl-raiz .cl-pl');
const abrirFicha=async(page,n)=>{await buscar(page,n);await filas(page).filter({hasText:n}).locator('.cl-abre').first().click();await expect(page.locator('#clModal')).toHaveClass(/open/);await expect(page.locator('#cl-f-t')).toHaveText(n);};
const masDatos=async(page,n)=>{await abrirFicha(page,n);await ficha(page).locator('[data-op="mas"]').click();await expect(ficha(page).locator('.cl-mas-d .cl-linea')).toBeVisible();};
const cerrar=async page=>{if(await page.locator('#clModal.open').count()){await page.keyboard.press('Escape');await expect(page.locator('#clModal')).not.toHaveClass(/open/);}};
const grupos=async page=>Object.fromEntries(await page.locator('#cl-raiz [data-op="grupo"]').evaluateAll(l=>l.map(b=>[b.dataset.k,+b.querySelector('strong').textContent])));
const sinErrores=page=>expect(page.errors).toEqual([]);

test('Joaquin ve a todos: Hoy por columnas, Personas por grupo con filtros y Semana',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');
 await expect(page.locator('#cl-raiz .cl-tabs button')).toHaveText(['Hoy','Personas','Semana']);   // sin permiso de chats no hay Por mes, Ordenar ni Proveedores
 await expect(col(page,'contestar')).toHaveCount(0);
 expect(await nombres(page,'toca')).toEqual(['Almacén Norte','Cliente sin dueño','Kiosco Sur','Sauce Mercado']);
 expect(await nombres(page,'segunda')).toEqual(['Única Compra Vieja']);
 expect(await nombres(page,'recuperar')).toEqual(['Dejó Hace Rato']);
 await expect(page.locator('#cl-raiz .cl-avance')).toHaveText('0 de 6 gestionados hoy');
 await expect(tarjeta(page,'Sauce Mercado')).toContainText('4 días tarde');
 await shot(page,'hoy',{fullPage:true});
 await tarjeta(page,'Única Compra Vieja').locator('.cl-abre').click();
 await expect(page.locator('#clModal')).toHaveClass(/open/);await expect(page.locator('#cl-f-t')).toHaveText('Única Compra Vieja');await expect(ficha(page)).toContainText('Compró una vez');
 await cerrar(page);
 await ir(page,'personas');
 expect(await grupos(page)).toEqual({una:1,hab:3,atr:2,vol:0,dejo:0,paso:1});
 await page.locator('#cl-raiz [data-op="filtrar"]').click();
 await page.locator('#cl-raiz select[data-filtro="vendedor"]').selectOption('Thiago');
 expect(await grupos(page)).toEqual({una:1,hab:1,atr:1,vol:0,dejo:0,paso:0});
 await page.locator('#cl-raiz .cl-filtros [data-op="quitar"]').click();
 expect(await grupos(page)).toEqual({una:1,hab:3,atr:2,vol:0,dejo:0,paso:1});
 await shot(page,'personas',{fullPage:true});
 await ir(page,'semana');
 await expect(page.locator('#cl-raiz .cs-dia')).toHaveCount(6);await expect(page.locator('#cl-raiz .cs-arriba h1')).toHaveText('23 al 28 de noviembre');
 expect(await page.locator('#cl-raiz .cs-hoy .daytask[data-est="pendiente"]').count()).toBe(6);
 await shot(page,'semana',{fullPage:true});
 // el buscador encuentra a cualquiera y abre su ficha
 await buscar(page,'sauce');await expect(filas(page)).toHaveCount(1);
 await buscar(page,'');
 await abrirFicha(page,'Kiosco Sur');
 await expect(ficha(page)).toContainText('Cierra a las 13');   // la observación del cliente sigue visible
 expect(s.db.llamadas).toEqual([]);sinErrores(page);
});

test('Juan Marcos ve propios y generales, y puede sacar a uno del seguimiento',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Juan Marcos');
 expect(await nombres(page)).toEqual(['Cliente sin dueño','Dejó Hace Rato']);
 await ir(page,'personas');expect(await grupos(page)).toEqual({una:0,hab:2,atr:0,vol:0,dejo:0,paso:1});
 await ir(page,'semana');
 const claves=await page.locator('#cl-raiz .daytask').evaluateAll(l=>[...new Set(l.map(x=>x.dataset.k))].sort());
 expect(claves.every(k=>['cliente sin dueno','dejo hace rato','santo tome kiosco'].includes(k))).toBe(true);
 await buscar(page,'sauce');await expect(page.locator('#cl-raiz .cl-busca')).toContainText('Nadie coincide');
 await abrirFicha(page,'Cliente sin dueño');
 await ficha(page).locator('[data-op="sacar"]').click();await expect(ficha(page).locator('.cl-sacar')).toContainText('No se le escribe más hasta que toques Retomar');
 await ficha(page).locator('.cl-sacar [data-op="sacar"]').click();await expect(ficha(page).locator('.cl-sacar')).toHaveCount(0);expect(s.db.llamadas).toEqual([]);   // Cancelar no guarda nada
 await ficha(page).locator('[data-op="sacar"]').click();await ficha(page).locator('[data-op="sacar-si"]').click();
 await expect(ficha(page).locator('.cl-pausa')).toContainText('En pausa, sin fecha de vuelta');await expect(ficha(page).locator('[data-op="sacar"]')).toHaveCount(0);
 await cerrar(page);await buscar(page,'');await ir(page,'hoy');
 expect(await nombres(page)).toEqual(['Dejó Hace Rato']);
 await abrirFicha(page,'Cliente sin dueño');await expect(ficha(page).locator('.cl-pausa')).toContainText('En pausa, sin fecha de vuelta');
 await ficha(page).locator('[data-op="retomar"]').click();await expect(ficha(page).locator('.cl-pausa')).toHaveCount(0);
 await cerrar(page);await buscar(page,'');await ir(page,'hoy');expect(await nombres(page)).toEqual(['Cliente sin dueño','Dejó Hace Rato']);
 sinErrores(page);
});

test('Juan Marcos agrega y quita etiquetas sin recibir gestión de vendedores ni clientes ajenos',async({browser})=>{
 const s=setup();s.db.etiquetas.push({id:'e-sauce',nombre:'Sauce',dia_semana:null,siempre:false,activa:true});
 const page=await entrar(browser,s,'Juan Marcos');
 await ir(page,'personas');await expect(page.locator('#cl-raiz [data-op="etiquetas"]')).toHaveCount(0);
 for(const n of ['Cliente sin dueño','Santo Tomé Kiosco']){
  await masDatos(page,n);
  await expect(ficha(page).locator('[data-sc="vendedor-sel"]')).toHaveCount(0);
  const chip=page.locator('#cl-ficha [data-sc="et-toggle"][data-e="e-sauce"]');
  await chip.click();await expect(chip).toHaveAttribute('aria-pressed','true');
  await chip.click();await expect(chip).toHaveAttribute('aria-pressed','false');
  await cerrar(page);
 }
 await buscar(page,'sauce mercado');await expect(page.locator('#cl-raiz .cl-busca')).toContainText('Nadie coincide');
 sinErrores(page);
});

test('Thiago ve solo sus clientes en Hoy, Personas y Semana, sin cambiar vendedor ni administrar etiquetas',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Thiago');
 expect(await nombres(page)).toEqual(['Almacén Norte','Kiosco Sur','Única Compra Vieja']);
 await expect(page.locator('#cl-raiz .cl-avance')).toHaveText('0 de 3 gestionados hoy');
 await ir(page,'personas');expect(await grupos(page)).toEqual({una:1,hab:1,atr:1,vol:0,dejo:0,paso:0});
 await expect(page.locator('#cl-raiz [data-op="etiquetas"]')).toHaveCount(0);
 await ir(page,'semana');
 expect(await page.locator('#cl-raiz .daytask').evaluateAll(l=>[...new Set(l.map(x=>x.dataset.k))].sort())).toEqual(['almacen norte','kiosco sur','unica compra vieja']);
 await buscar(page,'sauce');await expect(page.locator('#cl-raiz .cl-busca')).toContainText('Nadie coincide');
 await masDatos(page,'Kiosco Sur');
 await expect(ficha(page).locator('[data-sc="vendedor-sel"],[data-sc="et-toggle"]')).toHaveCount(0);
 await expect(ficha(page)).toContainText('Su historia');
 sinErrores(page);
 // sin permiso para escribirle a un cliente ajeno: la base lo rechaza
 const r=await page.evaluate(()=>sb.rpc('seg_escribi',{p_cliente_id:'c3',p_fecha:'2026-11-24'}));
 expect(r.error.code).toBe('42501');
});

test('Escribirle abre WhatsApp y lo anota; «Tiene stock» lo pasa a su día; la operación lleva un id y no se repite',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');
 await tarjeta(page,'Kiosco Sur').locator('[data-op="escribir"]').click();
 await expect(page.locator('#sc-toast')).toContainText('le escribiste a Kiosco Sur');
 expect(await page.evaluate(()=>abiertas)).toEqual([expect.stringMatching(/^https:\/\/wa\.me\/\d*\?text=Hola/)]);
 await expect(tarjeta(page,'Kiosco Sur')).toHaveCount(0);await expect(page.locator('#cl-raiz .cl-avance')).toHaveText('1 de 6 gestionados hoy');
 expect(s.db.llamadas.filter(l=>l.f==='seg_escribi').map(l=>l.p_fecha)).toEqual([HOY]);
 // deshacer lo devuelve a su lugar
 await page.locator('#sc-toast [data-sc="deshacer"]').click();
 await expect(tarjeta(page,'Kiosco Sur')).toBeVisible();
 await tarjeta(page,'Kiosco Sur').locator('[data-op="escribir"]').click();await expect(tarjeta(page,'Kiosco Sur')).toHaveCount(0);
 // qué contestó
 await abrirFicha(page,'Kiosco Sur');
 await expect(ficha(page).locator('.cl-res button')).toHaveText(['Pidió','Tiene stock','Vuelve tal día','Compra en otro lado','No contestó','No quiere más']);
 await shot(page,'ficha');
 await ficha(page).locator('[data-op="contesto"][data-k="stock"]').click();
 await expect.poll(()=>s.db.contactos.length).toBe(1);
 expect(s.db.contactos[0]).toMatchObject({cliente_id:'c2',resultado:'tiene_stock',volver_el:'2026-12-01'});   // su ritmo: 7 días
 const llamada=s.db.llamadas.find(l=>l.f==='contacto');expect(llamada.p_id).toMatch(/^[0-9a-f-]{36}$/);expect(llamada.p_ciclo).toBe('2026-11-17');
 expect(s.db.agenda.get('c2')).toMatchObject({fecha:'2026-12-01',escrito_en:null});
 await cerrar(page);await buscar(page,'');await ir(page,'semana');
 await expect(page.locator('#cl-raiz .cs-hoy .daytask[data-k="kiosco sur"]')).toHaveCount(0);
 await page.locator('#cl-raiz [data-sc="semana"][data-s="1"]').click();
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"] .daytask[data-k="kiosco sur"]')).toContainText('Tenía stock');
 // su historia lo cuenta, con qué llevó en cada pedido
 await abrirFicha(page,'Kiosco Sur');await ficha(page).locator('[data-op="todo"]').click();
 await expect(ficha(page).locator('.cl-his')).toContainText('Tiene stock');await expect(ficha(page).locator('.cl-his')).toContainText('Joaquin');await expect(ficha(page).locator('.cl-his .cl-que').first()).toBeVisible();
 sinErrores(page);
});

test('«No contestó»: si la respuesta se pierde, se reintenta con el MISMO id sin duplicar el contacto',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Thiago');
 await page.evaluate(()=>{SegUI._plazo.escritura=700;});
 await tarjeta(page,'Almacén Norte').locator('[data-op="escribir"]').click();await expect(tarjeta(page,'Almacén Norte')).toHaveCount(0);
 // la respuesta se pierde (la base sí lo guardó): la pantalla vuelve atrás y avisa
 s.ctl.perderRespuesta=true;
 await abrirFicha(page,'Almacén Norte');
 const b=ficha(page).locator('[data-op="contesto"][data-k="no_contesto"]');await b.click();
 await expect(ficha(page).locator('.sc-aviso')).toContainText('tardó demasiado',{timeout:5000});
 expect(s.db.contactos).toHaveLength(1);
 const id1=s.db.llamadas.find(l=>l.f==='contacto').p_id;
 // reintento: mismo id, la base responde «ya estaba»
 await b.click();
 await expect.poll(()=>s.db.llamadas.filter(l=>l.f==='contacto').length).toBe(2);
 expect(s.db.llamadas.filter(l=>l.f==='contacto').map(l=>l.p_id)).toEqual([id1,id1]);
 expect(s.db.contactos).toHaveLength(1);
 sinErrores(page);
});

test('Una operación lenta deja los botones deshabilitados y no se envía dos veces',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');
 s.ctl.colgar=true;
 await abrirFicha(page,'Kiosco Sur');
 await ficha(page).locator('[data-op="escribir"]').click();
 await expect(ficha(page).locator('[data-op="escribir"]')).toBeDisabled();
 await expect(ficha(page).locator('[data-op="contesto"][data-k="stock"]')).toBeDisabled();
 await ficha(page).locator('[data-op="escribir"]').click({force:true}).catch(()=>{});
 expect(s.db.llamadas.filter(l=>l.f==='seg_escribi')).toHaveLength(1);
});

test('Agenda semanal: se sigue pudiendo arrastrar una tarjeta a otro día',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');await ir(page,'semana');
 const origen=page.locator('#cl-raiz .cs-hoy .daytask[data-k="kiosco sur"]'),destino=page.locator('#cl-raiz .cs-dia[data-fecha="2026-11-27"]');
 await expect(origen).toHaveAttribute('data-arr','1');
 const a=await origen.boundingBox(),b=await destino.boundingBox();
 await page.mouse.move(a.x+20,a.y+10);await page.mouse.down();await page.mouse.move(a.x+60,a.y+40,{steps:4});await page.mouse.move(b.x+b.width/2,b.y+60,{steps:10});await page.mouse.up();
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-11-27"] .daytask[data-k="kiosco sur"]')).toBeVisible();
 expect(s.db.llamadas.filter(l=>l.f==='seg_agendar')).toMatchObject([{p_cliente_id:'c2',p_fecha:'2026-11-27',p_ciclo:'2026-11-17'}]);
 sinErrores(page);
});

test('Semana: se arrastra una tarjeta sobre «Semana que viene» y se suelta en un día de esa semana',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');await ir(page,'semana');
 const origen=page.locator('#cl-raiz .cs-hoy .daytask[data-k="kiosco sur"]');
 const a=await origen.boundingBox(),sw=await page.locator('#cl-raiz [data-sc="semana"][data-s="1"]').boundingBox();
 await page.mouse.move(a.x+20,a.y+10);await page.mouse.down();await page.mouse.move(a.x+60,a.y+40,{steps:4});await page.mouse.move(sw.x+sw.width/2,sw.y+sw.height/2,{steps:10});
 await expect(page.locator('#cl-raiz [data-sc="semana"][data-s="1"]')).toHaveAttribute('aria-pressed','true');
 const b=await page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"]').boundingBox();
 await page.mouse.move(b.x+b.width/2,b.y+60,{steps:10});await page.mouse.up();
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"] .daytask[data-k="kiosco sur"]')).toBeVisible();
 expect(s.db.llamadas.filter(l=>l.f==='seg_agendar')).toMatchObject([{p_cliente_id:'c2',p_fecha:'2026-12-01'}]);
 // el día que se eligió a mano vale también en Hoy
 await ir(page,'hoy');await expect(tarjeta(page,'Kiosco Sur')).toHaveCount(0);
 sinErrores(page);
});

test('Semana dice lo mismo que Hoy, filtra por acción y no queda vacía si se actualiza mientras se busca',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');const hoy={};for(const k of ['toca','segunda','recuperar'])hoy[k]=await nombres(page,k);
 await ir(page,'semana');const hoyCol=page.locator('#cl-raiz .cs-hoy'),de=async k=>(await hoyCol.locator('.cs-tj.cl-c-'+k+' b').allTextContents()).sort();
 for(const k of Object.keys(hoy))expect(await de(k)).toEqual(hoy[k]);
 await expect(hoyCol.locator('.cs-h strong')).toContainText('6');await expect(hoyCol.locator('.daytask[data-k="sauce mercado"]')).toContainText('4 días tarde');
 await page.locator('#cl-raiz .cs-acc [data-k="recuperar"]').click();await expect(hoyCol.locator('.cs-tj')).toHaveCount(1);await expect(hoyCol.locator('.cs-tj')).toContainText('Dejó Hace Rato');
 await page.locator('#cl-raiz .cs-acc [data-k="recuperar"]').click();await expect(hoyCol.locator('.cs-tj')).toHaveCount(6);
 // «Siguiente» recorre los de ese día
 await hoyCol.locator('.cs-tj').first().click();await ficha(page).locator('[data-op="siguiente"]').click();await expect(page.locator('#cl-f-t')).toHaveText(await hoyCol.locator('.cs-tj b').nth(1).textContent());await cerrar(page);
 await buscar(page,'sauce');await page.evaluate(()=>SegUI.render());await expect(page.locator('#cl-raiz .cs-dia')).toHaveCount(0);await buscar(page,'');
 await expect(page.locator('#cl-raiz .cs-dia')).toHaveCount(6);await expect(hoyCol.locator('.cs-tj')).toHaveCount(6);
 expect(s.db.llamadas).toEqual([]);sinErrores(page);
});

test('Un domingo, Semana abre en la que empieza al otro día',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin',{hora:'2026-11-29T15:00:00Z'});await ir(page,'semana');
 await expect(page.locator('#cl-raiz .cs-arriba h1')).toHaveText('30 de noviembre al 5 de diciembre');await expect(page.locator('#cl-raiz [data-sc="semana"][data-s="1"]')).toHaveAttribute('aria-pressed','true');
 await expect(page.locator('#cl-raiz .cs-hoy')).toHaveAttribute('data-fecha','2026-11-30');await expect(page.locator('#cl-raiz .cs-hoy h2')).toContainText('Mañana');
 expect(await page.locator('#cl-raiz .cs-hoy .cs-tj').count()).toBeGreaterThan(3);sinErrores(page);
});

test('Más datos: vendedor, etiquetas e historial; crear una etiqueta con día fijo y ver al cliente ese día',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Joaquin');
 await ir(page,'personas');await page.locator('#cl-raiz [data-op="etiquetas"]').click();
 const dlg=page.locator('#sc-dlg');await expect(dlg).toContainText('Todavía no hay etiquetas');
 await dlg.locator('[data-d="et-nueva"]').click();
 await dlg.locator('[name="nombre"]').fill('Santo Tomé');await dlg.locator('[name="dia"]').selectOption('3');await dlg.locator('[name="siempre"]').check();
 await dlg.locator('button[type="submit"]').click();
 await expect(dlg).toContainText('Santo Tomé');await expect(dlg).toContainText('Los miércoles · aparece siempre · 0 clientes');
 expect(s.db.etiquetas).toHaveLength(1);const eid=s.db.etiquetas[0].id;
 // un nombre repetido se rechaza con un mensaje
 await dlg.locator('[data-d="et-nueva"]').click();await dlg.locator('[name="nombre"]').fill('santo tomé');await dlg.locator('button[type="submit"]').click();
 await expect(dlg.locator('.sc-dlg-err')).toContainText('Ya hay una etiqueta con ese nombre');
 await dlg.locator('[data-d="et-lista"]').click();await dlg.locator('[data-d="cerrar"]').click();
 // asignarla a Kiosco Sur (que hoy le toca) y ponerle vendedor
 await masDatos(page,'Kiosco Sur');
 const f=ficha(page);await expect(f.locator('select[data-sc="vendedor-sel"]')).toHaveValue('Thiago');
 await f.locator('[data-sc="et-toggle"]').first().click();
 await expect(f.locator('[data-sc="et-toggle"]').first()).toHaveAttribute('aria-pressed','true');
 await expect.poll(()=>s.db.llamadas.filter(l=>l.f==='cliente_etiquetas').length).toBe(1);
 expect(s.db.llamadas.find(l=>l.f==='cliente_etiquetas')).toMatchObject({cliente:'c2',etiquetas:[eid]});
 await f.locator('select[data-sc="vendedor-sel"]').selectOption('Oscar');
 await expect(page.locator('#toast')).toContainText('ahora es de Oscar');
 expect(s.db.clientes.find(c=>c.id==='c2').vendedor).toBe('Oscar');
 await expect(f.locator('select[data-sc="vendedor-sel"]')).toHaveValue('Oscar');
 await cerrar(page);await buscar(page,'');await ir(page,'semana');
 // le toca el primer miércoles y, como «aparece siempre», también los siguientes
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-11-25"] .daytask[data-k="kiosco sur"]')).toContainText('Santo Tomé');
 await page.locator('#cl-raiz [data-sc="semana"][data-s="1"]').click();
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-02"] .daytask[data-k="kiosco sur"]')).toBeVisible();
 // hoy es martes: no aparece
 await ir(page,'hoy');await expect(tarjeta(page,'Kiosco Sur')).toHaveCount(0);
 // borrar la etiqueta
 await ir(page,'personas');await page.locator('#cl-raiz [data-op="etiquetas"]').click();
 await expect(dlg).toContainText('1 cliente');
 await dlg.locator('[data-d="et-borrar"]').click();await dlg.locator('[data-d="et-borrar-ok"]').click();
 await expect(dlg).toContainText('Todavía no hay etiquetas');
 sinErrores(page);
});

test('Oscar (administrador sin ve_todo) ve solo los suyos pero puede administrar etiquetas',async({browser})=>{
 const s=setup();const page=await entrar(browser,s,'Oscar');
 expect(await nombres(page)).toEqual(['Sauce Mercado']);
 await ir(page,'personas');expect(await grupos(page)).toEqual({una:0,hab:0,atr:1,vol:0,dejo:0,paso:0});
 await expect(page.locator('#cl-raiz [data-op="etiquetas"]')).toBeVisible();
 sinErrores(page);
});

test('Sin clientes asignados: mensaje amable; sin la migración se ven todos',async({browser})=>{
 let s=setup({sinYo:true});let page=await abrir(browser,s,'Thiago');await page.evaluate(()=>goTab('clientes'));
 await expect(page.locator('#cl-raiz .sc-estado')).toContainText('No tenés clientes asignados todavía');
 await expect(page.locator('#cl-raiz .cl-tj')).toHaveCount(0);await buscar(page,'sauce');await expect(filas(page)).toHaveCount(0);   // el buscador no filtra a nadie
 await page.context().close();
 s=setup({instalado:false});page=await entrar(browser,s,'Joaquin');
 expect((await nombres(page)).length).toBe(6);
 await ir(page,'personas');await expect(page.locator('#cl-raiz [data-op="etiquetas"]')).toHaveCount(0);
 sinErrores(page);
});

test('Celular 390 px: Thiago ve una columna por vez y no hay desborde horizontal',async({browser})=>{
 const s=setup();
 const page=await entrar(browser,s,'Thiago',{viewport:{width:390,height:844},contexto:{hasTouch:true,isMobile:true}});
 const entra=()=>page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1);
 await page.locator('#bottomNav .nav-mas').click();
 await expect(page.locator('#bottomNav [data-tab="clientes"]')).toBeVisible();
 await page.keyboard.press('Escape');
 expect(await entra()).toBe(true);
 await page.locator('#cl-raiz [data-op="col"][data-k="toca"]').click();
 await expect(tarjeta(page,'Kiosco Sur').locator('[data-op="escribir"]')).toBeVisible();
 await page.locator('#cl-raiz [data-op="col"][data-k="segunda"]').click();
 await expect(tarjeta(page,'Única Compra Vieja')).toBeVisible();await expect(tarjeta(page,'Kiosco Sur')).toBeHidden();
 await shot(page,'celular');
 await tarjeta(page,'Única Compra Vieja').locator('.cl-abre').click();await expect(page.locator('#cl-f-t')).toBeVisible();
 expect((await page.locator('#cl-f-t').boundingBox()).width).toBeGreaterThan(100);expect(await entra()).toBe(true);await cerrar(page);
 await ir(page,'personas');await expect(filas(page).first()).toBeVisible();expect(await entra()).toBe(true);
 await ir(page,'semana');await expect(page.locator('#cl-raiz .cs-dias')).toBeVisible();expect(await entra()).toBe(true);
 await expect(page.locator('#cl-raiz .cs-dia:visible')).toHaveCount(1);await expect(page.locator('#cl-raiz .cs-hoy')).toBeVisible();   // un día por vez, arranca en hoy
 await page.locator('#cl-raiz .cs-elige button').last().click();await expect(page.locator('#cl-raiz .cs-dia:visible')).toHaveAttribute('data-fecha','2026-11-28');expect(await page.locator('#cl-raiz [data-arr]').count()).toBe(0);
 // Mateo nunca ve la pestaña
 await page.context().close();
 const p2=await abrir(browser,s,'Mateo');
 await expect(p2.locator('[data-tab="clientes"]').first()).toBeHidden();
});

test('Panel de administración: la ficha del cliente permite asignar vendedor y etiquetas con las mismas funciones',async({browser})=>{
 const s=setup();s.db.etiquetas.push({id:'e-san',nombre:'Sauce',dia_semana:null,siempre:false,activa:true});
 const page=await abrir(browser,s,'Oscar');
 await page.evaluate(()=>AdminUI.abrir('clientes'));
 const lista=page.locator('#adm-cli-lista');await expect(lista).toContainText('Kiosco Sur');
 await lista.locator('[data-adm="cli-abrir"]',{hasText:'Kiosco Sur'}).click();
 await page.locator('[data-vista-ficha=seguimiento]').click();
 const seg=page.locator('#adm-cli-seg');await expect(seg.locator('#adm-seg-v')).toHaveValue('Thiago');
 await seg.locator('#adm-seg-v').selectOption('Juan Marcos');
 await expect.poll(()=>s.db.clientes.find(c=>c.id==='c2').vendedor).toBe('Juan Marcos');
 await seg.locator('[data-adm="seg-et"]').click();
 await expect(seg.locator('[data-adm="seg-et"]')).toHaveAttribute('aria-pressed','true');
 expect(s.db.clienteEt.get('c2')).toEqual(['e-san']);
 await expect(seg.locator('#adm-seg-v')).toHaveValue('Juan Marcos');
 sinErrores(page);
});

test('Joaquin opera sobre el cliente actual aunque el historial conserve nombres anteriores',async({browser})=>{
 const s=setup();s.db.clientes.find(c=>c.id==='c2').nombre='Nombre Actual';
 s.db.pedidos=s.db.pedidos.filter(p=>p.cliente!=='Kiosco Sur').concat(semanal('Nombre Anterior','2026-11-17',6));
 s.db.aliases=[{alias:'nombre anterior',nombre:'Nombre Actual',cliente_id:'c2'}];
 const page=await entrar(browser,s,'Joaquin');
 await expect(tarjeta(page,'Nombre Anterior')).toHaveCount(0);
 await tarjeta(page,'Nombre Actual').locator('[data-op="escribir"]').click();
 await expect(tarjeta(page,'Nombre Actual')).toHaveCount(0);
 expect(s.db.llamadas.find(l=>l.f==='seg_escribi').p_cliente_id).toBe('c2');
 await buscar(page,'Nombre');await expect(filas(page)).toHaveCount(1);
 sinErrores(page);
});

for(const caso of ['espera vencida','no contestó'])test('Insistir a un habitual y pasarlo a otra semana: '+caso,async({browser})=>{
 const s=setup();
 s.db.agenda.set('c3',{cliente_id:'c3',fecha:null,ciclo:'2026-11-13',escrito_en:caso==='espera vencida'?'2026-11-21':null});
 if(caso==='no contestó')s.db.contactos.push({id:'prueba-roja',cliente_id:'c3',resultado:'no_contesto',creado_en:'2026-11-15T12:00:00Z',autor:'Juan Marcos'});
 const page=await entrar(browser,s,'Joaquin');await ir(page,'semana');
 const origen=page.locator('#cl-raiz .cs-hoy .daytask[data-k="sauce mercado"]');await expect(origen).toBeVisible();
 const a=await origen.boundingBox(),sw=await page.locator('#cl-raiz [data-sc="semana"][data-s="1"]').boundingBox();
 await page.mouse.move(a.x+20,a.y+10);await page.mouse.down();await page.mouse.move(a.x+60,a.y+40,{steps:4});await page.mouse.move(sw.x+sw.width/2,sw.y+sw.height/2,{steps:10});
 await expect(page.locator('#cl-raiz [data-sc="semana"][data-s="1"]')).toHaveAttribute('aria-pressed','true');
 const b=await page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"]').boundingBox();await page.mouse.move(b.x+b.width/2,b.y+60,{steps:10});await page.mouse.up();
 await expect(page.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"] .daytask[data-k="sauce mercado"]')).toBeVisible();
 expect(s.db.agenda.get('c3').fecha).toBe('2026-12-01');
 const nueva=await entrar(browser,s,'Joaquin');await ir(nueva,'semana');await nueva.locator('#cl-raiz [data-sc="semana"][data-s="1"]').click();
 await expect(nueva.locator('#cl-raiz .cs-dia[data-fecha="2026-12-01"] .daytask[data-k="sauce mercado"]')).toBeVisible();
 sinErrores(page);sinErrores(nueva);
});


test('La ficha distingue compra y despacho, sin reiniciar por una reposición',async({browser})=>{
 const s=setup();
 s.db.pedidos=s.db.pedidos.filter(p=>p.cliente!=='Sauce Mercado').concat([
  pedidoDb('et1','Sauce Mercado','2026-11-05',{fecha_despacho:'2026-11-07'}),
  pedidoDb('et2','Sauce Mercado','2026-11-12',{fecha_despacho:'2026-11-18'}),
  pedidoDb('et3','Sauce Mercado','2026-11-23',{notas:'🔁 REPOSICIÓN — Faltó pan',fecha_despacho:'2026-11-24'})
 ]);
 const page=await entrar(browser,s,'Joaquin');
 await expect(tarjeta(page,'Sauce Mercado')).toBeVisible();
 await abrirFicha(page,'Sauce Mercado');
 await expect(ficha(page).locator('.cl-nums')).toContainText('12días sin pedir');await expect(ficha(page).locator('.cl-nums')).toContainText('Cada 7días');await expect(ficha(page).locator('.cl-nums')).toContainText('2pedidos en total');
 await ficha(page).locator('[data-op="mas"]').click();
 await expect(ficha(page).locator('.cl-mas-d li').filter({hasText:'Último despacho'})).toContainText('Hoy');   // lo último que salió fue la reposición
 await ficha(page).locator('[data-op="todo"]').click();
 await expect(ficha(page).locator('.cl-his li').filter({hasText:'Último pedido'})).toContainText('12 de noviembre, salió el 18');
 await expect(ficha(page).locator('.cl-his li').filter({hasText:'Reposición'})).toHaveCount(1);
 sinErrores(page);await page.context().close();
});

test('Quien no contestó, tenía stock o ya fue contactado está en su lugar, sin escribir datos',async({browser})=>{
 const s=setup();
 s.db.contactos.push({id:'nc',cliente_id:'c2',resultado:'no_contesto',creado_en:'2026-11-23T15:00:00Z',autor:'Juan Marcos'});
 s.db.contactos.push({id:'stk',cliente_id:'c1',resultado:'tiene_stock',volver_el:HOY,creado_en:'2026-11-23T15:00:00Z',autor:'Juan Marcos'});
 s.db.agenda.set('c1',{cliente_id:'c1',fecha:HOY,ciclo:'2026-11-16',escrito_en:null});
 s.db.agenda.set('c3',{cliente_id:'c3',fecha:null,ciclo:'2026-11-13',escrito_en:HOY});
 const page=await entrar(browser,s,'Joaquin');
 await expect(tarjeta(page,'Almacén Norte')).toBeVisible();
 await expect(tarjeta(page,'Sauce Mercado')).toHaveCount(0);await expect(page.locator('#cl-raiz .cl-avance')).toContainText('1 de');   // ya se le escribió hoy
 await ir(page,'semana');
 await expect(page.locator('.daytask[data-k="almacen norte"]').first()).toContainText('Tenía stock');
 await expect(page.locator('.cs-hoy .daytask[data-k="kiosco sur"]')).toContainText('No contestó');   // es habitual: no contestó ayer, se le vuelve a escribir hoy
 await page.locator('.daytask[data-k="kiosco sur"]').first().click();
 await expect(page.locator('#cl-f-t')).toHaveText('Kiosco Sur');await expect(ficha(page)).not.toContainText('Invalid Date');await expect(ficha(page).locator('.cl-linea')).toContainText('Juan Marcos');   // último contacto: cuándo y quién
 expect(s.db.llamadas).toEqual([]);sinErrores(page);await page.context().close();
});

test('Reposición pendiente en la ficha y guía interactiva',async({browser})=>{
 const s=setup();s.db.pedidos.push(pedidoDb('repo-contexto','Sauce Mercado',HOY,{estado:'Pendiente',fecha_despacho:null,notas:'🔁 REPOSICIÓN — Falta mercadería'}));
 const page=await entrar(browser,s,'Joaquin');
 await masDatos(page,'Sauce Mercado');
 await expect(ficha(page).locator('.cl-pausa')).toContainText('Le debemos una reposición');
 await expect(ficha(page).locator('.cl-mas-d')).not.toContainText('Para ofrecerle');   // primero lo que falta
 await page.addStyleTag({content:'#installBar{display:none!important}'});
 await ficha(page).locator('.cl-mas-d').scrollIntoViewIfNeeded();
 await page.screenshot({path:'test-results/seguimiento-contexto.png'});
 expect(s.db.llamadas).toEqual([]);sinErrores(page);
 await page.goto(testURL+'/guia-seguimiento.html');
 await page.getByRole('button',{name:'✓ Le escribí',exact:true}).click();
 await expect(page.locator('#estado')).toHaveText('Ya contactados · en espera');
 await page.getByRole('button',{name:'Anotar respuesta'}).click();await page.getByRole('button',{name:'Tiene stock',exact:true}).click();
 await expect(page.locator('#estado')).toHaveText('Contacto programado');
 await page.getByRole('button',{name:'Volver al ejemplo'}).click();
 await page.screenshot({path:'test-results/guia-seguimiento.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/guia-seguimiento-movil.png',fullPage:true});
 await page.context().close();
});

test('Seguimiento selecciona solo pendientes elegidos sin registrar contactos',async({browser})=>{
 const s=setup(), page=await entrar(browser,s,'Joaquin',{viewport:{width:390,height:844}});
 await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copia=text}}));
 await page.locator('#cl-raiz [data-op="elegir-hoy"]').click();
 const dlg=page.locator('dialog[open]'), checks=dlg.getByRole('checkbox'), copy=dlg.locator('#sg-copy');
 await expect(copy).toBeDisabled();
 const nombre=(await checks.first().locator('..').innerText()).split(' · ')[0].trim();
 await checks.first().check();
 await dlg.getByRole('searchbox').fill('ZZZZZZZ');
 const campo=dlg.locator('textarea').first(), opciones=dlg.locator('#sg-modelo');
 await expect(campo).toHaveValue('Buen día! Todo en orden? Te anoto algo para esta semana?');
 await opciones.selectOption({label:'Próximo reparto'});
 await copy.click();
 expect(await page.evaluate(()=>window.copia)).toContain('Hola! Todo bien? Te sumo algo al próximo reparto?');
 await campo.fill('Hola, ¿cómo va?');
 await opciones.selectOption({label:'Habitual'});
 await expect(campo).toHaveValue('Buen día! Todo en orden? Te anoto algo para esta semana?');
 await opciones.selectOption({label:'Próximo reparto'});
 await expect(campo).toHaveValue('Hola, ¿cómo va?');
 await copy.click();
 const texto=await page.evaluate(()=>window.copia);
 expect(texto.startsWith('@Seguimiento Marcial')).toBeTruthy();
 expect(JSON.parse(texto.slice(texto.indexOf('{')))).toEqual({fecha:HOY,clientes:[nombre],mensaje:'Hola, ¿cómo va?'});
 await dlg.locator('#sg-clear').click();
 await expect(copy).toBeDisabled();
 expect(page.errors).toEqual([]);
 await page.close();
});
