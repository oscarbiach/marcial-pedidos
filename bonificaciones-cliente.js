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
 const nombres={costo:'Costo',lista:'Venta',bonif:'Bonificación',precio:'Precio final',ganancia:'Ganancia ($)',margen:'Ganancia (%)',iva:'IVA',caja:'Por caja'};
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
  const marca=r.fuente?'<small class="bc-vinculo'+(r.alerta?' bc-alerta':'')+'">'+(r.alerta?'Revisar · Último precio válido':'Hoja 1')+'</small>':panel?'<small class="bc-manual">Manual</small>':'';
  return '<tr data-clave="'+escapar(clave(r.producto))+'"><th scope="row">'+escapar(r.producto)+marca+(r.fuente&&panel?'<small>'+escapar(r.fuente)+'</small>':'')+(r.origen?'<small class="bc-historial">'+escapar(r.origen)+'</small>':'')+(r.caja&&!panel?'<small>Por caja</small>':'')+'</th>'+cols.map(c=>{
   if(editable&&c==='caja')return '<td data-etiqueta="Por caja"><input type="checkbox" data-col="caja" aria-label="Por caja · '+escapar(r.producto)+'" '+(r.caja?'checked':'')+'></td>';
   if(editable&&c!=='ganancia'&&c!=='margen'&&!(r.fuente&&['costo','lista','iva'].includes(c)))return celda(r,c);
   return '<td class="bc-valor" data-valor="'+c+'" data-etiqueta="'+(panel?nombres:etiqueta)[c]+'">'+escapar(valor(r,c))+'</td>';
  }).join('')+'</tr>';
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
  el.innerHTML='<div class="bc-cab"><h4>'+(panel?'Precios y bonificaciones':'Precios especiales')+'</h4><span>Precios con IVA incluido'+(editable?'':' · Solo lectura')+'</span></div><div class="bc-contenedor"><table class="bc-grilla"><thead><tr><th>Producto</th>'+Object.values(cols).map(n=>'<th>'+n+'</th>').join('')+'</tr></thead><tbody></tbody></table></div><p class="bc-sin-resultados" hidden>Sin coincidencias para ese producto.</p>'+(editable?
   '<form class="bc-alta"><label><span>Producto y presentación</span><input name="producto" list="bc-opciones" maxlength="200" placeholder="Elegí o escribí un producto" autocomplete="off" required></label><datalist id="bc-opciones"></datalist><button type="submit" class="adm-btn">+ Agregar fila</button></form>'+
   '<div class="bc-pie"><span role="status"></span><button type="button" class="adm-btn primario" data-guardar>Guardar cambios</button></div>':'');
  if(ficha?.reglas?.length){
   const generales=document.createElement('details');generales.className='bc-generales';
   generales.innerHTML='<summary>Reglas por caja para todos los clientes</summary><ul>'+ficha.reglas.map(r=>'<li>'+escapar(r.producto)+' · '+escapar(r.cantidad)+' unidades · '+formato(r.porcentaje,6)+' %</li>').join('')+'</ul>';el.append(generales);
  }
  const tbody=el.querySelector('tbody'),alta=el.querySelector('.bc-alta'),guardar=el.querySelector('[data-guardar]'),msg=el.querySelector('[role=status]');
  tbody.innerHTML=[...filas.values()].map(r=>htmlFila(r,panel,editable)).join('');let guardando=false;
  const vacio=()=>{if(!filas.size)tbody.innerHTML='<tr class="bc-vacia"><td colspan="'+(1+Object.keys(cols).length)+'">'+(editable?'Agregá el primer producto.':'Sin precios registrados.')+'</td></tr>';};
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
      if(pendientes.size||el.contains(document.activeElement)||alta?.elements.producto.value||escrituras.has(cliente)){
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
  alta.onsubmit=e=>{
   e.preventDefault();if(guardando)return;
   const nombre=alta.elements.producto.value.trim(),k=clave(nombre);if(!k)return;
   if(filas.has(k)){estado('Ese producto ya tiene una fila.');tbody.querySelector('tr[data-clave="'+CSS.escape(k)+'"] input').focus();return;}
   const r={producto:nombre,costo:'',caja:false,lista:'',precio:'',bonif:'0',iva:'',modo:'porcentaje',version:null,origen:''};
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
   let aviso='Cambios guardados.';
   try{
    for(const [k,r] of pendientes){
     if(actual!==sesion)break;
     r.op||=crypto.randomUUID();
     await rpc('admin_bonif_panel_guardar',{p_cliente:cliente==='general'?null:cliente,p_general:cliente==='general',p_costo:numero(r.costo),p_por_caja:r.caja,p_edicion:ficha.edicion,p_producto:r.producto,p_modo:r.modo,p_iva:Number(r.iva)||null,p_lista:numero(r.lista),p_lista_neta:false,p_valor:numero(r.modo==='precio'?r.precio:r.bonif),p_previa:r.version,p_version:r.op});
     r.version=r.op;r.op=null;r.origen='';pendientes.delete(k);
     const tr=tbody.querySelector('[data-clave="'+CSS.escape(k)+'"]');tr.classList.remove('bc-modificada');tr.querySelector('.bc-historial')?.remove();
     document.dispatchEvent(new CustomEvent('bonificacion-guardada',{detail:cliente}));
    }
   }catch(error){aviso=(error.message||'No se pudieron guardar los cambios.')+' Las filas pendientes siguen en la tabla.';}
   finally{escrituras.delete(cliente);terminar();guardando=false;el.querySelectorAll('input,select,button').forEach(x=>x.disabled=false);estado(aviso);}
  };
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
  el.innerHTML='<div class="bc-buscar"><label>Cliente<select aria-label="Cliente para bonificaciones"></select></label><label>Buscar cliente<input type="search" placeholder="Nombre o dirección"></label><label>Filtrar productos<input type="search" placeholder="Producto o presentación"></label></div><div class="bc-hoja"></div>';
  const lista=el.querySelector('select'),[buscar,filtrar]=el.querySelectorAll('input'),hoja=el.querySelector('.bc-hoja');
  hoja.textContent='Cargando clientes…';
  const vigente=()=>actual===sesion&&hoja.isConnected;
  let clientes,ids;
  try{
   [clientes,ids]=await Promise.all([rpc('admin_clientes_listar',{p_q:'',p_bajas:false}),rpc('admin_clientes_con_bonif',{})]);
  }catch{if(vigente()){hoja.textContent='No se pudieron cargar los clientes. Volvé a abrir Bonificaciones.';delete el.dataset.editar;}return;}
  if(!vigente())return;
  const con=new Set(ids||[]);
  const todos=[{id:'general',nombre:'General'},...clientes.filter(c=>!c.fusionado_en&&!c.eliminado_en).sort((a,b)=>Number(con.has(b.id))-Number(con.has(a.id))||a.nombre.localeCompare(b.nombre,'es'))];
  function productos(){
   const q=clave(filtrar.value);let n=0;
   hoja.querySelectorAll('tbody tr[data-clave]').forEach(tr=>{tr.hidden=!tr.dataset.clave.includes(q);if(!tr.hidden)n++;});
   const aviso=hoja.querySelector('.bc-sin-resultados');if(aviso)aviso.hidden=!q||n>0;
  }
  async function elegir(){
   const c=todos.find(x=>x.id===lista.value);if(!c)return;
   filtrar.value='';
   const titulo=document.createElement('div'),contenido=document.createElement('div');
   titulo.className='bc-titulo';titulo.innerHTML='<h3>'+escapar(c.nombre)+'</h3><span>'+escapar(c.id==='general'?'Referencia general. No modifica los acuerdos individuales.':c.direccion||'')+'</span>';
   hoja.replaceChildren(titulo,contenido);el.scrollTop=0;
   await montar(contenido,c.id,true);
   if(contenido.isConnected)productos();
  }
  function opciones(id){
   const q=clave(buscar.value);
   const visibles=todos.filter(c=>clave(c.nombre+' '+(c.direccion||'')).includes(q));
   lista.innerHTML=visibles.map(c=>'<option value="'+escapar(c.id)+'">'+escapar(c.nombre)+(con.has(c.id)?' · Con bonificación':'')+'</option>').join('');
   if(!visibles.length){hoja.textContent='No hay clientes con ese nombre o dirección.';return;}
   if(visibles.some(c=>c.id===id))lista.value=id;
   elegir();
  }
  let timer;
  buscar.oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(vigente())opciones(lista.value);},200)};
  lista.onchange=()=>{clearTimeout(timer);elegir()};
  filtrar.oninput=productos;
  hoja.addEventListener('submit',()=>{filtrar.value='';productos();});
  el.seleccionar=id=>{clearTimeout(timer);buscar.value='';opciones(id);};
  opciones(preferido||todos[1]?.id);
 }
 function revisarLista(){
  if(document.hidden)return;
  document.querySelectorAll('#adminPanel.open .bc-sincro').forEach(info=>{
   if(info.getClientRects().length)info.parentElement.parentElement.actualizarLista?.();
  });
 }
 setInterval(revisarLista,60000);
 document.addEventListener('visibilitychange',revisarLista);
 window.BonificacionesCliente={montar:(el,id)=>montar(el,id),abrir,cerrar(){sesion++;borradores.clear();const panel=document.getElementById('adm-bonificaciones');if(panel){panel.seleccionar=null;panel.replaceChildren();}}};
})();
