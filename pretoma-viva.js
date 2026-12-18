(()=>{
'use strict'
const $=id=>document.getElementById(id),tab=$('tab-cargar'),form=tab?.querySelector('.form-card')
if(!form||$('pt-ring'))return
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const original=$('n_cliente').placeholder
const ring=document.createElement('section')
ring.id='pt-ring';ring.hidden=true;ring.setAttribute('aria-label','Pretomas pendientes')
ring.innerHTML='<div class="ptr-tools"><button type="button" aria-label="Anteriores">‹</button><span></span><button type="button" aria-label="Siguientes">›</button></div><svg aria-hidden="true"></svg><div class="ptr-rail"></div>'
tab.prepend(ring)
const rail=ring.lastElementChild,svg=ring.querySelector('svg'),[prev,next]=ring.querySelectorAll('button')
let cards=[],page=0,chosen=null,owner=null,tick=0,phase=.085,speed=1,prevTime=0,pointer,slow=matchMedia('(prefers-reduced-motion: reduce)').matches,loading=false,mark='',epoch=0,writing=false
const visible=()=>activeTab==='cargar'&&state.pin==='ok'&&!document.hidden&&window.PuestosMarcial?.permite('pedido.crear')!==false&&window.PuestosMarcial?.visibleTab('cargar')!==false
const api=async(name,args={})=>{const {data,error}=await sb.rpc(name,args);if(error)throw error;return data}
const action=(x,p_op,extras={})=>api('pt_accion',{p_id:x.id,p_op,p_nombre:x.nombre,...extras})
function run(){if(!tick&&!ring.hidden&&visible())tick=requestAnimationFrame(frame)}
const offsets=[0,2.82,4.16,1.14],lanes=[.38,1,0,.70]
let settle=()=>{},busy=false
function frame(t){
 tick=0
 if(!visible()||ring.hidden||busy)return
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
 const top=Math.min(innerHeight-305,Math.max(0,$('pcNav')?.getBoundingClientRect().bottom||0,document.querySelector('body>header')?.getBoundingClientRect().bottom||0)+60)
 const bottom=innerHeight-62,mid=b.top+b.height/2
 const limit=Math.min(b.left,document.documentElement.clientWidth-b.right)-234
 const rx=b.width/2+117,ry=b.height/2+60
 const room=Math.min(mid-top,bottom-mid)
 for(let i=0;i<rail.children.length;i++){
  const card=rail.children[i],angle=phase+offsets[i],k=lanes[i]
  const u=Math.cos(angle),v=Math.sin(angle)
  let dx,dy
  if(room>=ry*1.1&&limit>=rx*.1){
   const r=Math.min(rx+limit,room),min=Math.hypot(rx,ry)
   const circle=r>=min+12
   const d=circle?1:Math.pow(u**8+v**8,.125)
   dx=u*(circle?min+(r-min)*k:rx*1.1+(limit-rx*.1)*k)/d
   dy=v*(circle?min+(r-min)*k:ry*1.1+(room-ry*1.1)*k)/d
  }else{
   const pair=rail.children.length>i%2+2,span=bottom-top
   dx=(i%2?-1:1)*(rx+limit*(.48+.32*Math.cos(angle)+k*.18))
   dy=top-mid+span*(pair?(i<2?.24:.76):.5)+Math.sin(angle)*(pair?Math.max(0,span*.24-55):span*.44)
  }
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
 const can=(!!chosen||!ring.hidden&&rail.children.length>0)&&!side&&box.width>0&&Math.min(box.left,document.documentElement.clientWidth-box.right)>=238&&innerHeight>=510
 const top=Math.max(0,$('pcNav')?.getBoundingClientRect().bottom||0)
 const gap=can?Math.max(0,Math.floor((innerHeight-top-box.height)/2)-Math.max(0,tab.getBoundingClientRect().top-top+scrollY)):0
 if(tab.style.getPropertyValue('--ptr-gap')!==gap+'px')tab.style.setProperty('--ptr-gap',gap+'px')
 tab.classList.toggle('pt-wide',can)
 run()
}
const ro=new ResizeObserver(resize);ro.observe(form);ro.observe(tab)
const mo=new MutationObserver(resize);mo.observe(tab,{childList:true,attributes:true,subtree:true,attributeFilter:['hidden']})
window.addEventListener('resize',resize)
window.addEventListener('pointermove',e=>{if(!ring.hidden&&e.pointerType==='mouse')pointer={x:e.clientX,y:e.clientY}},{passive:true})
document.addEventListener('pointerleave',()=>pointer=null)
prev.onclick=()=>{if(!busy){page--;draw()}};next.onclick=()=>{if(!busy){page++;draw()}}
function draw(){
 const list=cards.filter(x=>x.id!==chosen?.id)
 const pages=Math.ceil(list.length/4)
 page=Math.max(0,Math.min(page,pages-1))
 ring.hidden=!list.length;tab.classList.toggle('pt-live',!ring.hidden)
 prev.parentElement.hidden=pages<2
 prev.hidden=next.hidden=pages<2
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
   btn.oncontextmenu=async e=>{
    e.preventDefault()
    if(busy||writing||!visible())return
    const x=batch[i],ignore=e.shiftKey
    if(!confirm(ignore?'¿Ignorar este contacto y retirar sus borradores?':'¿Descartar este pedido pendiente?'))return
    try{await action(x,ignore?'ignorar':'descartar');await refresh()}catch{toast('Actualizá los pendientes.')}
   }
   btn.title='Tocá para cargar · Clic derecho para descartar · Mayús + clic derecho para ignorar contacto'
  })
 resize()
}
function clean(){
 return !chosen&&!window.PedidosACargar?._estado?.activo&&!['n_cliente','n_direccion','n_notas','n_fecha','n_turno'].some(k=>$(k)?.value.trim())&&!$('n_retiro').checked&&
 ![...$('cargarItemRows').querySelectorAll('.ac-input,.qty-input')].some(i=>i.value.trim()&&!(i.classList.contains('qty-input')&&Number(i.value)===1))
}
async function absorb(btn){
 if(slow||!btn.animate||!btn.isConnected)return
 const i=[...rail.children].indexOf(btn),line=svg.children[i*2]
 const a=btn.getBoundingClientRect(),b=form.getBoundingClientRect(),r=ring.getBoundingClientRect()
 const x=a.left+a.width/2,y=a.top+a.height/2
 const wide=tab.classList.contains('pt-wide')&&line?.hasAttribute('x1')
 const dx=(wide?r.left+Number(line.getAttribute('x1')):b.left+b.width/2)-x
 const dy=(wide?r.top+Number(line.getAttribute('y1')):b.top)-y
 const angle=Math.atan2(dy,dx)+'rad',parts=[]
 const path=(f,s)=>'translate('+dx*f+'px,'+dy*f+'px) scale('+s+')'
 try{
  const effects=[btn.animate([{transform:getComputedStyle(btn).transform,opacity:1},{opacity:0,transform:'translate('+dx*.65+'px,'+dy*.65+'px) '+(getComputedStyle(btn).transform==='none'?'':getComputedStyle(btn).transform)+' scale(.06)'}],{duration:370,easing:'ease-in',fill:'forwards'})]
  for(let j=0;j<9;j++){
   const p=document.createElement('i');parts.push(p)
   p.className='ptr-stream';p.style.left=x+'px';p.style.top=y+'px'
   p.style.setProperty('--tilt',angle);document.body.append(p)
   effects.push(p.animate([{transform:path(0,.4),opacity:0},{opacity:1,offset:.2},{opacity:1,offset:.9},{transform:path(1,.5),opacity:0}],{duration:345,delay:65+j*31,easing:'cubic-bezier(.4,0,.75,.6)'}))
  }
  await Promise.allSettled(effects.map(e=>e.finished))
  effects[0].cancel()
 }finally{parts.forEach(p=>p.remove())}
}
function typeFields(){
 if(slow)return
 const fields=[$('n_cliente'),...$('cargarItemRows').querySelectorAll('.qty-input,.ac-input'),$('n_direccion'),$('n_notas')].filter(el=>el?.value&&el.offsetWidth)
 const jobs=fields.map(el=>({el,value:el.value}))
 let raf=0
 const events=['pointerdown','keydown','focusin','submit','beforeinput']
 settle=()=>{
  cancelAnimationFrame(raf)
  for(const {el,value} of jobs)el.value=value
  for(const e of events)document.removeEventListener(e,settle,true)
  settle=()=>{}
 }
 for(const e of events)document.addEventListener(e,settle,true)
 const start=performance.now(),step=Math.min(195,1250/Math.max(1,jobs.length))
 function paint(t){
  const pct=(t-start)/step
  if(pct>=jobs.length){settle();return}
  jobs.forEach(({el,value},i)=>{
   const n=Math.max(0,Math.min(1,pct-i))
   el.value=el.type==='number'?(n>0?value:''):value.slice(0,Math.ceil(value.length*n))
  })
  raf=requestAnimationFrame(paint)
 }
 paint(start)
}
async function open(x,btn){
 if(busy||writing||x.ocupado||!visible())return
 settle()
 if(!clean()){toast(chosen?'Guardá el pedido o usá Esc para devolverlo a pendientes.':'Terminá la carga actual antes de abrir otra.');return}
 const who=state.who,rev=epoch,lines=x.lineas||[],lista=$('cargarItemRows')
 if(lines.length>20){toast('El pedido supera los 20 productos.');return}
 const rows=lines.map(l=>{
  const p=l.producto&&prodInfo(l.producto)
  const valid=p&&p.n===l.producto&&p.act!==false&&medidasDe(p).includes(l.unidad)
  return {prod:l.producto||'',qty:Number.isFinite(l.cantidad)&&l.cantidad>0?l.cantidad:'',unidades:valid?l.unidad:'',review:!valid||!!l.duda}
 })
 const nombre=x.sinCliente?'':x.nombre
 let token,checked=false
 busy=true
 try{
  if(nombre){
   try{token=(await action(x,'tomar')).token}
   catch(err){if(err.message!=='coincidencia')throw err}
  }
  const ok=()=>visible()&&who===state.who&&rev===epoch&&clean()
  if(!ok())return
  await absorb(btn)
  if(!ok())return
  const old=[...lista.childNodes]
  try{
   if(rows.length)lista.replaceChildren()
   for(const row of rows)addItemRowWith('cargar',row)
   if(rows.length&&lista.children.length!==rows.length)throw Error()
   if(nombre)selectCliente({preventDefault(){},target:$('n_cliente')},nombre)
   const notes=[x.entrega&&'Entrega solicitada · '+x.entrega,x.observacion,x.motivo,...lines.flatMap((l,i)=>[l.corte&&l.producto+' · '+l.corte,rows[i].review&&[l.cantidad,l.unidad,l.producto,l.duda].filter(Boolean).join(' ')])].filter(Boolean).join(' · ')
   $('n_notas').value=notes
   if(notes)setExtrasOpen('n',true)
  }catch(err){lista.replaceChildren(...old);throw err}
  chosen={...x,nombre,token,checked};token=null
  draw()
  form.scrollIntoView({block:'nearest',behavior:'instant'})
  if(!slow)form.animate?.([{boxShadow:'0 0 0 3px #36c6b961,0 0 38px #199b9233'},{boxShadow:getComputedStyle(form).boxShadow}],{duration:480})
  typeFields()
  if(!nombre)$('n_cliente').placeholder='Elegí el cliente · '+x.nombre
 }catch{toast('No se pudo cargar el pedido. Revisá si sigue disponible.')}
 finally{
  if(token)void action(x,'liberar',{p_token:token}).catch(()=>{})
  busy=false;run()
 }
}
function soltar(){
 settle();$('n_cliente').placeholder=original
 const x=chosen;chosen=null
 if(x?.token)void action(x,'liberar',{p_token:x.token}).catch(()=>{})
 draw()
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&chosen&&!writing&&visible()&&!document.querySelector('dialog[open],.ac-list.open')&&confirm('¿Devolver el pedido a pendientes y quitar los cambios sin guardar?'))resetCargarForm()
})
function clear(){
 settle();$('n_cliente').placeholder=original;epoch++;owner=null;cards=[];mark='';chosen=null;draw()
}
async function refresh(){
 if(state.pin!=='ok'||owner&&owner!==state.who){clear();return}
 if(!visible()){if(state.pin!=='ok'||window.PuestosMarcial?.permite('pedido.crear')===false)clear();return}
 if(loading||writing||busy)return
 const now=epoch,user=state.who
 loading=true
 try{
  const data=await api('pt_ver')
  if(now!==epoch||user!==state.who||busy||!visible())return
  owner=user
  const k=JSON.stringify(data)
  if(k!==mark){cards=Array.isArray(data)?data:[];mark=k;draw()}
  else run()
 }catch{if(now===epoch&&!busy){cards=[];mark='';draw()}}
 finally{loading=false}
}
window.PretomaViva={
 reset(){if(chosen&&!writing)soltar()},
 salir:clear,
 refresh,
 async reservar(nombre){
  settle();if(writing||busy)return false
  if(!chosen)return null
  if(!visible()||owner!==state.who||(!chosen.sinCliente&&nombre!==chosen.nombre)||state.clientes.filter(c=>c.n===nombre).length!==1){toast('Revisá el cliente de la pretoma.');return false}
  writing=true
  const x=chosen
  try{
   if([...$('cargarItemRows').querySelectorAll('.item-row')].some(row=>{
    const n=row.querySelector('.ac-input').value.trim(),q=row.querySelector('.qty-input')
    return n&&(!(Number(q.value)>0)||!prodInfo(n)||prodInfo(n).act===false)
   })){toast('Revisá los productos y cantidades.');return false}
   if(!x.token||x.nombre!==nombre){
    x.checked=false
    try{x.token=(await action(x,'tomar',{p_nombre:nombre})).token}
    catch(err){
     if(err.message!=='coincidencia')throw err
     if(!confirm('Ya hay un pedido reciente de este cliente. ¿Guardar otro pedido distinto?'))return false
     x.token=(await action(x,'tomar',{p_nombre:nombre,p_revisado:true})).token;x.checked=true
    }
    x.nombre=nombre
   }
   if(!x.token||chosen!==x||!visible()||owner!==state.who||$('n_cliente').value.trim()!==nombre)return false
   const r=await action(x,'guardar',{p_token:x.token,p_revisado:x.checked})
   if(!r.id||chosen!==x||!visible()||owner!==state.who||$('n_cliente').value.trim()!==nombre)return false
   $('n_cliente').placeholder=original;chosen=null;cards=cards.filter(t=>t.id!==x.id);draw();return r.id
  }catch{toast('No se guardó. Revisá la conexión y si ya existe un pedido.');return false}
  finally{writing=false}
 }
}
document.addEventListener('visibilitychange',refresh)
window.addEventListener('online',refresh)
setInterval(refresh,10000)
refresh()
})()
