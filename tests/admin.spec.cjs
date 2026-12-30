const {baseURL:testURL}=require('./entorno.cjs');
const {abrirAcceso}=require('./navegacion.cjs');
// Panel de administración: Supabase simulado, nunca se envía nada a servicios reales.
const {test,expect}=require('@playwright/test');
const fs=require('node:fs');
const SHOTS=process.env.ADMIN_SHOTS||'';
const shot=async(page,name)=>{if(!SHOTS)return;fs.mkdirSync(SHOTS,{recursive:true});await page.screenshot({path:`${SHOTS}/${name}.png`,animations:'disabled'});};
const mockClient=`window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const filters=[];const q={select(){return q},eq(k,v){filters.push(['eq',k,v]);return q},neq(){return q},is(){return q},in(){return q},order(){return q},limit(){return q},range(){return q},or(){return q},upsert(){return q},update(){return q},then(a,b){return window.__db({table,filters}).then(a,b)}};return q},
 rpc:(name,args)=>window.__db({name,args,who:typeof state==='undefined'?null:state.who}),
 channel(){return {on(){return this},subscribe(cb){queueMicrotask(()=>cb?.('SUBSCRIBED'));return this}}},removeChannel(){},storage:{from:()=>({})}
})};`;
const norm=t=>String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toLowerCase();
function pedidoDb(id,cliente,fecha,extra={}){return {id,cliente,fecha,fecha_pedido:null,quien:'Oscar',direccion:'San Martín 123',notas:'',estado:'Pendiente',fecha_entrega:null,fecha_despacho:null,retiro:false,eliminado_en:null,eliminado_por:null,remito_hecho:false,creado_en:fecha+'T12:00:00+00:00',actualizado_en:'2026-11-20T10:00:00.000001+00:00',pedido_items:[{id:Number(String(id).replace(/\D/g,''))||1,producto:'Mozzarella',cantidad:2,orden:0},{id:900+(Number(String(id).replace(/\D/g,''))||1),producto:'Aceite',cantidad:1,orden:1}],...extra};}
function setup(opts={}){
 const db={pedidos:[pedidoDb('p1','Almacén del Centro','2026-11-20',{remito_hecho:true,fecha_entrega:'2026-11-21'}),pedidoDb('p2','La Esquina','2026-11-18',{estado:'Despachado',fecha_despacho:'2026-11-19',pedido_items:[{id:2,producto:'Mozzarella',cantidad:2,orden:0},{id:902,producto:'Pan nuevo',cantidad:1,orden:1}]}),pedidoDb('pj','Almacén del Centro','2026-07-10',{estado:'Despachado',fecha_despacho:'2026-07-12'}),pedidoDb('pe','Eliminado SA','2026-11-10',{eliminado_en:'2026-11-11T00:00:00+00:00'})],
  clientes:[{id:'c1',nombre:'Almacén del Centro',direccion:'San Martín 123',eliminado_en:null,version:'2026-11-01T10:00:00.000001+00:00'},{id:'c2',nombre:'La Esquina',direccion:'Mitre 50',eliminado_en:null,version:'2026-11-01T10:00:00.000001+00:00'},{id:'c3',nombre:'Viejo Cliente',direccion:'',eliminado_en:'2026-10-01T10:00:00+00:00',version:'2026-11-01T10:00:00.000001+00:00'}],
  productos:[{nombre:'Mozzarella',unidad:'unidad',activo:true},{nombre:'Aceite',unidad:'caja',activo:true}],cambios:[],ops:new Map(),llamadas:[],telefonos:{'almacen del centro':['5491155550000']}};
 if(opts.fusion){db.clientes.push({id:'c4',nombre:'Ernesto Prueba',direccion:'',observaciones:null,eliminado_en:null,version:'2026-11-01T10:00:00.000001+00:00'},{id:'c5',nombre:'Ernesto Prueba Don Ejemplo',direccion:'Ruta 5',observaciones:'Llamar antes',eliminado_en:null,version:'2026-11-01T10:00:00.000001+00:00'});db.pedidos.push(pedidoDb('e1','Ernesto Prueba','2026-11-05',{estado:'Despachado'}),pedidoDb('e2','Ernesto Prueba Don Ejemplo','2026-11-06',{estado:'Despachado'}));}
 for(let i=0;i<34;i++)db.pedidos.push(pedidoDb('r'+(100+i),'Relleno '+i,'2026-10-'+String(28-(i%27)).padStart(2,'0'),{estado:'Despachado',fecha_despacho:'2026-10-29'}));
 const ctl={fallar:false,perderRespuesta:false,colgar:false,tick:0};
 const ts=()=>'2026-11-20T15:00:'+String(10+(++ctl.tick)).padStart(2,'0')+'.000001+00:00';
 const efecha=p=>p.fecha_pedido||p.fecha;
 const fila=p=>({id:p.id,cliente:p.cliente,fecha:p.fecha,fecha_pedido:p.fecha_pedido,creado_en:p.creado_en,fecha_entrega:p.fecha_entrega,fecha_despacho:p.fecha_despacho,estado:p.estado,eliminado_en:p.eliminado_en,retiro:p.retiro,renglones:p.pedido_items.length,resumen:p.pedido_items.slice(0,3).map(i=>i.producto).join(', ')});
 const ficha=p=>({pedido:{id:p.id,cliente:p.cliente,direccion:p.direccion,notas:p.notas,quien:p.quien,fecha:p.fecha,fecha_pedido:p.fecha_pedido,creado_en:p.creado_en,fecha_entrega:p.fecha_entrega,fecha_despacho:p.fecha_despacho,estado:p.estado,retiro:p.retiro,eliminado_en:p.eliminado_en,version:p.actualizado_en},items:p.pedido_items.map(i=>({id:i.id,producto:i.producto,cantidad:i.cantidad,medida:null,fetear:false,sin_cuero:false})),armado:{remito_hecho:p.remito_hecho,controlado:false,cargado:false,etapa:null}});
 const cli=c=>({id:c.id,nombre:c.nombre,direccion:c.direccion,observaciones:c.observaciones||null,eliminado_en:c.eliminado_en,fusionado_en:c.fusionado_en||null,version:c.version,eliminado_por:null,creado_en:null});
 const err=m=>({error:{message:m}});
 async function request(q){
  if(q.name==='admin_bonif_ficha_sheet'){
   if(!['Oscar','Joaquin'].includes(q.who))return {error:{code:'42501',message:'Sin permiso'}};
   return {data:{edicion:'prueba',nombre:'Almacén del Centro',titular:'Almacén del Centro',reglas:[],acuerdos:(db.acuerdos||[]).filter(r=>r.cliente===q.args.p_cliente),
    lineas:[{producto:'Carne',tipo:'historial',porcentaje:5,lista:11050,cobrado:10497.5,fecha:'2026-11-20',documento:'Factura A 00001-00000123',fila:1},
    {producto:'Sin respaldo',tipo:'pendiente',nota:'Sin referencia verificada',fila:2}]}};
  }
  if(q.name==='admin_ac_estado')return {data:{fecha:new Date().toISOString(),revision:1,avisos:[]}};
  if(q.name==='admin_clientes_con_bonif')return {data:['c1']};
  if(q.table==='prep_cola'&&opts.reparto)return {data:[{pedido_id:'p1',etapa:'preparando',version:1}]};
  if(q.name==='admin_bonif_general')return {data:{edicion:'prueba',acuerdos:(db.acuerdos||[]).filter(r=>r.cliente===null)}};
  if(q.name==='admin_bonif_panel_guardar'){
   const a=q.args;
   const otras=(db.acuerdos||[]).filter(r=>r.cliente!==a.p_cliente||r.producto!==a.p_producto);
   const lista=a.p_lista,porcentaje=a.p_modo==='precio'?100*(1-a.p_valor/lista):a.p_valor;
   db.acuerdos=[...otras,{cliente:a.p_cliente,clave:norm(a.p_producto),producto:a.p_producto,modo:a.p_modo,iva:a.p_iva,lista,costo:a.p_costo,por_caja:a.p_por_caja,
    objetivo:a.p_modo==='precio'?a.p_valor:Math.round(lista*(1-porcentaje/100)*100)/100,porcentaje,version:a.p_version}];
   return {data:null};
  }
  if(q.name==='catalogo_aliases')return {data:{}};
  if(q.name==='notas_leer')return {data:[]};
  if(q.name==='catalogo_leer'){const m=new Map();for(const p of db.pedidos.filter(p=>!p.eliminado_en))for(const i of p.pedido_items){const k=i.producto.toLowerCase();if(!db.productos.some(x=>x.nombre.toLowerCase()===k))m.set(k,{clave:k,texto:i.producto,cliente:p.cliente,usos:1});}return {data:{productos:db.productos,pendientes:[...m.values()],decisiones:[]}};}
  if(q.name==='admin_bonif_clientes')return {data:db.clientes.filter(c=>!c.eliminado_en&&!c.fusionado_en).map(cli)};
  if(q.name==='admin_clientes_listar'){
   const a=q.args,n=k=>db.pedidos.filter(p=>!p.eliminado_en&&norm(p.cliente)===norm(k));
   return {data:db.clientes.filter(c=>(a.p_bajas||!c.eliminado_en)&&(!a.p_q||norm(c.nombre).includes(norm(a.p_q)))).map(c=>({...cli(c),fusionado_con:db.clientes.find(x=>x.id===c.fusionado_en)?.nombre||null,pedidos:n(c.nombre).length,ultimo_pedido:n(c.nombre).map(efecha).sort().at(-1)||null,telefonos:db.telefonos[norm(c.nombre)]||[]}))};
  }
  if(q.name==='admin_cliente_impacto'){const c=db.clientes.find(c=>c.id===q.args.p_id);return {data:{pedidos:db.pedidos.filter(p=>norm(p.cliente)===norm(c.nombre)).length,pedidos_fijos:1,app_notas:2,pedidos_a_cargar:0,whatsapp_contacts:1,whatsapp_client_review:0}};}
  if(['admin_cliente_guardar','admin_cliente_guardar_ubicacion'].includes(q.name)){
   const a=q.args;db.llamadas.push({f:'cliente',op:a.p_op,datos:a.p_datos});
   if(ctl.colgar)return new Promise(()=>{});
   if(db.ops.has(a.p_op))return {data:db.ops.get(a.p_op)};
   let c=db.clientes.find(c=>c.id===a.p_id);const antes=c?{...c}:null;
   if(c&&a.p_version!==c.version)return err('Otro cambio se guardó antes: recargá');
   if(a.p_datos.nombre&&db.clientes.some(x=>x.id!==a.p_id&&norm(x.nombre)===norm(a.p_datos.nombre)))return err('Ya existe un cliente con ese nombre');
   if(!c){c={id:a.p_id,nombre:'',direccion:'',eliminado_en:null};db.clientes.push(c);}
   if(a.p_datos.nombre&&antes&&antes.nombre!==a.p_datos.nombre)db.pedidos.forEach(p=>{if(norm(p.cliente)===norm(antes.nombre))p.cliente=a.p_datos.nombre;});
   Object.assign(c,a.p_datos,{version:ts()});if('observaciones' in a.p_datos)c.observaciones=a.p_datos.observaciones||null;const r=cli(c);db.ops.set(a.p_op,r);db.cambios.push({tabla:'clientes',registro:c.id,accion:antes?'editar':'crear',antes:antes&&{nombre:antes.nombre,direccion:antes.direccion},despues:a.p_datos,autor:q.who,en:ts()});
   if(ctl.fallar){ctl.fallar=false;return err('Sin conexión');}
   return {data:r};
  }
  if(q.name==='admin_cliente_fusion_impacto'){
   const o=db.clientes.find(c=>c.id===q.args.p_origen),d=db.clientes.find(c=>c.id===q.args.p_destino);
   return {data:{origen:cli(o),destino:cli(d),pedidos:db.pedidos.filter(p=>norm(p.cliente)===norm(o.nombre)).length,pedidos_fijos:1,app_notas:0,pedidos_a_cargar:0,whatsapp_contacts:1,whatsapp_client_review:0,agenda:'pasa_al_destino',decisiones:2,decision_origen:'atender',decision_destino:'pausa',decision_conserva:'destino',decision_reemplazada:true,excepciones:1,excepciones_reemplazadas:0}};
  }
  if(q.name==='admin_cliente_fusionar'){
   const a=q.args;db.llamadas.push({f:'fusion',op:a.p_op,origen:a.p_origen,destino:a.p_destino});
   if(ctl.colgar)return new Promise(()=>{});
   if(db.ops.has(a.p_op))return {data:db.ops.get(a.p_op)};
   const o=db.clientes.find(c=>c.id===a.p_origen),d=db.clientes.find(c=>c.id===a.p_destino);
   if(a.p_version_origen!==o.version||a.p_version_destino!==d.version)return err('Otro cambio se guardó antes: recargá');
   const movidos=db.pedidos.filter(p=>norm(p.cliente)===norm(o.nombre));movidos.forEach(p=>{p.cliente=d.nombre;});
   Object.assign(o,{eliminado_en:'2026-11-20T15:00:00+00:00',fusionado_en:d.id,version:ts()});d.version=ts();
   const r={destino:cli(d),origen:cli(o),actualizados:{pedidos:movidos.length},pedidos_movidos:movidos.map(p=>p.id)};db.ops.set(a.p_op,r);
   db.cambios.push({tabla:'clientes',registro:d.id,accion:'fusionar',antes:{origen:o.nombre},despues:{origen:o.nombre,actualizados:{pedidos:movidos.length}},autor:q.who,en:ts()});
   if(ctl.perderRespuesta){ctl.perderRespuesta=false;return err('Failed to fetch');}
   return {data:r};
  }
  if(q.name==='admin_cliente_baja'){
   const a=q.args;db.llamadas.push({f:'baja',op:a.p_op,baja:a.p_baja});
   if(db.ops.has(a.p_op))return {data:db.ops.get(a.p_op)};
   const c=db.clientes.find(c=>c.id===a.p_id);c.eliminado_en=a.p_baja?'2026-11-20T15:00:00+00:00':null;c.version=ts();const r=cli(c);db.ops.set(a.p_op,r);
   db.cambios.push({tabla:'clientes',registro:c.id,accion:a.p_baja?'baja':'restaurar',antes:null,despues:null,autor:q.who,en:ts()});return {data:r};
  }
  if(q.name==='admin_pedidos_buscar'){
   const a=q.args;let l=db.pedidos.filter(p=>(!a.p_q||norm(p.cliente).includes(norm(a.p_q)))&&(!a.p_desde||efecha(p)>=a.p_desde)&&(!a.p_hasta||efecha(p)<=a.p_hasta)&&(a.p_estado==='todos'||(a.p_estado==='Eliminado'?p.eliminado_en:!p.eliminado_en&&p.estado===a.p_estado)));
   l.sort((x,y)=>efecha(y).localeCompare(efecha(x))||y.id.localeCompare(x.id));
   if(a.p_cursor)l=l.filter(p=>efecha(p)<a.p_cursor.f||efecha(p)===a.p_cursor.f&&p.id<a.p_cursor.id);
   const page=l.slice(0,a.p_limite),mas=l.length>a.p_limite,last=page.at(-1);
   return {data:{filas:page.map(fila),hay_mas:mas,siguiente:mas?{f:efecha(last),id:last.id}:null}};
  }
  if(q.name==='admin_pedido_leer'){const p=db.pedidos.find(p=>p.id===q.args.p_id);return p?{data:ficha(p)}:err('El pedido no existe');}
  if(q.name==='admin_pedido_guardar'){
   const a=q.args;db.llamadas.push({f:'pedido',op:a.p_op,datos:a.p_datos});
   if(ctl.colgar){return new Promise(()=>{});}
   if(db.ops.has(a.p_op))return {data:db.ops.get(a.p_op)};
   if(ctl.fallar){ctl.fallar=false;return err('Sin conexión');}
   const p=db.pedidos.find(p=>p.id===a.p_id);if(a.p_version!==p.actualizado_en)return err('Otro cambio se guardó antes: recargá');
   const antes={...p};Object.assign(p,a.p_datos,{actualizado_en:ts()});
   if(['cliente','direccion','notas','fecha_entrega','retiro'].some(k=>k in a.p_datos))p.remito_hecho=false;
   const r=ficha(p);db.ops.set(a.p_op,r);db.cambios.push({tabla:'pedidos',registro:p.id,accion:'editar',antes:Object.fromEntries(Object.keys(a.p_datos).map(k=>[k,antes[k]])),despues:a.p_datos,autor:q.who,en:ts()});
   if(ctl.perderRespuesta){ctl.perderRespuesta=false;return err('Failed to fetch');}
   return {data:r};
  }
  if(q.name==='admin_cambios_leer')return {data:db.cambios.filter(c=>c.tabla===q.args.p_tabla&&c.registro===q.args.p_registro).reverse()};
  if(q.name)return {data:[]};
  if(q.table==='pedidos')return {data:structuredClone(db.pedidos)};
  if(q.table==='clientes')return {data:db.clientes.map(c=>({nombre:c.nombre,direccion:c.direccion,eliminado_en:c.eliminado_en,observaciones:c.observaciones||null}))};
  if(q.table==='productos')return {data:db.productos};
  return {data:[]};
 }
 return {db,ctl,request};
}
async function abrir(browser,s,who,viewport={width:1440,height:1000},device={}){
 const page=await browser.newPage({...device,viewport,serviceWorkers:'block'});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.errors=errors;
 await page.clock.install({time:new Date('2026-11-20T15:00:00Z')});
 await page.exposeFunction('__db',s.request);
 await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mockClient,contentType:'text/javascript'}));
 await page.route('https://**/*',r=>r.abort());
 await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 15:00:00 GMT'},body:''}));
 await page.goto(testURL);
 await expect(page.locator('#whoModal')).toHaveClass(/open/);
 await page.evaluate(async({w})=>{state.who=w;state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');
  const d=await sbGetAppData();state={...state,...d,who:w,pin:'ok'};mostrarApp();},{w:who});
 return page;
}
const panel=p=>p.locator('#admin-modal');
test('Historial de revisiones recupera huecos, bloquea hoy y conserva el punto de corte',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar',{width:1360,height:768});
 await p.evaluate(()=>{
  const orig=sb.from,log=[{id:'inicio',dia:'2026-10-31',estado:'Incompleto',creado:'2026-11-01T12:00:00Z',nota:'Reanudar en chat A',incidencias:1,chats:2,hallados:0}];
  sb.from=t=>!t.startsWith('marcial_comprobantes')&&t!=='comprobantes_revisiones'?orig(t):{select(){return this},order(){return this},range(){return {data:t==='comprobantes_revisiones'?log.slice():[]}},insert(r){log.unshift({...r,id:crypto.randomUUID(),creado:new Date().toISOString()});return this},single(){return {data:log[0]}}};
 });
 await p.evaluate(()=>goTab('comprobantes'));
 await p.locator('#cp-history').click();
 const h=p.locator('.reviews');
 await expect(h.locator('.review-days button')).toHaveCount(21);
 await expect(h.locator('article')).toContainText('Reanudar en chat A');
 await expect(h.locator('[data-day="2026-11-15"]')).toContainText('Control semanal');
 await shot(p,'historial-revisiones');
 await h.locator('[data-day="2026-11-20"]').click();await h.locator('.review-start').click();
 await expect(h.locator('option:has-text("Completo")').last()).toBeDisabled();
 await h.locator('select').selectOption({label:'Pendiente'});await h.locator('textarea').fill('Corte 12:00');
 await h.getByText('Guardar revisión').click();
 await expect(h.locator('.review-info')).toContainText('Guardado');
 await h.locator('[data-day="2026-11-20"]').click();await expect(h.locator('article')).toContainText('Corte 12:00');
 await h.locator('#rv-back').click();await expect(p.locator('#cp-new')).toBeVisible();
 expect(p.errors).toEqual([]);await p.close();
});
test('Comprobantes separa pendientes y protege el ID aunque se cambie la escritura',async({browser})=>{
 const page=await abrir(browser,setup(),'Oscar',{width:1360,height:768});
 await page.evaluate(()=>{
  const orig=sb.from, rows=['Almacén del Centro','La Esquina','Casa Norte','Panadería del Sol'].map((cliente,i)=>({registro:crypto.randomUUID(),cliente,importe:[185000,97200,126500,38900][i],moneda:'ARS',fecha:'2026-11-20',recibido:'2026-11-20',hora:'10:20',ordenante:['Martina Pérez','Lucas Sosa','Ana Silva','Pablo Díaz'][i],destinatario:'Distribuidora Marcial',transaccion:i===1?null:'001AB'+i,origen:'Banco Nación',destino:'Banco Santa Fe',chat:cliente,archivos:['ejemplo.pdf'],revisar:i===1}));
  sb.from=t=>t!=='marcial_comprobantes'?orig(t):{select(){return this},order(){return this},range(){return {data:rows.slice()}},update(values){this.values=values;return this},eq(k,v){if(k==='registro')this.id=v;return this},single(){const item=rows.find(r=>r.registro===this.id);Object.assign(item,this.values);return {data:item}}};
  sb.storage.from=()=>({download:async()=>({error:true})});
 });
 await page.locator('#pcNav .nav-mas').click();await abrirAcceso(page,'#pcNav [data-tab=comprobantes]');
 const d=page.locator('#cp-panel');
 await expect(d.locator('.row')).toHaveCount(4);
 await expect(d.locator('.stats')).toContainText('350.400,00');
 await shot(page,'comprobantes');
 await d.locator('[data-f=rev]').click();await expect(d.locator('.row')).toHaveCount(1);
 await d.locator('.row').click();
 await d.locator('#cp-edit').click();await d.locator('[name=transaccion]').fill('001 ab0');
 await d.getByText('Guardar y confirmar').click();await expect(d.locator('[role=alert]')).toContainText('ID ya registrado');
 // El ID es opcional: se confirma vacío.
 await expect(d.locator('label:has([name=transaccion])')).toContainText('(opcional)');
 await d.locator('[name=transaccion]').fill('');await d.getByText('Guardar y confirmar').click();
 await expect(d.locator('.stats')).toContainText('447.600,00');
 await d.locator('#cp-delete').click();await d.getByText('Mover a papelera',{exact:true}).click();
 await expect(d.locator('.stats')).toContainText('350.400,00');
 await d.locator('[data-f=trash]').click();await d.locator('.row').click();await d.locator('#cp-restore').click();
 await expect(d.locator('.stats')).toContainText('447.600,00');
 await d.locator('#cp-new').click();await shot(page,'comprobantes-alta');
 await d.locator('#cp-manual').click();
 await d.locator('#cp-cancel').click();
 await d.locator('[data-f=ok]').click();await d.locator('.row').first().click();await d.locator('#cp-edit').click();
 await d.getByText('Guardar por revisar').click();
 await expect(d.locator('.row').first()).toContainText('Por revisar');
 await d.locator('#cp-confirm').click();
 await expect(d.locator('.row').first()).toContainText('Confirmado');
 await page.keyboard.press('Escape');
 for(const width of [1440,1536,1920]){
  await page.setViewportSize({width,height:900});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect((await page.locator('#pcNav').boundingBox()).height).toBeLessThan(65);
 }
 await abrirAcceso(page,'#pcNav [data-tab=pedidos]');await expect(d).toBeHidden();
 expect(page.errors).toEqual([]);await page.close();
});

test('botón solo para Oscar y Joaquín; Productos sale de la navegación y vive en el panel',async({browser})=>{
 const s=setup();
 for(const [w,ve] of [['Oscar',true],['Joaquin',true],['Thiago',false],['Mateo',false]]){
  const page=await abrir(browser,s,w);
  if(w!=='Mateo')await page.locator('#pcNav .nav-mas').click();
  if(ve)await expect(page.locator('#adminBtn')).toBeVisible();else await expect(page.locator('#adminBtn')).toBeHidden();
  if(w!=='Oscar'){await page.close();continue;}
  await expect(page.locator('#pcNav [data-tab="productos"],#bottomNav [data-tab="productos"]')).toHaveCount(0);
  await expect(page.locator('#tab-productos')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>goTab('productos'));
  await expect(panel(page)).toBeVisible();await expect(page.locator('#adm-tab-productos')).toHaveAttribute('aria-selected','true');
  await expect(page.locator('#adminPanel #gestion-productos')).toBeVisible();
  const caja=await panel(page).boundingBox();expect(caja.width).toBeGreaterThan(1000);expect(caja.width).toBeLessThanOrEqual(1440);
  // Funciones del módulo existente dentro del panel
  await page.locator('#adm-productos [data-g="detectar"]').click();
  await expect(page.locator('#adm-productos .g-row')).not.toHaveCount(0);
  await page.locator('#adm-productos [data-g="nuevo-producto"]').click();
  await expect(page.locator('#gestion-modal')).toBeVisible();
  await page.keyboard.press('Escape');await expect(page.locator('#gestion-modal')).toHaveCount(0);await expect(panel(page)).toBeVisible();   // Escape cierra solo la ventana de arriba
  await shot(page,'admin-productos');
  await page.keyboard.press('Escape');await expect(panel(page)).toBeHidden();
  await expect(page.locator('#pcNav .nav-mas')).toBeFocused();
  expect(page.errors).toEqual([]);await page.close();
 }
 await abrir(browser,s,'Thiago').then(async page=>{await page.evaluate(()=>goTab('productos'));await expect(page.locator('#adminPanel')).not.toHaveClass(/open/);await page.close();});
});

test('bonificaciones de solo lectura en ficha administrativa, importes con IVA y rechazo sin rol',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Joaquin');
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-clientes').click();await page.locator('#adm-cli-lista .adm-fila').first().click();
 await page.locator('[data-vista-ficha=acuerdos]').click();
 const box=page.locator('#adm-cli-bonificaciones'),row=box.locator('tr').filter({hasText:'Carne'});
 await expect(box.locator('input,select,button')).toHaveCount(0);await expect(row).toContainText('5 %');
 await expect(row).toContainText('$ 10.497,50');
 await expect(row).toContainText('$ 11.050,00');
 await expect(box.locator('thead th').filter({hasText:'Respaldo'})).toHaveCount(0);
 await box.scrollIntoViewIfNeeded();await shot(page,'bonificaciones-admin');expect(page.errors).toEqual([]);await page.close();
 const denied=await abrir(browser,s,'Juan Marcos');await expect(denied.locator('#adminBtn')).toBeHidden();
 const r=await denied.evaluate(()=>sb.rpc('admin_bonif_ficha_sheet',{p_cliente:'c1'}));expect(r.error.code).toBe('42501');await expect(denied.locator('#adm-cli-bonificaciones')).toHaveCount(0);await expect(denied.locator('[data-ficha-nombre]')).toHaveCount(0);await denied.close();
});

test('bonificaciones desde Precios, ganancia sobre costo y ficha de consulta',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Oscar');
 await page.evaluate(()=>{goTab('pedidos');openPedidoDetail('p1');});
 await page.locator('#detailBody [data-ficha-nombre]').click();
 await expect(page.locator('#adm-ficha-h')).toHaveText('Almacén del Centro');
 const box=page.locator('#adm-bonificaciones');
 await page.locator('[data-vista-ficha=acuerdos]').click();
 await expect(page.locator('#adm-cli-bonificaciones')).toContainText('10.497,50');
 await expect(page.locator('#adminPanel #adm-tab-precios,#adminPanel #adm-tab-bonificaciones')).toHaveCount(0);
 await page.evaluate(()=>{AdminUI.cerrar();closeModal('detailModal');});
 await abrirAcceso(page,'#pcNav [data-tab=tarifas]');
 await page.locator('[data-tar=bonificaciones]').click();
 await page.setViewportSize({width:1360,height:768});
 const row=box.locator('tr').filter({hasText:'Carne'});
 await row.locator('[data-col=costo]').fill('8000');
 await row.locator('[data-col=caja]').check();
 await row.locator('[data-col=iva]').selectOption('10.5');
 await row.locator('[data-col=bonif]').fill('15');await expect(row.locator('[data-col=precio]')).toHaveValue('9.392,50');
 await row.locator('[data-col=precio]').fill('9.945,00');
 await expect(row.locator('[data-col=bonif]')).toHaveValue('10');
 await expect(row.locator('[data-col=lista]')).toHaveValue('11.050,00');
 await box.getByRole('button',{name:'Guardar cambios'}).click();
 await expect(box.getByRole('status')).toHaveText('Cambios guardados.');
 await expect(row.locator('[data-valor=ganancia]')).toHaveText('$ 1.945,00');
 await expect(row.locator('[data-valor=margen]')).toHaveText('24,31 %');
 expect(s.db.acuerdos[0].costo).toBe(8000);
 await shot(page,'bonificaciones-panel');
 expect(s.db.acuerdos[0].objetivo).toBe(9945);expect(s.db.acuerdos[0].lista).toBe(11050);
 await box.locator('.bc-desde').click();await box.locator('.bc-modos button').last().click();
 await box.locator('.bc-alta input').fill('Queso por caja');await box.locator('.bc-alta button').click();
 const nueva=box.locator('tr').filter({hasText:'Queso por caja'});
 await nueva.locator('[data-col=lista]').fill('20000');await nueva.locator('[data-col=bonif]').fill('12,5');await nueva.locator('[data-col=iva]').selectOption('21');
 await box.getByRole('button',{name:'Guardar cambios'}).click();await expect(box.getByRole('status')).toHaveText('Cambios guardados.');
 for(const id of ['c2','c1']){
  await box.locator('.bc-buscar input').first().fill(id==='c2'?'Mitre':'');
  await expect(box.locator('.bc-buscar select')).toHaveValue(id);
  await expect(box.locator('.bc-grilla')).toBeVisible();
  if(id==='c2')await expect(nueva).toHaveCount(0);else await expect(nueva.locator('[data-col=precio]')).toHaveValue('17.500,00');
 }
 await expect(row.locator('[data-col=caja]')).toBeChecked();
 await box.locator('[data-general]').click();
 await expect(box.locator('.bc-titulo h3')).toHaveText('General');
 await abrirAcceso(page,'#adminBtn');
 await page.locator('#adm-tab-clientes').click();
 await page.locator('#adm-cli-lista .adm-fila').filter({hasText:'Almacén del Centro'}).first().click();
 await page.locator('[data-vista-ficha=acuerdos]').click();
 await expect(page.locator('#adm-cli-bonificaciones')).toContainText('9.945,00');
 await page.locator('#adm-cli-con-bonif').check();
 await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(1);
 await expect(page.locator('#adm-cli-lista')).toContainText('Almacén del Centro');
 expect(page.errors).toEqual([]);await page.close();
});

test('bonificaciones vinculadas mantienen el porcentaje al cambiar la hoja 1',async({browser})=>{
 const s=setup(),base=s.request;let hora='2026-12-17T15:00:00Z';
 const acuerdo={cliente:'c1',producto:'Carne',lista:10000,objetivo:9200,porcentaje:8,costo:7700,iva:10.5,modo:'porcentaje',lista_origen:'C1 · Carne · kg'};
 s.db.acuerdos=[acuerdo];
 s.request=q=>q.name==='admin_bonif_estado_lista'?{data:hora}:base(q);
 const page=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(page,'#pcNav [data-tab=tarifas]');await page.locator('[data-tar=bonificaciones]').click();
 const box=page.locator('#adm-bonificaciones'),row=box.locator('tr').filter({hasText:'Carne'});
 await expect(row.locator('.bc-origen')).toContainText('Hoja 1');
 await expect(row.locator('[data-col=iva],[data-col=costo],[data-col=lista]')).toHaveCount(0);
 await expect(row.locator('[data-valor=iva]')).toHaveText('10,5 %');
 await expect(box.locator('.bc-sincro')).toContainText('12:00');
 await shot(page,'bonif-viva');
 acuerdo.lista=12000;acuerdo.objetivo=11040;hora='2026-12-17T15:05:00Z';
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(row.locator('[data-col=precio]')).toHaveValue('11.040,00');
 await expect(row.locator('[data-col=bonif]')).toHaveValue('8');
 await row.locator('[data-col=bonif]').fill('10');
 await expect(row.locator('[data-col=precio]')).toHaveValue('10.800,00');
 hora='2026-12-17T15:10:00Z';
 await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
 await expect(box.locator('.bc-sincro')).toContainText('pendiente');
 await expect(row.locator('[data-col=bonif]')).toHaveValue('10');
 expect(page.errors).toEqual([]);await page.close();
});

for(const escenario of ['sin llegada','solo llegada','sin entrega','sin cobro','con cobro']){
test('Reparto móvil · cliente sin acceso a ficha · '+escenario,async({browser})=>{
 const s=setup({reparto:true}),base=s.request;
 const viaje={id:'viaje-1',estado:'En la calle',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const pendiente=['sin llegada','solo llegada'].includes(escenario);
 const parada={pos:1,pedido:'p1',cliente:'Almacén del Centro',direccion:'Calle 123',
  llegada:pendiente?null:'2026-11-20T12:00:00Z',instruccion:'Cobrar',
  items:[{id:1,cantidad:1,producto:'Queso'}],bajas:{1:{n:1}},cargas:{}};
 let cobro=escenario==='con cobro';
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.ruta':true,
   'reparto.llegar':escenario!=='sin llegada','reparto.entregar':!pendiente&&escenario!=='sin entrega',
   'reparto.cobrar':cobro}};
  if(q.name==='marcial_viajes'){
   if(q.args.x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(q.args.x.a==='detalle')return {data:{...viaje,paradas:[parada]}};
  }
  return base(q);
 };
 const page=await abrir(browser,s,'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 await page.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
 const tarjeta=page.locator('#tab-reparto');
 await expect(tarjeta).toContainText('Almacén del Centro');
 await expect(tarjeta.locator('[data-a2=llegue]')).toHaveCount(escenario==='solo llegada'?1:0);
 await expect(tarjeta.locator('[data-a2=entrega]')).toHaveCount(escenario==='con cobro'?1:0);
 if(escenario==='sin entrega')await expect(tarjeta).toContainText('Solo lectura');
 if(escenario==='sin cobro')await expect(tarjeta).toContainText('Cobro pendiente');
 if(cobro){
  await expect(tarjeta.locator('[data-a2=pago]').first()).toBeVisible();
  cobro=false;
  await page.evaluate(()=>PuestosMarcial.actualizar());
  await expect(tarjeta).toContainText('Cobro pendiente');
 }
 await expect(tarjeta.locator('[data-a2=pago]')).toHaveCount(0);
 await expect(tarjeta.locator('[data-ficha-nombre]')).toHaveCount(0);
 expect(page.errors).toEqual([]);await page.close();
});
}

test('Escape, fondo y foco del panel',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Joaquin');
 await abrirAcceso(page,'#adminBtn');await expect(panel(page)).toBeVisible();
 await expect(page.locator('#adm-tab-productos')).toBeFocused();
 await page.keyboard.press('Tab');for(let i=0;i<30;i++)await page.keyboard.press('Tab');
 expect(await page.evaluate(()=>document.getElementById('admin-modal').contains(document.activeElement))).toBe(true);   // el foco queda atrapado
 await page.locator('#adm-tab-productos').focus();await page.keyboard.press('ArrowRight');await expect(page.locator('#adm-tab-clientes')).toHaveAttribute('aria-selected','true');
 await page.locator('#adminPanel').click({position:{x:4,y:4}});await expect(panel(page)).toBeHidden();await expect(page.locator('#pcNav .nav-mas')).toBeFocused();
 await abrirAcceso(page,'#adminBtn');await page.locator('[data-adm="cerrar"]').click();await expect(panel(page)).toBeHidden();
 await page.close();
});

test('Historial: buscar, cargar más, corregir fecha, reintento con el mismo op sin duplicar y seguimiento',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Oscar');
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-historial').click();
 await expect(page.locator('#adm-his-lista .adm-fila')).toHaveCount(30);
 await expect(page.locator('#adm-his-lista')).toContainText('Pidió el 20/11/2026 · Cargado el 20/11/2026');
 await page.locator('[data-adm="his-mas"]').click();
 await expect(page.locator('#adm-his-lista .adm-fila')).toHaveCount(38);   // 4 + 34 en total, sin repetir
 await expect(page.locator('[data-adm="his-mas"]')).toHaveCount(0);
 const ids=await page.locator('#adm-his-lista .adm-fila').evaluateAll(l=>l.map(x=>x.dataset.id));expect(new Set(ids).size).toBe(ids.length);
 // Filtros: pedidos viejos (julio) y búsqueda sin tildes
 await page.locator('#adm-his-q').fill('almacen');await expect(page.locator('#adm-his-lista .adm-fila')).toHaveCount(2);
 await page.locator('#adm-his-desde').fill('2026-07-01');await page.locator('#adm-his-hasta').fill('2026-07-31');
 await expect(page.locator('#adm-his-lista .adm-fila')).toHaveCount(1);await expect(page.locator('#adm-his-lista')).toContainText('Cargado el 10/07/2026');
 await page.locator('#adm-his-desde').fill('');await page.locator('#adm-his-hasta').fill('');await page.locator('#adm-his-est').selectOption('Pendiente');
 await expect(page.locator('#adm-his-lista .adm-fila')).toHaveCount(1);
 await page.locator('#adm-his-lista .adm-fila').click();
 await expect(page.locator('#adm-ped-form')).toBeVisible();
 await expect(page.locator('#adm-ped-form')).toContainText('Cargado el 20/11/2026 · registrado en la app');
 await expect(page.locator('#adm-ped-form')).toContainText('Para cambiar productos');
 // Campos que dispara el trigger avisan del remito
 await page.locator('[name="notas"]').fill('Dejar en la puerta');await expect(page.locator('#adm-ped-aviso')).toBeVisible();await expect(page.locator('#adm-ped-aviso')).toContainText('remito hecho');
 await page.locator('[name="notas"]').fill('');await expect(page.locator('#adm-ped-aviso')).toBeHidden();
 // Fue el día anterior; el primer intento falla con la respuesta perdida, el reintento reutiliza el mismo op
 await page.locator('[data-adm="ayer"]').click();await expect(page.locator('#adm-fp')).toHaveValue('2026-11-19');
 await expect(page.locator('#adm-ped-aviso')).toBeHidden();   // la fecha real no desmarca nada
 await shot(page,'admin-historial');
 s.ctl.perderRespuesta=true;await page.locator('#adm-ped-guardar').click();
 await expect(page.locator('#adm-ped-msg')).toContainText('Sin conexión');await expect(page.locator('#adm-ped-guardar')).toHaveText('Reintentar');
 expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('adm_borr_pedidos_p1')).fecha_pedido)).toBe('2026-11-19');   // borrador conservado
 await expect(page.locator('#adm-fp')).toHaveValue('2026-11-19');
 await page.locator('#adm-ped-guardar').click();
 await expect(page.locator('#adm-ped-msg')).toHaveText('Guardado.');
 const llam=s.db.llamadas.filter(l=>l.f==='pedido');expect(llam).toHaveLength(2);expect(llam[1].op).toBe(llam[0].op);
 expect(s.db.cambios.filter(c=>c.tabla==='pedidos')).toHaveLength(1);
 expect(s.db.pedidos.find(p=>p.id==='p1').fecha_pedido).toBe('2026-11-19');expect(s.db.pedidos.find(p=>p.id==='p1').remito_hecho).toBe(true);
 await expect(page.locator('#adm-his-lista .adm-fila').first()).toContainText('Pidió el 19/11/2026 (corregida) · Cargado el 20/11/2026');
 await expect(page.locator('#adm-ped-hist')).toContainText('Fecha del pedido: — → 19/11/2026');
 // La app ya lo ve sin F5 y el seguimiento usa la fecha real
 const r=await page.evaluate(()=>{const p=state.pedidos.find(x=>x.id==='p1');const c=SegClientes.calcular(state.pedidos.concat([{id:'x',cliente:'Almacén del Centro',fecha:'2026-11-12',fechaDespacho:'2026-11-12',estado:'Despachado',items:[]}]),hoyArg()).clientes.find(c=>c.nombre==='Almacén del Centro');return {fp:p.fechaPedido,ultimo:r0(c)};function r0(c){return c&&c.ultimo;}});
 expect(r.fp).toBe('2026-11-19');expect(r.ultimo).toBe('2026-11-19');
 // Un nuevo guardado cambia el op (otro intento)
 await page.locator('#adm-ped-form [name="fecha_pedido"]').fill('2026-11-18');await page.locator('#adm-ped-guardar').click();await expect(page.locator('#adm-ped-msg')).toHaveText('Guardado.');
 const l3=s.db.llamadas.filter(l=>l.f==='pedido');expect(l3[2].op).not.toBe(l3[0].op);
 // Fecha inválida (posterior a la carga) no se envía
 await page.locator('#adm-ped-form [name="fecha_pedido"]').evaluate(i=>{i.value='2026-11-21';i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));});
 await page.locator('#adm-ped-guardar').click();await expect(page.locator('#adm-ped-msg')).toContainText('posterior al día de carga');expect(s.db.llamadas.filter(l=>l.f==='pedido')).toHaveLength(3);
 // Despachado: solo la fecha es editable; eliminado: nada
 await page.locator('#adm-his-q').fill('');await page.locator('#adm-his-est').selectOption('Despachado');await page.locator('#adm-his-lista .adm-fila',{hasText:'La Esquina'}).click();
 await expect(page.locator('#adm-ped-form [name="cliente"]')).toBeDisabled();await expect(page.locator('#adm-ped-form [name="notas"]')).toBeDisabled();await expect(page.locator('#adm-fp')).toBeEnabled();
 await page.locator('#adm-his-est').selectOption('Eliminado');await page.locator('#adm-his-lista .adm-fila').click();
 await expect(page.locator('#adm-fp')).toBeDisabled();await expect(page.locator('#adm-ped-guardar')).toBeDisabled();
 expect(page.errors).toEqual([]);await page.close();
});

test('Historial: guardado sin respuesta no queda «Guardando…» y se reintenta',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Joaquin');
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-historial').click();
 await page.locator('#adm-his-lista .adm-fila').first().click();await page.locator('[data-adm="ayer"]').click();
 s.ctl.colgar=true;await page.locator('#adm-ped-guardar').click();
 await expect(page.locator('#adm-ped-guardar')).toBeDisabled();await expect(page.locator('#adm-ped-guardar')).toHaveText('Guardando…');
 await page.clock.fastForward(21000);
 await expect(page.locator('#adm-ped-msg')).toContainText('demoró demasiado');await expect(page.locator('#adm-ped-guardar')).toHaveText('Reintentar');await expect(page.locator('#adm-ped-guardar')).toBeEnabled();
 s.ctl.colgar=false;await page.locator('#adm-ped-guardar').click();await expect(page.locator('#adm-ped-msg')).toHaveText('Guardado.');
 const l=s.db.llamadas.filter(x=>x.f==='pedido');expect(l).toHaveLength(2);expect(l[1].op).toBe(l[0].op);expect(s.db.cambios.filter(c=>c.tabla==='pedidos')).toHaveLength(1);
 await page.close();
});

test('Clientes: lista, ficha, renombre con confirmación, baja, restaurar y alta',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Oscar');
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-clientes').click();
 await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(2);await expect(page.locator('#adm-cli-lista')).not.toContainText('Viejo Cliente');
 await expect(page.locator('#adm-cli-lista .adm-fila').first()).toContainText('2 pedidos · Último 20/11/2026');
 await page.locator('#adm-cli-bajas').check();await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(3);await expect(page.locator('#adm-cli-lista')).toContainText('De baja');
 await page.locator('#adm-cli-bajas').uncheck();await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(2);
 await page.locator('#adm-cli-q').fill('alma');await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(1);
 await page.locator('#adm-cli-lista .adm-fila').click();
 await expect(page.locator('#adm-cli-ficha')).toContainText('5491155550000');await expect(page.locator('#adm-cli-ficha')).toContainText('Teléfono de WhatsApp vinculado');
 // Cambiar la dirección exige confirmar el pin antes de guardar.
 await page.locator('#adm-cli-form [name="direccion"]').fill('Belgrano 9');await page.locator('#adm-cli-guardar').click();
 const ubicacion=page.locator('.uc-dialog');await expect(ubicacion).toBeVisible();
 expect(s.db.clientes[0].direccion).toBe('San Martín 123');
 const mapa=await ubicacion.locator('.uc-mapa').boundingBox();await page.mouse.click(mapa.x+mapa.width*.5,mapa.y+mapa.height*.5);
 await ubicacion.getByRole('button',{name:'Confirmar ubicación'}).click();
 await expect(page.locator('#adm-cli-msg')).toHaveText('Guardado.');await expect(page.locator('#adm-confirm')).toBeHidden();
 // Renombre: confirmación con cuántos registros se actualizan
 await page.locator('#adm-cli-form [name="nombre"]').fill('Almacén Central');await page.locator('#adm-cli-guardar').click();
 await expect(page.locator('#adm-confirm')).toBeVisible();await expect(page.locator('#adm-confirm')).toContainText('2 pedidos');await expect(page.locator('#adm-confirm')).toContainText('2 notas');await expect(page.locator('#adm-confirm')).toContainText('1 pedido fijo');
 await shot(page,'admin-clientes');
 await page.keyboard.press('Escape');await expect(page.locator('#adm-confirm')).toBeHidden();await expect(panel(page)).toBeVisible();   // Escape cancela solo la confirmación
 expect(s.db.llamadas.filter(l=>l.f==='cliente')).toHaveLength(1);
 await page.locator('#adm-cli-guardar').click();await page.locator('[data-adm="c-ok"]').click();
 await expect(page.locator('#adm-cli-msg')).toHaveText('Guardado.');
 expect(s.db.clientes.find(c=>c.id==='c1').nombre).toBe('Almacén Central');
 await expect(page.locator('#adm-cli-lista .adm-fila')).toContainText('Almacén Central');
 expect(await page.evaluate(()=>state.clientes.map(c=>c.n))).toContain('Almacén Central');expect(await page.evaluate(()=>state.clientes.map(c=>c.n))).not.toContain('Almacén del Centro');
 expect(await page.evaluate(()=>state.pedidos.filter(p=>p.cliente==='Almacén Central').length)).toBe(2);
 await expect(page.locator('#adm-cli-hist')).toContainText('Nombre: Almacén del Centro → Almacén Central');
 // Nombre repetido: error del servidor, sin cambios
 await page.locator('#adm-cli-form [name="nombre"]').fill('la esquina');await page.locator('#adm-cli-guardar').click();await page.locator('[data-adm="c-ok"]').click();
 await expect(page.locator('#adm-cli-msg')).toContainText('Ya existe un cliente con ese nombre');
 await page.locator('#adm-cli-form [name="nombre"]').fill('Almacén Central');
 // Baja con confirmación; restaurar sin
 await page.locator('[data-adm="cli-baja"]').click();await expect(page.locator('#adm-confirm')).toContainText('No se borra nada');await page.locator('[data-adm="c-ok"]').click();
 await expect(page.locator('#adm-cli-ficha')).toContainText('De baja');
 expect(await page.evaluate(()=>state.clientes.map(c=>c.n))).not.toContain('Almacén Central');expect(await page.evaluate(()=>state.clientesBaja.map(c=>c.n))).toContain('Almacén Central');
 expect(s.db.pedidos.filter(p=>p.cliente==='Almacén Central')).toHaveLength(2);   // los pedidos siguen
 await page.locator('[data-adm="cli-restaurar"]').click();await expect(page.locator('#adm-confirm')).toBeHidden();
 await expect(page.locator('#adm-cli-ficha [data-adm="cli-baja"]')).toBeVisible();
 expect(await page.evaluate(()=>state.clientes.map(c=>c.n))).toContain('Almacén Central');
 // Alta: el id se genera una vez; si falla, se reintenta con el mismo id y op
 await page.locator('[data-adm="cli-nuevo"]').click();await page.locator('#adm-cli-form [name="nombre"]').fill('Cliente Nuevo');
 s.ctl.fallar=true;await page.locator('#adm-cli-guardar').click();await expect(page.locator('#adm-cli-msg')).toContainText('Sin conexión');await expect(page.locator('#adm-cli-guardar')).toHaveText('Reintentar');
 await page.locator('#adm-cli-guardar').click();await expect(page.locator('#adm-cli-msg')).toHaveText('Guardado.');
 const lc=s.db.llamadas.filter(l=>l.f==='cliente').slice(-2);expect(lc[1].op).toBe(lc[0].op);expect(s.db.clientes.filter(c=>c.nombre==='Cliente Nuevo')).toHaveLength(1);
 expect(await page.evaluate(()=>state.clientes.map(c=>c.n))).toContain('Cliente Nuevo');
 expect(page.errors).toEqual([]);await page.close();
});

test('seguimiento: un cliente de baja no figura salvo que pida de nuevo',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Oscar');
 await page.evaluate(()=>goTab('clientes'));await expect(page.locator('#tab-clientes')).toHaveClass(/active/);
 const nombres=()=>page.evaluate(()=>{SegUI.invalidar();SegUI.render();return (SegUI._estado.calc?.clientes||[]).map(c=>c.nombre).sort();});
 await expect.poll(nombres).toEqual(expect.arrayContaining(['Almacén del Centro','La Esquina']));
 // La Esquina: último pedido 18/11, anterior a la baja → fuera. Almacén del Centro: tiene un pedido del 20/11, posterior a la baja → sigue.
 await page.evaluate(()=>{state.clientesBaja=[{n:'La Esquina',baja:'2026-11-19'},{n:'Almacén del Centro',baja:'2026-11-19'}];});
 const n=await nombres();expect(n).not.toContain('La Esquina');expect(n).toContain('Almacén del Centro');
 await page.evaluate(()=>{state.clientesBaja=[];});expect(await nombres()).toContain('La Esquina');
 // Un pedido con fecha real corregida anterior a la baja deja de «volver»
 await page.evaluate(()=>{state.clientesBaja=[{n:'Almacén del Centro',baja:'2026-11-19'}];state.pedidos.find(p=>p.id==='p1').fechaPedido='2026-11-18';});
 expect(await nombres()).not.toContain('Almacén del Centro');
 expect(page.errors).toEqual([]);await page.close();
});

test('celular 390px: pantalla completa, lista y ficha de a una',async({browser})=>{
 const s=setup(),page=await abrir(browser,s,'Oscar',{width:390,height:844});
 await abrirAcceso(page,'#adminBtn');
 const c=await panel(page).boundingBox();expect(Math.round(c.width)).toBe(390);expect(Math.round(c.height)).toBe(844);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBe(true);
 await page.locator('#adm-tab-historial').click();
 await expect(page.locator('#adm-his-ficha')).toBeHidden();
 await page.locator('#adm-his-lista .adm-fila').first().click();
 await expect(page.locator('#adm-his-lista')).toBeHidden();await expect(page.locator('#adm-ped-form')).toBeVisible();
 expect(await page.evaluate(()=>{const m=document.getElementById('admin-modal');return [...m.querySelectorAll('*')].every(e=>e.getBoundingClientRect().right<=m.getBoundingClientRect().right+1||getComputedStyle(e).position==='absolute');})).toBe(true);
 await shot(page,'admin-movil');
 await page.locator('[data-adm="his-volver"]').click();await expect(page.locator('#adm-his-lista')).toBeVisible();
 await page.locator('#adm-tab-clientes').click();await page.locator('#adm-cli-lista .adm-fila').first().click();await expect(page.locator('#adm-cli-form')).toBeVisible();
 await page.locator('[data-adm="cerrar"]').click();await expect(panel(page)).toBeHidden();
 expect(page.errors).toEqual([]);await page.close();
});

test('Clientes: observación visible en la ficha del seguimiento y fusión con vista previa, error y reintento',async({browser})=>{
 const s=setup({fusion:true}),base=s.request;s.request=async q=>q.name==='seg_es_editor'?{data:true}:q.name==='seg_yo'?{error:{code:'PGRST202',message:'Could not find the function public.seg_yo'}}:base(q); // la ficha se abre solo a quien puede usar el seguimiento
 const page=await abrir(browser,s,'Oscar');
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-clientes').click();
 // Observación: se guarda, se ve en la ficha del seguimiento (solo lectura) y se puede borrar
 await page.locator('#adm-cli-q').fill('almacén');await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(1);await page.locator('#adm-cli-lista .adm-fila').click();
 await page.locator('#adm-cli-form [name="observaciones"]').fill('Cierra los lunes');await page.locator('#adm-cli-guardar').click();await expect(page.locator('#adm-cli-msg')).toHaveText('Guardado.');
 expect(s.db.clientes.find(c=>c.id==='c1').observaciones).toBe('Cierra los lunes');
 await expect(page.locator('#adm-cli-hist')).toContainText('Observación: — → Cierra los lunes');
 expect(await page.evaluate(()=>state.clientes.find(c=>c.n==='Almacén del Centro').obs)).toBe('Cierra los lunes');
 await page.locator('[data-adm="cerrar"]').click();
 await page.evaluate(()=>goTab('clientes'));await expect(page.locator('#tab-clientes')).toHaveClass(/active/);
 await page.evaluate(()=>{SegUI.invalidar();SegUI.render();SegUI.verCliente('Almacén del Centro');});
 await expect(page.locator('#cl-ficha .cl-nota')).toContainText('Cierra los lunes');
 await shot(page,'fusion-ficha-observacion');
 await page.evaluate(()=>SegUI.cerrarVentanas());
 // Fusión
 await abrirAcceso(page,'#adminBtn');await page.locator('#adm-tab-clientes').click();
 await page.locator('#adm-cli-q').fill('ernesto prueba');await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(2);
 await page.locator('#adm-cli-lista .adm-fila',{hasText:'Don Ejemplo'}).click();
 await page.locator('#adm-cli-form [name="direccion"]').fill('Ruta 5 km 3');
 await page.locator('[data-adm="cli-fusionar"]').click();await expect(page.locator('#adm-cli-msg')).toContainText('Guardá o descartá');
 await page.locator('#adm-cli-form [name="direccion"]').fill('Ruta 5');
 await page.locator('[data-adm="cli-fusionar"]').click();
 await expect(page.locator('#adm-fusion')).toBeVisible();await expect(page.locator('#adm-fu-q')).toBeFocused();
 await expect(page.locator('#adm-fu-lista .adm-fila')).toHaveCount(3);await page.locator('#adm-fu-q').fill('ernesto');await expect(page.locator('#adm-fu-lista .adm-fila')).toHaveCount(1);   // excluye al mismo cliente
 await expect(page.locator('#adm-fusion [data-adm="fu-ok"]')).toBeDisabled();
 await page.locator('#adm-fu-lista .adm-fila').click();
 await expect(page.locator('#adm-fu-impacto')).toContainText('1 pedido');await expect(page.locator('#adm-fu-impacto')).toContainText('1 contacto de WhatsApp');await expect(page.locator('#adm-fu-impacto')).toContainText('se conserva la de');
 await expect(page.locator('#adm-fusion [data-adm="fu-ok"]')).toBeDisabled();   // falta la confirmación explícita
 // El nombre que queda: invertir
 await page.locator('#adm-fu-r-otro').check();await expect(page.locator('#adm-fu-impacto')).toContainText('«Ernesto Prueba»');
 await page.locator('#adm-fu-r-actual').check();await expect(page.locator('#adm-fu-impacto')).toContainText('«Ernesto Prueba Don Ejemplo»');
 await page.locator('#adm-fu-entiendo').check();await expect(page.locator('#adm-fusion [data-adm="fu-ok"]')).toBeEnabled();
 await shot(page,'fusion-ventana');
 // Escape cierra solo la sub-ventana
 await page.keyboard.press('Escape');await expect(page.locator('#adm-fusion')).toBeHidden();await expect(panel(page)).toBeVisible();
 await page.locator('[data-adm="cli-fusionar"]').click();await page.locator('#adm-fu-q').fill('ernesto');await expect(page.locator('#adm-fu-lista .adm-fila')).toHaveCount(1);await page.locator('#adm-fu-lista .adm-fila').click();await page.locator('#adm-fu-entiendo').check();
 // Primer intento: la respuesta se pierde pero el servidor lo aplicó; el reintento usa el mismo op y no duplica
 s.ctl.perderRespuesta=true;await page.locator('#adm-fu-ok').click();
 await expect(page.locator('#adm-fu-msg')).toContainText('Sin conexión');await expect(page.locator('#adm-fu-ok')).toHaveText('Reintentar');
 await page.locator('#adm-fu-ok').click();
 await expect(page.locator('#adm-fusion')).toBeHidden();
 const fl=s.db.llamadas.filter(l=>l.f==='fusion');expect(fl).toHaveLength(2);expect(fl[1].op).toBe(fl[0].op);expect(s.db.cambios.filter(c=>c.accion==='fusionar')).toHaveLength(1);
 // Quedó la ficha del cliente que se conserva, con el historial; el otro, fuera de la lista y de la app
 await expect(page.locator('#adm-ficha-h')).toHaveText('Ernesto Prueba Don Ejemplo');await expect(page.locator('#adm-cli-lista .adm-fila')).toHaveCount(1);
 await expect(page.locator('#adm-cli-hist')).toContainText('Fusionó «Ernesto Prueba» en este cliente');
 expect(s.db.pedidos.filter(p=>p.cliente==='Ernesto Prueba Don Ejemplo')).toHaveLength(2);
 const nom=await page.evaluate(()=>state.clientes.map(c=>c.n));expect(nom).not.toContain('Ernesto Prueba');expect(nom).toContain('Ernesto Prueba Don Ejemplo');
 expect(await page.evaluate(()=>state.pedidos.filter(p=>p.cliente==='Ernesto Prueba Don Ejemplo').length)).toBe(2);
 await page.locator('#adm-cli-bajas').check();await expect(page.locator('#adm-cli-lista')).toContainText('Fusionado con Ernesto Prueba Don Ejemplo');
 await page.locator('#adm-cli-lista .adm-fila',{hasText:'Fusionado con'}).click();await expect(page.locator('#adm-cli-form [name="nombre"]')).toBeDisabled();await expect(page.locator('[data-adm="cli-restaurar"]')).toHaveCount(0);
 expect(page.errors).toEqual([]);await page.close();
});
test('Permisos detallados y doble confirmación',async({browser})=>{
 const s=setup(),base=s.request;
 const catalogo={},detalle={};
 for(const sufijo of ['','_opciones']){
  const sql=fs.readFileSync('supabase/migrations/20261214_puestos'+sufijo+'.sql','utf8');
  for(const [,k,t,b,ayuda] of sql.matchAll(/\('([a-z_]+\.[a-z_]+)','([^']+)'(?:,'([^']*)','([^']*)')?\)/g)){
    catalogo[k]=t;detalle[k]={base:b,ayuda,sensible:k==='puestos.administrar'};
  }
 }
 const modelo={version:1,catalogo,detalle,puestos:[{id:'a',nombre:'Administrador',reglas:{'puestos.administrar':true}}],
 usuarios:[{id:'m',nombre:'Oscar',admin:true,puesto:'a',excepciones:{}}]};
 let guardado;
 s.request=async q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'puestos.administrar':true}};
  if(q.name==='marcial_panel_puestos')return {data:modelo};
  if(q.name==='marcial_revisar_accesos')return {data:{token:'prueba',cambios:[{titulo:catalogo['puestos.administrar'],valor:false}]}};
  if(q.name==='marcial_guardar_puesto'){guardado=q.args;return {data:2}}
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const root=p.locator('#adm-puestos');
 await expect(root.getByRole('switch',{name:'Ubicaciones de clientes'})).toBeVisible();
 await shot(p,'permisos');
 await root.getByRole('searchbox').fill('administrar puestos');
 await root.getByRole('switch',{name:catalogo['puestos.administrar']}).click();
 await root.getByRole('button',{name:'Guardar cambios'}).click();
 await p.getByText('Revisé los cambios').click();
 const ok=p.getByText('Confirmar y guardar');await expect(ok).toBeDisabled();expect(guardado).toBeUndefined();
 await p.getByPlaceholder('CONFIRMAR').fill('CONFIRMAR');await ok.click();
 await expect.poll(()=>guardado?.p_revision).toBe('prueba');expect(guardado.p_confirmacion).toBe('CONFIRMAR');
 expect(p.errors).toEqual([]);await p.close();
});
test('Puestos de Pedidos: duplicar, asignar, heredar y revocar',async({browser})=>{
 const s=setup(),base=s.request;
 const modelo={version:1,catalogo:{'menu.pedidos':'Pedidos','menu.comprobantes':'Comprobantes de transferencia','pedidos.confirmar_pago':'Confirmar pago','puestos.administrar':'Administrar puestos'},
 puestos:[{id:'a',nombre:'Administrador',reglas:{'puestos.administrar':true,'pedidos.confirmar_pago':true}},{id:'r',nombre:'Repartidor',reglas:{'pedidos.confirmar_pago':false}}],
 usuarios:[{id:'m',nombre:'Mateo',puesto:'r',excepciones:{}}]};
 let ocultar=false;
 s.request=async q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'puestos.administrar':q.who==='Oscar','menu.comprobantes':!ocultar}};
  if(q.name==='marcial_panel_puestos')return {data:modelo};
  if(q.name==='marcial_guardar_puesto'){
   const a=q.args;modelo.version++;
   if(a.p_tipo==='puesto')modelo.puestos.push({id:'n',nombre:a.p_nombre,reglas:a.p_reglas});
   else Object.assign(modelo.usuarios[0],{puesto:a.p_puesto,excepciones:a.p_reglas});
   return {data:modelo.version};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const root=p.locator('#adm-puestos');
 await root.getByRole('button',{name:'Duplicar'}).click();
 await root.getByLabel('Nombre del puesto').fill('Caja');
 await root.getByRole('button',{name:'Guardar cambios'}).click();
 await expect(root.getByText('Cambios guardados.')).toBeVisible();
 await root.getByText('Usuarios',{exact:true}).click();
 const pago=root.getByRole('switch',{name:'Confirmar pago'});
 await expect(pago).not.toBeChecked();
 await root.getByLabel('Puesto asignado').selectOption('n');
 await expect(pago).toBeChecked();
 await pago.click();await root.getByRole('button',{name:'Guardar cambios'}).click();
 await expect(root.getByText('Cambios guardados.')).toBeVisible();
 expect(modelo.usuarios[0].excepciones).toEqual({'pedidos.confirmar_pago':false});
 await root.getByText('Heredar del puesto').filter({visible:true}).first().click();
 await expect(pago).toBeChecked();
 await p.setViewportSize({width:390,height:780});
 expect(await root.evaluate(r=>r.scrollWidth<=r.clientWidth+2)).toBe(true);
 ocultar=true;await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('comprobantes')});
 expect(await p.evaluate(()=>activeTab)).not.toBe('comprobantes');
 expect(p.errors).toEqual([]);await p.close();
});
for(const width of [390,1360])test('Módulos · Notas y avisos se delegan y revocan sin reiniciar a '+width+'px',async({browser})=>{
 const s=setup(),base=s.request;
 const r={_modulos_v5:true,_permisos_v4:true,'menu.notas':false,'notas.avisos':false,'notas.crear':true};
 let nota;
 s.request=async q=>{
   if(q.name==='marcial_mi_puesto')return {data:{...r}};
   if(q.name==='notas_leer')return {data:nota?[nota]:[]};
   if(q.name==='notas_guardar'){
    nota={id:q.args.p_id,version:1,texto:q.args.p_texto,cliente:'',estado:'pendiente',autor:'Juan Marcos'};
    return {data:nota};
   }
   return base(q);
 };
 const p=await abrir(browser,s,'Juan Marcos',{width,height:844});
 const actualizar=()=>p.evaluate(()=>PuestosMarcial.actualizar());
 await actualizar();await expect(p.locator('#notas-bell')).toBeHidden();
 r['menu.notas']=true;r['notas.avisos']=true;await actualizar();
 await expect(p.locator('#notas-bell')).toBeVisible();
 const nav=p.locator(width>600?'#pcNav':'#bottomNav');
 const acceso=nav.locator('[data-tab=notas]');
 if(!await acceso.isVisible())await nav.locator('.nav-mas').click({timeout:2500});
 await acceso.click({timeout:2500});
 await expect(p.locator('#tab-notas')).toHaveClass(/active/);
 await p.locator('#gestion-notas [data-g=nueva-nota]').click();
 await p.locator('#gestion-modal textarea').fill('Llamar al proveedor');
 await p.locator('#gestion-modal [type=submit]').click();
 await expect(p.locator('#gestion-notas')).toContainText('Llamar al proveedor');
 await p.locator('#notas-bell').click();
 await expect(p.locator('#notas-popover')).toContainText('Llamar al proveedor');
 r['notas.avisos']=false;await actualizar();
 await expect(p.locator('#notas-bell')).toBeHidden();await expect(p.locator('#notas-popover')).toHaveCount(0);
 await expect(p.locator('#tab-notas')).toHaveClass(/active/);
 r['menu.notas']=false;await actualizar();
 await expect(p.locator('#tab-notas')).not.toHaveClass(/active/);
 await expect(p.locator('#gestion-notas')).toBeEmpty();
 expect(p.errors).toEqual([]);await p.close();
});

test('Módulos · distinguir un menú desactivado de un perfil laboral restringido',async({browser})=>{
 const s=setup(),base=s.request;
 const modelo={version:1,catalogo:{'menu.notas':'Abrir Notas','notas.crear':'Crear nota','bitacora.pagos':'Registrar pagos al personal'},
  detalle:{},requisitos:{'notas.crear':['menu.notas']},
  puestos:[{id:'r',nombre:'Soporte',reglas:{'notas.crear':true,'bitacora.pagos':true}}],
  usuarios:[{id:'u',nombre:'Juan Marcos',puesto:'r',excepciones:{},acceso:{iniciales:{'menu.notas':false},bloqueos:{'bitacora.pagos':'Solo para supervisión de Bitácora'}}}]};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:{'puestos.administrar':true}}:q.name==='marcial_panel_puestos'?{data:modelo}:base(q);
 const p=await abrir(browser,s,'Oscar');
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const panel=p.locator('#adm-puestos');
 await panel.locator('.per-segmento button').last().click();
 await expect(panel.locator('.per-incompleto')).toHaveCount(1);
 await expect(panel.locator('[data-permiso="bitacora.pagos"] input')).toBeDisabled();
 await expect(panel.locator('.per-restringido')).toContainText('Solo para supervisión');
 await panel.locator('.per-ver-limites').click();
 await panel.locator('.per-ir:visible').click();
 await panel.getByRole('switch',{name:'Abrir Notas'}).click();
 await expect(panel.locator('.per-incompleto')).toHaveCount(0);
 await expect(panel.locator('[data-permiso="notas.crear"]')).toContainText('Permitido');
 await expect(panel).not.toContainText('acceso de origen');
 expect(p.errors).toEqual([]);await p.close();
});

test('Módulos · la consulta de pagos y la creación se habilitan por separado',async({browser})=>{
 const s=setup(),base=s.request;
 const r={_modulos_v5:true,'menu.pagos':true,'pagos.crear':false,'pagos.config':false};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:{...r}}:q.name==='proveedores_pagos_leer'?
   {data:{pagos:[],puede_cargar:r['pagos.crear'],puede_transferir:false}}:base(q);
 const p=await abrir(browser,s,'Juan Marcos');
 await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('pagos')});
 await expect(p.locator('#tab-pagos')).toHaveClass(/active/);
 await expect(p.locator('[data-pgv=nuevo]')).toBeHidden();
 r['pagos.crear']=true;await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('[data-pgv=nuevo]')).toBeVisible();
 await expect(p.locator('[data-pgv=config]')).toBeHidden();
 r['menu.pagos']=false;await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('#tab-pagos')).not.toHaveClass(/active/);
 await expect(p.locator('#pgv-raiz')).toBeEmpty();
 expect(p.errors).toEqual([]);await p.close();
});

test('Permisos efectivos · leer entregas sin editar la ruta, revocar y alternar remito',async({browser})=>{
 const s=setup(),base=s.request;
 let reglas={_permisos_v4:true,'menu.mapa':true,'mapa.ver_todos':true,'mapa.alternar':true,'mapa.vivo':true,'mapa.ruta':false,'mapa.entregas':true,
   'mapa.operar_entregas':false,'pedido.remito':true,'pedido.desmarcar_remito':false};
 s.request=async q=>{
   if(q.name==='marcial_mi_puesto')return {data:{...reglas}};
   if(q.name==='reparto_gestion_paradas'&&q.args.x.a==='mapaVivo')return {data:[{
    id:'ruta-demo',estado:'En la calle',fecha:'2026-11-20',paradas:[{cliente:'Destino de prueba',pos:1,resultado:null}]
   }]};
   if(q.name==='marcial_mapa_cartera')return {data:[]};
   return base(q);
 };
 const p=await abrir(browser,s,'Juan Marcos');
 await p.evaluate(async()=>{const from=sb.from;sb.from=t=>{const q=from(t);q.not=()=>q;return q};await PuestosMarcial.actualizar();goTab('mapa')});
 expect(await p.evaluate(()=>[puedeMarcarRemito(false),puedeMarcarRemito(true)])).toEqual([true,false]);
 await expect(p.locator('.rm-filtro-reparto')).toBeHidden();
 await expect(p.locator('#rm-raiz .rm-lista')).toContainText('Destino de prueba');
 await expect(p.locator('#rm-raiz [data-rm=guardar]')).toHaveCount(0);
 const filtro=p.locator('#rm-raiz [data-rm=pendientes]');
 await expect(filtro).toBeVisible();
 reglas['mapa.alternar']=false;
 reglas['mapa.vivo']=false;reglas['pedido.remito']=false;
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(filtro).toBeHidden();
 await expect(filtro).toBeChecked();
 await filtro.evaluate(el=>{el.checked=false;el.dispatchEvent(new Event('change',{bubbles:true}))});
 await expect(filtro).toBeChecked();
 await expect(p.locator('#rm-raiz .rm-lista')).toBeHidden();
 await expect(p.locator('#rm-raiz .rm-lista')).toBeEmpty();
 expect(await p.evaluate(()=>puedeMarcarRemito(false))).toBe(false);
 expect(p.errors).toEqual([]);await p.close();
});

for(const width of [390,1360])test('Permisos efectivos · resolver requisitos en la tuerca a '+width+'px',async({browser})=>{
 const s=setup(),base=s.request;
 const modelo={version:1,catalogo:{'menu.mapa':'Abrir Mapa','mapa.entregas':'Ver entregas','mapa.operar_entregas':'Registrar entregas'},
  detalle:{},requisitos:{'mapa.entregas':['menu.mapa'],'mapa.operar_entregas':['mapa.entregas']},
  puestos:[{id:'r',nombre:'Ventas',reglas:{'menu.mapa':false,'mapa.entregas':true,'mapa.operar_entregas':true}}],
  usuarios:[{id:'u',nombre:'Thiago',puesto:'r',excepciones:{}}]};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:{'puestos.administrar':true}}:q.name==='marcial_panel_puestos'?{data:modelo}:base(q);
 const p=await abrir(browser,s,'Oscar',{width,height:844});
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const panel=p.locator('#adm-puestos');
 await expect(panel.locator('.per-incompleto')).toHaveCount(2);
 await panel.locator('.per-ver-limites').click();
 await expect(panel.locator('.per-fila:visible')).toHaveCount(2);
 await shot(p,'requisitos-'+width);
 await panel.locator('.per-ir:visible').first().click();
 await panel.getByRole('switch',{name:'Abrir Mapa'}).click();
 await expect(panel.locator('.per-incompleto')).toHaveCount(0);
 expect(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 expect(p.errors).toEqual([]);await p.close();
});
test('Juan Marcos abre Mapa, Llegadas y Comprobantes por excepción sin administrar ni armar rutas',async({browser})=>{
 const s=setup(),base=s.request;
 let permisos={},mapas=0;
 s.request=async q=>{
   if(q.name==='marcial_mi_puesto')return {data:permisos};
   if(q.name==='marcial_mapa_cartera'){mapas++;return {data:[{id:'c1',nombre:'Local propio',latitud:-31.64,longitud:-60.69}]}};
   return base(q);
 };
 const p=await abrir(browser,s,'Juan Marcos',{width:1360,height:768});
 await p.evaluate(()=>{const from=sb.from;sb.from=t=>{const q=from(t);q.not=()=>q;return q}});
 const nav=t=>p.locator('#pcNav [data-tab="'+t+'"]');
 const mas=p.locator('#pcNav .nav-mas');
 await mas.click();
 const tabs=['mapa','llegadas','comprobantes'];
 for(const t of tabs)await expect(nav(t)).toBeHidden();
 permisos=Object.fromEntries(tabs.map(t=>['menu.'+t,true]));
 await p.evaluate(()=>PuestosMarcial.actualizar());
 for(const t of tabs){
   if(await mas.getAttribute('aria-expanded')!=='true')await mas.click();
   await expect(nav(t)).toBeVisible();await nav(t).click();
   await expect(p.locator('#tab-'+t)).toBeVisible();
   if(t==='mapa'){
     await expect.poll(()=>mapas).toBeGreaterThan(0);
     await expect(p.locator('.rm-filtro-reparto')).toBeHidden();
     await expect(p.locator('.rm-acciones button')).toHaveCount(0);
     await expect(p.locator('.rm-sin')).toBeHidden();
     permisos['mapa.ubicaciones']=true;
     await p.evaluate(()=>PuestosMarcial.actualizar());
     await expect(p.locator('.rm-sin')).toBeVisible();
     await expect(p.locator('.rm-filtro-reparto')).toBeHidden();
   }
   if(t==='llegadas')await expect(p.locator('#cal-proveedores')).not.toBeEmpty();
   if(t==='comprobantes')await expect(p.locator('#cp-new')).toBeEnabled();
 }
 await expect(p.locator('#adminBtn')).toBeHidden();
 permisos={};await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('#tab-pedidos')).toBeVisible();
 await expect(p.locator('#cp-panel')).toBeEmpty();
 await mas.click();
 for(const t of tabs)await expect(nav(t)).toBeHidden();
 expect(p.errors).toEqual([]);await p.close();
});

for(const width of [1360,390])test('Juan Marcos consulta Reparto solo mientras tiene permiso a '+width+'px',async({browser})=>{
 const s=setup({reparto:true}),base=s.request;
 let reglas={};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:reglas}:base(q);
 const p=await abrir(browser,s,'Juan Marcos',{width,height:844});
 const boton=p.locator((width===390?'#bottomNav':'#pcNav')+' [data-tab="reparto"]');
 if(width===1360)await p.locator('#pcNav .nav-mas').click();
 await expect(boton).toBeHidden();
 reglas={'menu.reparto':true};
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(boton).toBeVisible();
 await boton.click();
 await expect(p.locator('#tab-reparto')).toBeVisible();
 expect(await p.evaluate(()=>RepartoVivo.envia())).toBe(false);
 await expect(p.locator('#tab-reparto [data-rv]:is([data-rv="quitar"],[data-rv="mover"],[data-rv="camioneta"],[data-rv="hojas"])')).toHaveCount(0);
 reglas={};
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(boton).toBeHidden();
 await expect(p.locator('#tab-pedidos')).toBeVisible();
 reglas={'menu.reparto':false};
 await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
 await expect(p.locator('#tab-reparto')).toBeHidden();
 await p.close();
});

test('Tuerca por sección y envío desde Pedidos sin otorgar administración ni despacho',async({browser})=>{
 const s=setup({reparto:true}),base=s.request;
 let reglas={_panel_v2:true};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:reglas}:base(q);
 const p=await abrir(browser,s,'Juan Marcos');
 const actualizar=async cambios=>{reglas={_panel_v2:true,...cambios};await p.evaluate(()=>PuestosMarcial.actualizar())};
 const llave=p.locator('#adminBtn');
 await expect(llave).toBeHidden();
 await actualizar({'admin.clientes':true,'menu.clientes':false});
 await abrirAcceso(p,'#adminBtn');
 await expect(p.locator('#adm-clientes')).toBeVisible();
 await expect(p.locator('#adm-tab-productos')).toBeHidden();
 await expect(p.locator('#adm-tab-puestos')).toBeHidden();
 await expect(p.locator('[data-adm=cli-nuevo]')).toBeHidden();
 await actualizar({'menu.reparto':false,'reparto.enviar':true});
 await expect(llave).toBeHidden();await expect(p.locator('#adminPanel')).toBeHidden();
 const boton=()=>p.evaluate(()=>RepartoVivo.botonPedido({id:'x',estado:'Pendiente'}));
 expect(await boton()).toBe('');
 await actualizar({'menu.reparto':true,'reparto.enviar':true});
 expect(await boton()).toBe('');
 await actualizar({'menu.reparto':true,'reparto.enviar':true,'mapa.guardar':true});
 expect(await boton()).toContain('data-envio-pedido');
 expect(await p.evaluate(()=>GestionUI.admin()||RepartoVivo.envia())).toBe(false);
 await actualizar({'menu.reparto':true,'reparto.enviar':false});
 expect(await boton()).toBe('');
 await p.close();
});

for(const width of [390,1360])test('Cada acción en la tuerca respeta los permisos del empleado a '+width+'px',async({browser})=>{
 const s=setup(),base=s.request;
 const permisos={_panel_v2:true,_acciones_v3:true,'admin.clientes':true,'admin.productos':true,
  'clientes.crear':true,'clientes.editar':true,'clientes.nombre':true,'clientes.restaurar':true,
  'clientes.baja':false,'clientes.fusion':false,'clientes.observaciones':false,'clientes.direccion':false,
  'productos.editar':true,'productos.nombre':true,'productos.crear':true,'productos.eliminar':false,
  'productos.restaurar':true,'productos.caja':false,'productos.preparacion':false};
 s.request=async q=>{
  if(q.name==='marcial_mi_puesto')return {data:permisos};
  if(q.name==='catalogo_leer')return {data:{productos:[{id:'p1',nombre:'Pan',unidad:'unidad',activo:true,medidas:null},{id:'p2',nombre:'Pan anterior',unidad:'unidad',eliminado_en:'2026-10-01'}],pendientes:[],decisiones:[]}};
  return base(q);
 };
 const p=await abrir(browser,s,'Juan Marcos',{width,height:844});
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await abrirAcceso(p,'#adminBtn');
 await p.locator('#adm-tab-clientes').click();
 await p.locator('#adm-cli-lista .adm-fila').first().click();
 await expect(p.locator('#adm-cli-form [name=nombre]')).toBeEditable();
 await expect(p.locator('#adm-cli-form [name=observaciones]')).not.toBeEditable();
 await expect(p.locator('[data-adm=cli-baja]')).toBeHidden();
 await expect(p.locator('[data-adm=cli-fusionar]')).toBeHidden();
 await p.locator('#adm-cli-form [name=nombre]').fill('Prueba de nombre');
 await p.locator('#adm-cli-guardar').click();
 await p.locator('[data-adm=c-ok]').click();
 await expect(p.locator('#adm-cli-msg')).toHaveText('Guardado.');
 await p.locator('#adm-tab-productos').click();
 await expect(p.locator('[data-g=eliminar-producto]')).toBeHidden();
 await p.locator('[data-g=editar-producto]').first().click();
 await expect(p.locator('#gestion-modal [name=nombre]')).toBeEditable();
 await expect(p.locator('#gestion-modal [name=unidades_por_caja]')).toBeDisabled();
 await expect(p.locator('#gestion-modal [name=frio]')).toBeDisabled();
 permisos['admin.productos']=false;
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('#gestion-modal')).toHaveCount(0);
 await expect(p.locator('#adminPanel')).toBeHidden();
 expect(await p.evaluate(()=>GestionUI.admin())).toBe(false);
 await p.close();
});

test('bonificaciones desde hoja 1, búsqueda, vínculo, deshacer y guardado',async({browser})=>{
 const s=setup(),base=s.request;
 const fuentes=[{codigo:'A01',descripcion:'Té negro en hebras',medida:'kg',costo:6000,venta:8000,iva:21,ref:'uno'},
 {codigo:'A02',descripcion:'Carne en caja',medida:'caja',costo:8000,venta:12000,iva:10.5,ref:'dos'}];
 s.request=q=>{
  if(q.name==='admin_bonif_catalogo')return {data:fuentes};
  if(q.name==='admin_bonif_estado_lista')return {data:new Date().toISOString()};
  if(q.name==='admin_bonif_gestionar'){
   const a=q.args,r=s.db.acuerdos.find(x=>x.producto===a.p_producto);
   expect(a.p_previa).toBe(r.version);
   if(a.p_accion==='desvincular')Object.assign(r,{lista_origen:null,version:a.p_version});
   else {s.db.acuerdos=s.db.acuerdos.filter(x=>x!==r);if(a.p_accion==='cambiar')return s.request({name:'admin_bonif_vincular',args:{...a,p_producto:a.p_nombre}});}
   return {data:null};
  }
  if(q.name==='admin_bonif_vincular'){
   const a=q.args,f=fuentes.find(p=>p.ref===a.p_ref);
   (s.db.acuerdos||=[]).push({cliente:a.p_cliente,producto:a.p_producto,lista:f.venta,iva:f.iva,costo:f.costo,por_caja:a.p_por_caja,
    porcentaje:a.p_porcentaje,modo:'porcentaje',version:a.p_version,lista_origen:[f.codigo,f.descripcion,f.medida].join(' · ')});
   return {data:null};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(p,'#pcNav [data-tab=tarifas]');await p.locator('[data-tar=bonificaciones]').click();
 const box=p.locator('#adm-bonificaciones'),dlg=box.locator('dialog'),buscar=dlg.locator('[type=search]'),usar=dlg.getByText('Usar producto');
 await box.locator('.bc-desde').click();await buscar.fill('te a01');await dlg.locator('[data-indice]').click();
 await dlg.locator('.bc-previa input').fill('12,5');
 await expect(dlg.locator('.bc-previa strong')).toHaveText('$ 7.000,00');await shot(p,'selector-hoja');
 await usar.click();await box.locator('tr').filter({hasText:'Té negro'}).locator('.bc-mas').click();await box.getByText('Deshacer vínculo').click();await expect(box.locator('tbody')).not.toContainText('Té negro');
 await box.locator('.bc-desde').click();await buscar.fill('A01');await dlg.locator('[data-indice]').click();
 await dlg.locator('.bc-previa input').fill('12,5');await usar.click();
 await box.locator('[data-guardar]').click();await expect(box.locator('.bc-pie')).toContainText('Cambios guardados');
 await expect(box.locator('tr').filter({hasText:'Té negro'}).locator('[data-col=precio]')).toHaveValue('7.000,00');
 await p.setViewportSize({width:390,height:844});
 const carne=box.locator('tr').filter({hasText:'Carne'});
 await carne.locator('.bc-mas').click();await carne.locator('.bc-enlace').click();await buscar.fill('A02');await dlg.locator('[data-indice]').click();
 await expect(dlg.locator('.bc-previa input')).toHaveValue('5');
 await shot(p,'selector-hoja-movil');await usar.click();
 await box.locator('[data-guardar]').click();await expect(box.locator('.bc-pie')).toContainText('Cambios guardados');
 await expect(carne.locator('[data-col=precio]')).toHaveValue('11.400,00');
 expect(s.db.acuerdos[1].producto).toBe('Carne');
 await p.setViewportSize({width:1360,height:768});await shot(p,'gestion-bonificaciones');
 const te=box.locator('tr').filter({hasText:'Té negro'});
 p.on('dialog',d=>d.accept());
 await te.locator('.bc-mas').click();await te.getByText('Desvincular').click();await expect(te.locator('[data-col=lista]')).toBeEnabled();
 await te.locator('.bc-mas').click();await te.locator('[data-bc-accion=eliminar]').click();await expect(te).toHaveCount(0);
 await carne.locator('.bc-mas').click();await carne.getByText('Cambiar').click();await buscar.fill('A01');await dlg.locator('[data-indice]').click();
 await dlg.getByText('Guardar reemplazo').click();await expect(te.locator('[data-col=precio]')).toHaveValue('7.600,00');
 expect(p.errors).toEqual([]);await p.close();
});

test('bonificaciones filtra la lista inicial y abre la planilla completa desde el buscador',async({browser})=>{
 const s=setup(),base=s.request;let ids=['c1'];
 s.request=q=>q.name==='admin_clientes_con_bonif'?{data:ids}:base(q);
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(p,'#pcNav [data-tab=tarifas]');await p.locator('[data-tar=bonificaciones]').click();
 const box=p.locator('#adm-bonificaciones'),lista=box.locator('.bc-buscar select'),buscar=box.locator('.bc-buscar input').first();
 await expect(lista.locator('option')).toHaveCount(1);await expect(lista).toHaveValue('c1');
 await buscar.fill('La esquina');await expect(lista).toHaveValue('c2');
 await expect(box.locator('.bc-desde')).toBeVisible();
 await buscar.fill('a');await expect(lista.locator('option')).toHaveCount(2);
 await buscar.fill('');await expect(lista.locator('option')).toHaveCount(1);
 await expect(box.locator('.bc-titulo h3')).toHaveText('Almacén del Centro');
 await shot(p,'bonif-filtro');
 ids=['c1','c2'];
 await box.getByText('Ver todos',{exact:true}).click();
 const d=box.locator('dialog.bc-resumen');
 await expect(d.locator('[role=status]')).toContainText('2 clientes');
 await expect(d.locator('tbody')).toHaveCount(2);await expect(d.locator('tbody').first()).toContainText('10.497,50');
 await expect(d.locator('table input')).toHaveCount(0);await shot(p,'bonif-planilla');
 await d.locator('input').first().fill('mitre');await d.locator('input').last().fill('carne');
 await expect(d.locator('tbody tr')).toHaveCount(1);
 await p.setViewportSize({width:390,height:844});await shot(p,'bonif-planilla-movil');
 await d.getByText(/La Esquina/).click();await expect(lista).toHaveValue('c2');
 await expect(box.locator('.bc-titulo h3')).toHaveText('La Esquina');
 expect(p.errors).toEqual([]);await p.close();
});

test('Precios en pantalla completa conserva la edición de bonificaciones',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar',{width:1360,height:768});
 await p.evaluate(()=>{sb.auth.getSession=async()=>({data:{session:{access_token:'test',user:{id:'oscar'}}}});});
 await p.route('https://script.google.com/**',r=>r.fulfill({json:{ok:true,datos:{productos:Array.from({length:16},(_,i)=>({identidad:{codigo:'P'+i,nombre:'Queso '+i,rubro:'Lácteos'},base:true,medida:'kg',version:'v'+i,precios:{costo:800,margen:20,venta:1000},bloqueados:{}})),origen:'1'}}}));
 await p.evaluate(()=>goTab('inicio'));
 await p.locator('[data-inicio=tarifas]').click();
 await expect(p.locator('#adm-precios')).toBeVisible();
 await expect(p.locator('#adminPanel')).toBeHidden();
 await expect(p.locator('#pe-list')).toContainText('Queso 0');
 await shot(p,'lista-pantalla');
 await p.locator('[data-tar=bonificaciones]').click();
 const campo=p.locator('#adm-bonificaciones [data-col=bonif]').first();
 await campo.fill('13');
 await p.locator('[data-tar=precios]').click();
 await p.locator('[data-tar=bonificaciones]').click();
 await expect(campo).toHaveValue('13');
 for(const width of [1360,1440,1920,390]){
  await p.setViewportSize({width,height:768});
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 }
 expect(p.errors).toEqual([]);await p.close();
});

test('Precios independiente en Permisos habilita lectura al asignar edición',async({browser})=>{
 const s=setup(),base=s.request;
 const catalogo={'precios.consultar':'Consultar precios','admin.precios':'Ver lista de precios y costos','precios.editar':'Editar lista de precios','admin.bonificaciones':'Ver bonificaciones','clientes.bonif':'Modificar bonificaciones','admin.clientes':'Administrar clientes','menu.whatsapp':'Acceso a WhatsApp'};
 const modelo={version:1,catalogo,detalle:Object.fromEntries(Object.keys(catalogo).map(k=>[k,{base:'panel_original',sensible:k!=='precios.consultar'}])),
 requisitos:{'precios.editar':['admin.precios'],'clientes.bonif':['admin.bonificaciones']},
 puestos:[{id:'r',nombre:'Ventas',reglas:{}}],
 usuarios:[{id:'u',nombre:'Juan Marcos',puesto:'r',admin:false,excepciones:{},acceso:{iniciales:{},bloqueos:{}}}]};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:{'puestos.administrar':true}}:q.name==='marcial_panel_puestos'?{data:modelo}:base(q);
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const panel=p.locator('#adm-puestos');
 await panel.locator('.per-segmento button').last().click();
 await panel.locator('.per-menu button').filter({hasText:'Precios'}).click();
 const sw=k=>panel.locator('[data-permiso="'+k+'"] input');
 await expect(panel.locator('.per-fila:visible')).toHaveCount(5);
 await sw('precios.editar').click();
 await expect(sw('admin.precios')).toBeChecked();
 await expect(sw('admin.bonificaciones')).not.toBeChecked();
 await sw('clientes.bonif').click();
 await expect(sw('admin.bonificaciones')).toBeChecked();
 await expect(sw('admin.clientes')).not.toBeChecked();
 await expect(sw('precios.consultar')).not.toBeChecked();
 await expect(panel.locator('.per-incompleto')).toHaveCount(0);
 expect(p.errors).toEqual([]);await p.close();
});

test('Precios por usuario separa consulta, bonificaciones y modificación sin tuerca',async({browser})=>{
 const s=setup(),base=s.request;
 const reglas={_panel_v2:true,_acciones_v3:true,'menu.whatsapp':false,'precios.consultar':true,'admin.precios':false,'admin.bonificaciones':false,'clientes.bonif':false};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:reglas}:q.name==='admin_bonif_ficha_sheet'?base({...q,who:'Oscar'}):base(q);
 const p=await abrir(browser,s,'Thiago',{width:1440,height:900});
 const actualizar=()=>p.evaluate(()=>PuestosMarcial.actualizar());
 await actualizar();
 await expect(p.locator('#adminBtn')).toBeHidden();
 await abrirAcceso(p,'#pcNav [data-tab=whatsapp]');
 await expect(p.locator('#pr-q')).toBeVisible();
 reglas['precios.consultar']=false;reglas['admin.bonificaciones']=true;await actualizar();
 await expect(p.locator('#pr-q')).toBeHidden();
 await abrirAcceso(p,'#pcNav [data-tab=tarifas]');
 await expect(p.locator('#tar-consultar')).toBeHidden();
 await expect(p.locator('[data-tar=precios]')).toBeHidden();
 await expect(p.locator('#adm-bonificaciones .bc-grilla')).toBeVisible();
 await expect(p.locator('#adm-bonificaciones [data-guardar]')).toHaveCount(0);
 reglas['clientes.bonif']=true;await actualizar();
 await expect(p.locator('#adm-bonificaciones [data-guardar]')).toBeVisible();
 reglas['clientes.bonif']=false;await actualizar();
 await expect(p.locator('#adm-bonificaciones .bc-grilla')).toBeVisible();
 await expect(p.locator('#adm-bonificaciones [data-guardar]')).toHaveCount(0);
 reglas['admin.bonificaciones']=false;await actualizar();
 await expect(p.locator('#tab-tarifas')).toBeHidden();
 expect(p.errors).toEqual([]);await p.close();
});

test('Precios por usuario habilita costos de solo lectura y permite revocar edición',async({browser})=>{
 const s=setup(),base=s.request;
 const reglas={_panel_v2:true,_acciones_v3:true,'precios.consultar':false,'admin.precios':true,'precios.editar':false,'precios.historial':false};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:reglas}:base(q);
 const p=await abrir(browser,s,'Thiago');
 await p.evaluate(()=>{sb.auth.getSession=async()=>({data:{session:{access_token:'test',user:{id:'thiago'}}}});});
 await p.route('https://script.google.com/**',r=>r.fulfill({json:{ok:true,datos:{productos:[{identidad:{codigo:'P1',nombre:'Queso',rubro:'Lácteos'},base:true,medida:'kg',version:'v1',precios:{costo:800,margen:20,recargo:25,iva:21,venta:1000},bloqueados:{}}],origen:'1'}}}));
 await abrirAcceso(p,'#pcNav [data-tab=tarifas]');
 const costo=p.locator('#pe-body [data-pe-field=conCosto]'),abiertos=p.locator('#pe-body [data-pe-field]:enabled');
 const lapiz=p.getByRole('button',{name:'Editar · Queso',exact:true});
 await expect(costo).toBeDisabled();await expect(abiertos).toHaveCount(0);await expect(lapiz).toHaveCount(0);
 await expect(p.locator('[data-pe=history]')).toBeHidden();
 await expect(p.locator('[data-pe=batch]')).toBeHidden();
 reglas['precios.editar']=true;await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(costo).toBeDisabled();await lapiz.click();
 await expect(costo).toBeEnabled();await expect(abiertos).toHaveCount(6);
 await expect(p.locator('[data-pe=batch]')).toBeVisible();
 reglas['precios.editar']=false;await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(costo).toBeDisabled();await expect(lapiz).toHaveCount(0);
 expect(p.errors).toEqual([]);await p.close();
});

test('Inicio Marcial · operación diaria, navegación y permisos en PC y teléfono',async({browser})=>{
 const s=setup(),original=s.request,reglas={'menu.mapa':false,'menu.stock':false};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:reglas}:original(q);
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab(InicioMarcial.inicial(state.who))});
 const inicio=p.locator('#tab-inicio');
 await expect(inicio.locator('h1')).toHaveText('Operación diaria');
 await expect(inicio.locator('[data-inicio=pedidos]')).toBeVisible();
 await expect(inicio.locator('[data-inicio=mapa],[data-inicio=stock]')).toHaveCount(0);
 await p.locator('#installBar').evaluate(b=>b.classList.remove('show'));
 await p.screenshot({path:'../inicio-pc.png'});
 await inicio.locator('[data-inicio=pedidos]').click();
 await expect(p.locator('#tab-pedidos')).toBeVisible();
 await abrirAcceso(p,'#inicio-btn');
 for(const width of [1920,1024,390]){
  await p.setViewportSize({width,height:844});
  await expect(inicio.locator('[data-inicio=cargar]')).toBeVisible();
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
 await p.screenshot({path:'../inicio-movil.png'});
 expect(p.errors).toEqual([]);await p.close();
});

test('Equipo Marcial · directorio, alta, confirmación de baja y puesto ocupado',async({browser})=>{
 const s=setup(),base=s.request;
 const modelo={version:1,catalogo:{'menu.pedidos':'Pedidos'},detalle:{},requisitos:{},puestos:[{id:'r',nombre:'Ventas',reglas:{}},{id:'s',nombre:'Libre',reglas:{}}],
 usuarios:[{id:'a',nombre:'Oscar',puesto:'r',excepciones:{},admin:true}]};
 const permisos={'puestos.administrar':true,'puestos.alta_usuario':true,'puestos.baja_usuario':true,'puestos.eliminar_puesto':true};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:permisos}:q.name==='marcial_panel_puestos'?{data:modelo}:q.name==='equipo_directorio'?{data:modelo.usuarios.map(u=>({nombre:u.nombre,nueva:u.id!=='a'}))}:base(q);
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await p.evaluate(()=>{sb.auth.getSession=async()=>({data:{session:{access_token:'simulado'}}})});
 await p.route('**/functions/v1/equipo-marcial',r=>{
  const b=r.request().postDataJSON();
  expect(b.confirmacion).toBe(b.nombre);
  if(b.accion==='alta')modelo.usuarios.push({id:'b',nombre:b.nombre,puesto:b.puesto,excepciones:{}});
  else if(b.accion==='usuario')modelo.usuarios=modelo.usuarios.filter(u=>u.id!==b.id);
  else modelo.puestos=modelo.puestos.filter(t=>t.id!==b.id);
  modelo.version++;
  return r.fulfill({json:{ok:true}});
 });
 p.on('dialog',d=>d.accept());
 await abrirAcceso(p,'#adminBtn');await p.locator('#adm-tab-puestos').click();
 const box=p.locator('#adm-puestos'),dlg=p.locator('#eq-dialog');
 await box.getByText('Eliminar puesto',{exact:true}).click();
 await expect(dlg).toContainText('Reasigná');await dlg.getByText('Volver').click();
 await box.getByLabel('Puesto',{exact:true}).selectOption('s');
 await box.getByText('Eliminar puesto',{exact:true}).click();
 await dlg.locator('input').fill('Libre');await dlg.getByText('Eliminar',{exact:true}).click();
 await expect(box.getByLabel('Puesto',{exact:true}).locator('option')).toHaveCount(1);
 await box.locator('.per-segmento button').last().click();
 await box.getByText('Nuevo usuario',{exact:true}).click();
 await dlg.getByLabel('Nombre de ingreso').fill('Prueba temporal');
 await dlg.locator('select').selectOption('r');
 for(const campo of await dlg.locator('input[type=password]').all())await campo.fill('123456');
 await dlg.getByText('Crear usuario',{exact:true}).click();
 await expect(box.getByLabel('Usuario',{exact:true})).toHaveValue('b');
 await expect(p.locator('#whoPick [data-nuevo]')).toHaveText('Prueba temporal');
 await box.getByText('Eliminar usuario',{exact:true}).click();
 await dlg.locator('input').fill('Prueba temporal');await dlg.getByText('Eliminar',{exact:true}).click();
 await expect(box.getByLabel('Usuario',{exact:true})).toHaveValue('a');
 await expect(p.locator('#whoPick [data-nuevo]')).toHaveCount(0);
 expect(p.errors).toEqual([]);await p.close();
});

test('Inicio Marcial · ingreso con PIN de una cuenta nueva y reingreso con sesión',async({browser})=>{
 const s=setup(),p=await browser.newPage({viewport:{width:1360,height:768},serviceWorkers:'block'});
 await p.exposeFunction('__db',q=>q.name==='equipo_directorio'?{data:[{nombre:'Prueba temporal',nueva:true}]}:q.name==='marcial_mi_puesto'?{data:{'menu.reparto':false,'menu.cargar':false}}:s.request(q));
 const cliente=mockClient.replace('getSession:async()=>({data:{session:null}})','getSession:async()=>({data:{session:localStorage.getItem("demo")?{user:{id:"test"}}:null}}),setSession:async()=>{localStorage.setItem("demo","1");return {error:null}}');
 await p.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:cliente,contentType:'text/javascript'}));
 await p.route('https://**/*',r=>r.abort());
 await p.route('**/functions/v1/equipo-marcial',r=>r.fulfill({json:{quien:'Prueba temporal',access_token:'simulado',refresh_token:'simulado'}}));
 await p.goto(testURL);
 await p.locator('#whoPick [data-nuevo]').click();
 await expect(p.locator('#pinInput')).toHaveAttribute('maxlength','6');
 await p.locator('#pinInput').fill('123456');await p.locator('#pinBtn').click();
 await expect(p.locator('#tab-inicio')).toBeVisible();
 await expect(p.locator('[data-inicio=pedidos]')).toBeVisible();
 await expect(p.locator('[data-inicio=cargar],[data-inicio=reparto]')).toHaveCount(0);
 await p.reload();
 await expect(p.locator('#tab-inicio')).toBeVisible();
 await p.close();
});

test('Menú de módulos respeta destinos, foco y tamaño de pantalla',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar',{width:1360,height:768});
 const nav=p.locator('#pcNav'), abrirMenu=nav.locator('.nav-mas');
 for(const width of [1360,1920,820,768]){
  await p.setViewportSize({width,height:768});
  await expect(abrirMenu).toHaveText('Módulos');
  await expect(nav.locator(':scope > [data-tab]')).toHaveCount(0);
  await abrirMenu.click();
  const panel=nav.locator('.nav-secciones');
  const rect=await panel.boundingBox();
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y+rect.height).toBeLessThanOrEqual(768);
  await expect(panel.locator('#adminBtn')).toBeVisible();
  if(SHOTS)await shot(p,'modulos-'+width);
  await p.keyboard.press('Escape');
  await expect(abrirMenu).toBeFocused();
  await abrirMenu.click();
  await panel.locator('[data-tab=pedidos]').click();
  await expect(panel).toBeHidden();
  await expect(p.locator('#tab-pedidos')).toBeVisible();
 }
 await p.setViewportSize({width:390,height:844});
 await expect(p.locator('#bottomNav [data-tab=pedidos]')).toBeVisible();
 await expect(p.locator('header > #adminBtn')).toBeVisible();
 expect(p.errors).toEqual([]);
 await p.close();
});

test('Lectura de pretomas en carga y en el perfil de reparto',async({browser})=>{
 for(const who of ['Juan Marcos','Mateo']){
  const s=setup(),original=s.request;
  const ficha={id:'prueba',nombre:'Cliente de prueba',soloLectura:true,hora:'12:10',vence:Date.now()+86400000,
   lineas:[{producto:'Queso',cantidad:3,unidad:'kg'}]};
  s.request=q=>q.name==='pt_bandeja'?{data:[ficha]}:original(q);
  const p=await abrir(browser,s,who,{width:who==='Mateo'?390:1360,height:768});
  if(who==='Mateo'){
   await p.locator('#rv-mateo-nav').click();
   await p.locator('#pt-consulta summary').click();
   await expect(p.locator('#pt-consulta')).toContainText('3 kg Queso');
   await p.locator('#rv-mateo-nav').click();
   await expect(p.locator('#pt-consulta')).toBeHidden();
  }else{
   await abrirAcceso(p,'#pcNav [data-tab=cargar]');
   await p.locator('.ptr-card').first().press('Enter');
   await expect(p.locator('.ptr-view')).toContainText('Solo lectura');
   await expect(p.locator('.ptr-view footer,.ptr-view .pv-assign')).toHaveCount(0);
   await p.keyboard.press('Escape');
   await expect(p.locator('.ptr-view')).toHaveCount(0);
  }
  expect(p.errors).toEqual([]);
  await p.close();
 }
});

test('Pretoma: cada botón sigue el permiso del puesto',async({browser})=>{
 const claves=k=>({'pedido.pretoma_cargar':false,'pedido.pretoma_borrar':false,'pedido.pretoma_restaurar':false,'pedido.pretoma_vaciar':false,'pedido.pretoma_ignorar':false,'pedido.pretoma_vincular':false,...k});
 const todo=claves(Object.fromEntries(['cargar','borrar','restaurar','vaciar','ignorar','vincular'].map(k=>['pedido.pretoma_'+k,true])));
 const preparar=(permisos,extra={})=>{
  const s=setup(),original=s.request,ficha=(id,x)=>({id,nombre:'Cliente '+id,hora:'12:10',vence:Date.parse('2026-11-21T15:00:00Z'),lineas:[{producto:'Queso',cantidad:3,unidad:'kg'}],...extra,...x});
  s.cartas=[ficha('uno'),ficha('dos'),ficha('usada',{ocupado:true})];s.pt=[];
  s.request=q=>{
   if(q.name==='marcial_mi_puesto'&&permisos)return {data:permisos};
   if(q.name==='pt_bandeja')return {data:structuredClone(s.cartas)};
   if(q.name==='pt_accion'){
    s.pt.push(q.args.p_op+' '+q.args.p_id);const i=s.cartas.findIndex(x=>x.id===q.args.p_id);
    if(q.args.p_op==='descartar'){if(permisos&&!permisos['pedido.pretoma_restaurar'])s.cartas.splice(i,1);else s.cartas[i].papelera=true}
    if(q.args.p_op==='restaurar')s.cartas[i].papelera=false;
    return {data:null};
   }
   if(q.name==='pt_chat_para_vincular')return {data:{id:'chat-'+q.args.p_id,numero:'5490000000000'}};
   if(q.name==='pt_vincular'){s.pt.push('vincular '+q.args.p_contacto+' '+q.args.p_cliente);for(const x of s.cartas)if('chat-'+x.id===q.args.p_contacto){x.sinCliente=false;x.nombre=q.args.p_cliente}return {data:null}}
   return original(q);
  };
  return s;
 };
 const entrar=async(s,who)=>{
  const p=await abrir(browser,s,who,{width:1360,height:768});p.avisos=[];p.aceptar=true;
  p.on('dialog',d=>{p.avisos.push(d.message());return p.aceptar?d.accept():d.dismiss()});
  await abrirAcceso(p,'#pcNav [data-tab=cargar]');await expect(p.locator('.ptr-card')).toHaveCount(3);
  return p;
 };
 const carta=(p,n)=>p.locator('.ptr-card',{hasText:'Cliente '+n}),pie=p=>p.locator('.ptr-view footer button');
 const salir=async p=>{expect(p.errors).toEqual([]);await p.close()};

 // Solo borrar.
 let s=preparar(claves({'pedido.pretoma_borrar':true}),{soloLectura:true}),p=await entrar(s,'Juan Marcos');
 await expect(carta(p,'uno')).not.toContainText('Solo lectura');await expect(p.locator('.ptr-bin')).toBeHidden();
 await carta(p,'uno').press('Enter');await expect(pie(p)).toHaveText(['BORRAR']);await shot(p,'pretoma-soporte');
 p.aceptar=false;await pie(p).click();expect(p.avisos).toHaveLength(1);expect(s.pt).toEqual([]);await expect(p.locator('.ptr-view')).toBeVisible();
 p.aceptar=true;await pie(p).click();await expect(carta(p,'uno')).toHaveCount(0);expect(s.pt).toEqual(['descartar uno']);
 await expect(p.locator('.ptr-card')).toHaveCount(2);await expect(p.locator('.ptr-bin')).toBeHidden();await expect(p.locator('.ptr-empty')).toBeHidden();
 await carta(p,'usada').press('Enter');await expect(p.locator('.ptr-view')).toBeVisible();await expect(pie(p)).toHaveCount(0);
 await p.keyboard.press('Escape');await expect(p.locator('.ptr-view')).toHaveCount(0);
 await salir(p);

 // Administrador, con la base nueva y con la que todavía no manda los permisos: igual que siempre.
 for(const permisos of [todo,null]){
  s=preparar(permisos);p=await entrar(s,'Oscar');
  await expect(carta(p,'usada')).toBeDisabled();
  await carta(p,'uno').press('Enter');await expect(pie(p)).toHaveText(['','APLICAR']);await shot(p,'pretoma-administrador'+(permisos?'':'-antes'));
  await pie(p).first().click();await expect(p.locator('.ptr-card')).toHaveCount(2);expect(p.avisos).toEqual([]);expect(s.pt).toEqual(['descartar uno']);
  await p.locator('.ptr-bin').press('Enter');await expect(p.locator('.ptr-card')).toHaveCount(1);await expect(p.locator('.ptr-empty')).toBeVisible();
  await carta(p,'uno').press('Enter');await expect(p.locator('.ptr-card')).toHaveCount(3);expect(s.pt).toEqual(['descartar uno','restaurar uno']);
  await salir(p);
 }

 // Con todo lo de la pretoma y sin el permiso general de WhatsApp: asigna el cliente desde la tarjeta.
 for(const vincular of [true,false]){
  s=preparar({...todo,'whatsapp.vincular':false,'pedido.pretoma_vincular':vincular});s.cartas[0].sinCliente=true;p=await entrar(s,'Juan Marcos');
  await expect(carta(p,'uno')).toContainText('Asignar cliente');await carta(p,'uno').press('Enter');await expect(pie(p)).toHaveText(['','APLICAR']);
  const asignar=p.locator('.ptr-view .pv-assign');
  if(vincular){
   await asignar.click();await shot(p,'pretoma-asignar');await p.locator('.pv-link input').fill('La Esquina');await p.locator('.pv-link button').click();
   await expect(carta(p,'uno')).toHaveCount(0);await expect.poll(()=>s.pt).toEqual(['vincular chat-uno La Esquina']);
  }else await expect(asignar).toBeDisabled();
  await salir(p);
 }

 // Solo cargar: aplica, sin borrar ni papelera. Sin ningún permiso: solo lectura.
 s=preparar(claves({'pedido.pretoma_cargar':true}));p=await entrar(s,'Juan Marcos');
 await expect(p.locator('.ptr-bin')).toBeHidden();await carta(p,'uno').press('Enter');await expect(pie(p)).toHaveText(['APLICAR']);await salir(p);
 s=preparar(claves({}),{soloLectura:true});p=await entrar(s,'Juan Marcos');
 await carta(p,'uno').press('Enter');await expect(p.locator('.ptr-view')).toContainText('Solo lectura');await expect(pie(p)).toHaveCount(0);await salir(p);
});

test('Un cobro sin ID se confirma desde la ficha y avisa si se parece a otro',async({browser})=>{
 const page=await abrir(browser,setup(),'Oscar',{width:1360,height:768});
 await page.evaluate(()=>{
  const orig=sb.from,base={importe:1000,moneda:'ARS',fecha:'2026-12-19',recibido:'2026-12-19',ordenante:'Ana Silva',archivos:['ejemplo.pdf'],revisar:true};
  const rows=[{...base,registro:crypto.randomUUID(),cliente:'Uno',transaccion:'A1',revisar:false},{...base,registro:crypto.randomUUID(),cliente:null,transaccion:null}];
  sb.from=t=>t!=='marcial_comprobantes'?orig(t):{select(){return this},order(){return this},range(){return {data:rows.slice()}},update(values){this.values=values;return this},eq(k,v){if(k==='registro')this.id=v;return this},single(){const item=rows.find(r=>r.registro===this.id);Object.assign(item,this.values);return {data:item}}};
  sb.storage.from=()=>({download:async()=>({error:true})});
 });
 await page.locator('#pcNav .nav-mas').click();await abrirAcceso(page,'#pcNav [data-tab=comprobantes]');
 const d=page.locator('#cp-panel');
 await d.locator('[data-f=rev]').click();await d.locator('.row').click();
 await expect(d.locator('#cp-need-transaccion')).toHaveCount(0);
 await d.locator('#cp-need-cliente').fill('Dos');
 let texto='';
 page.once('dialog',x=>{texto=x.message();return x.dismiss()});
 await d.locator('#cp-confirm').click();
 expect(texto).toContain('otra transferencia');
 await expect(d.locator('article')).toContainText('Por revisar');
 page.once('dialog',x=>x.accept());
 await d.locator('#cp-confirm').click();
 await expect(d.locator('.stats [data-f=ok]')).toContainText('2');
 expect(page.errors).toEqual([]);await page.close();
});

test('Comprobantes y Pagos ofrecen los cinco tipos de movimiento',async({browser})=>{
 const nombres=['Cobranza','Cobranza desviada','Pago a proveedor','Remito de compra','Gasto'];
 const page=await abrir(browser,setup(),'Oscar',{width:390,height:844});
 await page.evaluate(()=>{
  const orig=sb.from,rpc=sb.rpc.bind(sb),base={version:1,importe:1000,moneda:'ARS',fecha:'2026-12-19',recibido:'2026-12-19',ordenante:'Ana Silva',destinatario:'Imprenta',archivos:['ejemplo.pdf'],revisar:true};
  const rows=[{...base,registro:crypto.randomUUID(),cliente:'Uno',transaccion:'A1',cp_clase:'cobro'}];window.clasificados=[];
  sb.from=t=>t!=='marcial_comprobantes'?orig(t):{select(){return this},order(){return this},range(){return {data:rows.slice()}},eq(){return this}};
  sb.storage.from=()=>({download:async()=>({error:true})});
  sb.rpc=(n,a)=>{
   if(n==='cp_clasificar'){window.clasificados.push(a.p_clase);return Promise.resolve({data:null})}
   if(n==='proveedores_pagos_leer')return Promise.resolve({data:{pagos:[],puede_transferir:true,puede_cargar:true}});
   if(n==='cp_pagos_detectados')return Promise.resolve({data:['gasto','remito','interno'].map((clase,i)=>({id:'d'+i,version:1,clase,fecha:'2026-12-19',importe:500,moneda:'ARS',destinatario:'Imprenta',archivos:[],editar:true}))});
   return rpc(n,a)
  };
  goTab('comprobantes')
 });
 const d=page.locator('#cp-panel');
 await d.locator('.row').first().click();
 await expect(d.locator('#cp-tipo option')).toHaveText(['Tipo: Cobranza',...nombres.slice(1)]);
 await shot(page,'tipos-comprobante');
 await d.locator('#cp-tipo').selectOption('gasto');await d.locator('#cp-aplicar').click();
 await expect.poll(()=>page.evaluate(()=>window.clasificados)).toEqual(['gasto']);
 await page.evaluate(()=>goTab('pagos'));
 await page.locator('#pgv-raiz [data-modo=docs]').click();
 await expect(page.locator('.pd-row')).toHaveCount(3);
 await expect(page.locator('.pd-row').nth(0)).toContainText('Gasto');
 await expect(page.locator('.pd-row').nth(1)).toContainText('Remito de compra');
 await shot(page,'tipos-pagos');
 await page.locator('.pd-row').nth(0).click();
 await page.locator('#pgv-modal summary').click();
 await expect(page.locator('#pgv-modal [name=clase] option')).toHaveText(nombres);
 await expect(page.locator('#pgv-modal [name=clase]')).toHaveValue('gasto');
 await page.locator('#pgv-modal [data-close]').click();
 // Lo ya detectado como movimiento interno conserva su tipo hasta que alguien lo cambie.
 await page.locator('.pd-row').nth(2).click();await page.locator('#pgv-modal summary').click();
 await expect(page.locator('#pgv-modal [name=clase]')).toHaveValue('interno');
 expect(page.errors).toEqual([]);await page.close();
});

test('Sin visor de cámaras, el aviso de FRENTE se muestra y respeta el permiso; revocar también bloquea la copia de hojas sin permiso',async({browser})=>{
 const s=setup(),base=s.request;
 let reglas={'menu.camara':true,'reparto.hojas':true,'reparto.hoja_copiar':false};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:reglas}:base(q);
 const p=await abrir(browser,s,'Oscar');
 await p.route('http://127.0.0.1:19426/**',route=>route.abort());
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('[data-camara-abrir],[data-camara-entrada]')).toHaveCount(0);
 const recibir=()=>p.evaluate(()=>navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{tipo:'aviso-frente',texto:'Persona con prenda de alta visibilidad · 09:55:27'}})));
 await recibir();
 await expect(p.locator('#aviso-frente')).toContainText('FRENTE · Persona con prenda de alta visibilidad · 09:55:27');
 const visor=p.locator('#avisos-frente');
 await p.locator('#notas-bell').click();
 await p.locator('[data-g=avisos-frente]').click();
 await expect(visor).toBeVisible();
 reglas={...reglas,'menu.camara':false};
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(visor).toBeHidden();
 await expect(p.locator('#aviso-frente')).toHaveCount(0);
 await recibir();
 await expect(p.locator('#aviso-frente')).toHaveCount(0);
 const copiar=()=>p.evaluate(()=>{
  state.hojas=[{id:'simulada',texto:'prueba'}];
  let copias=0;
  copiarTexto=async()=>{copias++};
  repCopiarHoja('simulada');
  return copias;
 });
 expect(await copiar()).toBe(0);
 reglas={...reglas,'reparto.hoja_copiar':true};
 await p.evaluate(()=>PuestosMarcial.actualizar());
 expect(await copiar()).toBe(1);
 await p.close();
});

test('Equipo Marcial · separar alta, baja y eliminación de puestos',async({browser})=>{
 const s=setup(),base=s.request;
 let permisos={'puestos.administrar':true,'puestos.alta_usuario':true,'puestos.baja_usuario':false,'puestos.eliminar_puesto':false};
 const modelo={version:1,catalogo:{'menu.pedidos':'Pedidos'},detalle:{},requisitos:{},
  puestos:[{id:'r',nombre:'Ventas',reglas:{}}],usuarios:[{id:'a',nombre:'Oscar',puesto:'r',excepciones:{},admin:true}]};
 s.request=q=>q.name==='marcial_mi_puesto'?{data:permisos}:q.name==='marcial_panel_puestos'?{data:modelo}:base(q);
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await abrirAcceso(p,'#adminBtn');
 await p.locator('#adm-tab-puestos').click();
 const box=p.locator('#adm-puestos');
 await expect(box.locator('.per-segmento')).toBeVisible();
 await expect(box.locator('.eq-baja')).toHaveCount(0);
 await box.locator('.per-segmento button').last().click();
 await expect(box.locator('.eq-baja')).toHaveCount(0);
 await box.locator('.eq-alta').click();
 await expect(p.locator('#eq-dialog')).toBeVisible();
 permisos={...permisos,'puestos.alta_usuario':false};
 await p.evaluate(()=>PuestosMarcial.actualizar());
 await expect(p.locator('#eq-dialog')).toHaveCount(0);
 await p.close();
});

test('Rutas actuales · bandeja por turno y selección sin modificar pedidos',async({browser})=>{
 const s=setup(),base=s.request,hoy='2026-11-20';
 const libres=['manana','tarde',null].map((turno,i)=>({pedido:'prueba'+i,cliente:'Local '+i,fecha:hoy,turno,
  direccion:'Dirección de prueba',tareas:[{cantidad:2,medida:'kg',producto:'Queso'}]}));
 const cambios=[];
 let saturado=false,estados=0;
 s.request=q=>{
  if(q.name==='marcial_viajes'){
   if(q.args.x.a==='estados')estados++;
   if(saturado&&q.args.x.a==='lista')return {error:{code:'PGRST003',message:'Sin conexión disponible en el servidor'}};
   if(!['lista','estados'].includes(q.args.x.a))cambios.push(q.args.x.a);
   return {data:{hoy,plan:true,oficina:true,viajes:[],libres,puede_turno:false}};
  }
  if(q.name==='reparto_gestion_paradas')return {data:[]};
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'mapa.guardar':true,'reparto.enviar':true,'pedido.fecha_entrega':false}};
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1360,height:768});
 await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
 const board=p.locator('#vj-turnos');
 for(const [i,turno] of ['Mañana','Tarde','Sin turno'].entries()){
  await expect(board.getByRole('region',{name:'Turno '+turno})).toContainText('Local '+i);
 }
 const primero=board.locator('[data-libre="prueba0"]');
 await expect(primero.getByText('Queso',{exact:true})).toBeVisible();
 await primero.locator('.rt-pick').click();
 await expect(primero.locator('.rt-pick')).toHaveAttribute('aria-pressed','true');
 saturado=true;
 await p.evaluate(()=>ViajesMarcial.invalidar());
 await expect(p.locator('#vj-demora')).toContainText('Modo de emergencia');
 const anteriores=estados;
 await p.evaluate(()=>ViajesMarcial.actualizarEstados());
 expect(estados).toBe(anteriores);
 await expect(primero.locator('.rt-pick')).toHaveAttribute('aria-pressed','true');
 saturado=false;
 await expect(p.locator('#vj-demora')).toContainText('Verificando la recuperación');
 await p.evaluate(()=>ViajesMarcial.invalidar());
 await expect(p.locator('#vj-demora')).toBeHidden();
 await expect(primero.locator('.rt-pick')).toHaveAttribute('aria-pressed','true');
 await p.evaluate(()=>ViajesMarcial.actualizarEstados());
 expect(estados).toBeGreaterThan(anteriores);
 await primero.locator('.rt-pick').click();
 await expect(primero.locator('.rt-pick')).toHaveAttribute('aria-pressed','false');
 expect(cambios).toEqual([]);
 expect(p.errors).toEqual([]);
 await p.close();
});

test('Armado cierra al revocar edición, conserva solo fotos y bloquea la reapertura sin acceso',async({browser})=>{
 const s=setup(),base=s.request;
 const reglas={_permisos_v4:true,'menu.reparto':true,'reparto.armado':true,'reparto.foto':true};
 s.request=async q=>q.name==='marcial_mi_puesto'?{data:{...reglas}}:base(q);
 const p=await abrir(browser,s,'Oscar');
 try{
  const abrirArmado=()=>p.evaluate(()=>ArmadoPedido.abrir({id:'demo',cliente:'Prueba',items:[]}));
  const actualizar=()=>p.evaluate(()=>PuestosMarcial.actualizar());
  const panel=p.locator('#ap-raiz');
  await actualizar();await abrirArmado();
  await expect(panel).toBeVisible();
  reglas['pedido.remito']=false;await actualizar();
  await expect(panel).toBeVisible();
  reglas['reparto.armado']=false;await actualizar();
  await expect(panel).toBeHidden();
  await expect(panel).toBeEmpty();
  await expect(p.locator('#appShell')).toHaveJSProperty('inert',false);
  await abrirArmado();
  await expect(panel).toBeVisible();
  await expect(panel.locator('.ap-footer')).toBeHidden();
  reglas['reparto.foto']=false;await actualizar();await abrirArmado();
  await expect(panel).toBeHidden();
  expect(p.errors).toEqual([]);
 }finally{await p.close();}
});

for(const dispositivo of ['PC','iPad'])test('Sincronización de viajes · '+dispositivo,async({browser})=>{
 const s=setup(),base=s.request,pc=dispositivo==='PC';
 let lecturas=0,fallar=false;
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'mapa.guardar':pc}};
  if(q.name==='marcial_viajes'){
   if(q.args.x.a==='estados')return {data:{}};
   if(q.args.x.a!=='lista')throw Error('Operación no esperada');
   lecturas++;
   if(fallar)return {error:{message:'statement timeout'}};
   return {data:{hoy:'2026-11-20',viajes:[],libres:[],plan:pc,oficina:pc}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:pc?1360:1024,height:768},pc?{}:{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{
   const rpc=sb.rpc;
   sb.rpc=(n,args)=>args?.x?.a==='clientesDemo'?new Promise(()=>{}):rpc(n,args);
   await PuestosMarcial.actualizar();goTab('reparto');
  });
  await expect(p.locator(pc?'#vj-turnos':'#vj .rt-personal')).toBeVisible();
  await p.waitForTimeout(700);
  const inicio=lecturas;
  fallar=true;
  await p.evaluate(()=>{for(let i=0;i<50;i++)ViajesMarcial.invalidar()});
  await expect(p.locator('#vj-aviso')).toContainText('Reconectando');
  const alerta=p.locator('#vj-demora');
  await expect(alerta).toContainText('Modo de emergencia. La base de datos');
  expect(lecturas-inicio).toBe(1);
  fallar=false;
  await expect(p.locator('#vj-aviso')).toBeHidden();
  await expect(alerta).toContainText('Verificando la recuperación');
  expect(lecturas-inicio).toBe(2);
  await p.evaluate(()=>ViajesMarcial.invalidar());
  await expect(alerta).toBeHidden();
  expect(lecturas-inicio).toBe(3);
  await p.route('**/manifest.webmanifest?red=*',r=>r.fulfill({status:200,body:''}));
  await p.evaluate(()=>{
   const rpc=sb.rpc;
   sb.rpc=(n,args)=>args?.x?.a==='lista'?new Promise(resolve=>{
    window.completarLista=()=>resolve(rpc(n,args));
   }):rpc(n,args);
   ViajesMarcial.invalidar();
  });
  await p.waitForFunction(()=>!!window.completarLista);
  await expect(p.locator('#vj-demora')).toBeHidden();
  await p.clock.fastForward(5100);
  await expect(alerta).toContainText('Posible demora del servicio');
  await p.evaluate(()=>window.completarLista());
  await expect(p.locator('#vj-demora')).toBeHidden();
  await p.evaluate(()=>{delete window.completarLista;ViajesMarcial.invalidar()});
  await p.waitForFunction(()=>!!window.completarLista);
  await p.clock.runFor(8100);
  await expect(alerta).toContainText('Modo de emergencia');
  await p.evaluate(()=>window.completarLista());
  await p.context().setOffline(true);
  await expect(alerta).toContainText('Equipo sin conexión');
  await expect(alerta).not.toContainText('base de datos');
  await p.context().setOffline(false);
  await p.waitForTimeout(50);
  expect(p.errors).toEqual([]);
 }finally{await p.close();}
});

for(const caso of ['ráfaga','sin red','dos equipos'])test('Carga iPad · '+caso,async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b','c'].map(id=>({id,cantidad:1,producto:'Producto '+id,medida:'un'}));
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:'listo',vigente:true,
  remito:true,items,tareas:items.map(t=>({...t,hecho:true})),controles:{a:true,b:true,c:true},cargas:{},bajas:{}};
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x);
   if(x.a==='cargaParcial'){parada.cargas={_parcial:x.marcas};viaje.version++}
   return {data:{v:viaje.id,detalle:detalle()}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});await PuestosMarcial.actualizar();goTab('reparto')});
  const filas=p.locator('#vj-bultos[data-tipo=cargas] .bulto');
  await expect(filas).toHaveCount(3);
  if(caso!=='ráfaga')await p.context().setOffline(true);
  const inicioMarca=performance.now();
  const marcadas=await filas.evaluateAll(els=>{
   const caja=els[0].parentElement;
   els.forEach(el=>el.click());
   return caja.querySelectorAll('.hecho[aria-pressed=true]').length
  });
  console.log('Tres marcas visibles en el DOM ('+caso+'), ms',Math.round(performance.now()-inicioMarca));
  expect(marcadas).toBe(3);
  await expect(p.locator('#vj-bultos .hecho')).toHaveCount(3);
  if(caso!=='ráfaga'){
   await expect(p.locator('#vj-aviso')).toContainText('pendientes');
   expect(envios).toHaveLength(0);
   if(caso==='dos equipos'){viaje.version++;parada.cargas={_parcial:{b:true}}}
   await p.context().setOffline(false);
  }
  // Lo que marcó otra persona se suma: no frena ni se pierde.
  await expect.poll(()=>envios.length).toBe(1);
  await expect(p.locator('#vj')).not.toHaveAttribute('aria-busy','true');
  await expect(p.locator('#vj-cola')).toContainText('Sin pendientes');
  await expect(p.locator('#vj-bultos .hecho')).toHaveCount(3);
  expect(envios.map(x=>[x.a,x.marcas])).toEqual([['cargaParcial',{a:true,b:true,c:true}]]);
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});

// 29/12: un solo iPad cargó cuatro productos seguidos y la app dijo que el pedido había cambiado.
// La lectura de la pantalla salió mientras se guardaba la última marca y volvió sin ella.
for(const caso of ['carga','armado'])test('Una lectura vieja no deshace lo recién guardado · '+caso,async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:1,producto:'Producto '+id,medida:'un'}));
 const armado=caso==='armado',todo={a:true,b:true};
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:armado?'preparando':'listo',vigente:!armado,remito:!armado,items,
  tareas:items.map(t=>({...t,zona:'Secos',hecho:!armado,imagenes:[]})),controles:armado?{}:todo,cargas:{},bajas:{}};
 const espera=ms=>new Promise(ok=>setTimeout(ok,ms));
 let p,guardando=null,viejas=0;
 s.request=async q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.separar':true,'reparto.foto':true,'reparto.listo':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='estados')return {data:{}};
   if(x.a==='detalle'){
    const foto=structuredClone({...viaje,separados:[],paradas:[parada]});
    if(guardando){viejas++;await guardando;await espera(25)}
    return {data:foto}
   }
   const ultima=armado?x.a==='pesada':Object.keys(x.marcas||{}).length===2;
   let listo;
   if(ultima){
    guardando=new Promise(ok=>listo=ok);
    const antes=viejas;
    for(let i=0;i<40&&viejas===antes;i++){await p.evaluate(()=>ViajesMarcial.invalidar());await espera(80)}
   }
   if(x.version!==viaje.version)return {error:{code:'P0001',message:'El viaje cambió'}};
   envios.push(x.a);viaje.version++;
   if(x.a==='cargaParcial')parada.cargas={_parcial:x.marcas};
   if(x.a==='cargaPedido')parada.cargas=todo;
   if(x.a==='pesada')parada.tareas.find(t=>t.id===x.i).imagenes.push(x.archivo);
   if(x.a==='separar')parada.tareas.find(t=>t.id===x.i).hecho=true;
   if(listo)setTimeout(()=>{guardando=null;listo()},0);
   return {data:{v:viaje.id}}
  }
  return base(q)
 };
 p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{
   sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});
   sb.storage.from=()=>({upload:async()=>({error:null})});
   await PuestosMarcial.actualizar();goTab('reparto')
  });
  const main=p.locator('#vj-main'),cola=p.locator('#vj-cola');
  if(armado){
   await main.locator('[data-a2=iniciarPedido]').click();
   const png=await p.locator('#vj-titulo').screenshot();
   await main.locator('input[data-f=pesada]').first().setInputFiles({name:'foto.png',mimeType:'image/png',buffer:png});
  }else{
   await expect(main.locator('.bulto')).toHaveCount(2);
   for(const f of await main.locator('.bulto').all())await f.click()
  }
  await expect.poll(()=>envios.includes(armado?'pesada':'cargaParcial')).toBe(true);
  await expect(cola).toContainText('Sin pendientes');
  await p.waitForTimeout(250);
  expect(viejas).toBeGreaterThan(0);
  const paso=main.locator(armado?'[data-a2=separar]':'[data-a2=continuar]');
  expect(await paso.isVisible()).toBe(true);await paso.click();
  await expect.poll(()=>envios.at(-1)).toBe(armado?'separar':'cargaPedido');
  await expect(cola).toContainText('Sin pendientes');
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Dos personas en el mismo pedido · se guarda lo seguro y nunca se pisa lo del otro',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar');
 try{
  const res=await p.evaluate(async()=>{
   const items=['a','b','c'].map(id=>({id,producto:id.toUpperCase(),cantidad:1})),todo={a:true,b:true,c:true};
   const parcial=(...ids)=>({_parcial:Object.fromEntries(ids.map(i=>[i,true]))});
   const nueva=(cargas,extra)=>({id:'v1',version:1,estado:'Preparando',paradas:[{pedido:'p',cliente:'Uno',remito:true,items,controles:todo,cargas,
    tareas:[{id:'a',producto:'A',cantidad:1,hecho:false,peso:null,imagenes:[],...extra}]},{pedido:'q',cliente:'Dos',items,controles:todo,cargas:{},tareas:[]}]});
   const marcas=(...ids)=>({a:'cargaParcial',k:'p',items,marcas:parcial(...ids)._parcial}),carga={a:'cargaPedido',k:'p',items};
   const pesada={a:'pesada',k:'p',i:'a',archivo:'mia.jpg'},separar={a:'separar',k:'p',i:'a',cantidad:1};
   let cuenta=0;
   // Se toca con «antes» en pantalla; cuando llega el envío, el servidor ya tiene «despues».
   async function caso(antes,x,cambiar,toques,cruces=0){
    const h=nueva(antes.cargas||{},antes.tarea),envios=[];
    const vista=structuredClone(h);cambiar(h.paradas[0],h);h.version++;
    let q;
    q=await ColaPreparacion.iniciar({cuenta:'caso-'+(++cuenta),activo:()=>true,cambio(){},refrescar(){},subir:async()=>{},
     async consultar(y){
      if(y.a==='detalle')return structuredClone(h);
      if(cruces-->0)throw Object.assign(Error('El viaje cambió. Actualizá antes de continuar.'),{code:'P0001'});
      envios.push(y.marcas?Object.keys(y.marcas).sort().join(''):y.a);h.version++;return {v:h.id}
     }});
    await q.agregar(vista,x,x.archivo?new Blob(['x']):null,toques);
    for(let i=0;i<120&&q.pendientes().some(r=>!r.conflicto);i++)await new Promise(ok=>setTimeout(ok,50));
    const r=q.pendientes()[0];q.cerrar();
    return r?r.conflicto||'sin resolver':envios.join()||'ya estaba'
   }
   const c=caso,nada=()=>{};
   return {
    sumaAmbos:await c({cargas:parcial('a')},marcas('a','c'),p=>p.cargas=parcial('a','b'),{c:true}),
    respetaLoQueOtroSaco:await c({cargas:parcial('a','b')},marcas('a','b','c'),p=>p.cargas=parcial('a'),{c:true}),
    sacaLaPropia:await c({cargas:{}},marcas(),p=>p.cargas=parcial('a','b'),{a:false}),
    ordenDeLaRuta:await c({cargas:parcial('a')},marcas('a','b'),(p,h)=>h.paradas.reverse(),{b:true}),
    completaConMarcasNuevas:await c({cargas:parcial('a','b')},carga,p=>p.cargas=parcial('a','b','c')),
    completaPeroOtroSaco:await c({cargas:parcial('a','b','c')},carga,p=>p.cargas=parcial('a','c')),
    otroYaCompleto:await c({cargas:parcial('a')},marcas('a','b'),p=>p.cargas={a:true,b:true,c:true},{b:true}),
    otroCompletoYoSaque:await c({cargas:parcial('a')},marcas(),p=>p.cargas={a:true,b:true,c:true},{a:false}),
    rutaSalioCompleta:await c({cargas:parcial('a','b','c')},carga,(p,h)=>{p.cargas={a:true,b:true,c:true};h.estado='En la calle'}),
    cambiaronProductos:await c({cargas:{}},marcas('a'),p=>p.items=[{id:'a',producto:'A',cantidad:9}],{a:true}),
    fotoSeSuma:await c({},pesada,p=>p.tareas[0].imagenes=['otra.jpg']),
    fotoSacada:await c({tarea:{imagenes:['f1']}},separar,p=>p.tareas[0].imagenes=[]),
    otroPeso:await c({},{a:'pesoManual',k:'p',i:'a',peso:4},p=>p.tareas[0].peso=8.5),
    pedidoSacado:await c({cargas:{}},marcas('a'),(p,h)=>h.paradas.shift(),{a:true}),
    muchoMovimiento:await c({cargas:{}},marcas('a'),nada,{a:true},4)
   }
  });
  expect(res).toEqual({
   sumaAmbos:'abc',respetaLoQueOtroSaco:'ac',sacaLaPropia:'b',ordenDeLaRuta:'ab',completaConMarcasNuevas:'cargaPedido',
   completaPeroOtroSaco:'Desde otro equipo sacaron la marca de: B.',otroYaCompleto:'ya estaba',
   otroCompletoYoSaque:'La carga de este pedido ya se confirmó desde otro equipo.',rutaSalioCompleta:'ya estaba',
   cambiaronProductos:'Cambiaron los productos de este pedido.',fotoSeSuma:'pesada',fotoSacada:'Sacaron una foto de este producto.',
   otroPeso:'Ya habían anotado otro peso: 8,5 kg.',pedidoSacado:'ya estaba',muchoMovimiento:'a'
  });
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Si el pedido cambió de verdad, se explica simple y con un toque se sigue',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:1,producto:'Producto '+id,medida:'un'}));
 const parada={pos:1,pedido:'p1',cliente:'Almacén Prueba',direccion:'Calle',etapa:'listo',vigente:true,remito:true,items,
  tareas:items.map(t=>({...t,hecho:true})),controles:{a:true,b:true},cargas:{},bajas:{}};
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:structuredClone({...viaje,paradas:[parada]})};
   if(x.a==='estados')return {data:{}};
   if(x.version!==viaje.version)return {error:{code:'P0001',message:'El viaje cambió'}};
   envios.push(x.a);viaje.version++;parada.cargas=x.a==='cargaPedido'?{a:true,b:true}:{_parcial:x.marcas};
   return {data:{v:viaje.id}}
  }
  return base(q)
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});await PuestosMarcial.actualizar();goTab('reparto')});
  const filas=p.locator('#vj-bultos .bulto'),cola=p.locator('#vj-cola'),panel=p.locator('#vj-panel'),sigue=p.locator('[data-a2=continuar]');
  await expect(filas).toHaveCount(2);
  for(const f of await filas.all())await f.click();
  await expect.poll(()=>Object.keys(parada.cargas._parcial||{}).length).toBe(2);
  await expect(cola).toContainText('Sin pendientes');
  await p.context().setOffline(true);await sigue.click();
  await expect(cola).toContainText('1 pendiente · Sin conexión');
  parada.cargas={_parcial:{a:true}};viaje.version++;const previos=envios.length;
  await p.context().setOffline(false);
  await expect(cola).toHaveText('Revisar el pedido de Almacén Prueba');
  await expect(filas.nth(1)).toHaveAttribute('aria-pressed','false',{timeout:4000});
  await filas.nth(1).click();
  await expect(panel).toBeVisible();
  await expect(panel).toContainText('Desde otro equipo sacaron la marca de: Producto b.');
  await expect(panel).toContainText('Carga completa del pedido');
  expect(await panel.innerText()).not.toMatch(/conflicto|sincroniz|descartar|operaci/i);
  await shot(p,'pedido-cambio');
  expect(envios.length).toBe(previos);
  await panel.locator('[data-a2=descartarPendiente]').click();
  await expect(panel).toHaveCount(0);await expect(cola).toHaveText('Sin pendientes');
  await expect(filas.nth(0)).toHaveAttribute('aria-pressed','true');
  await filas.nth(1).click();await expect(cola).toHaveText('Sin pendientes');await sigue.click();
  await expect.poll(()=>parada.cargas).toEqual({a:true,b:true});
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

// «conflicto»: cambió esta parada y hay que mirarla. «otra parada»: cambió el resto de la ruta y lo hecho acá sigue valiendo.
for(const caso of ['llegada','conflicto','otra parada','cobro','foto'])test('Borrador local · '+caso,async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:3,estado:'En la calle',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',llegada:['cobro','foto'].includes(caso)?'2026-11-20T12:00:00Z':null,
  instruccion:'Cobrar',items:[{id:1,cantidad:1,producto:'Queso'}],bajas:{1:{n:1}},cargas:{}};
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.ruta':true,'reparto.llegar':true,
   'reparto.entregar':true,'reparto.cobrar':true,'reparto.foto':true}};
  if(q.upload){envios.push('foto');return {data:{path:q.upload}}}
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x.a);
   return {data:{v:viaje.id,detalle:detalle()}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 try{
  await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
  await expect(p.locator('#vj-main')).toContainText('Prueba');
  await p.context().setOffline(true);
  if(caso==='cobro'){
   await p.locator('#vj [data-a2=pago]').filter({hasText:'Efectivo'}).first().click({timeout:3000});
   for(const key of ['3','5','0','accept'])await p.locator('[data-np="'+key+'"]').click({timeout:3000});
   await p.locator('#vj [data-a2=entrega]').click();
  }else if(caso==='foto'){
   await p.evaluate(()=>{
    window.subidas=0;
    sb.auth.getSession=async()=>({data:{session:{user:{id:'test'}}}});
    sb.storage.from=()=>({upload:async()=>{window.subidas++;return {error:null}}});
   });
   const png=await p.locator('#vj-titulo').screenshot();
   await p.locator('#vj input[data-f=foto]').setInputFiles({name:'foto.png',mimeType:'image/png',buffer:png},{timeout:3000});
  }else await p.locator('#vj [data-a2=llegue]').click();
  const dlg=p.locator('#vj-local');
  await expect(dlg).toBeVisible();
  expect(envios).toEqual([]);
  if(['conflicto','otra parada'].includes(caso))viaje.version++;
  if(caso==='conflicto')parada.instruccion='No cobrar';
  await p.context().setOffline(false);
  await p.waitForTimeout(450);
  expect(envios).toEqual([]);
  if(caso==='foto')expect(await p.evaluate(()=>window.subidas)).toBe(0);
  if(caso==='cobro')await expect(dlg).toContainText('350');
  p.on('dialog',dialog=>dialog.accept());
  await dlg.getByText('Revisar y enviar').click();
  if(caso==='conflicto'){
   await expect(dlg).toContainText('Cambió la ruta');
   expect(envios).toEqual([]);
  }else{
   await expect(dlg).toHaveCount(0);
   await expect.poll(()=>envios.length).toBe(1);
   expect(envios).toEqual([caso==='cobro'?'entrega':caso==='foto'?'foto':'llegue']);
   if(caso==='foto')expect(await p.evaluate(()=>window.subidas)).toBe(1);
  }
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});

test('Diario de preparación · sin red, control y carga, reapertura, confirmación perdida y salida',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[],recibidos=new Map();
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:1,producto:'Producto '+id,medida:'un'}));
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:'listo',vigente:true,
  remito:true,items,tareas:items.map(t=>({...t,hecho:true})),controles:{},cargas:{},bajas:{}};
 let fallo=true;
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.control':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x);
   if(recibidos.has(x.op)){
    if(JSON.stringify(x)!==recibidos.get(x.op))throw Error('Se alteró el reintento');
    return {data:{v:viaje.id}};
   }
   if(x.version!==viaje.version)return {error:{code:'P0001',message:'El viaje cambió'}};
   if(x.a==='controlPedido'){parada.controles={a:true,b:true};parada.lineas=items}
   else if(x.a==='cargaParcial')parada.cargas={_parcial:x.marcas};
   else if(x.a==='cargaPedido')parada.cargas={a:true,b:true};
   else throw Error('Operación inesperada '+x.a);
   recibidos.set(x.op,JSON.stringify(x));viaje.version++;
   if(fallo){fallo=false;return {error:{message:'Failed to fetch'},status:0}}
   return {data:{v:viaje.id}};
  }
  return base(q)
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 const abrirRuta=async(uid='operador')=>{
  await p.evaluate(async uid=>{
   state.who='Oscar';state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');
   sb.auth.getSession=async()=>({data:{session:{user:{id:uid}}}});
   mostrarApp();await PuestosMarcial.actualizar();goTab('reparto')
  },uid);
  await expect(p.locator('#vj-cola')).toBeVisible()
 };
 try{
  await abrirRuta();
  const filas=p.locator('#vj-bultos .bulto'),paso=p.locator('#vj-paso button');
  await expect(filas).toHaveCount(2);
  await p.context().setOffline(true);
  for(const tipo of ['controles','cargas']){
   await expect(p.locator('#vj-bultos')).toHaveAttribute('data-tipo',tipo);
   for(const fila of await filas.all())await fila.click();
   await paso.click();
  }
  await expect(p.locator('#vj-cola')).toContainText('3 pendientes');
  await expect(p.locator('#vj-main')).toContainText('Pedidos cargados');
  await p.locator('[data-a2=salir]').click();
  await expect(p.locator('#vj-aviso')).toContainText('falta guardar lo último');
  expect(envios).toEqual([]);
  await p.context().setOffline(false);
  await expect.poll(()=>envios.length).toBe(1);
  await p.reload();
  await expect(p.locator('#whoModal')).toHaveClass(/open/);
  await abrirRuta('otra-cuenta');
  await expect(p.locator('#vj-cola')).toContainText('Sin pendientes');
  expect(envios).toHaveLength(1);
  await p.reload();
  await expect(p.locator('#whoModal')).toHaveClass(/open/);
  await abrirRuta();
  await expect(p.locator('#vj-cola')).toContainText('Sin pendientes');
  await expect(p.locator('#vj-main')).toContainText('Pedidos cargados');
  expect(envios.map(x=>x.a)).toEqual(['controlPedido','controlPedido','cargaParcial','cargaPedido']);
  expect(envios[1]).toEqual(envios[0]);expect(recibidos.size).toBe(3);
  expect(parada.cargas).toEqual({a:true,b:true});expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Diario de preparación · conserva foto y peso, tolera dos pestañas y cambios de otra parada',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar');
 try{
  await p.context().setOffline(true);
  await p.evaluate(async()=>{
   const cuenta='operador-1';
   const tarea={id:'a',producto:'A',cantidad:3,hecho:false,imagenes:[],peso:null};
   const v={id:'v',version:4,estado:'Preparando',paradas:[{pedido:'p',cliente:'Prueba',tareas:[tarea]},{pedido:'otro',cliente:'Otro',tareas:[]}]};
   window.servidor=structuredClone(v);window.guardadas=[];window.fotos=0;
   const opciones={cuenta,activo:()=>true,cambio:()=>{},refrescar:()=>{},
    async subir(archivo,blob){
     if(archivo!=='foto.jpg'||await blob.text()!=='imagen')throw Error('Foto dañada');
     window.fotos++
    },
    async consultar(x){
     const h=window.servidor;
     if(x.a==='detalle')return structuredClone(h);
     if(x.version!==h.version)throw Error('Versión incorrecta');
     window.guardadas.push(x.a);
     const t=h.paradas[0].tareas[0];
     if(x.a==='pesada')t.imagenes.push(x.archivo);
     if(x.a==='pesoManual')t.peso=x.peso;
     if(x.a==='separar')t.hecho=true;
     h.version++;return {v:h.id}
    }};
   const q=await ColaPreparacion.iniciar(opciones);
   await q.agregar(v,{a:'pesada',k:'p',i:'a',archivo:'foto.jpg'},new Blob(['imagen']));
   await q.agregar(q.vista(v),{a:'pesoManual',k:'p',i:'a',peso:4,anterior:null});
   await q.agregar(q.vista(v),{a:'separar',k:'p',i:'a',cantidad:3});
   q.cerrar();
   window.servidor.version++;window.servidor.paradas[1].cliente='Editado en oficina';
   window.q1=await ColaPreparacion.iniciar(opciones);
   window.q2=await ColaPreparacion.iniciar(opciones)
  });
  expect(await p.evaluate(()=>{
   const v=q1.vista(servidor);
   return [v.paradas[0].tareas[0].hecho,v.paradas[0].tareas[0].peso,v.paradas[1].cliente,q1.pendientes().length]
  })).toEqual([true,4,'Editado en oficina',3]);
  await p.context().setOffline(false);
  await p.evaluate(()=>{q1.reanudar();q2.reanudar()});
  await expect.poll(()=>p.evaluate(()=>q1.pendientes().length+q2.pendientes().length)).toBe(0);
  expect(await p.evaluate(()=>[guardadas,fotos,servidor.version])).toEqual([['pesada','pesoManual','separar'],1,8]);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Diario de preparación · mismo peso compatible, peso diferente bloqueado y caja excluida',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar');
 try{
  await p.context().setOffline(true);
  const excluidas=await p.evaluate(async()=>{
   const h={id:'v1',version:1,estado:'Preparando',paradas:['a','b'].map(pedido=>({pedido,tareas:[{id:'1',peso:null}]}))};
   window.escrituras=[];
   window.colaTest=await ColaPreparacion.iniciar({cuenta:'prueba',activo:()=>true,cambio:()=>{},refrescar:()=>{},
    async consultar(x){
     if(x.a==='detalle')return structuredClone(h);
     escrituras.push(x);return {v:h.id}
    }});
   for(const k of ['a','b'])await colaTest.agregar(h,{a:'pesoManual',k,i:'1',peso:5,anterior:null});
   h.paradas[0].tareas[0].peso=5;h.paradas[1].tareas[0].peso=8;h.version++;
   return ['entrega','rendir','finalizar','salir','ausente','documentar','ordenar'].filter(a=>ColaPreparacion.tipos.has(a))
  });
  expect(excluidas).toEqual([]);
  await p.context().setOffline(false);
  await p.evaluate(()=>colaTest.reanudar());
  await expect.poll(()=>p.evaluate(()=>colaTest.pendientes().filter(q=>q.conflicto).length)).toBe(1);
  expect(await p.evaluate(()=>[escrituras.length,colaTest.pendientes().map(q=>q.x.k)])).toEqual([0,['b']])
 }finally{await p.close()}
});

test('Diario de preparación · armado de dos productos, foto sin red, aviso en vivo y sincronización',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'vv',version:1,estado:'Preparando',nombre:'Ruta local',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:1,producto:'Producto '+id,medida:'un'}));
 const parada={pedido:'pp',pos:1,cliente:'Local original',direccion:'Calle',vigente:true,etapa:'preparando',
  remito:false,items,tareas:items.map(t=>({...t,zona:'Secos',hecho:false,imagenes:[]})),controles:{},cargas:{},bajas:{}};
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.separar':true,'reparto.foto':true,'reparto.listo':true,'reparto.ver_foto':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:{...viaje,separados:[],paradas:[parada]}};
   if(x.a==='estados')return {data:{}};
   envios.push(x.a);
   const tarea=parada.tareas.find(t=>t.id===x.i);
   if(x.a==='pesada')tarea.imagenes.push(x.archivo);
   if(x.a==='separar')tarea.hecho=true;
   if(parada.tareas.every(t=>t.hecho))parada.etapa='listo';
   viaje.version++;return {data:{v:x.v}}
  }
  return base(q)
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{
   sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});
   window.subidas=[];sb.storage.from=()=>({upload:async(path,blob)=>{subidas.push([path,blob.size]);return {error:null}}});
   RepartoVivo.detener();
   const original=sb.channel;
   sb.channel=n=>n.startsWith('reparto-vivo-')?{on(tipo,f,cb){
    if(f.table==='reparto_pulso')window.pulso=cb;
    if(tipo==='system')window.sistema=cb;
    return this
   },subscribe(cb){cb('SUBSCRIBED');return this}}:original(n);
   await PuestosMarcial.actualizar();goTab('reparto');RepartoVivo.montar();
   sistema({extension:'postgres_changes',status:'ok'})
  });
  const main=p.locator('#vj-main');
  await expect(main).toContainText('Local original');
  parada.cliente='Cambio en oficina';viaje.version++;
  await p.evaluate(()=>pulso({eventType:'UPDATE'}));
  await expect(main).toContainText('Cambio en oficina',{timeout:3400});
  const png=await p.locator('#vj-titulo').screenshot();
  await p.context().setOffline(true);
  for(const t of items){
   const iniciar=main.locator('[data-a2=iniciarPedido]');
   if(await iniciar.isVisible())await iniciar.click();
   const foto=main.locator('input[data-f=pesada]').first();
   await foto.setInputFiles({name:'foto.png',mimeType:'image/png',buffer:png},{timeout:3500});
   await main.locator('[data-a2=separar]').click({timeout:3500});
   await expect(p.locator('#vj')).not.toHaveAttribute('aria-busy','true')
  }
  await expect(main).toContainText('Esperando remitos');
  await expect(p.locator('#vj-cola')).toContainText('4 pendientes');
  await p.locator('#vj-herr [data-a2=galeria]').click({timeout:3000});
  await expect(p.locator('#vj-panel img')).toHaveCount(2);
  await p.locator('#vj-panel [data-a2=cerrar]').click();
  expect(envios).toEqual([]);
  await p.context().setOffline(false);
  await expect(p.locator('#vj-cola')).toContainText('Sin pendientes');
  expect(envios).toEqual(['pesada','separar','pesada','separar']);
  const fotos=await p.evaluate(()=>subidas);
  expect(fotos).toHaveLength(2);
  expect(fotos.map(t=>t[0])).toEqual(parada.tareas.map(t=>t.imagenes[0]));
  expect(fotos.every(t=>t[1]>0)).toBe(true);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Diario de preparación · almacenamiento lleno, permiso denegado y cambios de oficina sin ruta',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar');
 try{
  await p.context().setOffline(true);
  const inicial=await p.evaluate(async()=>{
   const h={id:'sin-ruta',estado:'Preparando',version:0,paradas:['a','b','c'].map(pedido=>({pedido,sello:'abc',tareas:[{id:'1',peso:null}]}))};
   window.enviadas=[];
   window.localTest=await ColaPreparacion.iniciar({cuenta:'operador',activo:()=>true,cambio:()=>{},refrescar:()=>{},
    async consultar(x){
     if(x.a==='detalle'){
      if(x.v!==null||x.previo!=='si'||x.ids.length!==1)throw Error('Consulta inválida');
      return structuredClone(h)
     }
     enviadas.push(x);
     if(x.k==='a')throw Object.assign(Error('Sin permiso'),{code:'42501'});
     return {v:'sin-ruta'}
    }});
   const peso=k=>({a:'pesoManual',k,i:'1',peso:4,anterior:null});
   await localTest.agregar(h,peso('a'));
   const put=IDBObjectStore.prototype.put;
   let mensaje;
   try{
    IDBObjectStore.prototype.put=function(){throw new DOMException('Sin espacio','QuotaExceededError')};
    await localTest.agregar(h,peso('b'))
   }catch(e){mensaje=e.message}finally{IDBObjectStore.prototype.put=put}
   const conservadas=localTest.pendientes().map(r=>r.x.k);
   await localTest.agregar(h,peso('c'));
   return [mensaje,conservadas]
  });
  expect(inicial[0]).toContain('No se guardó');expect(inicial[1]).toEqual(['a']);
  await p.context().setOffline(false);
  await p.evaluate(()=>localTest.reanudar());
  await expect.poll(()=>p.evaluate(()=>localTest.pendientes().map(r=>r.conflicto))).toEqual(['Sin permiso']);
  expect(await p.evaluate(()=>enviadas.map(r=>[r.v,r.previo,r.sello,r.k]))).toEqual([[null,'si','abc','a'],[null,'si','abc','c']]);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto libera una lectura colgada y espera la confirmación de la escritura',async({browser})=>{
 const s=setup(),base=s.request;
 s.request=q=>q.name==='marcial_mi_puesto'?{data:{'menu.reparto':true}}:
  q.name==='marcial_viajes'?{data:{hoy:'2026-11-20',viajes:[],libres:[],plan:true,oficina:true}}:
  q.name==='reparto_gestion_paradas'?{data:[]}:base(q);
 const p=await abrir(browser,s,'Oscar');
 try{
  await p.evaluate(async()=>{
   await PuestosMarcial.actualizar();
   const rpc=sb.rpc;
   window.abortadas=window.escrituras=window.lecturas=0;
   sb.rpc=(n,args)=>{
    if(n==='marcial_viajes'){
     if(args.x.a==='lista'&&++window.lecturas===1)return {abortSignal(signal){
      signal.onabort=()=>window.abortadas++;
      return new Promise(()=>{});
     }};
     if(args.x.a==='entrega'){
      window.escrituras++;
      return new Promise(resolve=>window.confirmar=resolve);
     }
    }
    return rpc(n,args);
   };
   goTab('reparto');
  });
  await expect(p.locator('#vj')).toHaveAttribute('aria-busy','true');
  await p.evaluate(()=>{window.escritura=document.querySelector('#vj').consultar('marcial_viajes',{x:{a:'entrega'}})});
  await p.clock.runFor(10100);
  await expect(p.locator('#vj')).not.toHaveAttribute('aria-busy','true');
  await expect(p.locator('#vj-turnos')).toBeVisible();
  expect(await p.evaluate(async()=>{
   window.confirmar({data:'ok'});
   return [window.abortadas,window.escrituras,(await window.escritura).data];
  })).toEqual([1,1,'ok']);
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});

test('Reparto distingue red lenta y servicio lento sin repetir escrituras',async({browser})=>{
 const s=setup(),base=s.request;
 s.request=q=>q.name==='marcial_mi_puesto'?{data:{'menu.reparto':true}}:
  q.name==='marcial_viajes'?{data:{hoy:'2026-11-20',viajes:[],libres:[],plan:true,oficina:true}}:
  q.name==='reparto_gestion_paradas'?{data:[]}:base(q);
 const p=await abrir(browser,s,'Oscar');
 try{
  await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
  await expect(p.locator('#vj-turnos')).toBeVisible();
  await p.waitForTimeout(600);
  await p.evaluate(()=>{
   const fetchReal=window.fetch,rpc=sb.rpc;
   window.controles=0;
   window.fetch=(url,op)=>{
    if(!String(url).includes('manifest.webmanifest?red='))return fetchReal(url,op);
    window.controles++;
    return new Promise(resolve=>setTimeout(()=>resolve({ok:true}),1800));
   };
   window.operaciones=0;
   sb.rpc=(nombre,args)=>{
    if(nombre!=='operacion_simulada')return rpc(nombre,args);
    window.operaciones++;
    return Promise.resolve({status:0,error:{message:'Failed to fetch'}});
   };
  });
  await p.evaluate(async()=>{
   const vj=document.querySelector('#vj');
   await vj.consultar('operacion_simulada',{});
   await vj.consultar('operacion_simulada',{});
  });
  await p.clock.fastForward(1900);
  await expect(p.locator('#vj-demora')).toContainText('Conexión del equipo inestable');
  expect(await p.evaluate(()=>[window.operaciones,window.controles])).toEqual([2,1]);
  expect(p.errors).toEqual([]);
 }finally{await p.close();}
});

test('Canal de Reparto exige confirmación de PostgreSQL y recupera la conexión',async({browser})=>{
 const s=setup({reparto:true});
 const p=await abrir(browser,s,'Oscar');
 try{
  const tablas=await p.evaluate(()=>{
   RepartoVivo.detener();
   const canal=sb.channel;
   window.tablas=[];
   sb.channel=nombre=>{
    if(!nombre.startsWith('reparto-vivo-'))return canal(nombre);
    return {on(tipo,filtro,cb){
      if(tipo==='system')window.respuestaCanal=cb;
      if(tipo==='postgres_changes')tablas.push(filtro.table);
      return this;
     },subscribe(cb){cb('SUBSCRIBED');return this}};
   };
   goTab('reparto');RepartoVivo.montar();
   return tablas;
  });
  expect(tablas.sort()).toEqual(['pedido_items','pedidos','prep_cola','prep_items','prep_pedidos','prep_productos','reparto_pulso']);
  expect(await p.evaluate(()=>RepartoVivo.enVivo())).toBe(false);
  for(const status of ['ok','error','ok']){
   expect(await p.evaluate(status=>{
    respuestaCanal({extension:'postgres_changes',status});
    return RepartoVivo.enVivo();
   },status)).toBe(status==='ok');
  }
  expect(p.errors).toEqual([]);
 }finally{await p.close();}
});

// ── Entregas y cobros con respuesta perdida, lenta o rechazada ──
async function calle(browser,{alEnviar,parada:extra={}}){
 const s=setup({reparto:true}),base=s.request,envios=[],aplicados=new Map(),ctl={caido:false,lecturas:0};
 const viaje={id:'10000000-0000-4000-8000-000000000001',version:3,estado:'En la calle',nombre:'Prueba',fecha:'2026-11-20',salida:'2026-11-20T12:00:00Z',total:1,terminadas:0};
 const parada={pos:1,pedido:'p1',cliente:'Cliente ficticio',direccion:'Calle 1',llegada:null,resultado:null,pago:null,vigente:true,remito:true,etapa:'listo',
  items:[],tareas:[],controles:{},cargas:{},bajas:{},...extra};
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.quitar_foto':true,'reparto.ruta':true,'reparto.llegar':true,'reparto.entregar':true,'reparto.cobrar':true,'reparto.foto':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(['lista','detalle','estados'].includes(x.a)){
    if(ctl.caido)return {status:0,error:{message:'Failed to fetch'}};
    ctl.lecturas++;
    return {data:x.a==='lista'?{hoy:viaje.fecha,viajes:[viaje],libres:[]}:x.a==='detalle'?structuredClone({...viaje,paradas:[parada]}):{}};
   }
   envios.push(x);
   const aplicar=()=>{
    if(aplicados.has(x.op)){expect(JSON.stringify(x)).toBe(aplicados.get(x.op));return {data:{v:viaje.id}}}
    if(x.version!==viaje.version)return {error:{code:'P0001',message:'El viaje cambió. Actualizá.'},status:400};
    if(x.quitar)parada[x.a]=null;
    if(x.a==='llegue')parada.llegada='2026-11-20T12:30:00Z';
    aplicados.set(x.op,JSON.stringify(x));viaje.version++;
    return {data:{v:viaje.id}}
   };
   return alEnviar({x,n:envios.length,aplicar,viaje,ctl})
  }
  return base(q)
 };
 const p=await abrir(browser,s,'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 const entrar=async()=>{
  await p.evaluate(async()=>{
   state.who='Oscar';state.pin='ok';ultimoRefresh=Date.now();document.getElementById('whoModal').classList.remove('open');
   mostrarApp();await PuestosMarcial.actualizar();goTab('reparto')
  })
 };
 await entrar();await expect(p.locator(extra.llegada?'#vj [data-a2=entrega]':'#vj [data-a2=llegue]')).toBeVisible();
 return {p,envios,aplicados,ctl,viaje,entrar,reabrir:async()=>{await p.reload();await expect(p.locator('#whoModal')).toHaveClass(/open/);await entrar()}}
}
const perdida={status:0,error:{message:'Failed to fetch'}};

test('Reparto · respuesta perdida: se confirma sola con el mismo identificador',async({browser})=>{
 const c=await calle(browser,{alEnviar:({n,aplicar})=>{const r=aplicar();return n===1?perdida:r}});
 try{
  await c.p.locator('#vj [data-a2=llegue]').click();
  await expect.poll(()=>c.envios.length).toBe(2);
  expect(c.envios[1]).toEqual(c.envios[0]);expect(c.aplicados.size).toBe(1);
  await expect(c.p.locator('#vj [data-a2=llegue]')).toHaveCount(0);
  await expect(c.p.locator('#vj-incierta')).toBeHidden();
  expect(await c.p.evaluate(()=>localStorage.getItem('vj-incierta:Oscar'))).toBe(null);
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

test('Reparto · sin respuesta: libera la pantalla, sobrevive al cierre y no duplica',async({browser})=>{
 test.setTimeout(90000);
 const c=await calle(browser,{alEnviar:({n,aplicar})=>{const r=aplicar();return n<=2?new Promise(()=>{}):r}});
 try{
  await c.p.locator('#vj [data-a2=llegue]').click();
  const aviso=c.p.locator('#vj-incierta');
  await expect(aviso).toContainText('Falta confirmar: Llegada · Cliente ficticio',{timeout:45000});
  await expect(c.p.locator('#vj')).not.toHaveAttribute('aria-busy','true');
  await c.reabrir();
  await expect.poll(()=>c.envios.length,{timeout:15000}).toBe(3);
  expect(c.envios[2]).toEqual(c.envios[0]);expect(c.aplicados.size).toBe(1);
  await expect(aviso).toBeHidden();
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

test('Reparto · repetir a mano reutiliza el identificador y un rechazo queda a la vista',async({browser})=>{
 test.setTimeout(90000);
 const c=await calle(browser,{alEnviar:({n,aplicar,viaje})=>{
  if(n<=2)return perdida;                       // no llegó al servidor
  if(n===3){viaje.version++;return aplicar()}   // otra persona cambió la ruta
  return aplicar()
 }});
 try{
  await c.p.locator('#vj [data-a2=llegue]').click();
  const aviso=c.p.locator('#vj-incierta');
  await expect(aviso).toContainText('Falta confirmar',{timeout:15000});
  await aviso.getByText('Revisar ahora').click();
  await expect(aviso).toContainText('No se guardó: Llegada');
  expect(new Set(c.envios.map(x=>x.op)).size).toBe(1);expect(c.aplicados.size).toBe(0);
  await expect.poll(()=>c.p.evaluate(()=>document.querySelector('#vj-incierta').hidden)).toBe(false);
  await c.p.waitForTimeout(1500);
  await c.p.locator('#vj [data-a2=llegue]').click();
  await expect(aviso).toBeHidden();
  await expect.poll(()=>c.aplicados.size).toBe(1);
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

test('Reparto · al abrir sin servidor muestra la última ruta guardada y se recupera',async({browser})=>{
 test.setTimeout(60000);
 const c=await calle(browser,{alEnviar:({aplicar})=>aplicar()});
 try{
  await c.p.waitForTimeout(100);c.ctl.caido=true;
  await c.reabrir();
  await expect(c.p.locator('#vj-copia')).toContainText('Mostrando lo guardado');
  await expect(c.p.locator('#vj-main')).toContainText('Cliente ficticio');
  c.ctl.caido=false;
  await expect(c.p.locator('#vj-copia')).toBeHidden({timeout:30000});
  await expect(c.p.locator('#vj-main')).toContainText('Cliente ficticio');
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

test('Reparto · un rechazo definitivo se informa una vez y no bloquea el siguiente intento',async({browser})=>{
 const c=await calle(browser,{alEnviar:({n,aplicar})=>n===1?{status:500,error:{code:'40001',message:'Revisá la ruta'}}:aplicar()});
 try{
  await c.p.locator('#vj [data-a2=llegue]').click();
  await expect(c.p.locator('#vj-aviso')).toContainText('Revisá la ruta');
  await c.p.waitForTimeout(2500);expect(c.envios).toHaveLength(1);
  await expect(c.p.locator('#vj-incierta')).toBeHidden();
  await c.p.locator('#vj [data-a2=llegue]').click();
  await expect.poll(()=>c.aplicados.size).toBe(1);
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

// Oficina con una ruta ya creada, una parada y tres pedidos libres.
async function oficina(browser,{fallarEn=0}={}){
 const s=setup(),base=s.request,hoy='2026-11-20',envios=[],rpcs=[];
 const viaje={id:'20000000-0000-4000-8000-000000000001',version:3,estado:'Preparando',nombre:'Ruta ficticia',fecha:hoy,salida:null,total:1,terminadas:0};
 const pedido=(k,mas={})=>({pedido:k,cliente:'Local '+k,fecha:hoy,turno:'manana',direccion:'Calle '+k,destino:null,etapa:'por_preparar',geo:[-31.63,-60.7],tareas:[{id:k+'1',cantidad:2,medida:'kg',producto:'Queso',hecho:false,imagenes:['pedido-'+k+'/f.jpg']}],items:[],controles:{},cargas:{},bajas:{},...mas});
 const paradas=[pedido('a',{pos:1})],libres=[pedido('b'),pedido('c'),pedido('e',{geo:null,direccion:'Santiago del Estero 3018, Santa Fe'})];
 const ver=()=>structuredClone({...viaje,total:paradas.length,paradas});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:Object.fromEntries(['menu.reparto','mapa.guardar','mapa.ubicaciones','mapa.ubicar','mapa.corregir','mapa.destinos','reparto.enviar','reparto.ver_foto','reparto.quitar_foto','reparto.foto','reparto.armado','pedido.fecha_entrega','pedido.remito'].map(k=>[k,true]))};
  if(q.name==='reparto_gestion_paradas')return {data:[]};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy,plan:true,oficina:true,puede_turno:true,viajes:[{...viaje,total:paradas.length,paradas:[]}],libres:structuredClone(libres)}};
   if(x.a==='estados')return {data:{}};
   if(x.a==='detalle')return {data:ver()};
   envios.push(x);
   if(envios.length===fallarEn)return {error:{code:'P0001',message:'Pedido ya asignado'},status:400};
   if(x.version!==viaje.version)return {error:{code:'P0001',message:'El viaje cambió. Actualizá.'},status:400};
   if(x.a==='incorporar'){
    const j=libres.findIndex(p=>p.pedido===x.k);
    if(j<0||x.ids.length!==paradas.length+1||!x.origenes[x.k])return {error:{code:'P0001',message:'Faltan o se repiten pedidos'},status:400};
    paradas.push(...libres.splice(j,1));paradas.sort((a,b)=>x.ids.indexOf(a.pedido)-x.ids.indexOf(b.pedido))
   }
   if(x.a==='quitarFoto')paradas[0].tareas[0].imagenes=[];
   viaje.version++;return {data:{v:viaje.id,detalle:ver()}}
  }
  if(['pedido_destino_asignar','cliente_reubicar','cliente_destino_ubicar'].includes(q.name)){rpcs.push([q.name,q.args]);return {data:null}}
  return base(q)
 };
 return {s,envios,rpcs,paradas,libres,viaje}
}
const entrarOficina=async(browser,o)=>{
 const p=await abrir(browser,o.s,'Oscar',{width:1360,height:768});
 await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
 await expect(p.locator('#vj-turnos [data-libre=b]')).toBeVisible();
 return p
};

test('Reparto · suma varios pedidos juntos a una ruta creada, uno por operación',async({browser})=>{
 const o=await oficina(browser),p=await entrarOficina(browser,o);
 try{
  await p.locator('[data-libre=b] .rt-pick').click();await p.locator('[data-libre=c] .rt-pick').click();
  await p.locator('.sumar-ruta').click();
  await expect(p.locator('#vj-panel')).toContainText('2 pedidos');
  await p.locator('#vj-panel [data-a2=incorporarEn]').click();
  await expect(p.locator('#vj .rt-revisar.nueva')).toHaveCount(2);
  await p.locator('#vj .rt-conf .rt-ok').click();
  await expect.poll(()=>o.paradas.length).toBe(3);
  expect(o.envios.map(x=>[x.a,x.k,x.ids.length,x.version])).toEqual([['incorporar','b',2,3],['incorporar','c',3,4]]);
  expect(new Set(o.envios.map(x=>x.op)).size).toBe(2);
  // Desde la ruta abierta: marcar en el panel y sumar.
  await p.locator('#vj [data-a2=pendientes]').click();
  await expect(p.locator('#vj-panel [data-a2=sumarMarcados]')).toBeDisabled();
  await p.locator('#vj-panel [data-a2=marcarSumar][data-k=e]').click();
  await shot(p,'sumar-varios');
  await p.locator('#vj-panel [data-a2=sumarMarcados]').click();
  await expect(p.locator('#vj .rt-revisar.nueva')).toHaveCount(1);
  await p.locator('#vj .rt-conf .rt-ok').click();
  await expect.poll(()=>o.paradas.length).toBe(4);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · iPhone: suma pedidos a una ruta creada y vuelve a la espera',async({browser})=>{
 const o=await oficina(browser),p=await abrir(browser,o.s,'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 const sinDesborde=()=>p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);
 try{
  await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
  await p.locator('#vj-main [data-a2=ver]').first().click();
  await expect(p.locator('#vj-main')).toContainText('Esperando salida');
  await p.locator('#vj [data-a2=sumarCelular]').click();
  await p.locator('#vj-panel [data-a2=marcarSumar][data-k=b]').click();
  await p.locator('#vj-panel [data-a2=marcarSumar][data-k=c]').click();
  await shot(p,'iphone-sumar-panel');
  await p.locator('#vj-panel [data-a2=sumarMarcados]').click();
  await expect(p.locator('#vj .rt-revisar.nueva')).toHaveCount(2);
  expect(await sinDesborde()).toBe(true);await shot(p,'iphone-sumar-orden');
  await p.locator('#vj .rt-conf .rt-ok').click();
  await expect.poll(()=>o.paradas.length).toBe(3);
  expect(o.envios.map(x=>[x.a,x.k])).toEqual([['incorporar','b'],['incorporar','c']]);
  expect(new Set(o.envios.map(x=>x.op)).size).toBe(2);
  await expect(p.locator('#vj-main')).toContainText('Esperando salida');
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · iPhone: lo marcado en Pedidos se suma a la ruta desde el tablero',async({browser})=>{
 const o=await oficina(browser),p=await abrir(browser,o.s,'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 try{
  await p.evaluate(async()=>{await PuestosMarcial.actualizar();ViajesMarcial.desdePedidos(['b'])});
  await expect(p.locator('#vj-turnos [data-libre=b] .rt-pick')).toHaveAttribute('aria-pressed','true');
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await p.locator('.sumar-ruta').click();await shot(p,'iphone-tablero');
  await p.locator('#vj-panel [data-a2=incorporarEn]').click();
  await p.locator('#vj .rt-conf .rt-ok').click();
  await expect.poll(()=>o.paradas.map(x=>x.pedido)).toEqual(['a','b']);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · si uno falla al sumar varios, avisa cuántos entraron y no repite',async({browser})=>{
 const o=await oficina(browser,{fallarEn:2}),p=await entrarOficina(browser,o);
 try{
  await p.locator('[data-libre=b] .rt-pick').click();await p.locator('[data-libre=c] .rt-pick').click();
  await p.locator('.sumar-ruta').click();await p.locator('#vj-panel [data-a2=incorporarEn]').click();
  await p.locator('#vj .rt-conf .rt-ok').click();
  await expect(p.locator('#vj-aviso')).toContainText('Se sumaron 1 de 2 pedidos');
  expect(o.envios.length).toBe(2);expect(o.paradas.map(x=>x.pedido)).toEqual(['a','b']);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · ubica un pedido con otra dirección que la ficha y corrige un pin existente',async({browser})=>{
 const o=await oficina(browser),p=await entrarOficina(browser,o);
 try{
  await p.evaluate(()=>{
   const orig=sb.from;window.pedidos=[];
   const filas={pedidos:k=>({cliente_id:'c1',direccion_id:null,cliente:'Local '+k,direccion:k==='e'?'Santiago del Estero 3018, Santa Fe':'Calle '+k,estado:'Pendiente',retiro:false}),
    clientes:()=>({id:'c1',direccion:window.dirFicha,latitud:-31.6,longitud:-60.7,ubicacion_pendiente:false})};
   sb.from=t=>{if(!filas[t])return orig(t);let k;const q={select:()=>q,is:()=>q,eq(c,v){if(c==='id')k=v;return q},maybeSingle:async()=>({data:filas[t](k)}),then:(a,b)=>orig(t).then(a,b)};return q};
   window.UbicacionCliente={elegir:async x=>{window.pedidos.push(x);return {latitud:-31.65,longitud:-60.71}}};
   window.dirFicha='Sgo. del Estero 3018'
  });
  await p.locator('[data-libre=e] .rt-pick').click();
  await p.locator('#vj .rt-paso .rt-poner-pin:not(.rt-mover-pin)').click();
  await expect.poll(()=>o.rpcs.length).toBe(1);
  expect(o.rpcs[0][0]).toBe('pedido_destino_asignar');
  expect(o.rpcs[0][1]).toMatchObject({p_id:'e',p_destino:{direccion:'Santiago del Estero 3018, Santa Fe',latitud:-31.65,longitud:-60.71}});
  expect(await p.evaluate(()=>pedidos[0].nombre)).toContain('la ficha dice «Sgo. del Estero 3018»');
  await p.locator('[data-libre=b] .rt-pick').click();
  await p.evaluate(()=>{window.dirFicha='Calle b'});
  await p.locator('#vj .rt-mover-pin[data-k=b]').click();
  await expect.poll(()=>o.rpcs.length).toBe(2);
  expect(o.rpcs[1]).toEqual(['cliente_reubicar',{p_id:'c1',p_latitud:-31.65,p_longitud:-60.71,p_direccion:'Calle b'}]);
  expect(await p.evaluate(()=>pedidos[1].latitud)).toBe(-31.6);
  await shot(p,'corregir-pin');
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · elimina la foto del armado desde el iPad',async({browser})=>{
 const o=await oficina(browser);
 const p=await abrir(browser,o.s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad)',hasTouch:true});
 try{
  await p.evaluate(async()=>{await PuestosMarcial.actualizar();goTab('reparto')});
  p.on('dialog',x=>x.accept());
  await expect(p.locator('#vj [data-a2=galeria],#vj [data-a2=ver]').first()).toBeVisible();
  if(!await p.locator('#vj [data-a2=galeria]').first().isVisible())await p.locator('#vj [data-a2=ver]').first().click();
  await p.locator('#vj [data-a2=galeria]').first().click();
  await p.locator('#vj-panel [data-a2=quitarFoto]').click();
  await expect.poll(()=>o.envios.map(x=>[x.a,x.archivo])).toEqual([['quitarFoto','pedido-a/f.jpg']]);
  await expect(p.locator('#vj-panel')).toHaveCount(0);
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Reparto · el repartidor elimina una foto de entrega mal sacada',async({browser})=>{
 const c=await calle(browser,{alEnviar:({aplicar})=>aplicar(),parada:{llegada:'2026-11-20T12:30:00Z',foto:'u/v/x.jpg',items:[{id:'1',producto:'Queso',cantidad:1,medida:'kg'}],lineas:[{id:'1',producto:'Queso',cantidad:1,medida:'kg'}],bajas:{1:{n:1}}}});
 try{
  c.p.on('dialog',x=>x.accept());
  await expect(c.p.locator('#vj [data-a2=quitarEntrega][data-i=comprobante]')).toHaveCount(0);
  await shot(c.p,'foto-entrega');
  await c.p.locator('#vj [data-a2=quitarEntrega][data-i=foto]').click();
  await expect(c.p.locator('#vj [data-a2=quitarEntrega]')).toHaveCount(0);
  expect(c.envios.map(x=>[x.a,x.k,x.archivo,x.quitar])).toEqual([['foto','p1','u/v/x.jpg','si']]);
  await expect(c.p.locator('#vj')).toContainText('Foto de entrega · Opcional');
  expect(c.p.errors).toEqual([])
 }finally{await c.p.close()}
});

test('Celular · permite cargar un producto que no está en la lista aunque haya parecidos',async({browser})=>{
 const p=await abrir(browser,setup(),'Oscar',{width:390,height:844},{userAgent:'Mozilla/5.0 (iPhone)',hasTouch:true});
 try{
  await p.evaluate(()=>{goTab('cargar');agregarProducto('cargar')});
  await p.locator('#pkBuscar').fill('mozza');
  await expect(p.locator('#pkLista .pk-item')).toHaveCount(2);
  await expect(p.locator('#pkLista .pk-libre')).toContainText('Falta vincular');
  await shot(p,'producto-libre');
  await p.locator('#pkBuscar').fill('Mozzarella');
  await expect(p.locator('#pkLista .pk-libre')).toHaveCount(0);
  await p.locator('#pkBuscar').fill('mozza');await p.locator('#pkLista .pk-libre').click();
  await p.evaluate(()=>pickerConfirmar());
  await expect(p.locator('#tab-cargar .item-resumen')).toContainText('mozza');
  await expect(p.locator('#tab-cargar .ir-v')).toHaveText('Falta vincular');
  await shot(p,'producto-libre-cargado');
  expect(p.errors).toEqual([])
 }finally{await p.close()}
});

test('Viajes · la ventana de faltante muestra las cantidades con coma',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:4,producto:'Producto '+id,medida:'un'}));
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:'preparando',vigente:true,
  remito:false,items,tareas:items.map(t=>({...t,zona:'Secos',hecho:false,imagenes:[]})),controles:{},cargas:{},bajas:{}};
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.faltante':true,'reparto.sustituir':true,'reparto.control':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x);
   if(x.a==='ajustar'){
    const t=parada.tareas.find(t=>t.id===x.i);
    Object.assign(t,{falta:x.enviado<t.cantidad,enviado:x.enviado,sustituto:x.sustituto||null,sustituto_cantidad:x.cant_sub||null,sustituto_medida:x.unidad_sub||null,sustituye:x.cubre||null});
    viaje.version++;
   }
   return {data:{v:viaje.id,detalle:detalle()}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});await PuestosMarcial.actualizar();goTab('reparto')});
  const vj=p.locator('#vj'),boton=a=>vj.locator('[data-a2='+a+']:visible').first();
  await boton('iniciarPedido').click();
  // En el iPad estos campos usan el teclado en pantalla: acá se escribe el valor directo.
  const poner=(campo,v)=>campo.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
  await expect(boton('faltante')).toBeVisible();
  await boton('faltante').click();
  const faltan=vj.locator('#vj-faltan'),guardar=boton('ajustar');
  await expect(faltan).toBeVisible();
  // Un faltante mayor que lo pedido, o cero, no se envía.
  for(const mal of ['9','0']){await poner(vj.locator('#vj-faltan'),mal);await guardar.click();await p.waitForTimeout(150)}
  expect(envios).toEqual([]);
  await poner(vj.locator('#vj-faltan'),'1,5');await expect(vj.locator('#vj-resto')).toHaveText('Enviás 2,5 un del original');
  await guardar.click();await expect.poll(()=>envios.length).toBe(1);expect(envios[0].enviado).toBe(2.5);
  // Lo guardado también se muestra con coma al volver al producto.
  await expect(vj.locator('.diferencia').first()).toContainText('Faltan 1,5 un');
  expect(await vj.innerText()).not.toMatch(/\d\.\d/);
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});

test('Viajes · faltante y sustituto al preparar: valida y envía una sola vez',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 const items=['a','b'].map(id=>({id,cantidad:4,producto:'Producto '+id,medida:'un'}));
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:'preparando',vigente:true,
  remito:false,items,tareas:items.map(t=>({...t,zona:'Secos',hecho:false,imagenes:[]})),controles:{},cargas:{},bajas:{}};
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.faltante':true,'reparto.sustituir':true,'reparto.control':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x);
   if(x.a==='ajustar'){
    const t=parada.tareas.find(t=>t.id===x.i);
    Object.assign(t,{falta:x.enviado<t.cantidad,enviado:x.enviado,sustituto:x.sustituto||null,sustituto_cantidad:x.cant_sub||null,sustituto_medida:x.unidad_sub||null,sustituye:x.cubre||null});
    viaje.version++;
   }
   return {data:{v:viaje.id,detalle:detalle()}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});await PuestosMarcial.actualizar();goTab('reparto')});
  const vj=p.locator('#vj'),boton=a=>vj.locator('[data-a2='+a+']:visible').first();
  await boton('iniciarPedido').click();
  // En el iPad estos campos usan el teclado en pantalla: acá se escribe el valor directo.
  const poner=(campo,v)=>campo.evaluate((el,v)=>{el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))},v);
  await expect(boton('faltante')).toBeVisible();
  await boton('faltante').click();
  const faltan=vj.locator('#vj-faltan'),guardar=boton('ajustar');
  await expect(faltan).toBeVisible();
  // Un faltante mayor que lo pedido, o cero, no se envía.
  for(const mal of ['9','0']){await poner(vj.locator('#vj-faltan'),mal);await guardar.click();await p.waitForTimeout(150)}
  expect(envios).toEqual([]);
  await poner(vj.locator('#vj-faltan'),'1,5');await expect(vj.locator('#vj-resto')).toContainText(/2[.,]5 un del original/);
  await guardar.dblclick();
  await expect.poll(()=>envios.length).toBe(1);
  expect(envios[0]).toMatchObject({a:'ajustar',k:'p1',i:'a',enviado:2.5});expect(envios[0].sustituto).toBeUndefined();
  await p.waitForTimeout(400);expect(envios).toHaveLength(1);
  // Sustituto: tiene que tener nombre y no puede reemplazar más de lo que falta.
  await expect(boton('sustituto')).toBeVisible();await boton('sustituto').click();
  await expect(vj.locator('#vj-sub')).toBeVisible();
  await poner(vj.locator('#vj-faltan'),'2');await poner(vj.locator('#vj-subcant'),'1');await poner(vj.locator('#vj-cubre'),'2');
  await boton('ajustar').click();await p.waitForTimeout(150);expect(envios).toHaveLength(1);
  await poner(vj.locator('#vj-sub'),'Producto b');await poner(vj.locator('#vj-cubre'),'3');
  await boton('ajustar').click();await p.waitForTimeout(150);expect(envios).toHaveLength(1);
  await poner(vj.locator('#vj-cubre'),'2');await boton('ajustar').click();
  await expect.poll(()=>envios.length).toBe(2);
  expect(envios[1]).toMatchObject({a:'ajustar',i:'a',enviado:2,sustituto:'Producto b',cant_sub:1,cubre:2});
  expect(envios[1].op).not.toBe(envios[0].op);
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});

test('Viajes · al controlar y cargar se ve lo que realmente se envía cuando hubo faltante y sustituto',async({browser})=>{
 const s=setup({reparto:true}),base=s.request,envios=[];
 const viaje={id:'v1',version:1,estado:'Preparando',nombre:'Prueba',fecha:'2026-11-20',total:1,terminadas:0};
 // La base arma las líneas a cargar así: lo que se envía del original y, aparte, el sustituto con id "a:s".
 const pedidos=[{id:'a',cantidad:4,producto:'Producto a',medida:'un'},{id:'b',cantidad:3,producto:'Producto b',medida:'un'}];
 const items=[{...pedidos[0],cantidad:2},{id:'a:s',producto:'Producto c',cantidad:1,medida:'unidad',sustituto_de:'Producto a'},pedidos[1]];
 const tareas=[{...pedidos[0],zona:'Secos',hecho:true,imagenes:['f1.jpg'],subfotos:['f2.jpg'],falta:true,enviado:2,sustituto:'Producto c',sustituto_cantidad:1,sustituto_medida:'unidad',sustituye:1},
  {...pedidos[1],zona:'Secos',hecho:true,imagenes:['f3.jpg']}];
 const parada={pos:1,pedido:'p1',cliente:'Prueba',direccion:'Calle',etapa:'listo',vigente:true,remito:true,items,tareas,controles:{},cargas:{},bajas:{}};
 const detalle=()=>({...viaje,paradas:[parada]});
 s.request=q=>{
  if(q.name==='marcial_mi_puesto')return {data:{'menu.reparto':true,'reparto.armado':true,'reparto.control':true,'reparto.cargar':true}};
  if(q.name==='marcial_viajes'){
   const x=q.args.x;
   if(x.a==='lista')return {data:{hoy:viaje.fecha,viajes:[viaje],libres:[]}};
   if(x.a==='detalle')return {data:detalle()};
   if(x.a==='estados')return {data:{}};
   envios.push(x);
   if(x.a==='controlPedido')parada.controles=Object.fromEntries(items.map(t=>[t.id,true]));
   if(x.a==='cargaParcial')parada.cargas={_parcial:x.marcas};
   if(x.a==='cargaPedido')parada.cargas=Object.fromEntries(items.map(t=>[t.id,true]));
   viaje.version++;
   return {data:{v:viaje.id,detalle:detalle()}};
  }
  return base(q);
 };
 const p=await abrir(browser,s,'Oscar',{width:1024,height:768},{userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)',hasTouch:true});
 try{
  await p.evaluate(async()=>{sb.auth.getSession=async()=>({data:{session:{user:{id:'operador'}}}});await PuestosMarcial.actualizar();goTab('reparto')});
  const bultos=p.locator('#vj-bultos'),filas=bultos.locator('.bulto'),paso=p.locator('#vj-paso button');
  for(const tipo of ['controles','cargas']){
   await expect(bultos).toHaveAttribute('data-tipo',tipo);
   await expect(filas).toHaveCount(3);
   const textos=await filas.allInnerTexts();
   expect(textos[0]).toContain('2 un Producto a');expect(textos[1]).toContain('Producto c');expect(textos[2]).toContain('3 un Producto b');
   expect(textos.join(' ')).not.toContain('4 un');
   for(const fila of await filas.all())await fila.click();
   await paso.click();
  }
  await expect(p.locator('#vj-main')).toContainText('Pedidos cargados');
  // Cada paso se confirma una sola vez y la carga incluye el sustituto.
  // La pantalla se adelanta: el envío final sale un instante después de mostrar la carga completa.
  await expect.poll(()=>envios.filter(x=>x.a==='cargaPedido').length).toBe(1);await p.waitForTimeout(1000);
  expect(envios.filter(x=>x.a==='controlPedido')).toHaveLength(1);expect(envios.filter(x=>x.a==='cargaPedido')).toHaveLength(1);
  expect(new Set(envios.map(x=>x.op)).size).toBe(envios.length);
  console.log('Viajes con faltante:',JSON.stringify(envios.map(x=>[x.a,x.marcas?Object.keys(x.marcas):''])));
  expect(p.errors).toEqual([]);
 }finally{await p.close()}
});
