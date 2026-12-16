const {test,expect}=require('@playwright/test');
const mockClient = `window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({}),signOut:async()=>({})},
 from(table){const filters=[];const q={select(){return q},eq(k,v){filters.push(['eq',k,v]);return q},neq(k,v){filters.push(['neq',k,v]);return q},gte(k,v){filters.push(['gte',k,v]);return q},lte(k,v){filters.push(['lte',k,v]);return q},is(k,v){filters.push(['eq',k,v]);return q},in(k,v){filters.push(['in',k,v]);return q},order(){return q},limit(){return q},range(){return q},or(){return q},not(k,op,v){filters.push(['not',k,v]);return q},maybeSingle(){q.single=true;return q},upsert(value){q.value=value;return q},update(value){q.value=value;return q},then(a,b){return window.__db({table,filters,value:q.value}).then(r=>q.single&&Array.isArray(r?.data)?{...r,data:r.data[0]??null}:r).then(a,b)}};return q},
 rpc:(name,args)=>window.__db({name,args,who:typeof state==='undefined'?null:state.who}),
 channel(){const callbacks=[];return {on(type,filter,cb){callbacks.push([filter.table,cb]);return this},subscribe(cb){window.__listeners=(window.__listeners||[]).concat(callbacks);queueMicrotask(()=>cb?.('SUBSCRIBED'));return this}}},
 removeChannel(){window.__listeners=[]},storage:{from:()=>({createSignedUrls:async paths=>({data:paths.map(path=>({path,signedUrl:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='}))}),upload:(path,blob)=>window.__db({upload:path,size:blob.size})})}
})};`;
function pedido(id,cliente,extra={}) {return {id,cliente,fecha:'2026-11-16',fecha_entrega:'2026-11-16',quien:'Oscar',direccion:'San Martín 123',estado:'Pendiente',retiro:false,eliminado_en:null,notas:'',pedido_items:[{id:Number(id.slice(1)),producto:'Mozzarella',cantidad:2,orden:0}],...extra};}
async function setup(browser,{turnosPlegados=false,horaServidor='2026-11-16T15:00:00Z'}={}){
 const pages=[],errors=[],moves=[];
 const db={pedidos:[pedido('p1','Almacén del Centro'),pedido('p2','La Esquina'),pedido('p3','Retiro',{retiro:true}),pedido('p4','Eliminado',{eliminado_en:'2026-11-16'}),pedido('p5','Despachado',{estado:'Despachado'})],prep_cola:[],prep_items:[],prep_productos:[],prep_pedidos:[]};
 db.app_notas=[];db.catalogo_decisiones=[];
 db.productos=[{nombre:'Mozzarella',unidad:'unidad',activo:true},{nombre:'Aceite',unidad:'caja',activo:true}];
 let fail=false,failItem=false,failPhoto=false,failLoad=false,changeOnLoad=false;
 const writes=[],uploads=[];
 const firma=id=>JSON.stringify([db.pedidos.find(p=>p.id===id)?.pedido_items,db.prep_items.filter(x=>db.pedidos.find(p=>p.id===id)?.pedido_items.some(i=>i.id===x.item_id)).map(({quien,actualizado_en,...x})=>x)]);
 const itemRows=id=>db.prep_items.filter(x=>db.pedidos.find(p=>p.id===id)?.pedido_items.some(i=>i.id===x.item_id));
 async function emit(table){await Promise.all(pages.filter(p=>!p.isClosed()).map(p=>p.evaluate(t=>(window.__listeners||[]).filter(([name])=>name===t).forEach(([,cb])=>cb({})),table)));}
 async function request(q){
  if(q.name==='puesto_pasillo_pin_guardar'){writes.push(q);return {data:null};}
  if(q.name==='puesto_pasillo_retiro'){
   db.turnoRetiro||={es_hoy:true,listo:false};
   writes.push(q);
   if(q.args.p_accion==='listo')db.turnoRetiro.listo=true;
   if(q.args.p_accion==='preparando')db.turnoRetiro.listo=false;
   return {data:structuredClone(db.turnoRetiro)};
  }
  if(q.name==='retiro_evidencia_guardar'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args;writes.push(q);let x=db.prep_items.find(x=>x.item_id===a.p_item);if(!x){x={item_id:a.p_item};db.prep_items.push(x);}
   if(a.p_cambiar_peso)x.peso=a.p_peso;
   if(a.p_ruta){let paths=[x.foto,...x.fotos_extra||[]].filter(Boolean);paths=a.p_quitar?paths.filter(p=>p!==a.p_ruta):[...new Set([...paths,a.p_ruta])];x.foto=paths[0]||null;x.fotos_extra=paths.slice(1);}
   setTimeout(()=>emit('prep_items'),0);return {data:structuredClone(x)};
  }
  if(q.name==='proveedores_llegadas_leer')return {data:structuredClone((db.proveedores_llegadas||[]).filter(p=>!p.eliminado_en&&p.fecha>=q.args.p_desde&&p.fecha<=q.args.p_hasta))};
  if(q.name==='proveedores_llegadas_eliminar'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args,r=db.proveedores_llegadas.find(r=>r.id===a.p_id);if(!r||r.version!==a.p_version)return {error:{message:'La llegada cambió'}};
   r.eliminado_en=a.p_eliminar?'2026-11-16':null;r.version++;return {data:{version:r.version}};
  }
  if(q.name==='proveedores_llegadas_guardar'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args;writes.push(q);db.proveedores_llegadas||=[];
   let r=db.proveedores_llegadas.find(r=>r.id===a.p_id);
   if(r&&r.version!==a.p_version)return {error:{message:'La llegada cambió'}};
   if(!r){r={id:a.p_id};db.proveedores_llegadas.push(r);}
   Object.assign(r,{proveedor:a.p_proveedor,detalle:a.p_detalle,fecha:a.p_fecha,hora:a.p_hora,recibido:a.p_recibido,version:a.p_version+1});
   db.llegadas_proveedores||=[];if(!db.llegadas_proveedores.some(x=>x.nombre===r.proveedor))db.llegadas_proveedores.push({nombre:r.proveedor});
   return {data:null};
  }
  if(q.name==='proveedores_pagos_leer')return {data:{pagos:structuredClone(db.proveedores_pagos||[]),puede_transferir:['Oscar','Joaquin','Thiago'].includes(q.who),puede_cargar:q.who==='Joaquin'}};
  if(q.name==='proveedores_pagos_guardar'){
   const a=q.args;if(failItem)return {error:{message:'Sin conexión'}};
   writes.push({name:q.name,args:a});db.proveedores_pagos||=[];let row=db.proveedores_pagos.find(x=>x.id===a.p_id);
   if(a.p_accion==='guardar'){if(row)Object.assign(row,a.p_datos,{version:row.version+1});else{row={id:a.p_id,...a.p_datos,estado:'pendiente',version:1,autor:q.who,creado_en:'2026-11-16T15:00:00Z'};db.proveedores_pagos.push(row);}}
   else if(row){row.version++;if(a.p_accion==='eliminar'||a.p_accion==='restaurar')row.eliminado_en=a.p_accion==='eliminar'?'2026-11-16':null;else row.estado=a.p_accion==='transferir'?'transferido':'pendiente';row.transferido_en=row.estado==='transferido'?'2026-11-16T15:00:00Z':null;row.transferido_por_nombre=q.who;}
   return {data:{ok:true,pago:structuredClone(row)}};
  }

  if(q.name==='pedido_mover_entrega'){
   const a=q.args,p=db.pedidos.find(p=>p.id===a.p_id);writes.push({name:q.name,args:a});
   if(!p||p.estado!=='Pendiente'||(p.fecha_entrega||null)!==a.p_anterior)return {error:{message:'El pedido cambió'}};
   p.fecha_entrega=a.p_fecha;return {data:{ok:true}};
  }
  if(q.name==='pedido_cambiar_turno'){
   const a=q.args,p=db.pedidos.find(p=>p.id===a.p_id);
   if(failItem)return {error:{message:'Sin conexión'}};
   if(!p||p.estado!=='Pendiente'||(p.turno||'')!==a.p_anterior)return {error:{message:'El pedido cambió'}};
   p.turno=a.p_turno;setTimeout(()=>emit('pedidos'),0);return {data:{ok:true}};
  }
  if(q.name==='catalogo_aliases')return {data:Object.fromEntries(db.catalogo_decisiones.filter(d=>d.estado==='vinculado').map(d=>[d.clave,db.productos.find(p=>p.id===d.producto_id)?.nombre]))};
  if(q.name==='notas_leer')return {data:structuredClone(db.app_notas)};
  if(q.name==='notas_guardar'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args,old=db.app_notas.find(n=>n.id===a.p_id);if(old&&a.p_version===0)return {data:structuredClone(old)};
   if(old&&old.version!==a.p_version)return {error:{message:'Otro compañero cambió esta nota'}};
   const n={id:a.p_id,cliente:a.p_cliente,texto:a.p_texto,fecha:a.p_fecha,estado:a.p_estado,autor:old?.autor||q.who,version:(old?.version||0)+1};
   db.app_notas=db.app_notas.filter(x=>x.id!==n.id).concat(n);setTimeout(()=>emit('app_notas'),0);return {data:structuredClone(n)};
  }
  if(q.name==='catalogo_leer'){
   const map=new Map();for(const p of db.pedidos.filter(p=>!p.eliminado_en))for(const i of p.pedido_items){const k=i.producto.toLowerCase();if(!db.productos.some(p=>p.nombre.toLowerCase()===k)&&!db.catalogo_decisiones.some(d=>d.clave===k&&d.estado!=='pendiente'))map.set(k,{clave:k,texto:i.producto,cliente:p.cliente,usos:1});}
   return {data:structuredClone({productos:db.productos,pendientes:[...map.values()],decisiones:db.catalogo_decisiones})};
  }
  if(q.name==='catalogo_resolver'){
   if(failItem)return {error:{message:'Sin conexión'}};const a=q.args,d={clave:a.p_texto.toLowerCase(),texto:a.p_texto,estado:a.p_accion,producto_id:a.p_producto,producto:db.productos.find(p=>p.id===a.p_producto)?.nombre};db.catalogo_decisiones=db.catalogo_decisiones.filter(x=>x.clave!==d.clave).concat(d);return {data:true};
  }
  if(q.name==='catalogo_eliminar'){
   if(failItem)return {error:{message:'Sin conexión'}};const p=db.productos.find(p=>p.id===q.args.p_id);p.eliminado_en=q.args.p_restaurar?null:'2026-11-19';p.activo=q.args.p_restaurar;return {data:true};
  }
  if(q.name==='catalogo_guardar'){
   if(failItem)return {error:{message:'Sin conexión'}};const a=q.args,p={...a.p_datos,id:a.p_id||'nuevo-'+db.productos.length};db.productos=db.productos.filter(x=>x.id!==p.id).concat(p);
   if(a.p_origen)db.catalogo_decisiones.push({clave:a.p_origen.toLowerCase(),texto:a.p_origen,estado:'vinculado',producto_id:p.id,producto:p.nombre});return {data:p.id};
  }
  if(q.name==='prep_foto'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args,key=a.p_sub?'sustituto_foto':'foto',extra=a.p_sub?'sustituto_fotos_extra':'fotos_extra';
   let x=db.prep_items.find(x=>x.item_id===a.p_item);if(!x){x={item_id:a.p_item};db.prep_items.push(x);}
   Object.assign(x,a.p_cambios);if(x.foto===null)x.fotos_extra=[];if(x.sustituto_foto===null)x.sustituto_fotos_extra=[];
   const paths=x[key]?[x[key],...(x[extra]||[])]:[];
   const next=a.p_quitar?paths.filter(p=>p!==a.p_ruta):[...new Set([...paths,a.p_ruta])];x[key]=next[0]||null;x[extra]=next.slice(1);
   setTimeout(()=>emit('prep_items'),0);return {data:structuredClone(x)};
  }
  if(q.name==='prep_revisar_peso'){
   const a=q.args;if(failItem)return {error:{message:'Sin conexión'}};
   if(a.p_firma!==firma(a.p_id))return {error:{message:'El pedido cambió. Volvé a revisar la foto.'}};
   const x=itemRows(a.p_id).find(x=>x.item_id===a.p_item);if(!x)return {error:{message:'Producto no disponible'}};
   Object.assign(x,a.p_sub?{sustituto_peso:a.p_peso,sustituto_peso_revision:'confirmado'}:{peso:a.p_peso,peso_revision:'confirmado'});
   return request({name:'prep_leer',args:{p_id:a.p_id}});
  }
  if(q.name==='prep_leer'){
   const id=q.args.p_id,p=db.pedidos.find(x=>x.id===id&&!x.eliminado_en);
   return {data:p?structuredClone({pedido:p,cola:db.prep_cola.find(x=>x.pedido_id===id),control:db.prep_pedidos.find(x=>x.pedido_id===id),items:itemRows(id),productos:db.prep_productos,firma:firma(id)}):null};
  }
  if(['prep_confirmar','prep_cargar'].includes(q.name)){
   const a=q.args,p=db.pedidos.find(p=>p.id===a.p_id),c=db.prep_pedidos.find(x=>x.pedido_id===a.p_id);
   if(q.name==='prep_cargar'&&changeOnLoad){changeOnLoad=false;itemRows(a.p_id)[0].peso=2.15;}
   if(q.name==='prep_cargar'&&p?.estado==='Despachado'&&c?.cargado)return {data:{ok:true,ya_cargado:true,reposicion_id:c.reposicion_id}};
   if(a.p_firma!==firma(a.p_id))return {error:{message:'El pedido cambió. Revisá el resumen actualizado.'}};
   if(q.name==='prep_confirmar'){
    if(a.p_accion==='remito')p.remito_hecho=a.p_valor;
    else {const next={pedido_id:a.p_id,...c,controlado:a.p_valor,control_firma:a.p_valor?a.p_firma:null};db.prep_pedidos=db.prep_pedidos.filter(x=>x.pedido_id!==a.p_id).concat(next);}
    setTimeout(()=>emit(a.p_accion==='remito'?'pedidos':'prep_pedidos'),0);return {data:{ok:true}};
   }
   if(failLoad)return {error:{message:'Sin conexión. No se cargó.'}};
   if(!c?.controlado||c.control_firma!==a.p_firma)return {error:{message:'Controlá los productos antes de cargarlos'}};
   const missing=p.pedido_items.flatMap(i=>{const x=itemRows(a.p_id).find(x=>x.item_id===i.id)||{},n=x.falta?Math.max(0,i.cantidad-x.enviado-(x.sustituye||0)):0;return n?[{...i,id:i.id+1000,cantidad:n}]:[];});
   const repo=missing.length?'repo_'+a.p_id:null;
   if(repo)db.pedidos.push(pedido(repo,p.cliente,{fecha_entrega:null,notas:'🔁 REPOSICIÓN — Pendiente de completar',pedido_items:missing}));
   p.estado='Despachado';p.fecha_despacho='2026-11-16';c.cargado=true;c.reposicion_id=repo;
   setTimeout(()=>emit('pedidos'),0);setTimeout(()=>emit('prep_pedidos'),0);return {data:{ok:true,reposicion_id:repo}};
  }
  if(q.upload){uploads.push(q);return failPhoto?{error:{message:'Foto sin conexión'}}:{data:{path:q.upload}};}
  if(q.name==='prep_mover'){
   moves.push(q.args); if(fail) return {error:{message:'Conexión interrumpida'}};
   const a=q.args,row=db.prep_cola.find(r=>r.pedido_id===a.p_id);
   if((row?.version||0)!==a.p_version)return {error:{message:'Otro compañero actualizó este pedido'}};
   const next={pedido_id:a.p_id,etapa:a.p_etapa,version:(row?.version||0)+1,enviado_en:new Date().toISOString(),actualizado_por:a.p_quien};
   db.prep_cola=db.prep_cola.filter(r=>r.pedido_id!==a.p_id).concat(next);setTimeout(()=>emit('prep_cola'),0);return {data:next};
  }
  if(q.name==='cliente_direcciones_leer'){
   const c=(db.clientes||[]).find(c=>c.nombre===q.args.p_cliente);
   return {data:{habitual:c||null,direcciones:(db.cliente_direcciones||[]).filter(d=>d.cliente_id===c?.id&&d.alias)}};
  }
  if(q.name==='ruta_repartidor_leer'){
   const ruta=(db.rutas_turno||[]).find(r=>r.fecha===q.args.p_fecha&&r.turno===q.args.p_turno);
   return {data:{fecha:q.args.p_fecha,paradas:(ruta?.paradas||[]).map(id=>{
    if(ruta.extras?.[id])return {...ruta.extras[id],id,extra:true,pedidos:[]};
    const d=(db.cliente_direcciones||[]).find(d=>d.id===id),c=(db.clientes||[]).find(c=>c.id===(d?.cliente_id||id));
    return {id,nombre:c?.nombre,direccion:d?.direccion||c?.direccion,latitud:d?d.latitud:c?.latitud,longitud:d?d.longitud:c?.longitud,
     llegada_en:db.ruta_llegadas?.find(x=>x.fecha===q.args.p_fecha&&x.turno===q.args.p_turno&&x.parada===id)?.llegada_en,
     pedidos:db.pedidos.filter(p=>p.fecha_entrega===q.args.p_fecha&&(p.turno||'')===q.args.p_turno&&!p.retiro&&!p.eliminado_en&&(p.estado==='Despachado'||db.prep_cola.some(x=>x.pedido_id===p.id&&['por_preparar','preparando','listo'].includes(x.etapa)))&&(d?p.direccion_id===id:!p.direccion_id&&(p.cliente_id===id||p.cliente===c?.nombre))).map(p=>({...p,productos:p.productos||p.pedido_items,entrega:(db.ruta_entregas||[]).find(e=>e.pedido_id===p.id)}))};
   }).filter(p=>p.extra||p.pedidos.length)}};
  }
  if(q.name==='ruta_llegar'){
   if(failItem)return {error:{message:'Sin conexión'}};writes.push(q);const a=q.args;db.ruta_llegadas||=[];
   let row=db.ruta_llegadas.find(x=>x.fecha===a.p_fecha&&x.turno===a.p_turno&&x.parada===a.p_parada);
   if(!row){row={fecha:a.p_fecha,turno:a.p_turno,parada:a.p_parada,llegada_en:'2026-11-16T15:05:00Z'};db.ruta_llegadas.push(row);}
   setTimeout(()=>emit('ruta_llegadas'),0);return {data:structuredClone(row)};
  }
  if(q.name==='ruta_entrega_marcar'){
   if(failItem)return {error:{message:'Sin conexión'}};
   const a=q.args;writes.push(q);db.ruta_entregas||=[];let e=db.ruta_entregas.find(e=>e.pedido_id===a.p_pedido);
   if((e?.version||0)!==a.p_version)return {error:{message:'Otro compañero actualizó la entrega'}};
   if(!e){e={pedido_id:a.p_pedido};db.ruta_entregas.push(e);}Object.assign(e,{entregado:a.p_entregado,cobro:a.p_cobro,version:a.p_version+1});
   Object.assign(db.pedidos.find(p=>p.id===a.p_pedido),{pago_confirmado:a.p_cobro!=='no_cobrado',pago_medio:a.p_cobro});
   setTimeout(()=>emit('ruta_entregas'),0);return {data:e};
  }
  if(q.name==='ruta_extra_marcar'){
   const a=q.args,x=db.rutas_turno.find(r=>r.fecha===a.p_fecha&&r.turno===a.p_turno).extras[a.p_parada];
   x.hecha=a.p_hecha;x.revision++;return {data:structuredClone(x)};
  }
  if(q.name==='ruta_turno_guardar'||q.name==='ruta_guardar_con_extras'){
   const a=q.args;writes.push(q);if(failItem)return {error:{message:'Failed to fetch'}};
   db.rutas_turno||=[];let r=db.rutas_turno.find(r=>r.fecha===a.p_fecha&&r.turno===a.p_turno);
   if(r&&JSON.stringify(r.paradas)===JSON.stringify(a.p_paradas))return {data:structuredClone(r)};
   if(r&&r.version!==a.p_version)return {error:{message:'Otro compañero guardó la ruta de este día. Recargala para ver sus cambios.',code:'40001'}};
   if(!r){r={fecha:a.p_fecha,turno:a.p_turno,version:0};db.rutas_turno.push(r);}
   for(const x of a.p_extras||[]){r.extras||={};r.extras[x.id]={...x,hecha:false,revision:0}}
   Object.assign(r,{paradas:[...a.p_paradas],distancia_m:a.p_distancia_m,duracion_s:a.p_duracion_s,version:r.version+1,actualizado_por:q.who});
   return {data:structuredClone(r)};
  }
  if(q.name==='cliente_direccion_ubicar'){
   const a=q.args;writes.push(q);const c=(db.clientes||[]).find(c=>c.id===a.p_id);if(!c)return {error:{message:'El cliente ya no está disponible'}};
   if(c.direccion!==a.p_anterior)return {error:{message:'La dirección cambió'}};
   c.direccion=a.p_direccion;c.latitud=a.p_latitud;c.longitud=a.p_longitud;c.ubicacion_pendiente=false;return {data:{id:c.id}};
  }
  if(q.name==='cliente_destino_ubicar'){
   const a=q.args;writes.push(q);const d=db.cliente_direcciones.find(x=>x.id===a.p_id);if(!d||d.direccion!==a.p_anterior)return {error:{message:'La dirección cambió'}};
   d.latitud=a.p_latitud;d.longitud=a.p_longitud;return {data:d};
  }
  if(q.name)return {data:[]};
  if(q.value&&q.table==='pedidos'){const p=db.pedidos.find(p=>(q.filters||[]).every(([,k,v])=>p[k]===v));if(p){
   if('remito_hecho' in q.value && !!p.remito_hecho!==q.value.remito_hecho)p.remito_hecho_en=q.value.remito_hecho?new Date().toISOString():null;
   Object.assign(p,q.value);
  }return {data:p?[{id:p.id}]:[]};}
  if(q.value){writes.push(q);if(failItem&&q.table==='prep_items')return {error:{message:'Sin conexión'}};const key=q.table==='prep_items'?'item_id':'pedido_id'; const row=db[q.table].find(r=>r[key]===q.value[key]);if(row)Object.assign(row,q.value);else db[q.table].push(q.value);
   if(q.table==='prep_items'){const p=db.pedidos.find(p=>p.pedido_items.some(i=>i.id===q.value.item_id));if(p){if(db.prep_cola.find(c=>c.pedido_id===p.id)?.etapa!=='preparando'){p.remito_hecho=false;p.remito_hecho_en=null;}const c=db.prep_pedidos.find(x=>x.pedido_id===p.id);if(c){c.controlado=false;c.control_firma=null;}}}
   setTimeout(()=>emit(q.table),0);return {data:null};}
  return {data:(db[q.table]||[]).filter(row=>(q.filters||[]).every(([op,k,v])=>op==='eq'?row[k]===v:op==='neq'?row[k]!==v:op==='gte'?row[k]>=v:op==='lte'?row[k]<=v:op==='not'?row[k]!==v:v.includes(row[k])))};
 }
 async function open(who,viewport,options={}){
  const page=await browser.newPage({viewport:viewport||{width:1440,height:1000},serviceWorkers:'block',...options});pages.push(page);
  await page.clock.install({time:new Date('2026-11-16T15:00:00Z')});
  page.on('pageerror',e=>errors.push(e.message));
  await page.exposeFunction('__db',request);
  await page.route('**/vendor/supabase-2.45.4.min.js',r=>r.fulfill({body:mockClient,contentType:'text/javascript'}));
  await page.route('https://**/*',r=>r.abort());
  await page.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:new Date(horaServidor).toUTCString()},body:''}));
  await page.goto('http://127.0.0.1:4173');
  // Esperar el inicio asincrónico (reloj y sesión) antes de simular el perfil.
  await expect(page.locator('#whoModal')).toHaveClass(/open/);
  // These flows exercise the orders inside each shift. Open their groups as a
  // user would; the dedicated folding test covers the default collapsed view.
  if(!turnosPlegados)await page.evaluate(()=>{
   const abrir=()=>document.querySelectorAll('details.turno-plegable:not([open])>summary').forEach(s=>s.click());
   new MutationObserver(abrir).observe(document.body,{childList:true,subtree:true});abrir();
  });
  await page.evaluate(({w,products})=>{
    state.who=w;state.pin='ok';state.today='2026-11-16';state.products=products.map(productoDeFila_);ultimoRefresh=Date.now();
    document.getElementById('whoModal').classList.remove('open');
    SegUI.aplicarAcceso();mostrarApp(); if(w!=='Mateo')goTab(w==='Juan Marcos'?'pedidos':'reparto');
  },{w:who,products:db.productos});
  if(who==='Juan Marcos')return page;
  await expect(page.locator('.rv-connection')).toHaveText('En vivo');
  await expect(page.locator('.rv-empty').filter({hasText:'Cargando'})).toHaveCount(0);
  if(!turnosPlegados){await page.evaluate(()=>RepartoVivo.montar());await page.clock.runFor(400);}
  return page;
 }
 return {db,open,emit,moves,errors,writes,uploads,fail:()=>{fail=true},failItem:v=>{failItem=v},failPhoto:v=>{failPhoto=v},failLoad:v=>{failLoad=v},changeOnLoad:()=>{changeOnLoad=true},close:async()=>Promise.all(pages.map(p=>p.close()))};
}
test('turnos siempre desplegados y preparación muestra incidencias en vivo',async({browser})=>{
 const s=await setup(browser,{turnosPlegados:true,horaServidor:'2026-11-16T16:00:00Z'});s.db.pedidos[0].turno='manana';s.db.pedidos[1].turno='tarde';
 s.db.prep_cola=[{pedido_id:'p1',etapa:'preparando',version:1},{pedido_id:'p2',etapa:'preparando',version:1}];
 s.db.prep_items=[{item_id:1,falta:true,enviado:1,separado:true},{item_id:2,falta:true,enviado:0,separado:true,sustituto:'Tybo',sustituto_cantidad:2,sustituto_medida:'unidad',sustituye:2}];
 const o=await s.open('Oscar');
 await expect(o.locator('.rv-preparando [data-turno="manana"] .rv-card')).toBeVisible();
 await expect(o.locator('.rv-preparando [data-turno="tarde"] .rv-card')).toBeVisible();
 for(const t of ['manana','tarde']){const g=o.locator('.rv-preparando [data-turno="'+t+'"]');expect(await g.locator('.rv-card').evaluate(e=>getComputedStyle(e).borderLeftColor)).toBe(await g.evaluate(e=>getComputedStyle(e).borderLeftColor));}
 await expect(o.locator('.rv-card[data-id="p1"]')).toContainText('Faltan');
 await expect(o.locator('.rv-card[data-id="p2"]')).toContainText('Sustituto: Tybo');
 await expect(o.locator('.rv-card[data-id="p2"] .rv-product-done')).toHaveCount(0);
 s.db.prep_items[0].enviado=0;await s.emit('prep_items');
 await expect(o.locator('.rv-card[data-id="p1"]')).toContainText('Sin disponibilidad');
 await expect(o.locator('.rv-card[data-id="p1"] .rv-product-unavailable')).toBeVisible();
 await o.locator('.rv-card[data-id="p1"] h3').click();
 await expect(o.locator('.ap-item-status')).toContainText('Sin disponibilidad');
 await o.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 await expect(o.locator('#tab-pedidos [data-turno="manana"] .order-card')).toBeVisible();
 await expect(o.locator('#tab-pedidos [data-turno="tarde"] .order-card')).toBeVisible();
 await expect(o.locator('details.turno-plegable')).toHaveCount(0);
 for(const g of await o.locator('#tab-pedidos .cal-turno').all()){for(const edge of await g.locator('.oc-edge,.blk-edge').all()){expect(await edge.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe(await g.evaluate(e=>getComputedStyle(e).borderLeftColor));}}
 await o.screenshot({path:'test-results/turnos-colores.png'});
 expect(s.errors).toEqual([]);await s.close();
});

test('Reparto muestra el turno tarde desde las 13 de Argentina sin volver a enviarlo',async({browser})=>{
 const s=await setup(browser,{horaServidor:'2026-11-16T15:59:40Z'});
 s.db.pedidos[0].turno='manana';s.db.pedidos[1].turno='tarde';
 s.db.prep_cola=[{pedido_id:'p1',etapa:'listo',version:2},{pedido_id:'p2',etapa:'preparando',version:1}];
 const p=await s.open('Oscar',undefined,{timezoneId:'America/Los_Angeles'}),m=await s.open('Mateo',{width:390,height:844});
 for(const page of [p,m]){
  await expect(page.locator('.rv-card[data-id=p1]')).toBeVisible();
  await expect(page.locator('.rv-card[data-id=p2]')).toHaveCount(0);
  await expect(page.locator('[data-rv=camioneta]:visible')).toBeEnabled();
 }
 await p.locator('[data-rv=camioneta]:visible').click();
 await expect(p.locator('.rc-order')).toHaveCount(1);
 await expect(p.locator('#rc-content [data-ficha-nombre]')).toHaveCount(0);
 await p.locator('[data-rc=cerrar]').click();
 await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 await expect(p.locator('#pedidosList [data-envio-pedido=p2]:visible')).toHaveText(/EN REPARTO/);
 await p.evaluate(()=>goTab('reparto'));
 await p.locator('[data-rv=hojas]').click();
 await expect(p.locator('#repLista')).toContainText('Almacén del Centro');
 await expect(p.locator('#repLista')).not.toContainText('La Esquina');
 await expect(p.locator('#repLista [data-ficha-nombre]')).toHaveCount(0);
 await p.clock.fastForward(20000);
 await expect(p.locator('#repLista')).toContainText('La Esquina');
 await p.evaluate(()=>RepartoVivo.volver());
 await m.clock.fastForward(20000);
 for(const page of [p,m]){
  await expect(page.locator('.rv-preparando .rv-card[data-id=p2]')).toBeVisible();
  await expect(page.locator('[data-rv=camioneta]:visible')).toBeDisabled();
 }
 await m.clock.fastForward('11:00:00');
 await expect(m.locator('.rv-card[data-id=p2]')).toHaveCount(0);
 expect(s.db.prep_cola.find(c=>c.pedido_id==='p2')).toMatchObject({etapa:'preparando',version:1});
 expect(s.moves).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('turnos manuales: grupos, cambio en vivo, error y carga conjunta de la tanda',async({browser})=>{
 const s=await setup(browser,{horaServidor:'2026-11-16T16:00:00Z'});s.db.pedidos[0].turno='manana';s.db.pedidos[1].turno='tarde';
 s.db.prep_cola=[{pedido_id:'p1',etapa:'listo',version:1},{pedido_id:'p2',etapa:'preparando',version:1}];
 const o=await s.open('Oscar'),m=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});
 await expect(m.locator('.rv-listo .rv-card')).toContainText('Almacén del Centro');
 await expect(m.locator('.rv-preparando .rv-card')).toContainText('La Esquina');
 await expect(m.locator('#rv-raiz .turno-selector,#rv-raiz .turno-grupo,[data-rv-turno]')).toHaveCount(0);
 await expect(o.locator('.rv-listo [data-turno="manana"]')).toContainText('Almacén del Centro');
 await expect(o.locator('.rv-listo select')).toHaveCount(0);
 await expect(m.locator('[data-rv="camioneta"]')).toBeDisabled();
 await o.locator('[data-turno-id="p2"]').selectOption('manana');
 await expect(o.locator('[data-turno-id="p2"]')).toBeEnabled();await s.emit('pedidos');
 await expect(m.locator('.rv-card')).toHaveCount(2);await expect(m.locator('[data-rv="camioneta"]')).toBeDisabled();
 s.failItem(true);await o.locator('[data-turno-id="p2"]').selectOption('tarde');
 await expect(o.locator('[data-turno-id="p2"]')).toHaveValue('manana');s.failItem(false);
 await o.evaluate(()=>goTab('pedidos'));
 await expect(o.locator('#tab-pedidos .cal-dia.es-hoy .cal-turno[data-turno="manana"]')).toContainText('La Esquina');
 await o.evaluate(()=>openPedidoDetail('p2'));await o.locator('#detailBody [data-turno-id="p2"]').selectOption('');
 await expect(o.locator('#detailBody [data-turno-id="p2"]')).toBeEnabled();await s.emit('pedidos');
 await m.locator('.rv-preparando [data-to="listo"]').click();
 await m.locator('[data-rv="camioneta"]').click();
 await expect(m.locator('.rc-order')).toHaveCount(2);await expect(m.locator('#rc-raiz .turno-grupo')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('turno elegido se guarda y conserva al editar solo productos o mover fecha',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{window.turnoWrites=[];const rpc=sb.rpc;sb.rpc=(name,args)=>{if(name==='pedido_guardar_turno'){window.turnoWrites.push(args);return Promise.resolve({data:{ok:true,id:args.p.id}});}return rpc(name,args);};});
 await p.evaluate(()=>sbSavePedido({id:'nuevo',cliente:'Cliente',turno:'tarde',items:[{prod:'Pan',qty:2}]}));
 expect(await p.evaluate(()=>turnoWrites[0].p.turno)).toBe('tarde');
 await p.evaluate(()=>sbUpdatePedido({id:'p1',cliente:'Cliente',fechaEntrega:'2026-11-17',items:[]}));
 expect(await p.evaluate(()=>Object.hasOwn(turnoWrites[1].p,'turno'))).toBe(false);
 await p.evaluate(row=>{state.pedidos=[mapPedido_(row)];openPedidoEdit('p1');},s.db.pedidos[0]);await p.locator('#p_turno').selectOption('manana');
 await p.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 expect(await p.evaluate(()=>turnoWrites[2].p.turno)).toBe('manana');
 expect(s.errors).toEqual([]);await s.close();
});

async function irAPedidos(page,s){
 await page.evaluate(rows=>{state.pedidos=rows.filter(r=>!r.eliminado_en).map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
}
test('dos pantallas: envío, avance, retorno y sincronización sin refrescar',async({browser})=>{
 const s=await setup(browser),oscar=await s.open('Oscar'),mateo=await s.open('Mateo');
 await expect(mateo.locator('#tab-reparto')).toHaveClass(/active/);
 await expect(mateo.locator('#pcNav')).toBeHidden();await expect(mateo.locator('#rv-mateo-nav')).toBeVisible();
 await mateo.evaluate(()=>goTab('cargar'));
 await expect(mateo.locator('#tab-reparto')).toHaveClass(/active/);
 await irAPedidos(oscar,s);
 const envio=oscar.locator('[data-envio-pedido="p1"]').first();
 await envio.click();await expect(envio).toHaveText('EN REPARTO');
 await expect(mateo.locator('.rv-preparando .rv-card')).toHaveCount(1);
 await envio.click();await expect(oscar.locator('#tab-reparto')).toHaveClass(/active/);
 await mateo.locator('.rv-card[data-id="p1"]').press('ArrowLeft');
 await expect(oscar.locator('.rv-preparando .rv-card[data-etapa="preparando"]')).toHaveCount(1);
 await expect(oscar.locator('[data-stage="por_preparar"]')).toHaveCount(0);
 await mateo.locator('[data-id="p1"][data-to="listo"]').click();
 await expect(oscar.locator('.rv-listo .rv-card')).toHaveCount(1);
 await mateo.locator('.rv-card[data-id="p1"]').press('ArrowLeft');
 await expect(oscar.locator('.rv-preparando .rv-card')).toHaveCount(1);
 s.db.pedidos[0].estado='Despachado';await s.emit('pedidos');
 await expect(mateo.locator('.rv-card')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});
async function touch(page,points,hold=false){
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
 if(hold)await page.clock.runFor(240);
 for(const point of points.slice(1))await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
 await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await cdp.detach();
}
test('gesto corto no cambia de columna, scroll vertical y fallo de escritura',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');s.db.prep_cola.push({pedido_id:'p2',etapa:'por_preparar',version:1});const page=await s.open('Thiago',{width:390,height:844},{hasTouch:true});
 await expect(page.locator('.rv-preparando .rv-card[data-etapa="por_preparar"]')).toHaveCount(2);
 const card=page.locator('.rv-card[data-id="p1"] li').first();
 await card.scrollIntoViewIfNeeded();
 let box=await card.boundingBox();
 await touch(page,[{x:box.x+10,y:box.y+5},{x:box.x+13,y:box.y+35},{x:box.x+15,y:box.y+65}]);
 expect(s.moves).toHaveLength(0);
 await card.scrollIntoViewIfNeeded();box=await card.boundingBox();
 await touch(page,[{x:box.x+10,y:box.y+5},{x:box.x+40,y:box.y+5},{x:box.x+120,y:box.y+5}]);
 expect(s.moves).toHaveLength(0);
 await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.clock.runFor(400); // terminar la supresión del click que genera el gesto táctil
 s.fail();await page.locator('[data-id="p2"][data-to="preparando"]').click();
 await expect.poll(()=>s.moves.length).toBe(1);
 await expect(page.locator('.rv-preparando .rv-card[data-etapa="por_preparar"]')).toHaveCount(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/reparto-mobile.png',fullPage:true});
 expect(s.errors).toEqual([]);await s.close();
});

async function agarrar(page,id){
 const card=page.locator(`#rv-raiz .rv-card[data-id="${id}"]`);
 await expect(async()=>{await expect(card).toBeVisible();await card.scrollIntoViewIfNeeded();}).toPass({timeout:5000});
 const r=await card.boundingBox();
 await page.mouse.move(r.x+35,r.y+55);await page.mouse.down();await page.mouse.move(r.x+50,r.y+65,{steps:3});
 await expect(page.locator('.rv-ghost')).toBeVisible();
}
async function soltarEn(page,etapa){
 const r=await page.locator(`[data-stage="${etapa}"]>h3`).boundingBox();
 await page.mouse.move(r.x+r.width/2,r.y+r.height/2,{steps:12});await page.mouse.up();
}
test('arrastre libre: destinos válidos, retorno, fuera y Escape',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');const page=await s.open('Oscar');
 await agarrar(page,'p1');
 await expect(page.locator('[data-stage="preparando"]')).not.toHaveClass(/rv-drop-allowed/);
 await expect(page.locator('[data-stage="listo"]')).toHaveClass(/rv-drop-allowed/);
 await soltarEn(page,'preparando');expect(s.moves).toHaveLength(0);
 await agarrar(page,'p1');await page.keyboard.press('Escape');await page.mouse.up();
 await expect(page.locator('.rv-ghost')).toHaveCount(0);expect(s.moves).toHaveLength(0);
 await agarrar(page,'p1');await page.mouse.move(5,90);await page.mouse.up();expect(s.moves).toHaveLength(0);
 await agarrar(page,'p1');await soltarEn(page,'preparando');
 await expect(page.locator('.rv-preparando .rv-card')).toHaveCount(1);
 await agarrar(page,'p1');await soltarEn(page,'listo');
 await expect(page.locator('.rv-listo .rv-card')).toHaveCount(1);
 await agarrar(page,'p1');await soltarEn(page,'preparando');
 await expect(page.locator('.rv-preparando .rv-card')).toHaveCount(1);
 await agarrar(page,'p1');await soltarEn(page,'preparando');
 expect(s.moves.map(m=>m.p_etapa)).toEqual(['listo','preparando']);
 await expect(page.locator('#ap-raiz')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});
test('arrastre no pisa cambios que llegan de otra pantalla',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');const page=await s.open('Oscar');
 await agarrar(page,'p1');
 s.db.prep_cola=[{pedido_id:'p1',etapa:'listo',version:2,actualizado_por:'Thiago'}];
 await s.emit('prep_cola');await page.waitForTimeout(350);
 await expect(page.locator('.rv-ghost')).toBeVisible();
 await soltarEn(page,'listo');
 expect(s.moves).toHaveLength(0);
 await expect(page.locator('.rv-listo .rv-card')).toHaveCount(1);
 expect(s.errors).toEqual([]);await s.close();
});
test('oficina saca con la X de cada columna y puede reenviar la misma preparación',async({browser})=>{
 for(const [who,stage] of [['Oscar','por_preparar'],['Joaquin','preparando'],['Thiago','listo']]){
  const s=await setup(browser);enCola(s,stage);s.db.prep_items.push({item_id:1,peso:2.5,foto:'prueba.jpg'});
  const p=await s.open(who),quitar=p.locator('.rv-quitar[data-id="p1"]');
  await expect(p.locator('[data-stage]')).toHaveCount(2);await expect(p.locator('[data-rv-turno]')).toHaveCount(0);
  await quitar.click();await expect(p.locator('.rv-card[data-id="p1"]')).toHaveCount(0);
  await irAPedidos(p,s);const envio=p.locator('[data-envio-pedido="p1"]').first();await expect(envio).toHaveText('ENVIAR A REPARTO');
  await envio.click();await expect(envio).toHaveAttribute('aria-label','En reparto · Preparando');expect(s.db.prep_items[0]).toMatchObject({peso:2.5,foto:'prueba.jpg'});
  expect(s.db.pedidos[0].estado).toBe('Pendiente');expect(s.moves.map(m=>m.p_etapa)).toEqual(['pendiente','preparando']);
  expect(s.errors).toEqual([]);await s.close();
 }
});
test('autoscroll durante arrastre y limpieza al cambiar de pestaña',async({browser})=>{
 const s=await setup(browser);for(let i=10;i<25;i++)s.db.pedidos.push(pedido('p'+i,'Cliente '+i));
 s.db.prep_cola=s.db.pedidos.map(p=>({pedido_id:p.id,etapa:'por_preparar',version:1}));
 const page=await s.open('Oscar');await agarrar(page,'p1');
 const list=page.locator('[data-col="preparando"]'),r=await list.boundingBox();
 await page.mouse.move(r.x+50,Math.min(r.y+r.height-5,930),{steps:10});
 await expect.poll(()=>list.evaluate(el=>el.scrollTop)).toBeGreaterThan(40);
 await page.evaluate(()=>goTab('pedidos'));
 await expect(page.locator('.rv-ghost')).toHaveCount(0);
 await page.mouse.up();expect(s.moves).toHaveLength(0);
 expect(s.errors).toEqual([]);await s.close();
});
test('Mateo mueve desde el cuerpo de la tarjeta con pulsación larga',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');
 const page=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});
 const r=await page.locator('.rv-card[data-id="p1"] li').boundingBox();
 const target=await page.locator('[data-stage="listo"]>h3').boundingBox();
 await touch(page,[{x:r.x+16,y:r.y+16},{x:r.x+16,y:r.y+50},{x:target.x+target.width/2,y:target.y+20}],true);
 await expect(page.locator('.rv-listo .rv-card')).toHaveCount(1);
 await expect(page.locator('#ap-raiz')).toBeHidden();
 await expect(page.locator('.rv-ghost')).toHaveCount(0);
 await page.locator('.rv-card[data-id="p1"] li').scrollIntoViewIfNeeded();
 const back=await page.locator('.rv-card[data-id="p1"] li').boundingBox(),queue=await page.locator('[data-stage="preparando"]>h3').boundingBox();
 await touch(page,[{x:back.x+25,y:back.y+10},{x:queue.x+40,y:queue.y+20}],true);
 await expect(page.locator('.rv-preparando .rv-card')).toHaveCount(1);
 expect(s.moves.map(m=>m.p_etapa)).toEqual(['listo','preparando']);
 expect(s.errors).toEqual([]);await s.close();
});
test('detalle conserva peso en edición; novedades y navegación de Mateo',async({browser})=>{
 const s=await setup(browser);s.db.prep_cola=[{pedido_id:'p1',etapa:'preparando',version:1,actualizado_por:'Oscar'}];
 s.db.prep_productos=[{nombre:'Mozzarella',frio:true,se_pesa:true}];
 const page=await s.open('Mateo');
 await page.locator('.rv-card[data-id="p1"] h3').click();await abrirProducto(page);
 await expect(page.locator('[data-ap="peso"]')).toHaveAttribute('inputmode','decimal');
 const input=page.locator('[data-ap="foto"]');
 await s.emit('prep_items');await page.waitForTimeout(250);
 await expect(input).toContainText('Agregar foto');
 page.once('dialog',d=>d.accept());
 await page.locator('[data-ap="cerrar"]').click();
 await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.screenshot({path:'test-results/reparto-mateo.png',fullPage:true});
 await page.evaluate(()=>goTab('pedidos'));
 await expect(page.locator('#tab-pedidos')).toHaveClass(/active/);
 await page.evaluate(()=>{state.who='Joaquin';mostrarApp();goTab('reparto')});
 await expect(page.locator('#pcNav [data-tab="cargar"]')).toBeVisible();
 await expect(page.locator('#rv-mateo-nav')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});

async function abrirProducto(page,id=1){await page.locator(`[data-ap="abrir"][data-i="${id}"]`).click();await expect(page.locator(`#ap-item-${id} .ap-editor`)).toBeVisible();}
function enCola(s,etapa='preparando') {
 s.db.prep_cola=[{pedido_id:'p1',etapa,version:1,actualizado_por:'Oscar'}];
}
const fotoPrueba={name:'balanza.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64')};
test('el personal configura el PIN de PASILLO y marca un retiro de hoy listo desde el detalle',async({browser})=>{
 const s=await setup(browser);
 try{
  const p=await s.open('Oscar');
  await p.locator('#adminBtn').click();
  await p.getByRole('tab',{name:'PASILLO'}).click();
  await p.getByLabel('PIN de PASILLO').fill('354729');
  await p.getByRole('button',{name:'Guardar PIN'}).click();
  await expect(p.locator('#adm-pasillo [role="status"]')).toContainText('PIN guardado');
  await expect(p.getByLabel('PIN de PASILLO')).toHaveValue('');
  await p.locator('#adminPanel [data-adm="cerrar"]').click();
  await expect(p.getByLabel('PIN de PASILLO')).toHaveCount(0);
  await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
  await p.locator('#pedidosList [data-pid="p3"]').click();
  await expect(p.locator('#ps-turno')).toContainText('En preparación');
  await p.getByRole('button',{name:'Marcar listo para retirar'}).click();
  await expect(p.locator('#ps-turno')).toContainText('Listo para retirar');
  await p.getByRole('button',{name:'Volver a preparación'}).click();
  await expect(p.locator('#ps-turno')).toContainText('En preparación');
  expect(s.db.pedidos[2].estado).toBe('Pendiente');
  expect(s.writes.filter(q=>q.name==='puesto_pasillo_retiro').map(q=>q.args.p_accion)).toEqual(['ver','listo','preparando']);
  s.db.turnoRetiro.es_hoy=false;
  await p.evaluate(()=>closeModal('detailModal'));
  await p.locator('#pedidosList [data-pid="p3"]').click();
  await expect(p.locator('#ps-turno')).toContainText('fecha de entrega de hoy');
  await expect(p.locator('#ps-turno button')).toBeHidden();
 }finally{await s.close();}
});
test('retiros express: peso automático, varias fotos, galería y remito conservado',async({browser})=>{
 const s=await setup(browser);s.db.pedidos[2].remito_hecho=true;
 const p=await s.open('Oscar');await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 await expect(p.locator('#pedidosList [data-retiro-fotos],#pedidosList [data-ficha-nombre]')).toHaveCount(0);
 await p.locator('#pedidosList [data-pid="p3"]').click();await expect(p.locator('#detailBody [data-ficha-nombre]')).toBeVisible();
 await p.locator('[data-retiro-fotos="p3"]').click();
 const d=p.locator('.rx-dialog');await expect(d.locator('[data-rx-peso="3"]')).toBeVisible();
 await d.locator('[data-rx-peso="3"]').fill('5,45');await d.locator('h2').click();
 await expect.poll(()=>s.db.prep_items[0]?.peso).toBe(5.45);
 const chooser=p.waitForEvent('filechooser');await d.locator('[data-rx-add="3"]').click();await(await chooser).setFiles([fotoPrueba,{...fotoPrueba,name:'segunda.png'}]);
 await expect(d.locator('.rx-thumb')).toHaveCount(2);
 await d.locator('[data-rx-view]').first().click();await expect(d.locator('.rf-viewer')).toBeVisible();
 await p.keyboard.press('Escape');await expect(d.locator('.rf-viewer')).toHaveCount(0);await expect(d).toBeVisible();
 await d.locator('[data-rx-peso="3"]').fill('6');await d.locator('[data-rx-close]').click();await expect(d).toHaveCount(0);
 expect(s.db.prep_items[0].peso).toBe(6);expect(s.db.prep_items[0].fotos_extra).toHaveLength(1);
 expect(s.db.pedidos[2].remito_hecho).toBe(true);expect(s.db.prep_cola).toHaveLength(0);
 await expect(p.locator('[data-retiro-fotos="p3"]')).toHaveClass(/rx-con-datos/);
 await p.locator('[data-retiro-fotos="p3"]').click();await expect(d.locator('[data-rx-peso="3"]')).toHaveValue('6');
 await d.locator('[data-rx-delete]').first().click();await expect(d.locator('.rx-thumb')).toHaveCount(1);
 await p.screenshot({path:'test-results/retiros-express.png'});expect(s.errors).toEqual([]);await s.close();
});
test('retiros express: error recuperable, iPad y retiro despachado solo consulta',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');await p.setViewportSize({width:820,height:1180});
 await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);await p.locator('#pedidosList [data-pid="p3"]').click();await p.locator('[data-retiro-fotos="p3"]').click();
 const d=p.locator('.rx-dialog'),input=d.locator('[data-rx-peso="3"]');await expect(input).toHaveAttribute('inputmode','decimal');
 s.failItem(true);await input.fill('7.2');await d.locator('h2').click();await expect(d.locator('[data-rx-retry="3"]')).toBeVisible();
 await d.locator('[data-rx-close]').click();await expect(d).toBeVisible();
 s.failItem(false);await d.locator('[data-rx-retry="3"]').click();await expect.poll(()=>s.db.prep_items[0]?.peso).toBe(7.2);
 s.failPhoto(true);const chooser=p.waitForEvent('filechooser');await d.locator('[data-rx-add="3"]').click();await(await chooser).setFiles([fotoPrueba,{...fotoPrueba,name:'segunda.png'}]);
 await expect.poll(()=>s.uploads.length).toBe(2);await expect(d.locator('[data-rx-retry="3"]')).toBeVisible();
 s.failPhoto(false);await d.locator('[data-rx-retry="3"]').click();await expect(d.locator('.rx-thumb')).toHaveCount(2);
 expect(s.db.prep_items[0].fotos_extra).toHaveLength(1);expect(new Set(s.uploads.map(x=>x.upload)).size).toBe(2);
 expect(await d.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
 await d.locator('[data-rx-close]').click();await expect(d).toHaveCount(0);
 s.db.pedidos[2].estado='Despachado';await p.evaluate(()=>RetiroExpress.abrir('p3'));
 await expect(input).toHaveAttribute('readonly','');await expect(d.locator('[data-rx-add]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});
test('Permisos efectivos · foto independiente del armado y del remito en Reparto',async({browser})=>{
 const s=await setup(browser);
 s.db.prep_cola=[{pedido_id:'p1',etapa:'preparando',version:1}];
 s.db.prep_items=[{item_id:1,peso:1.25,separado:false}];
 const p=await s.open('Juan Marcos');
 await p.evaluate(async()=>{
   const rpc=sb.rpc;window.perfilPrueba={_permisos_v4:true,_panel_v2:true,'menu.reparto':true,
    'reparto.armado':false,'reparto.foto':true,'reparto.ver_foto':true,'reparto.quitar_foto':false,
    'pedido.remito':true,'pedido.desmarcar_remito':false};
   sb.rpc=(nombre,args)=>nombre==='marcial_mi_puesto'?Promise.resolve({data:{...perfilPrueba}}):rpc(nombre,args);
   await PuestosMarcial.actualizar();goTab('reparto');
 });
 const tarjeta=p.locator('.rv-card[data-id=p1]');
 await expect(tarjeta.locator('[data-rv=marcar-remito]')).toBeVisible();
 await expect(tarjeta.locator('[data-rv=mover]')).toHaveCount(0);
 await tarjeta.locator('[data-rv=fotos]').click();
 await p.locator('[data-ap=abrir]').first().click();
 await expect(p.locator('#ap-finalizar')).toBeHidden();
 await expect(p.locator('[data-ap=peso],[data-ap=guardar]')).toHaveCount(0);
 await subirFotoPrueba(p);
 await expect.poll(()=>s.db.prep_items[0].foto).toBeTruthy();
 expect(s.db.prep_items[0]).toMatchObject({peso:1.25,separado:false});
 expect(s.moves).toHaveLength(0);
 await expect(p.locator('[data-ap=quitar-foto]')).toBeHidden();
 await p.locator('[data-ap=cerrar]').click();
 await p.evaluate(async()=>{perfilPrueba['pedido.remito']=false;await PuestosMarcial.actualizar()});
 await expect(tarjeta.locator('[data-rv=marcar-remito]')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});
async function subirFotoPrueba(page){
 const chooser=page.waitForEvent('filechooser');await page.locator('[data-ap="foto"]').click();
 await (await chooser).setFiles(fotoPrueba);
}

test('Mateo abre con productos plegados; guardar pliega y marcar listo cierra',async({browser})=>{
 const s=await setup(browser);enCola(s);
 s.db.pedidos[0].notas='Entregar por la puerta lateral';
 s.db.pedidos[0].pedido_items.push({id:10,producto:'Aceite',cantidad:1,orden:1});
 const page=await s.open('Mateo'),oscar=await s.open('Oscar');
 const card=page.locator('.rv-card[data-id="p1"]');
 await card.locator('h3').click();await expect(page.locator('#ap-titulo')).toHaveText('Almacén del Centro');
 await expect(page.locator('.ap-editor')).toHaveCount(0);await abrirProducto(page);expect(s.moves).toHaveLength(0);
 await expect(page.locator('.ap-observacion')).toContainText('puerta lateral');
 await page.screenshot({path:'test-results/armado-desktop.png',animations:'disabled'});
 await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-editor')).toHaveCount(0);await abrirProducto(page,10);
 await expect(page.locator('.ap-progress-head b')).toHaveText('1 de 2 productos preparados');
 await expect(oscar.locator('.rv-preparando .rv-card')).toHaveCount(1);
 await expect(page.locator('#ap-finalizar')).toBeDisabled();
 await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-progress-head b')).toHaveText('2 de 2 productos preparados');
 await page.locator('#ap-finalizar').click();
 await expect(page.locator('#ap-raiz')).toBeHidden();
 await expect(oscar.locator('.rv-listo .rv-card')).toHaveCount(1);
 expect(s.db.pedidos[0].estado).toBe('Pendiente');
 expect(s.db.prep_items.filter(i=>i.separado)).toHaveLength(2);
 await card.focus();await page.keyboard.press('Enter');await expect(page.locator('#ap-raiz')).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.locator('#ap-raiz')).toBeHidden();
 await card.focus();await page.keyboard.press('Space');await expect(page.locator('#ap-raiz')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});

test('toque en móvil abre el armado, sin desbordamiento y con faltante total inline',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_productos=[{nombre:'Mozzarella',frio:true,se_pesa:true}];
 const page=await s.open('Mateo',{width:390,height:844},{hasTouch:true});
 await page.locator('.rv-card h3').tap();await expect(page.locator('.ap-editor')).toHaveCount(0);await abrirProducto(page);
 await expect(page.locator('#ap-item-1 .ap-editor')).toBeVisible();
 expect(s.moves).toHaveLength(0);
 await page.screenshot({path:'test-results/armado-mobile.png',animations:'disabled'});
 await page.locator('[data-ap="falta"]').tap();
 await page.locator('[data-ap="faltante"]').fill('3');
 await page.locator('[data-ap="guardar"]').tap();
 await expect(page.locator('.ap-inline-error')).toContainText('entre 0 y 2');
 expect(s.writes).toHaveLength(0);
 await page.locator('[data-ap="nada"]').tap();
 await expect(page.locator('[data-ap="foto"]')).toBeDisabled();
 await page.locator('[data-ap="guardar"]').tap();
 await expect(page.locator('.ap-item-status')).toHaveText('Sin disponibilidad');
 expect(s.db.prep_items[0]).toMatchObject({falta:true,enviado:0,peso:null,foto:null,separado:true});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#ap-content').scrollWidth<=innerWidth)).toBe(true);
 expect(s.errors).toEqual([]);await s.close();
});

test('peso y foto opcionales; errores de foto conservan datos y cambiar peso retira la foto vieja',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_productos=[{nombre:'Mozzarella',frio:true,se_pesa:true}];
 const page=await s.open('Oscar');await page.evaluate(p=>ArmadoPedido.abrir(mapPedido_(p)),s.db.pedidos[0]);await abrirProducto(page);
 await page.locator('[data-ap="guardar"]').click();await expect(page.locator('.ap-item-status')).toHaveText('Preparado');
 await page.locator('#ap-finalizar').click();await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.evaluate(p=>ArmadoPedido.abrir(mapPedido_(p)),s.db.pedidos[0]);await abrirProducto(page);
 const peso=page.locator('[data-ap="peso"]');await peso.fill('2abc');
 await page.locator('[data-ap="guardar"]').click();await expect(page.locator('.ap-inline-error')).toContainText('peso mayor que 0');
 const writes=s.writes.length;await peso.fill('2,35');
 s.failPhoto(true);await subirFotoPrueba(page);
 await expect(page.locator('.ap-inline-error')).toContainText('Foto sin conexión');
 await expect(peso).toHaveValue('2,35');expect(s.writes).toHaveLength(writes);
 s.failPhoto(false);await subirFotoPrueba(page);
 await expect(page.locator('.ap-photo-preview img')).toBeVisible();
 expect(s.db.prep_items[0]).toMatchObject({peso:2.35,separado:true});
 await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-progress-head b')).toHaveText('1 de 1 productos preparados');
 await page.locator('#ap-finalizar').click();await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.evaluate(p=>ArmadoPedido.abrir(mapPedido_(p)),s.db.pedidos[0]);await abrirProducto(page);
 const original=s.db.prep_items[0].foto;await peso.fill('2,45');
 await page.locator('[data-ap="guardar"]').click();await expect.poll(()=>s.db.prep_items[0].peso).toBe(2.45);
 expect(s.db.prep_items[0].foto).toBe(null);
 await abrirProducto(page);await subirFotoPrueba(page);await expect(page.locator('.ap-stage')).toHaveText('En preparación');
 await expect.poll(()=>s.db.prep_items[0].foto).not.toBe(original);
 await expect(peso).toHaveValue('2,45');expect(s.db.prep_items[0].peso).toBe(2.45);
 expect(s.uploads.every(u=>u.size>0)).toBe(true);
 await page.locator('[data-ap="falta"]').click();await page.locator('[data-ap="faltante"]').fill('1');
 await page.locator('[data-ap="guardar"]').click();await expect.poll(()=>s.db.prep_items[0].enviado).toBe(1);
 expect(s.db.prep_items[0].peso).toBe(null);expect(s.db.prep_items[0].foto).toBe(null);
 expect(s.errors).toEqual([]);await s.close();
});

test('guardado fallido retiene cambios y los faltantes parciales se pueden corregir',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');const page=await s.open('Mateo');
 await page.locator('.rv-card h3').click();await abrirProducto(page);await page.locator('[data-ap="falta"]').click();
 await page.locator('[data-ap="faltante"]').fill('1');s.failItem(true);
 await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-inline-error')).toContainText('No se guardó');
 await expect(page.locator('[data-ap="faltante"]')).toHaveValue('1');
 await expect(page.locator('.ap-progress-head b')).toHaveText('0 de 1 productos preparados');
 await expect(page.locator('#ap-finalizar')).toBeDisabled();
 s.failItem(false);await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-item-status')).toHaveText('Con faltante');
 expect(s.db.prep_items[0]).toMatchObject({falta:true,enviado:1,separado:true});
 await abrirProducto(page);await page.locator('[data-ap="falta"]').click();await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-item-status')).toHaveText('Preparado');
 expect(s.db.prep_items[0]).toMatchObject({falta:false,enviado:null,separado:true});
 s.fail();await page.locator('#ap-finalizar').click();
 await expect(page.locator('.ap-error')).toContainText('Conexión interrumpida');
 await expect(page.locator('.ap-stage')).toHaveText('En preparación');
 expect(s.errors).toEqual([]);await s.close();
});

test('novedades remotas preservan borradores; pedido despachado deja de ser editable',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');const page=await s.open('Oscar');
 await page.evaluate(p=>ArmadoPedido.abrir(mapPedido_(p)),s.db.pedidos[0]);await abrirProducto(page);const peso=page.locator('[data-ap="peso"]');await peso.fill('4,5');
 s.db.prep_items=[{item_id:1,falta:true,enviado:1}];await s.emit('prep_items');await page.waitForTimeout(300);
 await expect(peso).toBeFocused();await expect(peso).toHaveValue('4,5');
 await page.locator('[data-ap="guardar"]').click();
 await expect(page.locator('.ap-item-status')).toHaveText('Con faltante');
 expect(s.db.prep_items[0]).toMatchObject({peso:4.5,falta:true,enviado:1,separado:true});
 await s.emit('prep_items');await page.waitForTimeout(300);
 await expect(page.locator('.ap-editor')).toHaveCount(0);
 s.db.pedidos[0].estado='Despachado';await s.emit('pedidos');
 await expect(page.locator('.ap-error')).toContainText('ya no está disponible');
 await expect(page.locator('#ap-finalizar')).toBeDisabled();
 await page.locator('[data-ap="cerrar"]').click();await expect(page.locator('#ap-raiz')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});

test('arrastrar desde el nombre y los productos no selecciona texto ni abre el armado',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');const page=await s.open('Oscar');
 for(const [selector,stage] of [['h3','listo'],['li','preparando']]){
  await page.locator('.rv-card[data-id="p1"] '+selector).first().scrollIntoViewIfNeeded();
  const r=await page.locator('.rv-card[data-id="p1"] '+selector).first().boundingBox();
  await page.mouse.move(r.x+12,r.y+8);await page.mouse.down();await page.mouse.move(r.x+70,r.y+15,{steps:8});
  await expect(page.locator('.rv-ghost')).toBeVisible();
  expect(await page.evaluate(()=>getSelection().toString())).toBe('');
  await soltarEn(page,stage);await expect(page.locator('.rv-'+stage+' .rv-card[data-id="p1"]')).toBeVisible();
 }
 await expect(page.locator('#ap-raiz')).toBeHidden();expect(s.errors).toEqual([]);await s.close();
});

test('producto fuera de catálogo define medida opcional y foto sin exigir peso',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.pedidos[0].pedido_items[0].producto='Pan nuevo';
 const page=await s.open('Mateo');await page.locator('.rv-card h3').click();await abrirProducto(page);
 await expect(page.locator('[data-ap="peso"]')).toHaveAttribute('inputmode','decimal');
 await page.locator('[data-ap="medida_real"]').selectOption('caja');
 await subirFotoPrueba(page);
 await expect(page.locator('.ap-photo-preview')).toBeVisible();
 expect(s.db.prep_items[0].peso).toBe(null);expect(s.db.prep_items[0].medida_real).toBe('caja');
 await page.locator('[data-ap="guardar"]').click();await expect(page.locator('.ap-item-status')).toHaveText('Preparado');
 await page.locator('#ap-finalizar').click();await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.locator('[data-rv="camioneta"]').click();await page.locator('[data-rc="expandir"]').click();
 await expect(page.locator('#rc-content table')).toContainText('2 cajas');
 await expect(page.locator('.rc-photo img')).toHaveCount(1);
 expect(s.errors).toEqual([]);await s.close();
});

test('sustituto parcial, remito compartido y carga crean solo el faltante pendiente en Pedidos',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.pedidos[0].pedido_items[0].cantidad=5;
 const mateo=await s.open('Mateo'),oscar=await s.open('Oscar');
 await expect(mateo.locator('[data-rv="camioneta"]')).toBeDisabled();
 await mateo.locator('.rv-card h3').click();await abrirProducto(mateo);await mateo.locator('[data-ap="falta"]').click();
 await mateo.locator('[data-ap="faltante"]').fill('4');await mateo.locator('[data-ap="reemplazar"]').click();
 await mateo.getByRole('textbox',{name:'Buscar producto sustituto'}).fill('Mozzarella alternativa');await mateo.locator('[data-product="Mozzarella alternativa"]').click();
 await mateo.locator('[data-ap="sustituto_cantidad"]').fill('2');await mateo.locator('[data-ap="sustituye"]').fill('2');
 await expect(mateo.locator('.ap-pending')).toContainText('Queda pendiente: 2');
 await mateo.locator('[data-ap="guardar"]').click();await expect(mateo.locator('.ap-item-status')).toHaveText('Sustituto · Con faltante');
 await mateo.locator('#ap-finalizar').click();await expect(mateo.locator('#ap-raiz')).toBeHidden();
 await expect(mateo.locator('[data-rv="camioneta"]')).toBeEnabled();
 await oscar.locator('.rv-listo .rv-card h3').click();await expect(oscar.locator('#rc-title')).toHaveText('Resumen para remito');await expect(oscar.locator('table')).toHaveCount(0);await oscar.locator('[data-rc="expandir"]').click();
 await expect(oscar.locator('.rc-sub-row')).toContainText('Mozzarella alternativa');
 await expect(oscar.locator('.rc-sub-row')).toContainText('2 un.');await expect(oscar.locator('.rc-missing')).toContainText('Pendiente: 2 un.');
 await oscar.locator('[data-rc="remito"]').click();await expect(oscar.locator('[data-rc="remito"]')).toHaveAttribute('aria-pressed','true');
 await oscar.screenshot({path:'test-results/remito-desktop.png',animations:'disabled'});
 await mateo.locator('[data-rv="camioneta"]').click();await expect(mateo.locator('[data-rc="remito"]')).toHaveCount(0);
 await expect(mateo.locator('[data-rc="cargar"]')).toBeEnabled();await mateo.locator('[data-rc="expandir"]').click();
 await expect(mateo.locator('[data-rc="control"]')).toHaveCount(0);await expect(oscar.locator('[data-rc="control"]')).toHaveCount(0);
 s.failLoad(true);await mateo.locator('[data-rc="cargar"]').click();await expect(mateo.locator('.rc-error')).toContainText('No se cargó');
 expect(s.db.pedidos[0].estado).toBe('Pendiente');expect(s.db.pedidos.filter(p=>p.id==='repo_p1')).toHaveLength(0);
 s.failLoad(false);await mateo.locator('[data-rc="cargar"]').click();
 await expect(mateo.locator('.rc-status')).toHaveText('✓ Cargado y despachado');
 await expect(oscar.locator('.rc-status')).toHaveText('✓ Cargado y despachado');
 expect(s.db.pedidos[0].estado).toBe('Despachado');expect(s.db.pedidos.find(p=>p.id==='repo_p1').pedido_items[0].cantidad).toBe(2);
 await mateo.locator('[data-rc="cerrar"]').click();await mateo.evaluate(()=>goTab('pedidos'));
 await expect(mateo.locator('[data-pid="repo_p1"]')).toHaveClass(/es-repo/);
 expect(s.errors).toEqual([]);await s.close();
});

test('sustitución completa sin pesaje no genera reposición; control de camioneta en móvil',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');
 s.db.prep_items=[{item_id:1,separado:true,falta:true,enviado:0,sustituto:'Otro queso',sustituto_cantidad:3,sustituto_medida:'unidad',sustituye:2,sustituto_foto:'foto-sub.jpg'}];
 const page=await s.open('Mateo',{width:390,height:844},{hasTouch:true});
 await page.locator('[data-rv="camioneta"]').tap();await page.locator('[data-rc="expandir"]').tap();
 await expect(page.locator('.rc-sub-row')).toContainText('3 un.');await expect(page.locator('.rc-sub-row img')).toHaveCount(1);
 await expect(page.locator('.rc-status')).toHaveText('Completo');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&document.querySelector('#rc-content').scrollWidth<=innerWidth)).toBe(true);
 await page.screenshot({path:'test-results/camioneta-mobile.png',animations:'disabled'});
 await expect(page.locator('[data-rc="cargar"]')).toBeEnabled();
 await page.locator('[data-rc="cargar"]').tap();await expect(page.locator('.rc-loaded')).toBeVisible();
 expect(s.db.pedidos.filter(p=>p.id.startsWith('repo_'))).toHaveLength(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('control viejo rechaza carga y muestra el cambio para revisar de nuevo',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,falta:false}];
 const page=await s.open('Mateo');await page.locator('[data-rv="camioneta"]').click();
 await test.step('confirmar el primer control',async()=>{await expect(page.locator('[data-rc="cargar"]')).toBeEnabled();});
 s.changeOnLoad();
 await test.step('rechazar la carga desactualizada',async()=>{await page.locator('[data-rc="cargar"]').click();await expect(page.locator('.rc-error')).toContainText('El pedido cambió');});
 await expect(page.locator('[data-rc="cargar"]')).toBeEnabled();expect(s.db.pedidos[0].estado).toBe('Pendiente');
 await page.locator('[data-rc="expandir"]').click();await expect(page.locator('table')).toContainText('2,15 kg');
 await expect(page.locator('[data-rc="cargar"]')).toBeEnabled();
 expect(s.errors).toEqual([]);await s.close();
});

test('Un pedido anterior abre el armado desde Preparando; Mateo no ve autor ni fecha',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');
 s.db.pedidos[0].pedido_items.push(...[10,11,12].map(id=>({id,producto:'Producto '+id,cantidad:id,orden:id})));
 const mateo=await s.open('Mateo',{width:390,height:844},{hasTouch:true}),oscar=await s.open('Oscar');
 const card=mateo.locator('.rv-card[data-id="p1"]');
 await expect(card.locator('.rv-grip,.rv-card-top')).toHaveCount(0);
 await expect(card.locator('li')).toHaveCount(4);
 await expect(oscar.locator('.rv-card[data-id="p1"] .rv-card-top')).toContainText('Oscar');
 await expect(oscar.locator('.rv-card[data-id="p1"] .rv-card-top')).toContainText('16/11/2026');
 await card.getByRole('button',{name:'Abrir para armar'}).tap();
 await expect(mateo.locator('#ap-raiz')).toBeVisible();
 await expect(oscar.locator('.rv-preparando .rv-card[data-etapa="preparando"]')).toHaveCount(1);
 expect(s.moves.map(m=>m.p_etapa)).toEqual(['preparando']);
 expect(s.errors).toEqual([]);await s.close();
});

test('Mateo cambia entre Reparto y Pedidos con un único botón redondo',async({browser})=>{
 const s=await setup(browser);enCola(s);
 for(const width of [320,820,1440]){
  const page=await s.open('Mateo',{width,height:900},{hasTouch:width<1000});
  await expect(page.locator('#appTitle')).toBeHidden();await expect(page.locator('#bottomNav')).toBeHidden();
  await expect(page.getByText('Tu mesa de preparación')).toHaveCount(0);
  await expect(page.locator('#pcNav')).toBeHidden();
  const toggle=page.locator('#rv-mateo-nav');await expect(toggle).toHaveText('');await expect(toggle).toHaveCSS('border-radius','50%');
  await expect(toggle).toHaveAttribute('aria-label','Ir a Pedidos');await expect(toggle.locator('use')).toHaveAttribute('href','marca/iconos.svg#i-shopping-cart');
  await expect(page.locator('#rv-mateo-progress .rv-summary>b')).toHaveText('0/1');
  await expect(page.locator('#rv-mateo-progress .rv-truck')).toHaveText('');
  await expect(page.locator('#rv-mateo-refresh')).toHaveText('↻');
  const main=await page.locator('main').boundingBox(),bar=await page.locator('#rv-mateo-progress').boundingBox(),nav=await toggle.boundingBox(),refresh=await page.locator('#rv-mateo-refresh').boundingBox();
  expect(main.width).toBeGreaterThan(width-25);expect(Math.abs(bar.y-nav.y)).toBeLessThan(2);
  expect(refresh.x-nav.x-nav.width).toBeGreaterThanOrEqual(4);expect(refresh.y).toBe(nav.y);
  await toggle.click();await expect(page.locator('#tab-pedidos')).toHaveClass(/active/);
  await expect(page.locator('#rv-mateo-progress')).toBeHidden();
  await expect(toggle).toHaveAttribute('aria-label','Ir a Reparto');await expect(toggle.locator('use')).toHaveAttribute('href','marca/iconos.svg#i-truck');
  await toggle.press('Enter');await expect(page.locator('#tab-reparto')).toHaveClass(/active/);
  await expect(toggle).toHaveAttribute('aria-label','Ir a Pedidos');
  await page.screenshot({path:`test-results/mateo-completo-${width}.png`,animations:'disabled'});
 }
 expect(s.errors).toEqual([]);await s.close();
});

test('ventanas centradas: el fondo cierra, soltar fuera desde adentro no cierra',async({browser})=>{
 const s=await setup(browser);enCola(s);const page=await s.open('Oscar');
 await page.locator('.rv-preparando .rv-card h3').click();await expect(page.locator('.ap-item-head')).toBeVisible();
 const panel=await page.locator('.ap-panel').boundingBox();
 expect(Math.abs(panel.x+panel.width/2-720)).toBeLessThan(2);expect(Math.abs(panel.y+panel.height/2-500)).toBeLessThan(2);
 await expect(page.locator('.ap-editor')).toHaveCount(0);
 await page.mouse.move(panel.x+20,panel.y+25);await page.mouse.down();await page.mouse.move(8,500);await page.mouse.up();
 await expect(page.locator('#ap-raiz')).toBeVisible();
 await page.mouse.click(8,500);await expect(page.locator('#ap-raiz')).toBeHidden();
 await page.locator('.rv-preparando .rv-card h3').click();await abrirProducto(page);
 await page.locator('[data-ap="peso"]').fill('2,5');
 page.once('dialog',d=>d.dismiss());await page.mouse.click(8,500);await expect(page.locator('[data-ap="peso"]')).toHaveValue('2,5');
 page.once('dialog',d=>d.accept());await page.mouse.click(8,500);await expect(page.locator('#ap-raiz')).toBeHidden();
 s.db.prep_cola[0].etapa='listo';s.db.prep_cola[0].version++;s.db.prep_items=[{item_id:1,separado:true}];await s.emit('prep_cola');
 await page.locator('.rv-listo .rv-card h3').click();await expect(page.locator('.rc-order')).toBeVisible();
 const rc=await page.locator('.rc-panel').boundingBox();
 expect(Math.abs(rc.x+rc.width/2-720)).toBeLessThan(2);
 await expect.poll(async()=>{const r=await page.locator('.rc-panel').boundingBox();return Math.abs(r.y+r.height/2-500);}).toBeLessThan(2);
 await expect(page.locator('.rc-table-wrap')).toHaveCount(0);
 await page.mouse.move(rc.x+20,rc.y+25);await page.mouse.down();await page.mouse.move(8,500);await page.mouse.up();await expect(page.locator('#rc-raiz')).toBeVisible();
 await page.mouse.click(8,500);await expect(page.locator('#rc-raiz')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});

test('eliminar fotos conserva pesos y borradores; un fallo conserva la imagen',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');
 s.db.prep_items=[{item_id:1,separado:true,falta:true,enviado:1,peso:1.15,foto:'original.jpg',sustituto:'Otro queso',sustituto_cantidad:1,sustituto_medida:'unidad',sustituye:1,sustituto_peso:1.2,sustituto_foto:'sustituto.jpg'}];
 const page=await s.open('Oscar');await page.evaluate(p=>ArmadoPedido.abrir(mapPedido_(p)),s.db.pedidos[0]);
 await expect(page.locator('.ap-editor')).toHaveCount(0);
 await abrirProducto(page);await page.locator('[data-ap="peso"]').fill('1,3');
 s.failItem(true);await page.locator('[data-ap="quitar-foto"]').click();
 await expect(page.locator('.ap-inline-error')).toContainText('No se pudo eliminar');await expect(page.locator('[data-ap="ver-foto"]')).toBeVisible();
 expect(s.db.prep_items[0].foto).toBe('original.jpg');
 s.failItem(false);await page.locator('[data-ap="quitar-foto"]').click();
 await expect(page.locator('[data-ap="quitar-foto"]')).toHaveCount(0);await expect(page.locator('[data-ap="peso"]')).toHaveValue('1,3');
 expect(s.db.prep_items[0].peso).toBe(1.15);expect(s.db.prep_items[0].foto).toBe(null);
 await page.locator('[data-ap="quitar-foto-sub"]').click();await expect(page.locator('[data-ap="quitar-foto-sub"]')).toHaveCount(0);
 expect(s.db.prep_items[0].sustituto_peso).toBe(1.2);expect(s.db.prep_items[0].sustituto_foto).toBe(null);
 await page.locator('[data-ap="guardar"]').click();await expect(page.locator('.ap-editor')).toHaveCount(0);
 expect(s.db.prep_items[0].peso).toBe(1.3);await page.locator('#ap-finalizar').click();await expect(page.locator('#ap-raiz')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});

test('desplazamiento vertical desde una tarjeta de Mateo no mueve ni abre pedidos',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');
 for(let i=10;i<16;i++){s.db.pedidos.push(pedido('p'+i,'Cliente '+i));s.db.prep_cola.push({pedido_id:'p'+i,etapa:'por_preparar',version:1});}
 const page=await s.open('Mateo',{width:390,height:844},{hasTouch:true});
 const producto=page.locator('.rv-card[data-id="p1"] li').first();await producto.scrollIntoViewIfNeeded();
 const r=await producto.boundingBox(),scroll=()=>page.locator('.rv-preparando .rv-list').evaluate(el=>scrollY+el.scrollTop);
 const antes=await scroll();
 await touch(page,[{x:r.x+10,y:r.y+8},{x:r.x+10,y:r.y-27},{x:r.x+10,y:r.y-90}]);
 expect((await scroll())-antes).toBeGreaterThan(30);expect(s.moves).toHaveLength(0);
 await expect(page.locator('#ap-raiz')).toBeHidden();await expect(page.locator('.rv-ghost')).toHaveCount(0);
 await page.context().setOffline(true);await expect(page.locator('.rv-connection')).toHaveText('Sin conexión');
 await expect(page.locator('.rv-card').first()).toHaveCSS('touch-action','pan-y');
 expect(s.errors).toEqual([]);await s.close();
});


test('resumen solo en listos y consulta de fotos de una entrega anterior',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');s.db.pedidos[0].pedido_items[0].producto='Aceite';
 const page=await s.open('Oscar');await expect(page.locator('[data-rv="remito"][data-id="p1"]')).toHaveCount(0);
 s.db.pedidos[0].estado='Despachado';s.db.pedidos[0].fecha_despacho='2026-11-13';
 s.db.prep_items=[{item_id:1,separado:true,foto:'pedido-p1/antigua.jpg',falta:true,enviado:0,sustituto:'Pan',sustituto_cantidad:1,sustituto_medida:'caja',sustituye:2,sustituto_foto:'pedido-p1/pan.jpg'}];
 await page.evaluate(()=>{state.pedidos=[{id:'p1',cliente:'Entrega anterior',estado:'Despachado',fecha:'2026-11-13',items:[]}];openPedidoDetail('p1');});
 await page.getByRole('button',{name:'Resumen y fotos de preparación'}).click();await page.locator('[data-rc="expandir"]').click();
 await expect(page.locator('.rc-not-sent')).toContainText('No se envía');await expect(page.locator('[data-rc="remito"]')).toHaveCount(0);
 await page.locator('.rc-photo').click();await expect(page.locator('.rc-viewer')).toBeVisible();
 await page.locator('.rc-viewer').click({position:{x:8,y:200}});await expect(page.locator('.rc-viewer')).toHaveCount(0);await expect(page.locator('#rc-raiz')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});

test('selector de sustituto muestra catálogo, busca y permite cancelar sin cambios',async({browser})=>{
 const s=await setup(browser);enCola(s);const page=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});
 await page.locator('.rv-card h3').click();await abrirProducto(page);await page.getByRole('button',{name:'Elegir sustituto',exact:true}).click();
 await expect(page.locator('#ap-selector [data-product]')).toHaveCount(2);await page.getByRole('textbox',{name:'Buscar producto sustituto'}).fill('Aceite');
 await expect(page.locator('#ap-selector [data-product]')).toHaveCount(1);await page.locator('[data-product="Aceite"]').click();
 await expect(page.locator('.ap-sub-name')).toContainText('Aceite');await expect(page.locator('[data-ap="sustituto_medida"]')).toHaveValue('caja');
 await page.getByRole('button',{name:'Elegir sustituto',exact:true}).click();await page.keyboard.press('Escape');await expect(page.locator('#ap-selector')).toHaveCount(0);await expect(page.locator('#ap-raiz')).toBeVisible();
 expect(s.writes).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('Mateo guarda peso automático o dudoso sin confirmaciones y puede guardar sin peso',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_productos=[{nombre:'Mozzarella',se_pesa:true}];
 const page=await s.open('Mateo');await page.locator('.rv-card h3').click();await abrirProducto(page);
 await expect(page.locator('[data-ap="peso"]')).toHaveAttribute('inputmode','decimal');
 await page.evaluate(()=>{window.LECTOR_PESOS_ACTIVO=true;Balanza.leer=async()=>({peso:19,recorte:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII='});});
 await subirFotoPrueba(page);await expect.poll(()=>s.db.prep_items[0]?.peso).toBe(19);expect(s.db.prep_items[0].peso_revision).toBe('automatico');
 await expect(page.getByRole('dialog',{name:'Confirmar peso leído'})).toHaveCount(0);
 await expect(page.locator('[data-ap="peso"]')).toHaveValue('19');await expect(page.locator('.ap-photo-preview')).toBeVisible();
 await page.evaluate(()=>{Balanza.leer=async()=>({peso:19.65,dudoso:true});});await subirFotoPrueba(page);
 await expect.poll(()=>s.db.prep_items[0].peso).toBe(19.65);expect(s.db.prep_items[0].peso_revision).toBe('dudoso');
 await page.evaluate(()=>{Balanza.leer=async()=>({peso:null});});await subirFotoPrueba(page);
 await expect.poll(()=>s.db.prep_items[0].peso).toBe(null);await expect(page.locator('.ap-photo-preview')).toHaveCount(3);
 expect(s.errors).toEqual([]);await s.close();
});

test('desmarcar preparado y deshacer faltante dejan el producto editable',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,separado:true,falta:true,enviado:0}];
 const page=await s.open('Mateo');await page.locator('.rv-card h3').click();await abrirProducto(page);
 await page.locator('[data-ap="despreparar"]').click();await expect.poll(()=>s.db.prep_items[0].separado).toBe(false);
 await page.locator('[data-ap="falta"]').click();await page.locator('[data-ap="guardar"]').click();
 await expect.poll(()=>s.db.prep_items[0].falta).toBe(false);expect(s.db.prep_items[0].enviado).toBe(null);
 expect(s.errors).toEqual([]);await s.close();
});

test('LED rojo usa dos decimales, incluyendo más de cien kilos; rechaza texto ajeno',async({page})=>{
 await page.goto('http://127.0.0.1:4173/balanza.js');await page.addScriptTag({url:'/balanza.js'});
 const results=await page.evaluate(()=>['885\n','025','4.98','texto 885','999999',''].map(t=>Balanza.resultadoTexto(t,'recorte')));
 expect(results[0]).toMatchObject({peso:8.85});
 expect(results[1]).toMatchObject({peso:0.25});
 expect(results[2].peso).toBe(4.98);
 for(const r of results.slice(3)){expect(r.peso).toBeNull();expect(r.opciones).toBeUndefined();}
 expect(await page.evaluate(()=>Balanza.resultadoTexto('10025').peso)).toBe(100.25);
});

test('releer una foto guardada conserva la foto y deja la duda para oficina',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,foto:'sardo.jpg',peso:null}];
 const page=await s.open('Mateo');await page.evaluate(()=>window.LECTOR_PESOS_ACTIVO=true);await page.locator('.rv-card h3').click();await abrirProducto(page);
 await page.evaluate(()=>{Balanza.leer=async()=>({peso:8.85,dudoso:true});});
 await page.getByRole('button',{name:'Leer peso de la foto',exact:true}).click();
 await expect(page.getByRole('dialog',{name:'Confirmar peso leído'})).toHaveCount(0);
 await expect.poll(()=>s.db.prep_items[0].peso).toBe(8.85);expect(s.db.prep_items[0].foto).toBe('sardo.jpg');expect(s.uploads).toHaveLength(0);
 await expect(page.locator('[data-ap="peso"]')).toHaveValue('8,85');expect(s.db.prep_cola[0].etapa).toBe('preparando');
 expect(s.errors).toEqual([]);await s.close();
});

test('oficina revisa dudas con tick o corrige en una ventana del mismo tamaño; Mateo no ve botones',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,foto:'foto.jpg',peso:5.45,peso_revision:'dudoso'}];
 const p=await s.open('Oscar');await p.locator('.rv-listo .rv-card h3').click();await p.locator('[data-rc="expandir"]').click();
 await p.setViewportSize({width:900,height:1000});await p.emulateMedia({reducedMotion:'reduce'});await p.getByRole('button',{name:'Revisar peso: ¿5,45 kg?'}).click();const box=await p.locator('.rc-weight-panel').boundingBox();
 await p.getByRole('button',{name:'Ampliar foto del peso'}).click();await expect(p.locator('.rc-review-photo')).toBeVisible();await p.keyboard.press('Escape');await expect(p.locator('.rc-review-photo')).toHaveCount(0);await expect(p.locator('.rc-weight-dialog')).toBeVisible();
 await p.getByRole('button',{name:'Corregir peso',exact:true}).click();expect(await p.locator('.rc-weight-panel').boundingBox()).toEqual(box);
 await p.screenshot({path:'test-results/peso-revision.png',animations:'disabled'});
 await expect(p.locator('#rc-peso-real')).toHaveAttribute('inputmode','decimal');await p.locator('#rc-peso-real').fill('5,08');s.failItem(true);
 await p.getByRole('button',{name:'Guardar peso corregido'}).click();await expect(p.locator('.rc-weight-error')).toContainText('Sin conexión');expect(s.db.prep_items[0].peso).toBe(5.45);
 s.failItem(false);await p.getByRole('button',{name:'Guardar peso corregido'}).click();await expect(p.locator('.rc-weight-dialog')).toHaveCount(0);
 await expect(p.locator('.rc-weight-ok')).toHaveText('5,08 kg');expect(s.db.prep_items[0].peso_revision).toBe('confirmado');expect(s.db.prep_items[0].foto).toBe('foto.jpg');
 await p.locator('.rc-weight-ok').click();await p.getByRole('button',{name:'El peso está bien'}).click();await expect(p.locator('.rc-weight-dialog')).toHaveCount(0);
 const mateo=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});await mateo.evaluate(()=>RepartoControl.remito('p1'));await mateo.locator('[data-rc="expandir"]').click();await expect(mateo.locator('[data-rc="peso"]')).toHaveCount(0);
 const movil=await s.open('Oscar',{width:390,height:844},{hasTouch:true});await movil.evaluate(()=>RepartoControl.remito('p1'));await movil.locator('[data-rc="expandir"]').click();await expect(movil.locator('[data-rc="peso"]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('foto grande queda sobre el encabezado y cierra solo su visor',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,foto:'foto.jpg'}];
 const page=await s.open('Oscar');await page.locator('.rv-listo .rv-card h3').click();await page.locator('[data-rc="expandir"]').click();await page.locator('.rc-photo').click();
 await page.evaluate(()=>{const c=document.createElement('canvas');c.width=1050;c.height=1400;c.getContext('2d').fillRect(0,0,1050,1400);document.querySelector('.rc-viewer img').src=c.toDataURL();});
 await page.locator('.rc-viewer img').evaluate(img=>img.decode());
 const box=await page.locator('.rc-viewer img').boundingBox();expect(box.y).toBeGreaterThanOrEqual(0);expect(box.y+box.height).toBeLessThanOrEqual(1000);expect(box.x+box.width).toBeLessThanOrEqual(1440);
 expect(await page.evaluate(()=>{const h=document.querySelector('.rc-panel header').getBoundingClientRect();return !!document.elementFromPoint(h.x+h.width/2,h.y+h.height/2).closest('.rc-viewer');})).toBe(true);
 await page.locator('.rc-viewer').click({position:{x:8,y:200}});await expect(page.locator('#rc-raiz')).toBeVisible();await expect(page.locator('.rc-table-wrap')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});


test('Reposición muestra fecha de origen solo en el detalle, también para pedidos históricos',async({browser})=>{
 const s=await setup(browser);
 s.db.pedidos[0].notas='🔁 REPOSICIÓN — Pendiente del pedido p5: 4 Tybo';
 s.db.pedidos.find(p=>p.id==='p5').fecha='2026-10-20';
 const p=await s.open('Oscar');
 await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 await expect(p.locator('#pedidosList .repo-aviso')).toHaveCount(0);
 expect(await p.evaluate(()=>pedidoBloqueHtml(state.pedidos.find(p=>p.id==='p1')).includes('repo-aviso'))).toBe(false);
 await p.evaluate(()=>openPedidoDetail('p1'));
 await expect(p.locator('#detailBody .repo-aviso')).toContainText('20/10/2026');
 await expect(p.locator('#detailBody .repo-aviso')).not.toContainText('p5');
 await p.evaluate(()=>{state.pedidos=state.pedidos.filter(p=>p.id!=='p5');openPedidoDetail('p1');});
 await expect(p.locator('#detailBody .repo-aviso')).toContainText('20/10/2026');
 expect(s.errors).toEqual([]);await s.close();
});

test('Permisos efectivos · Mateo mantiene su tablero y solo ve el remito en Listos',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');
 const mateo=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});
 await mateo.evaluate(async()=>{
   const rpc=sb.rpc;
   sb.rpc=(nombre,args)=>nombre==='marcial_mi_puesto'?Promise.resolve({data:{
    _permisos_v4:true,_panel_v2:true,'reparto.armado':true,'reparto.listo':true,'reparto.mi_ruta':true,
    'reparto.control_ver':true,'pedido.remito':false,'pedido.desmarcar_remito':false
   }}):rpc(nombre,args);
   await PuestosMarcial.actualizar();
 });
 s.db.pedidos.find(p=>p.id==='p1').remito_hecho=true;
 await s.emit('pedidos');
 await expect(mateo.locator('[data-rv=mi-ruta]')).toBeVisible();
 await expect(mateo.locator('.rv-remito-done,[data-rv=marcar-remito]')).toHaveCount(0);
 await mateo.locator('.rv-preparando [data-rv=mover]').click();
 await expect(mateo.locator('.rv-listo .rv-remito-done')).toHaveText('✓ Remito hecho');
 await expect(mateo.locator('[data-rv=marcar-remito]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});
test('remito anticipado solo para Oscar y Joaquin; Mateo lo ve al pasar a Listos',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');
 const oscar=await s.open('Oscar'),joaquin=await s.open('Joaquin'),mateo=await s.open('Mateo'),thiago=await s.open('Thiago');
 for(const p of [mateo,thiago])await expect(p.locator('[data-rv="marcar-remito"]')).toHaveCount(0);
 const posicion=await oscar.locator('.rv-card[data-id="p1"]').evaluate(card=>{
  const editar=card.querySelector('[data-rv="editar"]').getBoundingClientRect(),remito=card.querySelector('[data-rv="marcar-remito"]').getBoundingClientRect();
  return {centrado:Math.abs(editar.x+editar.width/2-remito.x-remito.width/2)<1,debajo:remito.top>=editar.bottom};
 });expect(posicion).toEqual({centrado:true,debajo:true});
 await oscar.locator('[data-rv="marcar-remito"]').click();
 await expect(oscar.locator('[data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','true');
 await expect(oscar.locator('#prep-raiz')).toHaveCount(0);
 await s.emit('pedidos');
 await expect(joaquin.locator('[data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','true');
 await expect(mateo.locator('.rv-remito-done')).toHaveCount(0);
 await joaquin.locator('[data-rv="marcar-remito"]').click();
 await expect(joaquin.locator('[data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','false');
 await joaquin.locator('[data-rv="marcar-remito"]').click();
 await expect(joaquin.locator('[data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','true');
 await mateo.locator('.rv-preparando [data-rv="mover"]').click();
 await expect(mateo.locator('.rv-listo .rv-remito-done')).toHaveText('✓ Remito hecho');
 await expect(oscar.locator('.rv-listo [data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','true');
 await oscar.locator('.rv-listo [data-rv="marcar-remito"]').click();
 await expect(oscar.locator('.rv-listo [data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','false');
 await s.emit('pedidos');
 await expect(joaquin.locator('.rv-listo [data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','false');
 await joaquin.locator('.rv-listo [data-rv="marcar-remito"]').click();
 await expect(joaquin.locator('.rv-listo [data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','true');
 await expect(joaquin.locator('.rv-listo .rv-card')).toHaveCSS('background-color','rgb(238, 248, 242)');
 await expect(joaquin.locator('.rv-listo .rv-card')).toHaveClass(/rv-remito-confirmado/);
 await expect(joaquin.locator('#rc-raiz')).toHaveCount(0);
 await s.emit('pedidos');
 await expect(mateo.locator('.rv-listo .rv-remito-done')).toHaveText('✓ Remito hecho');
 for(const p of [mateo,thiago])await expect(p.locator('[data-rv="marcar-remito"]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('Reparto ordena los remitos por hora de marcado en cada turno y columna',async({browser})=>{
 const s=await setup(browser,{horaServidor:'2026-11-16T16:00:00Z'});
 s.db.pedidos=[1,2,3,4,5,6].map(i=>pedido('p'+i,'Cliente '+i,{turno:i===6?'manana':'tarde',
  remito_hecho:[2,3,5,6].includes(i),remito_hecho_en:({2:'2026-11-16T12:00:00.000120+00:00',3:'2026-11-16T12:00:00.000110+00:00',5:'2026-11-16T11:00:00+00:00',6:'2026-11-16T09:00:00+00:00'})[i]}));
 s.db.prep_cola=s.db.pedidos.map((p,i)=>({pedido_id:p.id,etapa:[3,4].includes(i)?'listo':'preparando',version:1,enviado_en:'2026-11-15T10:00:00Z'}));
 const page=await s.open('Oscar');
 const ids=stage=>page.locator('.rv-'+stage+' [data-turno="tarde"] .rv-card').evaluateAll(cards=>cards.map(c=>c.dataset.id));
 await expect.poll(()=>ids('preparando')).toEqual(['p3','p2','p1']);
 await expect.poll(()=>ids('listo')).toEqual(['p5','p4']);
 await page.locator('.rv-card[data-id="p3"] [data-rv="mover"]').click();
 await expect.poll(()=>ids('listo')).toEqual(['p5','p3','p4']);
 await page.locator('.rv-card[data-id="p5"] [data-rv="marcar-remito"]').click();
 await expect.poll(()=>ids('listo')).toEqual(['p3','p4','p5']);
 await page.locator('.rv-card[data-id="p5"] [data-rv="marcar-remito"]').click();
 await expect.poll(()=>ids('listo')).toEqual(['p3','p5','p4']);
 const otra=await s.open('Joaquin',{width:390,height:844});
 await expect(otra.locator('.rv-listo [data-turno="tarde"] .rv-card').first()).toHaveAttribute('data-id','p3');
 await s.close();
});

test('Listos muestra remito hecho y preparación distingue productos completos en vivo',async({browser})=>{
 const s=await setup(browser);enCola(s,'preparando');
 const page=await s.open('Oscar');
 await expect(page.locator('.rv-product-done')).toHaveCount(0);
 s.db.prep_items=[{item_id:1,separado:true,peso:5.45,foto:'peso.jpg'}];await s.emit('prep_items');
 await expect(page.locator('.rv-product-done')).toHaveCount(1);
 s.db.prep_cola[0].etapa='listo';s.db.pedidos[0].remito_hecho=true;await s.emit('pedidos');
 await expect(page.locator('.rv-listo [data-rv="marcar-remito"][aria-pressed="true"]')).toHaveText('Remito hecho');
 s.db.pedidos[0].remito_hecho=false;await s.emit('pedidos');await expect(page.locator('[data-rv="marcar-remito"]')).toHaveAttribute('aria-pressed','false');
 expect(s.errors).toEqual([]);await s.close();
});

test('editar desde Por preparar usa el formulario existente y no está disponible para Mateo',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const page=await s.open('Oscar'),mateo=await s.open('Mateo');
 await expect(mateo.locator('[data-rv="editar"]')).toHaveCount(0);
 await page.locator('[data-rv="editar"]').click();await expect(page.locator('#pedidoModal')).toHaveClass(/open/);
 await expect(page.locator('#p_cliente')).toHaveValue('Almacén del Centro');await expect(page.locator('#p_editId')).toHaveValue('p1');
 expect(s.errors).toEqual([]);await s.close();
});

test('faltante expresa lo que falta, no lo enviado, y conserva decimales',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.pedidos[0].pedido_items[0].cantidad=10;
 const page=await s.open('Mateo');await page.locator('.rv-card h3').click();await abrirProducto(page);
 await page.locator('[data-ap="falta"]').click();await page.getByRole('textbox',{name:'Cantidad faltante de Mozzarella'}).fill('3,5');
 await page.locator('[data-ap="guardar"]').click();await expect.poll(()=>s.db.prep_items[0]?.enviado).toBe(6.5);
 await abrirProducto(page);await expect(page.locator('[data-ap="faltante"]')).toHaveValue('3,5');
 expect(s.errors).toEqual([]);await s.close();
});


test('edición de reparto muestra solo productos y volver a Pedidos restaura los campos',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const p=await s.open('Oscar');
 const b=p.locator('[data-rv="editar"]');
 const sizes=await b.evaluate(el=>({button:el.getBoundingClientRect().width,parent:el.parentElement.clientWidth,padding:parseFloat(getComputedStyle(el.parentElement).paddingLeft)+parseFloat(getComputedStyle(el.parentElement).paddingRight)}));expect(Math.abs(sizes.button-(sizes.parent-sizes.padding))).toBeLessThan(2);
 await b.click();await expect(p.locator('#p_cliente')).toBeHidden();await expect(p.locator('#p_extrasBtn')).toBeHidden();await expect(p.locator('#p_retiro')).toBeHidden();await expect(p.locator('#pedItemRows')).toBeVisible();
 await p.evaluate(()=>{const rpc=sb.rpc;sb.rpc=(name,args)=>{if(name==='pedido_guardar_turno'&&args.p_editar){window.edicionEnviada=args;return Promise.resolve({data:{ok:true}});}return rpc(name,args);};document.getElementById('p_cliente').value='Alterado';document.getElementById('p_fecha').value='2030-01-01';submitEditPedido();});
 await expect.poll(()=>p.evaluate(()=>window.edicionEnviada?.p.cliente)).toBe('Almacén del Centro');expect(await p.evaluate(()=>window.edicionEnviada.p.fecha_entrega)).toBe('2026-11-16');
 await p.evaluate(pedido=>{closeModal('pedidoModal');state.pedidos=[mapPedido_(pedido)];openPedidoEdit(pedido.id);},s.db.pedidos[0]);
 await expect(p.locator('#p_cliente')).toBeVisible();await expect(p.locator('#p_extrasBtn')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});

test('foto de sustituto se guarda sin ejecutar el lector y el faltante no muestra acciones repetidas',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,falta:true,enviado:0,sustituto:'Aceite',sustituto_cantidad:1,sustituto_medida:'caja',sustituye:2}];
 const p=await s.open('Mateo');await p.evaluate(()=>{Balanza.leer=()=>{window.lectorInvocado=true;return new Promise(()=>{});};});
 await p.locator('.rv-card h3').click();await abrirProducto(p);
 await expect(p.getByRole('button',{name:'Sin faltante',exact:true})).toHaveCount(0);await expect(p.locator('.ap-shortage-form')).not.toContainText('Pedido:');

 const picker=p.waitForEvent('filechooser');await p.locator('[data-ap="foto-sub"]').click();await (await picker).setFiles({name:'foto.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zl1sAAAAASUVORK5CYII=','base64')});
 await expect.poll(()=>s.db.prep_items[0].sustituto_foto).toBeTruthy();await expect(p.locator('[data-ap="guardar"]')).toBeEnabled();
 expect(await p.evaluate(()=>!!window.lectorInvocado)).toBe(false);expect(s.db.prep_items[0].sustituto_peso_revision).toBe(null);
 await expect(p.locator('[data-ap="leer-foto"]')).toHaveCount(0);await p.screenshot({path:'test-results/faltante-v106.png',animations:'disabled'});expect(s.errors).toEqual([]);await s.close();
});


test('procesamiento de foto detenido libera Guardando y permite reintentar',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_productos=[{nombre:'Mozzarella',se_pesa:true}];const p=await s.open('Mateo');
 await p.locator('.rv-card h3').click();await abrirProducto(p);
 await p.evaluate(()=>{Preparacion.fotoConTexto=()=>{window.fotoProcesando=true;return new Promise(()=>{});};});
 await subirFotoPrueba(p);await expect.poll(()=>p.evaluate(()=>!!window.fotoProcesando)).toBe(true);await p.clock.fastForward(46000);
 await expect(p.locator('.ap-inline-error')).toContainText('demoró demasiado');await expect(p.locator('[data-ap="guardar"]')).toBeEnabled();expect(s.uploads).toHaveLength(0);
 expect(s.errors).toEqual([]);await s.close();
});


test('selector de entrega filtra Pedidos y respeta el acceso de cada perfil',async({browser})=>{
 const s=await setup(browser);
 for(const who of ['Oscar','Joaquin','Thiago','Mateo','Juan Marcos']){
  const p=await s.open(who,who==='Thiago'?{width:390,height:844}:undefined);await irAPedidos(p,s);const grupo=p.locator('#entregaSwitch');
  if(who==='Mateo'||who==='Juan Marcos'){
   await expect(grupo).toBeHidden();await expect(p.locator('[data-envio-pedido]')).toHaveCount(0);
   await expect(p.locator('.rv-quitar')).toHaveCount(0);continue;
  }
  await expect(grupo).toBeVisible();await expect(p.locator('#retiroToggle')).toBeHidden();
  await grupo.locator('[data-tipo="retiro"]').click();await expect(p.locator('[data-envio-pedido]')).toHaveCount(0);
  await grupo.locator('[data-tipo="reparto"]').click();await expect(p.locator('[data-envio-pedido="p1"]').first()).toBeVisible();
  await grupo.locator('[data-tipo="todos"]').click();await expect(p.locator('#pedidosList')).toContainText('Retiro');
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  const buscar=p.locator('.pedido-search input:visible').first();
  await buscar.fill('La Esquina');await expect(p.locator('[data-envio-pedido="p1"]')).toHaveCount(0);
  await expect(p.locator('[data-envio-pedido="p2"]').first()).toBeVisible();
  await expect(p.locator('[data-envio-pedido="p3"],[data-envio-pedido="p4"],[data-envio-pedido="p5"]')).toHaveCount(0);
 }
 expect(s.moves).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('iPad muestra directamente foto en productos y sustitutos con botón alineado',async({browser})=>{
 const s=await setup(browser);enCola(s);const p=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});await p.locator('.rv-card h3').click();await abrirProducto(p);
 await expect(p.locator('[data-ap="foto"]')).toBeVisible();await expect(p.locator('.ap-photo')).not.toContainText('opcional');await expect(p.locator('[data-ap="medir"]')).toHaveCount(0);
 const photo=await p.locator('[data-ap="foto"]').boundingBox(),sub=await p.locator('[data-ap="reemplazar"]').boundingBox();expect(Math.abs(photo.y-sub.y)).toBeLessThan(2);expect(Math.abs(photo.height-sub.height)).toBeLessThan(2);
 await p.screenshot({path:'test-results/foto-ipad-v107.png',animations:'disabled'});
 await p.locator('[data-ap="reemplazar"]').click();await p.locator('[data-product="Aceite"]').click();await expect(p.locator('[data-ap="foto-sub"]')).toBeVisible();expect(await p.evaluate(()=>document.querySelector('.ap-editor').scrollWidth<=document.querySelector('.ap-editor').clientWidth)).toBe(true);expect(s.errors).toEqual([]);await s.close();
});


test('Mateo guarda peso manual y luego agrega foto sin perderlo; Listos abre con un toque',async({browser})=>{
 const s=await setup(browser);enCola(s);const p=await s.open('Mateo',{width:820,height:1180},{hasTouch:true});await p.locator('.rv-card h3').click();await abrirProducto(p);
 await p.locator('[data-ap="peso"]').fill('3,25');await p.locator('[data-ap="guardar"]').click();await expect.poll(()=>s.db.prep_items[0]?.peso).toBe(3.25);
 await abrirProducto(p);await subirFotoPrueba(p);await expect(p.locator('.ap-photo-preview')).toBeVisible();expect(s.db.prep_items[0].peso).toBe(3.25);expect(s.db.prep_items[0].peso_revision).toBe('confirmado');
 await p.locator('[data-ap="guardar"]').click();await p.locator('#ap-finalizar').click();const office=await s.open('Oscar');await expect(office.locator('[data-rv="remito"]')).toHaveCount(0);await office.locator('.rv-listo .rv-card h3').click();await expect(office.locator('#rc-title')).toHaveText('Resumen para remito');expect(s.errors).toEqual([]);await s.close();
});


test('Enviar a preparar se recupera de una respuesta que nunca llega sin F5',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const p=await s.open('Oscar');await p.evaluate(()=>{window.sinRecarga=true;const rpc=sb.rpc;sb.rpc=(n,a)=>{if(n==='prep_mover'&&!window.movimientoColgado){window.movimientoColgado=true;return new Promise(()=>{});}return rpc(n,a);};});
 const button=p.locator('[data-rv="mover"][data-id="p1"]');await button.click();await expect(button).toHaveText('Guardando…');await p.clock.fastForward(21000);
 await expect(button).toBeEnabled();await button.click();await expect(p.locator('.rv-preparando [data-id="p1"].rv-card')).toBeVisible();expect(await p.evaluate(()=>window.sinRecarga)).toBe(true);expect(s.moves).toHaveLength(1);expect(s.errors).toEqual([]);await s.close();
});

test('guardar producto libera la pantalla si la escritura queda sin respuesta y conserva el borrador',async({browser})=>{
 const s=await setup(browser);enCola(s);const p=await s.open('Mateo');await p.locator('.rv-card h3').click();await abrirProducto(p);await p.locator('[data-ap="peso"]').fill('2,75');
 await p.evaluate(()=>{const from=sb.from;sb.from=t=>{const q=from(t),upsert=q.upsert;q.upsert=v=>{if(t==='prep_items'&&!window.guardadoColgado){window.guardadoColgado=true;return new Promise(()=>{});}return upsert(v);};return q;};});
 await p.locator('[data-ap="guardar"]').click();await expect(p.locator('[data-ap="guardar"]')).toBeDisabled();await p.clock.fastForward(21000);
 await expect(p.locator('[data-ap="guardar"]')).toBeEnabled();await expect(p.locator('[data-ap="peso"]')).toHaveValue('2,75');await p.locator('[data-ap="guardar"]').click();await expect.poll(()=>s.db.prep_items[0]?.peso).toBe(2.75);expect(s.errors).toEqual([]);await s.close();
});


test('movimiento confirmado con respuesta perdida se recupera sin duplicar ni aceptar respuesta tardía',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const p=await s.open('Oscar');await p.evaluate(()=>{const rpc=sb.rpc;sb.rpc=async(n,a)=>{const result=await rpc(n,a);if(n==='prep_mover'&&!window.respuestaPerdida){window.respuestaPerdida=true;return new Promise(resolve=>window.resolverTarde=()=>resolve(result));}return result;};});
 await p.locator('[data-rv="mover"][data-id="p1"]').click();await expect.poll(()=>p.evaluate(()=>!!window.resolverTarde)).toBe(true);await p.clock.fastForward(21000);
 await expect(p.locator('.rv-preparando .rv-card[data-id="p1"]')).toBeVisible();expect(s.moves).toHaveLength(1);
 await p.locator('.rv-preparando .rv-card[data-id="p1"]').press('ArrowRight');await expect(p.locator('.rv-listo .rv-card[data-id="p1"]')).toBeVisible();await p.evaluate(()=>window.resolverTarde());await p.waitForTimeout(200);await expect(p.locator('.rv-listo .rv-card[data-id="p1"]')).toBeVisible();expect(s.moves).toHaveLength(2);expect(s.errors).toEqual([]);await s.close();
});

test('una lectura iniciada antes de mover no devuelve la tarjeta a la columna vieja',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const p=await s.open('Oscar');await p.evaluate(()=>{const db=window.__db;window.__db=async q=>{const data=await db(q);if(q.table==='prep_cola'&&!window.lecturaVieja){window.lecturaVieja=true;return new Promise(resolve=>window.soltarLecturaVieja=()=>resolve(data));}return data;};RepartoVivo.refrescar();});
 await expect.poll(()=>p.evaluate(()=>!!window.soltarLecturaVieja)).toBe(true);await p.locator('[data-rv="mover"][data-id="p1"]').click();await expect(p.locator('.rv-preparando .rv-card[data-id="p1"]')).toBeVisible();
 await p.evaluate(()=>{new MutationObserver(()=>{if(document.querySelector('.rv-preparando .rv-card[data-id="p1"][data-etapa="por_preparar"]'))window.retroceso=true;}).observe(document.getElementById('rv-raiz'),{childList:true,subtree:true});window.soltarLecturaVieja();});
 await p.waitForTimeout(400);expect(await p.evaluate(()=>!!window.retroceso)).toBe(false);await expect(p.locator('.rv-preparando .rv-card[data-id="p1"]')).toBeVisible();expect(s.errors).toEqual([]);await s.close();
});

test('una sincronización colgada permite actualizar desde la app sin recargar',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');const p=await s.open('Oscar');await p.evaluate(()=>{const db=window.__db;window.__db=q=>{if(q.table==='pedidos'&&!window.lecturaColgada){window.lecturaColgada=true;return new Promise(()=>{});}return db(q);};RepartoVivo.refrescar();});
 await expect.poll(()=>p.evaluate(()=>!!window.lecturaColgada)).toBe(true);await p.clock.fastForward(21000);await expect(p.locator('.rv-error')).toBeVisible();await p.locator('.rv-error [data-rv="refresh"]').click();await expect(p.locator('.rv-error')).toHaveCount(0);await expect(p.locator('[data-rv="mover"][data-id="p1"]')).toBeEnabled();expect(s.errors).toEqual([]);await s.close();
});

test('carga sin respuesta libera la ventana y permite reintentar sin duplicar reposiciones',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,falta:true,enviado:1}];const p=await s.open('Mateo');await p.locator('[data-rv="camioneta"]').click();await expect(p.locator('[data-rc="cargar"]')).toBeEnabled();
 await p.evaluate(()=>{const rpc=sb.rpc;sb.rpc=(n,a)=>{if(n==='prep_cargar'&&!window.cargaColgada){window.cargaColgada=true;return new Promise(()=>{});}return rpc(n,a);};});await p.locator('[data-rc="cargar"]').click();await expect.poll(()=>p.evaluate(()=>!!window.cargaColgada)).toBe(true);await p.clock.fastForward(21000);
 await expect(p.locator('[data-rc="cargar"]')).toBeEnabled();await p.locator('[data-rc="cargar"]').click();await expect(p.locator('.rc-loaded')).toBeVisible();expect(s.db.pedidos.filter(x=>x.id==='repo_p1')).toHaveLength(1);expect(s.errors).toEqual([]);await s.close();
});


test('volver a la ventana libera un gesto interrumpido y muestra actualizaciones del armado',async({browser})=>{
 const s=await setup(browser);enCola(s);const p=await s.open('Mateo');await p.locator('.rv-card h3').click();await expect(p.locator('.ap-item-status')).toHaveText('Por preparar');
 await p.locator('.ap-item-head').dispatchEvent('pointerdown',{pointerId:8,pointerType:'touch',isPrimary:true});s.db.prep_items=[{item_id:1,separado:true}];await s.emit('prep_items');await p.waitForTimeout(250);
 await p.evaluate(()=>window.dispatchEvent(new Event('blur')));await expect(p.locator('.ap-item-status')).toHaveText('Preparado');expect(s.errors).toEqual([]);await s.close();
});

test('límite de red aborta la solicitud disponible y no la reenvía',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');await p.evaluate(()=>{window.intentosRed=0;const q={abortSignal(signal){signal.addEventListener('abort',()=>window.solicitudAbortada=true);return this;},then(){window.intentosRed++;return new Promise(()=>{});}};RepartoRed.pedir(q).catch(e=>window.errorRed=e.code);});await p.clock.fastForward(21000);
 expect(await p.evaluate(()=>({intentos:window.intentosRed,abortada:window.solicitudAbortada,codigo:window.errorRed}))).toEqual({intentos:1,abortada:true,codigo:'REPARTO_TIMEOUT'});expect(s.errors).toEqual([]);await s.close();
});

test('varias fotos por caja persisten, llegan a oficina y se quitan individualmente',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,foto:'anterior.jpg',peso:3.25,separado:false}];
 const p=await s.open('Mateo',{width:834,height:1112}),office=await s.open('Oscar');
 await p.locator('.rv-card[data-id="p1"] h3').click();await abrirProducto(p);
 await subirFotoPrueba(p);await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(2);
 await subirFotoPrueba(p);await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(3);
 expect(s.db.prep_items[0].foto).toBe('anterior.jpg');expect(s.db.prep_items[0].fotos_extra).toHaveLength(2);expect(s.db.prep_items[0].peso).toBe(3.25);
 expect(await p.evaluate(()=>document.querySelector('.ap-editor').scrollWidth<=document.querySelector('.ap-editor').clientWidth)).toBe(true);
 await p.screenshot({path:'test-results/varias-fotos-ipad.png',animations:'disabled'});
 await p.locator('[data-ap="ver-foto"]').nth(2).click();await expect(p.locator('.ap-viewer')).toBeVisible();await p.locator('.ap-viewer [aria-label="Cerrar foto"]').click();
 await p.locator('[data-ap="guardar"]').click();await p.locator('#ap-cerrar').click();await p.locator('.rv-card[data-id="p1"] h3').click();await abrirProducto(p);await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(3);
 await office.evaluate(()=>RepartoControl.remito('p1'));await office.locator('[data-rc="expandir"]').click();await expect(office.locator('.rc-photo')).toHaveCount(3);
 await office.locator('.rc-photo').nth(2).click();await office.locator('.rc-viewer [aria-label="Cerrar foto"]').click();await expect(office.locator('.rc-panel')).toBeVisible();
 await p.locator('[data-ap="quitar-foto"]').first().click();await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(2);expect(s.db.prep_items[0].foto).not.toBe('anterior.jpg');
 await expect(office.locator('.rc-photo')).toHaveCount(2);expect(s.errors).toEqual([]);await s.close();
});

test('varias fotos del sustituto conservan originales y una falla permite reintentar',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,foto:'original.jpg',falta:true,enviado:1,sustituto:'Pan',sustituto_cantidad:1,sustituye:1,sustituto_medida:'caja',sustituto_foto:'sub.jpg'}];
 const p=await s.open('Mateo');await p.locator('.rv-card[data-id="p1"] h3').click();await abrirProducto(p);
 const upload=async()=>{const picker=p.waitForEvent('filechooser');await p.locator('[data-ap="foto-sub"]').click();await (await picker).setFiles(fotoPrueba);};
 s.failPhoto(true);await upload();await expect(p.locator('.ap-inline-error')).toContainText('No se pudo guardar');await expect(p.locator('[data-ap="foto-sub"]')).toBeEnabled();expect(s.db.prep_items[0].sustituto_foto).toBe('sub.jpg');
 s.failPhoto(false);await upload();await expect(p.locator('[data-ap="ver-foto-sub"]')).toHaveCount(2);expect(s.db.prep_items[0].foto).toBe('original.jpg');
 await p.locator('[data-ap="quitar-foto-sub"]').nth(1).click();await expect(p.locator('[data-ap="ver-foto-sub"]')).toHaveCount(1);expect(s.db.prep_items[0].sustituto_foto).toBe('sub.jpg');expect(s.errors).toEqual([]);await s.close();
});

test('preparación a revisar conserva fotos y peso con señal roja y explica solo en el visor',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');
 s.db.prep_items=[{item_id:1,separado:true,peso:3.25,foto:'a.jpg',fotos_extra:['b.jpg'],revisar_edicion:true}];
 s.db.prep_retirados=[{pedido_id:'p1',item_id:229,producto:'Producto retirado',preparacion:{peso:1.2,foto:'retirada.jpg'}}];
 const p=await s.open('Oscar');await p.locator('.rv-listo .rv-card h3').click();await p.locator('[data-rc="expandir"]').click();
 await expect(p.locator('.rc-edit-warning')).toHaveCount(1);
 await expect(p.locator('.rc-edit-warning')).toContainText('3,25 kg');
 await expect(p.locator('.rf-edit-warning')).toHaveCount(0);
 await expect(p.locator('.rf-retirados')).toContainText('Producto retirado');
 await expect(p.locator('.rc-table-wrap')).not.toContainText('Producto retirado');
 await p.locator('[data-rf-item="229"]').click();
 await expect(p.locator('.rf-edit-warning')).toContainText('se retiró');
 await p.keyboard.press('Escape');
 await p.locator('[data-path="a.jpg"]').click();
 await expect(p.locator('.rf-edit-warning')).toContainText('El pedido fue editado');
 await p.keyboard.press('ArrowRight');await expect(p.locator('.rf-count')).toHaveText('2/2');
 await p.keyboard.press('Escape');await p.locator('[data-rc="editar"]').click();await abrirProducto(p);
 await expect(p.locator('#ap-item-1')).toHaveClass(/ap-edit-warning/);
 await expect(p.locator('#ap-content .rf-retirados')).toContainText('1,2 kg');
 await expect(p.locator('[data-ap="peso"]')).toHaveValue('3,25');
 await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(2);
 await p.locator('[data-ap="ver-foto"]').first().click();
 await expect(p.locator('.rf-edit-warning')).toBeVisible();
 await p.screenshot({path:'test-results/preparacion-revisar-preview.png',animations:'disabled'});
 expect(s.writes).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('visor PC navega solo las fotos del producto y vuelve al remito al cerrar',async({browser})=>{
 const s=await setup(browser);enCola(s,'listo');s.db.prep_items=[{item_id:1,separado:true,falta:true,enviado:1,foto:'a.jpg',fotos_extra:['b.jpg','c.jpg'],sustituto:'Pan',sustituto_cantidad:1,sustituye:1,sustituto_medida:'caja',sustituto_foto:'s1.jpg',sustituto_fotos_extra:['s2.jpg']}];
 const p=await s.open('Oscar');await p.locator('.rv-listo .rv-card h3').click();await p.locator('[data-rc="expandir"]').click();
 await p.locator('[data-path="b.jpg"]').click();const v=p.locator('.rc-viewer');await expect(v.locator('.rf-count')).toHaveText('2/3');
 await v.getByRole('button',{name:'Foto siguiente'}).click();await expect(v.locator('.rf-count')).toHaveText('3/3');await p.keyboard.press('ArrowRight');await expect(v.locator('.rf-count')).toHaveText('1/3');
 await p.keyboard.press('ArrowLeft');await expect(v.locator('.rf-count')).toHaveText('3/3');await v.getByRole('button',{name:'Foto anterior'}).click();await expect(v.locator('.rf-count')).toHaveText('2/3');
 await v.locator('img').click();await expect(v).toBeVisible();await p.keyboard.press('Escape');await expect(v).toHaveCount(0);await expect(p.locator('.rc-table-wrap')).toBeVisible();await expect(p.locator('[data-path="b.jpg"]')).toBeFocused();
 await p.locator('[data-path="s1.jpg"]').click();await expect(v.locator('.rf-count')).toHaveText('1/2');await expect(v).toHaveAttribute('aria-label','Pan');await p.keyboard.press('ArrowRight');await expect(v.locator('.rf-count')).toHaveText('2/2');
 await v.click({position:{x:8,y:200}});await expect(v).toHaveCount(0);await expect(p.locator('.rc-table-wrap')).toBeVisible();expect(s.writes).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('visor iPad desliza fotos sin cerrar, ignora gesto vertical y conserva preparación',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,foto:'a.jpg',fotos_extra:['b.jpg','c.jpg']}];
 const p=await s.open('Mateo',{width:834,height:1112},{hasTouch:true});await p.locator('.rv-card h3').click();await abrirProducto(p);await p.locator('[data-path="a.jpg"][data-ap="ver-foto"]').click();const v=p.locator('.ap-viewer');
 await touch(p,[{x:650,y:450},{x:500,y:455},{x:300,y:460}]);await expect(v.locator('.rf-count')).toHaveText('2/3');
 await touch(p,[{x:300,y:450},{x:450,y:455},{x:650,y:460}]);await expect(v.locator('.rf-count')).toHaveText('1/3');
 await touch(p,[{x:400,y:350},{x:405,y:450},{x:410,y:550}]);await expect(v.locator('.rf-count')).toHaveText('1/3');await expect(v).toBeVisible();
 await p.screenshot({path:'test-results/visor-fotos-ipad.png',animations:'disabled'});
 await v.getByRole('button',{name:'Cerrar foto'}).click();await expect(v).toHaveCount(0);await expect(p.locator('.ap-editor')).toBeVisible();expect(s.writes).toHaveLength(0);expect(s.errors).toEqual([]);await s.close();
});

test('visor de una sola foto oculta navegación y respeta movimiento reducido',async({browser})=>{
 const s=await setup(browser);enCola(s);s.db.prep_items=[{item_id:1,foto:'a.jpg'}];const p=await s.open('Mateo');await p.emulateMedia({reducedMotion:'reduce'});
 await p.locator('.rv-card h3').click();await abrirProducto(p);await p.locator('[data-ap="ver-foto"]').click();const v=p.locator('.ap-viewer');await expect(v.locator('.rf-next')).toBeHidden();await expect(v.locator('.rf-prev')).toBeHidden();await expect(v.locator('.rf-count')).toBeHidden();await p.keyboard.press('ArrowRight');await expect(v).toBeVisible();await p.keyboard.press('Escape');
 s.db.prep_items[0].fotos_extra=['b.jpg'];await s.emit('prep_items');await expect(p.locator('[data-ap="ver-foto"]')).toHaveCount(2);await p.locator('[data-ap="ver-foto"]').first().click();await p.keyboard.press('ArrowRight');await expect(v.locator('.rf-count')).toHaveText('2/2');expect(await v.locator('img').evaluate(i=>i.getAnimations().length)).toBe(0);expect(s.errors).toEqual([]);await s.close();
});

test('Administración permite renombrar un producto y reintentar conservando lo escrito',async({browser})=>{
 const s=await setup(browser);
 try{
  s.db.productos.forEach((p,i)=>p.id='prod-'+i);
  for(const [who,width,nombre] of [['Oscar',1360,'Queso mozzarella'],['Joaquin',390,'Mozzarella clásica']]){
   const p=await s.open(who,{width,height:844});
   await p.getByRole('button',{name:'Administración',exact:true}).click();
   await p.locator('#g-buscar').fill(s.db.productos.find(x=>x.id==='prod-0').nombre);
   await p.locator('#gestion-productos [data-g="editar-producto"][data-id="prod-0"]').first().click();
   const campo=p.locator('#gestion-modal [name="nombre"]');
   await expect(campo).toBeEditable();await campo.fill(nombre);
   s.failItem(true);await p.locator('#gestion-modal [type="submit"]').click();
   await expect(p.locator('#gestion-modal .g-error')).toContainText('Sin conexión');
   await expect(campo).toHaveValue(nombre);
   s.failItem(false);await p.locator('#gestion-modal [type="submit"]').click();
   await expect(p.locator('#gestion-modal')).toHaveCount(0);
   await expect(p.locator('#gestion-productos .av-producto[data-id="prod-0"]')).toHaveText(nombre);
   expect(s.db.productos.filter(x=>x.id==='prod-0')).toHaveLength(1);
   expect(await p.evaluate(n=>prodInfo(n).n,nombre)).toBe(nombre);
   await p.locator('#gestion-productos [data-g="editar-producto"][data-id="prod-0"]').first().click();
   await expect(campo).toHaveValue(nombre);
   await p.locator('#gestion-modal [data-close]').first().click();
  }
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Cámaras se ven dentro de la app, cambian y ocultan imágenes sin señal',async({browser})=>{
 const s=await setup(browser);
 try{
  const p=await s.open('Oscar',{width:1360,height:768});await irAPedidos(p,s);
  const jpeg=await p.screenshot({type:'jpeg'});
  let modo='rtsp',senal=true,fotos=0,movimientos=0,pasos=[];
  await p.route('**/api/camaras**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==='/api/camaras')return r.fulfill({json:{camaras:[{id:'entrada',nombre:'Entrada',movimiento:true},{id:'deposito',nombre:'Depósito',movimiento:false}]}});
   if(path.includes('/mover/')){pasos.push(path.split('/').pop());expect(r.request().method()).toBe('POST');return r.fulfill({json:{ok:true}});}
   if(path.endsWith('/abrir')){movimientos++;expect(r.request().method()).toBe('POST');return r.fulfill({json:{posicion:'guardada'}});}
   if(path.endsWith('/estado'))return r.fulfill({json:{modo,estado:senal?'en_vivo':'sin_senal'}});
   fotos++;return r.fulfill({contentType:'image/jpeg',body:jpeg});
  });
  const boton=p.getByRole('button',{name:'Ver cámaras',exact:true});
  await expect(p.locator('#tab-pedidos [data-camara-entrada]')).toHaveCount(0);
  await expect(p.locator('#notas-bell + [data-camara-entrada] button')).toBeVisible();
  await boton.click();
  const d=p.locator('#camara-configuracion'),imagen=d.locator('img'),estado=d.locator('[data-camara-estado]');
  await expect(estado).toHaveText('En vivo');await expect(imagen).toBeVisible();
  expect(movimientos).toBe(1);
  await d.getByRole('button',{name:'Mover hacia derecha',exact:true}).click();
  await expect.poll(()=>pasos).toEqual(['derecha']);
  const visible=await imagen.getAttribute('src');
  await p.evaluate(()=>{
   const original=Image.prototype.decode;
   window.__holdFrame=true;
   Image.prototype.decode=function(){return original.call(this).then(()=>window.__holdFrame?new Promise(resolve=>window.__releaseFrame=resolve):undefined);};
  });
  await expect.poll(()=>p.evaluate(()=>!!window.__releaseFrame)).toBe(true);
  await expect(imagen).toBeVisible();await expect(imagen).toHaveAttribute('src',visible);
  await p.evaluate(()=>{window.__holdFrame=false;window.__releaseFrame();});
  await expect(imagen).not.toHaveAttribute('src',visible);
  const grande=await d.boundingBox();expect(grande.width).toBeGreaterThan(950);expect(grande.height).toBeGreaterThan(680);
  await d.getByLabel('Elegir cámara').selectOption('deposito');
  await expect(d.getByRole('group',{name:'Mover cámara'})).toBeHidden();
  await expect(estado).toHaveText('En vivo');
  expect(await p.evaluate(()=>localStorage.getItem('marcial.camara.seleccionada'))).toBe('deposito');
  senal=false;await expect(estado).toContainText('sin señal');await expect(imagen).toBeHidden();
  senal=true;await expect(imagen).toBeVisible();expect(movimientos).toBe(2);
  modo='ensayo';await expect(estado).toContainText('modo de prueba');await expect(imagen).toBeHidden();
  await d.getByText('Configurar conexión',{exact:true}).click();
  const campo=d.getByLabel('Dirección de la PC de cámaras');
  for(const direccion of ['http://192.168.1.12:19426/','https://marcial:clave@camara.test/','https://camara.test/?clave=abc']){
   await campo.fill(direccion);await d.getByRole('button',{name:'Conectar',exact:true}).click();
   await expect(estado).not.toHaveText('En vivo');
  }
  modo='rtsp';await campo.fill('https://camara.test:19426/');
  await d.getByRole('button',{name:'Conectar',exact:true}).click();await expect(estado).toHaveText('En vivo');
  expect(await p.evaluate(()=>localStorage.getItem('marcial.camara.entrada.visor'))).toBe('https://camara.test:19426/');
  await p.setViewportSize({width:390,height:844});
  const rect=await d.boundingBox();expect(rect.x).toBeGreaterThanOrEqual(0);expect(rect.x+rect.width).toBeLessThanOrEqual(390);
  await p.keyboard.press('Escape');await expect(d).not.toBeVisible();await expect(imagen).not.toHaveAttribute('src');await expect(boton).toBeFocused();
  const cerradas=fotos;await p.waitForTimeout(550);expect(fotos).toBe(cerradas);
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await p.evaluate(()=>goTab('reparto'));await expect(boton).toBeVisible();
  expect(p.context().pages()).toHaveLength(1);expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Cámaras en iPad usan HTTPS y recuperan la conexión sin repetir movimientos',async({browser})=>{
 const s=await setup(browser);
 try{
  const p=await s.open('Oscar',{width:1024,height:768},{hasTouch:true,userAgent:'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1'});
  const jpeg=await p.screenshot({type:'jpeg'});let catalogos=0,movimientos=0,pasos=0;
  await p.route('https://marcial-camaras.local:19427/api/camaras**',r=>{
   const path=new URL(r.request().url()).pathname;
   if(path==='/api/camaras')return ++catalogos===1?r.fulfill({status:503}):r.fulfill({json:{camaras:[{id:'frente',nombre:'Frente',movimiento:true}]}});
   if(path.includes('/mover/')){pasos++;return r.fulfill({json:{ok:true}});}
   if(path.endsWith('/abrir')){movimientos++;return r.fulfill({json:{posicion:'guardada'}});}
   if(path.endsWith('/estado'))return r.fulfill({json:{modo:'rtsp',estado:'en_vivo'}});
   return r.fulfill({contentType:'image/jpeg',body:jpeg});
  });
  await p.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  const d=p.locator('#camara-configuracion');
  await expect(d.getByLabel('Dirección de la PC de cámaras')).toHaveValue('https://marcial-camaras.local:19427/');
  await expect(d.locator('[data-camara-estado]')).toContainText('Reintentando');
  await p.clock.runFor(5200);
  await expect(d.locator('img')).toBeVisible();expect(movimientos).toBe(0);
  await d.getByRole('button',{name:'Mover hacia abajo'}).tap();
  await expect.poll(()=>pasos).toBe(1);
  for(const size of [{width:1024,height:768},{width:768,height:1024}]){
   await p.setViewportSize(size);const box=await d.boundingBox();
   expect(box.width).toBeGreaterThan(size.width*.9);expect(box.height).toBeLessThanOrEqual(size.height);
   expect(await d.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
   const video=await d.locator('.camara-video').boundingBox();
   expect(video.height).toBeGreaterThan(380);expect(video.width/video.height).toBeCloseTo(16/9,2);
  }
  await d.getByRole('button',{name:'Cerrar cámaras'}).click();
  await p.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  await expect(d.locator('img')).toBeVisible();expect(movimientos).toBe(1);
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Cámaras recuerdan la conexión al reabrir y permiten olvidarla sin enviar claves a otro servidor',async({browser})=>{
 const p=await browser.newPage({serviceWorkers:'block'});
 const key='marcial.camara.conexion', auth='Basic '+Buffer.from('marcial:clave-prueba-ipad').toString('base64');
 let jpeg,envios=[];
 try{
  await p.route('**/prueba-recordar',r=>r.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8"><link rel="stylesheet" href="/camara-entrada.css"><span data-camara-entrada></span><script src="/camara-entrada.js"></script>'}));
  await p.route('**/api/camaras**',r=>{
   const url=new URL(r.request().url()),authorization=r.request().headers().authorization;
   envios.push({origin:url.origin,authorization});
   if(url.origin!=='https://camara.test'||authorization!==auth)return r.fulfill({status:401});
   if(url.pathname==='/api/camaras')return r.fulfill({json:{camaras:[{id:'frente',nombre:'Frente'}]}});
   if(url.pathname.endsWith('/abrir'))return r.fulfill({json:{posicion:'sin_cambios'}});
   if(url.pathname.endsWith('/estado'))return r.fulfill({json:{modo:'rtsp',estado:'en_vivo'}});
   return r.fulfill({contentType:'image/jpeg',body:jpeg});
  });
  await p.goto('http://127.0.0.1:4173/prueba-recordar');jpeg=await p.screenshot({type:'jpeg'});
  const d=p.locator('#camara-configuracion');
  await p.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  await expect(d.locator('details')).toHaveAttribute('open','');
  await d.getByLabel('Dirección de la PC de cámaras').fill('https://camara.test/');
  await d.getByLabel('Clave de conexión',{exact:true}).fill('incorrecta');
  await d.getByRole('button',{name:'Conectar',exact:true}).click();
  await expect(d.locator('[data-camara-estado]')).toContainText('Ingresá la clave');
  expect(await p.evaluate(k=>localStorage.getItem(k),key)).toBeNull();
  await d.getByLabel('Clave de conexión',{exact:true}).fill('clave-prueba-ipad');
  await d.getByRole('button',{name:'Conectar',exact:true}).click();
  await expect(d.locator('img')).toBeVisible();
  await p.reload();
  await p.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  await expect(d.locator('img')).toBeVisible();
  await d.getByText('Configurar conexión',{exact:true}).click();
  await d.getByLabel('Dirección de la PC de cámaras').fill('https://otro.test/');
  await expect(d.getByLabel('Clave de conexión',{exact:true})).toHaveValue('');
  await d.getByRole('button',{name:'Conectar',exact:true}).click();
  await expect(d.locator('[data-camara-estado]')).toContainText('Ingresá la clave');
  expect(envios.filter(x=>x.origin==='https://otro.test').every(x=>!x.authorization)).toBe(true);
  await d.getByLabel('Recordar en este dispositivo').uncheck();
  expect(await p.evaluate(k=>localStorage.getItem(k),key)).toBeNull();
  await p.reload();
  await p.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  await expect(d.getByLabel('Clave de conexión',{exact:true})).toHaveValue('');
  await expect(d.getByLabel('Recordar en este dispositivo')).not.toBeChecked();
 }finally{await p.close();}
});

test('Productos detecta, vincula, crea y descarta sin modificar pedidos',async({browser})=>{
 const s=await setup(browser);s.db.productos.forEach((p,i)=>p.id='prod-'+i);s.db.pedidos[0].pedido_items.push({id:20,producto:'pasar a visitar',cantidad:1},{id:21,producto:'Muzza suelta',cantidad:1},{id:22,producto:'Pan nuevo',cantidad:2});
 const antes=JSON.stringify(s.db.pedidos),p=await s.open('Oscar');await p.evaluate(()=>goTab('productos'));await p.getByRole('button',{name:'Detectar pendientes',exact:true}).click();await expect(p.locator('#gestion-productos .g-row')).toHaveCount(3);
 await p.locator('.g-row').filter({hasText:'pasar a visitar'}).getByRole('button',{name:'Descartar',exact:true}).click();await expect(p.locator('#gestion-productos .g-row')).toHaveCount(2);expect(JSON.stringify(s.db.pedidos)).toBe(antes);
 await p.locator('.g-row').filter({hasText:'Muzza suelta'}).getByRole('button',{name:'Vincular',exact:true}).click();await p.locator('#g-vinculo-buscar').fill('Mozz');await p.locator('#gestion-modal select').selectOption('prod-0');await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal')).toHaveCount(0);expect(await p.evaluate(()=>prodInfo('Muzza suelta').n)).toBe('Mozzarella');
 await p.locator('.g-row').filter({hasText:'Pan nuevo'}).getByRole('button',{name:'Agregar',exact:true}).click();await p.locator('#gestion-modal [name="unidad"]').selectOption('caja');await p.locator('#gestion-modal [name="unidades_por_caja"]').fill('12');s.failItem(true);await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal .g-error')).toContainText('Sin conexión');await expect(p.locator('#gestion-modal [name="nombre"]')).toHaveValue('Pan nuevo');
 s.failItem(false);await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal')).toHaveCount(0);expect(s.db.productos.find(x=>x.nombre==='Pan nuevo').unidad).toBe('caja');await expect(p.locator('#gestion-productos .g-row')).toHaveCount(0);
 await p.locator('[data-g="cat-modo"][data-mode="descartados"]').click();await p.getByRole('button',{name:'Volver a pendientes'}).click();await p.locator('[data-g="cat-modo"][data-mode="pendientes"]').click();await expect(p.locator('#gestion-productos .g-row')).toHaveCount(1);
 await p.locator('[data-g="cat-modo"][data-mode="catalogo"]').click();await p.locator('#g-buscar').fill('Pan nuevo');await expect(p.locator('#gestion-productos .g-row')).toHaveCount(1);await p.screenshot({path:'test-results/productos-pc.png',animations:'disabled'});expect(s.errors).toEqual([]);await s.close();
});

test('Notas compartidas: campana por fecha, resolver, archivar y reabrir sin pedidos',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar'),j=await s.open('Thiago');const total=s.db.pedidos.length;
 await p.evaluate(()=>goTab('notas'));await p.getByRole('button',{name:'+ Nueva nota',exact:true}).click();await p.locator('#gestion-modal [name="cliente"]').fill('Cliente A');await p.locator('#gestion-modal [name="texto"]').fill('Pasar a cobrar');await p.locator('#gestion-modal [name="fecha"]').fill('2026-11-16');await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal')).toHaveCount(0);await expect(j.locator('#notas-bell b')).toHaveText('1');await j.locator('#notas-bell').click();await expect(j.locator('#notas-popover .g-note')).toContainText('Pasar a cobrar');await expect(j.locator('#tab-reparto')).toHaveClass(/active/);
 await j.getByRole('button',{name:'✓ Resolver',exact:true}).click();await expect(p.locator('#notas-bell b')).toHaveText('');await p.locator('[data-g="nota-modo"][data-mode="resuelta"]').click();await expect(p.locator('.g-note')).toHaveCount(1);await p.getByRole('button',{name:'Reabrir',exact:true}).click();await expect(j.locator('#notas-bell b')).toHaveText('1');
 await j.getByRole('button',{name:'Archivar',exact:true}).click();await expect(p.locator('#notas-bell b')).toHaveText('');await p.locator('[data-g="nota-modo"][data-mode="archivada"]').click();await expect(p.locator('.g-note')).toHaveCount(1);
 await p.getByRole('button',{name:'+ Nueva nota',exact:true}).click();await p.locator('#gestion-modal [name="texto"]').fill('Visitar la semana próxima');await p.locator('#gestion-modal [name="fecha"]').fill('2026-11-25');await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal')).toHaveCount(0);await expect(p.locator('#notas-bell b')).toHaveText('');expect(s.db.pedidos.length).toBe(total);expect(s.errors).toEqual([]);await s.close();
});

test('acceso a gestión por perfil y Notas en móvil sin desbordamiento',async({browser})=>{
 const s=await setup(browser),t=await s.open('Thiago',{width:390,height:844},{hasTouch:true}),m=await s.open('Mateo');await t.locator('#bottomNav .nav-mas').click();await expect(t.locator('#bottomNav [data-tab="productos"]')).toBeHidden();await expect(t.locator('#bottomNav [data-tab="notas"]')).toBeVisible();await t.evaluate(()=>goTab('productos'));await expect(t.locator('#tab-pedidos')).toHaveClass(/active/);
 await m.evaluate(()=>goTab('notas'));await expect(m.locator('#tab-notas')).not.toHaveClass(/active/);await expect(m.locator('#notas-bell')).toBeHidden();
 await t.locator('#notas-bell').click();await t.getByRole('button',{name:'+ Nueva nota',exact:true}).click();await t.locator('#gestion-modal [name="texto"]').fill('Visitar y revisar próxima entrega');s.failItem(true);await t.locator('#gestion-modal [type="submit"]').click();await expect(t.locator('#gestion-modal .g-error')).toContainText('Sin conexión');await expect(t.locator('#gestion-modal textarea')).toHaveValue('Visitar y revisar próxima entrega');
 expect(await t.evaluate(()=>document.querySelector('.g-panel').scrollWidth<=document.querySelector('.g-panel').clientWidth)).toBe(true);await t.screenshot({path:'test-results/notas-movil.png',animations:'disabled'});s.failItem(false);await t.locator('#gestion-modal [type="submit"]').click();await expect(t.locator('#gestion-modal')).toHaveCount(0);expect(s.db.app_notas).toHaveLength(1);expect(s.errors).toEqual([]);await s.close();
});


test('eliminar producto conserva pedidos, permite reintentar y restaurar',async({browser})=>{
 const s=await setup(browser);s.db.productos.forEach((p,i)=>p.id='prod-'+i);const antes=JSON.stringify(s.db.pedidos),p=await s.open('Oscar');await p.evaluate(()=>goTab('productos'));
 const row=p.locator('#gestion-productos .g-row').filter({hasText:'Mozzarella'});await row.getByRole('button',{name:'Eliminar Mozzarella',exact:true}).click();await p.locator('#gestion-modal').getByRole('button',{name:'Cancelar',exact:true}).click();await expect(row).toBeVisible();
 await row.getByRole('button',{name:'Eliminar Mozzarella',exact:true}).click();s.failItem(true);await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal .g-error')).toContainText('Sin conexión');await expect(p.locator('#gestion-modal [type="submit"]')).toHaveText('Eliminar producto');
 s.failItem(false);await p.locator('#gestion-modal [type="submit"]').click();await expect(p.locator('#gestion-modal')).toHaveCount(0);await expect(row).toHaveCount(0);expect(s.db.productos[0].activo).toBe(false);expect(JSON.stringify(s.db.pedidos)).toBe(antes);
 await p.locator('[data-g="cat-modo"][data-mode="eliminados"]').click();await expect(row).toBeVisible();await row.getByRole('button',{name:'Restaurar',exact:true}).click();await expect(row).toHaveCount(0);await p.locator('[data-g="cat-modo"][data-mode="catalogo"]').click();await expect(row).toBeVisible();expect(s.db.productos[0].activo).toBe(true);expect(s.errors).toEqual([]);await s.close();
});


test('fecha del servidor corrige PC y caché atrasadas y no depende de cambios del reloj local',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.route('**/manifest.webmanifest?hora=*',r=>r.fulfill({status:200,headers:{Date:'Fri, 20 Nov 2026 02:59:00 GMT',Age:'120'},body:''}));
 await p.evaluate(async()=>{await sincronizarReloj(true);reload();});
 await expect.poll(()=>p.evaluate(()=>state.today)).toBe('2026-11-20');expect(await p.evaluate(()=>hoyArg())).toBe('2026-11-20');
 await p.clock.setSystemTime(new Date('2026-11-10T15:00:00Z'));expect(await p.evaluate(()=>hoyArg())).toBe('2026-11-20');
 await p.route('**/manifest.webmanifest?hora=*',r=>r.abort());await p.evaluate(()=>sincronizarReloj(true));expect(await p.evaluate(()=>hoyArg())).toBe('2026-11-20');expect(s.errors).toEqual([]);await s.close();
});


test('PIN de otro usuario no instala sesión y Juan Marcos admite su identidad anterior',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{window.sesionesInstaladas=[];sb.auth.setSession=async x=>{sesionesInstaladas.push(x);return {data:{}};};});
 await p.route('**/functions/v1/login',r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({quien:'Mateo',access_token:'test-access',refresh_token:'test-refresh'})}));
 const ingresar=nombre=>p.evaluate(quien=>{pickWho(quien);return entrarConPin('1234',quien);},nombre);
 let r=await ingresar('Joaquin');expect(r.ok).toBe(false);expect(r.error).toContain('PIN incorrecto');expect(await p.evaluate(()=>sesionesInstaladas.length)).toBe(0);
 r=await ingresar('Mateo');expect(r.ok).toBe(true);expect(r.quien).toBe('Mateo');expect(await p.evaluate(()=>sesionesInstaladas.length)).toBe(1);
 await p.route('**/functions/v1/login',route=>route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({quien:'Charly',access_token:'test-access',refresh_token:'test-refresh'})}));
 r=await ingresar('Juan Marcos');expect(r.ok).toBe(true);expect(r.quien).toBe('Juan Marcos');expect(await p.evaluate(()=>sesionesInstaladas.length)).toBe(2);
 expect(s.errors).toEqual([]);await s.close();
});

test('Juan Marcos tiene las interfaces habilitadas y Bitácora en PC y móvil',async({browser})=>{
 const s=await setup(browser);
 for(const mobile of [false,true]){
  const p=await s.open('Juan Marcos',mobile?{width:390,height:844}:undefined,mobile?{hasTouch:true}:{});
  const nav=mobile?'#bottomNav':'#pcNav';
  if(mobile)await p.locator(nav+' .nav-mas').click();
  await expect(p.locator('#notas-bell')).toBeHidden();
  for(const tab of ['cargar','pedidos','whatsapp','clientes','bitacora'])await expect(p.locator(`${nav} [data-tab="${tab}"]`)).toBeVisible();
  for(const tab of ['reparto','notas','productos','stock']){
   await expect(p.locator(`${nav} [data-tab="${tab}"]`)).toBeHidden();
   await p.evaluate(t=>goTab(t),tab);await expect(p.locator('#tab-pedidos')).toHaveClass(/active/);
   if(mobile)await p.locator(nav+' .nav-mas').click();
  }
  await p.locator(`${nav} [data-tab="whatsapp"]`).click();await expect(p.locator('#tab-whatsapp')).toHaveClass(/active/);
  expect(await p.evaluate(()=>GestionUI.oficina())).toBe(false);
  await p.evaluate(()=>{state.who='Oscar';mostrarApp();});
  await expect(p.locator('#notas-bell')).toBeVisible();await expect(p.locator(`${nav} [data-tab="reparto"]`)).toBeVisible();
 }
 expect(s.errors).toEqual([]);await s.close();
});

test('retiros sin turnos al cargar, editar y consultar pedidos',async({browser})=>{
 const s=await setup(browser,{turnosPlegados:true});s.db.pedidos.find(p=>p.id==='p3').turno='tarde';
 const p=await s.open('Oscar');
 await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 const retiro=p.locator('#tab-pedidos .order-card.retiro');
 await expect(retiro).toBeVisible();await expect(retiro.locator('.turno-chip')).toHaveCount(0);
 await expect(p.locator('details[data-turno] .order-card.retiro')).toHaveCount(0);
 await p.evaluate(()=>openPedidoDetail('p3'));await expect(p.locator('#detailBody .turno-selector')).toHaveCount(0);
 await p.evaluate(()=>openPedidoEdit('p3'));await expect(p.locator('#p_turno')).toBeHidden();
 await p.locator('#p_retiro').uncheck();await expect(p.locator('#p_turno')).toBeVisible();
 await p.locator('#p_turno').selectOption('manana');await p.locator('#p_retiro').check();await expect(p.locator('#p_turno')).toHaveValue('');
 await p.evaluate(()=>{window.turnoWrites=[];sb.rpc=(name,args)=>{if(name==='pedido_guardar_turno')window.turnoWrites.push(args);return Promise.resolve({data:{ok:true,id:'p3'}});};});
 await p.evaluate(()=>sbUpdatePedido({id:'p3',cliente:'Retiro',retiro:true,turno:'tarde',items:[]}));
 expect(await p.evaluate(()=>turnoWrites[0].p.turno)).toBe('');
 await p.evaluate(()=>sbSavePedido({id:'nuevo',cliente:'Retiro',retiro:true,turno:'manana',items:[]}));
 expect(await p.evaluate(()=>turnoWrites[1].p.turno)).toBe('');
 const carga=await s.open('Oscar');await carga.evaluate(()=>goTab('cargar'));
 await carga.locator('#n_retiro').check();await expect(carga.locator('#n_turno')).toBeHidden();
 await carga.locator('#n_retiro').uncheck();await expect(carga.locator('#n_turno')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});

test('monitor de comprometido: clientes, fechas, retiros, actualización y pantalla grande',async({browser})=>{
 const s=await setup(browser);s.db.pedidos.forEach(p=>p.pedido_items=p.pedido_items.map(i=>({...i,producto:'Pan clásico'})));const p=await s.open('Oscar',{width:1920,height:1080});
 await p.evaluate(rows=>{state.pedidos=rows.filter(r=>!r.eliminado_en).map(mapPedido_);goTab('pedidos');StockPantalla.abrir();},s.db.pedidos);
 await expect(p.locator('#stock-pantalla')).toBeVisible();
 await expect(p.locator('#sm-indice button')).toHaveCount(1);await expect(p.locator('.sm-fila')).toHaveCount(3);
 await expect(p.locator('#sm-filas')).toContainText('Almacén del Centro');
 await expect(p.locator('#sm-filas')).not.toContainText('Despachado');await expect(p.locator('#sm-filas')).not.toContainText('Eliminado');
 expect(await p.evaluate(()=>document.getElementById('appShell').inert)).toBe(true);
 await p.locator('#sp-filtro').selectOption('freezer');await expect(p.locator('#sm-producto')).toHaveText('Sin stock comprometido');
 await p.locator('#sp-filtro').selectOption('panes');
 await p.evaluate(()=>{state.pedidos.find(p=>p.id==='p1').estado='Despachado';renderPedidos();});
 await expect(p.locator('.sm-fila')).toHaveCount(2);
 await p.evaluate(()=>{state.pedidos=Array.from({length:18},(_,i)=>({id:'k'+i,cliente:'Cliente '+i,estado:'Pendiente',fechaEntrega:'2026-11-16',items:[{prod:'Pan variedad '+Math.floor(i/3),qty:1}]}));renderPedidos();});
 await expect(p.locator('#sm-indice button')).toHaveCount(6);
 await expect(p.locator('.sm-fila')).toHaveCount(3);
 await p.locator('#sm-indice button').last().click();await expect(p.locator('#sm-producto')).toHaveText('Pan variedad 5');
 await p.screenshot({path:'test-results/stock-monitor-1920.png'});
 await expect(p.locator('#sm-mandos')).toBeVisible();
 await p.getByRole('button',{name:'Pausar',exact:true}).click();const antes=await p.locator('#sm-filas').innerHTML();await p.clock.runFor(16000);expect(await p.locator('#sm-filas').innerHTML()).toBe(antes);
 await p.setViewportSize({width:1366,height:768});
 await p.screenshot({path:'test-results/stock-monitor-1366.png'});
 await expect(p.locator('#sm-producto')).toBeVisible();
 expect(await p.locator('.sm-fila span').evaluateAll(es=>es.every(e=>parseFloat(getComputedStyle(e).fontSize)>=18))).toBe(true);
 expect(await p.locator('#sm-filas').evaluate(e=>e.scrollWidth<=e.clientWidth+2&&e.scrollHeight<=e.clientHeight+2)).toBe(true);
 await p.context().setOffline(true);await expect(p.locator('#sp-estado')).toContainText('Sin conexión');
 await p.locator('[data-sp="cerrar"]').click();await expect(p.locator('body.stock-monitor')).toHaveCount(0);
 expect(await p.evaluate(()=>document.getElementById('appShell').inert)).toBe(false);
 expect(s.errors).toEqual([]);await s.close();
});

test('Auditoría: administradores, filtros, detalle seguro y paginación',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{const original=sb.rpc;window.auCalls=[];sb.rpc=async(n,a)=>{if(n!=='admin_auditoria_leer')return original(n,a);auCalls.push(a);return {data:{usuarios:['Mateo','Oscar'],filas:Array.from({length:a.p_usuario?1:a.p_cursor?2:51},(_,i)=>({id:a.p_cursor?100+i:i,en:'2026-11-16T15:00:00Z',usuario:'Mateo',tabla:'prep_items',titulo:'Hifry <img src=x onerror=alert(1)>',accion:'Modificó',antes:{peso:5},despues:{peso:6},origen:'app'}))}};};});
 await p.locator('#adminBtn').click();await p.locator('#adm-tab-auditoria').click();
 await expect(p.locator('.au-evento')).toHaveCount(50);await expect(p.locator('#au-lista img')).toHaveCount(0);
 await p.locator('.au-evento summary').first().click();await expect(p.locator('.au-datos').first()).toContainText('peso');
 await expect(p.locator('.au-antes').first()).toHaveText('Antes5');await expect(p.locator('.au-despues').first()).toHaveText('Después6');
 await p.locator('#au-mas').click();await expect(p.locator('.au-evento')).toHaveCount(52);await expect(p.locator('#au-mas')).toBeHidden();
 await p.locator('#au-usuario').selectOption('Mateo');await p.locator('#au-desde').fill('2026-11-16');await p.locator('#au-form button').click();await expect(p.locator('.au-evento')).toHaveCount(1);
 expect(await p.evaluate(()=>auCalls.at(-1).p_cursor)).toBe(null);expect(await p.evaluate(()=>auCalls.at(-1).p_usuario)).toBe('Mateo');
 await p.screenshot({path:'test-results/auditoria-pc.png'});
 await p.evaluate(()=>{state.who='Juan Marcos';mostrarApp();});await expect(p.locator('#adminBtn')).toBeHidden();await expect(p.locator('#adminPanel')).not.toHaveClass(/open/);
 expect(s.errors).toEqual([]);await s.close();
});

test('Precios funciona sin conversaciones: buscar, rubros, copiar y actualizar',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{
  window.__priceLoads=0;window.__waCalls=[];const db=window.__db;
  window.__db=q=>{if(q.name?.startsWith('wa_')||q.table?.startsWith('whatsapp_'))window.__waCalls.push(q);return db(q);};
  window.WhatsAppPrueba={preciosCsv:async()=>{window.__priceLoads++;return 'PANES,UNIDAD,CAJA\nPan clásico,500,24000\nPANES ESPECIALES,UNIDAD,CAJA\nPan sésamo,700,33600';}};
  navigator.clipboard.writeText=async t=>{window.__copiado=t;};
 });
 await p.locator('#pcNav [data-tab="whatsapp"]').click();await expect(p.locator('#appTitle')).toHaveText('Precios');
 await expect(p.locator('#wa-contacts,#wa-layout,[data-wa="chat"]')).toHaveCount(0);
 await p.locator('[data-pr-cat="PANES"]').click();await expect(p.locator('.pr-item')).toHaveCount(1);
 await p.locator('#pr-q').fill('sesamo');await expect(p.locator('.pr-item')).toContainText('Pan sésamo');await expect(p.locator('.pr-vals')).toContainText('$33.600');
 await p.locator('#pr-lista [data-pm-add]').click();await p.locator('#pm-copiar').click();expect(await p.evaluate(()=>window.__copiado)).toContain('Pan sésamo: $700 la unidad / $33.600 la caja');
 await p.locator('#pr-actualizar').click();await expect.poll(()=>p.evaluate(()=>window.__priceLoads)).toBe(2);
 await p.clock.runFor(11000);expect(await p.evaluate(()=>window.__waCalls)).toEqual([]);
 await p.screenshot({path:'test-results/precios-solo.png'});
 await p.evaluate(()=>{state.who='Juan Marcos';mostrarApp();SegUI.aplicarAcceso();});await p.setViewportSize({width:390,height:844});
 await p.evaluate(()=>goTab('whatsapp'));await expect(p.locator('#pr-q')).toBeVisible();expect(await p.locator('#wa-precios').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
 expect(s.errors).toEqual([]);await s.close();
});
test('Mensaje de precios: detección local, variantes, borrador y cambios de lista',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{
  window.__csv='DEPOSITO,UNIDAD,CAJA\nHarina 0000 25kg,15000,\nTomate perita 8kg,6000,\nTomate triturado 8kg,6500,\nTONADITA,UNIDAD,CAJA\nCheddar 140 fetas,22000,132000';
  window.WhatsAppPrueba={preciosCsv:async()=>window.__csv};navigator.clipboard.writeText=async t=>window.__copiado=t;goTab('whatsapp');
 });
 await expect(p.locator('#pm-frase')).toBeVisible();await p.locator('#pm-frase').fill('Pasame harina tomate y cheddar por favor');await p.locator('#pm-form button').click();
 await expect(p.locator('#pm-elegidos li')).toHaveCount(2);await expect(p.locator('#pm-detectado')).toContainText('Elegí la marca o presentación');
 await p.locator('.pm-opciones>div').filter({hasText:'Tomate perita'}).locator('button').click();await expect(p.locator('#pm-elegidos li')).toHaveCount(3);
 await p.locator('#pm-form button').click();await expect(p.locator('#pm-elegidos li')).toHaveCount(3);
 await p.locator('#pm-intro').fill('Buen día, estos son los precios:');await p.locator('#pm-copiar').click();
 const mensaje=await p.evaluate(()=>window.__copiado);expect(mensaje).toContain('Buen día');expect(mensaje).toContain('*TONADITA*');expect(mensaje).toContain('$22.000');expect(mensaje).not.toContain('triturado');
 await p.locator('#pm-frase').fill('cheddr');await p.locator('#pm-form button').click();await expect(p.locator('#pm-detectado')).toContainText('¿Te referís a');await expect(p.locator('#pm-elegidos li')).toHaveCount(3);
 await p.locator('#pm-frase').fill('producto inexistente');await p.locator('#pm-form button').click();await expect(p.locator('#pm-detectado')).toContainText('No encontré');
 await p.evaluate(()=>{window.__csv=window.__csv.replace('22000','24000');});await p.locator('#pr-actualizar').click();await expect(p.locator('#pm-texto')).toHaveValue(/\$24\.000/);
 await p.screenshot({path:'test-results/precios-mensaje-pc.png'});
 await p.evaluate(()=>{state.who='Juan Marcos';mostrarApp();goTab('whatsapp');});await expect(p.locator('#pm-elegidos li')).toHaveCount(0);
 await p.evaluate(()=>{state.who='Oscar';mostrarApp();goTab('whatsapp');});await expect(p.locator('#pm-elegidos li')).toHaveCount(3);await expect(p.locator('#pm-intro')).toHaveValue('Buen día, estos son los precios:');
 await p.setViewportSize({width:390,height:844});await expect(p.locator('#pm-ver')).toContainText('3');expect(await p.locator('#wa-precios').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
 await p.evaluate(()=>{window.__csv=window.__csv.replace('Cheddar 140 fetas,24000,132000','');});await p.locator('#pr-actualizar').click();await expect(p.locator('#pm-copiar')).toBeDisabled();
 await p.locator('.pm-no-disponible button').click();await expect(p.locator('#pm-copiar')).toBeEnabled();
 await p.locator('#pm-vaciar').click();await expect(p.locator('#pm-elegidos li')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});
test('Precios interpreta mensaje de WhatsApp y categorías para hamburguesas',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{window.WhatsAppPrueba={preciosCsv:async()=> 'Kalis - Pan,UNIDAD,CAJA\nLiso Golden 10cm,734,35220\nPan de lomo,1250,\nMAYONESAS Y ADEREZOS,UNIDAD,CAJA\nMAYONESA DANICA 4X2900CC,11746,\nKETCHUP 4X3000G,11726,\nMOSTAZA 192X8G,10546,\nMayonesa 250gr x 12u,8000,\nPapas congeladas,UNIDAD,CAJA\nPapas 2.5kg,11499,68995\nSnacks,UNIDAD,CAJA\nPapas chips,3000,\nTonadita,UNIDAD,CAJA\nCheddar 140 fetas,24053,144316\nBosio,KILO,UNIDAD\nPanceta ahumada,23415,\nLa Morena,KILO,UNIDAD\nBLEND PARA HAMBURGUESA,18125,\nGRASA PARA HAMBURGUESA,8125,'};goTab('whatsapp');});
 const texto='[17:56, 1/12/2026] Brian: Pásame todo lo que tengas para hamburguesas\n[17:56, 1/12/2026] Brian: Aderezo grandes\nPapas fritas\nCheddar\n[17:56, 1/12/2026] Brian: Panceta';
 await p.locator('#pm-frase').fill(texto);await p.locator('#pm-form button').click();
 await expect(p.locator('.pm-grupo')).toHaveCount(6);await expect(p.locator('#pm-detectado')).not.toContainText('No encontré');await expect(p.locator('#pm-detectado')).not.toContainText('Brian');
 const aderezos=p.locator('.pm-grupo').filter({has:p.locator('h4',{hasText:'aderezo grandes'})});await expect(aderezos.locator('.pm-opciones>div')).toHaveCount(2);await expect(aderezos).not.toContainText('192X8');await expect(aderezos).not.toContainText('250gr');
 await expect(p.locator('#pm-detectado')).not.toContainText('Pan de lomo');await expect(p.locator('#pm-detectado')).not.toContainText('Papas chips');await expect(p.locator('#pm-detectado')).not.toContainText('GRASA PARA');
 await p.locator('#pm-vaciar').click();await p.locator('#pm-frase').fill('no quiero panceta');await p.locator('#pm-form button').click();await expect(p.locator('#pm-elegidos li')).toHaveCount(0);
 await p.locator('#pm-frase').fill('Papas fritas');await p.locator('#pm-form button').click();await expect(p.locator('.pm-grupo')).toHaveCount(1);await expect(p.locator('#pm-elegidos')).toContainText('Papas 2.5kg');
 expect(s.errors).toEqual([]);await s.close();
});
test('Thiago no ve WhatsApp y el cambio de usuario restaura la pestaña',async({browser})=>{
 const s=await setup(browser),p=await s.open('Thiago');
 await expect(p.locator('#pcNav [data-tab="whatsapp"]')).toBeHidden();
 await expect(p.locator('#bottomNav [data-tab="whatsapp"]')).toBeHidden();
 await p.evaluate(async()=>{goTab('whatsapp');await WhatsAppUI.open();});
 await expect(p.locator('#tab-pedidos')).toHaveClass(/active/);
 await expect(p.locator('#wa-layout')).toHaveCount(0);
 await p.evaluate(()=>{state.who='Oscar';mostrarApp();SegUI.aplicarAcceso();});
 await expect(p.locator('#pcNav [data-tab="whatsapp"]')).toBeVisible();
 expect(s.errors).toEqual([]);await s.close();
});

test('Juan Marcos consulta stock comprometido sin obtener administración',async({browser})=>{
 const s=await setup(browser),p=await s.open('Juan Marcos');
 await p.evaluate(async()=>{await StockUI.aplicarAcceso();state.pedidos=[{id:'pan',cliente:'Hifry',estado:'Pendiente',fechaEntrega:'2026-11-16',items:[{prod:'Pan clásico',qty:2}]}];});
 await expect(p.locator('#pcNav [data-tab="stock"]')).toBeVisible();
 await p.locator('#pcNav [data-tab="stock"]').click();
 await expect(p.locator('#tab-stock #stock-pantalla')).toBeVisible();
 await expect(p.locator('#sc-detalle')).toContainText('Hifry');
 expect(await p.evaluate(()=>StockUI._E.ok)).toBe(false);
 await expect(p.locator('#adminBtn')).toBeHidden();
 await p.locator('[data-sp="completa"]').click();
 await expect(p.locator('body.stock-monitor')).toHaveCount(1);
 await p.locator('[data-sp="cerrar"]').click();
 await expect(p.locator('#tab-stock #stock-pantalla.sp-normal')).toBeVisible();
 await p.evaluate(async()=>{state.who='Mateo';await StockUI.aplicarAcceso();});
 await expect(p.locator('#pcNav [data-tab="stock"]')).toBeHidden();
 await expect(p.locator('#stock-pantalla')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('Stock abre comprometido normal, separa fechas y permite volver del kiosco',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar',{width:1366,height:900});
 await p.evaluate(()=>{
  document.body.classList.add('stock-visible');
  state.pedidos=[['a','Hifry','2026-11-16',2],['b','La Morena','2026-11-17',10],['c','Kansas','',3],['d','Centro','2026-11-15',1]].map(([id,cliente,fechaEntrega,qty])=>({id,cliente,fechaEntrega,estado:'Pendiente',turno:'manana',items:[{prod:'Pan clásico - Kalis',qty}]}));
  state.products.push({n:'Pan clásico - Kalis',u:'caja',box:48});goTab('stock');
 });
 await expect(p.locator('#tab-stock #stock-pantalla.sp-normal')).toBeVisible();
 await expect(p.locator('#comp-monitor')).toHaveCount(0);
 await expect(p.getByText('Recuento',{exact:true})).toHaveCount(0);
 await expect(p.locator('.sc-fecha')).toHaveCount(4);
 await p.locator('[data-sc-dia="2026-11-16"]').click();await expect(p.locator('.sc-cliente')).toHaveCount(1);await expect(p.locator('.sc-cliente')).toContainText('Hifry');
 await p.getByText('Ver todas las fechas').click();await expect(p.locator('.sc-cliente')).toHaveCount(4);
 await expect(p.locator('.sc-fecha')).toContainText(['Atrasado','Hoy','Mañana','Sin fecha de entrega']);

 expect(await p.evaluate(()=>document.getElementById('appShell').inert)).toBe(false);
 await p.screenshot({path:'test-results/stock-normal.png'});
 await p.locator('[data-sp="completa"]').click();await expect(p.locator('body.stock-monitor')).toHaveCount(1);
 await p.locator('[data-sp="cerrar"]').click();await expect(p.locator('#tab-stock #stock-pantalla.sp-normal')).toBeVisible();
 await p.setViewportSize({width:390,height:844});await p.screenshot({path:'test-results/stock-normal-movil.png'});
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.evaluate(()=>goTab('pedidos'));await expect(p.locator('#stock-pantalla')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('Stock: sectores completos y encabezado sin superposición al desplazar',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar',{width:1366,height:768});
 const sectores={panes:['Pan liso - Kalis'],deposito:['Aceitunas verdes','Mayonesa','Aderezo','Tomate triturado','DDL Cunete','Dulce de leche','Condimentos','Pimiento morrón','Tomate perita','Pickles','Aceite de girasol','Aceite de oliva','Orégano','Pistacho pelado','Variegato','Frutilla para sembrar','Harina 000'],camara:['Panceta','Mozzarella','Jamón','Carne picada','Crema'],freezer:['Papas Swift 2kg','Papas One Fry']};
 await p.evaluate(sectores=>{document.body.classList.add('stock-visible');state.pedidos=Object.values(sectores).flat().map((prod,i)=>({id:'s'+i,cliente:'Cliente '+i,estado:'Pendiente',fechaEntrega:'2026-11-16',retiro:true,turno:'tarde',items:[{prod,qty:2}]}));goTab('stock');},sectores);
 for(const [sector,nombres] of Object.entries(sectores)){await p.locator('#sc-sector').selectOption(sector);expect(await p.locator('#sc-lista button > span').allTextContents()).toEqual([...nombres].sort((a,b)=>a.localeCompare(b,'es')));}
 expect(await p.locator('#sc-sector option').allTextContents()).toEqual(['Todos los sectores','Panes','Cámara','Depósito','Freezer']);
 await p.locator('#sc-sector').selectOption('deposito');await p.locator('#sc-busqueda').fill('girasol');await expect(p.locator('.sc-ficha h2')).toHaveText('Aceite de girasol');await p.locator('#sc-busqueda').fill('');
 await p.locator('#sc-lista button').last().scrollIntoViewIfNeeded();
 await expect(p.locator('#sc-lista button').last()).toBeInViewport();
 expect(await p.locator('#appShell>header').evaluate(e=>document.elementFromPoint(100,20)===e||e.contains(document.elementFromPoint(100,20)))).toBe(true);
 await p.screenshot({path:'test-results/stock-scroll.png'});
 await p.evaluate(()=>window.scrollTo(0,0));await p.screenshot({path:'test-results/stock-sectores.png'});
 await p.setViewportSize({width:390,height:844});expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(s.errors).toEqual([]);await s.close();
});

test('Stock suma pendientes de lunes a domingo sin mezclar cajas y unidades',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{state.products.push({n:'Papas congeladas',u:'caja',box:6});state.pedidos=[['2026-11-16',3,false,'Pan clásico'],['2026-11-22',4,false,'Pan clásico'],['2026-11-18',2,true,'Pan clásico'],['2026-11-19',5,false,'Pan integral'],['2026-11-23',100,false,'Pan clásico'],['2026-11-15',99,false,'Pan clásico'],['',999,false,'Pan clásico'],['2026-11-20',1,false,'Papas congeladas'],['2026-11-21',4,true,'Papas congeladas']].map(([fechaEntrega,qty,unidades,prod],i)=>({id:'sum'+i,cliente:'Cliente '+i,estado:'Pendiente',fechaEntrega,items:[{prod,qty,unidades}]}));StockPantalla.abrir();});
 await expect(p.locator('#sm-indice button b')).toHaveText(['7 cajas','2 un.','5 cajas']);await expect(p.locator('#sm-indice button > span')).toHaveText(['Pan clásico','Pan clásico','Pan integral']);await p.screenshot({path:'test-results/stock-semana-variedades.png'});
 await p.locator('#sp-filtro').selectOption('freezer');expect((await p.locator('#sm-indice button b').allTextContents()).sort()).toEqual(['1 caja','4 un.']);
 await p.screenshot({path:'test-results/stock-total-semana.png'});
 await p.locator('#sp-filtro').selectOption('deposito');await expect(p.locator('#sm-producto')).toHaveText('Sin stock comprometido');
 expect(s.errors).toEqual([]);await s.close();
});

test('kiosco pagina automáticamente, permite pausar y reparte productos largos sin perder clientes',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar',{width:1366,height:768});
 await p.clock.pauseAt(new Date('2026-11-16T15:01:00Z'));
 await p.evaluate(()=>{ultimoRefresh=Date.now();reload=async()=>{};refrescarSiCorresponde=()=>{};state.pedidos=Array.from({length:40},(_,i)=>({id:'k'+i,cliente:'Cliente '+String(i).padStart(2,'0'),estado:'Pendiente',fechaEntrega:'2026-11-16',items:[{prod:i<25?'Pan clásico':'Pan variedad '+i,qty:1}]}));StockPantalla.abrir();});
 await expect(p.locator('#sm-mandos')).toBeVisible();
 const total=Number((await p.locator('#sm-pagina').textContent()).split('/')[1]);expect(total).toBeGreaterThan(1);
 const clientes=[];
 for(let i=0;i<total;i++){
  clientes.push(...await p.locator('.sm-fila > span').allTextContents());
  expect(await p.locator('#sm-filas').evaluate(e=>e.scrollHeight<=e.clientHeight+2&&e.scrollWidth<=e.clientWidth+2)).toBe(true);
  await p.clock.runFor(15000);
 }
 expect(clientes).toHaveLength(40);expect(new Set(clientes).size).toBe(40);
 await expect(p.locator('#sm-pagina')).toHaveText('1 / '+total);
 await p.locator('[data-sp="siguiente"]').click();await p.getByRole('button',{name:'Pausar',exact:true}).click();
 const pausa=await p.locator('#sm-filas').innerHTML();await p.clock.runFor(15000);expect(await p.locator('#sm-filas').innerHTML()).toBe(pausa);
 await p.getByRole('button',{name:'Reanudar',exact:true}).click();await p.clock.runFor(15000);expect(await p.locator('#sm-filas').innerHTML()).not.toBe(pausa);
 await p.screenshot({path:'test-results/stock-kiosco-paginas.png'});
 await p.evaluate(()=>{state.pedidos=state.pedidos.slice(0,1);renderPedidos();});await expect(p.locator('[data-sp="siguiente"]')).toBeDisabled();
 const fija=await p.locator('#sm-filas').innerHTML();await p.clock.runFor(36000);expect(await p.locator('#sm-filas').innerHTML()).toBe(fija);
 expect(s.errors).toEqual([]);await s.close();
});

test('el monitor rota por sectores cada 15 segundos y continúa la página anterior',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.clock.pauseAt(new Date('2026-11-16T15:01:00Z'));
 await p.evaluate(()=>{
  ultimoRefresh=Date.now();reload=async()=>{};refrescarSiCorresponde=()=>{};
  state.pedidos=['Pan clásico','Pan integral','Mayonesa','Mozzarella','Papas congeladas'].map((prod,i)=>({
   id:'sector'+i,cliente:'Cliente '+i,estado:'Pendiente',fechaEntrega:state.today,items:[{prod,qty:1}]
  }));
  StockPantalla.abrir();
 });
 const sector=p.locator('#sm-sector');
 await p.clock.runFor(14999);await expect(sector).toHaveText('Panes');
 await p.clock.runFor(1);await expect(sector).toHaveText('Depósito');
 await p.getByRole('button',{name:'Pausar',exact:true}).click();
 await p.clock.runFor(30000);await expect(sector).toHaveText('Depósito');
 await p.getByRole('button',{name:'Reanudar',exact:true}).click();
 for(const nombre of ['Cámara','Freezer','Panes']){
  await p.clock.runFor(15000);await expect(sector).toHaveText(nombre);
 }
 await expect(p.locator('#sm-pagina')).toHaveText('2 / 2');
 await p.evaluate(()=>{state.pedidos=state.pedidos.filter(p=>p.items[0].prod!=='Mayonesa');StockPantalla.render();});
 await p.clock.runFor(15000);await expect(sector).toHaveText('Cámara');
 expect(s.errors).toEqual([]);await s.close();
});

test('monitor conserva medidas distintas, no cuenta cola local y abre desde enlace',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{state.pedidos=[{id:'a',cliente:'A',estado:'Pendiente',fechaEntrega:'',items:[{prod:'Pan clásico',qty:2},{prod:'Pan clásico',qty:3,unidades:true},{prod:'Pan integral',qty:1,fetear:true},{prod:'Pan integral',qty:2},{prod:'Panceta',qty:500},{prod:'Papas',qty:500}]},{id:'b',cliente:'No confirmado',estado:'Pendiente',enCola:true,items:[{prod:'Pan clásico',qty:999}]}];history.replaceState(null,'','?pantalla=comprometido');StockPantalla.iniciar();});
 await expect(p.locator('#stock-pantalla')).toBeVisible();
 const d=await p.evaluate(()=>StockPantalla._datos());expect(d.productos).toHaveLength(4);expect(d.pedidos).toHaveLength(1);
 expect(d.productos.filter(x=>x.prod==='Pan clásico').map(x=>x.qty).sort()).toEqual([2,3]);
 await p.evaluate(()=>{state.products.push({n:'Pan clásico',u:'caja',box:48});StockPantalla.cerrar();StockPantalla.abrir();});
 const medidas=[];for(const boton of await p.locator('#sm-indice button').filter({hasText:'Pan clásico'}).all()){await boton.click();medidas.push(await p.locator('#sm-cantidad').innerText());}
 expect(medidas.sort()).toEqual(['2 cajas','3 un.']);
 await expect(p.locator('#sm-filas')).not.toContainText('(=');
 await expect(p.locator('#sm-filas')).toContainText('Sin fecha');await expect(p.locator('#sm-filas')).not.toContainText('999');
 await p.evaluate(()=>{state.who='Mateo';StockPantalla.render();});await expect(p.locator('#stock-pantalla')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: eliminar requiere supervisor, confirma la fila y permite reintentar errores',async({browser})=>{
 const s=await setup(browser),p=await s.open('Joaquin');
 await p.evaluate(()=>{
  window.btEliminada=false;window.btFalla=true;const original=sb.rpc;
  sb.rpc=async(n,a)=>{
   if(n==='bitacora_calculos_leer')return {data:[]};
   if(n==='bitacora_leer')return {data:{ahora:'2026-11-16T15:00:00Z',semana:'2026-11-16',yo:{rol:state.who==='Joaquin'?'supervisor':'trabajador'},personas:[{user_id:'Oscar',nombre:'Oscar',segundos:btEliminada?0:3600,segundos_cerrados:btEliminada?0:3600}],jornadas:btEliminada?[]:[{id:'b1',user_id:'Oscar',nombre:'Oscar',entrada:'2026-11-16T11:00:00Z',salida:'2026-11-16T12:00:00Z',version:1,segundos_semana:3600}],cambios:btEliminada?[{autor:'Joaquin',en:'2026-11-16T15:00:00Z',accion:'eliminar',antes:{entrada:'2026-11-16T11:00:00Z',salida:'2026-11-16T12:00:00Z'},despues:{eliminado_en:'2026-11-16T15:00:00Z'}}]:[]}};
   if(n==='bitacora_eliminar'){if(btFalla)return {error:{message:'Sin conexión'}};window.btArgs=a;btEliminada=true;return {data:{ok:true}};}
   return original(n,a);
  };goTab('bitacora');
 });
 await p.locator('[data-bt="eliminar"]').click();await expect(p.locator('#bt-modal')).toContainText('Oscar');
 await p.locator('#bt-modal [data-cancelar]').click();await expect(p.locator('.bt-tabla tbody tr')).toHaveCount(1);
 await p.locator('[data-bt="eliminar"]').click();await p.locator('#bt-modal [type="submit"]').click();
 await expect(p.locator('#bt-form-error')).toContainText('Sin conexión');await expect(p.locator('.bt-tabla tbody tr')).toHaveCount(1);
 await p.evaluate(()=>btFalla=false);await p.locator('#bt-modal [type="submit"]').click();
 await expect(p.locator('#bt-modal')).toHaveCount(0);await expect(p.locator('.bt-registros')).toContainText('No hay marcaciones');
 await expect(p.locator('.bt-personas strong').first()).toHaveText('0 h 00 min');await p.locator('.bt-auditoria summary').click();await expect(p.locator('.bt-auditoria')).toContainText('Registro eliminado');
 expect(await p.evaluate(()=>btArgs)).toEqual({p_id:'b1',p_version:1});
 await p.evaluate(()=>{btEliminada=false;state.who='Oscar';mostrarApp();goTab('bitacora');});await expect(p.locator('[data-bt="eliminar"]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: marcación personal, resumen de Joaquín y corrección con motivo',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{
  window.btEquipo=['Oscar','Juan Marcos'];window.btRows=[];window.btCorrecciones=[];window.btPagos=[];const rpc=sb.rpc;
  sb.rpc=async(n,a)=>{
   if(n==='bitacora_leer'){
    const supervisor=state.who==='Joaquin',personas=(supervisor?btEquipo:[state.who]).map(nombre=>({nombre,user_id:nombre,activa:btRows.find(j=>j.user_id===nombre&&!j.salida)||null,segundos:7200,segundos_cerrados:5400}));
    return {data:{ahora:'2026-11-16T15:00:00Z',semana:a.p_semana||'2026-11-16',yo:{nombre:state.who,rol:supervisor?'supervisor':'trabajador'},personas,jornadas:btRows.filter(j=>supervisor||j.user_id===state.who).map(j=>({...j,nombre:j.user_id,segundos_semana:3600})),cambios:[]}};
   }
   if(n==='bitacora_marcar'){
    if(a.p_accion==='entrada')btRows.push({id:'b1',user_id:state.who,entrada:'2026-11-16T11:00:00Z',salida:null,version:1});else btRows.find(j=>j.user_id===state.who&&!j.salida).salida='2026-11-16T15:00:00Z';
    return {data:{ok:true}};
   }
   if(n==='bitacora_calculos_leer')return {data:btPagos};
   if(n==='bitacora_calculos_guardar'){btPagos=[{usuario:a.p_usuario,valor_hora:a.p_tarifa,bonos:a.p_bonos,version:1}];return {data:{ok:true}};}
   if(n==='bitacora_agregar_trabajador'){btEquipo.push(a.p_nombre);return {data:{nombre:a.p_nombre,user_id:a.p_nombre}};}
   if(n==='bitacora_corregir'){btCorrecciones.push(a);let j=btRows.find(x=>x.id===a.p_id);if(!j){j={id:'b'+(btRows.length+1),user_id:a.p_usuario,version:0};btRows.push(j);}j.entrada=a.p_entrada;j.salida=a.p_salida;j.version++;return {data:{ok:true}};}
   return rpc(n,a);
  };goTab('bitacora');
 });
 await expect(p.getByRole('button',{name:'Semana anterior',exact:true})).toHaveCount(0);
 await expect(p.locator('[data-bt="trabajador"]')).toHaveCount(0);
 await p.getByRole('button',{name:'Consultar registro',exact:true}).click();
 await expect(p.getByRole('button',{name:'Marcar entrada',exact:true})).toHaveCount(0);
 await p.getByRole('button',{name:'Semana anterior',exact:true}).click();
 await expect(p.locator('.bt-semana')).toContainText('09/11/2026');
 await p.getByRole('button',{name:'Volver a esta semana',exact:true}).click();
 await expect(p.locator('.bt-semana')).toContainText('16/11/2026');
 await expect(p.getByRole('button',{name:'Semana anterior',exact:true})).toHaveCount(0);
 await expect(p.getByRole('button',{name:'Marcar entrada',exact:true})).toBeVisible();
 await p.getByRole('button',{name:'Marcar entrada',exact:true}).click();await expect(p.getByRole('button',{name:'Marcar salida',exact:true})).toBeVisible();
 await expect(p.locator('.bt-marca')).toContainText('Estás en jornada');
 await expect(p.getByRole('status').filter({hasText:'Entrada registrada'})).toBeVisible();
 await p.evaluate(()=>{state.who='Joaquin';mostrarApp();goTab('bitacora');});
 await expect(p.locator('.bt-personas article')).toHaveCount(2);await expect(p.locator('.bt-estado.on')).toHaveCount(1);
 await expect(p.locator('[data-bt="marcar"]')).toHaveCount(0);
 await p.getByRole('button',{name:'Corregir',exact:true}).click();
 await p.locator('#bt-modal [name="salida"]').fill('11:30');await expect(p.locator('#bt-modal [name="motivo"]')).not.toHaveAttribute('required');
 await p.getByRole('button',{name:'Guardar corrección',exact:true}).click();await expect(p.locator('#bt-modal')).toHaveCount(0);
 expect(await p.evaluate(()=>btCorrecciones[0].p_salida)).toBe('2026-11-16T14:30:00.000Z');
 await expect(p.locator('.bt-estado.on')).toHaveCount(0);
 await p.locator('[data-bt="calcular"]').first().click();
 await p.locator('[name="tarifa"]').fill('2500');await p.locator('[data-pago="sumar"]').click();
 await p.locator('[data-bono="detalle"]').fill('Entrega extra');await p.locator('[data-bono="importe"]').fill('1500');
 await expect(p.locator('#bt-total')).toContainText('5.250');
 await p.screenshot({path:'test-results/bitacora-calculo.png'});
 await p.getByRole('button',{name:'Guardar cálculo',exact:true}).click();await expect(p.locator('#bt-modal')).toHaveCount(0);
 await expect(p.locator('.bt-pago').first()).toContainText('5.250');
 expect(await p.evaluate(()=>btCorrecciones[0].p_motivo)).toBe('');
 await p.screenshot({path:'test-results/bitacora-joaquin.png'});
 await p.setViewportSize({width:390,height:844});
 await p.locator('[data-bt="trabajador"]').click();
 let modal=p.getByRole('dialog');await modal.getByLabel('Nombre y apellido').fill('Ana Ruiz');
 await modal.getByRole('button',{name:'Agregar trabajador'}).click();
 const ana=p.locator('.bt-personas article').filter({hasText:'Ana Ruiz'});
 await ana.getByRole('button',{name:'Anotar entrada'}).click();
 await expect(modal.getByLabel('Fecha',{exact:true})).toHaveValue('2026-11-16');
 await expect(modal.locator('input[type=date]:visible')).toHaveCount(1);
 await modal.getByLabel('Fecha',{exact:true}).fill('2026-11-15');
 await modal.getByLabel('Entrada',{exact:true}).fill('22:00');
 await modal.getByRole('button',{name:'Anotar entrada'}).click();
 await ana.getByRole('button',{name:'Anotar salida'}).click();
 await expect(modal.getByLabel('Entrada',{exact:true})).toHaveValue('22:00');
 await expect(modal.getByLabel('Fecha de salida')).toHaveValue('2026-11-16');
 await modal.getByLabel('Salida',{exact:true}).fill('06:15');
 await modal.getByRole('button',{name:'Anotar salida'}).click();
 await expect(ana).toContainText('Sin jornada abierta');
 const nocturna=await p.evaluate(()=>btCorrecciones.at(-1));
 expect(nocturna.p_usuario).toBe('Ana Ruiz');expect(nocturna.p_entrada).toBe('2026-11-16T01:00:00.000Z');
 expect(nocturna.p_salida).toBe('2026-11-16T09:15:00.000Z');
 await p.evaluate(()=>{state.who='Juan Marcos';mostrarApp();goTab('bitacora');});await expect(p.locator('.bt-personas article')).toHaveCount(1);await expect(p.locator('.bt-personas')).toContainText('Juan Marcos');
 await p.setViewportSize({width:390,height:844});await p.screenshot({path:'test-results/bitacora-juan-marcos.png'});
 await p.evaluate(()=>{state.who='Thiago';mostrarApp();goTab('bitacora');});await expect(p.locator('#tab-bitacora')).not.toHaveClass(/active/);await expect(p.locator('#pcNav [data-tab="bitacora"]')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: reloj personal, asistencia por fecha y CSV cruzando de semana',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar',{width:1360,height:768});
 await p.evaluate(()=>{
  const anterior=sb.rpc;
  const jornadas=[
   {id:'nocturna',user_id:'a',entrada:'2026-11-30T01:00:00Z',salida:'2026-11-30T05:00:00Z',fin_pausa:true},
   {id:'activa',user_id:'a',entrada:'2026-11-30T14:00:00Z',salida:null}
  ];
  sb.rpc=async(n,a)=>{
   if(n==='bitacora_calculos_leer')return {data:[]};
   if(n!=='bitacora_leer')return anterior(n,a);
   const supervisor=state.who==='Joaquin',semana=a.p_semana&&a.p_semana<'2026-11-30'?'2026-11-23':'2026-11-30';
   const personas=[{nombre:'Ángel',user_id:'a',activa:jornadas[1]}];
   if(supervisor)personas.push({nombre:'Ana',user_id:'b'});
   return {data:{ahora:'2026-11-30T15:00:00Z',semana,yo:{rol:supervisor?'supervisor':'trabajador'},
    personas,jornadas:semana==='2026-11-23'?jornadas.slice(0,1):jornadas,cambios:[]}};
  };
  goTab('bitacora');
 });
 await expect(p.locator('#bt-reloj')).toHaveText(/03:00:0/);
 await expect(p.locator('[data-bt=diaria]')).toHaveCount(0);
 await p.getByText('Mis fichajes de hoy',{exact:true}).click();
 await expect(p.locator('#bt-marcas-hoy')).toContainText('29/11/2026 22:00');
 await p.evaluate(()=>{state.who='Joaquin';mostrarApp();goTab('bitacora');});
 await p.getByRole('button',{name:'Asistencia diaria'}).click();
 const angel=p.locator('.bt-fila').filter({hasText:'Ángel'});
 await expect(angel).toContainText('En jornada');
 await expect(angel.locator('.bt-duracion')).toHaveText('03:00:00');
 await expect(p.locator('.bt-conteo')).toHaveText(/Con actividad 1 · Sin fichajes 1/);
 await p.getByLabel('Buscar trabajador').fill('ang');
 await expect(p.locator('.bt-fila:visible')).toHaveCount(1);
 await angel.locator('summary').click();await expect(angel.locator('li')).toHaveCount(2);
 await p.screenshot({path:'test-results/asistencia-escritorio.png'});
 await p.setViewportSize({width:390,height:844});
 await p.locator('.bt-diario').getByLabel('Fecha',{exact:true}).fill('2026-11-29');
 await expect(angel.locator('.bt-duracion')).toHaveText('02:00:00');
 await expect(angel.locator('summary')).toContainText('Con actividad');
 await expect(p.locator('#bt-buscar')).toHaveValue('ang');
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.screenshot({path:'test-results/asistencia-movil.png'});
 await p.getByRole('button',{name:'Descargar asistencia'}).click();
 const modal=p.getByRole('dialog');
 await modal.getByLabel('Hasta').fill('2026-11-30');
 await modal.getByLabel('Trabajador').selectOption('b');
 await modal.getByRole('button',{name:'Descargar CSV'}).click();
 await expect(modal.getByRole('status')).toContainText('No hay fichajes');
 await modal.getByLabel('Trabajador').selectOption('a');
 async function descargar(){
  const listo=p.waitForEvent('download');await modal.getByRole('button',{name:'Descargar CSV'}).click();
  const descarga=await listo,partes=[];
  for await(const parte of await descarga.createReadStream())partes.push(parte);
  return Buffer.concat(partes).toString('utf8');
 }
 const resumen=await descargar();
 expect(resumen).toContain('"2026-11-29";"Ángel";"02:00:00";"00:00:00";"02:00:00"');
 expect(resumen).toContain('"2026-11-30";"Ángel";"02:00:00";"01:00:00";"03:00:00"');
 await modal.getByLabel('Informe').selectOption('detalle');
 const detalle=await descargar();expect(detalle.split('\r\n')).toHaveLength(4);
 expect(detalle).toContain('"Abierto";"01:00:00"');
 await modal.getByRole('button',{name:'Cerrar'}).click();
 await p.getByRole('button',{name:'Horas y pagos'}).click();
 await expect(p.locator('.bt-personas article')).toHaveCount(2);
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: Joaquín calcula, paga y consulta el jornal de una persona',async({browser})=>{
 const s=await setup(browser),p=await s.open('Joaquin',{width:390,height:844});
 await p.evaluate(()=>{
  const original=sb.rpc;
  let config={usuario:'ana',modalidad:'hora',valor_hora:1000,valor_dia:0,jornadas:2,bonos:[],version:0};
  sb.rpc=async(n,a)=>{
   if(n==='bitacora_leer')return {data:{ahora:'2026-11-20T15:00:00Z',semana:'2026-11-16',yo:{rol:'supervisor'},personas:[{user_id:'ana',nombre:'Ana',segundos:36000,segundos_cerrados:36000}],jornadas:[],cambios:[]}};
   if(n==='bitacora_calculos_leer')return {data:[config]};
   if(n==='bitacora_calculos_guardar'){
    config={...config,modalidad:a.p_modalidad,valor_hora:0,valor_dia:a.p_tarifa,bonos:a.p_bonos,version:1};
    return {data:{ok:true}};
   }
   if(n==='bitacora_pago_marcar'){
    if(a.p_jornadas!==2)return {error:{message:'Cantidad incorrecta'}};
    config.pago={...config,id:a.p_op,segundos:a.p_segundos,semana:a.p_semana,total:36500,pagado_en:'2026-11-20T15:00:00Z'};
    return {data:{ok:true}};
   }
   if(n==='bitacora_pagos_historial')return {data:[{...config.pago,nombre:'Ana'}]};
   return original(n,a);
  };goTab('bitacora');
 });
 await p.locator('[data-bt=calcular]').click();const modal=p.getByRole('dialog');
 await expect(modal.getByLabel('Valor por hora ($)',{exact:true})).toHaveValue('1000');
 await modal.getByLabel('Forma de pago').selectOption({label:'Por día'});
 await expect(modal.locator('#bt-cantidad')).toHaveText('2 días');
 await expect(modal.getByLabel('Valor por día ($)',{exact:true})).toHaveValue('');
 await modal.getByLabel('Valor por día ($)',{exact:true}).fill('18000');
 await modal.locator('[data-pago=sumar]').click();await modal.locator('[data-bono=importe]').fill('500');
 await expect(modal.locator('#bt-total')).toContainText('36.500');
 await modal.getByRole('button',{name:'Guardar cálculo'}).click();
 await expect(p.locator('.bt-personas article>strong')).toHaveText('2 días');
 await expect(p.locator('.bt-pago')).toContainText('2 días');
 await p.getByRole('button',{name:'Marcar semana pagada'}).click();
 await expect(p.locator('.bt-pagado')).toContainText('36.500');
 await p.getByRole('button',{name:'Historial de pagos'}).click();
 await expect(p.locator('.bt-historial-pago')).toContainText('2 días');await expect(p.locator('.bt-historial-pago')).toContainText('18.000');
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: registrar una fecha trabajada sin horarios desde la tarjeta y la asistencia diaria',async({browser})=>{
 const s=await setup(browser),p=await s.open('Joaquin',{width:390,height:844});
 await p.evaluate(()=>{
  const original=sb.rpc,dias=[];
  const porDia={user_id:'d',nombre:'Ana',modalidad:'dia',dias,segundos:0,segundos_cerrados:0};
  const porHora={user_id:'h',nombre:'Sol',modalidad:'hora',dias:[],segundos:0,segundos_cerrados:0};
  sb.rpc=async(n,a)=>{
   const supervisor=state.who==='Joaquin';
   if(n==='bitacora_leer')return {data:{ahora:'2026-11-20T15:00:00Z',semana:'2026-11-16',yo:{rol:supervisor?'supervisor':'trabajador'},
    personas:supervisor?[porHora,porDia]:[porDia],jornadas:[],cambios:[]}};
   if(n==='bitacora_calculos_leer')return {data:[{usuario:'d',modalidad:'dia',valor_dia:10000,jornadas:dias.length,version:1,bonos:[]}]};
   if(n==='bitacora_registrar_dia'){
    if(a.p_usuario!=='d')return {error:{message:'Trabajador incorrecto'}};
    if(a.p_quitar)dias.splice(dias.findIndex(d=>d.marca===a.p_quitar),1);
    else if(!dias.some(d=>d.fecha===a.p_fecha))dias.push({fecha:a.p_fecha,marca:a.p_op});
    return {data:{ok:true}};
   }
   return original(n,a);
  };goTab('bitacora');
 });
 const ana=p.locator('.bt-personas article').filter({has:p.getByRole('heading',{name:'Ana',exact:true})}),modal=p.getByRole('dialog');
 await expect(ana).not.toContainText(/entrada|salida|cerradas/i);
 await expect(p.locator('.bt-personas article').filter({hasText:'Sol'}).getByRole('button',{name:'Anotar entrada'})).toBeVisible();
 await ana.getByRole('button',{name:'Registrar día trabajado'}).click();
 await expect(modal.locator('input[type=time]')).toHaveCount(0);
 await modal.getByLabel('Fecha trabajada').fill('2026-11-18');
 await modal.getByRole('button',{name:'Guardar día'}).click();
 await expect(ana.locator(':scope > strong')).toHaveText('1 día');
 await expect(ana.locator('.bt-pago')).toContainText('10.000');
 await p.getByRole('button',{name:'Agregar registro'}).click();
 await modal.getByLabel('Trabajador').selectOption('d');
 await expect(modal.locator('input[type=time]:visible')).toHaveCount(0);
 await modal.getByRole('button',{name:'Guardar día'}).click();
 await expect(ana.locator(':scope > strong')).toHaveText('2 días');
 await p.getByRole('button',{name:'Asistencia diaria'}).click();
 await p.locator('.bt-diario').getByLabel('Fecha',{exact:true}).fill('2026-11-18');
 const fila=p.locator('.bt-fila').filter({hasText:'Ana'});
 await fila.locator('summary').click();await expect(fila).toContainText('Día trabajado');
 await fila.getByRole('button',{name:'Quitar día'}).click();
 await modal.getByRole('button',{name:'Quitar día'}).click();
 await expect(fila).toContainText('Sin registrar');await fila.getByRole('button',{name:'Registrar día trabajado'}).click();
 await expect(modal.getByLabel('Fecha trabajada')).toHaveValue('2026-11-18');
 await modal.getByRole('button',{name:'Guardar día'}).click();
 await expect(fila).toContainText('Día trabajado');
 await p.evaluate(()=>{state.who='Oscar';mostrarApp();goTab('bitacora');});
 await expect(ana).toContainText('Hoy figura como trabajado');await expect(p.locator('#bt-reloj,[data-bt=marcar],[data-bt=quitar-dia]')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora: pausas, pagos y su historial',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{
  window.btSituacion='activa';window.btHistorial=[];window.btAcciones=[];const original=sb.rpc;
  sb.rpc=async(n,a)=>{
   if(n==='bitacora_leer')return {data:{ahora:'2026-11-16T15:00:00Z',semana:'2026-11-16',yo:{rol:state.who==='Joaquin'?'supervisor':'trabajador'},personas:[{user_id:'Oscar',nombre:state.who==='Juan Marcos'?'Juan Marcos':'Oscar',segundos:7200,segundos_cerrados:7200,activa:btSituacion==='activa'?{id:'b',entrada:'2026-11-16T13:00:00Z'}:null,pausa_desde:btSituacion==='pausa'?'2026-11-16T15:00:00Z':null}],jornadas:[],cambios:[]}};
   if(n==='bitacora_marcar'){btAcciones.push(a.p_accion);btSituacion=a.p_accion==='pausa'?'pausa':a.p_accion==='salida'?'cerrada':'activa';return {data:{ok:true}};}
   if(n==='bitacora_calculos_leer')return {data:[{usuario:'Oscar',valor_hora:2500,bonos:[],version:1,pago:btHistorial.find(x=>!x.anulado_en)||null}]};
   if(n==='bitacora_pago_marcar'){btHistorial.push({id:a.p_op,nombre:'Oscar',semana:a.p_semana,valor_hora:2500,bonos:[],segundos:a.p_segundos,total:5000,pagado_en:'2026-11-16T15:00:00Z'});return {data:{ok:true}};}
   if(n==='bitacora_pago_anular'){btHistorial.find(x=>x.id===a.p_id).anulado_en='2026-11-16T15:01:00Z';return {data:{ok:true}};}
   if(n==='bitacora_pagos_historial')return {data:btHistorial};
   return original(n,a);
  };goTab('bitacora');
 });
 await p.getByRole('button',{name:'Ⅱ Pausar',exact:true}).click();
 await expect(p.locator('.bt-marca')).toContainText('este tiempo no suma horas');
 await expect(p.locator('.bt-personas strong')).toHaveText('2 h 00 min');
 await p.getByRole('button',{name:'▶ Reanudar',exact:true}).click();
 await expect(p.locator('.bt-marca')).toContainText('Estás en jornada');
 await p.evaluate(()=>{state.who='Juan Marcos';mostrarApp();goTab('bitacora');});
 await p.setViewportSize({width:390,height:844});
 await p.getByRole('button',{name:'Ⅱ Pausar',exact:true}).click();
 await p.screenshot({path:'test-results/bitacora-pausa.png'});
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.getByRole('button',{name:'Terminar jornada',exact:true}).click();
 await expect(p.getByRole('button',{name:'Marcar entrada',exact:true})).toBeVisible();
 expect(await p.evaluate(()=>btAcciones)).toEqual(['pausa','reanudar','pausa','salida']);
 await p.setViewportSize({width:1280,height:900});
 await p.evaluate(()=>{state.who='Joaquin';mostrarApp();goTab('bitacora');});
 await p.getByRole('button',{name:'Marcar semana pagada',exact:true}).click();
 await expect(p.locator('.bt-pagado')).toContainText('Semana pagada');
 await expect(p.locator('.bt-pagado')).toContainText('5.000');
 await p.getByRole('button',{name:'Historial de pagos',exact:true}).click();
 await expect(p.locator('.bt-historial-pago')).toContainText('Pagada');
 await p.screenshot({path:'test-results/bitacora-pagos.png'});
 await p.getByRole('button',{name:'Cerrar historial'}).click();
 await p.getByRole('button',{name:'Volver a pendiente',exact:true}).click();
 await expect(p.locator('.bt-pago')).toContainText('Pendiente de pago');
 await p.getByRole('button',{name:'Historial de pagos',exact:true}).click();
 await expect(p.locator('.bt-historial-pago')).toContainText('Volvió a pendiente');
 await p.keyboard.press('Escape');await expect(p.locator('#bt-modal')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('bitácora reintenta una respuesta perdida con la misma operación',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{window.btOps=[];window.btActivo=false;const original=sb.rpc;sb.rpc=async(n,a)=>{
  if(n==='bitacora_leer')return {data:{ahora:'2026-11-16T15:00:00Z',semana:'2026-11-16',yo:{rol:'trabajador'},personas:[{user_id:'Oscar',nombre:'Oscar',segundos:0,segundos_cerrados:0,activa:btActivo?{id:'x',entrada:'2026-11-16T15:00:00Z'}:null}],jornadas:[],cambios:[]}};
  if(n==='bitacora_marcar'){btOps.push(a);btActivo=true;if(btOps.length===1)throw Error('Respuesta perdida');return {data:{ok:true}};}
  return original(n,a);
 };goTab('bitacora');});
 await p.getByRole('button',{name:'Marcar entrada',exact:true}).click();await expect(p.getByRole('button',{name:'Reintentar entrada',exact:true})).toBeVisible();
 await p.getByRole('button',{name:'Reintentar entrada',exact:true}).click();await expect(p.getByRole('button',{name:'Marcar salida',exact:true})).toBeVisible();
 expect(await p.evaluate(()=>btOps[0].p_op===btOps[1].p_op)).toBe(true);
 expect(s.errors).toEqual([]);await s.close();
});


test('Mover entrega conserva remito hecho y no reescribe productos ni preparación',async({browser})=>{
 const s=await setup(browser);s.db.pedidos[0].remito_hecho=true;
 const productos=structuredClone(s.db.pedidos[0].pedido_items),preparacion=structuredClone(s.db.prep_items);
 const p=await s.open('Oscar');await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();},s.db.pedidos);
 await p.evaluate(()=>moverEntregaPorArrastre('p1','manana'));
 await expect.poll(()=>s.db.pedidos[0].fecha_entrega).toBe('2026-11-17');
 await expect.poll(()=>p.evaluate(()=>state.pedidos.find(x=>x.id==='p1').remitoHecho)).toBe(true);
 expect(s.db.pedidos[0].remito_hecho).toBe(true);expect(s.db.pedidos[0].pedido_items).toEqual(productos);expect(s.db.prep_items).toEqual(preparacion);
 expect(s.writes.filter(w=>w.name==='pedido_mover_entrega').map(w=>w.args)).toEqual([{p_id:'p1',p_fecha:'2026-11-17',p_anterior:'2026-11-16'}]);
 await p.evaluate(()=>moverEntregaPorArrastre('p1','sinfecha'));await expect.poll(()=>s.db.pedidos[0].fecha_entrega).toBe(null);
 expect(s.db.pedidos[0].remito_hecho).toBe(true);expect(s.errors).toEqual([]);await s.close();
});

 test('Campanita despliega sin navegar, cierra afuera y Escape, y cabe en móvil',async({browser})=>{
  const s=await setup(browser);s.db.app_notas=[{id:'n1',cliente:'Cliente de prueba',texto:'Pasar a retirar el pago',fecha:'2026-11-16',estado:'pendiente',autor:'Oscar',version:1}];
  const p=await s.open('Oscar');await p.locator('#notas-bell').click();await expect(p.locator('#notas-popover')).toBeVisible();await expect(p.locator('#tab-reparto')).toHaveClass(/active/);
  await p.screenshot({path:'test-results/notificaciones-desplegable.png',animations:'disabled'});
  await p.keyboard.press('Escape');await expect(p.locator('#notas-popover')).toHaveCount(0);await expect(p.locator('#notas-bell')).toBeFocused();
  await p.locator('#notas-bell').click();await p.locator('#notas-bell').click();await expect(p.locator('#notas-popover')).toHaveCount(0);
  await p.setViewportSize({width:390,height:844});await p.locator('#notas-bell').click();
  const r=await p.locator('#notas-popover').boundingBox();expect(r.x).toBeGreaterThanOrEqual(0);expect(r.x+r.width).toBeLessThanOrEqual(390);expect(r.y+r.height).toBeLessThanOrEqual(844);
  await p.screenshot({path:'test-results/notificaciones-movil.png',animations:'disabled'});await p.mouse.click(5,800);await expect(p.locator('#notas-popover')).toHaveCount(0);expect(s.errors).toEqual([]);await s.close();
 });

test('Pagos proveedores: carga, errores, permisos y transferencia sin salir de la app',async({browser})=>{
 const s=await setup(browser),o=await s.open('Joaquin'),t=await s.open('Thiago'),m=await s.open('Mateo');
 await expect(m.locator('#pcNav [data-tab="pagos"]')).toBeHidden();await m.evaluate(()=>goTab('pagos'));await expect(m.locator('#tab-pagos')).not.toHaveClass(/active/);
 await o.locator('#pcNav [data-tab="pagos"]').click();expect(s.errors).toEqual([]);await o.getByRole('button',{name:'+ Cargar pago',exact:true}).click();
 await o.locator('#pgv-modal [name="proveedor"]').fill('Proveedor de prueba');await o.locator('#pgv-modal [name="importe"]').fill('123.456,78');
 s.failItem(true);await o.locator('#pgv-modal [type="submit"]').click();await expect(o.locator('#pgv-modal .pgv-error')).toContainText('Sin conexión');await expect(o.locator('#pgv-modal [name="proveedor"]')).toHaveValue('Proveedor de prueba');
 s.failItem(false);await o.locator('#pgv-modal [type="submit"]').click();await expect(o.locator('#pgv-modal')).toHaveCount(0);await expect(o.locator('.pgv-pago')).toContainText('123.456,78');await expect(o.locator('[data-pgv="transferir"]')).toBeVisible();
 await t.locator('#pcNav [data-tab="pagos"]').click();await expect(t.locator('.pgv-pago')).toContainText('Proveedor de prueba');await t.screenshot({path:'test-results/pagos-proveedores-pc.png',animations:'disabled'});
 await t.locator('[data-pgv="transferir"]').click();await expect(t.locator('.pgv-pago')).toHaveCount(0);await t.locator('[data-modo="transferido"]').click();await expect(t.locator('.pgv-pago')).toContainText('Pagado');await expect(t.locator('[data-pgv="editar"]')).toHaveCount(0);
 await t.setViewportSize({width:390,height:844});await t.screenshot({path:'test-results/pagos-proveedores-movil.png',animations:'disabled'});expect(await t.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await t.locator('[data-pgv="config"]').click();await expect(t.locator('[data-pgv="editar"]')).toBeVisible();await t.locator('[data-pgv="editar"]').click();await expect(t.locator('#pgv-modal input')).toHaveCount(3);await t.locator('#pgv-modal [name="importe"]').fill('200');await t.locator('#pgv-modal [type="submit"]').click();await expect(t.locator('.pgv-pago')).toContainText('200,00');await t.locator('[data-pgv="eliminar"]').click();await t.locator('#pgv-modal [type="submit"]').click();await t.locator('[data-modo="eliminados"]').click();await expect(t.locator('[data-pgv="restaurar"]')).toBeVisible();await t.locator('[data-pgv="restaurar"]').click();await expect(t.locator('.pgv-pago')).toHaveCount(0);expect(s.db.proveedores_pagos[0].importe).toBe('200');expect(s.errors).toEqual([]);await s.close();
});

test('Hoy se distingue del día elegido en pedidos, carga y llegadas',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{goTab('cargar');document.getElementById('n_fecha').value='2026-11-17';});
 await p.locator('#fechaPC').click();
 const actual=p.locator('#dias [aria-current=date]');
 await expect(actual).toHaveAttribute('data-fecha','2026-11-16');
 await expect(actual).toContainText('HOY');
 await expect(p.locator('#dias [aria-pressed=true]')).toHaveAttribute('data-fecha','2026-11-17');
 await p.screenshot({path:'test-results/hoy-carga.png',animations:'disabled'});
 await actual.click();await expect(p.locator('#n_fecha')).toHaveValue('2026-11-16');
 await p.locator('#fechaPC').click();await p.locator('#mesSig').click();await expect(p.locator('#dias [aria-current=date]')).toHaveCount(0);await p.keyboard.press('Escape');
 await p.evaluate(rows=>{state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos()},s.db.pedidos);
 await expect(p.locator('.cal-dia.es-hoy')).toHaveCount(1);
 await p.screenshot({path:'test-results/hoy-pedidos.png',animations:'disabled'});
 await p.setViewportSize({width:390,height:844});
 await p.locator('.cal-tira [data-dia="2026-11-17"]').click();
 await expect(p.locator('.cal-tira [aria-current=date]')).toContainText('HOY');
 await expect(p.locator('.cal-tira [aria-current=date]')).toHaveAttribute('aria-pressed','false');
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.screenshot({path:'test-results/hoy-pedidos-movil.png'});
 await p.setViewportSize({width:1440,height:1000});await p.evaluate(()=>goTab('llegadas'));
 await expect(p.locator('.cp-today')).toHaveCount(1);await p.screenshot({path:'test-results/hoy-llegadas.png'});
 await p.getByRole('button',{name:'Semana siguiente',exact:true}).click();await expect(p.locator('.cp-today')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('Llegadas: colores, proveedores guardados, productos y arrastre con recuperación',async({browser})=>{
 const s=await setup(browser);
 s.db.llegadas_proveedores=[{nombre:'Molino histórico'}];
 const p=await s.open('Oscar');await p.evaluate(()=>goTab('llegadas'));
 await p.getByRole('button',{name:'Nueva llegada',exact:true}).click();
 await p.getByLabel('Proveedor',{exact:true}).fill('hist');
 await p.locator('[data-proveedores]').getByRole('button',{name:'Molino histórico',exact:true}).click();
 await p.getByLabel('Agregar producto',{exact:true}).fill('mozz');
 await p.locator('[data-productos]').getByRole('button',{name:'Mozzarella',exact:true}).click();
 await p.getByLabel('Agregar producto',{exact:true}).fill('Producto especial');
 await p.locator('[data-productos]').getByRole('button',{name:'Agregar “Producto especial”',exact:true}).click();
 await expect(p.locator('.cp-product-row')).toHaveCount(2);
 await p.getByLabel('Cantidad de Mozzarella',{exact:true}).fill('2');
 await p.getByLabel('Medida de Mozzarella',{exact:true}).selectOption('caja');
 await p.getByLabel('Cantidad de Producto especial',{exact:true}).fill('0');
 await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();await expect(p.locator('.cp-form-error')).toContainText('mayor que cero');
 await p.getByLabel('Cantidad de Producto especial',{exact:true}).fill('3,5');
 await p.getByLabel('Medida de Producto especial',{exact:true}).selectOption('kg');
 await p.getByLabel('Agregar producto',{exact:true}).fill('mozz');await p.locator('[data-productos]').getByRole('button',{name:'Mozzarella',exact:true}).click();await expect(p.locator('.cp-product-row')).toHaveCount(2);
 await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();
 const card=p.locator('.cp-card');await expect(card).toHaveCount(1);
 expect(await card.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgb(255, 248, 223)');
 await card.getByRole('button',{name:'Recibido: Molino histórico',exact:true}).click();
 await expect(p.locator('.cp-dialog')).toHaveCount(0);
 await expect(card).toHaveClass(/cp-recibido/);await expect(card).not.toContainText('Recibido');
 await expect.poll(()=>card.evaluate(e=>getComputedStyle(e).backgroundColor)).toBe('rgb(230, 245, 235)');
 async function mover(dia){const a=await card.boundingBox(),b=await p.locator('.cp-day[data-dia="'+dia+'"]').boundingBox();await p.mouse.move(a.x+40,a.y+40);await p.mouse.down();await p.mouse.move(b.x+b.width/2,b.y+110,{steps:12});await p.mouse.up();await p.clock.runFor(450);}
 await mover('2026-11-18');await expect(p.locator('[data-dia="2026-11-18"] .cp-card')).toHaveClass(/cp-recibido/);
 await expect(p.locator('.cp-dialog')).toHaveCount(0);expect(s.db.proveedores_llegadas[0].detalle).toBe('2 cajas · Mozzarella\n3,5 kg · Producto especial');
 s.failItem(true);await mover('2026-11-19');await expect(p.locator('.cp-status')).toContainText('Sin conexión');
 await expect(p.locator('[data-dia="2026-11-18"] .cp-card')).toHaveCount(1);
 s.failItem(false);await mover('2026-11-19');await expect(p.locator('[data-dia="2026-11-19"] .cp-card')).toHaveCount(1);
 await card.getByRole('button',{name:'Recibido: Molino histórico',exact:true}).click();await expect(card).not.toHaveClass(/cp-recibido/);
 await expect(card.getByRole('button')).toBeEnabled();
 s.failItem(true);await card.getByRole('button').click();await expect(p.locator('.cp-status')).toContainText('Sin conexión');await expect(card).not.toHaveClass(/cp-recibido/);s.failItem(false);
 await p.screenshot({path:'test-results/llegadas-calendario.png'});
 const tablet=await s.open('Oscar',{width:820,height:1180},{hasTouch:true});await tablet.evaluate(()=>goTab('llegadas'));
 await tablet.locator('.cp-card').tap();await expect(tablet.locator('.cp-dialog')).toBeVisible();
 await expect(tablet.getByLabel('Cantidad de Mozzarella',{exact:true})).toHaveValue('2');
 await expect(tablet.getByLabel('Medida de Mozzarella',{exact:true})).toHaveValue('caja');
 await expect(tablet.getByLabel('Cantidad de Producto especial',{exact:true})).toHaveValue('3,5');
 await expect(tablet.getByLabel('Cantidad de Producto especial',{exact:true})).toHaveAttribute('inputmode','decimal');
 await tablet.getByLabel('Agregar producto',{exact:true}).fill('aceite');await tablet.locator('[data-productos]').getByRole('button',{name:'Aceite',exact:true}).tap();
 await expect(tablet.getByLabel('Medida de Aceite',{exact:true})).toHaveValue('caja');
 await tablet.getByRole('button',{name:'Quitar Aceite',exact:true}).tap();await expect(tablet.locator('.cp-product-row')).toHaveCount(2);
 await tablet.screenshot({path:'test-results/llegadas-editor-ipad.png'});
 await tablet.getByRole('button',{name:'Guardar llegada',exact:true}).tap();
 const a=await tablet.locator('.cp-card').boundingBox(),b=await tablet.locator('.cp-day[data-dia="2026-11-20"]').boundingBox();
 const cdp=await tablet.context().newCDPSession(tablet);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:a.x+40,y:a.y+40}]});await tablet.clock.runFor(280);
 await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:b.x+b.width/2,y:b.y+110}]});await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});await tablet.clock.runFor(450);
 await expect(tablet.locator('[data-dia="2026-11-20"] .cp-card')).toHaveCount(1);await expect(tablet.locator('.cp-dialog')).toHaveCount(0);
 expect(await tablet.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 expect(s.errors).toEqual([]);await s.close();
});

test('Llegadas: eliminar, error recuperable y deshacer con cantidades intactas',async({browser})=>{
 const s=await setup(browser);s.db.proveedores_llegadas=[{id:'l1',fecha:'2026-11-17',proveedor:'Molino',detalle:'12 cajas · Harina',recibido:true,version:1}];
 const p=await s.open('Oscar');await p.evaluate(()=>goTab('llegadas'));
 await p.locator('.cp-card').click();s.failItem(true);await p.getByRole('button',{name:'Eliminar llegada',exact:true}).click();
 await expect(p.locator('.cp-form-error')).toContainText('Sin conexión');await expect(p.getByRole('button',{name:'Eliminar llegada',exact:true})).toBeEnabled();
 s.failItem(false);await p.getByRole('button',{name:'Eliminar llegada',exact:true}).click();await expect(p.locator('.cp-dialog')).toHaveCount(0);await expect(p.locator('.cp-card')).toHaveCount(0);
 await p.getByRole('button',{name:'Esta semana',exact:true}).click();await expect(p.locator('.cp-card')).toHaveCount(0);
 await p.getByRole('button',{name:'Deshacer',exact:true}).click();await expect(p.locator('.cp-card')).toHaveClass(/cp-recibido/);await expect(p.locator('.cp-card')).toContainText('12 cajas · Harina');
 await p.setViewportSize({width:390,height:844});await p.locator('.cp-card').click();await expect(p.getByRole('button',{name:'Eliminar llegada',exact:true})).toBeVisible();
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);expect(s.errors).toEqual([]);await s.close();
});

test('Llegadas fijas: crear, mover solo una entrega, reintentar y detener desde PC y móvil',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{
  window.cpEscrituras=[];window.cpFija=null;window.cpExcepciones={};window.cpFalla=false;
  const original=sb.rpc;
  sb.rpc=async(n,a)=>{
   if(n==='proveedores_llegadas_leer'){
    const rows=cpFija?['2026-11-20','2026-11-27','2026-12-04'].filter(d=>!cpFija.hasta||d<=cpFija.hasta).map(d=>cpExcepciones[d]||{id:d,proveedor:cpFija.p_proveedor,detalle:cpFija.p_detalle,fecha:d,fecha_original:d,fija_id:cpFija.p_id,hora:cpFija.p_hora,version:0,fija_hasta:cpFija.hasta}):[];
    return {data:rows.filter(r=>!r.eliminado_en&&r.fecha>=a.p_desde&&r.fecha<=a.p_hasta)};
   }
   if(n==='proveedores_llegadas_fija_crear'){cpEscrituras.push({n,a});if(cpFalla)return {error:{message:'Sin conexión'}};cpFija=a;return {data:null};}
   if(n==='proveedores_llegadas_fija_activar'){cpFija.hasta=a.p_activo?null:'2026-11-16';window.cpFijos[0].hasta=cpFija.hasta;return {data:null};}
   if(n==='proveedores_llegadas_eliminar'){const r=cpExcepciones[a.p_original]||{id:a.p_id,proveedor:cpFija.p_proveedor,detalle:cpFija.p_detalle,fecha:a.p_original,fecha_original:a.p_original,fija_id:a.p_fija,version:0};r.eliminado_en=a.p_eliminar?'2026-11-16':null;r.version++;cpExcepciones[a.p_original]=r;return {data:{version:r.version}};}
   if(n==='proveedores_llegadas_fija_guardar'){cpEscrituras.push({n,a});cpExcepciones[a.p_original]={id:a.p_original,proveedor:a.p_proveedor,detalle:a.p_detalle,fecha:a.p_fecha,fecha_original:a.p_original,fija_id:a.p_fija,hora:a.p_hora,recibido:a.p_recibido,version:a.p_version+1};if(a.p_detener)cpFija.hasta=a.p_original;return {data:null};}
   return original(n,a);
  };window.cpFijos=[];const from=sb.from;sb.from=t=>t==='proveedores_llegadas_fijas'?{select(){return this;},order:async()=>({data:cpFijos})}:from(t);goTab('llegadas');
 });
 await p.getByRole('button',{name:'Nueva llegada',exact:true}).click();
 await p.getByLabel('Proveedor',{exact:true}).fill('Pan semanal');
 await p.locator('.cp-dialog [name="detalle"]').fill('10 cajas');
 await p.getByLabel('Agregar producto',{exact:true}).fill('Aceite');await p.locator('[data-productos]').getByRole('button',{name:'Aceite',exact:true}).click();await p.getByLabel('Cantidad de Aceite',{exact:true}).fill('12');
 await p.getByLabel('Fecha de llegada').fill('2026-11-20');
 await p.getByLabel('Repetir cada semana').check();
 await expect(p.locator('[data-repeticion]')).toContainText('viernes');
 await p.evaluate(()=>cpFalla=true);await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();
 await expect(p.locator('.cp-form-error')).toContainText('Sin conexión');
 await p.evaluate(()=>cpFalla=false);await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();
 await expect(p.locator('.cp-card')).toContainText('Fijo');
 expect(await p.evaluate(()=>cpFija.p_detalle)).toBe('12 cajas · Aceite\n10 cajas');
 expect(await p.evaluate(()=>cpEscrituras[0].a.p_id===cpEscrituras[1].a.p_id)).toBe(true);
 await p.locator('.cp-card').click();await p.getByRole('button',{name:'Eliminar llegada',exact:true}).click();await expect(p.locator('.cp-card')).toHaveCount(0);
 await p.getByRole('button',{name:'Semana siguiente',exact:true}).click();await expect(p.locator('.cp-card')).toHaveCount(1);
 await p.getByRole('button',{name:'Deshacer',exact:true}).click();await expect(p.locator('.cp-day[data-dia="2026-11-20"] .cp-card')).toHaveCount(1);
 const origen=await p.locator('.cp-card').boundingBox(),destino=await p.locator('.cp-day[data-dia="2026-11-19"]').boundingBox();
 await p.mouse.move(origen.x+35,origen.y+35);await p.mouse.down();await p.mouse.move(destino.x+destino.width/2,destino.y+100,{steps:12});await p.mouse.up();await p.clock.runFor(450);
 await expect(p.locator('.cp-day[data-dia="2026-11-19"] .cp-card')).toHaveCount(1);
 await p.locator('.cp-card').getByRole('button',{name:'Recibido: Pan semanal',exact:true}).click();await expect(p.locator('.cp-card')).toHaveClass(/cp-recibido/);
 await p.locator('.cp-card').click();await expect(p.getByLabel('Fecha de llegada')).toHaveValue('2026-11-19');
 await expect(p.getByLabel('Pedido recibido')).toHaveCount(0);await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();
 await expect(p.locator('.cp-card')).toHaveClass(/cp-recibido/);
 await expect(p.locator('.cp-day').nth(3).locator('.cp-card')).toContainText('Reprogramado');
 await expect(p.locator('.cp-day').nth(4).locator('.cp-card')).toHaveCount(0);
 await p.getByRole('button',{name:'Semana siguiente'}).click();
 await expect(p.locator('.cp-day').nth(4).locator('.cp-card')).toContainText('Pan semanal');
 await expect(p.locator('.cp-check')).toHaveCount(0);
 await p.setViewportSize({width:390,height:844});await p.locator('.cp-card').click();
 await expect(p.getByLabel('Fecha de llegada')).toHaveValue('2026-11-27');
 await expect(p.getByLabel('Dejar de repetir después de esta llegada')).toHaveCount(0);
 await p.screenshot({path:'test-results/llegadas-fijas-movil.png'});
 expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await p.getByRole('button',{name:'Guardar llegada',exact:true}).click();
 await p.evaluate(()=>cpFijos.push({id:cpFija.p_id,proveedor:cpFija.p_proveedor,inicio:cpFija.p_fecha,hora:cpFija.p_hora,hasta:null}));
 await p.getByRole('button',{name:'Pedidos fijos',exact:true}).click();
 await p.getByRole('switch',{name:'Pedido fijo de Pan semanal',exact:true}).click();await expect(p.getByRole('switch')).toHaveAttribute('aria-checked','false');
 await p.locator('.cp-fixed-dialog').getByRole('button',{name:'Cerrar',exact:true}).click();
 await p.getByRole('button',{name:'Semana siguiente'}).click();await expect(p.locator('.cp-card')).toHaveCount(0);
 await p.getByRole('button',{name:'Pedidos fijos',exact:true}).click();await p.getByRole('switch').click();await expect(p.getByRole('switch')).toHaveAttribute('aria-checked','true');await p.locator('.cp-fixed-dialog').getByRole('button',{name:'Cerrar',exact:true}).click();await expect(p.locator('.cp-card')).toHaveCount(1);
 expect(s.errors).toEqual([]);await s.close();
});

test('Llegadas de proveedores: semana laborable para Oscar, Joaquín y Thiago',async({browser})=>{
 const s=await setup(browser);
 s.db.proveedores_llegadas=[{id:'l1',fecha:'2026-11-17',proveedor:'Proveedor de ejemplo',detalle:'Harina',hora:'10:00',recibido:false,version:1}];
 for(const who of ['Oscar','Joaquin','Thiago','Juan Marcos','Mateo']){
   const p=await s.open(who);
   const boton=p.locator('#pcNav [data-tab="llegadas"]');
   if(['Oscar','Joaquin','Thiago'].includes(who)){
     await boton.click();await expect(p.locator('.cp-day')).toHaveCount(5);
     await expect(p.locator('.cp-card')).toContainText('Proveedor de ejemplo');
     await p.getByRole('button',{name:'Semana siguiente'}).click();await expect(p.locator('.cp-empty')).toHaveCount(5);
     await p.getByRole('button',{name:'Esta semana'}).click();await expect(p.locator('.cp-card')).toHaveCount(1);
     await p.setViewportSize({width:390,height:844});await p.locator('#bottomNav .nav-mas').click();await expect(p.locator('#bottomNav [data-tab="llegadas"]')).toBeVisible();
     expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
   }else{
     await expect(boton).toBeHidden();await p.evaluate(()=>goTab('llegadas'));await expect(p.locator('#tab-llegadas')).toBeHidden();
   }
 }
 expect(s.errors).toEqual([]);await s.close();
});

test('editar pedidos usa los controles de carga y conserva los renglones originales en PC y celular',async({browser})=>{
 const s=await setup(browser);
 try {
  for(const width of [1440,390]){
   const p=await s.open('Oscar',{width,height:900});
   await p.evaluate(rows=>{
    state.pedidos=rows.map(mapPedido_);goTab('pedidos');renderPedidos();
    document.getElementById('n_cliente').value='Borrador de carga';
    const rpc=sb.rpc;sb.rpc=(name,args)=>{
     if(name==='pedido_guardar_turno'){window.cambioDePrueba=args;return Promise.resolve({data:{ok:true}});}
     return rpc(name,args);
    };
   },s.db.pedidos.filter(x=>!x.eliminado_en));
   const modal=p.locator('#pedidoModal');
   await p.locator('#pedidosList [data-pid=p1]').first().click();
   await p.getByRole('button',{name:'Editar pedido',exact:true}).click();
   await expect(modal.locator('#p_extras')).toBeHidden();
   if(width===1440){
    await modal.locator('#p_fechaPC').click();await expect(modal.locator('#p_almanaque')).toBeVisible();
    await modal.locator('#p_quitarFecha').click();
   }
   await modal.getByRole('button',{name:'Mañana',exact:true}).click();
   const tarjeta=modal.locator('.form-card');
   for(const turno of ['', 'manana', 'tarde']){
    await modal.locator('#p_turno').selectOption(turno);
    await expect(tarjeta).toHaveCSS('--fondo-pedido','#edf1f5');
    await expect(tarjeta).toHaveCSS('background-color','rgb(237, 241, 245)');
   }
   await modal.locator('#p_retiro').check();await expect(modal.locator('#p_turno')).toBeHidden();
   await expect(tarjeta).toHaveCSS('--fondo-pedido','#edf1f5');
   await expect(tarjeta).toHaveCSS('border-top-color','rgb(113, 131, 153)');
   await modal.locator('#p_extrasBtn').click();await modal.locator('#p_notas').fill('Cambio de prueba');
   await modal.getByRole('button',{name:'Guardar cambios'}).click();
   await expect.poll(()=>p.evaluate(()=>window.cambioDePrueba?.p.notas)).toBe('Cambio de prueba');
   expect(await p.evaluate(()=>window.cambioDePrueba.its.map(it=>it.id))).toEqual(s.db.pedidos[0].pedido_items.map(it=>it.id));
   expect(await p.locator('#n_cliente').inputValue()).toBe('Borrador de carga');
  }
  expect(s.errors).toEqual([]);
 } finally {await s.close();}
});

test('calendario: sin fecha se arrastra, el atraso se reprograma y el filtro activa el fondo',async({browser})=>{
 const s=await setup(browser);
 try{
  s.db.pedidos[0].fecha_entrega=null;s.db.pedidos[1].fecha_entrega='2026-11-14';
  s.db.pedidos[0].fecha='2026-11-15';
  s.db.pedidos.push(pedido('p6','Cliente de prueba',{fecha:'2026-11-13',fecha_entrega:null}));
  const p=await s.open('Oscar');await irAPedidos(p,s);
  const cal=p.locator('.calendario');await expect(cal.locator('.cal-dia')).toHaveCount(7);
  const libre=cal.locator('.cal-pendiente[data-pid=p1]');
  const aviso=cal.locator('#sinFechaTitulo');
  await expect(aviso).toHaveText('2 pedidos sin fecha');
  const primero=cal.locator('.cal-pendiente').first();
  await expect(primero).toContainText('Hace 3 días');
  await primero.dragTo(cal.locator('.cal-dia.es-hoy .cal-dia-cab'));
  await expect(aviso).toHaveText('1 pedido sin fecha');
  await expect(libre).toContainText('Desde ayer');
  await expect(libre).toContainText('Mozzarella');
  await libre.dragTo(cal.locator('.cal-dia[data-cal-drop="2026-11-17"] .cal-dia-cab'));
  await expect.poll(()=>s.db.pedidos[0].fecha_entrega).toBe('2026-11-17');
  await expect(aviso).toHaveCount(0);
  await expect(cal.locator('.cal-sinfecha')).toBeHidden();
  const dia=cal.locator('.cal-dia[data-cal-drop="2026-11-17"]');
  const origen=await dia.locator('[data-pid=p1] .oc-main').boundingBox();
  await p.mouse.move(origen.x+5,origen.y+5);await p.mouse.down();await p.mouse.move(origen.x+18,origen.y+5,{steps:4});
  const destino=dia.locator('.cal-destino[data-turno=tarde]');await expect(destino).toBeVisible();
  const rect=await destino.boundingBox();await p.mouse.move(rect.x+8,rect.y+8,{steps:5});await p.mouse.up();
  await expect.poll(()=>s.db.pedidos[0].turno).toBe('tarde');
  await cal.locator('[data-pid=p2] .cal-atrasado').click();
  await p.locator('#calResolver [value=mover]').click();
  await expect.poll(()=>s.db.pedidos[1].fecha_entrega).toBe('2026-11-16');
  await p.locator('[data-tipo=reparto]').click();await expect(p.locator('#tab-pedidos')).toHaveClass(/cal-reparto/);
  await cal.locator('[data-paso="1"]').click();await cal.locator('#calHoy').click();
  await expect(cal.locator('.cal-dia.es-hoy')).toHaveAttribute('data-cal-drop','2026-11-16');
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Oscar a 1360 × 768: navegación, tarjetas por día y acceso a todas sus secciones',async({browser})=>{
 const s=await setup(browser);enCola(s,'por_preparar');
 const p=await s.open('Oscar',{width:1360,height:768}),nav=p.locator('#pcNav'),mas=nav.getByRole('button',{name:'Más',exact:true});
 await expect(nav.locator('button:visible')).toHaveCount(4);
 const altos=await nav.locator('button:visible').evaluateAll(bs=>bs.map(b=>Math.round(b.getBoundingClientRect().top)));
 expect(new Set(altos).size).toBe(1);
 await expect(p.locator('.rv-oficina [data-stage="preparando"]')).toBeVisible();
 await mas.click();await expect(mas).toHaveAttribute('aria-expanded','true');await p.keyboard.press('Escape');await expect(mas).toBeFocused();
 await mas.click();await p.locator('#appTitle').click();await expect(mas).toHaveAttribute('aria-expanded','false');
 await mas.click();await nav.locator('[data-tab="llegadas"]').click();await expect(p.locator('#tab-llegadas')).toHaveClass(/active/);
 await expect(mas).toHaveAttribute('aria-expanded','false');
 await irAPedidos(p,s);
 await p.getByRole('button',{name:'Día',exact:true}).click();await expect(p.locator('.cal-dia:visible')).toHaveCount(1);
 await expect(p.locator('.cal-tira button:visible')).toHaveCount(7);
 await p.locator('.cal-tira button').nth(1).click();await expect(p.locator('.cal-tira button').nth(1)).toHaveAttribute('aria-pressed','true');
 await p.getByRole('button',{name:'Semana',exact:true}).click();await expect(p.locator('.cal-dia:visible')).toHaveCount(7);
 await mas.click();await p.screenshot({path:'test-results/escritorio-1360.png'});
 for(const width of [800,390,1920]){
  await p.setViewportSize({width,height:768});
  expect(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const menu=p.locator(width<768?'#bottomNav':'#pcNav');
  if(width<1440){
    const trigger=menu.locator('.nav-mas');if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click();
  }
  const llegada=menu.locator('[data-tab="llegadas"]');await expect(llegada).toBeInViewport();
  await llegada.click();await expect(p.locator('#tab-llegadas')).toHaveClass(/active/);
 }
 expect(s.errors).toEqual([]);await s.close();
});

test('Pago en el detalle de reparto y botón centrado de retiro con respuesta inmediata',async({browser})=>{
 const s=await setup(browser);
 try{
  s.db.pedidos[1].fecha_entrega=null;
  s.db.pedidos[4].fecha_despacho='2026-11-16';
  s.db.pedidos.push(pedido('p6','Retiro sin fecha',{retiro:true,fecha_entrega:null}));
  const pc=await s.open('Oscar',{width:1360,height:768});await irAPedidos(pc,s);
  const lista=pc.locator('#pedidosList');
  await expect(lista.locator('[data-pago-pedido="p1"],[data-pago-pedido="p2"]')).toHaveCount(0);
  await lista.locator('[data-pid="p1"] .oc-main').click();
  const pagoDetalle=pc.locator('#detailModal [data-pago-pedido="p1"]');
  await pagoDetalle.click();await expect(pagoDetalle).toHaveAttribute('aria-pressed','true');
  await expect.poll(()=>s.db.pedidos[0].pago_confirmado).toBe(true);
  expect(s.db.pedidos[0].estado).toBe('Pendiente');
  await pc.evaluate(()=>closeModal('detailModal'));
  await lista.locator('.prog-notice').click();
  await expect(lista.locator('[data-pago-pedido="p5"]')).toHaveCount(0);
  await lista.locator('[data-pid="p5"] .oc-main').click();
  await pc.locator('#detailModal [data-pago-pedido="p5"]').click();
  await expect.poll(()=>s.db.pedidos[4].pago_confirmado).toBe(true);
  expect(s.db.pedidos[4].estado).toBe('Despachado');
  await pc.evaluate(()=>closeModal('detailModal'));
  const centrado=async(card)=>{
   const boton=card.locator('.pago-pedido'),caja=await card.boundingBox(),b=await boton.boundingBox();
   expect(Math.abs(caja.x+caja.width/2-b.x-b.width/2)).toBeLessThan(2);
   if(await boton.getAttribute('aria-pressed')==='false'){
    const icono=boton.locator('.pago-moneda');
    await expect(icono).toHaveCSS('color','rgb(170, 48, 48)');
    const signo=await icono.locator('path').boundingBox();
    expect(Math.abs(signo.x+signo.width/2-b.x-b.width/2)).toBeLessThan(1);
    expect(Math.abs(signo.y+signo.height/2-b.y-b.height/2)).toBeLessThan(1);
   }else{
    await expect(boton).toHaveCSS('background-color','rgb(23, 103, 78)');
    await expect(boton.locator('.pago-confirmado')).toHaveCSS('color','rgb(255, 255, 255)');
   }
  };
  await centrado(lista.locator('.cal-dia [data-pid="p3"]'));
  await centrado(lista.locator('.cal-pendiente[data-pid="p6"]'));

  const movil=await s.open('Thiago',{width:390,height:844});await irAPedidos(movil,s);
  const card=movil.locator('.cal-dia [data-pid="p3"]'),boton=card.locator('.pago-pedido');
  const reparto=movil.locator('.cal-dia [data-pid="p1"]');
  await expect(reparto.locator('.pago-pedido')).toHaveCount(0);
  await reparto.locator('.blk-cliente').click();
  await expect(movil.locator('#detailModal [data-pago-pedido="p1"]')).toHaveAttribute('aria-pressed','true');
  await movil.evaluate(()=>closeModal('detailModal'));
  await expect(boton.locator('.pago-moneda')).toBeVisible();
  await expect(boton.locator('.pago-confirmado')).toBeHidden();
  await centrado(card);
  await movil.evaluate(()=>{
   const db=window.__db;window.escriturasPago=0;
   window.__db=q=>{
    if(q.value?.pago_confirmado===undefined)return db(q);
    window.escriturasPago++;
    return new Promise(resolve=>{window.resolverPago=ok=>resolve(ok?db(q):{error:{message:'Sin conexión'}});});
   };
  });
  await boton.click();await expect(boton.locator('.pago-confirmado')).toBeVisible();
  await expect(boton).toHaveAttribute('aria-busy','true');await centrado(card);
  await expect(movil.locator('#detailModal')).not.toHaveClass(/open/);
  await boton.dispatchEvent('click');
  expect(await movil.evaluate(()=>window.escriturasPago)).toBe(1);
  await movil.evaluate(()=>renderListaPedidos());await expect(boton).toHaveAttribute('aria-pressed','true');
  await card.locator('.blk-cliente').click();
  const detalle=movil.locator('#detailModal [data-pago-pedido="p3"]');
  await expect(detalle).toHaveAttribute('aria-pressed','true');
  await movil.evaluate(()=>window.resolverPago(true));await expect(detalle).toBeEnabled();
  expect(s.db.pedidos[2].pago_confirmado).toBe(true);
  await detalle.click();await expect(detalle).toHaveAttribute('aria-pressed','false');
  await movil.evaluate(()=>window.resolverPago(false));
  await expect(movil.locator('#toast')).toContainText('No se pudo guardar el pago');
  await expect(detalle).toHaveAttribute('aria-pressed','true');await expect(boton).toHaveAttribute('aria-pressed','true');
  await detalle.click();await movil.evaluate(()=>window.resolverPago(true));
  await expect.poll(()=>s.db.pedidos[2].pago_confirmado).toBe(false);
  await expect(boton).toHaveAttribute('aria-pressed','false');
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Pedidos permite elegir Día y Semana a cualquier ancho',async({browser})=>{
 const s=await setup(browser);
 try{
  const p=await s.open('Oscar',{width:320,height:768});await irAPedidos(p,s);
  const dia=p.getByRole('button',{name:'Día',exact:true});
  const semana=p.getByRole('button',{name:'Semana',exact:true});
  const visibles=p.locator('.cal-dia:visible');
  await expect(dia).toHaveAttribute('aria-pressed','true');
  await p.getByRole('button',{name:'Semana siguiente'}).click();
  await p.locator('.cal-tira button').nth(3).click();
  const fecha=await visibles.getAttribute('data-cal-drop');
  for(const width of [320,390,768,1099,1100,1360,1440,1920,390]){
   await p.setViewportSize({width,height:768});
   await expect(dia).toBeVisible();await expect(semana).toBeVisible();
   await expect(visibles).toHaveCount(1);await expect(visibles).toHaveAttribute('data-cal-drop',fecha);
   await semana.click();await expect(semana).toHaveAttribute('aria-pressed','true');
   await expect(visibles).toHaveCount(7);await expect(p.locator('.cal-dia-cab:visible')).toHaveCount(7);
   for(const selector of ['.cal-cab','.cal-nav-semana','.cal-grilla']){
    const cabe=await p.locator(selector).evaluate(el=>el.scrollWidth<=el.clientWidth+1 && el.getBoundingClientRect().right<=innerWidth+1);
    expect(cabe,selector+' a '+width+' px').toBe(true);
   }
   await dia.click();await expect(p.locator('.cal-tira button:visible')).toHaveCount(7);
  }
  await semana.click();await p.setViewportSize({width:1920,height:1080});
  await expect(visibles).toHaveCount(7);await expect(semana).toHaveAttribute('aria-pressed','true');
  expect(s.errors).toEqual([]);
 }finally{await s.close();}
});

test('Pedidos por día centra el panel y cada fila, incluso con un único pedido',async({browser})=>{
 const s=await setup(browser);
 try{
  s.db.pedidos=Array.from({length:6},(_,i)=>pedido('p'+(i+10),'Prueba '+(i+1),{turno:i<5?'manana':'tarde'}));
  const p=await s.open('Oscar',{width:1360,height:768});await irAPedidos(p,s);
  const panel=p.locator('#tab-pedidos'),anchoSemana=(await panel.boundingBox()).width;
  await p.getByRole('button',{name:'Día',exact:true}).click();
  const caja=await panel.boundingBox(),anchoUtil=await p.evaluate(()=>document.documentElement.clientWidth);
  expect(caja.width).toBeLessThan(anchoSemana);expect(Math.abs(caja.x+caja.width/2-anchoUtil/2)).toBeLessThan(2);
  for(const turno of ['manana','tarde']){
   const tarjetas=p.locator('.cal-dia.seleccionado .cal-turno[data-turno="'+turno+'"] > .cal-pedido');
   const filas=await tarjetas.evaluateAll(els=>{
    const grupos=new Map();
    for(const el of els){
     const r=el.getBoundingClientRect(),y=Math.round(r.top);
     if(!grupos.has(y))grupos.set(y,[]);
     grupos.get(y).push({left:r.left,right:r.right});
    }
    return [...grupos.values()];
   });
   expect(filas.map(f=>f.length)).toEqual(turno==='manana'?[3,2]:[1]);
   for(const fila of filas)expect(Math.abs((fila[0].left+fila.at(-1).right)/2-anchoUtil/2)).toBeLessThan(2);
  }
  await p.screenshot({path:'test-results/pedidos-dia-centrado.png'});
  await p.getByRole('button',{name:'Semana',exact:true}).click();
  expect((await panel.boundingBox()).width).toBe(anchoSemana);
 }finally{await s.close();}
});

test('búsqueda de pedidos: historial paginado, sugerencias exactas y escritura sin repintar otras vistas',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar',{width:1360,height:768});
 await p.evaluate(()=>{
  goTab('pedidos');historialCargado=true;
  state.clientes=[{n:"Mercado D'Elía"}];state.products=[{n:'Arroz',u:'kg'}];
  state.pedidos=Array.from({length:95},(_,i)=>({
   id:'busca-'+i,cliente:i===94?'Otro cliente':"Mercado D'Elía",fecha:'2026-09-01',fechaEntrega:'2026-09-01',
   fechaDespacho:'2026-09-01',estado:i<63?'Despachado':'Cancelado',turno:'',retiro:false,
   quien:'Oscar',items:[{prod:i===94?"Mercado D'Elía":i===93?'Arroz integral':'Arroz',qty:1}]
  }));
  renderPedidos();window.repintados={resultados:0,stock:0,reparto:0};
  const lista=renderListaPedidos,stock=renderComprometido,reparto=renderReparto;
  renderListaPedidos=()=>{repintados.resultados++;lista();};
  renderComprometido=()=>{repintados.stock++;stock();};renderReparto=()=>{repintados.reparto++;reparto();};
  const input=document.querySelector('.pc-only.pedido-search input');
  input.focus();for(const c of 'mercado'){input.value+=c;input.dispatchEvent(new Event('input',{bubbles:true}));}
 });
 const raiz=p.locator('#pedidosList'),campo=p.locator('.pedido-search input:visible');
 await expect(raiz.locator('[data-pid]')).toHaveCount(40);
 expect(await p.evaluate(()=>repintados)).toEqual({resultados:1,stock:0,reparto:0});
 await expect(raiz.locator('.prog-notice .pn-n')).toHaveText('63');
 await expect(raiz.locator('.archived-notice')).toContainText('32 cancelados');
 const desp=raiz.getByRole('group',{name:'Páginas de despachados'});
 for(let i=0;i<3;i++)await desp.getByRole('button',{name:'Página siguiente de despachados'}).click();
 await expect(raiz.locator('[data-pid="busca-62"]')).toHaveCount(1);
 await expect(desp).toContainText('61–63 de 63');await expect(desp.getByRole('button',{name:/siguiente/})).toBeDisabled();
 // Dejar terminar el cierre por blur al pasar del campo a los botones de paginación.
 await p.clock.runFor(250);
 await campo.fill('Mercado D');
 await p.locator('.pedido-search:visible .ac-item').filter({hasText:'Cliente'}).click();
 await expect(raiz.locator('.filtro-tag')).toContainText("Solo cliente: Mercado D'Elía");
 await expect(raiz.locator('.archived-notice')).toContainText('31 cancelados');await expect(desp).toContainText('1–20 de 63');
 await p.setViewportSize({width:390,height:844});
 await expect(campo).toHaveValue("Mercado D'Elía");
 await campo.fill('arr');await p.locator('.pedido-search:visible .ac-item').filter({hasText:'Producto'}).click();
 await expect(raiz.locator('.filtro-tag')).toContainText('Solo producto: Arroz');
 await expect(raiz.locator('.archived-notice')).toContainText('30 cancelados');
 await campo.fill('pendiente de borrar');await p.locator('.pedido-search:visible .search-clear').click();
 await p.clock.runFor(200);await expect(raiz.locator('.filtro-tag,.prog-notice,.archived-notice')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});
test('guardar pedidos nuevos y editar dirección no abre confirmación de pin',async({browser})=>{
 const s=await setup(browser),p=await s.open('Oscar');
 await p.evaluate(()=>{window.direccionesEnviadas=[];const rpc=sb.rpc;sb.rpc=(n,a)=>{if(n==='pedido_guardar_destino'||n==='pedido_guardar_turno'){window.direccionesEnviadas.push(a);return Promise.resolve({data:{ok:true,id:a.p.id}});}return rpc(n,a);};
  state.clientes=[{n:'Almacén del Centro',d:'San Martín 123'}];goTab('cargar');document.getElementById('n_cliente').value='Almacén del Centro';document.getElementById('n_direccion').value='Otra calle 200';
  document.getElementById('n_fecha').value='2026-11-16';addItemRowWith('cargar',{prod:'Mozzarella',qty:2});submitCargarPedido();});
 await expect.poll(()=>p.evaluate(()=>window.direccionesEnviadas.length)).toBe(1);await expect(p.locator('.uc-dialog')).toHaveCount(0);
 expect(await p.evaluate(()=>window.direccionesEnviadas[0].p.destino.direccion)).toBe('Otra calle 200');
 await p.evaluate(row=>{state.pedidos=[mapPedido_(row)];openPedidoEdit(row.id);},s.db.pedidos[0]);
 await p.locator('#pedidoModal').getByRole('button',{name:'Dirección y observación',exact:true}).click();
 await p.locator('#p_direccion').fill('Tercera calle 300');await p.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await expect.poll(()=>p.evaluate(()=>window.direccionesEnviadas.length)).toBe(2);await expect(p.locator('.uc-dialog')).toHaveCount(0);
 expect(await p.evaluate(()=>window.direccionesEnviadas[1].p.destino.direccion)).toBe('Tercera calle 300');
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta por turnos: solo EN REPARTO, borradores separados y bloqueo de preparación',async({browser})=>{
 const A='51000000-0000-0000-0000-00000000000a',B='51000000-0000-0000-0000-00000000000b';const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'Calle 1',latitud:-31.64,longitud:-60.70,eliminado_en:null},{id:B,nombre:'La Esquina',direccion:'Calle 2',latitud:-31.65,longitud:-60.72,eliminado_en:null}];
 s.db.pedidos=[pedido('p1','Almacén del Centro',{turno:'manana'}),pedido('p2','La Esquina',{turno:'manana'}),pedido('p3','Almacén del Centro',{turno:'tarde'}),pedido('p4','La Esquina',{turno:''})];
 s.db.prep_cola=[{pedido_id:'p1',etapa:'preparando',version:1},{pedido_id:'p3',etapa:'listo',version:1},{pedido_id:'p4',etapa:'por_preparar',version:1}];s.db.rutas_turno=[];
 const o=await s.open('Oscar');await abrirMapa(o);const rm=o.locator('#rm-raiz');
 const pin=n=>rm.locator(`.leaflet-marker-icon[title="${n}"]`);
 await expect(pin('La Esquina')).toHaveCount(0);await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await pin('Almacén del Centro').click();await expect(rm.locator('.rm-parada')).toHaveCount(1);
 await rm.getByRole('combobox',{name:'Turno de la ruta'}).selectOption('tarde');await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await pin('Almacén del Centro').click();await rm.getByRole('button',{name:'Guardar ruta'}).click();await expect(rm.locator('.rm-estado')).toContainText('Guardada');
 await rm.getByRole('combobox',{name:'Turno de la ruta'}).selectOption('manana');await expect(rm.locator('.rm-parada')).toHaveCount(1);
 await rm.getByRole('button',{name:'Guardar ruta'}).click();await expect(rm.locator('.rm-estado')).toContainText('Guardada');
 expect(s.db.rutas_turno.map(r=>r.turno).sort()).toEqual(['manana','tarde']);
 const m=await s.open('Mateo',{width:390,height:844},{hasTouch:true});await m.getByRole('button',{name:'Mi ruta',exact:true}).click();const rr=m.locator('.rr');
 await expect(rr.locator('.rr-preparando')).toContainText('Todavía está en preparación');await expect(rr.locator('[data-rr="entregar"]')).toHaveCount(0);
 await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).tap();await expect(rr.locator('.rr-actual')).toContainText('Pedido en preparación');
 expect(s.db.pedidos[0].estado).toBe('Pendiente');await expect(rr.locator('[data-rr="entregar"]')).toHaveCount(0);
 await rr.getByRole('button',{name:'Turno tarde',exact:true}).tap();await expect(rr.getByRole('button',{name:'LLEGUÉ',exact:true})).toBeVisible();
 await rr.getByRole('button',{name:'Sin turno',exact:true}).tap();await expect(rr.locator('.rr-actual')).toContainText('Sin ruta en este turno');
 await rr.getByRole('button',{name:'Turno mañana',exact:true}).tap();await expect(rr.locator('.rr-actual')).toContainText('YA ESTÁS ACÁ');
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta móvil: botones grandes, llegada con reintento y pantalla estable al sincronizar',async({browser})=>{
 test.setTimeout(60000);
 for(const width of [320,390,820,1440]){
  const s=await setup(browser),A='52000000-0000-0000-0000-00000000000a';
  s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 123',latitud:-31.64,longitud:-60.70,eliminado_en:null}];
  s.db.pedidos=[pedido('p1','Almacén del Centro',{estado:'Despachado',turno:'manana',productos:[{id:1,producto:'Pan Liso Clásico XL Kalis',cantidad:3,medida:'caja'},{id:2,producto:'Queso sustituto',cantidad:1,medida:'unidad',peso:3.5,sustituto_de:'Tybo'},{id:3,producto:'Panceta',cantidad:19,medida:'kg'}]})];
  s.db.rutas_turno=[{fecha:'2026-11-16',turno:'manana',paradas:[A],version:1}];
  const m=await s.open('Mateo',{width,height:width===320?568:844},{hasTouch:width<=820});m.setDefaultTimeout(5000);await m.getByRole('button',{name:'Mi ruta',exact:true}).click();const rr=m.locator('.rr');
  await expect(rr.getByRole('button',{name:'LLEGUÉ',exact:true})).toBeVisible();expect((await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).boundingBox()).height).toBeGreaterThanOrEqual(70);
  if(width===390)await m.screenshot({path:'test-results/ruta-movil-llegue.png',animations:'disabled'});
  s.failItem(true);await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).click();await expect(rr.locator('.rr-alerta')).toContainText('No se guardó la llegada');
  s.failItem(false);await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).click();await expect(rr.locator('.rr-actual')).toContainText('Para bajar');
  await expect(rr.locator('.rr-productos li')).toHaveCount(3);await expect(rr.locator('.rr-productos')).toContainText('En lugar de Tybo');await expect(rr.locator('.rr-productos')).toContainText('3,5 kg');
  await rr.locator('[data-rr="producto"]').nth(1).click();await expect(rr.locator('[data-rr="producto"]').nth(1)).toHaveAttribute('aria-pressed','true');
  await rr.getByRole('button',{name:'Transferencia',exact:true}).click();
  const top=await rr.locator('.rr-panel').evaluate(e=>e.scrollTop);await s.emit('ruta_entregas');
  await expect(rr.getByRole('button',{name:'Transferencia',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(rr.locator('[data-rr="producto"]').nth(1)).toHaveAttribute('aria-pressed','true');expect(await rr.locator('.rr-panel').evaluate(e=>e.scrollTop)).toBe(top);
  for(const name of ['Efectivo','Transferencia','No cobrado','Entregado → Siguiente']){
   const b=rr.getByRole('button',{name,exact:true});await b.scrollIntoViewIfNeeded();const box=await b.boundingBox();expect(box.height).toBeGreaterThanOrEqual(56);expect(box.x).toBeGreaterThanOrEqual(0);expect(box.x+box.width).toBeLessThanOrEqual(width);
  }
  expect(await rr.evaluate(e=>e.scrollWidth)).toBeLessThanOrEqual(width);
  if(width===390){await rr.locator('.rr-panel').evaluate(e=>e.scrollTop=180);await m.screenshot({path:'test-results/ruta-movil-descarga.png',animations:'disabled'});}
  await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-avance')).toContainText('1/1');
  await rr.getByRole('button',{name:'Cerrar mi ruta'}).click();await expect(m.locator('body')).not.toHaveClass(/rr-abierto/);
  expect(s.errors).toEqual([]);await s.close();
 }
});

function prepararRuta(s){
 s.db.pedidos.forEach(p=>p.turno='manana');
 s.db.prep_cola=s.db.pedidos.filter(p=>p.estado==='Pendiente').map(p=>({pedido_id:p.id,etapa:'preparando',version:1}));
 (s.db.rutas_turno||[]).forEach(r=>r.turno='manana');
}
async function abrirMapa(p,ruta=true){
 const nav=p.locator(p.viewportSize().width<768?'#bottomNav':'#pcNav'),b=nav.locator('[data-tab="mapa"]');
 if(!await b.isVisible())await nav.getByRole('button',{name:'Más',exact:true}).click();
 await b.click();await expect(p.locator('#rm-raiz')).toBeVisible();
 if(ruta){await p.locator('#rm-raiz').getByRole('checkbox',{name:'En reparto',exact:true}).check();await p.locator('#rm-raiz').getByRole('combobox',{name:'Turno de la ruta'}).selectOption('manana');}
}

test('Mapa separado: filtros por pedido, día y turno; solo En reparto habilita armar',async({browser})=>{
 const s=await setup(browser),names=['Mañana','Tarde','Sin turno','Mañana siguiente','Sin pedido','Ya entregado'];
 s.db.clientes=names.map((nombre,i)=>({id:`60000000-0000-0000-0000-00000000000${i}`,nombre,direccion:`Calle ${i}`,latitud:-31.64+i*.004,longitud:-60.70,eliminado_en:null}));
 s.db.pedidos=[pedido('p1',names[0],{turno:'manana'}),pedido('p2',names[1],{turno:'tarde'}),pedido('p3',names[2],{turno:''}),pedido('p4',names[3],{turno:'manana',fecha_entrega:'2026-11-17'}),pedido('p5',names[5],{turno:'manana',estado:'Despachado'})];
 s.db.prep_cola=[{pedido_id:'p1',etapa:'preparando',version:1}];s.db.rutas_turno=[];
 const o=await s.open('Oscar');await abrirMapa(o,false);const rm=o.locator('#rm-raiz'),select=rm.getByRole('combobox',{name:'Turno de la ruta'}),pin=n=>rm.locator(`.leaflet-marker-icon[title="${n}"]`);
 await expect(o.locator('#tab-mapa')).toHaveClass(/active/);await expect(o.locator('#pcNav')).toBeVisible();
 await expect(pin('Sin pedido')).toHaveCount(0);await expect(pin('Mañana siguiente')).toHaveCount(0);await expect(rm.locator('.rm-pin:not(.rm-pin-deposito)')).toHaveCount(4);
 await select.selectOption('tarde');await expect(rm.locator('.rm-pin:not(.rm-pin-deposito)')).toHaveCount(1);await expect(pin('Tarde')).toBeVisible();
 await select.selectOption('');await expect(pin('Sin turno')).toBeVisible();await expect(pin('Tarde')).toHaveCount(0);
 await select.selectOption('manana');await rm.getByRole('checkbox',{name:'Para hoy'}).uncheck();await expect(pin('Mañana siguiente')).toBeVisible();await expect(pin('Ya entregado')).toHaveCount(0);
 await rm.getByRole('checkbox',{name:'Solo con pedido'}).uncheck();await expect(pin('Sin pedido')).toBeVisible();
 await pin('Mañana').click();await expect(rm.locator('.rm-parada')).toHaveCount(0);await expect(rm.getByRole('button',{name:'Guardar ruta'})).toHaveCount(0);
 await rm.getByRole('checkbox',{name:'Para hoy'}).check();await rm.getByRole('checkbox',{name:'En reparto',exact:true}).check();
 await expect(pin('Mañana')).toBeVisible();await expect(pin('Sin pedido')).toHaveCount(0);await expect(pin('Ya entregado')).toHaveCount(0);
 await pin('Mañana').click();await expect(rm.locator('.rm-parada')).toHaveCount(1);await expect(rm.getByRole('button',{name:'Guardar ruta'})).toBeEnabled();
 await rm.getByRole('checkbox',{name:'En reparto',exact:true}).uncheck();await expect(rm.getByRole('button',{name:'Guardar ruta'})).toHaveCount(0);
 expect(s.writes.some(w=>w.name==='ruta_turno_guardar')).toBe(false);
 await rm.getByRole('checkbox',{name:'En reparto',exact:true}).check();await expect(rm.locator('.rm-parada')).toHaveCount(1);
 await o.screenshot({path:'test-results/mapa-oficina.png',animations:'disabled'});
 expect(s.errors).toEqual([]);await s.close();
});
test('ruta del día: pines por estado, tarjeta del pin, vista inicial y ruta óptima',async({browser})=>{
 const A='20000000-0000-0000-0000-00000000000a',B='20000000-0000-0000-0000-00000000000b',C='20000000-0000-0000-0000-00000000000c',E='20000000-0000-0000-0000-00000000000e',F='20000000-0000-0000-0000-00000000000f';
 const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 123',latitud:-31.640,longitud:-60.705,eliminado_en:null},
  {id:B,nombre:'Bar Norte',direccion:'',latitud:-31.610,longitud:-60.700,eliminado_en:null},
  {id:C,nombre:'Cantina Sur',direccion:'Mitre 50',latitud:-31.640,longitud:-60.720,eliminado_en:null},
  {id:E,nombre:'Despachado',direccion:'Rivadavia 1',latitud:-31.630,longitud:-60.690,eliminado_en:null},
  {id:F,nombre:'La Esquina',direccion:'Urquiza 9',latitud:-31.640,longitud:-60.680,eliminado_en:null}];
 s.db.pedidos.push(pedido('p6','Cantina Sur'));
 s.db.rutas_turno=[];
 const tablas=[];
 prepararRuta(s);const o=await s.open('Oscar');
 await o.route(/arcgisonline\.com/,r=>r.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=','base64')}));
 await o.route('https://router.project-osrm.org/**',r=>{const u=r.request().url();
  if(u.includes('/table/')){tablas.push(u);const pts=decodeURIComponent(u.split('/driving/')[1].split('?')[0]).split(';').map(x=>x.split(',').map(Number));
   return r.fulfill({contentType:'application/json',body:JSON.stringify({code:'Ok',durations:pts.map(a=>pts.map(b=>Math.round(Math.hypot(a[0]-b[0],a[1]-b[1])*100000)))})});}
  r.fulfill({contentType:'application/json',body:JSON.stringify({code:'Ok',routes:[{distance:5000,duration:600,geometry:{type:'LineString',coordinates:[[-60.72,-31.64],[-60.70,-31.64]]}}]})});});
 await abrirMapa(o,false);
 const rm=o.locator('#rm-raiz');await expect(rm.locator('.leaflet-container')).toBeVisible();await o.clock.runFor(400);
 await rm.getByRole('checkbox',{name:'Solo con pedido'}).uncheck();
 // Vista inicial sobre Santa Fe con el mapa base sin íconos.
 const tile=await rm.locator('img.leaflet-tile').first().getAttribute('src');expect(tile).toMatch(/World_Street_Map\/MapServer\/tile\/1[23]\//);
 // Un color por estado y leyenda visible.
 await expect(rm.locator('.rm-pin-pendiente')).toHaveCount(3);await expect(rm.locator('.rm-pin-entregado')).toHaveCount(1);await expect(rm.locator('.rm-pin-libre')).toHaveCount(1);
 await expect(rm.locator('.rm-leyenda')).toContainText('En reparto');await expect(rm.locator('.rm-leyenda')).toContainText('Despachado');
 await expect(rm.getByRole('button',{name:'Guardar ruta'})).toHaveCount(0);
 // Tarjeta del pin: ancha y con el estado.
 const pin=n=>rm.locator(`.leaflet-marker-icon[title="${n}"]`);
 await pin('Bar Norte').hover();const tip=rm.locator('.leaflet-tooltip.rm-tip');
 await expect(tip).toContainText('Sin dirección cargada');await expect(tip).toContainText('Sin pedidos con estos filtros');await expect(tip).toContainText('Activá En reparto');
 expect((await tip.boundingBox()).width).toBeGreaterThanOrEqual(220);
 await pin('Despachado').hover();await o.clock.runFor(250);await expect(tip).toContainText('✓ 1 despachado');
 await expect(tip).toContainText('Activá En reparto');
 await pin('Despachado').click();await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await pin('Despachado').focus();await o.keyboard.press('Enter');await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await expect(rm.locator('.leaflet-tile-pane')).toHaveCSS('filter','grayscale(1) brightness(1.07)');
 await expect(rm.locator('.rm-pin-pendiente').first()).toHaveCSS('background-color','rgb(18, 97, 214)');
 await pin('Almacén del Centro').hover();await o.clock.runFor(250);await expect(tip).toContainText('1 pedido en reparto');
 await pin('Almacén del Centro').click();await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await rm.getByRole('checkbox',{name:'En reparto',exact:true}).check();
 // Ruta óptima con los pedidos del día: propone, no guarda.
 await expect(rm.locator('.rm-sug')).toContainText('Ordena los 3 clientes en reparto');await expect(rm.locator('.rm-sug')).toContainText('volviendo al depósito');
 await rm.getByRole('button',{name:'Ordenar por tiempo'}).click();
 await expect(rm.locator('.rm-parada')).toHaveCount(3);expect(tablas).toHaveLength(1);expect(tablas[0]).toContain('/driving/-60.696985,-31.642243;');
 // Desde el depósito (Marcial Candioti 2957) lo más corto es La Esquina, Almacén y Cantina.
 expect((await rm.locator('.rm-parada b').allTextContents()).sort()).toEqual(['Almacén del Centro','Cantina Sur','La Esquina']);
 await pin('Distribuidora Marcial').hover();await o.clock.runFor(250);await expect(rm.locator('.leaflet-tooltip.rm-tip')).toContainText('Marcial Candioti 2957');
 await expect(rm.locator('.rm-msg-info')).toContainText('Orden sugerido para 3 paradas');
 await expect(rm.locator('.rm-estado')).toHaveText('Sin guardar');expect(s.writes.some(w=>w.name==='ruta_turno_guardar')).toBe(false);
 await expect(pin('Almacén del Centro')).toHaveText(/[123]/);
 // Sin pedido EN REPARTO no se agrega, ni con click ni con el orden óptimo.
 await rm.getByRole('button',{name:'Deshacer cambios'}).click();await expect(rm.locator('.rm-parada')).toHaveCount(0);
 await expect(pin('Bar Norte')).toHaveCount(0);await pin('Cantina Sur').click();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Cantina Sur']);
 await rm.getByRole('button',{name:'Ordenar por tiempo'}).click();
 await expect(rm.locator('.rm-parada')).toHaveCount(3);
 await rm.getByRole('button',{name:'Volver al orden anterior'}).click();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Cantina Sur']);
 // Sin recorrido por calles: estima en línea recta.
 await o.unroute('https://router.project-osrm.org/**');
 await rm.getByRole('button',{name:'Ordenar por tiempo'}).click();
 await expect(rm.locator('.rm-msg-info')).toContainText('estimada en línea recta');await expect(rm.locator('.rm-parada')).toHaveCount(3);
 await rm.getByRole('button',{name:'Guardar ruta'}).click();await expect(rm.locator('.rm-estado')).toHaveText('Guardada por Oscar');
 expect(s.db.rutas_turno[0].paradas).toHaveLength(3);
 // Celular: leyenda visible y sin desbordar.
 const m=await s.open('Joaquin',{width:390,height:844});
 await abrirMapa(m);const rmm=m.locator('#rm-raiz');await expect(rmm.locator('.rm-parada')).toHaveCount(3);
 await expect(rmm.locator('.rm-leyenda')).toBeVisible();
 expect(await m.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 expect(s.errors).toEqual([]);await s.close();
});
test('ruta del día: búsqueda de dirección, confirmación y dos destinos del mismo cliente',async({browser})=>{
 const A='40000000-0000-0000-0000-00000000000a',D='40000000-0000-0000-0000-00000000000d';const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 3299',latitud:-31.63,longitud:-60.70,eliminado_en:null}];
 s.db.cliente_direcciones=[{id:D,cliente_id:A,alias:'Depósito',direccion:'Belgrano 100, Santo Tomé',latitud:-31.66,longitud:-60.77}];
 s.db.pedidos.push(pedido('p8','Almacén del Centro',{direccion_id:D}));s.db.rutas_turno=[];
 prepararRuta(s);const o=await s.open('Oscar');let consultas=0;
 await o.route('https://apis.datos.gob.ar/**',r=>{consultas++;return r.fulfill({contentType:'application/json',body:JSON.stringify({direcciones:[{nomenclatura:'San Martín 3299, Santa Fe',ubicacion:{lat:-31.6379,lon:-60.7041}}]})});});
 await abrirMapa(o);const rm=o.locator('#rm-raiz');
 await rm.locator('.leaflet-marker-icon[title="Almacén del Centro"]').click();await rm.locator('.leaflet-marker-icon[title="Almacén del Centro · Depósito"]').click();
 await expect(rm.locator('.rm-parada')).toHaveCount(2);
 await rm.locator('.rm-sin summary').click();await rm.getByRole('textbox',{name:'Buscar ubicación de cliente'}).fill('Almacén');
 await rm.locator(`.rm-sin-lista button[data-id="${A}"]`).click();const uc=o.locator('.uc-dialog');
 await uc.getByRole('textbox',{name:'Dirección',exact:true}).fill('San Martín 3299');await uc.getByRole('combobox',{name:'Localidad',exact:true}).fill('Santa Fe');
 await expect(uc.getByRole('button',{name:'Confirmar ubicación'})).toBeDisabled();expect(consultas).toBe(0);
 await uc.getByRole('button',{name:'Buscar en el mapa'}).click();await expect(uc.getByRole('button',{name:'Confirmar ubicación'})).toBeEnabled();expect(consultas).toBe(1);
 expect(s.writes.filter(w=>w.name==='cliente_direccion_ubicar')).toHaveLength(0);
 await uc.getByRole('button',{name:'Confirmar ubicación'}).click();expect(s.db.clientes[0].latitud).toBe(-31.6379);
 expect(s.db.clientes[0].direccion).toBe('San Martín 3299, Santa Fe');
 // La ubicación de un destino excepcional se corrige sin cambiar el domicilio habitual ni el texto del pedido.
 s.db.cliente_direcciones[0].latitud=null;s.db.cliente_direcciones[0].longitud=null;
 await rm.getByRole('button',{name:'Actualizar mapa'}).click();await rm.getByRole('textbox',{name:'Buscar ubicación de cliente'}).fill('Depósito');
 await rm.locator('.rm-sin-lista').getByRole('button',{name:'Ubicar',exact:true}).click();
 const caja=await uc.locator('.uc-mapa').boundingBox();await o.mouse.click(caja.x+caja.width*.4,caja.y+caja.height*.4);await uc.getByRole('button',{name:'Confirmar ubicación'}).click();
 expect(s.writes.filter(w=>w.name==='cliente_destino_ubicar')).toHaveLength(1);expect(Number.isFinite(s.db.cliente_direcciones[0].latitud)).toBe(true);
 expect(s.db.cliente_direcciones[0].direccion).toBe('Belgrano 100, Santo Tomé');expect(s.db.clientes[0].direccion).toBe('San Martín 3299, Santa Fe');
 expect(s.errors).toEqual([]);await s.close();
});

test('direcciones de pedidos: elegir habitual, guardada y excepcional sin alterar al cliente',async({browser})=>{
 const s=await setup(browser),A='40000000-0000-0000-0000-00000000000a',D='40000000-0000-0000-0000-00000000000d';
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 123',latitud:-31.64,longitud:-60.70}];
 s.db.cliente_direcciones=[{id:D,cliente_id:A,alias:'Depósito',direccion:'Belgrano 100, Santo Tomé',latitud:-31.66,longitud:-60.77}];
 const p=await s.open('Oscar');
 await p.evaluate(row=>{state.pedidos=[mapPedido_(row)];openPedidoEdit('p1');},s.db.pedidos[0]);
 await p.locator('#pedidoModal').getByRole('button',{name:'Dirección y observación',exact:true}).click();
 await p.locator('#p_direccion + .dp-elegir').click();
 await p.locator('.dp-dialog').getByRole('button',{name:/Depósito/}).click();
 await expect(p.locator('#p_direccion')).toHaveValue('Belgrano 100, Santo Tomé');
 await p.evaluate(()=>{const orig=sb.rpc;sb.rpc=(n,a)=>{if(n==='pedido_guardar_destino'){window.destinoGuardado=a;return Promise.resolve({data:{ok:true}});}return orig(n,a);};});
 await p.getByRole('button',{name:'Guardar cambios',exact:true}).click();
 await expect.poll(()=>p.evaluate(()=>window.destinoGuardado?.p.destino?.id)).toBe(D);
 expect(s.db.clientes[0].direccion).toBe('San Martín 123');
 await p.evaluate(row=>openPedidoEdit(row.id),s.db.pedidos[0]);
 await p.locator('#pedidoModal').getByRole('button',{name:'Dirección y observación',exact:true}).click();
 await p.locator('#p_direccion + .dp-elegir').click();
 await p.locator('.dp-dialog').getByRole('button',{name:/Otra dirección/}).click();
 const uc=p.locator('.dp-dialog');await uc.getByRole('textbox',{name:'Dirección de entrega',exact:true}).fill('Córdoba 100, Santa Fe');
 await uc.getByRole('button',{name:'Usar esta dirección'}).click();
 await expect(p.locator('#p_direccion')).toHaveValue('Córdoba 100, Santa Fe');
 const temporal=await p.evaluate(()=>JSON.parse(document.getElementById('p_direccion').dataset.destino).destino);
 expect(temporal.alias).toBeUndefined();expect(temporal.latitud).toBeUndefined();await expect(p.locator('.uc-mapa')).toHaveCount(0);
 await p.locator('#p_direccion + .dp-elegir').click();await p.locator('.dp-dialog').getByRole('button',{name:/Dirección habitual/}).click();
 await expect(p.locator('#p_direccion')).toHaveValue('San Martín 123');
 expect(await p.evaluate(()=>JSON.parse(document.getElementById('p_direccion').dataset.destino).destino)).toBeNull();
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta de Mateo: próxima entrega, efectivo, transferencia, no cobrado, deshacer y oficina en vivo',async({browser})=>{
 const A='50000000-0000-0000-0000-00000000000a',B='50000000-0000-0000-0000-00000000000b';const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 123',latitud:-31.64,longitud:-60.70,eliminado_en:null},{id:B,nombre:'La Esquina',direccion:'Mitre 50',latitud:-31.65,longitud:-60.72,eliminado_en:null}];
 s.db.pedidos[0].estado='Despachado';s.db.pedidos[1].estado='Despachado';s.db.rutas_turno=[{fecha:'2026-11-16',paradas:[A,B],version:1}];
 prepararRuta(s);const oficina=await s.open('Oscar');await abrirMapa(oficina);
 const m=await s.open('Mateo',{width:820,height:1180}),tramos=[];
 await m.route('https://router.project-osrm.org/**',r=>{tramos.push(decodeURIComponent(r.request().url()).split('/driving/')[1].split('?')[0]);return r.fulfill({contentType:'application/json',body:JSON.stringify({routes:[{geometry:{coordinates:[[-60.70,-31.64],[-60.72,-31.65]]}}]})});});
 await m.getByRole('button',{name:'Mi ruta',exact:true}).click();const rr=m.locator('.rr');
 await expect(rr.locator('.rr-actual h2')).toHaveText('Almacén del Centro');await expect(rr.locator('.rr-avance')).toContainText('0/2');
 await expect(rr.locator('.rr-mapa')).toBeHidden();await rr.getByRole('button',{name:'Mapa',exact:true}).click();
 await expect.poll(()=>tramos.at(-1)).toBe('-60.696985,-31.642243;-60.7,-31.64');await expect(rr.locator('.rr-pin')).toHaveCount(2);await expect(rr.locator('.leaflet-marker-icon[title="La Esquina"]')).toHaveCount(0);
 expect((await rr.locator('.rr-mapa').boundingBox()).width).toBeGreaterThan(800);await rr.getByRole('button',{name:'Entrega',exact:true}).click();
 await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).click();await expect(rr.locator('.rr-actual')).toContainText('Para bajar');
 await expect(oficina.locator('.rm-llegada')).toHaveText('● En el cliente');
 await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-alerta')).toContainText('Elegí cómo');
 await rr.getByRole('button',{name:'Efectivo',exact:true}).click();s.failItem(true);
 await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-alerta')).toContainText('No se guardó');await expect(rr.locator('.rr-avance')).toContainText('0/2');
 s.failItem(false);await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-actual h2')).toHaveText('La Esquina');
 await expect.poll(()=>tramos.at(-1)).toBe('-60.7,-31.64;-60.72,-31.65');
 await expect(oficina.locator('.rm-entrega-ok')).toContainText('Efectivo');
 await rr.getByRole('button',{name:'LLEGUÉ',exact:true}).click();
 await rr.getByRole('button',{name:'No cobrado',exact:true}).click();await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-avance')).toContainText('2/2');
 await expect(rr.locator('.rr-actual h2')).toHaveText('Volvemos al depósito');await expect.poll(()=>tramos.at(-1)).toBe('-60.72,-31.65;-60.696985,-31.642243');
 await rr.locator('.rr-paradas summary').click();await rr.locator('.rr-paradas button').filter({hasText:'La Esquina'}).click();
 await rr.getByRole('button',{name:'Deshacer entrega'}).click();await expect(rr.locator('.rr-avance')).toContainText('1/2');
 await rr.getByRole('button',{name:'Transferencia',exact:true}).click();await rr.getByRole('button',{name:'Entregado → Siguiente'}).click();await expect(rr.locator('.rr-avance')).toContainText('2/2');
 expect(s.db.pedidos[1].pago_medio).toBe('transferencia');expect(s.db.pedidos[1].pago_confirmado).toBe(true);
 await m.screenshot({path:'test-results/ruta-mateo-prueba.png',animations:'disabled'});
 expect(await m.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(820);
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta del día: dirección modificada y cliente con entregados y pendientes',async({browser})=>{
 const A='30000000-0000-0000-0000-00000000000a',B='30000000-0000-0000-0000-00000000000b';
 const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 3299',latitud:-31.66,longitud:-60.75,ubicacion_pendiente:true,eliminado_en:null},
  {id:B,nombre:'Despachado',direccion:'Rivadavia 1',latitud:-31.630,longitud:-60.690,ubicacion_pendiente:false,eliminado_en:null}];
 s.db.pedidos.push(pedido('p6','Despachado'));
 s.db.rutas_turno=[{fecha:'2026-11-16',paradas:[A],version:1,actualizado_por:'Oscar'}];
 prepararRuta(s);const o=await s.open('Oscar');await abrirMapa(o);
 const rm=o.locator('#rm-raiz'),pin=n=>rm.locator(`.leaflet-marker-icon[title="${n}"]`);
 await expect(rm.locator('.rm-parada')).toHaveCount(1);
 await expect(pin('Almacén del Centro')).toHaveCount(0);
 await expect(rm.locator('.rm-resumen')).toContainText('1 parada sin ubicación');
 await pin('Despachado').click();await expect(rm.locator('.rm-parada')).toHaveCount(2);
 await rm.locator('.rm-sin summary').click();
 await rm.locator('.rm-sin-lista li').filter({hasText:'Almacén del Centro'}).getByRole('button',{name:'Ubicar',exact:true}).click();
 const uc=o.locator('.uc-dialog');await expect(uc).toBeVisible();
 const caja=await uc.locator('.uc-mapa').boundingBox();await o.mouse.click(caja.x+caja.width*.4,caja.y+caja.height*.4);
 await uc.getByRole('button',{name:'Confirmar ubicación'}).click();
 await expect(pin('Almacén del Centro')).toHaveCount(1);
 expect(s.db.clientes[0].ubicacion_pendiente).toBe(false);
 expect(s.writes.find(w=>w.name==='cliente_direccion_ubicar').args.p_direccion).toBe('San Martín 3299, Santa Fe');
 await rm.getByRole('textbox',{name:'Buscar ubicación de cliente'}).fill('Almacén');
 await rm.getByRole('button',{name:'Corregir pin'}).click();await expect(uc).toContainText('Almacén');
 await uc.getByRole('button',{name:'Cancelar',exact:true}).click();
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta del día: orden manual en el mapa, recorrido, guardado, conflicto y ubicación',async({browser})=>{
 const A='10000000-0000-0000-0000-00000000000a',B='10000000-0000-0000-0000-00000000000b',C='10000000-0000-0000-0000-00000000000c',D='10000000-0000-0000-0000-00000000000d';
 const s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 123',latitud:-31.640,longitud:-60.700,eliminado_en:null},
  {id:B,nombre:'Bar Norte',direccion:'Cabildo 900',latitud:-31.620,longitud:-60.715,eliminado_en:null},
  {id:C,nombre:'Cantina Sur',direccion:'Mitre 50',latitud:-31.655,longitud:-60.720,eliminado_en:null},
  {id:D,nombre:'Despensa Nueva',direccion:'Belgrano 10',latitud:null,longitud:null,eliminado_en:null},
  {id:'10000000-0000-0000-0000-00000000000e',nombre:'Despachado',direccion:'Rivadavia 1',latitud:-31.630,longitud:-60.690,eliminado_en:null}];
 s.db.rutas_turno=[];s.db.pedidos.push(pedido('p6','Bar Norte'),pedido('p7','Cantina Sur'));
 const pedidosOsrm=[];
 prepararRuta(s);const o=await s.open('Oscar');
 await o.route('https://router.project-osrm.org/**',r=>{pedidosOsrm.push(r.request().url());r.fulfill({contentType:'application/json',body:JSON.stringify({code:'Ok',routes:[{distance:12345,duration:1500,geometry:{type:'LineString',coordinates:[[-60.72,-31.655],[-60.71,-31.65],[-60.70,-31.64]]}}]})});});
 await abrirMapa(o);
 const rm=o.locator('#rm-raiz');
 await expect(rm).toBeVisible();await expect(rm.locator('.leaflet-container')).toBeVisible();await o.clock.runFor(400);
 await expect(rm.locator('.rm-pin')).toHaveCount(4);await expect(rm.locator('.rm-pin-deposito')).toHaveCount(1);
 await expect(rm.locator('.rm-pin-pendiente')).toHaveCount(3);await expect(rm.locator('.rm-pin-entregado')).toHaveCount(0);
 expect(await rm.locator('#rm-mapa').evaluate(e=>e.getBoundingClientRect().height)).toBeGreaterThan(400);
 await expect(rm.locator('.rm-vacia')).toContainText('La ruta está vacía');
 // Si el mapa base sin íconos no responde, se usa OpenStreetMap.
 await expect.poll(()=>rm.locator('img.leaflet-tile').first().getAttribute('src')).toMatch(/tile\.openstreetmap\.org\/1[23]\//);
 const pin=nombre=>rm.locator(`.leaflet-marker-icon[title="${nombre}"]`);
 await pin('Cantina Sur').click();await pin('Almacén del Centro').click();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Cantina Sur','Almacén del Centro']);
 await expect(pin('Cantina Sur')).toHaveText('1');await expect(pin('Almacén del Centro')).toHaveText('2');
 await o.clock.runFor(400);await expect(rm.locator('.rm-resumen')).toContainText('12,3 km');await expect(rm.locator('.rm-estimado strong')).toHaveText('≈ 35 min');
 expect(pedidosOsrm.at(-1)).toContain('/driving/-60.696985,-31.642243;-60.720000,-31.655000;-60.700000,-31.640000;-60.696985,-31.642243?');
 await rm.getByRole('spinbutton',{name:'Minutos por entrega'}).fill('10');await rm.getByRole('spinbutton',{name:'Minutos por entrega'}).blur();await expect(rm.locator('.rm-estimado strong')).toHaveText('≈ 45 min');
 await expect(rm.locator('.rm-regreso')).toContainText('Regreso a Distribuidora Marcial');
 await pin('Bar Norte').click();
 await expect(pin('Bar Norte')).toHaveText('3');
 await rm.getByRole('button',{name:'Subir Almacén del Centro'}).click();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Almacén del Centro','Cantina Sur','Bar Norte']);
 await expect(pin('Almacén del Centro')).toHaveText('1');await expect(pin('Cantina Sur')).toHaveText('2');
 await o.clock.runFor(400);await expect.poll(()=>pedidosOsrm.length).toBe(2);expect(pedidosOsrm.at(-1)).toContain('-60.700000,-31.640000;-60.720000,-31.655000;-60.715000,-31.620000');
 // Arrastrar Bar Norte al principio con el asa.
 const asa=await rm.locator('.rm-parada').nth(2).locator('.rm-asa').boundingBox(),primero=await rm.locator('.rm-parada').nth(0).boundingBox();
 await o.mouse.move(asa.x+asa.width/2,asa.y+asa.height/2);await o.mouse.down();
 await o.mouse.move(asa.x+asa.width/2,primero.y+primero.height/2,{steps:8});await o.mouse.up();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Bar Norte','Almacén del Centro','Cantina Sur']);
 await expect(pin('Bar Norte')).toHaveText('1');
 await rm.getByRole('button',{name:'Quitar Cantina Sur de la ruta'}).click();
 await expect(rm.locator('.rm-parada')).toHaveCount(2);await expect(pin('Cantina Sur')).toHaveText('');
 await expect(rm.locator('.rm-estado')).toHaveText('Sin guardar');
 await o.clock.runFor(400);await expect(rm.locator('.rm-resumen')).toContainText('12,3 km');
 await rm.getByRole('button',{name:'Guardar ruta'}).click();
 await expect(rm.locator('.rm-estado')).toHaveText('Guardada por Oscar');
 expect(s.db.rutas_turno[0]).toMatchObject({fecha:'2026-11-16',paradas:[B,A],version:1,distancia_m:12345,duracion_s:1500});
 expect(s.writes.find(w=>w.name==='ruta_turno_guardar').args.p_version).toBe(0);
 // Al volver a abrir se carga el orden guardado.
 await rm.getByRole('button',{name:'Volver a Reparto'}).click();await expect(rm).toBeHidden();
 await abrirMapa(o);
 await expect(rm.locator('.rm-parada b')).toHaveText(['Bar Norte','Almacén del Centro']);
 // Otro compañero guardó antes: no se pisa su versión.
 s.db.rutas_turno[0].version=5;s.db.rutas_turno[0].paradas=[A];
 await pin('Cantina Sur').click();await rm.getByRole('button',{name:'Guardar ruta'}).click();
 await expect(rm.locator('.rm-msg-error')).toContainText('Otro compañero guardó');
 expect(s.db.rutas_turno[0].paradas).toEqual([A]);
 await rm.getByRole('button',{name:'Recargar ruta'}).click();
 await expect(rm.locator('.rm-parada b')).toHaveText(['Almacén del Centro']);
 // Sin conexión al guardar: el orden queda en el equipo y se reintenta.
 await pin('Bar Norte').click();s.failItem(true);
 await rm.getByRole('button',{name:'Guardar ruta'}).click();
 await expect(rm.locator('.rm-msg-error')).toContainText('Tus cambios quedan en este equipo');
 expect(await o.evaluate(()=>JSON.parse(localStorage.getItem('marcial.ruta.borrador.2026-11-16.manana')).paradas)).toEqual([A,B]);
 s.failItem(false);await rm.locator('.rm-msg-error').getByRole('button',{name:'Reintentar'}).click();
 await expect(rm.locator('.rm-estado')).toHaveText('Guardada por Oscar');
 expect(s.db.rutas_turno[0].paradas).toEqual([A,B]);
 expect(await o.evaluate(()=>localStorage.getItem('marcial.ruta.borrador.2026-11-16.manana'))).toBeNull();
 // Si OSRM no responde, se unen las paradas en línea recta.
 await o.unroute('https://router.project-osrm.org/**');
 await pin('Cantina Sur').click();await o.clock.runFor(400);
 await expect(rm.locator('.rm-resumen')).toContainText('en línea recta');
 await expect(rm.locator('path.leaflet-interactive, path[stroke-dasharray="8 8"]')).toHaveCount(1);
 // Ubicar un cliente sin coordenadas tocando el mapa.
 await rm.locator('.rm-sin summary').click();
 await rm.locator('.rm-sin-lista li').filter({hasText:'Despensa Nueva'}).getByRole('button',{name:'Ubicar'}).click();
 const uc=o.locator('.uc-dialog');await expect(uc).toContainText('Despensa Nueva');
 const caja=await uc.locator('.uc-mapa').boundingBox();
 await o.mouse.click(caja.x+caja.width*0.3,caja.y+caja.height*0.7);
 await uc.getByRole('button',{name:'Confirmar ubicación'}).click();
 await expect(rm.locator('.rm-pin')).toHaveCount(4);
 const ubicar=s.writes.find(w=>w.name==='cliente_direccion_ubicar');
 expect(ubicar.args.p_id).toBe(D);expect(Number.isFinite(ubicar.args.p_latitud)&&Number.isFinite(ubicar.args.p_longitud)).toBe(true);
 await o.keyboard.press('Escape');await expect(rm).toBeHidden();
 expect(s.errors).toEqual([]);
 // Celular: mapa arriba y paradas abajo, sin desbordar.
 const m=await s.open('Joaquin',{width:390,height:844});
 await abrirMapa(m);
 const rmm=m.locator('#rm-raiz');await expect(rmm.locator('.rm-parada')).toHaveCount(2);
 const [mapaM,panelM]=await Promise.all([rmm.locator('#rm-mapa').boundingBox(),rmm.locator('.rm-panel').boundingBox()]);
 expect(mapaM.height).toBeGreaterThanOrEqual(220);expect(panelM.y).toBeGreaterThanOrEqual(mapaM.y+mapaM.height-1);
 expect(await m.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
 // Quien no arma rutas no ve el acceso.
 const ps=await s.open('PASILLO');await expect(ps.locator('#pcNav [data-tab="mapa"]')).toBeHidden();
 expect(s.errors).toEqual([]);await s.close();
});


test('ruta de carga: sin pin visible, diálogo centrado y entrega ya despachada',async({browser})=>{
 const A='61000000-0000-0000-0000-00000000000a',B='61000000-0000-0000-0000-00000000000b',s=await setup(browser);
 s.db.clientes=[{id:A,nombre:'Almacén del Centro',direccion:'San Martín 3299',latitud:-31.64,longitud:-60.70,ubicacion_pendiente:true,eliminado_en:null},
   {id:B,nombre:'La Esquina',direccion:'Calle 200',latitud:null,longitud:null,eliminado_en:null}];
 s.db.pedidos=[pedido('p1','Almacén del Centro',{turno:'',estado:'Despachado'}),pedido('p2','La Esquina',{turno:''})];
 s.db.prep_cola=[{pedido_id:'p1',etapa:'listo',version:1},{pedido_id:'p2',etapa:'listo',version:1}];s.db.rutas_turno=[];
 const o=await s.open('Oscar',{width:1360,height:768});
 await o.evaluate(()=>goTab('reparto'));
 await o.locator('[data-rv="planificar"]').click();
 const rm=o.locator('#rm-raiz');await rm.locator('[data-rm=turno]').selectOption('');
 await expect(rm.locator('.rm-gris')).toHaveCount(2);
 await rm.locator('.rm-gris').filter({hasText:'Almacén'}).getByText('Ubicar').click();
 const uc=o.locator('.uc-dialog');await expect(uc).toBeVisible();
 const box=await uc.boundingBox();expect(Math.abs(box.x+box.width/2-680)).toBeLessThan(2);expect(Math.abs(box.y+box.height/2-384)).toBeLessThan(2);
 const map=await uc.locator('.uc-mapa').boundingBox();
 await o.mouse.move(map.x+100,map.y+50);await o.mouse.down();await o.mouse.move(10,map.y+60,{steps:10});await o.mouse.up();
 await expect(uc).toBeVisible();
 await uc.getByLabel('Coordenadas o enlace de Google Maps').fill('https://www.google.com/maps/search/?api=1&query=-31.6321%2C-60.701');
 await uc.getByText('Ver punto').click();await uc.getByText('Confirmar ubicación').click();
 await expect.poll(()=>s.db.clientes[0].latitud).toBe(-31.6321);
 await rm.getByRole('button',{name:'Ordenar por tiempo'}).click();
 await expect(rm.locator('.rm-parada')).toHaveCount(2);
 await expect(rm.locator('.rm-parada.rm-sin-ubic')).toContainText('La Esquina');
 await rm.getByText('Guardar ruta para Mateo').click();await expect(rm.locator('.rm-estado')).toContainText('Guardada');
 const m=await s.open('Mateo',{width:360,height:760},{hasTouch:true});
 await m.getByRole('button',{name:'Mi ruta',exact:true}).tap();
 await expect(m.locator('.rr [data-turno=""]')).toHaveAttribute('aria-pressed','true');
 await expect(m.locator('.rr-actual')).toContainText('Almacén del Centro');
 expect(s.errors).toEqual([]);await s.close();
});


test('ruta personalizada: agregar, realizar sin cobrar y limpiar solo al guardar',async({browser})=>{
 const s=await setup(browser);s.db.rutas_turno=[];s.db.clientes=[];s.db.pedidos=[];s.db.prep_cola=[];
 const p=await s.open('Oscar',{width:1360,height:768});await abrirMapa(p);
 const rm=p.locator('#rm-raiz');
 async function agregar(nombre,coord){
  await rm.getByRole('button',{name:'+ Parada extra'}).click();
  const d=p.locator('.uc-dialog');await d.getByLabel('¿Qué hay que hacer?').fill(nombre);
  if(coord){await d.getByLabel('Coordenadas o enlace de Google Maps').fill(coord);await d.getByText('Ver punto').click()}
  await d.getByText(coord?'Agregar parada':'Agregar sin pin',{exact:true}).click();
 }
 await agregar('Buscar cajas','-31.63,-60.70');await agregar('Retirar llaves');
 await expect(rm.locator('.rm-extra')).toHaveCount(2);
 await rm.getByText('Guardar ruta para Mateo').click();await expect(rm.locator('.rm-estado')).toContainText('Guardada');
 await rm.getByRole('button',{name:'Actualizar mapa'}).click();
 await expect(rm.locator('.rm-extra b')).toHaveText(['Buscar cajas','Retirar llaves']);
 const m=await s.open('Mateo',{width:390,height:844},{hasTouch:true});
 await m.getByRole('button',{name:'Mi ruta',exact:true}).tap();
 const rr=m.locator('.rr-actual');
 await expect(rr).toContainText('Buscar cajas');await expect(rr.locator('[data-rr=cobro]')).toHaveCount(0);
 await rr.getByText('Marcar como realizada').tap();await expect(rr).toContainText('Retirar llaves');
 expect(s.db.rutas_turno[0].extras[s.db.rutas_turno[0].paradas[0]].hecha).toBe(true);
 const vaciar=rm.getByRole('button',{name:'Limpiar ruta'});
 p.once('dialog',d=>d.dismiss());await vaciar.click();await expect(rm.locator('.rm-extra')).toHaveCount(2);
 p.once('dialog',d=>d.accept());await vaciar.click();await expect(rm.locator('.rm-extra')).toHaveCount(0);
 expect(s.db.rutas_turno[0].paradas).toHaveLength(2);
 await rm.getByText('Volver al orden anterior').click();await expect(rm.locator('.rm-extra')).toHaveCount(2);
 p.once('dialog',d=>d.accept());await vaciar.click();await rm.getByText('Guardar ruta para Mateo').click();
 await expect.poll(()=>s.db.rutas_turno[0].paradas.length).toBe(0);
 expect(s.db.clientes).toHaveLength(0);expect(s.db.pedidos).toHaveLength(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('ruta sin saltos al quitar paradas y recalcular',async({browser})=>{
 const s=await setup(browser);
 s.db.clientes=Array.from({length:12},(_,i)=>({id:'61000000-0000-0000-0000-'+String(i+1).padStart(12,'0'),nombre:'Parada '+i,direccion:'Calle 123',latitud:-31.63+i*.001,longitud:-60.70,eliminado_en:null}));
 s.db.pedidos=s.db.clientes.map((c,i)=>pedido('p'+(i+1),c.nombre,{cliente_id:c.id}));
 s.db.rutas_turno=[{fecha:'2026-11-16',version:1,paradas:s.db.clientes.map(c=>c.id)}];
 prepararRuta(s);const o=await s.open('Oscar',{width:1360,height:768});
 await o.route('https://router.project-osrm.org/**',r=>r.fulfill({contentType:'application/json',body:JSON.stringify({code:'Ok',routes:[{distance:5000,duration:600,geometry:{type:'LineString',coordinates:[[-60.72,-31.64],[-60.70,-31.64]]}}]})}));
 await abrirMapa(o);const rm=o.locator('#rm-raiz');await expect(rm.locator('.rm-parada')).toHaveCount(12);
 await o.clock.runFor(450);await expect(rm.locator('.rm-estimado')).toBeVisible();
 const b=rm.locator('.rm-quitar').nth(4);await b.evaluate(el=>el.scrollIntoView({block:'center'}));
 const y=(await b.boundingBox()).y;
 for(const n of [11,10]){
  await b.click();await expect(rm.locator('.rm-parada')).toHaveCount(n);
  expect(Math.abs((await b.boundingBox()).y-y)).toBeLessThan(2);
  await o.clock.runFor(450);await expect(rm.locator('.rm-estimado')).toBeVisible();
  expect(Math.abs((await b.boundingBox()).y-y)).toBeLessThan(2);
 }
 expect(s.errors).toEqual([]);await s.close();
});

test('tránsito en Marcial: consulta explícita, GPS, regreso y respaldo',async({browser})=>{
 const s=await setup(browser);
 s.db.clientes=['Almacén del Centro','La Esquina'].map((nombre,i)=>({id:'50000000-0000-0000-0000-00000000000'+(i?'b':'a'),nombre,direccion:'San Martín 123',latitud:-31.64-i*.01,longitud:-60.70-i*.02,eliminado_en:null}));
 s.db.rutas_turno=[];prepararRuta(s);
 const o=await s.open('Oscar',{width:1360,height:768});
 const mock=()=>{window.llamadas=[];sb.functions={invoke:async(n,{body})=>{
  window.llamadas.push(body);
  return {data:window.sinCupo?{estado:'sin_cupo'}:{hora:Date.now(),tiempos:[[0,100,10],[10,0,100],[100,10,0]],giros:[[140,'Doblá a la derecha']],linea:body.puntos,dur:600,dist:4000}};
 }}};
 await o.evaluate(mock);await abrirMapa(o);const rm=o.locator('#rm-raiz');
 await rm.getByText('Ordenar por tiempo').click();await expect(rm.locator('.rm-parada').first()).toContainText('La Esquina');
 await o.clock.runFor(500);await expect(rm.locator('.rm-vivo')).toContainText('TomTom');
 expect(await o.evaluate(()=>llamadas.map(x=>x.tipo))).toEqual(['matriz','ruta']);
 await o.route('https://router.project-osrm.org/**',r=>r.fulfill({json:{code:'Ok',routes:[{geometry:{coordinates:[[-60.7,-31.64],[-60.72,-31.65]]},distance:2000,duration:500}]}}));
 await o.evaluate(()=>window.sinCupo=true);await rm.getByText('Recalcular ruta').click();await o.clock.runFor(500);
 await expect(rm.locator('.rm-vivo')).toContainText('Sin tránsito en vivo');
 await expect(rm.locator('.rm-parada').first()).toContainText('La Esquina');
 s.db.pedidos.forEach(p=>p.estado='Despachado');s.db.rutas_turno=[{fecha:'2026-11-16',turno:'manana',paradas:s.db.clientes.map(c=>c.id),version:1}];
 const m=await s.open('Mateo',{width:390,height:844});await m.evaluate(mock);
 await m.evaluate(()=>Object.defineProperty(navigator,'geolocation',{value:{watchPosition(ok){queueMicrotask(()=>ok({coords:{latitude:-31.635,longitude:-60.69}}));return 5},clearWatch(n){window.fin=n}}}));
 await m.getByRole('button',{name:'Mi ruta',exact:true}).click();const rr=m.locator('.rr');
 await expect(rr.locator('.rr-pin')).toHaveCount(2);
 await m.evaluate(()=>{const prev=sb.rpc;window.posiciones=[];sb.rpc=(n,args)=>{if(n==='gps_tramo_enviar'){posiciones.push(args);return Promise.resolve({data:true})}return prev(n,args)}});
 await rr.getByText('Cómo llegar').click();await expect(rr.locator('.rr-guia')).toContainText('TomTom');
 await expect(rr.locator('.rr-mapa')).toBeVisible();
 await expect(rr.locator('.rr-giro')).toContainText('Doblá a la derecha');
 expect(await m.evaluate(()=>posiciones.length)).toBe(0);
 m.once('dialog',d=>d.accept());await rr.getByText('Compartir con oficina').click();
 await expect(rr.locator('[data-rr=compartir]')).toContainText('Compartiendo');
 await o.evaluate(()=>{const prev=sb.rpc;sb.rpc=(n,a)=>n==='gps_tramo_ver'?Promise.resolve({data:{lat:-31.635,lng:-60.69,edad:0,turno:'manana'}}):prev(n,a)});
 await o.clock.runFor(5200);await expect(rm.locator('.rm-auto')).toBeVisible();
 expect(await m.evaluate(()=>llamadas[0].puntos[0])).toEqual([-31.635,-60.69]);
 await rr.getByRole('button',{name:'Entrega',exact:true}).click();expect(await m.evaluate(()=>window.fin)).toBe(5);expect(await m.evaluate(()=>posiciones.at(-1).p_lat)).toBeNull();
 await expect(rr.locator('a[target=_blank].rr-navegar')).toHaveCount(0);
 expect(s.errors).toEqual([]);await s.close();
});

test('GPS del turno: vínculo privado, señal, cierre y revocación de Overland',async({browser})=>{
 const s=await setup(browser),m=await s.open('Mateo',{width:390,height:844});
 await m.evaluate(()=>{
  Object.defineProperty(navigator,'userAgent',{value:'iPhone'});
  window.atajos=[];
  document.addEventListener('click',e=>{
   const a=e.target.closest('a[data-atajo]');
   if(a){e.preventDefault();window.atajos.push(a.href)}
  },true);
  const prev=sb.rpc;let vinculado=false,hasta=null;
  sb.rpc=async(n,a)=>{
   if(n!=='gps_turno')return prev(n,a);
   const ac=a.p_accion;
   if(ac==='vincular')vinculado=true;
   if(ac==='desvincular')vinculado=false;
   if(ac==='iniciar')hasta=new Date(Date.now()+3600000).toISOString();
   if(ac==='detener'&&window.sinRed)return {error:true};
   if(ac==='detener')hasta=null;
   return {data:{vinculado,hasta,turno:a.p_turno,senal:!!hasta,clave:ac==='vincular'?'a'.repeat(64):null}};
  };
 });
 const abrir=()=>m.getByRole('button',{name:'Mi ruta',exact:true}).click();
 await abrir();const panel=m.locator('.rr-turnogps');
 await panel.getByText('GPS del turno').click();
 await panel.getByText('Generar clave del iPhone').click();
 await panel.getByText('Copiar dirección',{exact:true}).first().click();
 await expect(panel.getByLabel('Endpoint')).toHaveValue(/functions\/v1\/gps-overland$/);
 await panel.getByText('Copiar clave').click();await expect(panel.getByLabel('Access Token')).toHaveValue('a'.repeat(64));
 m.once('dialog',d=>d.accept());await panel.getByText(/Iniciar GPS/).click();
 await expect(panel).toContainText('Compartiendo');await expect(panel.locator('input')).toHaveCount(0);
 await m.getByRole('button',{name:'Cerrar mi ruta'}).click();await abrir();
 const inicio='shortcuts://run-shortcut?name=Marcial%20Iniciar',fin='shortcuts://run-shortcut?name=Marcial%20Terminar';
 const barra=m.locator('.rr-gps-bar'),stop=barra.getByText('Terminar GPS');
 await expect(stop).toBeVisible();
 await m.locator('.rr-vistas [data-vista=mapa]').click();
 await expect(stop).toBeVisible();
 expect(await m.evaluate(()=>window.atajos)).toEqual([inicio]);
 await m.evaluate(()=>window.sinRed=true);
 await stop.click();await expect(barra).toContainText('Sin confirmar');
 await m.evaluate(()=>window.sinRed=false);
 await stop.click();await expect(barra).toContainText('Oficina desconectada');
 expect(await m.evaluate(()=>window.atajos)).toEqual([inicio,fin,fin]);
 await m.locator('.rr-vistas [data-vista=entrega]').click();
 await panel.getByText('GPS del turno').click();
 await panel.getByText('Configurar iPhone').click();
 m.once('dialog',d=>d.accept());await panel.getByText('Desvincular iPhone').click();
 await expect(panel).toContainText('Generar clave del iPhone');
 expect(s.errors).toEqual([]);await s.close();
});
