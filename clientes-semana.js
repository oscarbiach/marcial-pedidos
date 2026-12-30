/* Clientes: Semana. De lunes a sábado, a quién le toca cada día, con las mismas tres acciones y colores que Hoy. Lo ya hecho hoy queda cerrado y se abre al tocarlo; abajo, los que quedan para después, con su día y su motivo. Los días y lo que ya se hizo salen de SegClientes.agenda (la calcula
   seguimiento-clientes-ui.js al cambiar los pedidos o la agenda); arrastrar una tarjeta a otro día lo maneja ese mismo archivo y la ficha ofrece «Mover a…». Solo dibuja: no consulta nada. */
window.ClientesSemana=h=>{
 'use strict';
 const O=Operacion,G=ClientesGrupos,X=ClientesFiltros,F=G.f,{esc}=O,E=h.E,ico=(n,c='')=>mIco(n,c),S=()=>SegUI._estado,TOPE=12,TOPE_YA=6;
 const ACC=[['toca','Les toca pedir','shopping-cart'],['segunda','Segunda compra','star'],['recuperar','Recuperar','undo-2']],ORDEN=ACC.map(a=>a[0]);
 // Un domingo no tiene columna: lo de ese día se ve el lunes.
 const hoy=()=>h.A().hoy,hoyEf=()=>F.sinDomingo(hoy()),nombreDia=f=>G.May(F.SEMANA[F.semana(f)]),persona=t=>h.persona('c:'+t.clave);

 // Qué hay que hacer con él: lo que dice Hoy si ya le toca y, si es para más adelante, lo que le va a tocar.
 const accion=p=>p.col&&p.col!=='contestar'?p.col:p.grupo==='una'&&!p.fuera?'segunda':p.fuera?'recuperar':'toca';
 // Un solo dato corto por tarjeta: [texto, si va en rojo].
 function dato(t,p,ac){
  const c=p.c,ese=(c.etiquetas||[]).find(e=>Number(e.dia_semana)===F.semana(t.dia));
  if(t.recurrente)return ['Todas las semanas'];
  if(t.dia===hoyEf()){if(p.col==='contestar')return ['Espera respuesta'];if(p.col&&(p.col!=='toca'||p.retraso||p.vencida||p.insiste))return G.dato(p,hoy());}
  if(p.sinRta)return ['No contestó'];if(t.movido||p.acordada===t.dia)return [c.contacto?.volver_el===t.dia&&c.contacto.resultado==='tiene_stock'?'Tenía stock':'Quedó para este día'];
  if(ese)return [ese.nombre];if(t.reescribir||p.insiste)return ['Insistir'];
  if(ac==='segunda'&&c.productos?.[0])return ['Llevó '+G.producto(c.productos[0].nombre).toLowerCase()];
  if(ac==='toca'&&p.ritmo){const n=Math.max(1,Math.round(p.ritmo));return [n===1?'Pide todos los días':'Pide cada '+n+' días'];}
  return [p.dias+(p.dias===1?' día':' días')+' sin pedir'];
 }

 // Lo que falta hacer un día, en el orden de Hoy, y lo que ya se hizo. Los filtros son los de siempre; el botón de color elige una sola acción.
 function delDia(d){
  const l=d.tarjetas.map(t=>({t,p:persona(t)})).filter(x=>x.p&&X.pasa(x.p,E.f,'')).map(x=>({...x,ac:accion(x.p)})),lugar=p=>{const i=h.A().columnas[p.col]?.indexOf(p)??-1;return i<0?1e6:i;};
  const falta=l.filter(x=>x.t.estado==='pendiente').sort((a,b)=>ORDEN.indexOf(a.ac)-ORDEN.indexOf(b.ac)||lugar(a.p)-lugar(b.p)||b.p.dias-a.p.dias||h.nombre(a.p).localeCompare(h.nombre(b.p)));
  return {todos:falta,falta:E.acc?falta.filter(x=>x.ac===E.acc):falta,pidio:l.filter(x=>x.t.estado==='pidio'),escribi:l.filter(x=>x.t.estado==='escribi')};
 }
 const boton=(x,clase,html,mueve)=>'<li data-id="'+esc(x.p.id)+'"><button type="button" class="daytask cl-abre '+clase+'" data-op="ver" data-id="'+esc(x.p.id)+'" data-k="'+esc(x.t.clave)+'" data-est="'+x.t.estado+'"'+(mueve?' data-arr="1"':'')+(S().guardando.has(x.t.clave)?' aria-busy="true"':'')+'>'+html+'</button></li>';
 function tarjeta(x,mueve){
  const [t,al]=dato(x.t,x.p,x.ac),a=ACC[ORDEN.indexOf(x.ac)];
  return boton(x,'cs-tj cl-c-'+x.ac,ico(a[2])+'<span class="m-oculto">'+a[1]+': </span><span class="cs-q"><b>'+esc(h.nombre(x.p))+'</b><small'+(al?' class="cl-al"':'')+'>'+esc(t)+'</small></span>',mueve&&!x.t.recurrente&&!S().guardando.has(x.t.clave));
 }
 const hechos=(t,l,k,cerrado)=>!l.length?'':cerrado&&!E.ver['v'+k]?'<button type="button" class="cs-abre" data-op="mostrar" data-k="v'+k+'" aria-expanded="false">'+t+'<span>'+l.length+'</span>'+ico('chevron-down','ico-sm')+'</button>':(cerrado?'<button type="button" class="cs-abre" data-op="mostrar" data-k="v'+k+'" aria-expanded="true">'+t+'<span>'+l.length+'</span>'+ico('chevron-up','ico-sm')+'</button>':'<h3>'+t+'<span>'+l.length+'</span></h3>')+'<ul class="cs-listos">'+l.slice(0,E.ver[k]||TOPE_YA).map(x=>boton(x,'cs-ya',ico('check','ico-sm')+'<b>'+esc(h.nombre(x.p))+'</b>')).join('')+'</ul>'+h.mas(k,l.length-(E.ver[k]||TOPE_YA));
 function dia(d,aca){
  const v=delDia(d),n=v.falta.length,k='s:'+d.fecha,tope=E.ver[k]||TOPE,puede=SegUI.puede(),suelta=!d.pasado&&puede.agendar,mueve=suelta&&puede.editar&&matchMedia('(min-width:1024px)').matches,hecho=v.pidio.length+v.escribi.length;
  return '<section class="cs-dia'+(d.hoy?' cs-hoy':'')+(d.pasado?' cs-pasado':'')+(aca?' cs-aca':'')+'"'+(suelta?' data-zona="dia"':'')+' data-fecha="'+d.fecha+'" aria-label="'+nombreDia(d.fecha)+' '+ +d.fecha.slice(8)+'">'+
   '<div class="cs-h"><h2>'+nombreDia(d.fecha)+' <b>'+ +d.fecha.slice(8)+'</b>'+(d.hoy?'<em>'+(d.fecha===hoy()?'Hoy':'Mañana')+'</em>':'')+'</h2>'+(d.pasado?'':'<strong>'+n+'<span class="m-oculto"> por escribirles</span></strong>')+'</div>'+
   (n?'<ul>'+v.falta.slice(0,tope).map(x=>tarjeta(x,mueve)).join('')+'</ul>'+h.mas(k,n-tope):d.pasado&&hecho?'':'<p class="cs-nada">'+(d.pasado?'Nada anotado':d.hoy&&!v.todos.length?'Todo listo':'Nadie')+'</p>')+
   hechos('Ya pidieron',v.pidio,'y:'+d.fecha,!d.pasado)+hechos('Les escribimos',v.escribi,'e:'+d.fecha,!d.pasado)+'</section>';
 }
 // Los que no están en ninguna de las dos semanas: para qué día quedaron y por qué. Los que no tienen día van al final.
 function despues(){
  const ag=S().ag,dentro=p=>{const t=ag.porCliente.get(p.c.clave);return t?!t.fuera:ag.pidieron.has(p.c.clave);};
  return h.A().personas.filter(p=>p.c&&p.grupo!=='noquiere'&&!dentro(p)&&X.pasa(p,E.f,'')).sort((a,b)=>(a.toca||'9').localeCompare(b.toca||'9')||h.nombre(a).localeCompare(h.nombre(b)));
 }
 function luego(){
  const l=despues(),abierto=!!E.ver['v:luego'],tope=E.ver['l:luego']||40;if(!l.length)return '';
  return '<section class="cs-luego"><button type="button" class="cs-abre" data-op="mostrar" data-k="v:luego" aria-expanded="'+abierto+'">'+ico('calendar-clock','ico-sm')+'Más adelante<span>'+l.length+'</span>'+ico(abierto?'chevron-up':'chevron-down','ico-sm')+'</button>'+
   (abierto?'<ul>'+l.slice(0,tope).map(p=>'<li data-id="'+esc(p.id)+'">'+h.abre(p,'<b>'+esc(h.nombre(p))+'</b><span>'+(p.toca?ico('calendar','ico-sm')+esc(G.May(F.larga(p.toca))):'Sin fecha')+'</span><small>'+esc(G.motivo(p,hoy()))+'</small>')+'</li>').join('')+'</ul>'+h.mas('l:luego',l.length-tope):'')+'</section>';
 }
 const rango=(a,b)=>+a.slice(8)+(a.slice(5,7)===b.slice(5,7)?'':' de '+F.MESES[+a.slice(5,7)-1])+' al '+F.larga(b);
 const dias=()=>S().ag.dias.filter(d=>d.semana===S().semana);
 function dibujar(){
  const ag=S().ag;if(!ag)return '';if(!ag.porCliente.size&&!ag.pidieron.size)return h.nada('Todavía no hay clientes para la semana.');
  const l=dias(),aca=l.some(d=>d.fecha===E.dia)?E.dia:(l.find(d=>d.hoy)||l[0]).fecha,todos=l.flatMap(d=>delDia(d).todos);   // en el celular se ve un día por vez
  return '<div class="cl-dia cs-arriba"><h1>'+rango(l[0].fecha,l.at(-1).fecha)+'</h1><div class="cs-sem" role="group" aria-label="Qué semana">'+[['0','Esta semana'],['1','Semana que viene']].map(([s,t])=>'<button type="button" data-sc="semana" data-s="'+s+'" aria-pressed="'+(+s===S().semana)+'">'+t+'</button>').join('')+'</div>'+
   '<div class="cs-acc" role="group" aria-label="Ver una sola cosa">'+ACC.map(([k,t,i])=>'<button type="button" class="cl-c-'+k+'" data-op="acc" data-k="'+k+'" aria-pressed="'+(E.acc===k)+'">'+ico(i,'ico-sm')+'<span>'+t+'</span><b>'+todos.filter(x=>x.ac===k).length+'</b></button>').join('')+'</div></div>'+
   '<div class="cs-elige" role="group" aria-label="Qué día">'+l.map(d=>'<button type="button" data-op="dia" data-k="'+d.fecha+'" aria-pressed="'+(d.fecha===aca)+'"'+(d.hoy?' class="cs-es-hoy"':'')+' aria-label="'+nombreDia(d.fecha)+' '+ +d.fecha.slice(8)+'"><span>'+nombreDia(d.fecha).slice(0,3)+' '+ +d.fecha.slice(8)+'</span><b>'+(d.pasado?d.tarjetas.length?ico('check','ico-sm'):'':delDia(d).falta.length)+'</b></button>').join('')+'</div>'+
   '<div class="cs-dias" style="grid-template-columns:'+l.map(d=>'minmax(0,'+(d.pasado?.72:d.hoy?1.3:1)+'fr)').join(' ')+'">'+l.map(d=>dia(d,d.fecha===aca)).join('')+'</div>'+
   (SegUI.puede().agendar?'<p class="cs-pie"><span class="cs-mueve">Arrastrá una tarjeta a otro día para cambiarla.</span></p>':'')+luego();
 }
 return {dibujar,
  // Para «Siguiente» en la ficha: los que faltan de ese día, en el mismo orden.
  lista:f=>{if(!f)return despues().map(p=>p.id);const d=S().ag?.dias.find(x=>x.fecha===f);return d?delDia(d).falta.map(x=>x.p.id):[];},
  // Para contar las opciones de los filtros.
  personas:()=>S().ag?[...new Set(dias().flatMap(d=>d.tarjetas).map(persona).filter(Boolean))]:[]};
};
