(() => {
'use strict';
const normal = s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const unico = a=>[...new Set(a)].filter(Boolean).sort((a,b)=>a.localeCompare(b,'es'));
const permiso=()=>typeof state!=='undefined' && state.who && state.pin && (window.PuestosMarcial?.accion('menu.pedidos')===true || (window.PuestosMarcial?.valor('menu.pedidos')==null && window.PuestosMarcial?.accion('puestos.administrar')===true)) && document.querySelector('#tab-pedidos.active')?.getClientRects().length>0;
const diasVisibles=()=>[...document.querySelectorAll('#pedidosList .cal-dia[data-cal-drop]')].filter(n=>n.getClientRects().length).map(n=>n.dataset.calDrop);
const turno=()=>[diasVisibles().join(','),state.who,state.pin,searchQuery,searchTipo,filtroEntregaActual(),hoyArg()];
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
strong,small{display:block}small{color:#cee2fb}#cerrar{margin-left:auto;color:white;font-size:25px;min-width:38px}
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
<dialog aria-label="Asistente Marcial"><header><b>M</b><div><strong>Asistente Marcial</strong><small>Gemini · Solo lectura</small></div><button id="cerrar" aria-label="Cerrar">×</button></header>
<div id="mensajes" role="log" aria-live="polite"></div><div id="atajos"></div>
<form><input aria-label="Tu consulta" placeholder="Preguntá por un pedido…" maxlength="240" autocomplete="off" required><button aria-label="Enviar">↑</button></form>
<footer>Solo pendientes confirmados de la lista filtrada</footer></dialog>`;
const $=s=>root.querySelector(s),log=$('#mensajes'),dlg=$('dialog'),input=$('input'),btn=$('#abrir');
function limpiar(){
 gen++;ultima=null;dlg.close();log.replaceChildren();input.value='';$('form button').disabled=false;
}
function revisar(){
 const ok=!!permiso();
 if(!ok || (ultima&&turno().some((x,i)=>x!==ultima[i])))limpiar();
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
function preparar(texto){
 const words=normal(texto).split(' ');
 if(!words[0]||words.length>38||words.includes('hoy')&&words.includes('manana')||words.some(w=>/^(borra|elimina|modifica|cancela|agrega|cambia|crea|paga|precio|costo|saldo|stock|deuda|clave|caja|ayer|semana|mes|no|sin)/.test(w)))return null;
 const i=words.findIndex(w=>!vocab.has(w));
 if(i===-1)return {q:words.join(' '),busca:'',filtrarProducto:false};
 let j=words.length-1;
 while(j>i&&vocab.has(words[j]))j--;
 const busca=words.slice(i,j+1).join(' ');
 if(busca.length<2||!/[a-z]/.test(busca))return null;
 const ids=new Set([...document.querySelectorAll('#pedidosList [data-pid]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.pid));
 const filas=pedidosPorBusqueda().filter(p=>ids.has(String(p.id))&&p.estado==='Pendiente'&&!p.enCola&&!p.errorCola&&!p.eliminado_en);
 const match=s=>(' '+normal(s)+' ').includes(' '+busca+' ');
 const filtrarProducto=filas.some(p=>p.items.some(it=>match(it.prod)));
 const cliente=filas.some(p=>match(p.cliente));
 if(cliente===filtrarProducto)return null;
 words.splice(i,j-i+1,filtrarProducto?'filtroProducto':'filtroCliente');
 return {q:words.join(' '),busca,filtrarProducto};
}
function responder(d){
 const modo=filtroEntregaActual(),fecha=d.fecha==='manana'?sumarDias(hoyArg(),1):d.fecha==='hoy'?hoyArg():'';
 const dias=diasVisibles();
 if(fecha&&dias.length&&!dias.includes(fecha))return 'El '+fecha.split('-').reverse().join('/')+' queda fuera de esta vista. Cerrá el asistente, elegí ese día en el calendario o cambiá a Semana y volvé a consultar.';
 const retiro=d.entrega==='retiro',envio=d.entrega==='reparto';
 const visibles=new Set([...document.querySelectorAll('#pedidosList [data-pid]')].filter(e=>e.getClientRects().length).map(e=>e.dataset.pid));
 let filas=pedidosPorBusqueda().filter(p=>visibles.has(String(p.id))&&p.estado==='Pendiente'&&!p.enCola&&!p.errorCola&&!p.eliminado_en&&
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
     totales.set(it.prod,(totales.get(it.prod)||0)+it.qty);
   }
   return totales.size?'Cantidades pedidas · '+filas.length+(filas.length===1?' pedido':' pedidos')+'\n'+listar([...totales].map(([s,n])=>s+' × '+n.toLocaleString('es-AR')))+'\nSin convertir cajas ni unidades.':'Sin detalle de productos.';
 }
 return filas.length+' pedido'+(filas.length===1?' pendiente':'s pendientes')+'\n'+listar(filas.map(p=>p.cliente+' · '+(p.retiro?'Retiro':'Reparto')+' · '+(p.fechaEntrega? p.fechaEntrega.split('-').reverse().join('/'):'Sin fecha')));
}
async function enviar(q){
 revisar();if(!dlg.open||!q.trim()||$('form button').disabled)return;
 const id=gen;$('form button').disabled=true;input.value='';burbuja(q,true);
 try{
   const vigente=await PuestosMarcial.actualizar();revisar();
   if(id!==gen||!dlg.open)return;
   if(vigente!==true){limpiar();return}
   const filtro=preparar(q);
   if(!filtro){burbuja('Usá el nombre de un cliente o producto de los pendientes visibles. Consultá un día por vez. No puedo hacer cambios ni consultar precios.');return}
   const espera=crear('p','Consultando a Gemini…','bot');log.append(espera);log.scrollTop=log.scrollHeight;
   let d;
   try{
    const {data,error}=await sb.functions.invoke('asistente-pedidos',{body:{q:filtro.q},signal:AbortSignal.timeout(26000)});
    d=error||!data?{error:'conexion'}:data;
   }catch{d={error:'conexion'}}
   espera.remove();if(id!==gen||!dlg.open)return;
   const actualizado=await PuestosMarcial.actualizar();revisar();
   if(id!==gen||!dlg.open)return;
   if(actualizado!==true){limpiar();return}
   const avisos={consulta:'Consultá pendientes, productos o clientes de esta vista.',permiso:'No se pudo validar el permiso de Pedidos.',clave:'Gemini no está habilitado.',cupo:'Se alcanzó el límite de consultas. Intentá más tarde.',formato:'No pude interpretar la consulta. Probá con otras palabras.',conexion:'Sin conexión con Gemini. Volvé a intentar.'};
   if(!d.error){
    const tokens=filtro.q.split(' ');
    const fecha=tokens.includes('manana')?'manana':tokens.includes('hoy')?'hoy':'todas';
    if(d.fecha!==fecha||!['todos','retiro','reparto'].includes(d.entrega)||!['pedidos','clientes','productos'].includes(d.tipo))d={error:'formato'};
   }
   burbuja(d.error?(avisos[d.error]||avisos.conexion):responder({...d,...filtro}));
 }catch{if(gen===id)limpiar()}
 finally{if(id===gen){$('form button').disabled=false;input.focus()}}
}
btn.onclick=()=>{revisar();if(btn.hidden)return;ultima=turno();const dias=diasVisibles();$('footer').textContent=dias.length===1?'Solo pendientes visibles del '+dias[0].split('-').reverse().join('/'):'Solo pendientes confirmados de la lista filtrada';dlg.showModal();input.focus();burbuja('Probá “¿Qué tengo que preparar para mañana?”. Consulto los pendientes visibles. Los nombres y cantidades quedan en la app.');};
$('#cerrar').onclick=limpiar;dlg.oncancel=e=>{e.preventDefault();limpiar()};
$('form').onsubmit=e=>{e.preventDefault();enviar(input.value)};
for(const t of ['Pendientes','Productos de hoy','Clientes','Retiros']){const b=crear('button',t);b.onclick=()=>enviar(t);$('#atajos').append(b)}
window.addEventListener('marcial-permisos',()=>{limpiar();revisar()});
document.addEventListener('visibilitychange',()=>{if(document.hidden)limpiar();else revisar()});
window.addEventListener('pagehide',limpiar);
new MutationObserver(revisar).observe(document.getElementById('tab-pedidos'),{attributes:true,attributeFilter:['class','hidden']});
const cartel=document.getElementById('installBar');
if(cartel)new MutationObserver(revisar).observe(cartel,{attributes:true,attributeFilter:['class']});
setInterval(revisar,800);revisar();
})();
