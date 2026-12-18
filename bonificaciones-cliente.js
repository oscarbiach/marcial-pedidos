/* Acuerdos individuales. La lista y el precio del cliente se expresan con IVA. */
(function(){
 'use strict';
 const escapar=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const clave=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ');
 const formato=(n,dec=2)=>n==null||n===''||!Number.isFinite(Number(n))?'':Number(n).toLocaleString('es-AR',{minimumFractionDigits:dec===2?2:0,maximumFractionDigits:dec});
 const borradores=new Map(), escrituras=new Map();
 let sesion=0;
 function numero(valor){
  const s=valor.trim();if(!s)return null;
  if(/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(s))return Number(s.replaceAll('.','').replace(',','.'));
  return /^-?\d+\.\d{1,2}$/.test(s)?Number(s):NaN;
 }
 async function rpc(nombre,args){
  const {data,error}=await RepartoRed.pedir(sb.rpc(nombre,args));if(error)throw error;return data;
 }
 function filasDe(ficha){
  const filas=new Map(),poner=r=>{
   if(!r.producto)return;
   const lista=r.lista,precio=r.objetivo??r.cobrado??(lista!=null&&r.porcentaje!=null?lista*(1-r.porcentaje/100):null);
   const bonif=lista>0&&precio!=null?100*(1-precio/lista):r.porcentaje;
   filas.set(clave(r.producto),{producto:r.producto,costo:formato(r.costo),caja:!!r.por_caja,lista:formato(lista),precio:formato(precio),bonif:formato(r.modo==='porcentaje'?r.porcentaje:bonif,6),
    fuente:r.lista_origen,alerta:r.lista_alerta,ventaOriginal:r.lista_origen?Number(lista):null,
    iva:String(r.iva??''),modo:r.modo||(r.porcentaje!=null&&r.objetivo==null&&r.cobrado==null?'porcentaje':'precio'),version:r.version??null,
    origen:r.tipo==='historial'?'Última venta':r.tipo==='pendiente'?'Por completar':''});
  };
  const fuentes=[...(ficha?.lineas||[])].sort((a,b)=>String(a.fecha||'').localeCompare(String(b.fecha||''))||(a.fila||0)-(b.fila||0));
  for(const tipo of ['pendiente','historial','manual'])fuentes.filter(r=>r.tipo===tipo).forEach(poner);
  (ficha?.acuerdos||[]).forEach(poner);return filas;
 }
 const etiqueta={lista:'Precio de lista',bonif:'Bonificación',precio:'Precio al cliente',iva:'IVA'};
 function celda(r,c){
  const label=escapar(nombres[c]+' · '+r.producto);
  const control=c==='iva'?'<select aria-label="'+label+'" data-col="iva">'+[['','Elegir'],['10.5','10,5 %'],['21','21 %']].map(([v,n])=>'<option value="'+v+'" '+(r.iva===v?'selected':'')+'>'+n+'</option>').join('')+'</select>':
    '<div class="bc-num"><span aria-hidden="true">'+(c==='bonif'?'%':'$')+'</span><input type="text" inputmode="decimal" autocomplete="off" aria-label="'+label+'" placeholder="—" data-col="'+c+'" value="'+escapar(r[c])+'"></div>';
  return '<td data-etiqueta="'+nombres[c]+'">'+control+'</td>';
 }
 const nombres={costo:'Costo',lista:'Venta',bonif:'Bonificación',precio:'Precio final',ganancia:'Ganancia ($)',margen:'Ganancia (%)',iva:'IVA',caja:'Solo por caja'};
 const columnas=Object.keys(nombres);
 function ganancia(r,c){
  const costo=numero(r.costo),final=numero(r.precio);
  if(!Number.isFinite(costo)||!Number.isFinite(final)||c==='margen'&&!costo)return '—';
  const dif=final-costo;
  return c==='margen'?formato(dif*100/costo)+' %':'$ '+formato(dif);
 }
 function valor(r,c){
  if(c==='ganancia'||c==='margen')return ganancia(r,c);
  if(c==='caja')return r.caja?'Sí':'—';
  if(!r[c])return '—';
  return c==='iva'?r.iva.replace('.',',')+' %':c==='bonif'?r[c]+' %':'$ '+r[c];
 }
 function htmlFila(r,panel,editable){
  const cols=panel?columnas:Object.keys(etiqueta);
  const origen=r.fuente?(r.alerta?'Revisar precio':'Hoja 1 · '+r.fuente.split(' · ')[0]):r.origen||'Manual';
  const detalle=panel?'<small class="bc-origen'+(r.alerta?' bc-alerta':'')+'" title="'+escapar(r.fuente||origen)+'">'+escapar(origen)+'</small>':(r.origen?'<small>'+escapar(r.origen)+'</small>':'')+(r.caja?'<small>Por caja</small>':'');
  const acciones=editable?'<td class="bc-opciones"><button type="button" class="bc-mas" aria-label="Opciones de '+escapar(r.producto)+'" aria-haspopup="true">•••</button>'+
    '<div class="bc-menu" popover="auto">'+(r.fuente?'<small>'+escapar(r.fuente)+'</small>':'')+
    '<button type="button" data-bc-enlace class="bc-enlace">'+(r.ref?'Deshacer vínculo':r.fuente?'Cambiar producto':'Vincular a Hoja 1')+'</button>'+
    (r.ref?'':(r.fuente?'<button type="button" data-bc-accion="desvincular">Desvincular</button>':'')+
    '<button type="button" data-bc-accion="eliminar">Eliminar bonificación</button>')+'</div></td>':'';
  return '<tr data-clave="'+escapar(clave(r.producto))+'"><th scope="row">'+escapar(r.producto)+detalle+'</th>'+cols.map(c=>{
   if(editable&&c==='caja')return '<td data-etiqueta="Solo por caja"><label class="bc-switch"><input type="checkbox" data-col="caja" aria-label="Por caja · '+escapar(r.producto)+'" '+(r.caja?'checked':'')+'><span></span><b></b></label></td>';
   if(editable&&c!=='ganancia'&&c!=='margen'&&!(r.fuente&&['costo','lista','iva'].includes(c)))return celda(r,c);
   return '<td class="bc-valor" data-valor="'+c+'" data-etiqueta="'+(panel?nombres:etiqueta)[c]+'">'+escapar(valor(r,c))+'</td>';
  }).join('')+acciones+'</tr>';
 }
 const puedeEditar=()=>window.PuestosMarcial?.accionPanel('clientes.bonif')??!!window.GestionUI?.admin();
 async function montar(el,cliente,panel=false){
  const editable=panel&&puedeEditar();
  const ciclo=el.ciclo=(el.ciclo||0)+1;
  el.textContent='Cargando precios…';
  const actual=sesion;
  await escrituras.get(cliente);
  if(!el.isConnected||actual!==sesion||el.ciclo!==ciclo)return;
  let ficha;
  try{ficha=cliente==='general'?await rpc('admin_bonif_general',{}):await rpc('admin_bonif_ficha_sheet',{p_cliente:cliente});}catch{if(el.ciclo===ciclo)el.textContent='No se pudieron cargar los precios.';return;}
  if(!el.isConnected||actual!==sesion||el.ciclo!==ciclo)return;
  if(!ficha?.edicion){el.textContent='Todavía no hay una edición de precios disponible.';return;}
  const filas=filasDe(ficha),pendientes=editable&&borradores.get(cliente)||new Map();
  if(editable)borradores.set(cliente,pendientes);
  for(const [k,r] of pendientes)filas.set(k,r);
  const cols=panel?nombres:etiqueta;
  el.innerHTML='<div class="bc-cab"><h4>'+(panel?'Precios y bonificaciones':'Precios especiales')+'</h4>'+(editable?'':'<span>Solo lectura</span>')+'</div><div class="bc-contenedor"><table class="bc-grilla"><thead><tr><th>Producto</th>'+Object.values(cols).map(n=>'<th>'+n+'</th>').join('')+(editable?'<th aria-label="Opciones"></th>':'')+'</tr></thead><tbody></tbody></table></div><p class="bc-sin-resultados" hidden>Sin coincidencias para ese producto.</p>'+(editable?
   '<form class="bc-alta" hidden><label><span>Producto manual y presentación</span><input name="producto" list="bc-opciones" maxlength="200" placeholder="Elegí o escribí un producto" autocomplete="off" required></label><datalist id="bc-opciones"></datalist><button type="submit" class="adm-btn">Agregar manualmente</button></form>'+
   '<div class="bc-pie"><span role="status"></span><button type="button" class="adm-btn primario" data-guardar>Guardar cambios</button></div>':'');
  if(editable)el.querySelector('.bc-contenedor').insertAdjacentHTML('beforebegin','<p class="bc-ayuda">Activá «Solo por caja» si el descuento requiere comprar la caja completa. El precio sigue expresado en la medida indicada.</p>');
  if(ficha?.reglas?.length){
   const generales=document.createElement('details');generales.className='bc-generales';
   generales.innerHTML='<summary>Reglas por caja para todos los clientes</summary><ul>'+ficha.reglas.map(r=>'<li>'+escapar(r.producto)+' · '+escapar(r.cantidad)+' unidades · '+formato(r.porcentaje,6)+' %</li>').join('')+'</ul>';el.append(generales);
  }
  const tbody=el.querySelector('tbody'),alta=el.querySelector('.bc-alta'),guardar=el.querySelector('[data-guardar]'),msg=el.querySelector('[role=status]');
  tbody.innerHTML=[...filas.values()].map(r=>htmlFila(r,panel,editable)).join('');let guardando=false;
  const vacio=()=>{if(!filas.size)tbody.innerHTML='<tr class="bc-vacia"><td colspan="'+(1+Object.keys(cols).length+Number(editable))+'">'+(editable?'Agregá el primer producto.':'Sin precios registrados.')+'</td></tr>';};
  vacio();
  el.actualizarLista=null;
  if([...filas.values()].some(r=>r.fuente)){
   const info=document.createElement('span');info.className='bc-sincro';el.querySelector('.bc-cab').append(info);
   let fecha='',consultando=false;
   el.actualizarLista=async()=>{
    if(consultando||!el.isConnected||el.ciclo!==ciclo||actual!==sesion)return;
    consultando=true;
    try{
     const ts=await rpc('admin_bonif_estado_lista',{});
     if(!ts||!Number.isFinite(Date.parse(ts)))throw Error();
     if(actual!==sesion||!el.isConnected||el.ciclo!==ciclo)return;
     const hora=new Date(ts).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'});
     const demorada=Date.now()-Date.parse(ts)>12*60000;
     info.textContent=(demorada?'Lista demorada · ':'Hoja 1 · ')+hora;
     info.classList.toggle('bc-alerta',demorada);
     if(fecha&&fecha!==ts){
      if(el.querySelector("dialog")||pendientes.size||el.contains(document.activeElement)||alta?.elements.producto.value||escrituras.has(cliente)){
       info.textContent+=' · Actualización pendiente';return;
      }
      const filtro=el.closest('#adm-bonificaciones')?.querySelector('.bc-buscar label:last-child input');
      await montar(el,cliente,panel);
      filtro?.dispatchEvent(new Event('input'));return;
     }
     fecha=ts;
    }catch{info.textContent='Sin conexión con la lista';info.classList.add('bc-alerta');}
    finally{consultando=false;}
   };
   el.actualizarLista();
  }
  if(!editable)return;
  const opciones=el.querySelector('datalist');
  opciones.innerHTML=(state.products||[]).filter(p=>p.act!==false&&p.n).map(p=>'<option value="'+escapar(p.n)+'"></option>').join('');
  function estado(texto){
   guardar.disabled=guardando||!pendientes.size;
   msg.textContent=texto??(pendientes.size===1?'1 fila sin guardar':pendientes.size?pendientes.size+' filas sin guardar':'');
  }
  estado();
  const limpiarFiltro=()=>{
   const input=el.closest('#adm-bonificaciones').querySelector('.bc-buscar label:last-child input');
   if(input.value){input.value='';input.dispatchEvent(new Event('input'));}
  };
  const crear=document.createElement('button');
  crear.type='button';crear.className='adm-btn primario bc-desde';crear.textContent='+ Agregar producto';
  el.querySelector('.bc-cab').prepend(crear);
  crear.onclick=()=>elegirFuente();
  async function gestionar(r,accion,datos={}){
   if(guardando||!puedeEditar())return false;
   const k=clave(r.producto),borrar=accion==='eliminar',cambiar=accion==='cambiar';
   const titulo=el.closest('.bc-hoja').querySelector('h3').textContent;
   if(!cambiar&&!confirm(borrar?'¿Eliminar la bonificación de «'+r.producto+'» para '+titulo+'? Se quitará solo de este grupo. El producto seguirá en la lista.':
    '¿Desvincular «'+r.producto+'» de la hoja 1? Se conservan los precios actuales y vas a poder editarlos manualmente.'))return false;
   guardando=true;estado('Guardando…');
   const version=crypto.randomUUID();
   const controles=[...el.querySelectorAll('input,select,button')].filter(x=>!x.disabled);
   controles.forEach(x=>x.disabled=true);
   let terminar;escrituras.set(cliente,new Promise(resolve=>{terminar=resolve;}));
   try{
    if(!r.nueva)await rpc('admin_bonif_gestionar',{p_cliente:cliente==='general'?null:cliente,p_edicion:ficha.edicion,
     p_producto:r.producto,p_previa:r.version,p_version:version,p_accion:accion,...datos});
    if(actual!==sesion)return false;
    if(borrar||cambiar)pendientes.delete(k);
    else if(pendientes.has(k))Object.assign(r,{version,fuente:null,alerta:false,ventaOriginal:null,op:null});
    if(!r.nueva)document.dispatchEvent(new CustomEvent('bonificacion-guardada',{detail:cliente}));
   }catch(error){
    const texto=error.message||'No se pudo guardar el cambio.';
    estado(texto);const nota=el.querySelector('dialog [role=status]');if(nota)nota.textContent=texto;
    return false;
   }finally{
    escrituras.delete(cliente);terminar();guardando=false;controles.forEach(x=>x.disabled=false);guardar.disabled=!pendientes.size;
   }
   if(el.isConnected&&actual===sesion){
    limpiarFiltro();
    await montar(el,cliente,panel);
    const nota=el.querySelector('.bc-pie [role=status]');
    if(nota&&!pendientes.size)nota.textContent=borrar?'Bonificación eliminada.':cambiar?'Producto reemplazado.':'Producto desvinculado. Los precios se editan manualmente.';
   }
   return true;
  }
  tbody.onclick=e=>{
   const mas=e.target.closest('.bc-mas');
   if(mas){
    const menu=mas.nextElementSibling,rect=mas.getBoundingClientRect();
    menu.showPopover();
    menu.style.left=Math.max(8,rect.right-menu.offsetWidth)+'px';
    menu.style.top=Math.max(8,rect.bottom+menu.offsetHeight+8<innerHeight?rect.bottom+4:rect.top-menu.offsetHeight-4)+'px';
    menu.querySelector('button').focus({preventScroll:true});return;
   }
   if(e.target.closest('.bc-menu button'))e.target.closest('.bc-menu').hidePopover();
   const accion=e.target.closest('[data-bc-accion]');
   if(accion){gestionar(filas.get(accion.closest('tr').dataset.clave),accion.dataset.bcAccion);return;}
   const btn=e.target.closest('[data-bc-enlace]');if(!btn||guardando)return;
   const tr=btn.closest('tr'),k=tr.dataset.clave,r=filas.get(k);
   if(!r.ref){elegirFuente(r);return;}
   if(r.anterior){
    filas.set(k,r.anterior);
    if(r.estabaPendiente)pendientes.set(k,r.anterior);else pendientes.delete(k);
    tr.outerHTML=htmlFila(r.anterior,true,true);
   }else{
    filas.delete(k);pendientes.delete(k);tr.remove();vacio();
   }
   estado();
  };
  async function elegirFuente(base){
   if(guardando||!puedeEditar()||el.querySelector('dialog'))return;
   const dialog=document.createElement('dialog');dialog.className='bc-selector';
   dialog.setAttribute('aria-label','Vincular producto de la hoja 1');
   dialog.innerHTML='<header><div><small>HOJA 1 · LISTA DE PRECIOS</small><h3></h3></div><button type="button" class="adm-btn" aria-label="Cerrar selector">✕</button></header>'+
    '<input type="search" placeholder="Buscar por nombre, marca o código…" aria-label="Buscar producto de la hoja 1" autocomplete="off">'+
    '<small role="status">Consultando la lista…</small><div class="bc-resultados"></div>'+
    '<div class="bc-previa" hidden><b></b><span></span><label>Bonificación (%)<input type="text" inputmode="decimal"></label><div>Precio final<strong></strong></div>'+
    '<button type="button" class="adm-btn primario">Usar producto</button></div>';
   dialog.querySelector('h3').textContent=base?(base.fuente?'Cambiar ':'Vincular ')+base.producto:'Agregar producto';
   const buscador=dialog.querySelector('input'),lista=dialog.querySelector('.bc-resultados'),nota=dialog.querySelector('[role=status]');
   const previa=dialog.querySelector('.bc-previa'),porcentaje=previa.querySelector('input'),usar=previa.querySelector('button');
   porcentaje.value=base?.bonif||'0';
   dialog.querySelector('header button').onclick=()=>dialog.close();
   dialog.onkeydown=e=>e.stopPropagation();
   dialog.onclose=()=>dialog.remove();
   if(!base){
    const modos=document.createElement('div');modos.className='bc-modos';
    modos.innerHTML='<button type="button" aria-pressed="true">Hoja 1</button><button type="button" aria-pressed="false">Manual</button>';
    dialog.querySelector('header small').textContent='BONIFICACIONES';dialog.setAttribute('aria-label','Agregar producto');buscador.before(modos);dialog.append(alta);
    modos.onclick=e=>{
     const b=e.target.closest('button');if(!b)return;
     const manual=b===modos.lastElementChild;
     for(const boton of modos.children)boton.setAttribute('aria-pressed',String(boton===b));
     dialog.classList.toggle('bc-modo-manual',manual);alta.hidden=!manual;
     (manual?alta.elements.producto:buscador).focus();
    };
    dialog.onclose=()=>{alta.hidden=true;el.querySelector('.bc-pie')?.before(alta);dialog.remove();};
   }
   if(base?.fuente)usar.textContent='Guardar reemplazo';
   el.append(dialog);dialog.showModal();buscador.focus();
   let datos,seleccion;
   try{datos=await rpc('admin_bonif_catalogo',{});if(!Array.isArray(datos))throw Error();}
   catch{nota.textContent='La hoja 1 no está actualizada. Reintentá en unos minutos.';return;}
   if(!dialog.open||!dialog.isConnected)return;
   const origen=p=>[p.codigo,p.descripcion,p.medida].filter(Boolean).join(' · ');
   const indice=datos.map(p=>clave(origen(p))),repetidos=new Map();
   for(const p of datos){
    const k=clave(p.descripcion);repetidos.set(k,(repetidos.get(k)||0)+1);
   }
   function nombreFila(p){
    if(base&&!base.fuente)return base.producto;
    if(repetidos.get(clave(p.descripcion))===1)return p.descripcion;
    const sufijo=' · '+(p.codigo||'Sin código');
    return p.descripcion.slice(0,200-sufijo.length)+sufijo;
   }
   function resultados(){
    seleccion=null;previa.hidden=true;
    const palabras=clave(buscador.value).split(' '),ids=[];
    indice.forEach((s,i)=>{if(palabras.every(p=>s.includes(p)))ids.push(i);});
    nota.textContent=ids.length?(ids.length>50?'Primeros 50 de '+ids.length+' · Afiná la búsqueda':ids.length+' resultados'):'Sin resultados. Revisá el nombre o el código.';
    lista.innerHTML=ids.slice(0,50).map(i=>{
     const p=datos[i];
     return '<button type="button" data-indice="'+i+'"><span><b>'+escapar(p.descripcion)+'</b><small>'+escapar(p.codigo||'Sin código')+' · Por '+escapar(p.medida)+'</small></span><strong>$ '+formato(p.venta)+'</strong></button>';
    }).join('');lista.scrollTop=0;
   }
   const calcular=()=>{
    const n=numero(porcentaje.value),valido=Number.isFinite(n)&&n>=0&&n<100;
    usar.disabled=!valido;
    previa.querySelector('strong').textContent=valido?'$ '+formato(seleccion.venta*(1-n/100)):'Revisá el %';
   };
   porcentaje.oninput=calcular;
   lista.onclick=e=>{
    const btn=e.target.closest('button');if(!btn)return;
    const p=datos[btn.dataset.indice];
    const existente=[...filas.values()].find(r=>r.fuente===origen(p));
    if(existente||((!base||base.fuente)&&filas.has(clave(nombreFila(p)))&&filas.get(clave(nombreFila(p)))!==base)){
     previa.hidden=true;seleccion=null;
     nota.textContent=existente?'Ya está vinculado a '+existente.producto+'.':'Ya existe esa fila. Usá «Vincular» al lado del producto.';return;
    }
    seleccion=p;
    lista.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===btn)));
    previa.hidden=false;previa.querySelector('b').textContent=origen(p);
    previa.querySelector('span').textContent='Costo $ '+formato(p.costo)+' · Venta $ '+formato(p.venta)+' · IVA '+formato(p.iva,1)+' %';
    nota.textContent='Se actualizarán costo, venta e IVA. El porcentaje se conserva.';
    calcular();porcentaje.focus({preventScroll:true});porcentaje.select();
   };
   usar.onclick=()=>{
    if(!seleccion||usar.disabled||!puedeEditar())return;
    const p=seleccion,producto=nombreFila(p),k=clave(producto),n=numero(porcentaje.value);
    if(base?.fuente){
     gestionar(base,'cambiar',{p_ref:p.ref,p_porcentaje:n,p_por_caja:base.caja,p_nombre:producto});
     return;
    }
    const r={producto,costo:formato(p.costo),lista:formato(p.venta),ventaOriginal:p.venta,bonif:formato(n,6),precio:formato(p.venta*(1-n/100)),
     modo:'porcentaje',iva:String(p.iva),caja:base?.caja??(p.medida==='caja'),version:base?.version??null,ref:p.ref,fuente:origen(p),
     anterior:base,estabaPendiente:pendientes.has(k)};
    limpiarFiltro();filas.set(k,r);pendientes.set(k,r);
    const tr=tbody.querySelector('[data-clave="'+CSS.escape(k)+'"]');
    if(tr)tr.outerHTML=htmlFila(r,true,true);
    else{tbody.querySelector('.bc-vacia')?.remove();tbody.insertAdjacentHTML('beforeend',htmlFila(r,true,true));}
    dialog.close();estado('Vínculo pendiente. Tocá Guardar cambios.');
    const nueva=tbody.querySelector('[data-clave="'+CSS.escape(k)+'"]');
    nueva.classList.add('bc-modificada');nueva.scrollIntoView({block:'center'});
   };
   buscador.oninput=resultados;resultados();
  }
  alta.elements.producto.oninput=e=>e.target.setCustomValidity('');
  alta.onsubmit=e=>{
   e.preventDefault();if(guardando)return;
   const nombre=alta.elements.producto.value.trim(),k=clave(nombre);if(!k)return;
   if(filas.has(k)){alta.elements.producto.setCustomValidity('Ese producto ya tiene una fila.');alta.elements.producto.reportValidity();return;}
   alta.closest('dialog')?.close();limpiarFiltro();
   const r={nueva:true,producto:nombre,costo:'',caja:false,lista:'',precio:'',bonif:'0',iva:'',modo:'porcentaje',version:null,origen:''};
   filas.set(k,r);pendientes.set(k,r);tbody.querySelector('.bc-vacia')?.remove();tbody.insertAdjacentHTML('beforeend',htmlFila(r,true,true));
   alta.reset();tbody.lastElementChild.querySelector('input').focus();estado();
  };
  function editar(e){
   const c=e.target.dataset.col,tr=e.target.closest('tr');if(!c||!tr||guardando)return;
   const r=filas.get(tr.dataset.clave);r[c]=c==='caja'?e.target.checked:e.target.value;r.op=null;
   if(c==='bonif')r.modo='porcentaje';if(c==='precio')r.modo='precio';
   const lista=r.ventaOriginal??numero(r.lista),precio=numero(r.precio),bonif=numero(r.bonif);
   if(['lista','precio','bonif'].includes(c)){
    const porBonif=r.modo==='porcentaje',destino=porBonif?'precio':'bonif',base=porBonif?bonif:precio;
    r[destino]=lista>0&&Number.isFinite(base)?formato(porBonif?lista*(1-bonif/100):100*(1-precio/lista),porBonif?2:6):'';
    tr.querySelector('[data-col="'+destino+'"]').value=r[destino];
   }
   for(const k of ['ganancia','margen'])tr.querySelector('[data-valor="'+k+'"]').textContent=ganancia(r,k);
   pendientes.set(tr.dataset.clave,r);tr.classList.add('bc-modificada');estado();
  }
  tbody.oninput=editar;
  tbody.addEventListener('focusout',e=>{
   const c=e.target.dataset.col;
   if(!['costo','lista','precio','bonif'].includes(c))return;
   const r=filas.get(e.target.closest('tr').dataset.clave),n=numero(r[c]);
   if(Number.isFinite(n)&&Math.abs(n-Number(n.toFixed(c==='bonif'?6:2)))<1e-9)
    e.target.value=r[c]=formato(n,c==='bonif'?6:2);
  });
  function validar(r){
   const lista=r.ventaOriginal??numero(r.lista),precio=numero(r.precio),bonif=numero(r.bonif);
   const costo=numero(r.costo);
   if(costo!=null&&(!Number.isFinite(costo)||costo<0))return ['costo','Revisá el costo.'];
   if(lista!=null&&(!Number.isFinite(lista)||lista<=0))return ['lista','Revisá el precio de lista.'];
   if(r.modo==='precio'&&lista==null)return ['lista','Ingresá el precio de lista para calcular la bonificación.'];
   if(lista!=null&&!r.iva)return ['iva','Elegí el IVA del producto.'];
   if(r.modo==='precio'&&(!Number.isFinite(precio)||precio<=0||Math.abs(precio*100-Math.round(precio*100))>1e-5))return ['precio','Ingresá un precio positivo con hasta dos decimales.'];
   if(r.modo==='porcentaje'&&(!Number.isFinite(bonif)||bonif<0||bonif>=100))return ['bonif','Ingresá una bonificación entre 0 y menos de 100 %.'];
  }
  guardar.onclick=async()=>{
   if(guardando||!pendientes.size||!puedeEditar())return;
   for(const [k,r] of pendientes){
    const error=validar(r);if(!error)continue;
    const filtro=el.closest('#adm-bonificaciones')?.querySelector('.bc-buscar label:last-child input');
    if(filtro?.value){filtro.value='';filtro.dispatchEvent(new Event('input'));}
    estado(r.producto+' · '+error[1]);tbody.querySelector('[data-clave="'+CSS.escape(k)+'"] [data-col="'+error[0]+'"]').focus();return;
   }
   guardando=true;estado('Guardando…');el.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);
   let terminar;escrituras.set(cliente,new Promise(resolve=>{terminar=resolve;}));
   const primerVinculo=!el.actualizarLista&&[...pendientes.values()].some(r=>r.ref);
   let aviso='Cambios guardados.';
   try{
    for(const [k,r] of pendientes){
     if(actual!==sesion)break;
     r.op||=crypto.randomUUID();
     if(r.ref){
      await rpc('admin_bonif_vincular',{p_cliente:cliente==='general'?null:cliente,p_edicion:ficha.edicion,p_producto:r.producto,
       p_ref:r.ref,p_porcentaje:numero(r.bonif),p_por_caja:r.caja,p_previa:r.version,p_version:r.op});
      delete r.ref;delete r.anterior;
     }else await rpc('admin_bonif_panel_guardar',{p_cliente:cliente==='general'?null:cliente,p_general:cliente==='general',p_costo:numero(r.costo),p_por_caja:r.caja,p_edicion:ficha.edicion,p_producto:r.producto,p_modo:r.modo,p_iva:Number(r.iva)||null,p_lista:numero(r.lista),p_lista_neta:false,p_valor:numero(r.modo==='precio'?r.precio:r.bonif),p_previa:r.version,p_version:r.op});
     delete r.nueva;r.version=r.op;r.op=null;r.origen='';pendientes.delete(k);
     const tr=tbody.querySelector('[data-clave="'+CSS.escape(k)+'"]');tr.outerHTML=htmlFila(r,true,true);
     document.dispatchEvent(new CustomEvent('bonificacion-guardada',{detail:cliente}));
    }
   }catch(error){aviso=(error.message||'No se pudieron guardar los cambios.')+' Las filas pendientes siguen en la tabla.';}
   finally{escrituras.delete(cliente);terminar();guardando=false;el.querySelectorAll('input,select,button').forEach(x=>x.disabled=false);estado(aviso);}
    if(!pendientes.size&&primerVinculo&&el.isConnected&&actual===sesion){
     await montar(el,cliente,panel);
     const nuevoEstado=el.querySelector('.bc-pie [role=status]');if(nuevoEstado)nuevoEstado.textContent=aviso;
    }
  };
 }
 function verTodos(el,obtener,seleccionar){
  const dialog=document.createElement('dialog');
  dialog.className='bc-resumen';dialog.setAttribute('aria-label','Todas las bonificaciones');
  dialog.innerHTML='<header><div><small>ADMINISTRACIÓN</small><h2>Todas las bonificaciones</h2></div>'+
   '<button class="adm-btn" type="button" aria-label="Cerrar vista general">×</button></header>'+
   '<div class="bc-filtros"><label>Cliente<input type="search" placeholder="Nombre o dirección"></label>'+
   '<label>Producto<input type="search" placeholder="Producto, presentación o código"></label>'+
   '<button type="button" class="adm-btn">Actualizar</button></div>'+
   '<div role="status"></div><div class="bc-planilla"></div>'+
   '<small>Datos guardados · Tocá el nombre de un cliente para abrir sus bonificaciones.</small>';
  const [cerrar,recargar]=dialog.querySelectorAll('button'),[cliente,producto]=dialog.querySelectorAll('input');
  const tabla=dialog.querySelector('.bc-planilla'),estado=dialog.querySelector('[role=status]');
  const vigente=()=>dialog.open&&dialog.isConnected;
  let grupos=[],fallos=0;
  function render(){
   const q=clave(cliente.value),texto=clave(producto.value);
   let cantidad=0,total=0;
   const cuerpo=grupos.map(({c,filas})=>{
    if(!clave(c.nombre+' '+(c.direccion||'')).includes(q))return '';
    const visibles=filas.filter(r=>clave(r.producto+' '+(r.fuente||'')).includes(texto));
    if(!visibles.length)return '';
    cantidad++;total+=visibles.length;
    const nombre='<th scope="rowgroup" rowspan="'+visibles.length+'"><button type="button" data-cliente="'+escapar(c.id)+'">'+escapar(c.nombre)+' ↗</button><small>'+escapar(c.direccion)+'</small></th>';
    return '<tbody>'+visibles.map((r,i)=>'<tr>'+(i?'':nombre)+'<th scope="row">'+escapar(r.producto)+
      '<small>'+escapar(r.alerta?'Revisar · Último precio válido':r.fuente||r.origen||'Manual')+'</small></th>'+
      columnas.map(k=>'<td data-col="'+k+'" data-label="'+nombres[k]+'">'+escapar(valor(r,k))+'</td>').join('')+'</tr>').join('')+'</tbody>';
   }).join('');
   tabla.innerHTML=cuerpo?'<table><thead><tr><th>Cliente</th><th>Producto</th>'+columnas.map(k=>'<th>'+nombres[k]+'</th>').join('')+'</tr></thead>'+cuerpo+'</table>':'<p>Sin coincidencias.</p>';
   estado.textContent=cantidad+(cantidad===1?' cliente':' clientes')+' · '+total+(total===1?' producto':' productos')+
    (fallos?' · Faltan '+fallos+' fichas. Tocá Actualizar para reintentar.':'');
   tabla.scrollTop=0;
  }
  async function cargar(){
   recargar.disabled=cliente.disabled=producto.disabled=true;
   tabla.replaceChildren();estado.textContent='Cargando bonificaciones…';
   try{
    const clientes=await obtener();
    let indice=0;
    fallos=0;grupos=new Array(clientes.length);
    async function leer(){
     while(vigente()&&indice<clientes.length){
      const i=indice++,c=clientes[i];
      try{
       const ficha=await rpc('admin_bonif_ficha_sheet',{p_cliente:c.id});
       if(!ficha?.edicion)throw Error();
       grupos[i]={c,filas:[...filasDe(ficha).values()]};
      }catch{fallos++;}
     }
    }
    await Promise.all(Array.from({length:Math.min(4,clientes.length)},leer));
    if(vigente())render();
   }catch{estado.textContent='No se pudo cargar la lista. Tocá Actualizar para reintentar.';}
   finally{recargar.disabled=cliente.disabled=producto.disabled=false;}
  }
  tabla.onclick=e=>{
   const b=e.target.closest('[data-cliente]');if(!b)return;
   dialog.close();seleccionar(b.dataset.cliente);
  };
  recargar.onclick=cargar;cerrar.onclick=()=>dialog.close();
  cliente.oninput=producto.oninput=render;
  dialog.onkeydown=e=>e.stopPropagation();
  dialog.onclose=()=>dialog.remove();
  el.append(dialog);dialog.showModal();cargar();
 }
 async function abrir(el,preferido){
  const actual=sesion;
  if(el.firstChild&&el.dataset.editar===String(puedeEditar())){
   if(preferido&&preferido!==el.dataset.preferido)el.seleccionar?.(preferido);
   el.dataset.preferido=preferido||'';
   return;
  }
  el.dataset.preferido=preferido||'';
  el.dataset.editar=String(puedeEditar());
  el.innerHTML='<div class="bc-buscar"><div class="bc-vistas"><button type="button" class="adm-btn primario" data-todos>Ver todos</button><button type="button" class="adm-btn" data-general>General</button></div><label>Cliente<select aria-label="Cliente para bonificaciones"></select></label><label>Buscar en todos los clientes<input type="search" placeholder="Nombre o dirección"></label><label>Filtrar productos<input type="search" placeholder="Producto o presentación"></label></div><div class="bc-estado-hoja"></div><div class="bc-hoja"></div>';
  const lista=el.querySelector('select'),[buscar,filtrar]=el.querySelectorAll('input'),hoja=el.querySelector('.bc-hoja');
  hoja.textContent='Cargando clientes…';
  const vigente=()=>actual===sesion&&hoja.isConnected;
  let clientes,ids;
  try{
   [clientes,ids]=await Promise.all([rpc('admin_clientes_listar',{p_q:'',p_bajas:false}),rpc('admin_clientes_con_bonif',{})]);
  }catch{if(vigente()){hoja.textContent='No se pudieron cargar los clientes. Volvé a abrir Bonificaciones.';delete el.dataset.editar;}return;}
  if(!vigente())return;
  let con=new Set(ids||[]);
  const todos=clientes.filter(c=>!c.fusionado_en&&!c.eliminado_en).sort((a,b)=>a.nombre.localeCompare(b.nombre,'es'));
  const general=el.querySelector('[data-general]');
  let revision=0;
  async function actualizar(){
   const turno=++revision;
   await Promise.all([...escrituras.values()]);
   const datos=await rpc('admin_clientes_con_bonif',{});
   if(vigente()&&turno===revision){
    con=new Set(datos||[]);
    opciones(lista.value,false);
   }
   return todos.filter(c=>con.has(c.id));
  }
  el.actualizarBonif=()=>actualizar().catch(()=>{});
  function productos(){
   const q=clave(filtrar.value);let n=0;
   hoja.querySelectorAll('tbody tr[data-clave]').forEach(tr=>{tr.hidden=!tr.dataset.clave.includes(q);if(!tr.hidden)n++;});
   const aviso=hoja.querySelector('.bc-sin-resultados');if(aviso)aviso.hidden=!q||n>0;
  }
  async function elegir(esGeneral=false){
   const c=esGeneral?{id:'general',nombre:'General'}:todos.find(x=>x.id===lista.value);if(!c)return;
   general.setAttribute('aria-pressed',String(esGeneral));
   if(esGeneral)lista.selectedIndex=-1;
   filtrar.value='';
   const titulo=document.createElement('div'),contenido=document.createElement('div');
   titulo.className='bc-titulo';titulo.innerHTML='<h3>'+escapar(c.nombre)+'</h3><span>'+escapar(c.id==='general'?'Referencia general. No modifica los acuerdos individuales.':c.direccion||'')+'</span>';
   contenido.dataset.cliente=c.id;hoja.replaceChildren(titulo,contenido);el.scrollTop=0;
   await montar(contenido,c.id,true);
   if(contenido.isConnected)productos();
  }
  function opciones(id,abrirFicha=true){
   const q=clave(buscar.value);
   const visibles=todos.filter(c=>q?clave(c.nombre+' '+(c.direccion||'')).includes(q):con.has(c.id));
   lista.innerHTML=visibles.map(c=>'<option value="'+escapar(c.id)+'">'+escapar(c.nombre)+(q&&con.has(c.id)?' · Con bonificación':'')+'</option>').join('');
   lista.disabled=!visibles.length;
   if(visibles.some(c=>c.id===id))lista.value=id;
   else if(!abrirFicha)lista.selectedIndex=-1;
   if(!abrirFicha)return;
   if(!visibles.length){
    general.setAttribute('aria-pressed','false');
    hoja.textContent=q?'No hay clientes con ese nombre o dirección.':'Todavía no hay clientes con bonificación. Buscá un cliente para agregar la primera.';return;
   }
   elegir();
  }
  let timer;
  buscar.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(vigente())opciones(lista.value);},200)};
  lista.onchange=()=>{clearTimeout(timer);elegir()};
  filtrar.oninput=productos;
  hoja.addEventListener('submit',()=>{filtrar.value='';productos();});
  el.seleccionar=id=>{clearTimeout(timer);buscar.value='';opciones(id);};
  general.onclick=()=>{clearTimeout(timer);buscar.value='';opciones('',false);elegir(true);};
  el.querySelector('[data-todos]').onclick=()=>verTodos(el,actualizar,el.seleccionar);
  const estadoHoja=el.querySelector('.bc-estado-hoja');
  let anterior=null,ocupado=false;
  el.revisarAcuerdos=async()=>{
   if(!vigente()||ocupado||!el.getClientRects().length)return;
   ocupado=true;
   try{
    const info=await rpc('admin_ac_estado',{});
    if(!vigente()||!info?.fecha)return;
    const hora=new Date(info.fecha).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'});
    const atraso=Date.now()-Date.parse(info.fecha)>180000;
    estadoHoja.textContent='Clientes bonificaciones · '+(atraso?'Última sincronización ':'')+hora+
      (info.avisos?.length?' · Revisar '+info.avisos.join(' · '):'');
    estadoHoja.classList.toggle('bc-alerta',atraso||!!info.avisos?.length);
    if(anterior!==null&&anterior!==info.revision){
     const libre=()=>vigente()&&!escrituras.size&&![...borradores.values()].some(m=>m.size)&&
      !el.querySelector('dialog[open], [popover]:popover-open, input:focus, select:focus')&&!hoja.querySelector('[name=producto]')?.value;
     if(!libre())return;
     const panel=hoja.lastElementChild;
     await actualizar();
     if(!libre()||panel!==hoja.lastElementChild)return;
     if(panel?.dataset.cliente){
      await montar(panel,panel.dataset.cliente,true);
      if(panel.isConnected)productos();
     }else opciones(lista.value);
    }
    anterior=info.revision;
   }catch{if(vigente())estadoHoja.textContent='No se pudo verificar la sincronización';}
   finally{ocupado=false;}
  };
  el.revisarAcuerdos();
  opciones(preferido);
 }
 document.addEventListener('bonificacion-guardada',()=>document.getElementById('adm-bonificaciones')?.actualizarBonif?.());
 function revisarLista(){
  if(document.hidden)return;
  document.querySelectorAll('#adminPanel.open .bc-sincro,#tab-tarifas.active .bc-sincro').forEach(info=>{
   if(info.getClientRects().length)info.parentElement.parentElement.actualizarLista?.();
  });
 }
 setInterval(()=>{if(!document.hidden)document.getElementById('adm-bonificaciones')?.revisarAcuerdos?.();},25000);
 setInterval(revisarLista,60000);
 document.addEventListener('visibilitychange',revisarLista);
 window.BonificacionesCliente={montar:(el,id)=>montar(el,id),abrir,cerrar(){sesion++;borradores.clear();const panel=document.getElementById('adm-bonificaciones');if(panel){panel.seleccionar=null;panel.actualizarBonif=null;panel.revisarAcuerdos=null;panel.replaceChildren();}}};
})();
