// Diario de preparación por cuenta. No almacena credenciales ni operaciones de caja.
window.ColaPreparacion=(()=>{
 'use strict';
 const tipos=new Set(['pesada','separar','pesoManual','controlPedido','cargaParcial','cargaPedido']);
 const firma=obj=>JSON.stringify(obj,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?
  Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
 const parada=(v,k)=>v?.paradas?.find(p=>p.pedido===k);
 const tarea=(p,i)=>p?.tareas?.find(t=>String(t.id)===String(i));
 const completo=(p,c)=>p.items?.length>0&&p.items.every(t=>p[c]?.[t.id]);
 const iguales=(a,b)=>firma(a)===firma(b);
 const fotos=x=>x.sub?'subfotos':'imagenes';
 function huella(v,x){
  const p=parada(v,x.k),t=tarea(p,x.i);
  if(!p)return null;
  const comun={revision:v.correcciones?.[x.k],incidencia:p.incidencia,remito:p.remito,cliente:p.cliente};
  if(['cargaParcial','cargaPedido','controlPedido'].includes(x.a))
   return {...comun,items:p.items,controles:p.controles||{},cargas:p.cargas||{},orden:v.id==='sin-ruta'?[x.k]:v.paradas.map(q=>q.pedido)};
  if(!t)return null;
  return {...comun,producto:t.producto,cantidad:t.cantidad,medida:t.medida,enviado:t.enviado,
   sustituto:t.sustituto,cantSub:t.sustituto_cantidad,sub:t.sustituto_medida,detalle:t.detalle,
   peso:t.peso??null,hecho:!!t.hecho,imagenes:t.imagenes||[],subfotos:t.subfotos||[]}
 }
 function aplicado(v,x){
  const p=parada(v,x.k),t=tarea(p,x.i);
  if(!p)return false;
  switch(x.a){
   case 'pesada':return t?.[fotos(x)]?.includes(x.archivo);
   case 'separar':return t?.hecho&&Number(t.cantidad)===Number(x.cantidad);
   case 'pesoManual':return t&&Number(t.peso)===Number(x.peso);
   case 'controlPedido':return iguales(p.items,x.items)&&completo(p,'controles');
   case 'cargaPedido':return iguales(p.items,x.items)&&completo(p,'cargas');
   case 'cargaParcial':return !completo(p,'cargas')&&iguales(p.items,x.items)&&iguales(p.cargas?._parcial||{},x.marcas)
  }
 }
 // Las confirmadas más las que se van marcando en la pantalla.
 const cargadas=p=>{const {_parcial,...hechas}=p?.cargas||{};return {...hechas,..._parcial}};
 // Oficina sacó el pedido de la ruta, lo pasó a retiro o lo canceló: ya no hay nada que revisar ahí.
 const FUERA=/^(El pedido cambió|Pedido fuera de esta ruta|Pedido no disponible|Este pedido ya no está disponible para preparar)\.?$/i;
 // Qué hacer con una marca si el pedido ya no está como cuando la persona la tocó.
 // hecho: ya quedó así. x: se guarda sin pisar lo de nadie. motivo: tiene que mirarlo la persona.
 // fuera: el pedido ya no va en esta ruta.
 function resolver(v,r){
  const {base:antes,x}=r,p=parada(v,x.k),ahora=huella(v,x);
  if(!p)return {fuera:true};
  if(!antes||!ahora||v.prueba)return {motivo:'Cambiaron los productos de este pedido.'};
  if(aplicado(v,x))return {hecho:true};
  const igual=(...campos)=>campos.every(c=>iguales(antes[c],ahora[c]));
  const carga=x.a==='cargaParcial'||x.a==='cargaPedido',vistas=cargadas(antes),marcas=cargadas(p);
  if(x.a==='cargaParcial'&&completo(p,'cargas')&&iguales(p.items,x.items)){
   const saco=x.items.some(t=>r.toques?.[t.id]===false||vistas[t.id]&&!x.marcas[t.id]);
   return saco?{motivo:'La carga de este pedido ya se confirmó desde otro equipo.'}:{hecho:true}
  }
  if(v.estado!=='Preparando')return {motivo:'La ruta ya salió.'};
  if(!igual('revision'))return {motivo:'Este pedido se volvió a abrir para revisarlo.'};
  if(!igual('incidencia'))return {motivo:ahora.incidencia?'Este pedido tiene un problema anotado.':'Se resolvió el problema que tenía este pedido.'};
  if(!igual('cliente'))return {motivo:'Cambió el cliente de este pedido.'};
  if(!igual('remito'))return {motivo:'Cambió el remito de este pedido.'};
  if(carga||x.a==='controlPedido'){
   if(!igual('items'))return {motivo:'Cambiaron los productos de este pedido.'};
   if(!carga)return {x};
   if(!igual('controles'))return {motivo:'Cambió el control de este pedido.'};
   // El orden de carga entre paradas lo comprueba el servidor al guardar.
   if(x.a==='cargaPedido'){
    const faltan=x.items.filter(t=>vistas[t.id]&&!marcas[t.id]);
    return faltan.length?{motivo:'Desde otro equipo sacaron la marca de: '+faltan.map(t=>t.producto).join(', ')+'.'}:{x}
   }
   // Cada uno conserva lo suyo: sólo se aplica lo que esta persona tocó.
   for(const {id} of x.items){
    const quiere=r.toques?.[id]??(!!x.marcas[id]!==!!vistas[id]?!!x.marcas[id]:null);
    if(quiere===true)marcas[id]=true;else if(quiere===false)delete marcas[id]
   }
   return iguales(marcas,cargadas(p))?{hecho:true}:{x:{...x,marcas}}
  }
  if(!igual('producto','cantidad','medida','enviado','sustituto','cantSub','sub','detalle'))return {motivo:'Cambió este producto del pedido.'};
  if(!igual('hecho'))return {motivo:ahora.hecho?'Este producto ya se había dado por armado.':'Este producto se volvió a abrir.'};
  // Una foto se suma a las que haya: no reemplaza ninguna.
  if(x.a==='pesada')return {x};
  if(!igual('peso'))return {motivo:ahora.peso==null?'Borraron el peso de este producto.':'Ya habían anotado otro peso: '+String(ahora.peso).replace('.',',')+' kg.'};
  if(x.a==='separar'&&['imagenes','subfotos'].some(c=>antes[c].some(f=>!ahora[c].includes(f))))return {motivo:'Sacaron una foto de este producto.'};
  return {x}
 }
 // Al descartar se va lo que no se pudo guardar y lo que dependía de eso. Lo demás sigue su curso.
 const afectadas=(datos,k)=>{
  const malas=datos.filter(r=>r.x.k===k&&r.conflicto);
  return datos.filter(r=>r.x.k===k&&malas.some(m=>m.x.i==null||String(m.x.i)===String(r.x.i)))
 };
 // Un error interno de la base no le sirve a quien reparte.
 const explicar=e=>/violates|denied|duplicate|invalid|null value|row-level/i.test(e.message)?'La app no pudo guardar esta marca. Avisá a oficina.':e.message;
 function proyectar(v,x){
  const p=parada(v,x.k),t=tarea(p,x.i);
  if(!p||aplicado(v,x))return;
  switch(x.a){
   case 'pesada':(t[fotos(x)]??=[]).push(x.archivo);break;
   case 'pesoManual':t.peso=x.peso;break;
   case 'separar':
    t.hecho=true;p.etapa=p.tareas.every(z=>z.hecho)?'listo':'preparando';
    (v.separados??=[]).unshift([x.k,x.i]);break;
   case 'controlPedido':p.controles=Object.fromEntries(x.items.map(t=>[t.id,true]));p.lineas=x.items;break;
   case 'cargaParcial':p.cargas={...p.cargas};if(Object.keys(x.marcas).length)p.cargas._parcial=x.marcas;else delete p.cargas._parcial;break;
   case 'cargaPedido':p.cargas=Object.fromEntries(x.items.map(t=>[t.id,true]));break;
  }
 }
 let conexion;
 function abrir(){
  if(!conexion)conexion=new Promise((ok,fallo)=>{
   const req=indexedDB.open('marcial-preparacion-v1',1);
   req.onupgradeneeded=()=>{req.result.createObjectStore('colas');req.result.createObjectStore('fotos')};
   req.onerror=()=>fallo(req.error);
   req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();conexion=null};db.onclose=()=>{conexion=null};ok(db)}
  }).catch(err=>{conexion=null;throw err});
  return conexion
 }
 async function iniciar({cuenta,activo,consultar,subir,cambio,refrescar,fuera}){
  let filas=[],timer,procesando=false,fallos=0,detenido=false,error='',guardando=0,confirmadas=0;
  // Versión de cada ruta que ya incluye lo guardado desde este equipo.
  const guardadas=new Map();
  const canal=typeof BroadcastChannel==='function'?new BroadcastChannel('marcial-preparacion-v1'):null;
  const vigente=()=>!detenido&&activo();
  const exigir=()=>{if(!vigente())throw Error('La sesión cambió')};
  const aviso=()=>{if(vigente())cambio(filas,error,guardando)};
  const clave=id=>[cuenta,id];
  async function transaccion(editar){
   const db=await abrir();exigir();
   return new Promise((ok,fallo)=>{
    const tx=db.transaction(['colas','fotos'],editar?'readwrite':'readonly');
    const tabla=tx.objectStore('colas'),req=tabla.get(cuenta);
    let datos,resultado,err;
    req.onsuccess=()=>{
     try{
      exigir();datos=req.result||[];
      if(editar){resultado=editar(datos,tx.objectStore('fotos'));tabla.put(datos,cuenta)}
     }catch(e){err=e;tx.abort()}
    };
    tx.onabort=()=>fallo(err||tx.error||Error('No se guardó en el dispositivo'));
    tx.oncomplete=()=>{
     filas=datos;
     if(vigente()){aviso();if(editar)canal?.postMessage(cuenta)}
     ok(resultado)
    }
   })
  }
  async function foto(id){
   const db=await abrir();exigir();
   return new Promise((ok,fallo)=>{
    const req=db.transaction('fotos').objectStore('fotos').get(clave(id));
    req.onsuccess=()=>ok(req.result);req.onerror=()=>fallo(req.error)
   })
  }
  function programar(ms=0){
   clearTimeout(timer);
   if(vigente()&&filas.length&&navigator.onLine)timer=setTimeout(procesar,ms)
  }
  async function agregar(v,x,blob,toques){
   exigir();
   const base=huella(v,x);
   if(!tipos.has(x.a)||!base||v.prueba||v.estado!=='Preparando')throw Error('Revisá la etapa del pedido.');
   const r={id:crypto.randomUUID(),v:v.id,base,x,...(toques?{toques}:{})};
   guardando++;aviso();
   try{
    await transaccion((datos,fotos)=>{
     if(datos.some(q=>q.x.k===x.k&&q.conflicto))throw Object.assign(Error('Este pedido cambió. Revisá cómo quedó antes de seguir.'),{revisar:true});
     const ult=datos[datos.length-1];
     if(ult&&!ult.req&&x.a==='cargaParcial'&&ult.x.a===x.a&&ult.v===v.id&&ult.x.k===x.k&&
       iguales({...ult.base,cargas:null},{...base,cargas:null})&&
       (iguales(ult.base.cargas,base.cargas)||iguales(ult.x.marcas,base.cargas?._parcial||{}))){
      r.base=ult.base;r.toques={...ult.toques,...toques};datos.pop()
     }
     if(blob)fotos.put(blob,clave(r.id));
     datos.push(r)
    });
    error='';programar(x.a==='cargaParcial'?300:0);
    const copia=JSON.parse(JSON.stringify(v));
    proyectar(copia,x);return copia
   }catch(e){
    if(e.revisar)throw e;
    error='No se guardó el cambio. Revisá el espacio del dispositivo y repetilo.';
    throw Error(error)
   }finally{guardando--;aviso()}
  }
  const coincide=(r,v)=>r.v===v.id&&!!parada(v,r.x.k);
  function vista(v){
   if(!v||v.estado!=='Preparando'||v.prueba)return v;
   const relevantes=filas.filter(r=>coincide(r,v));
   if(!relevantes.length)return v;
   const copia=JSON.parse(JSON.stringify(v)),omitidos=new Set();
   for(const r of relevantes){
    if(omitidos.has(r.x.k))continue;
    const q=r.conflicto?{motivo:r.conflicto}:resolver(copia,r);
    if(q.motivo||q.fuera)omitidos.add(r.x.k);else if(q.x)proyectar(copia,q.x)
   }
   return copia
  }
  // Una lectura que salió antes de guardar una marca puede volver después y no traerla.
  // La marca ya no está en la cola para completarla: esa lectura no sirve y hay que repetirla.
  function atrasada(v,n){return !!v&&(v.id==='sin-ruta'?n!==confirmadas:Number(v.version)<(guardadas.get(v.id)||0))}
  async function quitar({id,v},version){
   confirmadas++;
   if(v!=='sin-ruta')guardadas.set(v,Math.max(guardadas.get(v)||0,Number(version)||0));
   await transaccion((datos,fotos)=>{
    const i=datos.findIndex(r=>r.id===id);
    if(i<0)return;
    fotos.delete(clave(id));datos.splice(i,1)
   });
   refrescar()
  }
  async function descartar(k){
   await transaccion((datos,fotos)=>{
    for(const r of afectadas(datos,k)){fotos.delete(clave(r.id));datos.splice(datos.indexOf(r),1)}
   });
   error='';refrescar();programar()
  }
  // Se van solo las marcas de ese pedido. Se avisa y los demás siguen sin esperar a nadie.
  async function soltar({x:{k},base}){
   await transaccion((datos,fotos)=>{
    for(const r of datos.filter(q=>q.x.k===k)){fotos.delete(clave(r.id));datos.splice(datos.indexOf(r),1)}
   });
   fuera?.({k,cliente:base?.cliente});refrescar()
  }
  const conflicto=async(r,motivo)=>{
   await transaccion(datos=>{
    const q=datos.find(a=>a.id===r.id);
    if(q)q.conflicto=motivo
   });
   refrescar()
  };
  // Sólo para la cola con ruta de archivo y solicitud inmutables.
  async function acotado(peticion){
   let reloj;
   try{
    return await Promise.race([peticion,new Promise((_,fallo)=>{
     reloj=setTimeout(()=>fallo(Error('Falta la confirmación')),30000)
    })])
   }finally{clearTimeout(reloj)}
  }
  async function enviar(r,ultimo){
   const {v,id}=r,previo=v==='sin-ruta';
   let x=r.x;
   if(!tipos.has(x.a)||r.req&&(r.req.a!==x.a||r.req.op!==id||r.req.k!==x.k))
    return conflicto(r,'La app no pudo guardar esta marca. Avisá a oficina.');
   let req=r.req;
   if(!req){
    const actual=!previo&&ultimo?.id===v?ultimo:await consultar(previo?{a:'detalle',v:null,previo:'si',ids:[x.k]}:{a:'detalle',v});
    exigir();
    if(!actual||actual.id!==v)return conflicto(r,'Esta ruta ya no está disponible.');
    const q=resolver(actual,r);
    if(q.fuera)return soltar(r);
    if(q.motivo)return conflicto(r,q.motivo);
    if(q.hecho)return quitar(r,actual.version);
    x=q.x;
    const p=parada(actual,x.k);
    req={...x,v,version:actual.version,op:id,detalle:!previo&&filas.some(q=>q.id!==id&&q.v===v&&!q.conflicto)?'si':'no'};
    if(previo)Object.assign(req,{v:null,previo:'si',ids:[x.k],sello:p.sello,tareasPrevias:p.tareas});
    // Congelar el cuerpo ANTES del envío. Incluso tras un cierre se repite el mismo op.
    req=await transaccion(datos=>{
     const q=datos.find(a=>a.id===id);
     if(q&&!q.conflicto)return q.req??=req
    });
    if(!req)return
   }
   if(x.a==='pesada'&&!r.subida){
    const blob=await foto(id);exigir();
    if(!blob)return conflicto(r,'No se encontró la foto en este equipo.');
    await acotado(subir(x.archivo,blob));
    await transaccion(datos=>{const q=datos.find(a=>a.id===id);if(q)q.subida=true})
   }
   exigir();
   const resp=await acotado(consultar(req));
   if(!resp||!Object.prototype.hasOwnProperty.call(resp,'v')||!previo&&resp.v!==v)throw Error('Sin confirmación');
   await quitar(r,req.version+1);return resp.detalle
  }
  async function ciclo(){
   await transaccion();
   let ultimo;
   while(vigente()&&navigator.onLine){
    const bloqueados=new Set(filas.filter(r=>r.conflicto).map(r=>r.x.k));
    const r=filas.find(q=>!bloqueados.has(q.x.k));
    if(!r)break;
    try{ultimo=await enviar(r,ultimo);error='';fallos=0}
    catch(e){
     ultimo=null;
     if(!vigente())return;
     // «El viaje cambió» sólo dice que alguien guardó otra cosa en el medio: se vuelve a mirar
     // el pedido y se decide por lo que cambió. Con mucho movimiento se espera un poco, sin frenar a nadie.
     const cruce=e.code==='P0001'&&/viaje cambió/i.test(e.message);
     if(e.code==='P0001'&&FUERA.test(e.message)){await soltar(r);continue}
     if(cruce||e.code==='P0001'&&/cambió el pedido|nueva ruta asignada/i.test(e.message)&&r.intentos!==2){
      const espera=cruce&&r.intentos>=2;
      await transaccion(datos=>{
       const q=datos.find(a=>a.id===r.id);
       if(q){delete q.req;q.intentos=espera?0:(q.intentos||0)+1}
      });
      if(espera)throw e;
      continue
     }
     if(['P0001','42501','23505','23503','22023','23514'].includes(e.code)){
      await conflicto(r,explicar(e));continue
     }
     throw e
    }
   }
  }
  async function procesar(){
   if(procesando||!vigente()||!navigator.onLine)return;
   procesando=true;
   try{
    if(navigator.locks)await navigator.locks.request('marcial-prep:'+cuenta,ciclo);
    else await ciclo()
   }catch{
    error='Esperando confirmación';fallos++;programar(Math.min(60000,1500*2**Math.min(fallos,5))+Math.random()*500)
   }finally{
    procesando=false;aviso();
    if(!fallos&&filas.length){
     const bloqueados=new Set(filas.filter(r=>r.conflicto).map(r=>r.x.k));
     if(filas.some(r=>!bloqueados.has(r.x.k)))programar(350)
    }
   }
  }
  async function recargar(){
   if(!vigente())return;
   try{await transaccion();refrescar();programar(300)}catch{error='Revisá el almacenamiento local';aviso()}
  }
  if(canal)canal.onmessage=e=>{if(e.data===cuenta)recargar()};
  await transaccion();
  // Un aviso que quedó trabado con la versión anterior tampoco necesita que nadie lo revise.
  for(let r;r=filas.find(q=>FUERA.test(q.conflicto||''));)await soltar(r);
  programar();
  return {agregar,vista,foto,tipos,cuenta,pendientes:()=>filas,atrasada,confirmadas:()=>confirmadas,
   trabado:k=>filas.some(r=>r.x.k===k&&r.conflicto),afectadas:k=>afectadas(filas,k),descartar,reanudar:()=>{aviso();programar()},
   cerrar(){detenido=true;clearTimeout(timer);canal?.close()}}
 }
 return {iniciar,tipos}
})();
