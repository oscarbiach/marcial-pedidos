(()=>{
'use strict';
const zone='America/Argentina/Buenos_Aires';
const date=(d=new Date())=>d.toLocaleDateString('sv-SE',{timeZone:zone});
const shift=(day,n)=>new Date(Date.parse(day+'T12:00Z')+n*86400000).toISOString().slice(0,10);
const label=day=>new Date(day+'T12:00Z').toLocaleDateString('es-AR',{weekday:'short',day:'2-digit',month:'short',year:'numeric',timeZone:zone});
const stamp=ts=>new Date(ts).toLocaleString('es-AR',{dateStyle:'short',timeStyle:'short',timeZone:zone});
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const source=()=>sb.from('comprobantes_revisiones');
function plan(history,receipts,today){
 const monday=shift(today,-((new Date(today+'T12:00Z').getUTCDay()+6)%7));
 const start=['2026-12-07',shift(monday,-7),...history.map(x=>x.dia),...receipts.map(x=>x.recibido)].filter(Boolean).sort()[0];
 const days=[];
 for(let day=today;day>=start;day=shift(day,-1)){
  const log=history.filter(x=>x.dia===day);
  const last=log[0],active=receipts.filter(x=>x.recibido===day&&!x.eliminado_en);
  const pending=active.filter(x=>x.revisar).length;
  const diff=last&&(pending||last.hallados!==active.length||active.some(x=>x.creado>last.creado));
  const state=!last?'Sin revisar':last.estado==='Completo'&&diff?'Pendiente':last.estado;
  const weekly=day<monday&&day>=shift(monday,-7)&&!log.some(x=>x.semanal&&x.estado==='Completo'&&date(new Date(x.creado))>=monday);
  const why=[day===today?'Hoy · abierto':day>=shift(today,-3)?'Diaria':'',weekly?'Control semanal':'',day!==today&&state!=='Completo'?'Recuperar':''].filter(Boolean);
  days.push({day,log,state,weekly,why,active:active.length,pending});
 }
 return days;
}
async function show(root,receipts,back){
 root.innerHTML='<div class="line"><button id="rv-back">← Comprobantes</button><h2>Historial de revisiones</h2></div><p role="status">Consultando historial…</p>';
 const $=s=>root.querySelector(s);
 $('#rv-back').onclick=back;
 const history=[];
 for(;;){
  const {data,error}=await source().select('*').order('creado',{ascending:false}).order('id').range(history.length,history.length+499);
  if(!root.isConnected)return;
  if(error){$('[role=status]').textContent='No se pudo consultar el historial. Volvé a intentarlo.';return}
  history.push(...data);if(data.length<500)break;
 }
 const today=date(),days=plan(history,receipts,today);
 const due=days.filter(x=>x.why.length);
 const badge=s=>'<span class="review-badge" data-state="'+s+'">'+s+'</span>';
 $('[role=status]').remove();
 root.insertAdjacentHTML('beforeend',`<div class="review-info"><b>${due.length} días en el recorrido</b> · ${days.filter(x=>x.weekly).length} de control semanal
 <p>Hoy sigue abierto hasta mañana. Se vuelven a mirar los tres días anteriores, la última semana cerrada y las fechas sin completar desde el ${label(days.at(-1).day)}.</p></div>
 <div class="columns"><section><div class="line"><button class="primary" data-scope="due">Para revisar</button><button data-scope="all">Todo el historial</button><input aria-label="Buscar día" type="date" max="${today}"></div><div class="review-days"></div></section><article></article></div>`);
 let scope='due',selected=due.find(x=>x.state==='Incompleto')||due.at(-1),saving=false;
 function draw(){
  const day=$('[type=date]').value;
  const list=day?days.filter(x=>x.day===day):scope==='due'?due:days;
  if(!list.includes(selected))selected=list[0];
  $('.review-days').innerHTML=list.map(x=>`<button data-day="${x.day}" aria-pressed="${x===selected}"><span>${label(x.day)}<small>${x.why.join(' · ')||'Revisado'} · ${x.active} en Marcial</small></span>${badge(x.state)}</button>`).join('')||'<p>Sin registros para esa fecha.</p>';
  const a=$('article');
  if(!selected){a.replaceChildren();return}
  const x=selected,last=x.log[0];
  a.innerHTML=`<div class="line"><h2 class="push">${label(x.day)}</h2>${badge(x.state)}</div>
  <p>${x.active} en Marcial · ${x.pending} comprobantes por revisar</p>
  ${last?`<div class="hint"><b>Último control · ${stamp(last.creado)}</b><p>${last.chats} chats · ${last.hallados} comprobantes · ${last.incidencias} incidencias</p>${esc(last.nota)}</div>`:'<p>Todavía no se registró un recorrido.</p>'}
  <button class="primary review-start">${last?'Actualizar revisión':'Registrar revisión'}</button>
  <div class="review-edit"></div>
  <details><summary>Historial del día (${x.log.length})</summary>${x.log.map(l=>`<p><b>${stamp(l.creado)} · ${l.estado}</b> ${l.semanal?'· Semanal':''}<br>${l.chats} chats · ${l.hallados} comprobantes · ${l.incidencias} incidencias<br>${esc(l.nota)}</p>`).join('')}</details>`;
  $('.review-start').onclick=()=>edit(x,last);
 }
 function edit(x,last){
  const blocked=x.day===today||x.pending>0;
  $('.review-start').hidden=true;
  $('.review-edit').innerHTML=`<form><div class="grid">
  <label>Estado<select name="estado"><option>Incompleto</option><option>Pendiente</option><option ${blocked?'disabled':''}>Completo</option></select></label>
  ${['chats','hallados','incidencias'].map((k,i)=>'<label>'+['Chats revisados','Comprobantes únicos','Incidencias abiertas'][i]+'<input type="number" min="0" required name="'+k+'" value="'+(last?.[k]??0)+'"></label>').join('')}
  <label class="wide">Punto de corte o tarea pendiente<textarea name="nota" maxlength="1500" placeholder="Último chat, hora y qué falta revisar"></textarea></label></div>
  <label><input type="checkbox" name="cotejado"> Verifiqué todos los chats, el grupo, Marcial y la planilla</label>
  ${x.weekly?'<label><input type="checkbox" name="semanal"> Hice el control semanal de este día</label>':''}
  <p role="alert">${blocked?x.day===today?'Hoy queda abierto hasta mañana.':'Resolvé los comprobantes pendientes antes de cerrar.':''}</p>
  <footer><button class="primary">Guardar revisión</button><button type="button">Cancelar</button></footer></form>`;
  const f=$('form'),warn=f.querySelector('[role=alert]');
  f.querySelector('[type=button]').onclick=draw;
  f.onsubmit=async e=>{
   e.preventDefault();if(saving)return;
   const r=Object.fromEntries(new FormData(f));r.dia=x.day;r.anterior=last?.id||null;
   for(const k of ['chats','hallados','incidencias'])r[k]=Number(r[k]);
   r.cotejado=!!r.cotejado;r.semanal=!!r.semanal;r.nota=r.nota.trim();
   if(r.estado==='Completo'&&(blocked||!r.cotejado||r.incidencias||!r.chats||r.hallados!==x.active)){warn.textContent='Para cerrar, cotejá todas las fuentes, resolvé las incidencias y verificá los recuentos.';return}
   if(r.estado!=='Completo'&&!r.nota){warn.textContent='Anotá dónde retomar la revisión.';return}
   saving=true;f.querySelector('button').disabled=true;
   const {error}=await source().insert(r).select('id').single();
   saving=false;if(!root.isConnected)return;
   if(error){warn.textContent='No se guardó. Volvé a abrir el historial y verificá los datos actuales.';f.querySelector('button').disabled=false;return}
   await show(root,receipts,back);
   root.querySelector('.review-info')?.insertAdjacentHTML('afterbegin','<b>Guardado · '+label(x.day)+' · '+r.estado+'</b><br>');
  };
 }
 $('.review-days').onclick=e=>{const b=e.target.closest('[data-day]');if(b&&!saving){selected=days.find(x=>x.day===b.dataset.day);draw()}};
 root.querySelectorAll('[data-scope]').forEach(b=>b.onclick=()=>{if(saving)return;scope=b.dataset.scope;$('[type=date]').value='';root.querySelectorAll('[data-scope]').forEach(el=>el.classList.toggle('primary',el===b));draw()});
 $('[type=date]').onchange=()=>{if(!saving)draw()};
 draw();
}
window.RevisionesMarcial={show};
})();
