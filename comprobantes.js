(()=>{
'use strict';
const d=document.getElementById('cp-panel');
const $=s=>d.querySelector(s), esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'America/Argentina/Buenos_Aires'});
const key=s=>String(s||'').replace(/\s/g,'').toUpperCase();
const fields={cliente:'Cliente / negocio',transaccion:'ID de transacción',importe:'Importe',moneda:'Moneda',fecha:'Fecha de transferencia',hora:'Hora',ordenante:'Ordenante',destinatario:'Destinatario',origen:'Banco de origen',destino:'Banco de destino',recibido:'Fecha de recepción',chat:'Chat de origen',otros:'Otros datos y texto completo'};
const money=r=>r.importe==null?'Sin importe':(r.moneda||'—')+' '+Number(r.importe).toLocaleString('es-AR',{minimumFractionDigits:2,maximumFractionDigits:2});
const automatic=r=>r.captura_kapso===true;
const usable=v=>/[\p{L}\p{N}]/u.test(v||'')?v.trim():'';
const displayClient=r=>usable(r.cliente)||(automatic(r)&&(usable(r.chat)||r.chat_telefono))||'Sin identificar';
const briefMoney=r=>money(r).replace(/^ARS /,'$ ');
let page=0,filtered=[];
const perPage=()=>window.matchMedia?.('(max-width: 900px)').matches?8:12;
const status=r=>r.eliminado_en?'<span class="pending">En papelera</span>':r.cp_clase==='duda'?'<span class="pending">Por identificar</span>':r.revisar?'<span class="pending">Por revisar</span>':'<span class="ok">Confirmado</span>';
const table=()=>sb.from('marcial_comprobantes'), bucket=()=>sb.storage.from('marcial-comprobantes');
let timer,rows=[],selected,url,session=0,busy=false;
function notice(s){$('.notice').textContent=s;$('.cp-modal-msg').textContent=s}
let pendingFiles=0;
// Mientras se lee un archivo se consulta seguido; si no, alcanza cada 30 segundos.
const CADA=8000,CADA_CALMA=30000,SEGUIDO_MAX=300000;
let consultado=0,pendCuenta=0,pendDesde=0;
function tocaResumen(){
 const analizando=pendCuenta>0&&Date.now()-pendDesde<SEGUIDO_MAX;
 if(analizando||Date.now()-consultado>=CADA_CALMA-CADA/2)void refreshSummary();
}
function progress(n){
 pendingFiles=Number(n)||0;
 const root=$('.cp-progress');
 const show=pendingFiles>0&&['','rev'].includes($('select').value)&&!$('nav [type=date]').value&&!$('input[type=search]').value.trim();
 const count=show?pendingFiles:0;
 if(root.dataset.count===String(count))return;
 root.dataset.count=String(count);
 root.innerHTML=count?'<div class="cp-ghost"><span class="cp-dot"></span><span>'+(count===1?'Analizando archivo':'Analizando '+count+' archivos')+'</span><i></i><i></i></div>':'';
}
function draw(keep=true){
 progress(pendingFiles);
 const q=$('input[type=search]').value.trim().toLowerCase(),date=$('nav [type=date]').value,filter=$('select').value;
 const list=rows.filter(r=>(!date||r.recibido===date)&&(!q||[...Object.keys(fields),'chat_telefono'].some(k=>String(r[k]??'').toLowerCase().includes(q))||key(r.transaccion).includes(key(q))));
 const active=list.filter(r=>!r.eliminado_en);
 const shown=filter==='trash'?list.filter(r=>r.eliminado_en):active.filter(r=>filter==='duda'?r.cp_clase==='duda':!filter||(r.revisar?'rev':'ok')===filter);
 filtered=shown;
 const valid=active.filter(r=>!r.revisar&&r.cp_clase!=='duda'), totals=new Map();
 for(const r of valid)totals.set(r.moneda,(totals.get(r.moneda)||0)+Math.round(r.importe*100));
 $('.stats').innerHTML='<button data-f="">Total confirmado<b>'+([...totals].map(([moneda,v])=>esc(money({moneda,importe:v/100}))).join('<br>')||'—')+'</b></button><button data-f="ok">Confirmados<b>'+valid.length+'</b></button><button data-f="rev">Por revisar<b>'+(active.length-valid.length)+'</b></button><button data-f="trash">Papelera<b>'+(list.length-active.length)+'</b></button>';
 const size=perPage(),pos=shown.findIndex(r=>r.registro===selected);
 if(keep&&pos>=0)page=Math.floor(pos/size);
 page=Math.min(Math.max(0,page),Math.max(0,Math.ceil(shown.length/size)-1));
 const start=page*size,batch=shown.slice(start,start+size),pager=$('.cp-pages');
 pager.hidden=shown.length<=size;
 pager.innerHTML='<button type="button" data-step="-1" aria-label="Anterior" '+(!page?'disabled':'')+'>‹</button><span>'+(start+1)+'–'+(start+batch.length)+' de '+shown.length+'</span><button type="button" data-step="1" aria-label="Siguiente" '+(start+size>=shown.length?'disabled':'')+'>›</button>';
 $('.rows').innerHTML=batch.map(r=>`<button class="row${!filter?(r.revisar?' cp-pend':' cp-done'):''}" data-r="${esc(r.registro)}" aria-haspopup="dialog" aria-expanded="${selected===r.registro}"><strong class="cp-name">${esc(displayClient(r))}</strong><strong class="cp-value">${esc(briefMoney(r))}</strong><span class="cp-parties"><small>De: ${esc(r.ordenante||'Sin identificar')}</small><small>Para: ${esc(r.destinatario||'Sin identificar')}</small></span>${status(r)}<span class="cp-chevron" aria-hidden="true">›</span></button>`).join('')||'<div class="card">Sin comprobantes para estos filtros.</div>';
 d.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.f===filter)));
 window.TesoreriaMarcial?.actualizar?.();
 return batch;
}
const tipos={cobro:'Cobranza',desviado:'Cobranza desviada',pago:'Pago a proveedor',remito:'Remito de compra',gasto:'Gasto'};
const puedePagos=()=>{const m=window.PuestosMarcial;return m?.permite('pagos.editar')!==false&&m?.permite('pagos.proveedor')!==false&&m?.visibleTab?.('pagos')!==false};
const required=['cliente','importe','moneda','fecha'];
// Sin ID en alguno de los dos, solo se puede sospechar la repetición: decide la persona.
function parecido(r,registro){
 const igual=(a,b)=>!!bnorm(a)&&bnorm(a)===bnorm(b);
 return rows.find(x=>x.registro!==registro&&!x.eliminado_en&&!(r.transaccion&&x.transaccion)&&
  Number(x.importe)===Number(r.importe)&&x.moneda===r.moneda&&x.fecha===r.fecha&&
  !(r.hora&&x.hora&&String(r.hora).slice(0,5)!==String(x.hora).slice(0,5))&&
  (igual(x.cliente,r.cliente)||igual(x.ordenante,r.ordenante)));
}
function aceptaParecido(r,registro){
 const x=parecido(r,registro);
 return !x||window.confirm('Ya hay un comprobante de '+displayClient(x)+' por '+briefMoney(x)+' con la misma fecha. ¿Confirmás que es otra transferencia?');
}
const missing=r=>required.filter(k=>!r[k]||!String(r[k]).trim());
function completeInline(keys){
 return '<div class="cp-complete">'+keys.map(k=>{
  const attr={cliente:'list="cp-fichas" autocomplete="off" placeholder="Nombre del cliente"',importe:'type="number" step="0.01" min="0.01"',fecha:'type="date"',moneda:'maxlength="3" pattern="[A-Za-z]{3}" placeholder="ARS" value="ARS"'}[k];
  return '<label>'+esc(fields[k])+'<input required id="cp-need-'+k+'" '+attr+'></label>'
 }).join('')+'</div>';
}
function filesHTML(r){
 if(!r.archivos?.length||window.PuestosMarcial?.permite('comprobantes.archivos')===false)return '';
 const tabs=r.archivos.length>1?r.archivos.map((path,i)=>'<button type="button" data-file="'+i+'" aria-pressed="false">'+(path.endsWith('.pdf')?'PDF':'Foto')+' '+(i+1)+'</button>').join(''):'';
 return '<div class="cp-files"><div class="line cp-tabs">'+tabs+'</div><div class="preview" aria-live="polite"></div></div>';
}
// Se descarga únicamente el lector. Los bytes privados se renderizan en este navegador.
let pdfReader,docTask;
async function reader(){
 if(!pdfReader)pdfReader=(async()=>{
  async function moduleUrl(file,digest){
   for(const host of ['https://cdn.jsdelivr.net/npm/','https://unpkg.com/']){
    try{
     const res=await fetch(host+'pdfjs-dist@5.4.624/legacy/build/'+file,{credentials:'omit',referrerPolicy:'no-referrer',integrity:'sha256-'+digest,signal:AbortSignal.timeout(9000)});
     if(res.ok)return URL.createObjectURL(new Blob([await res.arrayBuffer()],{type:'text/javascript'}));
    }catch{}
   }
   throw Error('lector');
  }
  const [src,worker]=await Promise.all([moduleUrl('pdf.min.mjs','JGsIj0FDWWN+ZAN1Oh6BXKpL0g6cZFvkte9MifQFqvo='),moduleUrl('pdf.worker.min.mjs','iLKaZW7PCxBMLvG2IL4JnFI74qV/J/u4pCvaxrjJpMA=')]);
  try{const lib=await import(src);lib.GlobalWorkerOptions.workerSrc=worker;return lib}
  finally{URL.revokeObjectURL(src)}
 })().catch(e=>{pdfReader=null;throw e});
 return pdfReader;
}
window.MarcialLectorPDF=reader;
async function miniPDF(blob,box,turn,attach){
 const active=()=>turn===fileTurn&&box.isConnected&&bancoOK();
 try{
  const [lib,data]=await Promise.all([reader(),blob.arrayBuffer()]);
  if(!active())return;
  const task=docTask=lib.getDocument({data:new Uint8Array(data),isEvalSupported:false,useWasm:false,enableXfa:false,stopAtErrors:false});
  task.onPassword=()=>{if(active())box.textContent='PDF protegido · Descargá el original';void task.destroy().catch(()=>{})};
  const pdf=await task.promise;
  let page=1;
  async function render(n){
   if(!active())return;
   const sheet=await pdf.getPage(n),base=sheet.getViewport({scale:1});
   if(!active())return;
   const view=sheet.getViewport({scale:1900/Math.max(base.width,base.height)});
   const canvas=document.createElement('canvas');
   canvas.width=Math.ceil(view.width);canvas.height=Math.ceil(view.height);
   canvas.setAttribute('aria-label','Comprobante · página '+n+' de '+pdf.numPages);

   await sheet.render({canvasContext:canvas.getContext('2d'),viewport:view}).promise;
   sheet.cleanup();
   if(!active())return;
   box.replaceChildren(canvas);attach(canvas);page=n;
   if(pdf.numPages>1){
    const bar=document.createElement('div');bar.className='cp-sheets';
    bar.innerHTML='<button type="button" aria-label="Página anterior" '+(page===1?'disabled':'')+'>‹</button><span>'+page+' / '+pdf.numPages+'</span><button type="button" aria-label="Página siguiente" '+(page===pdf.numPages?'disabled':'')+'>›</button>';
    bar.querySelectorAll('button').forEach((b,i)=>b.onclick=async()=>{
     if(!active())return;
     bar.querySelectorAll('button').forEach(x=>x.disabled=true);
     try{await render(page+(i?1:-1))}catch{if(active())box.textContent='Descargá el PDF para ver esta página.'}
    });
    box.append(bar);
   }
  }
  await render(1);
 }catch{
  if(active())box.innerHTML='<iframe title="Comprobante PDF" src="'+url+'#toolbar=0&navpanes=0&view=Fit&zoom=page-fit"></iframe>';
 }
}
function shareOriginal(dest,file){
 const article=dest.closest('article');
 if(!article)return;
 const bar=article.querySelector('.cp-provider'),btn=bar?.querySelector('.cp-share');
 if(!btn)return;
 const current=()=>dest.isConnected&&article.isConnected&&bancoOK()&&article.dataset.supplier&&dest.querySelector('a[download]')?.href===url;
 function sync(){
  if(!article.dataset.supplier)return;
  bar.hidden=false;btn.disabled=!current();
  btn.textContent='Compartir por WhatsApp';
  btn.setAttribute('aria-label','Compartir por WhatsApp con '+article.dataset.supplier);
 }
 dest.onprovider=sync;sync();
 btn.onclick=async()=>{
  if(!current())return;
  const text=bar.querySelector('p').textContent, msg=bar.querySelector('[role=status]');
  msg.textContent='Elegí WhatsApp y el contacto de '+article.dataset.supplier+'.';
  if(!navigator.share||!navigator.canShare?.({files:[file]})){
   msg.textContent='Usá Descargar y adjuntá el archivo en WhatsApp. Podés copiar el mensaje de arriba.';return;
  }
  try{await navigator.share({files:[file],text})}
  catch(e){if(current())msg.textContent=e.name==='AbortError'?'':'Usá Descargar y adjuntá el original en WhatsApp.'}
 };
}
let fileTurn=0;
function release(){
 fileTurn++;
 if(docTask){void docTask.destroy().catch(()=>{});docTask=null}
 if(url)URL.revokeObjectURL(url);url=null;
}
function bindFiles(r,root){
 const dest=root.querySelector?.('.preview');
 if(!dest?.isConnected||!r.archivos?.length||!bancoOK())return;
 const buttons=root.querySelectorAll('[data-file]');
 async function open(i){
  if(!bancoOK()||!dest.isConnected)return;
  const send=root.querySelector('.cp-share');if(send)send.disabled=true;
  release();const turn=fileTurn,path=r.archivos[i];
  buttons.forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.file===i)));
  dest.innerHTML='<div class="cp-loading">Cargando original…</div>';
  try{
   const {data,error}=await bucket().download(path);
   if(turn!==fileTurn||!dest.isConnected||!bancoOK())return;
   if(error||!data)throw Error();
   showFile(data,path,dest);
  }catch{
   if(turn!==fileTurn||!dest.isConnected||!bancoOK())return;
   dest.innerHTML='<p>No se pudo abrir el original.</p><button type="button">Reintentar</button>';
   dest.querySelector('button').onclick=()=>open(i);
  }
 }
 buttons.forEach(b=>b.onclick=()=>open(+b.dataset.file));
 void open(0);
}
function showFile(blob,name,dest){
 release();
 const pdf=blob.type==='application/pdf'||/\.pdf$/i.test(name);
 url=URL.createObjectURL(pdf?blob.slice(0,blob.size,'application/pdf'):blob);
 const media=pdf?'<iframe title="Comprobante PDF" src="'+url+'#view=Fit&zoom=page-fit"></iframe>':'<img alt="Comprobante de transferencia" src="'+url+'">';
 dest.innerHTML='<div class="cp-tools"><div class="cp-scale" role="group" aria-label="Zoom" hidden><button type="button" aria-label="Alejar">−</button><button type="button" aria-label="Ajustar a la vista">100%</button><button type="button" aria-label="Acercar">+</button></div><a href="'+url+'" download="'+esc(name)+'">Descargar</a></div><div class="cp-media">'+(pdf?'Preparando vista…':media)+'</div><small class="cp-share-note" role="status"></small>';
 const ext=pdf?'pdf':(name.split('.').pop()||'jpg').toLowerCase();
 const mime=pdf?'application/pdf':({jpg:'image/jpeg',jpeg:'image/jpeg',png:'image/png',webp:'image/webp'}[ext]||blob.type);
 shareOriginal(dest,new File([blob],'Comprobante.'+ext,{type:mime}));
 const box=dest.querySelector('.cp-media');
 function attach(el){
  const controls=dest.querySelector('.cp-scale'),[minus,reset,plus]=controls.querySelectorAll('button');
  controls.hidden=false;
  const stage=document.createElement('div');stage.className='cp-stage';el.replaceWith(stage);stage.append(el);
  el.draggable=false;
  let z=1,x=0,y=0,drag=false,origin;
  const touches=new Map();
  function paint(){
   const w=stage.clientWidth,h=stage.clientHeight;
   const ratio=(el.naturalWidth||el.width||w)/(el.naturalHeight||el.height||h);
   const dx=Math.max(0,(Math.min(w,h*ratio)*z-w)/2),dy=Math.max(0,(Math.min(h,w/ratio)*z-h)/2);
   x=Math.max(-dx,Math.min(dx,x));y=Math.max(-dy,Math.min(dy,y));
   el.style.transform='translate('+x+'px,'+y+'px) scale('+z+')';
   stage.classList.toggle('magnified',z>1);reset.textContent=Math.round(z*100)+'%';minus.disabled=z<=1;plus.disabled=z>=5;
  }
  function zoom(value,p){
   const rect=stage.getBoundingClientRect(),a=p?p.clientX-rect.left-rect.width/2:0,b=p?p.clientY-rect.top-rect.height/2:0;
   const next=Math.max(1,Math.min(5,value));
   x=a-(a-x)*next/z;y=b-(b-y)*next/z;z=next;paint();
  }
  minus.onclick=()=>zoom(z/1.4);reset.onclick=()=>zoom(1);plus.onclick=()=>zoom(z*1.4);
  stage.onwheel=e=>{if(e.ctrlKey||e.metaKey||(z===1&&e.deltaY>0))return;e.preventDefault();zoom(z*(e.deltaY<0?1.15:1/1.15),e)};
  const dist=([a,b])=>Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY);
  stage.onpointerdown=e=>{
   if(e.button!==0)return;
   if(!touches.size){origin=e;drag=false}else drag=true;
   touches.set(e.pointerId,e);stage.setPointerCapture(e.pointerId);
  };
  stage.onpointermove=e=>{
   const prev=touches.get(e.pointerId);if(!prev)return;
   const before=[...touches.values()];touches.set(e.pointerId,e);
   if(touches.size===2){
    const pair=[...touches.values()];
    zoom(z*dist(pair)/Math.max(1,dist(before)),{clientX:(pair[0].clientX+pair[1].clientX)/2,clientY:(pair[0].clientY+pair[1].clientY)/2});
   }else if(touches.size===1&&(drag||dist([origin,e])>4)){
    drag=true;x+=e.clientX-prev.clientX;y+=e.clientY-prev.clientY;paint();
   }
  };
  stage.onpointerup=e=>{if(touches.delete(e.pointerId)&&!drag&&!touches.size)zoom(z>1?1:2.25,e)};
  stage.onlostpointercapture=stage.onpointercancel=e=>touches.delete(e.pointerId);
  paint();
 }
 if(pdf)void miniPDF(blob,box,fileTurn,attach);
 else attach(box.querySelector('img'));
}
async function update(r,changes,message){
 if(busy)return;
 busy=true;const v=session;
 try{
  const {data,error}=await table().update(changes).eq('registro',r.registro).eq('version',r.version).select('*,cp_clase').single();
  if(v!==session)return;
  if(error||!data)throw Error();
  rows=rows.map(x=>x.registro===data.registro?data:x);
  const shown=draw();detail(shown.find(x=>x.registro===data.registro));notice(message);
 }catch{if(v===session)notice('No se pudo confirmar el cambio. Actualizá para ver la última versión.')}
 finally{busy=false}
}

// Cuentas visibles solo con los permisos de comprobantes y archivos.
const bancoOK=()=>permitido()&&window.PuestosMarcial?.permite('comprobantes.archivos')!==false;
const bnorm=x=>String(x||'').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g,'');
const etiqueta=a=>[a.tipo==='propia'?'Directo':a.tipo==='proveedor'?'Desviado':'Origen',a.entidad,a.titular,a.banco,a.cbu?'•••• '+a.cbu.slice(-4):a.alias||'Sin CBU/CVU'].filter(Boolean).join(' · ');
function candidatos(lista,r,x,lado){
 const d=x?.datos||{}, c=d['cbu_'+lado],u=d['cuit_'+lado],al=d['alias_'+lado],n=bnorm(lado==='origen'?r.ordenante:r.destinatario);
 return lista.filter(a=>(lado==='origen')===(a.tipo==='origen')&&!(c&&a.cbu&&c!==a.cbu)&&!(u&&a.cuit&&u!==a.cuit)&&
  ((c&&c===a.cbu)||(al&&al.toLowerCase()===a.alias)||(u&&u===a.cuit)||(n&&n===bnorm(a.titular))));
}
async function bancos(root,r=null,cliente=null){
 if(!root?.isConnected||!bancoOK())return;
 const v=session;
 root.textContent='Consultando cuentas…';
 try{
 const {data:z,error}=await sb.rpc('cp_bancos',{p_reg:r?.registro||null,p_cliente:cliente});
 if(!root.isConnected||v!==session||!bancoOK())return;
 if(error||!z||!('cuentas' in z)){root.textContent='No se pudieron consultar las cuentas.';return}
 const cuentas=z.cuentas||[],mov=z.movimientos||[],x=z.lectura||{},datos=x.datos||{};
 if(!r){
 const html=cuentas.map(a=>{
 const ms=mov.filter(m=>m.origen===a.id||m.destino===a.id),ok=ms.filter(m=>!m.pendiente),tot=new Map();
 for(const m of ok)tot.set(m.moneda,(tot.get(m.moneda)||0)+Math.round(Number(m.importe)*100));
 const nombres=[...new Set(ms.map(m=>[m.nombre,m.tel].filter(Boolean).join(' · ')).filter(Boolean))];
 return '<details style="overflow-wrap:anywhere;border-bottom:1px solid #94a3b844;padding:12px 0"><summary><b>'+esc(etiqueta(a))+'</b><br>'+esc(ok.length+' confirmados · '+([...tot].map(([moneda,t])=>money({importe:t/100,moneda})).join(' + ')||'Sin importe confirmado'))+'</summary>'+
 '<p>'+esc([a.cbu&&'CBU/CVU '+a.cbu,a.alias&&'Alias '+a.alias,a.cuit&&'CUIT/CUIL '+a.cuit].filter(Boolean).join(' · '))+'</p>'+
 (ok.length?'<p>Primera '+esc(ok.at(-1).fecha)+' · Última '+esc(ok[0].fecha)+'</p>':'')+
 '<p>'+esc(nombres.join(' / '))+'</p>'+ms.map(m=>'<div><a href="#comprobante='+esc(m.id)+'">'+esc([m.fecha,m.tx,money(m),m.nombre,m.pendiente?'Pendiente':'Confirmado'].filter(Boolean).join(' · '))+'</a></div>').join('')+'</details>';
 });
 root.innerHTML='<p>Solo se suman cobros confirmados. Abrí una cuenta para ver sus comprobantes.</p><input type="search" style="width:100%" placeholder="Buscar titular, cuenta, proveedor o cliente">'+(html.join('')||'<p>Sin cuentas vinculadas.</p>');
 const q=root.querySelector('input');
 q.oninput=()=>root.querySelectorAll('details').forEach(el=>el.hidden=!bnorm(el.textContent).includes(bnorm(q.value)));
 return;
 }
 const op=(id,t,sel)=>'<option value="'+esc(id)+'" '+(sel?'selected':'')+'>'+esc(t)+'</option>';
 const matches=candidatos(cuentas,r,x,'origen'), dest=candidatos(cuentas,r,x,'destino');
 const fuerte=dest.length===1&&dest[0].cbu&&dest[0].cbu===datos.cbu_destino;
 const posible=cuentas.find(a=>a.id===x.destino)||dest[0];
 const article=root.closest('article');
 if(article&&x.destino&&posible?.id===x.destino&&posible.tipo==='proveedor'&&posible.entidad){
  article.dataset.supplier=posible.entidad;
  const bar=article.querySelector('.cp-provider');
  bar.hidden=false;
  bar.querySelector('strong').textContent='WhatsApp · '+posible.entidad;
  bar.querySelector('p').textContent='¡Hola! Les compartimos el comprobante'+(r.importe&&r.moneda?' por '+briefMoney(r):'')+' de Distribuidora Marcial. ¿Nos confirman la recepción? Gracias.';
  bar.querySelector('.cp-copy').onclick=async()=>{
   if(!bancoOK()||!bar.isConnected)return;
   const msg=bar.querySelector('[role=status]');
   try{await navigator.clipboard.writeText(bar.querySelector('p').textContent);msg.textContent='Mensaje copiado.'}
   catch{msg.textContent='Seleccioná el texto para copiarlo.'}
  };
  article.querySelector('.cp-files .preview')?.onprovider?.();
 }
 if(article&&!x.destino&&dest.some(a=>a.tipo==='proveedor')){
  article.querySelector('.cp-link-help').textContent='Para compartir por WhatsApp, verificá el proveedor en Cuentas bancarias y guardá el vínculo.';
 }
 const estado=x.destino?'Destino vinculado':fuerte?'Coincidencia por CBU/CVU':dest.length?'Posible destino':'Destino desconocido';
 const hist=mov.filter(m=>(m.tel&&m.tel===r.chat_telefono)||matches.some(a=>a.id===m.origen));
 const ids=new Set(hist.map(m=>m.cliente).filter(Boolean));
 const opciones=z.clientes||[],sugeridos=opciones.filter(([id,n])=>ids.has(id)||n===r.cliente);
 function lado(k){
 const orig=k==='origen',lst=orig?matches:dest, tit=orig?r.ordenante:r.destinatario;
 const sel=x[k]||(!orig&&fuerte?dest[0].id:'');
 const inp=(n,label,val)=>'<label>'+label+'<input maxlength="160" name="'+k+n+'" value="'+esc(val)+'"></label>';
 const meta=[['CBU / CVU',datos['cbu_'+k]],['Alias',datos['alias_'+k]],['CUIT / CUIL',datos['cuit_'+k]]];
 return '<div class="cp-side"><div class="cp-side-head"><span aria-hidden="true">'+(orig?'↗':'↙')+'</span>'+(orig?'Origen':'Destino')+'</div>'+
 '<div class="cp-holder">'+esc(tit||'Sin identificar')+'</div><small>'+esc(r[k]||'Banco sin identificar')+'</small>'+
 '<dl>'+meta.map(([lab,value])=>'<dt>'+lab+'</dt><dd>'+esc(value||'—')+'</dd>').join('')+'</dl>'+
 '<label class="cp-account">Cuenta vinculada<select name="'+k+'">'+op('','Sin vincular',!sel)+[...lst,...cuentas.filter(a=>!lst.includes(a)&&(a.tipo==='origen')===orig)].map(a=>op(a.id,etiqueta(a),sel===a.id)).join('')+
 (orig?op('origen','＋ Cuenta del cliente'):(z.admin?op('propia','＋ Cuenta propia')+op('proveedor','＋ Cuenta de proveedor'):''))+'</select></label>'+
 (lst.length?'<small class="cp-match">'+esc(lst.map(etiqueta).join(' / '))+'</small>':'')+
 '<div class="cp-entry" data-nueva="'+k+'" hidden>'+inp('titular','Titular',tit)+inp('banco','Banco o billetera',r[k])+inp('cbu','CBU / CVU',datos['cbu_'+k])+inp('alias','Alias',datos['alias_'+k])+inp('cuit','CUIT / CUIL',datos['cuit_'+k])+(orig?'':inp('entidad','Proveedor'))+'</div></div>';
 }
 root.innerHTML='<details class="cp-bank"><summary><b>Cuentas bancarias</b><span>'+esc(estado)+'</span></summary>'+
 '<form><fieldset '+(!z.editar?'disabled':'')+'>'+
 (x.destino&&posible&&!dest.includes(posible)?'<p class="cp-match">'+esc(etiqueta(posible))+'</p>':'')+
 '<label>Ficha del cliente<input name="ficha" list="cp-fichas" placeholder="Buscar cliente" autocomplete="off" value="'+esc(opciones.find(a=>a[0]===x.cliente)?.[1]||'')+'"></label>'+
 '<datalist id="cp-fichas">'+[...sugeridos,...opciones.filter(a=>!sugeridos.includes(a))].map(a=>op(a[1],a[1])).join('')+'</datalist>'+
 (sugeridos.length?'<small>Sugerencias · '+esc(sugeridos.map(a=>a[1]).join(' / '))+'</small>':'')+
 (r.chat_telefono?'<label class="cp-link-phone"><input type="checkbox" name="tel" '+(x.telefono?'checked':'')+'> Recordar '+esc(r.chat_telefono)+' para esta ficha</label>':'')+
 '<div class="cp-pair">'+lado('origen')+lado('destino')+'</div>'+
 '<button class="primary" type="submit">Guardar vínculos</button><p role="alert"></p></fieldset></form></details>';
 const form=root.querySelector('form'),msg=form.querySelector('[role=alert]');
 for(const k of ['origen','destino']){
 const el=form.elements[k];el.onchange=()=>{const box=form.querySelector('[data-nueva="'+k+'"]');box.hidden=!['origen','propia','proveedor'].includes(el.value);if(k==='destino')box.lastElementChild.hidden=el.value!=='proveedor'};
 }
 form.onsubmit=async e=>{
 e.preventDefault();if(busy||!bancoOK()||session!==v)return;
 const f=new FormData(form),n=f.get('ficha').trim(),cl=opciones.filter(a=>a[1]===n);
 if(n&&cl.length!==1){msg.textContent='Elegí un único cliente de la lista.';return}
 const p={cliente:cl[0]?.[0]||null,telefono:f.has('tel')};
 for(const k of ['origen','destino']){
 const val=f.get(k);
 p[k]=['origen','propia','proveedor'].includes(val)?{tipo:val,...Object.fromEntries(['titular','banco','alias','cuit','cbu','entidad'].map(key=>[key,['cuit','cbu'].includes(key)?f.get(k+key).replace(/[ .-]/g,''):f.get(k+key)]))}:{id:val};
 }
 if((p.telefono||f.get('origen'))&&!p.cliente){msg.textContent='Elegí primero la ficha del cliente.';return}
 if(!window.confirm('¿Confirmás las cuentas y la ficha seleccionadas para este comprobante?'))return;
 busy=true;msg.textContent='Guardando…';
 try{
 const res=await sb.rpc('cp_vincular_banco',{p_reg:r.registro,p_version:r.version,p});
 if(res.error){msg.textContent=res.error.code==='23505'?'La cuenta existe. Elegila en la lista.':res.error.code==='P0002'?'El registro cambió. Actualizá antes de guardar.':'Revisá los permisos, el titular, el CBU/CVU, el CUIT y el alias.';return}
 if(session===v){busy=false;await load();notice('Vínculos bancarios guardados.')}
 }catch{msg.textContent='Revisá la conexión y actualizá.'}finally{busy=false}
 };
 }catch{if(root.isConnected)root.textContent='No se pudo cargar el historial bancario.'}
}
window.CuentasMarcial={ficha:(el,id)=>bancos(el,null,id)};

function dismissDetail(){
 const modal=$('.cp-modal'),id=selected;
 release();selected=null;
 if(modal?.open)modal.close();
 $('article').replaceChildren();
 $('.cp-modal-msg').textContent='';
 const b=Array.from(d.querySelectorAll('.rows [data-r]')).find(el=>el.dataset.r===id);
 if(b){b.setAttribute('aria-expanded','false');b.focus({preventScroll:true})}
}
function detail(r){
 if(!r){dismissDetail();return}
 release();selected=r.registro;draw();
 const modal=$('.cp-modal'),pos=filtered.findIndex(x=>x.registro===selected);
 $('.cp-position').textContent=(pos+1)+' de '+filtered.length;
 $('#cp-prev').disabled=pos<=0;
 $('#cp-next').disabled=pos<0||pos>=filtered.length-1;
 $('.cp-modal-msg').textContent='';
 if(!modal.open)modal.showModal();
 modal.scrollTop=0;
 const a=$('article');
 delete a.dataset.supplier;
 const needs=missing(r),original=filesHTML(r);
 const can=k=>window.PuestosMarcial?.permite('comprobantes.'+k)!==false;
 const icon=path=>'<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
 const actions=r.eliminado_en?'<button class="primary" id="cp-restore">Restaurar comprobante</button>':
 (r.revisar?'<button class="confirm" id="cp-confirm" '+(can('confirmar')?'':'hidden')+'>'+icon('M4 12l5 5L20 6')+'Confirmar</button>':'<button id="cp-reopen" '+(can('reabrir')?'':'hidden')+'>'+icon('M4 10a8 8 0 1 1 2 8M4 4v6h6')+'Volver a revisión</button>')+
 '<button id="cp-edit" '+(can('editar')?'':'hidden')+'>'+icon('M14 5l5 5M4 20l5-1L21 7l-5-5L4 14z')+'Editar</button>'+
 '<button id="cp-delete" aria-label="Mover a papelera" title="Mover a papelera" '+(can('eliminar')?'':'hidden')+'>'+icon('M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7')+'</button>';
 a.scrollTop=0;
 a.innerHTML=`<div class="cp-inspect">${original}<div class="cp-info"><div class="line"><h2 class="push">${esc(displayClient(r))}</h2>${status(r)}</div>
 <h2 class="amount">${esc(briefMoney(r))}</h2>
 ${r.revisar&&r.cp_clase!=='duda'&&!r.eliminado_en&&needs.length?(can('editar')?completeInline(needs):'<small>Faltan datos. Necesitás permiso de edición para completarlos.</small>'):''}
 ${r.revisar&&!r.eliminado_en&&can('editar')&&can('confirmar')&&bancoOK()?'<div class="line"><select aria-label="Tipo de movimiento" id="cp-tipo"><option value="">'+(r.cp_clase==='duda'?'Identificar movimiento…':'Tipo: '+tipos[r.cp_clase||'cobro'])+'</option>'+Object.entries(tipos).filter(([k])=>k!==(r.cp_clase||'cobro')&&(['cobro','desviado'].includes(k)||puedePagos())).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select><button type="button" hidden id="cp-aplicar">Aplicar</button></div>':''}
 <div class="line actions">${actions}</div><div class="question"></div>
 <div class="cp-provider" hidden><strong></strong><p></p><div class="line"><button type="button" class="cp-share" disabled>Compartir por WhatsApp</button><button type="button" class="cp-copy">Copiar mensaje</button></div><small role="status"></small></div>
 <div class="grid">${Object.entries(fields).slice(1).filter(([k])=>!['importe','moneda','transaccion','otros'].includes(k)&&!(k==='chat'&&automatic(r)&&!r.cliente)&&r[k]).map(([k,label])=>`<div class="${['otros','transaccion'].includes(k)?'wide':''}"><small>${label}</small>${esc(['fecha','recibido'].includes(k)?r[k].split('-').reverse().join('/'):r[k])}</div>`).join('')}</div>

 <div class="cp-link-help"></div><div id="cp-banco"></div></div></div>`;
 bindFiles(r,a);
 if(r.eliminado_en){$('#cp-restore').onclick=()=>update(r,{eliminado_en:null},'Comprobante restaurado.');return}
 if(bancoOK())void bancos($('#cp-banco'),r);
 $('#cp-edit').onclick=()=>{if(can('editar'))edit(r)};
 if(!r.revisar)$('#cp-reopen').onclick=()=>{
  if(!permitido()||!can('reabrir')||busy)return;
  return update(r,{revisar:true},'Volvió a revisión y salió del total confirmado.');
 };
 if(r.revisar&&r.cp_clase==='duda')$('#cp-confirm').hidden=true;
 const tipo=$('#cp-tipo');
 if(tipo){
  const aplicar=$('#cp-aplicar');
  tipo.onchange=()=>{aplicar.hidden=!tipo.value;$('#cp-confirm').disabled=!!tipo.value};
  aplicar.onclick=async()=>{
   if(busy||!tipo.value||selected!==r.registro)return;
   const v=session,k=tipo.value;busy=true;
   try{
    const {error}=await sb.rpc('cp_clasificar',{p_reg:r.registro,p_version:r.version,p_clase:k});
    if(error)throw error;
    if(v!==session)return;
    busy=false;await load();
    if(v===session)notice(!['cobro','desviado'].includes(k)?tipos[k]+' · Quedó en Pagos, en Comprobantes.':'Clasificación actualizada.');
   }catch{if(v===session)notice('No se pudo clasificar. Actualizá y revisá los permisos.')}finally{busy=false}
  };
 }
 if(r.revisar)$('#cp-confirm').onclick=()=>{
  if(!permitido()||window.PuestosMarcial?.permite('comprobantes.confirmar')===false)return;
  if(busy||selected!==r.registro||needs.length&&!can('editar'))return;
  const changes={revisar:false};
  for(const k of needs){
   const input=$('#cp-need-'+k);
   input.value=input.value.trim();
   if(!input.reportValidity())return;
   changes[k]=k==='moneda'?input.value.toUpperCase():input.value;
  }
  if(!aceptaParecido({...r,...changes},r.registro))return;
  return update(r,changes,'Comprobante confirmado e incluido en el total.');
 };
 $('#cp-delete').onclick=()=>{
  if(!can('eliminar'))return;
  $('.question').innerHTML='<p>¿Mover este comprobante a la papelera? Se quitará del total y podrás restaurarlo.</p><div class="line"><button class="danger">Mover a papelera</button><button>Cancelar</button></div>';
  $('.question button').onclick=()=>update(r,{eliminado_en:new Date().toISOString()},'Comprobante eliminado. Podés recuperarlo en Papelera.');
  $('.question button:last-child').onclick=()=>$('.question').replaceChildren();
 };
}
async function refreshWA(v){
 if(!$('.cp-options')?.open)return;
 const panel=$('#cp-wa');
 if(!panel||!window.GestionUI?.admin()||window.PuestosMarcial?.permite('comprobantes.archivos')===false||
    window.PuestosMarcial?.permite('comprobantes.crear')===false){
   if(panel)panel.replaceChildren();return
 }
 const {data,error}=await sb.rpc('wa_bus_panel');
 if(v!==session||!panel.isConnected||busy||!$('.cp-options')?.open)return;
 const open=panel.querySelector('details')?.open;
 panel.replaceChildren();
 if(error||!data||typeof data.activo!=='boolean'||!permitido())return;
 const details=document.createElement('details');
 details.open=!!open;
 const summary=document.createElement('summary');
 summary.textContent='WhatsApp · '+(data.activo?'En funcionamiento':'Pausado');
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
 const {data,error}=await table().select('*,cp_clase').eq('captura_kapso',true).is('eliminado_en',null)
  .order('creado',{ascending:false}).limit(100);
 if(error||!data?.some(r=>r.registro===latest)||v!==session||busy||!permitido()||!d.children.length||$('.workspace').hidden)return false;
 const seen=new Set(rows.map(r=>r.registro));
 const incoming=data.filter(r=>!seen.has(r.registro));
 rows=[...incoming,...rows].sort((a,b)=>b.recibido.localeCompare(a.recibido)||String(b.creado).localeCompare(String(a.creado)));
 const shown=draw();
 if(selected&&$('.cp-modal').open){const i=filtered.findIndex(x=>x.registro===selected);$('.cp-position').textContent=(i+1)+' de '+filtered.length;$('#cp-prev').disabled=i<=0;$('#cp-next').disabled=i>=filtered.length-1}
 return shown.some(r=>r.registro===latest);
}
async function refreshSummary(){
 if(busy||document.hidden||!d.children.length||$('.workspace').hidden)return;
 if(!permitido()){close();return}
 const v=session;
 consultado=Date.now();
 try{
  const {data,error}=await sb.rpc('cp_resumen');
  if(v!==session||!d.children.length||busy||$('.workspace').hidden)return;
  const box=$('#cp-summary');
  if(error?.code==='42501'){close();return}
  if(error||!data){progress(0);box.textContent='';return}
  const parts=[];
  if(data.alerta)parts.push(data.alerta);
  progress(data.pendientes);
  if(pendingFiles!==pendCuenta){pendCuenta=pendingFiles;pendDesde=Date.now()}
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
     selected=null;page=0;load()
   }};box.append(b);
  }
  await refreshWA(v);
 }catch{/* El circuito manual sigue disponible. */}
}
async function load(){
 const v=++session;let all=[];
 for(;;){
  const {data,error}=await table().select('*,cp_clase').order('recibido',{ascending:false}).order('creado',{ascending:false}).order('registro').range(all.length,all.length+499);
  if(v!==session||!d.children.length)return;
  if(error){notice('No se pudo consultar Supabase. Revisá la sesión y actualizá.');return}
  all=all.concat(data);if(data.length<500)break;
 }
 if($('#cp-directorio')?.open)void bancos($('#cp-banco-lista'));
 rows=window.PuestosMarcial?.permite('comprobantes.papelera')===false?all.filter(x=>!x.eliminado_en):all;void refreshSummary();$('#cp-new').disabled=window.PuestosMarcial?.permite('comprobantes.crear')===false;$('#cp-history').disabled=false;
 if(rows.find(r=>r.registro===selected)?.eliminado_en)$('select').value='trash';
 const shown=draw();if(selected)detail(shown.find(r=>r.registro===selected));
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
function newReceipt(){
 if(busy||!permitido()||window.PuestosMarcial?.permite('comprobantes.crear')===false)return;
 if(!bancoOK()){edit();return}
 const pane=$('.editor'),v=session;
 release();pane.hidden=false;$('.workspace').hidden=true;$('header').hidden=true;
 pane.innerHTML=`<div class="cp-upload"><div class="line"><button type="button" id="cp-back">← Volver</button><h2>Nuevo comprobante</h2></div>
 <label class="cp-choose"><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" aria-label="Elegir foto o PDF">
 <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M12 16V3M7 8l5-5 5 5M4 14v5a2 2 0 002 2h12a2 2 0 002-2v-5"/></svg>
 <strong>Elegir foto o PDF</strong><small>También podés arrastrarlo acá · Hasta 15 MB</small></label>
 <div class="cp-upload-msg" role="status"></div>
 <button type="button" id="cp-manual">Cargar manualmente</button></div>`;
 const input=pane.querySelector('input'),drop=pane.querySelector('label'),msg=pane.querySelector('[role=status]');
 const back=$('#cp-back'),manual=$('#cp-manual');
 function exit(){pane.replaceChildren();pane.hidden=true;$('.workspace').hidden=false;$('header').hidden=false}
 back.onclick=()=>{if(!busy){exit();draw()}};
 manual.onclick=()=>{if(!busy)edit()};
 async function read(files){
  if(busy||v!==session||!bancoOK()||window.PuestosMarcial?.permite('comprobantes.crear')===false)return;
  if(!files?.length)return;
  const file=files[0];
  if(files.length!==1||!['application/pdf','image/jpeg','image/png','image/webp'].includes(file.type)||!file.size||file.size>15728640){
   msg.textContent='Elegí un solo PDF, JPG, PNG o WebP de hasta 15 MB.';input.value='';return;
  }
  busy=true;input.disabled=manual.disabled=back.disabled=true;drop.classList.add('reading');
  drop.querySelector('strong').textContent='Leyendo comprobante…';msg.textContent='';
  try{
   const {data,error}=await sb.functions.invoke('cobros-archivo',{body:file,headers:{'Content-Type':file.type},signal:AbortSignal.timeout(90000)});
   if(v!==session||!input.isConnected||!permitido())return;
   const reasons={duplicado:'El comprobante ya existe. Revisá también la papelera.',descartado:'No se identificó un comprobante de cobro. Probá otra foto o cargalo manualmente.',permiso:'Tu puesto no permite esta carga.',limite:'Esperá un minuto para volver a intentar.',tipo:'Formato o tamaño no admitido.',guardar:'No se pudo verificar el guardado. Actualizá la lista.'};
   if(error||data?.code!=='ok'||!data.id){msg.textContent=reasons[data?.code]||'No se pudo leer el archivo. Probá otra foto o cargalo manualmente.';return}
   busy=false;exit();selected=data.id;page=0;
   for(const el of d.querySelectorAll('nav input,nav select'))el.value='';
   await load();
  }catch{if(input.isConnected)msg.textContent='No se pudo verificar la carga. Actualizá la lista antes de reintentar.'}
  finally{busy=false;if(input.isConnected){input.disabled=manual.disabled=back.disabled=false;input.value='';drop.classList.remove('reading');drop.querySelector('strong').textContent='Elegir foto o PDF'}}
 }
 input.onchange=()=>read(input.files);
 drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
 drop.ondragleave=()=>drop.classList.remove('over');
 drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');void read(e.dataTransfer.files)};
}
function edit(r){
 if(busy)return;
 if($('.cp-modal').open)$('.cp-modal').close();
 release();const v=session;
 const pane=$('.editor');pane.hidden=false;$('.workspace').hidden=true;$('header').hidden=true;
 const input=k=>{
  const type=k==='importe'?'number':k==='hora'?'time':['fecha','recibido'].includes(k)?'date':'text';
  const val=esc(r?.[k]??(k==='recibido'?today():k==='moneda'&&!r?'ARS':''));
  return '<label class="'+(['cliente','otros'].includes(k)?'wide':'')+'">'+fields[k]+(k==='transaccion'?' (opcional)':'')+(k==='otros'?'<textarea name="otros">'+val+'</textarea>':'<input type="'+type+'" name="'+k+'" value="'+val+'" '+(k==='importe'?'min="0.01" step="0.01" placeholder="0,00"':k==='recibido'?'required':k==='hora'?'step="1"':k==='moneda'?'placeholder="ARS" pattern="[A-Za-z]{3}"':k==='transaccion'?'placeholder="Tal como figura en el original"':k==='cliente'?'placeholder="Nombre del cliente o comercio"':'')+'>')+'</label>';
 };
 pane.innerHTML=`<form><div class="line"><button type="button" id="cp-cancel">← Volver</button><h2>${r?'Revisar comprobante':'Nuevo comprobante'}</h2></div>
 <div class="columns"><div class="card original"><h3>Original</h3>${r?filesHTML(r):'<label class="drop"><strong>＋ Elegir fotos o PDF</strong><span>Arrastrá los archivos acá o tocá para buscar</span><small>Hasta 12 archivos de 15 MB cada uno</small><input type="file" multiple required accept="image/jpeg,image/png,image/webp,application/pdf"></label><div class="line picks"></div><div class="preview"></div>'}</div>
 <div class="card"><h3>Datos de la transferencia</h3><div class="grid">${[...required,'transaccion'].map(input).join('')}</div>
 <details><summary>Titulares, bancos y hora</summary><div class="grid">${['ordenante','destinatario','origen','destino','hora'].map(input).join('')}</div></details>
 <details><summary>Chat y otros datos</summary><div class="grid">${['recibido','chat','otros'].map(input).join('')}</div></details>
 <p role="alert"></p><footer><button class="confirm" type="submit">✓ Guardar y confirmar</button><button type="submit" value="rev">Guardar por revisar</button></footer></div></div></form>`;
 const form=pane.querySelector('form'),alert=form.querySelector('[role=alert]');
 function exit(){release();pane.replaceChildren();pane.hidden=true;$('.workspace').hidden=false;$('header').hidden=false}
 $('#cp-cancel').onclick=()=>{if(!busy){exit();if(r)detail(r);else draw()}};
 if(r&&!r.revisar)form.dataset.confirmado='si';
 if(r&&window.PuestosMarcial?.permite('comprobantes.archivos')!==false){bindFiles(r,pane)}
 else{
  const picker=form.querySelector('[type=file]'),drop=$('.drop');
  drop.ondragover=e=>{e.preventDefault();drop.classList.add('over')};
  drop.ondragleave=()=>drop.classList.remove('over');
  drop.ondrop=e=>{e.preventDefault();drop.classList.remove('over');picker.files=e.dataTransfer.files;picker.onchange()};
  picker.onchange=()=>{
   release();pane.querySelector('.preview').replaceChildren();$('.picks').replaceChildren();
   for(const f of picker.files){
    const b=document.createElement('button');b.type='button';b.textContent=f.name;
    b.onclick=()=>showFile(f,f.name,pane.querySelector('.preview'));$('.picks').append(b);
   }
   $('.picks button')?.click();
  };
 }
 function mark(keys){
  for(const k of required)form.elements[k].setAttribute('aria-invalid',String(keys.includes(k)));
  if(keys.length){alert.textContent='Falta completar '+keys.map(k=>fields[k]).join(', ')+'. También podés guardar por revisar.';form.elements[keys[0]].focus()}
 }
 window.scrollTo(0,0);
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
  if(!data.revisar){const m=missing(data);mark(m);if(m.length)return;if((!r||r.revisar)&&!aceptaParecido({...r,...data},r?.registro))return}
  busy=true;form.querySelectorAll('button').forEach(b=>b.disabled=true);alert.textContent='Guardando…';
  try{
   if(!r){
    const files=[...form.querySelector('[type=file]').files];
    if(files.length>12)throw Error('Máximo 12 archivos.');
    data.archivos=await upload(files);
   }
   if(v!==session)return;
   const query=r?table().update(data).eq('registro',r.registro).eq('version',r.version):table().insert(data);
   const result=await query.select('*,cp_clase').single();
   if(result.error)throw Error(result.error.code==='23505'?'ID o archivo duplicado. Actualizá para compararlo.':/Clasificá/.test(result.error.message||'')?'Falta identificar el tipo de movimiento. Guardá por revisar y elegilo en la ficha antes de confirmar.':'No se confirmó el guardado. Actualizá y revisá antes de reintentar.');
   if(!form.isConnected)return;
   exit();selected=result.data.registro;for(const el of d.querySelectorAll('nav input,nav select'))el.value='';
   rows=[result.data,...rows.filter(x=>x.registro!==selected)];detail(result.data);
   notice(data.revisar?'Guardado para revisión. No suma al total.':'Comprobante confirmado.');
  }catch(err){alert.textContent=err.message}finally{busy=false;form.querySelectorAll('button').forEach(b=>b.disabled=false)}
 };
}
function close(){
 clearInterval(timer);session++;pendingFiles=pendCuenta=0;release();filtered=[];rows=[];selected=null;d.replaceChildren();
}
function permitido(){
 return window.PuestosMarcial?.habilitado('comprobantes',!!window.GestionUI?.admin()) ?? !!window.GestionUI?.admin();
}
function start(){
 if(!permitido())return;
 const id=location.hash.match(/^#comprobante=([0-9a-f-]{36})$/i)?.[1];
 if(id)history.replaceState(null,'',location.pathname+location.search);
 if(d.children.length&&!id)return;
 close();page=0;selected=id;
 d.innerHTML=`<header><div class="push"><small>TRANSFERENCIAS</small><h1>Comprobantes</h1></div><a href="https://docs.google.com/spreadsheets/d/1XK8IL6rVvCmJLD77AY9LsTtPyCCm_iuhcrQXhbRL6rQ/edit?usp=drivesdk" target="_blank" rel="noopener noreferrer">Planilla ↗</a><button id="cp-history" disabled>Historial de revisiones</button><button id="cp-refresh">Actualizar</button><button class="primary" id="cp-new" disabled>＋ Nuevo comprobante</button></header>
 <div class="workspace"><button id="cp-options" aria-label="Opciones de comprobantes" title="Opciones de comprobantes" aria-haspopup="dialog">•••</button><div class="stats"></div><div class="notice" role="status"></div><div id="cp-summary" role="status" style="overflow-wrap:anywhere"></div><div class="columns"><section><nav><input type="search" placeholder="Buscar cliente, chat o titular…" aria-label="Buscar comprobante"><input type="date" aria-label="Recibido el"><select aria-label="Estado"><option value="">Todos</option><option value="rev">Por revisar</option><option value="duda">Por identificar</option><option value="ok">Confirmados</option><option value="trash">Papelera</option></select></nav><div class="cp-progress" role="status"></div><div class="rows">Consultando…</div><div class="cp-pages" hidden></div></section><dialog class="cp-modal" aria-label="Detalle del comprobante"><div class="cp-top"><button type="button" id="cp-list" autofocus>← Volver</button><span class="push"></span><button type="button" id="cp-prev" aria-label="Comprobante anterior">‹</button><span class="cp-position"></span><button type="button" id="cp-next" aria-label="Comprobante siguiente">›</button></div><div class="cp-modal-msg" role="status"></div><article></article></dialog></div></div><dialog class="cp-options" aria-label="Opciones de comprobantes"><div class="cp-top"><h3 class="push">Opciones</h3><button type="button" id="cp-done">Cerrar</button></div><details id="cp-directorio" class="card" hidden><summary>Cuentas bancarias y totales</summary><div id="cp-banco-lista"></div></details><div id="cp-wa"></div></dialog><div class="editor" hidden></div>`;
 timer=setInterval(tocaResumen,CADA);
 const options=$('.cp-options');
 $('#cp-options').hidden=!bancoOK();
 $('#cp-options').onclick=()=>{if(!bancoOK())return;options.showModal();void refreshWA(session)};
 $('#cp-done').onclick=()=>options.close();
 options.onclose=()=>{$('#cp-wa').replaceChildren();$('#cp-directorio').open=false;$('#cp-banco-lista').replaceChildren()};
 $('#cp-refresh').onclick=()=>{if(!busy){notice('');load()}};
 $('#cp-new').onclick=newReceipt;
 const dir=$('#cp-directorio');dir.hidden=!bancoOK();
 dir.ontoggle=()=>{if(dir.open)void bancos($('#cp-banco-lista'));else $('#cp-banco-lista').replaceChildren()};
 $('#cp-history').onclick=()=>{
  if(busy)return;
  release();$('.workspace').hidden=true;$('header').hidden=true;
  const root=document.createElement('div');root.className='reviews';d.append(root);
  RevisionesMarcial.show(root,rows,()=>{root.remove();$('.workspace').hidden=false;$('header').hidden=false;load()});
 };
 $('nav').oninput=()=>{notice('');page=0;draw(false)};
 $('.cp-pages').onclick=e=>{const b=e.target.closest('[data-step]');if(!b||busy||b.disabled)return;page+=Number(b.dataset.step);notice('');draw(false)};
 $('.stats').onclick=e=>{const b=e.target.closest('button');if(b){$('select').value=b.dataset.f;$('nav').oninput()}};
 $('.rows').onclick=e=>{const b=e.target.closest('[data-r]');if(b&&!busy){notice('');detail(rows.find(r=>r.registro===b.dataset.r))}};
 $('#cp-list').onclick=()=>{if(!busy)dismissDetail()};
 $('.cp-modal').oncancel=e=>{e.preventDefault();if(!busy)dismissDetail()};
 for(const [id,delta] of [['#cp-prev',-1],['#cp-next',1]])$(id).onclick=()=>{
  const i=filtered.findIndex(r=>r.registro===selected);
  if(!busy&&i>=0&&filtered[i+delta])detail(filtered[i+delta]);
 };
 load();
}
window.Comprobantes={abrir:start,cerrar:close,permitido,
 filtro:()=> $('nav select')?.value||'',
 filtrar:k=>{if(!permitido()||!['','rev'].includes(k)||!$('nav select'))return;$('nav select').value=k;$('nav').oninput()}
};
function check(){
 if(!bancoOK())document.querySelector?.('#adm-cli-bancos #adm-cli-cuentas')?.replaceChildren();
 if(!permitido()){if(d.children.length)close();return}
 if(window.PuestosMarcial?.permite('comprobantes.archivos')===false){
  if($('.cp-options')?.open)$('.cp-options').close();$('#cp-wa')?.replaceChildren();$('.cp-provider')?.replaceChildren();if($('.cp-provider'))$('.cp-provider').hidden=true;$('#cp-banco')?.replaceChildren();$('#cp-directorio')?.replaceChildren();release();d.querySelectorAll('.preview').forEach(n=>n.replaceChildren());
 }
 if(/^#comprobante=[0-9a-f-]{36}$/i.test(location.hash))goTab('comprobantes');
}
new MutationObserver(check).observe(document.body,{attributes:true,attributeFilter:['class']});
window.addEventListener('hashchange',check);check();
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&Date.now()-consultado>=CADA)void refreshSummary()});
})();
