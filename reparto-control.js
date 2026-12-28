/* Resumen de remito y carga. El servidor confirma control, despacho y reposición. */
(function(){
 'use strict';
 const fotosDe=(x,sub=false)=>{const first=sub?x.sustituto_foto:x.foto;return first?[...new Set([first,...(sub?x.sustituto_fotos_extra:x.fotos_extra)||[]])]:[];};
 const pedir = window.RepartoRed.pedir;
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const S={open:false,epoch:0,revision:0,ids:[],rows:[],fotos:new Map(),busy:false,loading:false,again:false,error:'',actionError:'',expanded:new Set(),timer:null,interacting:false,repaint:false};
 const qty=n=>Number(n).toLocaleString('es-AR',{maximumFractionDigits:3});
 const unit=m=>({unidad:'un.',kg:'kg',caja:'cajas',tira:'tiras'}[m]||'');
 const oficina=()=>['Oscar','Thiago','Joaquin','PASILLO'].includes(state.who)&&matchMedia('(hover:hover) and (pointer:fine)').matches;
 function pesoVista(r,x,sub,fallback){
  const peso=sub?x.sustituto_peso:x.peso,revision=sub?x.sustituto_peso_revision:x.peso_revision,foto=sub?x.sustituto_foto:x.foto;
  const duda=revision==='dudoso'||!!window.LECTOR_PESOS_ACTIVO&&!!foto&&!(Number(peso)>0),texto=duda?'¿'+(Number(peso)>0?qty(peso)+' kg':'Sin peso')+'?':fallback;
  const clase=revision==='confirmado'?'rc-weight-ok':duda?'rc-weight-doubt':'',cantidad=duda&&!(Number(peso)>0)?`<strong>${esc(fallback)}</strong>`:'';
  if(oficina()&&r.pedido.estado==='Pendiente'&&x.item_id&&(duda||revision==='confirmado'||foto))return `${cantidad}<button class="rc-weight ${clase}" data-rc="peso" data-id="${esc(r.pedido.id)}" data-item="${x.item_id}" data-sub="${sub?'1':'0'}" aria-label="Revisar peso: ${esc(texto)}">${esc(texto)}</button>`;
  return `${cantidad}<strong class="${clase}">${esc(texto)}</strong>`;
 }
 const faltante=(it,x)=>x.falta?Math.max(0,Number(it.qty)-Number(x.enviado||0)-Number(x.sustituye||0)):0;
 function abrir(ids,modo){
  if(S.busy)return;
  if(window.ArmadoPedido&&!ArmadoPedido.cerrar())return;
  S.epoch++;S.open=true;S.ids=[...new Set(ids)];S.rows=[];S.leido=0;S.modo=modo;S.error='';S.actionError='';S.expanded=new Set(S.ids);S.focus=document.activeElement;
  let r=$('rc-raiz');
  if(!r){r=document.createElement('section');r.id='rc-raiz';r.className='rc';r.setAttribute('role','dialog');r.setAttribute('aria-modal','true');r.setAttribute('aria-labelledby','rc-title');r.addEventListener('click',clic);r.addEventListener('pointerdown',e=>{S.interacting=true;S.backdropDown=e.target===r;});document.body.appendChild(r);}
  S.interacting=false;S.repaint=false;
  r.hidden=false;window.TecladoReparto?.montar(r);$('appShell').inert=true;document.body.classList.add('rc-abierto');pintar();r.querySelector('[data-rc="cerrar"]')?.focus();cargar();
  clearInterval(S.timer);S.timer=setInterval(respaldo,15000);
 }
 function cerrar(force=false){
  if(S.busy&&!force){toast('Esperá a que termine de guardarse.');return false;}
  if(force)S.busy=false;
  S.open=false;S.epoch++;clearInterval(S.timer);clearTimeout(S.debounce);S.debounce=null;
  if($('rc-raiz'))$('rc-raiz').hidden=true;
  $('appShell').inert=false;document.body.classList.remove('rc-abierto');
  if(!force&&S.focus?.isConnected)S.focus.focus({preventScroll:true});
  return true;
 }
 // Con avisos en vivo alcanza una lectura de respaldo por minuto. Sin avisos, o tras un error, cada 15 segundos.
 function respaldo(){
  if(!S.error&&S.leido&&window.RepartoVivo?.enVivo?.()===true&&Date.now()-S.leido<59000)return;
  cargar();
 }
 // Un aviso que seguro es de otro pedido no cambia este resumen. Ante la duda, se relee.
 function ajeno(tabla,cambio){
  if(!cambio||!S.leido||S.loading||S.busy||S.debounce||S.rows.length!==S.ids.length)return false;
  const fila=k=>cambio.new?.[k]??cambio.old?.[k],items=S.rows.flatMap(r=>r.pedido.pedido_items||[]);
  const otroPedido=id=>id!=null&&!S.ids.some(x=>String(x)===String(id));
  const otroItem=id=>id!=null&&!items.some(x=>String(x.id)===String(id));
  if(tabla==='pedidos')return otroPedido(fila('id'));
  if(tabla==='prep_cola'||tabla==='prep_pedidos')return otroPedido(fila('pedido_id'));
  if(tabla==='prep_items')return otroItem(fila('item_id'));
  if(tabla==='pedido_items')return otroItem(fila('id'))&&(cambio.eventType==='DELETE'||otroPedido(fila('pedido_id')));
  if(tabla==='prep_productos')return fila('nombre')!=null&&!items.some(x=>x.producto===fila('nombre'));
  return false;
 }
 function refrescar(tabla,cambio){
  if(!S.open||ajeno(tabla,cambio))return;
  clearTimeout(S.debounce);S.debounce=setTimeout(()=>{S.debounce=null;cargar();},120);
 }
 async function cargar(){
  if(!S.open||document.hidden)return;
  if(S.loading||S.busy){S.again=true;return;}
  const epoch=S.epoch,revision=S.revision;S.loading=true;S.again=false;
  try{
   const rows=[];
   // Acotar las consultas simultáneas cuando la camioneta tiene muchos pedidos.
   for(let i=0;i<S.ids.length;i+=6){
    const results=await Promise.all(S.ids.slice(i,i+6).map(id=>pedir(sb.rpc('prep_leer',{p_id:id}))));
    for(const r of results){if(r.error)throw r.error;if(r.data?.pedido)rows.push(r.data);}
   }
   const archivo=await pedir(sb.from('prep_retirados').select('pedido_id,item_id,producto,preparacion').in('pedido_id',S.ids).order('retirado_en'));
   if(archivo.error)throw archivo.error;
   for(const r of rows)r.retirados=(archivo.data||[]).filter(x=>x.pedido_id===r.pedido.id);
   if(epoch!==S.epoch||revision!==S.revision){S.again=true;return;}
   S.rows=rows;S.error='';S.leido=Date.now();if(S.modo==='camioneta')consultarRuta(rows);
   const paths=[...new Set(rows.flatMap(r=>[...(r.items||[]).flatMap(x=>[...fotosDe(x),...fotosDe(x,true)]),...r.retirados.flatMap(RepartoFotos.rutasRetiradas)]).filter(Boolean))];
   const missing=paths.filter(p=>!S.fotos.has(p)||S.fotos.get(p).hasta<Date.now());
   if(missing.length){
    const r=await pedir(sb.storage.from('preparacion').createSignedUrls(missing,3600));
    if(epoch!==S.epoch)return;
    (r.data||[]).forEach(x=>{if(x.signedUrl)S.fotos.set(x.path,{url:x.signedUrl,hasta:Date.now()+3300000});});
   }
  }catch(e){if(epoch===S.epoch)S.error='No se pudo actualizar. '+e.message;}
  finally{S.loading=false;if(epoch===S.epoch)pintar();if(S.again)refrescar();}
 }
 function foto(paths,nombre,expected){
  if(paths.length>1)return `<div class="rc-photo-gallery">${paths.map((p,i)=>foto([p],nombre+' · '+(i+1),expected)).join('')}</div>`;
  const path=paths[0];
  const url=path&&S.fotos.get(path)?.url;
  return url?`<button class="rc-photo" data-rc="foto" data-path="${esc(path)}" aria-label="Ver foto de ${esc(nombre)}"><img src="${esc(url)}" alt="${esc(nombre)}"></button>`:path?'<span class="rc-warning">Foto no disponible</span>':expected?'<span class="rc-warning">Sin foto</span>':'—';
 }
 function tabla(r){
  const p=mapPedido_(r.pedido),byId=new Map((r.items||[]).map(x=>[x.item_id,x])),meta=new Map((r.productos||[]).map(x=>[x.nombre,x]));
  return `<div class="rc-table-wrap"><table><thead><tr><th>Producto</th><th>Se envía</th><th>Foto</th></tr></thead><tbody>${p.items.map(it=>{
   const x=byId.get(it.id)||{},m=x.medida_real||(it.fetear?'kg':typeof it.unidades==='string'?it.unidades:medidaDe(prodInfo(it.prod),false,it.unidades));
   const enviado=x.falta?Number(x.enviado||0):it.qty,missing=faltante(it,x),weighted=!!meta.get(it.prod)?.se_pesa||m==='kg';
   const pendientePeso=weighted&&!x.separado&&!(Number(x.peso)>0);
   const real=enviado===0?'No se envía':pendientePeso?'Por pesar':Number(x.peso)>0?qty(x.peso)+' kg':qty(enviado)+' '+unit(m);
   return `<tr class="${x.revisar_edicion?'rc-edit-warning':''} ${enviado===0?'rc-not-sent':''}"><td><b>${esc(it.prod)}</b>${x.revisar_edicion?'<span class="rc-edit-icon" aria-label="Preparación a revisar">!</span>':''}${repTagsTexto(it)?`<span>${esc(repTagsTexto(it))}</span>`:''}${missing?`<span class="rc-missing">Pendiente: ${qty(missing)} ${esc(unit(m))}</span>`:''}${x.sustituto?`<span>Sustituido: ${qty(x.sustituye)} ${esc(unit(m))}</span>`:''}</td>
    <td>${enviado>0?pesoVista(r,x,false,real):`<strong>${esc(real)}</strong>`}${enviado>0&&weighted&&!(Number(x.peso)>0)&&!x.foto?'<span class="rc-warning">Sin peso registrado</span>':''}${enviado>0&&Number(x.peso)>0&&m!=='kg'?`<span>${qty(enviado)} ${esc(unit(m))}</span>`:''}</td><td>${enviado>0?foto(fotosDe(x),it.prod,weighted):'—'}</td></tr>
    ${x.sustituto?`<tr class="rc-sub-row ${x.revisar_edicion?'rc-edit-warning':''}"><td><b>${esc(x.sustituto)}</b><span>Sustituye a ${esc(it.prod)}</span></td><td>${pesoVista(r,x,true,Number(x.sustituto_peso)>0?qty(x.sustituto_peso)+' kg':qty(x.sustituto_cantidad)+' '+unit(x.sustituto_medida))}${Number(x.sustituto_peso)>0&&x.sustituto_medida!=='kg'?`<span>${qty(x.sustituto_cantidad)} ${esc(unit(x.sustituto_medida))}</span>`:''}${x.sustituto_medida==='kg'&&!(Number(x.sustituto_peso)>0)&&!x.sustituto_foto?'<span class="rc-warning">Sin peso registrado</span>':''}</td><td>${foto(fotosDe(x,true),x.sustituto,x.sustituto_medida==='kg')}</td></tr>`:''}`;
  }).join('')}</tbody></table></div>`;
 }
 const viaje=p=>[p.fecha_entrega||p.fecha_despacho||hoyArg(),p.turno||''];
 function consultarRuta(rows){
   if(S.modo!=='camioneta'||!accesoRuta(rows))return;
   const grupos=new Map();
   for(const row of rows){
     const clave=viaje(row.pedido).join('|');
     if(!grupos.has(clave))grupos.set(clave,[]);
     grupos.get(clave).push(row);
   }
   for(const grupo of grupos.values()){
     const [p_fecha,p_turno]=viaje(grupo[0].pedido);
     pedir(sb.rpc('ruta_repartidor_leer',{p_fecha,p_turno})).then(({data,error})=>{
       if(error||!S.open||rows!==S.rows||!data)return;
       for(const r of grupo){
         const i=data.paradas.findIndex(parada=>parada.pedidos.some(p=>p.id===r.pedido.id));
         const automatica=data.automatica||!data.version&&!data.paradas.length;
         r.ruta=i>=0?(automatica?'Orden de carga':'Parada')+' '+(i+1):automatica&&r.pedido.estado!=='Despachado'?'Se suma al despachar':'Fuera de la ruta';
       }
       pintar();
     }).catch(()=>{ /* La consulta de ruta no bloquea el despacho. */ });
   }
 }
 function tarjeta(r){
  const p=mapPedido_(r.pedido),control=r.control||{},loaded=!!control.cargado&&p.estado==='Despachado',available=p.estado==='Pendiente'&&r.cola?.etapa==='listo';
  const short=p.items.filter(it=>faltante(it,(r.items||[]).find(x=>x.item_id===it.id)||{})>0).length;
  const expanded=S.ids.length===1||S.expanded.has(p.id),off=S.busy||!!S.error||!available;
  const remitoOff=S.busy||!!S.error||p.estado!=='Pendiente';
  return `<article class="rc-order ${loaded?'rc-loaded':''}" data-pedido="${esc(p.id)}"><div class="rc-order-top"><div><h3>${esc(p.cliente)}${activeTab==='reparto'?'':window.AdminUI?.enlaceFicha(p.cliente)||''}</h3>${p.direccion?`<p>${esc(p.direccion)}</p>`:''}</div><span class="rc-status">${p.remitoHecho?'✓ Remito hecho':loaded?'✓ Cargado y despachado':p.estado==='Despachado'?'Despachado':!available?'En preparación':short?'Con faltantes':'Completo'}</span></div>
   ${S.modo==='camioneta'&&r.ruta?`<span class="rc-orden ${r.ruta==='Fuera de la ruta'?'rc-fuera':''}">${esc(r.ruta)}</span>`:''}
   ${p.notas?`<p class="rc-notes ${esReposicion(p)?'nota-reposicion':''}">${esc(p.notas)}</p>`:''}
   <button class="rc-expand" ${S.ids.length===1?'hidden':''} data-rc="expandir" data-id="${esc(p.id)}" aria-expanded="${expanded}">${expanded?'Ocultar productos':'Ver productos'} ${expanded?'−':'+'}</button>
   ${expanded?tabla(r)+RepartoFotos.retirados(r.retirados,S.fotos,esc):''}
   ${!available&&p.estado==='Pendiente'?'<p class="rc-notes">Si cambia el armado, revisá el remito.</p>':''}
   ${p.estado==='Despachado'?control.reposicion_id?'<p class="rc-missing">Pedido violeta de reposición creado.</p>':'':`<div class="rc-actions">
    ${(window.PuestosMarcial?.valor('_permisos_v4')?puedeMarcarRemito(p.remitoHecho):state.who!=='Mateo')?`<button data-rc="remito" data-id="${esc(p.id)}" aria-pressed="${!!p.remitoHecho}" ${remitoOff?'disabled':''}>${p.remitoHecho?'✓ Remito hecho':'Marcar remito hecho'}</button>`:''}

    ${S.modo==='camioneta'?`<button class="rc-primary" data-rc="cargar" data-id="${esc(p.id)}" ${off?'disabled':''}>Continuar en Viajes →</button>`:''}
    ${window.PuestosMarcial?.permite('reparto.armado')===false?'':`<button class="rc-edit" data-rc="editar" data-id="${esc(p.id)}" ${S.busy||p.estado!=='Pendiente'?'disabled':''}>Revisar armado</button>`}
   </div>`}</article>`;
 }
 function accesoRuta(rows){
  if(S.modo!=='camioneta'||!rows.length)return '';
  const chofer=state.who==='Mateo';
  if(chofer?window.PuestosMarcial?.permite('reparto.mi_ruta')===false:(!window.RepartoMapa?.puedePlanificar()||window.PuestosMarcial?.permite('mapa.entregas')===false))return '';
  const viajes=new Map();
  for(const {pedido:p} of rows){
   const [dia,turno]=viaje(p);
   viajes.set(dia+'|'+turno,{dia,turno});
  }
  const botones=[...viajes.values()].map(({dia,turno})=>`<button data-rc="ruta" data-dia="${esc(dia)}" data-turno="${esc(turno)}" ${S.busy?'disabled':''}>${chofer?'Ver mi ruta':'Armar ruta'} · ${turno==='manana'?'Mañana':turno==='tarde'?'Tarde':'Sin turno'}${dia===hoyArg()?'':' · '+esc(dia.split('-').reverse().join('/'))}</button>`).join('');
  return `<div class="rc-ruta"><div><b>Recorrido de entrega</b><p>En Viajes se controla, se carga y se registra la salida. El pedido queda en la calle hasta la entrega.</p></div><div>${botones}</div></div>`;
 }
 function pintar(){
  if(!S.open)return;
  if(S.interacting||$('rc-raiz')?.querySelector('.rc-viewer,.rc-weight-dialog')){S.repaint=true;return;}S.repaint=false;
  const r=$('rc-raiz'),scroll=$('rc-content')?.scrollTop||0,active=document.activeElement;
  const focus=r.contains(active)?{a:active.dataset.rc,id:active.dataset.id}:null;
  const {tarde}=horarioReparto();
  const visibles=activeTab==='reparto'&&S.modo!=='remito'?S.rows.filter(r=>repTurnoVisible(r.pedido,tarde)):S.rows;
  const loaded=visibles.filter(r=>r.control?.cargado&&r.pedido.estado==='Despachado').length;
  const html=`<div class="rc-panel"><header><div><h2 id="rc-title">${S.modo==='camioneta'?'Camioneta · Control y carga':'Resumen para remito'}</h2>${S.modo==='camioneta'?`<p>${loaded} de ${visibles.length} pedidos cargados</p>`:''}</div><button data-rc="cerrar" aria-label="Volver a Reparto">✕</button></header>
   <div id="rc-content" class="rc-content">${accesoRuta(visibles)}${S.error?`<p class="rc-error" role="alert">${esc(S.error)} <button data-rc="actualizar">Reintentar</button></p>`:''}${S.actionError?`<p class="rc-error" role="alert">${esc(S.actionError)}</p>`:''}
   ${(S.modo!=='camioneta'||state.who==='Mateo'?visibles.map(tarjeta).join(''):Turnos.grupos(visibles.map(r=>({...r,turno:r.pedido.turno})),tarjeta))||`<p>${S.loading?'Cargando pedidos…':'No hay pedidos disponibles.'}</p>`}</div></div>`;
  if(r._html===html)return;r._html=html;r.innerHTML=html;$('rc-content').scrollTop=scroll;
  if(focus?.a)[...r.querySelectorAll('[data-rc]')].find(el=>el.dataset.rc===focus.a&&el.dataset.id===focus.id)?.focus({preventScroll:true});
 }
 async function accion(id,a){
  const r=S.rows.find(x=>x.pedido.id===id);if(!r||S.busy||S.error)return;
  if(a==='remito'&&window.PuestosMarcial?.valor('_permisos_v4')&&!puedeMarcarRemito(r.pedido.remito_hecho))return;
  const epoch=S.epoch;S.revision++;S.busy=true;S.actionError='';pintar();
  try{
   const args={p_id:id,p_firma:r.firma,p_quien:state.who};
   if(a==='cargar'){const control=await pedir(sb.rpc('prep_confirmar',{...args,p_accion:'control',p_valor:true}));if(control.error)throw control.error;if(!control.data?.ok)throw Error('No se pudo registrar el control. Reintentá.');}
   const res=a==='remito'&&r.cola?.etapa!=='listo'?{data:await pedir(sbMarcarRemito(id,!r.pedido.remito_hecho))}:a==='cargar'?await pedir(sb.rpc('prep_cargar',args)):await pedir(sb.rpc('prep_confirmar',{...args,p_accion:a,p_valor:a==='remito'?!r.pedido.remito_hecho:!(r.control?.controlado&&r.control.control_firma===r.firma)}));
   if(res.error)throw res.error;if(!res.data?.ok)throw Error('No llegó la confirmación. Reintentá.');
   if(epoch!==S.epoch)return;
   if(a==='cargar'){toast(res.data.reposicion_id?'Cargado. Reposición pendiente creada.':'Pedido cargado y despachado');reload();}
   window.RepartoVivo?.refrescar();
  }catch(e){if(epoch===S.epoch)S.actionError=e.message||'No se pudo guardar. Reintentá.';}
  finally{if(epoch===S.epoch){S.busy=false;pintar();cargar();}}
 }
 function revisarPeso(id,itemId,sub){
  if(!oficina()||S.busy)return;
  const row=S.rows.find(r=>r.pedido.id===id),x=row?.items.find(x=>x.item_id===itemId);if(!x||row.pedido.estado!=='Pendiente')return;
  const peso=sub?x.sustituto_peso:x.peso,path=sub?x.sustituto_foto:x.foto,url=S.fotos.get(path)?.url,epoch=S.epoch,firma=row.firma;
  const v=document.createElement('div');v.className='rc-weight-dialog';v.setAttribute('role','dialog');v.setAttribute('aria-modal','true');v.setAttribute('aria-label','Revisar peso');
  v.innerHTML=`<div class="rc-weight-panel"><button class="rc-weight-close" data-review="cerrar" aria-label="Cerrar revisión">✕</button><h3>Revisar peso</h3>${url?`<button class="rc-weight-photo" data-review="foto" aria-label="Ampliar foto del peso"><img src="${esc(url)}" alt="Foto del peso a revisar"></button>`:'<div class="rc-weight-no-photo">Sin foto</div>'}<div class="rc-weight-step"></div><p class="rc-weight-error" role="alert"></p></div>`;
  const step=v.querySelector('.rc-weight-step'),error=v.querySelector('.rc-weight-error');
  const cerrarRevision=()=>{if(S.busy)return;v.remove();pintar();$('rc-raiz').querySelector('[data-rc="peso"]')?.focus();};
  const editar=()=>{step.innerHTML=`<form><label for="rc-peso-real">Peso real en kg</label><input id="rc-peso-real" inputmode="decimal" autocomplete="off" type="text" value="${peso?esc(qty(peso)):''}" placeholder="0,000"><button class="rc-weight-yes" type="submit" aria-label="Guardar peso corregido">✓</button></form>`;step.querySelector('form').addEventListener('submit',e=>{e.preventDefault();guardar(step.querySelector('input').value.replace(',','.'));});if(window.TecladoReparto){window.TecladoReparto.montar($('rc-raiz'));step.querySelector('input').click()}else{step.querySelector('input').focus();step.querySelector('input').select()}};
  const guardar=async value=>{
   const n=Number(value);if(!Number.isFinite(n)||n<=0||n>150){error.textContent='Ingresá un peso válido en kg.';return;}if(S.busy)return;
   S.busy=true;S.revision++;error.textContent='';v.querySelectorAll('button,input').forEach(b=>b.disabled=true);
   try{const res=await pedir(sb.rpc('prep_revisar_peso',{p_id:id,p_item:itemId,p_sub:sub,p_peso:n,p_firma:firma,p_quien:state.who}));if(res.error)throw res.error;if(!res.data?.pedido)throw Error('No llegó la confirmación. Reintentá.');if(epoch!==S.epoch)return;S.rows=S.rows.map(r=>r.pedido.id===id?res.data:r);v.remove();window.RepartoVivo?.refrescar();}
   catch(e){error.textContent=e.message||'No se pudo guardar.';}
   finally{S.busy=false;v.querySelectorAll('button,input').forEach(b=>b.disabled=false);if(epoch===S.epoch){pintar();if(!v.isConnected)cargar();}}
  };
  step.innerHTML=`<strong>${peso?'¿'+qty(peso)+' kg?':'¿Sin peso?'}</strong><div><button class="rc-weight-yes" data-review="si" aria-label="El peso está bien" ${peso?'':'disabled'}>✓</button><button class="rc-weight-no" data-review="no" aria-label="Corregir peso">✕</button></div>`;
  v.addEventListener('click',e=>{e.stopPropagation();const a=e.target.closest('[data-review]')?.dataset.review;if(S.busy)return;if(a==='foto'){const viewer=document.createElement('div');viewer.className='rc-viewer rc-review-photo';viewer.innerHTML=`<img src="${esc(url)}" alt="Foto del peso"><button aria-label="Cerrar foto">✕</button>`;viewer.addEventListener('click',ev=>{ev.stopPropagation();viewer.remove();v.querySelector('[data-review="foto"]').focus();});$('rc-raiz').appendChild(viewer);viewer.querySelector('button').focus();return;}if(e.target===v||a==='cerrar')cerrarRevision();if(a==='si')guardar(peso);if(a==='no')editar();});
  v.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();e.preventDefault();cerrarRevision();}});
  $('rc-raiz').appendChild(v);v.querySelector('[data-review="si"]:not(:disabled),[data-review="no"]').focus();
 }
 function clic(e){
  if(RepartoFotos.verRetirado(e,S.rows.flatMap(r=>r.retirados||[]),S.fotos,'rc-viewer',pintar))return;
  if(e.target===$('rc-raiz')){if(S.backdropDown)cerrar();S.backdropDown=false;return;}
  const b=e.target.closest('[data-rc]');if(!b||b.disabled)return;const a=b.dataset.rc,id=b.dataset.id;
  if(a==='cargar'){if(!S.busy&&cerrar())window.ViajesMarcial.abrir();return;}
  if(a==='ruta'){
    if(S.busy||!cerrar())return;
    if(state.who==='Mateo')window.RutaRepartidor?.abrir(b.dataset.dia,b.dataset.turno);
    else window.RepartoMapa?.planificar(b.dataset.dia,b.dataset.turno);
    return;
  }
  if(a==='cerrar')return cerrar();if(a==='actualizar')return cargar();
  if(a==='expandir'){S.expanded.has(id)?S.expanded.delete(id):S.expanded.add(id);pintar();return;}
  if(a==='peso')return revisarPeso(id,Number(b.dataset.item),b.dataset.sub==='1');
  if(a==='editar'){const r=S.rows.find(x=>x.pedido.id===id);if(r&&cerrar())ArmadoPedido.abrir(mapPedido_(r.pedido));return;}
  if(a==='foto'){
   const fotos=[...b.closest('td').querySelectorAll('[data-rc="foto"]')].map(el=>({path:el.dataset.path,url:S.fotos.get(el.dataset.path)?.url}));
   RepartoFotos.abrir({parent:$('rc-raiz'),clase:'rc-viewer',fotos,seleccionada:b.dataset.path,origen:b,titulo:b.closest('tr').querySelector('td b')?.textContent||'Fotos del producto',revisar:b.closest('tr').classList.contains('rc-edit-warning'),onClose:pintar});return;
  }
  if(['cargar','remito','control'].includes(a))accion(id,a);
 }
 document.addEventListener('keydown',e=>{
  if(!S.open||window.AdminUI?.abierto()||document.querySelector('#vj-numpad[open]'))return;const r=$('rc-raiz'),v=r.querySelector('.rc-viewer')||r.querySelector('.rc-weight-dialog');
  if(e.key==='Escape'){e.preventDefault();if(v){v.remove();r.querySelector('[data-rc="cerrar"]')?.focus();}else cerrar();}
  if(e.key==='Tab'){
   const b=[...(v||r).querySelectorAll('button:not(:disabled),input:not(:disabled)')].filter(x=>x.getClientRects().length),first=b[0],last=b[b.length-1];
   if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus();}
  }
 });
 const soltar=()=>setTimeout(()=>{S.interacting=false;if(S.repaint)pintar();},0);
 document.addEventListener('pointerup',soltar);document.addEventListener('pointercancel',soltar);
 window.addEventListener('online',()=>refrescar());document.addEventListener('visibilitychange',()=>{soltar();if(!document.hidden)refrescar();});
 window.addEventListener('blur',soltar);window.addEventListener('pageshow',()=>{soltar();refrescar();});
 window.RepartoControl={remito:id=>abrir([id],'remito'),camioneta:ids=>abrir(ids,'camioneta'),refrescar,cerrar};
})();
