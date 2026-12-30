(() => {
  'use strict';
  const selector = [
    'input[inputmode=decimal]', 'input[inputmode=numeric]', 'input[type=number]',
    'input[data-numero]', 'input#vj-monto', 'input#vj-efectivo',
    'input#vj-faltan', 'input#vj-subcant', 'input#vj-cubre', 'input#vj-cuenta'
  ].join(',');
  const id = 'vj-numpad';
  const labels = {
    'vj-monto': 'Efectivo recibido', 'vj-efectivo': 'Efectivo contado',
    'vj-faltan': 'Cantidad faltante', 'vj-subcant': 'Cantidad del sustituto',
    'vj-cubre': 'Cantidad a reemplazar', 'vj-cuenta': 'Cantidad',
    'rc-peso-real': 'Peso real en kg'
  };
  const modules = new Map();
  let pad, field, options, draft, replace, byKey;
  const attrs = new WeakMap();

  function bind(input) {
    if (!input.matches(selector) || attrs.has(input) || input.readOnly) return;
    attrs.set(input, {
      mode: input.getAttribute('inputmode'), popup: input.getAttribute('aria-haspopup'),
      label: input.getAttribute('aria-label')
    });
    input.readOnly = true;
    input.inputMode = 'none';
    input.setAttribute('aria-haspopup', 'dialog');
    input.setAttribute('data-vj-pad', '');
    if (!input.labels?.length && !input.hasAttribute('aria-label')) {
      input.setAttribute('aria-label', labels[input.id] || input.placeholder || 'Cantidad');
    }
  }

  function scan(node) {
    if (node.nodeType !== 1) return;
    if (node.tagName === 'INPUT') bind(node);
    else node.querySelectorAll(selector).forEach(bind);
  }

  function unbind(input) {
    const saved = attrs.get(input);
    if (!saved) return;
    input.removeAttribute('data-vj-pad');
    input.readOnly = false;
    for (const [key, value] of [['inputmode', saved.mode], ['aria-haspopup', saved.popup], ['aria-label', saved.label]]) {
      if (value === null) input.removeAttribute(key);
      else input.setAttribute(key, value);
    }
    attrs.delete(input);
  }

  function format(value) {
    const [whole, fraction] = value.split(',');
    const amount = (whole || '0').replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return amount + (fraction === undefined ? '' : ',' + fraction);
  }

  function edit(value, key, selected, precision, limit) {
    if (key === 'clear') return '';
    if (key === 'erase') return value.slice(0,-1);
    const base = selected ? '' : value;
    if (key === ',') return !precision || base.includes(',') ? value : (base || '0') + ',';
    if (!/^[0-9]$/.test(key)) return value;
    const [whole, fraction] = base.split(',');
    if (fraction === undefined ? whole.length >= limit : fraction.length >= precision) return value;
    return (base === '0' ? '' : base) + key;
  }

  function paint() {
    const display = pad.querySelector('output');
    const text = options.optional && !draft ? 'Sin pesar' : (options.money ? '$ ' : '') + format(draft);
    display.textContent = text;
    display.classList.toggle('np-selected', Boolean(replace && draft));
    display.classList.toggle('np-zero', !draft);
    display.classList.toggle('np-small', text.length > 12);
    pad.querySelector('[data-np=","]').disabled = !options.precision || (!replace && draft.includes(','));
    pad.querySelector('[data-np="accept"]').disabled = !draft && !options.optional;
  }

  function dismiss(apply = false) {
    const current = field;
    if (!current) return;
    const next = draft.replace(/,$/, '').replace(',', '.');
    field = null;
    if (pad.open) pad.close();
    if (!current.isConnected || !options.root.contains(current) || current.disabled) return;
    if (!byKey && document.activeElement === current) current.blur();
    if (!apply || (!next && !options.optional) || current.value.replace(',', '.') === next) return;
    current.value = current.type === 'number' ? next : next.replace('.', ',');
    current.dispatchEvent(new Event('input', { bubbles: true }));
    current.dispatchEvent(new Event('change', { bubbles: true }));
  }

  function press(key) {
    if (!field) return;
    if (key === 'cancel') return dismiss();
    if (key === 'accept') return (draft || options.optional) && dismiss(true);
    draft = edit(draft, key, replace, options.precision, options.limit);
    replace = false;
    paint();
  }

  function createPad() {
    const node = document.createElement('dialog');
    node.id = id;
    node.setAttribute('aria-labelledby', 'vj-pad-title');
    const icon = path => '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"></path></svg>';
    const key = (code, label, body) => '<button type="button" data-np="'+code+'" aria-label="'+label+'">'+body+'</button>';
    node.innerHTML =
      '<div class="np-top"><h2 id="vj-pad-title"></h2>'+
      key('cancel','Cerrar teclado',icon('M6 6l12 12M18 6 6 18'))+'</div>'+
      '<output aria-live="polite" aria-atomic="true" tabindex="-1" autofocus></output>'+
      '<div class="np-digits">'+
        ['1','2','3','4','5','6','7','8','9',',','0'].map(n => key(n,n===','?'Coma':n,n)).join('')+
        key('erase','Borrar una cifra',icon('M9 5h12v14H9l-7-7 7-7Zm4 5 4 4m0-4-4 4'))+
      '</div><div class="np-actions">'+key('clear','Limpiar','Limpiar')+
      key('accept','Aceptar',icon('m5 12 4 4 10-10')+'Aceptar')+'</div>';
    node.addEventListener('cancel', e => {e.preventDefault(); dismiss()});
    node.addEventListener('click', e => {
      const button = e.target.closest('[data-np]');
      if (button && !button.disabled) press(button.dataset.np);
    });
    node.addEventListener('keydown', keydown, true);
    return node;
  }

  function open(input, keyboard) {
    const root = input.closest('#vj,#rc-raiz,#ap-raiz');
    if (field || input.disabled || input.hidden || !root || root.hidden || root.hasAttribute('aria-busy')) return;
    // Armado y Control dejan inactivo el contenedor principal mientras están abiertos.
    if (!pad) pad = createPad();
    const host = root.id === 'vj' ? root : document.body;
    if (pad.parentElement !== host) host.append(pad);
    pad.dataset.owner = root.id;
    const money = ['vj-monto','vj-efectivo'].includes(input.id) || input.dataset.numero === 'dinero';
    const optional = ['peso','sustituto_peso'].includes(input.dataset.ap);
    field = input;
    byKey = keyboard;
    options = { root, money, optional, precision: attrs.get(input).mode === 'numeric' ? 0 : money ? 2 : 3, limit: 12 };
    draft = input.value.trim();
    // El control muestra inicialmente un peso localizado con separadores de miles.
    if (input.id === 'rc-peso-real') draft = draft.replace(/\./g, '');
    else draft = draft.replace('.', ',');
    if (!/^\d*(,\d*)?$/.test(draft)) draft = '';
    replace = true;
    pad.querySelector('h2').textContent = labels[input.id] || input.getAttribute('aria-label') ||
      input.labels?.[0]?.textContent.trim() || input.placeholder || 'Cantidad';
    paint();
    pad.showModal();
  }

  function target(e) {
    const input = e.target;
    if (input.tagName !== 'INPUT') return;
    bind(input);
    if (attrs.has(input)) return input;
  }
  function click(e) {
    const input = target(e);
    if (!input) return;
    e.preventDefault();
    e.stopPropagation();
    open(input, e.detail === 0);
  }
  function keydown(e) {
    if (field && e.currentTarget !== pad) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const key = e.key === '.' ? ',' : e.key;
    const dataKey = /^[0-9,]$/.test(key);
    if (!field) {
      const input = target(e);
      if (!input || (!dataKey && !['Enter',' ','Backspace','Delete'].includes(key))) return;
      e.preventDefault();
      e.stopPropagation();
      open(input, true);
      if (!field || key === 'Enter' || key === ' ') return;
    }
    if (key === 'Enter' && e.target.closest('[data-np]')) return;
    const mapped = { Enter:'accept', Escape:'cancel', Backspace:'erase', Delete:'clear' }[key];
    if (!mapped && !dataKey) return;
    e.preventDefault();
    e.stopPropagation();
    if (!e.repeat || key === 'Backspace') press(mapped || key);
  }

  function cerrar() {
    dismiss();
    pad?.remove();
    for (const [root, watcher] of modules) {
      watcher.disconnect();
      root.removeEventListener('click', click, true);
      root.removeEventListener('keydown', keydown, true);
      root.querySelectorAll('input[data-vj-pad]').forEach(unbind);
    }
    modules.clear();
    pad = options = null;
  }

  function montar(root) {
    if (!root?.matches('#vj,#ap-raiz,#rc-raiz')) return;
    scan(root);
    if (modules.has(root)) return;
    const watcher = new MutationObserver(records => {
      if (field && options.root === root && (!root.contains(field) || root.hidden || field.hidden ||
        field.disabled || field.closest('dialog:not([open])') || !pad.isConnected)) dismiss();
      for (const record of records) {
        if (record.type === 'childList') record.addedNodes.forEach(scan);
        else if (record.target.tagName === 'INPUT') bind(record.target);
      }
    });
    modules.set(root, watcher);
    watcher.observe(root, {childList:true, subtree:true, attributes:true,
      attributeFilter:['type','inputmode','data-numero','disabled','hidden','open']});
    root.addEventListener('click', click, true);
    root.addEventListener('keydown', keydown, true);
  }
  window.TecladoReparto = Object.freeze({ montar, cerrar });
})();

(() => {
  'use strict';

  const icon = path => '<svg aria-hidden="true" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+path+'"/></svg>';
  const flag = icon('M4 22V4c6-6 10 5 16-1v12c-6 6-10-5-16 1');
  function html(h = {}) {
    const stops = (Array.isArray(h.paradas) ? h.paradas : []).map(p=>({result:p.resultado}));
    const full = stops.filter(s => s.result === 'Entregado').length;
    const partial = stops.filter(s => s.result === 'Parcial').length;
    const failed = stops.filter(s => s.result === 'No entregado').length;
    const ratio = stops.length ? full/stops.length : 0;
    const title = h.estado === 'Rendido' ? 'Rendición cerrada' : 'Reparto finalizado';
    const issues = [partial ? partial+(partial === 1 ? ' parcial' : ' parciales') : '',failed ? failed+' sin entregar' : ''].filter(Boolean).join(' · ');
    return '<div class="rr-stats" role="region" aria-label="Resumen del reparto">'+
      '<div class="rr-banner" style="grid-column:1/-1"><div class="rr-summary">'+
      '<div class="rr-title" role="heading" aria-level="2">'+flag+title+'</div>'+
      (issues ? '<div class="rr-issues">'+issues+'</div>' : '')+
      '</div><div class="rr-ring" role="img" aria-label="'+full+' de '+stops.length+' entregas completas">'+
      '<svg viewBox="0 0 112 112" fill="none" stroke-width="8" aria-hidden="true">'+
      '<circle cx="56" cy="56" r="50" stroke="#ffffff2e"/>'+
      '<circle class="rr-progress" cx="56" cy="56" r="50" stroke="#63f1c2" pathLength="100" stroke-dasharray="100 100" stroke-dashoffset="'+(100-100*ratio).toFixed(4)+'"/></svg>'+
      '<b>'+full+'/'+stops.length+'</b><span>Completas</span></div></div></div>';
  }

  window.ResumenReparto = Object.freeze({ html });
})();

(()=>{'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>'$'+Number(n).toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(Number(n))?0:2,maximumFractionDigits:2});
let d,lista,h,ids=[],fecha='',nombre='',prueba=false,busy=false,user,modo='lista',epoch=0;
const ok=k=>window.PuestosMarcial?.permite(k)===true;
const B=(a,t,k='',i='',s='')=>'<button type="button" class="'+s+'" data-a2="'+a+'" data-k="'+esc(k)+'" data-i="'+esc(i)+'">'+esc(t)+'</button>';
const card=(title,body)=>'<section><h3>'+title+'</h3>'+body+'</section>';
const small=x=>'<small>'+esc(x)+'</small>';
const line=t=>'<div class="vj-line">'+t+'</div>';
const ref=id=>d.querySelector('#vj-'+id);
const turno=p=>p.turno==='manana'?'Mañana':p.turno==='tarde'?'Tarde':'Sin turno';
const title=p=>esc(p.cliente)+small([p.direccion,turno(p)].filter(Boolean).join(' · '));
const unidad=(u,n)=>{
 const formas={unidad:'unidades',caja:'cajas',paquete:'paquetes',pomo:'pomos',barra:'barras',pieza:'piezas',lata:'latas',tira:'tiras',bolsa:'bolsas',pote:'potes',botella:'botellas'};
 const base=Object.keys(formas).find(k=>k===u||formas[k]===u);
 return base?(Number(n)===1?base:formas[base]):u
};
const medida=(n,u)=>String(n).replace('.',',')+' '+unidad(u,n);
const desc=t=>'<b>'+esc(medida(t.cantidad,t.medida))+'</b> · '+esc(t.producto)+' '+esc(t.detalle||'')+(t.sustituto_de?small('En lugar de '+t.sustituto_de):'')+(t.peso&&t.medida!=='kg'?small(t.peso+' kg'):'');
const num=id=>{const s=ref(id).value.trim().replace(',','.');if(!/^\d+(\.\d{1,3})?$/.test(s))throw Error('Ingresá una cantidad válida.');return Number(s)};
const especiales=['liberarRuta','sacarPedido','fechaLibre','sumarDemo'];
const demoLibre=p=>p.prueba&&p.pedido.endsWith('/circuito-211226');
// Las muestras no deben bloquear los pedidos reales ni consultarse en cada pulso.
// Las lecturas se cortan. Una escritura no se cancela: se deja de esperar y queda
// como incierta, para confirmarla después con el mismo identificador.
const LIMITE_GUARDADO=15000;
async function consultarAcotado(nombre,args){
 const a=args?.x?.a;
 const lectura=(nombre==='marcial_viajes'&&['lista','detalle','estados'].includes(a))||
  (nombre==='reparto_gestion_paradas'&&a==='clientesDemo');
 const peticion=sb.rpc(nombre,args);
 if(!lectura){
  let espera;
  try{return await Promise.race([peticion,new Promise(resolve=>{
   espera=setTimeout(()=>resolve({status:0,error:{code:'GUARDADO_AGOTADO',message:'Timeout de guardado'}}),LIMITE_GUARDADO)
  })])}
  finally{clearTimeout(espera)}
 }
 const ctrl=new AbortController();
 let reloj;
 try{
  const limite=new Promise(resolve=>{
   reloj=setTimeout(()=>{
    resolve({status:0,error:{code:'LECTURA_AGOTADA',message:'Timeout de lectura'}});
    ctrl.abort();
   },10000);
  });
  return await Promise.race([peticion.abortSignal?.(ctrl.signal)??peticion,limite]);
 }finally{clearTimeout(reloj)}
}
let cacheDemo;
function demos(){
 const who=state.who;
 if(cacheDemo?.who===who && Date.now()<cacheDemo.hasta)return cacheDemo.promesa;
 const entrada=cacheDemo={who,hasta:Infinity,datos:cacheDemo?.who===who?cacheDemo.datos:undefined};
 entrada.promesa=Promise.resolve(consultarAcotado('reparto_gestion_paradas',{x:{a:'clientesDemo'}}))
  .catch(error=>({error})).then(res=>{
   entrada.hasta=Date.now()+(res.error?10000:30000);
   if(!res.error&&Array.isArray(res.data)){
    const visibles=filas=>(filas||[]).filter(p=>!p.viaje&&demoLibre(p));
    const cambio=JSON.stringify(visibles(entrada.datos))!==JSON.stringify(visibles(res.data));
    entrada.datos=res.data;
    if(cambio&&entrada===cacheDemo&&who===state.who&&modo==='lista')invalidar()
   }else if(res.error&&entrada.datos){
    delete entrada.datos;
    if(entrada===cacheDemo&&who===state.who&&modo==='lista')invalidar()
   }
   return res;
  });
 return entrada.promesa;
}
// El estado pertenece a un solo tablero. No se almacena ni se transmite a otros equipos.
const emergencia=()=>!!d?.consultar?.reducido && activeTab==='reparto';
function monitorDeReparto(aviso){
 const lentas=new Set();
 let anterior=-Infinity,ultimaIncidencia=-Infinity,primeraRapida=null,demoras=0;
 let causa='',control=null,hasta=0,red='',version=0;
 const mensajes={
  base:'La base de datos agotó el tiempo de espera.',
  servidor:'El servidor está respondiendo con errores.',
  local:'Conexión del equipo inestable. Revisá el Wi-Fi o los datos.',
  sinRed:'Equipo sin conexión. Revisá el Wi-Fi o los datos.',
  probable:'La conexión responde. Posible demora del servicio de Reparto.',
  pendiente:'Comprobando la conexión del equipo.',
  recuperando:'Verificando la recuperación.',
  incierto:'Demora de conexión. No se pudo aislar el origen.'
 };
 function mostrar(){
  const visible=consultar.reducido||lentas.size>0;
  const texto=visible?(consultar.reducido?'Modo de emergencia. ':'Reparto con demoras. ')+
    mensajes[causa||'pendiente']+' Verificá antes de repetir un cambio.':'';
  if(aviso.textContent!==texto)aviso.textContent=texto;
  aviso.hidden=!visible;
 }
 // HEAD a un archivo estático de la app, fuera de Supabase y del caché del service worker.
 // Una red lenta es un indicio local, no una medición de la señal del Wi-Fi.
 async function comprobarRed(){
  if(!navigator.onLine)return 'sinRed';
  if(control)return control;
  if(Date.now()<hasta)return red;
  const inicio=Date.now(),ctrl=new AbortController();
  const limite=setTimeout(()=>ctrl.abort(),2400);
  control=(async()=>{
   try{
    const r=await fetch('manifest.webmanifest?red='+inicio,{method:'HEAD',cache:'no-store',signal:ctrl.signal});
    return !r.ok?'incierto':Date.now()-inicio>1500?'local':'probable';
   }catch{return !navigator.onLine?'sinRed':ctrl.signal.aborted?'local':'incierto'}
  })();
  try{red=await control;hasta=Date.now()+15000;return red}
  finally{clearTimeout(limite);control=null}
 }
 function incidencia(origen,grave){
  const ahora=Date.now(),id=++version;
  primeraRapida=null;
  if(grave||ahora-anterior<60000)consultar.reducido=true;
  anterior=ultimaIncidencia=ahora;
  causa=origen||'pendiente';
  mostrar();
  if(causa==='pendiente')comprobarRed().then(tipo=>{
   if(id===version&&aviso.isConnected){causa=tipo;mostrar()}
  });
 }
 function recuperar(inicio){
  if(lentas.size||inicio<ultimaIncidencia)return;
  if(consultar.reducido){
   if(primeraRapida===null){version++;causa='recuperando';primeraRapida=Date.now();return}
   if(inicio<=primeraRapida)return; // Dos respuestas paralelas no prueban recuperación.
  }
  version++;consultar.reducido=false;causa='';anterior=-Infinity;primeraRapida=null;
 }
 async function consultar(nombre,args){
  const inicio=Date.now();
  let critica;
  const alarma=setTimeout(()=>{
   if(!aviso.isConnected||document.hidden)return;
   lentas.add(alarma);
   incidencia(navigator.onLine?'':'sinRed',!navigator.onLine);
   critica=setTimeout(()=>{
    if(aviso.isConnected&&!document.hidden){consultar.reducido=true;mostrar()}
   },3000);
  },5000);
  let respuesta;
  try{
   respuesta=await consultarAcotado(nombre,args);
   return respuesta;
  }finally{
   clearTimeout(alarma);clearTimeout(critica);
   const lenta=lentas.delete(alarma);
   const error=respuesta?.error;
   const base=error?.code==='PGRST003'||/statement timeout|connection pool timeout/i.test(error?.message||'');
   const redFallida=!respuesta||respuesta.status===0||/networkerror|failed to fetch|load failed|timed? ?out/i.test(error?.message||'');
   if(base)incidencia('base',true);
   else if(respuesta?.status>=500)incidencia('servidor',lenta||respuesta.status===503);
   else if(redFallida&&!lenta)incidencia(navigator.onLine?'':'sinRed',!navigator.onLine||/timed? ?out/i.test(error?.message||''));
   else if(respuesta&&!error&&!redFallida&&!lenta){
    if(Date.now()-inicio<2000){
     demoras=0;
     recuperar(inicio);
    }else{
     primeraRapida=null;
     if(++demoras>=3)incidencia('',true);
    }
   }
   mostrar();
  }
 }
 consultar.sinRed=()=>incidencia('sinRed',true);
 consultar.enLinea=()=>{hasta=0;if(causa==='sinRed'){causa='pendiente';mostrar()}};
 return consultar;
}
async function rpc(x){
 const board=x.a==='lista'&&!cel();
 if(x.v==='sin-ruta'){
  const p=h?.paradas.find(t=>t.pedido===x.k);
  const data=await rpc({...x,v:null,previo:'si',ids:lote,sello:p?.sello,tareasPrevias:p?.tareas,detalle:'no'});
  if(x.a==='detalle'&&data)for(const p of data.paradas){p.controles??={};p.cargas??={};p.bajas??={}}
  return x.a==='detalle'?data:{v:'sin-ruta'}
 }
 if(board)x={...x,bandeja:'todos'};
 const e=epoch;
 if(!d?.isConnected||state.who!==user)throw Object.assign(Error('Sesión cambiada'),{sesion:true});
 const {data,error,status}=await d.consultar(especiales.includes(x.a)?'reparto_gestion_paradas':x.a==='moverDiaTurno'?'reparto_mover_dia_turno':'marcial_viajes',{x});
 if(e!==epoch||!d?.isConnected||state.who!==user)throw Object.assign(Error('Sesión cambiada'),{sesion:true});
 if(error)throw Object.assign(Error(error.message),{code:error.code,incierto:respuestaIncierta(status,error)});
 if(board&&data.plan){
  // Conservar las muestras ya visibles sin volver a solicitarlas durante la emergencia.
  if(emergencia()&&(cacheDemo?.who!==user||!cacheDemo.datos))return data;
  if(!emergencia())demos();
  const entrada=cacheDemo;
  if(entrada.datos)return {...data,libres:data.libres.concat(entrada.datos.filter(p=>!p.viaje&&demoLibre(p)))};
 }
 return data
}
let vista='',editando=false,mapa=null,origen='';
function nombreRuta(w){
 if(esPC()){
  const hora=w.creado?new Date(w.creado).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'}):'';
  const dia=w.fecha===lista?.hoy?'Hoy':cortaDia(w.fecha);
  const mismo=lista.viajes.filter(t=>t.fecha===w.fecha&&t.creado?.slice(0,16)===w.creado?.slice(0,16)).sort((a,b)=>a.id.localeCompare(b.id));
  return dia+(hora?' · '+hora:'')+(mismo.length>1?' · '+String.fromCharCode(65+mismo.findIndex(t=>t.id===w.id)):'')
 }
 const iguales=lista.viajes.filter(t=>t.fecha===w.fecha&&t.prueba===w.prueba&&t.nombre===w.nombre&&t.estado!=='Cancelado');
 if(!iguales.some(t=>t.id!==w.id))return w.nombre;
 const hora=t=>t.creado?new Date(t.creado).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'}):'';
 const minuto=hora(w),mismo=iguales.filter(t=>hora(t)===minuto);
 if(!mismo.some(t=>t.id===w.id))mismo.push(w);
 mismo.sort((a,b)=>String(a.creado||'').localeCompare(String(b.creado||''))||a.id.localeCompare(b.id));
 const indice=mismo.findIndex(t=>t.id===w.id);
 const sufijo=mismo.length>1||!minuto?' ('+(indice+1)+')':'';
 return w.nombre+(minuto?' · '+minuto:'')+sufijo
}
const label=w=>esc(nombreRuta(w));
const active=w=>!['Rendido','Cancelado'].includes(w.estado);
const coord=p=>Array.isArray(p.geo)&&p.geo.length===2&&p.geo.every(Number.isFinite)&&Math.abs(p.geo[0])<=90&&Math.abs(p.geo[1])<=180&&p.geo.some(Boolean);
const order=p=>p.pos?'<span class="n">'+p.pos+'</span> ':'';
const sector=['Frío','Freezer','Secos'];
let viendoPreparado=null,enCorreccion=null;
const base=()=>lista.libres.filter(p=>(!p.prueba||demoLibre(p))&&(!h||!!p.prueba===!!h.prueba));
const cols=(a,b)=>'<div class="vj-grid"><div>'+a+'</div><div>'+b+'</div></div>';
function close(){clearTimeout(relojIncierta);relojIncierta=null;incierta=null;deCopia=false;ultimaCopia='';cola?.cerrar();cola=abriendo=null;sueltos=[];ordenVisto=null;pendientesLocales=0;extras=[];posicion='';pospuesta.clear();organizar=false;lote=[];cacheDemo=null;ultimaAuto=0;fallos=0;proximo=0;clearTimeout(temporizador);temporizador=null;conteoGuardado=vistazo='';consultaPaso="";docPaso=cambioPaso=null;soltar();salirEditor();focoArmado=null;cargaEnCurso=cargaLocal=null;ficha="";prueba=false;pendienteFoco='';fechaElegida=false;epoch++;window.TecladoReparto?.cerrar();revisando='';recibo=false;borrador=null;viendoPreparado=enCorreccion=null;if(d)cerrarPanel();mapa?.remove();mapa=null;d?.remove();d=null;h=lista=null;ids=[];nombre='';fecha='';busy=false;vista='';modo='lista';editando=false}
function status(s){if(d){const msg=ref('dialog-error');if(msg){msg.textContent=s;msg.hidden=!s;return}ref('aviso').textContent=s;ref('aviso').hidden=!s}}
const demoId='06c00162-56e2-46c4-8f8b-b66cc1709460';
let abrirCircuito='', consultaCircuito=0;
const esCircuito=w=>w?.prueba&&(w.id===demoId||w.nombre?.startsWith('CLIENTES · '))&&active(w);
let muestras=[],titularDemo='';
function ejemplos(){
 return titularDemo===state.who?muestras:[]
}
async function mostrarCircuito(){
 const sesion=++consultaCircuito,quien=state.who;
 if(!state.pin||!quien||activeTab!=='pedidos'||window.PuestosMarcial?.visibleTab?.('reparto')===false)return;
 try{
  const {data,error}=await demos();
  if(error||!Array.isArray(data)||sesion!==consultaCircuito||state.who!==quien||!state.pin||activeTab!=='pedidos')return;
  const filas=data.map(p=>({...p,id:p.pedido,fechaEntrega:p.fecha,estado:'Pendiente',muestra:true}));
  if(JSON.stringify(filas)!==JSON.stringify(ejemplos())){muestras=filas;titularDemo=quien;renderListaPedidos()}
 }catch{}
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-muestra]');
 if(!b||activeTab!=='pedidos')return;
 const p=ejemplos().find(t=>t.id===b.dataset.muestra);if(!p)return;
 if(p.viaje)abrirCircuito=p.viaje;else return verEnTablero(p.id,p.fechaEntrega);
 goTab('reparto')
});
let conteoGuardado='',vistazo='';
const porFecha=()=>base().filter(p=>p.fecha===fecha);
const ensayo=new URLSearchParams(location.search).get('ensayo');
function equipo(w=h){
 if(w?.prueba&&['ipad','iphone'].includes(ensayo))return ensayo;
 if(/iPhone|iPod/i.test(navigator.userAgent))return 'iphone';
 if(/iPad/i.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)return 'ipad';
 return 'pc'
}
let organizar=false,lote=[],extras=[],pospuesta=new Set(),posicion='';
const soloPedidos=ps=>ps.filter(p=>!p.extra);
const fichaExtra=p=>panel('Parada extra','<h3>'+esc(p.cliente)+'</h3>'+small(p.direccion||'Sin dirección')+ir(p));
function posponerBoton(ps,p){
 return ps.some(q=>q!==p&&!q.incidencia&&q.etapa!=='listo'&&q.tareas.some(t=>!t.hecho))?B('posponer','Seguir con otro pedido',p.pedido,'','soft vj-dejar'):''
}
function pasosIPad(id){
 const ps=soloPedidos(h.paradas),opciones=['armado','remitos','control',...(h.libre?[]:['carga'])];
 if(!opciones.includes(id))id='armado';
 const nav=opciones.map(t=>'<button data-a2="verPaso" data-k="'+t+'" aria-pressed="'+(id===t)+'">'+etapasViaje[t]+'<small>'+ps.filter(p=>estadoPaso(p,t)[0]).length+' / '+ps.length+'</small></button>').join('');
 const filas=(id==='carga'?[...ps].reverse():ps).map(p=>{
 const [ok,estado]=estadoPaso(p,id);
 const detalle=(id==='armado'?p.tareas:p.items).map(t=>{
 const listo=id==='armado'?t.hecho:id==='control'?p.controles?.[t.id]:id==='carga'?p.cargas?.[t.id]||p.cargas?._parcial?.[t.id]:ok;
 return '<div class="renglon '+(listo?'ok':'enproceso')+'">'+ico(listo?'check':'time',20)+'<div>'+(id==='armado'?paraRemito(t):desc(t))+'</div></div>'
 }).join('');
 return '<details class="cargado" data-ped="'+esc(p.pedido)+'"><summary><strong>'+esc(p.cliente)+'</strong><em class="'+(ok?'ok':'enproceso')+'">'+esc(estado)+'</em></summary>'+detalle+(id==='armado'&&!ok&&!p.incidencia&&p.tareas.some(t=>!t.hecho)?B('retomar','Seguir con este pedido',p.pedido):'')+(p.tareas.some(t=>fotosDe(t).length)&&allowed('reparto.ver_foto')?act('galeria','Fotos','camera',p.pedido,'','pale'):'')+botonRevisar(p)+'</details>'
 }).join('');
 panel('Revisar pasos','<div class="vj-ipasos"><nav>'+nav+'</nav>'+filas+'</div>')
}
const esTablet=()=>equipo()==='ipad'&&!organizar,esPC=()=>equipo()==='pc'||organizar,cel=()=>equipo()==='iphone'&&!organizar;
function seleccionarPrevios(){
 const ps=base().filter(p=>!p.prueba&&!p.retiro&&!p.extra).sort((a,b)=>(a.fecha===lista.hoy?'0':a.fecha||'9999').localeCompare(b.fecha===lista.hoy?'0':b.fecha||'9999')||String(a.turno).localeCompare(String(b.turno)));
 let cab='';
 panel('Preparar pedidos','<div class="vj-previos">'+(ps.map(p=>{
 const t=(p.fecha===lista.hoy?'Hoy':p.fecha?cortaDia(p.fecha):'Sin fecha')+' · '+(p.turno?turno(p):'Sin turno'),nuevo=t!==cab;cab=t;
 return (nuevo?'<h3>'+esc(t)+'</h3>':'')+'<label><input type="checkbox" value="'+esc(p.pedido)+'" '+(lote.includes(p.pedido)?'checked':'')+'><span><b>'+esc(p.cliente)+'</b>'+small([p.direccion,p.etapa==='listo'?'Listo':p.etapa==='preparando'?'En preparación':''].filter(Boolean).join(' · '))+'</span></label><details class="vj-anticipar"><summary>'+rtArticulos(p).length+' productos</summary><ul>'+rtArticulos(p).map(itemBandeja).join('')+'</ul>'+(p.notas?'<p>'+esc(p.notas)+'</p>':'')+'</details>'
 }).join('')||small('Sin pedidos pendientes fuera de ruta.'))+'</div>'+(ps.length?B('lote','Continuar'):''))
}
const accionRuta=w=>equipo(w)==='ipad'&&w.estado!=='Preparando'?(w.finalizado_en?'Finalizado':'En el celular'):equipo(w)==='iphone'&&w.estado==='Preparando'?'Esperando salida':w.estado==='Regreso'?(w.finalizado_en?(equipo(w)==='pc'&&lista.oficina?'Rendir':'Resumen'):w.retorno_en?'Volviendo':equipo(w)==='iphone'?'Finalizar reparto':'Fin de paradas'):w.estado==='En la calle'?(equipo(w)==='iphone'?'Continuar':'Ver avance'):equipo(w)==='ipad'?'Preparar':'Ver pedidos';
let listaAnterior=null,revisando='',recibo=false;
let ficha='',última='',consultando=false;
function put(t,body,keep=false){
 if(!d)return;cerrarPanel();ref('titulo').closest('.vj-head').classList.remove('pc-nav');
 const mantener=modo==='viaje'&&esPC()&&ref('seguimiento')&&body.includes('id="vj-seguimiento"')&&ref('seguimiento').dataset.v===h.id;
 if(!mantener){mapa?.remove();mapa=null}
 d.classList.toggle('vj-ipad',equipo()==='ipad');d.dataset.modo=modo;d.classList.toggle('operar',modo==='viaje'&&vista==='trabajo');
 d.classList.toggle('en-calle',modo==='viaje'&&cel()&&['En la calle','Regreso','Rendido'].includes(h?.estado));
 ref('titulo').textContent=t;
 ref('herr').innerHTML=(modo==='viaje'||editando?botonesRuta():'')+(modo==='viaje'&&h.estado==='Preparando'&&!cel()&&allowed('reparto.ver_foto')&&h.paradas.some(p=>p.tareas.some(t=>fotosDe(t).length))?act('galeria','Fotos','camera','','','pale'):'')+(modo==='viaje'&&verMapa()?act('miRuta','Mi ruta','map','','','blue'):'')+(modo==='crear'&&!editando?act('actualizar','Actualizar','reload','','','plain'):'');
 if(mantener){
  const t=document.createElement('template');t.innerHTML=body;
  const columna=ref('trabajo'),pos=columna.scrollTop;columna.innerHTML=t.content.querySelector('#vj-trabajo').innerHTML;columna.scrollTop=keep?pos:0
 }else ponerContenido(body);
 status('');ajustarPantalla();
 if(!keep&&!d.classList.contains('en-calle')&&activeTab==='reparto'&&d.getBoundingClientRect().top<42)d.scrollIntoView({block:'start'});
}
function ponerContenido(body){
 const main=ref('main');
 // Un cambio de posición no debe desmontar el input de Safari con la cámara abierta.
 const sinContador=x=>x?.replace(/<b>\d+ de \d+<\/b>/,'<b></b>').replace(/<span>(Finalizar armado|Listo · Siguiente|Reservado · Siguiente|Confirmar faltante)<\/span>/,'<span></span>');
 if(esTablet()&&modo==='viaje'&&h.estado==='Preparando'&&main.querySelector('input[data-f]')&&sinContador(main._armado)===sinContador(body)){
  const nuevo=document.createElement('template');nuevo.innerHTML=body;
  for(const selector of ['.zona b','[data-a2="separar"] span']){
   const a=main.querySelector(selector),b=nuevo.content.querySelector(selector);
   if(a&&b&&a.textContent!==b.textContent)a.textContent=b.textContent
  }
 }else main.innerHTML=body;
 main._armado=esTablet()?body:null
}
function autoNombre(){
 const fechaCorta=fecha.split('-').reverse().slice(0,2).join('/');
 const rutas=lista.viajes.filter(w=>w.fecha===fecha&&w.prueba===prueba);
 const ultimo=rutas.reduce((n,w)=>Math.max(n,Number(/^Ruta (\d+)\b/.exec(w.nombre)?.[1]||0)),0);
 return 'Ruta '+(ultimo+1)+' · '+fechaCorta;
}
let seleccionPedidos=null;
function desdePedidos(pedidos){
 seleccionPedidos={quien:state.who,pedidos};
 if(activeTab!=='reparto')goTab('reparto');
 const cargar=()=>{if(activeTab!=='reparto'||!seleccionPedidos||!d)return;
 if(busy){setTimeout(cargar,80);return}fechaElegida=false;if(cel())organizar=true;run(()=>listado(), 'Cargando pedidos…')};
 cargar()
}
// Última ruta vista hoy en este equipo, para poder consultarla si al abrir no hay respuesta.
const claveCopia=()=>'vj-copia:'+user;
let deCopia=false,ultimaCopia='';
function guardarCopia(){
 if(!lista||!user)return;
 deCopia=false;dibujarCopia();
 try{
  const datos=JSON.stringify({lista,h:h?.prueba||h?.libre?null:h});
  if(datos===ultimaCopia)return;
  localStorage.setItem(claveCopia(),'{"dia":'+JSON.stringify(hoyArg())+',"t":'+Date.now()+',"datos":'+datos+'}');ultimaCopia=datos
 }catch{}
}
function dibujarCopia(t){
 const el=d&&ref('copia');if(!el)return;
 el.hidden=!deCopia;
 el.textContent=deCopia?'Sin respuesta del servidor. Mostrando lo guardado a las '+new Date(t).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'})+'.':''
}
function mostrarCopia(){
 if(!d||lista||h)return false;
 try{
  const c=JSON.parse(localStorage.getItem(claveCopia())||'null');
  if(!c||c.dia!==hoyArg()||!c.datos?.lista)return false;
  lista=c.datos.lista;fecha=lista.hoy;deCopia=true;
  if(c.datos.h){h=c.datos.h;prueba=false;modo='viaje';pintar(false)}else{modo='lista';pintarTablero(false)}
  dibujarCopia(c.t);return true
 }catch{lista=h=null;modo='lista';deCopia=false;return false}
}
async function abrirListado(){
 const aviso=setTimeout(mostrarCopia,2500);
 try{await listado(true)}
 catch(err){if(!mostrarCopia()&&!deCopia)throw err;demorarLectura();setTimeout(invalidar,0)}
 finally{clearTimeout(aviso)}
}
// Cambia cada vez que se mueve un pedido acá. Una lectura que salió antes ya no sirve.
let movimientos=0;
async function listado(auto=false,background=false){
 const antes=lista,movidos=movimientos,dia=fechaElegida?fecha:undefined;
 const data=await rpc({a:'lista',fecha:dia});
 if(deCopia){deCopia=false;dibujarCopia()}
 if(background&&movidos!==movimientos){pendiente=true;return}
 if(background&&(busy||arrastre||abierto()||modo!=='lista'||lista!==antes||JSON.stringify(data)===JSON.stringify(lista)))return;
 listaAnterior=antes;lista=data;fecha=dia||lista.hoy;setTimeout(guardarCopia,0);
 cargaLocal=null;modo='lista';vista='';if(editando)salirEditor();h=null;ficha='';última='';consultaPaso='';docPaso=cambioPaso=null;
 prueba=false;
 const prev=ids.length;
 if(!background){extras=[];posicion=''}
 ids=background?ids.filter(k=>disponibles().some(p=>p.pedido===k)):[];
 if(!ids.length||prev!==ids.length)origen='';
 if(auto&&pendienteFoco){const t=base().find(p=>p.pedido===pendienteFoco);if(t?.fecha)fecha=t.fecha}
 const solicitado=abrirCircuito;
 abrirCircuito='';
 if(solicitado&&lista.viajes.some(w=>esCircuito(w)&&w.id===solicitado))return detalle(solicitado);
 const rutas=lista.viajes.filter(active),reales=rutas.filter(w=>!w.prueba||esCircuito(w)),sinPrueba=reales.filter(w=>w.estado!=='Regreso'||!w.finalizado_en);
 if(seleccionPedidos&&esOficina()){
  const sel=seleccionPedidos;seleccionPedidos=null;
  if(sel.quien===state.who){
   ids=sel.pedidos.filter(k=>base().some(p=>p.pedido===k));
   pintarTablero(false,true);
   if(sel.pedidos.length!==ids.length)status('Algunos pedidos ya no están disponibles.');
   return
  }
 }
 const entrante=!ids.length&&rutas.find(w=>w.finalizado_en&&equipo(w)==='pc'&&lista.oficina&&(auto&&!w.prueba||background&&listaAnterior?.viajes.some(t=>t.id===w.id&&!t.finalizado_en&&(!w.prueba||prueba))));
 if(entrante)return detalle(entrante.id);
 const ofrecer=sinPrueba.filter(w=>equipo(w)==='ipad'?w.estado==='Preparando':equipo(w)==='iphone'&&w.estado!=='Preparando');
 if(!(esTablet()&&lista.plan)&&!(organizar&&equipo()==='iphone')&&ofrecer.length===1&&(auto||background&&!antes?.viajes.some(w=>w.id===ofrecer[0].id&&w.estado===ofrecer[0].estado)))return detalle(ofrecer[0].id);
 pintarTablero(background);
 if(background&&ids.length!==prev)status('Se actualizó la selección. Un pedido dejó de estar disponible.')
}

// Una sola bandeja. Seleccionar una parada no reserva el pedido hasta confirmar la ruta.
let arrastre=null,sinClic=false,pendienteFoco='',fechaElegida=false;
const esOficina=()=>esPC()&&lista?.plan;
const puedeTurno=()=>esOficina()&&lista.puede_turno;
const enTablero=()=>modo==='lista'&&esOficina()||modo==='crear'&&editando;
let nuevos=[],docGuardado=null,desdeBandeja=false;
const disponibles=()=>[...(editando?[...h.paradas,...nuevos]:base()),...extras];
const rutasAbiertas=()=>lista.viajes.filter(w=>(seleccion()[0]?.prueba?esCircuito(w):!w.prueba)&&w.fecha===fecha&&w.estado==='Preparando'&&!w.salida&&w.total<100);
const firmaDoc=p=>JSON.stringify([p?.instruccion,p?.pagado,p?.importe]);
const cantidadFija=w=>{
 const j=w.paradas.findIndex(p=>Object.keys(p.cargas||{}).length>0);
 return j<0?0:w.paradas.length-j
};
const planActual=w=>JSON.stringify([w.estado,w.fecha,w.paradas.map(p=>p.pedido),cantidadFija(w)]);
function sinAsignar(){
 if(!esOficina()||nuevos.length||h?.estado!=='Preparando'||h.fecha!==fecha||h.paradas.length>=100)return '';
 const n=base().length;
 return n?act('pendientes','Sumar pedido · '+n,'box','','','pale'):''
}
function botonesRuta(){
 if(h?.libre)return (esTablet()?act('pasos','Pasos','clipboard','','','pale'):'')+(h.paradas.some(p=>p.viaje)?B('lista','Ver rutas','','','soft'):'');
 if(equipo()==='ipad'&&editando)return B('volverIPad','Preparación','','','soft');
 if(equipo()==='iphone'&&editando)return '<span id="vj-libres">'+sinAsignar()+'</span>';
 if(esTablet()&&h?.estado==='Preparando')return (lista.plan?act('organizarActual','Ordenar ruta','map','','','pale'):'')+act('pasos','Pasos','clipboard','','','pale');
 if(!esPC()||!h||!(lista.plan||lista.oficina))return '';
 const prep=h.estado==='Preparando',cancelable=lista.plan&&(prep||h.estado==='En la calle');
 return (prep?'<span id="vj-libres">'+sinAsignar()+'</span>':'')+
 (!editando?act('consultaControl','Control y carga','clipboard','','control','pale'):'')+
 (cancelable&&!editando?B('liberarRuta','Cancelar ruta','','','soft vj-cancelar'):'')
}
function liberar(p){
 const ps=p?[p]:h.paradas.filter(t=>!t.resultado);
 if(!esOficina()||!ps.length)return;
 const deposito=h.estado==='En la calle'||ps.some(t=>Object.keys(t.cargas||{}).length);
 const parcial=h.paradas.some(t=>t.resultado);
 const titulo=p?'Sacar a '+p.cliente+(h.paradas.length===1?' y cancelar la ruta':''):parcial?'Cancelar lo pendiente':'Cancelar ruta';
 panel(titulo,small('Vuelven a estar disponibles en Reparto · '+ps.map(t=>t.cliente).join(', '))+
 (parcial?small('Las entregas y cobros quedan para rendición.'):'')+
 (deposito?'<p class="vj-warn">Confirmá solo cuando la mercadería pendiente esté de vuelta en depósito.</p>':'')+
 B('confirmarLiberar',deposito?'Ya está en depósito · Confirmar':p?'Sacar de la ruta':'Confirmar cancelación',p?.pedido||'',deposito?'si':'no','vj-cancelar'))
}
function elegirRuta(){
 const ps=seleccion();
 if(!ps.length||ps.some(p=>p.extra)||!esOficina())return;
 const rutas=rutasAbiertas();
 panel('Sumar a ruta · '+(ps.length===1?ps[0].cliente:ps.length+' pedidos'),rutas.map(w=>B('incorporarEn',nombreRuta(w)+' · '+w.total+(w.total===1?' pedido':' pedidos'),'',w.id,'soft')).join('')||small('Sin rutas abiertas para este día.'))
}
function pendientesRuta(){
 if(!esOficina()||!sinAsignar())return;
 panel('Sumar pedidos · '+nombreRuta(h),small('Tocá todos los que quieras sumar.')+'<input type="search" id="vj-buscar-libre" placeholder="Cliente o producto" autocomplete="off">'+base().slice().sort((a,b)=>Number(b.fecha===fecha)-Number(a.fecha===fecha)||String(a.fecha||'').localeCompare(String(b.fecha||''))).map(p=>'<button class="rt-alt" type="button" data-a2="marcarSumar" aria-pressed="false" data-k="'+esc(p.pedido)+'"><span class="rt-alt-cab">'+esc(p.cliente)+' · '+(p.fecha===fecha?'Del día':p.fecha?cortaDia(p.fecha):'Sin fecha')+' · '+turno(p)+'<b>Sumar</b></span><span class="rt-alt-det">'+esc(p.direccion||'')+rtArticulos(p).map(t=>'<span>'+esc(medida(t.cantidad,t.medida)+' '+t.producto)+'</span>').join('')+'</span></button>').join('')+
 '<div class="rt-sumar"><button type="button" class="m-btn rt-ok" data-a2="sumarMarcados" disabled>Elegí pedidos</button></div>')
}
const marcadosSumar=()=>[...d.querySelectorAll('#vj-panel [data-a2=marcarSumar][aria-pressed=true]')].map(b=>b.dataset.k);
function marcarSumar(b){
 const si=b.getAttribute('aria-pressed')!=='true';
 b.setAttribute('aria-pressed',String(si));b.querySelector('.rt-alt-cab b').textContent=si?'✓ Elegido':'Sumar';
 const n=marcadosSumar().length,listo=d.querySelector('#vj-panel [data-a2=sumarMarcados]');
 listo.disabled=!n;listo.textContent=n?'Sumar '+n+(n===1?' pedido':' pedidos'):'Elegí pedidos'
}
function salirEditor(){
 const doc=docGuardado;
 docGuardado=null;nuevos=[];desdeBandeja=false;editando=false;ids=[];origen='';
 return doc
}
async function abrirRuta(v,ks=[]){
 if(!esPC()||!(lista.plan||lista.oficina)||!v||ks.length&&!esOficina())throw Error('Sin permiso para organizar la ruta');
 const anterior=h,elegidos=ks.map(k=>base().find(p=>p.pedido===k));
 const [w,bandeja]=await Promise.all([rpc({a:'detalle',v}),esOficina()?rpc({a:'lista',fecha:anterior?.fecha||fecha}):null]);
 if(!w||w.estado!=='Preparando'||w.salida||anterior&&anterior.id!==v)throw Error('La ruta dejó de estar disponible');
 const sumar=ks.map(k=>bandeja.libres.find(p=>p.pedido===k&&!!p.prueba===!!w.prueba));
 if(ks.length&&w.fecha!==fecha)throw Error('La ruta es de otro día. Volvé a elegirla.');
 if(w.paradas.length+ks.length>100)throw Error('Una ruta admite hasta 100 paradas.');
 for(const [j,nuevo] of sumar.entries()){
  const libre=elegidos[j];
  if(!libre||!nuevo||nuevo.turno!==libre.turno||nuevo.fecha!==libre.fecha||nuevo.destino!==libre.destino||nuevo.direccion!==libre.direccion)
   throw Error((libre?.cliente?'El pedido de '+libre.cliente:'Un pedido')+' cambió o ya está asignado. Volvé a elegirlo.')
 }
 if(!editando){
  desdeBandeja=!anterior;
  const campo=ref('instruccion');
  docGuardado=campo&&ficha?{k:ficha,valor:campo.value,firma:firmaDoc(anterior.paradas.find(p=>p.pedido===ficha))}:null
 }
 if(bandeja)lista=bandeja;
 if(!editando||planActual(w)!==planActual(anterior)){extras=[];posicion='';ids=w.paradas.map(p=>p.pedido)}
 h=w;prueba=h.prueba;editando=true;origen='';nuevos=sumar;
 if(sumar.length)ids.splice(ids.length-cantidadFija(w),0,...ks);
 crear();
 if(sumar.length)desdePin(ks[0])
}
async function volverRuta(){
 if(desdeBandeja)return listado();
 return detalle(h.id,true,null,true)
}
async function guardarRuta(){
 if(!esOficina()||!editando||ids.length!==seleccion().length)throw Error('Revisá las paradas');
 return enviar(nuevos.length?{a:'incorporar',ids,fecha:h.fecha}:{a:'ordenar',ids})
}
// Un pedido por operación, cada una con su identificador. La base exige
// que la ruta crezca de a uno, así que los que faltan se dejan afuera del orden.
async function incorporarNuevos({extras:conExtras,quitarExtras,...x}){
 const grupo=[...nuevos],faltan=new Set(grupo.map(p=>p.pedido)),ruta=h;
 let base=h,r;
 for(const [j,p] of grupo.entries()){
  try{
   if(j)base=r.detalle||await rpc({a:'detalle',v:ruta.id});
   faltan.delete(p.pedido);
   r=await guardarOperacion({...x,a:ruta.prueba?'sumarDemo':x.a,ids:x.ids.filter(k=>!faltan.has(k)),k:p.pedido,turno:p.turno||'',
    ...(j?{}:{extras:conExtras,quitarExtras}),
    ...(ruta.prueba?{}:{origenes:{[p.pedido]:[p.fecha??null,p.destino??null,p.direccion??null,p.cliente]}})},base)
  }catch(err){
   if(!j||err.sesion)throw err;
   const listos=grupo.slice(0,j).map(t=>t.pedido);
   lista={...lista,libres:lista.libres.filter(t=>!listos.includes(t.pedido))};
   try{await detalle(ruta.id)}catch{}
   invalidar();
   throw Error('Se sumaron '+j+' de '+grupo.length+' pedidos. '+(err.incierto?'El de '+p.cliente+' está sin confirmar. La app lo revisa sola.':'Revisá la ruta y sumá los que faltan, desde '+p.cliente+'.'))
  }
 }
 return r
}
const seleccion=()=>ids.map(k=>disponibles().find(p=>p.pedido===k)).filter(Boolean);
const quitarParada=(t,k)=>'<button type="button" title="'+esc(t)+'" aria-label="'+esc(t)+'" data-a2="quitar" data-k="'+esc(k)+'">'+rtIcon('minus')+'</button>';
const cortaDia=dia=>dia.split('-').reverse().slice(0,2).join('/');

const rtIcon=n=>window.mIco?window.mIco(n):'';
const rtBoton=(accion,texto,simbolo,k='',clase='')=>'<button type="button" class="m-btn '+clase+'" data-a2="'+accion+'" data-k="'+esc(k)+'">'+rtIcon(simbolo)+'<span>'+esc(texto)+'</span></button>';
const rtMovimiento=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
const rtArticulos=p=>p.tareas?.length?p.tareas:p.items||[];
function indicacionBandeja(t) {
 const nota=String(t.detalle||'').trim();
 if(typeof isPanceta!=='function'||!isPanceta(t.producto))return nota;
 if(/sin\s+fetear|pieza\s+entera/i.test(nota))return nota;
 if(/fetear/i.test(nota))return /sin cuero/i.test(nota)?'Fetear sin cuero':'Fetear con cuero';
 return nota||(/fetead[ao]/i.test(t.producto)?'':'Pieza entera, sin fetear')
}
function itemBandeja(t) {
 const corte=indicacionBandeja(t);
 return '<li><b>'+esc(medida(t.cantidad,t.medida))+'</b><span>'+esc(t.producto)+(corte?' <span class="rt-corte">'+esc(corte)+'</span>':'')+(t.falta?'<span class="rt-falta">'+esc(t.sustituto?'Sustituido por '+t.sustituto:'Faltante')+'</span>':'')+'</span></li>'
}
function mismoNombre(p){
 const llave=x=>String(x.cliente||'').trim().toLowerCase();
 return disponibles().filter(x=>llave(p)===llave(x)).sort((a,b)=>a.pedido.localeCompare(b.pedido))
}
// Numerar por semana de entrega, incluso si otro pedido ya está asignado.
let numerosSemana=new Map();
function indexarSemana(){
 const porId=new Map(),grupos=new Map();
 numerosSemana=new Map();
 if(!prueba)for(const p of state.pedidos||[]){
  if(!p.fechaEntrega||p.retiro||p.enCola||p.errorCola||p.estado==='Cancelado'||p.prueba)continue;
  porId.set(p.id,{pedido:p.id,cliente:p.cliente,fecha:p.fechaEntrega,turno:p.turno})
 }
 for(const p of disponibles())porId.set(p.pedido,p);
 for(const p of porId.values()){
  if(!p.fecha||!p.cliente)continue;
  const dia=Date.parse(p.fecha+'T00:00:00Z');
  if(!Number.isFinite(dia))continue;
  const semana=Math.floor((dia/86400000+3)/7);
  const clave=semana+'|'+p.cliente.trim().toLowerCase();
  if(!grupos.has(clave))grupos.set(clave,[]);
  grupos.get(clave).push(p)
 }
 const turno=t=>t==='manana'?0:t==='tarde'?1:2;
 for(const grupo of grupos.values()){
  if(grupo.length<2)continue;
  grupo.sort((a,b)=>a.fecha.localeCompare(b.fecha)||turno(a.turno)-turno(b.turno)||String(a.pedido).localeCompare(String(b.pedido)));
  grupo.forEach((p,i)=>numerosSemana.set(p.pedido,'('+(i+1)+'/'+grupo.length+') en la semana'))
 }
}
function nroPedido(p){return numerosSemana.get(p.pedido)||''}
function rotulo(p){
 if(p.extra)return 'Parada · '+p.cliente;const nro=nroPedido(p);
 return [p.cliente,p.alias||(nro&&p.direccion)||nro].filter(Boolean).join(' · ')
}
function coincidencias(p){
 if(!p.tareas?.length||!coord(p))return [];
 const firma=x=>JSON.stringify([x.geo,x.turno,(x.tareas||[]).map(t=>JSON.stringify([t.producto,t.cantidad,t.medida,t.detalle])).sort()]);
 const sig=firma(p);
 return mismoNombre(p).filter(q=>firma(q)===sig)
}
function repetido(p){return coincidencias(p).length>1}
function alternativaPin(p){
 const pos=ids.indexOf(p.pedido)+1,items=rtArticulos(p);
 const carga=!p.prueba&&typeof state!=='undefined'&&state.pedidos?.find(y=>y.id===p.pedido);
 const datos=carga&&repetido(p)?[carga.quien,typeof fmtDate==='function'&&carga.fecha?fmtDate(carga.fecha):''].filter(Boolean).join(' · '):'';
 return '<button type="button" class="rt-alt" data-a2="desdePin" data-k="'+esc(p.pedido)+'"><span class="rt-alt-cab">'+esc(rotulo(p))+' · '+turno(p)+'<b>'+(pos?'Parada '+pos:rtIcon('plus'))+'</b></span><span class="rt-alt-det">'+items.map(t=>'<span>'+esc([medida(t.cantidad,t.medida)+' '+t.producto,indicacionBandeja(t)].filter(Boolean).join(' · '))+'</span>').join('')+(datos?'<span class="rt-datos">'+esc(datos)+'</span>':'')+'</span></button>';
}
// Ubicar en Reparto usa el destino exacto del pedido. Una dirección alternativa
// nunca debe modificar el pin del domicilio principal.
const clavePin=v=>String(v??'').trim().toLowerCase();
const puedeUbicarRuta=p=>esOficina()&&!p.prueba&&!p.resultado&&allowed('mapa.ubicaciones')&&
 (allowed('mapa.ubicar')||allowed('mapa.destinos')||allowed('mapa.corregir'));
function botonPinRuta(p){
 if(p.extra)return '';
 if(coord(p))return puedeUbicarRuta(p)&&allowed(p.destino?'mapa.destinos':'mapa.corregir')?'<button type="button" class="rt-poner-pin rt-mover-pin" data-a2="ponerPin" data-k="'+esc(p.pedido)+'" aria-label="Corregir el pin de '+esc(rotulo(p))+'" title="Corregir el pin">'+rtIcon('map-pin')+'</button>':'';
 if(!puedeUbicarRuta(p))return '<span class="rt-falta">Sin pin</span>';
 return '<button type="button" class="rt-poner-pin" data-a2="ponerPin" data-k="'+esc(p.pedido)+'" aria-label="Ubicar a '+esc(rotulo(p))+'" title="'+esc(p.direccion||'Ubicar en el mapa')+'">'+rtIcon('map-pin')+'Ubicar</button>'
}
async function destinoPin(p){
 const uno=async consulta=>{
  const {data,error}=await consulta.maybeSingle();
  if(error)throw error;
  if(!data)throw Error('No se encontró el destino exacto. Revisá el pedido en Clientes.');
  return data
 };
 const pedido=await uno(sb.from('pedidos').select('cliente_id,direccion_id,cliente,direccion,estado,retiro').eq('id',p.pedido).is('eliminado_en',null));
 if(pedido.estado!=='Pendiente'||pedido.retiro||clavePin(pedido.direccion)!==clavePin(p.direccion)||pedido.cliente!==p.cliente)throw Error('El pedido cambió. Revisá la dirección.');
 const alternativo=!!pedido.direccion_id;
 let destino;
 if(alternativo){
  destino=await uno(sb.from('cliente_direcciones').select('id,cliente_id,direccion,latitud,longitud').eq('id',pedido.direccion_id));
  if(pedido.cliente_id&&destino.cliente_id!==pedido.cliente_id)throw Error('La dirección corresponde a otro cliente.');
 }else{
  const clientes=sb.from('clientes').select('id,direccion,latitud,longitud,ubicacion_pendiente').is('eliminado_en',null);
  destino=await uno(pedido.cliente_id?clientes.eq('id',pedido.cliente_id):clientes.eq('nombre_key',clavePin(pedido.cliente)))
 }
 const permitir=k=>{if(!allowed(k))throw Error('Falta permiso para ubicar este destino.')};
 if(clavePin(destino.direccion)!==clavePin(pedido.direccion)){
  // El pedido va a otro lugar que la ficha: el pin se guarda solo para este pedido.
  if(!clavePin(pedido.direccion))throw Error('El pedido no tiene dirección y la ficha dice «'+destino.direccion+'». Cargala en el pedido para ubicarlo.');
  permitir('mapa.destinos');
  return {id:'',cliente:alternativo?destino.cliente_id:destino.id,alternativo,direccion:pedido.direccion,ficha:destino.direccion||'',ubicado:false}
 }
 const ubicado=!destino.ubicacion_pendiente&&destino.latitud!=null&&destino.longitud!=null;
 permitir(alternativo?'mapa.destinos':ubicado?'mapa.corregir':'mapa.ubicar');
 return {id:destino.id,latitud:destino.latitud,longitud:destino.longitud,cliente:alternativo?destino.cliente_id:destino.id,alternativo,direccion:destino.direccion,ubicado}
}
const destinosPropios=new Map();
async function ponerPin(k){
 const enFicha=()=>modo==='viaje'&&h?.estado==='Preparando'&&esPC();
 const p=(enFicha()?h.paradas:disponibles()).find(t=>t.pedido===k),sesion=epoch,mover=!!p&&coord(p);
 if(!p||p.extra||!(enTablero()||enFicha())||!puedeUbicarRuta(p))return;
 const vigente=()=>sesion===epoch&&d?.isConnected&&state.pin&&user===state.who&&activeTab==='reparto'&&(enTablero()||enFicha())&&puedeUbicarRuta(p);
 const destino=await destinoPin(p);
 if(!vigente())return;
 if(destino.ubicado&&!mover){invalidar();return}
 const propio='ficha' in destino;
 const punto=await window.UbicacionCliente.elegir({nombre:rotulo(p)+' · '+destino.direccion+(propio?' · Solo este pedido'+(destino.ficha?': la ficha dice «'+destino.ficha+'»':''):''),direccion:destino.direccion,
  ...(destino.ubicado?{latitud:destino.latitud,longitud:destino.longitud}:{})});
 if(!punto||!vigente())return;
 if(!Number.isFinite(punto.latitud)||!Number.isFinite(punto.longitud))throw Error('Elegí un punto en el mapa.');
 const actual=await destinoPin(p);
 if(!vigente())return;
 if(actual.ubicado!==destino.ubicado||actual.latitud!==destino.latitud||actual.longitud!==destino.longitud||actual.ficha!==destino.ficha||actual.id!==destino.id||actual.cliente!==destino.cliente||actual.alternativo!==destino.alternativo||actual.direccion!==destino.direccion)throw Error('El destino cambió. Revisá el pin.');
 const geo=[punto.latitud,punto.longitud].map(n=>Math.round(n*1e6)/1e6);
 const vacio=!destino.alternativo&&!clavePin(destino.direccion);
 // El mismo pedido y dirección conservan su identificador al reintentar.
 const clave=k+'|'+destino.direccion,nuevoId=propio?destinosPropios.get(clave)||crypto.randomUUID():'';
 if(propio)destinosPropios.set(clave,nuevoId);
 const {error}=propio?await sb.rpc('pedido_destino_asignar',{p_id:k,p_destino:{id:nuevoId,direccion:destino.direccion,latitud:geo[0],longitud:geo[1]}}):await sb.rpc(vacio?'reparto_ubicar_sin_direccion':destino.alternativo?'cliente_destino_ubicar':'cliente_reubicar',{
  p_id:destino.id,p_latitud:geo[0],p_longitud:geo[1],
  ...(vacio?{p_pedido:k,p_direccion:punto.direccion}:destino.alternativo?{p_anterior:destino.direccion}:{p_direccion:destino.direccion})
 });
 if(error)throw error;
 if(!vigente())return;
 // Repintar en el lugar sin reiniciar la selección ni el orden en borrador.
 if(vacio)p.direccion=punto.direccion;
 if(propio)p.destino=nuevoId;
 p.geo=geo;if(enFicha()){mapaActivo();borrarPin();invalidar();return}
 function borrarPin(){d.querySelectorAll('[data-a2="ponerPin"]').forEach(b=>{if(b.dataset.k===k)b.remove()})}
 if(!editando)carriles();
 darOrden();dibujarPlano(true);invalidar()
}
function tarjetaLibre(p,abiertas) {
 const k=esc(p.pedido),pos=ids.indexOf(p.pedido)+1,items=rtArticulos(p), extra=nroPedido(p);
 const detalle=items.map(itemBandeja).join('');
 const mas=detalle?'<div class="rt-abiertos"><ul>'+items.slice(0,5).map(itemBandeja).join('')+'</ul>'+(items.length>5?'<details data-productos="'+k+'"'+(abiertas.has(p.pedido)?' open':'')+'><summary>Ver otros '+(items.length-5)+rtIcon('chevron-down')+'</summary><ul>'+items.slice(5).map(itemBandeja).join('')+'</ul></details>':'')+'</div>':'';
 const avisos=[];
 const opciones=esOficina()&&allowed('pedido.fecha_entrega');
 const nombre=esc(rotulo(p));
 return '<article class="rt-card'+(pos?' rt-elegida':'')+'" data-libre="'+k+'" aria-label="'+nombre+'">'+
 '<div class="rt-top"><button type="button" class="rt-pick" data-a2="elegirLibre" data-k="'+k+'" aria-pressed="'+!!pos+'" aria-label="'+(pos?'Quitar de la ruta a ':'Sumar a la ruta a ')+nombre+'"><b>'+(pos||rtIcon('plus'))+'</b><span>'+esc(p.cliente)+(extra?'<em>'+esc(extra)+'</em>':'')+'</span></button>'+
 (opciones?'<button type="button" class="rt-menu" data-a2="opcionesLibre" data-k="'+k+'" title="Cambiar turno y opciones" aria-label="Opciones de '+nombre+'">'+rtIcon('calendar-days')+'</button>':'')+'</div>'+
 '<div class="rt-items">'+(p.direccion?'<div class="vj-dir">'+esc(p.alias||p.direccion)+'</div>':'')+mas+
 (!coord(p)?'<span class="rt-falta">Sin ubicación</span>':'')+(avisos.length?'<span class="rt-falta">'+avisos.join(' · ')+'</span>':'')+'</div></article>';
}
function rtAvisos(pedidos){
 let avisos='';
 for(const p of pedidos){
  const grupo=coincidencias(p);
  if(grupo.length>1&&grupo[0].pedido===p.pedido)avisos+=rtBoton('comparar',p.cliente+' tiene '+grupo.length+' pedidos con los mismos productos','copy',p.pedido,'rt-alerta')
 }
 return avisos
}
const rtCard=k=>[...ref('turnos').querySelectorAll('article[data-libre]')].find(x=>x.dataset.libre===k);
// Cada columna crece por separado. Al abrir un detalle no se mueve la de al lado.
function tarjetasTurno(grupo,abiertos){
 const pilas=[[],[]];
 const par=grupo.length-grupo.length%2;
 for(let i=0;i<par;i++)pilas[i%2].push('<div class="rt-slot" style="order:'+(i+1)+'">'+tarjetaLibre(grupo[i],abiertos)+'</div>');
 const columnas=par?pilas.map(items=>'<div class="rt-pila">'+items.join('')+'</div>').join(''):'';
 return columnas+(par===grupo.length?'':tarjetaLibre(grupo[par],abiertos))
}
function carriles(foco='') {
 indexarSemana();
 const ps=porFecha(),zona=ref('turnos'), abiertos=new Set([...zona.querySelectorAll('[data-productos][open]')].map(x=>x.dataset.productos));
 const scroll=new Map([...zona.querySelectorAll('[data-turno-lista]')].map(z=>[z.dataset.turnoLista,z.scrollTop]));
 const activo=document.activeElement?.closest('[data-libre]')?.dataset.libre;
 const sin=ps.filter(p=>!['manana','tarde'].includes(p.turno));
 const columnas=[['manana','Mañana'],['tarde','Tarde']];
 if(sin.length)columnas.push(['','Sin turno']);
 const prioridad=p=>p.fecha===fecha?0:!p.fecha?1:2;
 const porTurno=t=>(t?ps.filter(p=>p.turno===t):sin).sort((a,b)=>prioridad(a)-prioridad(b)||a.cliente.localeCompare(b.cliente,'es')||a.pedido.localeCompare(b.pedido));
 zona.classList.toggle('rt-editable',!!puedeTurno());
 zona.classList.toggle('rt-sin-pedidos',!ps.length);
 const desplazado=zona.querySelector('.rt-grupos')?.scrollTop||0;
 zona.innerHTML=columnas.map(([t,titulo])=>{
  const g=porTurno(t), color=t||'sin';
  const cuenta=g.length?'<b>'+g.length+'</b>':'<span>Sin pedidos</span>';
  const sugerencia=puedeTurno()&&ps.length&&t&&!g.length?'<span class="rt-soltar">Arrastrá acá para cambiar de turno</span>':'';
  const sol=t==='manana'?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>':'<path d="M2 17h20M5 21h14M6 14a6 6 0 0 1 12 0M12 2v2M4 6l1.5 1.5M20 6l-1.5 1.5M2 13h1m18 0h1"/>';
  const icono=t?'<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">'+sol+'</svg>':rtIcon('clock');
  return '<div role="region" aria-label="Turno '+titulo+'" class="rt-col'+(!g.length?' rt-vacia':'')+'" data-color="'+color+'" data-carril="'+t+'" style="--filas:'+Math.max(1,Math.ceil(g.length/2))+'">'+
  '<div class="rt-enc">'+icono+'<strong>'+titulo+'</strong>'+cuenta+sugerencia+'<span class="rt-target">Soltar en '+titulo+'</span></div>'+
  (g.length?'<div class="rt-lista" data-turno-lista="'+t+'">'+rtAvisos(g)+tarjetasTurno(g,abiertos)+'</div>':'')+'</div>'
 }).join('')+pendientesOtros(zona,abiertos);
 const otros=zona.querySelector('.rt-grupos');if(otros)otros.scrollTop=desplazado;
 zona.querySelectorAll('[data-turno-lista]').forEach(z=>{z.scrollTop=scroll.get(z.dataset.turnoLista)||0});
 if(foco||activo)buscarTarjeta(foco||activo,false)
}

function rutasActivas(){
 const rutas=lista.viajes.filter(w=>active(w)&&(!w.prueba||esCircuito(w)));
 return rutas.map(w=>'<button type="button" class="rt-ruta" data-a2="ver" data-k="'+esc(w.id)+'">'+ico(w.finalizado_en?'clipboard':'truck',20)+'<span><b>'+label(w)+'</b> · '+esc(w.finalizado_en?'Para rendir':w.estado==='Regreso'?(w.retorno_en?'Volviendo':'Paradas resueltas'):w.estado)+(w.avisos?' · '+w.avisos+' por revisar':'')+'</span><strong>'+w.terminadas+'/'+w.total+' · '+accionRuta(w)+' →</strong></button>').join('');
}
function mostrarHistorial(){
 const pasadas=lista.viajes.filter(w=>!w.prueba&&w.estado==='Rendido');
 const viejas=esPC()&&allowed('reparto.hojas')?(state.hojas||[]):[];
 const cuerpo=pasadas.map(w=>B('ver',label(w)+' · Rendido',w.id,'','soft')).join('')+
 (viejas.length?'<details><summary>Hojas anteriores</summary>'+viejas.map(v=>{
  const etiqueta=cortaDia(v.fecha||'')+' · '+v.cantidad+' pedidos';
  return allowed('reparto.hoja_copiar')?B('hoja',etiqueta+' · Copiar',v.id,'','soft'):small(etiqueta);
 }).join('')+'</details>':'');
 panel('Historial',cuerpo||small('Todavía no hay repartos cerrados.'))
}

function pendientesOtros(zona,abiertos){
 
 const grupos=new Map();
 for(const p of base())if(p.fecha!==fecha){
   const k=p.fecha||'';
   if(!grupos.has(k))grupos.set(k,[]);
   grupos.get(k).push(p)
 }
 if(!grupos.size)return '';
 const abierto=zona.querySelector('.rt-mas[open]');
 const fechaBase=new Date(lista.hoy+'T12:00:00');
 fechaBase.setDate(fechaBase.getDate()+1);
 const formato=k=>!k?'Sin fecha':k===lista.hoy?'Hoy':new Date(k+'T12:00:00').getTime()===fechaBase.getTime()?'Mañana · '+cortaDia(k):cortaDia(k);
 const prioridad=k=>!k?0:k>fecha?1:2;
 const dias=[...grupos.keys()].sort((a,b)=>prioridad(a)-prioridad(b)||a.localeCompare(b));
 const secciones=dias.map(k=>'<section data-carril="fecha:'+esc(k)+'"><h3>'+esc(formato(k))+'</h3><div class="rt-lista" data-turno-lista="dia-'+esc(k)+'">'+tarjetasTurno(grupos.get(k),abiertos)+'</div></section>').join('');
 return '<details class="rt-mas"'+(abierto?' open':'')+'><summary>'+rtIcon('calendar-days')+'Otros pedidos <b>'+base().filter(p=>p.fecha!==fecha).length+'</b>'+rtIcon('chevron-down')+'</summary><div class="rt-grupos">'+secciones+'</div></details>'
}
function calendarioSalida(){
 panel('Fecha de salida','<div class="rt-cal"><input type="date" id="vj-fecha" aria-label="Fecha de salida" value="'+esc(fecha)+'">'+(fecha!==lista.hoy?B('otroDia','Hoy',lista.hoy,'','soft'):'')+'</div>')
}
function cabeceraLista(){

 const activas=lista.viajes.filter(w=>active(w)&&(!w.prueba||esCircuito(w)));
 const v=activas[0];
 const acceso=!esOficina()||!v?'':activas.length===1?rtBoton('ver',(v.finalizado_en?'Rendir':v.estado)+' · '+v.terminadas+'/'+v.total,'truck',v.id,'rt-ok'):rtBoton('activas','En curso · '+activas.length,'truck','','rt-ok');
 const dia=fecha?new Date(fecha+'T12:00:00').toLocaleDateString('es-AR',{day:'numeric',month:'long'}):'';
 return '<div class="rt-tools">'+(esOficina()?rtBoton('calendario',(fecha===lista.hoy?'Hoy, ':'')+dia,'calendar-days','','rt-dia'):'<div class="rt-tt"><h2>Mis rutas</h2></div>')+
 '<div class="rt-herr">'+(lista.plan&&cel()?rtBoton('organizar','Organizar ruta','map','','rt-ok'):lista.plan?(organizar?rtBoton('finOrden','Volver','clipboard','','rt-sec'):rtBoton('previos','Preparar pedidos','box','','rt-ok')+(esTablet()?rtBoton('organizar','Organizar ruta','map','','rt-ok'):'')):'')+acceso+
 (esPC()||lista.viajes.some(w=>!w.prueba&&w.estado==='Rendido')?rtBoton('historial','Historial','history','','rt-sec'):'')+'</div></div>'
}
function rtDesplazar(el,lista){
 if(!el||!lista)return;
 const box=lista.getBoundingClientRect(),fila=el.getBoundingClientRect();
 if(fila.height>box.height||fila.top<box.top)lista.scrollTop+=fila.top-box.top-4;
 else if(fila.bottom>box.bottom)lista.scrollTop+=fila.bottom-box.bottom+4
}
function buscarTarjeta(k,animar=true){
 const card=rtCard(k);if(!card)return;
 const otros=card.closest('.rt-mas');if(otros)otros.open=true;
 rtDesplazar(card,card.closest('.rt-grupos')||card.closest('[data-turno-lista]'));
 card.querySelector('.rt-pick')?.focus({preventScroll:true});
 if(animar&&rtMovimiento())card.animate([{boxShadow:'var(--m-foco)'},{boxShadow:'var(--m-sombra-1)'}],{duration:780})
}
function mapaHTML(){
 return '<div class="rt-lugar"><div class="rm rt-plano"><div id="vj-map" aria-label="Mapa de pedidos"></div></div><div id="vj-orden"></div><span class="rt-sr" role="status" id="vj-voz-orden"></span></div>'
}
// Reorden local. Se confirma con Guardar orden o Confirmar ruta, nunca al soltar.
function datosOrden(p,habilitado){
 return habilitado?' data-orden="'+esc(p.pedido)+'" tabindex="0" title="Arrastrá para cambiar el orden" aria-keyshortcuts="ArrowUp ArrowDown" aria-label="'+esc(p.cliente)+' · Arrastrá o usá las teclas arriba y abajo"':''
}
function tramoOrden(k,calle){
 if(calle?(!ordenCalle||!puedeOrdenCalle()):(!enTablero()||!esOficina()))return;
 const orden=calle?ordenCalle:ids,j=orden.indexOf(k);
 if(j<0)return;
 let desde=0,hasta=orden.length-1;
 if(calle){
  const fijas=new Set(h.paradas.filter(paradaFija).map(p=>p.pedido));
  if(fijas.has(k))return;
  // Una parada iniciada nunca se cruza, incluso si hay huecos.
  desde=hasta=j;
  while(desde>0&&!fijas.has(orden[desde-1]))desde--;
  while(hasta+1<orden.length&&!fijas.has(orden[hasta+1]))hasta++
 }else if(editando)hasta-=cantidadFija(h);
 if(j>=desde&&j<=hasta&&desde<hasta)return {orden,j,desde,hasta}
}
function moverParada(fila,destino,teclado=false){
 const k=fila.dataset.orden,calle=!!fila.closest('.orden-calle');
 const tramo=tramoOrden(k,calle);
 if(!tramo||!fila.isConnected||busy||activeTab!=='reparto')return;
 const {orden,j,desde,hasta}=tramo;
 if(destino===j||destino<desde||destino>hasta)return;
 const contenedor=calle?ref('panel'):fila.parentElement,scroll=contenedor.scrollTop;
 orden.splice(j,1);orden.splice(destino,0,k);
 if(calle)dibujarOrdenCalle();
 else{
  origen='';
  if(!editando)carriles();
  darOrden();dibujarPlano()
 }
 const cont=calle?ref('panel'):editando?ref('revision'):ref('orden').querySelector('.rt-pasos');
 cont.scrollTop=scroll;
 const movida=[...cont.querySelectorAll('[data-orden]')].find(el=>el.dataset.orden===k);
 if(!movida)return;
 if(teclado)movida.focus({preventScroll:true});
 movida.scrollIntoView({block:'nearest',inline:'nearest'});
 if(rtMovimiento())movida.animate([{backgroundColor:'#dceaff'},{backgroundColor:getComputedStyle(movida).backgroundColor}],{duration:320});
 const voz=calle?ref('voz-calle'):ref('voz-orden');
 if(voz)voz.textContent='Parada '+(destino+1)+' de '+orden.length
}
function teclaOrden(e){
 if(arrastre||busy||!['ArrowUp','ArrowDown'].includes(e.key)||!e.target.matches('[data-orden]'))return;
 const fila=e.target,tramo=tramoOrden(fila.dataset.orden,!!fila.closest('.orden-calle'));
 if(!tramo)return;
 e.preventDefault();moverParada(fila,tramo.j+(e.key==='ArrowUp'?-1:1),true)
}
function iniciarOrden(e){
 const tactil=e.type==='touchstart';
 if(arrastre||busy||(tactil?e.touches.length!==1:e.pointerType==='touch'||!e.isPrimary||e.button!==0))return;
 const fila=e.target.closest('[data-orden]');
 if(!fila||e.target.closest('button,input,select,textarea,a,summary,label,[data-a2]'))return;
 const calle=!!fila.closest('.orden-calle'),tramo=tramoOrden(fila.dataset.orden,calle);
 if(!tramo)return;
 const {j,desde,hasta}=tramo,filas=[...fila.parentElement.children],caja=calle?ref('panel'):fila.parentElement;
 if(filas[j]!==fila)return;
 const inicio=tactil?e.touches[0]:e, g=arrastre={ordenando:true,id:e.pointerId};
 let rects,scroll,raf,espera,punto=inicio,destino=j;
 const moverVista=()=>{
  if(!fila.isConnected||!g.activo)return cancelar();
  const dy=punto.clientY-inicio.clientY+caja.scrollTop-scroll;
  const base=rects[j],altura=base.height;
  const y=Math.min(rects[hasta].bottom-altura,Math.max(rects[desde].top,base.top+dy));
  fila.style.transform='translateY('+(y-base.top)+'px)';
  let nuevo=j;
  while(nuevo<hasta&&y+altura>rects[nuevo+1].top+rects[nuevo+1].height/2)nuevo++;
  while(nuevo>desde&&y<rects[nuevo-1].top+rects[nuevo-1].height/2)nuevo--;
  if(nuevo!==destino){
   destino=nuevo;
   const salto=j<hasta?rects[j+1].top-base.top:base.bottom-rects[j-1].bottom;
   for(let n=desde;n<=hasta;n++){
    if(n===j)continue;
    const delta=n>=destino&&n<j?salto:n>j&&n<=destino?-salto:0;
    filas[n].style.transform=delta?'translateY('+delta+'px)':'';
    filas[n].firstElementChild.textContent=n+1+(delta?Math.sign(delta):0)
   }
   fila.firstElementChild.textContent=destino+1
  }
 };
 const autoScroll=()=>{
  if(!g.activo||!fila.isConnected)return cancelar();
  const box=caja.getBoundingClientRect(),arriba=Math.max(0,box.top+(calle?caja.querySelector('.cap').offsetHeight:0)),abajo=Math.min(innerHeight,box.bottom);
  const borde=Math.min(48,(abajo-arriba)*.25),y=punto.clientY;
  const distancia=y<arriba+borde?y-arriba-borde:y>abajo-borde?y-abajo+borde:0;
  if(distancia){
   caja.scrollTop+=Math.max(-16,Math.min(16,Math.round(distancia*.35)));
   moverVista()
  }
  if(g.activo)raf=requestAnimationFrame(autoScroll)
 };
 const activar=()=>{
  if(arrastre!==g||busy||!fila.isConnected)return cancelar();
  if(g.activo)return;posicion='';fila.parentElement.querySelector('.vj-origen')?.classList.remove('vj-origen');status('');g.activo=true;scroll=caja.scrollTop;
  rects=filas.map(el=>el.getBoundingClientRect());
  caja.classList.add('rt-ordenando');fila.classList.add('rt-elevada');
  if(!tactil)try{fila.setPointerCapture(g.id)}catch{}
  raf=requestAnimationFrame(autoScroll)
 };
 const mover=ev=>{
  if(tactil&&ev.touches.length!==1)return cancelar();
  if(!tactil&&ev.pointerId!==g.id)return;
  punto=tactil?ev.touches[0]:ev;
  if(!g.activo){
   if(Math.hypot(punto.clientX-inicio.clientX,punto.clientY-inicio.clientY)<6)return;
   if(tactil&&!e.target.closest('[data-orden] > b'))return cancelar();
   activar()
  }
  if(ev.cancelable)ev.preventDefault();
  if(g.activo)moverVista()
 };
 const terminar=ev=>{
  if(arrastre!==g||(!tactil&&ev&&ev.pointerId!==g.id))return;
  const confirmar=!!ev&&g.activo&&fila.isConnected;
  if(confirmar){
   if(tactil&&ev.cancelable)ev.preventDefault();
   punto=tactil?ev.changedTouches[0]:ev;
   moverVista()
  }
  arrastre=null;clearTimeout(espera);cancelAnimationFrame(raf);
  window.removeEventListener(tactil?'touchmove':'pointermove',mover,true);
  window.removeEventListener(tactil?'touchend':'pointerup',terminar,true);
  window.removeEventListener(tactil?'touchcancel':'pointercancel',cancelar,true);
  window.removeEventListener('keydown',escapa,true);
  window.removeEventListener('resize',cancelar);window.removeEventListener('blur',cancelar);
  document.removeEventListener('visibilitychange',cancelar);
  fila.removeEventListener('lostpointercapture',cancelar);
  if(!g.activo)return;
  g.activo=false;sinClic=true;setTimeout(()=>{sinClic=false},300);
  if(!tactil&&fila.hasPointerCapture(g.id))fila.releasePointerCapture(g.id);
  caja.classList.remove('rt-ordenando');fila.classList.remove('rt-elevada');
  filas.forEach((el,i)=>{el.style.transform='';el.firstElementChild.textContent=i+1});
  if(confirmar){
   const box=caja.getBoundingClientRect();
   if(punto.clientX>=box.left-30&&punto.clientX<=box.right+30)moverParada(fila,destino)
  }
 };
 const cancelar=g.cancelar=()=>terminar();
 const escapa=ev=>{if(ev.key==='Escape'){ev.preventDefault();cancelar()}};
 window.addEventListener(tactil?'touchmove':'pointermove',mover,{capture:true,passive:false});
 window.addEventListener(tactil?'touchend':'pointerup',terminar,true);
 window.addEventListener(tactil?'touchcancel':'pointercancel',cancelar,true);
 window.addEventListener('keydown',escapa,true);
 window.addEventListener('resize',cancelar);window.addEventListener('blur',cancelar);
 document.addEventListener('visibilitychange',cancelar);
 fila.addEventListener('lostpointercapture',cancelar);
 if(tactil&&!e.target.closest('[data-orden] > b'))espera=setTimeout(activar,210)
}
function darOrden() {
 const ped=seleccion(),r=ref('orden'),top=r.querySelector('.rt-pasos')?.scrollTop||0;
 const pasos=ped.map((p,j)=>'<div class="rt-paso"'+datosOrden(p,esOficina()&&ped.length>1)+'><b>'+(j+1)+'</b><span>'+esc(rotulo(p))+'</span>'+botonPinRuta(p)+
  (!editando?quitarParada('Quitar parada de '+rotulo(p),p.pedido):'')+'</div>').join('');
 const fijas=editando?cantidadFija(h):0,limite=ped.length-fijas;
 const cambios=(editando?nuevos:ped).filter(p=>!p.prueba&&p.fecha!==fecha);
 const sinPin=ped.filter(p=>!coord(p));
 const alerta=sinPin.length?'<div class="vj-fechas vj-sin-pin">Sin pin · '+sinPin.map(p=>esc(p.cliente)).join(', ')+'</div>':'';
 const avisoFecha=cambios.length?'<div class="vj-fechas">Entrega el '+cortaDia(fecha)+' · '+cambios.map(p=>esc(p.cliente)+' ('+(p.fecha?cortaDia(p.fecha):'sin fecha')+')').join(', ')+'</div>':'';
 const titulo=nuevos.length>1?'Sumar '+nuevos.length+' pedidos':nuevos.length?'Sumar en parada '+(ids.indexOf(nuevos[0].pedido)+1):editando?'Guardar orden':'Confirmar ruta';
 const arriba='<div class="rt-conf"><strong>Orden de entrega</strong>'+(organizar&&ped.length>1?'<small class="vj-hint">Arrastrá el número o tocá origen y destino</small>':'')+(!ped.some(p=>p.prueba)&&esOficina()&&!nuevos.length?rtBoton('agregarExtra','Agregar parada','plus','','rt-sec'):'')+(esOficina()&&!fijas&&ped.length>1&&ok('mapa.optimizar')?rtBoton('orden','Ordenar por tiempo','clock','','rt-sec'):'')+(!editando&&!ped.some(p=>p.extra||!!p.prueba!==!!ped[0].prueba)&&rutasAbiertas().length?B('elegirRuta','Sumar a ruta','','','soft sumar-ruta'):'')+(esOficina()?rtBoton('crear',titulo+(editando?'':' · '+ped.length),'check','','rt-ok'):'')+'</div>';
 r.innerHTML=!ped.length?(esOficina()?rtBoton('agregarExtra','Agregar parada','plus','','rt-sec'):'')+'<div class="rt-tip">'+rtIcon('map-pin')+(base().length?'Elegí pedidos para ver el recorrido.':'Sin pedidos para esta fecha.')+'</div>':
 arriba+alerta+avisoFecha+(fijas?small(fijas===1?'Carga iniciada · La última parada queda fija.':'Carga iniciada · Las últimas '+fijas+' paradas quedan fijas.'):'')+(origen?small(origen):'')+(!editando?'<div class="rt-pasos">'+pasos+'</div>':'');
 const scroll=r.querySelector('.rt-pasos');if(scroll)scroll.scrollTop=top;
 if(editando)ref('revision').innerHTML=ped.map((p,j)=>{
  const nueva=nuevos.some(n=>n.pedido===p.pedido);
  return '<div class="rt-revisar'+(nueva?' nueva':'')+'"'+datosOrden(p,esOficina()&&limite>1&&j<limite)+'><b>'+(j+1)+'</b><div>'+esc(rotulo(p))+
   small([p.extra?p.direccion:turno(p),nueva?'Nuevo':j>=limite?'Carga fija':''].filter(Boolean).join(' · '))+'</div>'+(p.extra?quitarParada('Quitar parada',p.pedido):botonPinRuta(p))+'</div>'
 }).join('');
}
function pulsarPin(pines){if(pines.length===1){const p=disponibles().find(t=>t.pedido===pines[0].pedido);if(p?.extra)return fichaExtra(p)}
 const grupo=pines.map(x=>disponibles().find(p=>p.pedido===x.pedido)).filter(Boolean);if(!grupo.length)return;
 if(busy||arrastre||!enTablero())return;
 if(grupo.length>1){
  panel('Pedidos en este punto',(grupo.some(repetido)?'<p class="vj-warn">Revisá si son dos pedidos o si uno se cargó dos veces.</p>':'')+grupo.map(alternativaPin).join(''));return
 }
 desdePin(grupo[0].pedido)
}
function desdePin(k){
 cerrarPanel();
 if(editando){ref('revision')?.children[ids.indexOf(k)]?.scrollIntoView({block:'nearest'});return}
 if(!ids.includes(k))elegirLibre(k);
 buscarTarjeta(k)
}
async function dibujarPlano(ajuste=false){
 const box=ref('map');if(!box)return;
 try{
  if(!mapa){
   await RepartoMapa.cargarLeaflet();
   if(!box.isConnected||!d||!enTablero()||ref('map')!==box)return;
   if(!mapa)mapa=RepartoMapa.mapaDePedidos(box,pulsarPin)
  }
  mapa.actualizar((editando?disponibles():seleccion()).filter(coord).map(p=>({...p,cliente:rotulo(p)})),ids,ajuste)
 }catch{if(box.isConnected&&!mapa)box.textContent='Mapa no disponible. Podés elegir las tarjetas.'}
}
function pintarTablero(keep=false,ajuste=false) {
 dibujarFuera();
 if(editando)indexarSemana();
 const tab=esOficina()&&!editando;
 if(editando){
  modo='crear';
  put('','<div class="rt-board rt-edicion"><div id="vj-revision"></div>'+mapaHTML()+'</div>',keep);
  ref('titulo').innerHTML=organizar?'Ordenar ruta':pasosPC();ref('titulo').closest('.vj-head').classList.add('pc-nav');darOrden();dibujarPlano(true);return
 }
 if(!tab&&esTablet()&&lista.plan){
 put('','<section class="vj-ipad-inicio"><div>'+act('previos','Preparar pedidos','box','','','blue')+act('organizar','Organizar ruta','map','','','pale')+'</div><div class="rt-rutas rt-personal">'+rutasActivas()+'</div>'+B('historial','Historial','','','soft')+'</section>',keep);return
 }
 if(!tab){
  put('',cartelesFinalizar()+cabeceraLista()+'<div class="rt-rutas rt-personal">'+(rutasActivas()||(lista.viajes.some(esCircuito)?'':small('Sin rutas en curso.')))+'</div>',keep);return
 }
 if(!keep||!ref('turnos'))put('','<div id="vj-feedback" role="status" class="rt-sr"></div><div id="vj-por-finalizar"></div><div class="rt-rutas" id="vj-rutas"></div><div class="rt-board"><div class="rt-pedidos"><div id="vj-cab"></div><div class="rt-turnos" id="vj-turnos"></div></div>'+mapaHTML()+'</div>',keep);
 const cab=cabeceraLista();if(ref('cab')._cab!==cab){ref('cab').innerHTML=cab;ref('cab')._cab=cab}
 const carteles=cartelesFinalizar();if((ref('por-finalizar')._html||'')!==carteles){ref('por-finalizar').innerHTML=carteles;ref('por-finalizar')._html=carteles}
 ref('rutas').hidden=true;
 ref('turnos').parentElement.classList.toggle('rt-demo',prueba);
 carriles();darOrden();dibujarPlano(ajuste)
}
function elegirLibre(k){
 if(!esOficina()||modo!=='lista'||!base().some(p=>p.pedido===k))return;
 if(ids.includes(k))ids=ids.filter(x=>x!==k);
 else {
 if(ids.length&&!!seleccion()[0]?.prueba!==!!base().find(p=>p.pedido===k)?.prueba){status('CLIENTE 1, 2 y 3 van juntos en una ruta separada para cuidar el stock.');return}
 ids.push(k)
 }
 origen='';
 const cards=d.querySelectorAll('article[data-libre]');
 for(const card of cards){
  const pos=ids.indexOf(card.dataset.libre)+1,b=card.querySelector('.rt-pick');if(card.dataset.libre!==k&&b.getAttribute('aria-pressed')==='false'&&!pos)continue;
  card.classList.toggle('rt-elegida',!!pos);b.setAttribute('aria-pressed',String(!!pos));b.querySelector('b').innerHTML=pos||rtIcon('plus');
  b.setAttribute('aria-label',(pos?'Quitar de la ruta a ':'Sumar a la ruta a ')+card.getAttribute('aria-label'))
 }
 darOrden();dibujarPlano();
 if(ids.includes(k))rtDesplazar(ref('orden').querySelectorAll('.rt-paso')[ids.indexOf(k)],ref('orden').querySelector('.rt-pasos'))
}
function crear(keep=false){pintarTablero(keep)}

function opcionesLibre(k) {
 const p=base().find(v=>v.pedido===k);if(!p||!esOficina())return;
 let html=(puedeTurno()?['manana','tarde']:[]).filter(t=>t!==p.turno).map(t=>B('otroTurno','Pasar a '+turno({turno:t}).toLowerCase(),k,t)).join('');
 
 panel(rotulo(p),'<label>Fecha de entrega<input type="date" id="vj-destino-fecha" value="'+esc(p.fecha||fecha)+'"></label>'+B('moverFecha','Guardar fecha',k)+B('moverFecha','Sin fecha',k,'sin','soft')+html)
}

function rtReubicar(p,t,rect){
 const prev=new Map([...ref('turnos').querySelectorAll('article[data-libre]')].map(el=>[el.dataset.libre,el.getBoundingClientRect()]));
 p.turno=t;
 carriles(p.pedido);darOrden();dibujarPlano();
 if(!rtMovimiento())return;
 for(const el of ref('turnos').querySelectorAll('article[data-libre]')){
  const movido=el.dataset.libre===p.pedido;
  const a=movido&&rect?rect:prev.get(el.dataset.libre), b=el.getBoundingClientRect();
  if(!a||!b.width||(!movido&&Math.abs(a.top-b.top)>260))continue;
  const dx=a.left-b.left,dy=a.top-b.top;
  if(Math.abs(dx)+Math.abs(dy)<2)continue;
  el.animate([{transform:'translate('+dx+'px,'+dy+'px)',opacity:movido ? .75 : 1},{transform:'none',opacity:1}],{duration:movido?220:170,easing:'cubic-bezier(.16,1,.3,1)'})
 }
}
async function cambiarTurno(k,t,rect) {
 const p=base().find(v=>v.pedido===k);
 if(!puedeTurno()||!p||modo!=='lista'||(p.turno===t&&p.fecha===fecha)||!['manana','tarde'].includes(t))return;
 if(!navigator.onLine)throw Error('Sin conexión. El turno no se cambió.');
 cerrarPanel();
 const anterior=p.turno||'', e=epoch,fechaPrevia=p.fecha||null,nuevoDia=fechaPrevia!==fecha;
 if(nuevoDia)p.fecha=fecha;
 movimientos++;rtReubicar(p,t,rect);
 const tarjeta=rtCard(k);
 tarjeta?.setAttribute('aria-busy','true');
 try{
  if(p.prueba&&nuevoDia)await rpc({a:'fechaLibre',k,fecha,fechaPrevia});
  const res=await rpc({a:nuevoDia&&!p.prueba?'moverDiaTurno':'turnoLibre',k,fecha:p.fecha||lista.hoy,fechaPrevia,turno:t,anterior,prueba:!!p.prueba});
  if(!res?.ok)throw Error('No se guardó el turno');
  movimientos++;
  if(!prueba){
   const fila=state.pedidos?.find(y=>y.id===k);
   if(fila){fila.turno=t;if(nuevoDia)fila.fechaEntrega=p.fecha}
   RepartoVivo.refrescar()
  }
  if(ref('feedback'))ref('feedback').textContent=rotulo(p)+' pasó a '+turno(p);
 }catch(error){
  if(e===epoch&&d&&modo==='lista'&&base().includes(p)){p.fecha=fechaPrevia;rtReubicar(p,anterior)}
  throw error
 }finally{
  tarjeta?.removeAttribute('aria-busy');
  if(e===epoch)invalidar()
 }
}
async function moverFecha(k,dia){
 const p=base().find(t=>t.pedido===k);
 if(!esOficina()||!p||modo!=='lista')return;
 cerrarPanel();if((p.fecha||null)===dia)return;
 const r=await rpc({a:'fechaLibre',k,fecha:dia,fechaPrevia:p.fecha||null});
 if(!r?.ok)throw Error('No se pudo mover el pedido');
 movimientos++;
 p.fecha=dia;ids=ids.filter(id=>id!==k);
 const fila=state.pedidos?.find(t=>t.id===k);if(fila)fila.fechaEntrega=dia;
 carriles();darOrden();dibujarPlano();invalidar();window.RepartoVivo?.refrescar?.()
}
function rtDestino(x,y){
 const el=document.elementFromPoint(x,y)?.closest('[data-carril]');
 return el&&ref('turnos')?.contains(el)&&el.dataset.carril&&el.dataset.carril!==arrastre?.origen?el:null
}
function soltar(e){
 const g=arrastre;if(!g||(e&&g.id!==e.pointerId))return;
 if(g.ordenando)return g.cancelar();
 const destino=g.copia&&e?.type==='pointerup'&&activeTab==='reparto'&&modo==='lista'?rtDestino(e.clientX,e.clientY):null;
 const t=destino?.dataset.carril;
 const rect=g.copia?.getBoundingClientRect();
 arrastre=null;
 g.quitar();
 if(!g.copia)return;
 sinClic=true;
 if(t&&!busy)run(()=>t.startsWith('fecha:')?moverFecha(g.k,t.slice(6)||null):cambiarTurno(g.k,t,rect));
 else{
  const el=g.card;
  if(el.isConnected&&rtMovimiento()){
   const r=el.getBoundingClientRect();
   el.animate([{transform:'translate('+(rect.x-r.x)+'px,'+(rect.y-r.y)+'px)',opacity:.7},{transform:'none',opacity:1}],{duration:175,easing:'ease-out'})
  }
  invalidar()
 }
}
function arrastrar(e){
 if(e.isPrimary)sinClic=false;
 if(arrastre||busy||modo!=='lista'||!lista||!puedeTurno()||e.button!==0||!e.isPrimary)return;
 const card=e.target.closest('article[data-libre]');
 if(!card||e.target.closest('summary,a,input,select,textarea,button:not(.rt-pick)'))return;
 const g=arrastre={card,k:card.dataset.libre,id:e.pointerId,origen:card.closest('[data-carril]')?.dataset.carril||''};
 const touch=e.pointerType==='touch';
 let pulsado=false;
 const activar=()=>{
  if(arrastre!==g||!card.isConnected||busy||activeTab!=='reparto'||modo!=='lista')return false;
  const r=card.getBoundingClientRect();
  g.dx=e.clientX-r.left;g.dy=e.clientY-r.top;
  const copia=g.copia=card.cloneNode(true);
  copia.removeAttribute('data-libre');copia.removeAttribute('aria-label');
  copia.querySelectorAll('[data-a2]').forEach(el=>el.removeAttribute('data-a2'));
  copia.setAttribute('aria-hidden','true');copia.inert=true;
  copia.classList.add('rt-fantasma');copia.dataset.color=g.origen||'sin';
  copia.style.width=r.width+'px';
  copia.style.transform='translate3d('+r.left+'px,'+r.top+'px,0)';
  d.appendChild(copia);
  card.classList.add('rt-origen');d.classList.add('rt-moviendo');
  try{card.setPointerCapture(g.id)}catch{}
  return true
 };
 const cancelar=()=>soltar();
 const posicion=(x,y)=>{
  if(!g.copia)return;
  g.copia.style.transform='translate3d('+(x-g.dx)+'px,'+(y-g.dy)+'px,0)';
  const col=rtDestino(x,y);
  if(g.sobre!==col){
   g.sobre?.classList.remove('rt-sobre');g.sobre=col;
   col?.classList.add('rt-sobre')
  }
 };
 const mover=v=>{
  if(v.pointerId!==g.id)return;
  if(!g.copia){
   if(Math.hypot(v.clientX-e.clientX,v.clientY-e.clientY)<(touch?10:6))return;
   if(touch&&!pulsado&&Math.abs(v.clientY-e.clientY)>Math.abs(v.clientX-e.clientX))return cancelar();
   if(!activar())return cancelar()
  }
  if(v.cancelable)v.preventDefault();
  posicion(v.clientX,v.clientY)
 };
 const espera=touch?setTimeout(()=>{pulsado=true;if(!g.copia)activar()},245):null;
 const gesto=ev=>{if(g.copia&&ev.cancelable)ev.preventDefault()};
 const perdido=ev=>{if(ev.pointerId===g.id&&ev.target===card)cancelar()};
 const escapa=v=>{if(v.key==='Escape')cancelar()};
 g.quitar=()=>{
  clearTimeout(espera);
  window.removeEventListener('pointermove',mover);
  window.removeEventListener('pointerup',soltar,true);window.removeEventListener('pointercancel',soltar,true);
  window.removeEventListener('blur',cancelar);window.removeEventListener('resize',cancelar);
  window.removeEventListener('keydown',escapa);document.removeEventListener('visibilitychange',cancelar);
  card.removeEventListener('lostpointercapture',perdido);
  if(touch)window.removeEventListener('touchmove',gesto,true);
  if(card.hasPointerCapture(g.id))card.releasePointerCapture(g.id);
  g.copia?.remove();card.classList.remove('rt-origen');g.sobre?.classList.remove('rt-sobre');d?.classList.remove('rt-moviendo')
 };
 window.addEventListener('pointermove',mover,{passive:false});window.addEventListener('pointerup',soltar,true);
 window.addEventListener('pointercancel',soltar,true);window.addEventListener('blur',cancelar);
 window.addEventListener('keydown',escapa);window.addEventListener('resize',cancelar);
 document.addEventListener('visibilitychange',cancelar);card.addEventListener('lostpointercapture',perdido);
 if(touch)window.addEventListener('touchmove',gesto,{passive:false,capture:true})
}
async function diaTablero(dia){
 cerrarPanel();
 const res=await rpc({a:'lista',fecha:dia});
 fecha=dia;fechaElegida=dia!==res.hoy;origen='';lista=res;ids=ids.filter(k=>base().some(p=>p.pedido===k));
 pintarTablero(true,true)
}
async function verEnTablero(k,fechaPedido){
 prueba=false;pendienteFoco=k;
 if(activeTab!=='reparto')goTab('reparto');
 if(!d)return;
 const inicial=d;
 const buscar=()=>{if(d!==inicial||activeTab!=='reparto'||pendienteFoco!==k)return;
  if(busy){setTimeout(buscar,100);return}
  pendienteFoco='';
  run(async()=>{
   const dia=fechaPedido||lista?.hoy;
   fecha=dia||'';fechaElegida=dia&&dia!==lista?.hoy;
   await listado();
   if(esOficina()&&base().some(p=>p.pedido===k)){buscarTarjeta(k);return}
   if(!lista)return;
   for(const w of lista.viajes.filter(w=>active(w)&&(!w.prueba||esCircuito(w)))){
    const r=await rpc({a:'detalle',v:w.id});
    if(r?.paradas.some(p=>p.pedido===k)){await detalle(w.id,false,r);if(esPC()&&h?.estado==='Preparando'){ficha=k;pintar()}return}
   }
  })
 };buscar()
}
const done=(p,key)=>p.items.length>0&&p.items.every(t=>p[key]?.[t.id]);
const cobro=p=>p.pagado?'No cobrar':!p.instruccion?'Sin indicación de cobro':p.instruccion==='Cobrar'?'Cobrar':'No cobrar';
const consigna=p=>'<p class="vj-pay">'+esc(cobro(p))+'</p>';
const alertas=p=>p.incidencia?'<p class="vj-warn">'+esc(p.incidencia)+'</p>'+(lista.oficina?B('resolver','Resolví el problema',p.pedido):''):'';

// Guía de trabajo. La etapa y el próximo producto siempre salen del viaje confirmado.
const ico=(key,size=24)=>{
 const paths={
 camera:'M3 7h4l2-3h6l2 3h4q1 0 1 1v11q0 1-1 1H3q-1 0-1-1V8q0-1 1-1 M16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0',
 check:'m4 12 5 5L20 6', problem:'M10.4 4a1.8 1.8 0 0 1 3.2 0l8 14q1 2-1.6 2H4q-2.6 0-1.6-2Z M12 9v4m0 3v.2',
 map:'m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3ZM9 2v17m6-14v17',
 pin:'M20 10q0 5-8 12Q4 15 4 10a8 8 0 0 1 16 0 M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
 cold:'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l4-1-1-4m10 14-1-4 4-1M4 14l4 1-1 4M17 5l-1 4 4 1',
 box:'m3 6 9-4 9 4v12l-9 4-9-4ZM3 6l9 5 9-5m-9 5v11M7 4l10 5',
 truck:'M2 17V5h13v12H8m-6 0h2m11-9h4l3 5v4h-2m-4 0h-1M8 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0m12 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 arrow:'M4 12h16m-7-7 7 7-7 7',back:'M20 12H4m7 7-7-7 7-7',
 nav:'M21 3 3 10l8 3 3 8Z',flag:'M5 22V4q4-3 8-1t7 0v11q-3 2-7 0t-8 1',
 clipboard:'M8 5H5v17h14V5h-3M9 2h6v5H9Zm-1 12 3 3 5-6',close:'m6 6 12 12M6 18 18 6',time:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M12 6v6l4 2',
 money:'M2 5h20v14H2ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0M5 12h.2m13.6 0h.2',
 reload:'M20 4v6h-6m6 0a8.5 8.5 0 1 0 0 6'
 };
 return '<svg width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+paths[key]+'"/></svg>'
};
const act=(a,t,icon,k='',i='',style='go')=>'<button type="button" class="accion '+style+'" data-a2="'+esc(a)+'" data-k="'+esc(k)+'" data-i="'+esc(i)+'">'+ico(icon)+'<span>'+esc(t)+'</span></button>';
const fotoBtn=(p,f,t,i='',style='blue')=>ok('reparto.foto')?'<label class="accion take '+style+'">'+ico('camera')+esc(t)+'<input aria-label="'+esc(t)+'" type="file" accept="image/*" capture="environment" data-f="'+f+'" data-i="'+esc(i)+'" data-k="'+esc(p.pedido)+'"></label>':'';
const allowed=k=>window.PuestosMarcial?.accion?window.PuestosMarcial.accion(k)===true:ok(k);
const verMapa=()=>cel()&&!h.finalizado_en&&['En la calle','Regreso'].includes(h.estado)&&allowed('reparto.ruta')&&(lista.plan||allowed('reparto.mi_ruta')||allowed('reparto.cargar'));
const puedeVolver=()=>allowed('reparto.ruta')&&allowed('reparto.volver');
const vuelta=()=>({cliente:'Marcial',direccion:'Depósito',geo:[RepartoMapa.origen.latitud,RepartoMapa.origen.longitud]});
const ir=(p,label='Cómo llegar')=>{
 const dest=coord(p)?p.geo.join(','):p.direccion;
 return !dest?small('Sin ubicación. Consultá a oficina.'):'<a class="accion blue" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(dest)+'">'+ico('nav')+esc(label)+'</a>'
};
let visor=null;
function cerrarPanel(){
 if(arrastre?.ordenando)arrastre.cancelar();
 visor?.remove();visor=null;const panel=ref('panel');if(panel){if(panel.open)panel.close();panel.remove()}
}
const quitarEntrega=(p,f)=>p[f]&&allowed('reparto.quitar_foto')?act('quitarEntrega',f==='foto'?'Eliminar foto de entrega':'Eliminar comprobante','close',p.pedido,f,'pale'):'';
function panel(t,body){
 cerrarPanel();
 const dlg=document.createElement('dialog');dlg.id='vj-panel';dlg.setAttribute('aria-labelledby','vj-panel-t');
 dlg.innerHTML='<div class="cap"><h2 id="vj-panel-t">'+esc(t)+'</h2>'+'<button type="button" aria-label="Cerrar" class="roja" data-a2="cerrar">'+ico('close')+'</button>'+'</div><div id="vj-dialog-error" role="alert" hidden></div><div class="panel-body">'+body+'</div>';
 d.append(dlg);dlg.oncancel=e=>{e.preventDefault();cerrarPanel()};
 dlg.showModal();return dlg
}
async function mapaRuta(ps,box,grande=false){
 if(!box||!verMapa())return;
 const viaje=h.id,actual=ps.find(p=>!p.resultado),pts=ps.filter(coord),dep=vuelta();
 try{
 await RepartoMapa.cargarLeaflet();
 if(!box.isConnected||viaje!==h?.id)return;
 const L=window.L,m=L.map(box,{scrollWheelZoom:false,zoomControl:grande,dragging:grande,touchZoom:grande,doubleClickZoom:grande,keyboard:grande});
 if(grande)visor=m;else mapa=m;
 const vigente=()=>box.isConnected&&viaje===h?.id&&(grande?visor:mapa)===m;
 box.classList.add('rt-cartografia');
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
 const marker=(p,kind)=>{
 const sp=document.createElement('span');sp.textContent=p.cliente+' · '+p.direccion;
 const icon=p===dep?L.divIcon({className:'marca-vj base',html:'M',iconSize:[30,30]}):RepartoMapa.pinEstado(p.resultado==='Entregado'?'entregado':'pendiente',p.resultado==='Entregado'?0:Number(p.pos)).icon;
 const mk=L.marker(p.geo,{icon,title:p.cliente,zIndexOffset:kind==='actual'?600:0}).addTo(m).bindTooltip(sp);
 if(grande)RepartoMapa.entradaPin(mk.getElement()?.querySelector('.rm-pin'),Math.min(480,55*(p.pos||0)))
 };
 marker(dep,actual?'base':'actual');
 pts.forEach(p=>marker(p,p.resultado?'pasada':p===actual?'actual':'pend'));
 const puntos=[dep,...pts,dep],fit=coords=>m.fitBounds(coords,{padding:[28,28],maxZoom:16});
 const parcial=actual&&coord(actual)&&!grande;
 fit(parcial?[actual.geo]:puntos.map(p=>p.geo));
 if(!grande||pts.length!==ps.length||!pts.length)return;
 if(vigente())RepartoMapa.recorrido(m)(puntos.map(p=>p.geo),pts.map(p=>p.resultado==='Entregado'));
 }catch{if(box.isConnected&&!box.querySelector('.leaflet-pane'))box.textContent='Mapa sin conexión. Las direcciones siguen disponibles.'}
}
const puedeOrdenCalle=()=>(verMapa()||esOficina()&&allowed('reparto.ruta'))&&h.estado==='En la calle'&&(!!lista?.orden_calle||allowed('reparto.mi_ruta')&&allowed('reparto.llegar'));
const paradaFija=p=>!!(p.resultado||p.llegada||Object.keys(p.bajas||{}).length);
let ordenCalle=null;
function editarOrdenCalle(){
 if(!puedeOrdenCalle())return;
 ordenCalle=h.paradas.map(p=>p.pedido);
 panel('Cambiar orden de entrega','<div id="vj-orden-calle"></div><span class="rt-sr" role="status" id="vj-voz-calle"></span>');
 dibujarOrdenCalle()
}
function dibujarOrdenCalle(){
 const ps=ordenCalle.map(k=>h.paradas.find(p=>p.pedido===k));
 if(ps.some(p=>!p))throw Error('La ruta cambió. Volvé a abrir Mi ruta.');
 ref('orden-calle').innerHTML='<p class="vj-warn">La camioneta ya está cargada. '+(cel()?'Revisá que puedas retirar la mercadería en este orden.':'Fijate que se pueda sacar la mercadería en este orden. Al repartidor le aparece en el celular apenas tenga señal.')+'</p><ol class="itinerario orden-calle">'+ps.map((p,j)=>{
  const fija=paradaFija(p);
  const libre=!fija&&((j>0&&!paradaFija(ps[j-1]))||(j<ps.length-1&&!paradaFija(ps[j+1])));
  return '<li'+datosOrden(p,libre)+'><span class="n">'+(j+1)+'</span><div class="nombre"><b>'+esc(p.cliente)+'</b>'+small(fija?(comoQuedo(p)||'Entrega iniciada'):p.direccion||'Pendiente')+'</div></li>'
 }).join('')+'</ol>'+act('guardarOrdenCalle','Guardar nuevo orden','check')+act(esPC()?'cerrar':'miRuta','Cancelar','back','','','pale')
}
const porEntregar=w=>w.paradas.filter(p=>!p.resultado).map(p=>p.pedido);
const sigue=w=>w?.paradas.find(p=>!p.resultado);
async function guardarOrdenCalle(){
 if(!puedeOrdenCalle()||!ordenCalle)return;
 if(ordenCalle.every((k,j)=>k===h.paradas[j].pedido))return cel()?miRuta():cerrarPanel();
 const antes=h,ids=[...ordenCalle],va=sigue(h),nueva=h.paradas.find(p=>p.pedido===ids.find(k=>!h.paradas.find(p=>p.pedido===k).resultado));
 if(!confirm(cel()?'¿Confirmás que podés acceder a la mercadería en el nuevo orden? Las entregas iniciadas o completadas quedan fijas.':
  va!==nueva?'El repartidor puede estar yendo a '+va.cliente+'. Con este cambio sigue '+nueva.cliente+': conviene avisarle. ¿Guardar el orden nuevo?':
  '¿Guardar el orden nuevo? Al repartidor le aparece en el celular.'))return;
 cerrarPanel();ordenCalle=null;
 try{await enviarOrden(ids)}
 catch(err){
  if(!/viaje cambió|no se pueden mover|repiten pedidos|no está en la calle/i.test(err.message||''))throw err;
  await detalle(antes.id,true);
  throw Error(!h||h.estado!=='En la calle'?'La ruta ya no está en la calle.':mismoOrden(antes,h)?'El repartidor avanzó mientras tanto. Mirá cómo quedó y volvé a cambiar el orden.':
   'Otra persona cambió el orden recién. Mirá cómo quedó y, si hace falta, volvé a cambiarlo.')
 }
 return miRuta()
}
// Quien cambia el orden ya lo conoce: a ese equipo no se le avisa.
async function enviarOrden(ids){
 const previo=ordenVisto;
 if(cel())recordarOrden(h.id,ids);
 try{await enviar({a:'ordenarCalle',ids,carga_confirmada:'si'})}
 catch(err){if(previo)recordarOrden(previo.v,previo.ks);throw err}
}
const mismoOrden=(a,b)=>{const ks=porEntregar(b);return JSON.stringify(porEntregar(a).filter(k=>ks.includes(k)))===JSON.stringify(ks)};
// El último orden que vio el repartidor. Queda en el equipo: sirve aunque la app se haya cerrado o estuviera sin señal.
let ordenVisto=null;
const claveOrden=()=>'vj-orden:'+user;
function recordarOrden(v,ks){
 ordenVisto={v,ks};
 try{localStorage.setItem(claveOrden(),JSON.stringify(ordenVisto))}catch{}
}
function avisoOrden(){
 if(!cel()||h?.estado!=='En la calle')return '';
 try{ordenVisto=JSON.parse(localStorage.getItem(claveOrden()))||ordenVisto}catch{}
 const ahora=porEntregar(h),antes=ordenVisto?.v===h.id?ordenVisto.ks.filter(k=>ahora.includes(k)):[];
 if(JSON.stringify(antes)===JSON.stringify(ahora.filter(k=>antes.includes(k)))){
  if(JSON.stringify(ordenVisto)!==JSON.stringify({v:h.id,ks:ahora}))recordarOrden(h.id,ahora);
  return ''
 }
 const nombre=k=>h.paradas.find(p=>p.pedido===k).cliente,otra=antes[0]!==ahora[0];
 return '<div><span><b>Cambiaron el orden de entrega.</b> '+esc(otra?'Ahora sigue '+nombre(ahora[0])+'.':'Seguís con '+nombre(ahora[0])+(ahora[1]?' y después va '+nombre(ahora[1]):'')+'.')+'</span>'+
  B('ordenVisto','Entendido','','','soft')+(otra&&puedeEstar(antes[0])?B('yaEstoy','Ya estoy en '+nombre(antes[0]),antes[0],'','soft'):'')+'</div>'
}
// El repartidor manda sobre la puerta en la que está: si le cambiaron el orden en el camino, no se frena.
const puedeEstar=k=>puedeOrdenCalle()&&allowed('reparto.llegar')&&!paradaFija(sigue(h))&&h.paradas.some(p=>p.pedido===k&&!paradaFija(p));
async function yaEstoy(k){
 if(!puedeEstar(k))throw Error('Revisá la próxima parada.');
 const ids=h.paradas.map(p=>p.pedido).filter(q=>q!==k);
 ids.splice(ids.indexOf(sigue(h).pedido),0,k);
 if(sigue(h).pedido!==k)await enviarOrden(ids);
 return enviar({a:'llegue',k})
}
async function llegar(k){
 try{return await enviar({a:'llegue',k})}
 catch(err){
  if(!/próxima parada/i.test(err.message||''))throw err;
  const p=h.paradas.find(q=>q.pedido===k);
  await detalle(h.id,true);
  if(h.estado!=='En la calle'||!p||!puedeEstar(k))throw err;
  panel('Cambiaron el orden','<p>Ahora sigue <b>'+esc(sigue(h).cliente)+'</b>. ¿Ya estás en '+esc(p.cliente)+'?</p>'+
   act('yaEstoy','Sí, estoy en '+p.cliente,'pin',k)+act('cerrar','No, voy a '+sigue(h).cliente,'nav','','','pale'))
 }
}
function miRuta(){
 if(!verMapa())return;
 const ps=h.paradas,sig=ps.find(p=>!p.resultado),en=h.estado==='En la calle';
 const r=ps.map(p=>'<li class="'+(p===sig?'vigente':p.resultado?'hecha':'')+'">'+order(p)+'<div><b>'+esc(p.cliente)+'</b>'+small(p.direccion||'Sin dirección')+small((comoQuedo(p)|| (p===sig?en?'Parada actual':'Primera entrega':'Pendiente'))+(!coord(p)?' · Sin pin':''))+'</div></li>').join('');
 panel('Mi ruta · '+ps.filter(p=>p.resultado).length+' de '+ps.length,
 '<div id="vj-grande" class="visor"></div>'+(!ps.every(coord)?small('El mapa muestra solo paradas con ubicación confirmada.'):'')+
 (en&&sig?ir(sig,'Ir a la parada '+sig.pos):h.estado==='Regreso'&&!h.finalizado_en?ir(vuelta()):'')+
 (puedeOrdenCalle()&&ps.filter(p=>!paradaFija(p)).length>1?act('editarOrdenCalle','Cambiar orden','reload','','','pale'):'')+
 '<ol class="itinerario">'+r+'<li>'+ico('flag')+'<b>Regreso a Marcial</b></li></ol>');
 mapaRuta(ps,ref('grande'),true)
}
function guia(icon,sector,titulo,contenido,num='',tone=''){
 return '<div class="guia '+tone+'"><div class="zona"><span>'+ico(icon,23)+esc(sector)+'</span><b>'+esc(num)+'</b></div><div class="tarea"><h2 aria-live="polite">'+esc(titulo)+'</h2>'+contenido+'</div></div>'
}
function mercaderia(p,t){
 return '<div class="destino">'+ico('pin',21)+'<span>'+esc(p.cliente)+'</span></div><div class="mercaderia"><b>'+esc(medida(t.cantidad,t.medida))+'</b><div>'+esc(t.producto)+'</div>'+(t.detalle?'<em>'+esc(t.detalle)+'</em>':'')+(t.sustituto_de?'<em>En lugar de '+esc(t.sustituto_de)+'</em>':'')+(t.peso&&t.medida!=='kg'?'<em>'+esc(t.peso)+' kg</em>':'')+'</div>'
}
const aviso=(p)=>ok('reparto.faltante')||(!h.prueba&&ok('reparto.armado'))?act('problema','Informar problema','problem',p.pedido,'','amber'):'';

const remitido=t=>t.falta&&t.enviado!=null?Number(t.enviado):Number(t.cantidad);
const fotosDe=t=>[...(t.imagenes||[]),...(t.subfotos||[])];
const nombreNegocio=p=>'<div class="destino">'+esc(p.cliente)+'</div>';
const diferenciaArmado=t=>{
 if(!t.falta)return '';
 const n=Number((Number(t.cantidad)-remitido(t)).toFixed(3));
 return '<div class="diferencia">'+(n===1?'Falta ':'Faltan ')+esc(medida(n,t.medida))+' de '+esc(t.producto)+(t.sustituto?' · Sustituto · '+esc(medida(t.sustituto_cantidad,t.sustituto_medida))+' de '+esc(t.sustituto):' · Sin sustituto')+'</div>'
};
const paraRemito=t=>!t.falta?desc(t):desc({...t,cantidad:remitido(t)})+(t.sustituto?'<br>'+desc({cantidad:t.sustituto_cantidad,medida:t.sustituto_medida,producto:t.sustituto,peso:t.sustituto_peso}):'')+small('Pedido original · '+medida(t.cantidad,t.medida)+' de '+t.producto+' · Faltante sin cubrir '+medida(Number((t.cantidad-remitido(t)-Number(t.sustituye||0)).toFixed(3)),t.medida));
const revisarFotos=(p,t)=>allowed('reparto.ver_foto')&&fotosDe(t).length?act('galeria','Ver fotos ('+fotosDe(t).length+')','camera',p.pedido,t.id,'pale'):'';
async function galeria(k='',i=''){
 if(!allowed('reparto.ver_foto'))return;
 const registros=h.paradas.filter(p=>!k||p.pedido===k).flatMap(p=>p.tareas.filter(t=>!i||i===t.id).flatMap(t=>[
 ...(t.imagenes||[]).map(path=>({path,p,i:t.id,cliente:p.cliente,prod:t.producto})),
 ...(t.subfotos||[]).map(path=>({path,p,i:t.id,cliente:p.cliente,sub:true,prod:t.sustituto+' · Sustituto'}))
 ]));
 const dlg=panel('Fotos del armado',registros.map(({path,cliente,prod,p,i,sub},j)=>'<figure><figcaption><b>'+esc(cliente)+'</b><br>'+esc(prod)+'</figcaption><div id="vj-img'+j+'">'+small(path==='simulada'?'Foto simulada · Sin imagen real':'Cargando foto…')+'</div>'+
 (!h.prueba&&h.estado==='Preparando'&&allowed('reparto.quitar_foto')&&!p.remito&&!p.lineas&&!Object.keys(p.cargas||{}).length&&!Object.keys(p.controles||{}).length?
 '<button type="button" class="accion pale" style="color:#b42318" data-a2="quitarFoto" data-path="'+esc(path)+'" data-k="'+esc(p.pedido)+'" data-i="'+esc(i)+'" data-sub="'+(sub?'1':'0')+'">Eliminar foto</button>':'')+'</figure>').join('')||small('Todavía no hay fotos.'));
 const locales=new Map((cola?.pendientes()||[]).filter(r=>r.x.archivo).map(r=>[r.x.archivo,r.id]));
 for(const [j,f] of registros.entries()){
  if(!locales.has(f.path))continue;
  const blob=await cola.foto(locales.get(f.path));
  if(!dlg.isConnected)return;
  const tile=ref('img'+j);
  if(!blob){tile.textContent='Volvé a abrir la galería para actualizar.';continue}
  const img=new Image(),url=URL.createObjectURL(blob);img.alt=f.prod;
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);img.src=url;tile.replaceChildren(img)
 }
 const archivos=[...new Set(registros.map(f=>f.path).filter(f=>f&&f!=='simulada'&&!locales.has(f)))];
 if(!archivos.length)return;
 const {data,error}=await sb.storage.from(h.prueba?'marcial-viajes':'preparacion').createSignedUrls(archivos,600);
 if(!dlg.isConnected)return;
 const urls=new Map((data||[]).filter(x=>x.signedUrl).map(x=>[x.path,x.signedUrl]));
 registros.forEach(({path,prod},j)=>{
 if(path==='simulada'||locales.has(path))return;
 const tile=ref('img'+j),url=urls.get(path);
 if(!url||error){tile.textContent='Foto no disponible. Revisá la conexión o el permiso.';return}
 const img=new Image();img.alt=prod;img.loading='lazy';img.onerror=()=>{tile.textContent='No se pudo cargar la foto. Volvé a abrir la galería.'};img.src=url;tile.replaceChildren(img)
 })
}
function ajuste(p,t,sub){
 const max=Number(t.cantidad),falta=Number((max-remitido(t)).toFixed(3))||max;
 const campo=(id,label,v)=>'<label>'+esc(label)+'<input id="vj-'+id+'" inputmode="decimal" value="'+esc(v)+'"></label>';
 const opciones=['unidad','kg','caja','tira'].map(m=>'<option '+(m===(t.sustituto_medida||unidad(t.medida,1))?'selected':'')+'>'+m+'</option>').join('');
 const prods=(state.products||[]).filter(x=>x.act!==false&&x.n!==t.producto).map(x=>'<option value="'+esc(x.n)+'"></option>').join('');
 const cambia=sub?'<label>Producto sustituto<input list="vj-productos" autocomplete="off" id="vj-sub" maxlength="160" placeholder="Buscá o escribí el producto" value="'+esc(t.sustituto||'')+'"></label><datalist id="vj-productos">'+prods+'</datalist>'+
 '<div class="par-ajuste">'+campo('subcant','Cantidad a enviar',t.sustituto_cantidad||falta)+'<label>Medida<select id="vj-submed">'+opciones+'</select></label></div>'+
 campo('cubre','Cuánto reemplaza del original ('+t.medida+')',t.sustituye||falta):'';
 panel(sub?'Producto sustituto':'Producto faltante',nombreNegocio(p)+line(desc(t))+
 campo('faltan','Cuánto falta ('+t.medida+')',falta)+'<div id="vj-resto">'+small('Enviás '+medida(Number((max-falta).toFixed(3)),t.medida)+' del original')+'</div>'+cambia+
 (fotosDe(t).length?small('Si cambiás un producto o su cantidad, volvé a fotografiarlo.'):'')+
 act('ajustar',sub?'Guardar sustituto':'Guardar faltante sin sustituto','check',p.pedido,t.id)+
 (t.falta?act('completo','Volver al pedido original','reload',p.pedido,t.id,'pale'):''));
 ref('faltan').oninput=()=>{
 const n=Number(ref('faltan').value.replace(',','.'));
 ref('resto').textContent=n>0&&n<=max?'Enviás '+medida(Number((max-n).toFixed(3)),t.medida)+' del original':'Indicá cuánto falta, hasta '+max;
 if(sub){ref('cubre').value=n||'';ref('subcant').value=n||''}
 }
}

function historialArmado(ps){
 const rutas=new Map(ps.map(p=>[p.pedido,p]));
 return (h.separados||[]).map(([k,i])=>{const p=rutas.get(k);return {p,t:p?.tareas.find(t=>t.id===i)}}).filter(x=>x.t?.hecho)
}
const coincideTarea=(x,y)=>x?.p?.pedido===y?.[0]&&x?.t?.id===y?.[1];
const pasoAnterior=(ps,idx=0)=>{
 const x=historialArmado(ps)[idx];
 return x?act('verPreparado','Anterior','back',x.p.pedido,x.t.id,'pale atras-producto'):''
};
function yaPreparado(ps,hist,j){
 const {p,t}=hist[j],ultimo=j===0,sig=hist[j-1];
 const tipo=t.zona==='Frío'?'frio':t.zona==='Freezer'?'freezer':'secos';
 return guia('check',t.zona+' · Preparado','Producto anterior',
 (remitido(t)>0?mercaderia(p,{...t,cantidad:remitido(t)}):nombreNegocio(p))+diferenciaArmado(t)+revisarFotos(p,t)+
 (!p.lineas&&!p.incidencia&&ok('reparto.armado')&&ok('reparto.separar')?act('reabrirProducto',p.remito?'Corregir y revisar remito':'Corregir producto','reload',p.pedido,t.id,'amber'):'')+
 '<div class="secundarias avance-armado">'+pasoAnterior(ps,j+1)+act('verPreparado','Siguiente','arrow',ultimo?'':sig.p.pedido,ultimo?'':sig.t.id)+'</div>',
 (hist.length-j)+' / '+hist.length,tipo)
}
// Las posiciones de entrega pueden variar mientras hay un producto en la balanza.
let focoArmado=null;
const claveArmado=()=>JSON.stringify(['armando',user,h.id]);
function recordarArmado(x,abierto){
 const clave=claveArmado();
 focoArmado=x?{clave,k:x.p.pedido,i:x.t.id,zona:x.t.zona,abierto}:null;
 try{if(x)sessionStorage.setItem(clave,JSON.stringify(focoArmado));else sessionStorage.removeItem(clave)}catch{}
}
function elegirTarea(pend){
 const clave=claveArmado();
 if(focoArmado?.clave!==clave){
  focoArmado=null;
  try{focoArmado=JSON.parse(sessionStorage.getItem(clave))}catch{}
 }
 const correccion=pend.find(x=>coincideTarea(x,enCorreccion));
 if(correccion)return {...correccion,abierto:true};
 enCorreccion=null;
 const grupo=pend.filter(x=>x.p.pedido===focoArmado?.k&&x.t.zona===focoArmado.zona);
 const actual=grupo.find(x=>x.t.id===focoArmado.i)||grupo[0];
 const activos=pend.filter(x=>!pospuesta.has(x.p.pedido));
 if(!activos.length)pospuesta.clear();
 const siguiente=actual||sector.map(z=>(activos.length?activos:pend).find(x=>x.t.zona===z)).find(Boolean);
 recordarArmado(siguiente,!!actual&&!!focoArmado.abierto);
 return siguiente&&{...siguiente,abierto:focoArmado.abierto}
}
const nombreZona=z=>z==='Secos'?'Depósito':z;
const zonaBulto=(p,t)=>p.tareas.find(u=>String(u.id)===String(t.id).split(':')[0])?.zona||'Sin sector';
function resumenSectores(p,tipo='armado',m={}){
 const arr=tipo==='armado'?p.tareas:p.items;
 const zona=t=>tipo==='armado'?t.zona:zonaBulto(p,t);
 const hecho=t=>tipo==='armado'?t.hecho:!!m[t.id];
 return '<div class="vj-sector-resumen" aria-label="'+(tipo==='armado'?'Armado por sector':'Control por sector')+'">'+[...sector,'Sin sector'].map(z=>{
  const items=arr.filter(t=>zona(t)===z);
  if(!items.length)return '';
  const n=items.filter(hecho).length;
  return '<span class="'+(n===items.length?'completo':'pendiente')+'">'+esc(nombreZona(z))+' <b>'+n+'/'+items.length+'</b></span>'
 }).join('')+'</div>';
}
const armadoCompleto=p=>p.etapa==='listo'&&!p.incidencia&&p.tareas.length>0&&p.tareas.every(t=>t.hecho);
const puedeDesmarcar=p=>h.estado==='Preparando'&&p.remito&&!p.llegada&&!p.resultado&&!Object.keys(p.cargas||{}).length&&allowed('pedido.desmarcar_remito');
function resumenPedido(ps,p,t){
 const zona=t.zona;
 const fila=u=>{
  const aqui=zona===u.zona&&!u.hecho;
  const detalle=indicacionBandeja(u);
  return '<span class="renglon '+(u.hecho?'ok':aqui?'actual':'')+'">'+
   ico(u.hecho?'check':u.zona==='Secos'?'box':'cold',21)+'<span>'+paraRemito({...u,detalle:''})+
   (detalle?'<span class="corte">'+esc(detalle)+'</span>':'')+'</span></span>'
 };
 const bloque=(z,ahora)=>{
  const filas=p.tareas.filter(u=>u.zona===z&&(ahora?!u.hecho:z!==zona||u.hecho));
  if(!filas.length)return '';
  return '<span class="subzona">'+esc(ahora?'Sacá ahora · '+nombreZona(z):nombreZona(z)+(filas.every(u=>u.hecho)?' · Listo':''))+'</span>'+filas.map(fila).join('')
 };
 const tarjeta='<button class="reunir" type="button" data-a2="iniciarPedido" data-k="'+esc(p.pedido)+'" data-i="'+esc(t.id)+'">'+
  '<span class="destino">'+esc(p.cliente)+'</span>'+resumenSectores(p)+(p.notas?'<span class="instruccion">'+esc(p.notas)+'</span>':'')+
  bloque(zona,true)+'<span class="accion go">'+ico('arrow')+'Empezar</span>'+
  sector.map(z=>bloque(z,false)).join('')+'</button>';
 const pedidos=ps.filter(q=>q.tareas.some(u=>u.zona===zona));
 return guia(zona==='Secos'?'box':'cold',nombreZona(zona),'Pedido completo',tarjeta+posponerBoton(ps,p)+pasoAnterior(ps),
  'Pedido '+(pedidos.indexOf(p)+1)+' de '+pedidos.length,zona==='Frío'?'frio':zona==='Freezer'?'freezer':'secos')
}
function preparar(ps){
 const tasks=ps.flatMap(p=>p.tareas.map(t=>({p,t}))),pend=tasks.filter(x=>!x.t.hecho&&x.p.etapa!=='listo'&&!x.p.incidencia);
 const proximo=elegirTarea(pend);
 const zona=proximo?.t.zona;
 if(!zona)return guia('time','Preparación','Revisá los pendientes',ps.filter(p=>!armadoCompleto(p)).map(p=>nombreNegocio(p)+resumenSectores(p)+(p.incidencia?small('Informado a oficina · '+p.incidencia):p.tareas.length&&p.items.length&&p.tareas.every(t=>t.hecho)&&ok('reparto.listo')?act('completarArmado','Finalizar armado','check',p.pedido):aviso(p))).join('')+pasoAnterior(ps));
 const {p,t}=proximo,frio=zona==='Frío',freezer=zona==='Freezer',total=tasks.length,n=tasks.filter(x=>x.t.hecho||x.p.etapa==='listo').length;
 if(!proximo.abierto)return resumenPedido(ps,p,t);
 const orig=remitido(t)>0,sub=!!t.sustituto,faltanOrig=orig&&!t.imagenes.length,faltanSub=sub&&!t.subfotos?.length,faltan=faltanOrig||faltanSub,sin=!orig&&!sub;
 const cam=(esSub,extra=false)=>{
 const tag=esSub?'sustifoto':'pesada',texto=esSub?'Foto del sustituto':t.pesar?'Foto del peso':'Foto del producto';
 return fotoBtn(p,tag,extra?(esSub?'Otra del sustituto':'Otra foto'):texto,t.id,extra?'pale':'blue')+
 (h.prueba&&!esCircuito(h)&&!extra?act(esSub?'simularSub':'simular','Simular foto','camera',p.pedido,t.id,'pale'):'')
 };
 const titulo=sin?'Confirmá el faltante':faltanOrig?(t.pesar?'Pesá y sacá la foto':'Separá y sacá la foto'):faltanSub?'Fotografiá el sustituto':freezer?'Reservá en el freezer':'Confirmá lo separado';
 const area=frio?'Cámara de frío':freezer?'Freezer':'Depósito · Secos';
 const last=pend.length===1&&!ps.some(x=>x.incidencia);
 const okText=last?'Finalizar armado':sin?'Confirmar faltante':freezer?'Reservado · Siguiente':'Listo · Siguiente';
 const reemplazo=sub?'<div class="mercaderia suplente"><b>'+esc(medida(t.sustituto_cantidad,t.sustituto_medida))+'</b><div>'+esc(t.sustituto)+'</div><em>Sustituto de '+esc(t.producto)+'</em></div>':'';
 return guia(zona==='Secos'?'box':'cold',area,titulo,
 (orig?mercaderia(p,{...t,cantidad:remitido(t)}):nombreNegocio(p))+reemplazo+diferenciaArmado(t)+(p.notas?'<p class="instruccion">'+esc(p.notas)+'</p>':'')+
 (faltan?cam(!faltanOrig):!p.items.length?'<p class="vj-warn">No queda mercadería para enviar. Avisá a oficina o elegí un sustituto.</p>'+aviso(p):act('separar',okText,'check',p.pedido,t.id))+
 '<div class="secundarias fotitos">'+revisarFotos(p,t)+(orig&&t.imagenes.length?cam(false,true):'')+(sub&&t.subfotos?.length?cam(true,true):'')+'</div>'+
 '<div class="secundarias">'+(allowed('reparto.faltante')?act('faltante','Faltante','problem',p.pedido,t.id,'amber'):'')+
 (allowed('reparto.sustituir')&&allowed('reparto.faltante')?act('sustituto','Sustituto','reload',p.pedido,t.id,'pale'):'')+'</div>'+
 (p.items.length&&ok('reparto.faltante')?act('problema','Otro problema','problem',p.pedido,'','plain switch'):'')+posponerBoton(ps,p)+pasoAnterior(ps),
 (n+1)+' de '+total,frio?'frio':freezer?'freezer':'secos')
}


// Las marcas se confirman juntas. La versión y los productos se validan en el servidor.
let borrador=null,cargaEnCurso=null,cargaLocal=null;
function marcas(p,tipo){
 const persistir=tipo==='controles'&&!h.prueba&&!!cola;
 const clave=['vj',persistir?cola.cuenta:user,h.id,p.pedido,tipo].join('/');
 const firma=JSON.stringify([p.items,p[tipo],tipo==='bajas'?p.llegada:p.firma,...(h.correcciones?.[p.pedido]?[h.correcciones[p.pedido]]:[])]);
 if(borrador?.clave===clave&&borrador.firma===firma)return borrador.m;
 let m=tipo==='cargas'?{...p.cargas,...p.cargas._parcial}:{...p[tipo]};
 if(tipo==='cargas')delete m._parcial;
 try{const tmp=JSON.parse((persistir?localStorage:sessionStorage).getItem(clave));if(tmp?.firma===firma)m=tmp.m}catch{}
 borrador={clave,firma,m,persistir};return m
}
function limpiarMarcas(){
 if(borrador)try{(borrador.persistir?localStorage:sessionStorage).removeItem(borrador.clave)}catch{}
 borrador=null
}
function avance(p,tipo,m=marcas(p,tipo)){
 const n=p.items.filter(t=>m[t.id]).length;
 return n+' / '+p.items.length
}
function checkFila(p,t,tipo,m){
 const ok=!!m[t.id],baja=tipo==='bajas',control=tipo==='controles',cant=baja&&ok?m[t.id].n:t.cantidad,dif=Number(cant)!==Number(t.cantidad);
 const detalle=[control?nombreZona(zonaBulto(p,t)):'',t.detalle,t.peso&&t.medida!=='kg'?t.peso+' kg':'',t.sustituto_de?'Por '+t.sustituto_de:''].filter(Boolean).join(' · ');
 return '<button type="button" class="bulto '+(ok?'hecho':'')+(dif?' parcial':'')+'" aria-pressed="'+ok+'" data-a2="marcar" data-k="'+esc(p.pedido)+'" data-i="'+esc(t.id)+'">'+
 '<span><b>'+esc(cant)+(dif?' de '+esc(t.cantidad):'')+' '+esc(unidad(t.medida,t.cantidad))+'</b> '+esc(t.producto)+(detalle?' <em>'+esc(detalle)+'</em>':'')+'</span>'+
 '<span class="marca">'+(ok?ico('check',22):control?'<span class="casilla"></span>':ico(baja?'box':'truck',21))+(control?'':dif?(devuelto(t,m[t.id])===1?'Vuelve ':'Vuelven ')+esc(devuelto(t,m[t.id])):baja?(ok?'Bajado':'Bajar'):(ok?'Cargado':'Cargar'))+'</span></button>'
}
function listaProductos(p,tipo){
 const m=marcas(p,tipo);
 const ordenados=tipo==='controles'?[...p.items].sort((a,b)=>[...sector,'Sin sector'].indexOf(zonaBulto(p,a))-[...sector,'Sin sector'].indexOf(zonaBulto(p,b))):p.items;
 return (tipo==='controles'?'<div id="vj-sector-control">'+resumenSectores(p,tipo,m)+'</div>':'')+'<div class="bultos" id="vj-bultos" data-tipo="'+tipo+'">'+ordenados.map(t=>checkFila(p,t,tipo,m)).join('')+'</div><div class="paginar" id="vj-paginar" hidden>'+act('pagina','Anterior','back','','-1','pale')+'<span id="vj-num"></span>'+act('pagina','Más','arrow','','1','pale')+'</div>'+
 '<div id="vj-paso" '+(p.items.every(t=>m[t.id])?'':'hidden')+'>'+act('continuar','Siguiente','arrow',p.pedido,tipo)+'</div>'
}
function marcar(p,i,parcial){
 const tipo=ref('bultos').dataset.tipo,m=marcas(p,tipo),t=p.items.find(z=>z.id===i);
 if(parcial!=null)m[i]={n:parcial};
 else if(m[i])delete m[i];
 else m[i]=tipo==='bajas'?{n:t.cantidad}:true;
 try{(borrador.persistir?localStorage:sessionStorage).setItem(borrador.clave,JSON.stringify(borrador))}
 catch{if(borrador.persistir)status('No se pudo guardar el control parcial. Mantené abierta la pantalla.')}
 const fila=[...ref('bultos').children].find(el=>el.dataset.i===i);
 fila.outerHTML=checkFila(p,t,tipo,m).replace('class="bulto ','class="bulto reciente ');
 ref('paso').hidden=!p.items.every(it=>m[it.id]);
 if(tipo==='controles'&&ref('sector-control'))ref('sector-control').innerHTML=resumenSectores(p,tipo,m);
 ref('main').querySelector('.zona b').textContent=avance(p,tipo,m);
 if(tipo==='bajas')ref('consigna').innerHTML=avisoBaja(p,m);
 ajustarPantalla(0,i)
}
// Se pueden marcar otros bultos o tocar Siguiente mientras se guarda el primero.
function tocarCarga(b){
 const {k,i,a2}=b.dataset;
 if(!h.prueba){
  const p=h.paradas.find(q=>q.pedido===k);
  if(!p||!esTablet()||a2!=='marcar')return;
  if(!puedePreparar('cargaParcial'))return status('Sin permiso para cargar.');
  if(cola?.trabado(k))return verPendientes();
  marcar(p,i);
  const m=marcas(p,'cargas'),base=h,e=epoch;
  const x={a:'cargaParcial',k,items:p.items,marcas:Object.fromEntries(p.items.filter(t=>m[t.id]).map(t=>[t.id,true]))};
  const tarea=(async()=>{
   const q=await diario();
   const local=await q.agregar(base,x,null,{[i]:!!x.marcas[i]});
   if(e===epoch&&base===h&&cargaEnCurso===tarea){
    h=local;borrador=null;
    if(!navigator.onLine)status(avisoSinRed)
   }
  })().catch(err=>{if(e===epoch)err.revisar?verPendientes():status(err.message)}).finally(()=>{if(cargaEnCurso===tarea)cargaEnCurso=null});
  cargaEnCurso=tarea;return
 }
 const lote=cargaEnCurso;
 if(lote){
  if(lote.p.pedido!==k||lote.siguiente)return;
  if(a2==='continuar'&&i==='cargas'){
   if(lote.p.items.every(t=>lote.m[t.id]))lote.siguiente=true
  }else if(a2==='marcar'){
   marcar(lote.p,i);lote.cambios++
  }
  return
 }
 const p=h.paradas.find(q=>q.pedido===k);
 if(!p||a2!=='marcar'||!esTablet())return;
 marcar(p,i);
 return guardarMarcas(p)
}
function dejarLocal(p){
 cargaLocal={base:h,k:p.pedido,m:{...marcas(p,'cargas')}};
 status('Marcas pendientes en esta pestaña. Mantené la ruta abierta hasta que vuelva la conexión.')
}
function guardarMarcas(p){
 const k=p.pedido;
 if(!navigator.onLine){dejarLocal(p);return}
 cargaLocal=null;
 const actual=cargaEnCurso={p,m:marcas(p,'cargas'),cambios:1,siguiente:false};
 return run(async()=>{
  let base=h;
  try{
   // Las marcas se ven al instante. Agrupar toques rápidos antes del primer envío.
   await new Promise(resolve=>setTimeout(resolve,300));
   while(cargaEnCurso===actual){
    if(!navigator.onLine){
     if(base!==h)throw Error('Se interrumpió la conexión. Revisá las últimas marcas al volver.');
     dejarLocal(p);
     throw Error('Marcas pendientes en esta pestaña. Mantené la ruta abierta hasta que vuelva la conexión.')
    }
    const loteId=actual.cambios;
    const marcasActuales=Object.fromEntries(p.items.filter(t=>actual.m[t.id]).map(t=>[t.id,true]));
    const res=await guardarOperacion({a:'cargaParcial',k,items:p.items,marcas:marcasActuales},base);
    base=res.detalle||await rpc({a:'detalle',v:base.id});
    if(cargaEnCurso!==actual)return;
    if(loteId===actual.cambios||actual.siguiente)break
   }
   if(cargaEnCurso!==actual)return;
   if(actual.siguiente){
    h=base;
    return await enviar({a:'cargaPedido',k,items:p.items})
   }
   await detalle(base.id,true,base)
  }finally{if(cargaEnCurso===actual)cargaEnCurso=null}
 })
}
function resumenCarga(ps){
 
 return guia('truck','Carga completa','Pedidos cargados',ps.map(p=>'<details class="cargado" data-ped="'+esc(p.pedido)+'"><summary>'+order(p)+esc(p.cliente)+' '+ico('check',20)+'</summary>'+p.items.map(t=>line(ico('check',18)+' '+desc(t))).join('')+act('corregir','Revisar pedido','clipboard',p.pedido,'','pale')+'</details>').join('')+
 act('salir','Iniciar reparto','truck'),ps.length+' / '+ps.length,'carga')
}
function telefono(ps){ps=soloPedidos(ps);
 const hist=historialArmado(ps),j=hist.findIndex(x=>coincideTarea(x,viendoPreparado));
 if(j>=0)return yaPreparado(ps,hist,j);
 viendoPreparado=null;
 if(!ps.every(armadoCompleto))return preparar(ps);
 if(focoArmado?.clave===claveArmado())recordarArmado(null);
 const faltan=ps.filter(p=>!p.remito);
 if(faltan.length)return guia('time','Armado completo','Esperando remitos',small(faltan.map(p=>p.cliente).join(', '))+pasoAnterior(ps),'','espera');
 const ctl=ps.find(p=>!p.vigente||!done(p,'controles')),p=ctl||[...ps].reverse().find(p=>!done(p,'cargas'));
 if(!ctl&&h.libre)return guia('check','Control completo','Pedidos controlados',B('lista','Volver a Reparto'));
 if(!p)return resumenCarga(ps);
 if(!p.vigente||!p.items.length)return guia('problem','Pedido modificado',p.cliente,act('revisar','Volver a controlar','reload',p.pedido));
 const tipo=ctl?'controles':'cargas';
 return guia(ctl?'clipboard':'truck',ctl?'Control de remito':'Carga · Parada '+p.pos,ctl?'Marcá lo que coincide':ps.length>1&&p.pos===ps.length?'Última entrega · Cargá primero':'Cargá en la camioneta',
 nombreNegocio(p)+listaProductos(p,tipo)+act('corregir','Revisar pedido','clipboard',p.pedido,'','pale')+(ctl&&ps.every(t=>!t.lineas)?pasoAnterior(ps):''),avance(p,tipo),ctl?'control':'carga')
}
const devuelto=(t,b)=>b==null?null:Number((Number(t.cantidad)-Number(b.n)).toFixed(3));
function avisoBaja(p,m){
 const dif=p.items.filter(t=>devuelto(t,m[t.id])>0);
 if(!dif.length)return consigna(p);
 const ninguno=p.items.every(t=>m[t.id]&&Number(m[t.id].n)===0);
 return '<p class="vj-warn">'+(ninguno?'Vuelve todo · No cobrar':'Devolución · '+esc(cobro(p)))+'</p>'
}
function ajustarPantalla(cambio=0,ultimoId=''){
 if(!d?.isConnected||!d.classList.contains('en-calle')||!d.offsetWidth)return;
 const movil=window.matchMedia('(max-width: 660px), (max-height: 510px) and (pointer:coarse)').matches;
 const caja=ref('bultos'),pag=ref('paginar'),fondo=ref('main');
 d.classList.remove('apretado','minimo');
 if(caja){for(const b of caja.children)b.hidden=false;pag.hidden=true}
 if(!movil)return;
 const tarea=fondo.querySelector('.tarea');const excede=()=>[fondo,caja,tarea].some(el=>el&&el.scrollHeight>el.clientHeight+1);
 if(excede())d.classList.add('apretado');
 if(excede())d.classList.add('minimo');
 if(!excede()||!caja)return;
 const botones=[...caja.children],grupos=[];
 pag.hidden=false;
 const limite=Math.max(45,caja.clientHeight);
 let grupo=[],alto=0;
 for(const b of botones){
 const tam=b.offsetHeight;
 if(grupo.length&&alto+tam>limite){grupos.push(grupo);grupo=[];alto=0}
 grupo.push(b);alto+=tam+6
 }
 if(grupo.length)grupos.push(grupo);
 if(!grupos.length)return;
 const pendiente=grupos.findIndex(g=>g.some(b=>!b.classList.contains('hecho')));
 const ultimoGrupo=ultimoId?grupos.findIndex(g=>g.some(b=>b.dataset.i===ultimoId)):-1;
 const actual=Number(pag.dataset.pag||0);
 const destino=cambio?actual+cambio:pendiente>=0?pendiente:ultimoGrupo>=0?ultimoGrupo:actual;
 const idx=Math.max(0,Math.min(grupos.length-1,destino));
 pag.dataset.pag=idx;
 for(const b of botones)b.hidden=!grupos[idx].includes(b);
 ref('num').textContent=(idx+1)+' / '+grupos.length;
 pag.firstElementChild.disabled=idx===0;pag.lastElementChild.disabled=idx===grupos.length-1;
 pag.lastElementChild.setAttribute('aria-label','Más productos')
}
window.addEventListener('resize',()=>requestAnimationFrame(()=>ajustarPantalla()));

const enMano=v=>['Efectivo','Mixto por verificar'].includes(v);
const conTransf=v=>!!v?.includes('por verificar');
function calle(p){
 const k=p.pedido,fin=done(p,'bajas');
 const dif=p.items.some(t=>p.bajas[t.id]&&Number(p.bajas[t.id].n)!==Number(t.cantidad));
 const puedeCobrar=allowed('reparto.cobrar');
 const cobrar=(p.instruccion==='Cobrar'||(!p.instruccion&&puedeCobrar))&&!p.pagado&&p.items.some(t=>Number(p.bajas[t.id]?.n)>0);
 const llegada='Parada '+p.pos+' de '+h.paradas.length,cual=nombreNegocio(p);
 if(p.extra)return guia('nav',llegada,'Parada extra',cual+small(p.direccion||'')+ir(p)+(allowed('reparto.llegar')?(p.llegada?act('cumplirExtra','Tarea realizada','check',k):act('llegue','Llegué','pin',k)):'')+small(h.paradas[p.pos]?'Después · '+h.paradas[p.pos].cliente:'Última parada'),'En la calle','camino');
 if(!p.llegada)return guia('nav',llegada,'Próxima entrega',cual+'<p class="domicilio">'+esc(p.direccion)+'</p>'+
 (verMapa()&&coord(p)?'<div id="vj-chico" class="visor"></div>':'')+ir(p)+
 (allowed('reparto.llegar')?act('llegue','Llegué','pin',k):'')+small(h.paradas[p.pos]?'Después · '+h.paradas[p.pos].cliente:'Última parada'),'En la calle','camino');
 if(!allowed('reparto.entregar'))return guia('nav',llegada,'Entrega en curso',cual+small('Solo lectura. No tenés permiso para registrar la entrega.'),'','camino');
 const problema=act('devolucion','Devolución o diferencia','problem',k,'','amber');
 const estado=avisoBaja(p,p.bajas);
 const nota='<textarea id="vj-nota" aria-label="Nota de entrega" hidden></textarea>';
 if(!fin||revisando===k)return guia('box',llegada,'Productos a bajar',cual+'<div id="vj-consigna">'+avisoBaja(p,marcas(p,'bajas'))+'</div>'+listaProductos(p,'bajas')+problema+nota,avance(p,'bajas'),'entregar descargar');
 if(cobrar&&!puedeCobrar)return guia('clipboard',llegada,'Cobro pendiente',cual+small('Esta entrega requiere un usuario con permiso de cobro.')+act('volverBaja','Revisar productos','back',k,'','pale'),'','entregar');
 const medios=[['Efectivo','Efectivo','money'],['Transferencia por verificar','Transferencia','nav'],['Mixto por verificar','Efectivo + transf.','money'],['Pendiente','No pagó','problem']];
 if(!p.instruccion)medios[3]=['Sin cobro','Sin cobro','check'];
 const pago=cobrar?'<div class="pagos nuevos"><input type="hidden" id="vj-pago" value=""><div>'+medios.map(([v,l,i])=>act('pago',l,i,k,v,'pale')).join('')+'</div></div>'+
 '<label id="vj-ef-rec" hidden>Efectivo recibido<input id="vj-monto" inputmode="decimal" placeholder="$ 0" autocomplete="off"></label>'+
 '<div id="vj-captura" hidden>'+fotoBtn(p,'comprobante',p.comprobante?'Comprobante ✓ · Repetir':'Foto del comprobante · Opcional','','pale')+quitarEntrega(p,'comprobante')+'</div>':'';
 const foto=Object.values(p.bajas).some(b=>b.n>0)?fotoBtn(p,'foto',p.foto?'Entrega ✓ · Repetir':'Foto de entrega · Opcional','','pale')+quitarEntrega(p,'foto'):'';
 return guia('clipboard',llegada,cobrar?(p.instruccion?'Registrá el cobro':'¿Recibiste un pago?'):dif?'Revisá la devolución':'Confirmá la entrega',cual+(cobrar&&!dif?'':estado)+pago+nota+foto+
 act('volverBaja','Revisar productos','back',k,'','pale')+act('entrega',dif?'Confirmar diferencia':'Confirmar entrega','check',k),'','entregar cobros')
}
function pagoElegido(value,abrir=false){
 if(!ref('pago'))return;
 ref('pago').value=value;
 d.querySelectorAll('[data-a2="pago"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.i===value)));
 ref('captura').hidden=!conTransf(value);
 ref('ef-rec').hidden=!enMano(value);
 ajustarPantalla();
 if(abrir&&enMano(value))ref('monto').click()
}
function problemaEntrega(p){
 const puedeAusente=![...Object.values(marcas(p,'bajas')),...Object.values(p.bajas)].some(b=>b.n>0);
 const filas=p.items.map(t=>act('cantidad',medida(t.cantidad,t.medida)+' · '+t.producto,'box',p.pedido,t.id,'pale')).join('');
 const prev=ref('nota')?.value||'';
 panel('Vuelve al depósito','<p>Elegí el producto</p>'+filas+'<label>Nota opcional<textarea id="vj-inc" placeholder="Ej. devuelve una caja anterior">'+esc(prev)+'</textarea></label>'+act('nota','Guardar nota','check',p.pedido)+(puedeAusente?act('ausente','No se entregó el pedido','problem',p.pedido,'','amber'):''))
}

const efectivoParada=p=>enMano(p.pago)?Number(p.efectivo_cobrado??(p.pago==='Efectivo'?p.importe:0)??0):0;
const efectivoDe=ps=>ps.reduce((a,p)=>a+Math.round(efectivoParada(p)*100),0)/100;
const revisarVuelta=p=>!p.vuelta_ok&&(p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim());
const verificarPago=p=>p.pago?.includes('por verificar')&&!p.confirmado;
function medio(p){
 const transf=p.confirmado?'Transferencia verificada':'Transferencia a verificar';
 if(p.pago==='Mixto por verificar')return 'Efectivo '+cash(efectivoParada(p))+' + '+transf.toLowerCase();
 if(conTransf(p.pago))return transf;
 if(p.pago==='Efectivo')return 'Efectivo '+cash(efectivoParada(p));
 return p.pago==='Pendiente'?'No pagó':p.pago==='Revisar'?'Sin cobro':p.pago||''
}
function resumen(ps){
 const volver=h.estado!=='Rendido'&&cel()&&puedeVolver();
 return ResumenReparto.html({...h,paradas:soloPedidos(ps)})+'<div class="rr-fin">'+
 (cel()?'<div class="dinero">'+(h.estado==='Rendido'?'Efectivo rendido':'Efectivo para oficina')+'<b>'+cash(efectivoDe(ps))+'</b></div>':'')+
 (volver?act('reabrir','Deshacer finalización','back','','','amber'):'')+
 (esPC()?act('recibo','Ver rendición','clipboard','','','pale'):'')+
 act('lista','Volver a Reparto','check')+'</div>'
}
function regreso(ps){
 if(h.finalizado_en||h.estado==='Rendido')return resumen(ps);
 const camino=!!h.retorno_en;
 return guia('flag',camino?'En camino al depósito':'Última parada resuelta','Marcial',
 '<div class="dinero">Efectivo para oficina<b>'+cash(efectivoDe(ps))+'</b></div>'+
 (!camino&&puedeVolver()?act('retornar','Volver a depósito','truck','','','pale'):'')+ir(vuelta())+
 '<div class="llegada-final">'+(puedeVolver()?act('finalizar','Finalizar reparto','flag'):small('Sin permiso para finalizar el reparto.'))+'</div>',ps.length+' / '+ps.length,'regreso')
}

// La PC avisa cuando ya no quedan paradas y nadie finalizó el reparto. Hasta entonces la base no deja rendirlo.
const faltaFinalizar=w=>equipo(w)==='pc'&&!!lista?.oficina&&w?.estado==='Regreso'&&!w.finalizado_en;
const horaCorta=t=>new Date(t).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'America/Argentina/Buenos_Aires'});
function paradasResueltas(w){
 const n=w.paradas?.length??w.total,ultima=(w.paradas||[]).map(p=>p.entrega_en).filter(Boolean).sort((a,b)=>new Date(a)-new Date(b)).pop();
 return (n===1?'La única parada ya está resuelta':'Las '+n+' paradas ya están resueltas')+(ultima?(n===1?', a las ':', la última a las ')+horaCorta(ultima):'')+'.'+
  (w.retorno_en?' El repartidor avisó a las '+horaCorta(w.retorno_en)+' que volvía al depósito.':'')
}
function cartelFinalizar(w){
 if(!faltaFinalizar(w))return '';
 return '<section class="vj-falta-fin" aria-label="Falta finalizar el reparto">'+ico('flag',26)+'<div><b>Falta finalizar el reparto'+(modo==='lista'?' · '+label(w):'')+'</b>'+
 '<p>'+esc(paradasResueltas(w))+' Hasta que se finalice no se pueden confirmar las transferencias ni cerrar la rendición.</p></div>'+
 (puedeVolver()?act('finalizarPC','Finalizar desde la PC','flag',w.id):small('Pedile al repartidor que toque «Finalizar reparto» en su celular.'))+'</section>'
}
const cartelesFinalizar=()=>lista.viajes.filter(w=>active(w)&&(!w.prueba||esCircuito(w))).map(cartelFinalizar).join('');

function ticket(p,fin=false){
 const arm=p.tareas.reduce((n,t)=>n+fotosDe(t).length,0),err=p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim();
 const color=verificarPago(p)||revisarVuelta(p)?'atencion':'correcto';
 const fotos=allowed('reparto.ver_foto')?'<div class="vj-row fotos-rec">'+
 (arm?act('galeria','Armado · '+arm,'camera',p.pedido,'','pale'):small('Sin foto de armado'))+
 (p.foto?act('imagen','Entrega','camera',p.pedido,'foto','pale'):small('Sin foto de entrega'))+
 (p.comprobante?act('imagen','Comprobante','money',p.pedido,'comprobante','pale'):'')+'</div>':'';
 const detalle=p.items.map(t=>{const n=p.bajas[t.id]?.n??0,dist=Number((t.cantidad-n).toFixed(3));return '<div class="renglon '+(dist?'falla':'ok')+'">'+ico(dist?'problem':'check',20)+'<div>'+desc(t)+(dist?small((dist===1?'Vuelve ':'Vuelven ')+medida(dist,t.medida)+(Number(n)===1?' · Se entregó ':' · Se entregaron ')+medida(n,t.medida)):'')+'</div></div>'}).join('');
 return '<section class="ticket '+color+'"><h3>'+order(p)+esc(p.cliente)+'</h3><div class="dinero"><span>'+esc(p.resultado)+'</span><b>'+esc(medio(p))+'</b></div>'+
 (p.novedad?'<div class="vj-warn">'+esc(p.novedad)+'</div>':'')+
 '<details data-ped="'+esc(p.pedido)+'" '+(err?'open':'')+'><summary>Productos · '+p.items.length+'</summary>'+detalle+'</details>'+fotos+
 (lista.oficina&&!fin&&h.finalizado_en?((verificarPago(p)?act('verificar','Confirmar acreditación','money',p.pedido,'','blue'):'')+(revisarVuelta(p)?act('recibir',p.resultado==='Entregado'&&p.pago==='Pendiente'?'Revisé el pago pendiente':'Revisé la diferencia','check',p.pedido):'')):'')+'</section>'
}
function rendicion(ps){ps=soloPedidos(ps);
 const fin=h.estado==='Rendido',efectivo=efectivoDe(ps),faltan=ps.filter(p=>verificarPago(p)||revisarVuelta(p)).length;
 const tipos=[['Solo efectivo',p=>p.pago==='Efectivo'],['Solo transferencia',p=>conTransf(p.pago)&&!enMano(p.pago)],['Efectivo + transferencia',p=>p.pago==='Mixto por verificar'],['No pagaron',p=>p.pago==='Pendiente'],['Sin cobro',p=>p.pago==='Sin cobro'],['A revisar',p=>p.pago==='Revisar']];
 const totales=tipos.map(([t,f])=>{const arr=ps.filter(f);return arr.length?'<div class="dinero">'+t+' · '+arr.length+(efectivoDe(arr)>0?'<b>'+cash(efectivoDe(arr))+' en efectivo</b>':'')+'</div>':''}).join('');
 const caja='<section class="caja cuenta"><h2>'+(fin?'Rendición cerrada':'Rendición')+'</h2>'+
 '<div class="suma">'+(fin?'Efectivo rendido':'Efectivo esperado')+'<b>'+cash(efectivo)+'</b></div>'+totales+
 (fin?act('recibo','Ver resumen','flag'):!lista.oficina?'':(faltan?'<p class="vj-warn">Por revisar · '+faltan+'</p>':'')+
 (efectivo>0?'<label>Efectivo contado<input inputmode="decimal" id="vj-efectivo" placeholder="$ 0"></label><div id="vj-saldo" aria-live="polite"></div>':'<input type="hidden" id="vj-efectivo" value="0">')+
 '<div id="vj-cierre">'+act('rendir','Finalizar rendición','check').replace('<button','<button '+(faltan||efectivo>0?'disabled':''))+'</div>')+'</section>';
 return '<div class="rendir">'+cols('<div class="vj-sticky">'+caja+'</div>','<h3>Entregas · '+ps.length+'</h3>'+ps.map(p=>ticket(p,fin)).join(''))+'</div>'
}
function saldo(){
 if(!ref('efectivo')||!ref('cierre'))return;
 const s=ref('efectivo').value.trim(),dif=Math.round((Number(s.replace(',','.'))-efectivoDe(h.paradas))*100)/100;
 if(ref('saldo')){ref('saldo').textContent=!s?'':dif?(dif>0?'Sobran ':'Faltan ')+cash(Math.abs(dif)):'✓ Coincide';ref('saldo').className=dif?'falla':'ok'}
 ref('cierre').firstElementChild.disabled=!s||dif!==0||h.paradas.some(p=>verificarPago(p)||revisarVuelta(p))
}
function elegirCobro(v){
 ref('instruccion').value=v;
 d.querySelectorAll('[data-a2="elegirCobro"]').forEach(t=>t.setAttribute('aria-pressed',String(v===t.dataset.i)))
}
// Consultar un paso no registra avances. Una corrección confirmada se aplica a un pedido.
let consultaPaso='',cambioPaso=null,docPaso=null;
const etapasViaje={armado:'Armado',remitos:'Remitos',control:'Control',carga:'Carga',calle:'En la calle',rendicion:'Rendición'};
function etapaReal(){
 if(h.estado==='Rendido'||h.finalizado_en)return 'rendicion';
 if(h.estado!=='Preparando')return 'calle';
 if(!soloPedidos(h.paradas).every(armadoCompleto))return 'armado';
 if(soloPedidos(h.paradas).some(p=>!p.remito))return 'remitos';
 if(soloPedidos(h.paradas).some(p=>!p.vigente||!done(p,'controles')))return 'control';
 return 'carga'
}
const hayCarga=p=>Object.keys(p.cargas||{}).length>0;
const sinEntregar=p=>!p.llegada&&!p.entrega_en&&!p.resultado&&!p.pago&&!p.foto&&!p.comprobante&&!Object.keys(p.bajas||{}).length;
const puedeDeshacerSalida=()=>h.estado==='En la calle'&&h.salida&&!h.finalizado_en&&!h.cierre&&allowed('reparto.cargar')&&h.paradas.every(sinEntregar);
function barraPasos(ver=consultaPaso){
 const actual=etapaReal(),elegida=ver||actual;
 return '<nav class="vj-etapas" aria-label="Pasos de la ruta">'+Object.keys(etapasViaje).map((id,j)=>
  '<button type="button" data-a2="verPaso" data-k="'+id+'" aria-pressed="'+(id===elegida)+'"'+(id===actual?' aria-current="step"':'')+'><span>'+(j+1)+'</span>'+etapasViaje[id]+'</button>'
 ).join('')+'</nav>'
}
function estadoPaso(p,paso){
 const cuenta=(n,m)=>n+' / '+m;
 switch(paso){
 case 'armado':return [armadoCompleto(p),p.incidencia?'Incidencia':armadoCompleto(p)?'Listo':cuenta(p.tareas.filter(t=>t.hecho).length,p.tareas.length)];
 case 'remitos':return [p.remito,p.remito?'Realizado':armadoCompleto(p)?'Pendiente':'En preparación'];
 case 'control':return [done(p,'controles'),done(p,'controles')?'Controlado':cuenta(p.items.filter(t=>p.controles[t.id]).length,p.items.length)];
 case 'carga':return [done(p,'cargas'),done(p,'cargas')?'Cargado':cuenta(p.items.filter(t=>p.cargas[t.id]||p.cargas._parcial?.[t.id]).length,p.items.length)];
 case 'calle':return [!!p.resultado,comoQuedo(p)||(p.llegada?'En el domicilio':h.salida?'Pendiente':'Sin salir')];
 default:return [!!p.pago,p.pago?medio(p):cobro(p)]
 }
}
function puedeRevisarPaso(p,id){
 if(!p||h.estado!=='Preparando'||h.salida||!sinEntregar(p)||hayCarga(p)&&!allowed('reparto.cargar'))return false;
 if(id==='carga')return hayCarga(p);
 if(id==='control')return allowed('reparto.control')&&!!(p.lineas||Object.keys(p.controles||{}).length||hayCarga(p));
 if(id==='remitos')return !!p.remito&&allowed('pedido.desmarcar_remito');
 return id==='armado'&&!p.incidencia&&p.tareas.some(t=>t.hecho)&&allowed('reparto.armado')&&allowed('reparto.separar')&&
  (!p.remito||allowed('pedido.desmarcar_remito'))&&(!p.lineas||allowed('reparto.control'))
}
function botonRevisar(p){
 if(!['armado','remitos','control','carga'].some(id=>puedeRevisarPaso(p,id)))return '';
 return act('revisarPaso','Corregir pedido','reload',p.pedido,'','pale')
}
function verEtapa(id){
 const ps=id==='carga'?soloPedidos(h.paradas).reverse():soloPedidos(h.paradas);
 const encabezado='<div class="vj-enc-etapa"><strong>'+etapasViaje[id]+(id==='carga'?' · Orden de carga':'')+'</strong>'+
  ''+'</div>';
 return '<section class="vj-ver-etapa">'+encabezado+ps.map(p=>{
  const [listo,estado]=estadoPaso(p,id);
  const puedeAbrir=esPC()&&(h.estado==='Preparando'||h.estado==='En la calle'&&!p.resultado);
  const items=id==='armado'?p.tareas:p.items;
  const detalle=items.map(t=>{
   const ok=id==='armado'?t.hecho:id==='control'?p.controles[t.id]:id==='carga'?(p.cargas[t.id]||p.cargas._parcial?.[t.id]):id==='calle'?p.bajas[t.id]:listo;
   return '<div class="renglon '+(ok?'ok':'enproceso')+'">'+ico(ok?'check':'time',18)+'<div>'+(id==='armado'?paraRemito(t):desc(t))+'</div></div>'
  }).join('');
  return '<details class="cargado" data-ped="'+esc(p.pedido)+'"><summary>'+order(p)+'<span>'+esc(p.cliente)+'</span><em class="'+(listo?'ok':'enproceso')+'">'+esc(estado)+'</em></summary>'+
   (id==='armado'?resumenSectores(p):'')+detalle+
   (puedeAbrir?B('ficha',id==='remitos'?'Ver remito':'Ver pedido',p.pedido,'','soft'):'')+
   (p.tareas.some(t=>fotosDe(t).length)&&allowed('reparto.ver_foto')?act('galeria','Fotos','camera',p.pedido,'','pale'):'')+
   botonRevisar(p)+'</details>'
 }).join('')+'</section>'
}
function opcionesCorreccion(p){
 const opciones=[['armado','Volver a preparar un producto'],['remitos','Volver a remito pendiente'],['control','Volver a controlar'],['carga','Volver a cargar']];
 const botones=opciones.filter(([id])=>puedeRevisarPaso(p,id)).map(([id,label])=>B('elegirPaso',label,p.pedido,id,'soft')).join('');
 panel(p.cliente,botones||small('No hay pasos para corregir.'))
}
function pedirCorreccion(p,id,t){
 if(!puedeRevisarPaso(p,id))throw Error('Este paso ya no se puede corregir.');
 if(id==='armado'&&!t){
  return panel('¿Qué producto hay que revisar?',nombreNegocio(p)+p.tareas.filter(u=>u.hecho).map(u=>B('productoPaso',medida(u.cantidad,u.medida)+' · '+u.producto+(u.detalle?' · '+u.detalle:''),p.pedido,u.id,'soft')).join(''))
 }
 if(id==='armado'&&!t?.hecho)throw Error('El producto ya cambió.');
 const efecto=id==='armado'?'Se reabre solo este producto. Se conservan sus fotos y pesos.':id==='remitos'?'El armado queda listo. Habrá que revisar el remito.':id==='control'?'Se mantienen el armado y el remito. Se repite el control.':'Se mantiene el control. Habrá que volver a marcar la carga.';
 cambioPaso={a:'corregirPaso',k:p.pedido,paso:id,...(t?{i:t.id,producto:t.producto,cantidad:t.cantidad}:{})};
 const detalle=(t?line(desc(t)):'')+'<p>'+efecto+'</p>'+
  (id==='armado'&&p.remito?small('El remito vuelve a pendiente. No se anula en Dubix.'):'')+
  (['remitos','armado'].includes(id)&&p.lineas?small('Se repetirá el control de este pedido.'):'')+
  (hayCarga(p)?'<p class="vj-warn">Retiren antes los bultos de este pedido de la camioneta.</p>':'');
 panel(p.cliente,detalle+act('confirmarPaso',hayCarga(p)?'Bultos retirados · Corregir':'Confirmar corrección','reload',p.pedido,id,'amber'))
}
function navegarPaso(id){
 if(!Object.prototype.hasOwnProperty.call(etapasViaje,id)||cel())return;
 if(esTablet())return pasosIPad(id);
 const campo=ref('instruccion');
 if(campo&&ficha)docPaso={v:h.id,k:ficha,valor:campo.value,firma:firmaDoc(h.paradas.find(p=>p.pedido===ficha))};
 ficha='';consultaPaso=id;pintar()
}
function botonSalida(){
 return puedeDeshacerSalida()?act('errorSalida','Deshacer salida','back','','','pale'):''
}

function oficina(ps){ps=soloPedidos(ps);
 const p=ps.find(p=>p.pedido===ficha);
 if(p){
 const fotos=p.tareas.map(t=>'<div class="renglon '+(t.falta?'falla':t.hecho?'ok':'enproceso')+'">'+ico(t.falta?'problem':t.hecho?'check':'time',22)+'<div>'+paraRemito(t)+'</div>'+'<div class="vj-pesos">'+(t.peso?'<b>Peso real · '+esc(String(t.peso).replace('.',','))+' kg</b>':'')+(lista.oficina&&allowed('reparto.revision')&&allowed('reparto.peso')&&!h.prueba&&h.estado==='Preparando'&&!p.remito&&!p.lineas&&remitido(t)>0?act('pesoPC',t.peso?'Editar peso':'Cargar kg','box',p.pedido,t.id,'pale'):'')+(!t.hecho&&!p.lineas&&!h.prueba&&h.estado==='Preparando'&&allowed('reparto.foto')?fotoBtn(p,'pesada','Adjuntar foto',t.id,'pale'):'')+revisarFotos(p,t)+'</div>'+'</div>').join('');
 const r=armadoCompleto(p)&&!p.remito&&h.estado==='Preparando';
 const forma=p.pagado?'No cobrar':p.instruccion==='Cobrar'?'Cobrar':p.instruccion?'No cobrar':'';
 const pago='<input type="hidden" id="vj-instruccion" value="'+forma+'"><div class="vj-row modos">'+(p.pagado?'':act('elegirCobro','Cobrar','money',p.pedido,'Cobrar','pale'))+act('elegirCobro','No cobrar','check',p.pedido,'No cobrar','pale')+'</div>';
 return '<div class="simple revision">'+B('ficha','← Clientes','','','soft')+card(title(p),alertas(p)+(p.remito?'<div class="vj-remito-estado hecho">✓ Remito hecho</div>':'<div class="vj-remito-estado espera">Remito pendiente</div>')+(h.estado==='Preparando'?botonPinRuta(p)+(esOficina()&&!h.prueba&&ok('pedido.editar')&&!p.remito&&!Object.keys(p.cargas||{}).length&&!Object.keys(p.controles||{}).length?B('productosRuta','Editar productos',p.pedido,'','soft'):''):'')+resumenSectores(p)+fotos+(!h.prueba?B('detalleRemito','Pesos y fotos',p.pedido,'','soft'):'')+(lista.oficina&&r?B('documentar','Marcar remito hecho',p.pedido):'')+(puedeDesmarcar(p)?B('desmarcarRemito','Desmarcar remito',p.pedido,'','soft vj-deshacer-remito'):'')+(lista.oficina&&!p.resultado&&['Preparando','En la calle'].includes(h.estado)?'<section class="vj-instruccion"><b>Cobro</b>'+pago+B('guardarDoc','Guardar indicación',p.pedido,'','soft')+'</section>':consigna(p))+botonRevisar(p))+'</div>'
 }
 const ver=p=>{
 const n=p.tareas.filter(t=>t.hecho).length;
 return '<button class="cliente '+(p.remito?'remito-realizado':armadoCompleto(p)?'remito-pendiente':'remito-preparando')+'" data-a2="ficha" data-k="'+esc(p.pedido)+'">'+order(p)+'<strong>'+esc(p.cliente)+'</strong>'+small(p.direccion)+resumenSectores(p)+(p.remito?'<span class="vj-remito-estado hecho">✓ Remito realizado</span>':armadoCompleto(p)?'<span class="vj-remito-estado espera">Pendiente de remito</span>':'')+'<progress max="'+(p.tareas.length||1)+'" value="'+n+'"></progress>'+
 p.tareas.map(t=>'<div class="mini '+(t.falta?'falla':t.hecho?'ok':'enproceso')+'">'+ico(t.falta?'problem':t.hecho?'check':'time',18)+'<span>'+paraRemito(t)+'</span><span>'+(fotosDe(t).length?ico('camera',17)+' '+fotosDe(t).length:'')+'</span></div>').join('')+
 '<div class="pie">'+esc(p.incidencia?'Revisar incidencia':done(p,'cargas')?'✓ Cargado':Object.keys(p.cargas||{}).length?'Cargando':done(p,'controles')?'✓ Controlado':!p.remito?(p.etapa==='listo'?'Hacer remito':n+' / '+p.tareas.length+' preparados'):cobro(p))+' →</div></button>'
 };
 const html=[['Preparando',false],['Listos',true]].map(([name,ready])=>{let arr=ps.filter(t=>(t.etapa==='listo')===ready);return '<div class="panel-ped '+(ready?'hechos':'')+'"><h3>'+name+' · '+arr.length+'</h3>'+arr.map(p=>'<div class="vj-con-x">'+ver(p)+(!h.libre&&esOficina()&&h.estado==='Preparando'?'<button type="button" class="vj-x" data-a2="sacarPedido" data-k="'+esc(p.pedido)+'" aria-label="Sacar a '+esc(p.cliente)+' de la ruta">'+ico('close',18)+'</button>':'')+'</div>').join('')+(!arr.length?small('Sin pedidos'):'')+'</div>'}).join('');
 return '<div class="par">'+html+'</div>'
}


async function mapaActivo(){
 const box=ref('map'),viaje=h.id;
 if(!box)return;
 try{
  if(!mapa)await RepartoMapa.cargarLeaflet();
  if(!box.isConnected||h?.id!==viaje||ref('map')!==box)return;
  if(!mapa)mapa=RepartoMapa.mapaDePedidos(box,grupo=>{
   const ps=grupo.map(g=>h.paradas.find(p=>p.pedido===g.pedido)).filter(Boolean);
   if(ps.length===1){if(ps[0].extra)return fichaExtra(ps[0]);ficha=ps[0].pedido;pintar()}
   else panel('Pedidos',ps.map(p=>B('ficha',p.pos+' · '+p.cliente,p.pedido,'','soft')).join(''))
  });
  mapa.actualizar(h.paradas.filter(coord),h.paradas.map(p=>p.pedido),false)
 }catch{if(box.isConnected&&!mapa)box.textContent='Mapa no disponible'}
}
function consultaControl(id){
 panel('Control y carga','<div class="vj-row">'+B('consultaControl','Control','','control',id==='control'?'':'soft')+B('consultaControl','Carga','','carga',id==='carga'?'':'soft')+'</div>'+verEtapa(id))
}
const actualPC=()=>h.finalizado_en||h.estado==='Rendido'?'rendicion':h.estado==='Preparando'?'preparacion':'calle';
function pasosPC(){
 return '<nav class="vj-pc-nav" aria-label="Etapas">'+[['recorrido','Ordenar ruta'],['preparacion','Preparación'],['calle','En la calle'],['rendicion','Rendición']].map(([key,t])=>'<button data-a2="etapaPC" data-k="'+key+'" aria-pressed="'+((editando?'recorrido':consultaPaso||actualPC())===key)+'" '+(key===actualPC()?'aria-current="step"':'')+'>'+t+'</button>').join('')+'</nav>'
}
function pintar(keep=false){
 dibujarFuera();
 const ps=h.paradas,en=h.estado==='En la calle',prep=h.estado==='Preparando',fin=h.estado==='Rendido',sig=ps.find(p=>!p.resultado);
 vista=esPC()?'oficina':'trabajo';
 const abiertos=keep?[...d.querySelectorAll('details[open][data-ped]')].map(t=>t.dataset.ped):[];
 let html='';
 if(esTablet()){
  html+=prep?(ok('reparto.armado')||ok('reparto.cargar')?telefono(ps):small('Sin permiso de preparación')):guia('nav','Reparto',fin||h.finalizado_en?'Reparto finalizado':'La ruta está en tu celular',act('lista','Volver a Reparto','back','','','pale'),'','pase')
 }else if(cel()){
  html+=prep?guia('time','Reparto','Esperando salida',small('Iniciá el reparto en el iPad.')+(lista?.plan&&!h.prueba?act('sumarCelular','Sumar pedidos','plus','','','blue'):'')):!allowed('reparto.ruta')?small('Sin acceso a la ruta'):en&&sig?calle(sig):regreso(ps)
 }else{
  const paso=consultaPaso||actualPC();
  if(ficha||paso==='preparacion')html+=oficina(ps);
  else if(paso==='recorrido')html+=card('Orden de entrega',(puedeOrdenCalle()?act('editarOrdenCalle','Cambiar orden','reload','','','pale'):'')+ps.map(p=>B('ficha',p.pos+' · '+p.cliente+' · '+(p.direccion||'Sin dirección'),p.pedido,'','soft')).join(''));
  else if(paso==='calle')html+=card('Entregas · '+ps.filter(p=>p.resultado).length+' / '+ps.length,ps.map(p=>line(order(p)+esc(p.cliente)+small(comoQuedo(p)||(p.llegada?'En el domicilio':!h.salida?'Sin salir':p===sig?'Próxima entrega':'Pendiente'))+B('ficha',p.extra?'Ver parada':p.resultado?'Ver pedido':cobro(p),p.pedido,'','soft'))).join(''));
  else if(!h.finalizado_en&&!fin)html+=card('Rendición parcial',small('Efectivo · '+cash(efectivoDe(ps)))+(soloPedidos(ps).filter(p=>p.resultado).map(p=>ticket(p,true)).join('')||small('Todavía no hay entregas.')));
  else if(fin&&!recibo)html+=resumen(ps);
  else html+=rendicion(ps);
  if(!ficha)html=cartelFinalizar(h)+html
 }
 if(!cel()&&en&&(!consultaPaso||consultaPaso==='calle')&&!ficha)html+=botonSalida();
 const actual=[h.id,vista,ficha,consultaPaso,h.estado,h.finalizado_en,recibo,sig?.pedido].join('|');
 const seguimiento=!h.libre&&esPC()&&((consultaPaso||actualPC())!=='rendicion'||!!ficha);
 if(seguimiento)html='<div class="vj-seguimiento" id="vj-seguimiento" data-v="'+esc(h.id)+'"><div id="vj-trabajo">'+html+'</div>'+mapaHTML()+'</div>';
 put(esPC()?'':nombreRuta(h),html,keep&&última===actual);última=actual;
 if(esPC()){ref('titulo').innerHTML=h.libre?'Preparación':pasosPC();ref('titulo').closest('.vj-head').classList.add('pc-nav');if(ref('efectivo')&&vistazo===h.id)ref('efectivo').value=conteoGuardado}
 if(seguimiento)mapaActivo();if(esPC()&&!keep&&rtMovimiento())(ref('trabajo')||ref('main')).animate?.([{opacity:.35,translate:'0 8px'},{opacity:1,translate:'0 0'}],{duration:230,easing:'ease-out'});
 if(ref('chico'))mapaRuta(ps,ref('chico'));
 if(ref('pago'))pagoElegido('');
 if(ref('instruccion'))elegirCobro(ref('instruccion').value);
 if(abiertos.length)d.querySelectorAll('details[data-ped]').forEach(t=>{if(abiertos.includes(t.dataset.ped))t.open=true});
 saldo()
}
const abierto=()=>document.querySelector('dialog[open],#ap-raiz:not([hidden]),#rc-raiz:not([hidden])');
let cobroPrevio=null;
async function detalle(v,keep=false,dato=null,externo=false){
 let remoto=dato;
 for(let i=0;!dato&&i<3;i++){
  const n=cola?.confirmadas()??0;
  remoto=await rpc({a:'detalle',v});
  if(!cola?.atrasada(remoto,n))break
 }
 const next=cola&&!dato?cola.vista(remoto):remoto;
 if(!next||next.libre&&!next.paradas.length||next.estado==='Cancelado')return listado();
 if(cargaLocal&&cargaLocal.base.id!==v)cargaLocal=null;
 const anterior=h?.id===v?h:null,prev=anterior?.paradas.find(p=>!p.resultado)?.pedido;
 const nota=ref('nota')?.value,pago=ref('pago')?.value,efectivo=ref('efectivo')?.value,monto=ref('monto')?.value,instr=ref('instruccion')?.value;
 const orden=w=>w?.paradas.find(p=>p.pedido===ficha);
 const mismo=(a,b)=>a&&b&&a.instruccion===b.instruccion&&a.pagado===b.pagado&&a.importe===b.importe;
 if(!anterior)pospuesta.clear();
 if(!anterior||next.estado!==h.estado||next.finalizado_en!==h.finalizado_en){if(!anterior||!esPC())consultaPaso='';docPaso=cambioPaso=null;recibo=false;ficha='';revisando='';viendoPreparado=enCorreccion=null;cobroPrevio=null}
 const doc=editando?salirEditor():null;
 if(equipo(next)!=='pc')organizar=false;
 h=next;prueba=h.prueba;modo='viaje';setTimeout(guardarCopia,0);if(ficha&&!h.paradas.some(p=>p.pedido===ficha))ficha='';
 if(esOficina()&&!h.libre&&h.estado==='Preparando'&&h.fecha!==fecha){
  fecha=h.fecha;fechaElegida=true;
  lista={...lista,libres:[]};invalidar()
 }
 pintar(keep);
 if(doc&&ref('instruccion')&&doc.k===ficha&&doc.firma===firmaDoc(orden(next)))elegirCobro(doc.valor);
 if(prev&&prev===h.paradas.find(p=>!p.resultado)?.pedido){
  if(ref('nota')&&nota)ref('nota').value=nota;
  const actual=h.paradas.find(p=>!p.resultado);
  if(ref('pago')&&mismo(anterior.paradas.find(p=>!p.resultado),actual)){
   const back=cobroPrevio?.k===prev&&cobroPrevio.firma===JSON.stringify(actual.bajas)?cobroPrevio:null;
   ref('monto').value=monto??back?.monto??'';
   pagoElegido(pago||back?.pago||'');cobroPrevio=null
  }
 }
 if(externo&&anterior&&ref('instruccion')&&instr!=null&&mismo(orden(anterior),orden(next)))elegirCobro(instr)
 if(efectivo&&ref('efectivo')&&anterior?.finalizado_en===next.finalizado_en){ref('efectivo').value=efectivo;saldo()}
}
function mismaParada(a,b,k){
 const parada=w=>w?.paradas.find(p=>p.pedido===k);
 const p=parada(a),q=parada(b);
 return !!p&&!!q&&a.id===b.id&&a.estado===b.estado&&a.correcciones?.[k]===b.correcciones?.[k]&&JSON.stringify({...p,pos:null,geo:null})===JSON.stringify({...q,pos:null,geo:null})
}
// Un guardado sin respuesta puede haberse aplicado igual. La solicitud exacta se
// anota en el equipo ANTES de enviarla y sólo se repite tal cual: el servidor
// reconoce el mismo identificador y no la aplica dos veces.
// Un código propio de la base (5 caracteres) es una respuesta definitiva, salvo saturación.
const respuestaIncierta=(status,error)=>/^[0-9A-Z]{5}$/.test(error?.code||'')?/^(57014|53|08)/.test(error.code):
 status===0||status>=500||status===401||/^PGRST(003|30\d)$/.test(error?.code||'')||
 /failed to fetch|networkerror|load failed|timeout|timed out/i.test(error?.message||'');
// Sólo este rechazo asegura que el cambio no se aplicó: el servidor lo da después de buscar el identificador.
const noAplicado=err=>/viaje cambió/i.test(err?.message||'');
let incierta=null,confirmando=null,relojIncierta=null,intentosInciertos=0;
const claveIncierta=()=>'vj-incierta:'+user;
function cargarIncierta(){
 incierta=null;intentosInciertos=0;
 try{const r=JSON.parse(localStorage.getItem(claveIncierta())||'null');if(r?.req?.op&&r.req.a)incierta=r}catch{}
 dibujarIncierta();programarIncierta(1500)
}
function anotarIncierta(r){
 incierta=r;
 try{if(r)localStorage.setItem(claveIncierta(),JSON.stringify(r));else localStorage.removeItem(claveIncierta())}catch{}
 dibujarIncierta()
}
function dibujarIncierta(){
 const el=d&&ref('incierta');if(!el)return;
 const ver=incierta&&(incierta.rechazo||incierta.espera);
 el.hidden=!ver;
 if(!ver){el.textContent='';return}
 el.innerHTML='<span>'+esc(incierta.rechazo?(incierta.seguro?'No se guardó: '+incierta.texto+'. Revisá la ruta y repetí el paso.':
   'No se pudo confirmar: '+incierta.texto+'. '+incierta.rechazo+' Revisá si figura en la ruta antes de repetirlo.'):
  'Falta confirmar: '+incierta.texto+'. La app lo revisa sola. No lo repitas.')+'</span>'+
  B(incierta.rechazo?'inciertaVista':'inciertaRevisar',incierta.rechazo?'Entendido':'Revisar ahora','','','soft')
}
function programarIncierta(ms){
 clearTimeout(relojIncierta);relojIncierta=null;
 if(incierta&&!incierta.rechazo)relojIncierta=setTimeout(revisarIncierta,ms??Math.min(60000,5000*2**Math.min(intentosInciertos,4))+Math.random()*2000)
}
const rechazarIncierta=(r,err)=>anotarIncierta({...r,rechazo:err.message.replace(/[.\s]*$/,'.'),seguro:noAplicado(err)});
// Devuelve la respuesta si el servidor la confirmó, null si la rechazó, o falla si sigue incierta.
function confirmarIncierta(){
 if(confirmando)return confirmando;
 const r=incierta,clave=user;
 return confirmando=(async()=>{
  try{
   const res=await rpc(r.req);
   if(incierta===r)anotarIncierta(null);
   intentosInciertos=0;
   return res||{v:r.req.v}
  }catch(err){
   if(err.incierto||err.sesion||user!==clave||!d){intentosInciertos++;throw err}
   if(incierta===r)rechazarIncierta(r,err);
   return null
  }
 })().finally(()=>{confirmando=null})
}
async function revisarIncierta(){
 relojIncierta=null;
 if(!incierta||incierta.rechazo||!d)return;
 if(busy||document.hidden||!navigator.onLine||activeTab!=='reparto'){programarIncierta(3000);return}
 const texto=incierta.texto;
 try{if(await confirmarIncierta())status('Confirmado: '+texto+'.');invalidar()}
 catch{programarIncierta()}
}
const contenido=({v,version,op,detalle,...x})=>JSON.stringify(Object.keys(x).sort().filter(k=>x[k]!==undefined).map(k=>[k,x[k]]));
async function enviarSeguro(req,base){
 const p=base?.paradas?.find(t=>t.pedido===req.k);
 const r={req,t:Date.now(),texto:[pasosLocales[req.a]||'Cambio de ruta',p?.cliente,req.pago].filter(Boolean).join(' · ')};
 anotarIncierta(r);
 for(let i=0;;i++){
  try{
   const res=await rpc(req);
   if(incierta===r)anotarIncierta(null);
   return res
  }catch(err){
   if(err.sesion)throw err; // Queda anotada en la cuenta que la envió.
   if(!err.incierto){
    if(incierta===r){if(i&&!noAplicado(err))rechazarIncierta(r,err);else anotarIncierta(null)}
    throw err
   }
   if(i||!navigator.onLine){
    if(incierta===r)anotarIncierta({...r,espera:true});
    intentosInciertos=0;programarIncierta();
    throw Object.assign(Error('Todavía no se confirmó. La app lo revisa sola.'),{incierto:true})
   }
   status('Confirmando el cambio…');
   await new Promise(ok=>setTimeout(ok,1000+Math.random()*1000))
  }
 }
}
// Lo que hace el repartidor en una parada vale aunque en el medio cambien el orden o el estado de las otras.
const enPuerta=['llegue','cumplirExtra','bajaPedido','foto','comprobante','entrega','ausente'];
// El orden elegido sigue sirviendo si nadie lo cambió antes y no mueve una parada recién empezada.
const ordenVigente=(a,b,ids)=>JSON.stringify(a.paradas.map(p=>p.pedido))===JSON.stringify(b.paradas.map(p=>p.pedido))&&b.paradas.every((p,j)=>!paradaFija(p)||ids[j]===p.pedido);
async function guardarOperacion(x,base=h){
 if(incierta?.rechazo)anotarIncierta(null);
 if(incierta){
  const previa=incierta;
  const mismo=previa.req.v===base?.id&&contenido(previa.req)===contenido(x);
  let res;
  try{res=await confirmarIncierta()}
  catch(err){programarIncierta();if(!err.incierto)throw err;throw Object.assign(Error('Primero hay que confirmar el cambio anterior. La app lo revisa sola.'),{incierto:true})}
  if(res&&mismo)return res;
  if(res){
   if(h)await detalle(h.id,true);
   throw Error('Se confirmó: '+previa.texto+'. Revisá la ruta y repetí este paso.')
  }
  if(!mismo||!incierta?.seguro)throw Error('Revisá el aviso del cambio anterior.');
  anotarIncierta(null)
 }
 const v=base?.id,req={...x,v,version:base?.version,op:crypto.randomUUID(),detalle:'si'};
 let r;
 const seguro=v!=='sin-ruta';
 try{r=await (seguro?enviarSeguro(req,base):rpc(req))}
 catch(err){
  // Otra parada puede avanzar mientras se guarda una foto o un remito.
  // Reintentar solo si la parada propia sigue idéntica y el viaje no cambió de etapa.
  const plan=['ordenar','incorporar'].includes(x.a),orden=x.a==='ordenarCalle';
  if(!v||!/viaje cambió/i.test(err.message)||!plan&&!orden&&(!x.k||!['pesada','separar','consigna','controlPedido','cargaPedido','cargaParcial','ajustar','reabrirProducto',...enPuerta].includes(x.a)))throw err;
  const fresh=await rpc({a:'detalle',v});
  if(!fresh||fresh.estado!==base.estado)throw err;
  if(orden?!ordenVigente(base,fresh,x.ids):plan?planActual(fresh)!==planActual(base):!mismaParada(base,fresh,x.k))throw err;
  const otra={...req,version:fresh.version};
  r=await (seguro?enviarSeguro(otra,base):rpc(otra))
 }
 return r
}
// Un borrador en la ruta abierta. Sólo se crea antes de transmitir.
// Nunca repetir automáticamente una operación con resultado incierto.
const pasosLocales={
 separar:'Armado',ajustar:'Ajuste de productos',pesoManual:'Peso',documentar:'Remito',
 consigna:'Instrucción de cobro',controlPedido:'Control',cargaPedido:'Carga',
 salir:'Salida',llegue:'Llegada',cumplirExtra:'Parada extra',bajaPedido:'Descarga',
 entrega:'Entrega',ausente:'Ausencia',finalizar:'Fin del reparto',rendir:'Rendición',
 pesada:'Foto de balanza',sustifoto:'Foto de sustituto',foto:'Foto de entrega',comprobante:'Comprobante'
};
function prepararSinRed(x,archivoLocal){
 const base=h,sesion=epoch,cuenta=user;
 if(!base||!Object.prototype.hasOwnProperty.call(pasosLocales,x.a))throw Error('Esta operación necesita conexión. No se envió nada.');
 const p=base.paradas.find(t=>t.pedido===x.k);
 const dlg=document.createElement('dialog');
 dlg.id='vj-local';dlg.setAttribute('aria-labelledby','vj-local-t');
 const texto=[pasosLocales[x.a],p?.cliente,p?.tareas?.find(t=>t.id===x.i)?.producto,
  x.pago,x.efectivo!=null?cash(x.efectivo):'',x.nota].filter(Boolean).join(' · ');
 dlg.innerHTML='<h2 id="vj-local-t">Borrador sin enviar</h2><p>'+esc(texto)+'</p>'+
  '<p>Solo en esta pestaña. Mantenela abierta. Cuando vuelva la conexión, revisá el paso antes de enviarlo.</p>'+
  '<p role="status"></p><button type="button">Revisar y enviar</button><button type="button">Descartar borrador</button>';
 const [enviarBtn,descartar]=dlg.querySelectorAll('button'),aviso=dlg.querySelector('[role=status]');
 const vigente=()=>dlg.isConnected&&sesion===epoch&&cuenta===state.who&&state.pin&&h===base&&activeTab==='reparto';
 const salir=()=>{dlg.close();dlg.remove();invalidar()};
 dlg.oncancel=e=>e.preventDefault();
 descartar.onclick=()=>{if(!busy&&confirm('¿Descartar este borrador sin enviarlo?'))salir()};
 enviarBtn.onclick=()=>{
  if(busy)return;
  if(!navigator.onLine){aviso.textContent='Todavía sin conexión. El borrador sigue pendiente.';return}
  if(!vigente()){aviso.textContent='La sesión o ruta cambió. Volvé a revisarla.';return}
  run(async()=>{
   aviso.textContent='Verificando la ruta…';
   let actual;
   try{actual=await rpc({a:'detalle',v:base.id})}
   catch{aviso.textContent='No se pudo comprobar la ruta. El borrador sigue pendiente.';return}
   if(!vigente()||!actual||actual.id!==base.id||actual.estado!==base.estado||
      actual.version!==base.version&&!enPuerta.includes(x.a)||(x.k&&!mismaParada(base,actual,x.k))){
    aviso.textContent='Cambió la ruta. No se envió nada. Descartá el borrador y revisá los cambios.';
    enviarBtn.disabled=true;return
   }
   if(!confirm('¿Enviar ahora? '+texto)){aviso.textContent='Pendiente de envío.';return}
   if(!vigente()||!navigator.onLine){aviso.textContent='No se envió. Revisá la conexión y la sesión.';return}
   salir();
   if(archivoLocal)return subir(archivoLocal);
   return x.a==='llegue'?llegar(x.k):enviar(x)
  },'Guardando…')
 };
 d.append(dlg);dlg.showModal()
}
// Pedidos que oficina pasó a retiro (o canceló) con la ruta ya armada. Se avisa sin frenar a nadie.
let sueltos=[];
const PASO_A_RETIRO='Pasó a retiro',comoQuedo=p=>p.novedad===PASO_A_RETIRO?PASO_A_RETIRO:p.resultado,claveVistos=()=>'vj-fuera:'+user;
const vistosFuera=()=>{try{return JSON.parse(localStorage.getItem(claveVistos()))||[]}catch{return []}};
function avisosFuera(){
 const ruta=h?.estado==='Preparando'?(h.a_retiro||[]).map(p=>({...p,texto:p.cargado?'pasó a retiro. Bajá sus productos de la camioneta.':'pasó a retiro y salió de esta ruta. Seguí con los demás.',boton:p.cargado?'Ya los bajé':''})):
  ['En la calle','Regreso'].includes(h?.estado)&&!h.finalizado_en?h.paradas.filter(p=>p.novedad===PASO_A_RETIRO&&!p.vuelta_ok).map(p=>({k:p.pedido,cliente:p.cliente,id:p.pedido+p.entrega_en,texto:cel()?'pasó a retiro: no vayas. Traé sus productos al depósito.':'pasó a retiro. Sus productos vuelven al depósito con el reparto.'})):[];
 const vistos=vistosFuera();
 return ruta.concat(sueltos.filter(t=>!ruta.some(p=>p.k===t.k)).map(t=>({...t,texto:'ya no va en esta ruta: oficina cambió el pedido. Seguí con los demás.'}))).filter(p=>!vistos.includes(p.id))
}
function dibujarFuera(){
 const el=d&&ref('fuera');if(!el)return;
 const html=avisoOrden()+avisosFuera().map(p=>'<div><span><b>'+esc(p.cliente||'Un pedido')+'</b> '+esc(p.texto)+'</span>'+B('fueraVisto',p.boton||'Entendido',p.k,p.id,'soft')+'</div>').join('');
 if(el._html===html)return;
 el._html=html;el.innerHTML=html;el.hidden=!html
}
function fueraVisto(k,id){
 sueltos=sueltos.filter(t=>t.k!==k);
 try{localStorage.setItem(claveVistos(),JSON.stringify([...vistosFuera(),id].slice(-60)))}catch{}
 dibujarFuera();ajustarPantalla()
}
const avisoSinRed='Sin conexión. Marcas pendientes: se guardan solas cuando vuelva.';
let cola,abriendo,pendientesLocales=0;
const cuantas=n=>n+(n===1?' pendiente':' pendientes');
// Pedidos que cambiaron en otro equipo y la persona tiene que mirar.
const porRevisar=filas=>[...new Map(filas.filter(q=>q.conflicto).map(q=>[q.x.k,q.base?.cliente||'un pedido']))];
function dibujarCola(filas,error,guardando){
 const boton=ref('cola'),revisar=porRevisar(filas);
 pendientesLocales=filas.length+guardando;
 if(!pendientesLocales&&ref('aviso').textContent===avisoSinRed)status('');
 boton.hidden=false;
 boton.classList.toggle('espera-local',!!(filas.length||error||guardando));
 boton.textContent=guardando?'Guardando en el equipo…':revisar.length?'Revisar '+(revisar.length>1?revisar.length+' pedidos':'el pedido de '+revisar[0][1]):
  error?error+(filas.length?' · '+cuantas(filas.length):''):
  filas.length?cuantas(filas.length)+(navigator.onLine?' · Guardando…':' · Sin conexión'):
  navigator.onLine?'Sin pendientes':'Sin conexión';
}
async function iniciarCola(){
 const sesion=epoch,quien=user;
 const activo=()=>sesion===epoch&&d?.isConnected&&state.who===quien&&!!state.pin;
 const uid=(await sb.auth.getSession()).data.session?.user?.id;
 if(!uid||!activo())throw Error('Revisá tu sesión para guardar en este equipo.');
 async function verificar(){
  if(!activo()||(await sb.auth.getSession()).data.session?.user?.id!==uid||!activo())throw Error('Sesión cambiada')
 }
 const nueva=await ColaPreparacion.iniciar({
  cuenta:JSON.stringify([uid,quien]),activo,cambio:dibujarCola,refrescar:invalidar,
  fuera:p=>{sueltos=[...sueltos.filter(t=>t.k!==p.k),{...p,id:crypto.randomUUID()}];dibujarFuera()},
  async consultar(x){
   await verificar();
   const {data,error}=await d.consultar('marcial_viajes',{x});
   if(error)throw Object.assign(Error(error.message),{code:error.code});
   return data
  },
  async subir(archivo,blob){
   await verificar();
   if(!puedePreparar('pesada'))throw Object.assign(Error('Sin permiso para subir la foto.'),{code:'42501'});
   const {error}=await sb.storage.from('preparacion').upload(archivo,blob,{contentType:'image/jpeg',upsert:false});
   if(error&&!/^(Duplicate|ResourceAlreadyExists)$/.test(error.error||error.code||'')&&!/already exists/i.test(error.message)){
    if(Number(error.statusCode)===403)throw Object.assign(Error('Revisá el permiso para subir fotos.'),{code:'42501'});
    throw error
   }
  }
 });
 if(!activo()){nueva.cerrar();throw Error('Sesión cambiada')}
 cola=nueva;return cola
}
function puedePreparar(a){
 const permiso={pesoManual:'peso',separar:'separar',pesada:'foto',controlPedido:'control',cargaPedido:'cargar',cargaParcial:'cargar'}[a];
 return !!permiso&&ok('reparto.'+permiso)
}
function iniciarDiario(){
 const inicio=epoch;
 if(!abriendo)abriendo=iniciarCola().catch(()=>{
  if(d&&inicio===epoch){abriendo=null;dibujarCola([],'Almacenamiento local no disponible',0)}
  return null
 });
 return abriendo
}
async function diario(){
 const q=cola||await iniciarDiario();
 if(!q||q!==cola)throw Error('No se pudo guardar en el equipo. Revisá la sesión y el almacenamiento.');
 return q
}
function nombrePendiente({x,base:b,toques}){
 const t=b?.producto||'';
 return x.a==='pesada'?'Foto de '+t:x.a==='pesoManual'?'Peso de '+t+': '+String(x.peso).replace('.',',')+' kg':
  x.a==='separar'?'Armado de '+t:x.a==='controlPedido'?'Control del pedido':x.a==='cargaPedido'?'Carga completa del pedido':
  'Marca de carga: '+(x.items||[]).filter(i=>toques?i.id in toques:x.marcas?.[i.id]).map(i=>i.producto).join(', ')
}
function verPendientes(){
 const filas=cola?.pendientes()||[],revisar=porRevisar(filas);
 const fila=r=>line(esc(nombrePendiente(r))+(r.x.archivo&&allowed('reparto.ver_foto')?B('verPendiente','Ver foto',r.id):''));
 if(revisar.length)return panel(revisar.length>1?'Revisá estos pedidos':'Revisá este pedido',revisar.map(([k,cliente])=>{
  const suyas=cola.afectadas(k);
  return '<section class="vj-revisar"><strong>'+esc(cliente)+'</strong><p>'+esc([...new Set(suyas.map(r=>r.conflicto).filter(Boolean))].join(' '))+'</p>'+
   small('Esto no se guardó:')+suyas.map(fila).join('')+
   '<p>Fijate cómo quedó el pedido y volvé a marcar lo que falte. Lo demás no se toca.</p>'+
   act('descartarPendiente','Entendido, lo reviso','check',k)+'</section>'
 }).join(''));
 return panel('Por guardar',filas.map(r=>'<section><strong>'+esc(r.base?.cliente||'')+'</strong>'+fila(r)+'</section>').join('')+
  small(filas.length?'Se guarda solo. No hace falta repetirlo.':'Está todo guardado.')+(filas.length?B('sincronizarAhora','Guardar ahora'):''))
}
function local(x){return h&&!h.prueba&&h.estado==='Preparando'&&ColaPreparacion.tipos.has(x.a)}
async function guardarLocal(x,blob){
 if(!puedePreparar(x.a))throw Error('Tu puesto no permite este paso.');
 const base=h,sesion=epoch,q=await diario();
 if(base!==h||sesion!==epoch)throw Error('Revisá el pedido actualizado.');
 const local=await q.agregar(base,x,blob);
 if(sesion!==epoch)return;
 if(['controlPedido','cargaPedido'].includes(x.a)){limpiarMarcas();revisando=''}
 if(x.a==='separar')enCorreccion=null;
 await detalle(base.id,['pesoManual','pesada'].includes(x.a),local)
}

async function enviar(x){
 if(local(x))return guardarLocal(x);
 if(pendientesLocales&&['editarProductos','quitarFoto','salir','finalizar','rendir','documentar','ordenar','incorporar','cancelar','reiniciar','revisar','reabrirProducto','corregirPaso','ajustar'].includes(x.a)){
  if(cola&&porRevisar(cola.pendientes()).length)throw Object.assign(Error('Primero revisá el pedido que cambió.'),{revisar:true});
  throw Error(navigator.onLine?'Todavía se está guardando lo último que marcaste. Esperá un momento y volvé a tocar.':'Sin conexión: falta guardar lo último que marcaste. Volvé a tocar cuando haya señal.')
 }
 if(!navigator.onLine&&!x.archivo)return prepararSinRed(x);
 if(['crear','ordenar','incorporar'].includes(x.a)){
 if(!seleccion().some(t=>!t.extra))throw Error('Elegí al menos un pedido.');
 x.extras=Object.fromEntries(extras.filter(p=>x.ids.includes(p.pedido)).map(p=>[p.pedido,{cliente:p.cliente,direccion:p.direccion,geo:p.geo}]));
 x.quitarExtras=(h?.paradas||[]).filter(p=>p.extra&&!x.ids.includes(p.pedido)).map(p=>p.pedido)
 }
 if(x.a==='crear'&&!prueba){
  const ps=soloPedidos(seleccion());
  x.origenes=Object.fromEntries(ps.map(p=>[p.pedido,[p.fecha??null,p.destino??null,p.direccion??null,p.cliente]]))
 }
 const r=await (x.a==='incorporar'?incorporarNuevos(x):guardarOperacion(x));
 if(['cancelar','reiniciar'].includes(x.a)){limpiarMarcas();actualizarEstados();return listado()}
 if(['controlPedido','cargaPedido','bajaPedido','revisar','entrega','ausente'].includes(x.a)){limpiarMarcas();revisando=''}
 if(x.a==='consigna'){docPaso=null}
 if(x.a==='corregirPaso'){
  consultaPaso='';ficha='';cambioPaso=docPaso=null;viendoPreparado=null;revisando='';
  if(borrador?.clave.startsWith(['vj',user,h.id,x.k,''].join('/')))limpiarMarcas();
  if(esTablet()&&x.paso==='armado')enCorreccion=[x.k,x.i]
 }
 if(x.a==='incorporar'||x.a==='crear'){
  lista={...lista,libres:lista.libres.filter(p=>!x.ids.includes(p.pedido))};
  invalidar()
 }
 if(x.a==='reabrirProducto'){viendoPreparado=null;enCorreccion=[x.k,x.i]}
 if(x.a==='separar')enCorreccion=null;
 if(x.a==='entrega'||x.a==='ausente')cobroPrevio=null;
 try{await detalle(r.v,['editarProductos','quitarFoto','pesoManual','consigna','documentar','pesada','comprobante','foto','verificar','recibir','resolver','ajustar'].includes(x.a),r.detalle)}
 catch(err){if(!err.incierto)throw err;invalidar();throw Error('El cambio quedó guardado. La pantalla se actualiza al recuperar la conexión.')}
 if(['crear','incorporar','corregirPaso','deshacerSalida','salir','entrega','ausente','finalizar','rendir','reabrir'].includes(x.a))actualizarEstados()
}

async function accion(b){
 if(b.dataset.a2==='marcarSumar')return marcarSumar(b);
 const {a2:a,k,i}=b.dataset, p=h?.paradas.find(t=>t.pedido===k);let x={a,k,i}; 
 if(a==='cola')return verPendientes();
 if(a==='fueraVisto')return fueraVisto(k,i);
 if(a==='inciertaVista')return anotarIncierta(null);
 if(a==='inciertaRevisar'){clearTimeout(relojIncierta);await confirmarIncierta();invalidar();return}
 if(a==='sincronizarAhora'){cerrarPanel();(await diario()).reanudar();invalidar();return}
 if(a==='descartarPendiente'){
  await cola.descartar(k);limpiarMarcas();cerrarPanel();
  if(h&&modo==='viaje')await detalle(h.id,true);
  if(porRevisar(cola.pendientes()).length)verPendientes();
  return
 }
 if(a==='verPendiente'&&allowed('reparto.ver_foto')){
  const dlg=b.closest('dialog'),blob=await cola.foto(k);if(!blob||!dlg.isConnected)return;
  const img=new Image(),url=URL.createObjectURL(blob);img.src=url;img.style.maxWidth='100%';
  img.onload=img.onerror=()=>URL.revokeObjectURL(url);b.replaceWith(img);return
 }
 if(a==='posponer'||a==='retomar'){
 const candidatos=soloPedidos(h.paradas).filter(q=>!q.incidencia&&q.etapa!=='listo'&&q.tareas.some(t=>!t.hecho));
 const otros=candidatos.filter(q=>q.pedido!==k);
 if(a==='posponer')pospuesta.add(k);
 const disponibles=a==='retomar'?[p]:otros.some(q=>!pospuesta.has(q.pedido))?otros.filter(q=>!pospuesta.has(q.pedido)):otros;
 for(const z of sector){
 const q=disponibles.find(q=>q?.tareas.some(t=>!t.hecho&&t.zona===z));
 if(q){pospuesta.delete(q.pedido);enCorreccion=viendoPreparado=null;recordarArmado({p:q,t:q.tareas.find(t=>!t.hecho&&t.zona===z)},false);pintar();return}
 }
 return
 }
 if(a==='previos'){lista=await rpc({a:'lista',fecha});return seleccionarPrevios()}
 if(a==='lote'){
 const elegidos=[...d.querySelectorAll('.vj-previos input:checked')].map(el=>el.value);
 if(!elegidos.length||elegidos.length>100)throw Error('Elegí entre 1 y 100 pedidos.');
 lote=elegidos;cerrarPanel();return detalle('sin-ruta')
 }
 if(a==='agregarExtra'&&enTablero()&&esOficina()){
 const punto=await UbicacionCliente.elegir({extra:true,nombre:'Agregar parada',tarea:''});
 if(!punto)return;
 const pedido='EXTRA:'+crypto.randomUUID();
 extras.push({pedido,cliente:punto.nombre,direccion:punto.direccion,geo:punto.latitud==null?null:[punto.latitud,punto.longitud],extra:true,fecha,prueba:false,tareas:[],items:[]});
 ids.splice(ids.length-(editando?cantidadFija(h):0),0,pedido);origen='';posicion='';darOrden();dibujarPlano(true);return
 }
 if(a==='quitar'&&enTablero()&&k?.startsWith('EXTRA:')){
 ids=ids.filter(y=>y!==k);extras=extras.filter(y=>y.pedido!==k);posicion='';darOrden();dibujarPlano(true);return
 }
 if(a==='cumplirExtra'&&cel())return enviar({a,k});
 if(a==='organizar'||a==='finOrden'){const previo=organizar;organizar=a==='organizar';try{return await listado()}catch(err){organizar=previo;throw err}}
 if(a==='organizarActual'){organizar=true;try{return await abrirRuta(h.id)}catch(e){organizar=false;throw e}}
 if(a==='sumarCelular'){
  const dia=fecha;organizar=true;fecha=h.fecha;fechaElegida=true;
  try{await abrirRuta(h.id)}catch(e){organizar=false;fecha=dia;throw e}
  if(!sinAsignar())return status('No quedan pedidos sin ruta para sumar.');
  return pendientesRuta()
 }
 if(a==='volverIPad'){if((ids.length!==h.paradas.length||ids.some((id,j)=>id!==h.paradas[j]?.pedido))&&!confirm('¿Salir sin guardar el orden?'))return;organizar=false;return detalle(h.id)}
 if(a==='pesoPC'){
 const t=p.tareas.find(t=>t.id===i);
 panel('Peso real · kg','<p>'+esc(t.producto)+'</p><input id="vj-kg" inputmode="decimal" aria-label="Peso real en kg" value="'+esc(String(t.peso||''))+'">'+B('aceptarKg','Guardar peso',k,i));
 return
 }
 if(a==='aceptarKg'){
 const peso=Number(ref('kg').value.replace(',','.'));if(!(peso>0&&peso<=150))throw Error('Ingresá un peso mayor a 0 y de hasta 150 kg.');
 return enviar({a:'pesoManual',peso,k,i,anterior:p.tareas.find(t=>t.id===i).peso??null})
 }
 if(a==='documentar')return enviar({a,k});
 if(a==='llegue'&&!allowed('reparto.llegar'))throw Error('Sin permiso para registrar la llegada.');
 if(['baja','bajaPedido','entrega','ausente','parcial','pago','devolucion','volverBaja'].includes(a)&&!allowed('reparto.entregar'))throw Error('Sin permiso para registrar la entrega.');
 if(a==='pago'&&!allowed('reparto.cobrar'))throw Error('Sin permiso para registrar el cobro.');
 if(['iniciarPedido','completarArmado','verPreparado','reabrirProducto','separar','ajustar','simular','simularSub','faltante','sustituto','revisar','corregir','salir','control','carga','controlPedido','cargaPedido','incidencia'].includes(a)&&!esTablet())throw Error('Usá el iPad');
 if(['llegue','baja','bajaPedido','entrega','ausente','parcial','pago','retornar','finalizar','reabrir','devolucion','volverBaja'].includes(a)&&!cel())throw Error('Usá el iPhone');
 if(['guardarDoc','rendir','recibir','verificar','reorden','crear'].includes(a)&&!esPC())throw Error('Solo oficina');
 if(a==='iniciarPedido'){
  if(h.estado!=='Preparando'||focoArmado?.k!==k||focoArmado.i!==i||focoArmado.abierto)return;
  const t=p?.tareas.find(t=>t.id===i&&!t.hecho);
  if(!t||p.incidencia)return;
  recordarArmado({p,t},true);pintar();return
 }
 if(a==='sacarPedido'&&p&&h.estado==='Preparando')return liberar(p);
 if(a==='liberarRuta')return liberar();
 if(a==='confirmarLiberar'&&esOficina()){
  if(k&&!p)throw Error('Pedido no disponible');
  const v=h.id,seguir=k&&h.paradas.length>1;
  await guardarOperacion({a:k?'sacarPedido':'liberarRuta',k,deposito:i});
  cerrarPanel();actualizarEstados();invalidar();
  if(seguir){lista=await rpc({a:'lista',fecha});return detalle(v,true)}
  return listado()
 }
 if(a==='productosRuta'&&p&&esOficina()&&!h.prueba&&h.estado==='Preparando'&&ok('pedido.editar')){
  const fila=state.pedidos.find(t=>t.id===k);
  if(!fila||fila.enCola||fila.errorCola)throw Error('Actualizá el pedido antes de editarlo');
  if(p.remito||Object.keys(p.cargas||{}).length||Object.keys(p.controles||{}).length)throw Error('Volvé a preparación antes de editar productos');
  const viaje=h.id, sesion=epoch;
  const {data,error}=await sb.from('pedidos').select(PED_COLS_).eq('id',k).is('eliminado_en',null).single();
  if(error)throw error;
  const lineas=data.pedido_items.sort((a,b)=>a.orden-b.orden||a.id-b.id);
  const antes=lineas.map(it=>[String(it.id),it.producto,Number(it.cantidad),it.fetear,it.sin_cuero,it.medida,it.en_unidades]);
  const vigente=()=>sesion===epoch&&h?.id===viaje&&h.estado==='Preparando'&&state.who===user&&activeTab==='reparto';
  if(!vigente())return;
  openPedidoEdit(k,{...mapPedido_(data),guardarEnPreparacion:async items=>{
   if(!vigente()||busy||!navigator.onLine)throw Error('Revisá la conexión y volvé a abrir el pedido.');
   const cambios=items.map((it,orden)=>{
    const original=lineas.find(o=>o.id===it.id),medida=medidaGuardar(it);
    const igual=original?.producto===it.prod&&original.medida===medida;
    return {id:it.id||null,producto:it.prod,cantidad:Number(it.qty),fetear:!!it.fetear,sin_cuero:!!it.sinCuero,en_unidades:igual?original.en_unidades:!!it.unidades,medida,orden}
   });
   busy=true;
   try{await enviar({a:'editarProductos',k,antes,items:cambios})}
   finally{busy=false;invalidar()}
  }});return
 }
 if(a==='consultaControl'&&esPC())return consultaControl(i);
 if(a==='verPaso')return navegarPaso(k);
 if(a==='pasoActual'){
  consultaPaso='';ficha=docPaso?.v===h.id&&h.paradas.some(q=>q.pedido===docPaso.k&&!q.resultado)?docPaso.k:'';
  pintar();
  if(ref('instruccion')&&docPaso?.firma===firmaDoc(h.paradas.find(q=>q.pedido===ficha)))elegirCobro(docPaso.valor);
  return
 }
 if(a==='pasos')return navegarPaso(etapaReal());
 if(a==='revisarPaso')return opcionesCorreccion(p);
 if(a==='elegirPaso')return pedirCorreccion(p,i);
 if(a==='productoPaso'){
  const t=p?.tareas.find(t=>t.id===i);if(!t?.hecho)throw Error('El producto cambió.');
  return pedirCorreccion(p,'armado',t)
 }
 if(a==='confirmarPaso'){
  if(cel()||cambioPaso?.k!==k||cambioPaso.paso!==i||!puedeRevisarPaso(p,i))throw Error('Revisá el paso.');
  return enviar({...cambioPaso,...(hayCarga(p)?{descargado:'si'}:{})})
 }
 if(a==='errorSalida'&&puedeDeshacerSalida())return panel('¿Se marcó la salida por error?',small('La ruta volverá a carga con todos los bultos registrados.')+act('confirmarRegresoCarga','Sigue en depósito · Deshacer salida','back','','','amber'));
 if(a==='confirmarRegresoCarga'&&puedeDeshacerSalida())return enviar({a:'deshacerSalida',enDeposito:'si'});

 if(a==='finalizarPC'){
  if(h?.id!==k)await detalle(k);
  if(!faltaFinalizar(h)||!puedeVolver())return;
  return panel('¿Finalizar el reparto?','<p>'+esc(paradasResueltas(h))+'</p>'+
   small('Hacelo si el repartidor ya volvió o se olvidó. Si fue un error, se puede deshacer desde el celular del repartidor mientras no se cierre la rendición.')+
   act('confirmarFinalizarPC','Sí, finalizar','flag')+B('cerrar','Todavía no','','','soft'))
 }
 if(a==='confirmarFinalizarPC'){
  if(!faltaFinalizar(h))return cerrarPanel();
  if(!puedeVolver())throw Error('Sin permiso para finalizar el reparto.');
  try{await enviar({a:'finalizar',desde:'pc'})}
  catch(err){
   // Con la pregunta abierta la pantalla no se actualiza: el repartidor pudo tocar algo en ese momento.
   if(!h||!/viaje cambió|reparto finalizado/i.test(err.message||''))throw err;
   await detalle(h.id,true);
   if(h&&!h.finalizado_en)throw Error('El repartidor marcó algo recién. Revisá la ruta y volvé a tocar «Finalizar desde la PC».')
  }
  if(h?.finalizado_en&&(consultaPaso||ficha)){consultaPaso=ficha='';pintar()}
  return
 }

 if(a==='verPreparado'){
  viendoPreparado=k?[k,i]:null;pintar();return
 }
 if(a==='reabrirProducto'){
  if(p.remito&&!b.dataset.seguro){b.dataset.seguro='1';b.querySelector('span').textContent='Confirmar · Rehacer remito';return}
  return enviar({a,k,i})
 }
 if(a==='marcar')return marcar(p,i);
 if(a==='continuar'){
 if(i==='cargas'&&!h.prueba&&cargaEnCurso)await cargaEnCurso;
 if(i==='cargas'&&h.prueba&&(cargaLocal||!navigator.onLine)){
  invalidar();
  throw Error('Esperá a que se guarden las marcas antes de confirmar la carga.')
 }
 const tipo=i==='controles'?'controlPedido':i==='cargas'?'cargaPedido':'bajaPedido';
 if((tipo==='bajaPedido'?!cel():!esTablet())||ref('bultos').dataset.tipo!==i)throw Error('Revisá la etapa');
 const m=marcas(p,i);
 if(!p.items.every(t=>m[t.id]))throw Error('Faltan productos');
 return enviar({a:tipo,k,items:p.items,bajas:i==='bajas'?m:undefined})
 }
 if(a==='volverBaja'){cobroPrevio={k,firma:JSON.stringify(p.bajas),pago:ref('pago')?.value,monto:ref('monto')?.value};const nota=ref('nota')?.value;revisando=k;pintar(true);if(nota)ref('nota').value=nota;return}
 if(a==='elegirCobro')return elegirCobro(i);
 if(a==='recibo'){recibo=!recibo;pintar();return}
 if(a==='lista'){organizar=false;return listado(!lista)}
 if(a==='miRuta')return miRuta();
 if(a==='editarOrdenCalle')return editarOrdenCalle();
 if(a==='guardarOrdenCalle')return guardarOrdenCalle();
 if(a==='ordenVisto'){recordarOrden(h.id,porEntregar(h));dibujarFuera();ajustarPantalla();return}
 if(a==='yaEstoy'){cerrarPanel();return yaEstoy(k)}
 if(a==='quitarEntrega'){
 if(!p?.[i]||!['foto','comprobante'].includes(i)||!allowed('reparto.quitar_foto'))return;
 if(!navigator.onLine)throw Error('Para eliminar la foto necesitás conexión.');
 if(!confirm(i==='foto'?'¿Eliminar la foto de la entrega?':'¿Eliminar la foto del comprobante?'))return;
 return enviar({a:i,k,archivo:p[i],quitar:'si'})
 }
 if(a==='quitarFoto'){
 if(!p||!confirm('¿Quitar esta foto del pedido? El peso se conserva.'))return;
 return enviar({a,k,i,archivo:b.dataset.path,sub:b.dataset.sub==='1'})
 }
 if(a==='galeria')return galeria(k,i);
 if(a==='pagina')return ajustarPantalla(Number(i));
 if(a==='faltante'||a==='sustituto')return ajuste(p,p.tareas.find(t=>t.id===i),a==='sustituto');
 if(a==='ajustar'||a==='completo'){
 const t=p.tareas.find(t=>t.id===i),faltan=a==='completo'?0:num('faltan');
 if(faltan>Number(t.cantidad)||(a!=='completo'&&faltan<=0))throw Error('El faltante tiene que ser mayor que cero y hasta '+t.cantidad);
 x.a='ajustar';x.enviado=Number((Number(t.cantidad)-faltan).toFixed(3));
 if(a==='ajustar'&&ref('sub')){
 x.sustituto=ref('sub').value.trim();
 if(!x.sustituto)throw Error('Elegí o escribí el nombre del sustituto.');
 x.cant_sub=num('subcant');x.unidad_sub=ref('submed').value;x.cubre=num('cubre');
 if(x.cubre>faltan||!x.cubre||!x.cant_sub)throw Error('Revisá cuánto enviás y cuánto reemplaza.');
 }
 return enviar(x)
 }
 if(a==='cerrar')return cerrarPanel();
 if(a==='pago')return pagoElegido(i,true);
 if(a==='problema')return panel('Informar problema','<h3>'+esc(p.cliente)+'</h3>'+(ok('reparto.faltante')?'<textarea aria-label="¿Qué pasó?" placeholder="¿Qué pasó?"></textarea>'+act('incidencia','Avisar a oficina','problem',k,'','amber'):'')+(!h.prueba&&ok('reparto.armado')?act('editar','Faltantes y cambios','box',k,'','pale'):''));
 if(a==='corregir'){
 const tipo=ref('bultos')?.dataset.tipo,m=tipo?marcas(p,tipo):{};
 return panel(p.cliente,p.items.map(t=>{
 const c=tipo==='cargas'?m[t.id]:p.cargas[t.id],ok=tipo==='controles'?m[t.id]:p.controles[t.id];
 return '<div class="renglon '+(c?'ok':ok?'enproceso':'falla')+'">'+ico(c?'truck':ok?'check':'time')+'<div>'+desc(t)+small(c?'Cargado':ok?'Controlado':'Pendiente')+'</div></div>'
 }).join('')+(p.tareas.some(t=>fotosDe(t).length)&&allowed('reparto.ver_foto')?act('galeria','Fotos','camera',k,'','pale'):'')+act('revisar','Volver a controlar','reload',k,'','amber'))
 }
 if(a==='devolucion')return problemaEntrega(p);
 if(a==='nota'){ref('nota').value=ref('inc').value;cerrarPanel();ref('nota').hidden=true;return}
 if(a==='cantidad'){
 const t=p.items.find(t=>t.id===i);
 if(ref('inc'))ref('nota').value=ref('inc').value;
 const vuelven=devuelto(t,marcas(p,'bajas')[i]);
 return panel('Devolución',line(desc(t))+'<label>Cantidad que vuelve al depósito<input id="vj-dev" inputmode="decimal" placeholder="0" value="'+esc(vuelven??'')+'"></label>'+small('Máximo · '+medida(t.cantidad,t.medida))+act('parcial','Guardar devolución','check',k,i))
 }
 if(a==='entrega'&&ref('pago')){
 if(!ref('pago').value)throw Error('Elegí cómo pagó el cliente.');
 if(enMano(ref('pago').value)){
  if(!ref('monto').value.trim())throw Error('Ingresá el efectivo recibido');
  x.efectivo=num('monto');
  if(x.efectivo<=0||x.efectivo>999999999)throw Error('Revisá el efectivo recibido')
 }

 }

 if(a==='actualizar'){if(modo==='crear'){if(editando)return detalle(h.id);lista=await rpc({a:'lista',fecha});ids=ids.filter(id=>base().some(p=>p.pedido===id));crear(true);return}return h?detalle(h.id,true):listado()}
 if(a==='ficha'){if(p?.extra)return fichaExtra(p);
  if(!k&&docPaso?.k===ficha)docPaso=null;
  ficha=k;pintar();
  if(ref('instruccion')&&docPaso?.v===h.id&&docPaso.k===k&&docPaso.firma===firmaDoc(p))elegirCobro(docPaso.valor);
  return
 }
 if(a==='desmarcarRemito'){
  if(!esPC()||!puedeDesmarcar(p))throw Error('No se puede desmarcar este remito en la etapa actual.');
  if(!confirm('¿Desmarcar el remito realizado? Se conserva el armado, las fotos y la instrucción de cobro. Si se había controlado, habrá que volver a controlar. Esto no anula un comprobante en Dubix.'))return;
  return enviar({a,k})
 }
 if(a==='guardarDoc'){
 const modo=ref('instruccion').value;
 
 if(!modo)throw Error('Elegí Cobrar o No cobrar.');return enviar({a:'consigna',k,modo})
 }
 if(a==='ver'){if(organizar&&lista.viajes.find(w=>w.id===k)?.estado==='Preparando'){cerrarPanel();return abrirRuta(k)}organizar=false;consultaPaso='';vista='';ficha='';return detalle(k)}
 if(a==='mapa'){const dia=fecha;close();window.RepartoMapa.planificar(dia);return}
 if(a==='retirar'){cerrarPanel();if(confirm('¿Retirar de reparto y conservar el pedido en el calendario?')){await RepartoVivo.quitarLibre(k);await listado()}return}
 
 if(a==='vista'){vista=k;pintar();return}
 
 if(a==='etapaPC'&&esPC()){
  if(k==='recorrido'&&h.estado==='Preparando'&&lista.plan){if(!editando)return abrirRuta(h.id);return}
  if(editando){
   if((nuevos.length||ids.length!==h.paradas.length||ids.some((id,j)=>id!==h.paradas[j]?.pedido))&&!confirm('¿Salir sin guardar los cambios de la ruta?'))return;
   salirEditor();modo='viaje'
  }
  if(ref('efectivo')){conteoGuardado=ref('efectivo').value;vistazo=h.id}
  if(ficha&&ref('instruccion'))docPaso={v:h.id,k:ficha,valor:ref('instruccion').value,firma:firmaDoc(h.paradas.find(t=>t.pedido===ficha))};
  consultaPaso=k===actualPC()?'':k;ficha='';pintar();return
 }
 if(a==='activas')return panel('En curso',rutasActivas());
 if(a==='calendario'&&esOficina())return calendarioSalida();
 if(a==='pendientes')return pendientesRuta();
 if(a==='elegirRuta')return elegirRuta();
 if(a==='incorporarEn')return abrirRuta(i,[...ids]);
 if(a==='sumarMarcados')return abrirRuta(h.id,marcadosSumar());
 if(a==='volverRuta')return volverRuta();
 if(a==='editar'){cerrarPanel();const entry=state.pedidos.find(y=>y.id===k);if(!entry)throw Error('Actualizá para consultar este pedido.');return ArmadoPedido.abrir(entry)}
 if(a==='detalleRemito')return RepartoControl.remito(k);
 if(a==='incidencia')x.nota=b.parentElement.querySelector('textarea').value;
 if(a==='simular'||a==='simularSub'){if(!h.prueba)return;x.a='pesada';x.sub=a==='simularSub'}
 if(a==='separar'){x.cantidad=ref('cuenta')?num('cuenta'):p.tareas.find(t=>t.id===i).cantidad}
 if(a==='historial')return mostrarHistorial();
 if(a==='hoja'&&allowed('reparto.hojas')&&allowed('reparto.hoja_copiar')){cerrarPanel();return repCopiarHoja(k)}
 if(a==='otroDia')return diaTablero(k);
 if(a==='dias')return panel('Otras fechas',Object.entries(lista.dias||{}).filter(([dia])=>dia!==fecha).sort().map(([dia,n])=>B('otroDia',cortaDia(dia)+' · '+n+(n===1?' pedido':' pedidos'),dia,'','soft')).join(''));
 if(a==='comparar'){
  const p=base().find(x=>x.pedido===k);if(!p)return;
  const g=coincidencias(p);if(g.length>1)panel('Pedidos de '+p.cliente,'<p class="rt-leyenda">Coinciden los productos y las cantidades. Revisá si son dos pedidos o si uno se cargó dos veces.</p>'+g.map(alternativaPin).join(''));return
 }
 if(a==='ponerPin')return ponerPin(k);
 if(a==='opcionesLibre')return opcionesLibre(k);
 if(a==='moverFecha'){
  const dia=i==='sin'?null:ref('destino-fecha').value;
  if(dia==='')throw Error('Elegí una fecha');
  return moverFecha(k,dia)
 }
 if(a==='otroTurno')return cambiarTurno(k,i);
 
 if(a==='elegirLibre')return elegirLibre(k);
 if(a==='desdePin')return desdePin(k);
 if(enTablero()&&['quitar','orden','crear'].includes(a)){
 if(!lista.plan||!esPC())throw Error('Solo oficina');
 if(a==='quitar'&&!editando)return elegirLibre(k);
 if(a==='orden'){
 if(!ok('mapa.optimizar'))throw Error('Sin permiso para optimizar el recorrido.');
 if(editando&&cantidadFija(h))return;
 const ps=seleccion();
 const pts=ps.filter(coord),sin=ps.filter(p=>!coord(p));if(!pts.length)throw Error('No hay ubicaciones. Ordená a mano o corregí los pines.');
 const resultado=await RepartoMapa.optimizarSalida(pts.map(p=>({latitud:p.geo[0],longitud:p.geo[1]})));
 ids=resultado.orden.map(j=>pts[j-1].pedido).concat(sin.map(p=>p.pedido));
 origen=(resultado.calles?'Por calles':'Por distancia')+(sin.length?' · '+sin.length+' sin ubicación al final':'');
 }else origen='';
 if(a==='crear'){

  if(editando)return guardarRuta();
  if(!ids.length||ids.length!==seleccion().length)throw Error('Revisá la selección de pedidos');
  const turnos=Object.fromEntries(seleccion().map(p=>[p.pedido,p.turno||'']));
  prueba=!!seleccion()[0].prueba;nombre=prueba?'CLIENTES · '+autoNombre():autoNombre();return enviar({a,fecha,nombre,prueba,ids,turnos})
 }
 if(!editando)carriles();
 darOrden();dibujarPlano();
 return
 }
 if(a==='imagen'){
 if(!allowed('reparto.ver_foto')||!['foto','comprobante'].includes(i)||!p[i])return;
 const dlg=panel((i==='foto'?'Entrega':'Comprobante')+' · '+p.cliente,'<div id="vj-imagen">Cargando…</div>');
 const {data,error}=await sb.storage.from('marcial-viajes').createSignedUrl(p[i],120);
 if(!dlg.isConnected)return;
 if(error){ref('imagen').textContent='No se pudo abrir la foto';return}
 const im=new Image();im.alt=i;im.onerror=()=>{if(dlg.isConnected)ref('imagen').textContent='No se pudo cargar la foto'};im.src=data.signedUrl;ref('imagen').replaceChildren(im);return
 }
 if(a==='parcial'){
 const v=b.parentElement.querySelector('input').value.trim().replace(',','.'),n=Number(v);
 if(!/^\d+(\.\d{1,3})?$/.test(v)||n>Number(p.items.find(t=>t.id===i).cantidad))throw Error('Revisá la cantidad que vuelve al depósito');
 const entregado=Number((Number(p.items.find(t=>t.id===i).cantidad)-n).toFixed(3));
 cerrarPanel();return marcar(p,i,entregado)
 }
 if(a==='entrega'||a==='ausente'){x.nota=a==='ausente'?ref('inc').value:ref('nota').value;x.pago=ref('pago')?.value??'Sin cobro'}
 if(a==='rendir')x.efectivo=num('efectivo');
 if(a==='revisar'){if((Object.keys(p.cargas).length||ref('bultos')?.dataset.tipo==='cargas'&&Object.keys(marcas(p,'cargas')).length)&&!confirm('¿Retiraste los bultos ya cargados de este pedido para volver a controlarlo?'))return;x.descargado='si'}
 
 if(a==='reiniciar'&&!b.dataset.seguro){b.dataset.seguro='1';b.textContent='Confirmar reinicio de la prueba';return}
 if(a==='llegue')return llegar(k);
 return enviar(x)
}
async function subir(el){
 const file=el.files?.[0];if(!file)return;
 if(!navigator.onLine&&(!['pesada','sustifoto'].includes(el.dataset.f)||h.prueba)){
  const {f,k,i}=el.dataset;
  return prepararSinRed({a:f,k,i},{files:[file],dataset:{f,k,i}})
 }
 const v=h.id, antes=h, e=epoch;
 const img=new Image(),url=URL.createObjectURL(file);img.src=url;try{await img.decode()}finally{URL.revokeObjectURL(url)}
 const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),cv=document.createElement('canvas');
 cv.width=Math.round(img.naturalWidth*scale);cv.height=Math.round(img.naturalHeight*scale);cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
 const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',.82));
 if(!blob)throw Error('No se pudo leer la imagen. Repetí la foto.');
 const uid=(await sb.auth.getSession()).data.session?.user?.id;
 if(!uid||e!==epoch||user!==state.who)throw Error('Actualizá tu sesión');
 const sub=el.dataset.f==='sustifoto',balanza=(el.dataset.f==='pesada'||sub)&&!h.prueba;const archivo=balanza?'pedido-'+el.dataset.k+'/'+el.dataset.i+'-'+crypto.randomUUID()+'.jpg':uid+'/'+v+'/'+crypto.randomUUID()+'.jpg';
 if(balanza){
  if(antes!==h)throw Error('La ruta cambió. Revisá la foto.');
  return guardarLocal({a:'pesada',k:el.dataset.k,i:el.dataset.i,archivo,sub},blob)
 }
 const {error}=await sb.storage.from(balanza?'preparacion':'marcial-viajes').upload(archivo,blob,{contentType:'image/jpeg',upsert:false});
 if(error)throw error;
 if(e!==epoch||!mismaParada(antes,h,el.dataset.k))throw Error('Actualizá la ruta antes de repetir la foto');
 return enviar({a:sub?'pesada':el.dataset.f,k:el.dataset.k,i:el.dataset.i,archivo,sub})
}
const avisoLectura=a=>['lista','actualizar','otroDia','ver','historial','hoja','detalleRemito'].includes(a)?'Cargando…':'Guardando…';
function mensajeError(err,lectura){
 const msg=err?.message||'Revisá la conexión';
 if(/statement timeout|timed? ?out|failed to fetch|networkerror|load failed/i.test(msg)){
  if(lectura)return !lista&&!h?'Reconectando…':'No se pudo cargar. Volvé a intentar.';
  return 'No se pudo confirmar el cambio. Revisá si se guardó antes de repetirlo.'
 }
 return msg
}
async function run(fn,espera='Guardando…'){
 if(busy||!d)return;
 const e=epoch;busy=true;d.setAttribute('aria-busy','true');status('');
 const demora=setTimeout(()=>{if(e===epoch&&busy)status(espera)},650);
 try{await fn();if(d&&epoch===e){ultimo=Date.now();fallos=0;proximo=0;status('')}}
 catch(err){if(d&&epoch===e&&err.revisar)verPendientes();else if(d&&epoch===e){const msg=mensajeError(err,espera!=='Guardando…');if(msg==='Reconectando…')demorarLectura();if(/viaje cambió/i.test(msg)&&h){try{await detalle(h.id,true,null,true)}catch{}status('La ruta cambió. Revisá y volvé a confirmar.')}else status(msg);invalidar()}}
 finally{clearTimeout(demora);if(e===epoch){busy=false;d?.removeAttribute('aria-busy')}}
}
function montar(panel){
 if(d&&d.isConnected&&state.who===user)return;
 if(d)close();
 user=state.who;d=document.createElement('div');d.id='vj';
 d.innerHTML='<div class="vj-head">'+B('lista','← Reparto','','','soft')+'<strong id="vj-titulo">Reparto</strong>'+'<div id="vj-herr"></div>'+'</div><div id="vj-demora" role="alert" hidden></div><div id="vj-copia" role="status" hidden></div><div id="vj-incierta" role="alert" hidden></div><div id="vj-fuera" role="status" hidden></div><div id="vj-aviso" role="status" hidden></div><div id="vj-main"></div>';
 const indicador=document.createElement('button');indicador.id='vj-cola';indicador.type='button';indicador.dataset.a2='cola';indicador.hidden=true;
 d.insertBefore(indicador,ref('demora'));
 d.consultar=monitorDeReparto(ref('demora'));
 if(!navigator.onLine)d.consultar.sinRed();
 d.addEventListener('pointerdown',arrastrar);
 d.addEventListener('pointerdown',iniciarOrden);
 d.addEventListener('touchstart',iniciarOrden,{passive:true});
 d.addEventListener('keydown',teclaOrden);
 d.addEventListener('contextmenu',e=>{if(arrastre?.copia||arrastre?.ordenando)e.preventDefault()});
 d.addEventListener('click',e=>{if(sinClic&&e.detail>0){sinClic=false;e.stopImmediatePropagation();e.preventDefault()}},true);
 d.onclick=e=>{
 const turnoFila=e.target.closest('[data-orden]');
 if(turnoFila&&!busy&&organizar&&!e.target.closest('button,a,input,summary')){
 const key=turnoFila.dataset.orden,anterior=posicion;
 posicion=anterior?'':key;
 for(const el of d.querySelectorAll('[data-orden]'))el.classList.toggle('vj-origen',posicion===el.dataset.orden);
 if(anterior&&anterior!==key){
 const original=[...turnoFila.parentElement.querySelectorAll('[data-orden]')].find(t=>t.dataset.orden===anterior);
 if(original)moverParada(original,ids.indexOf(key))
 }
 status(posicion?'Tocá la posición de destino.':'');return
 }
 const fila=e.target.closest('article[data-libre]');
 if(fila&&!e.target.closest('summary,button:not(.rt-pick),a,input')&&!busy){elegirLibre(fila.dataset.libre);return}
 let b=e.target.closest('[data-a2]');if(!b)return;
 if((!busy||cargaEnCurso)&&ref('bultos')?.dataset.tipo==='cargas'&&
    (b.dataset.a2==='marcar'||h?.prueba&&cargaEnCurso&&b.dataset.a2==='continuar')){tocarCarga(b);return}
 if(busy)return;
 if(['marcarSumar','marcar','elegirCobro','recibo','volverBaja','parcial','pago','miRuta','verPreparado','pagina','verLinea','galeria','faltante','sustituto','problema','devolucion','cerrar','corregir','cantidad','nota','editarOrdenCalle'].includes(b.dataset.a2)){status('');accion(b).catch(err=>status(err.message));return}
 run(()=>accion(b),avisoLectura(b.dataset.a2))};
 d.addEventListener('input',e=>{if(e.target.id==='vj-buscar-libre')d.querySelectorAll('.rt-alt').forEach(b=>b.hidden=!b.textContent.toLowerCase().includes(e.target.value.toLowerCase().trim()))});
 d.onchange=e=>{let el=e.target;
 if(el.id==='vj-efectivo')saldo();
 
 if(el.dataset.f)run(async()=>{try{await subir(el)}finally{el.value=''}});
 if(el.id==='vj-fecha'){if(el.value)run(()=>diaTablero(el.value),avisoLectura("otroDia"));else el.value=fecha}};
 panel.prepend(d);window.TecladoReparto.montar(d);const inicio=epoch;run(async()=>{await iniciarDiario();if(d&&inicio===epoch){cargarIncierta();await abrirListado()}},'Cargando pedidos…')
}
function pedido(k){run(async()=>{
 if(!lista)await listado();
 for(const w of lista.viajes.filter(w=>active(w)&&(!w.prueba||esCircuito(w)))){
 const r=await rpc({a:'detalle',v:w.id});
 if(r.paradas.some(p=>p.pedido===k)){await detalle(w.id,false,r);if(esPC()&&h?.estado==='Preparando'){ficha=k;pintar()}return}
 }
 await listado()
})}
function abrir(){if(activeTab!=='reparto')goTab('reparto');else RepartoVivo.volver()}

// Todo cambio de un viaje llega por aviso en vivo. Con el canal activo el sondeo es solo un respaldo.
const RESPALDO_VIVO=60000,ESTADOS_SIN_VIVO=20000,ESTADOS_CADA=4000;
const enVivo=()=>window.RepartoVivo?.enVivo?.()===true;
let ultimaAuto=0,ultimoEstados=0,relojPedidos=null,temporizador=null,pendiente=false,ultimo=0,fallos=0,proximo=0;
function demorarLectura(){
 proximo=Date.now()+Math.min(12000,1000*2**Math.min(fallos++,4))+Math.random()*500;
}
function invalidar(){
 if(document.hidden||!state.pin)return;
 if(activeTab==='pedidos'){if(!relojPedidos)relojPedidos=setTimeout(()=>{relojPedidos=null;actualizarEstados();mostrarCircuito()},Math.max(100,ultimoEstados+ESTADOS_CADA+Math.random()*1000-Date.now()));return}
 if(!d||activeTab!=='reparto'||d.hidden||user!==state.who)return;
 pendiente=true;
 if(!temporizador&&!consultando)temporizador=setTimeout(sincronizar,Math.max(emergencia()?900:180,proximo-Date.now(),ultimaAuto+(emergencia()?3000:2000)-Date.now()))
}
function actualizarPermisos(){
 if(!d?.isConnected||user!==state.who||!cel()||modo!=='viaje'||h?.estado!=='En la calle')return;
 cerrarPanel();
 pintar(true);
}
function actualizarEditor(now){
 const cambio=planActual(h)!==planActual(now);
 const siguen=!esOficina()?[]:nuevos.map(n=>base().find(p=>p.pedido===n.pedido&&p.turno===n.turno)).filter(Boolean).slice(0,Math.max(0,100-now.paradas.length));
 const quitar=siguen.length<nuevos.length,varios=nuevos.length>1;
 const dibujar=cambio||quitar||JSON.stringify([...h.paradas,...nuevos].map(x=>[x?.geo,x?.cliente,x?.turno]))!==JSON.stringify([...now.paradas,...siguen].map(x=>[x?.geo,x?.cliente,x?.turno]));
 h=now;nuevos=siguen;
 if(cambio||quitar){
  extras=[];posicion='';ids=now.paradas.map(q=>q.pedido);
  if(nuevos.length)ids.splice(ids.length-cantidadFija(now),0,...nuevos.map(p=>p.pedido));
  origen=quitar?varios?'Algunos pedidos ya no están disponibles. Revisá el orden antes de guardar.':'Este pedido ya no está disponible.':'Cambió el recorrido o la carga. Revisá el orden antes de guardar.'
 }
 if(dibujar){darOrden();dibujarPlano(cambio)}
}
async function sincronizar(){
 temporizador=null;
 if(!d||document.hidden||!navigator.onLine||!state.pin||activeTab!=='reparto'||d.hidden||user!==state.who)return;
 if(proximo>Date.now()){invalidar();return}
 if(consultando||busy||cargaEnCurso||arrastre||abierto()){temporizador=setTimeout(sincronizar,360);return}
 pendiente=false;consultando=true;ultimaAuto=Date.now();
 const prev=h,sesion=epoch,guardadas=cola?.confirmadas()??0;
 try{
 if(prev){
 const [remoto,bandeja]=await Promise.all([rpc({a:'detalle',v:prev.id}),
  esOficina()&&!prev.libre&&prev.estado==='Preparando'&&(!emergencia()||editando)?rpc({a:'lista',fecha:prev.fecha}):null]);
 const now=cola?cola.vista(remoto):remoto;
 if(busy||cargaEnCurso||arrastre||abierto()||cola?.atrasada(remoto,guardadas))pendiente=true;
 else if(prev===h&&(modo==='viaje'||editando)){
  if(bandeja)lista=bandeja;
  const revisarLocal=!!cargaLocal;
  if(cargaLocal){
   const {base,k,m}=cargaLocal;
   const p=now?.paradas?.find(t=>t.pedido===k);
   const visible=ref('bultos')?.dataset.tipo==='cargas'&&ref('bultos').querySelector('[data-k]')?.dataset.k===k;
   cargaLocal=null;
   if(visible&&esTablet()&&ok('reparto.cargar')&&p&&mismaParada(base,now,k)&&
     JSON.stringify(marcas(p,'cargas'))===JSON.stringify(m)){
    h=now;
    await guardarMarcas(p);
    return
   }
   limpiarMarcas()
  }
  if(!now||now.estado==='Cancelado')await listado();
  else if(editando&&now.estado==='Preparando')actualizarEditor(now);
  else if(revisarLocal||JSON.stringify(now)!==JSON.stringify(prev))await detalle(prev.id,true,now,true);
  if(revisarLocal&&sesion===epoch)status('La ruta o los permisos cambiaron. Revisá las marcas de carga. No se enviaron los cambios locales.');
  const libre=ref('libres');
  if(libre&&libre._html!==sinAsignar()){libre._html=sinAsignar();libre.innerHTML=libre._html}
  if(prev.estado!==now?.estado)actualizarEstados()
 }
 }else if(modo==='lista'){const antes=lista;await listado(!antes,true);if(lista!==antes)actualizarEstados()}
 if(sesion!==epoch)return;
 ultimo=Date.now();fallos=0;proximo=0;if(deCopia){deCopia=false;dibujarCopia()}
 if(d&&ref('aviso').textContent==='Reconectando…')status('')
 }catch{if(sesion===epoch&&d&&!busy&&h===prev&&!abierto()){demorarLectura();pendiente=true;status('Reconectando…')}}
 finally{consultando=false;if(pendiente)invalidar()}
}
window.addEventListener('offline',()=>{cola?.reanudar();if(activeTab==='reparto')d?.consultar?.sinRed()});
window.addEventListener('online',()=>{cola?.reanudar();d?.consultar?.enLinea();programarIncierta(300);proximo=0;fallos=0;clearTimeout(temporizador);temporizador=null;invalidar()});
window.addEventListener('pageshow',()=>{cola?.reanudar();invalidar()});
document.addEventListener('visibilitychange',invalidar);
// Los eventos de Realtime siguen siendo inmediatos. El sondeo solo cubre eventos perdidos.
setInterval(()=>{
 if(activeTab!=='reparto'||consultando||busy||temporizador)return;
 if(Date.now()-ultimo>(enVivo()?RESPALDO_VIVO:5500))invalidar();
},1500);
let estados={},cuenta='',consultaEstados;
async function actualizarEstados(){
 if(!state.pin||!state.who||!['reparto','pedidos'].includes(activeTab)||document.hidden)return;
 const who=state.who;
 if(cuenta!==who){cuenta=who;estados={}}
 if(activeTab==='reparto'&&(!esPC()||emergencia()))return;
 if(consultaEstados?.who===who){consultaEstados.repetir=true;return}
 const lectura=consultaEstados={who};ultimoEstados=Date.now();
 let fallo=true;
 try{const {data,error}=await consultarAcotado('marcial_viajes',{x:{a:'estados'}});
 fallo=!!error;
 if(!error&&state.who===who&&JSON.stringify(data)!==JSON.stringify(estados)){estados=data||{};window.RepartoVivo?.repintar?.()}
 }catch{}finally{
  if(fallo)ultimoEstados=Date.now()-RESPALDO_VIVO+ESTADOS_SIN_VIVO;
  if(consultaEstados===lectura){
   consultaEstados=null;
   if(lectura.repetir&&state.who===who)actualizarEstados();
  }
 }
}
setInterval(()=>{if(activeTab==='pedidos'&&Date.now()-ultimoEstados>=(enVivo()?RESPALDO_VIVO:ESTADOS_SIN_VIVO))actualizarEstados()},10000);
window.ViajesMarcial={emergencia,actualizarPermisos,ejemplos,mostrarCircuito,desdePedidos,verEnTablero,volverLista:()=>run(()=>listado(),avisoLectura('lista')),esTablet,esPC,puedeArmar:()=>esPC()||cel(),invalidar,montar,abrir,pedido,cerrar:close,estado:k=>cuenta===state.who?estados[k]:null,actualizarEstados};
document.addEventListener('visibilitychange',()=>{if(d&&state.who!==user)close()});
setInterval(()=>{if(d&&(!state.pin||state.who!==user))close()},1200)
})();

;document.getElementById('sectores-admin')?.addEventListener('click',async()=>{
 const dialog=document.createElement('dialog');
 dialog.id='sectores-reparto';
 dialog.innerHTML='<header><b>Sectores de preparación</b><button aria-label="Cerrar">✕</button></header><input type="search" placeholder="Buscar producto"><p role="status"></p><section></section>';
 document.body.append(dialog);dialog.onclose=()=>dialog.remove();dialog.querySelector('button').onclick=()=>dialog.close();dialog.showModal();
 const input=dialog.querySelector('input'),box=dialog.querySelector('section'),msg=dialog.querySelector('p');
 let data=[];
 function draw(){
 const y=box.scrollTop;box.replaceChildren();
 const norm=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 for(const p of data.filter(p=>norm(p.n).includes(norm(input.value)))){
 const row=document.createElement('label'),sel=document.createElement('select');
 row.textContent=p.n;
 for(const z of ['Frío','Freezer','Secos','Auto'])sel.add(new Option(z==='Secos'?'Depósito':z==='Auto'?'Automático':z,z));
 sel.value=p.zona;row.dataset.manual=!!p.manual;
 sel.onchange=()=>actualizar({nombre:p.n,zona:sel.value});
 row.append(sel);box.append(row)
 }
 box.scrollTop=y
 }
 async function actualizar(x){
 box.inert=true;msg.textContent=x.nombre?'Guardando…':'Cargando…';
 try{
 const r=await sb.rpc('reparto_sectores',{x});if(r.error)throw r.error;data=r.data||[];
 msg.textContent=x.nombre?'Guardado · '+x.nombre:'En azul, cambios manuales. Elegí Automático para restablecer.'
 }catch(e){msg.textContent=e.message}finally{draw();box.inert=false}
 }
 input.oninput=draw;await actualizar({})
});