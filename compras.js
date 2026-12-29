/* Compras: quien recibe la mercadería manda la foto, desde el celular o la PC, y ve solo las suyas. Un administrador la controla en la PC,
   con la foto al lado, y ahí elige si es factura o remito. Los costos los ve solo quien controla: la base no se los manda a nadie más.
   No mueve el stock. Consultas: una al abrir y, con la pantalla de la PC abierta, una cuando alguien carga o cambia algo. Nada se repite por reloj. */
(()=>{
 'use strict';
 const O=Operacion,{esc,clave,numero,escribir,plata,hora,boton,campo}=O;
 const celu=matchMedia('(max-width:767.98px),(max-height:500px) and (pointer:coarse)');
 // Sin permiso para controlar, la pantalla es la de la foto también en la PC.
 const controla=()=>PuestosMarcial.accion('compras.controlar'),soloFoto=()=>celu.matches||!controla();
 let datos={};
 // El mismo proveedor aunque lo escriban con o sin «S.A.» (igual que en la base).
 const mismo=t=>{const x=clave(t).replace(/[^a-z0-9]+/g,' ').trim();return (x.replace(/( (s ?a|s ?r ?l|s ?a ?s|s ?c ?a|s ?h|s ?a ?c ?i ?f?|s ?a ?i ?c))+$/,'')||x).replace(/ /g,'');};
 const nombres=()=>(datos.proveedores||[]).map(p=>p.nombre),deProveedor=n=>(datos.proveedores||[]).find(p=>mismo(p.nombre)===mismo(n));
 const conIva=c=>c.con_iva==null?'':c.con_iva?'con IVA':'sin IVA';
 const hojas=c=>c.fotos.length>1?' · '+c.fotos.length+' hojas':'';
 function cambio(precio,a){
  if(!(precio>0)||!a)return '';const p=(precio-a.precio)/a.precio*100;if(Math.abs(p)<.1)return '';
  return '<span class="op-sube'+(p<0?' op-baja':'')+'" title="'+esc('Contra '+plata(a.precio)+' de '+a.proveedor+', '+fmtDate(a.fecha))+'">'+(p>0?'Subió ':'Bajó ')+Math.abs(p).toLocaleString('es-AR',{maximumFractionDigits:1})+' %</span>';
 }
 const contra=a=>'<small>Antes '+plata(a.precio)+' · '+esc(a.proveedor)+', '+fmtDate(a.fecha)+'</small>';

 // ── Sacar la foto, guardar y ver si salió bien ──
 function movil(raiz,s){
  let v=raiz.querySelector('.co-celu');
  if(!v){
   raiz.innerHTML='<section class="op co-celu"><div data-z="aviso"></div><h2>Compras</h2><p class="co-guia">Sacale una foto a la factura o al remito. Después se controla desde la PC.</p><p class="co-hecho" role="status" hidden></p><div data-z="fotos"></div><p class="op-error" role="alert"></p>'+
    boton('mandar','Guardar','hidden','op-fuerte op-ancho')+'<h3></h3><ul class="co-ultimas"></ul></section>';
   v=raiz.firstChild;
  }
  if(!s.carga){
   const g=s.carga={id:crypto.randomUUID(),caja:document.createElement('div')};
   g.fo=O.fotos(g.caja,'compra',g.id,[],{textos:n=>n?['Otra hoja','Elegir otra']:['Sacar foto','Elegir de la galería'],
    alVer:(x,b)=>RepartoFotos.abrir({parent:document.body,clase:'op-visor',titulo:'Foto',seleccionada:x.path,origen:b,fotos:g.fo.lista.map(({path,ver})=>({path,url:ver}))})});
   g.caja.addEventListener('input',()=>{s.hecho='';s.falla='';movil(raiz,s);});
  }
  const g=s.carga,z=n=>v.querySelector('[data-z='+n+']'),hay=g.fo.lista.length>0,b=v.querySelector('[data-op=mandar]'),hecho=v.querySelector('.co-hecho');
  if(z('fotos').firstChild!==g.caja)z('fotos').replaceChildren(g.caja);
  g.caja.inert=!!g.ocupado;b.hidden=!hay;b.disabled=!!g.ocupado;b.textContent=g.ocupado?'Guardando…':'Guardar';
  v.querySelector('h3').textContent=controla()?'Últimas cargadas':'Tus últimas fotos';hecho.hidden=!s.hecho;hecho.textContent=s.hecho||'';v.querySelector('.op-error').textContent=s.falla||'';
  // El envío sin confirmar de esta misma foto se reintenta con «Guardar».
  z('aviso').innerHTML=(O.pendiente('compras')?.args.p?.id===g.id?'':O.avisoPendiente('compras'))+(O.fallo('compras')?'<div class="op-aviso" role="alert"><span>'+esc(O.fallo('compras'))+'</span>'+boton('actualizar','Reintentar')+'</div>':'');
  v.querySelector('.co-ultimas').innerHTML=(s.cargadas||[]).map(c=>{
   const u=O.enlace(c.fotos[0]);
   return '<li><button type="button" class="co-ver" data-op="ver" data-id="'+c.id+'"><span class="co-mini">'+(u?'<img alt="" src="'+esc(u)+'">':mIco('image'))+'</span><span><b>'+hora(c.creado_en)+'</b><small>'+(controla()?esc(c.autor)+hojas(c):hojas(c).slice(3))+'</small><span class="op-chip '+(c.controlada?'verde">Controlada':'ambar">Falta controlar')+'</span></span></button>'+
    (c.controlada?'':'<button type="button" class="op-cerrar" data-op="borrar" data-id="'+c.id+'" aria-label="Borrar la foto de '+hora(c.creado_en)+'">'+mIco('trash-2')+'</button>')+'</li>';
  }).join('')||'<li class="op-vacio">'+(s.cargadas?'Todavía no hay fotos cargadas esta semana.':'Cargando…')+'</li>';
 }
 async function mandar(s){
  const g=s.carga,quien=state.who;if(!g||g.ocupado||!g.fo.lista.length)return;
  g.ocupado=true;s.falla=s.hecho='';O.pintar('compras');
  try{
   const fotos=await g.fo.subir(),r=await O.guardar('compras','Foto de una compra','compra_cargar',{p:{id:g.id,fotos,huellas:g.fo.huellas()}});
   if(quien!==state.who)return;
   // La respuesta ya trae el renglón: no hace falta volver a consultar.
   s.cargadas=[r,...(s.cargadas||[]).filter(x=>x.id!==r.id)].slice(0,12);s.carga=null;s.hecho='Guardada. Ya está en la PC para controlar.';scrollTo({top:0,behavior:'smooth'});
  }catch(e){
   if(quien!==state.who)return;g.ocupado=false;s.falla=e.message||'No se pudo guardar.';
   // Si ya estaba cargada no hay nada que reintentar: queda listo para sacar la próxima.
   if(e.code==='23505'&&g.fo.lista.length===1)s.carga=null;
  }
  O.pintar('compras');
 }
 const borrar=c=>O.formulario({titulo:'Borrar foto',texto:'Borrar',html:'<p>Es la que '+(controla()?'cargó '+esc(c.autor):'cargaste')+' el '+hora(c.creado_en)+'. Si hace falta, se saca de nuevo.</p>',
  async enviar(){await O.rpc('compra_eliminar',{p_id:c.id,p_version:c.version,p_motivo:null});O.cargar('compras');}});

 // ── PC: lo que falta controlar y las compras ya cargadas ──
 const pendiente=c=>'<article class="al-fila"><div class="al-datos"><b>Cargó '+esc(c.autor)+'</b><p>'+hora(c.creado_en)+hojas(c)+'</p></div>'+boton('controlar','Controlar','data-id="'+c.id+'"','op-fuerte')+
  '<button type="button" class="op-cerrar" data-op="borrar" data-id="'+c.id+'" aria-label="Borrar la foto de '+esc(c.autor)+' del '+hora(c.creado_en)+'">'+mIco('trash-2')+'</button></article>';
 function tarjeta(c){
  return '<article class="op-tarjeta"><div class="op-arriba"><b>'+esc(c.proveedor)+'</b>'+(c.total?'<strong>'+plata(c.total)+'</strong>':'')+'</div><p>'+c.tipo+' '+esc(c.numero||'sin número')+' · '+fmtDate(c.fecha)+(c.con_iva==null?'':' · precios '+conIva(c))+'</p>'+
   (c.items.length?'<ul class="co-items">'+c.items.map(i=>'<li><span>'+O.conMedida(i.cantidad,i.unidad)+' '+esc(i.producto)+(i.vence?'<small>Vence '+fmtDate(i.vence)+'</small>':'')+'</span>'+(i.precio?'<span>'+plata(i.precio)+(i.previo&&cambio(i.precio,i.previo)?'<br>'+cambio(i.precio,i.previo):'')+'</span>':'')+'</li>').join('')+'</ul>':'<p><span class="op-chip ambar">Faltan los productos</span></p>')+
   (c.remitos.length?'<p>Junta '+(c.remitos.length>1?'los remitos ':'el remito ')+c.remitos.map(r=>esc(r.numero||'sin número')+' del '+fmtDate(r.fecha).slice(0,5)).join(', ')+'</p>':c.tipo==='Remito'?'<p><span class="op-chip">Sin factura todavía</span></p>':'')+
   '<small>Cargó '+esc(c.autor)+' · '+hora(c.creado_en)+(c.controlada_por?' · Controló '+esc(c.controlada_por):'')+(c.nota?' · '+esc(c.nota):'')+'</small><div class="op-fila">'+(c.fotos.length||c.remitos.some(r=>r.fotos.length)?boton('fotos','Ver foto','data-id="'+c.id+'"'):'')+boton('editar',c.items.length?'Editar':'Completar','data-id="'+c.id+'"')+boton('eliminar','Eliminar','data-id="'+c.id+'"','op-suave')+'</div></article>';
 }
 // Con la pantalla abierta en la PC, lo que se manda desde un celular aparece solo.
 let canal=null,espera=0,arranque=0,simple=null,quien=null;
 function conectar(){
  const leer=()=>{clearTimeout(arranque);if(activeTab==='compras')O.cargar('compras')};
  simple=soloFoto();quien=state.who;if(simple||canal)return leer();
  // Se lee recién cuando el aviso en vivo está escuchando: alcanza con una consulta y no se escapa nada en el medio.
  arranque=setTimeout(leer,900);
  canal=sb.channel('compras-vivo').on('postgres_changes',{event:'UPDATE',schema:'public',table:'compras_pulso'},m=>{
   if(activeTab!=='compras'||document.hidden)return;clearTimeout(espera);
   // Se espera un momento: si el cambio es propio, la lista ya se leyó.
   espera=setTimeout(()=>{if(m.new.revision>(O.estado('compras').revision||0))O.cargar('compras')},600+Math.random()*500);
  }).subscribe(e=>{if(e==='SUBSCRIBED')leer()});
 }
 function desconectar(){clearTimeout(espera);clearTimeout(arranque);if(canal){sb.removeChannel(canal);canal=null;}}
 // Al angostar la ventana, o si le dan o le sacan el control, cambia la pantalla y se vuelve a leer lo que corresponde.
 const revisar=()=>{
  if(simple===null)return;if(!state.pin||quien!==state.who){desconectar();simple=null;return;}
  if(simple===soloFoto())return;desconectar();const s=O.estado('compras');
  if(!controla()){datos={};for(const k in s)if(k!=='carga')delete s[k];document.querySelectorAll('dialog.co-ancho').forEach(d=>d.close());}
  if(activeTab!=='compras'){simple=null;return;}O.pintar('compras');conectar();
 };
 window.addEventListener('marcial-permisos',revisar);celu.addEventListener('change',revisar);

 O.registrar('compras',{
  abrir:conectar,dejar:desconectar,
  // En el celular, volver de la cámara no consulta de nuevo.
  enVivo:()=>soloFoto()&&Date.now()-(O.estado('compras').leida||0)<5*60e3,
  // En la PC, solo las últimas: las anteriores se piden con «Ver más» o buscando. Quien manda la foto, solo las de la semana.
  leer:async s=>soloFoto()?{cargadas:await O.rpc('compras_cargadas'),leida:Date.now()}:O.rpc('compras_leer',{p_buscar:s.q||null,p_antes:null}),
  dibujar(raiz,s){if(!soloFoto())return false;movil(raiz,s);},
  pintar(s){
   datos=s;const l=s.compras||[],p=s.q?[]:s.pendientes||[];
   return O.cabeza('Compras','Facturas y remitos de proveedores. No cambia el stock.',boton('nueva',mIco('plus','ico-sm')+'Cargar compra','','op-fuerte'))+
    (p.length?'<div class="al-titulo"><h3>Para controlar <small>'+p.length+'</small></h3></div><div class="al-lista">'+p.map(pendiente).join('')+'</div>':'')+
    '<form class="op-filtros op-uno" style="margin-top:16px">'+campo('Buscar','<input name="q" type="search" enterkeyhint="search" placeholder="Proveedor, número o producto" value="'+esc(s.q||'')+'">')+'</form><div class="op-lista">'+
    (l.map(tarjeta).join('')||O.vacio(!s.compras?'Cargando…':s.q?'Ninguna compra coincide.':p.length?'Todavía no hay compras controladas.':'Todavía no hay compras cargadas.'))+'</div>'+(s.mas?'<div class="op-fila" style="margin-top:14px;justify-content:center">'+boton('mas','Ver más')+'</div>':'');
  },
  despues(raiz,s){
   const q=raiz.querySelector('[name=q]'),buscar=()=>{const t=q.value.trim();if(t===(s.q||''))return;s.q=t;O.cargar('compras');};
   q.addEventListener('change',buscar);q.addEventListener('search',buscar);q.form.addEventListener('submit',e=>{e.preventDefault();buscar();q.blur();});
  },
  async accion(op,b){
   const s=O.estado('compras'),id=b.dataset.id;
   if(op==='mandar')return mandar(s);
   if(op==='ver'){const c=s.cargadas.find(c=>c.id===id);if(c)O.verFotos(c.fotos,'Foto de '+c.autor,b);return;}
   if(op==='borrar'){const c=(soloFoto()?s.cargadas:s.pendientes).find(c=>c.id===id);if(c)borrar(c);return;}
   if(op==='nueva')return form();
   if(op==='controlar'){const c=s.pendientes.find(c=>c.id===id);if(c)form(c);return;}
   if(op==='mas'){
    const ultima=s.compras.at(-1);b.disabled=true;
    try{const r=await O.rpc('compras_leer',{p_buscar:s.q||null,p_antes:ultima.id});if(s.compras.at(-1)===ultima){s.compras=[...s.compras,...r.compras];s.mas=r.mas;}O.pintar('compras');}finally{b.disabled=false;}
    return;
   }
   const c=s.compras?.find(c=>c.id===id);if(!c)return;
   if(op==='fotos')O.verFotos([...c.fotos,...c.remitos.flatMap(r=>r.fotos)],c.proveedor,b);
   if(op==='editar')form(c);
   if(op==='eliminar')O.formulario({titulo:'Eliminar compra',texto:'Eliminar',html:'<p>'+c.tipo+' '+esc(c.numero||'')+' de '+esc(c.proveedor)+'. '+(c.remitos.length?'Los remitos que junta vuelven a quedar sueltos.':O.TABS.includes('alertas')?'También se quitan sus vencimientos activos.':'')+'</p>'+campo('Motivo','<input name="motivo" maxlength="200">'),
    async enviar(f){if(!f.motivo.value.trim())throw Error('Escribí el motivo.');await O.rpc('compra_eliminar',{p_id:c.id,p_version:c.version,p_motivo:f.motivo.value});O.cargar('compras');}});
  }
 });

 // ── Leer el papel. Solo propone: siempre se revisa contra la foto. ──
 // Primero el lector del servidor, que transcribe también los productos. Si no está, el gratuito de este aparato, que solo encuentra los datos de arriba.
 let motor,sinLector=true; // El lector del servidor todavía no está publicado: cuando esté, va en «false».
 async function transcribir(id,fotos,avance){
  if(!sinLector)try{
   const {data,error}=await sb.functions.invoke('compra-lectura',{body:{id,fotos:fotos.map(x=>x.path)},signal:AbortSignal.timeout(60000)});
   if(data?.lectura)return data.lectura;
   if(error?.context?.status===404)sinLector=true;
  }catch{/* Sigue con el otro. */}
  const x=fotos.find(x=>!x.path.endsWith('.pdf'));
  return x?leer(x.blob||await O.bajar(x.path),avance):{};
 }
 const cargarMotor=()=>window.Tesseract?Promise.resolve():motor||=new Promise((ok,mal)=>{
  const s=document.createElement('script');s.src='vendor/tesseract/tesseract.min.js';s.onload=ok;s.onerror=()=>{motor=null;mal(Error('No se pudo cargar el lector.'))};document.head.append(s);
 });
 async function leer(blob,avance){
  await cargarMotor();const base=new URL('vendor/tesseract/',location.href).href;
  const w=await Tesseract.createWorker('eng',1,{workerPath:base+'worker.min.js',corePath:base,langPath:base,workerBlobURL:false,logger:m=>{if(m.status==='recognizing text')avance(Math.round(m.progress*100))}});
  try{return interpretar((await w.recognize(blob)).data.text,nombres());}finally{await w.terminate();}
 }
 function interpretar(t,proveedores=[]){
  // «0001-00012345», «Nº 0001 00012345» o, como en las de ARCA, «Punto de Venta: 0001 Comp. Nro: 00012345».
  const r={},n=t.match(/\b(\d{4,5})\s*[-–—]\s*(\d{8})\b/)||t.match(/n\S{0,2}\s*:?\s*(\d{4,5})\s+(\d{8})\b/i)||
   t.match(/p(?:un)?to\.?\s*(?:de\s*)?v(?:en)?ta\.?\s*[:.]?\s*(\d{1,5})\b[^\d]{0,40}(\d{4,8})\b/i);if(n)r.numero=n[1].padStart(4,'0')+'-'+n[2].padStart(8,'0');
  // La primera fecha que no sea de vencimiento ni de inicio de actividades. Una de hace más de un año es casi seguro un número mal leído.
  for(const l of t.split('\n')){
   const f=l.match(/\b(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(20\d{2}|\d{2})\b/);if(!f||/venc|vto|inicio|activ|desde|hasta/i.test(l))continue;
   const [d,m,a]=[+f[1],+f[2],+(f[3].length===2?'20'+f[3]:f[3])],iso=a+'-'+String(m).padStart(2,'0')+'-'+String(d).padStart(2,'0');
   if(m>=1&&m<=12&&d>=1&&d<=31&&iso<=hoyArg()&&iso>=sumarDias(hoyArg(),-365)){r.fecha=iso;break;}
  }
  const tipo=t.match(/\b(factura|remito)\b/i);if(tipo)r.tipo=/f/i.test(tipo[1][0])?'Factura':'Remito';
  const totales=t.split('\n').filter(l=>/\btotal\b/i.test(l)&&!/sub\s*-?total|iva|bultos|kilos/i.test(l)).flatMap(l=>l.match(/\d{1,3}(?:\.\d{3})+(?:,\d{2})?|\d+,\d{2}/g)||[]).map(x=>numero(x,true)).filter(x=>x>0);
  if(totales.length)r.total=Math.max(...totales);
  const texto=clave(t).replace(/[^a-z0-9]/g,'');
  r.proveedor=proveedores.filter(p=>{const k=mismo(p);return k.length>3&&texto.includes(k)}).sort((a,b)=>b.length-a.length)[0];
  return r;
 }
 // Cuánto se parecen dos nombres, por las palabras que comparten.
 const palabras=t=>new Set(clave(t).split(/[^a-z0-9ñ]+/).filter(p=>p.length>1&&!/^(kg|kgs|gr|grs|un|cj|lt|lts|ml|cc|por|de|del|la|el|con)$/.test(p)));
 function parecido(a,b){const x=palabras(a),y=palabras(b);let n=0;for(const p of x)if(y.has(p))n++;return n/Math.max(1,Math.min(x.size,y.size))+n/100;}
 function proponer(texto){
  let mejor='',puntos=0;for(const p of O.productos()){const n=parecido(texto,p.n);if(n>puntos){puntos=n;mejor=p.n;}}
  return puntos>=.6?mejor:'';
 }

 // ── La hoja al lado de los datos: acercar, arrastrar y pasar de página ──
 async function paginas(blob){
  const lib=await window.MarcialLectorPDF(),tarea=lib.getDocument({data:new Uint8Array(await blob.arrayBuffer()),isEvalSupported:false,useWasm:false,enableXfa:false}),l=[];
  try{
   const pdf=await tarea.promise;
   for(let n=1;n<=Math.min(pdf.numPages,10);n++){
    const h=await pdf.getPage(n),b=h.getViewport({scale:1}),v=h.getViewport({scale:1900/Math.max(b.width,b.height)}),c=document.createElement('canvas');c.width=Math.ceil(v.width);c.height=Math.ceil(v.height);
    await h.render({canvasContext:c.getContext('2d'),viewport:v}).promise;h.cleanup();l.push(c.toDataURL('image/jpeg',.9));
   }
  }finally{tarea.destroy().catch(()=>{});}
  return l;
 }
 function visor(caja){
  let turno=0,l=[],n=0;
  caja.innerHTML='<div class="co-barra"><div role="group" aria-label="Tamaño de la foto"><button type="button" data-v="menos" aria-label="Alejar">−</button><button type="button" data-v="mas" aria-label="Acercar">+</button><button type="button" data-v="todo"></button></div>'+
   '<div role="group" aria-label="Página" data-paginas hidden><button type="button" data-v="antes" aria-label="Página anterior">'+mIco('chevron-left','ico-sm')+'</button><span></span><button type="button" data-v="sigue" aria-label="Página siguiente">'+mIco('chevron-right','ico-sm')+'</button></div></div><div class="co-hoja"><img alt="Foto del comprobante" draggable="false"><p role="status"></p></div>';
  const q=s=>caja.querySelector(s),hoja=q('.co-hoja'),img=q('img'),nota=q('p'),pag=q('[data-paginas]'),toques=new Map();
  let z=1,x=0,y=0,arrastra=false,recien=false,origen;
  // Una hoja parada se abre a lo ancho, desde arriba: así se lee sin tocar nada.
  const ancho=()=>{const w=hoja.clientWidth;return Math.max(1,Math.min(3,w/Math.min(w,hoja.clientHeight*(img.naturalWidth||w)/(img.naturalHeight||w))));};
  function pintar(){
   const w=hoja.clientWidth,h=hoja.clientHeight,r=(img.naturalWidth||w)/(img.naturalHeight||h),dx=Math.max(0,(Math.min(w,h*r)*z-w)/2),dy=Math.max(0,(Math.min(h,w/r)*z-h)/2);
   x=Math.max(-dx,Math.min(dx,x));y=Math.max(-dy,Math.min(dy,y));
   img.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';hoja.classList.toggle('co-cerca',z>1);q('[data-v=todo]').textContent=z>1?'Ver entera':'Ver a lo ancho';q('[data-v=todo]').disabled=z<=1&&ancho()<=1;q('[data-v=menos]').disabled=z<=1;q('[data-v=mas]').disabled=z>=6;
  }
  function acercar(v,p){
   const r=hoja.getBoundingClientRect(),a=p?p.clientX-r.left-r.width/2:0,b=p?p.clientY-r.top-r.height/2:0,s=Math.max(1,Math.min(6,v));
   x=a-(a-x)*s/z;y=b-(b-y)*s/z;z=s;pintar();
  }
  const distancia=([a,b])=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  hoja.addEventListener('wheel',e=>{if(e.ctrlKey||e.metaKey||z===1&&e.deltaY>0)return;e.preventDefault();acercar(z*(e.deltaY<0?1.15:1/1.15),e);},{passive:false});
  hoja.addEventListener('pointerdown',e=>{if(e.button)return;if(!toques.size){origen=e;arrastra=false;}else arrastra=true;toques.set(e.pointerId,e);hoja.setPointerCapture(e.pointerId);});
  hoja.addEventListener('pointermove',e=>{
   const antes=toques.get(e.pointerId);if(!antes)return;const previos=[...toques.values()];toques.set(e.pointerId,e);
   if(toques.size===2){const l=[...toques.values()];acercar(z*distancia(l)/Math.max(1,distancia(previos)),{clientX:(l[0].clientX+l[1].clientX)/2,clientY:(l[0].clientY+l[1].clientY)/2});}
   else if(toques.size===1&&(arrastra||distancia([origen,e])>4)){arrastra=true;x+=e.clientX-antes.clientX;y+=e.clientY-antes.clientY;pintar();}
  });
  hoja.addEventListener('pointerup',e=>{if(toques.delete(e.pointerId)&&!arrastra&&!toques.size)acercar(z>ancho()*1.3?ancho():Math.max(2.5,ancho()*1.8),e);});
  for(const t of ['pointercancel','lostpointercapture'])hoja.addEventListener(t,e=>toques.delete(e.pointerId));
  const alAncho=()=>{z=ancho();x=0;y=1e9;pintar();};
  function pasar(i){n=i;z=1;x=y=0;recien=true;img.src=l[n];pag.hidden=l.length<2;pag.querySelector('span').textContent=(n+1)+' / '+l.length;q('[data-v=antes]').disabled=!n;q('[data-v=sigue]').disabled=n===l.length-1;pintar();}
  img.addEventListener('load',()=>{if(recien){recien=false;alAncho();}else pintar();});
  caja.addEventListener('click',e=>{const v=e.target.closest('[data-v]')?.dataset.v;if(v==='mas')acercar(z*1.4);if(v==='menos')acercar(z/1.4);if(v==='todo')z>1?acercar(1):alAncho();if(v==='antes')pasar(n-1);if(v==='sigue')pasar(n+1);});
  return async foto=>{
   const t=++turno;caja.hidden=!foto;if(!foto)return;
   img.hidden=true;nota.textContent='Abriendo la foto…';
   try{
    const blob=foto.blob||await O.bajar(foto.path),r=foto.path.endsWith('.pdf')?await paginas(blob):[foto.ver||O.enlace(foto.path)];
    if(t!==turno)return;l=r;nota.textContent='';img.hidden=false;pasar(0);
   }catch{if(t===turno)nota.textContent='No se pudo abrir. Cerrá y volvé a entrar, o revisá la señal.';}
  };
 }

 // Sin `c` es una compra nueva; con una foto sin controlar, el control; y si ya estaba controlada, la edición.
 function form(c){
  const id=c?.id||crypto.randomUUID(),nueva=!c?.tipo,nombre=i=>i.producto||i.texto||'';
  // Lo que quedó como dice el papel se muestra sin producto elegido.
  const traer=i=>({...i,producto:i.texto&&i.producto===i.texto?'':i.producto}),items=(c?.items||[]).map(traer);
  // Remitos sin factura, más los que esta factura ya junta. `lineas` dice qué productos trajo cada uno.
  const remitos=[...(c?.remitos||[]).map(r=>({...r,puesto:true})),...(datos.remitos||[]).filter(r=>r.id!==id).map(r=>({...r,lineas:r.items.map(i=>i.id)}))];
  let cargada=!!c,encurso=Promise.resolve(),guardada=false;
  const x=O.formulario({titulo:!c?'Cargar compra':nueva?'Controlar compra':'Editar compra',
   alCerrar(){if(!c&&cargada&&!guardada&&!(datos.pendientes||[]).some(p=>p.id===id))O.cargar('compras');},
   html:'<div class="co-doble"><section class="co-lado" aria-label="Foto"><div class="co-visor" data-visor hidden></div><div data-fotos></div></section><section class="co-datos" aria-label="Datos">'+
   '<div class="co-lector" role="status" hidden></div>'+
   '<div class="op-medios">'+['Factura','Remito'].map(t=>'<label><input type="radio" name="tipo" value="'+t+'"'+(c?.tipo===t?' checked':'')+'><span>'+t+'</span></label>').join('')+'</div>'+
   campo('Proveedor','<input name="proveedor" maxlength="120" placeholder="Buscar o escribir" value="'+esc(c?.proveedor||'')+'">','op-con-lista')+
   '<div class="op-tres co-tres">'+campo('Número','<input name="numero" maxlength="40" inputmode="tel" placeholder="0001-00001234" value="'+esc(c?.numero||'')+'">')+campo('Fecha','<input name="fecha" type="date" value="'+(c?.fecha||hoyArg())+'">')+
   campo('Total (opcional)','<input name="total" inputmode="decimal" placeholder="$ 0" value="'+escribir(c?.total)+'">')+'</div>'+
   '<div class="co-remitos" data-remitos hidden></div>'+
   '<h3>Productos</h3><p class="co-ayuda">Podés guardar sin productos y completarlos después.</p>'+
   '<div class="co-iva" data-iva hidden><span>Los precios que cargás son</span><div class="op-medios">'+[['si','Con IVA'],['no','Sin IVA']].map(([k,t])=>'<label><input type="radio" name="iva" value="'+k+'"'+(c&&c.con_iva===(k==='si')?' checked':'')+'><span>'+t+'</span></label>').join('')+'</div></div>'+
   '<div data-items></div>'+campo('Agregar producto','<input name="agregar" placeholder="Buscar producto">','op-con-lista')+
   campo('Observaciones (opcional)','<input name="nota" maxlength="400" value="'+esc(c?.nota||'')+'">')+'</section></div>',
   async enviar(f){
    const proveedor=O.exacto(nombres(),f.proveedor.value)||f.proveedor.value.trim(),total=numero(f.total.value,true),p={id,tipo:f.tipo.value,proveedor,numero:f.numero.value,fecha:f.fecha.value,total,con_iva:iva(),nota:f.nota.value};
    if(!p.tipo)throw Error('Elegí si es factura o remito.');if(!proveedor)throw Error('Escribí el proveedor.');if(!p.fecha)throw Error('Elegí la fecha.');
    if(Number.isNaN(total)||total===0)throw Error('Revisá el total.');
    for(const i of items){
     if(i.escrito)throw Error('«'+i.escrito+'» no está en la lista. Elegí un producto o borralo para dejarlo como dice el papel.');
     if(!(i.cantidad>0))throw Error('Revisá la cantidad de '+nombre(i)+'.');if(i.precio!=null&&!(i.precio>0))throw Error('Revisá el precio de '+nombre(i)+'.');
    }
    if(p.con_iva==null&&items.some(i=>i.precio))throw Error('Elegí si los precios son con o sin IVA.');
    if(!fo.lista.length&&!items.length)throw Error('Sacá una foto o cargá los productos.');
    const lineas=items.map(i=>({id:i.id,producto:nombre(i),texto:i.texto||null,codigo:i.codigo||null,kilos:i.kilos||null,bultos:i.bultos||null,cantidad:i.cantidad,unidad:i.unidad,precio:i.precio,vence:i.vence||null})),juntos=p.tipo==='Factura'?remitos.filter(r=>r.puesto).map(r=>r.id):[];
    await encurso;const rutas=await fo.subir(),quedan=new Set(rutas);
    // Al editar se conservan las huellas de las fotos que siguen.
    const huellas=[...(c&&c.fotos.every(r=>quedan.has(r))?c.huellas:[]),...fo.huellas()];
    // Una foto recién cargada queda siempre en la versión 1.
    const guardar=mas=>O.guardar('compras',p.tipo+' de '+proveedor,'compra_guardar',{p:{...p,version:c?.version??1,items:lineas,fotos:rutas,huellas,remitos:juntos,...mas}});
    try{await guardar();}
    catch(e){
     if(e.code!=='MR001')throw e;
     if(!confirm(e.message+'\n\n¿Es otra distinta? Si aceptás, se guarda igual.'))throw Error('No se guardó. Fijate si ya estaba cargada.');
     await guardar({repetir:true});
    }
    guardada=true;O.estado('compras').q='';O.cargar('compras');
   }});
  x.d.classList.add('co-ancho');
  const {f}=x,caja=f.querySelector('[data-items]'),lector=f.querySelector('.co-lector'),cajaRemitos=f.querySelector('[data-remitos]'),tocados=new Set(),verFecha=O.cuidarFecha(f.fecha,365,1);
  const iva=()=>f.iva.value?f.iva.value==='si':null,aviso=(t,clase='')=>{lector.hidden=!t;lector.className='co-lector '+clase;lector.innerHTML=t;};
  // Se compara con la última compra del mismo producto, en la misma medida y con el mismo criterio de IVA.
  function previo(i){
   const o=c?.items.find(y=>y.id===i.id);if(o?.previo&&o.producto===nombre(i)&&o.unidad===i.unidad&&c.con_iva===iva())return o.previo;
   return (datos.precios||[]).find(y=>y.producto===nombre(i)&&y.unidad===i.unidad&&y.iva===iva()&&y.compra!==id&&y.fecha<=f.fecha.value);
  }
  const verCambio=i=>{const a=i.precio>0&&iva()!=null&&previo(i);return a?cambio(i.precio,a)+contra(a):'';};
  const cambios=()=>{caja.querySelectorAll('[data-n]').forEach(l=>{l.querySelector('[data-cambio]').innerHTML=verCambio(items[l.dataset.n])});f.querySelector('[data-iva]').hidden=!items.some(i=>i.precio);};
  // Lo que se usó la última vez con ese proveedor viene marcado.
  function alProveedor(){const p=deProveedor(f.proveedor.value);if(p?.iva!=null&&!tocados.has('iva')&&!(c&&c.con_iva!=null))f.iva.value=p.iva?'si':'no';pintarRemitos();cambios();}
  function pintarRemitos(){
   const k=mismo(f.proveedor.value),l=f.tipo.value==='Factura'&&k?remitos.filter(r=>r.puesto||mismo(r.proveedor)===k):[];cajaRemitos.hidden=!l.length;
   cajaRemitos.innerHTML=l.length?'<h3>¿Qué remitos junta?</h3>'+l.map(r=>'<label><input type="checkbox" data-r="'+r.id+'"'+(r.puesto?' checked':'')+'><span>Remito '+esc(r.numero||'sin número')+' · '+fmtDate(r.fecha)+(r.items?.length?'<small>'+esc(r.items.map(i=>i.producto).join(', '))+'</small>':'')+'</span></label>').join(''):'';
  }
  // Marcar un remito trae sus productos una sola vez: lo que ya estaba escrito a mano o leído de la foto no se duplica.
  function juntar(r,si){
   r.puesto=si;
   if(!si){r.items??=items.filter(i=>r.lineas.includes(i.id));for(let n=items.length;n--;)if(r.lineas.includes(items[n].id))items.splice(n,1);}
   else for(const l of r.items||[]){const n=items.findIndex(i=>nombre(i)===nombre(l)&&i.unidad===l.unidad&&!remitos.some(y=>y.puesto&&y.lineas.includes(i.id))),a=n<0?null:items.splice(n,1)[0];items.push({...traer(l),precio:l.precio??a?.precio??null,vence:l.vence||a?.vence||''});}
   filas();x.toco();
  }
  cajaRemitos.addEventListener('change',e=>{const r=remitos.find(r=>r.id===e.target.dataset.r);if(r)juntar(r,e.target.checked);});
  f.addEventListener('input',e=>{if(e.target.name)tocados.add(e.target.name)});
  f.addEventListener('change',e=>{if(['tipo','fecha','iva','proveedor'].includes(e.target.name))alProveedor();if(e.target.name==='tipo'&&f.tipo.value==='Remito')remitos.filter(r=>r.puesto).forEach(r=>juntar(r,false));});

  // ── Fotos: se ven al costado y se leen solas la primera vez ──
  const mirar=visor(f.querySelector('[data-visor]'));let vista=null,turno=0,pausa=0;
  const ver=foto=>{if(foto===vista)return;vista=foto;mirar(foto);f.querySelectorAll('[data-ver]').forEach(b=>b.setAttribute('aria-pressed',fo.lista[b.dataset.ver]===foto));};
  const caja0=f.querySelector('[data-fotos]'),fo=O.fotos(caja0,'compra',id,c?.fotos,{pdf:true,traer:l=>Promise.all(l.map(O.bajar)),textos:n=>n?['Sacar otra','Agregar otra hoja']:['Sacar foto','Elegir foto o PDF'],
   alVer:ver,alAgregar(foto){ver(foto);if(nueva&&!items.length){clearTimeout(pausa);pausa=setTimeout(leerHojas,300);}}});
  caja0.addEventListener('input',()=>{if(!fo.lista.includes(vista))ver(fo.lista[0]);});
  // Una foto elegida acá queda guardada enseguida, igual que la del celular: si se cierra sin terminar, espera en «Para controlar».
  async function dejarCargada(){
   const rutas=await fo.subir();if(cargada)return;
   await O.guardar('compras','Foto de una compra','compra_cargar',{p:{id,fotos:rutas,huellas:fo.huellas()}});cargada=true;
  }
  async function leerHojas(){
   const n=++turno;aviso('Leyendo el papel…');
   try{encurso=dejarCargada();await encurso;}
   catch(e){encurso=Promise.resolve();if(n!==turno||!x.d.open)return;if(e.code==='23505'){aviso(esc(e.message),'co-mal');return;}/* Sin señal se sigue igual: se guarda al final. */}
   try{
    const r=await transcribir(id,fo.lista,p=>{if(n===turno)aviso('Leyendo el papel… '+p+' %')});
    if(n!==turno||!x.d.open)return;await aplicar(r);
   }catch{if(n===turno)aviso('No pude leer la foto. Cargá los datos a mano; la foto queda guardada.');}
  }
  async function aplicar(r){
   const puestos=[],prov=r.proveedor&&(deProveedor(r.proveedor)?.nombre||r.proveedor);
   for(const [k,t,v] of [['tipo','tipo',r.tipo],['proveedor','proveedor',prov],['numero','número',r.numero],['fecha','fecha',r.fecha],['total','total',r.total&&escribir(r.total)]])if(v&&!tocados.has(k)&&(nueva||!f[k].value)){f[k].value=v;puestos.push(t);}
   if(typeof r.con_iva==='boolean'&&!tocados.has('iva'))f.iva.value=r.con_iva?'si':'no';
   const l=(r.items||[]).filter(i=>i?.texto);let elegir=0;
   if(l.length&&!items.length){
    let antes=[];try{antes=await O.rpc('compra_reconocer',{p_proveedor:f.proveedor.value,p_lineas:l.map(({codigo,texto})=>({codigo,texto}))});}catch{/* Se propone por parecido. */}
    if(!x.d.open||items.length)return;
    l.forEach((i,n)=>{
     const producto=antes[n]||proponer(i.texto);if(!producto)elegir++;
     items.push({id:crypto.randomUUID(),texto:String(i.texto).slice(0,200),codigo:i.codigo||null,kilos:+i.kilos||null,bultos:+i.bultos||null,producto,cantidad:+i.cantidad||NaN,unidad:O.MEDIDAS.includes(i.unidad)?i.unidad:producto?O.medidaDe(producto):'unidad',precio:+i.precio||null,vence:i.vence||'',dudoso:!!i.dudoso||!(+i.cantidad>0)});
    });
    filas();puestos.push(l.length+(l.length===1?' producto':' productos'));
   }
   verFecha();alProveedor();
   aviso(!puestos.length?'No pude leer los datos. Cargalos a mano; la foto queda guardada.':
    'Leí '+puestos.join(', ').replace(/, ([^,]*)$/,' y $1')+'. Comparalo con la foto antes de guardar.'+(l.length?elegir?' '+(elegir===1?'Hay 1 producto':'Hay '+elegir+' productos')+' sin elegir de la lista: '+(elegir===1?'si no lo elegís, queda':'si no los elegís, quedan')+' como dice el papel.':'':' Los productos se cargan a mano.')+
    (r.avisos||[]).slice(0,5).map(t=>'<b>'+esc(t)+'</b>').join(''),puestos.length?'co-bien':'');
  }
  // ── Productos ──
  const filas=()=>{
   caja.innerHTML=items.map((i,n)=>'<div class="op-linea'+(i.dudoso?' co-duda':'')+'" data-n="'+n+'"><div class="op-arriba">'+(i.texto?'<div class="co-papel"><small>En el papel</small><b>'+esc(i.texto)+'</b>'+(i.kilos||i.bultos?'<small>'+(i.kilos?O.cant(i.kilos)+' kg':O.cant(i.bultos)+(+i.bultos===1?' bulto':' bultos'))+'</small>':'')+(i.dudoso?'<span class="op-chip ambar">Se lee mal, revisalo</span>':'')+'</div>':'<b>'+esc(i.producto)+'</b>')+
    '<button type="button" class="op-cerrar" data-sacar aria-label="Quitar '+esc(nombre(i))+'">'+mIco('x','ico-sm')+'</button></div>'+
    (i.texto?campo('Producto de la lista','<input data-k="producto" placeholder="Sin elegir: queda como dice el papel" value="'+esc(i.producto||i.escrito||'')+'">','op-con-lista'):'')+
    '<div class="co-cuatro">'+campo('Cantidad','<input data-k="cantidad" inputmode="decimal" value="'+(i.cantidad>0?escribir(i.cantidad):'')+'">')+campo('Medida',O.medidas(i.unidad,'').replace('name=""','data-k="unidad"'))+campo('Precio por '+i.unidad,'<input data-k="precio" inputmode="decimal" placeholder="$" value="'+escribir(i.precio)+'">')+
    campo('Vencimiento','<input data-k="vence" type="date" value="'+(i.vence||'')+'">')+'</div><div data-cambio></div></div>').join('');
   caja.querySelectorAll('[data-k=vence]').forEach(v=>O.cuidarFecha(v,365,3650));
   caja.querySelectorAll('[data-k=producto]').forEach(v=>{const i=items[v.closest('[data-n]').dataset.n];O.buscaProducto(v,null,p=>parecido(i.texto,p.n));});
   cambios();
  };
  filas();alProveedor();
  const cambiar=e=>{
   const l=e.target.closest('[data-n]'),k=e.target.dataset.k;if(!l||!k)return;const i=items[l.dataset.n],v=e.target.value;
   if(k==='producto'){const p=O.exacto(O.productos().map(p=>p.n),v);i.producto=p||'';i.escrito=p?'':v.trim();}
   else i[k]=k==='cantidad'?numero(v)??NaN:k==='precio'?numero(v,true):v;
   if(k==='unidad')l.querySelector('[data-k=precio]').closest('label').firstChild.textContent='Precio por '+v;cambios();
  };
  caja.addEventListener('input',cambiar);caja.addEventListener('change',cambiar);
  caja.addEventListener('click',e=>{const b=e.target.closest('[data-sacar]');if(b){items.splice(+b.closest('[data-n]').dataset.n,1);filas();x.toco();}});
  O.buscador(f.proveedor,t=>nombres().filter(p=>clave(p).includes(t)).map(v=>({v})),()=>{tocados.add('proveedor');f.numero.focus()});
  O.buscaProducto(f.agregar,v=>{f.agregar.value='';items.push({id:crypto.randomUUID(),producto:v,cantidad:1,unidad:O.medidaDe(v),precio:null,vence:''});filas();x.toco();const i=caja.lastChild.querySelector('input');i.focus();i.select();});
  ver(fo.lista[0]);
  if(c&&nueva)leerHojas();
  // Una compra que quedó sin productos se puede leer cuando se la completa.
  else if(c&&!items.length&&fo.lista.length){aviso('Faltan los productos. <button type="button" class="op-btn">Leer la foto</button>');lector.querySelector('button').onclick=leerHojas;}
 }
 window.ComprasMarcial={interpretar};
})();
