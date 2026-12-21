const CalendarioPedidos=(()=>{
 const dias=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'];
 let semana, seleccionado, ultimoHoy, ultimaBusqueda='', ultimoFiltro='',ultimoDia='';
 const $=id=>document.getElementById(id);
 const movil=matchMedia('(max-width:1099px)');
 let filtro='todos', titular;
 function filtroActual(){
  if(titular!==state.who){titular=state.who;filtro='todos'}
  return filtro
 }
 function filtrar(lista){
  const elegido=filtroActual();
  if(elegido==='todos')return lista;
  if(elegido==='retiro')return lista.filter(p=>p.retiro);
  return lista.filter(p=>!p.retiro&&(!p.turno||p.turno===elegido))
 }
 const reducir=matchMedia('(prefers-reduced-motion: reduce)');
 function lunes(d){return sumarDias(d,-((new Date(d+'T12:00:00Z').getUTCDay()+6)%7));}
 function formato(d,op){return new Intl.DateTimeFormat('es-AR',{...op,timeZone:'UTC'}).format(new Date(d+'T12:00:00Z'));}
 // El pliegue es local a cada fecha y turno. Conservarlo durante los refrescos.
 const plegados=new Set();
 let ultimoUsuario, toque;
 // Igualar sólo los inicios. Leemos todas las posiciones antes de escribir,
 // descontando el espacio anterior para que cada ajuste sea independiente.
 let observadorFilas,cambiosTarjetas;
 const aire=new WeakMap();
 function alinearFilas(){
  const grilla=$('pedidosList')?.querySelector('.cal-grilla');
  if(movil.matches||!grilla?.offsetWidth)return;
  const filas=[],ajustes=new Map();
  for(const dia of grilla.querySelectorAll('.cal-dia')){
   let fila=0,acumulado=0;
   for(const turno of dia.querySelectorAll('.cal-turno:not(.cal-destino)')){
    if(turno.classList.contains('cal-plegado')){ajustes.set(turno,0);acumulado+=aire.get(turno)||0;continue}
    let primero=true;
    for(const p of turno.querySelectorAll('.cal-pedido')){
     const ancla=primero?turno:p;
     primero=false;
     acumulado+=aire.get(ancla)||0;
     const y=p.getBoundingClientRect().top+(ancla===p?(aire.get(p)||0):0)-acumulado;
     (filas[fila++]??=[]).push({dia,ancla,y})
    }
   }
  }
  const extra=new Map();
  for(const fila of filas){
   const inicio=Math.max(...fila.map(({dia,y})=>y+(extra.get(dia)||0)));
   for(const {dia,ancla,y} of fila){
    const antes=extra.get(dia)||0;
    const espacio=Math.max(0,Math.round((inicio-y-antes)*64)/64);
    ajustes.set(ancla,espacio);extra.set(dia,antes+espacio)
   }
  }
  for(const [el,px] of ajustes){
   if((aire.get(el)||0)===px)continue;
   el.style.setProperty('--cal-aire',px+'px');aire.set(el,px)
  }
 }
 function observarFilas(raiz){
  observadorFilas?.disconnect();cambiosTarjetas?.disconnect();
  if(movil.matches)return;
  alinearFilas();
  // Los cambios de productos y estilos se agrupan en una sola lectura antes
  // del siguiente cuadro. No observar las envolturas donde se escribe el espacio.
  cambiosTarjetas??=new MutationObserver(alinearFilas);
  raiz.querySelectorAll('.cal-pedido > *').forEach(el=>cambiosTarjetas.observe(el,{childList:true,subtree:true,characterData:true,attributeFilter:['style','open']}));
  if(!window.ResizeObserver)return;
  observadorFilas??=new ResizeObserver(alinearFilas);
  raiz.querySelectorAll('.cal-pedido > *,h4[data-pliegue],.cal-dia-cab').forEach(el=>observadorFilas.observe(el,{box:"border-box"}))
 }
 function alternar(cab){
  const clave=cab.dataset.pliegue, cerrar=!plegados.has(clave);
  if(cerrar)plegados.add(clave);else plegados.delete(clave);
  cab.setAttribute('aria-expanded',String(!cerrar));
  cab.parentElement.classList.toggle('cal-plegado',cerrar);
  alinearFilas();
 }
 const encabezado=e=>e.target.closest('#pedidosList h4[data-pliegue]');
 document.addEventListener('dblclick',e=>{
  const cab=encabezado(e);if(!cab||performance.now()-(cab._dobleTacto??-1000)<550)return;
  e.preventDefault();alternar(cab)
 });
 document.addEventListener('pointerup',e=>{
  if(e.pointerType!=='touch'||!e.isPrimary)return;
  const cab=encabezado(e),ahora=performance.now();
  if(cab&&toque?.cab===cab&&ahora-toque.t<380&&Math.hypot(e.clientX-toque.x,e.clientY-toque.y)<32){
   toque=null;cab._dobleTacto=ahora;alternar(cab)
  }else toque=cab?{cab,t:ahora,x:e.clientX,y:e.clientY}:null;
 });
 document.addEventListener('keydown',e=>{
  const cab=encabezado(e);if(!cab||e.repeat||!['Enter',' '].includes(e.key))return;
  e.preventDefault();alternar(cab)
 });
 let reloj;
 function marcarHorario(){
  clearTimeout(reloj);
  const calendario=$('pedidosList')?.querySelector('.calendario');
  if(!calendario)return;
  const {tarde,espera}=horarioReparto();
  calendario.dataset.actual=tarde?'tarde':'manana';
  reloj=setTimeout(marcarHorario,Math.max(500,espera+100))
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)marcarHorario()});
 function linea(it){
  const medida=itemLabelCorto(it).replace(/ cajas?$/i,' cj').replace(/ tiras?$/i,' tr').replace(/ (?:unidades|unidad|un[.])$/i,' un');
  const detalle=it.fetear?'Fetear'+(isPanceta(it.prod)?(it.sinCuero?' sin cuero':' con cuero'):''):'';
  return '<span class="cal-qty">'+esc(medida)+'</span><span class="cal-prod">'+esc(it.prod)+'</span><span class="cal-corte">'+detalle+'</span>'
 }
 function html(pedidos){
  const q=String(typeof searchQuery==='string'?searchQuery:'').trim().toLowerCase();
  const ejemplos=filtrar(window.ViajesMarcial?.ejemplos?.()||[]).filter(p=>!q||[p.cliente,p.direccion,...p.items.map(t=>t.producto)].join(' ').toLowerCase().includes(q));
  if(ejemplos.length)pedidos=pedidos.concat(ejemplos);
  function muestra(p){
   return '<button type="button" class="cal-muestra" data-muestra="'+esc(p.id)+'"><strong>'+esc(p.cliente)+'</strong>'+p.items.map(t=>'<span><b>'+esc(t.cantidad+' '+t.medida)+'</b> '+esc(t.producto)+'</span>').join('')+'</button>'
  }
  if(ultimoUsuario!==state.who){plegados.clear();ultimoUsuario=state.who}

  const porDia=movil.matches;
  const hoy=state.today||hoyArg();
  if(!semana || (ultimoHoy!==hoy && seleccionado===ultimoHoy)){semana=lunes(hoy);seleccionado=hoy;}
  ultimoHoy=hoy;
  const busqueda=searchQuery.trim();
  if(busqueda && busqueda!==ultimaBusqueda && pedidos.length && pedidos.every(p=>p.fechaEntrega)){
    const enSemana=pedidos.some(p=>lunes(p.fechaEntrega)===semana);
    if(!enSemana){const primero=[...pedidos].sort((a,b)=>a.fechaEntrega.localeCompare(b.fechaEntrega))[0];seleccionado=primero.fechaEntrega;semana=lunes(seleccionado);}
    else if(porDia && !pedidos.some(p=>p.fechaEntrega===seleccionado)){seleccionado=pedidos.find(p=>lunes(p.fechaEntrega)===semana).fechaEntrega;}
  }
  ultimaBusqueda=busqueda;
  const domingo=sumarDias(semana,6),actual=semana===lunes(hoy),fechas=dias.map((_,i)=>sumarDias(semana,i));
  const sin=pedidos.filter(p=>!p.fechaEntrega)
   .sort((a,b)=>(a.fecha||'9999').localeCompare(b.fecha||'9999'));
  const grupos=fechas.map(fecha=>pedidos.filter(p=>p.fechaEntrega===fecha || (actual&&fecha===hoy&&p.fechaEntrega&&p.fechaEntrega<semana)));
  function tarjeta(p){
   const t=p.retiro?'retiro':p.turno||'sin';
   return '<div class="cal-pedido" data-color="'+t+'">'+(p.muestra?muestra(p):pedidoCardHtml(p,"calendario"))+'</div>';
  }
  const mes=formato(seleccionado,{month:'long'}).toUpperCase()+' '+seleccionado.slice(0,4);
  document.querySelectorAll('#pedidosMain [data-cal-filtro]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.calFiltro===filtroActual())));
  const volver=actual?'':'<button type="button" id="calHoy">Esta semana</button>';
  const cab='<div class="cal-cab"><button type="button" data-paso="-1" aria-label="Semana anterior">'+mIco('chevron-left')+'</button><h2>'+mes+'</h2><button type="button" data-paso="1" aria-label="Semana siguiente">'+mIco('chevron-right')+'</button>'+volver+'</div>';
  const tira='<div class="cal-tira" role="group" aria-label="Días de la semana">'+fechas.map((f,i)=>'<button type="button" data-dia="'+f+'" data-cal-drop="'+f+'" aria-pressed="'+(seleccionado===f)+'" '+(f===hoy?'aria-current="date"':'')+'>'+(f===hoy?'HOY':dias[i])+'<strong>'+Number(f.slice(-2))+'</strong><small>'+grupos[i].length+'</small></button>').join('')+'</div>';
  const grilla='<div class="cal-grilla">'+fechas.map((f,i)=>{
   const grupo=grupos[i],bloques=[['manana','Turno mañana'],['tarde','Turno tarde'],['','Sin turno'],['retiro','Retiros']].map(([t,n])=>{
    const ps=grupo.filter(p=>(p.retiro?'retiro':p.turno||'')===t);const clave=f+':'+(t||'sin'),cerrado=plegados.has(clave);
    return ps.length?'<section class="cal-turno'+(cerrado?' cal-plegado':'')+'" data-turno="'+t+'" data-color="'+(t||'sin')+'"><h4 tabindex="0" role="button" title="Doble clic para plegar o desplegar" data-pliegue="'+clave+'" aria-expanded="'+!cerrado+'">'+n+' <b>'+ps.length+'</b></h4>'+ps.map(tarjeta).join('')+'</section>':'';
   }).join('');
   const destinos=state.who==='Mateo'?'':[['manana','Turno mañana'],['tarde','Turno tarde'],['','Sin turno']]
    .filter(([t])=>!grupo.some(p=>!p.retiro&&(p.turno||'')===t))
    .map(([t,n])=>'<div class="cal-turno cal-destino" data-turno="'+t+'" data-color="'+(t||'sin')+'">'+n+'</div>').join('');
   return '<section class="cal-dia '+(f===hoy?'es-hoy ':'')+(f===seleccionado?'seleccionado':'')+'" aria-label="'+formato(f,{weekday:'long',day:'numeric',month:'long'})+'" data-cal-drop="'+f+'"><div class="cal-dia-cab"><span>'+dias[i]+'</span><strong>'+Number(f.slice(-2))+'</strong>'+(f===hoy?'<small>Hoy</small>':'')+'</div>'+(bloques||'<p class="cal-vacio">Sin pedidos</p>')+destinos+'</section>';
  }).join('')+'</div>';
  const titulo='Sin fecha<b>'+sin.length+'</b>';
  const pendientes=sin.length
   ? '<section class="cal-sinfecha por-programar" data-cal-drop="sinfecha" aria-labelledby="sinFechaTitulo"><div class="cal-sin-cab">'+mIco('calendar')+'<div><h3 id="sinFechaTitulo">'+titulo+'</h3></div></div><div class="cal-bandeja">'+sin.map(p=>p.muestra?muestra(p):sinFechaHtml(p)).join('')+'</div></section>'
   : '<section class="cal-sinfecha cal-sinfecha-libre" data-cal-drop="sinfecha">Dejar sin fecha</section>';
  return '<div class="calendario'+(porDia?' cal-por-dia':'')+'">'+pendientes+cab+tira+grilla+'</div>';
 }
 function sinFechaHtml(p){
  const items=p.items.map(linea).join('');
  const reposicion=esReposicion(p), pendiente=p.enCola||p.errorCola;
  const espera=(Date.parse(state.today)-Date.parse(p.fecha))/86400000;
  const antiguedad=espera>=1?'<span class="cal-espera">'+(espera===1?'Desde ayer':'Hace '+espera+' días')+'</span>':'';
  const etiquetas=[
   reposicion?'<span class="repo-tag">'+mIco('rotate-ccw','ico-sm')+' Reposición</span>':'',
   p.retiro?'<span class="retiro-tag">'+mIco('store','ico-sm')+' Retiro</span>':'',
   p.quien==='Fijo semanal'?'<span class="fijo-tag">Fijo semanal</span>':'',
   pendiente?'<span class="cola-tag">'+(p.errorCola?'Sin enviar':'Enviando…')+'</span>':''
  ].join('');
  const arrastre=pendiente?'':' onmousedown="pedidoPointerDown(event,this.dataset.pid)"';
  return '<div class="cal-pendiente'+(reposicion?' es-repo':'')+(p.retiro?' cal-retira':'')+'" data-pid="'+esc(p.id)+'"'+arrastre+' onclick="openPedidoDetail(this.dataset.pid)"><div class="cal-pendiente-detalle" tabindex="0" role="button"><div class="cal-pendiente-cab"><strong>'+esc(p.cliente)+'</strong>'+antiguedad+'</div>'+etiquetas+'<div class="cal-productos">'+items+'</div></div></div>';
 }
 function pintado(pendientes){
  const raiz=$('pedidosList');if(!raiz)return;
  marcarHorario();
  const porId=new Map(pendientes.map(p=>[String(p.id),p]));
  for(const card of raiz.querySelectorAll('.cal-pedido [data-pid]')){
   const p=porId.get(card.dataset.pid);if(!p)continue;
   const nombre=card.querySelector('.oc-main,.blk-cliente');
   card.querySelectorAll('.sp-Pendiente,.turno-chip,.oc-chip,.blk-fecha,.datos-carga,.blk-quien').forEach(e=>e.remove());
   const sub=card.querySelector('.oc-sub');if(sub&&!sub.textContent.trim())sub.remove();
   if(p.fechaEntrega&&p.fechaEntrega<state.today){
    card.classList.add('cal-vencido');
    const aviso=document.createElement('button');
    aviso.type='button';aviso.className='cal-atrasado';
    aviso.setAttribute('aria-label','Resolver atraso de '+p.cliente+' del '+fmtDiaMes(p.fechaEntrega));
    aviso.innerHTML=mIco('triangle-alert','ico-sm')+'<span><b>ATRASADO</b><small>Desde el '+fmtDiaMes(p.fechaEntrega)+'</small></span>'+mIco('chevron-right','ico-sm');
    aviso.onclick=e=>{e.stopPropagation();resolverAtraso(p)};
    nombre.after(aviso);
   }
   const remito=card.querySelector('.remito-btn:not(.rv-enviar)');if(remito){
    remito.classList.add('cal-remito');remito.setAttribute('aria-label',remito.title);remito.innerHTML=mIco('file-text','ico-sm');card.append(remito);
   }
   if(!p.retiro && window.RepartoVivo && window.ViajesMarcial?.estado(p.id))card.classList.add('cal-enviado');
  }
  const filtro=filtroEntregaActual(),panel=$('tab-pedidos');
  panel.classList.toggle('cal-retiros',filtro==='retiro');
  panel.classList.toggle('cal-reparto',filtro==='reparto');
  observarFilas(raiz);
  if(filtro!=='todos' && ultimoFiltro!==filtro){
   const visibles=[...raiz.querySelectorAll('.cal-pendiente,.cal-pedido [data-pid]')].filter(c=>{
    const r=c.getBoundingClientRect();return r.height&&r.bottom>0&&r.top<innerHeight;
   });
   visibles.forEach((c,i)=>{
    const pasos=reducir.matches?[{opacity:.32},{opacity:1}]:[{opacity:.1,transform:'translateY(18px)'},{opacity:1,transform:'none'}];
    c.animate(pasos,{duration:reducir.matches?900:1250,delay:130+Math.min(i,6)*95,fill:'backwards',easing:'cubic-bezier(.18,.68,.23,1)'});
   });
  }
  if(ultimoDia && ultimoDia!==seleccionado && !reducir.matches)raiz.querySelector('.cal-grilla')?.animate([{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:320,easing:'ease-out'});
  ultimoFiltro=filtro;ultimoDia=seleccionado;
 }
 function resolverAtraso(p){
  const dialogo=$('calResolver'),fecha=$('calNuevaFecha');
  $('calResolverCliente').textContent=p.cliente;
  $('calVencimiento').textContent='Entrega prevista para el '+formato(p.fechaEntrega,{weekday:'long',day:'numeric',month:'long'})+'.';
  fecha.min=state.today;fecha.value=state.today;
  dialogo.onsubmit=e=>{
   e.preventDefault();
   if(e.submitter?.value==='despachar'){dialogo.close();changePedidoStatus(p.id,'Despachado');return;}
   if(!fecha.reportValidity())return;
   const nueva=fecha.value;
   dialogo.close();seleccionado=nueva;semana=lunes(nueva);moverEntregaPorArrastre(p.id,nueva);
  };
  dialogo.showModal();
 }
 function fijos(force){const panel=$('fijos');if(!panel)return;const abrir=force??panel.hidden;panel.hidden=!abrir;$('calPin').setAttribute('aria-expanded',String(abrir));}
 document.addEventListener('click',e=>{
  const b=e.target.closest('.calendario button,#pedidosMain .cal-vistas button');if(!b)return;
  if(b.dataset.paso){const n=Number(b.dataset.paso)*7;semana=sumarDias(semana,n);seleccionado=sumarDias(seleccionado,n);}
  else if(b.id==='calHoy'){seleccionado=state.today;semana=lunes(seleccionado);}
  else if(b.dataset.calFiltro){
   filtro=filtroActual()===b.dataset.calFiltro?'todos':b.dataset.calFiltro;
   ultimaBusqueda='';
   renderListaPedidos();return
  }
  else if(b.dataset.dia){seleccionado=b.dataset.dia;}
  else return;
  renderPedidos();
  if(b.dataset.dia)document.querySelector('#pedidosMain [data-dia="'+b.dataset.dia+'"]')?.focus({preventScroll:true});
 });
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#fijos,#calPin'))fijos(false);});
 // El mouse usa el arrastre de Pedidos. En pantallas táctiles el destino son los días de la semana.
 let tactil=null;
 document.addEventListener('pointerdown',e=>{
  const el=e.target.closest('.cal-pendiente');
  if(!el||e.target.closest('button,a')||e.pointerType==='mouse'||!e.isPrimary||e.button!==0)return;
  const p=state.pedidos.find(o=>o.id===el.dataset.pid);if(!p||p.enCola||p.errorCola)return;
  tactil={id:el.dataset.pid,puntero:e.pointerId,el,x:e.clientX,y:e.clientY,copia:null,destino:null};
  el.setPointerCapture(e.pointerId);
 });
 document.addEventListener('pointermove',e=>{
  const t=tactil;if(!t||e.pointerId!==t.puntero)return;
  if(!t.copia){
   if(Math.hypot(e.clientX-t.x,e.clientY-t.y)<8)return;
   t.copia=document.createElement('div');t.copia.className='cal-flotante';t.copia.textContent=t.el.querySelector('strong').textContent;
   const tira=document.querySelector('.cal-tira').getBoundingClientRect();
   document.body.append(t.copia);document.body.classList.add('cal-tactil');
   document.body.classList.toggle('cal-tira-flotante',tira.bottom>innerHeight-75||tira.top<58);
  }
  t.copia.style.transform='translate('+Math.max(6,Math.min(innerWidth-166,e.clientX-70))+'px,'+(e.clientY-48)+'px)';
  const dia=document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-cal-drop]:not(.cal-sinfecha)');
  if(dia!==t.destino){t.destino?.classList.remove('dz-over');dia?.classList.add('dz-over');t.destino=dia;}
 });
 function terminarTacto(e){
  const t=tactil;if(!t||e.pointerId!==t.puntero)return;
  tactil=null;
  if(t.copia){
   const fecha=e.type==='pointerup'&&document.elementFromPoint(e.clientX,e.clientY)?.closest('[data-cal-drop]:not(.cal-sinfecha)')?.dataset.calDrop;
   t.copia.remove();document.body.classList.remove('cal-tactil','cal-tira-flotante');t.destino?.classList.remove('dz-over');
   marcarArrastreTerminado();
   if(fecha){seleccionado=fecha;moverEntregaPorArrastre(t.id,fecha);}
  }
 }
 document.addEventListener('pointerup',terminarTacto);
 document.addEventListener('pointercancel',terminarTacto);
 document.addEventListener('lostpointercapture',terminarTacto);
 document.addEventListener('keydown',e=>{
  const el=e.target.closest('.cal-pendiente');
  if(el && e.target.classList.contains('cal-pendiente-detalle') && ['Enter',' '].includes(e.key)){e.preventDefault();openPedidoDetail(el.dataset.pid);}
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('fijos')&&!$('fijos').hidden){fijos(false);$('calPin').focus();}});
 movil.addEventListener('change',()=>{
  if(movil.matches)ultimaBusqueda='';
  if(typeof state!=='undefined'&&state.today)renderPedidos();
 });
 return {html,pintado,fijos,linea,filtrar,filtroActual};
})();
