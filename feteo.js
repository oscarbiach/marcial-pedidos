/* Feteo, con sus propios pedidos: de la carga general solo muestra la panceta feteada, sin sumarla. De la base se trae una sola vez
   la jornada y después solo lo que cambió. */
(()=>{
 'use strict';
 const O=Operacion,{esc,clave,numero,escribir,cant}=O;
 const FALTANTES={guantes:'Guantes',alcohol:'Alcohol',bolsas:'Bolsas',etiquetas:'Etiquetas',film:'Film'};
 const DIAS={hoy:'Hoy',manana:'Mañana',despues:'Más adelante'};
 const kg=n=>cant(Math.round(n*1000)/1000)+' kg',pct=n=>n.toLocaleString('es-AR',{maximumFractionDigits:1})+' %';
 const merma=(a,d)=>(a-d<1?cant(Math.round((a-d)*1000))+' g':kg(a-d))+' · '+pct((a-d)/a*100);
 const quieto=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const mover='cubic-bezier(.23,1,.32,1)';
 const S=()=>O.estado('feteo'),raiz=()=>document.getElementById('tab-feteo');
 const diaVisto=s=>s.dia||hoyArg(),esHoy=s=>diaVisto(s)===hoyArg();
 const correr=(d,n)=>{const f=new Date(d+'T12:00:00Z');f.setUTCDate(f.getUTCDate()+n);return f.toISOString().slice(0,10)};
 // Celular: ventana que sube. Tablet: lista y pesaje lado a lado. PC: planilla con resumen.
 function modo(){
  const tactil=matchMedia('(pointer:coarse)').matches||/Mac/.test(navigator.platform)&&navigator.maxTouchPoints>1;
  if(innerWidth<700||tactil&&Math.min(innerWidth,innerHeight)<600)return 'celu';
  return tactil?'tablet':'pc';
 }

 // ── Cuentas ──
 const lista=s=>Object.values(s.feteos||{});
 function pedidos(s){
  if(!esHoy(s))return [];
  const hoy=hoyArg(),man=correr(hoy,1),porItem={};
  for(const f of lista(s))if(f.item_id)(porItem[f.item_id]||=[]).push(f);
  return Object.values(s.pedidos||{}).map(p=>{
   const items=p.items.map(i=>{
    const fs=porItem[i.id]||[],hechos=fs.filter(f=>f.despues!=null),curso=fs.find(f=>f.despues==null),kgHechos=hechos.reduce((n,f)=>n+ +f.despues,0);
    const estado=curso?'curso':hechos.some(f=>f.completo)?'listo':hechos.length?'parcial':'pendiente';
    return {id:i.id,prod:i.producto,kg:+i.kg,sinCuero:i.sinCuero,fs,hechos,curso,estado,kgHechos,falta:estado==='listo'?0:Math.max(0,i.kg-kgHechos)};
   });
   const f=p.fecha;
   return {id:p.id,cliente:p.cliente,fecha:f,notas:p.nota,items,dia:f<=hoy?'hoy':f===man?'manana':'despues',atrasado:f<hoy,listo:items.every(i=>i.estado==='listo')};
  }).sort((a,b)=>a.fecha.localeCompare(b.fecha)||a.cliente.localeCompare(b.cliente));
 }
 const suma=(l,f)=>l.reduce((n,x)=>n+f(x),0);
 // Minutos con al menos un feteo abierto: dos a la vez no cuentan doble.
 function tiempos(hechos){
  const t=hechos.filter(f=>f.desde&&f.hasta&&minutos(f)>0).map(f=>[Date.parse(f.desde),Date.parse(f.hasta),+f.despues]).sort((a,b)=>a[0]-b[0]);
  if(!t.length)return null;
  let total=0,fin=0;for(const [a,b] of t){total+=Math.max(0,b-Math.max(a,fin));fin=Math.max(fin,b);}
  return {min:total/6e4,porKg:total/6e4/suma(t,x=>x[2]),de:t[0][0],a:fin,sinMedir:hechos.length-t.length};
 }
 // Si se cargaron los dos pesos juntos o quedó abierto de un día para el otro, no hay tiempo confiable.
 function minutos(f){const m=(Date.parse(f.hasta)-Date.parse(f.desde))/6e4;return m>=.25&&m<600?m:0}
 const dura=m=>m<1?'1 min':m<60?Math.round(m)+' min':Math.floor(m/60)+' h '+(Math.round(m%60)?Math.round(m%60)+' min':'');
 const reloj=t=>new Date(t).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit',hour12:false});
 function cuentas(s){
  const ps=pedidos(s),del=k=>ps.filter(p=>p.dia===k);
  const falta=Object.fromEntries(Object.keys(DIAS).map(k=>[k,suma(del(k),p=>suma(p.items,i=>i.falta))]));
  const filtro=s.filtro||Object.keys(DIAS).find(k=>del(k).length)||'hoy';
  const vista=del(filtro),hechos=lista(s).filter(f=>f.dia===diaVisto(s)&&f.despues!=null);
  const antes=suma(hechos,f=>+f.antes),despues=suma(hechos,f=>+f.despues),pedido=suma(vista,p=>suma(p.items,i=>i.kg));
  const conocidos=new Set(ps.flatMap(p=>p.items.flatMap(i=>i.fs.map(f=>f.id))));
  return {ps,del,falta,filtro,vista,hechos,antes,despues,pedido,sueltos:lista(s).filter(f=>!conocidos.has(f.id)&&(f.dia===diaVisto(s)||f.despues==null)),
   listos:vista.filter(p=>p.listo).length,avance:pedido?1-falta[filtro]/pedido:0,tiempo:s.tiempos?tiempos(hechos):null,
   hechosPedidos:new Set(hechos.filter(f=>f.pedido_id&&f.completo).map(f=>f.pedido_id)).size};
 }

 // ── Pantalla ──
 let armado='',primera=true;
 function dibujar(r,s,m){
  for(const p of [...paneles.values()])p.conciliar(s.feteos?.[p.b.id]);
  const md=modo(),c=cuentas(s);
  if(armado!==md||!r.querySelector('.ft')){armar(r,md);armado=md;primera=true;}
  const q=k=>r.querySelector('[data-z='+k+']'),hoy=esHoy(s);hoja?.totales?.(s,c);
  poner(q('aviso'),O.avisoPendiente('feteo')+(m.error?'<div class="op-aviso" role="alert"><span>'+esc(m.error)+'</span>'+O.boton('actualizar','Reintentar')+'</div>':''));
  q('nuevo').hidden=!hoy;conciliarPedido(s);
  q('dia').textContent=hoy?'Hoy':fmtDate(diaVisto(s));q('sigue').disabled=hoy;
  const f=s.faltantes||[];q('puntos').dataset.n=f.length||'';
  poner(q('falta'),f.length?'<p class="ft-falta">'+mIco('triangle-alert','ico-sm')+'<span>Falta: <b>'+f.map(k=>FALTANTES[k].toLowerCase()).join(', ')+'</b></span></p>':'');
  total(q('total'),s,c,hoy);
  poner(q('dias'),hoy?Object.entries(DIAS).filter(([k])=>k==='hoy'||c.del(k).length).map(([k,t])=>'<button type="button" class="ft-chip" data-op="filtro" data-k="'+k+'" aria-pressed="'+(k===c.filtro)+'">'+t+'<b>'+(c.falta[k]?kg(c.falta[k]):c.del(k).length?'✓':'0')+'</b></button>').join(''):'');
  if(!s.listo&&!s.feteos){poner(q('lista'),'<div class="ft-espera"></div>'.repeat(3));return;}
  const activos=c.vista.filter(p=>!p.listo),listos=c.vista.filter(p=>p.listo),abiertos=c.sueltos.filter(f=>f.despues==null),otros=c.sueltos.filter(f=>f.despues!=null);
  const vacio=!hoy?'':c.vista.length?'<div class="ft-fin">'+mIco('circle-check')+'<b>Todo feteado</b><span>'+(c.filtro==='hoy'?'No queda nada para hoy.':'No queda nada para esta fecha.')+'</span></div>':'<div class="ft-fin ft-nada">'+mIco('scissors')+'<b>Nada para fetear</b><span>Cargá un pedido con «Nuevo pedido».</span></div>';
  const cerrados=listos.length+otros.length,verlos=!hoy||s.verListos||md==='pc';
  const html=md==='pc'?planilla(s,activos,abiertos,listos,otros,vacio):
   (activos.map(tarjeta).join('')+abiertos.map(suelto).join('')||vacio)+
   (cerrados?(hoy?'<button type="button" class="ft-pliegue" data-op="verListos" aria-expanded="'+!!s.verListos+'" data-k="pliegue">'+mIco('circle-check','ico-sm')+'Completados<b>'+cerrados+'</b>'+mIco('chevron-down','ico-sm')+'</button>':'')+(verlos?listos.map(tarjeta).join('')+otros.map(suelto).join(''):''):hoy?'':O.vacio('No hubo feteo ese día.'));
  acomodar(q('lista'),html);
  poner(q('resumen'),resumen(s,c));
  paquetes(r.querySelector('.ft-paq'),s,hoy);
  r.querySelectorAll('[data-abre]').forEach(b=>b.classList.toggle('ft-elegida',md==='tablet'&&b.dataset.abre===abierto));
  if(s.listo)primera=false;
  if(md==='tablet'&&!abierto&&s.listo)descanso();
 }
 // La merma suma todos los pedidos del día: de ahí salen los chips. Al tocarla se cargan.
 const CHIPS='Chips de panceta ahumada',perdido=c=>Math.round((c.antes-c.despues)*1000)/1000;
 const NUEVO='<button type="button" class="ft-nuevo" data-op="nuevoPedido" data-z="nuevo">'+mIco('plus','ico-sm')+'Nuevo pedido</button>';
 function armar(r,md){
  r.innerHTML='<section class="ft ft-'+md+'"><div class="ft-col"><header class="ft-cab"><h2>Feteo</h2><div class="ft-nav"><button type="button" data-op="ayer" aria-label="Día anterior">'+mIco('chevron-left','ico-sm')+'</button><span data-z="dia"></span><button type="button" data-op="sigue" data-z="sigue" aria-label="Día siguiente">'+mIco('chevron-right','ico-sm')+'</button></div>'+(md==='pc'?NUEVO:'')+
   '<div class="ft-menu"><button type="button" class="ft-puntos" data-op="puntos" data-z="puntos" aria-label="Avisar que falta algo" aria-haspopup="true" aria-expanded="false">'+mIco('ellipsis-vertical')+'</button><div class="ft-globo" data-z="globo" hidden></div></div></header>'+
   '<div data-z="aviso"></div><div data-z="falta"></div><div class="ft-total" data-z="total"></div>'+(md==='pc'?'':NUEVO)+'<div class="ft-dias" data-z="dias" role="group" aria-label="Entrega"></div><div class="ft-lista" data-z="lista"></div>'+
   '<button type="button" class="ft-libre" data-op="libre">'+mIco('plus','ico-sm')+'Fetear sin pedido</button>'+(md==='pc'?'':'<div class="ft-resumen" data-z="resumen"></div>'+PAQ)+'</div>'+
   (md==='tablet'?'<aside class="ft-lado" data-z="lado" aria-label="Pesaje"></aside>':md==='pc'?'<aside class="ft-lado">'+PAQ+'<div class="ft-resumen" data-z="resumen"></div></aside>':'')+'</section>';
  if(abierto&&paneles.has(abierto))montar(abierto);
  armarPaquetes(r.querySelector('.ft-paq'));
 }
 const poner=(n,html)=>{if(n&&n._html!==html){n.innerHTML=html;n._html=html;}};
 // El número corre hasta el valor nuevo. Si llega otro cambio, sigue desde donde está.
 function contar(n,valor,texto){
  if(n._v===valor)return;
  const de=n._v??0,t0=performance.now();n._v=valor;cancelAnimationFrame(n._r);
  if(quieto()||document.hidden){n.textContent=texto(valor);return;}
  const paso=t=>{const k=Math.min(1,(t-t0)/450),e=1-(1-k)**4;n.textContent=texto(de+(valor-de)*e);if(k<1)n._r=requestAnimationFrame(paso);};
  n._r=requestAnimationFrame(paso);
 }
 function total(n,s,c,hoy){
  if(!n.firstChild)n.innerHTML='<div class="ft-grande"><span>Feteado</span><strong data-t="kg"></strong></div><div class="ft-aro" data-t="aro"><svg viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="18"/><circle cx="22" cy="22" r="18" pathLength="100" data-t="arco"/></svg><b data-t="pct"></b></div>'+
   '<dl><div class="ft-d-antes"><dt>Antes de fetear</dt><dd data-t="antes"></dd></div><div class="ft-d-falta"><dt>Falta fetear</dt><dd data-t="falta"></dd></div><div class="ft-d-ped"><dt>Pedidos</dt><dd data-t="ped"></dd></div><div class="ft-d-tiempo" data-t="tdiv"><dt>Tiempo</dt><dd data-t="tiempo"></dd><small data-t="tkg"></small></div></dl>'+
   '<button type="button" class="ft-chips" data-op="chips" data-t="chips"><span><small>Merma de todos los pedidos</small><b data-t="merma"></b> <small data-t="mermap"></small></span><span data-t="chipst"></span>'+mIco('chevron-right','ico-sm')+'</button>';
  const t=k=>n.querySelector('[data-t='+k+']'),dec=v=>v.toLocaleString('es-AR',{minimumFractionDigits:v%1?1:0,maximumFractionDigits:2})+' kg';
  contar(t('kg'),Math.round(c.despues*100)/100,dec);contar(t('antes'),Math.round(c.antes*100)/100,dec);
  const m=perdido(c),ch=s.chips;contar(t('merma'),Math.round(m*100)/100,dec);t('mermap').textContent=c.antes?pct(m/c.antes*100):'';
  t('chips').disabled=!(m>0||ch);t('chips').classList.toggle('ft-con',!!ch);
  poner(t('chipst'),ch?'<small>'+CHIPS+'</small><b>'+kg(+ch.kg)+'</b><small>Se perdió '+kg(Math.max(0,m-ch.kg))+'</small>':m>0?'<em>'+mIco('plus','ico-sm')+'Cargar chips</em>':'');
  t('aro').hidden=t('falta').parentNode.hidden=!hoy;contar(t('falta'),Math.round(c.falta[c.filtro]*100)/100,dec);
  t('arco').style.strokeDashoffset=100-c.avance*100;t('arco').classList.toggle('ft-cero',!c.avance);contar(t('pct'),Math.round(c.avance*100),v=>Math.round(v)+'%');
  t('ped').textContent=hoy?c.listos+' de '+c.vista.length:c.hechosPedidos+(c.hechosPedidos===1?' listo':' listos');
  t('tdiv').hidden=!s.tiempos;if(s.tiempos){t('tiempo').textContent=c.tiempo?dura(c.tiempo.min):'—';t('tkg').textContent=c.tiempo?cant(Math.round(c.tiempo.porKg*10)/10)+' min por kg':'';}
 }
 // Cambia la lista y desliza cada tarjeta desde donde estaba.
 function acomodar(n,html){
  if(n._html===html)return;
  const antes=new Map();if(!quieto()&&!primera)for(const x of n.querySelectorAll('[data-k]'))antes.set(x.dataset.k,x.getBoundingClientRect().top);
  n.innerHTML=html;n._html=html;n.classList.toggle('ft-entra',primera);
  if(!antes.size)return;
  for(const x of n.querySelectorAll('[data-k]')){
   const t=antes.get(x.dataset.k),ahora=x.getBoundingClientRect().top;
   if(t==null)x.animate([{opacity:0,transform:'scale(.97)'},{opacity:1,transform:'none'}],{duration:220,easing:mover});
   else if(Math.abs(t-ahora)>1)x.animate([{transform:'translateY('+(t-ahora)+'px)'},{transform:'none'}],{duration:280,easing:mover});
  }
 }
 const ICONO={pendiente:'scissors',curso:'clock',parcial:'plus',listo:'check'};
 const cuando=p=>(p.atrasado?'<em>Atrasado · '+esc(fmtDate(p.fecha))+'</em>':p.dia==='despues'?esc(fmtDate(p.fecha)):'');
 const lapiz=p=>'<button type="button" class="ft-editar" data-op="editarPedido" data-id="'+p.id+'" aria-label="Editar el pedido de '+esc(p.cliente)+'">'+mIco('pencil','ico-sm')+'</button>';
 const distinto=f=>f.pedido_producto&&f.pedido_producto!==f.producto;
 const cuero=i=>/panceta/i.test(i.prod)?'<i class="ft-cuero">'+(i.sinCuero?'Sin cuero':'Con cuero')+'</i>':'';
 function renglon(i){
  const u=i.hechos.at(-1),h=i.hechos,a=suma(h,f=>+f.antes),d=i.kgHechos,cambio=[...new Set(i.fs.filter(distinto).map(f=>f.producto))];
  return '<button type="button" class="ft-renglon ft-'+i.estado+'" data-op="abrir" data-abre="i'+i.id+'"><span class="ft-ico">'+mIco(ICONO[i.estado])+'</span><span class="ft-que"><b>'+esc(i.prod)+'</b>'+cuero(i)+
   (cambio.length?'<small class="ft-cambio">Se feteó '+esc(cambio.join(', '))+'</small>':'')+
   (i.estado==='curso'?'<small>Feteando · entraron '+kg(+i.curso.antes)+'</small>':i.estado==='parcial'?'<small>Van '+kg(d)+' de '+kg(i.kg)+'</small>':u?'<small>'+kg(a)+' → '+kg(d)+' · merma '+merma(a,d)+'</small>':'')+'</span><strong>'+kg(i.kg)+'</strong></button>';
 }
 const tarjeta=p=>'<article class="ft-pedido'+(p.listo?' ft-ok':'')+'" data-k="p'+esc(p.id)+'"><header><b>'+esc(p.cliente)+'</b><small>'+cuando(p)+'</small>'+lapiz(p)+'</header>'+p.items.map(renglon).join('')+(p.notas&&!p.listo?'<p class="ft-nota">'+esc(p.notas)+'</p>':'')+'</article>';
 const suelto=f=>'<article class="ft-pedido'+(f.despues!=null?' ft-ok':'')+'" data-k="f'+f.id+'"><header><b>'+esc(f.cliente||'Sin pedido')+'</b></header><button type="button" class="ft-renglon ft-'+(f.despues==null?'curso':'listo')+'" data-op="abrir" data-abre="f'+f.id+'"><span class="ft-ico">'+mIco(f.despues==null?'clock':'check')+'</span><span class="ft-que"><b>'+esc(f.producto)+'</b>'+
  (distinto(f)?'<small class="ft-cambio">Pedido: '+esc(f.pedido_producto)+'</small>':'')+'<small>'+(f.despues==null?'Feteando · entraron '+kg(+f.antes):kg(+f.antes)+' → '+kg(+f.despues)+' · merma '+merma(f.antes,f.despues))+'</small></span>'+(f.pedido_kg?'<strong>'+kg(+f.pedido_kg)+'</strong>':'')+'</button></article>';
 function planilla(s,activos,abiertos,listos,otros,vacio){
  const t=s.tiempos,ESTADO={pendiente:'Por fetear',curso:'Feteando',parcial:'Falta otra pieza',listo:'Listo'};
  const fila=(k,abre,cliente,extra,pedido,kgs,estado,fs,editar='')=>{
   const h=fs.filter(f=>f.despues!=null),a=suma(h,f=>+f.antes),d=suma(h,f=>+f.despues),c=[...new Set(fs.map(f=>f.producto))],m=suma(h,f=>f.desde?minutos(f):0);
   return '<tr class="ft-'+estado+'" data-k="'+k+'" data-op="abrir" data-abre="'+abre+'" tabindex="0"><td><div class="ft-celda"><span><b>'+esc(cliente)+'</b><small>'+extra+'</small></span>'+editar+'</div></td><td>'+(pedido?esc(pedido):'—')+'</td><td class="n">'+(kgs?kg(kgs):'—')+'</td><td>'+(c.length?'<span class="'+(pedido&&c.some(x=>x!==pedido)?'ft-cambio':'')+'">'+esc(c.join(', '))+'</span>':'—')+'</td><td class="n">'+(h.length?kg(a)+' → '+kg(d):fs.length?kg(+fs[0].antes)+' → …':'—')+'</td><td class="n">'+(h.length?merma(a,d):'—')+'</td>'+(t?'<td class="n">'+(m?dura(m):'—')+'</td>':'')+'<td><span class="ft-estado">'+ESTADO[estado]+'</span></td></tr>';
  };
  const deP=p=>p.items.map((i,n)=>fila('i'+i.id,'i'+i.id,p.cliente,cuando(p)+(p.notas&&!n?(cuando(p)?' · ':'')+esc(p.notas):''),i.prod+(i.sinCuero?' · sin cuero':''),i.kg,i.estado,i.fs,n?'':lapiz(p))).join(''),deF=f=>fila('f'+f.id,'f'+f.id,f.cliente||'Sin pedido','',f.pedido_producto,+f.pedido_kg,f.despues==null?'curso':'listo',[f]);
  const cuerpo=activos.map(deP).join('')+abiertos.map(deF).join('')+listos.map(deP).join('')+otros.map(deF).join('');
  return (activos.length||abiertos.length?'':vacio)+(cuerpo?'<div class="ft-tabla"><table><thead><tr><th>Cliente</th><th>Se pidió</th><th class="n">Pedido</th><th>Se feteó</th><th class="n">Antes → después</th><th class="n">Merma</th>'+(t?'<th class="n">Tiempo</th>':'')+'<th>Estado</th></tr></thead><tbody>'+cuerpo+'</tbody></table></div>':esHoy(s)?'':O.vacio('No hubo feteo ese día.'));
 }
 function resumen(s,c){
  if(!c.hechos.length)return modo()==='pc'?'<h3>Resumen de la jornada</h3>'+O.vacio('Se arma solo a medida que se fetea.'):'';
  const por={};for(const f of c.hechos){const x=por[f.producto]||={a:0,d:0,n:0};x.a+=+f.antes;x.d+=+f.despues;x.n++;}
  const max=Math.max(...Object.values(por).map(x=>x.d)),cambios=c.hechos.filter(distinto),t=c.tiempo;
  return '<h3>Resumen de la jornada</h3><ul class="ft-prods">'+Object.entries(por).sort((a,b)=>b[1].d-a[1].d).map(([p,x])=>'<li><div><b>'+esc(p)+'</b><strong>'+kg(x.d)+'</strong></div><span class="ft-barra"><i style="transform:scaleX('+(x.d/max).toFixed(3)+')"></i></span><small>Entraron '+kg(x.a)+' · merma '+merma(x.a,x.d)+'</small></li>').join('')+'</ul>'+
   (cambios.length?'<h4>Se feteó otro producto</h4><ul class="ft-cambios">'+cambios.map(f=>'<li><i>'+mIco('refresh-cw','ico-sm')+'</i><div><small>'+esc(f.cliente)+'</small><b>'+esc(f.producto)+'</b><small>en lugar de '+esc(f.pedido_producto)+'</small></div><strong>'+kg(+f.despues)+'</strong></li>').join('')+'</ul>':'')+
   (s.tiempos?'<h4>Tiempo</h4><div class="ft-tiempo">'+(t?'<p><b>'+dura(t.min)+'</b> feteando, de '+reloj(t.de)+' a '+reloj(t.a)+'</p><p>'+cant(Math.round(t.porKg*10)/10)+' min por kg</p>'+(t.sinMedir?'<small>'+t.sinMedir+(t.sinMedir===1?' feteo cargado':' feteos cargados')+' de una sola vez: no se pudo medir.</small>':''):'<small>Todavía no hay feteos medidos. El tiempo corre desde «Empezar» hasta «Listo».</small>')+'<small>Esto lo ven solo los administradores.</small></div>':'');
 }

 // ── Pedidos de Feteo: cliente, productos con sus kilos y para cuándo ──
 let hoja=null,borrador=null;
 const fichaDe=n=>(state.clientes||[]).find(c=>clave(c.n)===clave(n));
 // Lo que quedó a medio cargar sigue ahí si se cierra sin querer.
 function pedidoNuevo(){hojaPedido(borrador||={id:crypto.randomUUID(),cliente:'',fecha:hoyArg(),nota:'',items:[]});}
 // Un pedido que se guardó pero cuya respuesta no llegó: se cierra solo cuando aparece en la lista.
 function conciliarPedido(s){
  if(!borrador?.incierto||!s.pedidos?.[borrador.id])return;
  borrador=null;O.olvidar('feteo');hoja?.cerrar(true);
 }
 // Panceta que la carga general marcó para fetear, por cliente. Sale de los pedidos que la app ya tiene: no consulta nada.
 function pancetaEnPedidos(){
  const por=new Map();
  for(const p of state.pedidos||[])if(p.estado==='Pendiente')for(const i of p.items||[]){
   if(!i.fetear||!isPanceta(i.prod))continue;
   const k=clave(p.cliente)+'|'+!!i.sinCuero,x=por.get(k)||{cliente:p.cliente,sinCuero:!!i.sinCuero,kg:0};x.kg+=Number(i.qty)||0;por.set(k,x);
  }
  return [...por.values()].sort((a,b)=>a.cliente.localeCompare(b.cliente)||a.sinCuero-b.sinCuero);
 }
 function resumenPanceta(){
  const l=pancetaEnPedidos();if(!l.length)return state.pedidos?.length?'<p>No hay panceta feteada en Pedidos.</p>':'';
  return '<h4>Panceta feteada en Pedidos<strong>'+kg(suma(l,x=>x.kg))+'</strong></h4><ul>'+l.map(x=>'<li><b>'+esc(x.cliente)+'</b><strong>'+kg(x.kg)+'</strong><i'+(x.sinCuero?' class="ft-sin">Sin cuero':'>Con cuero')+'</i></li>').join('')+'</ul>';
 }
 window.addEventListener('marcial-pedidos',()=>hoja?.panceta?.());
 function hojaPedido(p){
  hoja?.cerrar(true);
  const edita=p.version!=null,hoy=hoyArg(),man=correr(hoy,1),v=edita?{...p,nota:p.nota||'',items:p.items.map(i=>({...i}))}:p;
  if(!edita&&v.fecha<hoy)v.fecha=hoy;
  const conPeso=new Set(lista(S()).filter(f=>f.pedido_id===p.id).map(f=>f.item_id));
  const d=document.createElement('dialog');d.className='ft-ventana ft-v-'+(modo()==='celu'?'celu':'pc')+' ft-hoja';d.setAttribute('aria-label',edita?'Editar pedido':'Nuevo pedido');
  d.innerHTML='<form class="ft-p" novalidate autocomplete="off"><header><h3>'+(edita?'Editar pedido':'Nuevo pedido')+'</h3><button type="button" class="ft-x" data-h="cerrar" aria-label="Cerrar">'+mIco('x')+'</button></header><div class="ft-p-cuerpo">'+
   (edita?'':'<section class="ft-panceta" data-h="panceta" aria-label="Panceta feteada en Pedidos"></section>')+
   '<div class="ft-dato"><label for="ft-cli">Cliente</label><div><input id="ft-cli" name="cliente" autocapitalize="words" enterkeyhint="next" placeholder="Nombre" value="'+esc(v.cliente)+'"></div><small data-h="dir"></small></div>'+
   '<h4>Qué hay que fetear</h4><ul data-h="items"></ul><div class="ft-dato ft-sumar">'+mIco('plus')+'<div><input name="producto" aria-label="Agregar producto" placeholder="Agregar producto"></div></div>'+
   '<h4>Para cuándo</h4><div class="ft-fechas"><button type="button" data-f="'+hoy+'">Hoy</button><button type="button" data-f="'+man+'">Mañana</button><label>Otro día<input type="date" name="fecha" aria-label="Otro día" min="'+hoy+'"></label></div>'+
   '<div class="ft-extra ft-una"><details'+(v.nota?' open':'')+'><summary>'+mIco('notebook-pen','ico-sm')+'Observaciones'+mIco('chevron-down','ico-sm')+'</summary><textarea name="nota" maxlength="400" rows="2" aria-label="Observaciones">'+esc(v.nota)+'</textarea></details></div></div>'+
   '<footer><p class="ft-error" role="alert"></p><div>'+(edita?'<button type="button" class="ft-sec ft-rojo" data-h="eliminar">Eliminar</button>':'')+'<button type="submit" class="ft-ok-btn">'+(edita?'Guardar cambios':'Guardar pedido')+'</button></div></footer></form>';
  const f=d.firstChild,e=f.elements,h=k=>d.querySelector('[data-h='+k+']'),error=t=>{f.querySelector('.ft-error').textContent=t||''};
  let ocupado=false,tocado=false,seguro=0;
  const dir=()=>{h('dir').textContent=fichaDe(v.cliente)?.d||''};
  const fechas=()=>{d.querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===v.fecha));const otro=v.fecha!==hoy&&v.fecha!==man;e.fecha.value=otro?v.fecha:'';e.fecha.parentNode.classList.toggle('ft-otra',otro);e.fecha.parentNode.firstChild.textContent=otro?fmtDate(v.fecha):'Otro día';};
  const items=()=>{h('items').innerHTML=v.items.map((i,n)=>'<li data-n="'+n+'"><span><b>'+esc(i.producto)+'</b>'+(/panceta/i.test(i.producto)?'<button type="button" class="ft-cuero" data-h="cuero" aria-pressed="'+!!i.sinCuero+'">'+(i.sinCuero?'Sin cuero':'Con cuero')+'</button>':'')+(conPeso.has(i.id)?'<small>Ya tiene peso cargado</small>':'')+'</span>'+
   '<label><input data-kg inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Kilos de '+esc(i.producto)+'" value="'+escribir(i.kg)+'"><i>kg</i></label>'+(conPeso.has(i.id)?'':'<button type="button" class="ft-quita" data-h="quitar" aria-label="Quitar '+esc(i.producto)+'">'+mIco('x','ico-sm')+'</button>')+'</li>').join('');};
  function cerrarHoja(ya){
   if(!ya&&(ocupado||edita&&tocado&&!confirm('¿Cerrar sin guardar los cambios?')))return;
   if(hoja?.d===d)hoja=null;d.inert=true;d.classList.add('ft-sale');setTimeout(()=>{d.close();d.remove()},quieto()?0:170);
  }
  async function guardar(eliminar){
   if(ocupado)return;error();
   const mal=(t,x)=>{error(t);x?.focus();};
   if(!eliminar){
    v.cliente=fichaDe(e.cliente.value)?.n||e.cliente.value.trim();v.nota=e.nota.value;
    if(!v.cliente)return mal('Falta el cliente.',e.cliente);
    if(!v.items.length)return mal('Agregá al menos un producto.',e.producto);
    const n=v.items.findIndex(i=>!(i.kg>0));if(n>=0)return mal('Faltan los kilos de '+v.items[n].producto+'.',d.querySelector('li[data-n="'+n+'"] [data-kg]'));
   }
   const ok=f.querySelector('.ft-ok-btn'),t=ok.textContent,bot=[...f.querySelectorAll('button,input,textarea')],env=eliminar?{id:v.id,version:p.version,eliminar:true}:{id:v.id,version:p.version,cliente:v.cliente,fecha:v.fecha,nota:v.nota,items:v.items.map(i=>({id:i.id,producto:i.producto,kg:i.kg,sinCuero:!!i.sinCuero}))};
   ocupado=true;bot.forEach(x=>x.disabled=true);ok.textContent=eliminar?'Eliminando…':'Guardando…';
   try{
    const r=await O.guardar('feteo','Pedido de feteo de '+v.cliente,'feteo_pedido',{p:env});
    if(!edita)borrador=null;ocupado=false;cerrarHoja(true);
    // Se muestra el día para el que quedó.
    if(!eliminar)S().filtro=v.fecha<=hoy?'hoy':v.fecha===man?'manana':'despues';
    aplicar(r);toast(eliminar?'Pedido eliminado':'Pedido guardado');
   }catch(err){
    ocupado=false;bot.forEach(x=>x.disabled=false);ok.textContent=t;error(err.message);
    if(err.incierto){if(!edita)v.incierto=true;O.cargar('feteo');}
   }
  }
  O.buscador(e.cliente,t=>{const ps=t.split(' ').filter(Boolean);return ps.length?(state.clientes||[]).filter(c=>ps.every(x=>clave(c.n).includes(x))).sort((a,b)=>clave(b.n).startsWith(t)-clave(a.n).startsWith(t)).map(c=>({v:c.n,t:c.d})):[]},n=>{v.cliente=fichaDe(n||e.cliente.value)?.n||e.cliente.value.trim();e.cliente.value=v.cliente;dir();e.producto.focus();},{libre:true});
  O.buscador(e.producto,t=>{const ps=t.split(' ').filter(Boolean);return O.productos().filter(x=>ps.length?ps.every(y=>clave(x.n).includes(y)):x.fetea).sort((a,b)=>!!b.fetea-!!a.fetea||a.n.localeCompare(b.n)).map(x=>({v:x.n}))},n=>{
   e.producto.value='';if(!n)return;tocado=true;error();v.items.push({id:crypto.randomUUID(),producto:n,kg:null,sinCuero:false});items();h('items').lastChild.querySelector('[data-kg]').focus();});
  f.addEventListener('input',ev=>{tocado=true;error();
   if(ev.target.name==='cliente'){v.cliente=e.cliente.value;dir();}if(ev.target.name==='nota')v.nota=e.nota.value;
   if('kg' in ev.target.dataset){const x=numero(ev.target.value);v.items[ev.target.closest('li').dataset.n].kg=x>0?x:null;}});
  e.fecha.addEventListener('change',()=>{if(e.fecha.value>=hoy){v.fecha=e.fecha.value;tocado=true;}fechas();});
  f.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&'kg' in ev.target.dataset){ev.preventDefault();e.producto.focus();}});
  f.addEventListener('submit',ev=>{ev.preventDefault();guardar()});
  f.addEventListener('click',ev=>{
   const b=ev.target.closest('button');if(!b||ocupado)return;const i=b.closest('li')&&v.items[b.closest('li').dataset.n];
   if(b.dataset.f){v.fecha=b.dataset.f;tocado=true;fechas();}
   if(b.dataset.h==='cerrar')cerrarHoja();
   if(b.dataset.h==='quitar'){v.items.splice(v.items.indexOf(i),1);tocado=true;items();}
   if(b.dataset.h==='cuero'){i.sinCuero=!i.sinCuero;tocado=true;items();}
   if(b.dataset.h==='eliminar'){if(seguro){clearTimeout(seguro);seguro=0;b.textContent='Eliminar';guardar(true);}else{b.textContent='¿Seguro?';seguro=setTimeout(()=>{seguro=0;b.textContent='Eliminar'},3000);}}
  });
  d.addEventListener('cancel',ev=>{ev.preventDefault();cerrarHoja()});d.addEventListener('click',ev=>{if(ev.target===d)cerrarHoja()});d.addEventListener('close',()=>d.remove());
  items();fechas();dir();if(!edita)poner(h('panceta'),resumenPanceta());document.body.append(d);d.showModal();hoja={d,cerrar:cerrarHoja,panceta(){poner(h('panceta'),resumenPanceta())}};
  if(!edita&&!v.cliente)e.cliente.focus();else d.querySelector('.ft-x').focus();
 }

 // ── Chips de panceta ahumada: un total por día, que sale de la merma de todos los pedidos ──
 function hojaChips(){
  hoja?.cerrar(true);
  const s=S(),b=s.chips,dia=diaVisto(s),id=crypto.randomUUID();
  const d=document.createElement('dialog');d.className='ft-ventana ft-v-'+(modo()==='celu'?'celu':'pc')+' ft-hoja';d.setAttribute('aria-label',CHIPS);
  d.innerHTML='<form class="ft-p" novalidate autocomplete="off"><header><div><small>Todos los pedidos · '+(esHoy(s)?'Hoy':esc(fmtDate(dia)))+'</small><h3>Merma del día</h3></div><button type="button" class="ft-x" data-h="cerrar" aria-label="Cerrar">'+mIco('x')+'</button></header><div class="ft-p-cuerpo">'+
   '<dl class="ft-suma"><div><dt>Antes de fetear</dt><dd data-h="antes"></dd></div><div><dt>Feteado</dt><dd data-h="despues"></dd></div><div><dt>Merma</dt><dd data-h="merma"></dd></div></dl><p class="ft-abiertos" data-h="abiertos"></p>'+
   '<label class="ft-peso ft-activo"><span>'+CHIPS+'</span><input name="kg" inputmode="decimal" autocomplete="off" placeholder="0" value="'+escribir(b?.kg)+'"><i>kg</i></label><p class="ft-merma" data-h="queda" aria-live="polite"></p><div class="ft-extra ft-una"><div data-fotos></div></div></div>'+
   '<footer><p class="ft-error" role="alert"></p><div><button type="submit" class="ft-ok-btn">'+(b?'Guardar corrección':'Guardar chips')+'</button></div></footer></form>';
  const f=d.firstChild,e=f.elements,h=k=>d.querySelector('[data-h='+k+']'),error=t=>{f.querySelector('.ft-error').textContent=t||''};
  const fo=O.fotos(d.querySelector('[data-fotos]'),'feteo',id,b?.fotos,{camara:true});
  let ocupado=false,tocado=false,merma=0,avisado=null,enviado=null;
  function totales(s,c){
   if(diaVisto(s)!==dia)return;
   merma=perdido(c);h('antes').textContent=kg(c.antes);h('despues').textContent=kg(c.despues);h('merma').textContent=kg(merma);
   const n=lista(s).filter(x=>x.despues==null).length;h('abiertos').textContent=n?(n===1?'Hay 1 feteo sin terminar':'Hay '+n+' feteos sin terminar')+': la merma todavía puede cambiar.':'';
   queda();
   // Se cortó la respuesta, pero los chips quedaron guardados.
   if(enviado&&!ocupado&&s.chips&&s.chips.version>(b?.version||0)&&+s.chips.kg===enviado.kg&&s.chips.fotos.join()===enviado.fotos.join()){O.olvidar('feteo');cerrarHoja(true);toast('Chips guardados');}
  }
  function queda(){const k=numero(e.kg.value),mal=k>merma+.0005;h('queda').className='ft-merma'+(mal?' ft-mal':'');h('queda').textContent=!(k>=0)||e.kg.value===''?'':mal?'Es más que la merma del día.':'Se perdió '+kg(merma-k)+(merma?' · los chips son el '+pct(k/merma*100)+' de la merma':'');}
  function cerrarHoja(ya){
   if(!ya&&(ocupado||tocado&&!confirm('¿Cerrar sin guardar los chips?')))return;
   if(hoja?.d===d)hoja=null;d.inert=true;d.classList.add('ft-sale');setTimeout(()=>{d.close();d.remove()},quieto()?0:170);
  }
  f.addEventListener('input',()=>{tocado=true;error();queda()});
  f.addEventListener('submit',async ev=>{
   ev.preventDefault();if(ocupado)return;error();
   const k=numero(e.kg.value);
   if(k===null||!(k>=0&&k<=10000)){error('Cargá los kilos de chips.');e.kg.focus();return;}
   // Freno para un número mal tipeado: se guarda si se toca de nuevo sin cambiarlo.
   if(k>merma+.0005&&avisado!==k){avisado=k;error('Son más chips que merma. Si está bien, tocá de nuevo.');return;}
   const ok=f.querySelector('.ft-ok-btn'),t=ok.textContent,bot=[...f.querySelectorAll('button,input')];
   ocupado=true;bot.forEach(x=>x.disabled=true);ok.textContent='Guardando…';
   try{
    const p={id,dia,version:b?.version,kg:k,fotos:await fo.subir()};enviado=p;
    const r=await O.guardar('feteo',CHIPS,'feteo_chips_guardar',{p});
    ocupado=false;cerrarHoja(true);aplicar(r);toast('Chips guardados');
   }catch(err){ocupado=false;bot.forEach(x=>x.disabled=false);ok.textContent=t;error(err.message||'No se pudo guardar.');if(err.incierto||err.code==='40001')O.cargar('feteo');}
  });
  f.addEventListener('click',ev=>{
   if(ev.target.matches('.op-foto img')&&b?.fotos.length&&!ocupado)return O.verFotos(b.fotos,CHIPS,ev.target);
   if(ev.target.closest('[data-h=cerrar]'))cerrarHoja();
  });
  d.addEventListener('cancel',ev=>{ev.preventDefault();cerrarHoja()});d.addEventListener('click',ev=>{if(ev.target===d)cerrarHoja()});d.addEventListener('close',()=>d.remove());
  hoja={d,cerrar:cerrarHoja,totales};totales(s,cuentas(s));document.body.append(d);d.showModal();e.kg.focus();
 }

 // ── Paquetitos listos: producto y peso. Cada paquetito es una fila; acá se juntan los iguales ──
 const PAQ='<section class="ft-paq" hidden><h3>Paquetitos listos<small data-z="paqtotal"></small></h3><ul data-z="paqlista"></ul><form novalidate><div class="ft-paq-prod"><input name="producto" placeholder="Producto" aria-label="Producto"></div><label><input name="kg" inputmode="decimal" autocomplete="off" placeholder="0" aria-label="Peso de cada uno"><i>kg</i></label><button type="submit" aria-label="Anotar paquetito">'+mIco('plus')+'</button><p role="alert"></p></form></section>';
 const grupos=s=>{const g=new Map();for(const x of s.paquetes||[]){const k=x.producto+'|'+ +x.kg;g.has(k)||g.set(k,{k,producto:x.producto,kg:+x.kg,ids:[]});g.get(k).ids.push(x.id);}return [...g.values()];};
 // Un envío sin respuesta se repite con el mismo número: así no se anota dos veces.
 const sinRespuesta=new Map();
 async function paquete(clave,p){
  const id=p.id||sinRespuesta.get(clave)||crypto.randomUUID();if(!p.id)sinRespuesta.set(clave,id);
  try{const r=await O.rpc('feteo_paquete',{p:{...p,id}});sinRespuesta.delete(clave);if(r.dia!==diaVisto(S()))delete r.paquetes;aplicar(r);}
  catch(e){
   if(e.code)sinRespuesta.delete(clave);await O.cargar('feteo');
   // Se cortó la respuesta, pero el paquetito quedó anotado.
   if(!p.id&&S().paquetes?.some(x=>x.id===id)){sinRespuesta.delete(clave);return;}
   throw e;
  }
 }
 function armarPaquetes(n){
  const f=n.querySelector('form'),e=f.elements,aviso=f.querySelector('p');
  // Sin escribir nada, propone lo que se feteó hoy.
  O.buscador(e.producto,t=>{
   const hoy=new Set(lista(S()).filter(x=>x.dia===hoyArg()).map(x=>x.producto)),l=O.productos(),o=p=>(hoy.has(p.n)?0:2)+(p.fetea?0:1);
   return (t?l.filter(p=>t.split(' ').every(x=>clave(p.n).includes(x))):l.filter(p=>hoy.size?hoy.has(p.n):p.fetea)).sort((a,b)=>o(a)-o(b)||a.n.localeCompare(b.n)).map(p=>({v:p.n}));
  },()=>e.kg.focus());
  f.addEventListener('input',()=>{aviso.textContent=''});
  f.addEventListener('submit',async ev=>{
   ev.preventDefault();const b=f.querySelector('button');if(b.disabled)return;
   const producto=O.exacto(O.productos().map(p=>p.n),e.producto.value),peso=numero(e.kg.value);
   if(!producto){aviso.textContent='Elegí un producto de la lista.';e.producto.focus();return;}
   if(!(peso>0&&peso<=50)){aviso.textContent=peso>50?'El peso va en kilos: 250 gramos es 0,25.':'Cargá el peso.';e.kg.focus();return;}
   b.disabled=true;
   try{await paquete(producto+'|'+peso,{producto,kg:peso});f.reset();aviso.textContent='';if(modo()==='pc')e.producto.focus();else document.activeElement?.blur();}
   catch(err){aviso.textContent=err.code?err.message:'No se guardó. Tocá de nuevo: no se duplica.';}
   b.disabled=false;
  });
 }
 function paquetes(n,s,hoy){
  const g=grupos(s),t=suma(g,x=>x.ids.length);n.hidden=!s.listo||!hoy&&!g.length;n.querySelector('form').hidden=!hoy;
  n.querySelector('[data-z=paqtotal]').textContent=t?t+(t===1?' paquetito · ':' paquetitos · ')+kg(suma(g,x=>x.kg*x.ids.length)):'';
  acomodar(n.querySelector('ul'),g.map(x=>'<li data-k="'+esc(x.k)+'"><span><b>'+esc(x.producto)+'</b><small>'+kg(x.kg)+(x.ids.length>1?' cada uno':'')+'</small></span>'+(hoy?'<div><button type="button" data-op="paqmenos" aria-label="Sacar uno">'+mIco('minus','ico-sm')+'</button><strong>'+x.ids.length+'</strong><button type="button" data-op="paqmas" aria-label="Sumar uno">'+mIco('plus','ico-sm')+'</button></div>':'<strong>'+x.ids.length+'</strong>')+'</li>').join(''));
 }

 // ── Pesaje: cada renglón tiene su borrador, que sigue ahí si se pasa a otro ──
 const paneles=new Map();let abierto=null,ventana=null;
 function abrir(k,otra){
  const s=S();let p=paneles.get(k);if(p?.limpio()&&k!==abierto)p=null;
  if(!p||otra){
   const libre=k==='libre',it=k[0]==='i'&&pedidos(s).flatMap(x=>x.items.map(i=>({...i,cliente:x.cliente,pedido:x.id}))).find(i=>'i'+i.id===k);
   const f=otra?null:it?it.curso||(it.estado==='listo'?it.hechos.at(-1):null):s.feteos[k.slice(1)];
   if(!libre&&!it&&!f)return;
   p=panel(k,{f,item:it?{id:it.id,pedido:it.pedido,prod:it.prod,kg:it.kg,cliente:it.cliente,falta:it.falta,hecho:it.kgHechos-(f?.despues||0),sinCuero:it.sinCuero}:f?.pedido_producto?{prod:f.pedido_producto,kg:+f.pedido_kg,cliente:f.cliente,hecho:0}:null});
   paneles.set(k,p);
  }
  montar(k);
 }
 function montar(k){
  const p=paneles.get(k),md=modo();abierto=k;
  if(md==='tablet'){
   ventana?.close();const l=raiz().querySelector('[data-z=lado]');if(!l)return;
   if(l.firstChild!==p.el){l.replaceChildren(p.el);l._html=null;if(!quieto())p.el.animate([{opacity:0,transform:'translateX(12px)'},{opacity:1,transform:'none'}],{duration:200,easing:mover});}
   raiz().querySelectorAll('[data-abre]').forEach(b=>b.classList.toggle('ft-elegida',b.dataset.abre===k));
  }else{
   if(!ventana){
    const d=ventana=document.createElement('dialog');d.className='ft-ventana ft-v-'+md;d.setAttribute('aria-label','Pesaje');
    d.addEventListener('cancel',e=>{e.preventDefault();cerrar()});d.addEventListener('click',e=>{if(e.target===d)cerrar()});
    d.addEventListener('close',()=>{d.remove();if(ventana===d)ventana=null;});
    d.append(p.el);document.body.append(d);d.showModal();
   }else ventana.replaceChildren(p.el);
  }
  p.foco();
 }
 function cerrar(borrar){
  if(abierto&&(borrar||paneles.get(abierto)?.limpio()))paneles.delete(abierto);
  abierto=null;const d=ventana;
  if(d){ventana=null;d.inert=true;d.classList.add('ft-sale');setTimeout(()=>d.close(),quieto()?0:170);}
  descanso();raiz().querySelectorAll('.ft-elegida').forEach(b=>b.classList.remove('ft-elegida'));
 }
 function descanso(){const l=raiz().querySelector('[data-z=lado]');if(l)poner(l,'<div class="ft-descanso">'+mIco('scissors')+'<b>Elegí un pedido</b><span>Tocá un producto de la lista para cargar el peso.</span></div>');}
 function siguiente(){for(const p of cuentas(S()).vista)for(const i of p.items)if(i.estado==='pendiente'||i.estado==='parcial')return 'i'+i.id;}

 function panel(k,{f,item}){
  const b={id:f?.id||crypto.randomUUID(),version:f?.version,producto:f?.producto||item?.prod||'',terminado:f?.despues!=null,campo:f&&f.despues==null?'despues':'antes'};
  const el=document.createElement('form');el.className='ft-p';el.noValidate=true;
  el.innerHTML='<header><div><small>'+(item?esc(item.cliente||''):'Sin pedido')+'</small><h3>'+(item?'Pidió '+kg(item.kg):'Feteo suelto')+'</h3></div><button type="button" class="ft-x" data-p="cerrar" aria-label="Cerrar">'+mIco('x')+'</button></header><div class="ft-p-cuerpo">'+
   '<button type="button" class="ft-prod" data-p="cambiar"><span><small data-n="rot"></small><b data-n="prod"></b></span><em>'+mIco('pencil','ico-sm')+'<span data-n="camb"></span></em></button>'+
   '<div class="ft-pesos">'+[['antes','Antes'],['despues','Después']].map(([n,t])=>'<label class="ft-peso ft-'+n+'"><span>'+t+'</span><input name="'+n+'" autocomplete="off" inputmode="'+(modo()==='pc'?'decimal':'none')+'" placeholder="0" value="'+escribir(f?.[n])+'"><i>kg</i></label>').join('')+'</div><p class="ft-merma" data-n="merma" aria-live="polite"></p>'+
   '<div class="ft-teclado">'+['1','2','3','4','5','6','7','8','9',',','0','b'].map(t=>'<button type="button" tabindex="-1" data-tecla="'+t+'"'+(t==='b'?' aria-label="Borrar"':'')+'>'+(t==='b'?mIco('arrow-left'):t)+'</button>').join('')+'</div>'+
   '<div class="ft-extra"><div data-fotos></div><details'+(f?.nota?' open':'')+'><summary>'+mIco('notebook-pen','ico-sm')+'Observaciones'+mIco('chevron-down','ico-sm')+'</summary><textarea name="nota" maxlength="400" rows="2" aria-label="Observaciones">'+esc(f?.nota||'')+'</textarea></details></div></div>'+
   '<footer><p class="ft-error" role="alert"></p><div><button type="button" class="ft-sec" data-p="otra"></button><button type="submit" class="ft-ok-btn"></button></div></footer>';
  const n=x=>el.querySelector('[data-n='+x+']'),e=el.elements,error=el.querySelector('.ft-error'),ok=el.querySelector('.ft-ok-btn'),otra=el.querySelector('[data-p=otra]');
  const fo=O.fotos(el.querySelector('[data-fotos]'),'feteo',b.id,f?.fotos,{camara:true});
  let tocado=false,ocupado=false,anular=0,avisado='';
  const val=x=>numero(e[x].value);
  const pintar=()=>{
   const a=val('antes'),d=val('despues'),cambio=item&&b.producto&&b.producto!==item.prod;
   n('rot').textContent=cambio?'En lugar de '+item.prod:'Se fetea'+(item?.sinCuero&&/panceta/i.test(item.prod)?' · sin cuero':'');n('prod').textContent=b.producto||'Elegí el producto';n('camb').textContent=b.producto?'Cambiar':'Elegir';
   el.querySelector('.ft-prod').classList.toggle('ft-otro',!!cambio);
   el.classList.toggle('ft-curso',b.version!=null&&!b.terminado);
   for(const x of ['antes','despues'])e[x].closest('label').classList.toggle('ft-activo',b.campo===x);
   const mal=a>0&&d>a;n('merma').className='ft-merma'+(mal?' ft-mal':a>0&&d>0?' ft-si':'');n('merma').textContent=mal?'Después no puede pesar más que antes':a>0&&d>0?'Merma '+merma(a,d):b.version!=null&&!b.terminado?'Feteando. Cuando termines, pesá de nuevo.':'';
   const los2=a>0&&d>0,falta=item&&los2&&item.hecho+d<item.kg-.0005;
   if(!ocupado)ok.textContent=b.terminado?'Guardar corrección':los2?'Listo':b.version!=null?'Listo':'Empezar a fetear';
   ok.classList.toggle('ft-verde',los2||b.version!=null);
   otra.hidden=!(b.terminado||falta);otra.textContent=b.terminado?(anular?'¿Seguro? Tocá otra vez':'Anular'):'Falta otra pieza';otra.classList.toggle('ft-rojo',b.terminado);
  };
  const foco=()=>{const i=e[b.campo];i.focus({preventScroll:true});i.select?.();pintar();};
  async function guardar(que){
   if(ocupado)return;const a=val('antes'),d=val('despues');error.textContent='';
   try{
    if(!b.producto)throw Error('Elegí el producto.');
    if(que!=='anular'){
     if(!(a>0)){b.campo='antes';foco();throw Error('Cargá el peso de antes.');}
     if(d!==null&&!(d>0&&d<=a)||d===null&&b.version!=null){b.campo='despues';foco();throw Error(d===null?'Cargá el peso de después.':'Revisá el peso de después.');}
     // Freno para un número mal tipeado: se guarda si se toca de nuevo sin cambiarlo.
     if(d!==null&&(a-d)/a>.3&&avisado!==a+'/'+d){avisado=a+'/'+d;throw Error('Se perdió el '+pct((a-d)/a*100)+'. Si está bien, tocá de nuevo.');}
    }
    ocupado=true;el.classList.add('ft-guardando');const t=ok.textContent;ok.textContent='Guardando…';const bot=[...el.querySelectorAll('button,input,textarea')];
    // Los datos se leen antes de bloquear los campos.
    const p={id:b.id,version:b.version,item_id:item?.id,pedido_id:item?.pedido,producto:b.producto,antes:a||f?.antes,despues:d,nota:e.nota.value,completo:que==='otra'?false:b.terminado?f.completo:true};
    b.enviado=p;bot.forEach(x=>x.disabled=true);
    let r;try{if(que==='anular')p.anular=true;else p.fotos=await fo.subir();r=await O.guardar('feteo','Feteo de '+b.producto,'feteo_guardar',{p});}
    finally{bot.forEach(x=>x.disabled=false);ocupado=false;el.classList.remove('ft-guardando');ok.textContent=t;}
    tocado=false;
    if(d===null&&que!=='anular'){b.version=r.feteo.version;b.campo='despues';aplicar(r);foco();return;}
    if(que==='otra'){aplicar(r);abrir(k,true);toast('Guardado. Ahora la otra pieza.');return;}
    if(que!=='anular')await festejo(el);
    cerrar(true);aplicar(r);
    if(modo()==='tablet'&&que!=='anular'&&!b.terminado){const sig=siguiente();if(sig)abrir(sig);}
   }catch(err){error.textContent=err.message||'No se pudo guardar.';if(err.code==='40001')paneles.delete(k);pintar();if(err.incierto)O.cargar('feteo');}
  }
  el.addEventListener('submit',ev=>{ev.preventDefault();guardar('listo')});
  el.addEventListener('input',()=>{tocado=true;error.textContent='';pintar()});
  el.addEventListener('focusin',ev=>{if(ev.target.name in {antes:1,despues:1}){b.campo=ev.target.name;pintar();}});
  el.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&ev.target.name==='antes'&&b.version==null){ev.preventDefault();b.campo='despues';foco();}});
  // El teclado propio no saca el foco del peso.
  el.addEventListener('pointerdown',ev=>{if(ev.target.closest('[data-tecla]'))ev.preventDefault()});
  el.addEventListener('click',ev=>{
   const t=ev.target.closest('[data-tecla]')?.dataset.tecla,x=ev.target.closest('[data-p]')?.dataset.p;
   if(ev.target.matches('.op-foto img')&&f?.fotos.length)return O.verFotos(f.fotos,b.producto,ev.target);
   if(ocupado)return;
   const peso=ev.target.closest('.ft-peso');if(peso){b.campo=peso.control.name;pintar();}
   if(t){
    const i=e[b.campo],sel=document.activeElement===i&&i.selectionStart===0&&i.selectionEnd===i.value.length&&i.value;let v=sel?'':i.value;
    if(t==='b')v=v.slice(0,-1);else if(t===','){if(!v.includes(','))v=(v||'0')+',';}else if(v.replace(/,\d*$/,'').length<5&&!/,\d{3}$/.test(v))v=v==='0'?t:v+t;
    i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));return;
   }
   if(x==='cerrar')cerrar();
   if(x==='cambiar')elegir(el,item?.prod||b.producto,b.producto,v=>{b.producto=v;tocado=true;pintar();foco();});
   if(x==='otra'){
    if(!b.terminado)return guardar('otra');
    if(anular){clearTimeout(anular);anular=0;return guardar('anular');}
    anular=setTimeout(()=>{anular=0;pintar()},3000);pintar();
   }
  });
  pintar();
  if(!b.producto)queueMicrotask(()=>elegir(el,'','',v=>{b.producto=v;tocado=true;pintar();foco();}));
  // Un envío que quedó sin respuesta pero sí se guardó: se sigue desde ahí.
  function conciliar(g){
   const v=b.enviado;if(ocupado||!v||!g||g.version<=(b.version||0)||g.producto!==v.producto||+g.antes!==v.antes||(g.despues==null?null:+g.despues)!==v.despues)return;
   b.enviado=null;O.olvidar('feteo');error.textContent='';
   if(g.despues!=null){tocado=false;if(abierto===k)cerrar(true);else paneles.delete(k);return;}
   b.version=g.version;b.campo='despues';if(abierto===k)foco();
  }
  return {el,b,foco,conciliar,limpio:()=>!tocado&&!ocupado};
 }
 // Lista para cambiar lo que se fetea: primero lo parecido a lo pedido.
 function elegir(el,pedido,actual,listo){
  if(el.querySelector('.ft-elegir'))return;
  const c=document.createElement('div'),raizP=clave(pedido).split(' ')[0];c.className='ft-elegir';
  c.innerHTML='<div><input type="search" placeholder="Buscar producto" aria-label="Buscar producto"><button type="button" class="ft-x" aria-label="Volver">'+mIco('x')+'</button></div><ul></ul>';
  const inp=c.querySelector('input'),ul=c.querySelector('ul'),salir=()=>{c.classList.add('ft-sale');setTimeout(()=>c.remove(),quieto()?0:130)};
  const pinta=()=>{const q=clave(inp.value).split(' ').filter(Boolean);
   const l=O.productos().filter(p=>(q.length?true:p.fetea)&&q.every(x=>clave(p.n).includes(x))).map(p=>({n:p.n,o:(p.fetea?0:4)+(clave(p.n).startsWith(raizP)&&raizP?0:2)})).sort((a,b)=>a.o-b.o||a.n.localeCompare(b.n)).slice(0,60);
   ul.innerHTML=l.map(p=>'<li><button type="button" data-v="'+esc(p.n)+'"'+(p.n===actual?' aria-current="true"':'')+'>'+esc(p.n)+(p.n===pedido?'<small>Lo que se pidió</small>':'')+'</button></li>').join('')||'<li>'+O.vacio('No hay productos con ese nombre.')+'</li>';};
  inp.addEventListener('input',ev=>{ev.stopPropagation();pinta()});inp.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();ul.querySelector('button')?.click();}if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();salir();}});
  c.addEventListener('click',ev=>{ev.stopPropagation();const v=ev.target.closest('[data-v]')?.dataset.v;if(v){salir();listo(v);}else if(ev.target.closest('.ft-x'))salir();});
  pinta();el.append(c);if(modo()==='pc')inp.focus();
 }
 async function festejo(el){
  const d=document.createElement('div');d.className='ft-hecho';d.setAttribute('role','status');d.innerHTML='<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24"/><path d="M15 27l8 8 15-17" pathLength="1"/></svg><b>Listo</b>';
  el.append(d);navigator.vibrate?.(30);await new Promise(r=>setTimeout(r,quieto()?300:620));
 }

 // ── Datos ──
 function aplicar(r){
  const s=S(),f=r.feteo;
  if(f){if(f.anulado)delete s.feteos[f.id];else s.feteos[f.id]=f;}
  if(r.faltantes)s.faltantes=r.faltantes;
  if(r.paquetes)s.paquetes=r.paquetes;
  if(r.chips?.dia===diaVisto(s))s.chips=r.chips;
  if(r.pedido){s.pedidos||={};if(r.pedido.eliminado)delete s.pedidos[r.pedido.id];else s.pedidos[r.pedido.id]=r.pedido;}
  // Si el número saltó más de uno, otro equipo también guardó algo: hay que leerlo.
  const salto=r.revision>s.revision+1;if(!salto)s.revision=Math.max(s.revision||0,r.revision);
  O.pintar('feteo');if(salto)O.cargar('feteo');
 }
 let canal=null,espera=0,arranque=0;
 function pulso(rev){
  if(activeTab!=='feteo'||document.hidden){return;}
  clearTimeout(espera);
  // Se espera un momento: si el cambio es propio, la respuesta ya lo trajo.
  espera=setTimeout(()=>{if(rev>(S().revision||0))O.cargar('feteo')},600+Math.random()*500);
 }
 function conectar(){
  if(canal)return O.cargar('feteo');
  // Se lee recién cuando el aviso en vivo está escuchando: alcanza con una consulta y no se escapa nada en el medio.
  const leer=()=>{clearTimeout(arranque);if(activeTab==='feteo')O.cargar('feteo')};
  arranque=setTimeout(leer,900);
  canal=sb.channel('feteo-vivo').on('postgres_changes',{event:'UPDATE',schema:'public',table:'feteo_pulso'},m=>pulso(m.new.revision))
   .subscribe(e=>{if(e==='SUBSCRIBED')leer()});
 }
 function dejar(){clearTimeout(espera);clearTimeout(arranque);if(canal){sb.removeChannel(canal);canal=null;}if(ventana)cerrar();hoja?.cerrar(true);globo(false);}

 // ── Tres puntitos ──
 function globo(ver){
  const g=raiz().querySelector('[data-z=globo]'),b=raiz().querySelector('.ft-puntos');if(!g)return;
  if(ver&&g.hidden){
   g.innerHTML='<b>¿Qué falta?</b>'+Object.entries(FALTANTES).map(([k,t])=>'<label><input type="checkbox" value="'+k+'"'+(S().faltantes?.includes(k)?' checked':'')+'><i>'+mIco('check','ico-sm')+'</i>'+t+'</label>').join('')+'<small>Les llega a los administradores. Cuando se repone, sacá el tick.</small>';
   g.hidden=false;g.querySelector('input').focus({preventScroll:true});
  }else if(!ver)g.hidden=true;
  b.setAttribute('aria-expanded',String(ver));
 }
 document.addEventListener('pointerdown',e=>{if(activeTab==='feteo'&&!e.target.closest?.('.ft-menu'))globo(false)});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&activeTab==='feteo'&&!raiz().querySelector('[data-z=globo]')?.hidden){globo(false);raiz().querySelector('.ft-puntos')?.focus();}});
 raiz().addEventListener('change',async e=>{
  const c=e.target;if(!c.closest('.ft-globo'))return;c.disabled=true;
  try{aplicar(await O.rpc('feteo_faltante',{p_clave:c.value,p_falta:c.checked}));}catch(err){c.checked=!c.checked;toast('No se guardó. Probá de nuevo.');}
  c.disabled=false;
 });
 raiz().addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('tr[data-abre]'))abrir(e.target.dataset.abre)});

 O.registrar('feteo',{
  async leer(s){
   const dia=diaVisto(s),r=await O.rpc('feteo_jornada',{p_dia:dia,p_revision:s.leido===dia?s.revision:null});
   if(r.igual)return {};
   return {feteos:Object.fromEntries(r.feteos.map(f=>[f.id,f])),faltantes:r.faltantes,paquetes:r.paquetes,chips:r.chips||null,pedidos:Object.fromEntries((r.pedidos||[]).map(p=>[p.id,p])),revision:r.revision,tiempos:r.tiempos,leido:dia};
  },
  dibujar,dejar,abrir:conectar,
  async accion(op,b){
   const s=S(),ir=d=>{s.dia=d===hoyArg()?null:d;s.feteos=undefined;s.paquetes=[];s.chips=null;s.pedidos={};s.listo=false;s.leido=null;O.pintar('feteo');O.cargar('feteo');};
   if(op==='paqmas'||op==='paqmenos'){
    const li=b.closest('li'),x=grupos(s).find(x=>x.k===li.dataset.k);if(!x)return;li.querySelectorAll('button').forEach(y=>y.disabled=true);
    try{await paquete(x.k,op==='paqmas'?{producto:x.producto,kg:x.kg}:{id:x.ids.at(-1),quitar:true});}
    catch(e){toast(e.code?e.message:'No se guardó. Probá de nuevo.');li.querySelectorAll('button').forEach(y=>y.disabled=false);}
   }
   if(op==='abrir')abrir(b.dataset.abre);
   if(op==='libre')abrir('libre');
   if(op==='nuevoPedido')pedidoNuevo();
   if(op==='chips')hojaChips();
   if(op==='editarPedido'){const p=s.pedidos[b.dataset.id];if(p)hojaPedido(p);}
   if(op==='filtro'){s.filtro=b.dataset.k;O.pintar('feteo');}
   if(op==='verListos'){s.verListos=!s.verListos;O.pintar('feteo');}
   if(op==='puntos')globo(raiz().querySelector('[data-z=globo]').hidden);
   if(op==='ayer')ir(correr(diaVisto(s),-1));
   if(op==='sigue'&&!esHoy(s))ir(correr(diaVisto(s),1));
  }
 });
 window.addEventListener('marcial-permisos',()=>{if(S().leido===undefined){paneles.clear();abierto=null;armado='';hoja?.cerrar(true);borrador=null;ventana?.close();dejar();}});
 let anterior=modo();addEventListener('resize',()=>{const m=modo();if(m===anterior)return;anterior=m;ventana?.close();ventana=null;if(activeTab==='feteo')O.pintar('feteo');});
})();
