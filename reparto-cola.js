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
 function compatible(v,r){
  const antes=r.base,ahora=huella(v,r.x);
  if(!antes||!ahora||v.estado!=='Preparando'||v.prueba)return false;
  if(iguales(antes,ahora))return true;
  // Un resultado idéntico es compatible sólo para el mismo producto y revisión.
  if(!aplicado(v,r.x))return false;
  const campos={separar:['hecho'],pesoManual:['peso'],controlPedido:['controles'],cargaParcial:['cargas'],cargaPedido:['cargas'],pesada:['imagenes','subfotos']};
  const filtrar=o=>Object.fromEntries(Object.entries(o).filter(([k])=>!campos[r.x.a].includes(k)));
  return iguales(filtrar(antes),filtrar(ahora))
 }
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
 async function iniciar({cuenta,activo,consultar,subir,cambio,refrescar}){
  let filas=[],timer,procesando=false,fallos=0,detenido=false,error='',guardando=0;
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
  async function agregar(v,x,blob){
   exigir();
   const base=huella(v,x);
   if(!tipos.has(x.a)||!base||v.prueba||v.estado!=='Preparando')throw Error('Revisá la etapa del pedido.');
   const r={id:crypto.randomUUID(),v:v.id,base,x};
   guardando++;aviso();
   try{
    await transaccion((datos,fotos)=>{
     if(datos.some(q=>q.x.k===x.k&&q.conflicto))throw Error('Resolvé el conflicto antes de seguir.');
     const ult=datos[datos.length-1];
     if(ult&&!ult.req&&x.a==='cargaParcial'&&ult.x.a===x.a&&ult.v===v.id&&ult.x.k===x.k&&
       iguales({...ult.base,cargas:null},{...base,cargas:null})&&
       (iguales(ult.base.cargas,base.cargas)||iguales(ult.x.marcas,base.cargas?._parcial||{}))){
      r.base=ult.base;datos.pop()
     }
     if(blob)fotos.put(blob,clave(r.id));
     datos.push(r)
    });
    error='';programar(x.a==='cargaParcial'?300:0);
    const copia=JSON.parse(JSON.stringify(v));
    proyectar(copia,x);return copia
   }catch(e){
    error=e.message?.includes('conflicto')?e.message:'No se guardó el cambio. Revisá el espacio del dispositivo y repetilo.';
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
    if(!r.conflicto&&aplicado(copia,r.x))continue;
    if(omitidos.has(r.x.k)||r.conflicto||!compatible(copia,r)){omitidos.add(r.x.k);continue}
    proyectar(copia,r.x)
   }
   return copia
  }
  async function quitar(id,manual=false){
   await transaccion((datos,fotos)=>{
    const i=datos.findIndex(r=>r.id===id);
    if(i<0||manual&&!datos[i].conflicto)return;
    fotos.delete(clave(id));datos.splice(i,1)
   });
   refrescar();if(manual)programar()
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
   const {x,v,id}=r,previo=v==='sin-ruta';
   if(!tipos.has(x.a)||r.req&&(r.req.a!==x.a||r.req.op!==id||r.req.k!==x.k))
    return conflicto(r,'La solicitud local no es válida. No se envió.');
   let req=r.req;
   if(!req){
    const actual=!previo&&ultimo?.id===v?ultimo:await consultar(previo?{a:'detalle',v:null,previo:'si',ids:[x.k]}:{a:'detalle',v});
    exigir();
    if(!actual||actual.id!==v||!compatible(actual,r))
     return conflicto(r,'Cambió el pedido, el orden o la etapa. Revisá las marcas antes de seguir.');
    if(aplicado(actual,x))return quitar(id);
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
    if(!blob)return conflicto(r,'Falta la imagen local. Revisá la foto.');
    await acotado(subir(x.archivo,blob));
    await transaccion(datos=>{const q=datos.find(a=>a.id===id);if(q)q.subida=true})
   }
   exigir();
   const resp=await acotado(consultar(req));
   if(!resp||!Object.prototype.hasOwnProperty.call(resp,'v')||!previo&&resp.v!==v)throw Error('Sin confirmación');
   await quitar(id);return resp.detalle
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
     if(e.code==='P0001'&&/viaje cambió|cambió el pedido|nueva ruta asignada/i.test(e.message)&&r.intentos!==2){
      await transaccion(datos=>{
       const q=datos.find(a=>a.id===r.id);
       if(q){delete q.req;q.intentos=(q.intentos||0)+1}
      });
      continue
     }
     if(['P0001','42501','23505','23503','22023','23514'].includes(e.code)){
      await conflicto(r,e.message);continue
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
  await transaccion();programar();
  return {agregar,vista,foto,tipos,cuenta,pendientes:()=>filas,quitar:id=>quitar(id,true),reanudar:()=>{aviso();programar()},
   cerrar(){detenido=true;clearTimeout(timer);canal?.close()}}
 }
 return {iniciar,tipos}
})();
