/* Vencimientos: cada ingreso de un producto es un lote, con su fecha, su cantidad y su número (sale solo, por producto y desde 000).
   Acá viven también los datos que usa Alertas (alertas.js): las dos pantallas y la campanita salen de la misma respuesta de la base.
   Lo vendido de cada lote lo cuenta la base con los pedidos cargados o despachados después de anotarlo. Nunca saca un lote solo: eso lo hace siempre una persona.
   Consultas: una al entrar y una cuando otra persona cambia algo o, con una de las dos abierta, cuando cambia un pedido que lleva algo anotado. Guardar, terminar o deshacer ya traen todo al día; pasar de una pantalla a la otra, filtrar y buscar no consultan.
   La ficha de un producto y el historial piden lo suyo al abrirlos. Nada se repite por reloj. */
window.Vencimientos=(()=>{
 'use strict';
 const O=Operacion,{esc,clave,numero,escribir}=O,TABS=['vencimientos','alertas'],MESES=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
 const chico=matchMedia('(max-width:767.98px)'),cel=()=>chico.matches,$=(s,r=document)=>r.querySelector(s);
 const ve=()=>O.permitido('vencimientos')||O.permitido('alertas'),activa=()=>TABS.includes(activeTab);
 const ico=(n,c='')=>mIco(n,c);
 // Lo que se está mirando en la pantalla abierta.
 const E={vista:'ahora',tipo:'todo',q:'',buscar:false,col:null,ver:{}};
 // Se entra siempre sin filtros: un filtro olvidado escondería lo que está por vencer.
 const limpio=(col=null)=>Object.assign(E,{vista:'ahora',tipo:'todo',q:'',buscar:false,col,ver:{}});
 let D=null,leido=0;

 // ── Cómo se escribe cada cosa ──
 const num3=n=>String(n).padStart(3,'0'),lote=n=>'<span class="vn-lote">Lote '+num3(n)+'</span>';
 const CORTAS={caja:['caja','cajas'],tira:['tira','tiras'],unidad:['un.','un.'],kg:['kg','kg']},cuanto=(n,u)=>n==null?'':O.cant(n)+' '+(CORTAS[u]?CORTAS[u][Number(n)===1?0:1]:u||'');
 // Lo que queda de un lote, y de cuánto era si ya se vendió algo.
 const vendio=l=>l.entraron!=null&&Number(l.entraron)>Number(l.quedan),queda=(l,todo)=>l.quedan==null?'':!(l.quedan>0)?'Se vendió todo':(Number(l.quedan)===1?'Queda ':'Quedan ')+(todo&&vendio(l)?O.cant(l.quedan)+' de '+cuanto(l.entraron,l.unidad):cuanto(l.quedan,l.unidad));
 const partes=f=>f.split('-').map(Number),lejos=f=>Math.abs((Date.parse(f)-Date.parse(hoyArg()))/864e5)>330;
 const fecha=f=>{const [a,m,d]=partes(f);return d+' '+MESES[m-1]+(lejos(f)?' '+a:'')};
 const largo=f=>Number(f.slice(8))+' de '+['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'][Number(f.slice(5,7))-1];
 // El bloque de color: cuántos días faltan, o la fecha si es para dentro de mucho.
 function dias(l){
  const n=l.dias;if(n===0)return '<strong>Hoy</strong>';
  if(n>45||n<-99){const [a,m,d]=partes(l.vence);return '<strong>'+d+'</strong>'+MESES[m-1]+(lejos(l.vence)?' '+a:'');}
  return (n<0?'hace':'')+'<strong>'+Math.abs(n)+'</strong>'+(Math.abs(n)===1?'día':'días');
 }
 const COLS=[['rojo','Vencidos','triangle-alert','Vencidos',l=>l.dias<0],['naranja','En 7 días','clock','7 días',l=>l.dias>=0&&l.dias<=7],['ambar','En 30 días','calendar','30 días',l=>l.dias>7&&l.dias<=30],['verde','Después','circle-check','Después',l=>l.dias>30]];
 const color=l=>COLS.find(c=>c[4](l))[0];

 // ── Los datos y el aviso en vivo ──
 let quien=null,resumen=null,canal=null,vivo=false,ultima=null,leyendo=false,pendiente=false,espera=0,turno=0,diaPedido='',guardando=0,despues=false,firma='',esperaP=0;
 // Los pedidos que llevan algún producto anotado, tal como los tiene la app: si cambian, cambió lo vendido.
 function pedidos(){
  const ps=new Set((D?.lotes||[]).map(l=>clave(l.producto))),G=window.GestionUI,es=n=>ps.has(clave(G?.alias?.(n)||n));if(!ps.size)return '';
  return (state.pedidos||[]).filter(p=>p.estado!=='Cancelado').flatMap(p=>(p.items||[]).filter(i=>es(i.prod)).map(i=>[p.id,i.id,i.cantidadEntregada??i.qty,i.unidades,i.fetear].join())).sort().join(';');
 }
 // Una respuesta vieja que llega tarde no pisa a la nueva.
 function recibir(r){
  const n=r.resumen||r;if(quien===state.who&&resumen&&n.revision<resumen.revision)return;
  resumen=n;quien=state.who;if(r.lotes){D=r;leido=Date.now();firma=pedidos();}
  window.GestionUI?.actualizarCampana?.();
 }
 const alDia=()=>vivo&&!!D&&quien===state.who&&D.resumen.revision===(ultima??D.resumen.revision)&&D.hoy===hoyArg()&&Date.now()-leido<6e5&&firma===pedidos();
 // Con una de las dos pantallas abierta se trae todo; si no, solo el renglón de la campanita.
 async function leer(){
  if(!ve())return;
  if(document.hidden||leyendo){pendiente=true;return;}
  pendiente=false;leyendo=true;const n=++turno;
  try{
   if(activa()){await O.cargar(activeTab);if(P&&P.revision!==D?.resumen.revision)await traerFicha();if(E.vista==='historial'&&activeTab==='vencimientos')await historial();}
   else if(O.permitido('alertas')){const r=await O.rpc('vencimientos_resumen');if(n===turno)recibir(r);}
  }catch{/* La campanita conserva lo último. */}
  finally{leyendo=false;if(pendiente&&!document.hidden){pendiente=false;if(ultima!==resumen?.revision)leer();}}
 }
 // El aviso de lo que uno mismo guarda puede llegar antes que la respuesta: se espera, porque la respuesta ya lo trae.
 async function propio(f){
  guardando++;
  try{return await f();}
  finally{if(!--guardando&&despues){despues=false;setTimeout(()=>{if(canal&&ultima!==resumen?.revision)leer();},60);}}
 }
 function revisar(){
  const va=ve();document.body.classList.toggle('con-alertas',O.permitido('alertas'));
  if(va&&canal&&quien===state.who||!va&&!canal)return;
  if(canal)sb.removeChannel(canal);clearTimeout(espera);cerrarTodo();canal=resumen=ultima=D=H=null;turno++;vivo=pendiente=false;quien=state.who;
  limpio();
  if(!va){window.GestionUI?.actualizarCampana?.();return;}
  const este=canal=sb.channel('vencimientos-cambios').on('postgres_changes',{event:'UPDATE',schema:'public',table:'vencimientos_pulso'},m=>{
   if(este!==canal)return;ultima=m.new.revision;clearTimeout(espera);
   espera=setTimeout(()=>{if(guardando)despues=true;else if(este===canal&&(leyendo||ultima!==resumen?.revision))leer();},400);
  }).on('system',{},m=>{
   if(este!==canal||m?.extension!=='postgres_changes')return;
   const volvio=!vivo&&m.status==='ok';vivo=m.status==='ok';if(volvio||!resumen)leer();
  });
  este.subscribe(e=>{if(este===canal&&e!=='SUBSCRIBED'){const primera=!vivo&&!resumen;vivo=false;if(primera&&e!=='CLOSED')leer();}});
 }
 // La app ya recibe los pedidos en vivo y avisa acá cada vez que los actualiza. Se vuelve a leer solo si cambió uno con algo anotado, y como mucho cada medio minuto.
 function alRefrescar(){
  if(!activa()||!D||esperaP||firma===pedidos())return;
  esperaP=setTimeout(()=>{esperaP=0;if(activa()&&D&&firma!==pedidos())leer();},Math.max(800,leido+3e4-Date.now()));
 }
 // La app quedó abierta de un día para el otro: se vuelve a leer una vez.
 function nuevoDia(){if(resumen&&quien===state.who&&resumen.hoy!==hoyArg()&&diaPedido!==hoyArg()){diaPedido=hoyArg();setTimeout(leer,0);}}

 // ── Piezas que comparten las dos pantallas ──
 // Cada parte cambia sola y solo si algo cambió: no se pierde lo que se está escribiendo.
 function poner(el,html){
  if(!el||el._html===html)return;const a=document.activeElement,k=a&&a!==el&&el.contains(a)&&a.dataset.op&&'[data-op="'+a.dataset.op+'"]'+(a.dataset.id?'[data-id="'+a.dataset.id+'"]':'')+(a.dataset.k?'[data-k="'+a.dataset.k+'"]':'');
  el._html=html;el.innerHTML=html;if(k)el.querySelector(k)?.focus({preventScroll:true});
 }
 const boton=(op,html,clase='',extra='')=>'<button type="button" class="'+clase+'" data-op="'+op+'" '+extra+'>'+html+'</button>';
 const coincide=l=>{const q=clave(E.q);if(E.tipo!=='todo'&&l.tipo!==E.tipo)return false;if(!q)return true;const n=/^(?:lote )?0*(\d{1,4})$/.exec(q)?.[1];return clave(l.producto).includes(q)||n!=null&&l.lote===Number(n);};
 const seg=()=>'<div class="vn-seg" role="group" aria-label="Qué se muestra">'+[['todo','Todo'],['fresco','Frescos'],['seco','Secos']].map(([k,t])=>boton('tipo',t,'','data-k="'+k+'" aria-pressed="'+(E.tipo===k)+'"')).join('')+'</div>';
 const buscador='<label class="vn-bus">'+ico('search','ico-sm')+'<input type="search" name="q" autocomplete="off" placeholder="Producto o lote" aria-label="Buscar por producto o número de lote"></label>';
 const avisos=tab=>O.avisoPendiente(tab)+(O.fallo(tab)?'<div class="op-aviso" role="alert"><span>'+esc(O.fallo(tab))+'</span>'+O.boton('actualizar','Reintentar')+'</div>':'');
 const ocupados=new Set(),quieto=l=>ocupados.has(l.id)?' disabled':'';
 const tilde=l=>boton('fin',ico('check'),'vn-fin','data-id="'+l.id+'" aria-label="Se terminó '+esc(l.producto)+', lote '+num3(l.lote)+'"'+quieto(l));
 const abre=(l,dentro)=>boton('ficha',dentro,'vn-abre','data-id="'+l.id+'" data-k="'+esc(l.clave)+'"');
 // Una tarjeta: el bloque de días, el producto con su lote y cantidad, y lo que vaya a la derecha.
 const tarjeta=(l,fin=tilde(l),clase='')=>'<li class="vn-t '+clase+'"><div class="vn-d">'+dias(l)+'</div>'+abre(l,'<b>'+esc(l.producto)+'</b><span>'+lote(l.lote)+(l.quedan>0?cuanto(l.quedan,l.unidad):queda(l))+'</span>')+fin+'</li>';
 const columna=(c,titulo,icono,n,dentro,clase='')=>'<section class="vn-col '+c+' '+clase+'"><div class="vn-col-h">'+ico(icono)+'<h2>'+titulo+'</h2><strong>'+n+'</strong></div>'+dentro+'</section>';
 const contador=(k,c,n,t)=>boton('col','<strong>'+n+'</strong>'+t,c,'data-k="'+k+'" aria-pressed="'+(E.col===k)+'"');
 const nada=t=>'<p class="vn-nada">'+t+'</p>';
 const cargando=n=>'<div class="vn-esq" aria-label="Cargando">'+'<i></i>'.repeat(n)+'</div>';
 // El mensaje queda escrito en WhatsApp y lo manda una persona.
 function mensaje(l,c){return 'Hola, ¿cómo están? Tenemos '+l.producto+' para entregar estos días'+(l.vence?', con vencimiento el '+largo(l.vence):'')+'. ¿Les separo '+(c.cantidad?O.conMedida(c.cantidad,c.unidad):'')+'?';}
 const wa=(l,c)=>'<a class="vn-wa" data-op="wa" '+(c.tel?'':'data-sin="1" ')+'href="https://wa.me/'+(c.tel||'')+'?text='+encodeURIComponent(mensaje(l,c))+'" target="_blank" rel="noopener" aria-label="'+esc('Escribirle a '+c.nombre+' por WhatsApp')+'">'+ico('message-circle')+'</a>';
 const llevo=c=>cuanto(c.cantidad,c.unidad)+' el '+fecha(c.ultima);

 // Abajo, lo que se acaba de hacer y cómo volver atrás.
 let tostada=null,apagar=0;
 function avisar(texto,...acciones){
  tostada?.remove();clearTimeout(apagar);const t=tostada=document.createElement('div');t.className='vn-aviso';t.setAttribute('role','status');t.innerHTML='<span>'+esc(texto)+'</span>';
  acciones.forEach(([nombre,hacer])=>{const b=document.createElement('button');b.type='button';b.textContent=nombre;b.onclick=async()=>{t.remove();try{await hacer();}catch(e){falla(e);}};t.append(b);});
  // Con una ventana abierta tiene que ir adentro: lo de afuera no se puede tocar.
  ([...document.querySelectorAll('dialog[open]')].pop()||document.body).append(t);apagar=setTimeout(()=>t.remove(),9000);
 }
 function falla(e){toast(e.message);if(e.code!=='40001'&&e.code!=='P0001')return;O.cargar(activa()?activeTab:'vencimientos');if(E.vista==='historial'&&activeTab==='vencimientos')historial();if(P)traerFicha();}

 // ── Terminar y deshacer ──
 // Lo que ya venció queda anotado como vencido, con lo que quedaba; si en realidad se había vendido, se corrige en el mismo aviso.
 async function pasar(l,estado){
  if(ocupados.has(l.id))return;ocupados.add(l.id);pintar();
  try{
   const r=await propio(()=>O.rpc('vencimiento_terminar',{p_id:l.id,p_version:l.version,p_estado:estado}));recibir(r);
   const x={...l,cantidad:l.quedan??l.cantidad,version:r.hecho.version,estado,dia:hoyArg()};if(Array.isArray(H))H=[...estado==='activo'?[]:[x],...H.filter(t=>t.id!==l.id)];
   if(P?.clave===l.clave&&P.datos){P.revision=r.resumen.revision;P.datos.terminados=P.datos.terminados.filter(t=>t.id!==l.id);if(estado!=='activo')P.datos.terminados=[x,...P.datos.terminados].sort((a,b)=>b.lote-a.lote);}
   return x;
  }finally{ocupados.delete(l.id);pintar();}
 }
 async function terminar(l,estado=l.dias<0&&l.quedan>0?'vencido':'terminado'){
  const x=await pasar(l,estado);if(!x)return;const volver=['Deshacer',async()=>{await pasar(x,'activo');}];
  if(estado==='vencido')avisar('Lote '+num3(l.lote)+' se venció',['Se vendió',()=>terminar(x,'terminado')],volver);else avisar('Lote '+num3(l.lote)+' terminado',volver);
 }

 // Uno ya tildado vuelve a la lista cuando se quiera, desde el historial o desde la ficha: sigue con su número, su fecha y lo que quedaba.
 async function devolver(l){if(await pasar(l,'activo'))avisar('Lote '+num3(l.lote)+' de '+l.producto+' volvió a la lista');}
 const vuelve=t=>boton('devolver',ico('rotate-ccw','ico-sm')+'Devolver','vn-dev','data-id="'+t.id+'" aria-label="Devolver a la lista '+esc(t.producto)+', lote '+num3(t.lote)+'"'+quieto(t));

 // ── Anotar: la barra de la PC y la pantalla del celular tienen los mismos campos ──
 const MEDIDAS=[['caja','cajas'],['unidad','un.'],['kg','kg'],['tira','tiras']],opciones=u=>MEDIDAS.map(([k,t])=>'<option value="'+k+'"'+(k===u?' selected':'')+'>'+t+'</option>').join('');
 const pasos=(nombre,valor,u)=>'<span class="vn-can"><button type="button" data-paso="-1" aria-label="Uno menos">'+ico('minus')+'</button><input name="'+nombre+'" inputmode="decimal" autocomplete="off" value="'+escribir(valor)+'" aria-label="Cantidad"><button type="button" data-paso="1" aria-label="Uno más">'+ico('plus')+'</button>'+(u?'<select name="unidad" aria-label="Medida">'+opciones(u)+'</select>':'')+'</span>';
 const campos=()=>'<label class="vn-c vn-c-prod"><span>Producto</span><input name="producto" placeholder="Buscar producto"></label><label class="vn-c"><span>Vence</span><input name="vence" type="date"></label><div class="vn-c"><span>Cantidad</span>'+pasos('cantidad',null,'caja')+'</div><output class="vn-sera">Lote<b>–</b></output>';
 function moverPaso(b){const i=b.parentNode.querySelector('input'),n=numero(i.value)||0,x=Math.max(0,Math.round((n+Number(b.dataset.paso))*1000)/1000);i.value=x?escribir(x):'';i.dispatchEvent(new Event('input',{bubbles:true}));}
 const elegido=f=>O.exacto(O.productos().map(p=>p.n),f.producto.value);
 // El que sigue, según lo último que se leyó. El definitivo lo pone la base al guardar.
 function verLote(f){const p=f.producto.value.trim()&&elegido(f);f.querySelector('.vn-sera b').textContent=p?num3(D?.numeros[p]||0):'–';}
 // El cursor queda en Producto; la lista aparece recién al escribir, para no tapar lo que se acaba de anotar.
 function alProducto(f){f.producto.focus();f.querySelector('.op-opciones').hidden=true;}
 function prepararNota(f,alGuardar){
  const msj=f.querySelector('.vn-msj'),decir=(t,campo)=>{msj.textContent=t;campo?.focus();};let ocupado=false;
  const elegir=()=>{verLote(f);const p=elegido(f);if(p)f.unidad.value=O.medidaDe(p);};
  O.buscaProducto(f.producto,()=>{elegir();f.vence.focus();});f.producto.addEventListener('change',elegir);
  O.cuidarFecha(f.vence,365,3650);f.querySelector('.vn-ojo').append(f.vence.parentNode.querySelector('.op-ojo'));
  f.addEventListener('input',()=>{msj.textContent='';});
  f.addEventListener('click',e=>{const b=e.target.closest('[data-paso]');if(b)moverPaso(b);});
  f.addEventListener('submit',async e=>{
   e.preventDefault();if(ocupado)return;const producto=elegido(f),cantidad=numero(f.cantidad.value),vence=f.vence.value,unidad=f.unidad.value,otro=e.submitter?.value==='otro';
   if(!producto)return decir('Elegí un producto de la lista.',f.producto);if(!vence)return decir('Elegí la fecha de vencimiento.',f.vence);if(!(cantidad>0))return decir('Poné la cantidad.',f.cantidad);
   // El identificador nace una sola vez por lote: si hay que reintentar, no se duplica.
   const id=f._id||=crypto.randomUUID(),bs=[...f.querySelectorAll('button')];ocupado=true;bs.forEach(b=>b.disabled=true);
   try{
    const r=await propio(()=>O.guardar('vencimientos','Lote de '+producto,'vencimiento_guardar',{p:{id,producto,vence,cantidad,unidad}}));f._id=null;recibir(r);
    f.producto.value=f.vence.value=f.cantidad.value='';f.vence.dispatchEvent(new Event('change'));verLote(f);alGuardar(otro);
    avisar(producto+', lote '+num3(r.hecho.lote)+' anotado',['Deshacer',async()=>{recibir(await propio(()=>O.rpc('vencimiento_borrar',{p_id:id,p_version:r.hecho.version})));pintar();}]);
   }catch(err){decir(err.message);}
   finally{ocupado=false;bs.forEach(b=>b.disabled=false);pintar();if(otro||!cel())alProducto(f);}
  });
 }
 function ventana(clase,html){
  const d=document.createElement('dialog');d.className='vn-dlg '+clase;d.innerHTML=html;document.body.append(d);d.showModal();
  d.addEventListener('close',()=>{if(tostada&&d.contains(tostada))document.body.append(tostada);d.remove();});
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-cerrar]'))d.close();});
  return d;
 }
 const volver=t=>'<div class="vn-dlg-h"><button type="button" data-cerrar aria-label="Volver">'+ico('arrow-left')+'</button><h1>'+t+'</h1></div>';
 function pantallaAnotar(){
  const d=ventana('vn-anotar',volver('Anotar')+'<form novalidate><div class="vn-campos">'+campos()+'<p class="vn-ojo"></p></div><div class="vn-pie"><p class="vn-msj" role="alert"></p><button type="submit" class="vn-bot">'+ico('check')+'Guardar</button><button type="submit" value="otro" class="vn-bot vn-claro">Guardar y anotar otro</button></div></form>');
  prepararNota(d.querySelector('form'),otro=>{if(!otro)d.close();});alProducto(d.querySelector('form'));
 }

 // ── Corregir un lote: lo que queda, la fecha o si es fresco ──
 // La cantidad viaja solo si se tocó: es que alguien contó, y lo vendido se descuenta de nuevo desde ahí.
 function corregir(l){
  const x=O.formulario({titulo:l.producto+', lote '+num3(l.lote),html:'<div class="vn-corregir">'+'<div class="vn-c"><span>Quedan</span>'+pasos('cantidad',l.quedan,l.unidad||'unidad')+'</div><div class="vn-c"><span>Entraron</span>'+pasos('entraron',l.entraron)+'</div><label class="vn-c"><span>Vence</span><input name="vence" type="date" value="'+l.vence+'"></label>'+
    '<div class="op-medios" role="radiogroup" aria-label="Fresco o seco">'+[['fresco','Fresco'],['seco','Seco']].map(([k,t])=>'<label><input type="radio" name="tipo" value="'+k+'"'+(l.tipo===k?' checked':'')+'><span>'+t+'</span></label>').join('')+'</div>'+
    (l.de_compra?'':'<button type="button" class="op-btn op-suave" data-borrar>'+ico('trash-2','ico-sm')+'Borrar, lo anoté por error</button>')+'</div>',
   async enviar(f){
    const cantidad=numero(f.cantidad.value),entraron=numero(f.entraron.value),conto=cantidad!==Number(l.quedan)||f.unidad.value!==l.unidad;if(conto&&!(cantidad>0))throw Error('Poné cuánto queda. Si no queda nada, tocá «Se terminó».');if(!f.vence.value)throw Error('Elegí la fecha de vencimiento.');if(entraron!==null&&!(entraron>0))throw Error('Revisá cuánto entró.');
    try{recibir(await propio(()=>O.rpc('vencimiento_guardar',{p:{id:l.id,version:l.version,vence:f.vence.value,cantidad:conto?cantidad:null,entraron:entraron===null?null:Math.max(entraron,cantidad),unidad:f.unidad.value,tipo:f.tipo.value}})));if(P)P.revision=D.resumen.revision;}
    catch(e){if(e.code==='40001')O.cargar(activeTab);throw e;}finally{pintar();}
   }});
  O.cuidarFecha(x.f.vence,365,3650);x.f.addEventListener('click',e=>{const b=e.target.closest('[data-paso]');if(b)moverPaso(b);});
  const b=x.f.querySelector('[data-borrar]');if(b)b.onclick=async()=>{if(!confirm('¿Borrar el lote '+num3(l.lote)+' de '+l.producto+'?'))return;b.disabled=true;try{recibir(await propio(()=>O.rpc('vencimiento_borrar',{p_id:l.id,p_version:l.version})));if(P)P.revision=D.resumen.revision;x.d.close();toast('Borrado');}catch(e){b.disabled=false;x.error(e.message);}pintar();};
 }

 // ── La ficha de un producto ──
 let P=null;
 async function traerFicha(){
  const p=P;if(!p)return;p.mal='';const rev=D?.resumen.revision;
  try{const r=await O.rpc('vencimientos_producto',{p_clave:p.clave});if(P===p){p.datos=r;p.revision=rev;}}catch(e){p.mal='No se pudo leer. '+e.message;}
  if(P===p)pintarFicha();
 }
 // Desde Alertas se ofrece el lote que se tocó, y en el celular los clientes van antes que los terminados.
 function abrirFicha(k,nombre,id){
  const al=activeTab==='alertas',d=ventana('vn-ficha'+(al?' vn-de-al':''),'<div class="vn-f"></div>');P={clave:k,nombre,d,ver:{},lote:al?id:null};const p=P;
  d.addEventListener('close',()=>{if(P===p)P=null;});d.addEventListener('click',clic);
  pintarFicha();traerFicha();
 }
 function pintarFicha(){
  if(!P)return;const d=P.datos,ls=(D?.lotes||[]).filter(l=>l.clave===P.clave),c=cel(),nombre=ls[0]?.producto||P.nombre,anota=D?.anota;
  const lt=l=>'<li class="'+color(l)+'"><div class="vn-d">'+dias(l)+'</div><strong>'+num3(l.lote)+'</strong><'+(anota?'button type="button" data-op="corregir" data-id="'+l.id+'" aria-label="Corregir el lote '+num3(l.lote)+'"':'div')+' class="vn-q"><span>'+queda(l,!c)+'<small>'+vence(l)+(l.aparte?'. Salieron '+aparte(l)+' sin descontar':'')+'</small></span>'+(anota?ico('pencil','ico-sm')+'</button>':'</div>')+(c?tilde(l):boton('fin',ico('check','ico-sm')+(l.dias<0?'Ya se sacó':'Se terminó'),'vn-btn','data-id="'+l.id+'"'+quieto(l)))+'</li>';
  const ahora=ls.length?'<ul class="vn-lts">'+ls.map(lt).join('')+'</ul>':nada('No queda ningún lote.'),esperando=P.mal?nada(esc(P.mal)):cargando(1);
  // Para ofrecer: el que se tocó en Alertas o, si no, el que vence primero y todavía no venció.
  const oferta=ls.find(l=>l.id===P.lote&&l.dias>=0)||ls.find(l=>l.dias>=0)||{producto:nombre},gente=d?.clientes||[],tope=c&&!P.ver.gente?4:gente.length,ter=d?.terminados||[],topeT=P.ver.ter?ter.length:c?4:12;
  const mas=(k,n)=>n>0?boton('mas-ficha','Ver '+n+' más','vn-mas','data-k="'+k+'"'):'';
  const quienes=!d?esperando:!gente.length?nada('Nadie lo llevó en los últimos cuatro meses.'):c?'<div class="vn-pzs">'+gente.slice(0,tope).map(g=>pieza(oferta,g)).join('')+mas('gente',gente.length-tope)+'</div>':'<ul class="vn-qn">'+gente.map(g=>'<li><span>'+esc(g.nombre)+'<small>'+llevo(g)+'</small></span>'+wa(oferta,g)+'</li>').join('')+'</ul>';
  const terminados=!d?esperando:!ter.length?nada('Todavía no hay lotes terminados.'):(c?'<ul class="vn-tt">'+ter.slice(0,topeT).map(t=>'<li><b>'+num3(t.lote)+'</b><span>'+cuanto(t.entraron??t.cantidad,t.unidad)+'</span>'+fin(t,true)+vuelve(t)+'</li>').join('')+'</ul>':tabla(ter.slice(0,topeT)))+mas('ter',ter.length-topeT);
  const suma={};ls.forEach(l=>{if(l.quedan>0)suma[l.unidad]=(suma[l.unidad]||0)+Number(l.quedan);});const dato=(n,t)=>'<div><strong>'+n+'</strong>'+t+'</div>';
  const nums=Object.entries(suma).map(([u,n])=>dato(O.cant(n),cuanto(n,u).split(' ')[1])).join('')+dato(ls.length,ls.length===1?'lote':'lotes');
  const raiz=P.d.querySelector('.vn-f');if(raiz.dataset.modo!==(c?'cel':'pc')){raiz.dataset.modo=c?'cel':'pc';raiz.innerHTML=(c?volver('<span></span>'):'<div class="vn-f-h"><h1><span></span></h1><div class="vn-nums"></div><button type="button" data-cerrar aria-label="Cerrar">'+ico('x')+'</button></div>')+'<div class="vn-f-b"><div class="vn-izq"><section><h2>Lotes de ahora</h2><div data-p="ahora"></div></section><section><h2>'+(c?'Terminados':'Lotes terminados')+'</h2><div data-p="ter"></div></section></div><section class="vn-der"><h2>Quién lo lleva</h2><div data-p="gente"></div></section></div>';}
  raiz.querySelector('h1 span').textContent=nombre;poner(raiz.querySelector('.vn-nums'),nums);poner(raiz.querySelector('[data-p=ahora]'),ahora);poner(raiz.querySelector('[data-p=ter]'),terminados);poner(raiz.querySelector('[data-p=gente]'),quienes);
 }
 const vence=l=>(l.dias<0?'Venció ':'Vence ')+(l.dias===0?'hoy':l.dias===1?'mañana':l.dias===-1?'ayer':'el '+fecha(l.vence));
 // Lo que salió en otra medida (por kilo, si el lote está en piezas) no se puede descontar: se dice aparte.
 const aparte=l=>Object.entries(l.aparte||{}).map(([k,n])=>cuanto(n,k==='un'?'unidad':k)).join(' y ');
 const pieza=(l,c)=>'<span class="vn-pz"><span title="'+esc(c.nombre+': '+llevo(c))+'">'+esc(c.nombre)+'</span>'+wa(l,c)+'</span>';
 const cuandoFin=t=>t.dia===hoyArg()?'hoy':fecha(t.dia);
 function fin(t,corto){const v=t.estado==='vencido',h=cuandoFin(t);return '<span class="vn-es '+(v?'mal':'bien')+'">'+ico(v?'triangle-alert':'check','ico-sm')+(corto?v?'Venció':h[0].toUpperCase()+h.slice(1):v?'Se venció, '+cuanto(t.cantidad,t.unidad):'Se terminó '+h)+'</span>';}
 const tabla=(l,conProducto)=>'<table class="vn-hh"><thead><tr>'+(conProducto?'<th>Producto':'')+'<th>Lote<th>Entraron<th>Vencía<th>Cómo terminó<th><span class="sr-only">Devolver</span></tr></thead><tbody>'+l.map(t=>'<tr>'+(conProducto?'<td>'+boton('ficha',esc(t.producto),'vn-nombre','data-k="'+esc(t.clave)+'" data-n="'+esc(t.producto)+'"'):'')+'<td><b>'+num3(t.lote)+'</b><td>'+cuanto(t.entraron??t.cantidad,t.unidad)+'<td>'+fecha(t.vence)+'<td>'+fin(t)+(conProducto&&t.estado==='vencido'?' <small>'+cuandoFin(t)+'</small>':'')+'<td>'+vuelve(t)+'</tr>').join('')+'</tbody></table>';

 // ── Historial ──
 let H=null,pidiendo=false;
 async function historial(){
  if(pidiendo)return;pidiendo=true;const de=state.who;
  try{const r=await O.rpc('vencimientos_historial');if(de===state.who)H=r;}catch(e){if(!H)H={mal:e.message};}
  pidiendo=false;pintar();
 }
 function verHistorial(){
  if(!H)return cargando(1);if(H.mal)return nada(esc(H.mal));
  const l=H.filter(coincide),tope=E.ver.historial?l.length:40;
  if(!l.length)return nada(E.q||E.tipo!=='todo'?'Ninguno coincide.':'Todavía no se terminó ningún lote.');
  return '<div class="vn-his">'+(cel()?'<ul class="vn-tt vn-tt-p">'+l.slice(0,tope).map(t=>'<li><div>'+boton('ficha','<b>'+esc(t.producto)+'</b>','vn-nombre','data-k="'+esc(t.clave)+'" data-n="'+esc(t.producto)+'"')+'<small>Lote '+num3(t.lote)+', '+cuanto(t.entraron??t.cantidad,t.unidad)+fin(t,true)+'</small></div>'+vuelve(t)+'</li>').join('')+'</ul>':tabla(l.slice(0,tope),true))+(l.length>tope?boton('mas','Ver '+(l.length-tope)+' más','vn-mas','data-k="historial"'):'')+'</div>';
 }

 // ── La pantalla ──
 function verAhora(){
  if(!D)return cargando(cel()?2:4);const l=D.lotes.filter(coincide),busca=!!E.q.trim();
  if(cel()){
   const g=COLS.map((c,i)=>[i,c[0],l.filter(c[4]).length,c[3]]),lista=E.col==null||busca?l:l.filter(COLS[E.col]?.[4]||(()=>true)),tope=E.ver.lista?lista.length:20;
   return '<div class="vn-cts">'+g.map(x=>contador(...x)).join('')+'</div>'+(lista.length?'<ul class="vn-lista">'+lista.slice(0,tope).map(x=>tarjeta(x,undefined,color(x))).join('')+'</ul>':nada(D.lotes.length?'No hay ninguno.':'Todavía no hay nada anotado.'))+(lista.length>tope?boton('mas','Ver '+(lista.length-tope)+' más','vn-mas','data-k="lista"'):'')+boton('vista',busca?'Buscar en los terminados':'Ver los terminados','vn-mas','data-k="historial"');
  }
  return '<div class="vn-cols">'+COLS.map(([c,t,i,,va],n)=>{
   const x=l.filter(va),tope=busca||E.ver[c]?x.length:n===3?5:12;
   return columna(c,t,i,x.length,(x.length?'<ul>'+x.slice(0,tope).map(y=>tarjeta(y)).join('')+'</ul>':'')+(x.length>tope?boton('mas','Ver '+(x.length-tope)+' más','vn-mas','data-k="'+c+'"'):''));
  }).join('')+'</div>';
 }
 function armazon(raiz){
  raiz.innerHTML='<section class="vn"><div class="vn-barra"><h1>Vencimientos</h1><div class="vn-tabs" role="group" aria-label="Qué se muestra"></div><span class="vn-ley"><i class="vn-fin">'+ico('check')+'</i>Se terminó</span><div class="vn-filtro"></div>'+buscador+boton('buscar',ico('search'),'vn-lupa','aria-label="Buscar"')+'</div><div class="vn-avisos"></div>'+
   '<form class="vn-nota" novalidate hidden>'+campos()+'<button type="submit" class="vn-bot">'+ico('plus')+'Anotar</button><p class="vn-msj" role="alert"></p><p class="vn-ojo"></p></form><div class="vn-cuerpo"></div><div class="vn-pie vn-pie-fijo" hidden>'+boton('anotar',ico('plus')+'Anotar','vn-bot')+'</div></section>';
  prepararNota(raiz.querySelector('form'),()=>{});buscar(raiz);
 }
 // El buscador de las dos pantallas.
 function buscar(raiz){const q=raiz.querySelector('[name=q]');q.addEventListener('input',()=>{E.q=q.value;E.ver={};pintar();});}
 function barra(raiz){
  const q=raiz.querySelector('[name=q]'),v=raiz.querySelector('.vn');if(q.value!==E.q)q.value=E.q;v.classList.toggle('vn-busca',E.buscar||!!E.q||E.tipo!=='todo');
  poner(raiz.querySelector('.vn-filtro'),seg());
 }
 function dibujar(raiz){
  if(!raiz.querySelector('.vn'))armazon(raiz);const p=s=>raiz.querySelector(s),his=E.vista==='historial',c=cel();barra(raiz);
  poner(p('.vn-tabs'),[['ahora','Por vencer','calendar-clock'],['historial','Historial','history']].map(([k,t,i])=>boton('vista',ico(i,'ico-sm')+t,'','data-k="'+k+'" aria-pressed="'+(E.vista===k)+'"')).join(''));
  poner(p('.vn-avisos'),avisos('vencimientos'));p('.vn').classList.toggle('vn-en-his',his);
  p('.vn-nota').hidden=c||his||!D?.anota;p('.vn-pie').hidden=!c||his||!D?.anota;if(!p('.vn-nota').hidden)verLote(p('.vn-nota'));
  poner(p('.vn-cuerpo'),his?verHistorial():verAhora());
 }
 const pintar=()=>{if(activa())O.pintar(activeTab);pintarFicha();};
 chico.addEventListener('change',pintar);
 function cerrarTodo(){document.querySelectorAll('dialog.vn-dlg').forEach(d=>d.close());tostada?.remove();}

 // ── Lo que se toca, en las dos pantallas y en la ficha ──
 async function accion(op,b){
  const l=D?.lotes.find(x=>x.id===b.dataset.id),k=b.dataset.k;
  if(op==='sacados'){goTab('vencimientos');E.vista='historial';pintar();return historial();}
  if(op==='tipo'){E.tipo=k;E.ver={};return pintar();}
  if(op==='vista'){E.vista=k;E.ver={};E.col=null;pintar();if(k==='historial')historial();return;}
  if(op==='col'){E.col=E.col===+k?null:+k;E.ver={};return pintar();}
  if(op==='mas'){E.ver[k]=true;return pintar();}
  if(op==='mas-ficha'){P.ver[k]=true;return pintarFicha();}
  if(op==='buscar'){E.buscar=!E.buscar;if(!E.buscar){E.q='';E.tipo='todo';}pintar();if(E.buscar)$('#tab-'+activeTab+' [name=q]').focus();return;}
  if(op==='anotar')return pantallaAnotar();
  if(op==='ficha')return abrirFicha(k,l?.producto||b.dataset.n||'',b.dataset.id);
  if(op==='wa'){if(b.dataset.sin)toast('No tenemos su número: elegí el chat en WhatsApp.');return;}
  if(op==='devolver'){const t=[...(Array.isArray(H)?H:[]),...(P?.datos?.terminados||[])].find(x=>x.id===b.dataset.id);return t&&devolver(t);}
  if(!l)return;if(op==='corregir')return corregir(l);if(op==='fin')return terminar(l);
 }
 async function clic(e){const b=e.target.closest('[data-op]');if(!b||b.disabled)return;try{await accion(b.dataset.op,b);}catch(err){falla(err);}}
 // Lo que las dos pantallas le dicen a operacion.js.
 const modulo=(tab,dibujo,mas)=>O.registrar(tab,{enVivo:()=>vivo,async leer(){const r=await O.rpc('vencimientos_leer');recibir(r);return {};},dibujar:dibujo,abrir(){limpio(tab==='alertas'?1:null);O.pintar(tab);if(!alDia())O.cargar(tab);},dejar(){cerrarTodo();},
  async accion(op,b){try{if(await mas?.(op,b)!==true)await accion(op,b);}catch(e){falla(e);}}});
 modulo('vencimientos',dibujar);
 window.addEventListener('marcial-permisos',revisar);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&canal){if(pendiente&&(!resumen||ultima!==resumen.revision))leer();else nuevoDia();}});
 return {modulo,E,cel,recibir,propio,pintar,poner,boton,coincide,seg,buscador,buscar,barra,avisos,tarjeta,tilde,columna,contador,nada,cargando,dias,lote,queda,vence,aparte,abre,quieto,num3,alRefrescar,datos:()=>D,resumen:()=>quien===state.who?resumen:null,nuevoDia};
})();
