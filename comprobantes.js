(()=>{
'use strict';
const open=document.getElementById('cp-open'), d=document.createElement('dialog');
d.className='cp';d.setAttribute('aria-label','Comprobantes');document.body.append(d);
const $=s=>d.querySelector(s), esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'});
const key=s=>String(s||'').replace(/\s/g,'').toUpperCase();
const fields={cliente:'Cliente / negocio',transaccion:'ID de transacción',importe:'Importe',moneda:'Moneda',fecha:'Fecha de transferencia',hora:'Hora',ordenante:'Ordenante',destinatario:'Destinatario',origen:'Banco de origen',destino:'Banco de destino',recibido:'Recibido en WhatsApp',chat:'Chat de origen',otros:'Otros datos y texto completo'};
const money=r=>r.importe==null?'Sin importe':(r.moneda||'—')+' '+Number(r.importe).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const status=r=>r.revisar?'<span class="pending">Por revisar</span>':'<span class="ok">Registrado</span>';
const table=()=>sb.from('marcial_comprobantes'), bucket=()=>sb.storage.from('marcial-comprobantes');
let rows=[],selected,url,session=0,busy=false;
function release(){if(url)URL.revokeObjectURL(url);url=null}
function notice(s){$('.notice').textContent=s}
function draw(){
 const q=$('input[type=search]').value.trim().toLowerCase(),date=$('nav [type=date]').value,filter=$('select').value;
 const list=rows.filter(r=>(!date||r.recibido===date)&&(!q||Object.keys(fields).some(k=>String(r[k]??'').toLowerCase().includes(q))||key(r.transaccion).includes(key(q))));
 const shown=list.filter(r=>!filter||(r.revisar?'rev':'ok')===filter);
 const valid=list.filter(r=>!r.revisar), totals=new Map();
 for(const r of valid)totals.set(r.moneda,(totals.get(r.moneda)||0)+Math.round(r.importe*100));
 $('.stats').innerHTML='<button data-f="">Total registrado<b>'+([...totals].map(([moneda,v])=>esc(money({moneda,importe:v/100}))).join('<br>')||'—')+'</b></button><button data-f="ok">Registrados<b>'+valid.length+'</b></button><button data-f="rev">Por revisar<b>'+(list.length-valid.length)+'</b></button>';
 $('.rows').innerHTML=shown.map((r,i)=>`<button class="row" data-r="${r.registro}" aria-pressed="${selected===r.registro}" style="animation-delay:${Math.min(i,8)*20}ms"><span class="avatar">${esc((r.cliente||'?').slice(0,2).toUpperCase())}</span><span>${esc(r.cliente||'Sin identificar')}<small>${esc(r.ordenante||'Sin ordenante')} · ${esc(r.hora?.slice(0,5)||r.recibido)}</small><small>${esc(r.transaccion||'ID pendiente')}</small></span><span class="right">${esc(money(r))}<small>${status(r)}</small></span></button>`).join('')||'<div class="card">Sin comprobantes para estos filtros.</div>';
 return shown;
}
function detail(r){
 release();selected=r?.registro;draw();
 const a=$('article');
 if(!r){a.innerHTML='<h3>Detalle del comprobante</h3><p>Seleccioná una transferencia o cargá un original.</p>';return}
 a.innerHTML=`<div class="line"><h2 class="push">${esc(r.cliente||'Sin identificar')}</h2>${status(r)}</div><h2 class="amount">${esc(money(r))}</h2><small>El comprobante por sí solo no confirma la acreditación.</small><div class="grid">${Object.entries(fields).slice(1).filter(([k])=>!['importe','moneda'].includes(k)).map(([k,label])=>`<div class="${['otros','transaccion'].includes(k)?'wide':''}"><small>${label}</small>${esc(r[k]||'—').replaceAll('\n','<br>')}</div>`).join('')}</div><div class="line">${r.archivos.map((f,i)=>`<button data-file="${i}">Ver ${f.split('.').pop()==='pdf'?'PDF':'foto'} ${i+1}</button>`).join('')}</div><div class="preview"></div><footer><button class="primary" id="cp-edit">Editar datos</button><small>Registro ${esc(r.registro)}</small></footer>`;
 $('#cp-edit').onclick=()=>edit(r);
 a.querySelectorAll('[data-file]').forEach(b=>b.onclick=async()=>{
  const dest=$('.preview'),path=r.archivos[b.dataset.file];dest.textContent='Abriendo…';
  const {data,error}=await bucket().download(path);
  if(!dest.isConnected)return;
  if(error){dest.textContent='No se pudo abrir el original.';return}
  release();url=URL.createObjectURL(data);
  dest.innerHTML=(path.endsWith('.pdf')?'<iframe title="Comprobante PDF" src="'+url+'"></iframe>':'<img alt="Comprobante" src="'+url+'">')+'<a href="'+url+'" download="'+path+'">Descargar original</a>';
 });
}
async function load(){
 const v=++session;let all=[];
 for(;;){
  const {data,error}=await table().select('*').order('recibido',{ascending:false}).order('creado',{ascending:false}).order('registro').range(all.length,all.length+499);
  if(v!==session||!d.open)return;
  if(error){notice('No se pudo consultar Supabase. Revisá la sesión y actualizá.');return}
  all=all.concat(data);if(data.length<500)break;
 }
 rows=all;const shown=draw();detail(shown.find(r=>r.registro===selected)||shown[0]);
}
async function upload(files){
 const paths=[];
 for(const f of files){
  const ext={'application/pdf':'pdf','image/jpeg':'jpg','image/png':'png','image/webp':'webp'}[f.type];
  if(!ext||!f.size||f.size>15728640)throw Error('Adjuntá fotos o PDF de hasta 15 MB cada uno.');
  const hash=await crypto.subtle.digest('SHA-256',await f.arrayBuffer());
  const path=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')+'.'+ext;
  if(paths.includes(path))continue;
  if(rows.some(r=>r.archivos.includes(path)))throw Error('El archivo ya está registrado. Revisá el original existente.');
  const {error}=await bucket().upload(path,f,{upsert:false,contentType:f.type});
  if(error&&!/duplicate|already exists/i.test(error.message)&&error.statusCode!=409)throw Error('No se pudo subir el original. Reintentá.');
  paths.push(path);
 }
 return paths;
}
function edit(r){
 release();
 $('article').innerHTML=`<form><h2>${r?'Editar datos':'Nuevo comprobante'}</h2>${r?'':'<label>Originales · hasta 12 fotos o PDF de 15 MB cada uno<input type="file" multiple required accept="image/jpeg,image/png,image/webp,application/pdf"></label>'}<div class="grid">${Object.entries(fields).map(([k,label])=>{
 const type=k==='importe'?'number':k==='hora'?'time':['fecha','recibido'].includes(k)?'date':'text';
 const val=esc(r?.[k]??(k==='recibido'?today():''));
 return '<label class="'+(k==='otros'?'wide':'')+'">'+label+(k==='otros'?'<textarea name="otros">'+val+'</textarea>':'<input type="'+type+'" name="'+k+'" value="'+val+'" '+(k==='importe'?'min="0.01" step="0.01"':k==='recibido'?'required':k==='hora'?'step="1"':k==='moneda'?'placeholder="ARS" pattern="[A-Za-z]{3}"':'')+'>')+'</label>';
 }).join('')}</div><label><input name="revisar" type="checkbox" ${r?.revisar?'checked':''}> Dejar por revisar</label><p role="alert"></p><footer><button class="primary">Guardar comprobante</button><button type="button" id="cp-cancel">Cancelar</button></footer></form>`;
 $('#cp-cancel').onclick=()=>detail(r||draw()[0]);
 const form=$('form');form.onsubmit=async e=>{
  e.preventDefault();if(busy)return;
  const data=Object.fromEntries(Object.keys(fields).map(k=>[k,form.elements[k].value.trim()||null]));
  data.moneda=data.moneda?.toUpperCase()||null;
  data.revisar=form.elements.revisar.checked||!data.transaccion||!data.importe||!data.cliente||!data.fecha||!data.moneda;
  const alert=form.querySelector('[role=alert]');
  if(data.transaccion&&rows.some(x=>x.registro!==r?.registro&&key(x.transaccion)===key(data.transaccion))){alert.textContent='ID ya registrado. Compará los datos antes de continuar.';return}
  busy=true;form.querySelector('button').disabled=true;alert.textContent='Guardando…';
  try{
   if(!r){
    const files=[...form.querySelector('[type=file]').files];
    if(files.length>12)throw Error('Máximo 12 archivos.');
    data.archivos=await upload(files);
   }
   const query=r?table().update(data).eq('registro',r.registro).eq('version',r.version):table().insert(data);
   const result=await query.select('*').single();
   if(result.error)throw Error(result.error.code==='23505'?'ID o archivo duplicado. Actualizá para compararlo.':'No se confirmó el guardado. Actualizá y revisá antes de reintentar.');
   if(!form.isConnected)return;
   selected=result.data.registro;for(const el of d.querySelectorAll('nav input,nav select'))el.value='';
   rows=[result.data,...rows.filter(x=>x.registro!==selected)];detail(result.data);
   notice(data.revisar?'Guardado para revisión. No suma al total.':'Comprobante registrado.');
  }catch(err){alert.textContent=err.message}finally{busy=false;form.querySelector('button').disabled=false}
 };
 $('article').scrollIntoView({block:'nearest'});
}
function start(id){
 if(!window.GestionUI?.admin()||d.open)return;
 selected=id;rows=[];
 d.innerHTML=`<header><div class="push"><small>MARCIAL　 /　 ADMINISTRACIÓN</small><h1>Comprobantes</h1></div><a href="https://docs.google.com/spreadsheets/d/1XK8IL6rVvCmJLD77AY9LsTtPyCCm_iuhcrQXhbRL6rQ/edit?usp=drivesdk" target="_blank" rel="noopener noreferrer">Planilla ↗</a><button id="cp-refresh">Actualizar</button><button class="primary" id="cp-new">＋ Nuevo comprobante</button><button aria-label="Cerrar comprobantes" id="cp-x">×</button></header><main><section><div class="stats"></div><nav><input type="search" placeholder="Cliente, titular o ID…" aria-label="Buscar comprobante"><input type="date" aria-label="Recibido el"><select aria-label="Estado"><option value="">Todos</option><option value="rev">Por revisar</option><option value="ok">Registrados</option></select></nav><div class="notice" role="status"></div><div class="rows">Consultando…</div></section><article></article></main>`;
 d.showModal();
 $('#cp-x').onclick=()=>{if(!busy)d.close()};
 $('#cp-refresh').onclick=()=>{if(!busy){notice('');load()}};
 $('#cp-new').onclick=()=>{if(!busy)edit()};
 $('nav').oninput=()=>{if(!$('form'))detail(draw()[0]);else draw()};
 $('.stats').onclick=e=>{const b=e.target.closest('button');if(b){$('select').value=b.dataset.f;$('nav').oninput()}};
 $('.rows').onclick=e=>{const b=e.target.closest('button');if(b&&!busy){detail(rows.find(r=>r.registro===b.dataset.r));$('article').scrollIntoView({block:'nearest'})}};
 load();
}
open.onclick=()=>start();
d.oncancel=e=>{if(busy)e.preventDefault()};
d.onclose=()=>{session++;release();rows=[];d.replaceChildren()};
function check(){
 if(!window.GestionUI?.admin()){if(d.open)d.close();return}
 const id=location.hash.match(/^#comprobante=([0-9a-f-]{36})$/i)?.[1];
 if(id&&!d.open){history.replaceState(null,'',location.pathname+location.search);start(id)}
}
new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class']});
window.addEventListener('hashchange',check);check();
})();
