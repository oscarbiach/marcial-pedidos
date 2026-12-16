(function(){
 'use strict';
 const E={who:null,epoch:0,data:null,calculos:[],semana:null,actual:true,registro:false,busy:false,loading:false,error:'',pending:null,pagoOps:new Map(),timer:null};
 const $=id=>document.getElementById(id),permitido=()=>window.PuestosMarcial?.visibleTab('bitacora')??['Oscar','Juan Marcos','Joaquin'].includes(state.who);
 const horas=s=>{const m=Math.floor(Number(s||0)/60);return `${Math.floor(m/60)} h ${String(m%60).padStart(2,'0')} min`;};
 const fecha=t=>t?new Date(t).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'En curso';
 const local=t=>t?new Date(new Date(t).getTime()-10800000).toISOString().slice(0,16):'';
 const iso=t=>t?new Date(t+':00-03:00').toISOString():null;
 const asistencia=window.BitacoraAsistencia;
 const ahoraServidor=()=>Date.parse(E.data.ahora)+Math.max(0,Date.now()-E.leidoEn);
 function limpiarDiario(){E.diaria=false;E.dia=null;E.busqueda='';E.aviso='';}
 const clave=()=>`marcial-bitacora-op:${E.who}`;
 function pendiente(p){E.pending=p;try{if(p)sessionStorage.setItem(clave(),JSON.stringify(p));else sessionStorage.removeItem(clave());}catch(e){}}
 async function rpc(n,a){const r=await RepartoRed.pedir(sb.rpc(n,a));if(r.error){const e=new Error(r.error.message);e.confirmado=true;throw e;}return r.data;}
 function iniciar(){
  document.body.classList.toggle('bitacora-visible',permitido());
  if(E.who===state.who&&E.acceso===permitido())return;E.acceso=permitido();E.who=state.who;E.epoch++;E.data=null;E.calculos=[];E.semana=null;E.actual=true;E.registro=false;E.busy=E.loading=false;E.error='';E.pending=null;
  limpiarDiario();clearInterval(E.timer);clearInterval(E.reloj);$('bt-modal')?.remove();$('bt-raiz').innerHTML='';
  try{E.pending=JSON.parse(sessionStorage.getItem(clave())||'null');}catch(e){}
 }
 let lectura=0;
 async function cargar(reemplazar=false){
  if(!permitido()||E.busy||(E.loading&&!reemplazar))return;
  const ep=E.epoch,id=++lectura,vigente=()=>ep===E.epoch&&id===lectura;
  E.loading=true;
  if(!E.data)render();
  try{
   const d=await rpc('bitacora_leer',{p_semana:E.diaria?E.dia:E.actual?null:E.semana});
   if(!vigente())return;
   const leidoEn=Date.now();
   const calculos=!E.diaria&&d.yo.rol==='supervisor'&&window.PuestosMarcial?.permite('bitacora.calcular')!==false?await rpc('bitacora_calculos_leer',{p_semana:d.semana}):[];
   if(!vigente())return;
   E.calculos=calculos||[];
   for(const p of d.personas)p.modalidad=p.modalidad||configPago(p.user_id).modalidad||'hora';
   E.data=d;E.leidoEn=leidoEn;E.semana=d.semana;E.error='';
  }catch(err){if(vigente())E.error=err.message||'No se pudo actualizar.';}
  finally{if(vigente()){E.loading=false;render();}}
 }
 const dinero=n=>new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',maximumFractionDigits:2}).format(n);
 const configPago=id=>E.calculos.find(c=>c.usuario===id)||{valor_hora:0,bonos:[],version:0};
 const porDia=c=>c.modalidad==='dia';
 const tarifa=c=>Number((porDia(c)?c.valor_dia:c.valor_hora)||0);
 const cantidadDias=n=>Number(n||0).toLocaleString('es-AR')+(Number(n)===1?' día':' días');
 const basePago=(p,c)=>porDia(c)?Number(c.jornadas||0):Number(p.segundos_cerrados||0)/3600;
 const totalPago=(p,c)=>Math.round((basePago(p,c)*tarifa(c)+(c.bonos||[]).reduce((s,b)=>s+Number(b.importe||0),0))*100)/100;
 function resumenPago(p){
  const c=configPago(p.user_id),pagado=c.pago,base=pagado||c;
  const distinto=pagado&&(porDia(pagado)?Number(pagado.jornadas)!==Number(c.jornadas):Number(pagado.segundos)!==Number(p.segundos_cerrados));
  const abierta=!porDia(c)&&p.segundos>p.segundos_cerrados;
  return `<div class="bt-pago ${pagado?'bt-pagado':''}">
   <span class="bt-pago-estado">${pagado?'✓ Semana pagada':'Pendiente de pago'}</span>
   <b>${pagado?dinero(pagado.total):tarifa(c)>0?dinero(totalPago(p,c)):'Definir tarifa'}</b>
   ${tarifa(base)>0?`<small>${porDia(base)?cantidadDias(base.jornadas)+' × '+dinero(tarifa(base))+'/día':'Por hora · '+dinero(tarifa(base))+'/h'}</small>`:''}
   ${pagado?`<small>Registrado ${fecha(pagado.pagado_en)}</small>${distinto?'<small class="bt-pago-alerta">La base de cálculo cambió después del pago. Revisá la diferencia.</small>':''}`:abierta?'<small>Jornada abierta pendiente de cierre</small>':''}
   <div class="bt-pago-acciones">${pagado?`<button data-bt="pago-pendiente" data-id="${esc(p.user_id)}" ${E.busy||E.loading?'disabled':''}>Volver a pendiente</button>`:
    `<button data-bt="calcular" data-id="${esc(p.user_id)}">${tarifa(c)>0?'Ver cálculo':'Calcular sueldo'}</button><button data-bt="pagar" data-id="${esc(p.user_id)}" ${E.busy||E.loading||!c.version||!(tarifa(c)>0)||abierta?'disabled':''}>Marcar semana pagada</button>`}</div></div>`;
 }
 async function pagoCambiar(id,anular){
  if(E.data?.yo.rol!=='supervisor'||E.busy||E.loading)return;
  const p=E.data.personas.find(p=>p.user_id===id),c=configPago(id);if(!p)return;
  const ep=E.epoch,k=id+':'+E.data.semana;
  if(!E.pagoOps.has(k))E.pagoOps.set(k,crypto.randomUUID());
  E.busy=true;E.error='';render();
  try{if(anular)await rpc('bitacora_pago_anular',{p_id:c.pago.id});else await rpc('bitacora_pago_marcar',{p_op:E.pagoOps.get(k),p_usuario:id,p_semana:E.data.semana,p_version:c.version,p_segundos:p.segundos_cerrados,...(porDia(c)?{p_jornadas:c.jornadas}:{})});E.pagoOps.delete(k);}
  catch(e){if(ep===E.epoch){E.error=e.message||'No se pudo confirmar el pago.';if(e.confirmado)E.pagoOps.delete(k);}}
  finally{if(ep===E.epoch){E.busy=false;if(!E.error)await cargar();else render();}}
 }
 async function historialPagos(){
  if(E.data?.yo.rol!=='supervisor')return;const ep=E.epoch;
  const m=document.createElement('div');m.id='bt-modal';m.className='bt-overlay';m.innerHTML='<section class="bt-dialog bt-historial" role="dialog" aria-modal="true" aria-labelledby="bt-titulo"><div class="bt-bonos-head"><h3 id="bt-titulo">Historial de pagos</h3><button type="button" aria-label="Cerrar historial">×</button></div><div class="bt-historial-lista">Cargando…</div></section>';
  $('bt-modal')?.remove();document.body.appendChild(m);m.onclick=e=>{if(e.target===m||e.target.closest('button'))m.remove();};
  try{const rows=await rpc('bitacora_pagos_historial',{});if(ep!==E.epoch||!m.isConnected)return;m.querySelector('.bt-historial-lista').innerHTML=rows.length?rows.map(p=>`<article class="bt-historial-pago ${p.anulado_en?'bt-anulado':''}"><header><b>${esc(p.nombre)}</b><span>${p.anulado_en?'Volvió a pendiente':'✓ Pagada'}</span></header><p>${fmtDate(p.semana)} — ${fmtDate(sumarDias(p.semana,6))}</p><strong>${dinero(p.total)}</strong><p>${porDia(p)?cantidadDias(p.jornadas):horas(p.segundos)} × ${dinero(tarifa(p))}/${porDia(p)?'día':'h'}</p>${(p.bonos||[]).map(b=>`<p>+ ${dinero(b.importe)} · ${esc(b.detalle||'Bonificación')}</p>`).join('')}<small>Registrado ${fecha(p.pagado_en)}${p.anulado_en?' · Revertido '+fecha(p.anulado_en):''}</small></article>`).join(''):'Todavía no hay semanas marcadas como pagadas.';}
  catch(e){if(ep===E.epoch&&m.isConnected)m.querySelector('.bt-historial-lista').textContent=e.message||'No se pudo cargar el historial.';}
 }
 function calcular(id){
  if(E.data?.yo.rol!=='supervisor')return;
  const p=E.data.personas.find(p=>p.user_id===id);if(!p)return;
  const c=configPago(id);if(c.pago)return;const semana=E.data.semana,ep=E.epoch;let bonos=(c.bonos||[]).map(b=>({...b})),guardando=false;
  const m=document.createElement('div');m.id='bt-modal';m.className='bt-overlay';
  m.innerHTML=`<form class="bt-dialog bt-calculo" role="dialog" aria-modal="true" aria-labelledby="bt-titulo"><span class="bt-eyebrow">CÁLCULO SEMANAL</span><h3 id="bt-titulo">${esc(p.nombre)}</h3><p>${fmtDate(semana)} — ${fmtDate(sumarDias(semana,6))}</p><label>Forma de pago<select name="modalidad"><option value="hora" ${!porDia(c)?'selected':''}>Por hora</option><option value="dia" ${porDia(c)?'selected':''}>Por día</option></select></label><div class="bt-horas-base"><b id="bt-cantidad"></b><span id="bt-unidad"></span></div><p id="bt-regla-dia" hidden>Se paga una vez por cada fecha registrada.</p>${!porDia(c)&&p.segundos>p.segundos_cerrados?'<p class="bt-aviso">Hay una jornada abierta en esta semana.</p>':''}<label><span id="bt-etiqueta-tarifa"></span><input name="tarifa" inputmode="decimal" autocomplete="off" required value="${tarifa(c)||''}" placeholder="0"></label><div class="bt-bonos-head"><h4>Bonificaciones</h4><button type="button" data-pago="sumar">+ Agregar</button></div><div id="bt-bonos"></div><div class="bt-total"><span>Total de la semana</span><output id="bt-total"></output></div><div id="bt-form-error" role="alert"></div><div class="bt-form-acciones"><button type="button" data-pago="cancelar">Cerrar</button><button type="submit">Guardar cálculo</button></div></form>`;
  $('bt-modal')?.remove();document.body.appendChild(m);const f=m.querySelector('form');
  const numero=v=>{const t=String(v).trim().replace(',','.');return /^\d+(?:\.\d{1,2})?$/.test(t)?Number(t):NaN;};
  const tarifas={hora:String(c.valor_hora||''),dia:String(c.valor_dia||'')};
  const valores=()=>({modalidad:f.elements.modalidad.value,valor_dia:numero(f.elements.tarifa.value),valor_hora:numero(f.elements.tarifa.value),jornadas:c.jornadas||0,bonos:bonos.map(b=>({detalle:b.detalle||'',importe:numero(b.importe)}))});
  function modalidad(){
   const dia=f.elements.modalidad.value==='dia';
   $('bt-cantidad').textContent=dia?cantidadDias(c.jornadas):horas(p.segundos_cerrados);
   $('bt-unidad').textContent=dia?'Días a pagar':'Horas cerradas';
   $('bt-regla-dia').hidden=!dia;
   $('bt-etiqueta-tarifa').textContent=dia?'Valor por día ($)':'Valor por hora ($)';
  }
  function total(){const v=valores();$('bt-total').textContent=Number.isFinite(v.valor_hora)&&v.bonos.every(b=>Number.isFinite(b.importe))?dinero(totalPago(p,v)):'—';}
  f.elements.modalidad.onchange=()=>{f.elements.tarifa.value=tarifas[f.elements.modalidad.value];modalidad();total();};
  function pintarBonos(){$('bt-bonos').innerHTML=bonos.map((b,i)=>`<div class="bt-bono"><input data-bono="detalle" data-i="${i}" aria-label="Concepto de bonificación ${i+1}" maxlength="200" placeholder="Concepto (opcional)" value="${esc(b.detalle||'')}"><input data-bono="importe" data-i="${i}" aria-label="Importe de bonificación ${i+1}" inputmode="decimal" placeholder="$ 0" value="${esc(String(b.importe))}"><button type="button" data-pago="quitar" data-i="${i}" aria-label="Quitar bonificación ${i+1}">×</button></div>`).join('');total();}
  m.oninput=e=>{if(e.target===f.elements.tarifa)tarifas[f.elements.modalidad.value]=e.target.value;if(e.target.dataset.bono)bonos[Number(e.target.dataset.i)][e.target.dataset.bono]=e.target.value;total();};
  m.onclick=e=>{if(guardando)return;const b=e.target.closest('[data-pago]');if(e.target===m||b?.dataset.pago==='cancelar'){m.remove();return;}if(b?.dataset.pago==='sumar'&&bonos.length<30){bonos.push({detalle:'',importe:''});pintarBonos();}if(b?.dataset.pago==='quitar'){bonos.splice(Number(b.dataset.i),1);pintarBonos();}};
  f.onsubmit=async e=>{e.preventDefault();if(guardando)return;const v=valores();if(!Number.isFinite(v.valor_hora)||v.bonos.some(b=>!Number.isFinite(b.importe))){$('bt-form-error').textContent='Revisá los importes: usá números positivos, con hasta dos decimales.';return;}
   guardando=true;[...f.elements].forEach(x=>x.disabled=true);$('bt-form-error').textContent='';
   try{await rpc('bitacora_calculos_guardar',{p_usuario:id,p_semana:semana,p_modalidad:v.modalidad,p_tarifa:tarifa(v),p_bonos:v.bonos,p_version:c.version});if(ep===E.epoch){m.remove();await cargar();}}
   catch(err){if(ep===E.epoch)$('bt-form-error').textContent=err.message||'No se pudo guardar.';}
   finally{guardando=false;[...f.elements].forEach(x=>x.disabled=false);}
  };modalidad();pintarBonos();f.elements.tarifa.focus();
 }
 function tarjetaPersona(p,supervisor){
  const id=esc(p.user_id),diario=porDia(p),dias=p.dias||[],hoy=asistencia.diaArg(Date.parse(E.data.ahora));
  const hoyMarcado=dias.some(d=>d.fecha===hoy),config=configPago(p.user_id);
  const botonDia=supervisor||(!E.registro&&!hoyMarcado);
  if(diario)return `<article><header><h3>${esc(p.nombre)}</h3><span class="bt-estado">Por día</span></header>
   <strong>${cantidadDias(supervisor?config.jornadas:dias.length)}</strong>
   <p>${hoyMarcado?'Hoy figura como trabajado':'Días trabajados en la semana'}</p>
   ${botonDia?`<div class="bt-fichar"><button data-bt="dia" data-id="${id}" ${E.loading||!navigator.onLine?'disabled':''}>${supervisor?'Registrar día trabajado':'Marcar hoy como trabajado'}</button></div>`:''}
   ${listaDias(dias,id,supervisor)}${supervisor?resumenPago(p):''}</article>`;
  return `<article class="${p.pausa_desde?'bt-en-pausa':p.activa?'bt-en-jornada':''}"><header><h3>${esc(p.nombre)}</h3><span class="bt-estado ${p.pausa_desde?'paused':p.activa?'on':''}">${p.pausa_desde?'Ⅱ En pausa':p.activa?'● En jornada':'Fuera de jornada'}</span></header><strong>${horas(p.segundos)}</strong><p>${p.pausa_desde?'Pausa desde '+fecha(p.pausa_desde):p.activa?'Entrada: '+fecha(p.activa.entrada):'Sin jornada abierta'}</p><small>Cerradas: ${horas(p.segundos_cerrados)}${p.segundos>p.segundos_cerrados?' · total incluye tiempo en curso':''}</small>${listaDias(dias.filter(d=>d.marca),id,supervisor)}${supervisor?`<div class="bt-fichar"><button data-bt="fichar" data-id="${id}">${p.activa?'Anotar salida':p.pausa_desde?'Agregar horario':'Anotar entrada'}</button></div>${resumenPago(p)}`:''}</article>`;
 }
 function listaDias(dias,id,supervisor){
  if(!dias.length)return '';
  return `<ul class="bt-dias-trabajados">${dias.map(d=>`<li>${fmtDate(d.fecha)}${supervisor&&d.marca?` <button data-bt="quitar-dia" data-id="${id}" data-fecha="${d.fecha}" data-marca="${esc(d.marca)}" aria-label="Quitar día ${fmtDate(d.fecha)}">Quitar</button>`:''}</li>`).join('')}</ul>`;
 }
 function render(){
  const r=$('bt-raiz');if(!r)return;
  if(!E.data){r.innerHTML=`<div class="bt-vacio">${E.error?esc(E.error):'Cargando bitácora…'}${E.error?'<button data-bt="actualizar">Reintentar</button>':''}</div>`;return;}
  const d=E.data,supervisor=d.yo.rol==='supervisor',persona=d.personas[0],activa=persona?.activa,pausa=persona?.pausa_desde;
  const abiertos=new Set([...r.querySelectorAll('.bt-fila[open]')].map(f=>f.dataset.persona));
  const hoyAbierto=Boolean($('bt-marcas-hoy')?.open);
  const cabecera=`<div class="bt-cab"><div><span class="bt-eyebrow">MARCIAL · EQUIPO</span><h2>${supervisor?'Asistencia del equipo':'Mi bitácora'}</h2><p>${supervisor?(E.diaria?'Asistencia por fecha':'Asistencia y pagos de la semana'):porDia(persona||{})?'Registrá cada día trabajado':'Marcá al empezar y al terminar tu jornada'}</p></div><button data-bt="actualizar" aria-label="Actualizar bitácora" ${E.loading?'disabled':''}>↻</button></div>
  ${E.error?`<div class="bt-error" role="alert">${esc(E.error)} <button data-bt="actualizar">Actualizar</button></div>`:''}
  ${E.aviso&&(supervisor||!E.registro)?`<p role="status" class="bt-confirmado">✓ ${esc(E.aviso)}</p>`:''}
  ${supervisor?`<nav class="bt-vistas" aria-label="Vistas de Bitácora"><button data-bt="semanal" aria-pressed="${!E.diaria}" ${E.loading?'disabled':''}>Horas y pagos</button><button data-bt="diaria" aria-pressed="${!!E.diaria}" ${E.loading?'disabled':''}>Asistencia diaria</button></nav>`:''}`;
  if(supervisor&&E.diaria){
   r.innerHTML=cabecera+asistencia.tablero(d,E.dia||asistencia.diaArg(Date.parse(d.ahora)),E.busqueda,abiertos);
   return;
  }
  r.innerHTML=cabecera+`
  ${!supervisor&&!porDia(persona||{})&&!E.registro?`<section class="bt-marca ${pausa?'pausada':activa?'activa':''}"><div><b>${pausa?'En pausa':activa?'Estás en jornada':'Fuera de jornada'}</b><p>${pausa?'Desde '+fecha(pausa)+' · este tiempo no suma horas':activa?'Entrada: '+fecha(activa.entrada):'Tu próxima entrada queda registrada con la hora del sistema'}</p></div><div class="bt-marcacion-acciones">${(activa||pausa)&&!E.pending?`<button data-bt="${pausa?'reanudar':'pausa'}" ${E.busy||E.loading||!navigator.onLine?'disabled':''}>${pausa?'▶ Reanudar':'Ⅱ Pausar'}</button>`:''}<button data-bt="marcar" ${E.busy||E.loading||!navigator.onLine?'disabled':''}>${E.busy?'Guardando…':E.pending?'Reintentar '+E.pending.accion:pausa?'Terminar jornada':activa?'Marcar salida':'Marcar entrada'}</button></div></section>`:''}
  ${!supervisor&&!porDia(persona||{})&&!E.registro?asistencia.personal(d,ahoraServidor()):''}
  <div class="bt-semana">${E.registro?`<button data-bt="anterior" aria-label="Semana anterior" ${E.loading||E.busy?'disabled':''}>←</button>`:''}<b>${fmtDate(d.semana)} — ${fmtDate(sumarDias(d.semana,6))}</b>${E.registro?`<button data-bt="siguiente" aria-label="Semana siguiente" ${E.loading||E.busy?'disabled':''}>→</button><button data-bt="hoy" ${E.loading||E.busy?'disabled':''}>Esta semana</button>`:''}<button data-bt="registro" ${E.loading||E.busy?'disabled':''}>${E.registro?'Volver a esta semana':'Consultar registro'}</button>${supervisor?'<button data-bt="agregar">Agregar registro</button><button data-bt="trabajador">＋ Agregar trabajador</button><button data-bt="historial-pagos">Historial de pagos</button>':''}</div>
  <div class="bt-personas">${d.personas.map(p=>tarjetaPersona(p,supervisor)).join('')}</div>
  ${d.jornadas.length||d.personas.some(p=>!porDia(p))?`<section class="bt-registros"><h3>Registros de la semana</h3>${d.jornadas.length?`<div class="bt-tabla"><table><thead><tr>${supervisor?'<th>Persona</th>':''}<th>Entrada</th><th>Salida</th><th>Horas en esta semana</th>${supervisor?'<th></th>':''}</tr></thead><tbody>${d.jornadas.map(j=>`<tr>${supervisor?`<td><b>${esc(j.nombre)}</b></td>`:''}<td>${fecha(j.entrada)}</td><td>${fecha(j.salida)}${j.fin_pausa?'<span class="bt-corte">Pausa</span>':''}</td><td><b>${horas(j.segundos_semana)}</b></td>${supervisor?`<td><div class="bt-fila-acciones"><button data-bt="editar" data-id="${esc(j.id)}">Corregir</button><button class="bt-eliminar" data-bt="eliminar" data-id="${esc(j.id)}" ${!j.salida?'disabled title="Registrá la salida primero"':''}>Eliminar</button></div></td>`:''}</tr>`).join('')}</tbody></table></div>`:'<p>No hay marcaciones en esta semana.</p>'}</section>`:''}
  ${supervisor&&d.cambios.length?`<details class="bt-auditoria"><summary>Correcciones registradas (${d.cambios.length})</summary>${d.cambios.map(c=>`<article><b>${esc(c.autor)} · ${fecha(c.en)}</b>${c.motivo?`<p>${esc(c.motivo)}</p>`:''}<p>${c.antes?fecha(c.antes.entrada)+' → '+fecha(c.antes.salida):'Sin registro previo'}<br><strong>${c.accion==='eliminar'?'Registro eliminado':fecha(c.despues.entrada)+' → '+fecha(c.despues.salida)}</strong></p></article>`).join('')}</details>`:''}
  <p class="bt-actualizado">Actualizado ${fecha(d.ahora)} · horario de Argentina${!navigator.onLine?' · Sin conexión':''}</p>`;
  if(hoyAbierto&&$('bt-marcas-hoy'))$('bt-marcas-hoy').open=true;
 }
 async function marcar(accion){
  if(E.registro||E.busy||E.loading||!E.data||!navigator.onLine)return;const ep=E.epoch;
  if(!E.pending)pendiente({op:crypto.randomUUID(),accion:accion||(E.data.personas[0]?.activa||E.data.personas[0]?.pausa_desde?'salida':'entrada')});
  E.busy=true;E.error='';E.aviso='';render();
  const accionPendiente=E.pending.accion;
  try{
   await rpc('bitacora_marcar',{p_op:E.pending.op,p_accion:accionPendiente});
   if(ep===E.epoch){
    E.aviso={entrada:'Entrada registrada',salida:'Salida registrada',pausa:'Pausa registrada',reanudar:'Jornada reanudada'}[accionPendiente];
    pendiente(null);
   }
  }
  catch(e){if(ep===E.epoch){E.error=e.message||'No se pudo confirmar. Reintentá la misma marcación.';if(e.confirmado)pendiente(null);}}
  finally{if(ep===E.epoch){E.busy=false;if(!E.error)await cargar();else render();}}
 }
 function eliminar(id){
  if(E.data?.yo.rol!=='supervisor'||E.busy)return;
  const j=E.data.jornadas.find(x=>x.id===id);if(!j?.salida)return;
  const m=document.createElement('div');m.id='bt-modal';m.className='bt-overlay';const ep=E.epoch;
  m.innerHTML=`<form class="bt-dialog" role="dialog" aria-modal="true" aria-labelledby="bt-titulo"><h3 id="bt-titulo">Eliminar registro</h3><p><b>${esc(j.nombre)}</b><br>${fecha(j.entrada)} → ${fecha(j.salida)}</p><p>Se quitará del registro y del total de horas. El cambio quedará en la auditoría.</p><div id="bt-form-error" role="alert"></div><div class="bt-form-acciones"><button type="button" data-cancelar>Cancelar</button><button type="submit" class="bt-eliminar">Eliminar</button></div></form>`;
  $('bt-modal')?.remove();document.body.appendChild(m);let busy=false;
  m.onclick=e=>{if(!busy&&(e.target===m||e.target.closest('[data-cancelar]')))m.remove();};
  m.querySelector('form').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;m.querySelectorAll('button').forEach(b=>b.disabled=true);
   try{await rpc('bitacora_eliminar',{p_id:j.id,p_version:j.version});if(ep===E.epoch){m.remove();await cargar();}}
   catch(err){if(ep===E.epoch&&m.isConnected)m.querySelector('[role="alert"]').textContent=err.message||'No se pudo eliminar. Reintentá.';}
   finally{busy=false;m.querySelectorAll('button').forEach(b=>b.disabled=false);}
  };m.querySelector('[data-cancelar]').focus();
 }
 function formularioEquipo(titulo,contenido,accion,guardar){
  const m=document.createElement('div');
  m.id='bt-modal';m.className='bt-overlay';
  m.innerHTML=`<form class="bt-dialog" role="dialog" aria-modal="true" aria-labelledby="bt-titulo">
   <h3 id="bt-titulo">${titulo}</h3>${contenido}
   <div id="bt-form-error" role="alert"></div>
   <div class="bt-form-acciones"><button type="button" data-bt="cancelar">Cancelar</button><button type="submit">${accion}</button></div></form>`;
  $('bt-modal')?.remove();document.body.appendChild(m);
  const f=m.querySelector('form'),ep=E.epoch;
  let guardando=false,operacion,ultimoPedido;
  m.onclick=e=>{if(!guardando&&(e.target===m||e.target.closest('[data-bt="cancelar"]')))m.remove();};
  f.onsubmit=async e=>{
   e.preventDefault();if(guardando)return;
   const error=f.querySelector('[role="alert"]');
   const habilitados=[...f.elements].filter(el=>!el.disabled);
   try{
    error.textContent='';
    const {metodo,datos}=guardar(f),pedido=JSON.stringify(datos);
    if(pedido!==ultimoPedido){operacion=crypto.randomUUID();ultimoPedido=pedido;}
    guardando=true;habilitados.forEach(el=>el.disabled=true);
    await rpc(metodo,{...datos,p_op:operacion});
    if(ep===E.epoch){
     if(metodo==='bitacora_registrar_dia')E.aviso=(datos.p_quitar?'Día quitado':'Día trabajado registrado')+' · '+fmtDate(datos.p_fecha);
     m.remove();await cargar();
    }
   }catch(err){if(ep===E.epoch)error.textContent=err.message||'No se pudo guardar. Reintentá.';}
   finally{guardando=false;habilitados.forEach(el=>el.disabled=false);}
  };
  return f;
 }
 function agregarTrabajador(){
  if(E.data?.yo.rol!=='supervisor')return;
  const f=formularioEquipo('Agregar trabajador',
   '<label>Nombre y apellido<input name="nombre" maxlength="80" required autocomplete="off"></label>',
   'Agregar trabajador',form=>({metodo:'bitacora_agregar_trabajador',datos:{p_nombre:form.elements.nombre.value.trim()}}));
  f.elements.nombre.focus();
 }
 function registrarDia(id,fechaInicial,marca){
  const p=E.data.personas.find(p=>p.user_id===id);
  if(!p)return;
  const supervisor=E.data.yo.rol==='supervisor',hoy=asistencia.diaArg(ahoraServidor());
  const fecha=fechaInicial||(hoy>=E.semana&&hoy<=sumarDias(E.semana,6)?hoy:E.semana);
  const titulo=marca?'Quitar día trabajado':'Registrar día trabajado';
  const campo=supervisor&&!marca?`<label>Fecha trabajada<input type="date" name="fecha" required value="${fecha}" max="${hoy}"></label>`:`<p>${fmtDate(fecha)}</p>`;
  const f=formularioEquipo(titulo,`<p><b>${esc(p.nombre)}</b></p>${campo}`,marca?'Quitar día':'Guardar día',form=>({
   metodo:'bitacora_registrar_dia',datos:{p_usuario:id,p_fecha:form.elements.fecha?.value||fecha,p_quitar:marca||null}
  }));
  (f.elements.fecha||f.querySelector('button[type="submit"]')).focus();
 }
 function editar(id,personaId){
  if(E.data?.yo.rol!=='supervisor')return;
  const persona=E.data.personas.find(p=>p.user_id===personaId);
  const j=persona?.activa||E.data.jornadas.find(x=>x.id===id);
  const cerrar=Boolean(persona?.activa);
  const ahora=new Date(Date.parse(E.data.ahora)+Date.now()-E.leidoEn).toISOString();
  const hoy=local(ahora).slice(0,10), semana=E.data.semana;
  const diaInicial=(!persona&&E.registro&&(hoy<semana||hoy>sumarDias(semana,6)))?semana:hoy;
  const entrada=local(j?.entrada),salida=local(j?.salida||(cerrar?ahora:null));
  const dia=entrada.slice(0,10)||diaInicial, diaSalida=salida.slice(0,10)||dia;
  const titulo=cerrar?'Anotar salida':j?'Corregir horario':persona?'Anotar entrada':'Agregar registro';
  const usuario=j?.user_id||personaId;
  const campos=`<label>Trabajador<select name="usuario" ${usuario?'disabled':''}>${E.data.personas.map(p=>`<option value="${esc(p.user_id)}" ${p.user_id===usuario?'selected':''}>${esc(p.nombre)}</option>`).join('')}</select></label>
   <label>Fecha<input name="fecha" type="date" required max="${hoy}" value="${dia}"></label>
   <div data-campos-horarios><div class="bt-horas"><label>Entrada<input name="entrada" type="time" required value="${entrada.slice(11)||(persona?local(ahora).slice(11):'')}"></label>
   <label>Salida<input name="salida" type="time" ${cerrar?'required':''} value="${salida.slice(11)}"></label></div>
   ${cerrar?'':'<p>Si todavía está trabajando, dejá la salida vacía.</p>'}
   <label class="bt-otro-dia"><input type="checkbox" name="otroDia" ${diaSalida!==dia?'checked':''}> La salida es otro día</label>
   <div data-fecha-salida ${diaSalida===dia?'hidden':''}><label>Fecha de salida<input type="date" name="fechaSalida" max="${hoy}" value="${diaSalida}"></label></div>
   <details class="bt-nota"><summary>Motivo (opcional)</summary><label>Motivo<input name="motivo" maxlength="500"></label></details></div>`;
  const f=formularioEquipo(titulo,campos,j&&!cerrar?'Guardar corrección':titulo==='Agregar registro'?'Guardar horario':titulo,form=>{
   const {usuario,fecha,entrada,salida,otroDia,fechaSalida,motivo}=form.elements;
   if(esDia())return {metodo:'bitacora_registrar_dia',datos:{p_usuario:usuario.value,p_fecha:fecha.value,p_quitar:null}};
   const inicio=fecha.value+'T'+entrada.value;
   const fin=salida.value?(otroDia.checked?fechaSalida.value:fecha.value)+'T'+salida.value:null;
   const conservar=(valor,original)=>valor&&valor===local(original)?original:iso(valor);
   const desde=conservar(inicio,j?.entrada|| (persona?ahora:null));
   const hasta=conservar(fin,j?.salida||(cerrar?ahora:null));
   if(hasta&&Date.parse(hasta)<=Date.parse(desde))throw new Error('La salida debe ser posterior a la entrada. Si terminó otro día, elegí la fecha de salida.');
   return {metodo:'bitacora_corregir',datos:{p_id:j?.id||null,p_usuario:usuario.value,p_version:j?.version||null,p_entrada:desde,p_salida:hasta,p_motivo:motivo.value.trim()}};
  });
  const {otroDia,fecha,fechaSalida}=f.elements;
  function esDia(){return !j&&porDia(E.data.personas.find(p=>p.user_id===f.elements.usuario.value)||{});}
  function mostrarModalidad(){
   const diario=esDia(),bloque=f.querySelector('[data-campos-horarios]');
   bloque.hidden=diario;bloque.querySelectorAll('input').forEach(el=>el.disabled=diario);
   f.querySelector('h3').textContent=diario?'Registrar día trabajado':titulo;
   f.querySelector('button[type="submit"]').textContent=diario?'Guardar día':j&&!cerrar?'Guardar corrección':titulo==='Agregar registro'?'Guardar horario':titulo;
  }
  function mostrarFechaSalida(){
   f.querySelector('[data-fecha-salida]').hidden=!otroDia.checked;
   fechaSalida.required=otroDia.checked;f.elements.salida.required=cerrar||otroDia.checked;
   fechaSalida.min=fecha.value;
  }
  otroDia.onchange=()=>{if(otroDia.checked&&fechaSalida.value<=fecha.value)fechaSalida.value=sumarDias(fecha.value,1);mostrarFechaSalida();};
  fecha.oninput=mostrarFechaSalida;mostrarFechaSalida();f.elements.usuario.onchange=mostrarModalidad;mostrarModalidad();
  (esDia()?fecha:cerrar?f.elements.salida:f.elements.entrada).focus();
 }
 function cambiarVista(diaria){
  if(E.loading||E.data?.yo.rol!=='supervisor'||E.diaria===diaria)return;
  E.diaria=diaria;E.actual=true;E.registro=false;E.semana=null;E.data=null;cargar();
 }
 document.addEventListener('input',e=>{
  if(e.target.id==='bt-buscar'){E.busqueda=e.target.value;asistencia.filtrar(E.busqueda);}
 });
 document.addEventListener('change',e=>{
  if(e.target.id!=='bt-dia'||!E.diaria||!E.data)return;
  if(!e.target.value||!e.target.validity.valid){e.target.reportValidity();return;}
  E.dia=e.target.value;E.data=null;cargar(true);
 });
 document.addEventListener('click',e=>{const b=e.target.closest('#bt-raiz [data-bt]');if(!b||b.disabled)return;const a=b.dataset.bt;if(a==='diaria'||a==='semanal')cambiarVista(a==='diaria');else if(a==='exportar')asistencia.exportar(E.data,E.dia||asistencia.diaArg(Date.parse(E.data.ahora)),dia=>rpc('bitacora_leer',{p_semana:dia}));else if(a==='marcar')marcar();else if(a==='pausa'||a==='reanudar')marcar(a);else if(a==='pagar'||a==='pago-pendiente')pagoCambiar(b.dataset.id,a==='pago-pendiente');else if(a==='historial-pagos')historialPagos();else if(a==='actualizar')cargar();else if(a==='calcular')calcular(b.dataset.id);else if(a==='eliminar')eliminar(b.dataset.id);else if(a==='trabajador')agregarTrabajador();else if(a==='dia'||a==='quitar-dia')registrarDia(b.dataset.id,b.dataset.fecha,b.dataset.marca);else if(a==='fichar')editar(null,b.dataset.id);else if(a==='agregar'||a==='editar')editar(b.dataset.id);else if(a==='registro'){E.registro=!E.registro;E.actual=true;E.semana=null;E.data=null;cargar();}else if(E.registro&&['hoy','anterior','siguiente'].includes(a)){E.actual=a==='hoy';E.semana=a==='hoy'?null:sumarDias(E.semana,a==='anterior'?-7:7);cargar();}});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('bt-modal')&&!document.querySelector('#bt-modal button[type="submit"]')?.disabled)$('bt-modal').remove();});
 window.addEventListener('online',()=>{if(activeTab==='bitacora')cargar();});window.addEventListener('offline',()=>{if(activeTab==='bitacora')render();});
 function refrescarVisible(){
  if(activeTab==='bitacora'&&!document.hidden&&!$('bt-modal')&&!document.activeElement?.matches('#bt-buscar,#bt-dia'))cargar();
 }
 document.addEventListener('visibilitychange',refrescarVisible);
 window.Bitacora={iniciar,permitido,abrir(){
  iniciar();limpiarDiario();E.registro=false;E.actual=true;E.semana=null;E.data=null;cargar(true);
  clearInterval(E.timer);E.timer=setInterval(refrescarVisible,30000);
  clearInterval(E.reloj);E.reloj=setInterval(()=>{
   if(activeTab==='bitacora'&&!document.hidden&&E.data&&$('bt-reloj'))asistencia.actualizarReloj(E.data,ahoraServidor());
  },1000);
 }};
})();
