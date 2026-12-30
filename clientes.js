/* Clientes: un solo lugar para quien compra, quien compraba y quien recién escribe. Hoy, Personas, Semana, Por mes, Ordenar y, aparte, Proveedores y otros.
   Junta dos cosas ya cargadas: el seguimiento (seguimiento-clientes-ui.js, sale de los pedidos) y los chats de WhatsApp que manda la base (crm_leer). El grupo de cada uno lo decide
   clientes-grupos.js; los filtros están en clientes-filtros.js, la ficha en clientes-ficha.js, Semana en clientes-semana.js, Ordenar en clientes-ordenar.js y Por mes en clientes-mes.js.
   Consultas: los chats se leen una vez al entrar; después el aviso en vivo dice cuáles cambiaron y se piden solo esos. Cambiar de pestaña, filtrar, buscar o abrir una ficha no consulta nada
   (Por mes pide su mes al abrirlo). Nada se repite por reloj. No es una bandeja: no muestra conversaciones ni contesta. El Enter en WhatsApp lo toca siempre una persona. */
window.Clientes=(()=>{
 'use strict';
 const O=Operacion,G=ClientesGrupos,X=ClientesFiltros,{esc}=O,F=G.f,DIA=864e5,ARG=3*36e5,$=id=>document.getElementById(id);
 const TABS=[['hoy','Hoy','list'],['personas','Personas','users'],['semana','Semana','calendar-days'],['mes','Por mes','chart-column'],['ordenar','Ordenar','circle-check'],['agenda','Proveedores y otros','notebook-pen']];
 const COLS=[['contestar','Contestar','message-circle','Nadie espera respuesta.'],['toca','Les toca pedir','shopping-cart','Hoy no queda nadie.'],['segunda','Buscar la segunda compra','star','Hoy no queda nadie.'],['recuperar','Recuperar','undo-2','Por hoy ya está.']];
 const VENDE=['nueva','charla','nr','una','hab','atr','vol','dejo','paso'];
 // Lo que se está mirando.
 const E={tab:'hoy',q:'',f:{},filtrar:false,grupo:null,agenda:'todos',col:'contestar',acc:'',dia:'',ver:{},mes:null,fecha:null,seg:{estado:'cargando',html:''}};
 // Los chats de WhatsApp.
 const W={chats:null,revision:-1,listas:{},recuperar:{},error:'',cargando:false};
 let A=null;const ocupados=new Set(),textos=new Map();
 const conWa=()=>O.permitido('mensajes')&&PuestosMarcial.permite('menu.clientes')&&!!window.SegUI?.puedeVer(state.who),activa=()=>activeTab==='clientes',ver=t=>t==='mes'||t==='agenda'?conWa():t!=='ordenar'||conWa()||!!dudas().length;
 const nombre=p=>p.nombre||G.telefono(p.tel)||'Sin nombre',ico=(n,c='')=>mIco(n,c),uno=(n,a,b)=>n+' '+(n===1?a:b);
 const persona=id=>A?.porId.get(id)||(id?.startsWith('w:')?A?.personas.find(p=>p.chats.some(c=>c.id===id.slice(2))):null)||null;

 // ── Tiempos de atención: para la campanita cuentan solo los minutos en que se atiende ──
 const ceroDe=t=>Math.floor((t-ARG)/DIA)*DIA+ARG,diaSemana=t=>new Date(t-ARG).getUTCDay();
 function minutosDeAtencion(desde,horario,ahora=Date.now()){
  let n=0;
  for(let t=desde,i=0;t<ahora&&i<120;i++){
   const cero=ceroDe(t),d=diaSemana(t),h=horario?.[d===0?'domingo':d===6?'sabado':'semana'];
   if(h)n+=Math.max(0,Math.min(ahora,cero+h[1]*6e4)-Math.max(t,cero+h[0]*6e4));
   t=cero+DIA;
  }
  return n/6e4;
 }
 const tarde=t=>!!t&&!!resumen&&minutosDeAtencion(Date.parse(t),resumen.horario)>=resumen.minutos;
 const horaDe=t=>new Date(t).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'2-digit',minute:'2-digit',hour12:false});
 function hace(t){
  t=Date.parse(t);const m=Math.max(0,Math.floor((Date.now()-t)/6e4)),d=Math.round((ceroDe(Date.now())-ceroDe(t))/DIA);
  return !d?m<1?'recién':m<60?'hace '+m+' min':'hace '+Math.floor(m/60)+' h':d===1?'desde ayer '+horaDe(t):'desde '+F.cuando(F.diaDe(new Date(t).toISOString()),hoyArg());
 }

 // ── Aviso en vivo y campanita ──
 let quien=null,resumen=null,canal=null,vivo=false,cola=[],turno=0,luego=0,leyendo=false,pendiente=false;const mios=new Set();
 function aviso(){
  if(!resumen||quien!==state.who||!conWa())return null;
  // Avisa cuando alguien se demora. El número grande es el de la columna Contestar; abajo, cuántos de esos se pasaron del tiempo.
  const n=resumen.esperan.filter(e=>minutosDeAtencion(e*1e3,resumen.horario)>=resumen.minutos).length,r=resumen.reclamos;if(!n)return null;
  return {tipo:'mensaje',titulo:Math.max(n,resumen.contestar||0)+' para contestar',texto:uno(n,'espera','esperan')+' hace más de '+resumen.minutos+' minutos.'+(r?' Hay '+uno(r,'reclamo','reclamos')+' sin cerrar.':'')};
 }
 const recibir=r=>{resumen=r;quien=state.who;window.GestionUI?.actualizarCampana?.();};
 // Al entrar o si se cortó la conexión: un renglón dice si hay algo distinto.
 async function mirar(){
  if(!conWa())return;if(document.hidden){pendiente=true;return;}
  pendiente=false;const n=++turno;if(activa()&&!W.chats)return leer();
  try{
   const r=await RepartoRed.pedir(sb.from('crm_pulso').select('revision,resumen').eq('id',1).single());if(r.error||n!==turno)return;
   recibir(r.data.resumen);if(W.chats&&W.revision!==r.data.revision){W.revision=-1;procesar();}
  }catch{/* La campanita conserva lo último. */}
 }
 // Pide solo los chats que cambiaron. Si se perdió algún aviso en el medio, los trae todos.
 async function procesar(){
  if(!W.chats){cola=[];return;}
  if(cola.length>200){cola=[];W.revision=-1;}
  if(document.hidden||!activa()||leyendo||W.cargando)return;
  const l=cola.filter(([r])=>r>W.revision).sort((a,b)=>a[0]-b[0]),ids=[...new Set(l.filter(([r])=>!mios.has(r)).flatMap(x=>x[1]))];cola=[];
  if(W.revision<0||ids.length>60||l.some(([r],i)=>r!==W.revision+1+i))return leer();
  if(l.length)W.revision=l.at(-1)[0];if(!ids.length)return;
  leyendo=true;const de=quien;
  try{const r=await O.rpc('crm_leer',{p_ids:ids});if(de===state.who&&W.chats){poner(ids,r.gente);repintar();}}
  catch{W.revision=-1;}
  finally{leyendo=false;if(cola.length)procesar();}
 }
 const poner=(ids,l)=>{if(!W.chats)return;ids.forEach(id=>W.chats.delete(id));l.forEach(c=>W.chats.set(c.id,c));};
 async function leer(){
  if(!conWa()||W.cargando)return;const de=state.who;W.cargando=true;
  try{
   const {gente,revision,resumen:r,...resto}=await O.rpc('crm_leer');if(de!==state.who)return;
   Object.assign(W,resto,{revision,error:'',chats:new Map(gente.map(c=>[c.id,c]))});mios.clear();recibir(r);
  }catch(e){if(de===state.who)W.error='No se pudieron leer los chats de WhatsApp. Revisá la señal.';}
  finally{W.cargando=false;if(de===state.who){repintar();if(cola.length&&W.chats)procesar();}}
 }
 function revisar(){
  const va=conWa();document.body.classList.toggle('con-mensajes',va);
  if(va&&canal&&quien===state.who||!va&&!canal)return;
  if(canal)sb.removeChannel(canal);clearTimeout(luego);canal=resumen=null;cola=[];mios.clear();turno++;vivo=pendiente=false;quien=state.who;
  if(!va){W.chats=null;window.GestionUI?.actualizarCampana?.();return;}
  const este=canal=sb.channel('mensajes-cambios').on('postgres_changes',{event:'UPDATE',schema:'public',table:'crm_pulso'},m=>{
   if(este!==canal)return;recibir(m.new.resumen);if(m.new.agenda)SegUI.agendaEnVivo?.(m.new.agenda);cola.push([m.new.revision,m.new.chats||[]]);clearTimeout(luego);luego=setTimeout(procesar,700);
  }).on('system',{},m=>{
   if(este!==canal||m?.extension!=='postgres_changes')return;
   const volvio=!vivo&&m.status==='ok';vivo=m.status==='ok';if(volvio||!resumen)mirar();
  });
  este.subscribe(e=>{if(este===canal&&e!=='SUBSCRIBED'){const primera=!vivo&&!resumen;vivo=false;if(primera&&e!=='CLOSED')mirar();}});
 }
 // Una vez por minuto se actualizan los tiempos a la vista. Es cuenta del equipo: no consulta nada.
 setInterval(()=>{if(document.hidden||!state.who)return;window.GestionUI?.actualizarCampana?.();if(activa()&&A)Ficha.pintar();},60e3);

 // ── Cambios. La respuesta ya trae a la persona: no se vuelve a consultar ──
 const repintar=()=>{if(activa())SegUI.render();};
 function aplicar(r){if(r.revision)mios.add(r.revision);poner(r.ids,r.gente);repintar();return r;}
 // Si otro lo cambió antes, se trae ese chat en el momento: ya queda al día.
 const guardar=(c,fn,args)=>O.rpc(fn,{p_id:c.id,p_version:c.version,...args}).then(aplicar,async e=>{
  if(e.code==='40001')await O.rpc('crm_leer',{p_ids:[c.id]}).then(r=>{poner([c.id],r.gente);repintar();}).catch(()=>{});
  throw e;
 });
 const operar=(c,op,p={})=>guardar(c,'crm_operar',{p_op:op,p});
 // Mientras se guarda, los botones de esa persona no se pueden volver a tocar.
 async function ocupar(p,hacer){if(ocupados.has(p.id))return;ocupados.add(p.id);pintar();try{return await hacer();}finally{ocupados.delete(p.id);pintar();}}

 // ── El cálculo. Lo llama SegUI cada vez que cambian los pedidos, la agenda o los chats; devuelve el día que le toca a cada cliente, para Semana ──
 const cartera=()=>new Map((state.clientes||[]).map(c=>[G.norm(c.n),c]));
 function armar(calc,o){
  const dir=cartera();
  A=G.armar({hoy:o.hoy,calc,agenda:o.agenda,gente:W.chats?[...W.chats.values()]:[],reglas:{por_dia:W.recuperar.por_dia,entre:W.recuperar.entre,esperas:W.recuperar.esperas,particulares:W.recuperar.particulares,fuera_de_zona:W.recuperar.fuera_de_zona},calculado:SegClientes.diaCalculado,
   ocultas:calc.ocultas,alias:o.alias,escrito:n=>{const t=window.WhatsAppUI?.contactado(n,'');return t?F.diaDe(t):'';},telefono:n=>window.WhatsAppUI?.telefono?.(n)||''});
  const zonas=W.listas.zonas||['Santa Fe','Colastiné','Rincón','Arroyo Leyes','Santo Tomé','Sauce Viejo'],ayuda={direccion:n=>dir.get(G.norm(n))?.d||'',renglones:c=>c.n?(c.productos||[]).reduce((n,q)=>n+q.veces,0)/c.n:0,zonas};
  for(const p of A.personas){p.hoy=A.hoy;p.info=X.datos(p,ayuda);p.lugar=X.donde(p.info);}
  Ordenar.olvidar();
  return new Map(A.personas.filter(p=>p.c&&p.toca).map(p=>[p.c.clave,p.toca]));
 }

 // ── Dibujar. Cada parte cambia sola y solo si algo cambió: no se pierde lo que se está escribiendo ni el lugar ──
 function poner_(el,html){
  if(!el||el._html===html)return;const a=document.activeElement,dentro=a&&a!==el&&el.contains(a),k=dentro?['data-op','data-sc','data-filtro','data-ver','data-tipo','data-dato','data-falta','data-prod','data-precio','data-nota','data-mensaje','data-fecha'].find(x=>a.hasAttribute(x)):null;
  const clave=k&&'['+k+'="'+CSS.escape(a.getAttribute(k))+'"]'+['data-id','data-k','data-e'].filter(x=>a.hasAttribute(x)).map(x=>'['+x+'="'+CSS.escape(a.getAttribute(x))+'"]').join(''),cursor=k==='data-mensaje'||k==='data-nota'?a.selectionStart:null,texto=cursor!=null?a.value:null;
  el._html=html;el.innerHTML=html;
  const f=clave&&el.querySelector(clave);if(f){f.focus({preventScroll:true});if(cursor!=null){if(k==='data-nota')f.value=texto;f.setSelectionRange(cursor,cursor);}}
 }
 // Los de Proveedores y otros tienen su dibujo y un color suave cada uno; los fuertes quedan para el seguimiento.
 const DIBUJO={proveedor:'package',vende:'tag',transporte:'truck',equipo:'users',personal:'user',noquiere:'ban'},dibujo=k=>'<i class="cl-dib">'+ico(DIBUJO[k]||'notebook-pen','ico-sm')+'</i>';
 const chip=(p,g=p.grupo)=>'<span class="cl-g g-'+G.GRUPOS[g][1]+(DIBUJO[g]?' ap-'+g:'')+'">'+(G.SING[g]||G.GRUPOS[g][0])+'</span>';
 const botonWa=(p,directo)=>directo?p.tel?'<a class="cl-wa" href="https://wa.me/'+p.tel+'" target="_blank" rel="noopener" aria-label="'+esc('Abrir WhatsApp con '+nombre(p))+'">'+ico('message-circle')+'</a>':'':'<button type="button" class="cl-wa" data-op="escribir" data-id="'+esc(p.id)+'"'+(ocupados.has(p.id)?' disabled':'')+' aria-label="'+esc('Escribirle a '+nombre(p)+' por WhatsApp')+'">'+ico('message-circle')+'</button>';
 const nada=t=>'<p class="cl-nada">'+t+'</p>',mas=(k,n,t)=>n>0?'<button type="button" class="cl-mas" data-op="mas" data-k="'+k+'">'+(t||'Ver '+n+' más')+'</button>':'';
 // «Hoy», «Mañana», «Jueves 31», «14 de enero».
 const fecha=f=>{const n=F.dif(f,A.hoy);return n===0?'Hoy':n===1?'Mañana':n>1&&n<7?G.May(F.SEMANA[F.semana(f)])+' '+ +f.slice(8):F.larga(f);};
 const abre=(p,html,k='')=>'<button type="button" class="cl-abre'+(k?' '+k:'')+'" data-op="ver" data-id="'+esc(p.id)+'">'+html+'</button>';

 // Los clientes a los que hoy hay que escribirles, para «Elegir para WhatsApp».
 const deHoy=()=>['toca','segunda','recuperar'].flatMap(k=>A.columnas[k].filter(p=>X.pasa(p,E.f,'')).slice(0,k==='recuperar'?A.cupo:undefined)).filter(p=>p.c).map(p=>({clave:p.c.clave,nombre:p.c.nombre,atrasado:p.retraso>0}));
 // A quien espera respuesta se lo muestra casi siempre entero: que no quede nadie abajo sin verse.
 const POR={contestar:25};
 // Hoy: cuatro columnas. Los números son lo que queda por hacer hoy.
 const tarjeta=(p,col)=>{const [t,al]=G.dato(p,A.hoy);return '<li class="cl-tj" data-id="'+esc(p.id)+'">'+abre(p,'<b>'+esc(nombre(p))+'</b><span'+(al?' class="cl-al"':'')+'>'+esc(t)+'</span>')+botonWa(p,col==='contestar')+'</li>';};
 function hoy(){
  const con=X.activos(E.f).length>0,cols=COLS.filter(([k])=>k!=='contestar'||conWa()),t=new Date(A.hoy+'T12:00:00Z'),aca=cols.some(([k])=>k===E.col)?E.col:cols[0][0];   // en el celular se ve una columna por vez
  const html=cols.map(([k,t,i,vacia])=>{
   const l=A.columnas[k].filter(p=>X.pasa(p,E.f,'')),n=k==='recuperar'?Math.min(A.cupo,l.length):l.length,tope=E.ver[k]||POR[k]||10,va=l.slice(0,tope),corte=k==='recuperar'?va.slice(0,A.cupo):va,resto=va.slice(corte.length);
   return '<section class="cl-col cl-c-'+k+(k===aca?' cl-aca':'')+'" aria-label="'+t+'"><div class="cl-col-h">'+ico(i)+'<h2>'+t+'</h2><strong>'+n+'</strong></div>'+(corte.length?'<ul>'+corte.map(p=>tarjeta(p,k)).join('')+'</ul>':nada(con?'Ninguno coincide.':k==='contestar'&&!W.chats?W.error?'Sin datos de WhatsApp.':'Cargando…':vacia))+
    (resto.length?'<h3>Para los próximos días</h3><ul>'+resto.map(p=>tarjeta(p,k)).join('')+'</ul>':'')+mas(k,l.length-va.length,k==='recuperar'&&!resto.length?'Ver los que siguen ('+(l.length-va.length)+')':'')+'</section>';}).join('');
  const puede=SegUI.puede().agendar&&deHoy().length;
  return '<div class="cl-dia"><h1>'+G.May(F.SEMANA[t.getUTCDay()])+' '+t.getUTCDate()+'</h1><div class="cl-avance"><span class="cl-barrita"><i style="width:'+(A.total?100*A.listos/A.total:100)+'%"></i></span><b>'+(A.total?A.listos+' de '+A.total+' gestionados hoy':'Nada para hoy')+'</b>'+(A.pidieron?'<span class="cl-pidio">'+ico('shopping-cart','ico-sm')+uno(A.pidieron,'pidió hoy','pidieron hoy')+'</span>':'')+'</div>'+(puede?'<button type="button" class="cl-btn" data-op="elegir-hoy">'+ico('copy','ico-sm')+'Elegir para WhatsApp</button>':'')+'</div>'+
   '<div class="cl-elige" role="group" aria-label="Qué ver">'+cols.map(([k,t,i])=>'<button type="button" class="cl-c-'+k+'" data-op="col" data-k="'+k+'" aria-pressed="'+(k===aca)+'">'+ico(i)+'<b>'+(k==='recuperar'?Math.min(A.cupo,A.columnas[k].filter(p=>X.pasa(p,E.f,'')).length):A.columnas[k].filter(p=>X.pasa(p,E.f,'')).length)+'</b><span>'+({contestar:'Contestar',toca:'Les toca',segunda:'2.ª compra',recuperar:'Recuperar'})[k]+'</span></button>').join('')+'</div>'+
   '<div class="cl-cols cl-son-'+cols.length+'">'+html+'</div>';
 }

 // Personas: todos los que compran, compraban o preguntaron, en su grupo.
 // Los pedidos de los últimos 6 meses, un punto cada uno; en rojo, el tiempo sin pedir desde que le tocaba.
 function puntos(p){
  const AN=620,x=n=>6+(AN-12)*(180-n)/180,l=p.c.fechas.map(f=>F.dif(A.hoy,f)).filter(n=>n<=178),d=Math.min(178,p.dias);
  return '<svg class="cl-puntos" viewBox="0 0 '+AN+' 28" preserveAspectRatio="xMinYMid meet" role="img" aria-label="'+uno(l.length,'pedido','pedidos')+' en los últimos 6 meses">'+((p.retraso||p.fuera)&&d>3?'<rect x="'+x(d).toFixed(1)+'" y="6" width="'+(x(0)-x(d)).toFixed(1)+'" height="16" rx="8" fill="#F6CDD2"/>':'')+l.map(n=>'<circle cx="'+x(n).toFixed(1)+'" cy="14" r="5" fill="#1A7F4B"/>').join('')+'</svg>';
 }
 function renglon(p,conChip){
  const dias=p.c?p.dias:p.entrante?F.dif(A.hoy,p.entrante):null,q=p.c?'':G.quiere(p),aparte=G.AGENDA.includes(p.grupo);
  return '<li class="cl-pl" data-id="'+esc(p.id)+'">'+abre(p,'<span class="cl-quien"><b>'+esc(nombre(p))+'</b><small>'+esc([p.info.rubro,p.lugar].filter(Boolean).join(', ')||(p.nombre&&p.tel?G.telefono(p.tel):''))+'</small></span>'+(conChip?chip(p):'')+
   (p.c?puntos(p):'<span class="cl-que">'+esc(aparte?p.chat.ofrece||p.chat.nota||p.chat.resumen||'':q?'Quería '+G.minus(q):'')+'</span>')+
   '<span class="cl-dias">'+(dias==null?'':'<b>'+dias+'</b> '+(p.c?dias===1?'día sin pedir':'días sin pedir':dias===1?'día sin hablar':'días sin hablar'))+'</span><span class="cl-prox">'+(aparte?'':p.proxima?ico('calendar','ico-sm')+fecha(p.proxima):p.sinFecha?'Sin fecha':'')+'</span>')+
   (p.grupo==='noquiere'?'<span></span>':botonWa(p,aparte||p.espera))+'</li>';
 }
 const porProxima=(a,b)=>(a.proxima||'9').localeCompare(b.proxima||'9')||(a.turno??0)-(b.turno??0)||(a.dias??1e4)-(b.dias??1e4)||nombre(a).localeCompare(nombre(b));
 const puestos=()=>{const l=X.activos(E.f);return l.length?'<div class="cl-puestos">'+l.map(([k,v])=>{const t=X.FILTROS[k][0]+': '+X.dice(k,v);return '<button type="button" data-op="sacar" data-k="'+k+'" aria-label="'+esc('Sacar el filtro '+t)+'">'+esc(t)+ico('x','ico-sm')+'</button>';}).join('')+(l.length>1?'<button type="button" class="cl-lnk" data-op="quitar">Quitar todos</button>':'')+'</div>':'';};
 function personas(){
  if(E.grupo==null)E.grupo=['paso','dejo','atr','hab','nr'].find(k=>A.grupos[k].length)||'';
  const de=k=>A.grupos[k].filter(p=>X.pasa(p,E.f,'')),baldosa=k=>{const l=de(k),n=l.filter(p=>G.cambioHoy(p,A.hoy)).length;return '<button type="button" class="cl-gb g-'+G.GRUPOS[k][1]+'" data-op="grupo" data-k="'+k+'" aria-pressed="'+(k===E.grupo)+'"><strong>'+l.length+'</strong><em>'+(n?'+'+n+' hoy':'')+'</em>'+G.GRUPOS[k][0]+'</button>';};
  const fam=G.FAMILIAS.filter(([k])=>k!=='sin'||conWa()).map(([k,t,gs])=>'<section class="cl-fam cl-f-'+k+'"><h2>'+t+'<span>'+gs.reduce((n,g)=>n+de(g).length,0)+'</span></h2><div>'+gs.map(baldosa).join('')+'</div></section>').join('');
  const ap=G.AGENDA.filter(k=>A.grupos[k].length),aparte=conWa()&&ap.length?'<section class="cl-fam cl-ap"><h2>Aparte<span>'+ap.reduce((n,k)=>n+A.grupos[k].length,0)+'</span></h2><ul>'+ap.map(k=>'<li class="ap-'+k+'"><button type="button" data-op="aparte" data-k="'+k+'">'+ico(DIBUJO[k],'ico-sm')+'<span>'+G.GRUPOS[k][0]+'</span>'+'<b>'+A.grupos[k].length+'</b></button></li>').join('')+'</ul></section>':'';
  const g=E.grupo,l=(g?de(g):VENDE.flatMap(de)).sort(porProxima),tope=E.ver['g:'+g]||40,clientes=l.filter(p=>p.c);
  return '<div class="cl-rec">'+fam+aparte+'</div><section class="cl-lis"><header><h2>'+(g?G.GRUPOS[g][0]:'Todas las personas')+'</h2>'+(g?'<details class="cl-info"><summary aria-label="Qué quiere decir">'+ico('info')+'</summary><p>'+G.GRUPOS[g][3]+'</p></details>':'')+puestos()+'<b class="cl-son">'+l.length+'</b>'+
   (g&&clientes.length&&SegUI.puede().agendar?'<button type="button" class="cl-btn cl-fuerte" data-op="elegir">'+ico('message-circle','ico-sm')+'Elegir para WhatsApp</button>':'')+'</header>'+
   (l.length?'<ul>'+l.slice(0,tope).map(p=>renglon(p,!g)).join('')+'</ul>'+mas('g:'+g,l.length-tope,'Ver '+Math.min(40,l.length-tope)+' más de '+(l.length-tope)):nada(X.activos(E.f).length?'Ninguno coincide con los filtros.':'Hoy no hay nadie en este grupo.'))+'</section>'+
   (SegUI.puede().etiquetas?'<p class="cl-pie"><button type="button" class="cl-lnk" data-op="etiquetas">Etiquetas</button></p>':'');
 }

 // Lo que se busca aparece esté donde esté, también en Proveedores y otros.
 function hallados(){
  const q=G.norm(E.q),l=A.personas.filter(p=>X.busca(p,q)).sort((a,b)=>(G.norm(nombre(b)).includes(q)-G.norm(nombre(a)).includes(q))||(G.AGENDA.includes(a.grupo)-G.AGENDA.includes(b.grupo))||nombre(a).localeCompare(nombre(b))),tope=E.ver.q||40;
  return '<section class="cl-lis cl-busca"><header><h2>'+(l.length?uno(l.length,'persona','personas'):'Nadie coincide')+'</h2><button type="button" class="cl-btn" data-op="borrar-q">Borrar la búsqueda</button></header>'+(l.length?'<ul>'+l.slice(0,tope).map(p=>renglon(p,true)).join('')+'</ul>'+mas('q',l.length-tope,'Ver '+Math.min(40,l.length-tope)+' más de '+(l.length-tope)):nada('Probá con parte del nombre, del número o un producto.'))+'</section>';
 }

 // Proveedores y otros: una agenda. No aparecen en Hoy; si alguno pasa a comprar, se lo cambia a Cliente y entra al recorrido.
 const ES=[['consulta','Cliente'],['proveedor','Proveedores'],['vende','Nos quieren vender'],['transporte','Transporte'],['equipo','Equipo y trabajo'],['personal','Personales y otros']];
 const elegirTipo=p=>'<select data-tipo="'+esc(p.id)+'" aria-label="'+esc('Cambiar de grupo a '+nombre(p))+'"'+(ocupados.has(p.id)?' disabled':'')+'><option value="" selected disabled>Cambiar grupo</option>'+ES.filter(([k])=>k!==p.grupo).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select>';
 function agenda(){
  const g=E.agenda,todos=G.AGENDA.flatMap(k=>A.grupos[k]),l=(g==='todos'?todos:A.grupos[g]||[]).slice().sort((a,b)=>(b.entrante||b.ultimo||'').localeCompare(a.entrante||a.ultimo||'')),tope=E.ver['a:'+g]||40;
  const lado=[['todos','Todos',todos.length],...G.AGENDA.map(k=>[k,G.GRUPOS[k][0],A.grupos[k].length])].map(([k,t,n])=>'<li class="ap-'+k+'"><button type="button" data-op="agenda" data-k="'+k+'" aria-pressed="'+(k===g)+'">'+dibujo(k)+'<span>'+t+'</span><b>'+n+'</b></button></li>').join('');
  const fila=p=>{const a=p.chat,que=p.c?p.c.manual?.nota||'':a.ofrece||a.nota||(a.sin_leer?'Todavía sin leer':a.resumen)||'',u=p.entrante||p.ultimo;
   return '<li class="cl-ag ap-'+p.grupo+'" data-id="'+esc(p.id)+'">'+dibujo(p.grupo)+abre(p,'<span class="cl-quien"><b>'+esc(nombre(p))+'</b>'+(p.nombre?'<small>'+esc(G.telefono(p.tel))+'</small>':'')+'</span><span class="cl-que">'+esc(que)+'</span>'+(g==='todos'?chip(p):'')+'<span class="cl-prox">'+(u?G.May(F.cuando(u,A.hoy).replace(/^el (?=\d)/,'')):'')+'</span>')+
    (p.grupo==='noquiere'?'<button type="button" class="cl-btn" data-op="volver-a-escribir" data-id="'+esc(p.id)+'"'+(ocupados.has(p.id)?' disabled':'')+'>Volver a escribirle</button>':elegirTipo(p))+botonWa(p,true)+'</li>';};
  return '<div class="cl-dos"><ul class="cl-lado">'+lado+'</ul><section class="cl-lis cl-agl ap-'+g+'"><header>'+dibujo(g)+'<h2>'+(g==='todos'?'Proveedores y otros':G.GRUPOS[g][0])+'</h2><span class="cl-suave">No aparecen en el seguimiento.</span></header>'+(l.length?'<ul>'+l.slice(0,tope).map(fila).join('')+'</ul>'+mas('a:'+g,l.length-tope):nada('Todavía no hay nadie acá.'))+'</section></div>'+
   (W.puede_configurar?'<p class="cl-pie"><button type="button" class="cl-lnk" data-op="excluidos">Chats que no se guardan</button></p>':'');
 }

 const aFiltrar=()=>E.tab==='hoy'?COLS.flatMap(([k])=>A.columnas[k]):E.tab==='semana'?Semana.personas():A.personas.filter(p=>VENDE.includes(p.grupo));
 // El producto se busca escribiendo: la lista muestra los que hay, con cuántas personas.
 function buscarProducto(i){
  if(!i||i._ya)return;i._ya=true;const pone=v=>{if((E.f.producto||'')===v)return;E.f={...E.f,producto:v};E.ver={};pintar();};
  O.buscador(i,t=>X.opciones('producto',aFiltrar(),E.f,'').flatMap(g=>g[1]).filter(([v,,c])=>v!==X.SIN&&c&&O.clave(v).includes(X.unir(t))).map(([v,t2,c])=>({v:t2,t:uno(c,'persona','personas')})),pone);
  i.addEventListener('input',()=>{if(!i.value)pone('');});
 }
 function filtros(){
  const base=aFiltrar(),n=X.activos(E.f).length;
  return '<div class="cl-pf">'+Object.entries(X.FILTROS).filter(([k])=>k!=='vendedor'||E.f.vendedor||new Set(A.personas.map(p=>p.c?.vendedor).filter(Boolean)).size>1).map(([k,[t]])=>{if(k==='producto')return '<label class="op-con-lista">'+t+'<input data-producto placeholder="Escribí cuál" autocomplete="off" value="'+esc(E.f[k]||'')+'"'+(E.f[k]?' class="cl-puesto"':'')+'></label>';const v=E.f[k]||'',op=([v2,t2,c])=>'<option value="'+esc(v2)+'"'+(v2===v?' selected':'')+'>'+esc(t2)+' ('+c+')</option>';
   return '<label>'+t+'<select data-filtro="'+k+'"'+(v?' class="cl-puesto"':'')+'><option value="">Todos</option>'+X.opciones(k,base,E.f,'',W.listas).map(([g,l])=>g?'<optgroup label="'+esc(g)+'">'+l.map(op).join('')+'</optgroup>':l.map(op).join('')).join('')+'</select></label>';}).join('')+(n?'<button type="button" class="cl-lnk" data-op="quitar">Quitar filtros</button>':'')+'</div>';
 }

 const avisos=()=>[W.error&&'<div class="cl-aviso" role="alert"><span>'+W.error+'</span><button type="button" class="cl-btn" data-op="releer">Reintentar</button></div>',
  conWa()&&W.chats&&!W.prendido&&'<div class="cl-aviso"><span>Todavía no se están guardando los mensajes de WhatsApp.</span></div>',W.demorada&&W.prendido&&'<div class="cl-aviso"><span>La lectura de los chats está demorada: los más nuevos pueden estar incompletos.</span></div>',E.seg.aviso].filter(Boolean).join('');
 const dudas=()=>A?Ordenar.dudas():[];
 // Clientes recién empieza a mostrarse cuando están los pedidos: con una parte saldría un grupo equivocado.
 function cuerpo(){
  if(E.tab==='mes')return ClientesMes.dibujar(E,W.guardado_desde)+(W.puede_configurar?'<p class="cl-pie"><button type="button" class="cl-lnk" data-op="horario">Horario de atención</button></p>':'');
  if(E.seg.estado!=='ok')return E.seg.html||'<div class="cl-esq" aria-busy="true"><span class="m-oculto">Cargando…</span>'+'<i></i>'.repeat(4)+'</div>';
  if(!A)return '';if(E.q.trim())return hallados();
  return E.tab==='personas'?personas():E.tab==='semana'?Semana.dibujar():E.tab==='agenda'?agenda():E.tab==='ordenar'?Ordenar.dibujar():hoy();
 }
 function armazon(r){
  r.innerHTML='<div class="cl-barra"><nav class="cl-tabs" aria-label="Clientes"></nav><label class="cl-buscar">'+ico('search','ico-sm')+'<input type="search" id="cl-q" autocomplete="off" placeholder="Nombre, número o producto" aria-label="Buscar por nombre, número o producto"></label><div class="cl-f-boton"></div></div><div class="cl-avisos"></div><div class="cl-filtros"></div><div class="cl-cuerpo"></div>';
  r.querySelector('#cl-q').addEventListener('input',e=>{E.q=e.target.value;E.ver.q=0;pintar();});
 }
 function pintar(){
  const r=$('cl-raiz');if(!r||!activa())return;if(!r.firstChild)armazon(r);const de=c=>r.querySelector('.cl-'+c),busca=!!E.q.trim(),listo=E.seg.estado==='ok'&&!!A;
  if(!ver(E.tab))E.tab='hoy';const n=dudas().reduce((s,d)=>s+d.l.length,0),nf=X.activos(E.f).length,filtra=listo&&!busca&&['hoy','personas','semana'].includes(E.tab);
  poner_(de('tabs'),TABS.filter(([k])=>ver(k)).map(([k,t,i])=>'<button type="button" data-op="tab" data-k="'+k+'"'+(k===E.tab&&!busca?' aria-current="page"':'')+'>'+ico(i,'ico-sm')+t+(k==='ordenar'&&n?'<b>'+n+'</b>':'')+'</button>').join(''));
  const q=$('cl-q');if(q.value!==E.q)q.value=E.q;
  poner_(de('f-boton'),filtra?'<button type="button" class="cl-filt" data-op="filtrar" aria-expanded="'+E.filtrar+'">'+ico('sliders-horizontal','ico-sm')+'Filtrar'+(nf?'<b>'+nf+'</b>':'')+'</button>':'');
  poner_(de('avisos'),avisos());poner_(de('filtros'),!filtra?'':E.filtrar?filtros():E.tab!=='personas'?puestos():'');buscarProducto(r.querySelector('[data-producto]'));
  poner_(de('cuerpo'),cuerpo());Ficha.pintar();
 }

 // ── Escribirle: abre WhatsApp con el mensaje puesto. Un cliente queda anotado como «le escribí»; a quien nunca compró lo cuida la base (que no le escriban dos veces ni a demasiados en un día) ──
 const enlace=(tel,t)=>'https://wa.me/'+(tel||'')+(t?'?text='+encodeURIComponent(t):'');
 async function escribir(p){
  const t=(textos.get(p.id)??G.mensaje(p,A.hoy)).trim();if(!t)throw Error('Escribí el mensaje.');
  if(p.c){
   if(ocupados.has(p.id))return;window.open(enlace(p.tel,t),'_blank','noopener');if(!p.tel)toast('No tenemos su número: elegí el chat en WhatsApp.');
   textos.delete(p.id);return ocupar(p,()=>SegUI.escribio(p.c.clave));
  }
  if(!p.tel)throw Error('No tenemos su número.');
  const w=window.open('about:blank','_blank'),ya=p.abierto?.recupero.abierto,id=ya||crypto.randomUUID();
  await ocupar(p,async()=>{
   try{if(!ya)aplicar(await O.rpc('crm_recuperar',{p_id:id,p_chat:p.chat.id,p_op:'abrir'}));}catch(e){w?.close();throw e;}
   if(w){w.opener=null;w.location.href=enlace(p.tel,t);}else location.href=enlace(p.tel,t);
  });
  textos.delete(p.id);SegUI.avisoDeshacer('Se abrió WhatsApp. Tocá Enter allá.',async()=>aplicar(await O.rpc('crm_recuperar',{p_id:id,p_chat:p.chat.id,p_op:'anular'})));
 }
 // Qué contestó. A un cliente se le anota en su seguimiento; a los demás, en su chat. Si esperaba respuesta, deja de esperar.
 async function respondio(p,que,dia){
  const h=A.hoy;if(que!=='no_quiere')dia=dia||G.propone(p,que,h,A.R);
  return ocupar(p,async()=>{
   if(!p.c){for(const c of p.chats)await operar(c,'contesto',{que,...(dia?{dia}:{})});toast(dia?'Le escribimos '+F.conDia(dia,h):'No se le escribe más');return true;}
   const k=p.c.clave,ok=que==='no_quiere'?await SegUI.pausar(k,{nota:'No quiere más mensajes'}):await SegUI.registrar(k,...({stock:['tiene_stock',dia,''],vuelve:['otro',dia,'Pidió tiempo'],otro_lado:['otro',dia,'Compra en otro lado'],no_contesto:['otro',dia,'No contestó']})[que]);
   if(ok)for(const c of p.chats)if(c.espera_desde&&W.chats?.has(c.id))await operar(W.chats.get(c.id),'sin_espera');
   return ok;
  });
 }
 // Cambiar solo el día en que se le vuelve a escribir. No es otro contacto.
 const otroDia=(p,dia)=>ocupar(p,async()=>{if(p.c)return SegUI.otroDia(p.c.clave,dia);for(const c of p.chats)await operar(c,'contesto',{que:p.anotado.que,dia});toast('Le escribimos '+F.conDia(dia,A.hoy));return true;});
 // Un número unido por error: deja de ser de ese cliente y queda aparte. Se puede deshacer.
 async function separar(p,c){
  const n=c.cliente;await ocupar(p,()=>guardar(c,'crm_separar',{}));
  SegUI.avisoDeshacer((G.telefono(c.telefono)||'Ese número')+' ya no es de '+n+'.',async()=>{const x=W.chats?.get(c.id);if(x&&!x.cliente)await guardar(x,'crm_vincular',{p_cliente:n,p_nuevo:false});});
 }

 // ── Cargar: el mismo formulario de Cargar Pedido, con lo que se entendió ya puesto. Nada se guarda hasta tocar su botón ──
 const puedeCargar=()=>PuestosMarcial.visibleTab('cargar')!==false&&PuestosMarcial.permite('pedido.crear');
 function cargar(p,tipo){
  if(!puedeCargar())throw Error('Tu puesto no puede cargar pedidos.');const cliente=p.c?.nombre||p.chat?.cliente;
  if(!cliente)return unir(p,x=>cargar(x,tipo));
  const datos=Ficha.paraCargar(p,tipo);Ficha.cerrar();WhatsAppCarga.abrir({cliente,...datos,alGuardar(){Ficha.cargado(p);repintar();}});
 }
 // Unir el chat con su cliente. Si no está en la lista, se crea con ese nombre.
 function unir(p,seguir){
  const c=p.chat;if(!W.puede_vincular)throw Error('Falta decir qué cliente es. Pedíselo a un administrador.');const nombres=()=>(state.clientes||[]).map(x=>x.n);
  const x=O.formulario({titulo:'¿Qué cliente es?',texto:seguir?'Seguir':'Guardar',html:'<p class="cl-texto">Escribe <b>'+esc(nombre(p))+'</b>'+(p.nombre&&p.tel?' desde el '+esc(G.telefono(p.tel)):'')+'. Se elige una sola vez.</p>'+O.campo('Cliente','<input name="cliente" maxlength="120" placeholder="Buscar por nombre" value="'+esc(c.tipo!=='cliente'&&c.nombre||'')+'">','op-con-lista')+'<p class="cl-crear" role="status"></p>',
   async enviar(f){
    const v=f.cliente.value.trim(),n=O.exacto(nombres(),v);if(!v||!n&&!W.puede_crear)throw Error('Elegí un cliente de la lista.');
    await guardar(c,'crm_vincular',{p_cliente:n||v,p_nuevo:!n});if(!n&&!O.exacto(nombres(),v))state.clientes.push({n:v,d:''});
    // Uno nuevo entra también al seguimiento. Si es de otra persona, se dice: acá no va a figurar.
    if(!n)SegUI.recargar();else if(!seguir&&SegUI._estado.calc?.ocultas.has(G.norm(v)))toast('Guardado. A ese cliente lo sigue otra persona.');
    const y=persona('w:'+c.id);if(y&&seguir)setTimeout(()=>{try{seguir(y);}catch(e){toast(e.message);}});
   }}),ok=x.f.querySelector('[type=submit]'),base=ok.textContent;x.d.classList.add('cl-unir');
  const mira=()=>{const v=x.f.cliente.value.trim(),hay=!v||O.exacto(nombres(),v);x.f.querySelector('.cl-crear').textContent=hay?'':W.puede_crear?'No está en Clientes: se crea con ese nombre.':'No está en Clientes. Elegilo de la lista.';ok.textContent=!hay&&W.puede_crear?'Crear cliente'+(seguir?' y seguir':''):base;};
  O.buscador(x.f.cliente,t=>nombres().filter(n=>O.clave(n).includes(t)).map(v=>({v})),mira,{libre:true});x.f.cliente.addEventListener('input',mira);mira();
 }
 async function cambiarTipo(p,tipo){await ocupar(p,()=>operar(p.chat,'tipo',{tipo}));toast(tipo==='consulta'?'Pasó a Clientes':'Pasó a '+(ES.find(x=>x[0]===tipo)?.[1]||'otro grupo'));}

 function horario(){
  const h=resumen.horario,hora=m=>m==null?'':String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),DIAS=[['semana','Lunes a viernes'],['sabado','Sábado'],['domingo','Domingo']];
  O.formulario({titulo:'Horario de atención',html:'<p class="cl-texto">La campanita avisa cuando alguien espera más de estos minutos. Fuera del horario no cuentan. Dejá vacío el día que está cerrado.</p>'+O.campo('Avisar después de (minutos)','<input name="minutos" inputmode="numeric" value="'+resumen.minutos+'">')+
    DIAS.map(([k,t])=>'<h3>'+t+'</h3><div class="op-dos">'+O.campo('Desde','<input type="time" name="'+k+'-a" value="'+hora(h[k]?.[0])+'">')+O.campo('Hasta','<input type="time" name="'+k+'-b" value="'+hora(h[k]?.[1])+'">')+'</div>').join(''),
   async enviar(f){
    const min=t=>{const [a,b]=t.split(':').map(Number);return a*60+b;},p={minutos:Number(f.minutos.value||NaN),horario:{}};if(!Number.isInteger(p.minutos))throw Error('Los minutos van en números enteros.');
    for(const [k,t] of DIAS){const a=f[k+'-a'].value,b=f[k+'-b'].value;if(!a!==!b)throw Error(t+': completá las dos horas, o dejá las dos vacías.');p.horario[k]=a?[min(a),min(b)]:null;}
    await O.rpc('crm_configurar',{p});
   }});
 }
 async function excluidos(){
  const l=await O.rpc('crm_excluidos'),d=document.createElement('dialog');d.className='op-dialogo';d.setAttribute('aria-label','Chats que no se guardan');
  d.innerHTML='<form method="dialog"><header><h2>Chats que no se guardan</h2><button class="op-cerrar" aria-label="Cerrar">'+ico('x')+'</button></header><div class="op-cuerpo">'+(l.length?'<ul class="cl-lista">'+l.map(x=>'<li><span>'+esc(x.nombre)+'<small>Lo decidió '+esc(x.autor)+', '+O.hora(x.at)+'</small></span><button type="button" class="cl-btn" data-contacto="'+esc(x.contacto)+'">Volver a guardar</button></li>').join('')+'</ul>':nada('No hay ninguno.'))+'</div></form>';
  d.addEventListener('close',()=>d.remove());d.addEventListener('click',async e=>{const b=e.target.closest('[data-contacto]');if(!b)return;b.disabled=true;try{await O.rpc('crm_incluir',{p_contacto:b.dataset.contacto});b.closest('li').remove();toast('Se vuelve a guardar desde ahora');}catch(err){b.disabled=false;toast(err.message);}});
  document.body.append(d);d.showModal();
 }
 async function verMes(f){E.fecha=f||E.fecha;pintar();const m=await O.rpc('crm_mes',{p_mes:E.fecha||null});E.mes=m;pintar();}
 function ir(t){
  if(!TABS.some(x=>x[0]===t))return;const antes=E.tab;E.tab=t;Object.assign(E,{q:'',ver:{},acc:'',dia:''});if(t!==antes)E.filtrar=false;
  // Por mes pide su mes la primera vez.
  pintar();if(t==='mes'&&(!E.mes||E.mes.quien!==state.who))verMes().catch(e=>toast(e.message));scrollTo(0,0);
 }
 // La lista de donde salió: «Siguiente» en la ficha pasa al próximo.
 function lista(p,b){
  if(E.q.trim())return A.personas.filter(x=>X.busca(x,G.norm(E.q))).map(x=>x.id);
  if(E.tab==='personas')return (E.grupo?A.grupos[E.grupo]:VENDE.flatMap(k=>A.grupos[k])).filter(x=>X.pasa(x,E.f,'')).sort(porProxima).map(x=>x.id);
  if(E.tab==='agenda')return (E.agenda==='todos'?G.AGENDA.flatMap(k=>A.grupos[k]):A.grupos[E.agenda]).slice().sort((a,b)=>(b.entrante||'').localeCompare(a.entrante||'')).map(x=>x.id);
  if(E.tab==='semana')return Semana.lista(b.closest('[data-fecha]')?.dataset.fecha);
  return p.col?A.columnas[p.col].filter(x=>X.pasa(x,E.f,'')).map(x=>x.id):[];
 }
 async function accion(op,b){
  const k=b.dataset.k,p=b.dataset.id?persona(b.dataset.id):null;
  if(op==='tab')return ir(k);if(op==='col'){E.col=k;return pintar();}if(op==='dia'){E.dia=k;return pintar();}if(op==='acc'){E.acc=E.acc===k?'':k;return pintar();}if(op==='mostrar'){E.ver[k]=!E.ver[k];return pintar();}if(op==='mas'){E.ver[k]=(E.ver[k]||POR[k]||(/^[a-z]:|^q$/.test(k)?40:10))+(/^[a-z]:|^q$/.test(k)?40:20);return pintar();}
  if(op==='grupo'){E.grupo=E.grupo===k?'':k;return pintar();}if(op==='aparte'){E.agenda=k;return ir('agenda');}if(op==='agenda'){E.agenda=k;return pintar();}
  if(op==='filtrar'){E.filtrar=!E.filtrar;return pintar();}if(op==='sacar'){E.f={...E.f,[k]:''};return pintar();}if(op==='quitar'){E.f={};return pintar();}
  if(op==='borrar-q'){E.q='';pintar();return $('cl-q').focus();}if(op==='releer'){W.error='';pintar();return leer();}
  if(op==='etiquetas')return SegUI.abrirEtiquetas();if(op==='horario')return horario();if(op==='excluidos')return excluidos();if(op==='mes')return verMes(k);if(op==='detalle'){E.detalle=k;return pintar();}
  if(op==='elegir-hoy')return SegUI.preparar(deHoy);
  if(op==='elegir'){const g=E.grupo;return SegUI.preparar(()=>A.grupos[g].filter(x=>x.c&&X.pasa(x,E.f,'')).sort(porProxima).map(x=>({clave:x.c.clave,nombre:x.c.nombre})),G.GRUPOS[g][0]);}
  if(E.tab==='ordenar'&&await Ordenar.accion(op,b)!==false)return;if(!p)return;
  if(op==='ver'){if(!SegUI._estado.sinClick)Ficha.abrir(p,lista(p,b));return;}if(op==='escribir')return escribir(p);
  if(op==='volver-a-escribir')return volverAEscribir(p);
 }
 async function volverAEscribir(p){
  await ocupar(p,async()=>{for(const c of p.chats)if(c.no_insistir)await operar(c,'no_insistir',{si:false});if(p.c?.manual?.tipo==='pausa')await SegUI.retomar(p.c.clave);});if(!p.c)toast('Vuelve al seguimiento');
 }

 const h={E,W,poner:poner_,nombre,persona,chip,fecha,hace,tarde,textos,ocupados,operar,aplicar,ocupar,escribir,respondio,otroDia,separar,cargar,puedeCargar,unir,cambiarTipo,volverAEscribir,elegirTipo,botonWa,abre,nada,mas,pintar,repintar,conWa,A:()=>A};
 const Ficha=ClientesFicha(h),Ordenar=ClientesOrdenar({...h,ficha:Ficha}),Semana=ClientesSemana(h);
 const raiz=$('cl-raiz');
 raiz.addEventListener('click',async e=>{const b=e.target.closest('[data-op]');if(!b||b.disabled||b.matches('select,input'))return;try{await accion(b.dataset.op,b);}catch(err){toast(err.message||'No se pudo guardar.');}});
 raiz.addEventListener('change',async e=>{
  const x=e.target,d=x.dataset;
  if(d.filtro){E.f={...E.f,[d.filtro]:x.value};E.ver={};pintar();}
  else if(d.ver){E[d.ver]=d.ver==='solo_mes'?!!x.value:x.value;pintar();}
  else if(d.tipo){const p=persona(d.tipo);if(p)try{await cambiarTipo(p,x.value);}catch(err){x.value='';toast(err.message);}}
  else if(E.tab==='ordenar')Ordenar.cambio(x).catch(err=>toast(err.message));
 });
 raiz.addEventListener('keydown',e=>{if(e.target.id!=='cl-q')return;if(e.key==='Escape'&&E.q){e.preventDefault();E.q='';pintar();}else if(e.key==='Enter'){e.preventDefault();raiz.querySelector('.cl-busca [data-op=ver]')?.click();}});
 // La explicación de un grupo se cierra al tocar afuera.
 document.addEventListener('click',e=>{const d=raiz.querySelector('.cl-info[open]');if(d&&!d.contains(e.target))d.open=false;});

 window.addEventListener('marcial-permisos',()=>{
  if(quien!==state.who){W.chats=null;W.error='';Object.assign(E,{q:'',f:{},ver:{},mes:null,fecha:null,grupo:null});A=null;textos.clear();ocupados.clear();Ficha.olvidar();}
  revisar();if(activa()){if(conWa()&&!W.chats)leer();pintar();}
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden||!canal)return;if(pendiente||!resumen)mirar();else if(cola.length)procesar();window.GestionUI?.actualizarCampana?.();});

 let pedido=null;
 return {
  // Lo llama SegUI al abrir la pestaña. Volver no consulta de más: si los chats ya están, solo se piden los que cambiaron.
  entrar(){const t=pedido;pedido=null;Object.assign(E,{q:'',ver:{},acc:'',dia:'',filtrar:false,tab:t||'hoy'});if(conWa()){if(W.chats&&vivo)procesar();else leer();}pintar();},
  // SegUI avisa en qué anda: 'cargando', 'mal' (con su mensaje) u 'ok'.
  recibir(estado,html='',av=''){E.seg={estado,html,aviso:av};pintar();},
  armar,pintar,sinSeguimiento:()=>conWa(),aviso,minutosDeAtencion,permitido:conWa,
  abrir(t='hoy'){pedido=t;goTab('clientes');},verFicha(k){const p=persona('c:'+k);if(p)Ficha.abrir(p,[]);return !!p;},cerrar:()=>Ficha.cerrar(),grupo(k){const p=persona('c:'+k);return p?chip(p):'';},_estado:{E,W,get A(){return A;}}
 };
})();
