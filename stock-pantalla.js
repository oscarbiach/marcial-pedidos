/* Monitor de compromisos: solo lectura, misma fuente y medidas que Pedidos. */
(function(){
 'use strict';
 const E={abierto:false,kiosk:false,filtro:'panes',timer:null,owner:null,firma:'',paginas:[],pagina:0,pausa:false};
 const { normalizar, sector } = window.MarcialSectoresStock;
 const $=id=>document.getElementById(id);
 const principal={
  usuario:()=>state.pin?state.who:null,
  pedidos:()=>state.pedidos,
  hoy:()=>state.today,
  totales:lista=>totalsOf(lista),
  etiqueta:item=>itemLabelCorto(item),
  conexion:()=>({ultimo:ultimoRefresh,fallos:fallosSeguidos}),
  shell:()=>$('appShell'),
  entrarMonitor:()=>goTab('pedidos'),
  salirMonitor:()=>goTab('stock'),
  actualizar:()=>reload(true),
  alAbrir:()=>refrescarSiCorresponde(30000),
  enfocar:()=>$('comp-monitor')?.focus(),
  aviso:texto=>toast(texto)
 };
 let fuente=principal;
 const esc=valor=>String(valor??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const hoy=()=>fuente.hoy(),fmtDate=dia=>dia?dia.split('-').reverse().join('/'):'';
 const sumarDias=(dia,cantidad)=>{
  const fecha=new Date(dia+'T12:00:00Z');
  fecha.setUTCDate(fecha.getUTCDate()+cantidad);
  return fecha.toISOString().slice(0,10);
 };
 const key=t=>JSON.stringify([t.prod.toLocaleLowerCase('es'),t.fetear,t.sinCuero,t.unidades]);
 const fecha=p=>p.fechaEntrega||'';
 const dia=f=>!f?'Sin fecha de entrega':f===hoy()?'Hoy · '+fmtDate(f):f===sumarDias(hoy(),1)?'Mañana · '+fmtDate(f):fmtDate(f);
 function datos(filtro=E.filtro){
  const pendientes=fuente.pedidos().filter(p=>p.estado==='Pendiente'&&!p.eliminado_en&&!p.enCola&&!p.errorCola);
  const pedidos=pendientes.map(p=>({...p,items:p.items.filter(i=>(!filtro||sector(i.prod)===filtro))})).filter(p=>p.items.length);
  const grupos=new Map();
  pedidos.forEach(p=>fuente.totales([p]).forEach(t=>{
   const k=key(t);if(!grupos.has(k))grupos.set(k,{...t,qty:0,filas:[]});
   const g=grupos.get(k);g.qty+=t.qty;g.filas.push({cliente:p.cliente,fecha:fecha(p),retiro:p.retiro,turno:p.turno,id:p.id,item:t});
  }));
  const productos=[...grupos.values()].sort((a,b)=>a.prod.localeCompare(b.prod,'es')||key(a).localeCompare(key(b)));
  productos.forEach(g=>g.filas.sort((a,b)=>(a.fecha||'9999').localeCompare(b.fecha||'9999')||a.cliente.localeCompare(b.cliente,'es')));
  const tarjetas=productos.flatMap(g=>[...new Set(g.filas.map(f=>f.fecha))].map(fecha=>({...g,fecha,filas:g.filas.filter(f=>f.fecha===fecha),qty:g.filas.filter(f=>f.fecha===fecha).reduce((s,f)=>s+f.item.qty,0)}))).sort((a,b)=>(a.fecha||'9999').localeCompare(b.fecha||'9999')||a.prod.localeCompare(b.prod,'es'));
  return {pedidos,productos,tarjetas,pendientes};
 }
 const consulta={sector:'todos',busqueda:'',producto:'',fecha:null,visibles:[]};
 const sectores={panes:'Panes',camara:'Cámara',deposito:'Depósito',freezer:'Freezer'};
 function formato(t){
  if(sector(t.prod)==='panes'&&!t.fetear){
   const numero=Number(t.qty).toLocaleString('es-AR');
   if(!t.unidades)return numero+(t.qty===1?' caja':' cajas');
   if(t.unidades===true)return numero+' un.';
  }
  return esc(fuente.etiqueta(t));
 }
 const variante=t=>!t.fetear?'':/panceta/i.test(t.prod)?(t.sinCuero?'Fetear sin cuero':'Fetear con cuero'):'Fetear';
 const iconos={
  buscar:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  monitor:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>',
  actualizar:'<path d="M20 5v5h-5M4 19v-5h5"/><path d="M5.5 9a7 7 0 0 1 12-4l2.5 5M4 14l2.5 5a7 7 0 0 0 12-4"/>',
  caja:'<path d="m3 7 9-4 9 4-9 5-9-5zm0 0v10l9 5 9-5V7m-9 5v10m-5-17 9 5"/>'
 };
 const icono=nombre=>'<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+iconos[nombre]+'</svg>';
 function iniciarConsulta(panel){
  panel.innerHTML=`<div class="sc-cab"><div><div id="sc-hoy"></div><h1>Stock comprometido</h1></div><div class="sc-acciones"><span id="sp-estado" role="status"></span><button data-sp="actualizar" aria-label="Actualizar">${icono('actualizar')}</button><button data-sp="completa">${icono('monitor')} Ver en monitor</button></div></div>
   <div class="sc-marco"><section class="sc-indice"><div class="sc-tools"><h2>Productos</h2><label class="sc-buscar">${icono('buscar')}<input id="sc-busqueda" type="search" aria-label="Buscar producto" placeholder="Buscar producto"></label><select id="sc-sector" aria-label="Filtrar por sector"><option value="todos">Todos los sectores</option>${Object.entries(sectores).map(([id,n])=>`<option value="${id}">${n}</option>`).join('')}</select></div><div id="sc-lista"></div></section><section id="sc-detalle" aria-label="Detalle del producto"></section></div>`;
  $('sc-sector').value=consulta.sector;$('sc-busqueda').value=consulta.busqueda;
  $('sc-sector').onchange=e=>{consulta.sector=e.target.value;consulta.fecha=null;render();};
  $('sc-busqueda').oninput=e=>{consulta.busqueda=e.target.value;consulta.fecha=null;render();};
  $('sc-lista').onclick=e=>{
   const boton=e.target.closest('[data-fila]');if(!boton)return;
   consulta.producto=key(consulta.visibles[Number(boton.dataset.fila)]);consulta.fecha=null;render();
   $('sc-lista').querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
   if(matchMedia('(max-width: 760px)').matches)$('sc-detalle').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  };
  $('sc-detalle').onclick=e=>{
   const boton=e.target.closest('[data-sc-dia]');if(!boton)return;
   consulta.fecha=consulta.fecha===boton.dataset.scDia||!boton.dataset.scDia?null:boton.dataset.scDia;
   render();$('sc-detalle').querySelector('[data-sc-dia="'+(consulta.fecha||boton.dataset.scDia)+'"]')?.focus({preventScroll:true});
  };
 }
 function detalle(g){
  const fechas=new Map();
  for(const f of g.filas){
   if(!fechas.has(f.fecha))fechas.set(f.fecha,{total:0,filas:[]});
   const dia=fechas.get(f.fecha);dia.total+=f.item.qty;dia.filas.push(f);
  }
  const lunes=sumarDias(hoy(),-((new Date(hoy()+'T12:00:00Z').getUTCDay()+6)%7));
  const semana=Array.from({length:7},(_,i)=>sumarDias(lunes,i));
  const valores=semana.map(d=>fechas.get(d)?.total||0),max=Math.max(1,...valores);
  const label=qty=>formato({...g,qty}),totalSemana=valores.reduce((a,b)=>a+b,0);
  return `<div class="sc-ficha"><span class="sc-sector-nombre">${icono('caja')} ${sectores[sector(g.prod)]}</span><h2>${esc(g.prod)}</h2>${variante(g)?`<small>${variante(g)}</small>`:''}<div class="sc-cifras"><div><span>Total comprometido</span><strong>${formato(g)}</strong></div><div><span>Esta semana</span><strong>${label(totalSemana)}</strong></div></div></div>
   <div class="sc-semana"><div class="sc-sub"><h3>Entregas de la semana</h3><span>${fmtDate(lunes)} – ${fmtDate(semana[6])}</span></div><div class="sc-grafico">${semana.map((d,i)=>`<button type="button" data-sc-dia="${d}" aria-pressed="${consulta.fecha===d}" aria-label="${esc(dia(d))}, ${label(valores[i])}" ${valores[i]?'':'disabled'}><b>${valores[i].toLocaleString('es-AR')}</b><i><em style="height:${100*valores[i]/max}%"></em></i><span>${d===hoy()?'Hoy':['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'][i]}</span></button>`).join('')}</div></div>
   <div class="sc-pedidos"><div class="sc-sub"><h3>Pedidos de clientes</h3>${consulta.fecha?'<button data-sc-dia="">Ver todas las fechas</button>':'<span>Todas las fechas</span>'}</div>${[...fechas].filter(([f])=>consulta.fecha===null||consulta.fecha===f).map(([f,v])=>`<div class="sc-fecha ${f===hoy()?'sc-fecha-hoy':''}"><b>${f&&f<hoy()?'Atrasado · ':''}${esc(dia(f))}</b><b>${label(v.total)}</b></div>`+v.filas.map(f=>`<div class="sc-cliente"><span>${esc(f.cliente)}</span><b>${formato(f.item)}</b></div>`).join('')).join('')}</div>`;
 }
 function renderConsulta(productos){
  const visibles=productos.filter(g=>(consulta.sector==='todos'||sector(g.prod)===consulta.sector)&&normalizar(g.prod+' '+variante(g)).includes(normalizar(consulta.busqueda.trim())));
  consulta.visibles=visibles;
  const g=visibles.find(t=>key(t)===consulta.producto)||visibles.find(t=>t.prod==='Pan clásico')||visibles[0];
  if(g&&consulta.producto!==key(g)){consulta.producto=key(g);consulta.fecha=null;}
  const firma=JSON.stringify([visibles,consulta.producto,consulta.fecha,hoy()]);
  if(firma===E.firma)return;E.firma=firma;
  $('sc-hoy').textContent=new Intl.DateTimeFormat('es-AR',{weekday:'long',day:'numeric',month:'long'}).format(new Date(hoy()+'T12:00:00'));
  $('sc-lista').innerHTML=Object.entries(sectores).map(([id,n])=>{
   const filas=visibles.map((t,i)=>sector(t.prod)!==id?'':`<button data-fila="${i}" aria-pressed="${t===g}"><span>${esc(t.prod)}${variante(t)?`<small>${variante(t)}</small>`:''}</span><b>${formato(t)}</b></button>`).join('');
   return filas?`<h3>${n}</h3>`+filas:'';
  }).join('')||'<p class="sc-vacio">No hay productos para esta búsqueda.</p>';
  $('sc-detalle').innerHTML=g?detalle(g):'';
 }
 function estado(){
  const el=$('sp-estado');if(!el)return;
  const {ultimo,fallos}=fuente.conexion();
  const viejo=!ultimo||Date.now()-ultimo>90000;
  const malo=!navigator.onLine||fallos>0||viejo;
  el.classList.toggle('sp-error',malo);
  el.textContent=!navigator.onLine?'Sin conexión · datos sin actualizar':fallos>0?'No se pudo actualizar · reintentando':viejo?'Datos pendientes de actualizar': 'Actualizado '+new Date(ultimo).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'});
 }
 const INTERVALO=15000;
 const recorrido=['panes','deposito','camara','freezer'];
 const ultimaPagina=new Map();
 let turnoMonitor=null;
 function programarCambio(){
  clearTimeout(turnoMonitor);
  if(E.abierto&&E.kiosk&&!E.pausa&&!document.hidden)turnoMonitor=setTimeout(avanzarMonitor,INTERVALO);
 }
 function avanzarMonitor(){
  if(!E.abierto||!E.kiosk||E.pausa||document.hidden)return;
  const ocupados=new Set(datos(null).productos.map(g=>sector(g.prod)));
  const actual=recorrido.indexOf(E.filtro);
  for(let paso=1;paso<=recorrido.length;paso++){
   const siguiente=recorrido[(actual+paso)%recorrido.length];
   if(!ocupados.has(siguiente))continue;
   if(siguiente!==E.filtro)cambiarSector(siguiente,true);
   else if(E.paginas.length>1){
    E.pagina=(E.pagina+1)%E.paginas.length;mostrarPagina(true);
   }
   break;
  }
  programarCambio();
 }
 function cambiarSector(nuevo,automatico){
  const saliente=E.paginas[E.pagina];
  if(saliente)ultimaPagina.set(E.filtro,{clave:saliente.clave,inicio:saliente.inicio});
  E.filtro=nuevo;E.paginas=[];E.firma='';$('sp-filtro').value=nuevo;
  render();
  const anterior=ultimaPagina.get(nuevo);
  if(automatico&&anterior&&E.paginas.length){
   const i=E.paginas.findIndex(p=>p.clave===anterior.clave&&anterior.inicio>=p.inicio&&anterior.inicio<p.fin);
   E.pagina=(i+1)%E.paginas.length;mostrarPagina(false);
  }
  if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
   animarSector($('sm-sector').closest('.sm-lateral'),-16,0);
   animarSector($('sm-ficha'),30,70);
  }
 }
 function animarSector(panel,desde,demora){
  panel.getAnimations().forEach(a=>a.cancel());
  panel.animate([{opacity:.24,transform:'translateX('+desde+'px)'},{opacity:1,transform:'translateX(0)'}],
   {duration:800,delay:demora,fill:'backwards',easing:'cubic-bezier(.16,.72,.22,1)'});
 }
 function iniciarMonitor(panel){
  panel.innerHTML=`<div class="sm-barra"><div class="sm-marca"><img src="marca/logo/logo-blanco.svg" alt="Marcial"><h1>Stock comprometido</h1></div><div class="sm-controles"><select id="sp-filtro" aria-label="Sector">${recorrido.map(id=>`<option value="${id}">${sectores[id]}</option>`).join('')}</select><button data-sp="actualizar" aria-label="Actualizar" title="Actualizar">${icono('actualizar')}</button><button data-sp="completa" aria-label="Alternar pantalla completa" title="Pantalla completa">${icono('monitor')}</button><button data-sp="cerrar">Salir</button></div></div>
   <div class="sm-cuerpo"><aside class="sm-lateral"><h2 id="sm-sector"></h2><div class="sm-indice-cab"><span>Producto</span><span>Esta semana</span></div><div id="sm-indice"></div></aside>
   <section class="sm-ficha" id="sm-ficha"><div class="sm-ficha-cab"><div><span>Producto</span><h2 id="sm-producto"></h2><div id="sm-variante"></div></div><div class="sm-total"><span>Total comprometido</span><strong id="sm-cantidad"></strong></div></div><div class="sm-columnas"><span>Entrega</span><span>Cliente</span><span>Cantidad</span></div><div id="sm-filas"></div></section></div>
   <div class="sm-pie"><span id="sp-estado" role="status"></span><div id="sm-mandos"><button data-sp="anterior" aria-label="Página anterior">‹</button><span id="sm-pagina"></span><button data-sp="siguiente" aria-label="Página siguiente">›</button><button data-sp="pausa"></button></div></div>`;
  $('sp-filtro').value=E.filtro;
  $('sp-filtro').onchange=e=>{cambiarSector(e.target.value,false);programarCambio();};
  $('sm-indice').onclick=e=>{
   const b=e.target.closest('[data-producto]');if(!b)return;
   E.pagina=E.paginas.findIndex(p=>p.indice===Number(b.dataset.producto));mostrarPagina(true);programarCambio();
  };
 }
 function filaMonitor(f,anterior){
  const nueva=f.fecha!==anterior;
  const clase=!f.fecha?'indefinida':f.fecha<hoy()?'atrasada':f.fecha===hoy()?'hoy':'';
  const nombre=!f.fecha?'Sin fecha':f.fecha===hoy()?'Hoy':f.fecha===sumarDias(hoy(),1)?'Mañana':fmtDate(f.fecha);
  return `<div class="sm-fila${nueva?' sm-inicio':''}"><div class="sm-dia ${clase}">${nueva?esc(nombre)+(clase==='atrasada'?'<small>Atrasado</small>':''):''}</div><span>${esc(f.cliente)}</span><b>${formato(f.item)}</b></div>`;
 }
 function encabezadoMonitor(g){
  $('sm-producto').textContent=g.prod;$('sm-variante').textContent=variante(g);$('sm-cantidad').innerHTML=formato(g);
 }
 function renderMonitor(productos){
  const ficha=$('sm-ficha'),filas=$('sm-filas'),indice=$('sm-indice');
  const firma=JSON.stringify([productos,E.filtro,hoy(),innerWidth,innerHeight,ficha.clientHeight,document.fullscreenElement!==null]);
  if(firma===E.firma)return;
  E.firma=firma;
  const previa=E.paginas[E.pagina];
  E.paginas=[];
  $('sm-sector').textContent=sectores[E.filtro];
  const lunes=sumarDias(hoy(),-((new Date(hoy()+'T12:00:00Z').getUTCDay()+6)%7)),domingo=sumarDias(lunes,6);
  indice.innerHTML=productos.map((g,i)=>{
   const qty=g.filas.reduce((total,f)=>total+(f.fecha>=lunes&&f.fecha<=domingo?Number(f.item.qty):0),0);
   return `<button data-producto="${i}"><span>${esc(g.prod)}${variante(g)?`<small>${variante(g)}</small>`:''}</span><b>${formato({...g,qty})}</b></button>`;
  }).join('');
  ficha.classList.toggle('sm-vacia',!productos.length);
  for(const [indice,g] of productos.entries()){
   encabezadoMonitor(g);
   filas.replaceChildren();
   let inicio=0;
   const guardar=fin=>E.paginas.push({clave:key(g),indice,g,inicio,fin});
   for(const [i,f] of g.filas.entries()){
    filas.insertAdjacentHTML('beforeend',filaMonitor(f,i===inicio?null:g.filas[i-1].fecha));
    if(i>inicio&&filas.scrollHeight>filas.clientHeight+1){
     guardar(i);inicio=i;filas.innerHTML=filaMonitor(f,null);
    }
   }
   guardar(g.filas.length);
  }
  const encontrada=previa?E.paginas.findIndex(p=>p.clave===previa.clave&&p.inicio<=previa.inicio&&p.fin>previa.inicio):-1;
  E.pagina=encontrada>=0?encontrada:0;
  mostrarPagina(false);
 }
 function mostrarPagina(animar){
  const p=E.paginas[E.pagina],filas=$('sm-filas');
  const mandos=$('sm-mandos');
  for(const accion of ['anterior','siguiente'])mandos.querySelector('[data-sp="'+accion+'"]').disabled=E.paginas.length<2;
  $('sm-pagina').textContent=p?(E.pagina+1)+' / '+E.paginas.length:'—';
  mandos.querySelector('[data-sp="pausa"]').textContent=E.pausa?'Reanudar':'Pausar';
  if(!p){$('sm-producto').textContent='Sin stock comprometido';$('sm-variante').textContent='';$('sm-cantidad').textContent='';filas.replaceChildren();return;}
  encabezadoMonitor(p.g);
  filas.innerHTML=p.g.filas.slice(p.inicio,p.fin).map((f,i)=>filaMonitor(f,i?p.g.filas[p.inicio+i-1].fecha:null)).join('');
  filas.scrollTop=0;
  for(const boton of $('sm-indice').children){
   const activo=Number(boton.dataset.producto)===p.indice;boton.setAttribute('aria-pressed',String(activo));
   if(activo){const lista=$('sm-indice');if(boton.offsetTop<lista.scrollTop||boton.offsetTop+boton.offsetHeight>lista.scrollTop+lista.clientHeight)lista.scrollTop=boton.offsetTop;}
  }
  if(animar&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
   $('sm-ficha').animate([{opacity:.65,transform:'translateY(7px)'},{opacity:1,transform:'translateY(0)'}],{duration:480,easing:'cubic-bezier(.2,.75,.2,1)'});
  }
 }
 function render(){
  if(!E.abierto)return;
  if(!fuente.usuario()||fuente.usuario()!==E.owner){cerrar();return;}
  if(E.kiosk)renderMonitor(datos().productos);else renderConsulta(datos(null).productos);
  estado();
 }
 function tick(){
  if(document.hidden)return;render();
 }
 async function completa(){if(!E.kiosk){E.filtro=consulta.sector==='todos'?E.filtro:consulta.sector;cerrar();abrir(true);}try{if(!document.fullscreenElement)await $('stock-pantalla').requestFullscreen();else await document.exitFullscreen();}catch(e){fuente.aviso('Podés usar F11 para ver la pantalla completa.');}}
 function abrir(kiosk=true){
  const usuario=fuente.usuario();if(!usuario||usuario==='Mateo')return;
  if(E.abierto)return;
  if(kiosk)fuente.entrarMonitor();E.abierto=true;E.kiosk=kiosk;E.owner=usuario;E.firma='';E.pagina=0;E.pausa=0;E.paginas=[];
  const u=new URL(location.href);if(kiosk)u.searchParams.set('pantalla','comprometido');if(location.protocol!=='file:')history.replaceState(null,'',u);
  const panel=document.createElement('section');panel.id='stock-pantalla';panel.setAttribute('aria-label','Monitor de stock comprometido');
  panel.classList.toggle('sp-normal',!kiosk);(kiosk?document.body:$('st-raiz')).appendChild(panel);
  if(kiosk){
   document.body.classList.add('stock-monitor');fuente.shell().inert=true;ultimaPagina.clear();iniciarMonitor(panel);programarCambio();
  }else iniciarConsulta(panel);
  panel.onclick=e=>{
   const boton=e.target.closest('[data-sp]');if(!boton)return;
   switch(boton.dataset.sp){
    case 'cerrar': cerrar();fuente.salirMonitor();break;
    case 'completa': completa();break;
    case 'actualizar': fuente.actualizar();break;
    case 'pausa': E.pausa=!E.pausa;mostrarPagina(false);programarCambio();break;
    case 'anterior':
    case 'siguiente':
     if(!E.paginas.length)return;
     E.pagina=(E.pagina+(boton.dataset.sp==='anterior'?-1:1)+E.paginas.length)%E.paginas.length;
     mostrarPagina(true);programarCambio();break;
   }
  };
  E.timer=setInterval(tick,1000);
  render();if(kiosk)$('sp-filtro').focus();fuente.alAbrir();
 }
 function cerrar(){
  if(!E.abierto)return;clearInterval(E.timer);clearTimeout(turnoMonitor);E.abierto=false;
  if(document.fullscreenElement===$('stock-pantalla'))document.exitFullscreen().catch(()=>{});
  $('stock-pantalla')?.remove();document.body.classList.remove('stock-monitor');fuente.shell().inert=false;
  const u=new URL(location.href);u.searchParams.delete('pantalla');if(location.protocol!=='file:')history.replaceState(null,'',u);
  fuente.enfocar();
 }
 document.addEventListener('keydown',e=>{if(!E.abierto||e.target.matches('select,input,textarea'))return;if(E.kiosk&&e.key==='Escape'&&!document.fullscreenElement){cerrar();fuente.salirMonitor();}});
 document.addEventListener('visibilitychange',programarCambio);
 window.addEventListener('resize',render);window.addEventListener('online',estado);window.addEventListener('offline',estado);
 window.StockPantalla={abrir,cerrar,render,conectarPuesto(opciones){fuente=opciones;},mostrar(){abrir(false);},iniciar(){if(new URL(location.href).searchParams.get('pantalla')==='comprometido')abrir();},_datos:datos,_sector:sector};
})();
