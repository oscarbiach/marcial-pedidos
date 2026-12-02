/* Fichas comerciales privadas de Administración. */
(function(){
 'use strict';
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const dinero=v=>v==null?'—':Number(v).toLocaleString('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2});
 const fecha=v=>v?String(v).slice(0,10).split('-').reverse().join('/'):'—';
 const pct=(v,decimales=2)=>Math.abs(v).toLocaleString('es-AR',{maximumFractionDigits:decimales})+' %'+(v<0?' sobre lista':'');
 async function consultar(nombre,args){
   const {data,error}=await RepartoRed.pedir(sb.rpc(nombre,args));
   if(error)throw error;
   return data;
 }
 function tabla(titulo,columnas,filas){
   if(!filas.length)return '';
   const header=columnas.map(c=>'<th scope="col">'+esc(c)+'</th>').join('');
   const body=filas.map(f=>'<tr>'+f.map(c=>'<td>'+esc(c)+'</td>').join('')+'</tr>').join('');
   return '<h5>'+esc(titulo)+'</h5><div class="bc-scroll"><table class="bc-table"><thead><tr>'+header+'</tr></thead><tbody>'+body+'</tbody></table></div>';
 }
 function vista(ficha){
   if(!ficha)return '<p>No hay una edición cargada.</p>';
   const filas=ficha.lineas||[];
   const acuerdos=ficha.acuerdos||[];
   const editados=new Set(acuerdos.map(r=>r.clave));
   const vigentes=filas.filter(r=>!editados.has(clave(r.producto)));
   const manual=vigentes.filter(r=>r.tipo==='manual'&&r.objetivo==null);
   const porPote=vigentes.filter(r=>r.tipo==='manual'&&r.objetivo!=null);
   const historial=filas.filter(r=>r.tipo==='historial');
   const pendientes=vigentes.filter(r=>r.tipo==='pendiente');
   return '<h4>Bonificaciones por producto</h4>'+
     (ficha.nombre?'<p class="adm-sub">'+esc(ficha.nombre)+(ficha.titular!==ficha.nombre?' · '+esc(ficha.titular):'')+'</p>':'<p>Este cliente no tiene una ficha vinculada en la planilla.</p>')+
     '<div class="bc-editor"></div>'+
     tabla('Condiciones guardadas en la app',['Producto y presentación','Bonificación','Lista con IVA','Final con IVA','IVA'],acuerdos.map(r=>[r.producto,pct(r.porcentaje,6),dinero(r.lista),dinero(r.objetivo),r.iva==null?'—':pct(r.iva)]))+
     tabla('Papas por caja completa · todos los clientes',['Producto','Unidades por caja','Bonificación'],ficha.reglas.map(r=>[r.producto,r.cantidad,pct(r.porcentaje)]))+
     tabla('Condiciones anotadas a mano',['Producto','Bonificación'],manual.map(r=>[r.producto,pct(r.porcentaje)]))+
     tabla('Precio acordado por pote · con IVA',['Producto','Lista por pote','Precio acordado','Bonificación'],porPote.map(r=>[r.producto,dinero(r.lista),dinero(r.objetivo),pct(r.porcentaje,6)]))+
     tabla('Historial de ventas · precios unitarios con IVA',['Producto','Cantidad','Bonif. observada','Lista','Cobrado','Respaldo'],historial.map(r=>[r.producto,r.cantidad,pct(r.porcentaje),dinero(r.lista),dinero(r.cobrado),[fecha(r.fecha),r.documento,r.posterior].filter(Boolean).join(' · ')]))+
     (pendientes.length?'<details><summary>Sin porcentaje confirmado ('+pendientes.length+')</summary>'+tabla('Detalle de la planilla',['Producto','Anotación','Comprobante'],pendientes.map(r=>[r.producto,r.nota,r.documento]))+'</details>':'');
 }
 const clave=v=>String(v||'').trim().toLowerCase().replace(/[áéíóúü]/g,c=>c.normalize('NFD')[0]).replace(/\s+/g,' ');
 const numero=v=>v==null?'':Number(v).toLocaleString('es-AR',{useGrouping:false,maximumFractionDigits:10});
 function leerNumero(texto){
   const s=texto.trim();
   if(!s)return null;
   if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d+)?$/.test(s))return NaN;
   return Number(s.replace(/\./g,'').replace(',','.'));
 }
 function montarEditor(el,ficha,args){
   const host=el.querySelector('.bc-editor');
   const productos=new Map();
   function agregar(r){productos.set(clave(r.producto),r);}
   const ordenadas=[...ficha.lineas].sort((a,b)=>String(a.fecha).localeCompare(String(b.fecha))||a.fila-b.fila);
   for(const tipo of ['pendiente','historial','manual'])ordenadas.filter(r=>r.tipo===tipo).forEach(agregar);
   (ficha.acuerdos||[]).forEach(agregar);
   const opciones=[...productos.values()].sort((a,b)=>a.producto.localeCompare(b.producto,'es'));
   host.innerHTML=`<details><summary class="adm-btn">Editar bonificaciones y precios</summary>
     <form class="bc-form"><div class="adm-grid">
     <label class="adm-campo ancho">Producto y presentación<select name="seleccion"><option value="">Agregar producto…</option>${opciones.map(r=>'<option value="'+esc(clave(r.producto))+'">'+esc(r.producto)+'</option>').join('')}</select></label>
     <label class="adm-campo ancho" data-nuevo>Nombre y presentación<input name="producto" maxlength="200" placeholder="Ej. Crema de 10 litros, por pote"></label>
     <label class="adm-campo">Fijar por<select name="modo"><option value="precio">Precio final con IVA</option><option value="porcentaje">Bonificación en %</option></select></label>
     <label class="adm-campo">IVA del producto<select name="iva"><option value="">Elegir alícuota</option><option value="21">21 %</option><option value="10.5">10,5 %</option></select></label>
     <label class="adm-campo"><span data-lista>Precio de lista</span><input name="lista" inputmode="decimal" placeholder="0,00"></label>
     <label class="adm-campo">La lista ingresada está<select name="base"><option value="bruta">Con IVA incluido</option><option value="neta">Sin IVA</option></select></label>
     <label class="adm-campo ancho"><span data-etiqueta></span><input name="valor" inputmode="decimal" required placeholder="0,00"></label>
     </div><small data-ref></small><output aria-live="polite"></output>
     <div class="adm-acciones"><button class="adm-btn primario" type="submit">Guardar condición</button></div>
     <div role="alert"></div></form></details>`;
   const form=host.querySelector('form'), campos=form.elements;
   const origen=()=>productos.get(campos.seleccion.value);
   const aviso=form.querySelector('[role="alert"]');
   let version=null, enviando=false;
   function seleccionar(){
     const r=origen();
     form.querySelector('[data-nuevo]').hidden=!!r;
     campos.producto.required=!r;
     campos.producto.value=r?.producto||'';
     campos.modo.value=r?.modo||(r?.objetivo!=null||r?.porcentaje==null||r.porcentaje<0?'precio':'porcentaje');
     campos.base.value='bruta';
     campos.iva.value=r?.iva==null?'':String(r.iva);
     campos.lista.value=numero(r?.lista);
     campos.valor.value=numero(campos.modo.value==='precio'?r?.objetivo:r?.porcentaje);
     form.querySelector('[data-ref]').textContent=r?.lista!=null?
       'Revisá la lista de esta presentación antes de guardar.'+(r.fecha?' Referencia del '+fecha(r.fecha)+'.':''):'Usá la misma unidad, caja o pote para los dos precios.';
     actualizar();
   }
   function datos(){
     const esPrecio=campos.modo.value==='precio', neta=campos.base.value==='neta';
     const lista=leerNumero(campos.lista.value), valor=leerNumero(campos.valor.value), iva=Number(campos.iva.value)||null;
     if(valor==null||!Number.isFinite(valor)||valor<0||(!esPrecio&&valor>=100))throw Error('Revisá el valor. Para los decimales usá coma.');
     if(esPrecio&&(valor<=0||Math.abs(valor*100-Math.round(valor*100))>1e-5))throw Error('El precio final debe ser positivo y tener hasta dos decimales.');
     if(esPrecio&&lista==null||lista!=null&&(!Number.isFinite(lista)||lista<=0))throw Error('Ingresá un precio de lista positivo.');
     if(lista!=null&&!iva)throw Error('Elegí el IVA del producto.');
     const bruta=lista==null?null:Math.round((lista*(neta?1+iva/100:1)+Number.EPSILON)*100)/100;
     if(bruta!=null&&bruta<=0)throw Error('Revisá la lista con IVA.');
     const porcentaje=esPrecio?100*(1-valor/bruta):valor;
     const final=esPrecio?valor:bruta==null?null:bruta*(1-valor/100);
     return {lista,valor,iva,neta,porcentaje,final};
   }
   function actualizar(){
     const esPrecio=campos.modo.value==='precio';
     form.querySelector('[data-etiqueta]').textContent=esPrecio?'Precio final acordado con IVA':'Bonificación (%)';
     form.querySelector('[data-lista]').textContent=esPrecio?'Precio de lista':'Precio de lista (opcional)';
     const salida=form.querySelector('output');
     try{
       const d=datos();
       salida.textContent=pct(d.porcentaje,6)+(d.final==null?'':' · Final con IVA '+dinero(d.final));
     }catch(error){salida.textContent=campos.valor.value?error.message:'';}
   }
   campos.seleccion.addEventListener('change',seleccionar);
   campos.modo.addEventListener('change',()=>{
     const previo=form.querySelector('output').dataset;
     campos.valor.value=campos.modo.value==='precio'?(previo.final||''):(previo.porcentaje||'');
     refrescar();
   });
   function refrescar(){
     actualizar();
     const salida=form.querySelector('output');
     try{const d=datos();salida.dataset.porcentaje=numero(d.porcentaje);salida.dataset.final=d.final==null?'':numero(Math.round(d.final*100)/100);}
     catch{delete salida.dataset.porcentaje;delete salida.dataset.final;}
   }
   form.addEventListener('input',e=>{
     aviso.textContent='';version=null;
     if(e.target!==campos.modo&&e.target!==campos.seleccion)refrescar();
   });
   campos.seleccion.addEventListener('change',refrescar);
   form.addEventListener('submit',async e=>{
     e.preventDefault();e.stopPropagation();
     if(enviando)return;
     const r=origen(), producto=campos.producto.value.trim();
     try{
       if(!producto)throw Error('Ingresá el producto y su presentación.');
       if(!r&&productos.has(clave(producto)))throw Error('El producto ya está en la lista. Seleccionalo para editarlo.');
       const d=datos();
       version||=crypto.randomUUID();
       enviando=true;
       for(const campo of campos)campo.disabled=true;
       aviso.textContent='Guardando…';
       await consultar('admin_bonif_guardar',{p_cliente:args.p_cliente??null,p_gid:args.p_gid??null,p_edicion:ficha.edicion,
         p_producto:producto,p_modo:campos.modo.value,p_iva:d.iva,p_lista:d.lista,p_lista_neta:d.lista!==null&&d.neta,
         p_valor:d.valor,p_previa:r?.version??null,p_version:version});
       document.dispatchEvent(new Event('bonificacion-guardada'));
       if(el.isConnected){await mostrar(el,args);const editor=el.querySelector('.bc-editor');if(editor){const ok=document.createElement('p');ok.setAttribute('role','status');ok.textContent='Condición guardada.';editor.prepend(ok);}}
     }catch(error){aviso.textContent=error.code==='42501'?mensaje(error):error.message||'No se pudo guardar. Reintentá.';}
     finally{enviando=false;for(const campo of campos)campo.disabled=false;}
   });
   seleccionar();refrescar();
 }
 function mensaje(error){
   return error.code==='42501'?'No tenés permiso para consultar estas fichas.':'No se pudieron cargar las bonificaciones.';
 }
 async function mostrar(el,args){
   el.textContent='Cargando bonificaciones…';
   try{
     const ficha=await consultar('admin_bonif_ficha_sheet',args);
     if(el.isConnected){
       el.innerHTML=vista(ficha);
       if(ficha?.edicion)montarEditor(el,ficha,args);
     }
   }catch(error){if(el.isConnected)el.textContent=mensaje(error);}
 }
 function montar(el,cliente){if(el)return mostrar(el,{p_cliente:cliente});}
 function indice(panel){
   if(!panel)return;
   let cargado=false;
   panel.addEventListener('toggle',async()=>{
     if(!panel.open||cargado)return;
     cargado=true;
     const contenido=panel.querySelector('.bc-indice');
     try{
       const fichas=await consultar('admin_bonif_fichas_indice',{});
       if(!panel.isConnected)return;
       contenido.innerHTML='<label>Ficha de la planilla <select><option value="">Elegí un cliente</option>'+fichas.map(f=>'<option value="'+esc(f.gid)+'">'+esc(f.nombre)+(f.vinculada?'':' · por vincular')+'</option>').join('')+'</select></label><div class="bc-seleccion"></div>';
       const select=contenido.querySelector('select');
       select.addEventListener('change',()=>{
         const host=contenido.querySelector('.bc-seleccion'),destino=document.createElement('section');
         host.replaceChildren(destino);
         if(select.value)mostrar(destino,{p_gid:Number(select.value)});
       });
     }catch(error){contenido.textContent=mensaje(error);cargado=false;}
   });
 }
 window.BonificacionesCliente={montar,indice};
})();
