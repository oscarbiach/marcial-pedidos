/* Piezas compartidas por los módulos de Operación: Feteo, Ventas y retiros, Compras, Vencimientos, Alertas y Tareas.
   Los permisos se controlan también en la base. */
(()=>{
 'use strict';
 const TABS=['feteo','retiros','compras','vencimientos','alertas','tareas'],MEDIDAS=['caja','unidad','kg','tira'],BALDE='marcial-operacion';
 const $=id=>document.getElementById(id);
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clave=v=>String(v||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\s+/g,' ');
 const modulos={},urls=new Map();
 const permitido=t=>!!state.pin&&window.PuestosMarcial?.visibleTab(t)===true;
 const plata=n=>'$ '+Number(n||0).toLocaleString('es-AR',{minimumFractionDigits:Number.isInteger(Number(n||0))?0:2,maximumFractionDigits:2});
 const cant=n=>Number(n).toLocaleString('es-AR',{maximumFractionDigits:3});
 const conMedida=(n,m)=>cant(n)+' '+(m==='kg'||Number(n)===1?m:{caja:'cajas',unidad:'unidades',tira:'tiras'}[m]||m||'');
 const hora=t=>new Date(t).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});
 // «9,75» y «9.75» son lo mismo. En importes, «1.500» son mil quinientos.
 function numero(t,importe=false){
  let s=String(t??'').replace(/[\s$]/g,'');if(!s)return null;
  if(s.includes(','))s=s.replace(/\./g,'').replace(',','.');
  else if(importe&&/^\d{1,3}(\.\d{3})+$/.test(s))s=s.replace(/\./g,'');
  return /^\d+(\.\d+)?$/.test(s)?Number(s):NaN;
 }
 const escribir=n=>n==null?'':String(Number(n)).replace('.',',');
 // El año escrito con dos cifras («26» queda «0026») es de este siglo. Si la fecha es rara se avisa, pero nunca frena el guardado.
 function cuidarFecha(input,atras,adelante){
  const nota=document.createElement('small');nota.className='op-ojo';input.after(nota);
  const ver=()=>{const v=input.value,dias=v?Math.round((new Date(v)-new Date(hoyArg()))/864e5):0;nota.textContent=dias<-atras||dias>adelante?'Ojo: es del '+fmtDate(v)+'. Si está bien, guardala igual.':'';};
  input.addEventListener('change',()=>{if(/^00\d\d-/.test(input.value)){input.value='20'+input.value.slice(2);input.dispatchEvent(new Event('input',{bubbles:true}));}ver();});
  ver();return ver;
 }
 async function rpc(nombre,args={}){
  const r=await RepartoRed.pedir(sb.rpc(nombre,args));
  if(r.error)throw Object.assign(Error(r.error.message||'No se pudo completar'),{code:r.error.code});
  return r.data;
 }
 // Si la base contestó, no se guardó nada. Si no hubo respuesta, puede haberse guardado.
 const contesto=e=>/^(PGRST\d+|[0-9A-Z]{5})$/.test(e.code||'')&&!/^(08|53|57)/.test(e.code);

 // ── Envíos sin confirmar: se reintenta el mismo, con el mismo identificador ──
 const llave=m=>'op-pendiente:'+state.who+':'+m;
 const pendiente=m=>{try{return JSON.parse(localStorage.getItem(llave(m)))}catch{return null}};
 const olvidar=m=>localStorage.removeItem(llave(m));
 async function guardar(modulo,texto,fn,args){
  const k=llave(modulo),previo=pendiente(modulo);
  if(previo&&previo.args.p?.id!==args.p?.id)throw Error('Hay un envío sin confirmar. Cerrá esta ventana y tocá «Reintentar» primero.');
  localStorage.setItem(k,JSON.stringify({texto,fn,args}));
  try{const r=await rpc(fn,args);localStorage.removeItem(k);return r;}
  catch(e){
   if(contesto(e)){localStorage.removeItem(k);throw e;}
   throw Object.assign(Error('No hubo respuesta. Tocá de nuevo para reintentar: no se va a duplicar.'),{incierto:true});
  }
 }
 function avisoPendiente(m){
  const p=pendiente(m);
  return p?'<div class="op-aviso" role="alert"><span><b>Sin confirmar:</b> '+esc(p.texto)+'</span><button type="button" class="op-btn op-fuerte" data-op="reintentar">Reintentar</button></div>':'';
 }

 // ── Piezas de pantalla ──
 const boton=(op,texto,extra='',clase='')=>'<button type="button" class="op-btn '+clase+'" data-op="'+op+'" '+extra+'>'+texto+'</button>';
 const cabeza=(titulo,ayuda,accion='')=>'<div class="op-cabeza"><div><h2>'+titulo+'</h2><p>'+ayuda+'</p></div>'+accion+'</div>';
 const vacio=t=>'<p class="op-vacio">'+t+'</p>';
 const campo=(texto,control,clase='')=>'<label class="op-campo '+clase+'"><span>'+texto+'</span>'+control+'</label>';
 const medidas=(sel,nombre='medida')=>'<select name="'+nombre+'" aria-label="Medida">'+MEDIDAS.map(m=>'<option'+(m===sel?' selected':'')+'>'+m+'</option>').join('')+'</select>';
 const productos=()=>(state.products||[]).filter(p=>p.act);
 const medidaDe=n=>{const u=(state.products||[]).find(p=>p.n===n)?.u;return MEDIDAS.includes(u)?u:'unidad'};

 function formulario({titulo,html,enviar,texto='Guardar',alCerrar}){
  const d=document.createElement('dialog');d.className='op-dialogo';d.setAttribute('aria-labelledby','op-titulo');
  d.innerHTML='<form novalidate><header><h2 id="op-titulo">'+esc(titulo)+'</h2><button type="button" class="op-cerrar" data-cerrar aria-label="Cerrar">'+mIco('x')+'</button></header><div class="op-cuerpo">'+html+
   '</div><footer><p class="op-error" role="alert"></p><button type="submit" class="op-btn op-fuerte op-ancho">'+esc(texto)+'</button></footer></form>';
  const f=d.firstChild,error=f.querySelector('.op-error'),ok=f.querySelector('[type=submit]');let tocado=false,ocupado=false;
  const cerrar=()=>{if(ocupado||tocado&&!confirm('¿Cerrar sin guardar?'))return;d.close();};
  f.addEventListener('input',()=>{tocado=true;error.textContent=''});
  d.addEventListener('cancel',e=>{e.preventDefault();cerrar()});
  d.addEventListener('close',()=>{d.remove();alCerrar?.()});
  f.addEventListener('click',e=>{if(e.target.closest('[data-cerrar]'))cerrar()});
  f.addEventListener('submit',async e=>{
   e.preventDefault();if(ocupado)return;ocupado=true;error.textContent='';
   const quien=state.who,previos=[...f.elements].filter(x=>!x.disabled),t=ok.textContent;
   // Los datos se leen antes de bloquear los campos.
   let tarea;try{tarea=enviar(f)}catch(err){tarea=Promise.reject(err)}
   previos.forEach(x=>x.disabled=true);ok.textContent='Guardando…';
   try{await tarea;ocupado=false;if(quien===state.who)toast('Guardado');d.close();}
   catch(err){ocupado=false;previos.forEach(x=>x.disabled=false);ok.textContent=t;error.textContent=err.message||'No se pudo guardar.';}
  });
  document.body.append(d);d.showModal();
  return {d,f,error:t=>{error.textContent=t},toco:()=>{tocado=true}};
 }
 // Campo con lista para elegir. `opciones(texto)` devuelve [{v,t?}]. Con `libre`, Enter respeta lo escrito.
 function buscador(input,opciones,elegir,{libre=false}={}){
  const caja=document.createElement('div');caja.className='op-opciones';caja.hidden=true;input.after(caja);input.autocomplete='off';
  const pintar=()=>{
   const l=opciones(clave(input.value)).slice(0,30);
   caja.innerHTML=l.map(o=>'<button type="button" data-v="'+esc(o.v)+'">'+esc(o.v)+(o.t?'<small>'+esc(o.t)+'</small>':'')+'</button>').join('');caja.hidden=!l.length;
  };
  input.addEventListener('input',pintar);input.addEventListener('focus',pintar);
  input.addEventListener('blur',()=>setTimeout(()=>{caja.hidden=true},180));
  caja.addEventListener('pointerdown',e=>e.preventDefault());
  caja.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;e.preventDefault();input.value=b.dataset.v;caja.hidden=true;input.dispatchEvent(new Event('change',{bubbles:true}));elegir?.(b.dataset.v);});
  input.addEventListener('keydown',e=>{
   const bs=[...caja.children],i=caja.hidden?-1:bs.findIndex(b=>b.classList.contains('op-sel'));
   if((e.key==='ArrowDown'||e.key==='ArrowUp')&&!caja.hidden&&bs.length){e.preventDefault();const n=(i+(e.key==='ArrowDown'?1:i<0?0:-1)+bs.length)%bs.length;bs[i]?.classList.remove('op-sel');bs[n].classList.add('op-sel');bs[n].scrollIntoView({block:'nearest'});return;}
   if(e.key==='Enter'){e.preventDefault();if(i>=0)bs[i].click();else if(libre){caja.hidden=true;elegir?.('');}else caja.hidden||caja.querySelector('button')?.click();}if(e.key==='Escape'&&!caja.hidden){caja.hidden=true;e.preventDefault();e.stopPropagation();}});
 }
 const buscaProducto=(input,elegir,primero)=>buscador(input,t=>{
  const l=productos().filter(p=>clave(p.n).includes(t));
  return (primero?l.sort((a,b)=>primero(b)-primero(a)):l).map(p=>({v:p.n}));
 },elegir);
 const exacto=(lista,t)=>lista.find(x=>clave(x)===clave(t));

 // ── Fotos ──
 async function reducir(file){
  if(file.type==='application/pdf'){if(file.size>10e6)throw Error('El PDF pesa más de 10 MB.');return file;}
  const img=await new Promise((ok,mal)=>{const i=new Image(),u=URL.createObjectURL(file);i.onload=()=>{URL.revokeObjectURL(u);ok(i)};i.onerror=()=>{URL.revokeObjectURL(u);mal(Error('La foto no se pudo abrir. Elegí otra.'))};i.src=u;});
  const k=Math.min(1,2000/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement('canvas');
  c.width=Math.round(img.naturalWidth*k);c.height=Math.round(img.naturalHeight*k);c.getContext('2d').drawImage(img,0,0,c.width,c.height);
  return new Promise((ok,mal)=>c.toBlob(b=>b?ok(b):mal(Error('La foto no se pudo leer.')),'image/jpeg',.82));
 }
 async function firmar(rutas){
  const faltan=rutas.filter(r=>!urls.has(r));if(!faltan.length)return;
  const r=await RepartoRed.pedir(sb.storage.from(BALDE).createSignedUrls(faltan,3600));if(r.error)throw r.error;
  for(const x of r.data||[])if(x.signedUrl){urls.set(x.path,x.signedUrl);setTimeout(()=>urls.delete(x.path),50*60e3);}
 }
 // Baja la foto entera, una sola vez, para mirarla en detalle o leerla.
 const bajadas=new Map();
 function bajar(ruta){
  if(!bajadas.has(ruta)){
   const p=RepartoRed.pedir(sb.storage.from(BALDE).download(ruta),45000).then(r=>{if(r.error)throw r.error;if(!ruta.endsWith('.pdf'))urls.set(ruta,URL.createObjectURL(r.data));return r.data;});
   bajadas.set(ruta,p);p.catch(()=>bajadas.delete(ruta));
  }
  return bajadas.get(ruta);
 }
 async function verFotos(rutas,titulo,origen){
  try{
   await firmar(rutas);const pdf=rutas.filter(r=>r.endsWith('.pdf')),img=rutas.filter(r=>!r.endsWith('.pdf'));
   if(img.length)RepartoFotos.abrir({parent:origen?.closest('dialog')||document.body,clase:'op-visor',titulo,seleccionada:img[0],origen,fotos:img.map(path=>({path,url:urls.get(path)}))});
   else if(pdf.length)window.open(urls.get(pdf[0]),'_blank','noopener');
  }catch(e){toast('No se pudo abrir la foto')}
 }
 // Maneja las fotos de un formulario. Se suben al guardar; reintentar usa las mismas rutas.
 function fotos(raiz,carpeta,id,previas=[],{pdf=false,camara=false,alAgregar,alVer,traer=firmar,textos=()=>[camara?'Cargar foto':'Sacar foto','Elegir archivo']}={}){
  const lista=previas.map(path=>({path,subida:true}));
  // Guardar espera a las fotos que todavía se están achicando: si no, se perderían sin aviso.
  let carga=Promise.resolve(),cargando=0,fallos=0;
  raiz.className='op-fotos';
  const pintar=()=>{
   const [sacar,elegir]=textos(lista.length);raiz.classList.toggle('con-fotos',lista.length>0);
   raiz.innerHTML='<div class="op-tiras">'+lista.map((x,i)=>'<span class="op-foto">'+(alVer?'<button type="button" class="op-mirar" data-ver="'+i+'" aria-label="Ver hoja '+(i+1)+'">':'')+(x.path.endsWith('.pdf')?'<b>PDF</b>':x.ver||urls.get(x.path)?'<img alt="Foto '+(i+1)+'" src="'+esc(x.ver||urls.get(x.path))+'">':'<b>Foto</b>')+(alVer?'</button>':'')+
    '<button type="button" data-quitar="'+i+'" aria-label="Quitar foto '+(i+1)+'">'+mIco('x','ico-sm')+'</button></span>').join('')+(cargando?'<span class="op-foto"><b>Cargando…</b></span>':'')+'</div><div class="op-fila">'+
    '<label class="op-btn">'+mIco(camara?'image':'smartphone','ico-sm')+sacar+'<input type="file" accept="image/*" capture="environment" hidden></label>'+
    (camara?'':'<label class="op-btn">'+mIco('image','ico-sm')+elegir+'<input type="file" accept="image/*'+(pdf?',application/pdf':'')+'" multiple hidden></label>')+'</div>';
  };
  if(alVer)raiz.addEventListener('click',e=>{const b=e.target.closest('[data-ver]');if(b)alVer(lista[b.dataset.ver],b);});
  raiz.addEventListener('click',e=>{const b=e.target.closest('[data-quitar]');if(b&&!b.disabled){lista.splice(+b.dataset.quitar,1);pintar();raiz.dispatchEvent(new Event('input',{bubbles:true}));}});
  raiz.addEventListener('change',e=>{
   if(e.target.type!=='file')return;e.stopPropagation();
   const archivos=[...e.target.files];if(!archivos.length)return;
   cargando++;pintar();
   carga=Promise.all([carga,agregar(archivos).finally(()=>{cargando--;pintar();})]);
  });
  async function agregar(archivos){
   for(const file of archivos){
    if(lista.length>=10){toast('Hasta 10 fotos');break;}
    try{
     const blob=await reducir(file),h=[...new Uint8Array(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()))].map(x=>x.toString(16).padStart(2,'0')).join('');
     if(lista.some(x=>x.huella===h)){toast('Esa foto ya está');continue;}
     const x={path:carpeta+'/'+id+'/'+crypto.randomUUID()+(blob.type==='application/pdf'?'.pdf':'.jpg'),blob,huella:h,ver:blob.type==='application/pdf'?'':URL.createObjectURL(blob)};
     lista.push(x);pintar();raiz.dispatchEvent(new Event('input',{bubbles:true}));alAgregar?.(x);
    }catch(err){fallos++;toast(err.message)}
   }
  }
  pintar();
  if(previas.length)traer(previas).then(pintar).catch(()=>{});
  return {lista,huellas:()=>lista.map(x=>x.huella).filter(Boolean),async subir(){
   const antes=fallos;await carga;if(fallos>antes)throw Error('No se pudo leer la foto. Cargala de nuevo o guardá sin foto.');
   for(const x of lista)if(!x.subida){
    const r=await RepartoRed.pedir(sb.storage.from(BALDE).upload(x.path,x.blob,{contentType:x.blob.type}),45000).catch(()=>({error:{message:'sin respuesta'}}));
    if(r.error&&!/already exists/i.test(r.error.message||''))throw Error('No se pudo subir la foto. Revisá la señal y reintentá.');
    x.subida=true;if(x.ver)urls.set(x.path,x.ver); // para verla después no hace falta bajarla
   }
   return lista.map(x=>x.path);
  }};
 }

 // ── Módulos ──
 function registrar(tab,m){
  modulos[tab]={estado:{},error:'',...m};
  const raiz=$('tab-'+tab);
  raiz.addEventListener('click',async e=>{
   const b=e.target.closest('[data-op]');if(!b||b.disabled||!permitido(tab))return;
   const op=b.dataset.op;
   if(op==='actualizar')return cargar(tab);
   if(op==='reintentar'){
    const p=pendiente(tab);if(!p)return pintar(tab);b.disabled=true;
    try{await guardar(tab,p.texto,p.fn,p.args);toast('Guardado');if(tab==='retiros'||!TABS.includes(tab))reload();}catch(err){toast(err.message);}
    return cargar(tab);
   }
   try{await m.accion?.(op,b);}catch(err){toast(err.message)}
  });
 }
 function pintar(tab){
  const m=modulos[tab],raiz=$('tab-'+tab);if(!m||activeTab!==tab)return;
  // Un módulo puede dibujar su propia pantalla; si contesta «false», va la de siempre.
  if(m.dibujar&&m.dibujar(raiz,m.estado,m)!==false)return;
  raiz.innerHTML='<section class="op">'+avisoPendiente(tab)+(m.error?'<div class="op-aviso" role="alert"><span>'+esc(m.error)+'</span>'+boton('actualizar','Reintentar')+'</div>':'')+m.pintar(m.estado)+'</section>';
  m.despues?.(raiz,m.estado);
 }
 async function cargar(tab){
  const m=modulos[tab],quien=state.who;if(!m||!permitido(tab))return;
  const n=m.turno=(m.turno||0)+1;
  try{const r=await m.leer(m.estado);if(n!==m.turno||quien!==state.who)return;Object.assign(m.estado,r,{listo:true});m.error='';}
  catch(e){if(n!==m.turno||quien!==state.who)return;m.error='No se pudo actualizar. '+(contesto(e)?e.message:'Revisá la señal.');}
  pintar(tab);
 }
 let visto=null;
 function abrir(tab){if(visto!==tab)dejar();visto=tab;pintar(tab);const m=modulos[tab];m.abrir?m.abrir():cargar(tab);}
 function dejar(){if(visto)modulos[visto].dejar?.();visto=null;}
 let usuario=null;
 window.addEventListener('marcial-permisos',()=>{
  if(usuario===state.who)return;usuario=state.who;urls.clear();bajadas.clear();
  document.querySelectorAll('dialog.op-dialogo').forEach(d=>d.close());
  for(const m of Object.values(modulos)){m.estado={};m.error='';m.turno=(m.turno||0)+1;}
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&modulos[activeTab]&&!modulos[activeTab].enVivo?.()&&!document.querySelector('dialog.op-dialogo'))cargar(activeTab)});
 window.Operacion={TABS,estado:t=>modulos[t].estado,fallo:t=>modulos[t].error,pendiente,cuidarFecha,bajar,enlace:r=>urls.get(r)||'',MEDIDAS,permitido,abrir,dejar,avisoPendiente,olvidar,cargar,pintar,registrar,rpc,guardar,formulario,buscador,buscaProducto,fotos,verFotos,esc,clave,numero,escribir,plata,cant,conMedida,hora,boton,cabeza,vacio,campo,medidas,medidaDe,productos,exacto};

})();
