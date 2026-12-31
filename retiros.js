/* Ventas y retiros: una sola hoja para anotar en la puerta. Siempre se carga con la fecha de hoy.
   El total sale de la lista de precios y de la bonificación del cliente, y se puede corregir a mano.
   Consultas: dos al abrir y una por cliente. La lista de no cobrados se pide solo al abrirla. */
(()=>{
 'use strict';
 const O=Operacion,{esc,clave,numero,escribir,plata,cant,conMedida}=O;
 const MEDIOS={efectivo:'Efectivo',transferencia:'Transferencia',mixto:'Parte y parte',cuenta:'No cobrado',pagado:'Ya estaba pagado'};
 const BOTONES=[['efectivo','banknote'],['transferencia','smartphone'],['mixto','hand-coins'],['cuenta','clock']];
 const NOMBRE={kg:'el kilo',unidad:'la unidad',caja:'la caja',tira:'la tira'},VENCE=5*60e3;
 let v,r,fo,bonif={},lista={},revision=null,leida=0,sinLista=false,guardando=false,hecho='',hechoId;
 const fichas=new Map();
 const $=s=>r.querySelector(s);
 const nueva=()=>({id:crypto.randomUUID(),cliente:'',pedido:null,items:[],medio:'',total:null,efectivo:null,transferencia:null,escrito:'',espera:null,envio:null});
 const enteros=n=>Math.round(n).toLocaleString('es-AR');

 // ── Qué se cobró y qué falta ──
 const estadoDia=()=>O.estado('retiros');
 const debe=x=>x.anulado_en||x.pagado_antes||x.pago_pedido?0:x.importe==null?null:Math.round((x.importe-x.cobrado)*100)/100;
 function medioDe(x){
  if(x.pagado_antes)return 'pagado';if(!+x.cobrado)return x.pago_pedido?'pagado':'cuenta';
  const ef=x.cobros.some(c=>+c.efectivo),tr=x.cobros.some(c=>+c.transferencia);return ef&&tr?'mixto':ef?'efectivo':'transferencia';
 }
 const etiqueta=x=>{const d=debe(x);return x.anulado_en?'Anulado':d===null?'Falta el importe':d>0?(+x.cobrado?'Debe '+plata(d):'No cobrado'):x.pago_pedido&&!x.pagado_antes&&!+x.cobrado?'Pagado en Pedidos':MEDIOS[medioDe(x)];};

 // ── Precios ──
 async function leerLista(){
  if(Date.now()-leida<VENCE)return;
  try{const x=await O.rpc('retiro_precios',{p_revision:revision});if(!x.igual)lista=x.precios||{};revision=x.revision;leida=Date.now();sinLista=false;}
  catch{sinLista=!revision;}
 }
 function calcular(i){
  const p=prodInfo(i.producto),caja=p?.box||0,m=i.medida,q=i.cantidad,[precio,por,kilo]=lista[i.producto]||[];
  if(!precio)return {falta:'precio'};
  let n=null;
  if(por==='kg')n=m==='kg'?i.peso||q:i.peso;
  else if(por==='caja')n=m==='caja'?q:m==='unidad'&&caja?q/caja:undefined;
  else n=m==='unidad'?q:m==='kg'?(kilo?q:undefined):caja&&p.cajaEn!=='kg'?q*caja:undefined;
  if(n===undefined)return {falta:'precio'};
  const b=bonif[i.producto],aplica=b&&(!b.caja||m==='caja'||m==='unidad'&&caja&&q>=caja&&q%caja===0);
  const fijo=aplica&&b.precio!=null?+b.precio:null,pct=aplica&&fijo==null?+b.pct:0;
  const base={precio:fijo??precio,por,pct,fijo:fijo!=null,porCaja:!!b?.caja&&!aplica};
  return n>0?{...base,importe:Math.round((fijo??precio)*n*(1-pct/100))}:{...base,falta:'peso'};
 }
 const importe=i=>{const c=calcular(i);return c.falta==='precio'?i.manual??null:c.importe??null;};
 const vivos=()=>v.items.filter(i=>!i.fuera);
 function cuenta(){const l=vivos(),n=l.map(importe);return {lista:n.reduce((a,b)=>a+(b||0),0),faltan:l.filter((_,k)=>n[k]==null)};}
 const total=()=>v.total??cuenta().lista;

 // ── Cliente ──
 const fichaDe=n=>(state.clientes||[]).find(c=>clave(c.n)===clave(n));
 const pendientes=()=>(state.pedidos||[]).filter(p=>p.retiro&&p.estado==='Pendiente'&&!p.enCola&&!p.errorCola);
 // Salieron desde Pedidos y acá nadie anotó el cobro. Sale de los pedidos ya cargados, sin consultar.
 function sueltos(){
  const s=estadoDia(),hoy=hoyArg();if(!s.listo)return [];
  const ya=new Set([...s.anotados||[],...(s.ventas||[]).filter(x=>!x.anulado_en).map(x=>x.pedido_id)]);
  return (state.pedidos||[]).filter(p=>p.retiro&&p.estado==='Despachado'&&!String(p.id).startsWith('ret-')&&!ya.has(p.id)&&
   (p.fechaDespacho===s.dia||s.dia===hoy&&s.desde&&!p.pagoConfirmado&&p.fechaDespacho>=s.desde&&p.fechaDespacho>=sumarDias(hoy,-7)&&p.fechaDespacho<hoy)).sort((a,b)=>b.fechaDespacho.localeCompare(a.fechaDespacho)||a.cliente.localeCompare(b.cliente,'es'));
 }
 // Lo que en los pedidos ya no coincide con lo último leído. Si aparece algo nuevo, se vuelve a leer el día.
 function dudas(){
  const s=estadoDia(),mias=new Map((s.ventas||[]).filter(x=>!x.anulado_en).map(x=>[x.pedido_id,x])),ya=new Set(s.anotados||[]),l=[];
  for(const p of state.pedidos||[])if(p.retiro){const x=mias.get(p.id);
   if(x?p.estado!=='Despachado'||p.pagoConfirmado!==!!x.pago_pedido:p.estado==='Despachado'&&p.fechaDespacho===s.dia&&!ya.has(p.id)||p.estado!=='Despachado'&&ya.has(p.id))l.push(p.id+p.estado+p.pagoConfirmado);}
  for(const p of state.papelera||[])if(mias.has(p.id))l.push(p.id);
  return l;
 }
 const paraRetirar=()=>pendientes().filter(p=>(p.fechaEntrega||'')<=hoyArg()).sort((a,b)=>a.cliente.localeCompare(b.cliente,'es'));
 const partes=t=>t.split(' ').filter(Boolean),coincide=(n,ps)=>{const k=clave(n);return ps.every(p=>k.includes(p))};
 function clientes(t){
  const ps=partes(t),con=new Set(pendientes().map(p=>clave(p.cliente)));
  if(!ps.length)return [...new Map(paraRetirar().map(p=>[clave(p.cliente),{v:p.cliente,t:'Tiene un pedido para retirar'}])).values()];
  return (state.clientes||[]).filter(c=>coincide(c.n,ps)).sort((a,b)=>clave(b.n).startsWith(t)-clave(a.n).startsWith(t)).map(c=>({v:c.n,t:con.has(clave(c.n))?'Tiene un pedido para retirar':c.d}));
 }
 function elegirCliente(nombre){
  const f=fichaDe(nombre),n=f?f.n:nombre.trim();
  if(n===v.cliente)return;
  v.cliente=n;$('[name=cliente]').value=n;
  if(v.pedido&&clave(v.pedido.cliente)!==clave(n))soltarPedido();
  bonif={};v.espera=null;v.fallo=false;
  const ped=pendientes().filter(p=>clave(p.cliente)===clave(n));
  if(f||ped.length)leerFicha(n,ped.length===1?ped[0].id:null);
  pintarCliente();pintarItems();
 }
 // Sus acuerdos y, si tiene un pedido, los pesos ya cargados en «Fotos y pesos». Una sola consulta por cliente.
 function leerFicha(n,pedido){
  const g=fichas.get(n);if(g&&(pedido?g.pedido===pedido&&Date.now()-g.t<60e3:Date.now()-g.t<VENCE)){bonif=g.bonif;ponerPesos(g);return;}
  const venta=v;v.fallo=false;
  const esta=venta.espera=Promise.all([O.rpc('retiro_ficha',{p_cliente:n,p_pedido:pedido||null}),leerLista()]).then(([d])=>{const f={t:Date.now(),pedido,...d};fichas.set(n,f);if(v===venta&&v.espera===esta){bonif=f.bonif;ponerPesos(f);}})
   .catch(()=>{if(v===venta&&v.espera===esta)v.fallo=true;}).finally(()=>{if(v===venta&&v.espera===esta){v.espera=null;pintarCliente();pintarItems();}});
 }
 function ponerPesos(f){if(v.pedido&&f.pedido===v.pedido.id)for(const i of v.items)if(i.id&&!i.tocado&&f.pesos?.[i.id])i.peso=+f.pesos[i.id];}
 function pintarCliente(){
  const f=v.cliente&&fichaDe(v.cliente),ped=v.cliente&&!v.pedido?pendientes().filter(p=>clave(p.cliente)===clave(v.cliente)):[],n=Object.keys(bonif).length;
  $('[data-z=cliente]').innerHTML=(v.cliente?'<p class="vr-ficha">'+(f?mIco('check','ico-sm')+'<span>'+esc(f.d||'Con ficha')+'</span>'+(v.espera?'<em>Buscando…</em>':n?'<em>Con bonificación</em>':''):'<span>Sin ficha: queda anotado el nombre.</span>')+'</p>':'')+
   (v.fallo?'<div class="vr-aviso"><span>No se pudieron leer sus precios.</span><button type="button" data-op="bonif">Reintentar</button></div>':'')+
   ped.map(p=>'<button type="button" class="vr-pedido" data-op="pedido" data-id="'+esc(p.id)+'"><span><b>Tiene un pedido para retirar</b><small>'+esc(p.items.map(i=>i.prod).join(', '))+'</small></span><strong>Cargar</strong></button>').join('')+
   (v.pedido?'<p class="vr-ficha vr-del"><span>'+(v.suelto?'Salió desde Pedidos el '+esc(fmtDate(v.pedido.fechaDespacho))+'. Se anota en ese día.':'Pedido para el '+esc(fmtDate(v.pedido.fechaEntrega))+' cargado')+'</span><button type="button" data-op="soltar">Quitar</button></p>':'');
  $('.vr-limpiar').hidden=!$('[name=cliente]').value;
  // Lo que más lleva, a un toque.
  const suele=new Map();
  if(v.cliente&&!v.pedido)for(const p of state.pedidos||[])if(clave(p.cliente)===clave(v.cliente)&&!/^Cancel/.test(p.estado))for(const i of p.items){const x=suele.get(i.prod)||{n:0,m:medidaDe(prodInfo(i.prod),false,i.unidades)};x.n++;suele.set(i.prod,x);}
  const l=[...suele].filter(([p])=>prodInfo(p)?.act&&!vivos().some(i=>i.producto===p)).sort((a,b)=>b[1].n-a[1].n).slice(0,4);
  $('[data-z=suele]').innerHTML=l.length?'<span>Suele llevar</span>'+l.map(([p,x])=>'<button type="button" data-op="sumar" data-v="'+esc(p)+'" data-m="'+esc(x.m)+'">'+mIco('plus','ico-sm')+esc(p)+'</button>').join(''):'';
 }
 const olvidarHecho=()=>{hecho='';$('.vr-hecho').hidden=true;};
 function cargarPedido(p){
  olvidarHecho();
  const suelto=p.estado==='Despachado';
  Object.assign(v,{pedido:p,suelto,total:null,efectivo:null,transferencia:null,escrito:'',medio:p.pagoConfirmado?'pagado':'',cliente:p.cliente,fallo:false,espera:null});$('[name=cliente]').value=p.cliente;bonif={};
  // Despachado con novedades: se cobra lo que salió de verdad.
  v.items=p.items.map(i=>{const q=suelto?itemEntregaInfo(i).entregada??Number(i.qty):Number(i.qty);return {id:i.id,pedido:i.qty,producto:i.prod,cantidad:q||1,fuera:!q,medida:medidaDe(prodInfo(i.prod),i.fetear,i.unidades)||'unidad',peso:null};});
  leerFicha(fichaDe(p.cliente)?.n||p.cliente,p.id);
  pintar();
 }
 function soltarPedido(){v.pedido=null;v.suelto=false;v.items=v.items.filter(i=>!i.id);v.medio='';v.total=null;pintar();}

 // ── Productos ──
 const medidasProd=n=>{const l=medidasDe(prodInfo(n)).filter(m=>O.MEDIDAS.includes(m));return l.length?l:['unidad']};
 const productosCon=t=>{const ps=partes(t);return O.productos().filter(p=>coincide(p.n,ps)).sort((a,b)=>clave(b.n).startsWith(t)-clave(a.n).startsWith(t)).map(p=>{const x=lista[p.n];return {v:p.n,t:x?'$ '+enteros(x[0])+' '+NOMBRE[x[1]]:''}});};
 function sumar(n,m){
  const ya=v.items.find(i=>i.producto===n&&(!m||i.medida===m));
  if(ya){if(ya.fuera){ya.fuera=false;ya.cantidad=1;}else ya.cantidad=Math.round(((ya.cantidad||0)+1)*1000)/1000;}
  else{const ms=medidasProd(n);v.items.push({producto:n,cantidad:1,medida:ms.includes(m)?m:ms[0],peso:null,nuevo:true});}
  v.total=null;olvidarHecho();pintarItems();pintarCliente();
 }
 function pintarItems(){
  $('[data-z=items]').innerHTML=v.items.map((i,k)=>{
   if(i.fuera)return '';
   const ms=i.id?[i.medida]:medidasProd(i.producto),nuevo=i.nuevo;i.nuevo=false;
   return '<li data-k="'+k+'"'+(nuevo?' class="vr-entra"':'')+'><div class="vr-arriba"><b>'+esc(i.producto)+'</b><strong data-n="importe"></strong><button type="button" class="vr-x" data-op="quitar" aria-label="Quitar '+esc(i.producto)+'">'+mIco('x','ico-sm')+'</button></div>'+
    '<div class="vr-fila"><div class="vr-cant"><button type="button" data-op="menos" aria-label="Menos">'+mIco('minus','ico-sm')+'</button><input data-c="cantidad" inputmode="decimal" autocomplete="off" aria-label="Cantidad de '+esc(i.producto)+'" value="'+escribir(i.cantidad)+'"><button type="button" data-op="mas" aria-label="Más">'+mIco('plus','ico-sm')+'</button></div>'+
    (ms.length>1?'<div class="vr-medidas" role="group" aria-label="Medida">'+ms.map(m=>'<button type="button" data-op="medida" data-v="'+m+'" aria-label="'+m+'" aria-pressed="'+(m===i.medida)+'">'+(m==='unidad'?'un.':m)+'</button>').join('')+'</div>':'<span class="vr-medida">'+esc(i.medida)+'</span>')+
    '<label class="vr-dato" data-n="peso" hidden><span>Peso total</span><input data-c="peso" inputmode="decimal" autocomplete="off" placeholder="0" value="'+escribir(i.peso)+'"><i>kg</i></label>'+
    '<label class="vr-dato" data-n="manual" hidden><span>Importe</span><i>$</i><input data-c="manual" inputmode="decimal" autocomplete="off" placeholder="0" value="'+escribir(i.manual)+'"></label></div><small data-n="nota"></small></li>';
  }).join('');
  montos();
 }
 // Solo números: no toca los campos donde se está escribiendo.
 function montos(){
  const c0=cuenta();
  r.querySelectorAll('[data-z=items]>li').forEach(li=>{
   const i=v.items[li.dataset.k],c=calcular(i),n=importe(i),q=s=>li.querySelector('[data-n='+s+']');
   q('importe').textContent=n==null?'':plata(n);
   q('peso').hidden=!(c.por==='kg'&&(i.medida!=='kg'||i.peso));q('manual').hidden=c.falta!=='precio';
   q('nota').innerHTML=c.falta==='precio'?(revision&&!sinLista?'Sin precio en la lista.':''):esc('$ '+enteros(c.precio)+' '+NOMBRE[c.por])+(c.fijo?' · <em>precio acordado</em>':c.pct?' · <em>'+(c.pct>0?'−':'+')+cant(Math.abs(c.pct))+' % bonificación</em>':c.porCaja?' · bonificación solo por caja':'')+(i.id&&i.cantidad!==+i.pedido?' · pidió '+cant(i.pedido):'');
  });
  const t=$('[name=total]');if(document.activeElement!==t||v.total==null)t.value=total()?escribirPlata(total()):'';
  const falta=c0.faltan.length,peso=c0.faltan.some(i=>calcular(i).falta==='peso');
  $('[data-z=lista]').innerHTML=v.total!=null&&c0.lista&&v.total!==c0.lista?'Según la lista: '+plata(c0.lista)+(falta?' (incompleto)':'')+' <button type="button" data-op="volver">Usar</button>':
   falta?(peso?'Falta el peso':'Falta el importe')+' de '+(falta===1?esc(c0.faltan[0].producto):falta+' productos'):sinLista?'No se pudo leer la lista de precios. Escribí el total.':'';
  pintarCobro();
 }
 const escribirPlata=n=>Number(n).toLocaleString('es-AR',{maximumFractionDigits:2});
 // «Parte y parte»: lo que no se escribe en ninguno de los dos queda debiendo.
 const partido=()=>[v.efectivo||0,v.transferencia||0],resta=()=>Math.round((total()-partido()[0]-partido()[1])*100)/100;
 function pintarCobro(){
  const p=v.medio==='pagado',m=v.medio==='mixto';
  $('.vr-medios').hidden=p;$('[data-z=pagado]').hidden=!p;$('.vr-total').hidden=p;$('[data-z=partes]').hidden=!m;$('[data-op=repagar]').hidden=!v.suelto;
  r.querySelectorAll('[data-op=medio]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===v.medio));
  $('.vr-total span').textContent=v.medio==='cuenta'?'Queda debiendo':m?'Total de la venta':'Total a cobrar';
  // Mientras se escribió uno solo, el otro sigue al total.
  if(m&&['efectivo','transferencia'].includes(v.escrito)&&v[v.escrito]>=0){const o=v.escrito==='efectivo'?'transferencia':'efectivo';v[o]=Math.max(0,Math.round((total()-(v[v.escrito]||0))*100)/100)||null;}
  if(m){for(const k of ['efectivo','transferencia']){const x=$('[name=p-'+k+']');if(document.activeElement!==x)x.value=v[k]?escribirPlata(v[k]):'';}
   const d=resta();$('[data-z=resta]').textContent=!(partido()[0]+partido()[1])?'Escribí cuánto dio en cada uno.':d>0?'Queda debiendo '+plata(d):d<0?'Se pasa '+plata(-d)+' del total.':v.total==null&&cuenta().faltan.length?'':'Total completo.';$('[data-z=resta]').className='vr-resta'+(d<0?' vr-mal':d===0?' vr-bien':'');}
  const g=$('.vr-guardar');g.dataset.medio=v.medio;g.disabled=guardando;
  g.textContent=guardando?'Guardando…':v.envio?'Reintentar':'Guardar'+(v.medio&&v.medio!=='pagado'&&total()?' · '+plata(total()):'');
  for(const s of ['.vr-carga','.vr-cobro'])$(s).inert=guardando||!!v.envio;
 }
 const error=(t,repetida)=>{$('.vr-error').textContent=t||'';$('[data-op=repetir]').hidden=!repetida;};

 // ── Guardar ──
 function revisar(){
  const mal=(t,s)=>{throw Object.assign(Error(t),{campo:s})};
  const c=$('[name=cliente]').value;if(clave(c)!==clave(v.cliente))elegirCliente(c);
  if(!v.cliente)mal('Falta el nombre del cliente.','[name=cliente]');
  const l=vivos();if(!l.length)mal('Falta anotar qué lleva.','[name=producto]');
  for(const i of l)if(!(i.cantidad>0))mal('Revisá la cantidad de '+i.producto+'.','li[data-k="'+v.items.indexOf(i)+'"] [data-c=cantidad]');
  if(!v.medio)mal('Tocá cómo pagó.');
  if(v.total!=null&&!(v.total>=0))mal('Revisá el total.','[name=total]');
  const f=cuenta().faltan;
  // Sin cobrar se puede dejar el importe para después; cobrado, no.
  if(['efectivo','transferencia','mixto'].includes(v.medio)){
   if(v.total==null&&f.length)mal('Falta '+(calcular(f[0]).falta==='peso'?'el peso':'el importe')+' de '+f[0].producto+', o escribí el total.','li[data-k="'+v.items.indexOf(f[0])+'"] .vr-dato:not([hidden]) input');
   if(!(total()>0))mal('Escribí cuánto se cobró.','[name=total]');
   if(v.medio==='mixto'){if(partido().some(Number.isNaN)||!(partido()[0]+partido()[1]>0))mal('Escribí cuánto dio en efectivo y cuánto por transferencia.','[name=p-efectivo]');if(resta()<0)mal('Lo cobrado es más que el total.','[name=p-efectivo]');}
  }
 }
 async function guardar(){
  if(guardando)return;error('');
  const venta=v,quien=state.who;
  try{
   if(!v.envio){
    if(v.espera)await v.espera;if(venta!==v)return;
    if(v.fallo){v.fallo=false;error('No se pudieron leer sus precios. Tocá Guardar otra vez para seguir con el precio de lista.');return;}
    revisar();
   }
   guardando=true;pintarCobro();
   if(!v.envio){
    const c=cuenta(),falta=v.total==null&&c.faltan.length,fotos=await fo.subir();
    const [ef,tr]=v.medio==='efectivo'?[total(),0]:v.medio==='transferencia'?[0,total()]:v.medio==='mixto'?partido():[0,0],pagado=v.medio==='pagado';
    v.envio={p:{id:v.id,pedido:v.pedido?.id||null,cliente:v.cliente,pagado_antes:pagado,importe:pagado||falta?null:total(),efectivo:ef,transferencia:tr,calculado:c.faltan.length?null:c.lista,nota:$('[name=nota]').value,fotos,...(v.repetir?{repetir:true}:{}),
     items:v.items.filter(i=>i.id||!i.fuera).map(i=>{const x=calcular(i);return {...(i.id?{id:i.id,pedido:i.pedido}:{}),producto:i.producto,cantidad:i.fuera?0:i.cantidad,medida:i.medida,
      ...(i.fuera?{}:{peso:x.por==='kg'?i.peso:null,precio:x.precio??null,por:x.por??null,bonif:x.pct||null,importe:importe(i)})}})}};
   }
   const x=await O.guardar('retiros','Venta de '+v.cliente,'retiro_registrar',v.envio);
   if(quien!==state.who)return;
   listo(x);
  }catch(e){
   if(quien!==state.who||venta!==v)return;
   guardando=false;if(!e.incierto)v.envio=null;
   pintarCobro();error(e.message||'No se pudo guardar.',e.code==='MR001');
   if(e.campo){const c=$(e.campo);c?.focus();c?.scrollIntoView({block:'center',behavior:'smooth'});}
  }
 }
 function listo(x){
  const s=estadoDia();guardando=false;
  // Se suma a lo que ya está en pantalla: guardar no vuelve a consultar el día.
  if(s.ventas){
   if(s.dia===x.dia)s.ventas=[x,...s.ventas.filter(y=>y.id!==x.id)];
   if(!x.sin_pedido)s.anotados=[...s.anotados||[],x.pedido_id];s.desde||=x.dia;
   const d=debe(x);if(d!==0&&s.deben){s.deben={n:s.deben.n+1,total:+s.deben.total+(d||0),sin_importe:s.deben.sin_importe+(d===null?1:0)};if(s.lista)s.lista=[...s.lista,x];}
  }
  const p=(state.pedidos||[]).find(p=>p.id===x.pedido_id);if(p){p.estado='Despachado';p.fechaDespacho=x.dia;p.pagoConfirmado=!!x.pago_pedido;}
  s.dudas=dudas();traerPedidos();
  const m=medioDe(x),d=debe(x);hechoId=x.id;hecho='<b>'+esc(x.cliente)+'</b> · '+(m==='pagado'?'ya estaba pagado':(+x.importe?plata(x.importe)+' · ':'')+(d&&+x.cobrado?'queda debiendo '+plata(d):d===null?'falta el importe':MEDIOS[m].toLowerCase()));
  limpiar();r.scrollIntoView({block:'start'});scrollTo({top:0,behavior:'smooth'});
 }
 // Si el aviso en vivo está conectado, los pedidos se actualizan solos.
 const traerPedidos=()=>{if(!sb.getChannels().some(c=>/pedidos-cambios/.test(c.topic)&&c.state==='joined'))reload();};
 function limpiar(){
  v=nueva();bonif={};guardando=false;r.querySelectorAll('.vr-hoja input:not([type=file]),textarea').forEach(i=>i.value='');
  $('.vr-extra').open=false;const caja=document.createElement('div');$('[data-z=fotos]').replaceChildren(caja);fo=O.fotos(caja,'retiro',v.id,[],{camara:true});
  error('');pintar();
 }

 // ── No cobrados y cargados ──
 const horaDe=t=>new Date(t).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
 const lineas=x=>x.detalle.map(i=>esc(conMedida(i.cantidad,i.medida))+' '+esc(i.producto)+(i.peso?' ('+cant(i.peso)+' kg)':'')).join('<br>');
 const puedeAnular=()=>PuestosMarcial.accion('retiros.anular');
 function venta(x,conDia){
  const d=debe(x),chip=x.anulado_en?'':d===null||d>0?'cuenta':medioDe(x),cobrada=!x.anulado_en&&!x.pagado_antes&&x.importe!=null&&+x.cobrado>=+x.importe;
  return '<article class="vr-venta'+(x.anulado_en?' vr-anulada':'')+'"><div class="vr-arriba"><b>'+esc(x.cliente)+'</b><strong>'+(+x.importe?plata(x.importe):'')+'</strong></div><p>'+lineas(x)+'</p>'+(x.nota?'<p class="vr-nota">'+esc(x.nota)+'</p>':'')+
   (x.calculado!=null&&x.importe!=null&&!x.pagado_antes&&+x.calculado!==+x.importe?'<p class="vr-nota">Según la lista eran '+plata(x.calculado)+'</p>':'')+
   (cobrada&&x.pago_pedido===false?'<p class="vr-aviso">En Pedidos figura sin pagar. Marcalo ahí si está bien cobrado.</p>':'')+
   (x.cobros.length>1||x.cobros.length&&d!==0?'<ul class="vr-cobros">'+x.cobros.map(c=>'<li><span>'+(+c.efectivo?plata(c.efectivo)+' efectivo':'')+(+c.efectivo&&+c.transferencia?' y ':'')+(+c.transferencia?plata(c.transferencia)+' transferencia':'')+'<small>'+fmtDate(c.dia).slice(0,5)+' · '+esc(c.autor)+'</small></span>'+(!x.anulado_en&&puedeAnular()?'<button type="button" data-op="anular-cobro" data-id="'+x.id+'" data-c="'+c.id+'">Anular</button>':'')+'</li>').join('')+'</ul>':'')+
   '<div class="vr-pie"><span class="vr-chip vr-'+chip+'">'+etiqueta(x)+'</span><small>'+esc(x.autor)+' · '+(conDia?fmtDate(x.dia).slice(0,5):horaDe(x.creado_en))+(x.anulado_en?' · '+esc(x.motivo):'')+'</small>'+
   (x.fotos?.length?'<button type="button" data-op="fotos" data-id="'+x.id+'">Ver foto</button>':'')+(d===null||d>0?'<button type="button" class="vr-cobrar" data-op="cobrar" data-id="'+x.id+'">Cobrar</button>':'')+(!x.anulado_en&&!conDia&&puedeAnular()?'<button type="button" data-op="anular" data-id="'+x.id+'">Anular</button>':'')+'</div></article>';
 }
 const paraCargar=(p,texto,boton)=>'<button type="button" class="vr-pedido" data-op="pedido" data-id="'+esc(p.id)+'"><span><b>'+esc(p.cliente)+'</b><small>'+esc(texto)+'</small></span><strong>'+boton+'</strong></button>';
 function pintarDia(){
  const s=estadoDia(),esHoy=s.dia===hoyArg(),l=s.ventas||[],ok=l.filter(x=>!x.anulado_en),pend=esHoy?paraRetirar():[],sin=sueltos(),otros=s.cobros||[];
  const plataDia=k=>[...ok.flatMap(x=>x.cobros.filter(c=>c.dia===s.dia)),...otros].reduce((n,c)=>n+ +c[k],0),deben=ok.reduce((n,x)=>n+(debe(x)||0),0);
  const nombres=p=>p.items.map(i=>i.prod).join(', ');
  $('.vr-dia:not(.vr-deben) summary').innerHTML='<b>Cargados '+(esHoy?'hoy':'el '+esc(fmtDate(s.dia)))+'</b><i>'+ok.length+'</i>'+(sin.length?'<span class="vr-chip vr-cuenta">'+sin.length+' sin anotar</span>':'')+mIco('chevron-down','ico-sm');
  $('[data-z=dia]').innerHTML='<div class="vr-nav"><button type="button" data-op="ayer" aria-label="Día anterior">'+mIco('chevron-left')+'</button><span>'+(esHoy?'Hoy':esc(fmtDate(s.dia)))+'</span><button type="button" data-op="sigue" aria-label="Día siguiente"'+(esHoy?' disabled':'')+'>'+mIco('chevron-right')+'</button></div>'+
   (ok.length||otros.length?'<div class="vr-sumas"><div class="vr-efectivo"><span>Efectivo</span><b>'+plata(plataDia('efectivo'))+'</b></div><div class="vr-transferencia"><span>Transferencia</span><b>'+plata(plataDia('transferencia'))+'</b></div><div class="vr-cuenta"><span>Quedó debiendo</span><b>'+plata(deben)+'</b></div></div>':'')+
   (sin.length?'<h3>Salieron desde Pedidos</h3><p class="vr-explica">Acá todavía no se anotó cómo pagaron.</p>'+sin.map(p=>paraCargar(p,(p.fechaDespacho===s.dia?'':'Salió el '+fmtDate(p.fechaDespacho).slice(0,5)+' · ')+(p.pagoConfirmado?'Figura pagado · ':'')+nombres(p),'Anotar cobro')).join(''):'')+
   (pend.length?'<h3>Faltan retirar</h3>'+pend.map(p=>paraCargar(p,nombres(p),'Cargar')).join(''):'')+
   (otros.length?'<h3>Cobros de ventas anteriores</h3>'+otros.map(c=>'<p class="vr-otro"><span><b>'+esc(c.cliente)+'</b><small>Venta del '+fmtDate(c.venta_dia).slice(0,5)+' · '+esc(c.autor)+' '+horaDe(c.creado_en)+'</small></span><strong>'+plata(+c.efectivo+ +c.transferencia)+'<small>'+(+c.efectivo&&+c.transferencia?'parte y parte':+c.efectivo?'efectivo':'transferencia')+'</small></strong></p>').join(''):'')+
   (l.length&&(sin.length||pend.length||otros.length)?'<h3>Ya cargados</h3>':'')+(l.map(x=>venta(x)).join('')||(pend.length||sin.length||otros.length?'':O.vacio(s.listo?'Todavía no hay nada cargado.':'Cargando…')));
  const d=s.deben||{n:0},caja=$('.vr-deben');caja.hidden=!d.n&&!s.lista?.length;
  caja.querySelector('summary').innerHTML='<b>No cobrados</b><i>'+d.n+'</i>'+(+d.total?'<span class="vr-chip vr-cuenta">'+plata(d.total)+'</span>':'')+mIco('chevron-down','ico-sm');
  $('[data-z=deben]').innerHTML=s.lista?s.lista.map(x=>venta(x,true)).join('')||O.vacio('Nadie debe nada.'):O.vacio('Cargando…');
 }
 async function leerDeben(){const s=estadoDia();try{s.lista=await O.rpc('retiros_deben');}catch(e){toast('No se pudo leer quién debe. Volvé a abrir la lista.');}pintarDia();}
 const releer=()=>{O.cargar('retiros');if(estadoDia().lista)leerDeben();traerPedidos();};

 // Cobrar lo que se debe, entero o en partes. Si faltaba un peso, se completa acá.
 function cobrar(x){
  const id=crypto.randomUUID(),falta=x.importe==null?x.detalle.map((i,n)=>({...i,n})).filter(i=>i.importe==null):[],conocido=x.detalle.reduce((n,i)=>n+(+i.importe||0),0),porPeso=i=>i.por==='kg'&&i.precio;
  const f0=O.formulario({titulo:'Cobrar a '+x.cliente,texto:'Guardar cobro',html:'<p>'+lineas(x)+'<br><small>Venta del '+fmtDate(x.dia)+'</small></p>'+
   (x.importe==null?falta.map(i=>O.campo(porPeso(i)?'Peso de '+esc(i.producto)+' (kg)':'Importe de '+esc(i.producto),'<input name="f'+i.n+'" inputmode="decimal" placeholder="0">')).join('')+O.campo('Total de la venta','<input name="importe" inputmode="decimal" placeholder="$ 0">'):
    '<p class="vr-debe"><span>'+(+x.cobrado?'Le queda por pagar':'Debe')+'</span><b>'+plata(debe(x))+'</b></p>')+
   '<div class="op-medios">'+[['efectivo','Efectivo'],['transferencia','Transferencia'],['mixto','Parte y parte'],...(x.importe==null?[['no','Todavía no pagó']]:[])].map(([k,t])=>'<label><input type="radio" name="medio" value="'+k+'"><span>'+t+'</span></label>').join('')+'</div>'+
   '<div data-uno hidden>'+O.campo('Cuánto pagó','<input name="monto" inputmode="decimal" placeholder="$ 0">')+'</div><div class="op-dos" data-dos hidden>'+O.campo('Efectivo','<input name="ef" inputmode="decimal" placeholder="$ 0">')+O.campo('Transferencia','<input name="tr" inputmode="decimal" placeholder="$ 0">')+'</div><p class="op-merma" data-queda role="status"></p>',
   async enviar(f){
    const m=f.medio.value,[ef,tr]=pagos(),t=importeTotal();
    if(x.importe==null&&!(t>0))throw Error('Completá el peso o escribí el total de la venta.');
    if(!m)throw Error('Elegí cómo pagó.');
    if(m!=='no'&&!(ef+tr>0))throw Error('Escribí cuánto pagó.');if(ef+tr>t-x.cobrado+.001)throw Error('Es más de lo que debe.');
    await O.guardar('retiros','Cobro de '+x.cliente,'retiro_cobrar',{p:{id,retiro:x.id,efectivo:ef,transferencia:tr,...(x.importe==null?{importe:t,detalle:falta.map(i=>{const n=numero(f['f'+i.n].value,!porPeso(i));return n>0?{n:i.n,...(porPeso(i)?{peso:n,importe:valor(i,n)}:{importe:n})}:null}).filter(Boolean)}:{})}});
    releer();
   }}),f=f0.f;
  const valor=(i,kg)=>Math.round(i.precio*kg*(1-(i.bonif||0)/100));
  const importeTotal=()=>x.importe!=null?+x.importe:numero(f.importe.value,true)||0;
  const pagos=()=>{const m=f.medio.value,n=k=>numero(f[k].value,true)||0;return m==='efectivo'?[n('monto'),0]:m==='transferencia'?[0,n('monto')]:m==='mixto'?[n('ef'),n('tr')]:[0,0];};
  let aMano=false,parcial=false;
  const ver=e=>{
   const quien=e?.target.name||'';if(quien==='importe')aMano=true;if(quien==='monto')parcial=true;
   if(/^f\d/.test(quien)&&!aMano){let t=conocido;for(const i of falta){const n=numero(f['f'+i.n].value,!porPeso(i));if(!(n>0)){t=0;break;}t+=porPeso(i)?valor(i,n):n;}f.importe.value=t?escribirPlata(t):'';}
   const m=f.medio.value,t=importeTotal()-x.cobrado;f.querySelector('[data-uno]').hidden=!['efectivo','transferencia'].includes(m);f.querySelector('[data-dos]').hidden=m!=='mixto';
   if(!parcial&&quien!=='monto')f.monto.value=t>0?escribirPlata(t):'';
   const [ef,tr]=pagos(),d=Math.round((t-ef-tr)*100)/100;f.querySelector('[data-queda]').textContent=!m||!(t>0)?'':m==='no'?'Queda debiendo '+plata(t):d>0?'Queda debiendo '+plata(d):d<0?'Es más de lo que debe.':'Queda al día.';
  };
  f.addEventListener('input',ver);f.addEventListener('change',ver);ver();
 }
 // ── Hoja ──
 function armar(raiz){
  raiz.innerHTML='<section class="vr"><div data-z="aviso"></div><div class="vr-titulo"><h2>Venta o retiro</h2><span data-z="fecha"></span></div><p class="vr-hecho" role="status" hidden></p>'+
   '<div class="vr-hoja"><div class="vr-carga">'+
    '<div class="vr-campo op-campo"><label><span>Cliente</span><input name="cliente" autocapitalize="words" enterkeyhint="next" placeholder="Nombre"></label><button type="button" class="vr-limpiar" data-op="borrar" aria-label="Borrar cliente" hidden>'+mIco('x','ico-sm')+'</button></div><div data-z="cliente"></div>'+
    '<h3>Qué lleva</h3><ul data-z="items"></ul><div class="vr-suele" data-z="suele"></div><div class="vr-campo op-campo vr-buscar"><label>'+mIco('plus')+'<input name="producto" aria-label="Agregar producto" placeholder="Agregar producto"></label></div></div>'+
   '<div class="vr-lado"><div class="vr-cobro"><h3>Cobro</h3><div class="vr-medios">'+BOTONES.map(([m,i])=>'<button type="button" class="vr-'+m+'" data-op="medio" data-v="'+m+'" aria-pressed="false">'+mIco(i)+'<span>'+MEDIOS[m]+'</span></button>').join('')+'</div><p class="vr-pagado" data-z="pagado" hidden>'+mIco('check')+' Ya está pagado <button type="button" data-op="repagar" hidden>Anotar cómo pagó</button></p>'+
    '<label class="vr-total"><span>Total a cobrar</span><div><i>$</i><input name="total" inputmode="decimal" autocomplete="off" placeholder="0"></div></label><p class="vr-lista" data-z="lista" aria-live="polite"></p>'+
    '<div class="vr-partes" data-z="partes" hidden>'+['efectivo','transferencia'].map(k=>'<label class="vr-'+k+'"><span>'+MEDIOS[k]+'</span><div><i>$</i><input name="p-'+k+'" inputmode="decimal" autocomplete="off" placeholder="0"></div></label>').join('')+'<p data-z="resta" class="vr-resta" aria-live="polite"></p></div>'+
    '<details class="vr-extra"><summary>'+mIco('notebook-pen','ico-sm')+'Observaciones'+mIco('chevron-down','ico-sm')+'</summary><textarea name="nota" maxlength="400" rows="2" aria-label="Observaciones"></textarea><div data-z="fotos"></div></details></div>'+
   '<div class="vr-final"><p class="vr-error" role="alert"></p><button type="button" class="vr-repetir" data-op="repetir" hidden>Es otra venta: guardar igual</button><button type="button" class="vr-guardar" data-op="guardar">Guardar</button></div></div></div>'+
   '<details class="vr-dia vr-deben" hidden><summary></summary><div data-z="deben"></div></details><details class="vr-dia"><summary></summary><div data-z="dia"></div></details></section>';
  r=raiz.firstChild;v=nueva();
  const cli=$('[name=cliente]'),pro=$('[name=producto]');
  O.buscador(cli,clientes,n=>{elegirCliente(n||cli.value);const p=pendientes().some(p=>clave(p.cliente)===clave(v.cliente));p?cli.blur():pro.focus();},{libre:true});
  cli.addEventListener('input',()=>{$('.vr-limpiar').hidden=!cli.value;olvidarHecho();error('');});
  cli.addEventListener('change',()=>{if(cli.value.trim()!==v.cliente)elegirCliente(cli.value)});
  O.buscador(pro,productosCon,n=>{pro.value='';if(!n)return;sumar(n);const li=$('[data-z=items]').querySelector('li:last-child');const d=li?.querySelector('.vr-dato:not([hidden]) input');if(d)d.focus();else pro.blur();});
  pro.addEventListener('change',e=>{e.stopPropagation()});
  r.addEventListener('input',e=>{
   const c=e.target.dataset.c;
   if(c){const i=v.items[e.target.closest('li').dataset.k];i[c]=numero(e.target.value,c==='manual')??(c==='cantidad'?NaN:null);if(Number.isNaN(i[c])&&c!=='cantidad')i[c]=null;
    // Cambiar la cantidad de algo por kilo deja sin efecto el peso que venía cargado.
    if(c==='peso')i.tocado=true;if(c==='cantidad'&&i.medida==='kg'&&i.peso){i.peso=null;i.tocado=true;}v.total=null;error('');montos();}
   if(e.target.name==='total'){v.total=numero(e.target.value,true);error('');montos();}
   const k=/^p-(.+)/.exec(e.target.name)?.[1];
   if(k){v[k]=numero(e.target.value,true);v.escrito=!v.escrito||v.escrito===k?k:'los dos';error('');pintarCobro();}
  });
  r.addEventListener('focusin',e=>{if(e.target.matches('.vr-cant input,.vr-dato input,.vr-partes input,[name=total]'))e.target.select()});
  r.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('.vr-cant input,.vr-dato input,.vr-partes input,[name=total]'))e.target.blur()});
  $('.vr-deben').addEventListener('toggle',()=>{if($('.vr-deben').open)leerDeben()});
  limpiar();
 }
 function pintar(){
  const s=O.estado('retiros'),error=s.falloDia;
  $('[data-z=fecha]').textContent=new Date(hoyArg()+'T12:00:00').toLocaleDateString('es-AR',{weekday:'long',day:'numeric',month:'long'});
  $('[data-z=aviso]').innerHTML=v.envio?'':O.avisoPendiente('retiros')+(error?'<div class="op-aviso" role="alert"><span>'+esc(error)+'</span>'+O.boton('actualizar','Reintentar')+'</div>':'');
  // Si esa venta se anuló después (acá o desde Pedidos), el tilde verde ya no corresponde.
  if(hecho&&s.ventas?.some(x=>x.id===hechoId&&x.anulado_en))hecho='';
  $('.vr-hecho').hidden=!hecho;if(hecho&&$('.vr-hecho').dataset.t!==v.id){$('.vr-hecho').dataset.t=v.id;$('.vr-hecho').innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11"/><path d="M7 12.5l3.4 3.4L17 9" pathLength="1"/></svg><span>'+hecho+'</span>';}
  pintarCliente();pintarItems();pintarDia();
 }
 let duenio=null;
 O.registrar('retiros',{
  async leer(s){
   const hoy=hoyArg();if(s.hoy!==hoy){s.hoy=hoy;s.dia=hoy;s.ventas=null;}
   const [l]=await Promise.all([O.rpc('retiros_leer',{p_dia:s.dia}),leerLista()]);return {...l,dudas:null};
  },
  dibujar(raiz,s,m){
   if(s.hoy!==hoyArg()&&!s.dia){s.hoy=s.dia=hoyArg();}
   if(!r||!raiz.contains(r)||duenio!==state.who){duenio=state.who;hecho='';fichas.clear();leida=0;armar(raiz);}
   s.falloDia=m.error;if(s.listo)s.dudas??=dudas();pintar();
  },
  async accion(op,b){
   const s=O.estado('retiros'),li=b.closest('li'),i=li&&v.items[li.dataset.k],x=[...s.ventas||[],...s.lista||[]].find(x=>x.id===b.dataset.id);
   if(guardando||v.envio&&op!=='guardar')return;
   if(op==='guardar')return guardar();
   if(op==='repetir'){v.repetir=true;await guardar();v.repetir=false;return;}
   if(op==='medio'){v.medio=b.dataset.v;error('');montos();if(v.medio==='mixto')$('[name=p-efectivo]').focus();}
   if(op==='repagar'){v.medio='';montos();}
   if(op==='sumar')sumar(b.dataset.v,b.dataset.m);
   if(op==='volver'){v.total=null;montos();}
   if(op==='bonif'){leerFicha(fichaDe(v.cliente)?.n||v.cliente,v.pedido?.id);pintarCliente();}
   if(op==='borrar'){$('[name=cliente]').value='';elegirCliente('');$('[name=cliente]').focus();}
   if(op==='soltar')soltarPedido();
   if(op==='pedido'){const p=[...pendientes(),...sueltos()].find(p=>String(p.id)===b.dataset.id);if(!p)return toast('Ese pedido ya se anotó');
    if(vivos().length&&v.pedido!==p&&!confirm('¿Reemplazar lo que ya anotaste por este pedido?'))return;cargarPedido(p);r.scrollIntoView({block:'start',behavior:'smooth'});}
   if(i){
    if(op==='mas'||op==='menos'){const n=(i.cantidad||0)+(op==='mas'?1:-1);if(n<=0)return;i.cantidad=Math.round(n*1000)/1000;if(i.medida==='kg'&&i.peso){i.peso=null;i.tocado=true;}li.querySelector('[data-c=cantidad]').value=escribir(i.cantidad);v.total=null;montos();}
    if(op==='medida'&&i.medida!==b.dataset.v){i.medida=b.dataset.v;i.manual=null;v.total=null;pintarItems();}
    if(op==='quitar'){if(i.id)i.fuera=true;else v.items.splice(v.items.indexOf(i),1);v.total=null;pintarItems();pintarCliente();}
   }
   if(op==='ayer'||op==='sigue'){const d=sumarDias(s.dia,op==='ayer'?-1:1);if(d>hoyArg())return;s.dia=d;s.ventas=s.cobros=null;s.listo=false;pintarDia();O.cargar('retiros');}
   if(op==='fotos'&&x)O.verFotos(x.fotos,x.cliente,b);
   if(op==='cobrar'&&x)cobrar(x);
   const anular=(titulo,html,fn,args)=>O.formulario({titulo,texto:'Anular',html:html+O.campo('Motivo','<input name="motivo" maxlength="200">'),async enviar(f){if(!f.motivo.value.trim())throw Error('Escribí el motivo.');await O.rpc(fn,{...args,p_motivo:f.motivo.value});releer();}});
   if(op==='anular'&&x)anular('Anular','<p>'+(x.sin_pedido?'La venta de '+esc(x.cliente)+' pasa a la papelera de pedidos.':'El pedido de '+esc(x.cliente)+' vuelve a como estaba antes de cargarlo acá.')+(+x.cobrado?' Lo cobrado deja de contar.':'')+'</p>','retiro_anular',{p_id:x.id});
   if(op==='anular-cobro'&&x)anular('Anular cobro','<p>'+esc(x.cliente)+' vuelve a deber ese importe.</p>','retiro_cobro_anular',{p_id:b.dataset.c});
  }
 });
 let espera=0;
 window.addEventListener('marcial-pedidos',()=>{
  if(activeTab!=='retiros'||!r||guardando)return;pintarCliente();pintarDia();
  // Otra persona cargó, devolvió o marcó un retiro: se vuelve a leer el día, una sola vez.
  const s=estadoDia();if(!s.listo||!s.dudas)return;
  const l=dudas(),hay=l.some(x=>!s.dudas.includes(x));s.dudas=l;
  if(hay){clearTimeout(espera);espera=setTimeout(()=>{if(activeTab==='retiros'&&!guardando)O.cargar('retiros')},600);}
 });
 // A la medianoche pasa solo al día nuevo.
 setInterval(()=>{if(activeTab==='retiros'&&!document.hidden&&O.estado('retiros').hoy&&O.estado('retiros').hoy!==hoyArg())O.cargar('retiros')},60e3);
})();
