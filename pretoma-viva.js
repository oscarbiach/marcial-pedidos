(()=>{
'use strict'
const $=id=>document.getElementById(id),tab=$('tab-cargar'),form=tab?.querySelector('.form-card')
if(!form||$('pt-ring'))return
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const original=$('n_cliente').placeholder
const ring=document.createElement('section')
ring.id='pt-ring';ring.hidden=true;ring.setAttribute('aria-label','Pretomas pendientes')
ring.innerHTML='<svg aria-hidden="true"></svg><div class="ptr-rail"></div>'
tab.prepend(ring)
const rail=ring.lastElementChild,svg=ring.querySelector('svg')
let cards=[],chosen=null,owner=null,tick=0,phase=.085,speed=1,prevTime=0,pointer,slow=matchMedia('(prefers-reduced-motion: reduce)').matches,loading=false,mark='',epoch=0,writing=false
const puedeLeer=()=>state.pin==='ok'&&window.PuestosMarcial?.permite('pedido.pretoma_ver')!==false&&window.PuestosMarcial?.permite('pedido.crear')!==false&&window.PuestosMarcial?.visibleTab('cargar')!==false
// Cada acción tiene su permiso en Puestos. Si la base todavía no los manda, vale la marca «solo lectura» de la bandeja.
const puede=(k,x)=>window.PuestosMarcial?.valor('pedido.pretoma_'+k)??!x.soloLectura
const soloVer=x=>!['cargar','borrar','restaurar','ignorar','vincular'].some(k=>puede(k,x))
const visible=()=>activeTab==='cargar'&&!document.hidden&&puedeLeer()
const api=async(name,args={})=>{const {data,error}=await sb.rpc(name,args);if(error)throw error;return data}
// El perfil de reparto no tiene formulario de carga. Consulta sin tomar el pedido.
const consulta=document.createElement('details')
consulta.id='pt-consulta'
consulta.hidden=true
consulta.innerHTML='<summary>Pretomas pendientes</summary><div aria-live="polite"></div>'
$('pedidosMain').prepend(consulta)
const resumen=consulta.lastElementChild
let revisionConsulta=0
async function actualizarConsulta(){
 const revision=++revisionConsulta
 consulta.hidden=state.who!=='Mateo'||activeTab!=='pedidos'||!puedeLeer()
 if(consulta.hidden)consulta.open=false
 if(!consulta.open||document.hidden){resumen.replaceChildren();return}
 if(!resumen.childElementCount)resumen.textContent='Consultando…'
 try{
  const filas=(await api('pt_bandeja')).filter(x=>!x.papelera&&!x.conciliado)
  if(revision!==revisionConsulta||!consulta.open||!puedeLeer()||state.who!=='Mateo')return
  const elementos=filas.map(x=>{
   const ficha=document.createElement('article')
   const titulo=document.createElement('strong')
   titulo.textContent=[x.nombre,x.hora].filter(Boolean).join(' · ')
   const lista=document.createElement('ul')
   for(const linea of validLines(x)){
    const item=document.createElement('li')
    item.textContent=[linea.cantidad,linea.unidad,linea.producto||linea.literal].filter(Boolean).join(' ')
    lista.append(item)
   }
   ficha.append(titulo,lista)
   return ficha
  })
  resumen.replaceChildren(...elementos)
  if(!elementos.length)resumen.textContent='Sin pretomas pendientes.'
 }catch{
  if(revision===revisionConsulta)resumen.textContent='No se pudieron consultar las pretomas.'
 }
}
consulta.ontoggle=actualizarConsulta
window.addEventListener('marcial-permisos',()=>{if(!puedeLeer())clear();mark='';actualizarConsulta()})
const action=(x,p_op,extras={})=>api('pt_accion',{p_id:x.id,p_op,p_nombre:x.nombre,...extras})
function run(){if(!tick&&!ring.hidden&&visible())tick=requestAnimationFrame(frame)}
const offsets=[0,2.82,4.16,1.14],lanes=[.38,1,0,.70]
let settle=()=>{},busy=false
function orbitPlan(n,b,space,top,bottom,mid,history){
 const w=Math.min(space-118,550),h=Math.min(mid-top,bottom-mid,520)
 const x=b.width/2+w
 if(!history&&h>=b.height/2+65&&w>=195){
  for(const s of [1,.9,.8,.72]){
   const X=x/(228*s),Y=h/(110*s),r=Math.min(1.4,X*.75,Y*.75)
   const length=4*(X+Y-2*r)+2*Math.PI*r
   if(length/n<1.72)continue
   return (i,p)=>{
    const half=length/2,t=((p/(2*Math.PI)+i/n)%1)*length,sign=t>=half?-1:1
    let d=t%half,xx,yy
    const a=2*(X-r),arc=r*Math.PI/2,m=2*(Y-r)
    if(d<a){xx=-X+r+d;yy=-Y}
    else if(d<a+arc){const q=(d-a)/r;xx=X-r+r*Math.sin(q);yy=-Y+r-r*Math.cos(q)}
    else if(d<a+arc+m){xx=X;yy=-Y+r+d-a-arc}
    else{const q=(d-a-arc-m)/r;xx=X-r+r*Math.cos(q);yy=Y-r+r*Math.sin(q)}
    return [sign*xx*228*s,sign*yy*110*s,s]
   }
  }
 }
 const sides=history?1:2,rows=Math.ceil(n/sides),height=bottom-top+94
 const cols=Math.max(1,Math.min(Math.ceil(rows*105/height),Math.floor((space-12)/175)))
 const step=height/Math.ceil(rows/cols),width=Math.min(290,(space-12)/cols)
 const s=Math.min(1,step/110,width/245)
 if(s<.68)return null
 return (i,p)=>{
  const j=Math.floor(i/sides),q=p*2+i*2.4
  return [(i%sides?1:-1)*(b.width/2+6+width*(.5+j%cols)+10*Math.cos(q)),top-47-mid+step*(.5+Math.floor(j/cols))+6*Math.sin(q),s]
 }
}
function frame(t){
 tick=0
 if(!visible()||ring.hidden||busy||preview)return
 if(tab.classList.contains("ptr-many"))return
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
 const plan=rail.children.length>4&&orbitPlan(rail.children.length,b,limit+234,top,bottom,mid,$('histCli')?.offsetWidth)
 if(rail.children.length>4&&!plan){resize();return}
 for(let i=0;i<rail.children.length;i++){
  const card=rail.children[i],angle=phase+offsets[i],k=lanes[i]
  const u=Math.cos(angle),v=Math.sin(angle)
  let dx,dy,zoom=1
  if(plan){[dx,dy,zoom]=plan(i,phase)}else if($('histCli')?.offsetWidth){
   const span=bottom-top,n=rail.children.length
   dx=-rx-limit*(.5+.4*Math.cos(angle))
   dy=top-mid+span*(i+.5)/n+Math.max(0,span/(2*n)-51)*Math.sin(angle)
  }else if(room>=ry*1.1&&limit>=rx*.1){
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
  card.style.transform='translate3d('+(cx+dx-101)+'px,'+(cy+dy-42)+'px,0) scale('+zoom+')'
  const line=svg.children[i*2],dot=svg.children[i*2+1]
  for(const [key,val] of Object.entries({x1:ax,y1:ay,x2:cx+dx,y2:cy+dy}))line.setAttribute(key,val)
  dot.setAttribute('cx',ax);dot.setAttribute('cy',ay)
 }
 if(rail.children.length)run()
}
function resize(){
 const all=[...rail.querySelectorAll('.ptr-card')]
 const history=$('histCli')?.offsetWidth>0
 const box=form.getBoundingClientRect()
 const can=(!!chosen||!ring.hidden&&all.length>0)&&!$('pac')?.offsetWidth&&box.width>0&&Math.min(box.left,document.documentElement.clientWidth-box.right)>=238&&innerHeight>=510
 const edge=Math.min(innerHeight-305,Math.max(0,$('pcNav')?.getBoundingClientRect().bottom||0,document.querySelector('body>header')?.getBoundingClientRect().bottom||0)+60)
 const many=can&&(all.length>4?!orbitPlan(all.length,box,Math.min(box.left,document.documentElement.clientWidth-box.right),edge,innerHeight-62,box.top+box.height/2,history):history&&innerHeight<all.length*108+235)
 const cols=history?1:2
 if(many&&rail.firstElementChild?.dataset.cols!==String(cols)){
  const parts=Array.from({length:cols},(_,i)=>{
   const div=document.createElement('div');div.dataset.cols=cols;div.className='ptr-stack'
   all.filter((_,j)=>j%cols===i).forEach(b=>{b.style.transform='';div.append(b)})
   return div
  })
  rail.replaceChildren(...parts)
 }else if(!many&&rail.querySelector('.ptr-stack'))rail.replaceChildren(...all)
 tab.classList.toggle('ptr-many',!!rail.querySelector('.ptr-stack'))
  const top=Math.max(0,$('pcNav')?.getBoundingClientRect().bottom||0)
 const roof=Math.max(80,top+10,document.querySelector('body>header')?.getBoundingClientRect().bottom+8||0)
 tab.style.setProperty('--ptr-top',roof+'px')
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
const moving=new Map()
let moveVersion=0,redrawAfterPreview=false
function validLines(x){
 return (x.lineas||[]).filter(l=>l&&String(l.producto||l.literal||'').trim())
}
function draw(){
 if(trash&&!cards.some(x=>x.papelera))trash=false
 const list=cards.filter(x=>!!x.papelera===trash)
 bin.hidden=!cards.some(x=>puede('restaurar',x))
 bin.querySelector('span').textContent=trash?'Volver':String(cards.filter(x=>x.papelera).length||'')
 bin.classList.toggle('opened',trash)
 ring.classList.toggle('ptr-trash-mode',trash);binState()
 ring.hidden=!cards.length;tab.classList.toggle('pt-live',!ring.hidden)
 const batch=list
 const scroll=[...rail.children].map(el=>el.scrollTop)
  rail.innerHTML=batch.map(x=>{
  const lines=validLines(x),rows=lines.map(l=>match(x,l))
  const tag=soloVer(x)?"Solo lectura":moving.has(x.id)?'Actualizando…':trash?(x.conciliado?'Ya cargado · Restaurar':'Restaurar'):x.id===chosen?.id?'En carga':x.ocupado?'En uso':x.coincide?'Posible duplicado':x.sinCliente?'Asignar cliente':rows.some(r=>r.review)?'Revisar':'Identificado'
  const brief=lines.map((l,i)=>l.producto||l.literal?[l.cantidad,rows[i].box?(rows[i].qty===1?'caja':'cajas'):l.unidad,rows[i].prod].filter(Boolean).join(' '):'').filter(Boolean).join(' · ')||'Revisar productos'
  return '<button type="button" class="ptr-card" '+((x.ocupado&&puede('cargar',x))||moving.has(x.id)?'disabled':'')+'><span class="ptr-inner"><span><em class="'+(tag==='Identificado'?'':'warn')+'">'+tag+'</em><time>'+esc(x.hora)+'</time></span><b>'+esc(x.nombre)+'</b><small>'+esc(brief)+'</small></span></button>'
 }).join('')
 svg.innerHTML='<line/><circle r="2.3"/>'.repeat(batch.length)
 ;[...rail.children].forEach((btn,i)=>bindCard(btn,batch[i]))
 resize()
 ;[...rail.children].forEach((el,i)=>{if(scroll[i])el.scrollTop=scroll[i]})
}
function clean(){
 return !chosen&&!window.PedidosACargar?._estado?.activo&&!['n_cliente','n_direccion','n_notas','n_fecha','n_turno'].some(k=>$(k)?.value.trim())&&!$('n_retiro').checked&&
 ![...$('cargarItemRows').querySelectorAll('.ac-input,.qty-input')].some(i=>i.value.trim()&&!(i.classList.contains('qty-input')&&Number(i.value)===1))
}
const key=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()
const tokens=s=>key(s).replace(/(\d+)\s+cm\b/g,'$1cm').replace(/\b(fetas|feta)\b/g,'feta').replace(/\ben\b/g,' ').replace(/\b(muzzas?|muzas?|mozzas?|muzzarellas?|muzzarelas?|mozzarellas?|musarelas?)\b/g,'mozzarella').replace(/\bcuadrad[ao]s?\b/g,'plancha').replace(/\bsalamines\b/g,'salamin').replace(/\bqueso (para )?fetear\b/g,'tybo').replace(/\b(queso|de|del|para|las|los|la|el|x|cajas?|bolsas?|unidades|unidad)\b/g,' ').replace(/\b(panes|papas|tybos|barras|hormas|hamburguesas)\b/g,w=>w==='panes'?'pan':w.slice(0,-1)).split(/\s+/).filter(Boolean)
const productWords=new WeakMap()
function indexedProduct(p){
 let row=productWords.get(p)
 if(!row||row.name!==p.n){
  const words=tokens(p.n)
  row={name:p.n,normalized:key(p.n),words,xl:['pan','xl','liso','kalis'].every(w=>words.includes(w))}
  productWords.set(p,row)
 }
 return row
}
function match(x,l){
 const raw=l.literal||l.producto||'',ctx=x.sinCliente?{}:x.contexto||{},hist=ctx.hist||{}
 const butter=key(raw).match(/^mantecas?(?: (?:amigo|amiga|de|x|por favor))* (100|200) ?(?:g|gr|grs|gramos)?$/)
 if(butter&&!l.corte){
  const grams=butter[1],label='manteca '+grams+' g'
  const choices=(state.products||[]).filter(p=>p.act!==false&&p.n&&/^manteca\b/i.test(p.n)&&new RegExp('(?:^|[ x])'+grams+' ?g\\b','i').test(p.n))
  const byName=name=>choices.find(p=>p.n===name)
  const ranked=choices.filter(p=>hist[p.n]>0).sort((a,b)=>hist[b.n]-hist[a.n])
  const habitual=ranked.length&&hist[ranked[0].n]>=2&&hist[ranked[0].n]>=.7*ranked.reduce((sum,p)=>sum+Number(hist[p.n]),0)?ranked[0]:null
  const p=byName(ctx.apr?.[label])||byName(x.alias_chat?.[label])||habitual
  const qty=Number(l.cantidad)>0?Number(l.cantidad):''
  return {prod:p?.n||label,qty,unidades:p&&medidasDe(p).includes(l.unidad)?l.unidad:'',review:!qty||!p,box:l.unidad==='caja',suggested:!!p&&!ctx.apr?.[label]}
 }
 const phrase=key(raw).replace(/\b(panes|pancetas|fetas|hamburguesas)\b/g,w=>w==='panes'?'pan':w.slice(0,-1)).replace(/\bhaburguesa\b/g,'hamburguesa').replace(/\bbrioch\b/g,'brioche').replace(/\b(?:de|para|hamburguesa)\b/g,' ').replace(/\s+/g,' ').trim()
 const alias=phrase.replace(/^(cheddar (?:liquido|feta)) tonadita$/,'$1')
 const explicit=ctx.apr?.[raw.toLowerCase().trim()]
 let preferred=x.alias_chat?.[alias]
 if(alias==='panceta nahuel'){
  const options=Object.entries(hist).filter(([n])=>/^panceta .* - nahuel$/i.test(n)).sort((a,b)=>b[1]-a[1])
  if(options.length&&options[0][1]>(options[1]?.[1]||0))preferred=options[0][0]
 }
 if(!preferred&&alias==='cheddar feta')preferred=(state.products||[]).find(p=>p.act!==false&&/^cheddar 140 fetas - tonadita$/i.test(p.n))?.n
 if(!preferred&&phrase==='cheddar liquido tonadita')preferred=(state.products||[]).find(p=>p.act!==false&&/^salsa cheddar 3kg sachet - tonadita$/i.test(p.n))?.n
 if(preferred&&!l.corte){
  const p=(state.products||[]).find(p=>p.act!==false&&p.n===(explicit||preferred))
  if(p){
   const qty=Number(l.cantidad)>0?Number(l.cantidad):''
   return {prod:p.n,qty,unidades:medidasDe(p).includes(l.unidad)?l.unidad:'',review:!qty}
  }
 }
 const short=key(raw).match(/^(?:pan(?:es)? )?(?:cajas? )?(?:de )?(10|12)(?: ?cm)?$/)
 if(short&&!x.sinCliente&&!l.corte&&(!l.unidad||/^cajas?$/.test(key(l.unidad)))&&(/caja/.test(key(raw))||l.unidad)){
  const size=short[1],expected=size==='10'?'Pan Liso Clasico - Kalis':'Pan Liso XL Clasico - Kalis'
  const approved=ctx.apr?.[raw.toLowerCase().trim()]
  const hits=Number(hist[expected]||0)
  const total=Object.entries(hist).reduce((n,[name,num])=>n+((/ - Kalis$/i.test(name)&&(/\bXL\b/i.test(name)===(size==='12'))||key(name).includes(size+'cm'))?Number(num):0),0)
  const p=(state.products||[]).find(p=>p.act!==false&&p.n===(approved||expected))
  if(p&&(approved||hits>=3&&hits>=.7*total)){
   const qty=Number(l.cantidad)>0?Number(l.cantidad):''
   return {prod:p.n,qty,unidades:medidasDe(p).includes('caja')?'caja':'',review:!qty,box:true}
  }
 }
 const bread=key(raw+' '+(l.corte||'')).replace(/(10|12)\s+cm\b/g,'$1cm')
 if(/\bkalis\b/.test(bread)&&/\b(10|12)cm\b/.test(bread)){
  const words=bread.split(' '),xl=words.includes('12cm'),gold=words.includes('golden')
  const simple=words.every(w=>['pan','panes','de','caja','cajas','kalis','liso','lisos','10cm','12cm','xl','clasico','golden','max'].includes(w))
  const allowed=simple&&!(xl&&words.includes('10cm'))&&!(gold&&words.includes('clasico'))&&!(words.includes('max')&&(xl||words.includes('liso')))&&!(words.includes('xl')&&!xl)
  const variant=gold?'Golden':'Clasico'
  const names=xl?['Pan Liso XL '+variant+' - Kalis']:['Pan Liso '+variant+' - Kalis','Pan Max '+variant+' - Kalis']
  const opts=allowed?(state.products||[]).filter(p=>p.act!==false&&names.includes(p.n)):[]
  const specified=words.includes('max')||words.includes('liso')||words.includes('lisos')
  const resolved=opts.find(p=>p.n===l.producto&&l.opciones?.length===1&&l.opciones[0]===p.n)
  const picked=(!specified&&!xl&&resolved)||opts.find(p=>xl||words.includes('max')&&p.n.startsWith('Pan Max ')||(words.includes('liso')||words.includes('lisos'))&&p.n.startsWith('Pan Liso '))
   ||!specified&&opts.find(p=>p.n===ctx.apr?.[bread])
   ||!specified&&opts.find(p=>hist[p.n]>=3&&hist[p.n]*10>=opts.reduce((s,v)=>s+Number(hist[v.n]||0),0)*7)
  const qty=Number(l.cantidad)>0?Number(l.cantidad):''
  const label=allowed&&!specified&&!words.includes('clasico')?'Kalis '+(gold?'Golden ':'')+(xl?'12':'10')+' cm':[raw,l.corte].filter(Boolean).join(' ')
  return {prod:picked?.n||label,qty,unidades:picked&&medidasDe(picked).includes(l.unidad)?l.unidad:'',review:!qty||!picked}
 }
 const learned=ctx.apr?.[raw]||Object.entries(ctx.apr||{}).find(([a])=>key(a)===key(raw))?.[1],parts=tokens(raw)
 const refuerzo=new Map()
 if(parts.length&&!learned){
  const concepto=parts.join(' ')
  for(const [alias,n] of Object.entries(ctx.aciertos||{})){
   const nombre=ctx.apr?.[alias]
   if(nombre&&tokens(alias).join(' ')===concepto)refuerzo.set(nombre,(refuerzo.get(nombre)||0)+Number(n))
  }
 }
 const normalized=key(raw)
 const choices=(state.products||[]).filter(p=>p.act!==false&&p.n).map(p=>{
  const idx=indexedProduct(p),exact=idx.normalized===normalized,has=learned===p.n
  if(!has&&!exact&&(!parts.length||!parts.every(w=>idx.words.includes(w)||(w==='12cm'&&idx.xl&&parts.includes('pan')))))return null
  return {p,score:(has?1e6:0)+(exact?1e5:0)+Math.min(8,refuerzo.get(p.n)||0)*250+(hist[p.n]||0)*100+(!x.sinCliente&&l.sugerencia?.producto===p.n?10:0)}
 }).filter(Boolean).sort((a,b)=>b.score-a.score||a.p.n.localeCompare(b.p.n,'es'))
 const winner=choices[0]
 const size=parts.some(w=>/^\d+cm$/.test(w))
 const p=winner&&((choices.length===1&&!size)||winner.score>0&&winner.score>(choices[1]?.score??-1)||key(winner.p.n)===key(raw))?winner.p:null
 const qty=Number(l.cantidad)>0?Number(l.cantidad):''
 return {prod:p?.n||raw.toLocaleLowerCase('es-AR'),qty,unidades:p&&medidasDe(p).includes(l.unidad)?l.unidad:'',review:!qty||!p||choices.length>1&&choices[0].score===choices[1].score}
}
function customer(x){
 if(!x.sinCliente)return x.nombre
 const list=state.clientes.filter(c=>key(c.n)===key(x.nombre))
 return list.length===1?list[0].n:x.nombre==='Contacto'?'':x.nombre
}
function dateOf(s,day){
 if(!day||!s)return ''
 const t=key(s),base=new Date(day+'T12:00Z')
 if(!Number.isFinite(+base))return ''
 const iso=d=>d.toISOString().slice(0,10)
 const dm=String(s).match(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/)
 const full=String(s).match(/\b(\d{4}-\d\d-\d\d)\b/)
 if(full)return full[1]
 const month=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'].findIndex(m=>t.includes(m))
 const num=t.match(/\b(\d{1,2})\b/)
 if(dm||num&&(month>=0||/\b(el|dia|lunes|martes|miercoles|jueves|viernes|sabado|domingo)\b/.test(t))){
  let y=dm?.[3]?Number(dm[3]):base.getUTCFullYear(),m=dm?Number(dm[2])-1:month>=0?month:base.getUTCMonth(),n=Number(dm?.[1]||num[1])
  if(y<100)y+=2000
  if(!dm?.[3]&&m<base.getUTCMonth())y++
  if(!dm&&month<0&&n<base.getUTCDate())m++
  const d=new Date(Date.UTC(y,m,n,12))
  return d.getUTCDate()===n&&m>=0&&m<=11+(month<0&&!dm?1:0)?iso(d):''
 }
 const dow=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'].findIndex(d=>t.includes(d))
 const offset=t.includes('pasado manana')?2:/\bhoy\b/.test(t)?0:dow>=0?(dow+7-base.getUTCDay())%7:/\bmanana\b/.test(t)&&!/(por|a|de) la manana/.test(t)?1:null
 return offset==null?'':iso(new Date(+base+offset*86400000))
}
function delivery(x){
 const t=key(x.horario),time=String(x.horario||'').match(/\b([01]?\d|2[0-3])(?::\d\d)?\b/)
 const turno=t.includes('tarde')?'tarde':t.includes('manana')?'manana':time?Number(time[1])>=13?'tarde':Number(time[1])>=7?'manana':'':''
 const retiro=!!x.retiro&&!/\b(no|nunca)\b/.test(key(x.retiro))
 const fecha=dateOf(x.entrega,x.dia)
 $('n_fecha').value=fecha
 $('n_fecha').dispatchEvent(new Event('change',{bubbles:true}))
 $('n_turno').value=retiro?'':turno
 $('n_retiro').checked=retiro
 Turnos.retiro('n')
 const dir=$('n_direccion'),alt=x.direccion&&dir.value.trim()&&key(dir.value)!==key(x.direccion)
 if(!dir.value.trim()&&x.direccion&&!retiro)dir.value=x.direccion
 const unidades=(x.lineas||[]).filter(l=>l.unidad&&!match(x,l).unidades).map(l=>[l.cantidad,l.unidad,l.literal||l.producto].filter(Boolean).join(' '))
 const notes=[...unidades,alt&&'Dirección solicitada: '+x.direccion,!fecha&&x.entrega,x.horario&&(!turno||time)&&x.horario,x.observacion,...(x.lineas||[]).map(l=>l.corte&&l.producto+' · '+l.corte)].filter(Boolean)
 $('n_notas').value=[...new Set(notes)].join(' · ')
 if(notes.length||alt||x.direccion||dir.value)setExtrasOpen('n',true)
}
let trash=false
const bin=document.createElement('button')
bin.type='button';bin.className='ptr-bin';bin.title='Papelera de pretomas';bin.setAttribute('aria-label',bin.title)
bin.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/></svg><span></span>'
const binTools=document.createElement('div'),emptyBin=document.createElement('button')
let emptying=false
binTools.className='ptr-bin-tools'
emptyBin.type='button';emptyBin.className='ptr-empty';emptyBin.hidden=true
emptyBin.textContent='Vaciar papelera'
binTools.append(bin,emptyBin);ring.append(binTools)
function binState(){
 const allowed=window.PuestosMarcial?.valor('pedido.pretoma_vaciar')??window.PuestosMarcial?.permite('pedido.papelera')!==false
 binTools.hidden=!cards.length
 emptyBin.hidden=!trash||!allowed
 emptyBin.disabled=emptying||moving.size>0||!cards.some(x=>x.papelera&&!x.ocupado&&x.id!==chosen?.id)
 emptyBin.textContent=emptying?'Vaciando…':'Vaciar papelera'
 bin.setAttribute('aria-label',trash?'Volver a pendientes':'Papelera de pretomas')
}
emptyBin.onclick=async()=>{
 if(emptying||!trash||!visible()||writing||busy||moving.size||emptyBin.hidden)return
 const ids=cards.filter(x=>x.papelera&&!x.ocupado&&x.id!==chosen?.id).map(x=>x.id)
 if(!ids.length||!confirm('¿Eliminar definitivamente '+(ids.length===1?'1 pretoma':ids.length+' pretomas')+' de la papelera? Los pedidos guardados se conservan.'))return
 const user=state.who
 emptying=true;moveVersion++;binState()
 try{
  const result=await api('pt_vaciar_papelera',{p_ids:ids})
  if(user!==state.who||!visible())return
  const removed=new Set(result)
  cards=cards.filter(x=>!removed.has(x.id))
  mark='';draw()
  toast(removed.size===ids.length?'Papelera vaciada.':'Se retiraron '+removed.size+' de '+ids.length+' pretomas. Revisá las restantes.')
 }catch{if(user===state.who)toast('No se pudo vaciar la papelera. Revisá la conexión y los permisos.')}
 finally{emptying=false;moveVersion++;binState();refresh()}
}
bin.onclick=()=>{if(!emptying&&!busy&&!writing){trash=!trash;draw()}}
const wipe=document.createElement('button')
wipe.type='button';wipe.className='ptr-clear';wipe.textContent='LIMPIAR'
wipe.title='Vaciar el formulario sin eliminar la pretoma'
form.querySelector('.field').append(wipe)
let dialog
const panel=$('adminPanel'),clientes=$('adm-clientes')
const agendaVisible=()=>state.pin==='ok'&&panel.classList.contains('open')&&!clientes.hidden&&window.PuestosMarcial?.permite('whatsapp.vincular')!==false
async function mountAgenda(){
 const bar=clientes.querySelector('.adm-barra')
 if(!agendaVisible()){dialog?.close();return}
 if(!bar||bar.querySelector('.ptr-link-admin'))return
 const link=document.createElement('button'),user=state.who
 link.type='button';link.className='adm-btn ptr-link-admin';link.textContent='Vincular WhatsApp';link.hidden=true
 bar.append(link)
 try{
  const rows=await api('pt_agenda',{p_buscar:''})
  if(user!==state.who||!Array.isArray(rows)){link.remove();return}
  link.hidden=false
  link.onclick=()=>{if(user===state.who&&agendaVisible()&&!dialog)openAgenda()}
 }catch{link.remove()}
}
if(panel&&clientes){
 const observer=new MutationObserver(mountAgenda)
 observer.observe(panel,{attributes:true,attributeFilter:['class']})
 observer.observe(clientes,{childList:true,attributes:true,attributeFilter:['hidden']})
 mountAgenda()
}
function openAgenda(){
 if(chosen){toast('Guardá o limpiá la carga antes de vincular.');return}
 const d=dialog=document.createElement('dialog'),who=state.who
 d.className='ptr-agenda';d.setAttribute('aria-label','Vincular WhatsApp')
 d.innerHTML='<header><strong>Vincular WhatsApp</strong><button type="button">Cerrar</button></header><label>Chat de WhatsApp<input type="search" placeholder="Nombre o teléfono" autocomplete="off"></label><section></section><label>Ficha de cliente<input list="ptr-clis" placeholder="Elegí un cliente de Marcial" autocomplete="off"></label><datalist id="ptr-clis"></datalist><p role="status">Buscá un contacto y verificá su número.</p><button type="button" disabled>Vincular</button>'
 document.body.append(d)
 const [chat,cli]=d.querySelectorAll('input'),[close,save]=d.querySelectorAll('button'),result=d.querySelector('section'),msg=d.querySelector('p')
 let selected,timer,seq=0,saving=false
 const current=()=>d.open&&agendaVisible()&&who===state.who
 d.querySelector('datalist').innerHTML=state.clientes.map(c=>'<option value="'+esc(c.n)+'"></option>').join('')
 close.onclick=()=>d.close()
 d.onclose=()=>{clearTimeout(timer);d.remove();if(dialog===d)dialog=null}
 function valid(){
  save.disabled=saving||!selected||state.clientes.filter(c=>c.n===cli.value.trim()).length!==1
  if(selected)msg.textContent=save.disabled?'Elegí una ficha de la lista.':selected.nombre+' · '+selected.numero+' → '+cli.value.trim()
 }
 cli.oninput=valid
 chat.oninput=()=>{
  const query=chat.value.trim(),id=++seq
  selected=null;valid();result.replaceChildren();clearTimeout(timer)
  msg.textContent=query.length<3?'Escribí al menos tres caracteres.':'Buscando…'
  if(query.length<3)return
  timer=setTimeout(async()=>{
   try{
    const rows=await api('pt_agenda',{p_buscar:query})
    if(!current()||id!==seq)return
    msg.textContent=rows.length?'Seleccioná el número correcto.':'Sin coincidencias.'
    for(const row of rows){
     const btn=document.createElement('button');btn.type='button'
     btn.textContent=(row.nombre||'Contacto')+' · '+row.numero+(row.ficha?' · Vinculado a '+row.ficha:'')
     btn.disabled=!!row.ficha
     btn.onclick=()=>{if(saving)return;selected=row;for(const el of result.children)el.setAttribute('aria-pressed',String(el===btn));valid();cli.focus()}
     result.append(btn)
    }
   }catch{if(current())msg.textContent='No se pudo consultar la agenda.'}
  },260)
 }
 save.onclick=async()=>{
  valid();if(!current()||save.disabled)return
  const name=cli.value.trim()
  if(!confirm('¿Vincular '+selected.nombre+' ('+selected.numero+') a '+name+' para los próximos pedidos?'))return
  saving=true;save.disabled=cli.disabled=chat.disabled=true
  try{
   await api('pt_vincular',{p_contacto:selected.id,p_cliente:name})
   d.close();mark='';await refresh();toast('WhatsApp vinculado.')
  }catch(e){
   msg.textContent=e.message==='ocupado'?'Hay una carga en curso. Esperá a que termine.':'Revisá permisos, vínculo y que la ficha tenga pedidos.'
   saving=false;cli.disabled=chat.disabled=save.disabled=false
  }
 }
 d.isCurrent=current;d.showModal()
}
let waveLayer=null
wipe.onclick=()=>{
 if(writing||$('cargarSubmitBtn')?.disabled)return
 settle();epoch++
 waveLayer?.remove()
 resetCargarForm()
 form.querySelectorAll('.ac-list.open').forEach(el=>el.classList.remove('open'))
 $('n_cliente').focus({preventScroll:true})
}
let preview=null
function inspectOrder(x,btn){
 if(preview||busy||writing||!visible()||(x.ocupado&&puede('cargar',x)))return
 const who=state.who,from=btn.getBoundingClientRect(),d=document.createElement('dialog')
 const date=dateOf(x.entrega,x.dia)
 const info=[x.retiro?'Retiro':'',date?date.split('-').reverse().join('/'):x.entrega,x.horario,x.direccion,x.observacion].filter(Boolean)
 const lines=validLines(x).map(l=>{
  const r=match(x,l),unit=r.box?(r.qty===1?'caja':'cajas'):String(l.unidad||'').trim()
  let name=String(r.prod||l.literal||'Producto sin identificar').trim()
  if(unit&&name.toLowerCase().startsWith(unit.toLowerCase()+' '))name=name.slice(unit.length).trim().replace(/^de /i,'')
  return '<li><strong>'+esc([r.qty||'?',unit].filter(Boolean).join(' '))+'</strong><div>'+esc(name.charAt(0).toUpperCase()+name.slice(1))+(r.suggested?'<small style="display:block;color:#526980;font-size:12px">Sugerido · '+(r.qty?'verificar marca':'falta cantidad')+'</small>':'')+'</div></li>'
 }).join('')
 d.className='ptr-view';d.setAttribute('aria-labelledby','ptr-name')
 const names=[x.agenda&&x.agenda!==x.nombre?'Agenda · '+x.agenda:'',x.perfil&&x.perfil!==x.nombre&&x.perfil!==x.agenda?'Perfil · '+x.perfil:''].filter(Boolean)
 const status=soloVer(x)?'<small>Solo lectura</small>':x.sinCliente&&(puede('cargar',x)||puede('vincular',x))?'<button type="button" class="pv-assign" disabled>Asignar cliente</button>':'<small>'+esc(btn.querySelector('em')?.textContent)+'</small>'
 d.innerHTML='<article><header><div class="pv-meta">'+status+'<time>'+esc(x.hora)+'</time></div><h2 id="ptr-name">'+esc(x.nombre)+'</h2>'+names.map(n=>'<div style="font-size:12px;color:#526980;margin-top:4px">'+esc(n)+'</div>').join('')+'<button class="pv-close" type="button" aria-label="Cerrar" autofocus>×</button></header><section><div class="pv-link" hidden></div><ul>'+lines+'</ul>'+(info.length?'<p>'+info.map(esc).join(' · ')+'</p>':'')+'</section><footer><button type="button" class="pv-trash" title="Mover a la papelera" aria-label="Mover pretoma a la papelera"><svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/></svg></button><button type="button">APLICAR</button></footer></article>'
 const close=d.querySelector('.pv-close'),[remove,apply]=d.querySelectorAll('footer button'),sheet=d.firstElementChild
 if(!puede('cargar',x))apply.remove()
 if(!puede('borrar',x)||x.ocupado)remove.remove()
 else if(!puede('cargar',x))remove.append('BORRAR')
 if(!d.querySelector('footer button'))d.querySelector('footer').remove()
 let ending=false,linking=false
 function finish(){
  if(preview!==finish)return
  preview=null;btn.style.visibility='';d.close();d.remove();if(redrawAfterPreview){redrawAfterPreview=false;draw()}run()
 }
 preview=finish;document.body.append(d);d.showModal()
 const end=sheet.getBoundingClientRect()
 const transform='translate('+(from.left+from.width/2-end.left-end.width/2)+'px,'+(from.top+from.height/2-end.top-end.height/2)+'px) scale('+(from.width/end.width)+','+(from.height/end.height)+')'
 const pose=slow?{opacity:0}:{transform,opacity:.75}
 btn.style.visibility='hidden'
 sheet.animate([pose,{transform:'none',opacity:1}],{duration:slow?100:490,easing:'cubic-bezier(.19,.86,.22,1)'})
 async function leave(mode){
  if(ending||linking)return
  ending=true;d.classList.add('leaving')
  const target=mode?{opacity:0,transform:slow?'none':'scale(.94)'}:pose
  await sheet.animate([{transform:'none',opacity:1},target],{duration:slow?80:mode?180:320,easing:'cubic-bezier(.4,0,.22,1)',fill:'forwards'}).finished.catch(()=>{})
  if(preview!==finish)return
  finish()
  if(!mode||!visible()||who!==state.who)return
  if(!cards.includes(x)||x.vence<=Date.now()){toast('La pretoma cambió. Volvé a abrirla.');return}
  if(mode==='apply')applyOrder(x)
  else discard(x,false)
 }
 d.oncancel=e=>{e.preventDefault();leave()}
 d.onclick=e=>{if(e.target===d)leave()}
 close.onclick=()=>leave()
 // Quien no ve la papelera no puede deshacerlo: se confirma antes.
 remove.onclick=()=>{if(puede('restaurar',x)||confirm('¿Borrar este pedido de la pretoma? Un administrador puede recuperarlo de la papelera.'))leave('bin')}
 apply.onclick=()=>leave('apply')
 d.onclose=finish
 const assign=d.querySelector('.pv-assign'),box=d.querySelector('.pv-link')
 const current=()=>preview===finish&&!ending&&visible()&&state.who===who
 if(assign&&!chosen&&(window.PuestosMarcial?.valor('pedido.pretoma_vincular')??window.PuestosMarcial?.permite('whatsapp.vincular')!==false)){
  api('pt_chat_para_vincular',{p_id:x.id}).then(chat=>{
   if(!current()||!chat)return
   assign.disabled=false
   assign.setAttribute('aria-expanded','false')
   assign.onclick=()=>{
    if(!current()||linking)return
    box.hidden=!box.hidden
    assign.setAttribute('aria-expanded',String(!box.hidden))
    if(box.hidden)return
    box.parentElement.scrollTop=0
    box.innerHTML='<label>WhatsApp · '+esc(chat.numero)+'<input type="search" placeholder="Buscar ficha de cliente" autocomplete="off" list="pv-clients"></label><datalist id="pv-clients"></datalist><button type="button" disabled>Vincular número</button><small role="status"></small>'
    const field=box.querySelector('input'),save=box.querySelector('button'),msg=box.querySelector('small')
    const clients=state.clientes||[]
    box.querySelector('datalist').innerHTML=clients.map(c=>'<option value="'+esc(c.n)+'"></option>').join('')
    const valid=()=>clients.filter(c=>c.n===field.value.trim()).length===1
    field.oninput=()=>{save.disabled=!valid();msg.textContent=''}
    field.focus()
    save.onclick=async()=>{
     if(!current()||linking||!valid())return
     const name=field.value.trim()
     if(!confirm('¿Vincular el WhatsApp '+chat.numero+' de '+x.nombre+' a la ficha '+name+' para esta y las próximas pretomas?'))return
     linking=save.disabled=field.disabled=apply.disabled=remove.disabled=true
     try{
      await api('pt_vincular',{p_contacto:chat.id,p_cliente:name})
      if(!current())return
      finish();mark='';await refresh()
      toast('WhatsApp vinculado a '+name)
      const updated=cards.find(c=>c.id===x.id&&!c.sinCliente&&!c.papelera)
      if(updated&&visible()&&who===state.who&&!preview&&!trash){
       const target=[...rail.querySelectorAll('.ptr-card')][cards.filter(c=>!c.papelera).indexOf(updated)]
       if(target)inspectOrder(updated,target)
      }
     }catch{msg.textContent='No se pudo vincular. Revisá la ficha, los permisos o si hay una carga en curso.'}
     finally{linking=save.disabled=field.disabled=apply.disabled=remove.disabled=false}
    }
   }
  }).catch(()=>{})
 }
}
function bindCard(btn,x){
 btn.title=trash?'Restaurar pedido':'Ver pedido'
 btn.draggable=false
 if(!trash)btn.setAttribute('aria-haspopup','dialog')
 if(soloVer(x)){
  btn.onclick=()=>inspectOrder(x,btn)
  return
 }
 if(puede('ignorar',x))btn.oncontextmenu=e=>{e.preventDefault();if(e.shiftKey&&!busy&&!writing&&!trash&&visible()&&confirm('¿Ignorar este contacto y retirar sus pendientes?'))action(x,'ignorar').then(refresh).catch(()=>toast('No se pudo ignorar.'))}
 btn.onclick=()=>{if(!busy&&!writing&&visible()){if(trash)discard(x,true);else inspectOrder(x,btn)}}
}
async function discard(x,restore){
 if(emptying||!visible()||busy||writing||moving.has(x.id)||!cards.includes(x))return
 const active=chosen?.id===x.id
 if(active&&!confirm('¿Enviar a la papelera y quitar del formulario? Se perderán los cambios sin guardar.'))return
 if(active)settle()
 const before=active?firmaPedido():null,who=state.who,oldTrash=trash
 const op={papelera:x.papelera,conciliado:x.conciliado}
 moving.set(x.id,op);moveVersion++
 x.papelera=!restore
 if(restore){x.conciliado=false;trash=false}
 draw()
 let failed=false
 try{
  await action(x,restore?'restaurar':'descartar')
 }catch{
  failed=true
 }
 if(moving.get(x.id)!==op)return
 moving.delete(x.id);binState();moveVersion++;mark=''
 if(who!==state.who)return
 if(failed){
  Object.assign(x,op)
  if(restore&&!preview)trash=oldTrash
  toast('No se pudo mover la pretoma. Revisá la conexión o los permisos.')
 }else if(active&&chosen?.id===x.id){
  chosen=null
  if(firmaPedido()===before)resetCargarForm()
  else toast('Se conservan tus cambios como pedido manual.')
 }
 if(failed||!!x.papelera===trash){
  if(preview)redrawAfterPreview=true
  else draw()
 }
 run()
}
async function absorb(){
 if(!form.animate)return
 const layer=document.createElement('div')
 layer.className='ptr-water';form.append(layer);waveLayer=layer
 try{
  const wave=layer.animate(slow?[{opacity:.18},{opacity:.8}]:[{transform:'scaleY(0)'},{transform:'scaleY(1)'}],{duration:slow?80:850,easing:'cubic-bezier(.22,.52,.46,1)',fill:'forwards'})
  await wave.finished
  if(!layer.isConnected)return
  const pulse=layer.animate([
   {opacity:1,boxShadow:'inset 0 3px #17ab96'},
   {opacity:1,boxShadow:'0 0 0 8px #0cbc9b42,0 0 42px #00a7896b,inset 0 0 22px #32ddbf75',offset:.38},
   {opacity:0,boxShadow:'0 0 0 15px #0cbc9b00'}
  ],{duration:slow?420:730,easing:'ease-out',fill:'forwards'})
  if(!slow)form.animate([{scale:'1'},{scale:'1.018',offset:.36},{scale:'.995',offset:.75},{scale:'1'}],{duration:710,easing:'ease-in-out'})
  await pulse.finished
 }finally{layer.remove();waveLayer=null}
}
function firmaPedido(){
 const campos=['n_cliente','n_fecha','n_turno','n_direccion','n_notas'].map(id=>$(id).value.trim())
 const filas=[...$('cargarItemRows').querySelectorAll('.item-row')].map(row=>[
  row.querySelector('.ac-input').value.trim(),Number(row.querySelector('.qty-input').value),
  row.dataset.unidades||'',!!row.querySelector('.fetear-input')?.checked,!!row.querySelector('.sincuero-input')?.checked
 ])
 return JSON.stringify([campos,$('n_retiro').checked,filas])
}
function typeFields(){
 const jobs=[],animations=[]
 function add(el,box=el,typing=true){
  if(!el||!box||!(el.type==='checkbox'?el.checked:el.value)||!box.offsetWidth)return
  const value=el.value
  jobs.push({el,box,typing:typing&&!slow,value,duration:slow?150:typing?Math.min(850,280+value.length*22):430})
 }
 add($('n_cliente'))
 for(const row of $('cargarItemRows').querySelectorAll('.item-row')){
  add(row.querySelector('.qty-input'))
  add(row.querySelector('.ac-input'))
 }
 add($('n_fecha'),form.querySelector('.fecha-wrap'),false)
 add($('n_fecha'),form.querySelector('.fecha-rapida'),false)
 add($('n_turno'),form.querySelector('.turno-campo'),false)
 add($('n_retiro'),form.querySelector('.retiro-mini'),false)
 add($('n_direccion'));add($('n_notas'))
 let raf=0,elapsed=0
 const events=['pointerdown','keydown','focusin','submit','beforeinput','visibilitychange']
 settle=()=>{
  cancelAnimationFrame(raf)
  for(const a of animations)a.cancel()
  for(const j of jobs)if(j.typing)j.el.value=j.value
  for(const e of events)document.removeEventListener(e,settle,true)
  settle=()=>{}
 }
 for(const e of events)document.addEventListener(e,settle,true)
 const factor=Math.min(1,7800/Math.max(1,jobs.reduce((n,j)=>n+j.duration,0)))
 for(const j of jobs){
  j.duration*=factor
  j.start=j.box.classList.contains('fecha-rapida')?Math.max(0,elapsed-j.duration):elapsed
  elapsed=j.start+j.duration
  if(j.box.animate)animations.push(j.box.animate([
   {opacity:slow ? .65 : .16,boxShadow:'0 0 0 0 transparent'},
   {opacity:1,boxShadow:'0 0 0 3px #1db39a40',offset:.32},
   {opacity:1,boxShadow:'0 0 0 0 transparent'}
  ],{duration:j.duration,delay:j.start,fill:'backwards',easing:'ease-out'}))
 }
 const start=performance.now()
 function paint(t){
  const ms=t-start
  if(ms>=elapsed){settle();return}
  for(const j of jobs){
   if(!j.typing||j.done)continue
   const n=Math.max(0,Math.min(1,(ms-j.start)/j.duration))
   j.el.value=j.el.type==='number'?(n>.15?j.value:''):j.value.slice(0,Math.ceil(j.value.length*n))
   j.done=n===1
  }
  raf=requestAnimationFrame(paint)
 }
 paint(start)
}
async function applyOrder(x){
 if(busy||writing||x.ocupado||!visible())return
 settle()
 if(!clean()){toast(chosen?'Guardá el pedido o tocá Limpiar para abrir otra pretoma.':'Terminá la carga actual antes de abrir otra.');return}
 const who=state.who,rev=epoch,lines=validLines(x),lista=$('cargarItemRows')
 if(lines.length>20){toast('El pedido supera los 20 productos.');return}
 const rows=lines.map(l=>match(x,l))
 const nombre=customer(x)
 let token,checked=false
 busy=true
 try{
  await absorb()
  if(!visible()||who!==state.who||rev!==epoch||!clean())return
  const fresh=(await api('pt_bandeja')).find(item=>item.id===x.id)
  if(!fresh||fresh.papelera||fresh.ocupado||['nombre','lineas','entrega','horario','direccion','observacion','retiro','sinCliente','contexto','alias_chat'].some(k=>JSON.stringify(fresh[k])!==JSON.stringify(x[k]))){
   toast('La pretoma cambió. Volvé a abrirla.');mark='';return
  }
  if(!visible()||who!==state.who||rev!==epoch||!clean())return
  token=(await action(x,'iniciar')).token
  if(!token)throw Error('reserva')
  const ok=()=>visible()&&who===state.who&&rev===epoch&&clean()
  if(!ok())return
  const old=[...lista.childNodes]
  try{
   if(rows.length)lista.replaceChildren()
   for(const [i,row] of rows.entries()){
    addItemRowWith('cargar',row)
    const el=lista.lastElementChild
    el.dataset.ptrIndex=x.lineas.indexOf(lines[i]);el.dataset.ptrProposed=row.prod
    if(!row.qty)el.querySelector('.qty-input').placeholder='¿Cant.?'
    if(row.review){el.querySelector('.ac-input').title='Revisá lo pedido: '+[lines[i].cantidad,lines[i].unidad,lines[i].literal||lines[i].producto].filter(Boolean).join(' ')}
   }
   if(rows.length&&lista.children.length!==rows.length)throw Error()
   if(nombre)selectCliente({preventDefault(){},target:$('n_cliente')},nombre)
   delivery(x)
  }catch(err){lista.replaceChildren(...old);throw err}
  chosen={...x,nombre,token,checked,original:firmaPedido(),renew:Date.now()+300000};token=null
  draw()
  resize();typeFields()
  if(!nombre)$('n_cliente').placeholder='Elegí el cliente · '+x.nombre
  if(rows.some(r=>!r.qty))toast('Completá las cantidades que quedaron en blanco.')
 }catch{toast('No se pudo cargar el pedido. Revisá si sigue disponible.')}
 finally{
  if(token)void action(x,'liberar',{p_token:token}).catch(()=>{})
  busy=false;run()
 }
}
function soltar(){
 settle();$('n_cliente').placeholder=original
 const x=chosen;chosen=null;mark=''
 if(x?.token)void action(x,'liberar',{p_token:x.token}).catch(()=>{})
 draw()
}
document.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&chosen&&!writing&&visible()&&!document.querySelector('dialog[open],.ac-list.open')&&confirm('¿Devolver el pedido a pendientes y quitar los cambios sin guardar?'))resetCargarForm()
})
function clear(){
 revisionConsulta++;consulta.hidden=true;consulta.open=false;resumen.replaceChildren()
 moving.clear();moveVersion++
 preview?.()
 if(state.pin!=='ok'||!agendaVisible())dialog?.close();trash=false;settle();$('n_cliente').placeholder=original;epoch++;owner=null;cards=[];mark='';chosen=null;draw()
}
async function refresh(){
 actualizarConsulta()
 if(preview&&!visible())preview()
 if(dialog&&!dialog.isCurrent())dialog.close()
 if(state.pin!=='ok'||owner&&owner!==state.who){clear();return}
 if(!visible()){if(state.pin!=='ok'||window.PuestosMarcial?.permite('pedido.crear')===false)clear();return}
 if(loading||writing||busy||emptying)return
 if(!preview&&!moving.size&&cards.some(x=>x.vence<=Date.now()&&x.id!==chosen?.id)){cards=cards.filter(x=>x.vence>Date.now()||x.id===chosen?.id);mark='';draw()}
 const now=epoch,user=state.who,version=moveVersion
 loading=true
 try{
  if(chosen?.token&&chosen.renew<=Date.now()&&chosen.vence>Date.now()){
   chosen.renew=Date.now()+300000
   await action(chosen,'renovar',{p_token:chosen.token}).catch(()=>{})
  }
  const data=await api('pt_bandeja')
  if(version!==moveVersion)return
  if(now!==epoch||user!==state.who||busy||!visible())return
  owner=user
  const k=JSON.stringify(data)
  if(k!==mark&&!preview){
   const next=Array.isArray(data)?data.filter(x=>x.lineas?.some(l=>l.producto)):[]
   for(const old of cards){
    if(!moving.has(old.id))continue
    const i=next.findIndex(c=>c.id===old.id)
    if(i<0)next.push(old)
    else next[i]=old
   }
   cards=next
   if(chosen&&!cards.some(x=>x.id===chosen.id))cards.unshift(chosen)
   mark=k;draw()
  }
  else run()
 }catch{if(now===epoch&&!busy)run()}
 finally{loading=false}
}
window.PretomaViva={
 reset(){if(chosen&&!writing)soltar()},
 salir:clear,
 refresh,
 async reservar(nombre){
  settle();if(writing||busy)return false
  if(!chosen)return null
  if(moving.has(chosen.id)){toast("Se está moviendo esta pretoma a la papelera.");return false}
  if(!visible()||owner!==state.who||(!chosen.sinCliente&&nombre!==chosen.nombre)||!nombre){toast('Revisá el cliente de la pretoma.');return false}
  writing=true
  const x=chosen,final=firmaPedido()
  try{
   if([...$('cargarItemRows').querySelectorAll('.item-row')].some(row=>{
    const n=row.querySelector('.ac-input').value.trim(),q=row.querySelector('.qty-input')
    return n&&(!(Number(q.value)>0)||prodInfo(n)?.act===false)
   })){toast('Revisá los productos y cantidades.');return false}
   if(!x.asignada||x.nombre!==nombre){
    x.checked=false
    try{x.token=(await action(x,'tomar',{p_token:x.token,p_nombre:nombre})).token}
    catch(err){
     if(err.message!=='coincidencia')throw err
     if(!confirm('Ya hay un pedido reciente de este cliente. ¿Guardar otro pedido distinto?'))return false
     x.token=(await action(x,'tomar',{p_token:x.token,p_nombre:nombre,p_revisado:true})).token;x.checked=true
    }
    x.nombre=nombre;x.asignada=true
   }
   if(!x.token||chosen!==x||!visible()||owner!==state.who||$('n_cliente').value.trim()!==nombre)return false
   if(final!==firmaPedido()){toast('La carga cambió. Revisala y volvé a guardar.');return false}
   const filas=[...$('cargarItemRows').querySelectorAll('.item-row')].filter(row=>row.querySelector('.ac-input').value.trim()).map(row=>({indice:row.dataset.ptrIndex,propuesto:row.dataset.ptrProposed,sin_cambios:x.original===final}))
   const r=await api('pt_guardar',{p_id:x.id,p_token:x.token,p_nombre:nombre,p_revisado:x.checked,p_filas:filas})
   if(!r.id||chosen!==x||!visible()||owner!==state.who||$('n_cliente').value.trim()!==nombre)return false
   $('n_cliente').placeholder=original;chosen=null;cards=cards.filter(t=>t.id!==x.id);draw();return r.id
  }catch{toast('No se guardó. Revisá la conexión y si ya existe un pedido.');return false}
  finally{writing=false}
 }
}
document.addEventListener('visibilitychange',refresh)
window.addEventListener('online',refresh)
// Con la pantalla en uso se consulta cada 10 segundos. Si nadie la toca por 2 minutos, cada 30.
let actividad=Date.now(),pedida=Date.now()
const quieta=()=>Date.now()-actividad>=120000
function tic(){if(quieta()&&Date.now()-pedida<29000)return;pedida=Date.now();refresh()}
function tocada(){const volvio=quieta();actividad=Date.now();if(volvio)tic()}
for(const evento of ['pointerdown','pointermove','keydown','wheel','touchstart'])window.addEventListener(evento,tocada,{capture:true,passive:true})
setInterval(tic,10000)
refresh()
})()
