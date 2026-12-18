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
const tablet=()=>!!(window.matchMedia('(pointer:coarse)').matches||window.innerWidth<=900||navigator.maxTouchPoints>1);
const trabajo=()=>ok('reparto.armado')&&(driver()||tablet());
const accionRuta=w=>w.estado==='En la calle'?(trabajo()?'Continuar entregas':'Seguir entregas'):w.estado==='Regreso'?'Rendir':trabajo()?'Continuar':'Ver pedidos';
let ficha='',última='',consultando=false;
function put(t,body,keep=false){
 if(!d)return;mapa?.remove();mapa=null;
 d.dataset.modo=modo;d.classList.toggle('operar',modo==='viaje'&&vista==='trabajo');
 ref('titulo').textContent=t;ref('main').innerHTML=body;status('');
 if(!keep&&activeTab==='reparto'&&d.getBoundingClientRect().top<0)d.scrollIntoView({block:'start'});
}
function autoNombre(){
 const fechaCorta=fecha.split('-').reverse().slice(0,2).join('/');
 const count=lista.viajes.filter(w=>w.fecha===fecha&&w.prueba===prueba&&w.estado!=='Cancelado').length;
 return 'Ruta '+(count+1)+' · '+fechaCorta;
}
async function listado(auto=false,background=false){
 const data=await rpc({a:'lista',fecha:fecha||undefined});
 if(background&&(busy||modo!=='lista'||d.querySelector('details[open]')||JSON.stringify(data)===JSON.stringify(lista)))return;
 lista=data;fecha=fecha||lista.hoy;
 modo='lista';vista='';editando=false;h=null;ficha='';ids=[];última='';
 let rutas=lista.viajes.filter(active),reales=rutas.filter(w=>!w.prueba),sinPrueba=reales.filter(w=>w.estado!=='Regreso');
 if(auto&&trabajo()&&sinPrueba.length===1){vista='trabajo';return detalle(sinPrueba[0].id)}
 const route=w=>'<button class="salida" data-a2="ver" data-k="'+esc(w.id)+'"><span><b>'+label(w)+'</b> · '+esc(w.estado)+(w.avisos?' · '+w.avisos+' novedades':'')+'</span><span>'+w.terminadas+'/'+w.total+' · '+accionRuta(w)+' →</span></button>';
 const historial=lista.viajes.filter(w=>w.estado==='Rendido');
 const acciones=(lista.plan?B('real','Armar ruta'):'')+(lista.plan?B('test','Probar con pedidos ficticios','','','soft'):'');
 const otros=(historial.length?historial.map(w=>B('ver',label(w)+' · Rendido',w.id,'','soft')).join(''):'')+(ok('reparto.hojas')?B('anteriores','Hojas de reparto','','','soft'):'');
 put('', '<div class="barra"><h2>Preparación en vivo</h2><div>'+acciones+(otros?'<details class="archivo"><summary>Historial</summary>'+otros+'</details>':'')+'</div></div>'+
 rutas.map(route).join('')+(driver()&&!sinPrueba.length?small('Cuando oficina defina la ruta, aparece acá. Podés preparar los pedidos de abajo.'):''));
}
function crear(keep=false){
 modo='crear';const libres=editando?h.paradas:base(),ped=ids.map(k=>libres.find(p=>p.pedido===k)).filter(Boolean);
 const pendientes=libres.filter(p=>!ids.includes(p.pedido));
 const sin=pendientes.map(p=>'<button class="elegir" data-a2="sumar" data-k="'+esc(p.pedido)+'"><span>'+title(p)+'</span><b>＋</b></button>').join('');
 const listaOrden=ped.map((p,j)=>'<div class="orden"><span class="n">'+(j+1)+'</span><div>'+title(p)+(!coord(p)?small('Sin pin · ubicación manual'):'')+'</div><div class="flechas">'+(j?B('arriba','↑',p.pedido,'','soft'):'')+(j<ped.length-1?B('abajo','↓',p.pedido,'','soft'):'')+(!editando?B('quitar','×',p.pedido,'','soft'):'')+'</div></div>').join('');
 put(editando?'Orden de entrega':prueba?'Prueba · no preparar':'Armar ruta',
 cols((!editando?'<label class="fecha">Día de entrega<input type="date" id="vj-fecha" value="'+esc(fecha)+'"></label>':'')+
 (sin?card('Elegí los pedidos',sin):'')+(!ped.length&&!sin?card('Sin pedidos para esta fecha',small('Aparecen acá al enviarlos a reparto.')):'')+
 (ped.length?card('Orden de entrega',listaOrden+(ped.length>1&&ok('mapa.optimizar')?B('orden','Ordenar por tiempo','','','soft'):'')+small(origen)+B('crear',editando?'Guardar orden':'Confirmar ruta · '+ped.length+(ped.length===1?' pedido':' pedidos'))):''),
 '<div class="vj-sticky"><div id="vj-map"></div>'+small(prueba?'Ubicaciones de ejemplo':'Marcial · salida y regreso al depósito')+'</div>'),keep);
 plano(ped)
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
const done=(p,key)=>p.items.length>0&&p.items.every(t=>p[key]?.[t.id]);
const cobro=p=>p.pagado?'No cobrar · pago registrado':!p.instruccion?'Falta definir cobro':p.instruccion==='Cobrar'?'Cobrar '+cash(p.importe):'No cobrar · '+p.instruccion;
const consigna=p=>'<p class="vj-pay">'+esc(cobro(p))+'</p>';
const alertas=p=>p.incidencia?'<p class="vj-warn">'+esc(p.incidencia)+'</p>'+(lista.oficina?B('resolver','Resolví el problema',p.pedido):''):'';
const errorBtn=p=>'<details><summary>Hay un problema</summary>'+(ok('reparto.faltante')?'<textarea placeholder="¿Qué pasó?"></textarea>'+B('incidencia','Avisar a oficina',p.pedido):'')+(!h.prueba&&ok('reparto.armado')?B('editar','Faltantes y cambios',p.pedido,'','soft'):'')+'</details>';
const foco=(a,b,c)=>'<div class="foco"><div class="paso">'+esc(a)+'</div><h2>'+esc(b)+'</h2>'+c+'</div>';
const progreso=(n,m)=>'<progress max="'+Math.max(1,m)+'" value="'+n+'"></progress>';
function preparar(ps){
 const tasks=ps.flatMap(p=>p.tareas.map(t=>({p,t}))),pend=tasks.filter(x=>!x.t.hecho&&!x.p.incidencia),zona=sector.find(z=>pend.some(x=>x.t.zona===z));
 if(!zona)return ps.filter(p=>p.incidencia||p.etapa!=='listo').map(p=>card(title(p),alertas(p)+errorBtn(p))).join('')||small('Armado completo');
 const {p,t}=pend.find(x=>x.t.zona===zona),fotos=t.imagenes||[],esFoto=t.pesar&&fotos.length===0;
 const cam='<label class="vj-photo">'+(fotos.length?'Agregar otra pesada':'Sacar foto del peso')+'<input type="file" accept="image/*" capture="environment" data-f="pesada" data-i="'+esc(t.id)+'" data-k="'+esc(p.pedido)+'"></label>';
 const foto=h.prueba?B('simular','Simular foto de balanza',p.pedido,t.id):ok('reparto.foto')?cam:small('Falta permiso para fotografiar. Avisá a oficina.');
 const detalle='<div class="producto">'+desc(t).replace('</b> · ','</b>')+'</div>'+(p.notas?'<p>'+esc(p.notas)+'</p>':'');
 const confirmar=B('separar',zona==='Freezer'?'Reservado en freezer':zona==='Secos'?'Separé '+t.cantidad+' '+t.medida:'Listo · siguiente',p.pedido,t.id);
 return foco(zona+'  ·  '+(tasks.filter(x=>x.t.hecho).length+1)+' de '+tasks.length,p.cliente,
 progreso(tasks.filter(x=>x.t.hecho).length,tasks.length)+detalle+(esFoto?foto:
 (fotos.length?small('✓ Peso fotografiado · '+fotos.length+(fotos.length===1?' foto':' fotos')):'')+confirmar+
 (zona==='Frío'?'<details><summary>'+(fotos.length?'Otra pesada':'Agregar foto')+'</summary>'+foto+'</details>':''))+errorBtn(p))
}
function telefono(ps){
 const listos=ps.every(p=>p.etapa==='listo'&&!p.incidencia);
 if(!listos)return preparar(ps);
 const falta=ps.filter(p=>!p.remito);
 if(falta.length)return foco('Armado completo','Esperando a oficina',small('Falta el remito de '+falta.map(p=>p.cliente).join(', '))+small('La pantalla avanza sola cuando esté listo.')+(lista.oficina?B('oficina','Resolver en oficina'):''));
 const ctl=ps.find(p=>!p.vigente||!done(p,'controles'));
 const p=ctl||[...ps].reverse().find(p=>!done(p,'cargas'));
 if(!p){
 const sin=ps.filter(p=>!p.instruccion);
 return foco('Carga completa',sin.length?'Esperando a oficina':'Todo cargado',sin.length?small('Falta definir el cobro de '+sin.map(x=>x.cliente).join(', '))+(lista.oficina?B('oficina','Resolver en oficina'):''):B('salir','Iniciar reparto'));
 }
 const key=ctl?'controles':'cargas',todo=p.items.filter(t=>!p[key][t.id]);
 return foco(ctl?'Compará con el remito':'Subí a la camioneta · entrega '+p.pos+' de '+ps.length,p.cliente,
 !p.vigente?small('Cambió el pedido. Revisá el contenido.')+B('revisar','Revisar de nuevo',p.pedido):
 todo.map(t=>'<button class="producto-check" data-a2="'+(ctl?'control':'carga')+'" data-k="'+esc(p.pedido)+'" data-i="'+esc(t.id)+'"><span>'+desc(t)+'</span><strong>'+(ctl?'Coincide':'Subí')+'</strong></button>').join('')+
 (todo.length<p.items.length?'<details><summary>Ver lo marcado</summary>'+p.items.filter(t=>p[key][t.id]).map(t=>line(desc(t))).join('')+'</details>':'')+
 '<details><summary>Corregir</summary>'+B('revisar','Volver a controlar',p.pedido,'','soft')+'</details>');
}
function oficina(ps){
 const columnas=[['Preparando',false],['Listos',true]];
 const ver=p=>'<button class="cliente" data-a2="ficha" data-k="'+esc(p.pedido)+'"><strong>'+esc(p.cliente)+'</strong>'+small(p.direccion)+p.tareas.map(t=>'<div class="mini"><span>'+desc(t)+'</span><span>'+(t.imagenes.length?'Foto · '+t.imagenes.length:t.hecho?'✓':'')+'</span></div>').join('')+
 '<div class="pie">'+esc(p.incidencia?'Revisar incidencia':p.resultado||(!p.remito?(p.etapa==='listo'?'Hacer remito':'Ver preparación'):!p.instruccion?'Definir cobro':cobro(p)))+'  →</div></button>';
 const sel=ps.find(p=>p.pedido===ficha);
 if(sel){
 const p=sel;
 const fotos=p.tareas.map(t=>line(desc(t)+t.imagenes.map((im,j)=>im==='simulada'?small('✓ Foto de prueba'):B('peso','Ver foto '+(j+1),p.pedido,t.id+'|'+j,'soft')).join(''))).join('');
 const pago='<select aria-label="Cobro" id="vj-instruccion">'+['','Cobrar','Cuenta corriente','WhatsApp verificado','Ya pagó'].map(v=>'<option value="'+v+'" '+(v===p.instruccion?'selected':'')+'>'+(v||'¿Tiene que cobrar?')+'</option>').join('')+'</select><input id="vj-monto" '+(p.instruccion==='Cobrar'?'':'hidden')+' value="'+esc(p.importe||'')+'" inputmode="decimal" placeholder="Importe en pesos">';
 const r=p.etapa==='listo'&&!p.incidencia&&!p.remito;
 return '<div class="simple">'+B('ficha','← Clientes','','','soft')+card(title(p),alertas(p)+fotos+(!h.prueba?B('detalleRemito','Ver detalle del pedido y pesos',p.pedido,'','soft'):'')+(lista.oficina&&!p.resultado?(p.remito?small('✓ Remito hecho'):!r?small('En preparación'):'')+pago+B('guardarDoc',r?'Marcar remito hecho y guardar':'Guardar cobro',p.pedido):consigna(p)))+'</div>';
 }
 const html=columnas.map(([name,ready])=>{let arr=ps.filter(p=>(p.etapa==='listo')===ready);return '<div class="panel-ped '+(ready?'hechos':'')+'"><h3>'+name+' · '+arr.length+'</h3>'+arr.map(ver).join('')+(!arr.length?small('Sin pedidos'):'')+'</div>'}).join('');
 return '<div class="par">'+html+'</div>';
}
function pintar(keep=false){
 const ps=h.paradas,reg=['Regreso','Rendido'].includes(h.estado),en=h.estado==='En la calle',office=lista.oficina;
 if(!vista)vista=trabajo()||!office&&ok('reparto.armado')?'trabajo':'oficina';
 const movil=vista==='trabajo';
 const siguiente=ps.find(p=>!p.resultado);
 let html=h.prueba?'<div class="prueba">PRUEBA · Sin movimiento de mercadería</div>':'';
 if(!reg){
 if(movil)html+=en&&siguiente?calle(siguiente):telefono(ps);
 else if(en)html+=card('En la calle · '+ps.filter(p=>p.resultado).length+' de '+ps.length,ps.map(p=>line(order(p)+esc(p.cliente)+small(p.resultado|| (p.llegada?'En el domicilio':p===siguiente?'Próxima entrega':'Pendiente'))+(!p.resultado&&office?B('ficha',cobro(p),p.pedido,'','soft'):''))).join(''))+(ficha?oficina(ps):'');
 else html+=oficina(ps);
 if(!movil&&!ficha&&office&&ok('reparto.armado'))html+=B('operar',en?'Continuar entregas':ps.every(p=>p.etapa==='listo'&&p.remito)?'Control y carga':'Preparar pedidos','','','link');
 }
 if(reg||(en&&!movil)){
 let efectivo=ps.reduce((a,p)=>a+(p.pago==='Efectivo'?Number(p.importe):0),0);
 const detalle=ps.filter(p=>p.resultado).map(p=>card(order(p)+title(p),'<b>'+esc(p.resultado)+' · '+esc(p.pago)+(p.confirmado?' ✓':'')+'</b>'+small(p.novedad||'')+p.items.map(t=>{let b=p.bajas[t.id];return line(desc(t)+small('Recibió '+(b?.n||0)+' · diferencia '+Number((t.cantidad-(b?.n||0)).toFixed(3))+' '+(b?.motivo||'')))}).join('')+['foto','comprobante'].map(f=>p[f]&&ok('reparto.ver_foto')?B('imagen','Ver '+f,p.pedido,f,'soft'):'').join('')+(!p.confirmado&&p.pago?.includes('por verificar')&&office?B('verificar','Verifiqué acreditación',p.pedido):'')+(h.estado==='Regreso'&&office&&!p.vuelta_ok&&(p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim())?B('recibir','Revisé diferencias y devoluciones',p.pedido):''))).join('');
 if(en&&detalle)html+='<details><summary>Paradas resueltas</summary>'+detalle+'</details>';
 if(reg)html+=cols(card('Regreso a depósito',small(ps.filter(p=>p.resultado==='Entregado').length+' entregas completas · '+ps.filter(p=>p.resultado!=='Entregado').length+' con diferencias')+detalle),'<div class="vj-sticky">'+card('Efectivo · '+cash(efectivo),small('Revisá transferencias y diferencias antes del cierre. El registro es interno y no cambia Dubix.')+(h.estado==='Regreso'&&office?field('efectivo','Efectivo contado en pesos')+B('rendir','Recibir y cerrar salida'):small(h.estado==='Rendido'?'Salida rendida':'Pendiente de oficina')))+'</div>')
 }
 if(!ficha&&(lista.plan||office)){
 let extras=(lista.plan&&h.estado==='Preparando'&&!ps.some(p=>Object.keys(p.cargas).length)?B('reorden','Ordenar con el mapa','','','soft')+(!h.prueba?B('cancelar','Liberar pedidos de esta ruta','','','soft'):''):'')+(h.prueba&&lista.plan?B('reiniciar','Reiniciar prueba','','','soft'):'');
 if(movil&&!reg&&office)extras=B('oficina','Ver oficina','','','soft')+extras;
 if(extras)html+='<details class="otros"><summary>Opciones de ruta</summary>'+extras+'</details>';
 }
 const actual=[h.id,vista,ficha,h.estado,siguiente?.pedido].join('|');
 put(reg?'Rendición':h.nombre,html,keep&&última===actual);última=actual;
}
function calle(p){
 const k=p.pedido,fin=done(p,'bajas'),dif=p.items.some(t=>p.bajas[t.id]&&Number(p.bajas[t.id].n)!==Number(t.cantidad)),cobrar=p.instruccion==='Cobrar'&&!p.pagado&&!dif;
 const foto=(f,t)=>ok('reparto.foto')?'<label class="vj-photo opcional">'+esc(p[f]?'✓ '+t+' · repetir':t)+'<input type="file" accept="image/*" capture="environment" data-f="'+f+'" data-k="'+esc(k)+'"></label>':'';
 const llegada='Parada '+p.pos+' de '+h.paradas.length;
 if(!p.llegada)return foco(llegada,p.cliente,'<p>'+esc(p.direccion)+'</p>'+(!h.prueba&&p.direccion?'<a rel="noopener" target="_blank" href="https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(p.direccion)+'">Cómo llegar</a>':'')+(ok('reparto.llegar')?B('llegue','Llegué',k):'')+small(h.paradas[p.pos]?'Después · '+h.paradas[p.pos].cliente:'Última parada'));
 const correccion=t=>'<details><summary>'+esc(t.producto)+'</summary><input placeholder="Cantidad que recibió" inputmode="decimal"><input placeholder="Motivo del rechazo o diferencia">'+B('parcial','Guardar cantidad',k,t.id,'soft')+'</details>';
 const faltan=p.items.filter(t=>!p.bajas[t.id]);
 const problemas='<details><summary>Devolución o problema</summary>'+p.items.map(correccion).join('')+'<textarea id="vj-nota" placeholder="Novedad, devolución anterior o motivo"></textarea>'+(!Object.values(p.bajas).some(b=>b.n>0)?B('ausente','No se entregó el pedido',k,'','soft'):'')+'</details>';
 const lista=faltan.map(t=>'<button class="producto-check" data-a2="baja" data-k="'+esc(k)+'" data-i="'+esc(t.id)+'"><span>'+desc(t)+'</span><strong>Bajé</strong></button>').join('');
 return foco(llegada+' · '+(fin?'Terminar entrega':'Bajar del vehículo'),p.cliente,(dif?'<p class="vj-warn">Entrega parcial · no cobrar el total. Avisar a oficina.</p>':consigna(p))+lista+(fin?small('✓ Productos revisados')+foto('foto','Foto de la entrega · opcional')+
 (cobrar?'<select id="vj-pago" aria-label="Cobro"><option value="">¿Cómo pagó?</option><option>Efectivo</option><option>WhatsApp por verificar</option><option>Foto por verificar</option><option>Pendiente</option></select><div id="vj-captura" '+(p.comprobante?'':'hidden')+'>'+foto('comprobante','Fotografiar comprobante')+'</div>':'')+B('entrega','Registrar y seguir',k):'')+problemas)
}
async function detalle(v,keep=false){const nota=ref('nota')?.value, pago=ref('pago')?.value;h=await rpc({a:'detalle',v});modo='viaje';pintar(keep);if(keep&&ref('nota')&&nota)ref('nota').value=nota;if(keep&&ref('pago')&&pago){ref('pago').value=pago;ref('captura').hidden=pago!=='Foto por verificar'}}
async function enviar(x){
 const v=h?.id;const r=await rpc({...x,v,version:h?.version,op:crypto.randomUUID()});
 if(['cancelar','reiniciar'].includes(x.a))return listado();
 if(x.a==='ordenar')vista='oficina';if(x.a==='crear')vista='';await detalle(r.v,!['crear','ordenar','salir','entrega','ausente','crear','llegue','rendir'].includes(x.a));actualizarEstados();window.RepartoVivo?.refrescar()
}
async function accion(b){
 const {a2:a,k,i}=b.dataset, p=h?.paradas.find(t=>t.pedido===k);let x={a,k,i};
 if(a==='lista')return listado();
 if(a==='actualizar'){if(modo==='crear'){if(editando)return detalle(h.id);lista=await rpc({a:'lista',fecha});ids=ids.filter(id=>base().some(p=>p.pedido===id));crear(true);return}return h?detalle(h.id,true):listado()}
 if(a==='oficina'||a==='operar'){vista=a==='operar'?'trabajo':'oficina';ficha='';pintar();return}
 if(a==='ficha'){ficha=k;pintar();return}
 if(a==='guardarDoc'){
 const modo=ref('instruccion').value;
 if(!modo)throw Error('Elegí si corresponde cobrar.');
 const importe=modo==='Cobrar'?num('monto'):null;
 if(modo==='Cobrar'&&!(importe>0))throw Error('Indicá el importe a cobrar.');
 if(!p.remito&&p.etapa==='listo'&&!p.incidencia)await enviar({a:'documentar',k});
 await enviar({a:'consigna',k,modo,importe});ficha='';pintar();return
 }
 if(a==='ver'){vista='';ficha='';return detalle(k)}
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
 if(a==='crear'){if(editando)return enviar({a:'ordenar',ids});nombre=autoNombre();return enviar({a,fecha,nombre,prueba,ids})}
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
 if(a==='revisar'){if(Object.keys(p.cargas).length&&!confirm('¿Retiraste los bultos ya cargados de este pedido para volver a controlarlo?'))return;x.descargado='si'}
 if(a==='cancelar'&&!confirm('¿Liberar estos pedidos para volver a armar la ruta?'))return;
 if(a==='reiniciar'&&!b.dataset.seguro){b.dataset.seguro='1';b.textContent='Confirmar reinicio de la prueba';return}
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
 d.innerHTML='<div class="vj-head">'+B('lista','← Reparto','','','soft')+'<strong id="vj-titulo">Reparto</strong>'+B('actualizar','↻ Actualizar','','','soft')+'</div><div id="vj-aviso" role="status" hidden></div><div id="vj-main"></div>';
 d.onclick=e=>{let b=e.target.closest('[data-a2]');if(b)run(()=>accion(b))};
 d.onchange=e=>{let el=e.target;
 if(el.id==='vj-instruccion')ref('monto').hidden=el.value!=='Cobrar';
 if(el.id==='vj-pago'){ref('captura').hidden=el.value!=='Foto por verificar';if(el.value==='Pendiente'){ref('nota').closest('details').open=true;ref('nota').focus()}}
 if(el.dataset.f)run(()=>subir(el));if(el.id==='vj-fecha'&&el.value)run(async()=>{fecha=el.value;ids=[];lista=await rpc({a:'lista',fecha});crear()})};
 panel.prepend(d);run(()=>listado(true))
}
function pedido(k){run(async()=>{
 for(const w of lista.viajes.filter(w=>active(w)&&!w.prueba)){
 const r=await rpc({a:'detalle',v:w.id});
 if(r.paradas.some(p=>p.pedido===k)){h=r;modo='viaje';vista=trabajo()?'trabajo':'oficina';ficha=vista==='oficina'&&h.estado==='Preparando'?k:'';pintar();return}
 }
 await listado()
})}
function abrir(){if(activeTab!=='reparto')goTab('reparto');else RepartoVivo.volver()}
setInterval(async()=>{
 if(!d||document.hidden||busy||!state.pin||activeTab!=='reparto'||modo==='crear'||d.hidden||user!==state.who||document.querySelector('dialog[open],#ap-raiz:not([hidden]),#rc-raiz:not([hidden])'))return;
 if(d.querySelector('input:focus,select:focus,textarea:focus,details[open],img')||[...d.querySelectorAll('input,textarea,select')].some(el=>el.value))return;
 if(consultando)return;
 consultando=true;
 const prev=h;
 try{
 if(prev){const now=await rpc({a:'detalle',v:prev.id});if(!busy&&prev===h&&modo==='viaje'&&now&&JSON.stringify(now)!==JSON.stringify(h)&&!d.querySelector('input:focus,select:focus,textarea:focus,details[open]')){h=now;pintar(true)}}
 else if(modo==='lista')await listado(false,true)
 }catch{if(!busy&&h===prev)status('Sin actualizar. Revisá la conexión.')}finally{consultando=false}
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
window.ViajesMarcial={montar,abrir,pedido,cerrar:close,estado:k=>cuenta===state.who?estados[k]:null,actualizarEstados};
document.addEventListener('visibilitychange',()=>{if(d&&state.who!==user)close()});
setInterval(()=>{if(d&&(!state.pin||state.who!==user))close()},1200)
})();