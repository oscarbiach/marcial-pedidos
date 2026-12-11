(function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let root,mapa,capa,linea,canal,timer,fecha,datos=[],seleccion=null,guardando=false,cargando=false,ctrl;
 const elecciones=new Map();
 const completa=p=>p.pedidos.length>0&&p.pedidos.every(x=>x.entrega?.entregado);
 const siguiente=()=>datos.find(p=>p.pedidos.some(x=>!x.entrega?.entregado));
 const pedido=(id)=>datos.flatMap(p=>p.pedidos).find(x=>x.id===id);
 const etiquetas={efectivo:'Efectivo',transferencia:'Transferencia',no_cobrado:'No cobrado',registrado:'Pago registrado por oficina'};
 async function rpc(nombre,args){let limite;try{return await Promise.race([sb.rpc(nombre,args),new Promise((_,rechazar)=>{limite=setTimeout(()=>rechazar(new Error('La conexión demoró demasiado. Reintentá.')),15000);})]);}finally{clearTimeout(limite);}}
 function cerrar(){
  clearInterval(timer);if(canal)sb.removeChannel(canal);canal=null;ctrl?.abort();mapa?.remove();mapa=null;capa=null;linea=null;root?.remove();root=null;datos=[];seleccion=null;elecciones.clear();cargando=false;guardando=false;
 }
 async function abrir(dia){
  if(!['Mateo','Oscar','Joaquin','Thiago'].includes(state.who))return;
  cerrar();fecha=dia||hoyArg();root=document.createElement('section');root.className='rr';root.setAttribute('role','dialog');root.setAttribute('aria-label','Mi ruta');
  root.innerHTML='<header class="rr-cab"><h2>Mi ruta</h2><div class="rr-avance"></div><button data-rr="actualizar" aria-label="Actualizar ruta">↻</button><button data-rr="cerrar" aria-label="Cerrar mi ruta">×</button></header><div class="rr-alerta" role="status"></div><div class="rr-cuerpo"><div class="rr-mapa" aria-label="Mapa de mi ruta"></div><div class="rr-panel"><div class="rr-actual"></div><details class="rr-paradas"><summary>Ver todas las paradas</summary><div></div></details></div></div>';
  document.body.append(root);root.querySelector('[data-rr="cerrar"]').focus();
  root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();cerrar();}});
  root.addEventListener('click',e=>{
   const b=e.target.closest('[data-rr]');if(!b||b.disabled)return;
   const a=b.dataset.rr;if(a==='cerrar'){cerrar();return;}if(a==='actualizar'){cargar();return;}
   if(a==='parada'){seleccion=b.dataset.id;pintar();const p=datos.find(p=>p.id===seleccion);if(p?.latitud!=null&&mapa)mapa.setView([p.latitud,p.longitud],15);}
   if(a==='cobro'){elecciones.set(b.dataset.pedido,b.dataset.valor);pintar();}
   if(a==='entregar'||a==='deshacer')marcar(b.dataset.pedido,a==='entregar');
  });
  const abierta=root;await cargar();if(root!==abierta)return;
  canal=sb.channel('mi-ruta-'+Date.now());
  for(const t of ['ruta_entregas','repartos_del_dia','pedidos'])canal.on('postgres_changes',{event:'*',schema:'public',table:t},()=>cargar());
  canal.subscribe();timer=setInterval(()=>{if(!document.hidden)cargar();},20000);
  try{
   await RepartoMapa.cargarLeaflet();if(root!==abierta)return;
   mapa=L.map(root.querySelector('.rr-mapa')).setView([-31.64,-60.70],12);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
   capa=L.layerGroup().addTo(mapa);pintarMapa(true);
  }catch(e){if(root===abierta)root.querySelector('.rr-alerta').textContent='El mapa no cargó. Podés seguir usando la lista de entregas.';}
 }
 async function cargar(){
  if(!root||guardando||cargando)return;cargando=true;const actual=root;
  try{
   const {data,error}=await rpc('ruta_repartidor_leer',{p_fecha:fecha});if(error)throw error;if(root!==actual)return;
   datos=data?.paradas||[];if(!datos.some(p=>p.id===seleccion&&!completa(p)))seleccion=siguiente()?.id||datos[0]?.id||null;
   root.querySelector('.rr-alerta').textContent='';pintar();pintarMapa();
  }catch(e){if(root===actual)root.querySelector('.rr-alerta').textContent='Sin sincronizar. Tocá ↻ para reintentar. '+(e.message||'');}
  finally{if(root===actual)cargando=false;}
 }
 async function marcar(id,entregado){
  if(guardando)return;const p=datos.find(p=>p.pedidos.some(x=>x.id===id)),x=pedido(id);if(!p||!x)return;
  const cobro=elecciones.get(id)||x.entrega?.cobro||x.pago_medio||(x.pago_confirmado?'registrado':'');
  if(!cobro){root.querySelector('.rr-alerta').textContent='Elegí cómo se cobró, o No cobrado.';return;}
  const actual=root;guardando=true;pintar();
  try{
   const {error}=await rpc('ruta_entrega_marcar',{p_fecha:fecha,p_parada:p.id,p_pedido:id,p_version:x.entrega?.version||0,p_entregado:entregado,p_cobro:cobro});
   if(error)throw error;if(root!==actual)return;elecciones.delete(id);if(entregado)seleccion=null;
   guardando=false;await cargar();
  }catch(e){if(root===actual){guardando=false;root.querySelector('.rr-alerta').textContent='No se guardó. '+(e.message||'Reintentá.');pintar();}}
 }
 function pintar(){
  if(!root)return;const lista=datos.flatMap(p=>p.pedidos),hechos=lista.filter(x=>x.entrega?.entregado).length;
  root.querySelector('.rr-avance').innerHTML=`<b>${hechos}/${lista.length}</b><progress max="${lista.length||1}" value="${hechos}" aria-label="Pedidos entregados"></progress>`;
  const p=datos.find(p=>p.id===seleccion)||siguiente(),actual=root.querySelector('.rr-actual');
  if(!p){actual.innerHTML='<div class="rr-vacia"><h2>Todavía no hay una ruta guardada</h2><p>La oficina la arma y te aparece acá.</p></div>';}
  else{
   const n=datos.indexOf(p)+1;
   actual.innerHTML=`<span class="rr-etiqueta">${hechos===lista.length&&lista.length?'RUTA COMPLETADA':completa(p)?'ENTREGADO':'PRÓXIMA ENTREGA'} · ${n}/${datos.length}</span><h2>${esc(p.nombre)}</h2>${p.alias?`<b>${esc(p.alias)}</b>`:''}<p class="rr-direccion">${esc(p.direccion||'Sin dirección')}</p>
    ${p.latitud!=null?`<a class="rr-navegar" target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${p.latitud},${p.longitud}">Cómo llegar ↗</a>`:'<p>La oficina debe confirmar la ubicación.</p>'}
    ${p.pedidos.map(x=>{
     const cobro=elecciones.get(x.id)||x.entrega?.cobro||x.pago_medio||(x.pago_confirmado?'registrado':'');
     return `<article class="rr-pedido ${x.entrega?.entregado?'rr-hecho':''}"><ul>${(x.productos||[]).map(i=>`<li><b>${Number(i.cantidad).toLocaleString('es-AR')} ${esc(i.medida||'')}</b> ${esc(i.producto)}</li>`).join('')}</ul>
      ${x.entrega?.entregado?`<p class="rr-cobrado">✓ Entregado · ${esc(etiquetas[cobro]||'')}</p><button class="rr-deshacer" data-rr="deshacer" data-pedido="${esc(x.id)}" ${guardando?'disabled':''}>Deshacer entrega</button>`:
       x.estado!=='Despachado'?'<p class="rr-preparando">Todavía está en preparación.</p>':
       `<div class="rr-cobros" role="group" aria-label="Cobro del pedido">${['efectivo','transferencia','no_cobrado'].map(v=>`<button data-rr="cobro" data-pedido="${esc(x.id)}" data-valor="${v}" aria-pressed="${cobro===v}" ${guardando?'disabled':''}>${esc(etiquetas[v])}</button>`).join('')}</div>${cobro==='registrado'?'<p class="rr-cobrado">✓ La oficina ya marcó este pago.</p>':''}<button class="rr-entregar" data-rr="entregar" data-pedido="${esc(x.id)}" ${guardando?'disabled':''}>${guardando?'Guardando…':'Entregado → Siguiente'}</button>`}</article>`;
    }).join('')||'<p>Esta parada no tiene pedidos para entregar.</p>'}`;
  }
  root.querySelector('.rr-paradas>div').innerHTML=datos.map((p,i)=>`<button data-rr="parada" data-id="${esc(p.id)}" class="${completa(p)?'rr-finalizada':''}"><b>${completa(p)?'✓':i+1}</b><span>${esc(p.nombre)}${p.alias?' · '+esc(p.alias):''}<small>${esc(p.direccion||'')}</small></span></button>`).join('');
 }
 function pintarMapa(centrar=false){
  if(!mapa||!capa)return;capa.clearLayers();const puntos=[];
  datos.forEach((p,i)=>{if(p.latitud==null||p.longitud==null)return;puntos.push([p.latitud,p.longitud]);
   const icon=L.divIcon({className:'rr-pin '+(completa(p)?'rr-pin-hecho':p.id===seleccion?'rr-pin-actual':''),html:String(completa(p)?'✓':i+1),iconSize:[32,32],iconAnchor:[16,16]});
   L.marker([p.latitud,p.longitud],{icon,title:p.nombre}).bindTooltip(esc(p.nombre)).on('click',()=>{seleccion=p.id;pintar();}).addTo(capa);});
  if(centrar&&puntos.length)mapa.fitBounds(L.latLngBounds(puntos),{padding:[35,35],maxZoom:15});
  const key=JSON.stringify(puntos);if(mapa._rutaKey===key)return;mapa._rutaKey=key;ctrl?.abort();ctrl=new AbortController();const signal=ctrl.signal;
  if(linea){mapa.removeLayer(linea);linea=null;}if(!puntos.length)return;
  const coords=[[-31.642243,-60.696985],...puntos].map(([lat,lng])=>`${lng},${lat}`).join(';');
  const actualCtrl=ctrl,limite=setTimeout(()=>actualCtrl.abort(),10000);
  fetch('https://router.project-osrm.org/route/v1/driving/'+coords+'?overview=full&geometries=geojson',{signal}).then(r=>r.json()).then(j=>{
   if(signal.aborted||!mapa||mapa._rutaKey!==key||!j.routes?.[0]?.geometry)return;
   linea=L.polyline(j.routes[0].geometry.coordinates.map(([lng,lat])=>[lat,lng]),{color:'#1769d6',weight:4,interactive:false}).addTo(mapa);
  }).catch(()=>{}).finally(()=>clearTimeout(limite));
 }
 window.RutaRepartidor=Object.freeze({abrir,cerrar});
})();
