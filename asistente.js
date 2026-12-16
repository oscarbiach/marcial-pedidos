(() => {
'use strict';
const normal = s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const unico = a=>[...new Set(a)].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'));
const permiso=()=>typeof state!=='undefined' && state.who && state.pin && (window.PuestosMarcial?.accion('menu.pedidos')===true || (window.PuestosMarcial?.valor('menu.pedidos')==null && window.PuestosMarcial?.accion('puestos.administrar')===true)) && (admin()||enPedidos()) && !document.querySelector('#tab-sin-acceso.active');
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
#abrir:not([hidden]){position:fixed;bottom:calc(85px + env(safe-area-inset-bottom));right:16px;z-index:35;display:flex;align-items:center;gap:8px;background:var(--azul);color:white;border-radius:30px;padding:11px 17px;box-shadow:0 5px 18px #09214338}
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
<form><input aria-label="Tu consulta" placeholder="Preguntá por entregas, clientes…" maxlength="240" autocomplete="off" required><button aria-label="Enviar">↑</button></form>
<footer>Solo pendientes confirmados de la lista filtrada</footer></dialog>`;
const $=s=>root.querySelector(s),log=$('#mensajes'),dlg=$('dialog'),input=$('input'),btn=$('#abrir');
function limpiar(){
 gen++;memoria=null;ultima=null;dlg.close();log.replaceChildren();input.value='';$('form button').disabled=false;
}
function revisar(){
 const ok=!!permiso();
 if((!ok && (ultima||dlg.open)) || (ultima&&turno().some((x,i)=>x!==ultima[i])))limpiar();
 if(!ok&&!ultima&&!dlg.open){btn.hidden=true;return}
 btn.style.zIndex=document.querySelector('#adminPanel.open')?'10002':'45';
 const aviso=document.querySelector('#installBar.show');
 const altura=aviso?.getBoundingClientRect();
 btn.style.bottom=altura?.height?Math.max(85,innerHeight-altura.top+10)+'px':'';
 btn.hidden=!ok;
}
function burbuja(txt,yo=false){
 const n=crear('p',txt,yo?'yo':'bot');log.append(n);
 while(log.childElementCount>18)log.firstElementChild.remove();
 log.scrollTop=log.scrollHeight;
}
function listar(a){return a.slice(0,10).join('\n')+(a.length>10?'\nY '+(a.length-10)+' más. Afiná la búsqueda.':'')}
const vocab=new Set('que quienes quien cuantos cuantas cuanto cuanta necesito llevo tengo tienen hay hoy manana me pasas decis podes listar lista mostrar mostrame dame decime ver faltan falta quedan queda envio envios entrega entregar reparto repartir llevar salen sale buscar busca vienen viene retira retirar retiran retiro retiros local deposito pedidos pedido pendientes pendiente clientes cliente encargo pidio pidieron encargaron productos producto mercaderia preparar juntar armar despachar unidades total cantidad resumen sumar suma del el la las los por a en de con para mis se un una y solo dia favor va van tenemos les son hace haria quiero saber toca pasame contame cuales cual ando necesitando podrias podre precisan precisa solicitaron cargaron ordenes tendria tendriamos sacar entregas programados traer necesito cuantas preparar pendientes hay mostrarme pidio retiran cuantos tienen tengo hacer preparar necesitamos falta armado armaron va mandar enviar deben ir al vienen busca pasar para manana saber mostrar pedidos fueron lo detalla detalle son porfavor'.split(' '));
function preparar(texto,rows){
 const words=normal(texto).split(' ');
 if(!words[0]||words.length>38||words.includes('hoy')&&words.includes('manana')||words.some(w=>/^(borra|elimina|modifica|cancela|agrega|cambia|crea|paga|precio|costo|saldo|stock|deuda|clave|caja|ayer|semana|mes|no|sin)/.test(w)))return null;
 const i=words.findIndex(w=>!vocab.has(w));
 if(i===-1)return {q:words.join(' '),busca:'',filtrarProducto:false};
 let j=words.length-1;
 while(j>i&&vocab.has(words[j]))j--;
 const busca=words.slice(i,j+1).join(' ');
 if(busca.length<2||!/[a-z]/.test(busca))return null;
 const ids=new Set([...document.querySelectorAll('#pedidosList [data-pid]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.pid));
 const filas=rows||pedidosPorBusqueda().filter(p=>ids.has(String(p.id))&&p.estado==='Pendiente'&&!p.enCola&&!p.errorCola&&!p.eliminado_en);
 const match=s=>(' '+normal(s)+' ').includes(' '+busca+' ');
 const filtrarProducto=filas.some(p=>p.items.some(it=>match(it.prod)));
 const cliente=filas.some(p=>match(p.cliente));
 if(cliente===filtrarProducto)return null;
 words.splice(i,j-i+1,filtrarProducto?'filtroProducto':'filtroCliente');
 return {q:words.join(' '),busca,filtrarProducto};
}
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
const admin=()=>window.PuestosMarcial?.accion('puestos.administrar')===true;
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
 if(!admin())return denegado;
 if(tipo==='aclarar'||r&&(r[0]>r[1]||r[1]>h))return 'Elegí un período pasado o preguntá por los pedidos pendientes para mañana.';
 if(tipo==='precio'){
  if(!PuestosMarcial.accion('admin.precios')||!window.WhatsAppPrecios)return denegado;
  const res=await fetch('https://docs.google.com/spreadsheets/d/e/2PACX-1vThGdsJrx-_3bcXPMHJELbIgY7zBB9fksN1d1W09bWzbxpxUM1-8l1Y-tgflTs1d6njrAuBn3AD821S/pub?gid=0&single=true&output=csv',{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(12000)});
  if(!res.ok)throw Error();
  const items=WhatsAppPrecios._leer(await res.text()).filter(p=>nombre.length>=3&&nombre.split(' ').every(k=>normal(p.nombre+' '+p.cat).includes(k)));
  return items.length?'Lista pública actual\n'+listar(items.map(x=>WhatsAppPrecios._texto(x))):'No encontré ese producto con precio. Probá con otra marca o presentación.';
 }
 if(tipo==='zona'){
  if(!PuestosMarcial.accion('menu.clientes'))return denegado;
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
  const resumen=tipo==='entrega'?confirmadas+'\n'+despachos:tipo==='retiro'?x.retiros+' retiros despachados':despachos+'\n'+confirmadas;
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
  lineas=filas.map(f=>f.nombre+' · última '+fechaAR(ultimo(f))+' · '+f.pedidos+' pedidos');
 }else if(tipo==='menos'){
  const corte=dias(h,1-lapso);
  for(const f of filas){f.ahora=f.dias.filter(t=>t>=corte).length;f.antes=f.dias.length-f.ahora}
  titulo='Menos días con compra · últimos '+lapso+' días frente a los '+lapso+' anteriores';
  lineas=filas.filter(f=>f.antes>f.ahora).map(f=>f.nombre+' · '+f.antes+' → '+f.ahora);
 }else if(tipo==='habituales'){
  const lunes=periodo('esta semana',h)[0];
  const {data:pend,error:e}=await sb.from('pedidos').select('cliente').eq('estado','Pendiente').is('eliminado_en',null).gte('fecha_entrega',lunes).lte('fecha_entrega',dias(lunes,6));
  if(e)throw Error();
  const activos=new Set(pend.map(p=>normal(p.cliente)));
  titulo='Con despachos en cada una de las 4 semanas anteriores, sin despacho ni pendiente con entrega esta semana';
  lineas=filas.filter(f=>!activos.has(normal(f.nombre))&&ultimo(f)<lunes&&[1,2,3,4].every(n=>f.dias.some(t=>t>=dias(lunes,-7*n)&&t<dias(lunes,7-7*n)))).map(f=>f.nombre);
 }else if(tipo==='ranking'){
  titulo='Clientes por cantidad de pedidos despachados';
  lineas=filas.slice(0,plan.n).map((f,i)=>(i+1)+'. '+f.nombre+' · '+f.pedidos);
 }else{
  titulo='Historial de despachos';
  lineas=filas.map(f=>f.nombre+' · último '+fechaAR(ultimo(f))+' · '+f.pedidos+' pedidos');
 }
 plan.restantes=lineas.slice(20);
 return titulo+'\n'+(lineas.length?truncar(lineas):'Ningún cliente cumple el criterio.')+fuente;
}

function cerrarChat(){
 gen++;dlg.close();input.value='';$('form button').disabled=false;
 log.querySelectorAll('.espera').forEach(n=>n.remove());
}
async function consultar(q,id){
 const t=normal(q);
 if(/\b(borra|borrar|elimina|eliminar|cancela|cambiar|modifica|crea|agrega|anula|marca|envia|mandale|carga|registrar|registra|clave|contrasena|pin|costo|margen|ganancia|deuda|saldo)\b/.test(t))return 'Solo puedo consultar. No hago cambios, envíos ni operaciones con información privada.';
 if(t==='mas'&&memoria?.plan?.restantes?.length){
  const filas=memoria.plan.restantes;const res=truncar(filas);filas.splice(0,20);return res;
 }
 if(/^(hola|ayuda|que sabes hacer|que puedo preguntar|que podes hacer)$/.test(t))return 'Probá con «¿Cuántos pedidos entregué hoy?», «¿Qué preparo mañana?», «¿Qué clientes dejaron de comprarme papas Swift?» o «Mis 10 mejores clientes del mes». Después podés preguntar «¿Y ayer?» para cambiar el día de una consulta de entregas.';
 const plan=intencion(t);
 if(plan&&['entrega','despacho','retiro'].includes(plan.tipo)){
  const resto=t.split(' ').filter(w=>!meses.includes(w)&&!/^\d+$/.test(w)&&!('y el la las los de en del durante ultimos ultimo dias dia entre para al se por con a que quienes quien cuantos cuantas cuanto cual cuales son fueron clientes pedidos pedido entrega entregas entregadas entregada entregados entregado entregue entregamos entregaron entrego entregaste repartidos repartido reparti repartimos reparto despachado despachados despachos despacho despache despachamos despacharon retiros retiro retiraron confirmadas realizadas completadas hice hicimos tuve tuvimos hicieron registraron hay hubo hoy ayer anteayer esta semana este mes pasada pasado me podes decir decime mostrar mostrame saber quiero necesito total dame por favor numero cantidad tenes figuran estan registrados'.split(' ').includes(w)));
  if(resto.length||/\b\d{1,2} (?:de )?(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/.test(t))return 'Puedo contar las entregas de todo el equipo por fecha. Por ejemplo, «¿Cuántos pedidos entregué ayer?».';
 }
 if(plan){
  if(!['precio','zona','aclarar'].includes(plan.tipo)&&(/\b\d{1,2} \d{1,2} \d{2,4}\b/.test(t)||/\b(lunes|martes|miercoles|jueves|viernes|sabado|domingo|ano pasado)\b/.test(t)))return 'Indicá hoy, ayer, esta semana, el mes o los últimos 7 días.';

  const texto=await informe(plan);
  return {texto,plan};
 }
 let pregunta=q;
 if(memoria?.pregunta&&/^y (para )?(hoy|ayer|manana)$/.test(t)){
  if(t.includes('ayer'))return 'Para ver el historial, preguntá por las entregas o los despachos de ayer.';
  pregunta=normal(memoria.pregunta).replace(/\b(hoy|manana)\b/g,'')+' '+t.split(' ').pop();
 }
 const global=admin()&&!enPedidos();
 let rows;
 if(global){
   const {data,error}=await sb.from('pedidos').select('id,cliente,estado,fecha_entrega,retiro,pedido_items(producto,cantidad,orden,medida,en_unidades)').eq('estado','Pendiente').is('eliminado_en',null).limit(1000);
   if(error||data.length>=1000)throw Error();
   rows=data.map(mapPedido_);
 }
 if(id!==gen)return '';
 const filtro=preparar(pregunta,rows);
 if(!filtro)return 'No identifiqué el producto o cliente entre los pendientes. Probá «¿Quién pidió papas Swift?» o «¿Cuántos pedidos despaché hoy?».';
 const {data:d,error}=await sb.functions.invoke('asistente-pedidos',{body:{q:filtro.q},signal:AbortSignal.timeout(26000)});
 if(error||!d)throw Error();
 const avisos={consulta:'No entendí la consulta de pendientes. Probá «¿Qué tengo que preparar mañana?».',permiso:denegado,cupo:'Se alcanzó el límite de Gemini. Las consultas de entregas e historial siguen disponibles.'};
 if(d.error)return avisos[d.error]||'Gemini no respondió correctamente. Probá de nuevo.';
 const tokens=filtro.q.split(' ');
 const fecha=tokens.includes('manana')?'manana':tokens.includes('hoy')?'hoy':'todas';
 if(d.fecha!==fecha||!['todos','retiro','reparto'].includes(d.entrega)||!['pedidos','clientes','productos'].includes(d.tipo))return 'No pude validar la interpretación de Gemini.';
 return {texto:responder({...d,...filtro},rows),pregunta};
}
async function enviar(q){
 revisar();if(!dlg.open||!q.trim()||$('form button').disabled)return;
 const id=gen;$('form button').disabled=true;input.value='';burbuja(q,true);
 const espera=crear('p','Consultando…','bot espera');log.append(espera);log.scrollTop=log.scrollHeight;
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
  else{memoria=respuesta;burbuja(respuesta.texto)}
 }catch{if(gen===id)burbuja('No pude verificar los datos. Revisá la conexión y volvé a intentar.')}
 finally{espera.remove();if(id===gen){$('form button').disabled=false;input.focus()}}
}
btn.onclick=()=>{
 revisar();if(btn.hidden)return;ultima=turno();
 const seccion=document.getElementById('adminPanel')?.classList.contains('open')?'Administración':document.getElementById('appTitle')?.textContent||'Marcial';
 $('small').textContent=seccion+' · Solo lectura';
 $('footer').textContent=enPedidos()?'Pendientes de esta vista · Historial de toda la app':'Consultas de toda la app · Solo lectura';
 dlg.showModal();input.focus();
 if(!log.childElementCount)burbuja('¿Qué necesitás saber? Puedo contar entregas, sumar pendientes o buscar clientes que dejaron de pedir un producto.');
 log.scrollTop=log.scrollHeight;
};
$('#cerrar').onclick=cerrarChat;dlg.oncancel=e=>{e.preventDefault();cerrarChat()};
$('#nuevo').onclick=()=>{limpiar();btn.click()};
$('form').onsubmit=e=>{e.preventDefault();enviar(input.value)};
for(const [t,q] of [['Entregas hoy','¿Cuántos pedidos entregué hoy?'],['Pendientes','Pendientes'],['Preparar mañana','¿Qué tengo que preparar para mañana?'],['Clientes inactivos','¿Qué clientes dejaron de comprarme?']]){
 const b=crear('button',t);b.onclick=()=>enviar(q);$('#atajos').append(b)
}
window.addEventListener('marcial-permisos',()=>{limpiar();revisar()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)cerrarChat();else revisar()});
window.addEventListener('pagehide',limpiar);
setInterval(revisar,650);revisar();
})();