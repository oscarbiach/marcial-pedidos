/* Tareas: lo que cada uno tiene para hacer. De una vez, fijas (todos los días o algunos) y las que son siempre del puesto.
   Se prende por persona en Administración, Puestos y permisos: «Tareas» para verlas y terminarlas, «Dar tareas a otros» para cargarlas.
   Se consulta al entrar y cuando alguien cambia una tarea. Nada se repite por reloj. */
(()=>{
 'use strict';
 const O=Operacion,{esc,boton}=O;
 const permitido=()=>O.permitido('tareas'),reparte=()=>PuestosMarcial.accion('tareas.dar'),estado=()=>O.estado('tareas'),clase=(c,si)=>si?' class="'+c+'"':'';
 const DIAS=['','lunes','martes','miércoles','jueves','viernes','sábado','domingo'];
 const mover=(f,n)=>new Date(Date.parse(f)+n*864e5).toISOString().slice(0,10),faltan=(f,h)=>Math.round((Date.parse(f)-Date.parse(h))/864e5),nombreDia=f=>DIAS[new Date(f).getUTCDay()||7];
 const corta=(f,h)=>Math.abs(faltan(f,h))<300?f.slice(8)+'/'+f.slice(5,7):fmtDate(f),lista=l=>l.join(', ').replace(/, ([^,]*)$/,' y $1');
 function cuando(f,h){
  const n=faltan(f,h);
  return n===0?'Para hoy':n===1?'Para mañana':n===-1?'Era para ayer':n<0?'Era para el '+(n<-6?corta(f,h):nombreDia(f)):'Para el '+nombreDia(f)+(n>6?' '+corta(f,h):'');
 }
 const cada=d=>d.length===7?'todos los días':'los '+lista(d.map(n=>DIAS[n].replace(/o$/,'os')));
 const breve=t=>t.length>60?t.slice(0,57)+'…':t;

 // ── La campanita: un solo renglón ──
 let quien=null,resumen=null,canal=null,vivo=false,ultima=null,leyendo=false,pendiente=false,espera=0,turno=0,diaPedido='',guardando=0,despues=false;
 const llave=()=>'tareas-visto:'+state.who,visto=()=>+(localStorage.getItem(llave())||0),entro=u=>u?Date.parse(u.en):0;
 function aviso(){
  if(!resumen||quien!==state.who||!permitido())return null;
  const {atrasadas:a,para_hoy:n,textos:t,ultima:u}=resumen;
  if(entro(u)>visto())return {tipo:'tarea',titulo:'Nueva de '+u.autor,texto:u.texto};
  return a||n?{tipo:'tarea',titulo:[a&&a+(a===1?' atrasada':' atrasadas'),n&&n+' para hoy'].filter(Boolean).join(' y '),texto:a+n>t.length?t.join(', ')+' y '+(a+n-t.length)+' más':lista(t)}:null;
 }
 // Lo que llega ya trae el resumen: guardar o marcar no pide otra consulta. Una respuesta vieja que llega tarde no pisa a la nueva.
 function recibir(r){
  const n=r.resumen||r,mia=quien===state.who&&resumen;if(mia&&n.revision<resumen.revision)return;
  if(mia&&entro(n.ultima)>Math.max(entro(resumen.ultima),visto())&&activeTab!=='tareas')toast(n.ultima.autor+' te dio una tarea: '+breve(n.ultima.texto));
  resumen=n;quien=state.who;
  if(r.resumen){const s=estado();s[r.equipo?'equipo':'mias']=r;if(r.equipo&&JSON.stringify(r).includes(s.id))s.limpiar=true;}
  window.GestionUI?.actualizarCampana?.();
 }
 // Con la pantalla abierta, una sola consulta trae la lista y el renglón.
 async function leer(){
  if(!permitido())return;
  if(document.hidden||leyendo){pendiente=true;return;}
  pendiente=false;leyendo=true;const n=++turno;
  try{
   if(activeTab==='tareas')await O.cargar('tareas');
   else{const r=await O.rpc('tareas_resumen');if(n===turno)recibir(r);}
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
  const va=permitido();document.body.classList.toggle('con-tareas',va);
  if(va&&canal&&quien===state.who||!va&&!canal)return;
  if(canal)sb.removeChannel(canal);clearTimeout(espera);canal=resumen=ultima=null;turno++;vivo=pendiente=false;quien=state.who;
  if(!va){window.GestionUI?.actualizarCampana?.();return;}
  const este=canal=sb.channel('tareas-cambios').on('postgres_changes',{event:'UPDATE',schema:'public',table:'tareas_pulso'},m=>{
   if(este!==canal)return;ultima=m.new.revision;clearTimeout(espera);
   // Quien hizo el cambio ya lo tiene: no vuelve a consultar.
   espera=setTimeout(()=>{if(guardando)despues=true;else if(este===canal&&(leyendo||ultima!==resumen?.revision))leer();},400);
  }).on('system',{},m=>{
   if(este!==canal||m?.extension!=='postgres_changes')return;
   const volvio=!vivo&&m.status==='ok';vivo=m.status==='ok';if(volvio||!resumen)leer();
  });
  este.subscribe(e=>{if(este===canal&&e!=='SUBSCRIBED'){const primera=!vivo&&!resumen;vivo=false;if(primera&&e!=='CLOSED')leer();}});
 }
 // La app quedó abierta de un día para el otro: al volver a usarla se lee una vez, y aparecen las fijas de hoy.
 function nuevoDia(){if(canal&&resumen&&quien===state.who&&resumen.hoy!==hoyArg()&&diaPedido!==hoyArg()){diaPedido=hoyArg();leer();}}

 // ── Los campos de una tarea: iguales para darla, anotarse otra o cambiarla ──
 const chip=(nombre,valor,texto,si,tipo='radio')=>'<label class="ta-chip"><input type="'+tipo+'" name="'+nombre+'" value="'+valor+'"'+(si?' checked':'')+'><span>'+mIco('check','ico-sm')+texto+'</span></label>';
 const grupo=(titulo,html,extra='')=>'<fieldset class="ta-grupo" '+extra+'><legend>'+titulo+'</legend><div>'+html+'</div></fieldset>';
 function campos(v,personas){
  return '<label class="ta-que"><span>¿Qué hay que hacer?</span><textarea name="texto" rows="3" maxlength="300">'+esc(v.texto||'')+'</textarea></label>'+
   (personas?grupo('¿Para quién?',personas.map(p=>chip('quien',p.id,esc(p.nombre),p.id===v.quien)).join(''))+'<p class="ta-nota" data-si="apagado" hidden></p>':'')+
   grupo('¿Para cuándo?',[['hoy','Hoy'],['manana','Mañana'],['otro','Otro día'],['todos','Todos los días'],['algunos','Algunos días'],...(personas?[['puesto','Siempre, es de su puesto']]:[])].map(([k,t])=>chip('cuando',k,t,k===(v.cuando||'hoy'))).join(''))+
   '<label class="ta-que" data-si="otro" hidden><span>¿Qué día?</span><input type="date" name="dia" min="'+hoyArg()+'" value="'+(v.dia||'')+'"></label>'+
   grupo('¿Qué días?',DIAS.slice(1).map((d,i)=>chip('dias',i+1,d[0].toUpperCase()+d.slice(1),v.dias?.includes(i+1),'checkbox')).join(''),'data-si="algunos" hidden')+
   '<p class="ta-nota" data-si="puesto" hidden></p>';
 }
 const elegida=(f,personas)=>{const v=f.querySelector('[name=quien]:checked')?.value;return personas?.find(p=>p.id===v);};
 // Muestra solo lo que hace falta para lo que se eligió.
 function acomodar(f,personas,puestos){
  const p=elegida(f,personas),de=f.querySelector('[name=cuando][value=puesto]');
  if(de&&p){de.disabled=!p.puesto;if(de.checked&&!p.puesto)f.querySelector('[name=cuando][value=hoy]').checked=true;}
  const k=f.querySelector('[name=cuando]:checked').value,poner=(s,html)=>{const x=f.querySelector('p[data-si='+s+']');if(x)x.innerHTML=html;};
  poner('puesto','Queda siempre a la vista, sin botón «Listo».'+(p?.puesto?' Es del puesto <b>'+esc(puestos.find(x=>x.id===p.puesto)?.nombre||'')+'</b>: si cambia la persona, la recibe quien entra.':''));
  poner('apagado',p&&!p.prendido?esc(p.nombre)+' tiene Tareas apagado: no las ve. Pasá las que le quedaron a otra persona o prendéselo de nuevo.':'');
  f.querySelectorAll('[data-si]').forEach(x=>x.hidden=x.dataset.si==='apagado'?!p||p.prendido:x.dataset.si!==k);
 }
 function datos(f,personas,t){
  const texto=f.querySelector('[name=texto]').value.trim(),k=f.querySelector('[name=cuando]:checked').value,p=elegida(f,personas),h=hoyArg();
  if(!texto)throw Error('Escribí qué hay que hacer.');
  if(k==='puesto'){const puesto=t?.puesto&&(!p||p.id===t.quien)?t.puesto:p?.puesto;if(!puesto)throw Error('Elegí para quién es.');return {texto,tipo:'puesto',puesto};}
  if(personas&&!p)throw Error('Elegí para quién es.');
  const de={texto,persona:p?.id||null};
  if(k==='todos'||k==='algunos'){const dias=k==='todos'?[1,2,3,4,5,6,7]:[...f.querySelectorAll('[name=dias]:checked')].map(x=>+x.value);if(!dias.length)throw Error('Elegí qué días.');return {...de,tipo:'fija',dias};}
  const dia=k==='hoy'?h:k==='manana'?mover(h,1):f.querySelector('[name=dia]').value;if(!dia)throw Error('Elegí el día.');
  return {...de,tipo:'una',dia};
 }
 const enviar=(t,id,p,equipo)=>propio(()=>O.guardar('tareas','Tarea «'+breve(p.texto)+'»','tarea_guardar',{p:{...p,id,version:t?.version,equipo}}));

 // ── Pantallas ──
 const lapiz=t=>'<button type="button" class="op-cerrar" data-op="editar" data-id="'+t.id+'" aria-label="Cambiar «'+esc(t.texto)+'»">'+mIco('pencil')+'</button>';
 const plegado=(s,k,titulo,n,html)=>'<details class="ta-mas" data-k="'+k+'"'+(s.abiertos[k]?' open':'')+'><summary><span>'+titulo+'</span>'+(n==null?'':'<b>'+n+'</b>')+'</summary>'+html+'</details>';
 const ul=(c,l)=>'<ul class="'+c+'">'+l.join('')+'</ul>';
 const hora=t=>new Date(t).toLocaleTimeString('es-AR',{timeZone:'America/Argentina/Buenos_Aires',hour:'numeric',minute:'2-digit',hourCycle:'h23'});
 const partir=(l,h)=>[l.filter(t=>faltan(t.toca,h)<2),l.filter(t=>faltan(t.toca,h)>1)];
 const plazo=(t,h)=>'<small'+clase('ta-tarde',t.toca<h)+'>'+cuando(t.toca,h)+'</small>';
 function mias(s){
  const d=s.mias;if(!d)return O.vacio('Cargando…');
  const h=d.hoy,[ya,luego]=partir(d.faltan,h),siempre=d.puesto?.tareas||[];
  const fila=t=>'<li><div><b>'+esc(t.texto)+'</b><small'+clase('ta-tarde',t.toca<h)+'>'+cuando(t.toca,h)+(t.dias?' · '+cada(t.dias):'')+'</small></div>'+(t.propia?lapiz(t):'')+boton('listo','Listo','data-id="'+t.id+'" data-dia="'+t.toca+'" aria-label="Listo: '+esc(t.texto)+'"','op-fuerte ta-btn')+'</li>';
  return '<div class="ta-dos"><section class="ta-p"><h3>Para hacer<b>'+ya.length+'</b></h3>'+(ya.length?ul('ta-hacer',ya.map(fila)):'<p class="ta-nada">'+(d.hechas.length?'¡Listo! No te queda nada para hoy.':'No tenés nada para hoy.')+'</p>')+(luego.length?plegado(s,'luego','Más adelante',luego.length,ul('ta-hacer',luego.map(fila))):'')+
   (d.fijas.length?plegado(s,'fijas','Tus tareas fijas',d.fijas.length,ul('ta-hacer ta-cortas',d.fijas.map(t=>'<li><div><b>'+esc(t.texto)+'</b><small>'+cada(t.dias)[0].toUpperCase()+cada(t.dias).slice(1)+'</small></div>'+(t.propia?lapiz(t):'')+'</li>'))):'')+'</section>'+
   '<div class="ta-lado"><section class="ta-p ta-ok"><h3>Hechas hoy<b>'+d.hechas.length+'</b></h3>'+(d.hechas.length?ul('ta-hechas',d.hechas.map(t=>'<li>'+mIco('circle-check')+'<div><b>'+esc(t.texto)+'</b><small>'+hora(t.hecha_en)+'</small></div><button type="button" class="op-cerrar" data-op="volver" data-id="'+t.id+'" data-dia="'+t.dia+'" aria-label="Volver a pendiente: '+esc(t.texto)+'" title="Volver a pendiente">'+mIco('undo-2')+'</button></li>')):'<p class="ta-nada">Todavía ninguna.</p>')+'</section>'+
   (siempre.length?'<section class="ta-p ta-siempre"><h3>Siempre a tu cargo</h3>'+ul('ta-puesto',siempre.map(t=>'<li>'+esc(t.texto)+'</li>'))+'</section>':'')+'</div></div>';
 }
 const deLaPersona=s=>{const l=s.equipo?.personas||[];return l.find(p=>p.id===s.persona)||l.find(p=>p.prendido)||l[0];};
 function anteriores(s,p){
  const l=s.antes?.de===p.id&&s.antes.dias;if(!l)return '<p class="ta-nada">Cargando…</p>';
  return l.length?l.map(d=>'<h4>'+(faltan(d.dia,s.equipo.hoy)===-1?'Ayer':nombreDia(d.dia)[0].toUpperCase()+nombreDia(d.dia).slice(1)+' '+corta(d.dia,s.equipo.hoy))+'</h4>'+ul('ta-antes',[...d.hechas.map(t=>'<li>'+mIco('check','ico-sm')+esc(t)+'</li>'),...d.faltaron.map(t=>'<li class="ta-no">'+mIco('x','ico-sm')+'No hizo: '+esc(t)+'</li>')])).join(''):'<p class="ta-nada">Nada en los últimos siete días.</p>';
 }
 function panel(s){
  const e=s.equipo,p=deLaPersona(s),h=e.hoy;if(!p)return '';
  const [ya,luego]=partir(p.faltan,h),siempre=e.puestos.find(x=>x.id===p.puesto),fila=t=>'<li><div><b>'+esc(t.texto)+'</b></div>'+plazo(t,h)+lapiz(t)+'</li>';
  const sueltos=e.puestos.filter(x=>x.tareas.length&&!e.personas.some(q=>q.puesto===x.id));
  return '<h3>'+esc(p.nombre)+'</h3><div class="ta-sub">'+(ya.length?ya.length===1?'Le falta 1':'Le faltan '+ya.length:'No le falta nada')+'</div>'+(ya.length?ul('ta-hacer',ya.map(fila)):'')+
   '<div class="ta-sub">'+(p.hechas.length?'Hizo '+p.hechas.length+' hoy':'Hoy todavía no marcó ninguna')+'</div>'+(p.hechas.length?ul('ta-hechas',p.hechas.map(t=>'<li>'+mIco('circle-check')+'<div><b>'+esc(t.texto)+'</b></div><small>'+hora(t.hecha_en)+'</small></li>')):'')+'<div class="ta-plegados">'+
   (luego.length?plegado(s,'luego','Más adelante',luego.length,ul('ta-hacer',luego.map(fila))):'')+
   (p.fijas.length?plegado(s,'fijas','Sus tareas fijas',p.fijas.length,ul('ta-hacer',p.fijas.map(t=>'<li><div><b>'+esc(t.texto)+'</b></div><small>'+cada(t.dias)+'</small>'+lapiz(t)+'</li>'))):'')+
   (siempre?.tareas.length?plegado(s,'puesto','Siempre, del puesto '+esc(siempre.nombre),siempre.tareas.length,ul('ta-hacer',siempre.tareas.map(t=>'<li><div><b>'+esc(t.texto)+'</b></div>'+lapiz(t)+'</li>'))):'')+
   plegado(s,'antes','Días anteriores',null,s.abiertos.antes?anteriores(s,p):'')+
   sueltos.map(x=>plegado(s,'p-'+x.id,'Puesto '+esc(x.nombre)+', hoy sin nadie',x.tareas.length,ul('ta-hacer',x.tareas.map(t=>'<li><div><b>'+esc(t.texto)+'</b></div>'+lapiz(t)+'</li>')))).join('')+'</div>';
 }
 // El formulario queda quieto mientras llegan cambios: solo se vuelve a armar si cambia la gente o el día, y conserva lo escrito.
 function formulario(s,f){
  const e=s.equipo,firma=JSON.stringify([e.personas.map(p=>[p.id,p.nombre,p.prendido,p.puesto]),e.puestos.map(p=>[p.id,p.nombre]),e.hoy]);
  if(f._firma===firma&&!s.limpiar)return;
  const x=n=>f.querySelector('[name='+n+']'),v=f._firma&&!s.limpiar&&x('texto')?{texto:x('texto').value,cuando:f.querySelector('[name=cuando]:checked').value,dia:x('dia').value,dias:[...f.querySelectorAll('[name=dias]:checked')].map(x=>+x.value)}:{};
  if(s.limpiar||!s.id)s.id=crypto.randomUUID();s.limpiar=false;f._firma=firma;
  f.innerHTML=e.personas.length?'<h3>Nueva tarea</h3>'+campos({...v,quien:deLaPersona(s).id},e.personas)+'<p class="op-error" role="alert"></p><button type="submit" class="op-btn op-fuerte ta-btn">Dar la tarea</button>':
   '<h3>Todavía nadie tiene Tareas</h3><p class="ta-nota">Se prende persona por persona en Administración, «Puestos y permisos», Usuarios.</p>'+(PuestosMarcial.accion('puestos.administrar')?boton('puestos','Ir a Puestos y permisos','','op-fuerte ta-btn'):'');
  if(e.personas.length)acomodar(f,e.personas,e.puestos);
 }
 async function dar(ev){
  ev.preventDefault();const f=ev.currentTarget,s=estado(),error=f.querySelector('.op-error'),ok=f.querySelector('[type=submit]'),yo=state.who;if(s.guardando)return;
  error.textContent='';let p;const de=elegida(f,s.equipo.personas);
  try{p=datos(f,s.equipo.personas);}catch(e){error.textContent=e.message;return;}
  s.guardando=true;ok.disabled=true;ok.textContent='Guardando…';
  try{const r=await enviar(null,s.id,p,true);if(yo!==state.who)return;s.limpiar=true;recibir(r);toast(p.tipo==='puesto'?'Guardada en el puesto':'Tarea dada a '+de.nombre);}
  catch(e){error.textContent=e.message||'No se pudo guardar.';}
  finally{s.guardando=false;ok.disabled=false;ok.textContent='Dar la tarea';if(yo===state.who){O.pintar('tareas');if(!error.isConnected&&matchMedia('(min-width:768px)').matches)f.querySelector('textarea')?.focus();}}
 }
 const poner=(el,html)=>{if(el._html!==html){el.innerHTML=html;el._html=html;}};
 function dibujar(raiz,s,m){
  s.abiertos||={};if(!reparte())s.vista='mias';s.vista||='equipo';
  const equipo=s.vista==='equipo';
  if(s.marco!==raiz.firstChild||s.con!==s.vista){
   raiz.innerHTML='<section class="op ta"><div data-p="aviso"></div><div class="ta-cab" data-p="cab"></div>'+(equipo?'<div class="ta-dos ta-carga"><form class="ta-form" novalidate></form><section class="ta-p ta-chica" data-p="cuerpo"></section></div>':'<div data-p="cuerpo"></div>')+'</section>';
   s.marco=raiz.firstChild;s.con=s.vista;
   const f=raiz.querySelector('.ta-form');
   if(f){f.addEventListener('submit',dar);f.addEventListener('input',()=>{const x=f.querySelector('.op-error');if(x)x.textContent='';});
    f.addEventListener('change',e=>{acomodar(f,s.equipo.personas,s.equipo.puestos);if(e.target.name==='quien'){s.persona=e.target.value;s.abiertos={};O.pintar('tareas');}});}
  }
  const p=k=>raiz.querySelector('[data-p='+k+']');
  poner(p('aviso'),O.avisoPendiente('tareas')+(m.error?'<div class="op-aviso" role="alert"><span>'+esc(m.error)+'</span>'+boton('actualizar','Reintentar')+'</div>':''));
  poner(p('cab'),'<h2>'+(reparte()?'Tareas':'Mis tareas')+'</h2>'+(reparte()?'<div class="ta-vistas" role="group" aria-label="Ver">'+[['equipo','El equipo'],['mias','Mis tareas']].map(([k,t])=>boton('vista',t,'data-k="'+k+'" aria-pressed="'+(s.vista===k)+'"')).join('')+'</div>':'')+(equipo?'':boton('anotar',mIco('plus','ico-sm')+'Anotar otra','','ta-btn')));
  if(!equipo){
   poner(p('cuerpo'),mias(s));
   if(s.mias&&!document.hidden&&entro(resumen?.ultima)>visto()){localStorage.setItem(llave(),entro(resumen.ultima));window.GestionUI?.actualizarCampana?.();}
   return;
  }
  p('cuerpo').hidden=!s.equipo?.personas.length&&!!s.equipo;
  if(!s.equipo){poner(p('cuerpo'),O.vacio('Cargando…'));return;}
  formulario(s,raiz.querySelector('.ta-form'));poner(p('cuerpo'),panel(s));
 }
 // La ventana para anotarse una propia o cambiar cualquiera.
 function ventana(t){
  const s=estado(),equipo=s.vista==='equipo',e=s.equipo,personas=equipo?e.personas:null,h=hoyArg(),id=t?.id||crypto.randomUUID();
  const v=t?{texto:t.texto,quien:t.persona||(t.puesto===deLaPersona(s)?.puesto?deLaPersona(s).id:null),cuando:t.tipo==='puesto'?'puesto':t.tipo==='fija'?t.dias.length===7?'todos':'algunos':t.dia===h?'hoy':t.dia===mover(h,1)?'manana':'otro',dia:t.dia&&t.tipo==='una'?t.dia:'',dias:t.dias}:{};
  const x=O.formulario({titulo:t?'Cambiar tarea':'Anotar otra',texto:t?'Guardar':'Anotar',html:'<div class="ta-campos">'+campos(v,personas)+(t?boton('','Eliminar tarea','data-eliminar','op-suave'):'')+'</div>',
   async enviar(f){recibir(await enviar(t,id,datos(f,personas,t&&{...t,quien:v.quien}),equipo));O.pintar('tareas');}});
  const poner=()=>acomodar(x.f,personas,e?.puestos||[]);poner();x.f.addEventListener('change',poner);
  if(!t)x.f.querySelector('textarea').focus();
  x.f.querySelector('[data-eliminar]')?.addEventListener('click',()=>{x.d.close();
   O.formulario({titulo:'Eliminar tarea',texto:'Eliminar',html:'<p>«'+esc(t.texto)+'»</p>'+(t.tipo==='una'?'':'<p>Deja de aparecer desde ahora. Lo que ya se hizo queda guardado.</p>'),async enviar(){recibir(await propio(()=>O.rpc('tarea_eliminar',{p_id:t.id,p_version:t.version,p_equipo:equipo})));O.pintar('tareas');}});});
 }
 const buscar=(s,id)=>(s.vista==='equipo'?[...s.equipo.personas.flatMap(p=>[...p.faltan,...p.fijas]),...s.equipo.puestos.flatMap(p=>p.tareas)]:[...s.mias.faltan,...s.mias.fijas]).find(t=>t.id===id);
 O.registrar('tareas',{
  // Con el aviso en vivo andando, volver a la pestaña no consulta de más.
  enVivo:()=>vivo,dibujar,
  async leer(s){const yo=state.who,r=await O.rpc('tareas_leer',{p_equipo:(s.vista||(reparte()?'equipo':'mias'))==='equipo'});if(yo===state.who)recibir(r);return {};},
  async accion(op,b){
   const s=estado();
   if(op==='vista'){if(s.vista===b.dataset.k)return;s.vista=b.dataset.k;s.abiertos={};O.pintar('tareas');return O.cargar('tareas');}
   if(op==='anotar')return ventana();if(op==='puestos')return AdminUI.abrir('puestos');
   if(op==='editar'){const t=buscar(s,b.dataset.id);return t&&ventana(t);}
   if(op!=='listo'&&op!=='volver')return;
   b.disabled=true;const yo=state.who;
   try{const r=await propio(()=>O.rpc('tarea_marcar',{p_id:b.dataset.id,p_dia:b.dataset.dia,p_hecha:op==='listo'}));if(yo===state.who){recibir(r);O.pintar('tareas');}}
   catch(e){toast(e.message);b.disabled=false;await O.cargar('tareas');}
  }
 });
 document.getElementById('tab-tareas').addEventListener('toggle',e=>{
  const k=e.target.dataset?.k,s=estado();if(!k||!s.abiertos||e.target.open===!!s.abiertos[k])return;s.abiertos[k]=e.target.open;
  if(k!=='antes'||!e.target.open)return;
  const p=deLaPersona(s);O.pintar('tareas');
  O.rpc('tareas_anteriores',{p_persona:p.id}).then(dias=>{s.antes={de:p.id,dias};if(s===estado())O.pintar('tareas');}).catch(x=>{s.abiertos.antes=false;toast(x.message);if(s===estado())O.pintar('tareas');});
 },true);
 window.addEventListener('marcial-permisos',()=>{
  revisar();const s=estado(),era=s.vista;if(activeTab!=='tareas'||!permitido()||!s.marco)return;
  O.pintar('tareas');if(s.vista!==era)O.cargar('tareas'); // le sacaron «Dar tareas a otros» con la pantalla abierta
 });
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&canal){if(pendiente&&(!resumen||ultima!==resumen.revision))leer();else nuevoDia();}});
 document.addEventListener('pointerdown',nuevoDia);
 window.Tareas={permitido,aviso,abrir(){estado().vista='mias';goTab('tareas');}};
})();
