(function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const icono=n=>`<svg aria-hidden="true"><use href="marca/iconos.svg#i-${n}"/></svg>`;
 const cantidad=n=>Number(n).toLocaleString('es-AR',{maximumFractionDigits:3});
 const unidad=m=>({unidad:'un.',caja:'cajas',tira:'tiras',kg:'kg'}[m]||m||'un.');
 const deposito={id:'deposito',nombre:'Distribuidora Marcial',direccion:'Marcial Candioti 2957',latitud:-31.642243,longitud:-60.696985};
 let root,mapa,capa,linea,canal,timer,fecha,turno='',datos=[],seleccion=null,guardando=false,cargando=false,ctrl;
 let vista='entrega',llegando=false,observador,previo,ultimoHtml='',ultimoAvance='',avisoTimer,revision=0,cargaToken=0;
 const bajados=new Set();
 const elecciones=new Map();
 const completa=p=>p.extra?!!p.hecha:p.pedidos.length>0&&p.pedidos.every(x=>x.entrega?.entregado);
 const siguiente=()=>datos.find(p=>!completa(p));
 let guia=null,watch=null,gps=null;
 let dispositivo=null,claveGPS='',revisionGPS=0,operandoGPS=false,relojClave;
 let cierreGPS='',terminando=false;
 const enlaceGPS=(a,t)=>'<a data-atajo="'+a+'" href="shortcuts://run-shortcut?name=Marcial%20'+(a==='iniciar'?'Iniciar':'Terminar')+'">'+t+'</a>';
 function ejecutarGPS(a){
  if(!/iPhone/i.test(navigator.userAgent))return;
  try{root.querySelector('[data-atajo="'+a+'"]')?.click()}catch{}
 }
 function resetGPS(){
  cierreGPS='';terminando=false;
  revisionGPS++;clearTimeout(relojClave);claveGPS='';dispositivo=null;operandoGPS=false;
 }
 function pintarGPS(){
  const panel=root?.querySelector('.rr-turnogps');if(!panel)return;
  const d=dispositivo,activo=d?.hasta&&Date.parse(d.hasta)>Date.now();
  const turnoNombre=t=>t==='manana'?'Mañana':t==='tarde'?'Tarde':'Sin turno';
  const estado=activo?(d.senal?'Compartiendo':'Esperando GPS')+' · '+turnoNombre(d.turno):'GPS del turno';
  panel.querySelector('summary').textContent=estado;
  panel.classList.toggle('rr-gps-on',!!activo);
  const boton=root.querySelector('[data-rr=compartir]');
  if(boton)boton.hidden=!!activo||state.who!=='Mateo'||fecha!==hoyArg();
  const accion=(a,t)=>'<button type="button" data-gps="'+a+'">'+t+'</button>';
  const barra=root.querySelector('.rr-gps-bar');
  barra.hidden=!activo&&!cierreGPS;
  const aviso=cierreGPS==='error'?'Sin confirmar el cierre. Reintentá con conexión.':activo?estado:'Oficina desconectada';
  const fin=enlaceGPS('detener','Detener en iPhone');
  const contenido='<div><strong>'+aviso+'</strong>'+(!activo||cierreGPS?fin:!d.senal?enlaceGPS('iniciar','Reintentar inicio en iPhone'):'')+'</div>'+
   (terminando?'<span>Cerrando…</span>':activo||cierreGPS==='error'?accion('detener','Terminar GPS'):accion('ocultar','Cerrar aviso'));
  if(barra.hidden)barra.replaceChildren();else if(barra.innerHTML!==contenido)barra.innerHTML=contenido;
  const copiar=accion('url','Copiar dirección');
  const configurar='<p>En <a href="https://apps.apple.com/ar/app/overland-gps-tracker/id1292426766" target="_blank" rel="noopener">Overland</a> abrí Settings → Server. Pegá la dirección en Endpoint y la clave en Access Token. No compartas la clave.</p>'+
   '<p>Dejá Tracking Enabled apagado fuera del viaje. En Atajos del iPhone (iOS 17 o posterior) creá estos dos atajos con acciones de Overland y estos nombres exactos.</p><p><b>Marcial Iniciar</b> → Start Trip (Auto)<br><b>Marcial Terminar</b> → End Trip</p>';
  const html=!d?accion('estado','Consultar estado'):activo?
   '<p>Oficina puede ver tu ubicación con la pantalla bloqueada hasta las '+esc(RepartoMapa.horaTransito(new Date(d.hasta).getTime()))+'. Al volver, tocá Terminar GPS. Si Atajos no se abre, usá el enlace del iPhone.</p>'+enlaceGPS('iniciar','Ejecutar inicio en iPhone')+accion('estado','Actualizar GPS'):
   '<p>Compartí tu ubicación con oficina durante el reparto de hoy, incluso con el iPhone bloqueado.</p>'+
   (!d.vinculado?configurar+copiar+accion('vincular','Generar clave del iPhone'):
   (claveGPS?configurar+copiar+accion('clave','Copiar clave')+'<p>Disponible 10 minutos o hasta que cierres Mi ruta. Pegala sin agregar “Bearer”.</p>':'')+
   accion('iniciar','Iniciar GPS · '+turnoNombre(turno))+
   '<p>Configurá Atajos una sola vez. Al volver, tocá Terminar GPS. Si quedó un viaje abierto, usá este enlace.</p>'+enlaceGPS('detener','Detener en iPhone')+
   '<details><summary>Configurar iPhone</summary>'+configurar+copiar+accion('vincular','Renovar clave')+accion('desvincular','Desvincular iPhone')+'</details>');
  const cuerpo=panel.querySelector('.rr-gps-contenido');if(cuerpo.innerHTML!==html)cuerpo.innerHTML=html;
 }
 async function gpsTurno(a){
  const panel=root?.querySelector('.rr-turnogps');if(!panel||terminando)return;
  if(a==='ocultar'){cierreGPS='';pintarGPS();return}
  if(operandoGPS&&a!=='detener')return;
  if(a==='detener'){terminando=true;if(envio)apagar();pintarGPS()}
  const nota=panel.querySelector('[role=status]');
  if(a==='url'||a==='clave'){
   const valor=a==='url'?SB_URL.replace(/\/$/,'')+'/functions/v1/gps-overland':claveGPS;
   if(!valor)return;
   const campo=document.createElement('input');campo.type='text';campo.readOnly=true;
   campo.value=valor;campo.setAttribute('aria-label',a==='url'?'Endpoint':'Access Token');
   nota.textContent='Mantené presionado, copiá y pegá en '+(a==='url'?'Endpoint':'Access Token')+'.';
   nota.append(campo);campo.focus();campo.select();
   return;
  }
  if(a==='iniciar'&&!confirm('¿Compartir la ubicación con oficina durante este turno, incluso en segundo plano? Termina al finalizar el GPS, como máximo en 8 horas o a medianoche.'))return;
  if((a==='desvincular'||a==='vincular'&&dispositivo?.vinculado)&&!confirm('¿Anular la clave anterior del iPhone?'))return;
  const rev=++revisionGPS;operandoGPS=true;
  if(a!=='estado')nota.textContent='Guardando…';
  try{
   if(a==='detener'&&navigator.onLine===false)throw Error();
   const {data,error}=await rpc('gps_turno',{p_accion:a,p_turno:turno});
   if(rev!==revisionGPS)return;
   if(error||typeof data?.vinculado!=='boolean')throw Error();
   if(a!=='estado')claveGPS='';
   if(data.clave){
    claveGPS=data.clave;delete data.clave;clearTimeout(relojClave);
    relojClave=setTimeout(()=>{claveGPS='';nota.textContent='';pintarGPS()},600000);
   }
   if(data.hasta&&envio)apagar();
   if(a==='detener'&&data.hasta)throw Error();
   if(a==='detener'||(a==='estado'&&dispositivo?.hasta&&!data.hasta))cierreGPS='fin';
   if(a==='iniciar'||a==='desvincular')cierreGPS='';
   terminando=false;dispositivo=data;pintarGPS();
   if(a==='detener'||(a==='iniciar'&&data.hasta))ejecutarGPS(a);
   if(a!=='estado'||nota.dataset.error)nota.textContent=a==='detener'?'Oficina desconectada. Si Atajos no se abrió, tocá Detener en iPhone.':'';
   delete nota.dataset.error;
  }catch{
   if(rev===revisionGPS&&a==='detener'){
    terminando=false;cierreGPS='error';pintarGPS();ejecutarGPS(a);
   }
   if(rev===revisionGPS){nota.dataset.error='1';nota.textContent='No se pudo verificar el GPS. Revisá tu conexión y volvé a intentar.'}
  }finally{if(rev===revisionGPS)operandoGPS=false}
 }
 let envio=null;
 function compartir(){
  if(envio){apagar();return}
  if(!guia||state.who!=='Mateo'||fecha!==hoyArg())return;
  if(!confirm('¿Compartir tu ubicación con los administradores de Marcial durante este tramo? Se corta al salir de la guía. Podés detenerla en cualquier momento.'))return;
  envio={sesion:crypto.randomUUID(),turno,ultimo:0};
  compartirTexto('Esperando GPS');
  publicar();
 }
 function compartirTexto(t){
  const b=root?.querySelector('[data-rr=compartir]');if(!b)return;
  b.textContent=envio?t+' · Detener':'Compartir con oficina';
  b.setAttribute('aria-pressed',String(!!envio));
 }
 function apagar(){
  const e=envio;envio=null;compartirTexto();
  if(e)rpc('gps_tramo_enviar',{p_sesion:e.sesion,p_turno:e.turno,p_lat:null,p_lng:null}).catch(()=>{});
 }
 async function publicar(){
  const e=envio;
  if(!e||document.hidden||e.ocupado||!guia?.pos||Date.now()-guia.instante>12000||Date.now()-e.ultimo<4000)return;
  e.ocupado=true;e.ultimo=Date.now();
  const args={p_sesion:e.sesion,p_turno:e.turno,p_lat:guia.pos[0],p_lng:guia.pos[1]};
  try{
   const {data,error}=await rpc('gps_tramo_enviar',args);
   if(envio!==e){await rpc('gps_tramo_enviar',{...args,p_lat:null,p_lng:null});return}
   compartirTexto(data&&!error?'Compartiendo':'Sin conexión');
  }catch{if(envio===e)compartirTexto('Sin conexión')}finally{e.ocupado=false}
 }
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&envio)apagar()});
 window.addEventListener('pagehide',()=>{if(envio)apagar()});
 const metros=n=>n>=1000?(n/1000).toFixed(1).replace('.',',')+' km':Math.round(n/10)*10+' m';
 function indicaciones(calles){
  let avance=0;const pasos=[];
  for(const s of calles||[]){
   const m=s.maneuver||{},lado=({'right':'a la derecha','left':'a la izquierda','slight left':'levemente a la izquierda','slight right':'levemente a la derecha','sharp left':'cerrado a la izquierda','sharp right':'cerrado a la derecha','uturn':'en U'})[m.modifier];
   const calle=s.name?' por '+s.name:'';
   const texto=m.type==='arrive'?'Llegada al destino':m.type==='roundabout'||m.type==='rotary'?'Rotonda'+(m.exit?' · salida '+m.exit:'')+calle:lado?'Doblá '+lado+calle:'Seguí'+calle;
   if(m.type!=='depart')pasos.push([avance,texto]);avance+=s.distance||0;
  }
  return pasos;
 }
 function prepararGuia(linea,pasos){
  if(!guia?.origen||linea.length<2)return;
  const g=guia;
  g.pasos=(pasos||[]).filter(([m,t])=>Number.isFinite(m)&&m>0&&t);
  g.traza=linea.map(p=>L.latLng(p));g.avance=0;
  actualizarGuia();
 }
 function actualizarGuia(){
  const g=guia;if(!g?.pos||!g.traza)return;
  const punto=L.latLng(g.pos),x=111320*Math.cos(punto.lat*Math.PI/180);
  let distancia=Infinity,recorrido=0,avance=0;
  for(let i=1;i<g.traza.length;i++){
   const a=g.traza[i-1],b=g.traza[i],u=(b.lng-a.lng)*x,v=(b.lat-a.lat)*111320;
   const dx=(punto.lng-a.lng)*x,dy=(punto.lat-a.lat)*111320;
   const f=Math.max(0,Math.min(1,(dx*u+dy*v)/(u*u+v*v||1)));
   const d=Math.hypot(dx-f*u,dy-f*v),len=a.distanceTo(b),progreso=recorrido+len*f;
   if(d<distancia&&progreso>=g.avance-35){distancia=d;avance=progreso}
   recorrido+=len;
  }
  const el=root.querySelector('.rr-giro');
  if(distancia>55){
   el.textContent='Fuera del recorrido';
   if(++g.desvios>=3&&Date.now()-g.inicio>20000){recalcular()}
   return;
  }
  g.desvios=0;g.avance=avance;
  const giro=g.pasos.find(([m])=>m>avance+6);
  if(giro&&giro[0]-avance<180&&giro!==g.anunciado&&g.voz&&recorrido-avance>=25){
   g.anunciado=giro;voz('En '+Math.max(10,Math.round((giro[0]-avance)/10)*10)+' metros. '+giro[1]);
  }
  el.textContent=recorrido-avance<25?'Destino cerca':giro?metros(giro[0]-avance)+' · '+giro[1]:'Faltan '+metros(recorrido-avance);
 }
 function voz(texto){
  if(!guia?.voz||!window.speechSynthesis||document.hidden)return;
  const audio=new SpeechSynthesisUtterance(texto);audio.lang='es-AR';
  speechSynthesis.cancel();speechSynthesis.speak(audio);
 }
 function recalcular(){
  if(!guia)return;
  if(!guia.pos||Date.now()-guia.instante>12000){navegar(guia.id);return}
  const g=guia;
  g.origen={...g.origen,latitud:g.pos[0],longitud:g.pos[1]};
  g.inicio=Date.now();g.desvios=0;g.traza=null;g.detalle='';
  root.querySelector('.rr-giro').textContent='Recalculando…';
  mapa._rutaKey=null;pintar();pintarMapa(true);
 }
 function finGuia(){
  if(envio)apagar();
  if(guia?.voz)window.speechSynthesis?.cancel();
  clearInterval(guia?.reloj);
  if(watch!=null)navigator.geolocation.clearWatch(watch);
  watch=null;gps?.remove();gps=null;guia=null;
  const info=root?.querySelector('.rr-guia');if(info)info.hidden=true;
 }
 function navegar(id){
  const destino=id==='deposito'?deposito:datos.find(p=>p.id===id);
  if(!mapa||!conPin(destino)){aviso('Esperá a que cargue el mapa y volvé a intentar.');return}
  finGuia();
  const g=guia={id,nota:'Buscando ubicación…',detalle:'',inicio:Date.now(),desvios:0};
  root.querySelector('.rr-giro').textContent='';
  root.querySelector('[data-rr=compartir]').hidden=state.who!=='Mateo'||fecha!==hoyArg()||Date.parse(dispositivo?.hasta)>Date.now();
  compartirTexto();
  const audio=root.querySelector('[data-rr=voz]');
  audio.hidden=!window.speechSynthesis;audio.setAttribute('aria-pressed','false');audio.textContent='Voz';
  g.reloj=setInterval(()=>{
   if(g.pos&&Date.now()-g.instante>15000){
    root.querySelector('.rr-giro').textContent='GPS sin actualizar';
    if(envio)compartirTexto('Sin GPS');
   }else publicar();
  },5000);
  mapa._rutaKey=null;
  mostrarVista('mapa');pintar();pintarMapa(true);
  const manual=()=>{if(guia!==g||g.origen)return;g.nota='Sin GPS · origen previsto';pintar();};
  if(!navigator.geolocation){manual();return}
  watch=navigator.geolocation.watchPosition(({coords:c})=>{
   if(guia!==g)return;
   const pos=[c.latitude,c.longitude];
   if(!gps)gps=L.circleMarker(pos,{radius:9,color:'white',fillColor:'#125be0',fillOpacity:1,weight:3}).addTo(mapa).bindTooltip('Tu ubicación');
   gps.setLatLng(pos);
   if(c.accuracy>80){root.querySelector('.rr-giro').textContent='GPS impreciso';return}
   g.pos=pos;g.instante=Date.now();publicar();
   if(vista==='mapa')mapa.setView(pos,17,{animate:false});
   actualizarGuia();
   if(!g.origen){
    g.origen={id:'gps',nombre:'Tu ubicación',latitud:c.latitude,longitud:c.longitude};
    g.nota='Desde tu ubicación';g.detalle='';pintar();pintarMapa(true);
   }
  },manual,{enableHighAccuracy:true,timeout:9000,maximumAge:10000});
 }
 function tramoActual(){
  if(guia){
   const i=guia.id==='deposito'?datos.length:datos.findIndex(p=>p.id===guia.id);
   if(i<0||!datos.length||datos[i]&&completa(datos[i])||guia.id==='deposito'&&siguiente())finGuia();
   else return {origen:guia.origen||(i?datos[i-1]:deposito),destino:datos[i]||deposito,numero:i+1,regreso:i===datos.length};
  }
  if(!datos.length)return null;
  const proxima=siguiente(),i=proxima?datos.indexOf(proxima):datos.length;
  return {origen:i?datos[i-1]:deposito,destino:proxima||deposito,numero:i+1,regreso:!proxima};
 }
 const conPin=p=>p&&p.latitud!=null&&p.longitud!=null&&Number.isFinite(Number(p.latitud))&&Number.isFinite(Number(p.longitud));
 const pedido=(id)=>datos.flatMap(p=>p.pedidos).find(x=>x.id===id);
 const etiquetas={efectivo:'Efectivo',transferencia:'Transferencia',no_cobrado:'No cobrado',registrado:'Pago registrado por oficina'};
 const cobroDe=x=>elecciones.get(x.id)||x.entrega?.cobro||x.pago_medio||(x.pago_confirmado?'registrado':'');
 const claveProducto=(x,i)=>[fecha,x.id,i.id||i.producto,i.cantidad,i.medida,i.sustituto_de||''].join('|');
 function mensaje(texto){if(root)root.querySelector('.rr-alerta').textContent=texto;}
 function aviso(texto){
  if(!root)return;const el=root.querySelector('.rr-aviso');el.textContent=texto;el.hidden=false;
  clearTimeout(avisoTimer);avisoTimer=setTimeout(()=>{if(el.isConnected)el.hidden=true;},2600);
 }
 function elegirParada(id){
  if(guardando||llegando)return;seleccion=id;mostrarVista('entrega');pintar();pintarMapa();
  root.querySelector('.rr-panel').scrollTop=0;
 }
 function mostrarVista(nueva){
  if(nueva!=='mapa'&&guia){finGuia();pintar();pintarMapa(true);}
  vista=nueva;if(!root)return;root.dataset.vista=vista;
  root.querySelectorAll('[data-rr="vista"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.vista===vista)));
  if(vista==='mapa')requestAnimationFrame(()=>{mapa?.invalidateSize();centrarMapa();});
 }
 function centrarMapa(){
  if(!mapa)return;const t=tramoActual(),puntos=t?[t.origen,t.destino].filter(conPin).map(p=>[p.latitud,p.longitud]):[];
  if(puntos.length)mapa.fitBounds(L.latLngBounds(puntos),{padding:[36,36],maxZoom:15});
 }
 async function rpc(nombre,args){let limite;try{return await Promise.race([sb.rpc(nombre,args),new Promise((_,rechazar)=>{limite=setTimeout(()=>rechazar(new Error('La conexión demoró demasiado. Reintentá.')),15000);})]);}finally{clearTimeout(limite);}}
 function cerrar(){
  resetGPS();
  finGuia();
  clearInterval(timer);clearTimeout(avisoTimer);observador?.disconnect();observador=null;
  if(canal)sb.removeChannel(canal);canal=null;ctrl?.abort();mapa?.remove();mapa=null;capa=null;linea=null;
  root?.remove();root=null;datos=[];seleccion=null;elecciones.clear();cargando=false;guardando=false;llegando=false;ultimoHtml='';ultimoAvance='';
  document.body.classList.remove('rr-abierto');if(previo?.isConnected)previo.focus({preventScroll:true});previo=null;
 }
 async function abrir(dia,turnoElegido){
  const per=window.PuestosMarcial;
  if(per?.valor('_permisos_v4')){
    if(!per.accion('reparto.mi_ruta')&&!(window.RepartoMapa?.puede()&&per.accion('mapa.entregas')))return;
  }else if(!['Mateo','Oscar','Joaquin','Thiago'].includes(state.who)&&!['menu.mapa','mapa.entregas','mapa.ruta','mapa.ver_todos'].every(k=>per?.valor(k)===true))return;
  cerrar();previo=document.activeElement;fecha=dia||hoyArg();turno=['manana','tarde',''].includes(turnoElegido)?turnoElegido:(horarioReparto().tarde?'tarde':'manana');vista='entrega';
  root=document.createElement('section');root.className='rr';root.dataset.vista=vista;root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');root.setAttribute('aria-label','Mi ruta');
  root.innerHTML=`<header class="rr-cab"><div class="rr-marca">${icono('truck')}<h2>${puedeOperar()?'Mi ruta':'Entregas y cobros'}</h2></div><div class="rr-avance"></div><button class="rr-icono" data-rr="actualizar" aria-label="Actualizar ruta">${icono('refresh-cw')}</button><button class="rr-icono" data-rr="cerrar" aria-label="Cerrar mi ruta">${icono('x')}</button></header>
   <div class="rr-turnos" role="group" aria-label="Turno de la ruta">${[['manana','Turno mañana'],['tarde','Turno tarde'],['','Sin turno']].map(([v,t])=>`<button data-rr="turno" data-turno="${v}" aria-pressed="${turno===v}">${t}</button>`).join('')}</div>
   <div class="rr-vistas" aria-label="Vista de ruta"><button data-rr="vista" data-vista="entrega" aria-pressed="true">${icono('package')}Entrega</button><button data-rr="vista" data-vista="mapa" aria-pressed="false">${icono('map-pin')}Mapa</button></div>
   <div class="rr-gps-bar" role="status" hidden></div><div class="rr-origen" hidden></div><div class="rr-alerta" role="status"></div><div class="rr-aviso" role="status" hidden></div>
   <div class="rr-cuerpo"><div class="rr-mapa-caja"><div class="rr-mapa" aria-label="Mapa hasta la próxima entrega"></div><button class="rr-centrar" data-rr="centrar" aria-label="Centrar próximo tramo">${icono('map-pin')}</button><div class="rr-guia" hidden><strong class="rr-giro"></strong><span></span><div><button data-rr="voz">Voz</button><button data-rr="recalcular">Recalcular</button><button data-rr="compartir" hidden>Compartir con oficina</button></div></div><div class="rr-mapa-destino"></div></div><div class="rr-panel">${state.who==='Mateo'&&fecha===hoyArg()?'<details class="rr-turnogps"><summary>GPS del turno</summary><div class="rr-gps-contenido"></div><small role="status"></small></details>':''}<div class="rr-actual"><div class="rr-vacia">Cargando tu ruta…</div></div><details class="rr-paradas"><summary>${icono('list')}Ver todas las paradas${icono('chevron-down')}</summary><div></div></details></div></div>`;
  document.body.classList.add('rr-abierto');document.body.append(root);if(!puedeOperar())root.classList.add('rr-consulta');root.querySelector('[data-rr="cerrar"]').focus({preventScroll:true});
  root.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();cerrar();}});
  root.addEventListener('click',e=>{
   const gpsBtn=e.target.closest('[data-gps]');if(gpsBtn){gpsTurno(gpsBtn.dataset.gps);return}
   const b=e.target.closest('[data-rr]');if(!b||b.disabled)return;
   const a=b.dataset.rr;if(a==='cerrar'){cerrar();return;}if(a==='actualizar'){cargar();return;}
   if(a==='navegar')navegar(b.dataset.id);
   if(a==='recalcular')recalcular();
   if(a==='compartir')compartir();
   if(a==='voz'&&guia){
    guia.voz=!guia.voz;b.textContent=guia.voz?'Silenciar':'Voz';b.setAttribute('aria-pressed',String(guia.voz));
    if(guia.voz)voz(root.querySelector('.rr-giro').textContent||'Guía activada');else speechSynthesis.cancel();
   }
   if(a==='vista')mostrarVista(b.dataset.vista);
   if(a==='turno'&&!guardando&&!llegando){if(b.dataset.turno!==turno)abrir(fecha,b.dataset.turno);return;}
   if(a==='centrar')centrarMapa();
   if(a==='parada')elegirParada(b.dataset.id);
   if(a==='llegue')llegar();
   if(a==='tarea')marcarTarea(b.dataset.id);
   if(a==='cobro'){elecciones.set(b.dataset.pedido,b.dataset.valor);pintar();}
   if(a==='producto'){
    const k=b.dataset.clave;if(bajados.has(k))bajados.delete(k);else bajados.add(k);
    b.setAttribute('aria-pressed',String(bajados.has(k)));b.querySelector('.rr-producto-check').innerHTML=icono(bajados.has(k)?'check':'package');
   }
   if(a==='entregar'||a==='deshacer')marcar(b.dataset.pedido,a==='entregar');
  });
  const abierta=root;await cargar(turnoElegido===undefined);if(root!==abierta)return;
  pintarGPS();if(state.who==='Mateo')gpsTurno('estado');
  canal=sb.channel('mi-ruta-'+Date.now());
  for(const t of ['ruta_entregas','ruta_llegadas','rutas_turno','pedidos','prep_cola','prep_items','pedido_items'])canal.on('postgres_changes',{event:'*',schema:'public',table:t},()=>cargar());
  canal.subscribe();timer=setInterval(()=>{if(!document.hidden){cargar();if(state.who==='Mateo')gpsTurno('estado');}},20000);
  try{
   await RepartoMapa.cargarLeaflet();if(root!==abierta)return;
   mapa=L.map(root.querySelector('.rr-mapa')).setView([-31.64,-60.70],12);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(mapa);
   capa=L.layerGroup().addTo(mapa);pintarMapa(true);
   observador=new ResizeObserver(()=>{if(mapa&&root?.querySelector('.rr-mapa').clientWidth){mapa.invalidateSize();centrarMapa();}});observador.observe(root.querySelector('.rr-mapa'));
  }catch(e){if(root===abierta)root.querySelector('.rr-alerta').textContent='El mapa no cargó. Podés seguir usando la lista de entregas.';}
 }
 async function cargar(elegirTurno=false){
  if(!root||guardando||llegando||cargando)return;cargando=true;const actual=root,rev=revision,token=++cargaToken;
  root.querySelector('[data-rr="actualizar"]').classList.add('rr-actualizando');
  try{
   const leer=t=>rpc('ruta_repartidor_leer',{p_fecha:fecha,p_turno:t});
   let {data,error}=await leer(turno);if(error)throw error;if(root!==actual||rev!==revision)return;
   const pendientes=d=>d?.paradas?.some(p=>!completa(p));
   if(elegirTurno&&!pendientes(data)){
     const otros=['manana','','tarde'].filter(t=>t!==turno&&(t!=='tarde'||horarioReparto().tarde));
     const opciones=await Promise.all(otros.map(async t=>{try{return (await leer(t)).data}catch{return null}}));
     if(root!==actual||rev!==revision)return;
     const i=opciones.findIndex(pendientes);
     if(i>=0){
       turno=otros[i];data=opciones[i];
       root.querySelectorAll('[data-rr="turno"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.turno===turno)));
     }
   }
   datos=data?.paradas||[];
   const origen=root.querySelector('.rr-origen');
   origen.hidden=!datos.length;
   origen.textContent=(data?.automatica?'Por orden de carga · Sin ruta guardada':'Ruta guardada')+' · '+fecha.split('-').reverse().join('/');if(!datos.some(p=>p.id===seleccion))seleccion=siguiente()?.id||(datos.length?'deposito':null);
   root.querySelector('.rr-alerta').textContent='';pintar();pintarMapa();
  }catch(e){if(root===actual&&token===cargaToken&&rev===revision)root.querySelector('.rr-alerta').textContent='Sin sincronizar. Tocá ↻ para reintentar. '+(e.message||'');}
  finally{if(root===actual&&token===cargaToken){cargando=false;root.querySelector('[data-rr="actualizar"]').classList.remove('rr-actualizando');}}
 }
 const puedeOperar=()=>window.PuestosMarcial?.valor('_permisos_v4')
   ? PuestosMarcial.accion('reparto.ruta')&&(PuestosMarcial.accion('reparto.mi_ruta')||PuestosMarcial.accion('mapa.operar_entregas'))
   : ['Oscar','Joaquin','Thiago','Mateo'].includes(state.who)||window.PuestosMarcial?.valor('mapa.operar_entregas')===true;
 async function llegar(){
  if(!puedeOperar()||window.PuestosMarcial?.permite('reparto.llegar')===false)return;
  const p=datos.find(p=>p.id===seleccion);if(!p||llegando||guardando)return;const actual=root;
  revision++;llegando=true;mensaje('');pintar();
  try{
   const {data,error}=await rpc('ruta_llegar',{p_fecha:fecha,p_turno:turno,p_parada:p.id});if(error)throw error;if(root!==actual)return;
   p.llegada_en=data.llegada_en;llegando=false;pintar();pintarMapa();aviso('Llegada registrada · este es el pedido para bajar');
  }catch(e){if(root===actual){llegando=false;mensaje('No se guardó la llegada. '+(e.message||'Reintentá.'));pintar();}}
 }
 async function marcarTarea(id){
  const p=datos.find(x=>x.id===id&&x.extra);
  if(!p||!puedeOperar()||llegando||guardando||window.PuestosMarcial?.permite('reparto.ruta')===false||
     window.PuestosMarcial?.permite(p.hecha?'reparto.deshacer':'reparto.entregar')===false)return;
  const actual=root,hecha=!p.hecha;
  revision++;guardando=true;mensaje('');pintar();
  try{
   const {data,error}=await rpc('ruta_extra_marcar',{p_fecha:fecha,p_turno:turno,p_parada:id,p_revision:p.revision,p_hecha:hecha});
   if(error||data?.hecha!==hecha)throw error||Error('Falta confirmación');
   if(root!==actual)return;
   Object.assign(p,data);guardando=false;cargando=false;
   if(hecha)seleccion=siguiente()?.id||'deposito';
   pintar();pintarMapa();root.querySelector('.rr-panel').scrollTop=0;
   aviso(hecha?'Parada realizada':'Parada pendiente');
  }catch(e){if(root===actual){guardando=false;mensaje('No se guardó. '+(e.message||'Reintentá.'));pintar()}}
 }
 async function marcar(id,entregado){
  if(!puedeOperar()||window.PuestosMarcial?.permite('reparto.ruta')===false||window.PuestosMarcial?.permite(entregado?'reparto.entregar':'reparto.deshacer')===false)return;
  if(guardando)return;const p=datos.find(p=>p.pedidos.some(x=>x.id===id)),x=pedido(id);if(!p||!x)return;
  const cobro=cobroDe(x);
  if(!cobro){root.querySelector('.rr-alerta').textContent='Elegí cómo se cobró, o No cobrado.';return;}
  const actual=root;revision++;guardando=true;mensaje('');pintar();
  try{
   const {error}=await rpc('ruta_entrega_marcar',{p_fecha:fecha,p_turno:turno,p_parada:p.id,p_pedido:id,p_version:x.entrega?.version||0,p_entregado:entregado,p_cobro:cobro});
   if(error)throw error;if(root!==actual)return;elecciones.delete(id);if(entregado)seleccion=null;
   guardando=false;cargando=false;await cargar();if(root===actual){mostrarVista('entrega');root.querySelector('.rr-panel').scrollTop=0;aviso(entregado?'✓ Entrega registrada':'Entrega desmarcada');}
  }catch(e){if(root===actual){guardando=false;root.querySelector('.rr-alerta').textContent='No se guardó. '+(e.message||'Reintentá.');pintar();}}
 }
 function productos(x,interactivo){
  return `<ul class="rr-productos">${(x.productos||[]).map(i=>{
   const k=claveProducto(x,i),ok=bajados.has(k),contenido=`<strong class="rr-cantidad">${cantidad(i.cantidad)}<small>${esc(unidad(i.medida))}</small></strong><span class="rr-producto-nombre">${esc(i.producto)}${i.detalle?`<small>${esc(i.detalle)}</small>`:''}${i.sustituto_de?`<small class="rr-sustituto">En lugar de ${esc(i.sustituto_de)}</small>`:''}${i.peso>0&&i.medida!=='kg'?`<small>${cantidad(i.peso)} kg</small>`:''}</span>`;
   return `<li>${interactivo?`<button data-rr="producto" data-clave="${esc(k)}" aria-pressed="${ok}">${contenido}<span class="rr-producto-check">${icono(ok?'check':'package')}</span></button>`:`<div>${contenido}</div>`}</li>`;
  }).join('')}</ul>`;
 }
 function pintar(){
  if(!root)return;const lista=datos.flatMap(p=>p.extra?[p]:p.pedidos),hechos=lista.filter(x=>x.extra?x.hecha:x.entrega?.entregado).length;
  const avance=`<b>${hechos}/${lista.length}</b><progress max="${lista.length||1}" value="${hechos}" aria-label="${datos.some(p=>p.extra)?'Pedidos y tareas completados':'Pedidos entregados'}"></progress>`;
  if(avance!==ultimoAvance){root.querySelector('.rr-avance').innerHTML=avance;ultimoAvance=avance;}
  root.querySelectorAll('[data-rr="turno"]').forEach(b=>b.disabled=guardando||llegando);
  const p=datos.find(p=>p.id===seleccion)||siguiente(),actual=root.querySelector('.rr-actual');let html;
  if(!p&&datos.length)html=`<div class="rr-destino rr-destino-hecho rr-regreso"><span class="rr-etiqueta">ENTREGAS COMPLETADAS</span>${icono('house')}<h2>Volvemos al depósito</h2><b>Distribuidora Marcial</b><p class="rr-direccion">${icono('map-pin')}${deposito.direccion}</p><button class="rr-navegar" data-rr="navegar" data-id="${esc(deposito.id)}">${icono('arrow-up-right')}Volver a Distribuidora Marcial</button></div>`;
  else if(!p)html=`<div class="rr-vacia">${icono('truck')}<h2>Sin ruta en este turno</h2><p>Revisá el turno. Sin una ruta guardada, los pedidos aparecen al cargar y despachar.</p></div>`;
  else{
   const n=datos.indexOf(p)+1,hecha=completa(p),llego=!!p.llegada_en;
   html=`<div class="rr-destino ${hecha?'rr-destino-hecho':llego?'rr-destino-llegada':''}"><span class="rr-etiqueta">${p.extra?(hecha?'TAREA REALIZADA':'PARADA EXTRA'):hechos===lista.length&&lista.length?'RUTA COMPLETADA':hecha?'ENTREGADO':llego?'YA ESTÁS ACÁ':'PRÓXIMA ENTREGA'} · ${n}/${datos.length}</span><h2>${esc(p.nombre)}</h2>${p.alias?`<b>${esc(p.alias)}</b>`:''}<p class="rr-direccion">${icono('map-pin')}${esc(p.direccion||'Sin dirección')}</p>
    ${!hecha&&conPin(p)?`<button class="rr-navegar" data-rr="navegar" data-id="${esc(p.id)}">${icono('arrow-up-right')}Cómo llegar</button>`:''}
    ${!hecha&&!conPin(p)?'<p class="rr-sin-pin">Sin pin confirmado · Revisá la dirección antes de salir.</p>':''}
    ${p.extra&&puedeOperar()&&window.PuestosMarcial?.permite('reparto.ruta')!==false&&window.PuestosMarcial?.permite(hecha?'reparto.deshacer':'reparto.entregar')!==false?`<button class="${hecha?'rr-deshacer':'rr-llegue'}" data-rr="tarea" data-id="${esc(p.id)}" ${guardando?'disabled':''}>${hecha?'Deshacer tarea':'Marcar como realizada'}</button>`:''}
    ${!p.extra&&!hecha&&!llego?`<button class="rr-llegue" data-rr="llegue" ${llegando?'disabled':''}>${icono(llegando?'refresh-cw':'map-pin')}<span>${llegando?'Guardando…':'LLEGUÉ'}</span>${icono('arrow-right')}</button>`:''}</div>
    ${p.pedidos.map(x=>{
     const cobro=cobroDe(x),hecho=x.entrega?.entregado,preparando=x.estado!=='Despachado';
     const contenido=productos(x,llego&&!hecho&&!preparando);
     return `<article class="rr-pedido ${hecho?'rr-hecho':''}">
      ${llego&&!hecho?`<h3>${icono('package')}${preparando?'Pedido en preparación':'Para bajar'}</h3>${contenido}`:`<details class="rr-ver-pedido" data-pedido="${esc(x.id)}"><summary>${icono('package')}Ver pedido · ${(x.productos||[]).length} productos${icono('chevron-down')}</summary>${contenido}</details>`}
      ${hecho?`<p class="rr-cobrado">${icono('circle-check')}Entregado · ${esc(etiquetas[cobro]||'')}</p><button class="rr-deshacer" data-rr="deshacer" data-pedido="${esc(x.id)}" ${guardando?'disabled':''}>${icono('undo-2')}Deshacer entrega</button>`:
       preparando?`<p class="rr-preparando">${icono('clock')}Todavía está en preparación. Primero hay que cargarlo y despacharlo en Camioneta.</p>`:
       !llego?'':`<h3 class="rr-cobro-titulo">${icono('wallet')}Cobro</h3><div class="rr-cobros" role="group" aria-label="Cobro del pedido">${['efectivo','transferencia','no_cobrado'].map(v=>`<button data-rr="cobro" data-pedido="${esc(x.id)}" data-valor="${v}" aria-pressed="${cobro===v}" ${guardando?'disabled':''}>${icono(cobro===v?'circle-check':({efectivo:'banknote',transferencia:'smartphone',no_cobrado:'clock'}[v]))}<span>${esc(etiquetas[v])}</span></button>`).join('')}</div>${cobro==='registrado'?'<p class="rr-cobrado">✓ La oficina ya marcó este pago.</p>':''}<button class="rr-entregar" data-rr="entregar" data-pedido="${esc(x.id)}" ${guardando?'disabled':''}>${icono(guardando?'refresh-cw':'check')}<span>${guardando?'Guardando…':'Entregado → Siguiente'}</span></button>`}</article>`;
    }).join('')}`;
  }
  // La sincronización no cierra productos ni reinicia el desplazamiento cada 20 segundos.
  if(html!==ultimoHtml){
   const abiertos=new Set([...actual.querySelectorAll('details[open]')].map(e=>e.dataset.pedido));
   const foco=document.activeElement?.closest('[data-rr]'),clave=foco&&actual.contains(foco)?[foco.dataset.rr,foco.dataset.pedido,foco.dataset.valor,foco.dataset.clave]:null;
   const fase=[p?.id,p?.llegada_en,completa(p||{pedidos:[]})].join('|'),animar=actual.dataset.fase!==fase;
   actual.innerHTML=html;ultimoHtml=html;actual.dataset.fase=fase;
   actual.querySelectorAll('details').forEach(e=>e.open=abiertos.has(e.dataset.pedido));
   if(clave)[...actual.querySelectorAll('[data-rr]')].find(b=>b.dataset.rr===clave[0]&&b.dataset.pedido===clave[1]&&b.dataset.valor===clave[2]&&b.dataset.clave===clave[3])?.focus({preventScroll:true});
   if(animar&&window.matchMedia('(prefers-reduced-motion: no-preference)').matches)actual.animate([{opacity:.35,transform:'translateY(10px)'},{opacity:1,transform:'translateY(0)'}],{duration:220,easing:'ease-out'});
  }
  const paradas=datos.map((p,i)=>`<button data-rr="parada" data-id="${esc(p.id)}" aria-current="${p.id===seleccion?'step':'false'}" class="${completa(p)?'rr-finalizada':''}" ${guardando||llegando?'disabled':''}><b>${completa(p)?'✓':i+1}</b><span>${p.extra?'Tarea · ':''}${esc(p.nombre)}${p.alias?' · '+esc(p.alias):''}<small>${esc(p.direccion||'')}</small></span>${icono('chevron-right')}</button>`).join('');
  const panelParadas=root.querySelector('.rr-paradas>div');if(panelParadas.innerHTML!==paradas)panelParadas.innerHTML=paradas;
  const t=tramoActual(),destino=root.querySelector('.rr-mapa-destino'),tarjeta=t?`<button data-rr="parada" data-id="${esc(t.destino.id)}"><span><small>${t.regreso?'Regreso al depósito':t.destino.llegada_en?'En el cliente':`Tramo ${t.numero-1} → ${t.numero} · Próxima entrega`}</small><b>${esc(t.destino.nombre)}</b></span>${icono('arrow-right')}</button>`:'';
  const info=root.querySelector('.rr-guia');info.hidden=!guia;
  if(guia)info.querySelector('span').textContent=[guia.nota,guia.detalle].filter(Boolean).join(' · ');
  if(destino.innerHTML!==tarjeta)destino.innerHTML=tarjeta;
 }
 async function pintarMapa(centrar=false){
  if(!mapa||!capa)return;capa.clearLayers();const t=tramoActual(),par=t?[t.origen,t.destino]:[],puntos=[];
  par.forEach((p,i)=>{if(!conPin(p))return;puntos.push([Number(p.latitud),Number(p.longitud)]);
   if(p.id==='gps')return;const icon=L.divIcon({className:'rr-pin '+(i?'rr-pin-actual':'rr-pin-hecho'),html:p.id==='deposito'?'0':String(datos.indexOf(p)+1),iconSize:[36,36],iconAnchor:[18,18]});
   L.marker([p.latitud,p.longitud],{icon,title:p.nombre}).bindTooltip(esc(p.nombre)).on('click',()=>elegirParada(p.id)).addTo(capa);});
  const key=JSON.stringify([puntos,!!guia,guia?.origen?.id]),cambio=mapa._rutaKey!==key;
  if(centrar||cambio)centrarMapa();
  if(!cambio)return;mapa._rutaKey=key;ctrl?.abort();ctrl=new AbortController();const signal=ctrl.signal;
  if(linea){mapa.removeLayer(linea);linea=null;}if(puntos.length!==2)return;
  const coords=puntos.map(([lat,lng])=>`${lng},${lat}`).join(';');
  if(guia&&guia.origen){
   const enCurso=guia,live=await RepartoMapa.transito('ruta',par);
   if(signal.aborted||!mapa||guia!==enCurso)return;
   if(live){
    guia.detalle=Math.ceil(live.dur/60)+' min · TomTom '+RepartoMapa.horaTransito(live.hora);
    prepararGuia(live.linea,live.giros);
    linea=L.polyline(live.linea,{color:'#1769d6',weight:5,interactive:false}).addTo(mapa);
    pintar();return;
   }
  }
  const actualCtrl=ctrl,limite=setTimeout(()=>actualCtrl.abort(),10000);
  fetch('https://router.project-osrm.org/route/v1/driving/'+coords+'?overview=full&geometries=geojson&steps=true',{signal}).then(r=>r.json()).then(j=>{
   if(signal.aborted||!mapa||mapa._rutaKey!==key)return;
   if(!j.routes?.[0]?.geometry)throw Error();
   if(guia){guia.detalle=(Number.isFinite(j.routes[0].duration)?Math.ceil(j.routes[0].duration/60)+' min · ':'')+'Sin tránsito en vivo';pintar();}
   const camino=j.routes[0].geometry.coordinates.map(([lng,lat])=>[lat,lng]);
   if(guia)prepararGuia(camino,indicaciones(j.routes[0].legs?.[0]?.steps));
   linea=L.polyline(camino,{color:'#1769d6',weight:5,interactive:false}).addTo(mapa);
  }).catch(()=>{if(guia&&ctrl===actualCtrl){root.querySelector('.rr-giro').textContent='';guia.detalle='No se pudo trazar el recorrido';pintar();}}).finally(()=>clearTimeout(limite));
 }
 window.RutaRepartidor=Object.freeze({abrir,cerrar});
})();
