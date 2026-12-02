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
   filas.set(clave(r.producto),{producto:r.producto,lista:formato(lista),precio:formato(precio),bonif:formato(r.modo==='porcentaje'?r.porcentaje:bonif,6),
    iva:String(r.iva??''),modo:r.modo||(r.porcentaje!=null&&r.objetivo==null&&r.cobrado==null?'porcentaje':'precio'),version:r.version??null,
    origen:r.tipo==='historial'?'Última venta':r.tipo==='pendiente'?'Por completar':''});
  };
  const fuentes=[...(ficha?.lineas||[])].sort((a,b)=>String(a.fecha||'').localeCompare(String(b.fecha||''))||(a.fila||0)-(b.fila||0));
  for(const tipo of ['pendiente','historial','manual'])fuentes.filter(r=>r.tipo===tipo).forEach(poner);
  (ficha?.acuerdos||[]).forEach(poner);return filas;
 }
 const etiqueta={lista:'Precio de lista',bonif:'Bonificación',precio:'Precio al cliente',iva:'IVA'};
 function celda(r,c){
  const label=escapar(etiqueta[c]+' · '+r.producto);
  const control=c==='iva'?'<select aria-label="'+label+'" data-col="iva">'+[['','Elegir'],['10.5','10,5 %'],['21','21 %']].map(([v,n])=>'<option value="'+v+'" '+(r.iva===v?'selected':'')+'>'+n+'</option>').join('')+'</select>':
    '<div class="bc-num"><span aria-hidden="true">'+(c==='bonif'?'%':'$')+'</span><input type="text" inputmode="decimal" autocomplete="off" aria-label="'+label+'" placeholder="—" data-col="'+c+'" value="'+escapar(r[c])+'"></div>';
  return '<td data-etiqueta="'+etiqueta[c]+'">'+control+'</td>';
 }
 function htmlFila(r){
  return '<tr data-clave="'+escapar(clave(r.producto))+'"><th scope="row">'+escapar(r.producto)+(r.origen?'<small>'+escapar(r.origen)+'</small>':'')+'</th>'+['lista','bonif','precio','iva'].map(c=>celda(r,c)).join('')+'</tr>';
 }
 async function montar(el,cliente){
  el.textContent='Cargando precios…';
  const actual=sesion;
  await escrituras.get(cliente);
  if(!el.isConnected||actual!==sesion)return;
  let ficha;
  try{ficha=await rpc('admin_bonif_ficha_sheet',{p_cliente:cliente});}catch{el.textContent='No se pudieron cargar los precios.';return;}
  if(!el.isConnected||actual!==sesion)return;
  if(!ficha?.edicion){el.textContent='Todavía no hay una edición de precios disponible.';return;}
  const filas=filasDe(ficha),pendientes=borradores.get(cliente)||new Map();
  borradores.set(cliente,pendientes);
  for(const [k,r] of pendientes)filas.set(k,r);
  el.innerHTML='<div class="bc-cab"><h4>Precios especiales</h4><span>Precios con IVA incluido</span></div><div class="bc-contenedor"><table class="bc-grilla"><thead><tr><th>Producto</th><th>Precio de lista</th><th>Bonificación</th><th>Precio al cliente</th><th>IVA</th></tr></thead><tbody></tbody></table></div>'+
   '<form class="bc-alta"><label><span>Producto y presentación</span><input name="producto" list="bc-opciones" maxlength="200" placeholder="Elegí o escribí un producto" autocomplete="off" required></label><datalist id="bc-opciones"></datalist><button type="submit" class="adm-btn">+ Agregar fila</button></form>'+
   '<div class="bc-pie"><span role="status"></span><button type="button" class="adm-btn primario" data-guardar>Guardar cambios</button></div>';
  if(ficha?.reglas?.length){
   const generales=document.createElement('details');generales.className='bc-generales';
   generales.innerHTML='<summary>Reglas por caja para todos los clientes</summary><ul>'+ficha.reglas.map(r=>'<li>'+escapar(r.producto)+' · '+escapar(r.cantidad)+' unidades · '+formato(r.porcentaje,6)+' %</li>').join('')+'</ul>';el.append(generales);
  }
  const tbody=el.querySelector('tbody'),alta=el.querySelector('.bc-alta'),guardar=el.querySelector('[data-guardar]'),msg=el.querySelector('[role=status]');
  tbody.innerHTML=[...filas.values()].map(htmlFila).join('');let guardando=false;
  const vacio=()=>{if(!filas.size)tbody.innerHTML='<tr class="bc-vacia"><td colspan="5">Agregá el primer producto de este cliente.</td></tr>';};
  vacio();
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
   const r={producto:nombre,lista:'',precio:'',bonif:'0',iva:'',modo:'porcentaje',version:null,origen:''};
   filas.set(k,r);pendientes.set(k,r);tbody.querySelector('.bc-vacia')?.remove();tbody.insertAdjacentHTML('beforeend',htmlFila(r));
   alta.reset();tbody.lastElementChild.querySelector('input').focus();estado();
  };
  function editar(e){
   const c=e.target.dataset.col,tr=e.target.closest('tr');if(!c||!tr||guardando)return;
   const r=filas.get(tr.dataset.clave);r[c]=e.target.value;r.op=null;
   if(c==='bonif')r.modo='porcentaje';if(c==='precio')r.modo='precio';
   const lista=numero(r.lista),precio=numero(r.precio),bonif=numero(r.bonif);
   if(c!=='iva'){
    const porBonif=r.modo==='porcentaje',destino=porBonif?'precio':'bonif',base=porBonif?bonif:precio;
    r[destino]=lista>0&&Number.isFinite(base)?formato(porBonif?lista*(1-bonif/100):100*(1-precio/lista),porBonif?2:6):'';
    tr.querySelector('[data-col="'+destino+'"]').value=r[destino];
   }
   pendientes.set(tr.dataset.clave,r);tr.classList.add('bc-modificada');estado();
  }
  tbody.oninput=editar;
  function validar(r){
   const lista=numero(r.lista),precio=numero(r.precio),bonif=numero(r.bonif);
   if(lista!=null&&(!Number.isFinite(lista)||lista<=0))return ['lista','Revisá el precio de lista.'];
   if(r.modo==='precio'&&lista==null)return ['lista','Ingresá el precio de lista para calcular la bonificación.'];
   if(lista!=null&&!r.iva)return ['iva','Elegí el IVA del producto.'];
   if(r.modo==='precio'&&(!Number.isFinite(precio)||precio<=0||Math.abs(precio*100-Math.round(precio*100))>1e-5))return ['precio','Ingresá un precio positivo con hasta dos decimales.'];
   if(r.modo==='porcentaje'&&(!Number.isFinite(bonif)||bonif<0||bonif>=100))return ['bonif','Ingresá una bonificación entre 0 y menos de 100 %.'];
  }
  guardar.onclick=async()=>{
   if(guardando||!pendientes.size)return;
   for(const [k,r] of pendientes){
    const error=validar(r);if(!error)continue;
    estado(r.producto+' · '+error[1]);tbody.querySelector('[data-clave="'+CSS.escape(k)+'"] [data-col="'+error[0]+'"]').focus();return;
   }
   guardando=true;estado('Guardando…');el.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);
   let terminar;escrituras.set(cliente,new Promise(resolve=>{terminar=resolve;}));
   let aviso='Cambios guardados.';
   try{
    for(const [k,r] of pendientes){
     if(actual!==sesion)break;
     r.op||=crypto.randomUUID();
     await rpc('admin_bonif_guardar',{p_cliente:cliente,p_gid:null,p_edicion:ficha.edicion,p_producto:r.producto,p_modo:r.modo,p_iva:Number(r.iva)||null,p_lista:numero(r.lista),p_lista_neta:false,p_valor:numero(r.modo==='precio'?r.precio:r.bonif),p_previa:r.version,p_version:r.op});
     r.version=r.op;r.op=null;r.origen='';pendientes.delete(k);
     const tr=tbody.querySelector('[data-clave="'+CSS.escape(k)+'"]');tr.classList.remove('bc-modificada');tr.querySelector('th small')?.remove();
     document.dispatchEvent(new Event('bonificacion-guardada'));
    }
   }catch(error){aviso=(error.message||'No se pudieron guardar los cambios.')+' Las filas pendientes siguen en la tabla.';}
   finally{escrituras.delete(cliente);terminar();guardando=false;el.querySelectorAll('input,select,button').forEach(x=>x.disabled=false);estado(aviso);}
  };
 }
 window.BonificacionesCliente={montar,cerrar(){sesion++;borradores.clear();}};
})();
