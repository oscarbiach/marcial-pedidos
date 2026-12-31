/* Catálogo de pedidos y notas de oficina. Los permisos se verifican también en la base. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const key=v=>String(v||'').trim().toLowerCase().replace(/[áéíóúü]/g,c=>({'á':'a','é':'e','í':'i','ó':'o','ú':'u','ü':'u'}[c])).replace(/\s+/g,' ');
 const S={who:null,epoch:0,cat:null,notes:[],aliases:{},mode:'catalogo',noteMode:'pendiente',q:'',nq:'',busy:false,catLoading:false,nLoading:false,catError:'',nError:'',channel:null};
 const admin=()=>window.PuestosMarcial?.accion?.('puestos.administrar')===true||['Oscar','Joaquin'].includes(state.who),oficina=()=>window.PuestosMarcial?.visibleTab('notas')??['Oscar','Joaquin','Thiago','PASILLO'].includes(state.who);
 const notaPermite=k=>oficina()&&window.PuestosMarcial?.permite('notas.'+k)!==false;
 async function rpc(name,args={}){const r=await RepartoRed.pedir(sb.rpc(name,args));if(r.error)throw r.error;return r.data;}
 const error=e=>e.message||'No se pudo guardar. Reintentá.';
 async function aliases(){const epoch=S.epoch;try{const data=await rpc('catalogo_aliases');if(epoch===S.epoch){S.aliases=data||{};S.aliasT=performance.now();}}catch(e){/* La carga de pedidos sigue disponible. */}}
 // Respaldo de lo que ya llega por aviso en vivo o cambia pocas veces por día.
 const RESPALDO_MS=300000,viejo=t=>performance.now()-(t??-Infinity)>=RESPALDO_MS;
 function iniciar(){
  document.body.classList.toggle('gestion-admin',admin());document.body.classList.toggle('gestion-oficina',oficina());
  if(S.who===state.who&&S.accesoNotas===oficina())return;
  const nuevaSesion=S.who!==state.who;
  S.accesoNotas=oficina();
  S.aliasT=S.notasT=undefined;S.vivo=false;S.nAgain=false;S.nq='';S.noteMode='pendiente';$('gestion-notas')?.replaceChildren();
  S.who=state.who;S.epoch++;S.cat=null;S.notes=[];S.aliases={};S.catError=S.nError='';S.busy=false;S.catLoading=S.nLoading=false;
  $('nota-ventana')?.remove();closeBell();$('gestion-modal')?.remove();if(nuevaSesion)window.AdminUI?.reiniciar();if(S.channel)sb.removeChannel(S.channel);S.channel=null;
  badge();aliases();
  if(oficina()){loadNotes();
   // SUBSCRIBED confirma el canal; el mensaje «system» confirma los cambios de la base.
   const canal=S.channel=sb.channel('notas-oficina').on('postgres_changes',{event:'*',schema:'public',table:'app_notas'},()=>loadNotes());
   canal.on('system',{},m=>{if(canal===S.channel&&m?.extension==='postgres_changes'){const volvio=!S.vivo&&m.status==='ok';S.vivo=m.status==='ok';if(volvio)loadNotes();}});
   canal.subscribe(e=>{if(canal===S.channel&&e!=='SUBSCRIBED')S.vivo=false;});}
 }
 const permisoCat=k=>window.PuestosMarcial?.accionPanel?.('productos.'+k)??admin();
 const accionesCat={'nuevo-producto':['crear'],'editar-producto':['editar'],'eliminar-producto':['eliminar'],'restaurar-producto':['restaurar'],'crear-pendiente':['crear','alias'],vincular:['alias'],descartar:['alias'],restaurar:['alias'],detectar:['detectar']};
 const camposCat={nombre:'nombre',unidad:'medidas',medidas:'medidas',alterna_unidad:'medidas',caja_en:'medidas',unidades_por_caja:'caja',activo:'activar',se_fetea:'feteado',frio:'preparacion',se_pesa:'preparacion'};
 const accionCat=a=>(accionesCat[a]||[]).every(permisoCat);
 let visitaCat=0;
 function invalidarCatalogo(){visitaCat++;S.cat=null;S.catLoading=S.catAgain=false;S.mode='catalogo';S.q='';$('gestion-productos')?.replaceChildren();}
 async function loadCat(){
  if(!(window.PuestosMarcial?.seccion('productos')??admin()))return;if(S.catLoading){S.catAgain=true;return;}const epoch=S.epoch,visita=visitaCat;S.catLoading=true;S.catError='';renderCat();
  try{const data=await rpc('catalogo_leer');if(epoch!==S.epoch||visita!==visitaCat)return;if(!data?.productos)throw Error('No llegó el catálogo. Reintentá.');S.cat=data;
   const pop=new Map(state.products.map(p=>[p.n,p.pop]));state.products=data.productos.map(p=>({...productoDeFila_(p),pop:pop.get(p.nombre)||0}));await aliases();
  }catch(e){if(epoch===S.epoch&&visita===visitaCat)S.catError=error(e);}finally{if(epoch===S.epoch&&visita===visitaCat){S.catLoading=false;renderCat();if(S.catAgain){S.catAgain=false;loadCat();}}}
 }
 async function loadNotes(){
  if(!oficina())return;if(S.nLoading){S.nAgain=true;return;}const epoch=S.epoch;S.nLoading=true;
  try{const data=await rpc('notas_leer');if(epoch!==S.epoch)return;S.notes=Array.isArray(data)?data:[];S.nError='';S.notasT=performance.now();}
  catch(e){if(epoch===S.epoch)S.nError=error(e);}finally{if(epoch===S.epoch){S.nLoading=false;badge();renderNotes();if(S.nAgain){S.nAgain=false;loadNotes();}}}
 }
 // Un renglón por módulo: las tareas propias (tareas.js), quién espera en WhatsApp (clientes.js), los vencimientos (alertas.js) y lo que falta en Feteo, solo para administradores (feteo-avisos.js). Las notas siguen una por una.
 const avisos=()=>{const t=window.Tareas?.aviso(),m=window.Clientes?.aviso(),v=window.Alertas?.aviso(),f=window.FeteoAvisos?.texto();return [t&&{rotulo:'Tareas',accion:'ver-tareas',...t},m&&{rotulo:'WhatsApp',accion:'ver-mensajes',...m},v&&{rotulo:'Vencimientos',accion:'ver-alerta',...v},f&&{tipo:'feteo',rotulo:'Feteo',accion:'ver-feteo',...f}].filter(Boolean);};
 // Quien tiene Tareas o Alertas prendido o ve los chats ve la campanita aunque no tenga las notas.
 const campana=()=>notaPermite('avisos')||!!window.Tareas?.permitido()||!!window.Clientes?.permitido()||!!window.Alertas?.permitido();
 function badge(){const b=$('notas-bell');if(!b)return;const con=notaPermite('avisos'),n=con?S.notes.filter(n=>n.estado==='pendiente'&&(!n.fecha||n.fecha<=hoyArg())).length:0,a=avisos();b.querySelector('b').textContent=n+a.length||'';b.title=[!con?'':S.nError?'Notas: no se pudo actualizar':n+' notas pendientes para hoy',...a.map(x=>x.rotulo+': '+x.titulo.toLowerCase())].filter(Boolean).join('. ')||'Notificaciones';b.setAttribute('aria-label',b.title);}
 function renderCat(){
  const root=$('gestion-productos');if(!root||!(window.PuestosMarcial?.seccion('productos')??admin()))return;
  if(!root.querySelector('.g-tools'))root.innerHTML=`<div class="g-head"><h2>Catálogo de productos</h2><button data-g="nuevo-producto" class="g-primary">+ Nuevo producto</button></div><div class="g-tools"><input id="g-buscar" type="search" placeholder="Buscar producto…" aria-label="Buscar producto"><button data-g="detectar">Detectar pendientes</button></div><div class="g-tabs"></div><div class="g-error" role="alert"></div><div class="av-listado"><div class="av-columnas"><span>Producto</span><span>Medida</span><span>Acciones</span></div><div class="g-list"></div></div>`;
  const data=S.cat||{productos:[],pendientes:[],decisiones:[]};
  root.querySelector('.g-tabs').innerHTML=[['catalogo','Todos',data.productos.filter(p=>!p.eliminado_en).length],['pendientes','Pendientes',data.pendientes.length],['descartados','Descartados',data.decisiones.filter(d=>d.estado==='descartado').length],['vinculados','Vinculados',data.decisiones.filter(d=>d.estado==='vinculado').length],['eliminados','Eliminados',data.productos.filter(p=>p.eliminado_en).length]].map(([m,t,n])=>`<button data-g="cat-modo" data-mode="${m}" aria-pressed="${S.mode===m}">${t} <b>${n}</b></button>`).join('');
  root.querySelector('.g-error').textContent=S.catError;
  const list=S.mode==='catalogo'?data.productos.filter(p=>!p.eliminado_en):S.mode==='eliminados'?data.productos.filter(p=>p.eliminado_en):S.mode==='pendientes'?data.pendientes:data.decisiones.filter(d=>d.estado===(S.mode==='descartados'?'descartado':'vinculado'));
  root.querySelector('.av-columnas span:nth-child(2)').textContent=['catalogo','eliminados'].includes(S.mode)?'Medida':'Referencia';
  root.querySelector('.g-list').innerHTML=list.filter(p=>key(p.nombre||p.texto).includes(key(S.q))).map(p=>['catalogo','eliminados'].includes(S.mode)?`<article class="g-row"><div>${p.eliminado_en||!permisoCat('editar')?'<b>'+esc(p.nombre)+'</b>':'<button class="av-producto" data-g="editar-producto" data-id="'+esc(p.id)+'">'+esc(p.nombre)+'</button>'}<span>${esc(p.unidad||'Sin medida')} ${p.se_pesa?'· Se pesa':''} ${p.activo===false?'· Inactivo':''}</span></div><div class="g-actions">${p.eliminado_en?`<button data-g="restaurar-producto" data-id="${esc(p.id)}">Restaurar</button>`:`<button data-g="editar-producto" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nombre)}" title="Editar"><svg class="ico" aria-hidden="true"><use href="marca/iconos.svg#i-pencil"/></svg></button><button class="g-danger" data-g="eliminar-producto" data-id="${esc(p.id)}" aria-label="Eliminar ${esc(p.nombre)}" title="Eliminar"><svg class="ico" aria-hidden="true"><use href="marca/iconos.svg#i-trash-2"/></svg></button>`}</div></article>`:`<article class="g-row"><div><b>${esc(p.texto)}</b><span>${S.mode==='pendientes'?`${p.usos} pedido${p.usos===1?'':'s'}${p.cliente?' · '+esc(p.cliente):''}`:p.producto?'→ '+esc(p.producto):'Descartado de pendientes'}</span></div><div class="g-actions">${S.mode==='pendientes'?`<button data-g="crear-pendiente" data-key="${esc(p.clave)}">Agregar</button><button data-g="vincular" data-key="${esc(p.clave)}">Vincular</button><button data-g="descartar" data-key="${esc(p.clave)}">Descartar</button>`:`<button data-g="restaurar" data-key="${esc(p.clave)}">Volver a pendientes</button>`}</div></article>`).join('')||`<p class="g-empty">${S.catLoading&&!S.cat?'Cargando catálogo…':S.catError&&!S.cat?'No se pudo cargar el catálogo.':'No hay productos en esta vista.'}</p>`;
  root.querySelector('[data-g="detectar"]').textContent=S.catLoading?'Buscando…':'Detectar pendientes';root.querySelectorAll('button').forEach(b=>{b.disabled=S.busy||S.catLoading;if(accionesCat[b.dataset.g])b.hidden=!accionCat(b.dataset.g);});
 }
 function noteCards(list){return list.map(n=>`<article class="g-note"><div class="g-note-top"><b>${esc(n.cliente||'Nota general')}</b>${n.fecha?`<span class="${n.fecha<hoyArg()&&n.estado==='pendiente'?'g-due':''}">${esc(fmtDate(n.fecha))}</span>`:''}</div><p>${esc(n.texto)}</p><div class="g-note-bottom"><span>${esc(n.autor)}</span><div class="g-actions"><button data-g="editar-nota" data-id="${n.id}">Editar</button><button data-g="estado-nota" data-id="${n.id}" data-state="${n.estado==='pendiente'?'resuelta':'pendiente'}">${n.estado==='pendiente'?'✓ Resolver':'Reabrir'}</button>${n.estado!=='archivada'?`<button data-g="estado-nota" data-id="${n.id}" data-state="archivada">Archivar</button>`:''}</div></div></article>`).join('');}
 // Ícono de cada clase de aviso. El color va en gestion.css.
 const AVISOS={mensaje:'message-circle',tarea:'clipboard-list',feteo:'scissors',vence:'calendar-clock',vencido:'triangle-alert',reparto:'truck',nota:'notebook-pen'};
 // La nota entera, con sus acciones, en una ventana al centro.
 function verNota(id){
  $('nota-ventana')?.remove();const v=document.createElement('div');v.id='nota-ventana';v.className='g-modal';v.dataset.id=id;v.setAttribute('role','dialog');v.setAttribute('aria-modal','true');v.setAttribute('aria-label','Nota');
  v.addEventListener('click',e=>{if(e.target===v||e.target.closest('[data-cerrar-nota]'))cerrarNota();});
  v.addEventListener('keydown',e=>{if(e.key!=='Tab')return;const els=[...v.querySelectorAll('button:not(:disabled)')].filter(b=>b.offsetParent);if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}});
  document.body.appendChild(v);renderNota();v.querySelector('button')?.focus();
 }
 function cerrarNota(){const v=$('nota-ventana');if(!v)return;const id=v.dataset.id;v.remove();($('notas-popover')?.querySelector(`[data-g="ver-nota"][data-id="${id}"]`)||$('notas-popover')?.querySelector('button')||$('notas-bell'))?.focus();}
 function renderNota(){
  const v=$('nota-ventana');if(!v)return;const n=S.notes.find(n=>n.id===v.dataset.id&&n.estado==='pendiente');if(!n||!notaPermite('avisos')){cerrarNota();return;}
  const html=`<div class="gestion g-nota-hoja"><button type="button" class="g-nota-x" data-cerrar-nota aria-label="Cerrar">✕</button>${noteCards([n])}</div>`;
  if(v._html!==html){v.innerHTML=html;v._html=html;}v.querySelectorAll('[data-g]').forEach(b=>b.disabled=S.busy);
 }
 function closeBell(focus=false){$('notas-popover')?.remove();$('notas-bell')?.setAttribute('aria-expanded','false');if(focus)$('notas-bell')?.focus();}
 function positionBell(){const panel=$('notas-popover'),bell=$('notas-bell');if(!panel||!bell)return;const r=bell.getBoundingClientRect();panel.style.top=Math.max(8,r.bottom+8)+'px';panel.style.right=Math.min(Math.max(8,innerWidth-r.right),Math.max(8,innerWidth-panel.offsetWidth-8))+'px';panel.style.maxHeight=Math.max(120,innerHeight-r.bottom-24)+'px';}
 function renderBell(){
  const panel=$('notas-popover');if(!panel)return;if(!campana()){closeBell();return;}
  const conNotas=notaPermite('avisos');
  const list=(conNotas?S.notes:[]).filter(n=>n.estado==='pendiente').sort((a,b)=>(a.fecha||'').localeCompare(b.fecha||''));
  const ico=n=>`<svg class="ico" aria-hidden="true"><use href="marca/iconos.svg#i-${n}"/></svg>`;
  const fila=(tipo,datos,rotulo,titulo,texto,fecha='',vencida=false)=>`<button class="g-aviso g-a-${tipo}" ${datos}><i>${ico(AVISOS[tipo])}</i><span><small>${esc(rotulo)}${fecha?`<em class="${vencida?'g-a-tarde':''}">${esc(fecha)}</em>`:''}</small><b>${esc(titulo)}</b><span>${esc(texto)}</span></span></button>`;
  const filas=avisos().map(a=>fila(a.tipo,`data-g="${a.accion}"`,a.rotulo,a.titulo,a.texto)).join('')+
   list.map(n=>fila('nota',`data-g="ver-nota" data-id="${n.id}"`,'Nota',n.cliente||'Nota general',n.texto,n.fecha?fmtDate(n.fecha):'',n.fecha<hoyArg())).join('');
  const html=`<div class="g-bell-head"><h2 id="g-bell-title">Notificaciones</h2><button data-g="cerrar-bell" aria-label="Cerrar notificaciones">✕</button></div><div class="g-bell-list">${conNotas&&S.nError?`<p role="alert" class="g-error">${esc(S.nError)}</p><button data-g="actualizar-notas">Reintentar</button>`:''}${filas||`<p class="g-empty">${S.nLoading?'Cargando…':conNotas&&S.nError?'':'No hay nada pendiente.'}</p>`}</div><div class="g-bell-footer">${conNotas?'<button data-g="nueva-nota">+ Nueva nota</button>':''}${window.Alertas?.permitido()?'<button data-g="ver-alerta">Ver alertas</button>':''}${window.AvisosFrente?.permitido()?'<button data-g="avisos-frente">Avisos de FRENTE</button>':''}</div>`;
  // Si no cambió nada no se vuelve a armar: así no se pierde el lugar ni se repite la animación.
  if(panel._html!==html){const arriba=panel.querySelector('.g-bell-list')?.scrollTop||0;panel.innerHTML=html;panel._html=html;panel.querySelector('.g-bell-list').scrollTop=arriba;}
  panel.querySelectorAll('[data-g="nueva-nota"]').forEach(b=>b.disabled=S.busy);positionBell();
 }
 function toggleBell(){
  if(!campana())return;if($('notas-popover')){closeBell();return;}
  const panel=document.createElement('section');panel.id='notas-popover';panel.className='gestion g-bell-popover g-abre';setTimeout(()=>panel.classList.remove('g-abre'),1200);panel.setAttribute('role','dialog');panel.setAttribute('aria-labelledby','g-bell-title');
  document.body.appendChild(panel);$('notas-bell').setAttribute('aria-expanded','true');renderBell();panel.querySelector('button').focus();loadNotes();
 }
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#notas-popover,#notas-bell,#gestion-modal,#nota-ventana'))closeBell();});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('nota-ventana')&&!$('gestion-modal')){cerrarNota();e.stopPropagation();return;}if(e.key==='Escape'&&$('notas-popover')&&!$('gestion-modal')){closeBell(true);e.stopPropagation();}});
 window.addEventListener('resize',positionBell);window.addEventListener('scroll',positionBell,true);
 function renderNotes(){
  renderBell();renderNota();
  const root=$('gestion-notas');if(!root||!oficina())return;
  if(!root.querySelector('.g-tools'))root.innerHTML=`<div class="g-head"><h2>Notas</h2><button data-g="nueva-nota" class="g-primary">+ Nueva nota</button></div><div class="g-tools"><input id="g-notas-buscar" type="search" placeholder="Buscar cliente o nota…" aria-label="Buscar notas"><button data-g="actualizar-notas" aria-label="Actualizar notas">↻</button></div><div class="g-tabs"></div><div class="g-error" role="alert"></div><div class="g-list"></div>`;
  root.querySelector('.g-tabs').innerHTML=[['pendiente','Pendientes'],['resuelta','Resueltas'],['archivada','Archivadas']].map(([m,t])=>`<button data-g="nota-modo" data-mode="${m}" aria-pressed="${S.noteMode===m}">${t} <b>${S.notes.filter(n=>n.estado===m).length}</b></button>`).join('');
  root.querySelector('.g-error').textContent=S.nError;
  const list=S.notes.filter(n=>n.estado===S.noteMode&&key(n.cliente+' '+n.texto).includes(key(S.nq)));
  root.querySelector('.g-list').innerHTML=noteCards(list)||'<p class="g-empty">No hay notas en esta vista.</p>';
  root.querySelectorAll('button').forEach(b=>b.disabled=S.busy);
 }
 function modal(title,html,save){
  $('gestion-modal')?.remove();const origin=document.activeElement,v=document.createElement('div');v.id='gestion-modal';v.className='g-modal';v.setAttribute('role','dialog');v.setAttribute('aria-modal','true');v.setAttribute('aria-labelledby','g-modal-title');
  v.innerHTML=`<form class="g-panel"><div class="g-head"><h2 id="g-modal-title">${esc(title)}</h2><button type="button" data-close aria-label="Cerrar">✕</button></div>${html}<p class="g-error" role="alert"></p><div class="g-footer"><button type="button" data-close>Cancelar</button><button type="submit" class="g-primary">Guardar</button></div></form>`;
  const close=()=>{if(S.busy)return;v.remove();origin?.isConnected&&origin.focus();};let down=false;
  v.addEventListener('pointerdown',e=>{down=e.target===v;});v.addEventListener('click',e=>{if(e.target.closest('[data-close]')||e.target===v&&down)close();});
  v.addEventListener('keydown',e=>{if(e.key==='Escape'){e.stopPropagation();close();}if(e.key==='Tab'){const els=[...v.querySelectorAll('button:not(:disabled),input:not(:disabled),textarea:not(:disabled),select:not(:disabled)')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}}});
  v.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();if(S.busy)return;const epoch=S.epoch,form=e.currentTarget,data=new FormData(form),submitLabel=form.querySelector('[type="submit"]').textContent;S.busy=true;form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=true);form.querySelector('[type="submit"]').textContent='Guardando…';
   try{await save(data);if(epoch===S.epoch){v.remove();toast('Guardado');}}
   catch(e){if(epoch===S.epoch)v.querySelector('.g-error').textContent=error(e);}
   finally{if(epoch===S.epoch){S.busy=false;form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=x.dataset.bloqueado==='1');form.querySelector('[type="submit"]').textContent=submitLabel;renderCat();renderNotes();}}
  });if(window.AdminUI?.abierto('productos'))v.dataset.catalogo='1';document.body.appendChild(v);v.querySelector('input:not([readonly]),textarea,select,button').focus();return v;
 }
 function productForm(p={},origen=null){
  const units=['unidad','caja','kg','tira'];
  const edita=k=>!p.id? (camposCat[k]!=='preparacion'||(window.PuestosMarcial?.permite('productos.preparacion')??admin())):permisoCat(camposCat[k]);
  const v=modal(p.id?'Editar producto':'Nuevo producto',`<label>Nombre<input name="nombre" value="${esc(p.nombre||origen||'')}" maxlength="200" required></label><div class="g-grid"><label>Medida principal<select name="unidad">${units.map(u=>`<option ${u===(p.unidad||'unidad')?'selected':''}>${u}</option>`).join('')}</select></label><label>Contenido por caja o tira<input name="unidades_por_caja" inputmode="numeric" type="number" min="0" step="1" value="${p.unidades_por_caja||0}"></label><label>Contenido expresado en<select name="caja_en"><option value="u">Unidades</option><option value="kg" ${p.caja_en==='kg'?'selected':''}>Kg</option></select></label></div><fieldset><legend>Medidas disponibles al pedir</legend><div class="g-checks">${units.map(u=>`<label><input type="checkbox" name="medidas" value="${u}" ${(p.medidas||[p.unidad||'unidad']).includes(u)?'checked':''}>${u}</label>`).join('')}</div></fieldset><div class="g-checks">${[['activo','Activo',p.activo!==false],['se_fetea','Se puede fetear',p.se_fetea],['se_pesa','Se pesa',p.se_pesa],['frio','Con frío',p.frio!==false],['alterna_unidad','Alternar unidad / kg',p.alterna_unidad]].map(([k,t,c])=>`<label><input name="${k}" type="checkbox" ${c?'checked':''}>${t}</label>`).join('')}</div>`,async f=>{
   const data=Object.fromEntries(f);data.medidas=f.getAll('medidas');for(const k of ['activo','se_fetea','se_pesa','frio','alterna_unidad'])data[k]=f.has(k);
   for(const k of Object.keys(camposCat))if(!edita(k)){
     if(p.id)data[k]=p[k];else delete data[k];
   }
   data.nombre=edita('nombre')?data.nombre.trim():data.nombre;
   if(p.id){
    data.nombre_anterior=p.nombre;
    const prev=p.medidas||[p.unidad];
    if(Array.isArray(data.medidas)&&prev.length===data.medidas.length&&prev.every(m=>data.medidas.includes(m))&&p.unidad===data.unidad)data.medidas=p.medidas;
   }
   await rpc('catalogo_guardar',{p_id:p.id||null,p_datos:data,p_origen:origen});
   if(p.id && p.nombre!==data.nombre && !key(data.nombre).includes(key(S.q))){
    S.q=data.nombre;const buscador=$('g-buscar');if(buscador)buscador.value=S.q;
   }
   await loadCat();
  });
  v.dataset.catalogo='1';
  for(const el of v.querySelectorAll('[name]'))if(!edita(el.name)){el.disabled=true;el.dataset.bloqueado='1';}
 }
 function noteForm(n={}){
  const id=n.id||crypto.randomUUID();
  const texto=n.id&&!notaPermite('editar')?'readonly':'';
  const fecha=n.id&&!notaPermite('fecha')?'readonly':'';
  modal(n.id?'Editar nota':'Nueva nota',`<label>Cliente<input name="cliente" ${texto} list="g-clientes" value="${esc(n.cliente||'')}" placeholder="Opcional"><datalist id="g-clientes">${(state.clientes||[]).map(c=>`<option value="${esc(c.n)}">`).join('')}</datalist></label><label>Nota<textarea name="texto" ${texto} rows="4" maxlength="2000" required placeholder="Pasar a visitar, retirar un pago…">${esc(n.texto||'')}</textarea></label><label>Fecha<input name="fecha" ${fecha} type="date" value="${esc(n.fecha||'')}"></label>`,async f=>{await rpc('notas_guardar',{p_id:id,p_version:n.version||0,p_cliente:f.get('cliente'),p_texto:f.get('texto'),p_fecha:f.get('fecha')||null,p_estado:n.estado||'pendiente'});await loadNotes();});}
 async function quick(fn){if(S.busy)return;S.busy=true;renderCat();renderNotes();try{await fn();}catch(e){toast(error(e));}finally{S.busy=false;renderCat();renderNotes();}}
 document.addEventListener('input',e=>{if(e.target.id==='g-buscar'){S.q=e.target.value;renderCat();}if(e.target.id==='g-notas-buscar'){S.nq=e.target.value;renderNotes();}});
 document.addEventListener('click',e=>{
  const b=e.target.closest('[data-g]');if(!b||b.disabled)return;const a=b.dataset.g;if(!accionCat(a))return;
  if(a==='bell'){toggleBell();return;}
  if(a==='cerrar-bell'){closeBell(true);return;}
  if(a==='ver-nota'){verNota(b.dataset.id);return;}
  if(a==='ver-feteo'){closeBell();goTab('feteo');return;}
  if(a==='ver-alerta'){closeBell();window.Alertas?.abrir();return;}
  if(a==='ver-tareas'){closeBell();window.Tareas?.abrir();return;}
  if(a==='ver-mensajes'){closeBell();window.Clientes?.abrir();return;}
  if(a==='avisos-frente'){closeBell();window.AvisosFrente?.abrir();return;}
  if(a==='nuevo-producto'&&accionCat(a))productForm();
  if(a==='editar-producto'&&accionCat(a)){const p=S.cat?.productos.find(p=>p.id===b.dataset.id);if(p)productForm(p);}
  if(a==='eliminar-producto'&&accionCat(a)){
   const p=S.cat?.productos.find(p=>p.id===b.dataset.id);if(!p)return;
   const v=modal('Eliminar producto',`<p>¿Eliminar <b>${esc(p.nombre)}</b> del catálogo?</p><p>Los pedidos anteriores se conservan. Podés recuperarlo desde Eliminados.</p>`,async()=>{await rpc('catalogo_eliminar',{p_id:p.id,p_restaurar:false});await loadCat();});
   v.querySelector('[type="submit"]').textContent='Eliminar producto';v.querySelector('[type="submit"]').classList.add('g-danger');
  }
  if(a==='restaurar-producto'&&accionCat(a))quick(async()=>{await rpc('catalogo_eliminar',{p_id:b.dataset.id,p_restaurar:true});await loadCat();});
  if(a==='detectar'&&accionCat(a)){S.mode='pendientes';loadCat();}
  if(a==='cat-modo'&&(window.PuestosMarcial?.seccion('productos')??admin())){S.mode=b.dataset.mode;renderCat();}
  if(['crear-pendiente','vincular','descartar','restaurar'].includes(a)&&accionCat(a)){
   const p=[...S.cat.pendientes,...S.cat.decisiones].find(p=>p.clave===b.dataset.key);if(!p)return;
   if(a==='crear-pendiente')productForm({},p.texto);
   if(a==='vincular'){
    const v=modal('Vincular producto',`<p>${esc(p.texto)}</p><label>Buscar en el catálogo<input id="g-vinculo-buscar" type="search" placeholder="Buscar producto"></label><label>Producto<select name="producto" size="7" required>${S.cat.productos.filter(p=>!p.eliminado_en).map(p=>`<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('')}</select></label>`,async f=>{await rpc('catalogo_resolver',{p_texto:p.texto,p_accion:'vinculado',p_producto:f.get('producto')});await loadCat();});
    v.querySelector('#g-vinculo-buscar').addEventListener('input',e=>{v.querySelector('select').innerHTML=S.cat.productos.filter(p=>!p.eliminado_en&&key(p.nombre).includes(key(e.target.value))).map(p=>`<option value="${esc(p.id)}">${esc(p.nombre)}</option>`).join('');});
   }
   if(a==='descartar'||a==='restaurar')quick(async()=>{await rpc('catalogo_resolver',{p_texto:p.texto,p_accion:a==='descartar'?'descartado':'pendiente',p_producto:null});await loadCat();});
  }
  if(a==='nueva-nota'&&notaPermite('crear'))noteForm();
  if(a==='actualizar-notas'&&oficina())loadNotes();
  if(a==='nota-modo'&&oficina()){S.noteMode=b.dataset.mode;renderNotes();}
  if(['editar-nota','estado-nota'].includes(a)&&oficina()){const n=S.notes.find(n=>n.id===b.dataset.id);if(!n)return;
   const permiso=a==='editar-nota'?'edicion':({pendiente:'reabrir',archivada:'archivar',resuelta:'resolver'})[b.dataset.state];
   if(!permiso||!notaPermite(permiso))return;
   if(a==='editar-nota')noteForm(n);else quick(async()=>{await rpc('notas_guardar',{p_id:n.id,p_version:n.version,p_cliente:n.cliente,p_texto:n.texto,p_fecha:n.fecha,p_estado:b.dataset.state});await loadNotes();});}
 });
 setInterval(()=>{if(!document.hidden&&state.pin){if(viejo(S.aliasT))aliases();if(oficina()&&(!S.vivo||S.nError||viejo(S.notasT)))loadNotes();if(window.AdminUI?.abierto('productos'))loadCat();}},45000);
 window.addEventListener('online',()=>{if(oficina())loadNotes();});
 window.GestionUI={iniciar,actualizarCampana(){badge();renderBell();},avisosPermitidos:()=>notaPermite('avisos'),actualizarPermisos(){
   document.body.classList.toggle('gestion-admin',admin());
   if(S.accesoNotas!==oficina())iniciar();
   if(!campana())closeBell();
   $('gestion-modal')?.querySelector('textarea[name="texto"]')?.closest('#gestion-modal')?.remove();
   if(oficina())renderNotes();
 },admin,refrescarAliases:aliases,invalidarCatalogo,oficina,key,alias:name=>S.aliases[key(name)]||name,abrir:tab=>{if(tab==='productos'){renderCat();loadCat();}if(tab==='notas'){renderNotes();loadNotes();}}};
})();
