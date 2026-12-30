/* Clientes, pestaña Ordenar: lo que el sistema no pudo decidir solo. De cada persona dudosa se muestra una propuesta y por qué; lo seguro viene tildado y se confirma todo junto.
   La propuesta sale de lo ya cargado (nombres, charlas y pedidos): no consulta nada. Confirmar es un solo guardado para toda la tanda y se puede deshacer entero. */
window.ClientesOrdenar=h=>{
 'use strict';
 const O=Operacion,G=ClientesGrupos,F=G.f,{esc}=O,ico=(n,c='')=>mIco(n,c),{norm}=G,si=k=>PuestosMarcial.permite(k)!==false;
 const TIPO={consulta:'Cliente',vende:'Nos quiere vender',proveedor:'Proveedor',transporte:'Transporte',equipo:'Equipo o trabajo',personal:'Personal u otro'};
 const DUDAS=[['unir','¿De qué cliente es el número?',n=>'Estos '+n+' números parecen de clientes','Este número parece de un cliente'],['vende','¿Proveedor o cliente?',n=>'Estas '+n+' personas parecen vender algo','Esta persona parece vender algo'],['cerro','¿Dejó de comprar o cerró?',n=>'Estos '+n+' hace más de 150 días que no piden','Hace más de 150 días que no pide'],['personal','¿Cliente o personal?',n=>'Estas '+n+' charlas no hablan de compras','Esta charla no habla de compras'],['vuelven','¿Cuándo vuelven?',n=>'Estos '+n+' están en pausa sin fecha','Está en pausa sin fecha']];
 let listas=null,cual='',tope=14,lote=null,guardando=false;const eleccion=new Map();
 // Las palabras que distinguen un nombre: «Rotisería La Muestra 2» → muestra, 2.
 const COMUN=new Set('el la los las lo de del don dona y rotiseria pizzeria bar resto restaurante restobar parrilla kiosco kiosko maxikiosco maxikiosko despensa almacen autoservicio super supermercado minimercado mercado sandwicheria sangucheria fiambreria panaderia comedor cafe cafeteria hamburgueseria burger casa club buffet negocio local pizzas pizza empanadas'.split(' '));
 const palabras=n=>norm(n).split(/[^a-z0-9]+/).filter(x=>x&&!COMUN.has(x)&&(x.length>2||/^\d+$/.test(x)));
 // A qué cliente se parece un chat: {c, si (tildado), por, detalle}
 function propuesta(p,clientes){
  const n=norm(p.nombre),igual=n&&clientes.find(x=>x.k===n);if(igual)return {c:igual.c,si:true,por:'Mismo nombre'};
  const dias=p.chats.flatMap(c=>(c.charlas||[]).map(z=>F.diaDe(z.d))),suyas=palabras(p.nombre),l=[];
  for(const x of clientes){
   const j=dias.filter(d=>x.f.has(d)||x.f.has(F.sumar(d,1))),comunes=x.p.filter(w=>suyas.includes(w)&&!/^\d+$/.test(w)),numero=x.p.find(w=>/^\d+$/.test(w)),otro=suyas.find(w=>/^\d+$/.test(w));
   const parecido=comunes.length&&(comunes.length===x.p.filter(w=>!/^\d+$/.test(w)).length||comunes.length===suyas.filter(w=>!/^\d+$/.test(w)).length)&&numero===otro?comunes.length:0;
   if(parecido||j.length)l.push({c:x.c,parecido,j});
  }
  l.sort((a,b)=>b.parecido-a.parecido||b.j.length-a.j.length);const a=l[0],dia=d=>'Escribió el '+F.larga(d)+' y hay un pedido '+(a.c.fechas.includes(d)?'ese día':'al día siguiente');
  if(a?.parecido&&(l[1]?.parecido||0)<a.parecido)return a.j.length?{c:a.c,si:true,por:'El nombre se parece',detalle:dia(a.j.at(-1))}:{c:a.c,si:false,por:'El nombre se parece',detalle:'No alcanza: por eso quedó sin tildar'};
  l.sort((a,b)=>b.j.length-a.j.length);const [u,v]=l;
  return u&&u.j.length>=3&&u.j.length>=2*(v?.j.length||0)?{c:u.c,si:true,por:'Escribe y pide los mismos días',detalle:'Coincide en '+u.j.length+' pedidos'}:null;
 }
 function dudas(){
  if(listas)return listas;const A=h.A(),wa=h.conWa()&&!!h.W.chats,con={unir:[],vende:[],cerro:[],personal:[],vuelven:[]};if(!A)return [];
  if(wa&&h.W.puede_vincular&&A.grupos.unir.length){
   const clientes=A.personas.filter(p=>p.c).map(p=>({c:p.c,k:norm(p.c.nombre),p:palabras(p.c.nombre),f:new Set(p.c.fechas)}));
   con.unir=A.grupos.unir.map(p=>({p,...propuesta(p,clientes)}));con.unir.sort((a,b)=>!!b.si-!!a.si||!!b.c-!!a.c);
  }
  for(const p of A.personas){
   if(p.c){if(!SegUI.puede().editar||!si('seguimiento.decision')||p.noQuiere)continue;if(p.sinFecha)con.vuelven.push({p});else if(!p.pausa&&p.dias>150)con.cerro.push({p});}
   else if(wa&&p.chat?.duda&&p.grupo!=='unir'){const es=p.chat.tipo;con[p.chat.duda].push({p,tipo:es&&es!=='consulta'&&TIPO[es]?es:p.chat.duda,si:true});}
  }
  con.cerro.sort((a,b)=>b.p.n-a.p.n||a.p.dias-b.p.dias);
  return listas=DUDAS.map(([k,t,varios,una])=>({k,t,titulo:con[k].length===1?una:varios(con[k].length),l:con[k]})).filter(d=>d.l.length);
 }
 const abierta=()=>{const l=dudas();return l.find(d=>d.k===cual)||l[0];},lotes=k=>['unir','vende','personal'].includes(k);
 // Lo que quedaría al confirmar una fila, con lo que la persona haya cambiado.
 const valor=x=>({tipo:x.tipo,si:!!x.si&&!!(x.c||x.tipo),...eleccion.get(x.p.id)}),tildados=d=>d.l.filter(x=>valor(x).si).slice(0,100);
 const btn=(op,t,p,k='',extra='')=>'<button type="button" class="cl-btn '+k+'" data-op="'+op+'" data-id="'+esc(p.id)+'" '+extra+(h.ocupados.has(p.id)?' disabled':'')+'>'+t+'</button>';
 function fila(d,x){
  const {p}=x,v=valor(x),quien=h.abre(p,'<b>'+esc(h.nombre(p))+'</b><small>'+esc(p.c?[p.info.rubro,p.lugar].filter(Boolean).join(', '):p.nombre?G.telefono(p.tel):'Sin nombre')+'</small>'),tilde=lotes(d.k)?'<input type="checkbox" data-tilde="'+esc(p.id)+'"'+(v.si?' checked':'')+(d.k==='unir'&&!x.c?' disabled':'')+' aria-label="'+esc('Confirmar '+h.nombre(p))+'">':'';
  if(d.k==='unir')return '<li class="cl-of">'+tilde+quien+(x.c?ico('arrow-right','ico-sm')+'<span><b>'+esc(x.c.nombre)+'</b><small>'+esc(h.persona('c:'+x.c.clave)?.lugar||'')+'</small></span><span class="cl-por"><b>'+x.por+'</b><small>'+esc(x.detalle||'')+'</small></span>':'<span></span><span class="cl-suave">No encontré cuál es</span><span class="cl-por"><small>'+esc(p.chat.resumen||'')+'</small></span>')+
   '<span class="cl-acc">'+btn('or-otro',x.c?'Es otro':'Elegir cliente',p)+'<select data-tipo="'+esc(p.id)+'" aria-label="No es cliente"'+(h.ocupados.has(p.id)?' disabled':'')+'><option value="" selected disabled>No es cliente</option><option value="consulta">Todavía no compró</option>'+Object.entries(TIPO).slice(1).map(([k,t])=>'<option value="'+k+'">'+t+'</option>').join('')+'</select></span></li>';
  if(d.k==='cerro')return '<li class="cl-of">'+quien+'<span class="cl-dias"><b>'+p.dias+'</b> días sin pedir</span><span class="cl-por"><small>Hizo '+p.n+(p.n===1?' pedido':' pedidos')+'</small></span><span class="cl-acc">'+btn('ver','Escribirle',p)+btn('or-cerro','Cerró',p)+'</span></li>';
  if(d.k==='vuelven')return '<li class="cl-of">'+quien+'<span class="cl-por"><small>'+esc(p.c.manual?.nota||'Sin nota')+'</small></span><span class="cl-acc">'+[['15 días',15],['Un mes',30]].map(([t,n])=>btn('or-vuelve',t,p,'','data-k="'+F.sinDomingo(F.sumar(h.A().hoy,n))+'"')).join('')+'<input type="date" data-vuelve="'+esc(p.id)+'" min="'+F.sumar(h.A().hoy,1)+'" max="'+F.sumar(h.A().hoy,365)+'" aria-label="Otro día">'+btn('or-cerro','No quiere más',p)+'</span></li>';
  return '<li class="cl-of">'+tilde+quien+ico('arrow-right','ico-sm')+'<select data-es="'+esc(p.id)+'" aria-label="'+esc('Qué es '+h.nombre(p))+'">'+Object.entries(TIPO).map(([k,t])=>'<option value="'+k+'"'+(k===v.tipo?' selected':'')+'>'+t+'</option>').join('')+'</select><span class="cl-por"><small>'+esc(p.chat.resumen||p.chat.dice||'')+'</small></span></li>';
 }
 function dibujar(){
  const l=dudas(),d=abierta(),todas=h.A().personas.length,faltan=l.reduce((n,x)=>n+x.l.length,0),listas=todas-new Set(l.flatMap(x=>x.l.map(z=>z.p.id))).size;
  const avance='<section class="cl-caja"><h3>'+listas+' de '+todas+' ya ordenadas</h3><div class="cl-tot"><i style="flex:'+listas+'"></i><i style="flex:'+(todas-listas)+'"></i></div></section>';
  if(!d)return '<div class="cl-ord"><div>'+avance+'</div><section class="cl-lis">'+h.nada('Está todo ordenado. Cuando haya una duda, aparece acá.')+'</section></div>';
  const n=lotes(d.k)?tildados(d).length:0;
  return '<div class="cl-ord"><div><ul class="cl-lado">'+l.map(x=>'<li><button type="button" data-op="or-duda" data-k="'+x.k+'" aria-pressed="'+(x===d)+'">'+x.t+'<b>'+x.l.length+'</b></button></li>').join('')+'</ul>'+avance+'</div><section class="cl-lis cl-or-'+d.k+'"><header><h2>'+d.titulo+'</h2>'+
   (lotes(d.k)?'<button type="button" class="cl-btn cl-fuerte" data-op="or-confirmar"'+(n&&!guardando?'':' disabled')+'>'+ico('check','ico-sm')+(guardando?'Guardando…':n===1?'Confirmar el tildado':n?'Confirmar los '+n+' tildados':'Tildá los que estén bien')+'</button>':'')+'</header><ul>'+d.l.slice(0,tope).map(x=>fila(d,x)).join('')+'</ul>'+(d.l.length>tope?'<button type="button" class="cl-mas" data-op="or-mas">Ver '+(d.l.length-tope===1?'el otro':'los otros '+(d.l.length-tope))+'</button>':'')+'</section></div>';
 }
 // Una tanda es una sola operación: si se corta la señal y se vuelve a tocar, va con el mismo número y no se repite.
 async function confirmar(){
  const d=abierta(),va=tildados(d);if(!va.length||guardando)return;
  const items=va.map(x=>({id:x.p.chat.id,version:x.p.chat.version,...(d.k==='unir'?{cliente:x.c.nombre}:{tipo:valor(x).tipo})})),huella=JSON.stringify(items);if(lote?.huella!==huella)lote={huella,id:crypto.randomUUID()};
  guardando=true;h.pintar();const {id}=lote;
  try{
   const r=await O.rpc('crm_ordenar',{p_lote:id,p_items:items});lote=null;va.forEach(x=>eleccion.delete(x.p.id));guardando=false;h.aplicar(r);
   const mal=r.mal?.length||0,bien=items.length-mal;if(mal)toast((mal===1?'Una quedó sin guardar: ':mal+' quedaron sin guardar: ')+r.mal[0].por);
   if(bien)SegUI.avisoDeshacer(bien===1?'Una persona ordenada.':bien+' personas ordenadas.',async()=>{h.aplicar(await O.rpc('crm_ordenar_deshacer',{p_lote:id}));});
  }finally{guardando=false;h.pintar();}
 }
 const pausar=(p,o)=>h.ocupar(p,()=>SegUI.pausar(p.c.clave,o));
 return {
  olvidar(){listas=null;},dudas,dibujar,propuesta,
  // Devuelve false si el botón no era de acá.
  async accion(op,b){
   const p=b.dataset.id?h.persona(b.dataset.id):null;
   if(op==='or-duda'){cual=b.dataset.k;tope=14;return h.pintar();}if(op==='or-mas'){tope+=40;return h.pintar();}if(op==='or-confirmar')return confirmar();
   if(!p||!op.startsWith('or-'))return false;
   if(op==='or-otro')return h.unir(p);if(op==='or-cerro')return pausar(p,{nota:abierta().k==='cerro'?'No quiere más mensajes: cerró':'No quiere más mensajes'});if(op==='or-vuelve')return pausar(p,{nota:p.c.manual?.nota||'',revision:b.dataset.k});
   return false;
  },
  async cambio(x){
   const d=x.dataset,id=d.tilde||d.es,p=h.persona(id||d.vuelve||'');if(!p)return;
   if(d.vuelve){if(x.value>h.A().hoy)await pausar(p,{nota:p.c.manual?.nota||'',revision:F.sinDomingo(x.value)});return;}
   eleccion.set(id,{...eleccion.get(id),...(d.es?{tipo:x.value,si:true}:{si:x.checked})});h.pintar();
  }
 };
};
