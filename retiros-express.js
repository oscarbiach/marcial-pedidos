/* Evidencia rápida de retiros: comparte fotos/pesos, sin etapas de preparación. */
(()=>{
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const pedir=q=>RepartoRed.pedir(q),rutas=x=>[x?.foto,...(x?.fotos_extra||[])].filter(Boolean);
 const camara=()=>'<svg class="ico ico-sm" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M8 5l2-2h4l2 2h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/><circle cx="12" cy="13" r="4"/></svg>';
 const cache=new Map();let vista=null,timer,leyendo=false,leido=0;
 function boton(p,rapido=false){
  if(rapido&&(p.estado!=='Pendiente'||!window.PuestosMarcial?.accion?.('pedido.foto_retiro')))return '';
  if(!p.retiro||p.enCola||p.errorCola||!state.pin||!['Pendiente','Despachado'].includes(p.estado))return '';
  return `<button type="button" class="btn btn-outline rx-camera${rapido?' rx-rapido':''}${cache.get(p.id)?' rx-con-datos':''}" data-retiro-fotos="${esc(p.id)}" aria-label="Fotos y pesos de ${esc(p.cliente)}">${camara()} ${rapido?'Fotos':'Fotos y pesos'}</button>`;
 }
 function marcar(){document.querySelectorAll('[data-retiro-fotos]').forEach(b=>b.classList.toggle('rx-con-datos',!!cache.get(b.dataset.retiroFotos)));}
 async function refrescar(){
  if(leyendo||!state.pin||document.hidden)return;leyendo=true;const usuario=state.who;
  try{
   const ids=new Set([...document.querySelectorAll('[data-retiro-fotos]')].map(b=>b.dataset.retiroFotos));
   const pedidos=state.pedidos.filter(p=>ids.has(String(p.id))),items=pedidos.flatMap(p=>p.items.map(i=>i.id)),rows=[];
   for(let n=0;n<items.length;n+=150){const r=await pedir(sb.from('prep_items').select('item_id,peso,foto,fotos_extra').in('item_id',items.slice(n,n+150)));if(r.error)throw r.error;rows.push(...r.data||[]);}
   if(usuario!==state.who)return;
   const conDatos=new Set(rows.filter(x=>x.peso>0||rutas(x).length).map(x=>String(x.item_id)));
   pedidos.forEach(p=>cache.set(p.id,p.items.some(i=>conDatos.has(String(i.id)))));marcar();leido=Date.now();
  }catch{/* La consulta puntual permite reintentar si falla la conexión. */}finally{leyendo=false;}
 }
 const programar=()=>{clearTimeout(timer);timer=setTimeout(refrescar,180);};
 function estado(s,it,texto,error=false){const e=s.doc.querySelector(`[data-rx-status="${it.id}"]`);if(e){e.textContent=texto;e.classList.toggle('rx-error',error);}}
 async function resultado(s,it,args){
  if(state.who!==s.usuario||!state.pin)throw Error('Cambió la sesión. Volvé a abrir el retiro.');
  const r=await pedir(sb.rpc('retiro_evidencia_guardar',{p_item:it.id,p_producto:it.prod,p_cantidad:it.qty,p_quien:s.usuario,...args}));
  if(r.error)throw r.error;const x=Array.isArray(r.data)?r.data[0]:r.data;if(!x)throw Error('No llegó la confirmación. Reintentá.');
  s.rows.set(it.id,x);cache.set(s.p.id,[...s.rows.values()].some(x=>x.peso>0||rutas(x).length));marcar();return x;
 }
 function peso(s,it){
  clearTimeout(s.timers.get(it.id));s.timers.delete(it.id);
  if(!s.drafts.has(it.id))return s.chain;
  const texto=s.drafts.get(it.id),numero=texto.trim()===''?null:Number(texto.trim().replace(',','.'));
  if(numero!==null&&(!Number.isFinite(numero)||numero<=0||numero>10000)){estado(s,it,'Revisá el peso.',true);return s.chain;}
  // Se retira del borrador solo cuando el servidor confirma el valor más reciente.
  return encolar(s,it,async()=>{
   await resultado(s,it,{p_cambiar_peso:true,p_peso:numero,p_anterior:s.rows.get(it.id)?.peso??null});
   if(s.drafts.get(it.id)===texto)s.drafts.delete(it.id);
  },()=>peso(s,it),'peso');
 }
 function fallo(s,it,key,reintentar){
  const lista=s.errores.get(it.id)||new Map();if(reintentar)lista.set(key,reintentar);else lista.delete(key);
  if(lista.size)s.errores.set(it.id,lista);else s.errores.delete(it.id);
 }
 function encolar(s,it,accion,reintentar,key){
  s.pendientes++;estado(s,it,'Guardando…');fallo(s,it,key,null);
  s.chain=s.chain.then(async()=>{
   try{await accion();fallo(s,it,key,null);estado(s,it,s.errores.has(it.id)?'Hay cambios sin guardar.':s.drafts.has(it.id)?'Cambios pendientes':'Guardado',s.errores.has(it.id));}
   catch(e){fallo(s,it,key,reintentar);estado(s,it,e.message||'No se pudo guardar.',true);}
   finally{s.pendientes--;const b=s.doc.querySelector(`[data-rx-retry="${it.id}"]`);if(b)b.hidden=!s.errores.has(it.id);}
  });return s.chain;
 }
 async function urls(s,paths){
  const faltan=paths.filter(p=>!s.fotos.has(p));if(!faltan.length)return;
  const r=await pedir(sb.storage.from('preparacion').createSignedUrls(faltan,3600));if(r.error)throw r.error;
  (r.data||[]).forEach(f=>{if(f.signedUrl)s.fotos.set(f.path,f.signedUrl);});
 }
 function galeria(s,it){
  const row=s.rows.get(it.id)||{},g=s.doc.querySelector(`[data-rx-gallery="${it.id}"]`);if(!g)return;
  g.classList.toggle('rx-revisar',!!row.revisar_edicion);
  g.innerHTML=rutas(row).map((path,i)=>`<div class="rx-thumb"><button type="button" data-rx-view="${it.id}" data-path="${esc(path)}" aria-label="Ver foto ${i+1} de ${esc(it.prod)}">${s.fotos.get(path)?`<img src="${esc(s.fotos.get(path))}" alt="Foto ${i+1}">`:'Foto'}</button>${s.editable?`<button type="button" class="rx-delete" data-rx-delete="${it.id}" data-path="${esc(path)}" aria-label="Eliminar foto ${i+1} de ${esc(it.prod)}">×</button>`:''}</div>`).join('');
 }
 async function cerrar(s){
  if(vista!==s||s.cerrando)return;s.cerrando=true;
  s.doc.querySelectorAll('input,button').forEach(e=>e.disabled=true);
  for(const it of s.p.items)peso(s,it);
  await s.chain;
  if(s.drafts.size||s.errores.size){s.cerrando=false;s.doc.querySelectorAll('input,button').forEach(e=>e.disabled=false);s.doc.querySelector('.rx-global').innerHTML='Hay cambios sin guardar. Revisá el producto señalado. <button type="button" data-rx-discard>Cerrar sin guardar</button>';return;}
  s.doc.close();
 }
 async function abrir(id){
  if(vista||!state.pin)return;const p=state.pedidos.find(p=>String(p.id)===String(id));if(!p?.retiro)return;
  const doc=document.createElement('dialog');doc.className='rx-dialog';
  const s={doc,p,usuario:state.who,rows:new Map(),fotos:new Map(),drafts:new Map(),timers:new Map(),errores:new Map(),chain:Promise.resolve(),pendientes:0,editable:false};vista=s;
  doc.innerHTML=`<header><div><h2>${esc(p.cliente)}</h2><span>Fotos y pesos · Retiro</span></div><button type="button" data-rx-close aria-label="Cerrar fotos y pesos">×</button></header><div class="rx-body">Cargando…</div><p class="rx-global" role="status"></p>`;
  document.body.append(doc);doc.showModal();
  doc.addEventListener('cancel',e=>{e.preventDefault();if(!doc.querySelector('.rf-viewer'))cerrar(s);});
  doc.addEventListener('close',()=>{s.timers.forEach(clearTimeout);for(const url of s.fotos.values())if(url.startsWith('blob:'))URL.revokeObjectURL(url);doc.remove();if(vista===s)vista=null;programar();});
  let fondo=false;doc.addEventListener('pointerdown',e=>{fondo=e.target===doc;});
  doc.addEventListener('click',async e=>{
   if(e.target===doc&&fondo||e.target.closest('[data-rx-close]'))return cerrar(s);
   if(e.target.closest('[data-rx-discard]')&&!s.pendientes){s.doc.close();return;}
   const b=e.target.closest('button');if(!b)return;
   const clave=['rxAdd','rxDelete','rxView','rxRetry'].find(k=>b.dataset[k]);if(!clave)return;
   const it=s.p.items.find(it=>String(it.id)===b.dataset[clave]);if(!it)return;
   if(clave==='rxView')return RepartoFotos.abrir({parent:doc,clase:'rx-viewer',titulo:it.prod,origen:b,seleccionada:b.dataset.path,fotos:rutas(s.rows.get(it.id)).map(path=>({path,url:s.fotos.get(path)})),revisar:!!s.rows.get(it.id)?.revisar_edicion});
   if(!s.editable)return;
   if(clave==='rxRetry'){for(const retry of [...(s.errores.get(it.id)?.values()||[])])retry();return;}
   if(clave==='rxAdd'){s.elegido=it;const input=doc.querySelector('[type=file]');input.value='';input.click();}
   if(clave==='rxDelete'){
    const path=b.dataset.path;const quitar=()=>encolar(s,it,async()=>{await resultado(s,it,{p_ruta:path,p_quitar:true});galeria(s,it);},quitar,'quitar:'+path);quitar();
   }
  });
  try{
   const r=await pedir(sb.from('pedidos').select('*,pedido_items(*)').eq('id',id).is('eliminado_en',null));if(r.error)throw r.error;
   if(!r.data?.[0]?.retiro)throw Error('El retiro ya no está disponible.');s.p=mapPedido_(r.data[0]);s.editable=s.p.estado==='Pendiente';
   const ids=s.p.items.map(i=>i.id),pr=ids.length?await pedir(sb.from('prep_items').select('*').in('item_id',ids)):{data:[]};if(pr.error)throw pr.error;
   if(vista!==s)return;s.rows=new Map((pr.data||[]).map(x=>[x.item_id,x]));await urls(s,[...s.rows.values()].flatMap(rutas));if(vista!==s)return;
   doc.querySelector('.rx-body').innerHTML=s.p.items.map(it=>`<section class="rx-product"><div class="rx-name"><b>${esc(it.prod)}</b><span>${esc(repCantidad(it))}</span></div><div class="rx-fields"><label>Peso <span><input data-rx-peso="${it.id}" inputmode="decimal" autocomplete="off" aria-label="Peso de ${esc(it.prod)} en kg" placeholder="—" value="${esc(s.rows.get(it.id)?.peso??'')}" ${s.editable?'':'readonly'}> kg</span></label>${s.editable?`<button type="button" data-rx-add="${it.id}">${camara()} Agregar fotos</button>`:''}</div><div class="rx-gallery" data-rx-gallery="${it.id}"></div><span data-rx-status="${it.id}" class="rx-status" role="status"></span><button type="button" data-rx-retry="${it.id}" hidden>Reintentar</button></section>`).join('')+`<input type="file" accept="image/*" multiple hidden>`;
   for(const it of s.p.items)galeria(s,it);
   doc.querySelectorAll('[data-rx-peso]').forEach(input=>{
    const it=s.p.items.find(it=>String(it.id)===input.dataset.rxPeso);
    input.oninput=()=>{if(!s.editable)return;s.drafts.set(it.id,input.value);fallo(s,it,'peso',null);estado(s,it,'');clearTimeout(s.timers.get(it.id));s.timers.set(it.id,setTimeout(()=>peso(s,it),750));};
    input.onblur=()=>{if(s.editable)peso(s,it);};
   });
   doc.querySelector('[type=file]').onchange=e=>{
    const it=s.elegido;if(!it||!s.editable)return;
    for(const file of [...e.target.files]){
     const path=`pedido-${s.p.id}/${it.id}-retiro-${crypto.randomUUID()}.jpg`;let subido=false,blob;
     const subir=()=>encolar(s,it,async()=>{
      if(state.who!==s.usuario||!state.pin)throw Error('Cambió la sesión. Volvé a abrir el retiro.');
      if(!subido){blob=await pedir(Preparacion.fotoConTexto(file,[s.p.cliente,it.prod]));const r=await pedir(sb.storage.from('preparacion').upload(path,blob,{contentType:'image/jpeg',upsert:true}));if(r.error)throw r.error;subido=true;}
      await resultado(s,it,{p_ruta:path});s.fotos.set(path,URL.createObjectURL(blob));galeria(s,it);
     },subir,path);subir();
    }
   };
  }catch(e){if(vista===s)doc.querySelector('.rx-body').textContent=e.message||'No se pudo cargar. Cerrá y volvé a intentar.';}
 }
 document.addEventListener('click',e=>{const b=e.target.closest('[data-retiro-fotos]');if(b){e.preventDefault();e.stopPropagation();abrir(b.dataset.retiroFotos);}},true);
 document.addEventListener('pointerdown',e=>{if(e.target.closest('[data-retiro-fotos]'))e.stopPropagation();},true);
 document.addEventListener('mousedown',e=>{if(e.target.closest('[data-retiro-fotos]'))e.stopPropagation();},true);
 const root=document.getElementById('detailBody');if(root)new MutationObserver(programar).observe(root,{childList:true,subtree:true});
 // Los avisos en vivo de Reparto ya piden esta lectura cuando cambia una foto o un peso.
 // Con avisos alcanza un respaldo por minuto. Sin avisos, o si la última lectura falló, cada 15 segundos.
 setInterval(()=>{
  if(vista&&vista.usuario!==state.who)vista.doc.close();
  if(activeTab!=='pedidos')return;
  if(window.RepartoVivo?.enVivo?.()===true&&Date.now()-leido<59000)return;
  programar();
 },15000);
 let fotoHabilitada;
 window.addEventListener('marcial-permisos',()=>{
  const permiso=!!window.PuestosMarcial?.accion?.('pedido.foto_retiro');
  if(fotoHabilitada===permiso)return;
  fotoHabilitada=permiso;
  if(state.pin&&typeof activeTab!=='undefined'&&activeTab==='pedidos'&&typeof renderPedidos==='function')renderPedidos()
 });
 window.RetiroExpress={boton,abrir,refrescar:programar,iniciar(){if(vista&&vista.usuario!==state.who)vista.doc.close();cache.clear();leido=0;programar();}};
})();
