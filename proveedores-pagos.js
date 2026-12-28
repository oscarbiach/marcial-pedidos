/* Registro de pagos: no ejecuta transferencias bancarias. */
(function(){
 'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const E={who:null,epoch:0,detectados:[],fallo:false,pagos:[],puede:false,crear:false,config:false,busy:false,loading:false,error:'',modo:'pendiente',q:'',ops:new Map()};
 const tipos={cobro:'Cobranza',desviado:'Cobranza desviada',pago:'Pago a proveedor',remito:'Remito de compra',gasto:'Gasto'},nombreTipo=k=>tipos[k]||'Movimiento interno';
 const permitido=()=>window.PuestosMarcial?.visibleTab('pagos')??['Oscar','Joaquin','Thiago'].includes(state.who);
 const permiso=k=>window.PuestosMarcial?.permite('pagos.'+k)!==false;
 const dinero=n=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS'}).format(Number(n));
 const fecha=v=>v?new Date(v).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',dateStyle:'short',timeStyle:'short'}):'';
 async function rpc(n,a){const r=await RepartoRed.pedir(sb.rpc(n,a));if(r.error){r.error.confirmado=true;throw r.error;}return r.data;}
 function iniciar(){
  document.body.classList.toggle('pgv-acceso',permitido());if(E.who===state.who&&E.acceso===permitido())return;E.acceso=permitido();
  E.who=state.who;E.epoch++;E.pagos=[];E.detectados=[];E.fallo=false;E.puede=false;E.crear=false;E.config=false;E.loading=E.busy=false;E.error='';E.ops.clear();$('pgv-modal')?.cleanup?.();$('pgv-modal')?.remove();if($('pgv-raiz'))$('pgv-raiz').innerHTML='';
 }
 async function cargar(){
  if(!permitido()||E.loading)return;const ep=E.epoch;E.loading=true;render();
  try{const [d,docs]=await Promise.all([rpc('proveedores_pagos_leer'),rpc('cp_pagos_detectados').catch(()=>null)]);if(ep!==E.epoch)return;E.fallo=!Array.isArray(docs);E.detectados=E.fallo?[]:docs;E.pagos=d.pagos||[];E.puede=!!d.puede_transferir;E.crear=!!d.puede_cargar;E.error='';}
  catch(e){if(ep===E.epoch){E.detectados=[];E.fallo=true;E.error=e.message||'No se pudieron actualizar los pagos.';}}
  finally{if(ep===E.epoch){E.loading=false;render();}}
 }
 function render(){
  const root=$('pgv-raiz');if(!root||!permitido())return;
  if(!root.querySelector('.pgv-lista'))root.innerHTML=`<header class="pgv-cabecera"><div><span class="pgv-etiqueta">PROVEEDORES</span><h2>Pagos</h2></div><div class="pgv-acciones"><button data-pgv="actualizar" aria-label="Actualizar pagos">↻</button><button data-pgv="config" aria-label="Configurar pagos" aria-pressed="false">⚙</button><button data-pgv="nuevo" class="pgv-primario">+ Cargar pago</button></div></header><div class="pgv-resumen"></div><div class="pgv-filtros"><div class="pgv-tabs"></div><input id="pgv-buscar" type="search" placeholder="Buscar por nombre" aria-label="Buscar pagos"></div><p class="pgv-error" role="alert"></p><div class="pgv-lista"></div>`;
  root.querySelector('[data-pgv="nuevo"]').hidden=!E.crear;root.querySelector('[data-pgv="config"]').setAttribute('aria-pressed',String(E.config));
  root.querySelector('.pgv-resumen').hidden=E.modo==='docs';
  const pendientes=E.pagos.filter(p=>!p.eliminado_en&&p.estado==='pendiente'),vencidos=pendientes.filter(p=>p.fecha_prevista<hoyArg());
  root.querySelector('.pgv-resumen').innerHTML=`<div><span>Pendiente de transferir</span><strong>${dinero(pendientes.reduce((s,p)=>s+Number(p.importe),0))}</strong><small>${pendientes.length} pagos</small></div><div><span>Fecha vencida</span><strong>${dinero(vencidos.reduce((s,p)=>s+Number(p.importe),0))}</strong><small>${vencidos.length} pagos</small></div>`;
  root.querySelector('.pgv-tabs').innerHTML=[['pendiente','Pendientes'],['transferido','Pagados'],['docs','Comprobantes'+(E.detectados.length?' · '+E.detectados.length:'')],...(E.config?[['eliminados','Eliminados']]:[])].map(([k,t])=>`<button data-pgv="modo" data-modo="${k}" aria-pressed="${E.modo===k}">${t}</button>`).join('');
  root.querySelector('.pgv-error').textContent=E.error;
  if(E.modo==='docs'){
   const docs=E.detectados.filter(x=>[x.proveedor,x.destinatario,x.ordenante,nombreTipo(x.clase)].join(' ').toLocaleLowerCase().includes(E.q.toLocaleLowerCase()));
   root.querySelector('.pgv-lista').innerHTML=docs.map(x=>`<button type="button" class="pd-row" data-pgv="detalle" data-id="${esc(x.id)}"><span><b>${esc(x.clase==='interno'?'Movimiento interno':x.proveedor||x.destinatario||'Destino por identificar')}</b><small>${esc([x.fecha&&fmtDate(x.fecha),x.ordenante,x.proveedor&&x.destinatario].filter(Boolean).join(' · '))}</small></span><span><b>${esc(montoDoc(x))}</b><small class="${x.clase==='pago'&&!x.proveedor?'pd-missing':''}">${x.clase!=='pago'?x.clase==='interno'?'Entre cuentas':nombreTipo(x.clase):x.pago?'Pago vinculado':x.asignado?'Asignado':x.proveedor?'Proveedor detectado':x.editar?'Asignar proveedor':'Sin asignar'}</small></span><span>›</span></button>`).join('')||'<div class="pgv-vacio">'+(E.loading?'Cargando…':E.fallo?'No se pudieron leer los comprobantes. Actualizá para reintentar.':'Sin comprobantes.')+'</div>';
   root.querySelectorAll('button').forEach(b=>b.disabled=E.busy||E.loading);return;
  }
  const list=E.pagos.filter(p=>(E.modo==='eliminados'?!!p.eliminado_en:!p.eliminado_en&&p.estado===E.modo)&&p.proveedor.toLocaleLowerCase().includes(E.q.toLocaleLowerCase())).sort((a,b)=>E.modo==='transferido'?b.transferido_en.localeCompare(a.transferido_en):a.fecha_prevista.localeCompare(b.fecha_prevista));
  root.querySelector('.pgv-lista').innerHTML=list.map(p=>`<article class="pgv-pago pgv-${p.estado}"><div class="pgv-pago-datos"><div class="pgv-pago-arriba"><h3>${esc(p.proveedor)}</h3><strong>${dinero(p.importe)}</strong></div><div class="pgv-meta"><span class="${p.estado==='pendiente'&&p.fecha_prevista<hoyArg()?'pgv-vencido':''}">${esc(fmtDate(p.fecha_prevista))}</span>${p.estado==='transferido'?`<span>✓ Pagado · ${esc(fecha(p.transferido_en))}</span>`:'<span>Pendiente</span>'}</div></div><div class="pgv-pago-acciones">${E.config?(p.eliminado_en?`<button data-pgv="restaurar" data-id="${p.id}">Restaurar</button>`:`<button data-pgv="editar" data-id="${p.id}">Editar</button><button data-pgv="eliminar" data-id="${p.id}" class="pgv-eliminar">Eliminar</button>`):E.puede?`<button data-pgv="${p.estado==='transferido'?'reabrir':'transferir'}" data-id="${p.id}" class="pgv-estado" role="switch" aria-checked="${p.estado==='transferido'}" aria-label="Pagado: ${esc(p.proveedor)}"><span class="pgv-switch" aria-hidden="true"></span>${p.estado==='transferido'?'Pagado':'Pendiente'}</button>`:`<span class="pgv-espera">${p.estado==='transferido'?'✓ Pagado':'Pendiente'}</span>`}</div></article>`).join('')||`<div class="pgv-vacio">${E.loading?'Cargando pagos…':E.error?'No se pudo cargar la lista. Tocá actualizar.':'No hay pagos en esta vista.'}</div>`;
  root.querySelectorAll('button').forEach(b=>b.disabled=E.busy||E.loading);
 }
 function abrirDocumento(x){
  const d=x.detalle||{},datos=d.datos||{},ep=E.epoch,editable=x.editar&&permiso('editar')&&permiso('proveedor');
  const disponibles=E.pagos.filter(p=>!p.eliminado_en&&p.importe!=null&&Number(p.importe)===Number(x.importe)&&x.moneda==='ARS'&&!E.detectados.some(y=>y.id!==x.id&&y.pago===p.id));
  const nombres=[...new Set([...E.pagos.filter(p=>!p.eliminado_en),...E.detectados].map(p=>p.proveedor).filter(Boolean))].sort();
  const cuenta=(lado,titular)=>'<section><small>'+(lado==='origen'?'De':'Para')+'</small><b>'+esc(titular||'Sin identificar')+'</b>'+[d[lado],datos['cbu_'+lado]&&'CBU/CVU '+datos['cbu_'+lado],datos['cuit_'+lado]&&'CUIT '+datos['cuit_'+lado],datos['alias_'+lado]].filter(Boolean).map(t=>'<span>'+esc(t)+'</span>').join('')+'</section>';
  const m=document.createElement('dialog');m.id='pgv-modal';m.className='pgdoc';m.setAttribute('aria-label','Detalle de transferencia');
  m.innerHTML=`<header><b>Comprobante de pago</b><button type="button" data-close>Cerrar</button></header>
  <div class="pd-body"><div class="pd-preview"><div class="pd-frame">Cargando original…</div><div class="pd-tools"></div></div>
  <form><strong>${esc(montoDoc(x))}</strong><div class="pd-time">${[d.fecha?fmtDate(d.fecha):x.fecha?'Recibido '+fmtDate(x.fecha):'',d.hora?.slice(0,5),d.chat&&'Chat · '+d.chat].filter(Boolean).map(esc).join(' · ')}</div>
  <div class="pd-banks">${cuenta('origen',x.ordenante)}${cuenta('destino',x.destinatario)}</div>
  ${x.clase==='pago'&&editable?`<label>Proveedor<input name="proveedor" required maxlength="160" list="pd-names" autocomplete="off" placeholder="Buscar o escribir nombre" value="${esc(x.proveedor||'')}"></label><datalist id="pd-names">${nombres.map(n=>'<option value="'+esc(n)+'"></option>').join('')}</datalist>
  ${x.cuenta?'<label class="pd-check"><input type="checkbox" name="recordar">Recordar la cuenta •••• '+esc(x.cuenta)+' para próximos pagos</label>':''}
  ${disponibles.length?`<label>Vincular a un pago del mismo importe (opcional)<select name="pago"><option value="">Sin vincular</option>${disponibles.map(p=>'<option value="'+esc(p.id)+'" '+(p.id===x.pago?'selected':'')+'>'+esc(p.proveedor)+' · '+esc(fmtDate(p.fecha_prevista))+' · '+(p.estado==='pendiente'?'Pendiente':'Pagado')+'</option>').join('')}</select></label><small>Vincular conserva el estado del pago.</small>`:''}
  <button class="pd-save">Guardar asignación</button>`:`<b>${esc(x.clase==='pago'?x.proveedor||'Sin proveedor asignado':nombreTipo(x.clase))}</b>`}
  ${editable?`<details><summary>Cambiar tipo</summary><select aria-label="Tipo" name="clase">${tipos[x.clase]?'':'<option value="'+esc(x.clase)+'">'+nombreTipo(x.clase)+'</option>'}${Object.entries(tipos).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')}</select>${x.asignado?'<small>Al cambiar de tipo se quita la asignación de este comprobante.</small>':''}<button type="button" data-change>Aplicar cambio</button></details>`:'<small>Solo lectura</small>'}
  <div role="alert"></div></form></div>`;
  document.body.append(m);m.showModal();
  const el=s=>m.querySelector(s),f=el('form'),c=f.elements,active=()=>ep===E.epoch&&m.isConnected&&permitido()&&activeTab==='pagos';
  let url,task,turn=0;
  const dispose=()=>{turn++;if(url)URL.revokeObjectURL(url);task?.destroy().catch(()=>{});task=url=null};
  m.cleanup=dispose;m.onclose=()=>{dispose();m.remove()};el('[data-close]').onclick=()=>m.close();
  m.oncancel=e=>{if(E.busy)e.preventDefault()};
  if(c.clase)c.clase.value=x.clase;
  const sync=()=>{const p=disponibles.find(p=>p.id===c.pago.value);if(p)c.proveedor.value=p.proveedor;c.proveedor.readOnly=!!p};
  if(c.pago){c.pago.onchange=sync;sync()}
  async function guardarDoc(tipo){
   if(!active()||E.busy||!editable)return;
   const p=disponibles.find(p=>p.id===c.pago?.value);
   if(tipo&&c.clase.value===x.clase)return;
   const arg={p_reg:x.id,p_version:x.version};
   E.busy=true;m.querySelectorAll('button,input,select').forEach(b=>b.disabled=true);
   try{
    if(tipo)await rpc('cp_clasificar',{...arg,p_clase:c.clase.value});
    else await rpc('cp_asignar_pago',{...arg,p_nombre:c.proveedor.value.trim(),p_pago:p?.id||null,p_revision:p?.version??null,p_recordar:!!c.recordar?.checked});
    if(!active())return;
    m.close();E.busy=false;await cargar();
   }catch(e){el('[role=alert]').textContent=e.code==='23505'?'Ese pago o cuenta ya tiene un vínculo. Actualizá la lista.':'No se guardó. Actualizá el comprobante y revisá los permisos.'}
   finally{if(ep===E.epoch)E.busy=false;m.querySelectorAll('button,input,select').forEach(b=>b.disabled=false)}
  }
  f.onsubmit=e=>{e.preventDefault();void guardarDoc(false)};
  if(el('[data-change]'))el('[data-change]').onclick=()=>guardarDoc(true);
  const frame=el('.pd-frame'),tools=el('.pd-tools');
  async function ver(i){
   dispose();const n=turn,path=x.archivos?.[i],ok=()=>active()&&turn===n;
   frame.textContent=path?'Cargando original…':'Sin acceso al archivo original';tools.replaceChildren();if(!path)return;
   try{
    const {data,error}=await sb.storage.from('marcial-comprobantes').download(path);
    if(!ok())return;if(error||!data)throw Error();
    url=URL.createObjectURL(data);
    const link=document.createElement('a');link.href=url;link.download=path.split('/').pop();link.textContent='Descargar';tools.append(link);
    const btn=(label,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=fn;tools.append(b);return b};
    if(x.archivos.length>1)btn((i+1)+' / '+x.archivos.length+' ›',()=>ver((i+1)%x.archivos.length));
    let media;
    if(/\.pdf$/i.test(path)){
     const [lib,bytes]=await Promise.all([window.MarcialLectorPDF(),data.arrayBuffer()]);if(!ok())return;
     task=lib.getDocument({data:new Uint8Array(bytes),isEvalSupported:false,useWasm:false,enableXfa:false});
     const pdf=await task.promise;let page=1;
     async function paint(){
      const pg=await pdf.getPage(page),v=pg.getViewport({scale:1}),vp=pg.getViewport({scale:Math.min(2,1800/Math.max(v.width,v.height))});
      const canvas=document.createElement('canvas');canvas.width=vp.width;canvas.height=vp.height;
      await pg.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise;
      if(ok()){media=canvas;frame.replaceChildren(canvas)}
     }
     await paint();if(!ok())return;
     if(pdf.numPages>1){const next=btn('1 / '+pdf.numPages+' ›',async()=>{next.disabled=true;page=page%pdf.numPages+1;try{await paint();next.textContent=page+' / '+pdf.numPages+' ›'}catch{frame.textContent='No se pudo mostrar la página'}finally{next.disabled=false}})}
    }else{media=new Image();media.alt='Comprobante original';media.src=url;frame.replaceChildren(media)}
    frame.classList.remove('zoom');frame.onclick=()=>frame.classList.toggle('zoom');
   }catch{if(ok())frame.textContent='No se pudo mostrar el original.'}
  }
  void ver(0)
 }
 function montoDoc(x){return x.importe==null?'Sin importe':x.moneda==='ARS'?dinero(x.importe):[x.moneda,x.importe].join(' ')}
 function modal(titulo,contenido,onSubmit){
  $('pgv-modal')?.cleanup?.();$('pgv-modal')?.remove();const origen=document.activeElement,m=document.createElement('div');m.id='pgv-modal';m.className='pgv-overlay';
  m.innerHTML=`<form class="pgv-dialog" role="dialog" aria-modal="true" aria-labelledby="pgv-titulo"><header><h3 id="pgv-titulo">${esc(titulo)}</h3><button type="button" data-pgv-close aria-label="Cerrar">×</button></header>${contenido}<p class="pgv-error" role="alert"></p><footer><button type="button" data-pgv-close>Volver</button><button type="submit" class="pgv-primario">Guardar</button></footer></form>`;
  const cerrar=()=>{if(E.busy)return;m.remove();if(origen?.isConnected)origen.focus();};
  m.onclick=e=>{if(e.target===m||e.target.closest('[data-pgv-close]'))cerrar();};
  m.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();cerrar();}if(e.key==='Tab'){const els=[...m.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}}};
  m.querySelector('form').onsubmit=async e=>{e.preventDefault();if(E.busy)return;await onSubmit(new FormData(e.currentTarget),m);};
  document.body.appendChild(m);m.querySelector('input,button').focus();return m;
 }
 async function guardar(p,accion,datos,m){
  if(E.busy)return;const ep=E.epoch,solicitud={p_id:p.id,p_version:p.version||0,p_accion:accion,p_datos:datos},key=JSON.stringify(solicitud);
  if(!E.ops.has(key))E.ops.set(key,crypto.randomUUID());E.busy=true;E.error='';render();
  if(m){m.querySelectorAll('button,input,textarea').forEach(x=>x.disabled=true);m.querySelector('[type="submit"]').textContent='Guardando…';}
  try{await rpc('proveedores_pagos_guardar',{p_op:E.ops.get(key),...solicitud});if(ep!==E.epoch)return;E.ops.delete(key);m?.remove();toast(accion==='transferir'?'Pago registrado':'Pago guardado');}
  catch(e){if(ep!==E.epoch)return;if(e.confirmado)E.ops.delete(key);E.error=e.message||'No se pudo guardar. Reintentá.';if(m)m.querySelector('.pgv-error').textContent=E.error;}
  finally{if(ep===E.epoch){E.busy=false;if(m?.isConnected){m.querySelectorAll('button,input,textarea').forEach(x=>x.disabled=false);m.querySelector('[type="submit"]').textContent='Guardar';}if(!E.error)await cargar();else render();}}
 }
 function formulario(p={id:crypto.randomUUID(),fecha_prevista:hoyArg()}){
  modal(p.version?'Editar pago':'Cargar pago',`<label>Nombre<input name="proveedor" ${p.version&&!permiso('proveedor')?'readonly':''} maxlength="160" required value="${esc(p.proveedor||'')}" list="pgv-proveedores" autocomplete="off"></label><datalist id="pgv-proveedores">${[...new Set(E.pagos.map(x=>x.proveedor))].map(n=>`<option value="${esc(n)}">`).join('')}</datalist><div class="pgv-grid"><label>Fecha<input name="fecha_prevista" ${p.version&&!permiso('fecha')?'readonly':''} type="date" required value="${p.fecha_prevista}"></label><label>Monto en pesos<input name="importe" ${p.version&&!permiso('importe')?'readonly':''} inputmode="decimal" required placeholder="0,00" value="${p.importe?esc(String(p.importe).replace('.',',')):''}"></label></div>`,async(f,m)=>{
   const d=Object.fromEntries(f),raw=d.importe.trim().replace(/\s/g,'');
   const normal=raw.includes(',')?raw.replace(/\./g,'').replace(',','.'):raw;
   if(!/^\d+(\.\d{1,2})?$/.test(normal)||!(Number(normal)>0)){m.querySelector('.pgv-error').textContent='Revisá el importe: usá coma para los centavos.';return;}
   d.importe=normal;await guardar(p,'guardar',d,m);
  });
 }
 document.addEventListener('input',e=>{if(e.target.id==='pgv-buscar'){E.q=e.target.value;render();}});
 document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-pgv]');if(!b||b.disabled||!permitido())return;const a=b.dataset.pgv,p=E.pagos.find(x=>x.id===b.dataset.id);
  if(a==='detalle'){
   const x=E.detectados.find(t=>t.id===b.dataset.id);
   if(x&&!E.busy&&E.modo==='docs'&&!$('pgv-modal'))abrirDocumento(x);
   return;
  }
  if(!['actualizar','modo'].includes(a)&&!permiso(a==='nuevo'?'crear':a))return;
  if(a==='actualizar')return cargar();if(a==='nuevo'&&E.crear)return formulario();if(a==='config'){E.config=!E.config;if(E.modo==='eliminados')E.modo='pendiente';return render();}if(a==='modo'){E.modo=b.dataset.modo;return render();}
  if(!p)return;if(a==='editar'&&E.config)return formulario(p);
  if((a==='transferir'||a==='reabrir')&&E.puede)return guardar(p,a,{},null);
  if(a==='restaurar'&&E.config)return guardar(p,a,{},null);
  if(a==='eliminar'&&E.config)modal('Eliminar pago',`<p><b>${esc(p.proveedor)}</b> · ${dinero(p.importe)}</p><p>Podés recuperarlo desde Eliminados.</p>`,(_,m)=>guardar(p,a,{},m));
 });
 const refrescarVisible=()=>{if(!document.hidden&&activeTab==='pagos'&&permitido()&&!E.busy&&!$('pgv-modal'))cargar();};
 setInterval(refrescarVisible,60000);
 document.addEventListener('visibilitychange',refrescarVisible);
 window.addEventListener('online',()=>{if(activeTab==='pagos')cargar();});
 window.ProveedoresPagos={iniciar,actualizarPermisos(){
  iniciar();if(!permitido())return;
  if(!permiso('config')){E.config=false;if(E.modo==='eliminados')E.modo='pendiente';}
  $('pgv-modal')?.cleanup?.();$('pgv-modal')?.remove();if(activeTab==='pagos')cargar();
 },permitido,abrir:()=>{render();cargar();}};
})();
