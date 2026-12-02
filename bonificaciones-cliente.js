/* Solo consulta: el servidor valida el rol antes de devolver cualquier dato. */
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
   const manual=filas.filter(r=>r.tipo==='manual'&&r.objetivo==null);
   const porPote=filas.filter(r=>r.tipo==='manual'&&r.objetivo!=null);
   const historial=filas.filter(r=>r.tipo==='historial');
   const pendientes=filas.filter(r=>r.tipo==='pendiente');
   return '<h4>Bonificaciones por producto</h4>'+
     (ficha.nombre?'<p class="adm-sub">'+esc(ficha.nombre)+(ficha.titular!==ficha.nombre?' · '+esc(ficha.titular):'')+'</p>':'<p>Este cliente no tiene una ficha vinculada en la planilla.</p>')+
     tabla('Papas por caja completa · todos los clientes',['Producto','Unidades por caja','Bonificación'],ficha.reglas.map(r=>[r.producto,r.cantidad,pct(r.porcentaje)]))+
     tabla('Condiciones anotadas a mano',['Producto','Bonificación'],manual.map(r=>[r.producto,pct(r.porcentaje)]))+
     tabla('Precio acordado por pote · con IVA',['Producto','Lista por pote','Precio acordado','Bonificación'],porPote.map(r=>[r.producto,dinero(r.lista),dinero(r.objetivo),pct(r.porcentaje,6)]))+
     tabla('Historial de ventas · precios unitarios con IVA',['Producto','Cantidad','Bonif. observada','Lista','Cobrado','Respaldo'],historial.map(r=>[r.producto,r.cantidad,pct(r.porcentaje),dinero(r.lista),dinero(r.cobrado),[fecha(r.fecha),r.documento,r.posterior].filter(Boolean).join(' · ')]))+
     (pendientes.length?'<details><summary>Sin porcentaje confirmado ('+pendientes.length+')</summary>'+tabla('Detalle de la planilla',['Producto','Anotación','Comprobante'],pendientes.map(r=>[r.producto,r.nota,r.documento]))+'</details>':'');
 }
 function mensaje(error){
   return error.code==='42501'?'No tenés permiso para consultar estas fichas.':'No se pudieron cargar las bonificaciones.';
 }
 async function mostrar(el,args){
   el.textContent='Cargando bonificaciones…';
   try{
     const ficha=await consultar('admin_bonif_ficha_sheet',args);
     if(el.isConnected)el.innerHTML=vista(ficha);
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
