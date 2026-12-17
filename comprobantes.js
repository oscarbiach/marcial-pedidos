(()=>{
'use strict';
const d=document.getElementById('cp-panel');
const $=s=>d.querySelector(s), esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'});
const key=s=>String(s||'').replace(/\s/g,'').toUpperCase();
const fields={cliente:'Cliente / negocio',transaccion:'ID de transacción',importe:'Importe',moneda:'Moneda',fecha:'Fecha de transferencia',hora:'Hora',ordenante:'Ordenante',destinatario:'Destinatario',origen:'Banco de origen',destino:'Banco de destino',recibido:'Fecha de recepción',chat:'Chat de origen',otros:'Otros datos y texto completo'};
const money=r=>r.importe==null?'Sin importe':(r.moneda||'—')+' '+Number(r.importe).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const automatic=r=>r.captura_kapso===true;
const displayClient=r=>r.cliente||(automatic(r)&&r.chat?'Chat: '+r.chat:'Sin identificar');
const status=r=>r.eliminado_en?'<span class="pending">En papelera</span>':r.revisar?'<span class="pending">Por revisar</span>':'<span class="ok">Confirmado</span>';
const table=()=>sb.from('marcial_comprobantes'), bucket=()=>sb.storage.from('marcial-comprobantes');
let timer,rows=[],selected,url,session=0,busy=false;
function release(){if(url)URL.revokeObjectURL(url);url=null}
function notice(s){$('.notice').textContent=s}
function draw(){
 const q=$('input[type=search]').value.trim().toLowerCase(),date=$('nav [type=date]').value,filter=$('select').value;
 const list=rows.filter(r=>(!date||r.recibido===date)&&(!q||[...Object.keys(fields),'chat_telefono'].some(k=>String(r[k]??'').toLowerCase().includes(q))||key(r.transaccion).includes(key(q))));
 const active=list.filter(r=>!r.eliminado_en);
 const shown=filter==='trash'?list.filter(r=>r.eliminado_en):active.filter(r=>!filter||(r.revisar?'rev':'ok')===filter);
 const valid=active.filter(r=>!r.revisar), totals=new Map();
 for(const r of valid)totals.set(r.moneda,(totals.get(r.moneda)||0)+Math.round(r.importe*100));
 $('.stats').innerHTML='<button data-f="">Total confirmado<b>'+([...totals].map(([moneda,v])=>esc(money({moneda,importe:v/100}))).join('<br>')||'—')+'</b></button><button data-f="ok">Confirmados<b>'+valid.length+'</b></button><button data-f="rev">Por revisar<b>'+(active.length-valid.length)+'</b></button><button data-f="trash">Papelera<b>'+(list.length-active.length)+'</b></button>';
 $('.rows').innerHTML=shown.map((r,i)=>`<button class="row" data-r="${r.registro}" aria-pressed="${selected===r.registro}" style="animation-delay:${Math.min(i,8)*20}ms"><span class="avatar">${esc((r.cliente||'?').slice(0,2).toUpperCase())}</span><span>${esc(displayClient(r))}${r.cliente&&r.chat?'<small>Chat: '+esc(r.chat)+'</small>':''}<small>De: ${esc(r.ordenante||'Sin identificar')}</small><small>Para: ${esc(r.destinatario||'Sin identificar')}</small><small>${esc(r.hora?.slice(0,5)||r.recibido)} · ${esc(r.transaccion||'ID pendiente')}</small></span><span class="right">${esc(money(r))}<small>${status(r)}</small></span></button>`).join('')||'<div class="card">Sin comprobantes para estos filtros.</div>';
 d.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===filter)));
 return shown;
}
const required=['cliente','importe','moneda','fecha','transaccion'];
const missing=r=>required.filter(k=>!r[k]);
function filesHTML(r){
 return '<div class="line">'+r.archivos.map((path,i)=>'<button type="button" data-file="'+i+'">Ver '+(path.endsWith('.pdf')?'PDF':'foto')+' '+(i+1)+'</button>').join('')+'</div><div class="preview"></div>';
}
function bindFiles(r,root){
 if(window.PuestosMarcial?.permite('comprobantes.archivos')===false)return;
 root.querySelectorAll('[data-file]').forEach(b=>b.onclick=async()=>{
  const dest=root.querySelector('.preview'),path=r.archivos[b.dataset.file];
  const ticket=crypto.randomUUID();dest.dataset.ticket=ticket;dest.textContent='Abriendo…';
  const {data,error}=await bucket().download(path);
  if(!dest.isConnected||dest.dataset.ticket!==ticket)return;
  if(!permitido()||window.PuestosMarcial?.permite('comprobantes.archivos')===false){
   dest.replaceChildren();release();return
  }
  if(error){dest.textContent='No se pudo abrir el original.';return}
  showFile(data,path,dest);
 });
}
function showFile(blob,name,dest){
 release();url=URL.createObjectURL(blob);
 dest.innerHTML=(blob.type==='application/pdf'||name.endsWith('.pdf')?'<iframe title="Comprobante PDF" src="'+url+'"></iframe>':'<img alt="Comprobante" src="'+url+'">')+'<a href="'+url+'" download="'+esc(name)+'">Descargar original</a>';
}
async function update(r,changes,message){
 if(busy)return;
 busy=true;const v=session;
 try{
  const {data,error}=await table().update(changes).eq('registro',r.registro).eq('version',r.version).select('*').single();
  if(v!==session)return;
  if(error||!data)throw Error();
  rows=rows.map(x=>x.registro===data.registro?data:x);
  const shown=draw();detail(shown.find(x=>x.registro===data.registro)||shown[0]);notice(message);
 }catch{if(v===session)notice('No se pudo confirmar el cambio. Actualizá para ver la última versión.')}
 finally{busy=false}
}
function detail(r){
 release();selected=r?.registro;draw();
 const a=$('article');
 if(!r){a.innerHTML='<h2>Sin selección</h2><p>Elegí un comprobante de la lista o agregá uno nuevo.</p>';return}
 const needs=missing(r);
 const actions=r.eliminado_en?'<button class="primary" id="cp-restore">Restaurar comprobante</button>':
 (r.revisar?'<button class="confirm" id="cp-confirm">✓ Confirmar comprobante</button>':'')+'<button id="cp-edit">Editar</button><button class="danger" id="cp-delete">Eliminar</button>';
 a.innerHTML=`<div class="line"><h2 class="push">${esc(displayClient(r))}</h2>${status(r)}</div>
 <h2 class="amount">${esc(money(r))}</h2>
 ${r.revisar&&!r.eliminado_en?'<div class="hint">'+(needs.length?'Para confirmar completá '+needs.map(k=>fields[k]).join(', ')+'.':'Revisá el original y confirmá los datos para incluirlo en el total.')+'</div>':''}
 <div class="line actions">${actions}</div><div class="question"></div>
 <div class="grid">${Object.entries(fields).slice(1).filter(([k])=>!['importe','moneda'].includes(k)&&!(k==='chat'&&automatic(r)&&!r.cliente)&&r[k]).map(([k,label])=>`<div class="${['otros','transaccion'].includes(k)?'wide':''}"><small>${label}</small>${esc(['fecha','recibido'].includes(k)?r[k].split('-').reverse().join('/'):r[k])}</div>`).join('')}</div>
 ${automatic(r)?`<p class="hint">${r.cliente?'':'Identificá al cliente por el chat. El ordenante puede ser otra persona. '}Verificá el cliente, el destinatario y el importe contra el original. Confirmar no acredita fondos.</p>`:''}
 ${filesHTML(r)}<details><summary>Datos del registro</summary><small>Registro ${esc(r.registro)}</small><small>La confirmación valida los datos del comprobante. La acreditación se comprueba en el banco.</small></details>`;
 bindFiles(r,a);
 if(r.eliminado_en){$('#cp-restore').onclick=()=>update(r,{eliminado_en:null},'Comprobante restaurado.');return}
 $('#cp-edit').onclick=()=>edit(r);
 if(r.revisar)$('#cp-confirm').onclick=()=>{
  if(!permitido()||window.PuestosMarcial?.permite('comprobantes.confirmar')===false)return;
  if(needs.length)return edit(r,true);
  return update(r,{revisar:false},'Comprobante confirmado e incluido en el total.');
 };
 $('#cp-delete').onclick=()=>{
  $('.question').innerHTML='<p>¿Mover este comprobante a la papelera? Se quitará del total y podrás restaurarlo.</p><div class="line"><button class="danger">Mover a papelera</button><button>Cancelar</button></div>';
  $('.question button').onclick=()=>update(r,{eliminado_en:new Date().toISOString()},'Comprobante eliminado. Podés recuperarlo en Papelera.');
  $('.question button:last-child').onclick=()=>$('.question').replaceChildren();
 };
}
async function refreshWA(v){
 const panel=$('#cp-wa');
 if(!panel||!window.GestionUI?.admin()||window.PuestosMarcial?.permite('comprobantes.archivos')===false||
    window.PuestosMarcial?.permite('comprobantes.crear')===false){
   if(panel)panel.replaceChildren();return
 }
 const {data,error}=await sb.rpc('wa_bus_panel');
 if(v!==session||!panel.isConnected||busy)return;
 const open=panel.querySelector('details')?.open;
 panel.replaceChildren();
 if(error||!data||typeof data.activo!=='boolean'||!permitido())return;
 const details=document.createElement('details');
 details.open=!!open;
 const summary=document.createElement('summary');
 summary.textContent='Captura de WhatsApp · '+(data.activo?'Activa':'Pausada');
 details.append(summary);
 const metric=document.createElement('p');
 metric.textContent='IA · Últimos 30 días · '+(data.usd==null?'Sin costo calculado':'USD '+Number(data.usd).toFixed(4)+' estimados')+
   (data.sin_costo?' · '+data.sin_costo+' llamadas sin precio':'');
 details.append(metric);
 function action(root,label,op,id=null){
   const btn=document.createElement('button');btn.type='button';btn.textContent=label;
   btn.onclick=async()=>{
    if(v!==session||!permitido()||!btn.isConnected||busy)return;
    if(['procesar','reintentar'].includes(op)&&!window.confirm('Verificá el chat y la hora. ¿Es un comprobante de cobro que querés enviar a OpenAI?'))return;
    if(op==='activar'&&!window.confirm('¿Activar la captura de comprobantes nuevos y reanudar la cola?'))return;
    btn.disabled=true;
    try{
     const r=await sb.rpc('wa_bus_manage',{p_module:'comprobantes',p_action:op,p_key:id});
     if(r.error)throw Error();
     if(v===session)await refreshSummary();
    }catch{if(v===session)notice('No se pudo actualizar WhatsApp. Revisá permisos y conexión.')}
    finally{btn.disabled=false}
   };
   root.append(btn);
 }
 action(details,data.activo?'Pausar captura':'Activar captura',data.activo?'pausar':'activar');
 if(data.items?.length){
   const help=document.createElement('p');
   help.textContent='Verificá en WhatsApp los adjuntos sin identificar. Se muestran hasta 50 pendientes. Solo seleccioná cobros de clientes.';
   details.append(help);
 }
 for(const x of data.items||[]){
   const line=document.createElement('div');line.className='line';
   const title=document.createElement('span');
   title.textContent=[new Date(x.occurred_at).toLocaleString('es-AR',{timeZone:'America/Argentina/Buenos_Aires'}),
     x.tel||'Sin teléfono',x.mime,x.motivo||'Sin identificar'].join(' · ');
   line.append(title);
   if(data.activo&&x.tel)action(line,x.estado==='error'?'Reintentar':'Es un comprobante',x.estado==='error'?'reintentar':'procesar',x.mensaje);
   action(line,'Descartar','descartar',x.mensaje);
   details.append(line);
 }
 panel.append(details);
}

async function appendIncoming(v,latest){
 const {data,error}=await table().select('*').eq('captura_kapso',true).is('eliminado_en',null)
  .order('creado',{ascending:false}).limit(100);
 if(error||!data?.some(r=>r.registro===latest)||v!==session||busy||!permitido()||!d.children.length||$('.workspace').hidden)return false;
 const seen=new Set(rows.map(r=>r.registro));
 const incoming=data.filter(r=>!seen.has(r.registro));
 rows=[...incoming,...rows].sort((a,b)=>b.recibido.localeCompare(a.recibido)||String(b.creado).localeCompare(String(a.creado)));
 const shown=draw();
 if(!selected&&shown.length)detail(shown[0]);
 return shown.some(r=>r.registro===latest);
}
async function refreshSummary(){
 if(busy||document.hidden||!d.children.length||$('.workspace').hidden)return;
 if(!permitido()){close();return}
 const v=session;
 try{
  const {data,error}=await sb.rpc('cp_resumen');
  if(v!==session||!d.children.length||busy||$('.workspace').hidden)return;
  const box=$('#cp-summary');
  if(error?.code==='42501'){close();return}
  if(error||!data){box.textContent='';return}
  const parts=[];
  if(data.alerta)parts.push(data.alerta);
  if(data.pendientes)parts.push(data.pendientes+' en proceso');
  if(data.errores)parts.push(data.errores+' con error de lectura');
  if(data.duplicados)parts.push(data.duplicados+' posibles duplicados en las últimas 24 h');
  box.textContent=parts.length?'WhatsApp · '+parts.join(' · '):'';
  if(data.ultimo && !rows.some(r=>r.registro===data.ultimo)){
   let visible=false;
   try{visible=await appendIncoming(v,data.ultimo)}catch{}
   if(v!==session||busy||!d.children.length||$('.workspace').hidden)return;
   if(visible){await refreshWA(v);return}
   const b=document.createElement('button');b.textContent='Ver comprobantes nuevos';
   b.onclick=()=>{if(!busy&&!$('.workspace').hidden){
     for(const el of d.querySelectorAll('nav input,nav select'))el.value='';
     selected=data.ultimo;load()
   }};box.append(b);
  }
  await refreshWA(v);
 }catch{/* El circuito manual sigue disponible. */}
}
async function load(){
 const v=++session;let all=[];
 for(;;){
  const {data,error}=await table().select('*').order('recibido',{ascending:false}).order('creado',{ascending:false}).order('registro').range(all.length,all.length+499);
  if(v!==session||!d.children.length)return;
  if(error){notice('No se pudo consultar Supabase. Revisá la sesión y actualizá.');return}
  all=all.concat(data);if(data.length<500)break;
 }
 rows=window.PuestosMarcial?.permite('comprobantes.papelera')===false?all.filter(x=>!x.eliminado_en):all;void refreshSummary();$('#cp-new').disabled=false;$('#cp-history').disabled=false;
 if(rows.find(r=>r.registro===selected)?.eliminado_en)$('select').value='trash';
 const shown=draw();detail(shown.find(r=>r.registro===selected)||shown[0]);
}
async function upload(files){
 const paths=[];
 for(const f of files){
  const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];
  if(!ext||!f.size||f.size>15728640)throw Error('Adjuntá fotos o PDF de hasta 15 MB cada uno.');
  const hash=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
  const path=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')+'.'+ext;
  if(paths.includes(path))continue;
  const found=rows.find(r=>r.archivos.includes(path));if(found)throw Error(found.eliminado_en?'El archivo está en Papelera. Restauralo desde allí.':'El archivo ya está registrado. Revisá el original existente.');
  const {error}=await bucket().upload(path,f,{upsert:false,contentType:f.type});
  if(error&&!/duplicate|already exists/i.test(error.message)&&error.statusCode!=409)throw Error('No se pudo subir el original. Reintentá.');
  paths.push(path);
 }
 return paths;
}
function edit(r,complete=false){
 if(busy)return;
 release();const v=session;
 const pane=$('.editor');pane.hidden=false;$('.workspace').hidden=true;$('header').hidden=true;
 const input=k=>{
  const type=k==='importe'?'number':k==='hora'?'time':['fecha','recibido'].includes(k)?'date':'text';
  const val=esc(r?.[k]??(k==='recibido'?today():k==='moneda'&&!r?'ARS':''));
  return '<label class="'+(['cliente','otros'].includes(k)?'wide':'')+'">'+fields[k]+(k==='otros'?'<textarea name="otros">'+val+'</textarea>':'<input type="'+type+'" name="'+k+'" value="'+val+'" '+(k==='importe'?'min="0.01" step="0.01" placeholder="0,00"':k==='recibido'?'required':k==='hora'?'step="1"':k==='moneda'?'placeholder="ARS" pattern="[A-Za-z]{3}"':k==='transaccion'?'placeholder="Tal como figura en el original"':k==='cliente'?'placeholder="Nombre del cliente o comercio"':'')+'>')+'</label>';
 };
 pane.innerHTML=`<form><div class="line"><button type="button" id="cp-cancel">← Volver</button><h2>${r?'Revisar comprobante':'Nuevo comprobante'}</h2></div>
 <div class="columns"><div class="card original"><h3>Original</h3>${r?filesHTML(r):'<label class="drop"><strong>＋ Elegir fotos o PDF</strong><span>Arrastrá los archivos acá o tocá para buscar</span><small>Hasta 12 archivos de 15 MB cada uno</small><input type="file" multiple required accept="image/jpeg,image/png,image/webp,application/pdf"></label><div class="line picks"></div><div class="preview"></div>'}</div>
 <div class="card"><h3>Datos de la transferencia</h3><div class="grid">${required.map(input).join('')}</div>
 <details><summary>Titulares, bancos y hora</summary><div class="grid">${['ordenante','destinatario','origen','destino','hora'].map(input).join('')}</div></details>
 <details><summary>Chat y otros datos</summary><div class="grid">${['recibido','chat','otros'].map(input).join('')}</div></details>
 <p role="alert"></p><footer><button class="confirm" type="submit">✓ Guardar y confirmar</button><button type="submit" value="rev">Guardar por revisar</button></footer></div></div></form>`;
 const form=$('form'),alert=form.querySelector('[role=alert]');
 function exit(){release();pane.replaceChildren();pane.hidden=true;$('.workspace').hidden=false;$('header').hidden=false}
 $('#cp-cancel').onclick=()=>{if(!busy){exit();detail(r||draw()[0])}};
 if(r&&!r.revisar)form.dataset.confirmado='si';
 if(r&&window.PuestosMarcial?.permite('comprobantes.archivos')!==false){bindFiles(r,pane);pane.querySelector('[data-file]')?.click()}
 else{
  const picker=form.querySelector('[type=file]'),drop=$('.drop');
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');picker.files=e.dataTransfer.files;picker.onchange()};
  picker.onchange=()=>{
   release();$('.preview').replaceChildren();$('.picks').replaceChildren();
   for(const f of picker.files){
    const b=document.createElement('button');b.type='button';b.textContent=f.name;
    b.onclick=()=>showFile(f,f.name,$('.preview'));$('.picks').append(b);
   }
   $('.picks button')?.click();
  };
 }
 function mark(keys){
  for(const k of required)form.elements[k].setAttribute('aria-invalid',String(keys.includes(k)));
  if(keys.length){alert.textContent='Falta completar '+keys.map(k=>fields[k]).join(', ')+'. También podés guardar por revisar.';form.elements[keys[0]].focus()}
 }
 window.scrollTo(0,0);if(complete)mark(missing(r));
 form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const data=Object.fromEntries(Object.keys(fields).map(k=>[k,form.elements[k].value.trim()||null]));
  data.moneda=data.moneda?.toUpperCase()||null;
  data.revisar=e.submitter?.value==='rev';
  if(r&&!r.revisar&&data.revisar&&window.PuestosMarcial?.permite('comprobantes.reabrir')===false){alert.textContent='Tu puesto no permite reabrir comprobantes.';return}
  if((!r||r.revisar)&&window.PuestosMarcial?.permite('comprobantes.confirmar')===false){
    data.revisar=true;
  }
  const dup=data.transaccion&&rows.find(x=>x.registro!==r?.registro&&key(x.transaccion)===key(data.transaccion));
  if(dup){alert.textContent=dup.eliminado_en?'El ID está en Papelera. Restaurá el comprobante.':'ID ya registrado. Compará los datos antes de continuar.';return}
  if(!data.revisar){const m=missing(data);mark(m);if(m.length)return}
  busy=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);alert.textContent='Guardando…';
  try{
   if(!r){
    const files=[...form.querySelector('[type=file]').files];
    if(files.length>12)throw Error('Máximo 12 archivos.');
    data.archivos=await upload(files);
   }
   if(v!==session)return;
   const query=r?table().update(data).eq('registro',r.registro).eq('version',r.version):table().insert(data);
   const result=await query.select('*').single();
   if(result.error)throw Error(result.error.code==='23505'?'ID o archivo duplicado. Actualizá para compararlo.':'No se confirmó el guardado. Actualizá y revisá antes de reintentar.');
   if(!form.isConnected)return;
   exit();selected=result.data.registro;for(const el of d.querySelectorAll('nav input,nav select'))el.value='';
   rows=[result.data,...rows.filter(x=>x.registro!==selected)];detail(result.data);
   notice(data.revisar?'Guardado para revisión. No suma al total.':'Comprobante confirmado.');
  }catch(err){alert.textContent=err.message}finally{busy=false;form.querySelectorAll('button').forEach(b=>b.disabled=false)}
 };
}
function close(){
 clearInterval(timer);session++;release();rows=[];selected=null;d.replaceChildren();
}
function permitido(){
 return window.PuestosMarcial?.habilitado('comprobantes',!!window.GestionUI?.admin()) ?? !!window.GestionUI?.admin();
}
function start(){
 if(!permitido())return;
 const id=location.hash.match(/^#comprobante=([0-9a-f-]{36})$/i)?.[1];
 if(id)history.replaceState(null,'',location.pathname+location.search);
 if(d.children.length&&!id)return;
 close();selected=id;
 d.innerHTML=`<header><div class="push"><small>TRANSFERENCIAS</small><h1>Comprobantes</h1></div><a href="https://docs.google.com/spreadsheets/d/1XK8IL6rVvCmJLD77AY9LsTtPyCCm_iuhcrQXhbRL6rQ/edit?usp=drivesdk" target="_blank" rel="noopener noreferrer">Planilla ↗</a><button id="cp-history" disabled>Historial de revisiones</button><button id="cp-refresh">Actualizar</button><button class="primary" id="cp-new" disabled>＋ Nuevo comprobante</button></header>
 <div class="workspace"><div class="stats"></div><div class="notice" role="status"></div><div id="cp-wa"></div><div id="cp-summary" role="status" style="overflow-wrap:anywhere"></div><div class="columns"><section><nav><input type="search" placeholder="Buscar cliente, titular o ID…" aria-label="Buscar comprobante"><input type="date" aria-label="Recibido el"><select aria-label="Estado"><option value="">Todos</option><option value="rev">Por revisar</option><option value="ok">Confirmados</option><option value="trash">Papelera</option></select></nav><div class="rows">Consultando…</div></section><article></article></div></div><div class="editor" hidden></div>`;
 timer=setInterval(refreshSummary,20000);
 $('#cp-refresh').onclick=()=>{if(!busy){notice('');load()}};
 $('#cp-new').onclick=()=>edit();
 $('#cp-history').onclick=()=>{
  if(busy)return;
  release();$('.workspace').hidden=true;$('header').hidden=true;
  const root=document.createElement('div');root.className='reviews';d.append(root);
  RevisionesMarcial.show(root,rows,()=>{root.remove();$('.workspace').hidden=false;$('header').hidden=false;load()});
 };
 $('nav').oninput=()=>{notice('');detail(draw()[0])};
 $('.stats').onclick=e=>{const b=e.target.closest('button');if(b){$('select').value=b.dataset.f;$('nav').oninput()}};
 $('.rows').onclick=e=>{const b=e.target.closest('button');if(b&&!busy){notice('');detail(rows.find(r=>r.registro===b.dataset.r))}};
 load();
}
window.Comprobantes={abrir:start,cerrar:close,permitido};
function check(){
 if(!permitido()){if(d.children.length)close();return}
 if(window.PuestosMarcial?.permite('comprobantes.archivos')===false){
  $('#cp-wa')?.replaceChildren();release();d.querySelectorAll('.preview').forEach(n=>n.replaceChildren());
 }
 if(/^#comprobante=[0-9a-f-]{36}$/i.test(location.hash))goTab('comprobantes');
}
new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class']});
window.addEventListener('hashchange',check);check();
})();
