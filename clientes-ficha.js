/* Clientes: la ficha de una persona, la misma desde cualquier pantalla. Arriba, por dónde pasó; en el medio, lo que hay que hacer ahora (contestarle, cargarle el pedido o escribirle) y
   qué contestó; a la derecha, su historia y su nota. Siempre a la vista, el último contacto (cuándo y quién) y el próximo, que se cambia ahí mismo.
   Se abre con lo que ya está en pantalla: no consulta nada (solo «Ver todo» trae los contactos viejos, y los precios se leen al pedirlos).
   No muestra la conversación entera: la frase que dejó y lo que se entendió. Nada se carga solo. */
window.ClientesFicha=h=>{
 'use strict';
 const O=Operacion,G=ClientesGrupos,F=G.f,{esc}=O,ico=(n,c='')=>mIco(n,c),si=k=>PuestosMarcial.permite(k)!==false,$=id=>document.getElementById(id),uno=(n,a,b)=>n+' '+(n===1?a:b);
 const MESC=F.MESES.map(m=>m.slice(0,3)),corta=f=>+f.slice(8)+' '+MESC[+f.slice(5,7)-1];
 // Qué ficha está abierta, y lo que se fue eligiendo en cada una (queda aunque llegue un cambio).
 let ab=null;const borradores=new Map(),sueltos=new Map(),cargados=new Map(),borrador=(p,k)=>{const x=borradores.get(p.id)||{};borradores.set(p.id,x);return x[k]??={};};
 const persona=()=>ab&&(h.persona(ab.id)||h.A()?.personas.find(p=>p.chats.some(c=>ab.chats.includes(c.id))))||null;

 // ── Reclamo: qué había en lo último que salió. Lo que nombra ya viene marcado y se puede corregir ──
 const renglon=i=>({p:i.prod,q:Number(i.qty)||0,m:medidaDe(prodInfo(i.prod),i.fetear,i.unidades),f:!!i.fetear,s:!!i.sinCuero}),cuanto=r=>O.conMedida(r.q,r.m);
 const clave=p=>p.c?.clave||(p.chat?.cliente?p.id.slice(2):''),salio=p=>{const x=clave(p)&&SegUI.pedidosDe(clave(p)).filter(z=>z.estado==='Despachado'&&!esReposicion(z)).sort((a,b)=>String(b.fechaDespacho||b.fechaEntrega||b.fecha).localeCompare(String(a.fechaDespacho||a.fechaEntrega||a.fecha)))[0];return x?{id:x.id,dia:String(x.fechaDespacho||x.fechaEntrega||x.fecha).slice(0,10),renglones:x.items.map(renglon)}:null;};
 const repone=c=>/falt|no (vino|llego|estaba|me trajeron|mandaron)/.test(G.norm(c.reclamo.dice||''))?'Falta':'Reponer';
 function faltantes(p,s){
  const b=borrador(p,'reclamo');if(b.falta&&b.de===s.id)return b.falta;b.de=s.id;b.falta={};const l=s.renglones,nombres=l.map(r=>r.p);
  for(const r of MensajesPedido.renglones(p.reclamo.reclamo.que||'',{nombres})){
   const i=nombres.indexOf(r.prod||(r.opciones.length===1?r.opciones[0]:''));if(i<0)continue;const suya=l[i].m||'unidad',m=r.m||suya;
   b.falta[i]=m===suya?{q:Math.min(r.q??(Number.isInteger(l[i].q)?1:l[i].q),l[i].q),m}:{q:r.q??1,m};
  }
  return b.falta;
 }
 const fila=(a,b,k='')=>'<li'+(k?' class="'+k+'"':'')+'>'+a+b+'</li>',texto=(t,ayuda='')=>'<span>'+t+(ayuda?'<small>'+ayuda+'</small>':'')+'</span>';
 function filasReclamo(p,s){
  const f=faltantes(p,s),v=repone(p.reclamo);
  return '<ul class="cl-lista">'+s.renglones.map((r,i)=>{
   const m=r.m||'unidad',x=f[i],op=[[0,cuanto(r)]],n=Number.isInteger(r.q)&&r.q<=24?r.q:0;
   for(let k=1;k<=n;k++)op.push([k,v+(v==='Falta'&&k>1?'n':'')+' '+k+' de '+r.q]);if(!n)op.push([r.q,v+' todo: '+cuanto(r)]);
   if(x&&(x.m!==m||!op.some(o=>o[0]===x.q)))op.push([x.q+'|'+x.m,v+' '+O.conMedida(x.q,x.m)]);const sel=x?x.m===m&&op.some(o=>o[0]===x.q)?x.q:x.q+'|'+x.m:0;
   return fila(texto(esc(r.p)),'<select data-falta="'+i+'" data-m="'+esc(m)+'" aria-label="Qué pasó con '+esc(r.p)+'">'+op.map(([k,t])=>'<option value="'+k+'"'+(k===sel?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select>',x?'cl-falta':'');
  }).join('')+'</ul>';
 }

 // ── Pedido: lo que se entendió. Lo dudoso no se elige solo ──
 function pedidos(p){
  const b=borrador(p,'pedido'),c=(p.pedido||p.chat),que=c?.pedido?.que||c?.necesita||'';if(b.l&&b.que===que)return b;b.que=que;
  const ult=clave(p)&&SegUI.pedidosDe(clave(p)).find(x=>x.items.length&&x.estado!=='Cancelado'&&!esReposicion(x));
  b.l=que?MensajesPedido.renglones(que,{nombres:O.productos().map(x=>x.n),suele:p.c?(p.c.productos||[]).map(x=>x.nombre):clave(p)?[...new Set(SegUI.pedidosDe(clave(p)).flatMap(x=>x.items.map(i=>i.prod)))]:[],ultimo:ult?{renglones:ult.items.map(renglon)}:null}):[];b.siempre=/\blo (de siempre|mismo)\b/.test(G.norm(que));
  Object.assign(b,{fecha:'',turno:''},c?.pedido?MensajesPedido.entrega(c.pedido.dice||'',F.diaDe(c.pedido.desde||c.entrante_en),h.A().hoy):null);return b;
 }
 // La medida que pidió, si ese producto se vende así. Si no, no se inventa: se avisa.
 const sirve=r=>!!r.prod&&(!r.m||medidaDe(prodInfo(r.prod),r.fetear,r.m)===r.m);
 function filasPedido(p){
  const b=pedidos(p);if(!b.l.length)return '<p class="cl-suave">'+(b.siempre?(clave(p)?'Pide lo de siempre, pero todavía no tiene pedidos cargados.':'Pide lo de siempre. Elegí qué cliente es y se arma con su último pedido.'):'No dice qué productos: se eligen al cargar.')+'</p>';
  return '<ul class="cl-lista">'+b.l.map((r,i)=>{
   const q=r.q==null?'<b class="cl-suave">Sin cantidad</b>':'<b>'+esc(O.conMedida(r.q,r.m||prodInfo(r.prod)?.u||''))+'</b>';
   if(r.opciones.length&&(!r.prod||r.elegido))return fila('<select data-prod="'+i+'" aria-label="Qué producto es «'+esc(r.frase)+'»"><option value="">'+esc('¿Qué '+r.frase.toLowerCase()+'?')+'</option>'+r.opciones.map(n=>'<option'+(n===r.prod?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>',q,r.prod?'':'cl-duda');
   if(!r.prod)return fila(texto('«'+esc(r.frase)+'»','No lo encontré en Productos'),q,'cl-duda');
   return fila(texto(esc(r.prod)+(r.fetear?', feteado':''),sirve(r)?'':'No se vende por '+esc(r.m)+': se corrige al cargar'),q);
  }).join('')+(b.fecha?fila(texto('Entrega'),'<b>'+esc(h.fecha(b.fecha))+(b.turno?', a la '+(b.turno==='manana'?'mañana':'tarde'):'')+'</b>'):'')+'</ul>';
 }

 // ── Precios: salen de la lista publicada, la misma de «Consultar precios». Se leen una vez ──
 const pesos=n=>'$ '+Math.round(n).toLocaleString('es-AR'),MED={KILO:'kg',UNIDAD:'unidad',CAJA:'caja',PACK:'pack'};let precios=null,pidiendo=false;
 function leerPrecios(){if(precios||pidiendo)return;pidiendo=true;WhatsAppPrecios.traer().then(l=>{precios=l;},()=>{precios=[];}).finally(()=>{pidiendo=false;pintar();});}
 function cotiza(p){
  const que=p.chat?.pedido?.que||p.chat?.necesita||'',b=borrador(p,'precios');if(!precios||b.grupos&&b.que===que)return b;const nombres=precios.map(x=>x.nombre);b.que=que;b.si=new Set();b.extra=[];
  b.grupos=MensajesPedido.leer(que).map(r=>{const {l,completo}=MensajesPedido.parecidos(r.t,nombres);l.slice(0,completo?3:0).forEach(n=>b.si.add(n));return {frase:r.frase,l:l.slice(0,6)};});return b;
 }
 function filasPrecios(p){
  if(!precios)return '<p class="cl-suave">Leyendo la lista de precios…</p>';if(!precios.length)return '<p class="cl-suave">No se pudo leer la lista de precios.</p>';
  const b=cotiza(p),de=new Map(precios.map(x=>[x.nombre,x])),vistos=new Set();
  const una=n=>{const x=de.get(n);if(!x||vistos.has(n))return '';vistos.add(n);return '<li><label><input type="checkbox" data-precio="'+esc(n)+'"'+(b.si.has(n)?' checked':'')+'><span>'+esc(n)+'</span><b>'+x.precios.map(z=>pesos(z.valor)+' <small>'+MED[z.col]+'</small>').join('<br>')+'</b></label></li>';};
  const filas=b.grupos.map(g=>g.l.map(una).join('')).join('')+b.extra.map(una).join(''),no=b.grupos.filter(g=>!g.l.length&&!/\blistas?\b|\bprecios?\b/i.test(g.frase)).map(g=>'«'+esc(g.frase)+'»');
  return (filas?'<ul class="cl-lista cl-precios">'+filas+'</ul>':'')+(no.length?'<p class="cl-suave">No encontré '+no.join(' ni ')+' en la lista de precios.</p>':'')+O.campo('Agregar un producto','<input data-sumar placeholder="Buscar en la lista" autocomplete="off">','op-con-lista');
 }
 const MARCA=()=>typeof REPO_MARCA==='string'?REPO_MARCA:'';
 // Lo que pasa al formulario de Cargar Pedido.
 function paraCargar(p,tipo){
  const r={renglones:[],productos:[]},va=(prod,q,m,fetear,sinCuero)=>r.renglones.push({prod,qty:q??1,unidades:m||undefined,fetear,sinCuero});
  if(tipo==='reclamo'){
   const s=salio(p),l=s?Object.entries(faltantes(p,s)).map(([i,x])=>[s.renglones[i],x]):[];if(!l.length)throw Error('Marcá en la lista qué hay que reponer.');
   l.forEach(([z,x])=>va(z.p,x.q,x.m,z.f&&x.m==='kg',z.s));return Object.assign(r,{titulo:'Reposición',notas:MARCA()+' — Pendiente del pedido '+s.id+': '+l.map(([z,x])=>O.conMedida(x.q,x.m)+' de '+z.p).join(', ')});
  }
  const b=pedidos(p);Object.assign(r,{fecha:b.fecha,turno:b.turno});
  for(const z of b.l)if(sirve(z))va(z.prod,z.q,z.m,z.fetear,z.sinCuero);else(z.prod?[z.prod]:z.opciones.slice(0,4)).forEach(prod=>r.productos.push({prod,frase:z.frase}));
  return r;
 }

 // ── Lo que se sabe de quien pregunta: se corrige acá mismo y se guarda solo ──
 const datosDe=c=>{const x=sueltos.get(c.id);return {rubro:c.rubro,...c.datos,...x?.en,...x?.p};};
 function anotar(id,k,v){const x=sueltos.get(id)||{p:{}};x.p[k]=v;sueltos.set(id,x);clearTimeout(x.t);x.t=setTimeout(()=>mandar(id),800);}
 async function mandar(id){
  const x=sueltos.get(id),c=h.W.chats?.get(id);if(!c||!x||x.en||!Object.keys(x.p).length)return;x.en=x.p;x.p={};
  try{await h.operar(c,'datos',x.en);toast('Guardado');}catch(e){falla(e);}
  x.en=null;if(Object.keys(x.p).length)return mandar(id);sueltos.delete(id);pintar();
 }
 function datos(c){
  const L=h.W.listas,d=datosDe(c);if(!L.rubros||!c.datos)return '';
  const elige=(k,t,l,v=d[k]||'')=>'<label>'+t+'<select data-dato="'+k+'"><option value="">Sin dato</option>'+[...new Set([...l,v].filter(Boolean))].map(x=>'<option'+(x===v?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label>',pr=l=>esc(G.lista(l.map(G.minus)));
  return '<div class="cl-datos">'+elige('rubro','Rubro',L.rubros)+elige('zona','Zona',[...L.zonas,ClientesFiltros.FZ])+elige('volumen','Volumen',L.volumenes)+elige('frecuencia','Cada cuánto compra',L.frecuencias)+elige('llego','Cómo llegó',L.llegadas)+
   '<label>¿Pidió precio?<select data-dato="pidio_precio"><option value="1"'+(d.pidio_precio?' selected':'')+'>Sí</option><option value=""'+(d.pidio_precio?'':' selected')+'>'+(c.sin_leer?'Sin dato':'No')+'</option></select></label>'+
   '<fieldset><legend>Le interesa</legend>'+L.categorias.map(x=>'<label><input type="checkbox" data-dato="c:'+esc(x)+'"'+((d.categorias||[]).includes(x)?' checked':'')+'><span>'+esc(x)+'</span></label>').join('')+'</fieldset></div>'+
   (c.datos.productos?.length?'<p class="cl-suave">Nombró '+pr(c.datos.productos)+'.</p>':'')+(c.datos.no_hay?.length?'<p class="cl-suave">Pidió y no trabajamos: '+pr(c.datos.no_hay)+'.</p>':'');
 }

 // ── Dibujos ──
 // Sus pedidos en el tiempo: un punto cada uno, y en rojo lo que pasó desde el último. Muestra hasta 5 meses.
 function ritmo(p,hoy){
  const f=p.c.fechas;if(f.length<2&&!p.fuera)return '';
  const W=662,x0=9,x1=653,fin=Math.max(45,Math.min(152,F.dif(hoy,f[0])+4)),ini=F.sumar(hoy,-fin),X=d=>x0+(x1-x0)*F.dif(d,ini)/fin,ped=f.filter(d=>d>=ini),u=f.at(-1)<ini?ini:f.at(-1),y=22;
  const toca=p.esperada&&p.esperada<hoy&&p.esperada>=ini&&(p.retraso||p.fuera)&&p.n>1?p.esperada:'',meses=[];
  for(let d=F.sumar(ini,1);d<hoy;d=F.sumar(d,1))if(d.endsWith('-01')&&X(d)<x1-60)meses.push(d);
  const nota=toca?(p.grupo==='paso'?'Le tocaba y nadie le escribió':'Le tocaba el '+corta(toca)):'',lado=nota&&X(toca)+16+nota.length*7.2>x1;
  return '<svg class="cl-ritmo" viewBox="0 0 '+W+' 60" role="img" aria-label="'+esc(uno(ped.length,'pedido','pedidos')+' desde '+F.MESES[+ini.slice(5,7)-1]+(nota?'. '+nota:''))+'">'+
   ((p.retraso||p.fuera)&&X(hoy)-X(u)>12?'<rect x="'+X(u).toFixed(1)+'" y="'+(y-13)+'" width="'+(X(hoy)-X(u)).toFixed(1)+'" height="26" rx="13" fill="#F6CDD2"/>':'')+'<line x1="'+(ped.length?X(ped[0]):x0).toFixed(1)+'" x2="'+(p.retraso||p.fuera?X(u):x1).toFixed(1)+'" y1="'+y+'" y2="'+y+'" stroke="#CFD8E3" stroke-width="2"/>'+
   ped.map(d=>'<circle cx="'+X(d).toFixed(1)+'" cy="'+y+'" r="7" fill="#1A7F4B" stroke="#fff" stroke-width="2"/>').join('')+(toca?'<circle cx="'+X(toca).toFixed(1)+'" cy="'+y+'" r="7.5" fill="#fff" stroke="#A12637" stroke-width="3"/>'+(lado?'':'<text x="'+(X(toca)+16).toFixed(1)+'" y="'+(y+4.5)+'" fill="#8A1C2C" font-weight="750">'+nota+'</text>'):'')+
   meses.map(d=>'<text x="'+X(d).toFixed(1)+'" y="'+(y+33)+'" fill="#5E6E84">'+G.May(MESC[+d.slice(5,7)-1])+'</text>').join('')+'<text x="'+x1+'" y="'+(y+33)+'" text-anchor="end" fill="#102842" font-weight="750">Hoy</text></svg>';
 }
 const num=(n,t,r)=>'<div'+(r?' class="cl-r"':'')+'><strong>'+n+'</strong>'+t+'</div>';
 function numeros(p,hoy){
  if(p.c)return '<div class="cl-nums">'+num(p.dias,p.dias===1?'día sin pedir':'días sin pedir',p.retraso||p.fuera)+(p.n>1?num('Cada '+Math.round(p.ritmo),(Math.round(p.ritmo)===1?'día ':'días ')+(p.fuera?'pedía':'pide')):'')+num(p.n,p.n===1?'pedido en total':'pedidos en total')+'</div>'+ritmo(p,hoy);
  const d=p.entrante?F.dif(hoy,p.entrante):null,v=p.chats.reduce((s,c)=>s+(c.charlas?.length||0),0),r=p.chat.recupero?.n;
  return '<div class="cl-nums">'+(d==null?'':d<2?num(d?'Ayer':'Hoy','última charla'):num(d,'días sin hablar'))+(v?num(v,v===1?'vez que escribió':'veces que escribió'):'')+(r?num(r,r===1?'vez que le volvimos a escribir':'veces que le volvimos a escribir'):'')+'</div>';
 }
 const b=(op,t,i='',k='',extra='')=>'<button type="button" class="cl-btn '+k+'" data-op="'+op+'" '+extra+'>'+(i?ico(i,'ico-sm'):'')+t+'</button>';
 const abrirWa=(p,k='',t='Contestar por WhatsApp')=>p.tel?'<a class="cl-btn '+k+'" href="https://wa.me/'+p.tel+'" target="_blank" rel="noopener">'+ico('message-circle','ico-sm')+t+'</a>':'';
 // Espera respuesta: lo que dijo y lo que hace falta para contestarle.
 function esperando(p){
  const c=p.reclamo||p.pedido||p.chats.find(z=>z.espera_desde)||p.chat,tipo=p.reclamo?'reclamo':p.pedido?'pedido':ab.precios||c.datos?.pidio_precio&&c.necesita?'precios':'',t=tipo==='precios'?null:c[tipo],puede=h.puedeCargar(),ya=cargados.get(p.id)===c.version;
  const frase=[...new Set([t?.dice,(!t||c.espera_desde&&tipo==='reclamo')&&c.dice].filter(Boolean).map(x=>x.trim()))].join('\n'),desde=c.espera_desde||t?.desde,s=tipo==='reclamo'?salio(p):null;if(tipo==='precios')leerPrecios();
  const [titulo,cuerpo]=tipo==='reclamo'?s?['Lo que salió '+F.cuando(s.dia,h.A().hoy),filasReclamo(p,s)]:['',clave(p)?'<p class="cl-suave">Todavía no tiene pedidos entregados.</p>':'<p class="cl-suave">'+esc(c.resumen||'Falta saber qué cliente es.')+'</p>']:tipo==='pedido'?['Lo que pide',filasPedido(p)]:tipo==='precios'?['Precios de lo que pide',filasPrecios(p)]:['',''];
  const cargar=!puede||tipo==='reclamo'&&!s?'':ya?'<button type="button" class="cl-btn cl-fuerte" disabled>'+ico('check','ico-sm')+'Cargado</button>':b('cargar',tipo==='reclamo'?'Cargar reposición':'Cargar pedido','shopping-cart','cl-fuerte','data-k="'+tipo+'"');
  const listo=t?b('listo','Ya está resuelto','check','','data-k="'+tipo+'" data-e="'+c.id+'"'):c.espera_desde?b('sin-espera','No hace falta contestarle','check'):'';
  return '<section class="cl-espera"><h2>'+(tipo==='reclamo'?'Reclamo':tipo==='pedido'?'Quiere pedir':'Espera respuesta')+(desde?'<small'+(h.tarde(c.espera_desde)?' class="cl-al"':'')+'>'+h.hace(desde)+'</small>':'')+'</h2>'+(frase?'<blockquote>'+esc(frase)+'</blockquote>':'')+(titulo?'<h3>'+titulo+'</h3>':'')+cuerpo+
   '<div class="cl-pies">'+(tipo==='reclamo'||tipo==='pedido'?cargar+abrirWa(p,cargar?'':'cl-fuerte'):tipo==='precios'?b('copiar','Copiar precios','copy',precios?.length?'cl-fuerte':'')+abrirWa(p):abrirWa(p,'cl-fuerte'))+listo+'</div>'+
   (tipo==='precios'&&puede?'<button type="button" class="cl-lnk" data-op="cargar" data-k="pedido">Ya quiere pedir: cargar el pedido</button>':!tipo||tipo==='pedido'?'<button type="button" class="cl-lnk" data-op="precios">Ver precios</button>':'')+'</section>';
 }
 // ── El último contacto y el próximo ──
 const puedeDia=p=>!!p.proxima&&(p.c?SegUI.puede().agendar&&si('seguimiento.agenda')&&p.c.manual?.tipo!=='pausa':!!p.anotado&&p.grupo!=='ajeno');
 function linea(p,hoy){
  const ct=p.c?.contacto,ult=p.hablo||ct&&F.diaDe(ct.creado_en),por=p.hablo?p.por:ct?.autor,mot=G.motivo(p,hoy),ve=p.proxima&&!p.sinFecha&&!(p.espera||p.reclamo||p.pedido);
  const l=[ult?['phone','Último contacto','<b>'+esc(G.May(F.cuando(ult,hoy)))+'</b>'+(por?'<small>'+esc(por)+'</small>':'')]:p.c||p.cerrado?null:['phone','Último contacto','<b>Nadie le escribió</b>'],
   ve&&['calendar','Próximo contacto','<b>'+esc(G.May(F.conDia(p.proxima,hoy)))+'</b>'+(mot?'<small>'+esc(mot.length>60?mot.slice(0,58)+'…':mot)+'</small>':'')+(puedeDia(p)?'<button type="button" class="cl-lnk" data-op="otro-dia" aria-expanded="'+(ab.tira==='arriba')+'">Cambiar</button>':'')]].filter(Boolean);
  return (l.length?'<ul class="cl-linea">'+l.map(([i,t,x])=>'<li>'+ico(i,'ico-sm')+'<span>'+t+'</span><div>'+x+'</div></li>').join('')+'</ul>':'')+(ve&&ab.tira==='arriba'?tira(p,hoy,'¿Qué día?'):'');
 }
 // Los días para elegir. El que está puesto se ve marcado.
 function tira(p,hoy,pregunta,nuevo){
  const va=nuevo?'':p.proxima,l=[['Mañana',1],['En una semana',7],['En 15 días',15],['En un mes',30]].map(([t,n])=>{const f=F.sinDomingo(F.sumar(hoy,n));return [n===1&&f!==F.sumar(hoy,1)?'El lunes':t,f];});if(va>hoy&&!l.some(x=>x[1]===va))l.unshift([G.May(F.conDia(va,hoy)),va]);
  return '<div class="cl-vuelve"><span>'+pregunta+'</span>'+l.map(([t,f])=>'<button type="button" class="cl-btn" data-op="dia" data-k="'+f+'" aria-pressed="'+(f===va)+'">'+esc(t)+'</button>').join('')+'<label class="cl-btn">Otro día<input type="date" data-fecha min="'+F.sumar(hoy,1)+'" max="'+F.sumar(hoy,120)+'" aria-label="Otro día"></label></div>';
 }
 // De quien todavía no compró: qué preguntó.
 function consulta(p){
  const c=p.chat,q=G.quiere(p),r=c?.resumen;return q||r?'<div class="cl-consulta"><h2>Consulta</h2>'+(q?'<p><b>'+esc(G.May(q))+'</b></p>':'')+(r&&G.norm(r)!==G.norm(q)?'<p class="cl-suave">'+esc(r)+'</p>':'')+'</div>':'';
 }
 const RES=[['pidio','Pidió','shopping-cart'],['stock','Tiene stock','boxes'],['vuelve','Vuelve tal día','calendar-clock'],['otro_lado','Compra en otro lado','store'],['no_contesto','No contestó','clock'],['no_quiere','No quiere más','ban']];
 function escribirle(p,hoy){
  const ocupada=h.ocupados.has(p.id),puede=p.c?SegUI.puede().agendar&&si('seguimiento.contacto'):true,t=h.textos.get(p.id)??G.mensaje(p,hoy);
  return '<section class="cl-escribe"><textarea data-mensaje rows="2" maxlength="1000" aria-label="Mensaje para WhatsApp">'+esc(t)+'</textarea><button type="button" class="cl-btn cl-fuerte cl-ancho" data-op="escribir"'+(ocupada?' disabled':'')+'>'+ico('message-circle')+'Escribirle por WhatsApp</button>'+
   (puede?'<h2>¿Qué contestó?</h2><div class="cl-res">'+RES.filter(([k])=>k==='pidio'?h.puedeCargar():k!=='no_quiere'||!p.c||si('seguimiento.decision')).map(([k,t,i])=>'<button type="button" data-op="contesto" data-k="'+k+'"'+(k==='vuelve'?' aria-expanded="'+(ab.tira==='vuelve')+'"':'')+(ocupada?' disabled':'')+'>'+ico(i)+t+'</button>').join('')+'</div>'+
    (ab.tira==='vuelve'?tira(p,hoy,'¿Cuándo le escribimos?',true):ab.tira==='hecho'&&p.proxima>hoy?'<div role="status">'+tira(p,hoy,ico('check','ico-sm')+esc([G.motivo(p,hoy),'le escribimos '+F.conDia(p.proxima,hoy)].filter(Boolean).join(': '))+'. ¿Otro día?')+'</div>':''):'')+'</section>';
 }
 function lleva(p){
  const ult=SegUI.pedidosDe(p.c.clave).filter(x=>x.estado!=='Cancelado'),n=Math.min(10,ult.length),diez=ult.slice(0,n).map(x=>new Set(x.items.map(i=>G.norm(i.prod)))),l=(p.c.productos||[]).filter(q=>!q.dejo).map(q=>[q.nombre,diez.filter(s=>s.has(G.norm(q.nombre))).length]).filter(x=>x[1]).sort((a,z)=>z[1]-a[1]).slice(0,5),dejo=p.c.dejoDeTodos||[],u=ult[0],resuelve=SegUI.puede().editar&&si('seguimiento.decision');if(!u)return '';
  const it=u.items,ver=ab.pedido?it:it.slice(0,4);
  return '<section class="cl-lleva"><div><h2>Qué '+(p.fuera?'llevaba':'lleva')+'</h2><ul class="cl-barras">'+l.map(([t,v])=>'<li><span>'+esc(G.producto(t))+'</span><i><i style="width:'+Math.round(100*v/n)+'%"></i></i><b>'+v+'/'+n+'</b></li>').join('')+dejo.slice(0,ab.dejo?99:2).map(d=>'<li class="cl-dejo"><span>'+esc(G.producto(d.nombre))+'</span><em>'+ico('trending-down','ico-sm')+'Dejó de llevar</em>'+(resuelve?'<button type="button" class="cl-lnk" data-sc="resolver" data-k="'+esc(p.c.clave)+'" data-e="'+esc(d.clave)+'">¿Por qué?</button>':'')+'</li>').join('')+'</ul>'+(dejo.length>2&&!ab.dejo?'<button type="button" class="cl-lnk" data-op="dejo">Ver '+uno(dejo.length-2,'producto más que dejó','productos más que dejó')+'</button>':'')+'</div>'+
   '<div><h2>Último pedido</h2><ul class="cl-ult">'+ver.map(i=>{const r=renglon(i);return '<li><span>'+esc(G.producto(i.prod))+'</span><b>'+esc(cuanto(r))+'</b></li>';}).join('')+'</ul>'+(it.length>4&&!ab.pedido?'<button type="button" class="cl-lnk" data-op="pedido">Ver '+(it.length-4)+' más</button>':'')+(u.notas?'<p class="cl-suave">'+esc(u.notas)+'</p>':'')+'</div></section>';
 }
 // Lo que se mira de vez en cuando, cerrado: quién lo atiende, dónde recibe y cuándo pide. El vendedor, las etiquetas y los avisos los guarda SegUI (data-sc).
 function mas(p,hoy){
  const k=' data-k="'+esc(p.c.clave)+'"',d=ab.mas&&SegUI.datos(p.c.clave),fila=(i,t,x)=>'<li>'+ico(i,'ico-sm')+'<span>'+t+'</span><div>'+x+'</div></li>',no=d&&d.ocupado?' disabled':'';
  const v=d&&d.vendedor,avisa={cambio:a=>esc(G.producto(a.de))+': ahora lleva '+esc(G.producto(a.a)),alternativa:a=>esc(G.producto(a.de))+': se le puede ofrecer '+esc(G.producto(a.a)),retirado:a=>esc(G.producto(a.de))+': ya no se vende',excepcion:a=>esc(G.producto(a.de))+': '+(a.motivo?esc(G.minus(a.motivo)):'no va para este cliente')};
  return '<section class="cl-mas-d"><button type="button" class="cl-desp" data-op="mas" aria-expanded="'+!!ab.mas+'">Más datos'+ico('chevron-down','ico-sm')+'</button>'+(d?'<ul class="cl-linea">'+[
   v&&fila('user','Vendedor',v.lista?'<select aria-label="Vendedor" data-sc="vendedor-sel"'+k+no+'><option value="">Sin vendedor fijo</option>'+[...new Set([...v.lista,v.nombre].filter(Boolean))].map(n=>'<option'+(G.norm(n)===G.norm(v.nombre)?' selected':'')+'>'+esc(n)+'</option>').join('')+'</select>':'<b>'+esc(v.nombre||'Sin vendedor fijo')+'</b>'),
   d.etiquetas.length&&fila('tag',d.etiquetas.length===1?'Etiqueta':'Etiquetas',d.etiquetas.map(e=>{const t=esc(e.nombre)+(e.dia?'<small>'+e.dia+'</small>':'');return d.etiqueta?'<button type="button" class="cl-et" data-sc="et-toggle"'+k+' data-e="'+esc(e.id)+'" aria-pressed="'+e.si+'"'+no+'>'+ico(e.si?'check':'plus','ico-sm')+t+'</button>':'<span class="cl-et">'+t+'</span>';}).join('')),
   fila('map-pin','Dirección',(d.direccion?'<b>'+esc(d.direccion)+'</b>':'<span class="cl-suave">Sin cargar</span>')+'<button type="button" class="cl-lnk" data-dp-cliente="'+esc(p.c.nombre)+'">Direcciones de entrega</button>'),
   d.pide&&fila('calendar-days','Suele pedir','<b>'+esc(G.May(d.pide))+'</b>'),
   d.despacho&&fila('truck','Último despacho','<b>'+esc(G.May(F.cuando(d.despacho,hoy)))+'</b>'),
   d.ofrecer.length&&!SegUI.reposiciones(p.c.clave).some(x=>x.estado==='Pendiente')&&fila('package','Para ofrecerle','<b>'+esc(G.lista(d.ofrecer))+'</b><small>Lo llevan clientes parecidos</small>'),
   d.anotado&&fila('notebook-pen','Anotado','<b>'+esc(d.anotado.nota)+'</b><small>'+esc([d.anotado.dia&&corta(d.anotado.dia),d.anotado.por].filter(Boolean).join(', '))+'</small>')].filter(Boolean).join('')+'</ul>'+
   (d.avisos.length?'<h3>Productos que dejó y ya se sabe por qué</h3><ul class="cl-lista">'+d.avisos.map(a=>'<li><span>'+avisa[a.tipo](a)+(a.revisar?'<small>Hay que revisarlo</small>':'')+'</span>'+(a.regla&&SegUI.puede().editar&&si('seguimiento.reactivar')?'<button type="button" class="cl-lnk" data-sc="reactivar"'+k+' data-e="'+esc(a.regla)+'" data-t="'+a.tipo+'">Volver a avisar</button>':'')+'</li>').join('')+'</ul>':''):'')+'</section>';
 }
 // De un proveedor, un transporte o quien vende algo: quién es y qué hace.
 function agenda(p){
  const c=p.chat;if(!c)return '';
  return '<form class="cl-agenda" data-form="agenda">'+O.campo('Nombre','<input name="nombre" maxlength="120" value="'+esc(c.nombre||'')+'">')+(p.grupo==='personal'?'':O.campo('Qué ofrece o qué hace','<input name="ofrece" maxlength="200" value="'+esc(c.ofrece||'')+'">'))+O.campo('Nota','<textarea name="nota" rows="3" maxlength="500">'+esc(c.nota||'')+'</textarea>')+(c.resumen?'<p class="cl-suave">'+esc(c.resumen)+'</p>':'')+'<div class="cl-pies"><button type="submit" class="cl-btn cl-fuerte">Guardar</button>'+abrirWa(p,'','Abrir WhatsApp')+'</div></form>';
 }
 // Qué llevó en cada pedido y cuándo salió, y las reposiciones: para «Ver todo».
 const queLleva=x=>{const l=[...new Set(x.items.map(i=>G.producto(i.prod)))];return l.length>3?l.slice(0,3).join(', ')+' y '+(l.length-3)+' más':G.lista(l);},diaDe=x=>String(x.fechaPedido||x.fecha).slice(0,10);
 function movimientos(p){
  const k=clave(p);if(!k)return {};const pedidos=new Map();
  if(ab.todo)for(const x of SegUI.pedidosDe(k))if(x.estado!=='Cancelado'&&!esReposicion(x))pedidos.set(diaDe(x),{que:queLleva(x),salio:x.estado==='Despachado'?String(x.fechaDespacho||'').slice(0,10):''});
  return {pedidos,reposiciones:SegUI.reposiciones(k).map(x=>({f:diaDe(x),falta:x.estado==='Pendiente',que:queLleva(x)}))};
 }
 function historia(p,hoy){
  const l=G.historia(p,hoy,{todo:ab.todo,contactos:ab.contactos,cancelados:clave(p)?SegUI.cancelados(clave(p)):[],...movimientos(p)}),va=ab.todo?l:l.slice(0,6);if(!l.length)return '';
  return '<h2>Su historia</h2><ul class="cl-his">'+va.map(z=>'<li><span class="cl-hi cl-h-'+(z.color||'g')+'">'+ico(z.ico)+'</span><div><b>'+esc(z.t)+'</b><small>'+esc(z.x)+'</small>'+(z.que?'<small class="cl-que">'+esc(z.que)+'</small>':'')+(z.e?'<button type="button" class="cl-lnk" data-op="pendiente" data-e="'+z.e+'">Volver a dejar pendiente</button>':'')+'</div></li>').join('')+'</ul>'+(!ab.todo&&(l.length>6||p.c&&p.n>1)?'<button type="button" class="cl-lnk" data-op="todo">Ver todo'+ico('chevron-right','ico-sm')+'</button>':'');
 }
 const notaDe=p=>p.c?(state.clientes||[]).find(x=>G.norm(x.n)===G.norm(p.c.nombre))?.obs||'':p.chat?.nota||'',puedeNota=p=>p.c?h.conWa()&&PuestosMarcial.permite('clientes.editar')===true&&PuestosMarcial.permite('clientes.observaciones')!==false:true;
 function nota(p){
  const t=notaDe(p),puede=puedeNota(p);if(ab.nota)return '<form class="cl-nota" data-form="nota"><h2>Nota</h2><textarea data-nota="1" name="nota" rows="4" maxlength="500" aria-label="Nota">'+esc(t)+'</textarea><div class="cl-pies"><button type="submit" class="cl-btn cl-fuerte">Guardar</button>'+b('nota','Cancelar')+'</div></form>';
  return t||puede?'<div class="cl-nota"><h2>Nota'+(puede?'<button type="button" class="cl-ic" data-op="nota" aria-label="'+(t?'Cambiar la nota':'Agregar una nota')+'">'+ico('pencil','ico-sm')+'</button>':'')+'</h2>'+(t?'<p>'+esc(t)+'</p>':'<p class="cl-suave">Sin nota.</p>')+'</div>':'';
 }
 function otras(p){
  if(p.grupo==='ajeno')return '';const c=p.chat,suyos=h.W.puede_vincular?p.chats.filter(z=>z.cliente):[],l=[!p.c&&p.grupo!=='unir'&&!suyos.length&&h.W.puede_vincular&&b('unir','Elegir qué cliente es','user-plus'),!p.c&&h.elegirTipo(p),suyos.length&&b('numeros',suyos.length===1?'Su número de WhatsApp':'Sus '+suyos.length+' números de WhatsApp','phone','','aria-expanded="'+!!ab.numeros+'"'),
   suyos.length&&ab.numeros&&'<ul class="cl-lista cl-numeros">'+suyos.map(z=>'<li><span>'+esc(G.telefono(z.telefono)||'Sin número')+'</span><button type="button" class="cl-lnk" data-op="separar" data-e="'+z.id+'">No es de este cliente</button></li>').join('')+'</ul>',p.c&&p.c.manual?.tipo!=='pausa'&&SegUI.puede().editar&&si('seguimiento.decision')&&(ab.sacar?'<div class="cl-sacar"><p>No se le escribe más hasta que toques Retomar. Sus pedidos siguen igual.</p><div class="cl-pies">'+b('sacar-si','Sacar','','cl-fuerte')+b('sacar','Cancelar')+'</div></div>':b('sacar','Sacar de seguimiento','pause')),c&&h.W.puede_configurar&&b('excluir','No guardar más este chat','ban')].filter(Boolean);
  return l.length?'<div class="cl-otras">'+l.join('')+'</div>':'';
 }
 function dibujar(p){
  const hoy=h.A().hoy,ag=G.AGENDA.includes(p.grupo)&&p.grupo!=='noquiere',cam=ag?[]:G.camino(p,hoy),av=SegUI._estado.aviso,i=ab.lista.indexOf(p.id),sig=i>=0&&ab.lista.slice(i+1).some(id=>h.persona(id)),lugar=[p.lugar,p.nombre&&p.tel?G.telefono(p.tel):''].filter(Boolean).join(', ');
  const espera=!!(p.espera||p.reclamo||p.pedido)&&!ag,debe=p.c?SegUI.reposiciones(p.c.clave).filter(x=>x.estado==='Pendiente'):[],repone=debe.length?'<div class="cl-pausa"><span>'+ico('undo-2','ico-sm')+'Le debemos una reposición: '+esc(G.lista([...new Set(debe.flatMap(x=>x.items.map(i=>cuanto(renglon(i))+' de '+G.producto(i.prod))))]))+(debe[0].fechaEntrega?'. Sale '+esc(F.cuando(debe[0].fechaEntrega,hoy)):'')+'.</span></div>':'';
  const enPausa=p.c?.manual?.tipo==='pausa',pausa=enPausa||p.sinFecha?'<div class="cl-pausa"><span>'+ico('pause','ico-sm')+(p.proxima&&!p.sinFecha?'En pausa. Vuelve '+F.cuando(p.proxima,hoy)+'.':'En pausa, sin fecha de vuelta.')+(p.c?.manual?.nota?' '+esc(p.c.manual.nota)+'.':'')+'</span>'+(SegUI.puede().editar&&si('seguimiento.reactivar')?b('retomar','Retomar'):'')+'</div>':'';
  const cuerpo=ag?numeros(p,hoy)+agenda(p):p.grupo==='unir'&&!espera?numeros(p,hoy)+'<section class="cl-escribe"><p>Ya es cliente, pero falta decir cuál.</p><div class="cl-pies">'+(h.W.puede_vincular?b('unir','Elegir qué cliente es','user-plus','cl-fuerte'):'')+abrirWa(p,'','Abrir WhatsApp')+'</div></section>':p.grupo==='noquiere'&&!espera?numeros(p,hoy)+'<section class="cl-escribe"><p>Pidió que no le escribamos más.'+(p.c?.manual?.nota&&p.c.manual.nota!=='No quiere más mensajes'?' '+esc(p.c.manual.nota)+'.':'')+'</p>'+b('volver-a-escribir','Volver a escribirle','undo-2')+'</section>':
   (espera?esperando(p):'')+'<section>'+(p.c?numeros(p,hoy):espera?'':consulta(p))+linea(p,hoy)+'</section>'+repone+(espera?'':pausa+escribirle(p,hoy))+(p.c?lleva(p)+mas(p,hoy):p.chat&&p.grupo!=='ajeno'?'<section><button type="button" class="cl-desp" data-op="datos" aria-expanded="'+!!ab.datos+'">Datos del cliente'+ico('chevron-down','ico-sm')+'</button>'+(ab.datos?numeros(p,hoy)+datos(p.chat):'')+'</section>':'');
  return '<header class="cl-f-h"><h1 id="cl-f-t">'+esc(h.nombre(p))+'</h1>'+h.chip(p)+'<span class="cl-suave">'+esc(lugar)+'</span><span class="cl-f-b">'+(sig?'<button type="button" class="cl-btn" data-op="siguiente">Siguiente'+ico('chevron-right','ico-sm')+'</button>':'')+'<button type="button" class="cl-ic" data-op="cerrar" aria-label="Cerrar">'+ico('x')+'</button></span></header>'+
   (cam.length>1?'<div class="cl-cam">'+cam.slice(-6).map(([g,f])=>h.chip(null,g)+'<span>'+corta(f)+'</span>').join(ico('arrow-right','ico-sm'))+'</div>':'')+
   '<div class="cl-f-c">'+(av?'<div class="sc"><p class="sc-aviso'+(av.tono==='error'?' sc-aviso--error':'')+'" role="alert">'+av.html+'</p></div>':'')+'<p class="cl-error" role="alert"></p><div class="cl-izq">'+cuerpo+'</div><aside class="cl-der">'+historia(p,hoy)+(ag?'':nota(p))+otras(p)+'</aside></div>';
 }
 // Lo que guarda no se puede tocar dos veces: queda apagado hasta que la base conteste.
 const GUARDAN=['escribir','contesto','dia','pendiente','separar','retomar','volver-a-escribir','sacar-si','sin-espera','listo','excluir','unir'].map(k=>'[data-op='+k+']').join()+',[data-tipo]';
 // Solo cambia lo que cambió: no se pierde el foco ni lo que se está escribiendo.
 function pintar(){
  const m=$('clModal'),f=$('cl-ficha');if(!ab||!m||!f)return;const p=persona();
  if(!p){if(h.A())cerrar();return;}if(p.id!==ab.id)ab.id=p.id;ab.chats=p.chats.map(c=>c.id);
  const a=document.activeElement;if(a&&f.contains(a)&&a.closest('[data-form]')&&f._html)return;const arriba=f.querySelector('.cl-f-c')?.scrollTop||0;
  h.poner(f,dibujar(p));f.querySelectorAll(GUARDAN).forEach(b=>{b.disabled=h.ocupados.has(p.id);});const c=f.querySelector('.cl-f-c'),av=SegUI._estado.aviso;if(c&&arriba)c.scrollTop=av&&av!==ab.aviso?0:arriba;ab.aviso=av;
  const s=f.querySelector('[data-sumar]');if(s&&!s._ya){s._ya=true;O.buscador(s,q=>precios.filter(x=>O.clave(x.nombre+' '+x.cat).includes(q)).map(x=>({v:x.nombre,t:x.precios.map(z=>pesos(z.valor)+' '+MED[z.col]).join(', ')})),n=>{const b=cotiza(p);b.si.add(n);if(!b.extra.includes(n))b.extra.push(n);f._html='';pintar();});}
  const t=f.querySelector('[data-mensaje]');if(t){t.style.height='auto';t.style.height=t.scrollHeight+2+'px';}
 }
 let volver=null;
 function abrir(p,lista){
  if(p.c&&PuestosMarcial.permite('seguimiento.ficha')===false)return;const m=$('clModal'),nueva=!m.classList.contains('open');if(nueva)volver=document.activeElement?.closest?.('[data-id]')?.dataset.id||'';
  ab={id:p.id,chats:p.chats.map(c=>c.id),lista};SegUI._estado.aviso=null;$('cl-ficha')._html='';m.classList.add('open');pintar();$('cl-ficha').querySelector('.cl-f-c').scrollTop=0;$('cl-ficha').focus({preventScroll:true});
 }
 function cerrar(){$('clModal')?.classList.remove('open');}
 function alCerrar(){
  if(!ab)return;ab=null;const f=$('cl-ficha');f.innerHTML='';f._html='';
  const x=volver&&document.querySelector('#cl-raiz [data-id="'+CSS.escape(volver)+'"] .cl-abre');(x||$('cl-q'))?.focus({preventScroll:true});volver=null;
 }
 const falla=e=>{const x=$('cl-ficha')?.querySelector('.cl-error');if(ab&&x){x.textContent=e.message||'No se pudo guardar.';x.scrollIntoView({block:'nearest'});}else toast(e.message||'No se pudo guardar.');};
 const devolver=async ids=>{for(const id of ids){const c=h.W.chats?.get(id);if(c?.cierre)await h.operar(c,'pendiente');}};
 // «Vuelve tal día» lo dijo él; si no, se cambia el día que ya tenía.
 async function elegirDia(p,f){const dijo=ab.tira==='vuelve',de=ab;if(await (dijo?h.respondio(p,'vuelve',f):h.otroDia(p,f))){de.tira='';pintar();}}
 async function accion(op,b,p){
  const k=b.dataset.k;
  if(op==='cerrar')return cerrar();if(op==='siguiente'){const i=ab.lista.indexOf(p.id),n=ab.lista.slice(i+1).map(h.persona).find(Boolean);return n&&abrir(n,ab.lista);}
  if(op==='precios'){ab.precios=true;return pintar();}if(op==='pedido'){ab.pedido=true;return pintar();}
  if(op==='todo'){ab.todo=true;pintar();if(p.c){const de=ab;const l=await SegUI.contactos(p.c.clave);if(ab===de&&l){ab.contactos=l;pintar();}}return;}
  if(op==='nota'){ab.nota=!ab.nota;pintar();return $('cl-ficha').querySelector('[data-nota]')?.focus();}
  if(op==='unir')return h.unir(p);if(op==='cargar')return h.cargar(p,k==='precios'?'pedido':k||'pedido');
  if(op==='escribir'){const x=$('cl-ficha').querySelector('[data-mensaje]');h.textos.set(p.id,x.value);return h.escribir(p);}
  if(op==='contesto'){
   if(k==='pidio')return h.cargar(p,'pedido');if(k==='vuelve'){ab.tira=ab.tira==='vuelve'?'':'vuelve';return pintar();}const de=ab;de.tira='';if(await h.respondio(p,k)&&k!=='no_quiere'){de.tira='hecho';pintar();}return;}
  if(op==='dia')return elegirDia(p,k);if(op==='otro-dia'){ab.tira=ab.tira==='arriba'?'':'arriba';return pintar();}
  if(op==='sacar-si')return h.ocupar(p,()=>SegUI.pausar(p.c.clave));
  if(['datos','numeros','mas','dejo','sacar'].includes(op)){ab[op]=!ab[op];return pintar();}
  if(op==='pendiente')return h.ocupar(p,async()=>{await h.operar(h.W.chats.get(b.dataset.e),'pendiente');toast('Vuelve a quedar pendiente');});
  if(op==='separar')return h.separar(p,h.W.chats.get(b.dataset.e));
  if(op==='retomar')return h.ocupar(p,()=>SegUI.retomar(p.c.clave));if(op==='volver-a-escribir')return h.volverAEscribir(p);
  if(op==='sin-espera')return h.ocupar(p,async()=>{const l=p.chats.filter(c=>c.espera_desde).map(c=>c.id);for(const id of l)await h.operar(h.W.chats.get(id),'sin_espera');SegUI.avisoDeshacer(h.nombre(p)+': no hace falta contestarle.',()=>devolver(l));});
  if(op==='listo')return h.ocupar(p,async()=>{await h.operar(h.W.chats.get(b.dataset.e),'listo',{que:k});SegUI.avisoDeshacer(h.nombre(p)+': '+k+' resuelto.',()=>devolver([b.dataset.e]));});
  if(op==='copiar'){
   const x=cotiza(p),l=(precios||[]).filter(z=>x.si?.has(z.nombre));if(!l.length)throw Error('Elegí al menos un producto de la lista.');
   await navigator.clipboard.writeText(PreciosMensaje.saludo+'\n\n'+l.map(z=>'• '+WhatsAppPrecios._texto(z)).join('\n')).catch(()=>{throw Error('No se pudo copiar. Probá de nuevo.');});return toast('Copiado: pegalo en WhatsApp');
  }
  if(op==='excluir'){
   if(!confirm('Se borra lo guardado de este chat y no se vuelve a guardar nada de esta persona. En WhatsApp no cambia nada. ¿Seguimos?'))return;
   const c=p.chat;await h.ocupar(p,async()=>{await O.rpc('crm_excluir',{p_id:c.id});h.W.chats.delete(c.id);cerrar();h.repintar();toast('No se guarda más');});
  }
 }
 async function guardarForm(f,p){
  const bt=f.querySelector('[type=submit]');bt.disabled=true;
  try{
   if(f.dataset.form==='agenda')await h.operar(p.chat,'anotar',{nombre:f.nombre.value,...(f.ofrece?{ofrece:f.ofrece.value}:{}),nota:f.nota.value});
   else{
    const t=f.nota.value.trim(),antes=notaDe(p);if(!p.c)await h.operar(p.chat,'anotar',{nota:t});
    else{await O.rpc('crm_nota',{p_cliente:p.c.nombre,p_texto:t,p_antes:antes});const c=(state.clientes||[]).find(x=>G.norm(x.n)===G.norm(p.c.nombre));if(c)c.obs=t;}
    ab.nota=false;
   }
   document.activeElement?.blur();$('cl-ficha')._html='';pintar();toast('Guardado');
  }catch(e){bt.disabled=false;falla(e);}
 }
 // ── Toques y teclas ──
 const f=$('cl-ficha'),limpiar=()=>{const x=f.querySelector('.cl-error');if(x)x.textContent='';};
 f.addEventListener('click',async e=>{const b=e.target.closest('[data-op]'),p=persona();if(!b||b.disabled||!p&&b.dataset.op!=='cerrar')return;limpiar();try{await accion(b.dataset.op,b,p);}catch(err){falla(err);}});
 f.addEventListener('submit',e=>{const x=e.target.closest('[data-form]'),p=persona();if(!x||!p)return;e.preventDefault();limpiar();guardarForm(x,p);});
 f.addEventListener('input',e=>{const p=persona();if(e.target.dataset.mensaje!=null&&p){h.textos.set(p.id,e.target.value);e.target.style.height='auto';e.target.style.height=e.target.scrollHeight+2+'px';}});
 f.addEventListener('change',async e=>{
  const x=e.target,d=x.dataset,p=persona();if(!p)return;limpiar();
  if(d.dato!=null){const k=d.dato;if(k.startsWith('c:'))anotar(p.chat.id,'categorias',[...x.closest('fieldset').querySelectorAll('input:checked')].map(i=>i.dataset.dato.slice(2)));else anotar(p.chat.id,k,k==='pidio_precio'?!!x.value:x.value);}
  else if(d.falta!=null){const [q,m]=x.value.split('|'),l=faltantes(p,salio(p));if(Number(q))l[d.falta]={q:Number(q),m:m||d.m};else delete l[d.falta];x.closest('li').classList.toggle('cl-falta',!!Number(q));f._html='';}
  else if(d.prod!=null){const l=pedidos(p).l[d.prod];l.prod=x.value;l.elegido=true;x.closest('li').classList.toggle('cl-duda',!x.value);f._html='';}
  else if(d.precio!=null){cotiza(p).si[x.checked?'add':'delete'](d.precio);f._html='';}
  else if(d.fecha!=null&&x.value){if(x.value<=h.A().hoy)return falla(Error('Elegí un día desde mañana.'));try{await elegirDia(p,F.sinDomingo(x.value));}catch(err){falla(err);}}
  else if(d.tipo)try{await h.cambiarTipo(p,x.value);}catch(err){x.value='';falla(err);}
 });
 document.addEventListener('keydown',e=>{
  if(!ab||e.defaultPrevented||document.querySelector('dialog[open]'))return;
  if(e.key==='Escape'){e.preventDefault();return cerrar();}
  if(e.key==='Tab'){const l=[...f.querySelectorAll('button:not([disabled]),a[href],input:not([disabled]),select:not([disabled]),textarea')].filter(x=>x.offsetParent),i=l.indexOf(document.activeElement);if(!l.length)return;if(e.shiftKey&&i<=0){e.preventDefault();l.at(-1).focus();}else if(!e.shiftKey&&i===l.length-1){e.preventDefault();l[0].focus();}}
 });
 // Se cierra desde cualquier lado (el fondo lo maneja index.html): el foco vuelve a la tarjeta.
 new MutationObserver(()=>{if(!$('clModal').classList.contains('open'))alCerrar();}).observe($('clModal'),{attributes:true,attributeFilter:['class']});
 return {abrir,cerrar,pintar,paraCargar,cargado(p){const c=p.reclamo||p.pedido;if(c)cargados.set(p.id,c.version);},olvidar(){cerrar();ab=null;borradores.clear();cargados.clear();sueltos.forEach(x=>clearTimeout(x.t));sueltos.clear();}};
};
