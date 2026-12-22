import json, re, html, subprocess, tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
root=Path.cwd()
source=(root/'index.html').read_text()
assert "pagoPedidoHtml(p,true)" not in source and "botonPedido(p)" not in source and "boton(p,true)" not in source and "pagoPedidoHtml(p)" in source and "RetiroExpress?.boton(p)" in source
styles='\n'.join(re.findall(r'<link [^>]*rel="stylesheet"[^>]*>|<style[^>]*>.*?</style>',source,re.S))
out=Path('capturas')
out.mkdir(exist_ok=True)
toolbar=source[source.index('<div class="form-card pedidos-top"'):source.index('<button type="button" class="cal-pin"')]
markup="""<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' file:; style-src 'self' 'unsafe-inline' file:; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'none'">
"""+styles+"""</head><body class="reparto-vivo">
<div id="appShell"><header><span class="m-marca hdr-marca" role="img" aria-label="Marcial Distribuidora"><img src="marca/logo/logo-horizontal.svg" alt="" width="196" height="36"></span><h1 id="appTitle">Reparto</h1></header><main><div id="tab-reparto" class="tab-panel active"></div></main></div>
<div hidden id="res"></div>
<script>
const screenQA='SCREEN_QA', ipad=screenQA.startsWith('ipad'),state={pin:'QA',who:'QA',hojas:[]};let activeTab='reparto',despActivo=false;window.RepartoRed={pedir:async p=>p};
if(screenQA==='cel-extra')Object.defineProperty(navigator,'userAgent',{value:'iPhone'});if(ipad)Object.defineProperty(navigator,'userAgent',{value:'iPad'});
Object.defineProperty(navigator,'onLine',{value:true,configurable:true});
if(!ipad)document.body.classList.add('rv-lectura');
const check=[], by=s=>document.querySelector(s);
const record=()=>by('#res').textContent=JSON.stringify(check);
const test=(ok,msg)=>{check.push([!!ok,msg]);record()};
window.onerror=(message,file,row)=>test(false,String(message).slice(0,110)+' at '+row);
window.onunhandledrejection=e=>test(false,String(e.reason).slice(0,120));
const day='2026-12-18';
const pedido=(pedido,cliente,pos)=>{let tareas=['Panceta ahumada','Queso cheddar','Papas congeladas','Pan de hamburguesa'].map((producto,j)=>({id:pedido+j,producto,cantidad:j+1,medida:j<2?'kg':'caja',zona:['Frío','Frío','Freezer','Secos'][j],detalle:j?'':'Fetear sin cuero',hecho:false,imagenes:[],pesar:j<2}));
return {pedido,cliente,pos,tareas,notas:'Separar en dos bolsas',turno:'manana',fecha:day,items:tareas,etapa:'preparando',bajas:{},controles:{},cargas:{},geo:[-31.62+pos/100,-60.70+pos/200],direccion:'Calle de ejemplo '+pos,prueba:false}};
const A=pedido('A','Rotisería del Parque',1),B=pedido('B','Café Las Acacias',2),C=pedido('C','Pizzería Central',3);
const w={id:'R1',fecha:day,version:1,estado:'Preparando',paradas:[A,B],total:2,terminadas:0,separados:[],nombre:'Ruta 1 · 18/12',prueba:false};
const otra={...w,id:"R2",creado:"2026-12-18T12:48:20Z"};w.creado="2026-12-18T12:35:11Z";
const lista={puede_turno:true,hoy:day,plan:!ipad,oficina:!ipad,viajes:screenQA==="pc-elegir"?[w,otra]:[w],libres:ipad?[]:[C],dias:{}};
window.PuestosMarcial={permite:()=>true,accion:()=>true,visibleTab:()=>true,valor:()=>true,envio:()=>true};
if(['ipad-libre','ipad-plan','ipad-editor','ipad-menu','ipad-guardar'].includes(screenQA)){lista.plan=true;lista.libres=[C]}
if(screenQA==='cel-extra'){w.estado='En la calle';w.paradas=[{...A,extra:true,cliente:'Retirar cajas',tareas:[],items:[]},B]}
if(screenQA==='ipad-libre')lista.libres.push({...A,retiro:true});
const calls=[];
if(screenQA==='pc-corregir'||screenQA==='ipad-pasos')A.tareas[0].hecho=true;
if(screenQA==='pc-pin')C.geo=null;
if(screenQA==='pc-armar'||screenQA==='pc-bandeja'){C.fecha=null;C.turno='';const D=pedido('D','Café Las Acacias',4);D.fecha='2026-12-19';D.alias='Sucursal';D.turno='tarde';lista.libres.push(D,pedido('E','Otra empresa',5))}
if(screenQA==='pc-semana'){
 const D=pedido('D',C.cliente,4);D.fecha='2026-12-20';lista.libres.push(D);
 state.pedidos=[{id:'A',cliente:C.cliente,fechaEntrega:'2026-12-14',estado:'Despachado'}, {id:'Z',cliente:C.cliente,fechaEntrega:'2026-12-21'}, {id:'R',cliente:C.cliente,fechaEntrega:day,retiro:true}, {id:'F',cliente:C.cliente,fechaEntrega:day,estado:'Cancelado'}, {id:'C',cliente:C.cliente,fechaEntrega:day}]
}
if(screenQA.startsWith('otros')){for(let j=0;j<23;j++){const z=pedido('X'+j,'Comercio '+j,j);z.fecha=j<3?null:'2026-12-19';lista.libres.push(z)}}
if(screenQA==='ipad-salir'){for(const p of w.paradas){p.etapa='listo';p.remito=p.vigente=true;for(const t of p.tareas){t.hecho=true;p.controles[t.id]=p.cargas[t.id]=true}}}
if(screenQA==='pc-salida'){w.estado='En la calle';w.salida='2026-12-18T12:35:00Z'}
window.UbicacionCliente={elegir:async()=>({latitud:-31.60,longitud:-60.69})};
const sb={from(table){return {select(){return this},is(){return this},eq(){return this},async maybeSingle(){return {data:table==='pedidos'?{cliente_id:7,direccion_id:8,cliente:C.cliente,direccion:C.direccion,estado:'Pendiente',retiro:false}:{id:8,cliente_id:7,direccion:C.direccion}}}}},rpc:async(name,args)=>{
const {x}=args;
if(x?.a==='fechaLibre'){calls.push(x.a);return {data:{ok:true}}}
if(x?.a==='clientesDemo')return {data:screenQA.includes('circuito')?w.paradas:[]};
if(x?.a==='mapaVivo')return {data:[w]};
if(x?.a==='sacarPedido'){calls.push(x.a);w.paradas=w.paradas.filter(p=>p.pedido!==x.k);w.version++;return {data:{v:w.id}}}
if(x?.a==='liberarRuta'){calls.push(x.a);w.estado='Cancelado';return {data:{v:w.id}}}
if(x?.a==='moverDiaTurno'){
 if(name!=='reparto_mover_dia_turno'||x.fecha!==day||x.fechaPrevia!==(x.k==='D'?'2026-12-19':null)) throw Error('fecha incorrecta');
 calls.push(x.k);return {data:{ok:true}}
}
if(x?.a==='incorporar'){
 if(!x.origenes?.C||calls.length||x.ids.join('')!=='ACB'||x.k!=='C')throw Error('Repetido o inválido');
 calls.push(x.a);w.paradas=[A,C,B];lista.libres=[];w.version++;return {data:{detalle:w,v:w.id}}
}
if(name==='cliente_destino_ubicar'&&args.p_id===8){calls.push(name);return {}}
if(x.a==='corregirPaso'&&x.paso==='armado'&&x.i==='A0'&&x.k==='A'){
 calls.push(x.a); A.tareas[0].hecho=false; w.version++;return {data:{detalle:w,v:w.id}}
}
if(x.a==='deshacerSalida'&&x.enDeposito==='si'){calls.push(x.a);w.estado='Preparando';w.salida=null;w.version++;return {data:{detalle:w,v:w.id}}}
if(x.previo==='si'&&x.a==='pesoManual'&&x.peso===3.245){C.tareas[0].peso=x.peso;return {data:{v:'sin-ruta'}}}
if(x.previo==='si'&&x.a==='detalle')return {data:{...w,id:'sin-ruta',libre:true,paradas:[C]}};
if(screenQA==='cel-extra'&&['llegue','cumplirExtra'].includes(x.a)){w.paradas[0].llegada='ahora';if(x.a==='cumplirExtra')w.paradas[0].resultado='Realizada';w.version++;return {data:{v:w.id,detalle:w}}}
if(screenQA==='ipad-guardar'&&x.a==='ordenar'){calls.push(x.ids.join());w.paradas=[B,A];w.version++;return {data:{v:w.id,detalle:w}}}
if(!['lista','detalle','estados'].includes(x.a))throw Error('Acción fuera de prueba');return {data:x.a==='lista'?lista:x.a==='detalle'?w:{}}}};
</script>
<script src="calendario.js"></script><script src="marca/marca.js"></script><script src="reparto-mapa.js"></script><script src="viajes.js"></script><script src="retiros-express.js"></script><script src="asistente.js"></script><script src="reparto-vivo.js"></script><div hidden id="prueba"><div class="ac-wrap"><input id="n_cliente" value="Ejemplo"></div><input id="n_direccion"></div><script src="direcciones-pedido.js"></script>
<script>
const delay=ms=>new Promise(y=>setTimeout(y,ms));
const click=async(s)=>{const el=by(s);if(!el)throw Error('Falta '+s);el.click();await delay(100)};
const action=a=>'[data-a2="'+a+'"]';
const dims=el=>{let r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)};
async function runQA(){
 if(screenQA.startsWith('resumen-')){
  const ruta={salida:'2026-12-21T12:00:00Z',finalizado_en:'2026-12-21T14:30:00Z',estado:innerWidth<500?'Regreso':'Rendido',paradas:[{resultado:'Entregado',entrega_en:'2026-12-21T12:10:00Z'},{resultado:'Parcial',entrega_en:'2026-12-21T12:17:00Z'}]};
  const antes=JSON.stringify(ruta);by('main').innerHTML='<div id="vj"><div id="vj-main">'+ResumenReparto.html(ruta)+'</div></div>';
  test(!by('.rr-time,.rr-metric,.rr-chart,.rr-total')&&!/min|Tiempo|Por parada|Entre entregas/.test(by('.rr-stats').innerText),'sin tiempos');
  test(by('.rr-ring b').innerText==='1/2'&&by('.rr-issues').innerText.includes('parcial')&&JSON.stringify(ruta)===antes,'entregas e historial intactos');test(true,'fin');return
 }
 if(screenQA==='mapa-vivo'){
  activeTab='mapa';window.hoyArg=()=>day;window.PuestosMarcial.habilitado=()=>true;
  by('main').insertAdjacentHTML('beforeend','<div id="tab-mapa" class="tab-panel active"></div>');
  let pulso;
  sb.channel=()=>({on(_,opts,cb){if(opts.table==='reparto_pulso')pulso=cb;return this},subscribe(){}});
  sb.removeChannel=()=>{};
  sb.from=()=>new Proxy({data:[]},{get(t,k,r){return k==='then'||k==='error'?undefined:k==='data'?[]:()=>r}});
  await RepartoMapa.abrir();await delay(400);
  test(!by('.rm-msg-error')&&!by('[data-rm="entregas"],[data-rm="guardar"],[data-rm="agregar"]')&&document.querySelectorAll('[data-rm="enfocarPin"]').length===2,'mapa solo consulta');
  A.resultado='Entregado';pulso();await delay(350);test(!!by('#rm-mapa .rm-pin-entregado')&&!!by('#rm-mapa .rt-entregado'),'avance en vivo');test(true,'fin');return
 }
 if(screenQA.includes('circuito')){
  w.id='06c00162-56e2-46c4-8f8b-b66cc1709460';w.prueba=true;w.total=3;w.paradas=[A,B,C];lista.libres=[];
  w.paradas.forEach((p,i)=>{p.pedido='PRUEBA-0'+(i+1)+'/circuito-211226';p.prueba=true;p.cliente='CLIENTE '+(i+1)});
  if(screenQA==='circuito-pedidos'){
   activeTab='pedidos';state.today=day;Object.assign(window,{esc:String,searchQuery:'',sumarDias:(s,n)=>new Date(Date.parse(s)+86400000*n).toISOString().slice(0,10),renderListaPedidos:()=>{by('main').innerHTML='<div id="pedidosMain">'+CalendarioPedidos.html([])+'</div>'}});
   await ViajesMarcial.mostrarCircuito();test(document.querySelectorAll('.cal-muestra').length===3,'tres tarjetas en pedidos')
  }else if(ipad){
   ViajesMarcial.montar(by('#tab-reparto'));await delay(400);test(!!by('.reunir')&&!by('.prueba'),'preparación normal')
  }else{
   lista.viajes=[];ViajesMarcial.montar(by('#tab-reparto'));await delay(400);
   await delay(750);test(document.querySelectorAll('.rt-pick').length===3&&!by('.vj-circuito'),'tres tarjetas en reparto');
   await click('.rt-pick');test(!!by('.rt-paso'),'incluye pedido')
  }
  test(!calls.length,'sin escritura');test(true,'fin');return
 }
 if(screenQA==='pc-fechas'){
  ViajesMarcial.montar(by('#tab-reparto'));await delay(400);await click('.rt-menu');
  await click('[data-a2="moverFecha"][data-i="sin"]');test(!!by('[data-carril="fecha:"] .rt-card'),'vuelve a sin fecha');
  by('.rt-mas').open=true;await click('.rt-menu');by('#vj-destino-fecha').value='2026-12-23';await click('[data-a2="moverFecha"]');
  test(!!by('[data-carril="fecha:2026-12-23"] .rt-card'),'mover a día nuevo');test(true,'fin');return
 }
 if(screenQA==='pc-quitar'){
  ViajesMarcial.montar(by('#tab-reparto'));await delay(350);await click(action('ver'));
  test(document.querySelectorAll('.vj-x').length===2,'X por pedido');
  await click('[data-k="recorrido"]');test(!!by('#vj-revision')&&!!by('.vj-pc-nav'),'ordenar integrado');
  await click('[data-k="preparacion"]');await click('.vj-x');test(!calls.length,'confirmar antes de quitar');
  await click(action('confirmarLiberar'));test(calls[0]==='sacarPedido'&&document.querySelectorAll('.vj-x').length===1,'liberar uno');
  await click(action('liberarRuta'));await click(action('confirmarLiberar'));test(calls[1]==='liberarRuta'&&!!by('.rt-board'),'cancelar completa');test(true,'fin');return
 }

 if(screenQA.startsWith('turnos')){
  document.body.className='pedidos-ancho';activeTab='pedidos';state.today=day;
  Object.assign(window,{searchQuery:'',sumarDias:(s,n)=>new Date(Date.parse(s)+86400000*n).toISOString().slice(0,10),pedidoCardHtml:p=>'<div data-pid="'+p.id+'">'+p.cliente+'</div>'});
  const data=['manana','tarde','','retiro'].map((turno,i)=>({turno,id:i,cliente:'Local '+(i+1),fechaEntrega:day,retiro:i===3}));
  by('main').innerHTML='<div id="tab-pedidos" class="tab-panel active"><div id="pedidosMain">' + """ +json.dumps(toolbar)+ """ + '<div id="pedidosList"></div></div></div>';
  by('#planPedidos').hidden=false;
  
  const items=[{qty:'1 caja',prod:'Pan clásico'},{qty:'12 kg',prod:'Panceta ahumada',fetear:true},{qty:'4 un.',prod:'Cheddar'},{qty:'2 tiras',prod:'Salame'}];
  let tarde=true;
  Object.assign(window,{esc:String,esReposicion:()=>false,itemLabelCorto:i=>i.qty,isPanceta:p=>p.includes('Panceta'),horarioReparto:()=>({tarde,espera:60000}),filtroEntregaActual:()=>'todos',
    pedidoCardHtml:p=>'<div class="order-card" data-pid="'+p.id+'"><div class="oc-main">'+p.cliente+'</div><div class="oc-sub">Dirección</div><div class="oc-items">'+items.map(CalendarioPedidos.linea).join('')+'</div></div>'});
  data.push({id:14,cliente:'Panadería del Centro',items,fecha:day});
  by('#cal-guardado').innerHTML='<div class="sync-ok">Todo guardado</div>';by('#frescura').className='frescura ver';by('#frescura').textContent='Actualizado recién';
  data.push({id:15,cliente:'La Estación',items:items.slice(1,2),fecha:'2026-12-16',turno:'manana'}, {id:16,cliente:'Rotisería del Parque',items:items.slice(-2),fecha:'2026-12-14',retiro:true});
  window.filtroEntregaActual=CalendarioPedidos.filtroActual;
  const paint=window.renderListaPedidos=window.renderPedidos=()=>{const elegidos=CalendarioPedidos.filtrar(data);by('#pedidosList').innerHTML=CalendarioPedidos.html(elegidos)+'<div class="prog-notice">Despachados</div><div class="archived-notice">Cancelados</div>';CalendarioPedidos.pintado(elegidos)};paint();
  test(!by('#planPedidos').offsetWidth&&!by('#entregaSwitch')?.offsetWidth&&!by('.cal-sinfecha .rv-sumar'),'sin filtros ni ruta');
  test(by('.cal-cab h2').innerText==='DICIEMBRE 2026','mes');
  const azul=()=>getComputedStyle(by('.es-hoy>.cal-dia-cab')).backgroundColor;
  const fondo=t=>getComputedStyle(by('.es-hoy .cal-turno[data-turno="'+t+'"] h4')).backgroundColor;
  test(fondo('tarde')===azul()&&fondo('manana')!==azul(),'turno tarde');
  tarde=false;paint();test(fondo('manana')===azul()&&fondo('tarde')!==azul(),'turno mañana');tarde=true;paint();
  test([...by('[data-pid="14"]').querySelectorAll('.cal-productos .cal-qty')].map(x=>x.innerText).join('/')==='1 cj/12 kg/4 un/2 tr','unidades');
  test(!by('[data-vista]'),'sin selector anterior');
  const filtro=tipo=>click('[data-cal-filtro="'+tipo+'"]');
  const ids=()=>[...document.querySelectorAll('#pedidosList [data-pid]')].map(b=>Number(b.dataset.pid)).sort((a,b)=>a-b).join(',');
  await filtro('retiro');test(ids()==='3,16','retiros');
  await filtro('manana');test(ids()==='0,2,14,15','mañana y sin turno');
  await filtro('tarde');test(ids()==='1,2,14','tarde y sin turno');
  paint();test(ids()==='1,2,14','filtro tras refrescar');
  await filtro('tarde');test(ids()==='0,1,2,3,14,15,16','desactivar');
  await click('[data-paso="1"]');await click('#calHoy');
  const cards=[...document.querySelectorAll('.cal-bandeja .cal-pendiente')].map(b=>b.getBoundingClientRect()),box=by('.cal-bandeja').getBoundingClientRect();
  test(Math.abs(cards[0].left+cards.at(-1).right-box.left-box.right)<3,'centradas');
  if(innerWidth>=1100){
  const cab=by('.es-hoy .cal-dia-cab'),dia=cab.querySelector('span'),numero=cab.querySelector('strong');
  test(Math.abs(dia.getBoundingClientRect().left+numero.getBoundingClientRect().right-2*cab.getBoundingClientRect().left-cab.offsetWidth)<3,'día y número centrados');
  test(getComputedStyle(by('.es-hoy')).boxShadow==='none'&&getComputedStyle(by('.cal-turno:not(.cal-destino)')).borderLeftWidth==='0px','sin marcos');
  }
  const headers=()=>[...document.querySelectorAll('[data-pliegue]')];
  const doble=h=>h.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}));
  test(headers().length===4&&headers().every(h=>h.nextElementSibling.offsetHeight>0),'cuatro abiertos');
  for(const h of headers()){
   h.click();test(h.getAttribute('aria-expanded')==='true','clic simple');
   doble(h.querySelector('b'));test(!h.nextElementSibling.offsetHeight,'plegar desde contador');
   doble(h);test(h.nextElementSibling.offsetHeight>0,'abrir desde barra')
  }
  doble(headers()[0]);paint();test(headers().filter(h=>h.nextElementSibling.offsetHeight).length===3,'conservar al refrescar');doble(headers()[0]);
  test(by('.cal-pedido .cal-prod').getBoundingClientRect().width>50,'ancho de producto');
  if(innerWidth>=1100){
   state.today="2026-12-14";data.splice(0,data.length);
   for(let j=0;j<4;j++)for(let i=0;i<4;i++)data.push({turno:j===2&&i>=2?'tarde':'manana',retiro:j===3&&i>0,id:j*10+i,cliente:'Negocio '+(j+1)+' · '+(i+1),fechaEntrega:'2026-12-'+(14+j)});
   const pedidoOriginal=window.pedidoCardHtml;
   window.pedidoCardHtml=p=>pedidoOriginal(p).replace('<div class="oc-items">',(p.id%3===0?'<div class="ped-notas"><span class="pn-txt">Fetear sin cuero y entregar antes de las 10 por el portón lateral</span></div>':'')+'<div class="oc-items">').replace('Pan clásico',p.id%2?'Pan clásico':'Panceta ahumada con cuero presentación entera');
   paint();await delay(120);
   const iguales=()=>[...document.querySelectorAll('.cal-pedido>.order-card')].filter(c=>c.offsetHeight).every(c=>c.offsetHeight===160);
   test(iguales(),'todas de 160');
   test(!!by('[data-mas]')&&!!by('.cal-qty:not(.cal-fuera)'),'indicador de productos ocultos');
   const completas=()=>[...document.querySelectorAll('.cal-pedido .oc-items span:not(.cal-fuera)')].every(el=>!el.offsetHeight||el.getBoundingClientRect().bottom<=el.closest('.order-card').getBoundingClientRect().bottom-20);
   test(completas(),'sin cortar productos ni cortes');
   by('[data-pid="1"] .cal-prod').textContent='Hamburguesas congeladas individuales'.repeat(4);await delay(220);test(iguales()&&completas(),'tarjeta larga');
   doble(headers()[0]);await delay(100);test(iguales(),'plegado');doble(headers()[0]);await delay(100);test(iguales()&&completas(),'reapertura')
  }
  test(by('.pedidos-top').scrollWidth<=by('.pedidos-top').clientWidth+1,'barra sin recortes');
  test(true,'fin');return
 }
 if(screenQA==='pc-direcciones'){
  sb.rpc=async()=>({data:{habitual:{direccion:'Principal'},direcciones:[{id:'B',direccion:'Secundaria',alias:'Centro'}]}});
  state.clientes=[{n:'Ejemplo',d:'Principal'}];await DireccionesPedido.sugerir('n');
  await click('[data-dir-id="Secundaria"]');test(by('#n_direccion').value==='Secundaria'&&(await DireccionesPedido.preparar('n','Ejemplo','Secundaria',false)).id==='B','alternativo al pedido');
  await click('[data-dir-id="Principal"]');test((await DireccionesPedido.preparar('n','Ejemplo','Principal',false))===null,'habitual sin arrastrar pin');
  test(true,'fin');return
 }
 if(screenQA==='pc-pedidos'){
  const p={id:'C',estado:'Pendiente'};state.pedidos=[p];activeTab='pedidos';
  by('#prueba').innerHTML='<button id="planPedidos"></button><div id="pedidosList">'+RepartoVivo.botonPedido(p)+'</div>';
  await click('.rv-sumar');test(by('#planPedidos').textContent.includes('1')&&!calls.length,'seleccionar sin escribir');
  test(!RepartoVivo.botonPedido({...p,retiro:true}),'excluye retiros');
  activeTab='reparto';ViajesMarcial.montar(by('#tab-reparto'));await delay(500);
  RepartoVivo.planificar();await delay(450);
  test(by('.rt-pick')?.getAttribute('aria-pressed')==='true'&&by('.rt-paso'),'selección pasa al mapa');
  test(true,'fin');return
 }
 if(screenQA==='pc-asistente'||screenQA==='mobile-retiro'){
  const root=by('#marcial-asistente').shadowRoot,btn=root.querySelector('#abrir');
  test(!btn.offsetWidth,'asistente oculto en reparto');
  by('#tab-reparto').classList.remove('active');document.body.classList.remove('reparto-vivo');
  await delay(100);
  if(screenQA==='pc-asistente'){
   const r=btn.getBoundingClientRect();test(r.width>0,'asistente visible fuera de reparto');
   const pointer=(type,x,y)=>btn.dispatchEvent(new PointerEvent(type,{pointerId:1,pointerType:'mouse',isPrimary:true,button:0,clientX:x,clientY:y,bubbles:true,cancelable:true}));
   btn.setPointerCapture=()=>{};
   pointer('pointerdown',r.x+4,r.y+4);pointer('pointermove',300,250);pointer('pointerup',300,250);
   btn.dispatchEvent(new MouseEvent('click',{bubbles:true,detail:1}));
   await delay(80);
   const r2=btn.getBoundingClientRect();
   test(!root.querySelector('dialog').open&&Math.abs(r2.top-246)<3&&Math.abs(r2.left-296)<3,'arrastre sin apertura accidental');
   test(!!JSON.parse(localStorage.getItem('marcial.asistente.posicion.v1')),'posición guardada');
  }else{
   const rec={id:'SINTETICO',cliente:'Cliente de ejemplo',retiro:true,estado:'Pendiente',items:[{id:123,prod:'Producto de ejemplo',qty:1}]};
   state.pedidos=[rec];window.mapPedido_=x=>x;window.repCantidad=it=>it.qty+' unidad';
   window.RepartoRed={pedir:async q=>q};window.Preparacion={fotoConTexto:async f=>f};
   sb.from=table=>({select(){return this},eq(){return this},is(){return {data:[rec]}},in(){return {data:[]}}});
   sb.storage={from:bucket=>({upload:async(path,file)=>{calls.push(bucket==='preparacion'&&path.startsWith('pedido-SINTETICO/123-retiro-')&&file.size>0);return {}}})};
   sb.rpc=async(name,args)=>{calls.push(name==='retiro_evidencia_guardar'&&args.p_item===123&&!!args.p_ruta);return {data:{item_id:123,foto:args.p_ruta}}};
   document.body.insertAdjacentHTML('beforeend','<div class="blk-acc">'+RetiroExpress.boton(rec,true)+'</div>');
   await click('.rx-rapido');test(!!by('dialog [data-rx-add]'),'fotos del producto');
   const input=by('dialog [type=file]');input.click=()=>{};await click('[data-rx-add]');
   const file=await new Promise(y=>document.createElement('canvas').toBlob(y,'image/jpeg'));
   input.onchange({target:{files:[file]}});await delay(300);
   test(calls.length===2&&calls.every(Boolean)&&!!by('[data-rx-view]'),'foto sube al depósito simulado y queda asociada al ítem');
   test(by('[data-rx-status]').innerText==='Guardado','guardado confirmado');
   const r=by('dialog').getBoundingClientRect();test(Math.abs(r.left+r.width/2-innerWidth/2)<12&&Math.abs(r.top+r.height/2-innerHeight/2)<12,'ventana centrada');
  }
  test(true,'fin');return
 }
 ViajesMarcial.montar(by('#tab-reparto'));await delay(350);
 if(screenQA==='cel-extra'){
 test(!by(action('pago'))&&by('#vj-main').innerText.includes('Retirar cajas'),'parada operativa');await click(action('llegue'));await click(action('cumplirExtra'));test(by('#vj-main').innerText.includes(B.cliente),'siguiente entrega sin cobro');test(true,'fin');return
 }
 if(screenQA==='ipad-menu'){test(!!by(action('previos'))&&!!by(action('organizar')),'dos accesos');test(true,'fin');return}
 if(screenQA==='ipad-guardar'){
 await click(action('organizar'));await click(action('ver'));await click('[data-orden="A"]');await click('[data-orden="B"]');await click(action('crear'));
 test(calls.includes('B,A')&&!!by('.reunir'),'guardar desde organizar y continuar');test(true,'fin');return}
 if(screenQA==='ipad-salir'){test(!!by(action('salir')),'salida sin elegir cobro')}
 else if(screenQA.startsWith('otros')){
 await click('.rt-mas>summary');await delay(500);
 const panel=by('.rt-grupos'),ult=panel.querySelectorAll('article')[22];
 panel.getAnimations().forEach(a=>a.finish());test(Math.abs(panel.getBoundingClientRect().bottom-by('#vj-turnos').getBoundingClientRect().bottom)<4,'usa toda la altura '+dims(panel)+' | '+dims(by('#vj-turnos')));
 test(getComputedStyle(panel.querySelector('article')).backgroundColor===getComputedStyle(by('.rt-col article')).backgroundColor,'tarjetas iguales');
 panel.scrollTo({top:panel.scrollHeight,behavior:'instant'});test(ult.getBoundingClientRect().bottom<=panel.getBoundingClientRect().bottom+1,'última tarjeta completa');
 panel.scrollTo({top:0,behavior:'instant'});test(true,'fin');return
 }
 else if(screenQA==='pc-semana'){
 test(by('[data-libre="C"] em')?.textContent==='(2/3) en la semana','cuenta lunes e ignora otra semana, retiro y cancelado');
 await click('.rt-mas>summary');
 test(by('[data-libre="D"] em')?.textContent==='(3/3) en la semana','domingo incluido');test(true,'fin');return
 }
 else if(screenQA==='pc-armar'){
  const pins=()=>document.querySelectorAll('#vj-map .leaflet-marker-icon').length;
  const n=pins();test(!by('.rt-col [data-libre="D"]')&&!by('.rt-col [data-libre="C"]')&&!by('.rt-mas').open,'hoy separado');
  test(!by('.rt-fit,.rt-filtros')&&!by('#vj-cab').innerText.includes('Armar ruta'),'sin barra vieja');
  await click('.rt-mas>summary');test(by('.rt-grupos [data-libre]').dataset.libre==='C','sin fecha primero');await click('[data-libre="D"] .rt-pick');test(!!by('#vj-map .rm-pin-orden')?.getAnimations().length,'primer pin animado');await click('[data-libre="C"] .rt-pick');
  test(Array.from(document.querySelectorAll('#vj-map .rm-pin-orden')).some(el=>el.textContent==='2'&&el.getAnimations().length),'segundo pin animado');
  test(!!by('.rt-regreso')?.getAnimations().length,'regreso animado');
  test(document.querySelectorAll('path.rt-pendiente').length===2,'dos tramos');
  test(!!by('.rt-abiertos li'),'productos visibles');
  test(pins()===n+2,'pines solo al sumar');
  test(by('.vj-fechas').innerText.includes('19/12')&&by('.vj-fechas').innerText.includes('sin fecha'),'fechas a cambiar visibles');
  test(!!by('#vj-map path.leaflet-interactive')||!!by('#vj-map .leaflet-overlay-pane path'),'trayecto');
  Object.defineProperty(navigator,'onLine',{value:true});
  for(const [id,t] of [['D','tarde'],['C','manana']]){
 const el=by('[data-libre="'+id+'"]'),target=by('[data-carril="'+t+'"] .rt-enc');
 const send=(node,type,r)=>node.dispatchEvent(new PointerEvent(type,{pointerId:1,isPrimary:true,pointerType:'mouse',button:0,bubbles:true,clientX:r.x+16,clientY:r.y+12}));
 send(el,'pointerdown',el.getBoundingClientRect());send(window,'pointermove',target.getBoundingClientRect());send(window,'pointerup',target.getBoundingClientRect());await delay(250);
 test(calls.includes(id)&&!!by('[data-carril="'+t+'"] [data-libre="'+id+'"]'),'arrastre '+id+' a '+t+' '+(by('#vj-aviso')?.innerText||''));
  }
  test(!by('.rt-mas')&&pins()===n+2,'sin duplicar');
 }else if(screenQA==='pc-previo'){
 await click(action('previos'));await click('.vj-previos input');await click(action('lote'));await click(action('ficha'));
 await click(action('pesoPC'));by('#vj-kg').value='3,245';await click(action('aceptarKg'));
 test(!!by('.vj-pesos')?.innerText.includes('3,245'),'kilos sin foto en la ficha');test(!!by('.vj-remito-estado'),'remito visible');test(true,'fin');return
 }else if(screenQA==='ipad-editor'){
 await click(action('ver'));await click(action('organizarActual'));test(!!by('.rt-revisar[data-orden]'),'orden de ruta existente');
 const rows=()=>[...document.querySelectorAll('#vj-revision [data-orden]')];
 const src=rows()[0].firstElementChild;const xy=el=>{const b=el.getBoundingClientRect();return {clientX:b.left+b.width/2,clientY:b.top+b.height/2}};
 const send=(type,t)=>{let e=new Event(type,{bubbles:true,cancelable:true});Object.assign(e,{touches:[t],changedTouches:[t]});src.dispatchEvent(e)};
 const to=xy(rows()[1]);send('touchstart',xy(src));send('touchmove',to);send('touchend',to);
 test(rows()[0].dataset.orden==='B','arrastre inmediato desde número');
 await delay(360);rows()[0].click();rows()[1].click();test(rows()[0].dataset.orden==='A','orden con dos toques');
 window.UbicacionCliente={elegir:async()=>({nombre:'Buscar cajas',direccion:'Avenida',latitud:-31.65,longitud:-60.7})};
 await click(action('agregarExtra'));test(rows().length===3&&rows()[2].innerText.includes('Buscar cajas'),'parada sin cliente');
 await click('#vj-revision '+action('quitar'));test(rows().length===2,'quitar parada');
 await click(action('volverIPad'));test(!!by('.reunir'),'retoma preparación')
 }else if(screenQA==='ipad-libre'){
 await click(action('previos'));await click('.vj-anticipar summary');test(document.querySelectorAll('.vj-previos input').length===1,'sin retiro');test(!!by('.vj-anticipar li'),'detalle antes de elegir');await click('.vj-previos input');await click(action('lote'));test(!!by('.reunir'),'preparación sin ruta');
 }else if(screenQA==='ipad-plan'){
 await click(action('organizar'));await click('.rt-pick');test(!!by(action('crear')),'orden en tablet');
 }else if(screenQA==='ipad-pasos'){
  await click(action('pasos'));await click(action('verPaso')+'[data-k="carga"]');
  test(!by('dialog [data-k=calle]')&&!by('dialog [data-k=rendicion]'),'pasos de tablet');test(by('dialog .cargado').dataset.ped==='B','orden inverso en iPad');
  test(by('dialog [aria-pressed="true"]').dataset.k==='carga','pestaña actual');
  await click('dialog summary');test(calls.length===0,'consulta sin escritura');await click('dialog '+action('cerrar'));await click(action('posponer'));test(by('.reunir .destino').innerText===B.cliente,'continuar con otro cliente');
 }else if(ipad){
  const tarjeta=by('.reunir');test(tarjeta&&by('.reunir .destino').innerText===A.cliente,'cliente en el resumen');
  test(document.querySelectorAll('.reunir .actual').length===2&&document.querySelectorAll('.reunir .renglon').length===4,'4 productos, 2 de frío');
  if(screenQA==='ipad-peso'||screenQA==='ipad-cambio'){await click('.reunir .renglon span');test(!!by('input[data-f="pesada"]'),'tocar producto abre cámara de pesaje')}
  else test(dims(by('.reunir .go'))[3]>=44,'acción grande');
  if(screenQA==='ipad-cambio'){
   const cam=()=>by('input[data-f="pesada"]');
   test(cam().dataset.k==='A'&&cam().dataset.i==='A0','producto antes del cambio');
   const snapshot=JSON.parse(JSON.stringify(w));snapshot.paradas=[{...B,pos:1},{...C,pos:2},{...A,pos:3}];snapshot.version++;
   sb.rpc=async(name,{x})=>({data:x.a==='detalle'?snapshot:{}});
   ViajesMarcial.invalidar();await delay(1450);
   test(cam()?.dataset.k==='A'&&cam()?.dataset.i==='A0','misma tarea después de reordenar y agregar un pedido');
   await click(action('pasos'));await click(action('verPaso')+'[data-k="carga"]');
   test([...document.querySelectorAll('dialog .cargado')].map(el=>el.dataset.ped).join('')==='ACB','carga refleja el orden nuevo');
   await click('dialog '+action('cerrar'));test(cam()?.dataset.i==='A0','volver al mismo producto');
  }
 }else if(screenQA==='pc-pin'){
  await click('.rt-pick');test(!!by('.vj-sin-pin')&&!!by(action('crear')),'avisa sin bloquear');await click(action('ponerPin'));
  test(calls.length===1&&calls[0]==='cliente_destino_ubicar','destino alternativo');
  test(!by(action('ponerPin'))&&C.geo[0]===-31.60,'pin en la tarjeta');
  const retiro={retiro:true,id:'QA',cliente:'QA',estado:'Pendiente'};
  test(RetiroExpress.boton(retiro,true).includes('rx-rapido'),'cámara retiro');
  test(!RetiroExpress.boton({...retiro,estado:'Despachado'},true),'sin editar despachado');
  PuestosMarcial.accion=k=>k!=='pedido.foto_retiro';
  test(!RetiroExpress.boton(retiro,true),'cámara por permiso');
 }else if(screenQA==='pc-salida'){
  await click(action('ver'));
  for(const k of ['preparacion','recorrido','rendicion','calle']){
   await click(action('etapaPC')+'[data-k="'+k+'"]');
   test(by('.vj-pc-nav [aria-pressed=true]').dataset.k===k&&by('.vj-pc-nav [aria-current]').dataset.k==='calle'&&!calls.length,'acceso '+k)
  }
  A.resultado='Entregado';await click(action('etapaPC')+'[data-k="recorrido"]');
  test(!!by('.rt-entregado')&&!!by('.rt-pendiente')&&by('.rm-pin-entregado')?.textContent==='✓','entregado separado');
  A.resultado=null;await click(action('etapaPC')+'[data-k="calle"]');
  await click(action('errorSalida'));
  test(!calls.length,'salida pide confirmar');
  await click(action('confirmarRegresoCarga'));test(!by(action('errorSalida'))&&calls[0]==='deshacerSalida','deshacer salida');
 }else if(screenQA==='pc-elegir'){
  await click('.rt-pick');await click(action('elegirRuta'));const dlg=by('#vj-panel');
  test(dlg.innerText.includes('09:35')&&dlg.innerText.includes('09:48'),'rutas homónimas');
  const rect=dlg.getBoundingClientRect();
  test(Math.abs(rect.top+rect.height/2-innerHeight/2)<18&&Math.abs(rect.left+rect.width/2-innerWidth/2)<18,'selector centrado '+dims(dlg));
 }else if(screenQA!=='pc-bandeja'){
  await click(action('ver'));await click(action('ficha'));
  if(screenQA==='pc-ficha'){
   test(!!by('.vj-remito-estado')&&!!by(action('guardarDoc')),'estado separado');
   await click(action('pesoPC'));test(!!by('#vj-kg'),'peso manual');await click('#vj-panel '+action('cerrar'));
  }
  test(!!by('[data-k="recorrido"]'),'acceso desde ficha');
  if(screenQA==='pc-corregir'){
   await click(action('elegirCobro')+'[data-i="Cobrar"]');
   const mapa=by('#vj-map');
   await click(action('consultaControl'));await click('dialog '+action('consultaControl')+'[data-i="carga"]');
   test(by('dialog .cargado').dataset.ped==='B','carga inversa');
   await click('dialog '+action('cerrar'));test(by('#vj-map')===mapa,'mapa estable');
   test(by('#vj-instruccion').value==='Cobrar','conserva elección de cobro');
   await click(action('revisarPaso'));await click(action('elegirPaso')+'[data-i="armado"]');
   await click(action('productoPaso'));
   test(!calls.length&&by(action('confirmarPaso')),'corrección requiere confirmación');
   await click(action('confirmarPaso'));test(calls[0]==='corregirPaso'&&!A.tareas[0].hecho,'reabrir producto');
  }
  if(screenQA==='pc-ruta'){
   await click(action('pendientes'));await click(action('incorporarEn'));await delay(200);
   const fila=by('.rt-revisar.nueva'), r=fila.getBoundingClientRect(), fin=fila.previousElementSibling.getBoundingClientRect();
   const drag=(type,y)=>fila.dispatchEvent(new PointerEvent(type,{pointerId:2,pointerType:'mouse',isPrimary:true,button:0,clientX:r.left+30,clientY:y,bubbles:true,cancelable:true}));
   drag('pointerdown',r.top+r.height/2);drag('pointermove',fin.top+fin.height/2);drag('pointerup',fin.top+fin.height/2);await delay(150);
   test(by('#vj-revision').children[1].classList.contains('nueva'),'alta movida al segundo lugar');
   test(document.querySelectorAll('.leaflet-marker-icon').length>=3,'pines de Leaflet');
  }
 }else test(!by('.rt-ruta')&&!by('.rt-card .sumar-ruta'),'sin franja ni botones repetidos');
 await delay(350);
 if(screenQA==='pc-ruta')test(by('#vj-revision [data-orden]')&&!by(action('arriba'))&&!by(action('abajo')),'paradas arrastrables sin flechas');
 if(screenQA==='pc-ruta'){
   let btn=by(action('crear'));btn.click();btn.click();await delay(300);
   test(calls.length===1&&calls[0]==='incorporar'&&!by(action('pendientes')),'doble clic incorpora una sola vez');
 }
 const alvo=by(screenQA==='ipad-plan'?'.rt-board':screenQA==='pc-ruta'?'.vj-seguimiento':ipad?'.guia':screenQA==='pc-ficha'?'.revision':['pc-corregir','pc-salida'].includes(screenQA)?'.vj-seguimiento':'.rt-board');
 test(alvo&&alvo.clientWidth>0,'región visible '+(alvo?dims(alvo):'-'));
 test(document.documentElement.scrollWidth<=innerWidth,'sin desborde horizontal');
 const bad=Array.from(document.querySelectorAll('#vj button,.destino,.rt-revisar,.accion,.renglon')).filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3);
 test(!bad.length,'sin recortes '+bad.map(x=>x.className).join(' '));
 test(!by('#vj-aviso')?.innerText?.trim(),'sin alertas');
 test(true,'fin');
}
runQA().catch(e=>test(false,String(e)));
</script></body></html>"""
Path('Mini.java').write_text("""
import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.File;
public class Mini{
 public static void main(String[] args)throws Exception{
  BufferedImage source=ImageIO.read(new File(args[0]));
  double factor=Math.min(760.0/source.getWidth(),700.0/source.getHeight());
  int w=(int)(factor*source.getWidth()),h=(int)(factor*source.getHeight());
  BufferedImage mini=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);
  Graphics2D graph=mini.createGraphics();
  graph.drawImage(source.getScaledInstance(w,h,Image.SCALE_AREA_AVERAGING),0,0,null);
  graph.dispose();
  ImageIO.write(mini,"jpg",System.out);
 }
}
""")
subprocess.run(['javac','Mini.java'],check=True)
failed=[]
for scene,width,height in [('cel-extra',390,844),('ipad-menu',768,1024),('ipad-guardar',1024,768),('pc-previo',1366,768),('ipad-editor',1024,768),('ipad-libre',768,1024),('ipad-plan',1024,768),('resumen-pc',1440,900),('resumen-cel',390,844),('pc-fechas',1440,900),('mapa-vivo',1440,900),('pc-quitar',1440,900),('pc-semana',1440,900),('circuito-pedidos',1366,768),('circuito-reparto',1366,768),('ipad-circuito',768,1024),('turnos-portatil',1280,720),('turnos-ancho',1920,1080),('turnos-pc',1440,900),('turnos-movil',390,844),('otros-pc',1920,1080),('otros-chico',1280,720),('ipad-resumen',768,1024),('ipad-peso',1024,768),('pc-bandeja',1920,1080),('pc-ficha',1366,768),('pc-ruta',1440,900),('pc-elegir',1366,768),('pc-pin',1366,768),('pc-corregir',1366,768),('ipad-pasos',768,1024),('pc-salida',1366,768),('ipad-cambio',1024,768),('mobile-retiro',390,844),('pc-asistente',1366,768),('pc-armar',1440,900),('ipad-salir',768,1024),('pc-direcciones',1366,768),('pc-pedidos',1366,768)]:
 page=root/'prueba_local.html'
 page.write_text(markup.replace('SCREEN_QA',scene))
 with tempfile.TemporaryDirectory() as profile:
  result=subprocess.run(['google-chrome','--headless','--disable-gpu','--disable-background-networking','--no-first-run','--disable-dev-shm-usage','--user-data-dir='+profile,'--virtual-time-budget=4500','--window-size='+str(width)+','+str(height),'--screenshot='+str(out/(scene+'.png')),'--dump-dom','http://127.0.0.1:'+str(server.server_port)+'/'+page.name],capture_output=True,text=True,timeout=50)
 m=re.search(r'<div [^>]*id="res"[^>]*>(.*?)</div>',result.stdout,re.S)
 checks=json.loads(html.unescape(m.group(1))) if m and m.group(1) else []
 print('VISUAL',scene,json.dumps(checks),flush=True)
 if scene in ('ipad-menu','cel-extra','ipad-editor','pc-previo','ipad-plan','ipad-libre','mapa-vivo','pc-quitar','pc-semana','circuito-pedidos','circuito-reparto','ipad-circuito','turnos-portatil','turnos-ancho','turnos-pc','turnos-movil','otros-pc','otros-chico','pc-bandeja','pc-ficha','pc-corregir','pc-ruta','pc-armar') and (out/(scene+'.png')).exists():
  import base64,shutil
  if shutil.which('java'):
   pic=subprocess.check_output(['java','-Djava.awt.headless=true','Mini',str(out/(scene+'.png'))])
   encoded=base64.b64encode(pic).decode()
   for i in range(0,len(encoded),2048):print('QA_IMG',scene,encoded[i:i+2048])
 if not checks: print(result.stderr[-340:])
 if not checks or not all(x[0] for x in checks) or checks[-1][1]!='fin': failed.append(scene)
if failed: raise SystemExit('Revisar '+str(failed))







# Comprobar los recursos públicos de Pages por separado. Sin sesiones ni consultas a pedidos.
import urllib.request,time,concurrent.futures
def comprobar(path):
  actual=(root/path).read_bytes()
  url='https://oscarbiach.github.io/marcial-pedidos/'+(path if path!='index.html' else '')
  if path not in ('sw.js','index.html'):url+='?v=tablet2212'
  for attempt in range(5):
    try:
      req=urllib.request.Request(url,headers={'Cache-Control':'no-cache','User-Agent':'Marcial-Pedidos-Release-Check'})
      with urllib.request.urlopen(req,timeout=12) as response:
        if response.status==200 and response.read()==actual:
          print('PAGES_OK',path,flush=True)
          return True
    except Exception as e:
      print('PAGES_RETRY',path,type(e).__name__,flush=True)
    if attempt<4:time.sleep(6)
  print('PAGES_DISTINTO',path,flush=True)
  return False
if 'tablet2212' in (root/'sw.js').read_text():
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    if not all(list(pool.map(comprobar,["viajes.js","viajes.css","sw.js","index.html","reparto-mapa.js"]))):
      raise SystemExit('Revisar versión de Pages')
