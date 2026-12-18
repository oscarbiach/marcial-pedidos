(()=>{
'use strict'
const $=id=>document.getElementById(id),tab=$('tab-cargar'),form=tab?.querySelector('.form-card')
if(!form||$('pt-ring'))return
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const ring=document.createElement('section')
ring.id='pt-ring';ring.hidden=true;ring.setAttribute('aria-label','Pretomas pendientes')
ring.innerHTML='<div class="ptr-tools"><button type="button" aria-label="Anteriores">‹</button><span></span><button type="button" aria-label="Siguientes">›</button><button type="button" data-release hidden>Soltar borrador</button></div><svg aria-hidden="true"></svg><div class="ptr-rail"></div>'
tab.prepend(ring)
const rail=ring.lastElementChild,svg=ring.querySelector('svg'),[prev,next,release]=ring.querySelectorAll('button')
let cards=[],page=0,chosen=null,modal,owner=null,tick=0,phase=.085,speed=1,prevTime=0,pointer,slow=matchMedia('(prefers-reduced-motion: reduce)').matches,loading=false,mark='',epoch=0,writing=false
const visible=()=>activeTab==='cargar'&&state.pin==='ok'&&!document.hidden&&window.PuestosMarcial?.permite('pedido.crear')!==false&&window.PuestosMarcial?.visibleTab('cargar')!==false
const api=async(name,args={})=>{const {data,error}=await sb.rpc(name,args);if(error)throw error;return data}
const action=(x,p_op,extras={})=>api('pt_accion',{p_id:x.id,p_op,p_nombre:x.nombre,...extras})
function run(){if(!tick&&!ring.hidden&&visible())tick=requestAnimationFrame(frame)}
// Cada centro recorre una circunferencia. Comparten avance angular para no cruzarse.
const offsets=[0,2.82,4.16,1.14],lanes=[.38,1,0,.70]
let inner=0,spread=0
function frame(t){
 tick=0
 if(!visible()||ring.hidden)return
 if(!tab.classList.contains('pt-wide')){for(const b of rail.children)b.style.transform='';prevTime=0;return}
 const a=ring.getBoundingClientRect(),b=form.getBoundingClientRect()
 const cx=b.left-a.left+b.width/2,cy=b.top-a.top+b.height/2
 const dt=prevTime?Math.max(0,Math.min(t-prevTime,65)):0;prevTime=t
 let near=1
 for(const card of rail.children)if(pointer){
  const box=card.getBoundingClientRect()
  const dist=Math.hypot(Math.max(box.left-pointer.x,0,pointer.x-box.right),Math.max(box.top-pointer.y,0,pointer.y-box.bottom))
  near=Math.min(near,dist/155)
 }
 const target=.045+.955*near*near*(3-2*near)
 speed+=(target-speed)*(1-Math.exp(-dt/(target<speed?65:280)))
 phase=(phase+dt*speed*(slow?.000012:.000053))%(2*Math.PI)
 for(let i=0;i<rail.children.length;i++){
  const card=rail.children[i],angle=phase+offsets[i],radius=inner+lanes[i]*spread
  const dx=Math.cos(angle)*radius,dy=Math.sin(angle)*radius
  const scale=Math.max(Math.abs(dx)/(b.width/2+2),Math.abs(dy)/(b.height/2+2))
  const ax=cx+dx/scale,ay=cy+dy/scale
  card.style.transform='translate3d('+(cx+dx-101)+'px,'+(cy+dy-42)+'px,0)'
  const line=svg.children[i*2],dot=svg.children[i*2+1]
  for(const [key,val] of Object.entries({x1:ax,y1:ay,x2:cx+dx,y2:cy+dy}))line.setAttribute(key,val)
  dot.setAttribute('cx',ax);dot.setAttribute('cy',ay)
 }
 if(rail.children.length)run()
}
function resize(){
 const side=['histCli','pac'].some(id=>$(id)?.offsetWidth>0)
 const box=form.getBoundingClientRect(),cx=box.left+box.width/2
 const max=Math.min(cx,document.documentElement.clientWidth-cx)-115
 const min=Math.hypot(box.width/2+107,box.height/2+50)+14
 const can=!ring.hidden&&rail.children.length>0&&!side&&box.width>0&&max>=min+26&&innerWidth>=1120
 if(can){
  inner=Math.min(max-26,min+Math.min(64,(max-min)*.25))
  spread=Math.min(max-inner,118)
  const gap=Math.ceil(inner+spread+57-box.height/2)+'px'
  if(tab.style.getPropertyValue('--ptr-gap')!==gap)tab.style.setProperty('--ptr-gap',gap)
 }
 const entering=can&&!tab.classList.contains('pt-wide')
 tab.classList.toggle('pt-wide',can)
 if(entering&&scrollY<40){
  const y=form.getBoundingClientRect().top
  const center=Math.max(120,(innerHeight-box.height)/2+30)
  if(y>center)window.scrollBy({top:y-center,behavior:'instant'})
 }
 run()
}
const ro=new ResizeObserver(resize);ro.observe(form);ro.observe(tab)
const mo=new MutationObserver(resize);mo.observe(tab,{childList:true,attributes:true,subtree:true,attributeFilter:['hidden']})
window.addEventListener('resize',resize)
window.addEventListener('pointermove',e=>{if(!ring.hidden&&e.pointerType==='mouse')pointer={x:e.clientX,y:e.clientY}},{passive:true})
document.addEventListener('pointerleave',()=>pointer=null)
prev.onclick=()=>{page--;draw()};next.onclick=()=>{page++;draw()}
function draw(){
 const list=cards.filter(x=>x.id!==chosen?.id)
 const pages=Math.ceil(list.length/4)
 page=Math.max(0,Math.min(page,pages-1))
 ring.hidden=!list.length&&!chosen;tab.classList.toggle('pt-live',!ring.hidden)
 release.parentElement.hidden=!chosen&&pages<2
 release.hidden=!chosen;prev.hidden=next.hidden=pages<2
 prev.disabled=page===0;next.disabled=page>=pages-1
 ring.querySelector('.ptr-tools span').textContent=pages<2?'':(page+1)+' / '+pages
 const batch=list.slice(page*4,page*4+4)
 rail.innerHTML=batch.map(x=>{
  const tag=x.ocupado?'En uso':x.coincide?'Posible duplicado':x.sinCliente?'Asignar cliente':x.estado==='borrador'?'Identificado':'Revisar'
  const brief=(x.lineas||[]).map(l=>[l.cantidad,l.producto].filter(Boolean).join(' × ')).join(' · ')||x.motivo||'Revisar mensaje'
  return '<button type="button" class="ptr-card" '+(x.ocupado?'disabled':'')+'><span class="ptr-inner"><span><em class="'+(tag==='Identificado'?'':'warn')+'">'+tag+'</em><time>'+esc(x.hora)+'</time></span><b>'+esc(x.nombre)+'</b><small>'+esc(brief)+'</small></span></button>'
 }).join('')
 svg.innerHTML='<line/><circle r="2.3"/>'.repeat(batch.length)
 ;[...rail.children].forEach((btn,i)=>{
   btn.onclick=()=>open(batch[i],btn)
   btn.oncontextmenu=e=>{e.preventDefault();open(batch[i],btn,true)}
   btn.title='Tocá para cargar · Clic derecho para ver opciones'
  })
 resize()
}
function clean(){
 return !chosen&&!window.PedidosACargar?._estado?.activo&&!['n_cliente','n_direccion','n_notas','n_fecha','n_turno'].some(k=>$(k)?.value.trim())&&!$('n_retiro').checked&&
 ![...$('cargarItemRows').querySelectorAll('.ac-input,.qty-input')].some(i=>i.value.trim()&&!(i.classList.contains('qty-input')&&Number(i.value)===1))
}
async function absorb(btn){
 if(slow||!btn?.isConnected||!btn.animate)return
 const a=btn.getBoundingClientRect(),b=form.getBoundingClientRect()
 const dx=b.left+b.width/2-a.left-a.width/2,dy=b.top+Math.min(b.height/2,innerHeight*.4)-a.top-a.height/2
 const ghost=btn.cloneNode(true)
 ghost.classList.add('ptr-flight');ghost.tabIndex=-1;ghost.setAttribute('aria-hidden','true')
 ghost.style.setProperty('--fx',a.left+'px');ghost.style.setProperty('--fy',a.top+'px')
 ring.append(ghost);btn.style.visibility='hidden'
 try{
 const at=(f,z,r)=>'translate('+dx*f+'px,'+dy*f+'px) ' +' scale('+z+') rotate('+r+'deg)'
 const flight=ghost.animate([{transform:at(0,1,0)},{transform:at(.12,1.05,-3),offset:.35},{transform:at(.86,.36,5),opacity:1,offset:.87},{transform:at(1,.02,8),opacity:0}],{duration:425,easing:'cubic-bezier(.42,0,.68,1)'})
 await flight.finished
 }catch{}finally{ghost.remove();btn.style.visibility=""}
}
function reveal(){
 if(slow||!form.animate)return
 form.animate([{boxShadow:'0 0 0 4px #31bda752,0 8px 42px #16977d38'},{boxShadow:getComputedStyle(form).boxShadow}],{duration:530})
 const fields=[$('n_cliente'),...$('cargarItemRows').querySelectorAll('.ac-input,.qty-input'),$('n_direccion'),$('n_notas')].filter(el=>el?.value&&el.offsetWidth)
 fields.forEach((el,i)=>{
  const w=el.offsetWidth,steps=Math.min(32,el.value.length),end=Math.min(w,18+steps*8)
  const anim=el.animate([{clipPath:'inset(0 '+(w-4)+'px 0 0)'},{clipPath:'inset(0 '+(w-end)+'px 0 0)',offset:.88},{clipPath:'inset(0 0 0 0)'}],{duration:Math.min(370,90+steps*14),delay:i*Math.min(140,880/fields.length),easing:'steps('+steps+',end)',fill:'backwards'})
  const stop=()=>anim.cancel()
  el.addEventListener('focus',stop,{once:true})
  anim.finished.catch(()=>{}).finally(()=>el.removeEventListener('focus',stop))
 })
}
function open(x,btn,options=false){
 if(modal||writing||x.ocupado||!visible())return
 if(!options&&!clean()){toast("Terminá la carga actual antes de abrir otra.");return}
 const m=modal=document.createElement('div'),lines=x.lineas||[],who=state.who
 const alerta=x.coincide?'Ya hay un pedido reciente. Revisalo antes de cargar otro.':x.motivo
 m.className='pt-review';m.setAttribute('aria-label','Revisar pretoma')
 m.innerHTML='<header><strong>'+esc(x.nombre)+'</strong><button type="button" data-close>Cerrar</button></header><small>WhatsApp · '+esc(x.hora)+'</small>'+
 (x.sinCliente?'<label class="ptr-customer">Cliente del pedido · chat terminado en '+esc(x.terminacion)+'<input type="text" list="ptr-names" autocomplete="off" placeholder="Buscá un cliente de Marcial"><datalist id="ptr-names">'+state.clientes.map(c=>'<option value="'+esc(c.n)+'"></option>').join('')+'</datalist></label><small>Se asigna solo a este pedido. Si es un cliente nuevo, creá su ficha primero.</small>':'')+
 (alerta?'<p class="ptr-alert">'+esc(alerta)+'</p>':'')+
 lines.map((l,i)=>'<section><div class="ptr-line"><b>'+esc(l.producto||'Sin identificar')+'</b><span>'+esc(l.cantidad||'?')+' '+esc(l.unidad||'')+'</span></div>'+
 (l.duda?'<small>'+esc(l.duda)+'</small>':'')+
 (l.duda==='Elegir presentación'&&l.opciones?.length?'<select aria-label="Presentación" data-row="'+i+'"><option value="">Elegir presentación</option>'+l.opciones.map(p=>'<option>'+esc(p)+'</option>').join('')+'</select>':'')+
 (l.sugerencia?'<small>Suele pedir <b>'+esc(l.sugerencia.producto)+'</b> · '+esc(l.sugerencia.veces)+' de '+esc(l.sugerencia.total)+' pedidos</small>':'')+
 (l.corte?'<small>'+esc(l.corte)+'</small>':'')+'</section>').join('')+
 (x.entrega?'<p>Entrega solicitada · '+esc(x.entrega)+'</p>':'')+(x.observacion?'<p>'+esc(x.observacion)+'</p>':'')+
 (x.coincide?'<label><input type="checkbox"> Verifiqué que es otro pedido</label>':'')+
 '<details><summary>Opciones del chat</summary><button type="button" data-ignore>Ignorar este contacto</button></details><p role="status"></p><footer><button data-skip>Descartar</button><button class="ptr-use" '+(!lines.length||x.motivo?'disabled':'')+'>Completar pedido</button></footer>'
 m.hidden=true;m.open=true
 m.close=()=>{m.open=false;m.remove();if(modal===m)modal=null;run()}
 const show=()=>{if(!m.open)return;form.prepend(m);m.hidden=false;m.scrollIntoView({block:'nearest'})}
 m.querySelector('.ptr-customer input')?.addEventListener('input',()=>{const cb=m.querySelector('input[type=checkbox]');if(cb)cb.checked=false})
 const msg=m.querySelector('[role=status]'),skip=m.querySelector('[data-skip]'),use=m.querySelector('.ptr-use')
 m.querySelector('[data-close]').onclick=()=>m.close()
 const ignore=m.querySelector('[data-ignore]')
 ignore.onclick=async()=>{
  if(!confirm('¿Ignorar este contacto en Pretoma? También se retirarán sus borradores pendientes.'))return
  ignore.disabled=skip.disabled=use.disabled=true
  try{await action(x,'ignorar');m.close();await refresh()}catch{msg.textContent='No se pudo excluir el contacto. Actualizá la bandeja.'}
 }
 skip.onclick=async()=>{
  if(!skip.dataset.sure){skip.dataset.sure='1';skip.textContent='Confirmar descarte';return}
  skip.disabled=use.disabled=true
  try{await action(x,'descartar');m.close();await refresh()}catch{msg.textContent='Actualizá la bandeja para volver a intentar.'}
 }
 let busy=false
 const fill=async()=>{
  const checked=!!m.querySelector('input[type=checkbox]')?.checked
  if(x.coincide&&!checked){msg.textContent='Revisá el pedido existente primero.';return}
  if(!clean()){msg.textContent='Terminá la carga actual antes de abrir otra.';return}
  const nombre=x.sinCliente?m.querySelector('.ptr-customer input').value.trim():x.nombre
  if(!nombre||state.clientes.filter(c=>c.n===nombre).length!==1){msg.textContent='Revisá el cliente en la agenda.';return}
  const rows=[]
  for(const [i,l] of lines.entries()){
   const n=m.querySelector('[data-row="'+i+'"]')?.value??l.producto,p=n&&prodInfo(n)
   if(!p||p.n!==n||p.act===false||!medidasDe(p).includes(l.unidad)||!Number.isFinite(l.cantidad)||l.cantidad<=0||l.duda&&l.duda!=='Elegir presentación'){
    msg.textContent='Revisá presentación, cantidad y unidad. Si faltan datos, usá la carga manual.';return
   }
   rows.push({prod:n,qty:l.cantidad,unidades:l.unidad})
  }
  use.disabled=skip.disabled=ignore.disabled=true
  let token
  try{
   token=(await action(x,'tomar',{p_revisado:checked,p_nombre:nombre})).token
   if(!token||!visible()||who!==state.who||!m.open||!clean())throw Error()
   await absorb(btn)
   if(!visible()||who!==state.who||!m.open||!clean())throw Error()
   const lista=$('cargarItemRows'),old=[...lista.childNodes]
   lista.replaceChildren()
   try{
    for(const r of rows)addItemRowWith('cargar',r)
    const out=getItemRows('cargar')
    if(out.length!==rows.length||out.some((r,i)=>r.prod!==rows[i].prod||r.qty!==rows[i].qty||(r.unidades||prodInfo(r.prod).u)!==rows[i].unidades))throw Error()
   }catch{lista.replaceChildren(...old);throw Error()}
   chosen={...x,nombre,token,checked};token=null
   selectCliente({preventDefault(){},target:$('n_cliente')},nombre)
   const notas=[x.entrega&&'Entrega solicitada · '+x.entrega,x.observacion,...lines.filter(l=>l.corte).map(l=>l.producto+' · '+l.corte)].filter(Boolean).join(' · ')
   $('n_notas').value=notas
   if(notas)setExtrasOpen('n',true)
   m.close();draw()
   form.scrollIntoView({block:'nearest',behavior:'instant'})
   try{reveal()}catch{}
  }catch(err){
   if(err?.message==='coincidencia'&&x.sinCliente){if(!m.querySelector('input[type=checkbox]'))msg.insertAdjacentHTML('beforebegin','<label><input type="checkbox"> Verifiqué que es otro pedido de este cliente</label>');msg.textContent='Ya hay un pedido reciente de este cliente.';return}
   if(token)void action(x,'liberar',{p_token:token}).catch(()=>{})
   msg.textContent='Verificá si ya se cargó o si otra persona tomó el pedido. Cerrá y volvé a intentar.'
  }finally{use.disabled=skip.disabled=ignore.disabled=false}
 }
 use.onclick=async()=>{
  if(busy)return
  busy=true
  try{await fill()}finally{busy=false;if(m.open&&visible()&&state.who===who)show();else m.close()}
 }
 if(options||x.coincide||x.sinCliente||x.motivo||!lines.length||lines.some(l=>l.duda))show()
 else void use.onclick()
}
function soltar(){
 const x=chosen;chosen=null
 if(x)void action(x,'liberar',{p_token:x.token}).catch(()=>{})
 draw()
}
release.onclick=()=>{
 if(!chosen||writing||!confirm('¿Quitar el borrador del formulario y devolverlo a la bandeja? Los cambios sin guardar se perderán.'))return
 soltar();resetCargarForm()
}
function clear(){
 epoch++;owner=null;cards=[];mark='';chosen=null;modal?.close();draw()
}
async function refresh(){
 if(state.pin!=='ok'||owner&&owner!==state.who){clear();return}
 if(!visible()){modal?.close();if(state.pin!=='ok'||window.PuestosMarcial?.permite('pedido.crear')===false)clear();return}
 if(loading||writing||modal?.open)return
 const now=epoch,user=state.who
 loading=true
 try{
  const data=await api('pt_ver')
  if(now!==epoch||user!==state.who||modal||!visible())return
  owner=user
  const k=JSON.stringify(data)
  if(k!==mark){cards=Array.isArray(data)?data:[];mark=k;draw()}
  else run()
 }catch{if(now===epoch&&!modal){cards=[];mark='';draw()}}
 finally{loading=false}
}
window.PretomaViva={
 reset(){if(chosen&&!writing)soltar()},
 salir:clear,
 refresh,
 async reservar(nombre){
  if(writing)return false
  if(!chosen)return null
  if(!visible()||owner!==state.who||nombre!==chosen.nombre){toast('Revisá el cliente de la pretoma.');return false}
  writing=true
  const x=chosen
  try{
   const r=await action(x,'guardar',{p_token:x.token,p_revisado:x.checked})
   if(!r.id||chosen!==x||!visible()||owner!==state.who||$('n_cliente').value.trim()!==nombre)return false
   chosen=null;cards=cards.filter(t=>t.id!==x.id);draw();return r.id
  }catch{toast('No se guardó. Revisá la conexión y si ya existe un pedido.');return false}
  finally{writing=false}
 }
}
document.addEventListener('visibilitychange',refresh)
window.addEventListener('online',refresh)
setInterval(refresh,10000)
refresh()
})()
