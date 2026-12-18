(()=>{'use strict';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>'$'+Number(n).toLocaleString('es-AR',{maximumFractionDigits:2});
let d,lista,h,ids=[],fecha='',nombre='',prueba=false,busy=false,user,modo='lista',epoch=0;
const ok=k=>window.PuestosMarcial?.permite(k)===true;
const B=(a,t,k='',i='',s='')=>'<button type="button" class="'+s+'" data-a2="'+a+'" data-k="'+esc(k)+'" data-i="'+esc(i)+'">'+esc(t)+'</button>';
const card=(title,body)=>'<section><h3>'+title+'</h3>'+body+'</section>';
const small=x=>'<small>'+esc(x)+'</small>';
const line=t=>'<div class="vj-line">'+t+'</div>';
const ref=id=>d.querySelector('#vj-'+id);
const field=(id,ph,type='text')=>'<input id="vj-'+id+'" placeholder="'+esc(ph)+'" aria-label="'+esc(ph)+'" type="'+type+'">';
const turno=p=>p.turno==='manana'?'Mañana':p.turno==='tarde'?'Tarde':'Sin turno';
const title=p=>esc(p.cliente)+small([p.direccion,turno(p)].filter(Boolean).join(' · '));
const desc=t=>'<b>'+esc(t.cantidad)+' '+esc(t.medida)+'</b> · '+esc(t.producto)+' '+esc(t.detalle||'')+(t.peso&&t.medida!=='kg'?small(t.peso+' kg'):'');
const num=id=>{const s=ref(id).value.trim().replace(',','.');if(!/^\d+(\.\d{1,3})?$/.test(s))throw Error('Ingresá una cantidad válida.');return Number(s)};
async function rpc(x){const e=epoch;let {data,error}=await sb.rpc('marcial_viajes',{x});if(e!==epoch||!d?.open||state.who!==user)throw Error('Sesión cambiada');if(error)throw Error(error.message);return data}
function close(){epoch++;d?.close();d?.remove();d=null;h=lista=null;ids=[];nombre='';fecha='';busy=false}
function status(s){if(d){ref('aviso').textContent=s;ref('aviso').hidden=!s}}
function put(t,body,keep=false){const top=ref('main').scrollTop;ref('titulo').textContent=t;ref('main').innerHTML=body;ref('main').scrollTop=keep?top:0;status('')}
async function listado(){modo='lista';h=null;lista=await rpc({a:'lista',fecha:fecha||undefined});fecha=fecha||lista.hoy;
put('Viajes', (lista.plan?card('Armar ruta',small('El turno es informativo. Elegí los pedidos de cada salida, incluso si salen varias veces en la mañana.')+B('real','Nueva ruta')+B('test','Pedidos de prueba','', '', 'soft')+B('mapa','Mapa y optimización','','','soft')):'')+
(lista.viajes.filter(w=>w.estado!=='Cancelado').map(w=>card((w.prueba?'PRUEBA · ':'')+esc(w.nombre),small(w.fecha+' · '+w.estado)+B('ver','Abrir viaje',w.id))).join('')||card('Sin viajes abiertos','Oficina debe crear la ruta.')))}
function crear(keep=false){
 modo='crear';const libres=lista.libres.filter(p=>p.prueba===prueba);const ped=ids.map(k=>libres.find(p=>p.pedido===k)).filter(Boolean);
 put(prueba?'PRUEBAS · No preparar':'Publicar recorrido',
 card('1 · Elegí los pedidos','<label>Fecha de salida<input id="vj-fecha" type="date" value="'+esc(fecha)+'"></label>'+field('nombre','Nombre, por ejemplo Mañana 2')+
 (libres.filter(p=>!ids.includes(p.pedido)).map(p=>line(title(p)+small(p.etapa+(p.mapa?' · Mapa #'+p.mapa:''))+B('sumar','Agregar',p.pedido))).join('')||small('No quedan pedidos libres. Revisá la fecha y Enviar a reparto.')))+
 card('2 · Orden de entrega',(!prueba?B('orden','Usar orden del mapa','','','soft')+small('Primero guardá la ruta en Mapa. Las direcciones sin posición quedan al final. Revisá el orden antes de publicar.'):'')+ped.map((p,j)=>line((j+1)+'. '+title(p)+(j?B('arriba','↑ Subir',p.pedido,'','soft'):'')+B('quitar','Quitar',p.pedido,'','soft'))).join('')+(ids.length?B('crear','Publicar '+ids.length+' paradas'):small('Agregá al menos un pedido.'))),keep);
 ref('nombre').value=nombre
}
const done=(p,key)=>p.items.length>0&&p.items.every(t=>p[key]?.[t.id]);
const cobro=p=>p.pagado?'No cobrar · pago registrado':!p.instruccion?'Falta definir cobro':p.instruccion==='Cobrar'?'Cobrar '+cash(p.importe):'No cobrar · '+p.instruccion;
const consigna=p=>'<p class="vj-pay">'+esc(cobro(p))+'</p>'+(lista.oficina&&!p.resultado?'<details '+(!p.instruccion?'open':'')+'><summary>Oficina · Definir cobro</summary><select aria-label="Instrucción de cobro"><option value="">Elegir instrucción</option><option>Cobrar</option><option>Cuenta corriente</option><option>WhatsApp verificado</option><option>Ya pagó</option></select><input inputmode="decimal" placeholder="Importe en pesos, sin miles">'+B('consigna','Guardar instrucción',p.pedido)+small('Marcar verificado solo tras comprobar la acreditación. Esta instrucción aplica al viaje.')+'</details>':'');
function pintar(keep=false){
 const ps=h.paradas, c=ps.every(p=>done(p,'controles')&&p.vigente), next=[...ps].reverse().find(p=>!done(p,'cargas'));
 let html=(h.prueba?'<p class="vj-warn">PRUEBA · NO PREPARAR, NO VIAJAR, NO COBRAR. Fotos de ejemplo únicamente.</p>':'')+small(h.fecha+' · '+h.estado+' · '+ps.length+' paradas');
 if(h.estado==='Preparando'){
 html+=card(c?next?'Carga inversa':'Camioneta cargada':'Control contra remitos',small('Orden de entrega')+ps.map(p=>line(p.pos+'. '+esc(p.cliente)+' · '+(!p.vigente?'Revisar armado y remito':done(p,'cargas')?'Cargado':done(p,'controles')?'Controlado':'Pendiente')+(!p.instruccion?' · Falta cobro':''))).join(''));
 if(c&&next)html+=card('Subir ahora · '+title(next),next.items.map(t=>line(desc(t)+(next.cargas[t.id]?' ✓':ok('reparto.cargar')?B('carga','Subí '+t.cantidad+' '+t.medida,next.pedido,t.id):''))).join('')+small('Confirmá solo al subir la mercadería real, incluidos los congelados.'));
 if(c&&!next&&ps.every(p=>p.instruccion)&&ok('reparto.cargar'))html+=B('salir','Iniciar reparto · En la calle');
 html+=ps.map(p=>card(p.pos+' · '+title(p),consigna(p)+(!p.vigente?small('Falta terminar preparación, revisar cambios o marcar el remito en Preparación en vivo.'):!c?p.items.map(t=>line(desc(t)+(p.controles[t.id]?' ✓':ok('reparto.control')?B('control','Coincide',p.pedido,t.id):''))).join(''):'')+(Object.keys(p.controles).length&&ok('reparto.control')?B('revisar','Reiniciar control',p.pedido,'','soft'):''))).join('');
 if(lista.plan&&!h.prueba)html+=B('cancelar','Liberar pedidos sin carga','','','soft')
 }else if(h.estado==='En la calle'){
 const p=ps.find(t=>!t.resultado);if(p)html+=calle(p);
 if(lista.oficina)html+='<details><summary>Oficina · pagos del recorrido</summary>'+ps.filter(t=>!t.resultado&&t!==p).map(t=>card(title(t),consigna(t))).join('')+'</details>'
 }
 if(h.estado!=='Preparando'){
 let efectivo=ps.reduce((a,p)=>a+(p.pago==='Efectivo'?Number(p.importe):0),0);
 html+=ps.filter(p=>p.resultado).map(p=>card(title(p),'<b>'+esc(p.resultado)+' · '+esc(p.pago)+(p.confirmado?' ✓':'')+'</b>'+small(p.novedad||'')+p.items.map(t=>{let b=p.bajas[t.id];return line(desc(t)+small('Recibió '+(b?.n||0)+' · diferencia '+Number((t.cantidad-(b?.n||0)).toFixed(3))+' '+(b?.motivo||'')))}).join('')+['foto','comprobante'].map(f=>p[f]&&ok('reparto.ver_foto')?B('imagen','Ver '+f,p.pedido,f,'soft'):'').join('')+(!p.confirmado&&p.pago?.includes('por verificar')&&lista.oficina?B('verificar','Verifiqué acreditación',p.pedido):''))).join('');
 if(h.estado==='Regreso'||h.estado==='Rendido')html+=card('Efectivo · '+cash(efectivo),small('Conciliá devoluciones, faltantes y pagos pendientes en oficina. El registro del viaje no cambia el saldo en Dubix.')+(h.estado==='Regreso'&&lista.oficina?field('efectivo','Efectivo contado en pesos')+B('rendir','Recibir viaje'):''))
 }
 if(h.prueba&&lista.plan)html+=B('reiniciar','Reiniciar estas pruebas','','','soft');
 put(h.nombre,html,keep)
}
function calle(p){
 const k=p.pedido, fin=done(p,'bajas'),dif=p.items.some(t=>p.bajas[t.id]&&Number(p.bajas[t.id].n)!==Number(t.cantidad)),cobrar=p.instruccion==='Cobrar'&&!p.pagado&&!dif;
 const foto=(f,t)=>ok('reparto.foto')?'<label class="vj-photo">'+esc(p[f]?'✓ '+t+' · repetir':t)+'<input type="file" accept="image/*" capture="environment" data-f="'+f+'" data-k="'+esc(k)+'"></label>':'';
 const reach=ok('reparto.entregar')&&ok('reparto.ruta');
 return card('Parada '+p.pos+' · '+title(p),(!p.llegada?(!h.prueba&&p.direccion?'<a rel="noopener" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(p.direccion)+'">Abrir navegación</a>':'')+(ok('reparto.llegar')?B('llegue','Llegué',k):'')+small(h.paradas[p.pos]?'Siguiente · '+h.paradas[p.pos].cliente:'Última parada')+(lista.oficina?consigna(p):''):
 (dif?'<p class="vj-warn">Diferencia · consultar a oficina. No cobrar el total.</p>':consigna(p))+
 p.items.map(t=>line(desc(t)+(p.bajas[t.id]?small('✓ Recibe '+p.bajas[t.id].n+' · '+(p.bajas[t.id].motivo||'Completo')):reach?B('baja','Bajé '+t.cantidad,k,t.id):'')+(reach?'<details><summary>Parcial, rechazo o corregir</summary><input placeholder="Cantidad que recibió" inputmode="decimal"><input placeholder="Motivo · rechazo, faltante, daño">'+B('parcial','Guardar cantidad',k,t.id,'soft')+'</details>':''))).join('')+
 (reach?'<label>Novedad o devolución anterior<textarea id="vj-nota" placeholder="Producto, cantidad, motivo"></textarea></label>'+(fin?foto('foto','Foto opcional de entrega')+
 (cobrar?foto('comprobante','Foto del comprobante del cliente')+'<select id="vj-pago" aria-label="Cobro"><option value="">¿Cómo pagó?</option><option>Efectivo</option><option>WhatsApp por verificar</option>'+(p.comprobante?'<option>Foto por verificar</option>':'')+'<option>Pendiente</option></select>':'')+B('entrega','Registrar y seguir',k):small('Resolvé cada producto antes de continuar.'))+(!Object.values(p.bajas).some(b=>b.n>0)?B('ausente','No entregado · indicar motivo',k,'','soft'):''):'')))
}
async function detalle(v,keep=false){const nota=ref('nota')?.value, pago=ref('pago')?.value;h=await rpc({a:'detalle',v});modo='viaje';pintar(keep);if(keep&&ref('nota')&&nota)ref('nota').value=nota;if(keep&&ref('pago')&&pago)ref('pago').value=pago}
async function enviar(x){
 const v=h?.id;const r=await rpc({...x,v,version:h?.version,op:crypto.randomUUID()});
 if(['cancelar','reiniciar'].includes(x.a))return listado();
 await detalle(r.v,!['salir','entrega','ausente','crear','llegue','rendir'].includes(x.a));actualizarEstados();window.RepartoVivo?.refrescar()
}
async function accion(b){
 const {a2:a,k,i}=b.dataset, p=h?.paradas.find(t=>t.pedido===k);let x={a,k,i};
 if(a==='lista')return listado();
 if(a==='actualizar')return h?detalle(h.id,true):listado();
 if(a==='ver')return detalle(k);
 if(a==='mapa'){const dia=fecha;close();window.RepartoMapa.planificar(dia);return}
 if(a==='test'||a==='real'){prueba=a==='test';ids=[];nombre='';crear();return}
 if(modo==='crear'){
 nombre=ref('nombre').value;
 if(a==='sumar')ids.push(k);
 if(a==='quitar')ids=ids.filter(t=>t!==k);
 if(a==='arriba'){let j=ids.indexOf(k);if(j>0)[ids[j],ids[j-1]]=[ids[j-1],ids[j]]}
 if(a==='orden'){const pos=t=>lista.libres.find(p=>p.pedido===t)?.mapa||9999;ids.sort((l,r)=>pos(l)-pos(r))}
 if(a==='crear'){if(!nombre.trim())throw Error('Escribí un nombre para esta salida.');return enviar({a,fecha,nombre,prueba,ids})}
 crear(true);return
 }
 if(a==='imagen'){
 const {data,error}=await sb.storage.from('marcial-viajes').createSignedUrl(p[i],120);
 if(error)throw error;
 const im=document.createElement('img');im.src=data.signedUrl;im.alt=i;b.after(im);b.remove();return
 }
 if(a==='consigna'){x.modo=b.parentElement.querySelector('select').value;x.importe=b.parentElement.querySelector('input').value.trim().replace(',','.')||null;if(!x.modo)throw Error('Elegí una instrucción.')}
 if(a==='control'||a==='carga')x.item=p.items.find(t=>t.id===i);
 if(a==='baja')x.cantidad=p.items.find(t=>t.id===i).cantidad;
 if(a==='parcial'){let [n,m]=b.parentElement.querySelectorAll('input');if(!/^\d+([.,]\d{1,3})?$/.test(n.value.trim()))throw Error('Indicá cuánto recibió, incluso si es cero.');x.a='baja';x.cantidad=Number(n.value.replace(',','.'));x.motivo=m.value}
 if(a==='entrega'||a==='ausente'){x.nota=ref('nota').value;x.pago=ref('pago')?.value??'Sin cobro'}
 if(a==='rendir')x.efectivo=num('efectivo');
 if(a==='revisar'){if(!confirm('¿Retiraste los bultos ya cargados de este pedido para volver a controlarlo?'))return;x.descargado='si'}
 if(a==='cancelar'&&!confirm('¿Liberar estos pedidos para volver a armar la ruta?'))return;
 if(a==='reiniciar'&&!confirm('¿Volver a dejar libres las pruebas de esta ruta?'))return;
 return enviar(x)
}
async function subir(el){
 const file=el.files?.[0];if(!file)return;
 const v=h.id, version=h.version, e=epoch;
 const img=new Image(),url=URL.createObjectURL(file);img.src=url;try{await img.decode()}finally{URL.revokeObjectURL(url)}
 const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight)),cv=document.createElement('canvas');
 cv.width=Math.round(img.naturalWidth*scale);cv.height=Math.round(img.naturalHeight*scale);cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
 const blob=await new Promise(r=>cv.toBlob(r,'image/jpeg',.82));
 if(!blob)throw Error('No se pudo leer la imagen. Repetí la foto.');
 const uid=(await sb.auth.getSession()).data.session?.user?.id;
 if(!uid||e!==epoch||user!==state.who)throw Error('Actualizá tu sesión');
 const archivo=uid+'/'+v+'/'+crypto.randomUUID()+'.jpg';
 const {error}=await sb.storage.from('marcial-viajes').upload(archivo,blob,{contentType:'image/jpeg',upsert:false});
 if(error)throw error;
 if(e!==epoch||h.version!==version)throw Error('Actualizá la ruta antes de repetir la foto');
 return enviar({a:el.dataset.f,k:el.dataset.k,archivo})
}
async function run(fn){
 if(busy||!d)return;let e=epoch;busy=true;d.setAttribute('aria-busy','true');status('Procesando…');
 try{await fn();if(d&&epoch===e)status('')}catch(err){if(d&&epoch===e)status(err.message||'Sin conexión. Actualizá para comprobar si se guardó.')}finally{if(e===epoch){busy=false;d?.removeAttribute('aria-busy')}}
}
function abrir(){
 if(d)return;user=state.who;d=document.createElement('dialog');d.id='vj';
 d.innerHTML='<header>'+B('lista','Viajes','','','soft')+'<strong id="vj-titulo">Reparto</strong>'+B('actualizar','↻','','','soft')+B('cerrar','Cerrar','','','soft')+'</header><div id="vj-aviso" role="status"></div><div id="vj-main"></div>';
 d.onclick=e=>{let b=e.target.closest('[data-a2]');if(!b)return;if(b.dataset.a2==='cerrar')return close();run(()=>accion(b))};
 d.oncancel=e=>{e.preventDefault();close()};
 d.onchange=e=>{let el=e.target;if(el.dataset.f)run(()=>subir(el));if(el.id==='vj-fecha'&&el.value)run(async()=>{fecha=el.value;nombre=ref('nombre').value;ids=[];lista=await rpc({a:'lista',fecha});crear()})};
 document.body.appendChild(d);d.showModal();run(listado)
}
let estados={},cuenta='';
async function actualizarEstados(){
 if(!state.pin||!state.who||!['reparto','pedidos'].includes(activeTab)||document.hidden)return;
 const who=state.who;
 if(cuenta!==who){cuenta=who;estados={}}
 try{const {data,error}=await sb.rpc('marcial_viajes',{x:{a:'estados'}});
 if(!error&&state.who===who&&JSON.stringify(data)!==JSON.stringify(estados)){estados=data||{};window.RepartoVivo?.refrescar()}
 }catch{}
}
setInterval(actualizarEstados,20000);
window.ViajesMarcial={abrir,cerrar:close,estado:k=>cuenta===state.who?estados[k]:null,actualizarEstados};
document.addEventListener('visibilitychange',()=>{if(d&&state.who!==user)close()});
setInterval(()=>{if(d&&(!state.pin||state.who!==user))close()},1200)
})();