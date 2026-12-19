(() => {
'use strict';
const normal = s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const unico = a=>[...new Set(a)].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'));
const permiso=()=>typeof state!=='undefined' && !!state.who && !!state.pin && window.PuestosMarcial?.accion('asistente.usar')===true;
const enPedidos=()=>!!document.querySelector('#tab-pedidos.active')?.getClientRects().length;
const diasVisibles=()=>[...document.querySelectorAll('#pedidosList .cal-dia[data-cal-drop]')].filter(n=>n.getClientRects().length).map(n=>n.dataset.calDrop);
const turno=()=>[state.who,state.pin,hoyArg()];
let ultima=null,gen=0;
const crear=(t,txt,cl)=>{const e=document.createElement(t);if(cl)e.className=cl;if(txt)e.textContent=txt;return e};
const host=crear('div');host.id='marcial-asistente';document.body.append(host);
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<style>:host{font:15px/1.45 system-ui,sans-serif;color:#102747;--azul:#0d3059}
*{box-sizing:border-box}
button,input{font:inherit;border:0;color:inherit}
button{cursor:pointer;background:transparent;font-weight:600;min-height:38px}
button:focus-visible,input:focus-visible{outline:3px solid #4790e6}
#abrir:not([hidden]){touch-action:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;--borde-sup:env(safe-area-inset-top);--borde-inf:env(safe-area-inset-bottom);--borde-izq:env(safe-area-inset-left);--borde-der:env(safe-area-inset-right);position:fixed;bottom:calc(85px + env(safe-area-inset-bottom));right:16px;z-index:35;display:var(--marcial-flotante,flex);align-items:center;gap:8px;background:var(--azul);color:white;border-radius:30px;padding:11px 17px;box-shadow:0 5px 18px #09214338}
dialog{position:fixed;inset:auto 16px 22px auto;margin:0;width:min(410px,calc(100vw - 32px));height:min(580px,85dvh);max-height:90dvh;border:1px solid #d6dfe9;border-radius:23px;background:#f6f8fb;color:inherit;padding:0;box-shadow:0 20px 80px #091e433d}
dialog[open]{display:flex;flex-direction:column;animation:entrada .18s ease-out}
dialog::backdrop{background:#0e244c30}
header{display:flex;align-items:center;gap:12px;padding:16px 18px;background:var(--azul);color:white}
header b{background:#faf1e2;color:var(--azul);font:bold 25px Georgia;padding:6px 9px;border-radius:12px}
strong,small{display:block}small{color:#cee2fb}#cerrar{color:white;font-size:25px;min-width:38px}
#mensajes{flex:1;overflow:auto;min-height:0;padding:16px;overscroll-behavior:contain}
p{margin:0 0 12px;background:white;white-space:pre-line;overflow-wrap:anywhere;width:fit-content;max-width:94%;padding:12px 15px;border-radius:16px 16px 16px 4px;box-shadow:0 1px 3px #1231}
.yo{margin-left:auto;background:#d9e9fe;border-radius:16px 16px 4px}
#atajos{display:flex;gap:6px;flex-wrap:wrap;padding:6px 14px}
#atajos button{border:1px solid #ccd9eb;border-radius:21px;padding:5px 10px;background:white;font-size:13px}
form{display:flex;background:white;margin:6px 14px;padding:6px;border:1px solid #cdd9e8;border-radius:24px}
input{flex:1;min-width:0;font-size:16px;padding:0 11px;border-radius:20px}
form button{border-radius:50%;background:var(--azul);color:white;width:40px;font-size:22px}
footer{text-align:center;color:#4d637b;font-size:12px;padding:3px 10px 13px}
@keyframes entrada{from{opacity:0;transform:translateY(8px)}}
@media(prefers-reduced-motion:reduce){dialog[open]{animation:none}}
@media(max-width:500px){dialog{right:8px;bottom:calc(8px + env(safe-area-inset-bottom));width:calc(100vw - 16px);max-width:none}#abrir:not([hidden]){font-size:0;gap:0;padding:11px}}
</style>
<button id="abrir" aria-label="Abrir asistente Marcial" hidden><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 7V4m-2-1h4M3 13H1m22 0h-2"/><rect x="3" y="7" width="18" height="14" rx="5"/><path d="M8 12v2m8-2v2m-6 3h4"/></svg>Marcial</button>
<dialog aria-label="Asistente Marcial"><header><b>M</b><div><strong>Asistente Marcial</strong><small>Gemini · Solo lectura</small></div><button style="margin-left:auto;color:white;font-size:13px" id="nuevo" aria-label="Borrar conversación">Nuevo</button><button id="cerrar" aria-label="Cerrar">×</button></header>
<div id="mensajes" role="log" aria-live="polite"></div><div id="atajos"></div>
<form><input aria-label="Tu consulta" placeholder="Escribí como hablás…" maxlength="450" autocomplete="off" required><button aria-label="Enviar">↑</button></form>
<footer>Solo pendientes confirmados de la lista filtrada</footer></dialog>`;
const $=s=>root.querySelector(s),log=$('#mensajes'),dlg=$('dialog'),input=$('input'),btn=$('#abrir');
// La preferencia es local y proporcional al espacio disponible al girar o redimensionar.
const clavePosicion='marcial.asistente.posicion.v1';
const limitar=n=>Math.min(1,Math.max(0,n));
let posicion=null,gesto=null,omitirClic=false;
try{
 const p=JSON.parse(localStorage.getItem(clavePosicion));
 if(p&&Number.isFinite(p.x)&&Number.isFinite(p.y))posicion={x:limitar(p.x),y:limitar(p.y)};
}catch{}
function limitesBoton(rect,barra){
 const vista=window.visualViewport,css=getComputedStyle(btn);
 const margen=lado=>Math.max(10,parseFloat(css.getPropertyValue('--borde-'+lado))||0);
 const izq=vista?.offsetLeft||0,arriba=vista?.offsetTop||0;
 const derecha=izq+(vista?.width||document.documentElement.clientWidth);
 const fondo=arriba+(vista?.height||innerHeight);
 const x=izq+margen('izq'),y=arriba+margen('sup');
 const pie=Math.min(fondo-margen('inf'),barra?.height?barra.top-10:Infinity);
 return {x,y,ancho:Math.max(0,derecha-margen('der')-rect.width-x),alto:Math.max(0,pie-rect.height-y)}
}
function ubicarBoton(e){
 const barra=document.querySelector('#installBar.show')?.getBoundingClientRect();
 if(!posicion&&!e){
  btn.style.left=btn.style.top=btn.style.right='';
  btn.style.bottom=barra?.height?Math.max(85,innerHeight-barra.top+10)+'px':'';
  return
 }
 const rect=btn.getBoundingClientRect();
 if(!rect.width||!rect.height)return;
 const {x,y,ancho,alto}=limitesBoton(rect,barra);
 if(e)posicion={x:limitar((e.clientX-gesto.dx-x)/(ancho||1)),y:limitar((e.clientY-gesto.dy-y)/(alto||1))};
 btn.style.right=btn.style.bottom='auto';
 btn.style.left=Math.round(x+ancho*posicion.x)+'px';
 btn.style.top=Math.round(y+alto*posicion.y)+'px'
}
btn.addEventListener('pointerdown',e=>{
 if(!e.isPrimary||e.button!==0||gesto)return;
 omitirClic=false;
 const r=btn.getBoundingClientRect();
 try{btn.setPointerCapture(e.pointerId)}catch{return}
 gesto={id:e.pointerId,x:e.clientX,y:e.clientY,dx:e.clientX-r.left,dy:e.clientY-r.top,antes:posicion,movido:false}
});
btn.addEventListener('pointermove',e=>{
 if(gesto?.id!==e.pointerId)return;
 if(!gesto.movido&&Math.hypot(e.clientX-gesto.x,e.clientY-gesto.y)<6)return;
 gesto.movido=true;
 ubicarBoton(e)
});
function finGesto(e){
 if(!gesto||e&&gesto.id!==e.pointerId)return;
 if(gesto.movido){
  omitirClic=true;
  if(e?.type==='pointerup'){
   ubicarBoton(e);
   try{localStorage.setItem(clavePosicion,JSON.stringify(posicion))}catch{}
  }else{posicion=gesto.antes;ubicarBoton()}
 }
 gesto=null
}
for(const tipo of ['pointerup','pointercancel','lostpointercapture'])btn.addEventListener(tipo,finGesto);
btn.addEventListener('click',e=>{
 if(!omitirClic||(!e.detail&&!e.pointerType))return;
 omitirClic=false;e.preventDefault();e.stopImmediatePropagation()
},true);
btn.addEventListener('contextmenu',e=>{if(gesto)e.preventDefault()});
window.addEventListener('blur',()=>finGesto());
const ajustarBoton=()=>{if(posicion&&!btn.hidden)ubicarBoton()};
window.addEventListener('resize',ajustarBoton);
window.visualViewport?.addEventListener('resize',ajustarBoton);
window.visualViewport?.addEventListener('scroll',ajustarBoton);
if(window.ResizeObserver)new ResizeObserver(ajustarBoton).observe(btn);
function limpiar(){
 gen++;contexto.length=0;memoria=null;ultima=null;dlg.close();log.replaceChildren();input.value='';$('form button').disabled=false;
}
function revisar(){
 const ok=!!permiso();
 if((!ok && (ultima||dlg.open)) || (ultima&&turno().some((x,i)=>x!==ultima[i])))limpiar();
 if(!ok&&!ultima&&!dlg.open){finGesto();btn.hidden=true;return}
 btn.style.zIndex=document.querySelector('#adminPanel.open')?'10002':'45';
 btn.hidden=!ok;
 if(!gesto)ubicarBoton();
}
function burbuja(txt,yo=false){
 const n=crear('p',txt,yo?'yo':'bot');log.append(n);
 while(log.childElementCount>18)log.firstElementChild.remove();
 log.scrollTop=log.scrollHeight;
}
function listar(a){return a.slice(0,10).join('\n')+(a.length>10?'\nY '+(a.length-10)+' más. Afiná la búsqueda.':'')}
function responder(d,rows){
 const modo=rows?'todos':filtroEntregaActual(),fecha=d.fecha==='manana'?sumarDias(hoyArg(),1):d.fecha==='hoy'?hoyArg():'';
 const dias=rows?[]:diasVisibles();
 if(fecha&&dias.length&&!dias.includes(fecha))return 'El '+fecha.split('-').reverse().join('/')+' queda fuera de esta vista. Cerrá el asistente, elegí ese día en el calendario o cambiá a Semana y volvé a consultar.';
 const retiro=d.entrega==='retiro',envio=d.entrega==='reparto';
 const visibles=new Set([...document.querySelectorAll('#pedidosList [data-pid]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.pid));
 let filas=(rows||pedidosPorBusqueda()).filter(p=>(rows||visibles.has(String(p.id)))&&p.estado==='Pendiente'&&!p.enCola&&!p.errorCola&&!p.eliminado_en&&
   (modo==='todos'||!!p.retiro===(modo==='retiro'))&&(!fecha||p.fechaEntrega===fecha)&&(!retiro||p.retiro)&&(!envio||!p.retiro));
 const producto=d.tipo==='productos',cliente=d.tipo==='clientes';
 const {busca,filtrarProducto}=d;
 const coincide=s=>(' '+normal(s)+' ').includes(' '+busca+' ');
 if(busca)filas=filas.filter(p=>filtrarProducto?p.items.some(i=>coincide(i.prod)):coincide(p.cliente));
 if(!filas.length)return 'No encontré coincidencias entre los pendientes de esta vista. Revisá los filtros y la fecha.';
 if(cliente){
   const lista=unico(filas.map(p=>p.cliente));
   return lista.length+(lista.length===1?' cliente':' clientes')+' con pedidos pendientes\n'+listar(lista);
 }
 if(producto){
   const totales=new Map();
   for(const p of filas)for(const it of p.items){
     if(!it.prod||filtrarProducto&&!coincide(it.prod))continue;
     if(!Number.isFinite(it.qty)||it.qty<0)return 'Hay cantidades incompletas. Revisá el pedido original.';
     const k=it.prod+(it.unidades?' ('+(it.unidades===true?'unidad':it.unidades)+')':'');totales.set(k,(totales.get(k)||0)+it.qty);
   }
   return totales.size?'Cantidades pedidas · '+filas.length+(filas.length===1?' pedido':' pedidos')+'\n'+listar([...totales].map(([s,n])=>s+' × '+n.toLocaleString('es-AR')))+'\nSin convertir cajas ni unidades.':'Sin detalle de productos.';
 }
 return filas.length+' pedido'+(filas.length===1?' pendiente':'s pendientes')+'\n'+listar(filas.map(p=>p.cliente+' · '+(p.retiro?'Retiro':'Reparto')+' · '+(p.fechaEntrega? p.fechaEntrega.split('-').reverse().join('/'):'Sin fecha')));
}

let memoria=null;
const fechaAR=s=>s?s.split('-').reverse().join('/'):'sin fecha';
const dias=(s,n)=>sumarDias(s,n);
const meses='enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' ');
const truncar=(x,n=20)=>x.slice(0,n).join('\n')+(x.length>n?'\nQuedan '+(x.length-n)+'. Escribí «más».':'');
const denegado='Tu cuenta no tiene habilitada esta consulta.';
function periodo(q,h){
 let a=h,b=h;
 const m=meses.findIndex(m=>q.split(' ').includes(m)),n=q.match(/\bultimos? (\d+) dias?\b/);
 if(/\banteayer\b/.test(q))a=b=dias(h,-2);
 else if(/\bayer\b/.test(q))a=b=dias(h,-1);
 else if(n)a=dias(h,1-Number(n[1]));
 else if(/\b(esta semana|semana pasada)\b/.test(q)){
  a=dias(h,-((new Date(h+'T12:00:00Z').getUTCDay()+6)%7));
  if(q.includes('pasada')){b=dias(a,-1);a=dias(a,-7)}
 }else if(m>=0||/\b(este mes|mes pasado)\b/.test(q)){
  const year=Number(h.slice(0,4)),month=Number(h.slice(5,7));
  const k=m>=0?m:month-(q.includes('pasado')?2:1);
  const y=Number(q.match(/\b20\d\d\b/)?.[0]||year-(m>=month?1:0));
  a=new Date(Date.UTC(y,k,1)).toISOString().slice(0,10);
  b=new Date(Date.UTC(y,k+1,0)).toISOString().slice(0,10);if(b>h)b=h;
 }
 return [a,b];
}
const etiqueta=([a,b])=>a===b?fechaAR(a):fechaAR(a)+' al '+fechaAR(b);
function intencion(q){
 const h=hoyArg(),r=periodo(q,h),prev=memoria?.plan;
 const solo=q.replace(/^(y |pero |entonces )/,'').trim();
 if(prev&&/^(hoy|ayer|anteayer|esta semana|la semana pasada|el mes pasado|este mes|en (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre))$/.test(solo)&&['entrega','despacho','retiro','importe','ranking','frecuencia'].includes(prev.tipo))return {...prev,r};
 if(prev&&/^(quienes|quienes son|quienes fueron|cuales|cuales son|cuales fueron|que clientes|mostrame los clientes|los nombres|a quienes)$/.test(solo))return {...prev,detalle:true};
 const detalle=/\b(quienes|quien|clientes|cuales|listame|nombres)\b/.test(q);
 const historial=/\b(entregue|entregastes|entregaste|entregamos|entregaron|entregados?|entregadas?|reparti|repartimos|repartidos?|despache|despachamos|despacharon|despachados?|retiraron|retiros realizados|entregas confirmadas|cuantas entregas (?:hay|hubo|hice|hicimos|se hicieron|se registraron|tuvimos|tuve)|entregas (?:de )?(?:hoy|ayer)|entrego|entregas realizadas|entregas completadas|se entregaron|se repartieron|despachos|entregas hice|entregas hicimos|entregas hubo|entregas de hoy|se entrego|se despacho)\b/.test(q);
 if(historial||/^(los )?retiros$/.test(solo)&&q.startsWith('y ')){
  if(/\b(manana|pendientes?|sin entregar|no entregados?|no entregue)\b/.test(q))return {tipo:'aclarar'};
  const tipo=/retir/.test(q)?'retiro':/despach/.test(q)?'despacho':'entrega';
  return {tipo,r:!historial&&prev?.r?prev.r:r,detalle};
 }
 const perdida=/\b(dejaron|dejo|no (me )?(compran|compraron|piden|pidieron)|hace .* no (me )?compran|perdi|inactivos|dejaron de pedirme)\b/.test(q);
 const semanas=/\b(semanal|todas las semanas|cada semana|semanalmente)\b/.test(q);
 if(semanas&&/todavia|aun|faltan|no |habituales|esta semana/.test(q))return {tipo:'habituales',r:[dias(h,-35),h]};
 const menos=/\b(compran menos|compraron menos|comprando menos|compraron menos|bajaron sus compras|pidieron menos|piden menos)\b/.test(q);
 if(perdida||menos||/a (que clientes|quienes) (podria |puedo |deberia )?contactar/.test(q)){
  const producto=q.match(/\b(?:comprarme|comprar|pedirme|pedir|compran|piden|compraron|pidieron|de comprarme|de pedirme|de comprar|de pedir) (.+)$/)?.[1]?.replace(/ (?:hace|en los|desde|los ultimos|durante|en el ultimo) .*/,'').replace(/^(?:las |los |el |la )/,'').trim()||'';
  const lapso=Number(q.match(/(\d+) dias/)?.[1]||30);
  if(lapso<1||lapso>120)return {tipo:'aclarar'};
  return {tipo:menos?'menos':'perdida',producto:menos?'':/^(hace|en |desde |nada|mas|ultimamente|este |durante )/.test(producto)?'':producto,lapso,r:[dias(h,1-lapso*(menos?2:3)),h]};
 }
 if(prev?.tipo==='perdida'&&/^y (?:con |de )?/.test(q)&&!/\b(pedidos|entregas|hoy|ayer|manana)\b/.test(q)){
  const lapso=Number(q.match(/(\d+) dias/)?.[1]);
  if(lapso>0&&lapso<=120)return {...prev,lapso,r:[dias(h,1-3*lapso),h]};
  return {...prev,producto:solo.replace(/^(?:con |de |las |los )/,'')};
 }
 const monto=q.match(/\b(?:vendi|vendimos|facture|facturamos|ventas de|facturacion de|le vendi|le vendimos) (?:a |al )?(.+)/);
 const ultima=q.match(/(?:ultima (?:vez que (?:compro|pidio)|compra de|compra hizo|pedido de)|cuando (?:me )?(?:compro|pidio)|ultimo pedido de|cuantos pedidos hizo|cuantas veces (?:compro|pidio)) (.+)/);
 if(monto||ultima){
  const nombre=(monto||ultima)[1].replace(new RegExp(' (?:en |durante |de |del |el |la )?(?:'+meses.join('|')+'|hoy|ayer|este mes|esta semana|mes pasado|semana pasada|los ultimos|por ultima vez)\\b.*'),'').trim();
  const tipo=monto?'importe':/cuant/.test(q)?'frecuencia':'ultima';
  return {tipo,nombre,r:tipo==='ultima'||r[0]===h&&!q.includes('hoy')?[dias(h,-364),h]:r};
 }
 if(/\b(mejores clientes|top \d+|mas (?:compraron|pidieron)|ranking)\b/.test(q))return {tipo:'ranking',n:Math.min(Number(q.match(/\d+/)?.[0]||20),50),r:r[0]===h&&!q.includes('hoy')?[h.slice(0,8)+'01',h]:r};
 if(/\b(precio|cuanto (?:sale|cuesta|vale|esta))\b/.test(q)&&!/\baumento/.test(q))return {tipo:'precio',nombre:q.replace(/^.*?(?:precio|sale|cuesta|vale|esta) (?:tiene |de |del |la |el |las |los )*/,'')};
 if(/\b(que clientes|clientes de|clientes en)\b/.test(q)&&/\b(en|de) (santo tome|santa fe|colastine|sauce viejo|rincon)\b/.test(q))return {tipo:'zona',nombre:q.match(/\b(santo tome|santa fe|colastine|sauce viejo|rincon)\b/)[1]};
 return null;
}

async function informe(plan){
 const {tipo,r,producto,nombre,lapso}=plan,h=hoyArg();
 if(!permiso())return denegado;
 if(tipo==='aclarar'||r&&(r[0]>r[1]||r[1]>h))return 'Elegí un período pasado o preguntá por los pedidos pendientes para mañana.';
 if(tipo==='precio'){
  if(!window.WhatsAppPrecios)return denegado;
  const res=await fetch('https://docs.google.com/spreadsheets/d/e/2PACX-1vThGdsJrx-_3bcXPMHJELbIgY7zBB9fksN1d1W09bWzbxpxUM1-8l1Y-tgflTs1d6njrAuBn3AD821S/pub?gid=0&single=true&output=csv',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error();
  const items=WhatsAppPrecios._leer(await res.text()).filter(p=>nombre.length>=3&&nombre.split(' ').every(k=>normal(p.nombre+' '+p.cat).includes(k)));
  return items.length?'Lista pública actual\n'+listar(items.map(x=>WhatsAppPrecios._texto(x))):'No encontré ese producto con precio. Probá con otra marca o presentación.';
 }
 if(tipo==='zona'){
  const {data,error}=await sb.from('clientes').select('nombre,direccion').is('eliminado_en',null).limit(1000);
  if(error)throw Error();
  const nombres=unico(data.filter(x=>normal(x.direccion).includes(nombre)).map(x=>x.nombre));
  return 'Coincidencias en la dirección principal (puede faltar la localidad) · '+nombres.length+'\n'+listar(nombres)+(data.length>=1000?'\nRevisé solo las primeras 1.000 fichas.':'');
 }
 const ruta=['entrega','despacho','retiro'].includes(tipo);
 const args={p_desde:r[0],p_hasta:r[1]};
 const {data:x,error}=tipo==='importe'?await sb.rpc('marcial_asistente_ventas',{...args,p_cliente:nombre}):await sb.rpc('marcial_asistente_historia',{...args,p_tipo:ruta?'entregas':producto?'producto':nombre?'cliente':'clientes',p_busca:producto||nombre||''});
 if(error||!x)throw Error();
 if(x.error)return x.error==='permiso'?denegado:'Necesito un nombre más preciso o un período de hasta un año.';
 const periodoTxt=etiqueta(r);
 if(ruta){
  const confirmadas=x.confirmadas+' '+(x.confirmadas===1?'entrega confirmada':'entregas confirmadas')+' en ruta';
  const despachos=x.despachos+' despachos ('+(x.despachos-x.retiros)+' de reparto y '+x.retiros+' retiros)';
  const nombres=tipo==='entrega'?x.clientes:tipo==='retiro'?x.retiraron:x.nombres;
  plan.grupo=nombres.map(nombre=>({nombre}));const resumen=tipo==='entrega'?confirmadas+'\n'+despachos:tipo==='retiro'?x.retiros+' retiros despachados':despachos+'\n'+confirmadas;
  return periodoTxt+' · Todo el equipo\n'+resumen+(tipo!=='retiro'?'\nSon registros distintos. No se suman.'+(x.pendientes?'\nDe las entregas confirmadas, '+x.pendientes+' todavía figuran pendientes en Pedidos.':''):'')+(plan.detalle&&nombres.length?'\n'+listar(nombres):'');
 }
 if(tipo==='importe'){
  return periodoTxt+' · Importes parciales con IVA\n'+(x.filas.length?x.filas.map(v=>v.nombre+' · '+Number(v.importe).toLocaleString('es-AR',{style:'currency',currency:'ARS'})).join('\n'):'Sin comprobantes importados para ese nombre y período. Eso no significa que no haya comprado.')+'\nLa muestra de Bonificaciones abarca del '+fechaAR(x.desde)+' al '+fechaAR(x.hasta)+'. No es la facturación total.';
 }
 let filas=x.filas, titulo='',lineas=[];
 const ultimo=f=>f.dias[f.dias.length-1];
 const fuente='\nSegún despachos de Marcial, agrupados por nombre. '+periodoTxt+(x.inicio&&r[0]<x.inicio?' (hay registros desde '+fechaAR(x.inicio)+')':'')+'.';
 if(!filas.length)return 'Sin despachos coincidentes'+(producto||nombre?' para «'+(producto||nombre)+'»':'')+'.'+fuente;
 if(tipo==='perdida'){
  const corte=dias(h,1-lapso);
  filas=filas.filter(f=>f.dias.length>=2&&ultimo(f)<corte).sort((a,b)=>ultimo(b).localeCompare(ultimo(a)));
  titulo=filas.length+' clientes para revisar'+(producto?' · '+producto:'')+'\nAl menos 2 días de compra en '+3*lapso+' días y ninguno en los últimos '+lapso+'.';
  plan.grupo=filas.slice().sort((a,b)=>b.pedidos-a.pedidos);lineas=filas.map(f=>f.nombre+' · última '+fechaAR(ultimo(f))+' · '+f.pedidos+' pedidos');
 }else if(tipo==='menos'){
  const corte=dias(h,1-lapso);
  for(const f of filas){f.ahora=f.dias.filter(t=>t>=corte).length;f.antes=f.dias.length-f.ahora}
  titulo='Menos días con compra · últimos '+lapso+' días frente a los '+lapso+' anteriores';
  plan.grupo=orden(filas.filter(f=>f.antes>f.ahora));lineas=filas.filter(f=>f.antes>f.ahora).map(f=>f.nombre+' · '+f.antes+' → '+f.ahora);
 }else if(tipo==='habituales'){
  const lunes=periodo('esta semana',h)[0];
  const {data:pend,error:e}=await sb.from('pedidos').select('cliente').eq('estado','Pendiente').is('eliminado_en',null).gte('fecha_entrega',lunes).lte('fecha_entrega',dias(lunes,6));
  if(e)throw Error();
  const activos=new Set(pend.map(p=>normal(p.cliente)));
  titulo='Con despachos en cada una de las 4 semanas anteriores, sin despacho ni pendiente con entrega esta semana';
  lineas=filas.filter(f=>!activos.has(normal(f.nombre))&&ultimo(f)<lunes&&[1,2,3,4].every(n=>f.dias.some(t=>t>=dias(lunes,-7*n)&&t<dias(lunes,7-7*n)))).map(f=>f.nombre);
 }else if(tipo==='ranking'){
  titulo='Clientes por cantidad de pedidos despachados';
  plan.grupo=filas.slice(0,plan.n);lineas=filas.slice(0,plan.n).map((f,i)=>(i+1)+'. '+f.nombre+' · '+f.pedidos);
 }else{
  titulo='Historial de despachos';
  lineas=filas.map(f=>f.nombre+' · último '+fechaAR(ultimo(f))+' · '+f.pedidos+' pedidos');
 }
 if(tipo==='habituales')plan.grupo=filas.filter(f=>lineas.includes(f.nombre)).sort((a,b)=>b.pedidos-a.pedidos);plan.restantes=lineas.slice(20);
 return titulo+'\n'+(lineas.length?truncar(lineas):'Ningún cliente cumple el criterio.')+fuente;
}

function cerrarChat(){
 gen++;dlg.close();input.value='';$('form button').disabled=false;
 log.querySelectorAll('.espera').forEach(n=>n.remove());
}

const lexico=new Set('que quienes quien cuantos cuantas cuanto cuanta necesito llevo tengo tienen hay hoy manana me pasas decis podes listar lista mostrar mostrame dame decime ver faltan falta quedan queda envio envios entrega entregar reparto repartir llevar salen sale buscar busca vienen viene retira retirar retiran retiro retiros local deposito pedidos pedido pendientes pendiente clientes cliente encargo pidio pidieron encargaron productos producto mercaderia preparar juntar armar despachar unidades total cantidad resumen sumar suma del el la las los por a en de con para mis se un una y solo dia favor va van tenemos les son hace haria quiero saber toca pasame contame cuales cual ando necesitando podrias podre precisan precisa solicitaron cargaron ordenes tendria tendriamos sacar entregas programados traer mostrarme hacer necesitamos armado armaron mandar enviar deben ir al pasar fueron lo detalla detalle porfavor filtroproducto filtrocliente che onda anda andan ves mira mirame fijate averigua averiguame revisa revisame analiza aver si como ultimamente andamos estoy estamos vendiendo vendo vendemos vendi vendimos ventas venta vender baja bajo bajaron bajando cayo cayeron caida cayendo subio subieron subiendo mas menos poco mucho mal bien raro mejor peor siento parece creo capaz medio flojo flojas flojos frenado no puede ser esta estas este estos esos esas ese esa esto eso mismo misma mismos mismas respecto contra frente comparar compara comparame diferencia anterior anteriores pasado pasada ultimo ultima ultimos ultimas semana semanas mes meses dias ayer anteayer durante desde hasta ahora antes principio fin facturamos facture facturacion plata pesos importe monto hice hicimos hiciste hicieron hubo tuve tuvimos entrego entregue entregamos entregaron entregaste entregados entregadas entregada entregado confirmados confirmadas ruta rutas repartimos reparti despache despacho despachos despachamos despacharon despachados despachadas retiraron retirados salieron quedaron sin nombres listado ellos primero primeras primeros priorizar priorizarias prioriza ordena ordenalos empezarias empezamos arrancarias conviene deberia podria hablar hablarle hablarles hablarias contactar contactarias escribo escribir escribirle escribirles escribirias llamar llamarias recomendame consejo recuperarlos recuperar recomendar ofrecer ofrecerles sugeris sugerime sugerencias ofrecerias dejaron dejo comprar comprarme compraron compra compras compro compraba compraban compran piden pedian pedir pedirme pidiendo perdi perdimos inactivos perdidos habituales frecuente frecuencia todas cada semanal seguido todavia aun nada rato tiempo tanto mejores top ranking importantes direccion zona barrio localidad cuando vez veces precio precios cuesta vale mensaje mensajes mensajito mensajitos whatsapp texto borrador borradores respuesta armame arma redacta redactame escribi escribime mandame dejame prepara preparame uno todos tono corto cortito informal formal amable profesional cercano comercial natural relajado directo buena tranqui presionar parezca desesperado sea insistente pesado saludo saludalos preguntar preguntarles invitarlos necesitan algo compromiso envia mandalo mandalos borra elimina cancelar modifica cambiar actualiza datos ayuda hola gracias buen buenas tardes noches conversar otra otro tema analizar paso pasando pasa notando noto vi bajamos metele dale ok dar fijar mirar porfa ojo le mi nos yo vos entre tenga tuvo unos unas pero porque motivo explicame explicas ejemplo haceme decir sabes te donde anduvo quedo aire tan enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split(' '));
const contexto=[];
function cerca(a,b){
 if(a===b)return true;
 if(a.length<5||Math.abs(a.length-b.length)>1)return false;
 if(a.length>b.length)[a,b]=[b,a];
 let i=0;while(a[i]===b[i]&&i<a.length)i++;
 if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
 return a.slice(i+1)===b.slice(i+1)||a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2)
}
function ocultar(q){
 const dic=new Set([...state.products||[],...state.clientes||[]].flatMap(p=>normal(p.n).split(' ')).filter(w=>w.length>=3&&!lexico.has(w)));
 const alias={q:'que',xq:'porque',tmb:'tambien',pa:'para',podes:'podes',msj:'mensaje',msjs:'mensajes',xfa:'porfa',decim:'decime',entrege:'entregue',entreguee:'entregue',entregue:'entregue',entreguehoy:'entregue hoy'};
 const tokens=[],privados=[];let grupo=[];
 function cerrar(){if(grupo.length){privados.push(grupo.join(' '));tokens.push('X'+privados.length);grupo=[]}}
 for(let w of normal(q).split(' ')){
  if(!w)continue;
  if(/^\d+$/.test(w)){cerrar();tokens.push('N');continue}
  if(Object.hasOwn(alias,w))w=alias[w];
  if(!dic.has(w)&&!lexico.has(w)&&w.length>=5){
    const candidatos=[...dic].filter(x=>cerca(w,x));
    if(candidatos.length===1)w=candidatos[0];
    else if(!candidatos.length&&w.length>=6)w=[...lexico].find(x=>x.slice(0,3)===w.slice(0,3)&&cerca(w,x))||w;
  }
  if(lexico.has(w)||w==='entregue hoy'){cerrar();tokens.push(...w.split(' '))}
  else grupo.push(w);
 }
 cerrar();
 return {q:tokens.join(' '),privados};
}
const vistaFecha={hoy:'hoy',ayer:'ayer',anteayer:'anteayer',semana:'esta semana',anterior:'semana pasada',mes:'este mes',pasado:'mes pasado'};
const esRuta=t=>['entrega','despacho','retiro'].includes(t);
const esPendiente=t=>['pendientes','clientes','productos'].includes(t);
function ventasPeriodo(t,p,anterior){
 const h=hoyArg(),n=Number(t.match(/\b(\d+) dias?\b/)?.[1]||30);
 if(p.fecha==='mantener'&&anterior?.r)return anterior.r;
 if(p.fecha==='manana')return [dias(h,1),dias(h,1)];
 if(vistaFecha[p.fecha])return periodo(vistaFecha[p.fecha],h);
 if(meses.some(m=>t.split(' ').includes(m))||/\b(ayer|hoy|anteayer|semana pasada|mes pasado|esta semana|este mes)\b/.test(t))return periodo(t,h);
 if(/\b\d+ dias?\b/.test(t))return [dias(h,1-Math.min(365,n)),h];
 if(esRuta(p.accion))return [h,h];
 if(p.accion==='ranking')return [h.slice(0,8)+'01',h];
 if(['frecuencia','ultima','importe'].includes(p.accion))return [dias(h,-364),h];
 return [dias(h,-29),h];
}
function orden(filas){return filas.slice().sort((a,b)=>(b.antes-b.ahora)-(a.antes-a.ahora)||b.antes-a.antes||a.nombre.localeCompare(b.nombre,'es'))}
async function comparar(plan){
 const {producto,r}=plan,[corte,fin]=r;
 const largo=Math.round((Date.parse(fin)-Date.parse(corte))/86400000)+1;
 if(largo<1||largo>183||fin>hoyArg())return 'Elegí entre 1 y 183 días pasados para comparar.';
 const inicio=dias(corte,-largo);
 const ejecutar=async producto=>{
  const {data,error}=await sb.rpc('marcial_comparar_pedidos_v3',{p_producto:producto,p_inicio:inicio,p_corte:corte,p_fin:fin});
  if(error||!data)throw Error();return data;
 };
 const d=await ejecutar(producto);
 if(d.error)return denegado;
 if(!d.clientes.length)return 'No encontré despachos de '+(producto||'productos')+' en esos períodos. ¿Probamos con otra descripción?';
 const suma=k=>d.clientes.reduce((n,x)=>n+x[k],0),a=suma('antes'),b=suma('ahora');
 const bajan=orden(d.clientes.filter(c=>c.antes>c.ahora));
 plan.grupo=bajan;
 let res=[(producto||'Todos los productos')+' · '+(a===b?'Se mantuvo la cantidad de pedidos':b>a?'Subió la cantidad de pedidos':'Bajó la cantidad de pedidos')+(a?' ('+Math.round((b-a)*100/a)+' %)':''),
 etiqueta([inicio,dias(corte,-1)])+': '+a+' despachos',
 etiqueta(r)+': '+b+' despachos',
 'Comparo pedidos despachados, no facturación.' ];
 if(d.inicio&&d.inicio>inicio)res.push('Historial incompleto. Hay registros desde '+fechaAR(d.inicio)+'.');
 if(producto)res.push('Cantidades por presentación (antes → ahora)\n'+d.productos.slice(0,6).map(z=>z.producto+' · '+z.medida+': '+z.antes+' → '+z.ahora).join('\n'));
 res.push(bajan.length+' clientes redujeron pedidos, '+bajan.filter(x=>!x.ahora).length+' no repitieron.');
 if(bajan.length)res.push(bajan.slice(0,5).map(x=>x.nombre+' · '+x.antes+' → '+x.ahora).join('\n'));
 if(producto.includes(' ')&&bajan.length){
  const familia=producto.split(' ')[0];
  if(familia.length>=4){
   const general=await ejecutar(familia);
   const cambios=bajan.filter(c=>!c.ahora&&general.clientes?.some(g=>normal(g.nombre)===normal(c.nombre)&&g.ahora>0));
   if(cambios.length)res.push('Posible cambio de producto. Siguieron pidiendo '+familia+' sin «'+producto+'»: '+cambios.slice(0,5).map(c=>c.nombre).join(', ')+'.');
  }
 }
 if(bajan.length)res.push('¿Querés que priorice a quién contactar o prepare mensajes?');
 return res.join('\n');
}

async function pendientesV3(p,plan){
 let rows;
 if(!enPedidos()&&permiso()){
  const {data,error}=await sb.from('pedidos').select('id,cliente,estado,fecha_entrega,retiro,pedido_items(producto,cantidad,orden,medida,en_unidades)').eq('estado','Pendiente').is('eliminado_en',null).limit(1000);
  if(error||data.length>=1000)throw Error();
  rows=data.map(mapPedido_);
 }
 const busca=plan.filtro;
 const visibles=new Set([...document.querySelectorAll('#pedidosList [data-pid]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.pid));
 const lista=rows||pedidosPorBusqueda().filter(x=>visibles.has(String(x.id))&&x.estado==='Pendiente'&&!x.eliminado_en&&!x.enCola&&!x.errorCola);
 const match=s=>(' '+normal(s)+' ').includes(' '+busca+' ');
 const producto=!!busca&&lista.some(x=>x.items.some(i=>match(i.prod)));
 const cliente=!!busca&&lista.some(x=>match(x.cliente));
 if(busca&&producto&&cliente)return '¿«'+busca+'» es un cliente o un producto? Escribí el nombre más completo.';
 if(busca&&!producto&&!cliente)return 'No encontré «'+busca+'» entre los pendientes de esta vista. ¿Querés revisar el historial de despachos?';
 if(!['auto','mantener','hoy','manana'].includes(p.fecha))return 'Para pendientes puedo consultar hoy, mañana o la vista actual. ¿Buscabas los despachos de ese período?';
 return responder({tipo:p.accion,fecha:plan.fecha,entrega:p.modo,busca,filtrarProducto:producto},rows);
}
async function ejecutarPaso(p,t,privados,prev,frase){
 let tipo=p.accion;
 const h=hoyArg(),n=Number(t.match(/\b(\d+) dias?\b/)?.[1]||30);
 let filtro=p.filtro==='anterior'?prev?.filtro||'':privados[Number(p.filtro.slice(1))-1]||'';
 if(!filtro&&privados.length===1&&['precio','importe','ultima','frecuencia','zona','perdida','comparar','menos'].includes(tipo))filtro=privados[0];
 if(tipo==='denegar')return {texto:'Solo leo datos y preparo borradores. No envío mensajes ni hago cambios.'};
 if(tipo==='ayuda'||tipo==='aclarar')return {texto:frase||'¿Te interesa lo pendiente, lo entregado o cómo vienen las ventas de algún producto?',plan:prev};
 if(tipo==='detalle'&&prev){
  if(prev.grupo?.length)return {texto:listar(prev.grupo.map(x=>x.nombre)),plan:prev};
  if(esRuta(prev.tipo)){const plan={...prev,detalle:true};return {texto:await informe(plan),plan}}
  if(esPendiente(prev.tipo)){tipo='clientes';p={...p,accion:tipo,fecha:'mantener',modo:prev.modo};filtro=prev.filtro}
 }
 if(tipo==='detalle')return {texto:'¿Qué lista querés que detalle?'};
 if(!permiso())return {texto:denegado};
 if(tipo==='prioridad'||tipo==='borradores'){
  const grupo=prev?.grupo||[];
  const cuantos=Math.min(20,Number(t.match(/\b(\d{1,2})\b/)?.[1]||(/todos|cada uno/.test(t)?20:5)));
  const seleccion=grupo.slice(0,cuantos);
  if(tipo==='prioridad'){
   if(!seleccion.length)return {texto:'¿De qué producto querés recuperar clientes? Puedo revisar quién dejó de comprarlo.',plan:prev};
   return {texto:'Empezaría por '+seleccion.map((c,i)=>(i+1)+'. '+c.nombre+(c.antes!=null?' · '+c.antes+' → '+c.ahora+' pedidos':c.pedidos?' · '+c.pedidos+' pedidos':'')).join('\n').replace(/^/,'\n')+'\n'+(seleccion[0].antes!=null?'Ordené por caída en pedidos.':seleccion[0].pedidos?'Tomé primero a los de mayor frecuencia registrada.':'Conservé el orden de la lista.')+' ¿Preparo los mensajes?',plan:{...prev,grupo:seleccion}};
  }
  const msg=frase||'¡Buenas! ¿Cómo va todo? ¿Necesitás que te anote algo para esta semana?';
  return {texto:'Borradores · No envié nada.\n'+(seleccion.length?seleccion.map((c,i)=>c.nombre+'\n'+(i===0?msg:['¡Buenas! ¿Cómo venís esta semana? ¿Te reservo algo para el próximo reparto?','¡Hola! ¿Todo bien? Estoy organizando los pedidos, ¿necesitás algo estos días?','¡Buen día! ¿Cómo andás? ¿Te anoto algo para estos días?','¡Hola! ¿Cómo va la semana? Avisame si te viene bien reponer algo.',msg][(i-1)%5])).join('\n\n'):msg)+(grupo.length>seleccion.length?'\nMostré '+seleccion.length+' de '+grupo.length+'.':''),plan:prev};
 }
 if(['precio','zona','importe','ultima','frecuencia'].includes(tipo)&&!filtro)return {texto:tipo==='precio'?'¿De qué producto querés el precio?':tipo==='zona'?'¿En qué localidad?':'¿De qué cliente?',plan:{tipo,esperando:true,r:ventasPeriodo(t,p,prev)}};
 if(esRuta(tipo)&&filtro)return {texto:'Puedo contar las entregas del equipo completo. ¿Querés ese dato o la última compra de un cliente?'};
 const r=ventasPeriodo(t,p,prev);
 const plan={tipo,r,producto:['perdida','menos','comparar'].includes(tipo)?filtro:'',nombre:['frecuencia','ultima','importe','precio','zona'].includes(tipo)?filtro:'',detalle:p.detalle==='si',lapso:n,n:Math.min(50,Number(t.match(/\d+/)?.[0]||20)),filtro,modo:p.modo,fecha:p.fecha==='mantener'?prev?.fecha||'todas':p.fecha==='auto'?'todas':p.fecha};
 if(tipo==='perdida'||tipo==='menos'){
   if(n<1||n>120)return {texto:'Elegí un plazo de 1 a 120 días.'};
   plan.r=[dias(h,1-n*(tipo==='menos'?2:3)),h];
 }
 if(tipo==='habituales')plan.r=[dias(h,-35),h];
 if(tipo==='ultima')plan.r=[dias(h,-364),h];
 if(prev?.esperando&&tipo===prev.tipo&&filtro&&p.fecha==='auto')plan.r=prev.r;
 const texto=esPendiente(tipo)?await pendientesV3(p,plan):tipo==='comparar'?await comparar(plan):await informe(plan);
 return {texto,plan};
}
async function consultar(q,id){
 const t=normal(q);
 if(t==='mas'&&memoria?.plan?.restantes?.length){const filas=memoria.plan.restantes;const res=truncar(filas);filas.splice(0,20);return res}
 if(/\b(borra|borrar|elimina|eliminar|cancela|modifica|anula|mandalos|envialos|clave|contrasena|pin)\b/.test(t))return 'Solo puedo consultar y preparar borradores. Nada se envió ni se modificó.';
 const {q:segura,privados}=ocultar(q);
 if(!segura||privados.length>6)return '¿Podés separar la consulta en dos partes? Hay varios términos que no pude distinguir.';
 let data;
 try{
  const r=await sb.functions.invoke('asistente-marcial-v3',{body:{q:segura,h:contexto.slice(-5)},signal:AbortSignal.timeout(25000)});
  if(!r.error)data=r.data;
 }catch{}
 if(id!==gen)return '';
 if(data?.error==='permiso')return denegado;
 if(!Array.isArray(data?.pasos)){
  const aviso=data?.error==='cupo'?'Pausa por límite de consultas.':'Gemini no respondió.';
  const directo='Consulta directa de Marcial · '+aviso+'\n';
  const prev=memoria?.plan;
  if(prev&&/^(y )?(a quienes|a cuales|de esos|armame|redactame|haceme|a quien|escribime)/.test(t)&&prev.grupo?.length&&/\b(primero|mensajes?|mensajitos?|borradores?)\b/.test(t)){
   const x=await ejecutarPaso({accion:t.includes('primero')?'prioridad':'borradores',filtro:'anterior'},t,[],prev,'');
   return {...x,texto:directo+x.texto}
  }
  const plan=intencion(t);
  if(plan&&permiso()&&((esRuta(plan.tipo)&&(/^(cuantos pedidos |cuantas entregas )?(entregue|despache|hicimos|hice)( hoy| ayer)?$/.test(t)||/^(y )?(ayer|hoy|anteayer|quienes fueron)$/.test(t)))||['perdida','ranking','ultima','precio','habituales','frecuencia','importe','zona'].includes(plan.tipo))){
   if(plan.producto)plan.filtro=plan.producto;
   return {texto:directo+await informe(plan),plan,acciones:[plan.tipo]};
  }
  if(/^(que (tengo que )?prepar(ar|o)( para)? (manana|hoy)|productos de hoy|pendientes|clientes|retiros)$/.test(t)){
   const accion=t==='clientes'?'clientes':t==='pendientes'||t==='retiros'?'pendientes':'productos';
   const x=await ejecutarPaso({accion,filtro:'ninguno',fecha:t.includes('manana')?'manana':t.includes('hoy')?'hoy':'auto',modo:t==='retiros'?'retiro':'todos'},t,[],prev,'');
   return {...x,texto:directo+x.texto,acciones:[accion]};
  }
  if(/^(como vienen|como estan|como van|que onda con) (las |los )?/.test(t)&&privados.length<=1){
   const x=await ejecutarPaso({accion:'comparar',fecha:'auto',filtro:privados.length?'X1':'ninguno'},t,privados,prev,'');
   return {...x,texto:directo+x.texto,acciones:['comparar']};
  }
  return aviso+' '+(data?.error==='cupo'?'Probá en un minuto. Si se agotó el cupo diario, las consultas directas siguen disponibles.':'Probá de nuevo en un momento.');
 }
 let prev=memoria?.plan;
 const partes=[],acciones=[];
 for(const p of data.pasos.slice(0,3)){
  if(id!==gen)break;
  if(prev?.esperando&&privados.length===1&&segura==='X1')Object.assign(p,{accion:prev.tipo,filtro:'X1',fecha:'auto'});
  if(p.accion==='aclarar'&&prev?.grupo?.length&&/\b(priorizarias|primero|contactarias)\b/.test(t))p.accion='prioridad';
  const result=await ejecutarPaso(p,t,privados,prev,data.frase);
  partes.push(result.texto);
  if(result.plan)prev=result.plan;
  if(!['ayuda','denegar','aclarar'].includes(p.accion))acciones.push(p.accion);
  if(result.texto===denegado||result.plan?.esperando)break;
 }
 return {texto:partes.join('\n\n'),plan:prev,acciones};
}
async function enviar(q){
 revisar();if(!dlg.open||!q.trim()||$('form button').disabled)return;
 const id=gen;$('form button').disabled=true;input.value='';burbuja(q,true);
 const espera=crear('p','Interpretando con Gemini…','bot espera');log.append(espera);log.scrollTop=log.scrollHeight;
 try{
  const vigente=await PuestosMarcial.actualizar();revisar();
  if(id!==gen||!dlg.open)return;
  if(vigente!==true){limpiar();return}
  const respuesta=await consultar(q,id);
  if(id!==gen||!dlg.open)return;
  const actualizado=await PuestosMarcial.actualizar();revisar();
  if(id!==gen||!dlg.open)return;
  if(actualizado!==true){limpiar();return}
  espera.remove();
  if(typeof respuesta==='string')burbuja(respuesta);
  else{contexto.push(...(respuesta.acciones||[]));contexto.splice(0,Math.max(0,contexto.length-5));memoria=respuesta;burbuja(respuesta.texto)}
 }catch{if(gen===id)burbuja('No pude verificar los datos. Revisá la conexión y volvé a intentar.')}
 finally{espera.remove();if(id===gen){$('form button').disabled=false;input.focus()}}
}
btn.onclick=()=>{
 revisar();if(btn.hidden)return;ultima=turno();
 const seccion=document.getElementById('adminPanel')?.classList.contains('open')?'Administración':document.getElementById('appTitle')?.textContent||'Marcial';
 $('small').textContent=seccion+' · Solo lectura';
 $('footer').textContent=enPedidos()?'Pendientes de esta vista · Historial de toda la app':'Consultas de toda la app · Solo lectura';
 dlg.showModal();input.focus();
 if(!log.childElementCount)burbuja('¿Qué querés revisar? Podés decirme «Che, ¿cómo vienen las papas?» y después «¿A quién le escribirías primero?».');
 log.scrollTop=log.scrollHeight;
};
// El acceso integrado usa la misma verificación de sesión y permisos.
window.abrirAsistenteMarcial=()=>{if(!dlg.open)btn.click()};
$('#cerrar').onclick=cerrarChat;dlg.oncancel=e=>{e.preventDefault();cerrarChat()};
$('#nuevo').onclick=()=>{limpiar();btn.click()};
$('form').onsubmit=e=>{e.preventDefault();enviar(input.value)};
for(const [t,q] of [['Entregas hoy','¿Cuántos pedidos entregué hoy?'],['Pendientes','Pendientes'],['Preparar mañana','¿Qué tengo que preparar para mañana?'],['Analizar ventas','¿Cómo vienen las ventas en los últimos 30 días?']]){
 const b=crear('button',t);b.onclick=()=>enviar(q);$('#atajos').append(b)
}
window.addEventListener('marcial-permisos',()=>{limpiar();revisar()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cerrarChat();else revisar()});
window.addEventListener('pagehide',limpiar);
setInterval(revisar,650);revisar();
})();