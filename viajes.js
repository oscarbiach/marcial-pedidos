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
const unidad=(u,n)=>{
 const formas={unidad:'unidades',caja:'cajas',paquete:'paquetes',pomo:'pomos',barra:'barras',pieza:'piezas',lata:'latas',tira:'tiras',bolsa:'bolsas',pote:'potes',botella:'botellas'};
 const base=Object.keys(formas).find(k=>k===u||formas[k]===u);
 return base?(Number(n)===1?base:formas[base]):u
};
const medida=(n,u)=>n+' '+unidad(u,n);
const desc=t=>'<b>'+esc(medida(t.cantidad,t.medida))+'</b> · '+esc(t.producto)+' '+esc(t.detalle||'')+(t.sustituto_de?small('En lugar de '+t.sustituto_de):'')+(t.peso&&t.medida!=='kg'?small(t.peso+' kg'):'');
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
function close(){epoch++;if(d)cerrarPanel();mapa?.remove();mapa=null;d?.remove();d=null;h=lista=null;ids=[];nombre='';fecha='';busy=false;vista='';editando=false}
function status(s){if(d){const msg=ref('dialog-error');if(msg){msg.textContent=s;msg.hidden=!s;return}ref('aviso').textContent=s;ref('aviso').hidden=!s}}
const tablet=()=>!!(window.matchMedia('(pointer:coarse)').matches||window.innerWidth<=900||navigator.maxTouchPoints>1);
const trabajo=()=>ok('reparto.armado')&&(driver()||tablet());
const accionRuta=w=>w.estado==='En la calle'?(trabajo()?'Continuar entregas':'Seguir entregas'):w.estado==='Regreso'?(w.finalizado_en?(lista.oficina?'Rendir':'Finalizado'):'Confirmar regreso'):trabajo()?'Continuar':'Ver pedidos';
let ficha='',última='',consultando=false;
function put(t,body,keep=false){
 if(!d)return;cerrarPanel();mapa?.remove();mapa=null;
 d.dataset.modo=modo;d.classList.toggle('operar',modo==='viaje'&&vista==='trabajo');
 d.classList.toggle('en-calle',modo==='viaje'&&vista==='trabajo'&&['En la calle','Regreso'].includes(h?.estado));
 ref('titulo').textContent=t;
 ref('herr').innerHTML=(modo==='viaje'&&allowed('reparto.ver_foto')&&h.paradas.some(p=>p.tareas.some(t=>fotosDe(t).length))?act('galeria','Fotos','camera','','','pale'):'')+(modo==='viaje'&&verMapa()?act('miRuta','Mi ruta','map','','','blue'):'')+(modo==='viaje'&&vista==='trabajo'?'':act('actualizar','Actualizar','reload','','','plain'));ref('main').innerHTML=body;status('');ajustarPantalla();
 if(!keep&&!d.classList.contains('en-calle')&&activeTab==='reparto'&&d.getBoundingClientRect().top<42)d.scrollIntoView({block:'start'});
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
 let rutas=lista.viajes.filter(active),reales=rutas.filter(w=>!w.prueba),sinPrueba=reales.filter(w=>w.estado!=='Regreso'||!w.finalizado_en);
 if(auto&&trabajo()&&sinPrueba.length===1){vista='trabajo';return detalle(sinPrueba[0].id)}
 const route=w=>'<button class="salida" data-a2="ver" data-k="'+esc(w.id)+'"><span><b>'+label(w)+'</b> · '+esc(w.finalizado_en?'Para rendir':w.estado)+(w.avisos?' · '+w.avisos+' novedades':'')+'</span><span>'+w.terminadas+'/'+w.total+' · '+accionRuta(w)+' →</span></button>';
 const historial=lista.viajes.filter(w=>w.estado==='Rendido');
 const acciones=(lista.plan?B('real','Armar ruta'):'')+(lista.plan?B('test','Probar con pedidos ficticios','','','soft'):'');
 const otros=(historial.length?historial.map(w=>B('ver',label(w)+' · Rendido',w.id,'','soft')).join(''):'')+(ok('reparto.hojas')?B('anteriores','Hojas de reparto','','','soft'):'');
 put('', '<div class="barra"><h2>Preparación en vivo</h2><div>'+acciones+(otros?'<details class="archivo"><summary>Historial</summary>'+otros+'</details>':'')+'</div></div>'+
 rutas.map(route).join('')+(driver()&&!rutas.length?small('Cuando oficina defina la ruta, aparece acá. Podés preparar los pedidos de abajo.'):''));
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
const verMapa=()=>lista.plan||allowed('reparto.ruta')&&(allowed('reparto.mi_ruta')||allowed('reparto.cargar'));
const puedeVolver=()=>allowed('reparto.ruta')&&allowed('reparto.volver');
const vuelta=()=>({cliente:'Marcial',direccion:'Depósito',geo:[RepartoMapa.origen.latitud,RepartoMapa.origen.longitud]});
const ir=(p,label='Cómo llegar')=>{
 const dest=coord(p)?p.geo.join(','):p.direccion;
 return !dest?small('Sin ubicación. Consultá a oficina.'):'<a class="accion blue" target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&travelmode=driving&destination='+encodeURIComponent(dest)+'">'+ico('nav')+esc(label)+'</a>'
};
let visor=null;
function cerrarPanel(){
 visor?.remove();visor=null;const panel=ref('panel');if(panel){if(panel.open)panel.close();panel.remove()}
}
function panel(t,body){
 cerrarPanel();
 const dlg=document.createElement('dialog');dlg.id='vj-panel';dlg.setAttribute('aria-labelledby','vj-panel-t');
 dlg.innerHTML='<div class="cap"><h2 id="vj-panel-t">'+esc(t)+'</h2>'+act('cerrar','Cerrar','close','','','plain')+'</div><div id="vj-dialog-error" role="alert" hidden></div><div class="panel-body">'+body+'</div>';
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
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(m);
 const marker=(p,kind)=>{
 const sp=document.createElement('span');sp.textContent=p.cliente+' · '+p.direccion;
 L.marker(p.geo,{icon:L.divIcon({className:'marca-vj '+kind,html:p.pos?String(Number(p.pos)):'M',iconSize:[30,30]}),title:p.cliente,zIndexOffset:kind==='actual'?600:0}).addTo(m).bindTooltip(sp)
 };
 marker(dep,actual?'base':'actual');
 pts.forEach(p=>marker(p,p.resultado?'pasada':p===actual?'actual':'pend'));
 const puntos=[dep,...pts,dep],fit=coords=>m.fitBounds(coords,{padding:[28,28],maxZoom:16});
 const parcial=actual&&coord(actual)&&!grande;
 fit(parcial?[actual.geo]:puntos.map(p=>p.geo));
 if(!grande||pts.length!==ps.length||!pts.length)return;
 const result=await RepartoMapa.transito('ruta',puntos.map(p=>({latitud:p.geo[0],longitud:p.geo[1]})));
 if(vigente()&&result?.linea?.length){L.polyline(result.linea,{color:'#1d58cf',weight:5,opacity:.8}).addTo(m);fit(result.linea)}
 }catch{if(box.isConnected&&!box.querySelector('.leaflet-pane'))box.textContent='Mapa sin conexión. Las direcciones siguen disponibles.'}
}
function miRuta(){
 if(!verMapa())return;
 const ps=h.paradas,sig=ps.find(p=>!p.resultado),en=h.estado==='En la calle';
 const r=ps.map(p=>'<li class="'+(p===sig?'vigente':p.resultado?'hecha':'')+'">'+order(p)+'<div><b>'+esc(p.cliente)+'</b>'+small(p.direccion||'Sin dirección')+small((p.resultado|| (p===sig?en?'Parada actual':'Primera entrega':'Pendiente'))+(!coord(p)?' · Sin pin':''))+'</div></li>').join('');
 panel('Mi ruta · '+ps.filter(p=>p.resultado).length+' de '+ps.length,
 '<div id="vj-grande" class="visor"></div>'+(!ps.every(coord)?small('El mapa muestra solo paradas con ubicación confirmada.'):'')+
 (en&&sig?ir(sig,'Ir a la parada '+sig.pos):h.estado==='Regreso'&&!h.finalizado_en?ir(vuelta(),'Volver al depósito'):'')+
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
 ...(t.imagenes||[]).map(path=>({path,cliente:p.cliente,prod:t.producto})),
 ...(t.subfotos||[]).map(path=>({path,cliente:p.cliente,prod:t.sustituto+' · Sustituto'}))
 ]));
 const dlg=panel('Fotos del armado',registros.map(({path,cliente,prod},j)=>'<figure><figcaption><b>'+esc(cliente)+'</b><br>'+esc(prod)+'</figcaption><div id="vj-img'+j+'">'+small(path==='simulada'?'Foto simulada · Sin imagen real':'Cargando foto…')+'</div></figure>').join('')||small('Todavía no hay fotos.'));
 const archivos=[...new Set(registros.map(f=>f.path).filter(f=>f&&f!=='simulada'))];
 if(!archivos.length)return;
 const {data,error}=await sb.storage.from(h.prueba?'marcial-viajes':'preparacion').createSignedUrls(archivos,600);
 if(!dlg.isConnected)return;
 const urls=new Map((data||[]).filter(x=>x.signedUrl).map(x=>[x.path,x.signedUrl]));
 registros.forEach(({path,prod},j)=>{
 if(path==='simulada')return;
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
function preparar(ps){
 const tasks=ps.flatMap(p=>p.tareas.map(t=>({p,t}))),pend=tasks.filter(x=>!x.t.hecho&&x.p.etapa!=='listo'&&!x.p.incidencia),zona=sector.find(z=>pend.some(x=>x.t.zona===z));
 if(!zona)return guia('time','Preparación','Revisá los pendientes',ps.filter(p=>p.incidencia||p.etapa!=='listo').map(p=>nombreNegocio(p)+(p.incidencia?small('Informado a oficina · '+p.incidencia):aviso(p))).join('')+act('actualizar','Actualizar','reload','','','pale'));
 const {p,t}=pend.find(x=>x.t.zona===zona),frio=zona==='Frío',freezer=zona==='Freezer',total=tasks.length,n=tasks.filter(x=>x.t.hecho||x.p.etapa==='listo').length;
 const orig=remitido(t)>0,sub=!!t.sustituto,faltanOrig=orig&&!t.imagenes.length,faltanSub=sub&&!t.subfotos?.length,faltan=faltanOrig||faltanSub,sin=!orig&&!sub;
 const cam=(esSub,extra=false)=>{
 const tag=esSub?'sustifoto':'pesada',texto=esSub?'Foto del sustituto':t.pesar?'Foto del peso':'Foto del producto';
 return fotoBtn(p,tag,extra?(esSub?'Otra del sustituto':'Otra foto'):texto,t.id,extra?'pale':'blue')+
 (h.prueba&&!extra?act(esSub?'simularSub':'simular','Simular foto','camera',p.pedido,t.id,'pale'):'')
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
 (p.items.length&&ok('reparto.faltante')?act('problema','Otro problema','problem',p.pedido,'','plain switch'):''),
 (n+1)+' de '+total,frio?'frio':freezer?'freezer':'secos')
}
function telefono(ps){
 if(!ps.every(p=>p.etapa==='listo'&&!p.incidencia))return preparar(ps);
 const espera=(titulo,faltan)=>guia('time','Armado completo',titulo,small(faltan.map(p=>p.cliente).join(', '))+ '<p>Avanza solo cuando oficina termine.</p>'+act('actualizar','Actualizar','reload','','','pale'),'','espera');
 const faltan=ps.filter(p=>!p.remito);
 if(faltan.length)return espera('Esperá los remitos',faltan);
 const ctl=ps.find(p=>!p.vigente||!done(p,'controles')),orden=[...ps].reverse(),p=ctl||orden.find(p=>!done(p,'cargas'));
 if(!p){
 const sin=ps.filter(p=>!p.instruccion);
 if(sin.length)return espera('Oficina está definiendo el cobro',sin);
 return guia('truck','Carga completa','Iniciá el reparto','<p>Primera parada</p><h3>'+esc(ps[0].cliente)+'</h3>'+small(ps[0].direccion)+act('salir','Iniciar reparto','truck'),ps.length+(ps.length===1?' parada':' paradas'))
 }
 const key=ctl?'controles':'cargas',todo=p.items.filter(t=>!p[key][t.id]),t=todo[0];
 const alert=!p.vigente||!t;
 if(!ctl&&!alert)return guia('truck','Carga · Parada '+p.pos,'Subí a la camioneta',nombreNegocio(p)+(ps.length>1?small(p.pos===ps.length?'Se entrega último · Cargalo primero':'Entrega '+p.pos+' de '+ps.length):'')+listaProductos(p,true)+act('corregir','Revisar pedido','clipboard',p.pedido,'','pale'),(p.items.length-todo.length)+' de '+p.items.length,'carga');
 return guia(ctl?'clipboard':'truck',ctl?'Control de remito':'Carga · Parada '+p.pos,alert?'Revisá el pedido':ctl?'Compará con el remito':'Subí a la camioneta',
 alert?small(p.cliente+' · Cambió el pedido. Volvé a controlarlo.')+act('revisar','Volver a controlar','reload',p.pedido):
 mercaderia(p,t)+
 act('control','Coincide · Siguiente','check',p.pedido,t.id)+
 act('corregir','Revisar pedido','clipboard',p.pedido,'','pale'),(p.items.length-todo.length+1)+' de '+p.items.length,ctl?'control':'carga')
}


function listaProductos(p,carga=false){
 const a=carga?'carga':'baja',hecho=carga?p.cargas:p.bajas;
 const btn=t=>{
 const ok=!!hecho[t.id],cant=carga||!ok?t.cantidad:hecho[t.id].n,distinto=Number(cant)!==Number(t.cantidad);
 const detalle=[t.detalle,t.peso&&t.medida!=='kg'?t.peso+' kg':'',t.sustituto_de?'En lugar de '+t.sustituto_de:''].filter(Boolean).join(' · ');
 return '<button type="button" class="bulto '+(ok?'hecho':'')+(distinto?' parcial':'')+'" data-a2="'+(ok?'verLinea':a)+'" data-k="'+esc(p.pedido)+'" data-i="'+esc(t.id)+'">'+
 '<span><b>'+esc(cant)+(distinto?' de '+esc(t.cantidad):'')+' '+esc(unidad(t.medida,t.cantidad))+'</b> '+esc(t.producto)+(detalle?' <em>'+esc(detalle)+'</em>':'')+'</span>'+
 '<span class="marca">'+(ok?ico('check',20):'')+(ok?distinto?'Parcial':carga?'Subido':'Bajado':carga?'Subí':'Bajé')+'</span></button>'
 };
 return '<div class="bultos" id="vj-bultos">'+p.items.map(btn).join('')+'</div><div class="paginar" id="vj-paginar" hidden>'+act('pagina','Anterior','back','','-1','pale')+'<span id="vj-num"></span>'+act('pagina','Siguiente','arrow','','1','pale')+'</div>'
}
function ajustarPantalla(cambio=0){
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
 const pendiente=Math.max(0,grupos.findIndex(g=>g.some(b=>!b.classList.contains('hecho'))));
 const idx=cambio?Math.max(0,Math.min(grupos.length-1,Number(pag.dataset.pag||0)+cambio)):pendiente;
 pag.dataset.pag=idx;
 for(const b of botones)b.hidden=!grupos[idx].includes(b);
 ref('num').textContent=(idx+1)+' / '+grupos.length;
 pag.firstElementChild.disabled=idx===0;pag.lastElementChild.disabled=idx===grupos.length-1
}
window.addEventListener('resize',()=>requestAnimationFrame(()=>ajustarPantalla()));
function calle(p){
 const k=p.pedido,fin=done(p,'bajas'),dif=p.items.some(t=>p.bajas[t.id]&&Number(p.bajas[t.id].n)!==Number(t.cantidad)),cobrar=p.instruccion==='Cobrar'&&!p.pagado&&!dif;
 const llegada='Parada '+p.pos+' de '+h.paradas.length,cual=nombreNegocio(p);
 if(!p.llegada)return guia('nav',llegada,'Próxima entrega',cual+'<p class="domicilio">'+esc(p.direccion)+'</p>'+
 (verMapa()&&coord(p)?'<div id="vj-chico" class="visor"></div>':'')+ir(p)+
 (ok('reparto.llegar')?act('llegue','Llegué','pin',k):'')+small(h.paradas[p.pos]?'Después · '+h.paradas[p.pos].cliente:'Última parada'),'En la calle','camino');
 const problema=act('devolucion','Devolución o diferencia','problem',k,'','amber');
 const estado=dif?'<p class="vj-warn">Diferencia · No cobres el total</p>':consigna(p);
 const nota='<textarea id="vj-nota" aria-label="Nota de entrega" hidden></textarea>';
 if(!fin)return guia('box',llegada,'Marcá lo que bajás',cual+estado+listaProductos(p)+problema+nota,
 p.items.filter(t=>p.bajas[t.id]).length+' de '+p.items.length,'entregar descargar');
 const medios=[['Efectivo','Efectivo','money'],['Foto por verificar','Comprobante','camera'],['Pendiente','No pagó','problem']];
 const pago=cobrar?'<div class="pagos"><input type="hidden" id="vj-pago" value=""><div>'+medios.map(([v,l,i])=>act('pago',l,i,k,v,'pale')).join('')+'</div></div><div id="vj-captura" hidden>'+fotoBtn(p,'comprobante',p.comprobante?'Comprobante guardado · Repetir':'Fotografiar comprobante')+'</div>':'';
 const foto=Object.values(p.bajas).some(b=>b.n>0)?fotoBtn(p,'foto',p.foto?'Foto guardada · Repetir':'Foto de entrega · Opcional','','pale'):'';
 return guia('clipboard',llegada,cobrar?'Registrá el cobro':'Confirmá la entrega',cual+estado+pago+nota+foto+
 act('entrega',p.pos===h.paradas.length?'Cerrar última parada':'Cerrar parada y seguir','check',k)+problema,'','entregar cobros')
}
function pagoElegido(value){
 if(!ref('pago'))return;
 ref('pago').value=value;
 d.querySelectorAll('[data-a2="pago"]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.i===value)));
 ref('captura').hidden=value!=='Foto por verificar';
 ajustarPantalla()
}
function problemaEntrega(p){
 const puedeAusente=!Object.values(p.bajas).some(b=>b.n>0);
 const filas=p.items.map(t=>act('cantidad',medida(t.cantidad,t.medida)+' · '+t.producto,'box',p.pedido,t.id,'pale')).join('');
 const prev=ref('nota')?.value||'';
 panel('Devolución o problema','<p>Elegí un producto para indicar cuánto recibió.</p>'+filas+'<label>Nota opcional<textarea id="vj-inc" placeholder="Ej. devuelve una caja anterior">'+esc(prev)+'</textarea></label>'+act('nota','Guardar nota','check',p.pedido)+(puedeAusente?act('ausente','No se entregó el pedido','problem',p.pedido,'','amber'):''))
}
function resumenVuelta(ps){
 const completadas=ps.filter(p=>p.resultado==='Entregado').length,dif=ps.length-completadas;
 const efectivo=ps.reduce((a,p)=>a+(p.pago==='Efectivo'?Number(p.importe):0),0);
 const acciones=h.finalizado_en||h.estado==='Rendido'?act('lista','Volver a Reparto','check'):
 (verMapa()?ir(vuelta(),'Volver al depósito'):'')+(puedeVolver()?'<p class="indicacion">Al llegar a Marcial, tocá</p>'+act('finalizar','Finalizar reparto','flag'):small('El repartidor confirma el regreso al llegar a Marcial.'));
 return guia('flag',h.estado==='Rendido'?'Rendición cerrada':h.finalizado_en?'Pendiente de rendición':'Última parada resuelta',h.finalizado_en||h.estado==='Rendido'?'Reparto finalizado':'Volvé al depósito',
 '<p>'+completadas+' de '+ps.length+' entregas completas'+(dif?' · '+dif+' con diferencias':'')+'</p>'+
 '<div class="recaudado">'+(h.estado==='Rendido'?'Efectivo rendido':'Efectivo para oficina')+'<b>'+cash(efectivo)+'</b></div>'+
 (ps.some(p=>p.resultado!=='Entregado'||p.novedad||p.pago==='Pendiente')?act('pendientes','Ver novedades','clipboard','','','pale'):'')+acciones,'','regreso')
}
function rendicion(ps,detalle,efectivo){
 const fin=h.estado==='Rendido',faltan=ps.filter(p=>p.pago?.includes('por verificar')&&!p.confirmado||!p.vuelta_ok&&(p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim()));
 const mensaje=fin?'Rendición finalizada':h.finalizado_en?'El repartidor ya volvió':'Regreso sin confirmar';
 const caja='<div class="caja"><h2>'+mensaje+'</h2><div class="recaudado">Efectivo esperado<b>'+cash(efectivo)+'</b></div>'+
 (fin?act('lista','Volver a Reparto','check'):
 (!h.finalizado_en&&puedeVolver()?small('Confirmá solo si ya volvió al depósito.')+act('finalizar','Finalizar reparto','flag'):'')+
 (faltan.length?'<p class="vj-warn">Revisá '+esc(faltan.map(p=>p.cliente).join(', '))+' antes de cerrar.</p>':'')+
 (h.finalizado_en||!puedeVolver()?'<label>Efectivo contado<input inputmode="decimal" id="vj-efectivo" placeholder="Importe en pesos"></label>'+act('rendir','Finalizar rendición','check'):''))
 +'</div>';
 return cols('<div class="vj-sticky">'+caja+'</div>',card('Entregas · '+ps.length,detalle))
}
function oficina(ps){
 const columnas=[['Preparando',false],['Listos',true]];
 const ver=p=>'<button class="cliente" data-a2="ficha" data-k="'+esc(p.pedido)+'"><strong>'+esc(p.cliente)+'</strong>'+small(p.direccion)+p.tareas.map(t=>'<div class="mini"><span>'+paraRemito(t)+'</span><span>'+(fotosDe(t).length?'Fotos · '+fotosDe(t).length:t.hecho?'✓':'')+'</span></div>').join('')+
 '<div class="pie">'+esc(p.incidencia?'Revisar incidencia':p.resultado||(!p.remito?(p.etapa==='listo'?'Hacer remito':'Ver preparación'):!p.instruccion?'Definir cobro':cobro(p)))+'  →</div></button>';
 const sel=ps.find(p=>p.pedido===ficha);
 if(sel){
 const p=sel;
 const fotos=p.tareas.map(t=>line(paraRemito(t)+revisarFotos(p,t))).join('');
 const pago='<select aria-label="Cobro" id="vj-instruccion">'+['','Cobrar','Cuenta corriente','WhatsApp verificado','Ya pagó'].map(v=>'<option value="'+v+'" '+(v===p.instruccion?'selected':'')+'>'+(v==='WhatsApp verificado'?'Transferencia verificada':v||'¿Tiene que cobrar?')+'</option>').join('')+'</select><input id="vj-monto" '+(p.instruccion==='Cobrar'?'':'hidden')+' value="'+esc(p.importe||'')+'" inputmode="decimal" placeholder="Importe en pesos">';
 const r=p.etapa==='listo'&&!p.incidencia&&!p.remito;
 return '<div class="simple">'+B('ficha','← Clientes','','','soft')+card(title(p),alertas(p)+fotos+(!h.prueba?B('detalleRemito','Ver detalle del pedido y pesos',p.pedido,'','soft'):'')+(lista.oficina&&!p.resultado?(p.remito?small('✓ Remito hecho'):!r?small('En preparación'):'')+pago+B('guardarDoc',r?'Marcar remito hecho y guardar':'Guardar cobro',p.pedido):consigna(p)))+'</div>';
 }
 const html=columnas.map(([name,ready])=>{let arr=ps.filter(p=>(p.etapa==='listo')===ready);return '<div class="panel-ped '+(ready?'hechos':'')+'"><h3>'+name+' · '+arr.length+'</h3>'+arr.map(ver).join('')+(!arr.length?small('Sin pedidos'):'')+'</div>'}).join('');
 return '<div class="par">'+html+'</div>';
}
function pintar(keep=false){
 const ps=h.paradas,reg=['Regreso','Rendido'].includes(h.estado),en=h.estado==='En la calle',office=lista.oficina;
 if(!vista)vista=trabajo()||!office?'trabajo':'oficina';
 const movil=vista==='trabajo';
 const siguiente=ps.find(p=>!p.resultado);
 let html=h.prueba?'<div class="prueba">PRUEBA · Sin movimiento de mercadería</div>':'';
 if(!reg){
 if(movil)html+=en&&siguiente?calle(siguiente):telefono(ps);
 else if(en)html+=card('En la calle · '+ps.filter(p=>p.resultado).length+' de '+ps.length,ps.map(p=>line(order(p)+esc(p.cliente)+small(p.resultado|| (p.llegada?'En el domicilio':p===siguiente?'Próxima entrega':'Pendiente'))+(!p.resultado&&office?B('ficha',cobro(p),p.pedido,'','soft'):''))).join(''))+(ficha?oficina(ps):'');
 else html+=oficina(ps);
 if(!movil&&!ficha&&office&&ok('reparto.armado'))html=act('operar',en?'Continuar entregas':ps.every(p=>p.etapa==='listo'&&p.remito)?'Control y carga':ps.every(p=>p.etapa==='listo')?'Vista del repartidor':'Preparar pedidos',en?'truck':'box','','','blue switch')+html;
 }
 if(movil&&reg)html+=resumenVuelta(ps);
 if(!movil&&(reg||en)){
 let efectivo=ps.reduce((a,p)=>a+(p.pago==='Efectivo'?Number(p.importe):0),0);
 const detalle=ps.filter(p=>p.resultado).map(p=>card(order(p)+title(p),'<b>'+esc(p.resultado)+' · '+esc(p.pago)+(p.confirmado?' ✓':'')+'</b>'+small(p.novedad||'')+p.items.map(t=>{let b=p.bajas[t.id];return line(desc(t)+small('Recibió '+(b?.n||0)+' · diferencia '+Number((t.cantidad-(b?.n||0)).toFixed(3))+' '+(b?.motivo||'')))}).join('')+['foto','comprobante'].map(f=>p[f]&&ok('reparto.ver_foto')?B('imagen','Ver '+f,p.pedido,f,'soft'):'').join('')+(!p.confirmado&&p.pago?.includes('por verificar')&&office?B('verificar','Verifiqué acreditación',p.pedido):'')+(h.estado==='Regreso'&&office&&!p.vuelta_ok&&(p.resultado!=='Entregado'||p.pago==='Pendiente'||p.novedad?.trim())?B('recibir','Revisé diferencias y devoluciones',p.pedido):''))).join('');
 if(en&&detalle)html+='<details><summary>Paradas resueltas</summary>'+detalle+'</details>';
 if(reg)html+=rendicion(ps,detalle,efectivo);
 }
 if(!ficha&&(lista.plan||office)){
 let extras=(lista.plan&&h.estado==='Preparando'&&!ps.some(p=>Object.keys(p.cargas).length)?B('reorden','Ordenar con el mapa','','','soft')+(!h.prueba?B('cancelar','Liberar pedidos de esta ruta','','','soft'):''):'')+(h.prueba&&lista.plan?B('reiniciar','Reiniciar prueba','','','soft'):'');
 if(movil&&office)html+=act('oficina',reg?'Ir a rendición':'Vista de oficina','clipboard','','','plain switch');
 if(!movil&&extras)html+='<details class="otros"><summary>Opciones de ruta</summary>'+extras+'</details>';
  }
 const actual=[h.id,vista,ficha,h.estado,siguiente?.pedido].join('|');
 put(reg&&!movil?'Rendición':h.nombre,html,keep&&última===actual);última=actual;
 if(ref('chico'))mapaRuta(ps,ref('chico'));
 if(ref('pago'))pagoElegido(siguiente?.comprobante?'Foto por verificar':'');
}
async function detalle(v,keep=false){const nota=ref('nota')?.value, pago=ref('pago')?.value,prev=h?.paradas?.find(p=>!p.resultado)?.pedido;h=await rpc({a:'detalle',v});modo='viaje';pintar(keep);if((keep||h.estado==='En la calle')&&prev===h.paradas.find(p=>!p.resultado)?.pedido){if(ref('nota')&&nota){ref('nota').value=nota;ref('nota').hidden=true}if(pago)pagoElegido(pago)}}
async function enviar(x){
 const v=h?.id;const r=await rpc({...x,v,version:h?.version,op:crypto.randomUUID()});
 if(['cancelar','reiniciar'].includes(x.a))return listado();
 if(x.a==='ordenar')vista='oficina';if(x.a==='crear')vista='';await detalle(r.v,!['crear','ordenar','salir','entrega','ausente','crear','llegue','rendir','finalizar','control','carga','baja','separar','parcial'].includes(x.a));if(x.a==='carga'||x.a==='baja')Array.from(ref('bultos')?.children||[]).find(el=>el.dataset.i===x.i&&el.dataset.k===x.k)?.classList.add('reciente');
 actualizarEstados();window.RepartoVivo?.refrescar()
}
async function accion(b){
 const {a2:a,k,i}=b.dataset, p=h?.paradas.find(t=>t.pedido===k);let x={a,k,i};
 if(a==='lista')return listado();
 if(a==='miRuta')return miRuta();
 if(a==='pendientes')return panel('Novedades',h.paradas.filter(p=>p.resultado!=='Entregado'||p.novedad||p.pago==='Pendiente').map(p=>line(esc(p.cliente)+small(p.resultado+' · '+p.pago)+small(p.novedad||''))).join(''));
 if(a==='galeria')return galeria(k,i);
 if(a==='pagina')return ajustarPantalla(Number(i));
 if(a==='verLinea'){
 const t=p.items.find(t=>t.id===i);
 return panel(t.producto,line(desc(t))+(h.estado==='En la calle'?small('Recibió '+medida(p.bajas[i].n,t.medida))+act('cantidad','Cambiar cantidad','box',k,i,'pale'):small('Ya se cargó en la camioneta.')))
 }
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
 if(a==='pago')return pagoElegido(i);
 if(a==='problema')return panel('Informar problema','<h3>'+esc(p.cliente)+'</h3>'+(ok('reparto.faltante')?'<textarea aria-label="¿Qué pasó?" placeholder="¿Qué pasó?"></textarea>'+act('incidencia','Avisar a oficina','problem',k,'','amber'):'')+(!h.prueba&&ok('reparto.armado')?act('editar','Faltantes y cambios','box',k,'','pale'):''));
 if(a==='corregir')return panel('Revisar pedido','<h3>'+esc(p.cliente)+'</h3>'+p.items.map(t=>line(desc(t)+small(p.cargas[t.id]?'Cargado':p.controles[t.id]?'Controlado':'Pendiente'))).join('')+act('revisar','Volver a controlar','reload',k,'','amber'));
 if(a==='devolucion')return problemaEntrega(p);
 if(a==='nota'){ref('nota').value=ref('inc').value;cerrarPanel();ref('nota').hidden=true;return}
 if(a==='cantidad'){
 const t=p.items.find(t=>t.id===i);
 if(ref('inc'))ref('nota').value=ref('inc').value;
 return panel('Registrar diferencia',line(desc(t))+'<label>Cantidad recibida, incluso si es 0<input inputmode="decimal" placeholder="Cantidad" value="'+esc(p.bajas[i]?.n??'')+'"></label>'+act('parcial','Guardar cantidad','check',k,i))
 }
 if(a==='entrega'&&ref('pago')){
 if(!ref('pago').value)throw Error('Elegí cómo pagó el cliente.');
 if(ref('pago').value==='Foto por verificar'&&!p.comprobante)throw Error('Sacá la foto del comprobante.');

 }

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
 if(a==='editar'){cerrarPanel();const entry=state.pedidos.find(y=>y.id===k);if(!entry)throw Error('Actualizá para consultar este pedido.');return ArmadoPedido.abrir(entry)}
 if(a==='detalleRemito')return RepartoControl.remito(k);
 if(a==='incidencia')x.nota=b.parentElement.querySelector('textarea').value;
 if(a==='simular'||a==='simularSub'){if(!h.prueba)return;x.a='pesada';x.sub=a==='simularSub'}
 if(a==='separar'){x.cantidad=ref('cuenta')?num('cuenta'):p.tareas.find(t=>t.id===i).cantidad}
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
 if(a==='parcial'){const n=b.parentElement.querySelector('input');if(!/^\d+([.,]\d{1,3})?$/.test(n.value.trim()))throw Error('Indicá cuánto recibió, incluso si es cero.');x.a='baja';x.cantidad=Number(n.value.replace(',','.'))}
 if(a==='entrega'||a==='ausente'){x.nota=a==='ausente'?ref('inc').value:ref('nota').value;x.pago=ref('pago')?.value??'Sin cobro'}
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
 const sub=el.dataset.f==='sustifoto',balanza=(el.dataset.f==='pesada'||sub)&&!h.prueba;const archivo=balanza?'pedido-'+el.dataset.k+'/'+el.dataset.i+'-'+crypto.randomUUID()+'.jpg':uid+'/'+v+'/'+crypto.randomUUID()+'.jpg';
 const {error}=await sb.storage.from(balanza?'preparacion':'marcial-viajes').upload(archivo,blob,{contentType:'image/jpeg',upsert:false});
 if(error)throw error;
 if(e!==epoch||h.version!==version)throw Error('Actualizá la ruta antes de repetir la foto');
 return enviar({a:sub?'pesada':el.dataset.f,k:el.dataset.k,i:el.dataset.i,archivo,sub})
}
async function run(fn){
 if(busy||!d)return;let e=epoch;busy=true;d.setAttribute('aria-busy','true');status('Procesando…');
 try{await fn();if(d&&epoch===e)status('')}catch(err){if(d&&epoch===e)status(err.message||'Sin conexión. Actualizá para comprobar si se guardó.')}finally{if(e===epoch){busy=false;d?.removeAttribute('aria-busy')}}
}
function montar(panel){
 if(d&&d.isConnected&&state.who===user)return;
 if(d)close();
 user=state.who;d=document.createElement('div');d.id='vj';
 d.innerHTML='<div class="vj-head">'+B('lista','← Reparto','','','soft')+'<strong id="vj-titulo">Reparto</strong>'+'<div id="vj-herr"></div>'+'</div><div id="vj-aviso" role="status" hidden></div><div id="vj-main"></div>';
 d.onclick=e=>{let b=e.target.closest('[data-a2]');if(!b||busy)return;
 if(['pago','miRuta','pendientes','pagina','verLinea','galeria','faltante','sustituto','problema','devolucion','cerrar','corregir','cantidad','nota'].includes(b.dataset.a2)){status('');accion(b).catch(err=>status(err.message));return}
 run(()=>accion(b))};
 d.onchange=e=>{let el=e.target;
 if(el.id==='vj-instruccion')ref('monto').hidden=el.value!=='Cobrar';
 
 if(el.dataset.f)run(async()=>{try{await subir(el)}finally{el.value=''}});if(el.id==='vj-fecha'&&el.value)run(async()=>{fecha=el.value;ids=[];lista=await rpc({a:'lista',fecha});crear()})};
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
 if(d.querySelector('input:focus,select:focus,textarea:focus,details[open],img:not(.leaflet-tile)')||[...d.querySelectorAll('input,textarea,select')].some(el=>el.value))return;
 if(consultando)return;
 consultando=true;
 const prev=h;
 try{
 if(prev){const now=await rpc({a:'detalle',v:prev.id});if(!busy&&prev===h&&modo==='viaje'&&!ref('panel')&&now&&JSON.stringify(now)!==JSON.stringify(h)&&!d.querySelector('input:focus,select:focus,textarea:focus,details[open]')){h=now;pintar(true)}}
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