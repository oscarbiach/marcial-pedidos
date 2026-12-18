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
async function rpc(x){const e=epoch;let {data,error}=await sb.rpc('marcial_viajes',{x});if(e!==epoch||!d?.isConnected||state.who!==user)throw Error('Sesión cambiada');if(error)throw Error(error.message);return data}
let vista='',editando=false,mapa=null,origen='',previa=false;
const label=w=>(w.prueba?'PRUEBA · ':'')+esc(w.nombre);
const driver=()=>!lista.plan&&!lista.oficina;
const active=w=>!['Rendido','Cancelado'].includes(w.estado);
const coord=p=>Array.isArray(p.geo)&&p.geo.every(Number.isFinite)&&p.geo.length===2;
const order=p=>p.pos?'<span class="n">'+p.pos+'</span> ':'';
const sector=['Frío','Secos','Freezer'];
const base=()=>prueba?lista.libres.filter(p=>p.prueba):lista.libres.filter(p=>!p.prueba);
const cols=(a,b)=>'<div class="vj-grid"><div>'+a+'</div><div>'+b+'</div></div>';
function close(){epoch++;mapa?.remove();mapa=null;d?.remove();d=null;h=lista=null;ids=[];nombre='';fecha='';busy=false;vista='';editando=false}
function status(s){if(d){ref('aviso').textContent=s;ref('aviso').hidden=!s}}
function put(t,body,keep=false){
 if(!d)return;mapa?.remove();mapa=null;ref('titulo').textContent=t;ref('main').innerHTML=body;status('');
 if(!keep&&activeTab==='reparto'&&d.getBoundingClientRect().top<0)d.scrollIntoView({block:'start'});
}
async function listado(auto=false){
 modo='lista';vista='';editando=false;h=null;lista=await rpc({a:'lista',fecha:fecha||undefined});fecha=fecha||lista.hoy;
 let viajes=lista.viajes.filter(w=>w.estado!=='Cancelado'),live=viajes.filter(active);
 if(auto&&driver()&&live.length===1)return detalle(live[0].id);
 const grupo=(estado,t)=>{const xs=viajes.filter(w=>w.estado===estado);return card(t+' <em>'+xs.length+'</em>',xs.map(w=>line('<b>'+label(w)+'</b>'+small(w.fecha+' · '+w.terminadas+' de '+w.total+' paradas resueltas'+(w.avisos?' · '+w.avisos+' novedades':''))+'<progress value="'+w.terminadas+'" max="'+(w.total||1)+'"></progress>'+B('ver',estado==='En la calle'?(driver()?'Continuar recorrido':'Seguir recorrido'):estado==='Regreso'?'Revisar regreso':estado==='Rendido'?'Ver resumen':'Abrir salida',w.id))).join('')||small('Sin salidas en esta etapa'))};
 const pendientes=lista.libres.filter(p=>!p.prueba);
 put(driver()?'Mis salidas':'Reparto',
 (lista.plan?'<div class="vj-lead"><div><span>OFICINA · '+esc(fecha)+'</span><h2>'+pendientes.length+' pedidos sin ruta</h2>Seleccioná los pedidos de cada salida. El turno queda como referencia.</div><div>'+B('real','Armar ruta')+B('test','Probar con pedidos ficticios','','','soft')+'</div></div>':'')+
 '<div class="vj-board">'+grupo('Preparando','Preparación y carga')+grupo('En la calle','En la calle')+grupo('Regreso','Rendición')+'</div>'+
 (lista.oficina&&pendientes.length?'<details><summary>Sin ruta · '+pendientes.length+'</summary>'+pendientes.map(p=>line(title(p)+small(p.etapa)+(ok('reparto.retirar')?B('retirar','Retirar de reparto',p.pedido,'','soft'):''))).join('')+'</details>':'')+
 '<details><summary>Historial reciente</summary>'+grupo('Rendido','Rendidos')+'</details>'+(ok('reparto.hojas')&&!driver()?B('anteriores','Consultar hojas anteriores','','','soft'):''));
}
async function plano(ped){
 const box=ref('map');if(!box)return;
 try{await RepartoMapa.cargarLeaflet();if(!d||!box.isConnected)return;
 let L=window.L,base=RepartoMapa.origen,bs=[[base.latitud,base.longitud]];
 mapa=L.map(box,{scrollWheelZoom:false});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(mapa);
 const mark=(ll,n,t)=>{let span=document.createElement('span');span.textContent=t;return L.marker(ll,{icon:L.divIcon({className:'vj-pin',html:String(n),iconSize:[28,28]})}).addTo(mapa).bindTooltip(span)};
 mark(bs[0],'M','Depósito');
 ped.forEach((p,j)=>{if(coord(p)){bs.push(p.geo);mark(p.geo,j+1,p.cliente)}});if(bs.length>1)L.polyline([...bs,bs[0]],{color:'#06796c',dashArray:'5 7',weight:3}).addTo(mapa);
 mapa.fitBounds(bs,{padding:[26,26],maxZoom:15});
 }catch{box.textContent='Mapa no disponible. Podés ordenar la lista manualmente.'}
}
function crear(keep=false){
 modo='crear';const libres=editando?h.paradas:base(),ped=ids.map(k=>libres.find(p=>p.pedido===k)).filter(Boolean);
 put(editando?'Reordenar salida':prueba?'PRUEBA · No preparar':'Armar ruta',
 cols((editando?'':card('Pedidos disponibles','<label>Fecha de salida<input id="vj-fecha" type="date" value="'+esc(fecha)+'"></label>'+field('nombre','Nombre de salida · por ejemplo Centro 1')+
 (libres.filter(p=>!ids.includes(p.pedido)).map(p=>line(title(p)+small(p.items.length+' productos'+(!coord(p)?' · Sin ubicación':''))+B('sumar','Agregar a la ruta',p.pedido))).join('')||small('Sin pedidos libres para esta fecha.'))))+
 card('Orden de entrega · '+ped.length,(ped.length>1&&ok('mapa.optimizar')?B('orden','Ordenar por tiempo','','','soft'):'')+small(origen)+ped.map((p,j)=>line('<span class="n">'+(j+1)+'</span> '+title(p)+(!coord(p)?small('Sin pin · revisar dirección y posición'):'')+'<div class="vj-row">'+(j?B('arriba','↑ Subir',p.pedido,'','soft'):'')+(j<ped.length-1?B('abajo','↓ Bajar',p.pedido,'','soft'):'')+(!editando?B('quitar','Quitar',p.pedido,'','soft'):'')+'</div>')).join('')+(ids.length?B('crear',editando?'Guardar recorrido':'Publicar salida'):small('Agregá pedidos para empezar.'))),
 '<div class="vj-sticky">'+card('Recorrido desde el depósito','<div id="vj-map"></div>'+small((prueba?'Pines de ejemplo aproximados. ':'')+'La línea indica la secuencia. Sin pin, la parada se ordena a mano.')+(!prueba?B('mapa','Revisar ubicaciones en Mapa','','','soft'):''))+'</div>'),keep);
 if(!editando)ref('nombre').value=nombre;plano(ped)
}
const fileBtn=(p,t)=>'<label class="vj-photo">Fotografiar balanza<input type="file" accept="image/*" capture="environment" data-f="pesada" data-i="'+esc(t.id)+'" data-k="'+esc(p.pedido)+'"></label>';
const incid=p=>p.incidencia?'<p class="vj-warn">'+esc(p.incidencia)+'</p>'+(lista.oficina?B('resolver','Marcar incidencia resuelta',p.pedido):''):'';
const extra=p=>'<details><summary>Faltante, cambio o problema</summary>'+(ok('reparto.faltante')?'<textarea placeholder="Producto, cantidad y motivo"></textarea>'+B('incidencia','Avisar a oficina',p.pedido):'')+(!h.prueba&&ok('reparto.armado')?B('editar','Revisar cantidades y sustitutos',p.pedido,'','soft'):'')+'</details>';
function preparar(ps){
 const tasks=ps.flatMap(p=>p.tareas.map(t=>({p,t}))),pend=tasks.filter(x=>!x.t.hecho&&!x.p.incidencia);
 const zona=sector.find(z=>pend.some(x=>x.t.zona===z));
 const head='<div class="vj-row">'+sector.map(z=>{const all=tasks.filter(x=>x.t.zona===z);return '<div class="vj-sector '+(zona===z?'hoy':'')+'">'+z+small(all.filter(x=>x.t.hecho).length+' de '+all.length)+'</div>'}).join('')+'</div>';
 if(!zona)return head+ps.filter(p=>p.incidencia||p.etapa!=='listo').map(p=>card(title(p),incid(p)+extra(p))).join('')+small('Continuá con remitos y control al completar el armado.');
 let {p,t}=pend.find(x=>x.t.zona===zona);
 const fotos=t.imagenes||[];
 const hacer=(t.pesar||zona==='Frío')&&ok('reparto.foto')?fileBtn(p,t)+(h.prueba?B('simular','Simular foto de balanza',p.pedido,t.id,'soft'):'')+small(fotos.length+' fotos guardadas · podés agregar otra pesada'):'';
 const contar=Number(t.cantidad)>1&&t.medida!=='kg';
 return head+card(zona+' · '+title(p),small(p.notas||'')+'<p class="vj-big">'+desc(t)+'</p>'+hacer+(t.pesar&&!fotos.length?small('Falta la foto del peso'):(contar?'<input inputmode="decimal" id="vj-cuenta" placeholder="Cantidad contada">':'')+B('separar',zona==='Freezer'?'Reservé en el freezer':zona==='Frío'?'Separé el frío':'Separé los secos',p.pedido,t.id))+extra(p))+
 card('Después en '+zona.toLowerCase(),pend.filter(x=>x.t.zona===zona).slice(1).map(x=>line(esc(x.p.cliente)+' · '+desc(x.t))).join('')||small('Último producto del sector'));
}
function documentos(ps){
 return ps.map(p=>card(order(p)+title(p),incid(p)+small(p.notas||'')+p.tareas.map(t=>line(desc(t)+small(t.hecho?'Separado':'Pendiente')+(t.falta?small('Faltante · revisar el detalle final'):'')+(t.imagenes||[]).map((s,j)=>s==='simulada'?small('Foto simulada'):B('peso','Ver pesada '+(j+1),p.pedido,t.id+'|'+j,'soft')).join(''))).join('')+
 (!h.prueba?B('detalleRemito','Ver resumen y revisar pesos',p.pedido,'','soft'):'')+(p.remito?'<b>✓ Remito hecho</b>':p.etapa==='listo'&&!p.incidencia?B('documentar','Marcar remito hecho',p.pedido):small('Esperando que termine el armado'))+consigna(p))).join('')
}
const done=(p,key)=>p.items.length>0&&p.items.every(t=>p[key]?.[t.id]);
const cobro=p=>p.pagado?'No cobrar · pago registrado':!p.instruccion?'Falta definir cobro':p.instruccion==='Cobrar'?'Cobrar '+cash(p.importe):'No cobrar · '+p.instruccion;
const consigna=p=>'<p class="vj-pay">'+esc(cobro(p))+'</p>'+(lista.oficina&&!p.resultado?'<details '+(!p.instruccion?'open':'')+'><summary>Oficina · Definir cobro</summary><select aria-label="Instrucción de cobro"><option value="">Elegir instrucción</option><option>Cobrar</option><option>Cuenta corriente</option><option>WhatsApp verificado</option><option>Ya pagó</option></select><input inputmode="decimal" placeholder="Importe en pesos, sin miles">'+B('consigna','Guardar instrucción',p.pedido)+small('Marcar verificado solo tras comprobar la acreditación. Esta instrucción aplica al viaje.')+'</details>':'');
function pintar(keep=false){
 const ps=h.paradas, preparado=ps.every(p=>p.etapa==='listo'&&!p.incidencia), docs=preparado&&ps.every(p=>p.remito), control=docs&&ps.every(p=>p.vigente&&done(p,'controles')), cargado=control&&ps.every(p=>done(p,'cargas')), inicia=cargado&&ps.every(p=>p.instruccion);
 const en=h.estado==='En la calle',reg=h.estado==='Regreso'||h.estado==='Rendido',office=lista.oficina,arma=ok('reparto.armado'),op=ok('reparto.entregar');
 let html=(h.prueba?'<p class="vj-warn">PRUEBA · No preparar, salir ni cobrar. Usá imágenes ficticias.</p>':'')+small(h.fecha+' · '+h.estado+' · '+ps.length+' pedidos');
 const etapa=reg?5:en?4:cargado?3:control?2:docs?1:0;
 html+='<div class="vj-steps">'+['Armado y remitos','Control','Carga','Salida','En la calle','Rendición'].map((t,j)=>'<span class="'+(etapa===j?'hoy':etapa>j?'paso':'')+'">'+(j<etapa?'✓ ':j+1+' ')+t+'</span>').join('')+'</div>';
 if(!reg&&!en){
 const pc=office&&(!arma||window.innerWidth>=1024);
 const actual=(vista==='armado'&&preparado?'control':vista)||(docs?(ok('reparto.control')&&(!pc||ps.every(p=>p.instruccion))?'control':'oficina'):pc?'oficina':arma?'armado':'control');
 const opts=[['oficina','Remitos y cobros',office],['armado','Preparar',arma],['control',control?'Cargar':'Controlar',ok('reparto.control')||ok('reparto.cargar')],['orden','Recorrido',true]];
 html+='<div class="vj-row">'+opts.filter(t=>t[2]).map(([id,label])=>B('vista',label,id,'',actual===id?'':'soft')).join('')+'</div>';
 if(actual==='armado'&&!preparado)html+=preparar(ps);
 else if(actual==='oficina')html+=cols(documentos(ps),'<div class="vj-sticky">'+resumen(ps)+((docs&&ok('reparto.control'))?B('vista','Ir al control','control'):'')+'</div>');
 else if(actual==='orden')html+=cols(resumen(ps),'<div id="vj-map"></div>');
 else if(!docs)html+=card('Antes del control',ps.filter(p=>!p.remito||p.incidencia||p.etapa!=='listo').map(p=>line(title(p)+small(p.incidencia|| (p.etapa!=='listo'?'Falta preparar':'Oficina debe marcar el remito')))).join('')+(office?B('vista','Revisar remitos','oficina'):''));
 else if(!control){
 const p=ps.find(p=>!p.vigente||!done(p,'controles'));
 html+=card('Control · '+title(p),small('Compará el remito con la mercadería física. En freezer verificá la reserva.')+(p.vigente?p.items.map(t=>line(desc(t)+(p.controles[t.id]?' ✓':B('control','Coincide',p.pedido,t.id)))).join(''):small('El contenido cambió. Reiniciá el control.'))+B('revisar','Corregir este pedido',p.pedido,'','soft'))+resumen(ps)
 }else if(!cargado){
 const p=[...ps].reverse().find(q=>!done(q,'cargas'));
 html+=card('Cargar ahora · '+title(p),small('Entrega '+p.pos+' de '+ps.length+' · última parada primero. Subí la mercadería real, incluidos los congelados.')+p.items.map(t=>line(desc(t)+(p.cargas[t.id]?' ✓':B('carga','Subí '+t.cantidad+' '+t.medida,p.pedido,t.id)))).join(''))+resumen(ps)
 }else html+=card('Camioneta cargada',inicia?B('salir','Iniciar reparto · En la calle'):small('Oficina debe definir el cobro de '+ps.filter(p=>!p.instruccion).map(p=>p.cliente).join(', ')))+resumen(ps);
 if(lista.plan&&!h.prueba&&!ps.some(p=>Object.keys(p.cargas).length))html+='<details><summary>Cambios de salida</summary>'+B('cancelar','Liberar pedidos para reagrupar','','','soft')+'</details>'
 }else if(en){
 const p=ps.find(t=>!t.resultado);
 if(p)html+=calle(p);
 if(office)html+='<details><summary>Seguimiento de la ruta y consignas</summary>'+ps.filter(t=>!t.resultado&&t!==p).map(t=>card(order(t)+title(t),consigna(t))).join('')+'</details>';
 }
 if(reg||en){
 let efectivo=ps.reduce((a,p)=>a+(p.pago==='Efectivo'?Number(p.importe):0),0);
 const detalle=ps.filter(p=>p.resultado).map(p=>card(order(p)+title(p),'<b>'+esc(p.resultado)+' · '+esc(p.pago)+(p.confirmado?' ✓':'')+'</b>'+small(p.novedad||'')+p.items.map(t=>{let b=p.bajas[t.id];return line(desc(t)+small('Recibió '+(b?.n||0)+' · diferencia '+Number((t.cantidad-(b?.n||0)).toFixed(3))+' '+(b?.motivo||'')))}).join('')+['foto','comprobante'].map(f=>p[f]&&ok('reparto.ver_foto')?B('imagen','Ver '+f,p.pedido,f,'soft'):'').join('')+(!p.confirmado&&p.pago?.includes('por verificar')&&office?B('verificar','Verifiqué acreditación',p.pedido):'')+(h.estado==='Regreso'&&office&&!p.vuelta_ok&&(p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim())?B('recibir','Revisé diferencias y devoluciones',p.pedido):''))).join('');
 if(en&&detalle)html+='<details><summary>Paradas resueltas</summary>'+detalle+'</details>';
 if(reg)html+=cols(card('Regreso a depósito',small(ps.filter(p=>p.resultado==='Entregado').length+' entregas completas · '+ps.filter(p=>p.resultado!=='Entregado').length+' con diferencias')+detalle),'<div class="vj-sticky">'+card('Efectivo · '+cash(efectivo),small('Revisá transferencias y diferencias antes del cierre. El registro es interno y no cambia Dubix.')+(h.estado==='Regreso'&&office?field('efectivo','Efectivo contado en pesos')+B('rendir','Recibir y cerrar salida'):small(h.estado==='Rendido'?'Salida rendida':'Pendiente de oficina')))+'</div>')
 }
 if(h.prueba&&lista.plan)html+=B('reiniciar','Reiniciar estas pruebas','','','soft');
 put(h.nombre,html,keep);if(ref('map'))plano(ps);
}
function resumen(ps){return card('Recorrido de entrega',ps.map(p=>line(order(p)+esc(p.cliente)+small(p.incidencia||(done(p,'cargas')?'Cargado':done(p,'controles')?'Controlado':p.remito?'Con remito':p.etapa==='listo'?'Armado':p.tareas.filter(t=>t.hecho).length+'/'+p.tareas.length+' separados'))+(Object.keys(p.controles).length&&ok('reparto.control')?B('revisar','Volver a controlar',p.pedido,'','soft'):''))).join('')+(lista.plan&&!ps.some(p=>Object.keys(p.cargas).length)?B('reorden','Ordenar con mapa','','','soft'):''))}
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
 if(x.a==='ordenar')vista='orden';if(x.a==='crear')vista='';await detalle(r.v,!['crear','ordenar','salir','entrega','ausente','crear','llegue','rendir'].includes(x.a));actualizarEstados();window.RepartoVivo?.refrescar()
}
async function accion(b){
 const {a2:a,k,i}=b.dataset, p=h?.paradas.find(t=>t.pedido===k);let x={a,k,i};
 if(a==='lista')return listado();
 if(a==='actualizar'){if(modo==='crear'){if(editando)return detalle(h.id);nombre=ref('nombre').value;lista=await rpc({a:'lista',fecha});ids=ids.filter(id=>base().some(p=>p.pedido===id));crear(true);return}return h?detalle(h.id,true):listado()}
 if(a==='ver'){vista='';return detalle(k)}
 if(a==='mapa'){const dia=fecha;close();window.RepartoMapa.planificar(dia);return}
 if(a==='retirar'){if(confirm('¿Retirar de reparto y conservar el pedido en el calendario?')){await RepartoVivo.quitarLibre(k);await listado()}return}
 if(a==='anteriores')return RepartoVivo.hojas();
 if(a==='vista'){vista=k;pintar();return}
 if(a==='reorden'){editando=true;ids=h.paradas.map(t=>t.pedido);prueba=h.prueba;origen='';crear();return}
 if(a==='editar'){const entry=state.pedidos.find(y=>y.id===k);if(!entry)throw Error('Actualizá para consultar este pedido.');return ArmadoPedido.abrir(entry)}
 if(a==='detalleRemito')return RepartoControl.remito(k);
 if(a==='incidencia')x.nota=b.parentElement.querySelector('textarea').value;
 if(a==='simular'){if(!h.prueba)return;x.a='pesada'}
 if(a==='separar'){x.cantidad=ref('cuenta')?num('cuenta'):p.tareas.find(t=>t.id===i).cantidad}
 if(a==='peso'){const [id,j]=i.split('|'),ruta=p.tareas.find(t=>t.id===id).imagenes[j];
 const {data,error}=await sb.storage.from(h.prueba?'marcial-viajes':'preparacion').createSignedUrl(ruta,180);if(error)throw error;
 let im=document.createElement('img');im.src=data.signedUrl;im.alt='Foto del peso';b.after(im);b.remove();return}
 if(a==='test'||a==='real'){prueba=a==='test';ids=[];nombre='';origen='';editando=false;crear();return}
 if(modo==='crear'){
 if(!editando)nombre=ref('nombre').value;
 if(a==='sumar'&&!ids.includes(k))ids.push(k);
 if(a==='quitar')ids=ids.filter(t=>t!==k);
 if(a==='arriba'||a==='abajo'){let j=ids.indexOf(k),m=j+(a==='arriba'?-1:1);if(m>=0&&m<ids.length)[ids[j],ids[m]]=[ids[m],ids[j]]}
 if(a==='orden'){
 let ps=ids.map(t=>(editando?h.paradas:base()).find(p=>p.pedido===t));
 const pts=ps.filter(coord),sin=ps.filter(p=>!coord(p));if(!pts.length)throw Error('No hay ubicaciones. Ordená a mano o corregí los pines.');
 const resultado=await RepartoMapa.optimizarSalida(pts.map(p=>({latitud:p.geo[0],longitud:p.geo[1]})));
 ids=resultado.orden.map(j=>pts[j-1].pedido).concat(sin.map(p=>p.pedido));
 origen=(resultado.calles?'Tiempo estimado por calles':'Estimación por distancia')+' · '+sin.length+' sin ubicación al final.';
 }else origen='';
 if(a==='crear'){if(editando)return enviar({a:'ordenar',ids});if(!nombre.trim())throw Error('Escribí un nombre para esta salida.');return enviar({a,fecha,nombre,prueba,ids})}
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
 const balanza=el.dataset.f==='pesada'&&!h.prueba;const archivo=balanza?'pedido-'+el.dataset.k+'/'+el.dataset.i+'-'+crypto.randomUUID()+'.jpg':uid+'/'+v+'/'+crypto.randomUUID()+'.jpg';
 const {error}=await sb.storage.from(balanza?'preparacion':'marcial-viajes').upload(archivo,blob,{contentType:'image/jpeg',upsert:false});
 if(error)throw error;
 if(e!==epoch||h.version!==version)throw Error('Actualizá la ruta antes de repetir la foto');
 return enviar({a:el.dataset.f,k:el.dataset.k,i:el.dataset.i,archivo})
}
async function run(fn){
 if(busy||!d)return;let e=epoch;busy=true;d.setAttribute('aria-busy','true');status('Procesando…');
 try{await fn();if(d&&epoch===e)status('')}catch(err){if(d&&epoch===e)status(err.message||'Sin conexión. Actualizá para comprobar si se guardó.')}finally{if(e===epoch){busy=false;d?.removeAttribute('aria-busy')}}
}
function montar(panel){
 if(d&&d.isConnected&&state.who===user)return;
 if(d)close();
 user=state.who;d=document.createElement('div');d.id='vj';
 d.innerHTML='<div class="vj-head">'+B('lista','Salidas','','','soft')+'<strong id="vj-titulo">Reparto</strong>'+B('actualizar','Actualizar','','','soft')+'</div><div id="vj-aviso" role="status" hidden></div><div id="vj-main"></div>';
 d.onclick=e=>{let b=e.target.closest('[data-a2]');if(b)run(()=>accion(b))};
 d.onchange=e=>{let el=e.target;if(el.dataset.f)run(()=>subir(el));if(el.id==='vj-fecha'&&el.value)run(async()=>{fecha=el.value;nombre=ref('nombre').value;ids=[];lista=await rpc({a:'lista',fecha});crear()})};
 panel.prepend(d);run(()=>listado(true))
}
function abrir(){if(activeTab!=='reparto')goTab('reparto');else RepartoVivo.volver()}
setInterval(async()=>{
 if(!d||document.hidden||busy||!state.pin||activeTab!=='reparto'||modo==='crear'||d.hidden||user!==state.who||document.querySelector('dialog[open],#ap-raiz:not([hidden]),#rc-raiz:not([hidden])'))return;
 if(d.querySelector('input:focus,select:focus,textarea:focus,details[open],img')||[...d.querySelectorAll('input,textarea,select')].some(el=>el.value))return;
 const prev=h?.id;
 if(prev)run(async()=>{const now=await rpc({a:'detalle',v:prev});if(now&&JSON.stringify(now)!==JSON.stringify(h)&&!d.contains(document.activeElement)){h=now;pintar(true)}});
 else if(modo==='lista'&&!d.contains(document.activeElement))run(()=>listado())
},18000);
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
window.ViajesMarcial={montar,abrir,cerrar:close,estado:k=>cuenta===state.who?estados[k]:null,actualizarEstados};
document.addEventListener('visibilitychange',()=>{if(d&&state.who!==user)close()});
setInterval(()=>{if(d&&(!state.pin||state.who!==user))close()},1200)
})();