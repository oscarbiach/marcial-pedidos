// Inicio y directorio del equipo. Las tarjetas usan los mismos destinos que la navegación.
(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const root=$('tab-inicio');
 const perfiles=new Set();
 let actualizando;
 function directorio(){
   if(actualizando)return actualizando;
   actualizando=(async()=>{
     const {data,error}=await sb.rpc('equipo_directorio');
     if(error||!Array.isArray(data)||!data.length||data.some(u=>typeof u?.nombre!=='string'))return;
     perfiles.clear();
     for(const u of data)if(u.nueva)perfiles.add(u.nombre);
     VENDEDORES.splice(0,VENDEDORES.length,...data.map(u=>u.nombre));
     const selector=$('whoPick'),instalar=selector.querySelector('.link-instalar');
     for(const b of selector.querySelectorAll('.menu-btn')){
       if(b.dataset.nuevo)b.remove();
       else b.hidden=!VENDEDORES.includes(b.textContent.trim());
     }
     for(const nombre of perfiles){
       const b=document.createElement('button');
       b.type='button';b.className='menu-btn';b.dataset.nuevo='1';
       b.innerHTML=mIco('user');b.append(nombre);b.onclick=()=>pickWho(nombre);
       selector.insertBefore(b,instalar);
     }
   })().catch(()=>{}).finally(()=>actualizando=null);
   return actualizando;
 }
 function icono(nombre){
   return mIco(nombre,'ico-sm');
 }
 const marca=document.querySelector('#appShell>header .hdr-marca');
 marca.setAttribute('role','button');marca.setAttribute('aria-label','Volver al inicio');
 marca.title='Volver al inicio';marca.tabIndex=0;
 marca.onclick=()=>goTab('inicio');
 marca.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();marca.click();}};
 const inicio=$('inicio-btn');
 inicio.innerHTML=icono('layout-dashboard')+'<span>Inicio</span>';
 inicio.onclick=()=>goTab('inicio');
 const modulos=[
  ['cargar','Cargar pedido','Nuevo pedido','plus'],
  ['pedidos','Pedidos','Buscar y organizar','shopping-cart'],
  ['reparto','Reparto','Preparación y entregas','truck'],
  ['clientes','Clientes','A quién escribirle y quién espera respuesta','users'],
  ['mapa','Mapa','Ubicaciones y rutas','map-pin'],
  ['tareas','Tareas','Lo que hay que hacer','clipboard-list'],
  ['feteo','Feteo','Pedidos de feteo y pesos','scissors'],
  ['retiros','Ventas y retiros','Anotar en la puerta','hand-coins'],
  ['compras','Compras','Facturas y remitos con foto','receipt-text'],
  ['vencimientos','Vencimientos','Lotes y fechas','calendar-clock'],
  ['alertas','Alertas','Qué sacar y qué vender ya','triangle-alert'],
  ['tarifas','Precios','Lista y bonificaciones','tag'],
  ['whatsapp','Consultar precios','Productos y mensajes','tag'],
  ['stock','Stock','Productos y existencias','boxes'],
  ['llegadas','Proveedores','Calendario de llegadas','calendar-days'],
  ['tesoreria','Tesorería','Pagos y comprobantes','wallet'],
  ['bitacora','Bitácora','Asistencia y jornadas','clock'],
  ['notas','Notas','Recordatorios del equipo','notebook-pen'],
  ['admin','Administración','Configuración y permisos','settings']
 ];
 let frame;
 function actualizar(){
   if(activeTab!=='inicio'||!state.pin)return;
   cancelAnimationFrame(frame);
   frame=requestAnimationFrame(pintar);
 }
 function pintar(){
   if(activeTab!=='inicio'||!state.pin)return;
   const nav=matchMedia('(max-width:767.98px)').matches?'bottomNav':'pcNav';
   const visible=b=>b&&!b.hidden&&b.dataset.puestoVisible!=='no'&&getComputedStyle(b).display!=='none';
   const ver=t=>visible($(nav).querySelector('[data-tab="'+t+'"]'));
   const hoy=hoyArg(),pendientes=(state.pedidos||[]).filter(p=>p.estado==='Pendiente'&&p.fecha_entrega===hoy&&!p.eliminado_en).length;
   const tes=window.Comprobantes?.permitido()?'comprobantes':window.ProveedoresPagos?.permitido()?'pagos':null;
   const permitidos=modulos.filter(([t])=>{
     if(t==='admin')return visible($('adminBtn'));
     if(t==='tesoreria')return !!tes;
     if(t==='whatsapp')return !Tarifas.permitido()&&Tarifas.puedeConsultar();
     if(t==='tarifas')return Tarifas.permitido();
     if(t==='clientes'&&bloqueadaEnCelular(t))return false;
     return ver(t);
   });
   const fecha=new Date(hoy+'T12:00:00').toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'});
   const clave=JSON.stringify([hoy,pendientes,permitidos,tes,state.who]);
   if(root.dataset.vista===clave)return;
   root.dataset.vista=clave;
   root.innerHTML='<div class="in-titulo"><div><time></time><h1>Operación diaria</h1></div></div><div class="in-principales"></div>';
   root.querySelector('time').textContent=fecha;
   const grandes=root.querySelector('.in-principales');
   const otras=document.createElement('div');otras.className='in-otras';
   const entrar=t=>t==='admin'?$('adminBtn').click():goTab(t==='tesoreria'?tes:t);
   if(ver('pedidos')&&pendientes){
     const boton=document.createElement('button');boton.type='button';
     boton.innerHTML=icono('shopping-cart')+(pendientes===1?'1 pendiente para hoy':pendientes+' pendientes para hoy');
     boton.onclick=()=>entrar('pedidos');root.firstChild.append(boton);
   }
   const n=Math.min(permitidos.length,4);
   grandes.style.setProperty('--cols',Math.max(1,n));
   if(permitidos.length>n){
     const h=document.createElement('h2');h.textContent='Módulos';root.append(h,otras);
   }
   permitidos.forEach(([tab,nombre,info,ico],i)=>{
     const b=document.createElement('button');b.type='button';b.dataset.inicio=tab;
     b.innerHTML='<span class="in-icono">'+icono(ico)+'</span>'+(i<n?'<small>0'+(i+1)+'</small>':'')+
       '<strong>'+nombre+'</strong><span class="in-info">'+info+'</span><span class="in-flecha" aria-hidden="true">›</span>';
     b.onclick=()=>entrar(tab);(i<n?grandes:otras).append(b);
   });
   if(!permitidos.length)grandes.textContent='No hay módulos disponibles para este usuario.';
 }
 const observar=new MutationObserver(actualizar);
 for(const id of ['pcNav','bottomNav','adminBtn'])observar.observe($(id),{subtree:true,attributes:true,attributeFilter:['hidden','data-puesto-visible','data-acceso','class']});
 observar.observe(document.body,{attributes:true,attributeFilter:['class']});
 window.addEventListener('resize',actualizar);
 window.addEventListener('marcial-permisos',actualizar);
 setInterval(()=>{if(!document.hidden)actualizar();},30000);
 window.InicioMarcial={actualizar,directorio,nuevo:n=>perfiles.has(n),inicial:n=>n==='Mateo'?'reparto':n==='PASILLO'?'cargar':'inicio'};
})();