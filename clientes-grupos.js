/* Clientes: en qué grupo está cada persona, qué día le toca y qué se muestra en Hoy. Son cuentas puras: no consulta, no guarda y no toca la pantalla.
   Junta dos cosas ya cargadas: el cálculo del seguimiento (seguimiento-clientes.js, sale de los pedidos) y los chats de WhatsApp que manda la base (crm_leer).
   Reglas aprobadas el 29/12/2026:
   · Cada persona está en un solo grupo. «Espera respuesta», «reclamo» y «en pausa» son marcas, no grupos.
   · Dejar de comprar es pasar 45 días sin pedir o 3 veces su ritmo, lo que sea más. Antes de eso sigue siendo habitual, aunque esté atrasado.
   · Si para esa fecha nadie le había escrito, es «Se nos pasó»; al escribirle pasa a «Dejó de comprar».
   · Se insiste cada 9 días, sin tope. A un habitual, a los 3 días si nadie anotó qué contestó, y mañana si se anotó «No contestó» (30/12/2026). Quien avisa que vuelve tal día queda en pausa hasta ese día, sin cambiar de grupo.
   · Recuperar: 10 por día, mitad gente a la que nunca se le escribió y mitad para insistir. */
(raiz=>{
 'use strict';
 const DIA=864e5,ARG=3*36e5;
 const REGLAS={por_dia:10,entre:9,habitual:3,dejo:45,veces:3,primera:7,volvio:30,tarde:14,espera:15,compra:30,esperas:{'Compró en otro lado':30,'No trabajamos el producto':90},particulares:true,fuera_de_zona:true};
 // Título, color (g-…), familia y la regla en una frase.
 const GRUPOS={
  nueva:['Nueva','nueva','sin','Escribió por primera vez y nadie le contestó.'],charla:['En charla','charla','sin','Le contestamos y hablamos hace menos de 9 días.'],nr:['No respondió más','nr','sin','Nuestro mensaje fue el último y pasaron 9 días.'],
  una:['Compró una vez','una','compran','Hizo un solo pedido. A los 7 días aparece en Hoy.'],hab:['Habitual','hab','compran','Desde el segundo pedido.'],atr:['Habitual atrasado','atr','compran','Pasó su fecha y no pidió. Sigue siendo habitual.'],vol:['Volvió','vol','compran','Volvió a pedir después de haber dejado. A los 30 días pasa a Habitual.'],
  dejo:['Dejó de comprar','dejo','dejaron','45 días sin pedir, o 3 veces su ritmo. Le habíamos escrito.'],paso:['Se nos pasó','paso','dejaron','45 días sin pedir, o 3 veces su ritmo. Nadie le había escrito.'],
  proveedor:['Proveedores','ap','aparte','Les compramos nosotros.'],vende:['Nos quieren vender','ap','aparte','Ofrecen un producto o un servicio.'],transporte:['Transporte','ap','aparte','Fletes, choferes y repartos.'],equipo:['Equipo y trabajo','ap','aparte','Gente del equipo o que busca trabajo.'],personal:['Personales y otros','ap','aparte','Charlas que no son del negocio.'],
  noquiere:['No quieren mensajes','ap','aparte','Pidieron que no les escribamos más.'],unir:['Falta unir','ap','aparte','Ya son clientes, pero falta decir cuál.'],ajeno:['Clientes de otra persona','ap','aparte','Solo aparecen acá cuando esperan respuesta.']};
 const FAMILIAS=[['sin','Todavía no compraron',['nueva','charla','nr']],['compran','Nos compran',['una','hab','atr','vol']],['dejaron','Dejaron de comprar',['dejo','paso']]];
 const AGENDA=['proveedor','vende','transporte','equipo','personal','noquiere'];
 const SING={proveedor:'Proveedor',vende:'Nos quiere vender',transporte:'Transporte',equipo:'Equipo y trabajo',personal:'Personal u otro',noquiere:'No quiere mensajes',unir:'Falta unir',ajeno:'Cliente'};
 const MESES=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'],SEMANA=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];

 // ── Fechas, siempre «AAAA-MM-DD» de acá ──
 const num=f=>Date.parse(f+'T12:00:00Z'),dia=n=>new Date(n).toISOString().slice(0,10),diaDe=t=>dia(Date.parse(t)-ARG);
 const sumar=(f,n)=>dia(num(f)+n*DIA),dif=(a,b)=>Math.round((num(a)-num(b))/DIA),semana=f=>new Date(num(f)).getUTCDay(),sinDomingo=f=>semana(f)?f:sumar(f,1);
 const habiles=(f,n)=>{for(;n>0;)if(semana(f=sumar(f,1)))n--;return f;};
 const mayor=l=>l.filter(Boolean).sort().at(-1)||'',menor=l=>l.filter(Boolean).sort()[0]||'';
 const mediana=l=>{const s=[...l].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;};
 const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
 // «hoy», «ayer», «el jueves», «el 22 de agosto».
 function cuando(f,hoy){const n=dif(f,hoy);return {'0':'hoy','-1':'ayer','1':'mañana'}[n]||(Math.abs(n)<7?'el '+SEMANA[semana(f)]:'el '+larga(f));}
 const larga=f=>+f.slice(8)+' de '+MESES[+f.slice(5,7)-1];
 const May=t=>t?t[0].toUpperCase()+t.slice(1):'';
 // «mañana, jueves 31», «el lunes 5», «el 14 de enero».
 const conDia=(f,hoy)=>{const n=dif(f,hoy),t=SEMANA[semana(f)]+' '+ +f.slice(8);return n===0?'hoy':n===1?'mañana, '+t:n>1&&n<7?'el '+t:'el '+larga(f);};
 // Un nombre de producto como se dice: sin marca entre paréntesis ni el peso de la caja.
 function producto(n){let t=String(n||'').replace(/\([^)]*\)/g,' ').replace(/\bx?\s*\d+([.,]\d+)?\s*(kgs?|kilos?|grs?|g|un|u|lts?|l|cc|ml)\b\.?/gi,' ').replace(/\s+/g,' ').trim()||String(n||'');if(t===t.toUpperCase())t=t.toLowerCase();return t.length>30?t.slice(0,t.lastIndexOf(' ',30)>12?t.lastIndexOf(' ',30):30):t;}
 const minus=t=>/^[A-ZÁÉÍÓÚÑ][a-záéíóúñ ]/.test(t)?t[0].toLowerCase()+t.slice(1):t;
 // «549342…» como se lee acá: 342 555-0148.
 function telefono(t){const n=/^549?(\d{10})$/.exec(t||'')?.[1];if(!n)return t?'+'+t:'';const a=n.startsWith('11')?2:/^(34[1-35]|35[18]|22[13]|26[14]|29[179]|38[13578]|37[069]|23[67])/.test(n)?3:4;return n.slice(0,a)+' '+n.slice(a,-4)+'-'+n.slice(-4);}

 // Lo que tienen en común todos los chats de una misma persona.
 function deChat(chats,x){
  const l=[...chats].sort((a,b)=>(b.espera_desde?1:0)-(a.espera_desde?1:0)||String(b.entrante_en||'').localeCompare(String(a.entrante_en||''))),a=l[0],hoy=x.hoy;
  const vence=t=>Date.parse(t)>x.ahora-2*DIA,abierto=l.find(c=>c.recupero?.abierto&&vence(c.recupero.abierto_en));
  return {chats:l,chat:a||null,espera:l.filter(c=>c.espera_desde).map(c=>c.espera_desde).sort()[0]||'',reclamo:l.find(c=>c.reclamo)||null,pedido:l.find(c=>c.pedido)||null,
   entrante:mayor(l.map(c=>c.entrante_en&&diaDe(c.entrante_en))),saliente:mayor(l.map(c=>c.saliente_en&&diaDe(c.saliente_en))),
   recupero:mayor([...l.map(c=>c.recupero?.ultimo&&diaDe(c.recupero.ultimo)),abierto&&diaDe(abierto.recupero.abierto_en)]),abierto,anotado:l.map(c=>c.contacto).filter(Boolean).sort((a,b)=>b.en.localeCompare(a.en))[0]||null,
   // «No hace falta contestarle» cuenta como contestado mientras no vuelva a escribir: no pasa a Recuperar enseguida.
   cerrado:l.filter(c=>c.cierre&&!c.espera_desde&&!(c.entrante_en>c.cierre.en)).map(c=>[diaDe(c.cierre.en),c.cierre.por]).sort((a,b)=>b[0].localeCompare(a[0]))[0]||null,
   contesto:l.some(c=>c.saliente_en&&diaDe(c.saliente_en)===hoy&&c.charlas?.at(-1)?.c&&c.entrante_en&&dif(hoy,diaDe(c.entrante_en))<3||c.cierre&&!c.espera_desde&&!c.reclamo&&!c.pedido&&diaDe(c.cierre.en)===hoy)};
 }

 // Quién lo contactó ese día. Lo que se contestó desde el celular no dice quién fue.
 const quien=(d,l)=>d&&l.find(([f,q])=>f===d&&q)?.[1]||'',deRecupero=w=>w.chats.map(c=>[mayor([c.recupero?.ultimo,c.recupero?.abierto_en].map(t=>t&&diaDe(t))),c.recupero?.por]);

 function deCliente(c,chats,x){
  const {hoy,R}=x,w=deChat(chats,x),fechas=c.fechas,ult=c.ultimo,gaps=fechas.slice(1).map((d,i)=>dif(d,fechas[i])),ritmo=c.intervaloPropio?c.intervalo:gaps.length?Math.max(1,mediana(gaps.slice(-12))):null;
  const cada=ritmo||x.cartera,limite=Math.max(R.dejo,Math.ceil(R.veces*cada)),fila=x.agenda.get(c.clave)||{},ct=c.contacto||null,pausa=c.manual?.tipo==='pausa'?c.manual:null;
  const vale=fila.fecha&&(fila.ciclo===ult||(c.ciclosAnteriores||[]).includes(fila.ciclo)),acordada=vale?fila.fecha:pausa?.revision||'',registrado=ct?.creado_en?diaDe(ct.creado_en):'';
  const contacto=mayor([fila.escrito,registrado,w.saliente,w.recupero,x.escrito?.(c.nombre)].filter(d=>d&&d>=ult&&d<=hoy)),una=c.n===1;
  // «No contestó» solo dice cuándo volver a intentar: no corre la cuenta ni lo pone en pausa, y sigue atrasado si lo estaba.
  const sinRta=!!ct&&registrado>=ult&&registrado>=(fila.escrito||'')&&(ct.resultado==='no_contesto'||ct.nota==='No contestó');
  const calculada=una?sinDomingo(sumar(ult,R.primera)):x.calculado(c),tocado=!!contacto&&contacto>ult&&contacto>=sumar(calculada,-2);
  // Lo acordado corre la cuenta: si dijo que vuelve el 20, recién desde ahí se cuenta la demora. Quien ya había dejado de comprar sigue en su grupo.
  let dejoEl=sumar(ult,limite),esperada=calculada;
  if(acordada&&!sinRta){const a=mayor([ct?.volver_el===acordada?registrado:sumar(acordada,-12),ult]),ya=a>=dejoEl;if(!ya&&acordada>calculada){esperada=acordada;dejoEl=mayor([dejoEl,sumar(acordada,Math.max(1,limite-Math.round(cada)))]);}}
  const retraso=Math.max(0,dif(hoy,esperada)),fuera=hoy>=dejoEl,i=gaps.findLastIndex((g,k)=>k>0&&g>=limite),regreso=i<0?'':fechas[i+1],vuelta=!!regreso&&dif(hoy,regreso)<=R.volvio;
  const noQuiere=!!pausa&&/^no quiere m[aá]s/i.test(pausa.nota||'')||chats.some(k=>k.no_insistir),grupo=noQuiere?'noquiere':una?'una':fuera?tocado?'dejo':'paso':retraso?'atr':vuelta?'vol':'hab';
  const insiste=!!contacto&&(contacto>ult&&contacto>=sumar(calculada,-2)&&(!acordada||acordada<=contacto)||sinRta),sinFecha=!!pausa&&!pausa.revision,vieja=una&&fuera;
  let proxima=noQuiere||sinFecha?'':sinDomingo(insiste&&!(sinRta&&acordada>contacto)?sumar(contacto,una||fuera?R.entre:sinRta?1:R.habitual):acordada||calculada),col='';
  if(w.espera||w.reclamo||w.pedido)col='contestar';
  else if(proxima&&proxima<=hoy)col=vieja||grupo==='dejo'||grupo==='paso'?'recuperar':una?'segunda':retraso>R.tarde&&!tocado&&!acordada?'recuperar':'toca';
  const hizo=[fila.escrito,registrado,w.recupero].includes(hoy)&&(tocado||contacto===hoy)||w.contesto;
  return {id:'c:'+c.clave,c,...w,nombre:c.nombre,tel:chats.find(k=>k.telefono)?.telefono||x.telefono?.(c.nombre)||'',grupo,ultimo:ult,dias:c.dias,n:c.n,ritmo,cada,limite,esperada,calculada,retraso,dejoEl,fuera,regreso,vuelta,contacto,hablo:contacto,por:quien(contacto,[[registrado,ct?.autor],[fila.escrito,fila.por],...deRecupero(w)]),tocado,insiste,sinRta,fijada:vale?fila.fecha:'',acordada:acordada>=hoy?acordada:'',vencida:acordada&&acordada<=hoy&&!insiste?acordada:'',
   pausa:!!acordada&&acordada>hoy&&!sinRta,sinFecha,noQuiere,proxima,col,nunca:!tocado,hizo:hizo?noQuiere?'':vieja||fuera?'recuperar':una?'segunda':w.contesto&&!w.recupero&&fila.escrito!==hoy&&registrado!==hoy?'contestar':'toca':''};
 }

 function dePersona(id,chats,x){
  const {hoy,R}=x,w=deChat(chats,x),a=w.chat,tipo=a.tipo,aparte=['proveedor','vende','transporte','equipo','personal','otro'].includes(tipo)&&!a.cliente,anotado=w.anotado?diaDe(w.anotado.en):'',hablo=mayor([w.saliente,w.recupero,anotado]),contacto=mayor([hablo,w.cerrado?.[0]]),desde=menor(chats.map(c=>c.desde&&diaDe(c.desde))),
   vuelve=mayor(chats.map(c=>c.vuelve)),sinRta=!!vuelve&&w.anotado?.que==='no_contesto',noQuiere=chats.some(c=>c.no_insistir),inicio=a.etapa==='en_charla'&&a.contestada_en?diaDe(a.contestada_en):'',corrio=w.saliente&&dif(w.saliente,w.entrante||w.saliente)<R.entre?w.saliente:'',fin=mayor([w.entrante,inicio,corrio]);
  const grupo=aparte?tipo==='otro'?'personal':tipo:noQuiere?'noquiere':tipo==='cliente'&&!a.cliente?'unir':!contacto?'nueva':dif(hoy,fin)<R.entre?'charla':'nr',sigue=['nueva','charla','nr'].includes(grupo);
  const fuera=!R.particulares&&a.rubro==='Particular'||!R.fuera_de_zona&&a.datos?.zona==='Fuera de zona',entre=R.esperas[a.motivo_perdida]||R.entre,esperaDia=w.espera&&diaDe(w.espera),reciente=esperaDia&&dif(hoy,esperaDia)<=R.espera;
  const proxima=!sigue||!w.chats.some(c=>c.telefono)||fuera?'':vuelve&&vuelve>contacto?sinDomingo(vuelve):contacto?sinDomingo(sumar(mayor([contacto,w.entrante]),entre)):hoy;
  const col=aparte?'':w.reclamo||w.pedido||w.espera&&(reciente||!sigue||!!a.cliente)?'contestar':proxima&&proxima<=hoy?'recuperar':'';
  return {id,c:null,...w,nombre:a.cliente||a.nombre||'',tel:chats.find(c=>c.telefono)?.telefono||'',grupo,ultimo:'',dias:null,n:0,desde,fin,contacto,hablo,por:quien(hablo,[[anotado,w.anotado?.por],...deRecupero(w)]),proxima,col,nunca:!hablo,insiste:!!hablo&&hablo===contacto&&(sinRta||!(vuelve&&vuelve>contacto)),sinRta,acordada:vuelve>=hoy?vuelve:'',vencida:!sinRta&&vuelve&&vuelve<=hoy&&vuelve>contacto?vuelve:'',pausa:vuelve>hoy&&!sinRta,noQuiere,inicio,
   hizo:aparte?'':w.recupero===hoy||anotado===hoy?'recuperar':w.contesto?'contestar':''};
 }

 // Quién va primero en Recuperar: lo que se acordó y, después, dos clientes por cada persona que nunca compró, mitad sin contactar y mitad para insistir.
 function turnos(l){
  const acordadas=l.filter(p=>p.vencida).sort((a,b)=>a.vencida.localeCompare(b.vencida)),resto=l.filter(p=>!p.vencida),reciente=(a,b)=>a.dias-b.dias||b.n-a.n||a.nombre.localeCompare(b.nombre);
  const vale=p=>(p.chats.some(c=>c.precios)?0:2)+(p.chat?.datos?.pidio_precio?0:1),chat=(a,b)=>vale(a)-vale(b)||b.entrante.localeCompare(a.entrante)||a.id.localeCompare(b.id);
  const m={cn:resto.filter(p=>p.c&&p.nunca).sort(reciente),ci:resto.filter(p=>p.c&&!p.nunca).sort(reciente),wn:resto.filter(p=>!p.c&&p.nunca).sort(chat),wi:resto.filter(p=>!p.c&&!p.nunca).sort(chat)};
  const otra={cn:['ci','wn','wi'],ci:['cn','wi','wn'],wn:['wi','cn','ci'],wi:['wn','ci','cn']},vuelta=['cn','ci','wn','cn','ci','wi'],sale=[...acordadas];
  for(let i=0,n=resto.length;i<n;i++){const k=vuelta[i%6];sale.push(m[[k,...otra[k]].find(z=>m[z].length)].shift());}
  return sale;
 }

 /* {hoy, ahora, calc (SegClientes.calcular), agenda (Map clave → {fecha,ciclo,escrito}), gente (chats), reglas, calculado(c), escrito(nombre), telefono(nombre), ocultas (Set de claves que este usuario no ve)} */
 function armar(o){
  const x={...o,ahora:o.ahora||Date.now(),agenda:o.agenda||new Map(),R:{...REGLAS,...Object.fromEntries(Object.entries(o.reglas||{}).filter(([,v])=>v!=null)),esperas:{...REGLAS.esperas,...o.reglas?.esperas}},cartera:o.calc?.medianaCartera||7.5},{hoy,R}=x,por=new Map(),sueltos=[];
  const alias=o.alias||(n=>norm(n));
  for(const c of o.gente||[]){if(c.cliente){const k=alias(c.cliente);if(!por.has(k))por.set(k,[]);por.get(k).push(c);}else sueltos.push(c);}
  const personas=[],vistos=new Set();
  for(const c of o.calc?.clientes||[]){personas.push(deCliente(c,por.get(c.clave)||[],x));vistos.add(c.clave);}
  // Cada uno sigue a sus clientes, pero a quien espera respuesta lo ven todos: que no quede sin contestar porque lo sigue otra persona.
  for(const [k,l] of por)if(!vistos.has(k)){
   if(!o.ocultas?.has(k))personas.push(dePersona('c:'+k,l,x));
   else if(l.some(c=>c.espera_desde||c.reclamo||c.pedido))personas.push({...dePersona('c:'+k,l,x),grupo:'ajeno',col:'contestar',proxima:'',hizo:''});
  }
  // Un «gracias» o una foto de quien nunca consultó no arma una persona.
  for(const c of sueltos)if(c.tipo||c.espera_desde||c.charlas?.length)personas.push(dePersona('w:'+c.id,[c],x));
  const hoyEs={contestar:[],toca:[],segunda:[],recuperar:[]},grupos=Object.fromEntries(Object.keys(GRUPOS).map(k=>[k,[]])),hechos={contestar:0,toca:0,segunda:0,recuperar:0};
  for(const p of personas){grupos[p.grupo].push(p);if(p.col)hoyEs[p.col].push(p);else if(p.hizo)hechos[p.hizo]++;}
  hoyEs.contestar.sort((a,b)=>(a.espera||'9').localeCompare(b.espera||'9'));
  hoyEs.toca.sort((a,b)=>b.retraso-a.retraso||b.n-a.n||a.nombre.localeCompare(b.nombre));
  hoyEs.segunda.sort((a,b)=>b.dias-a.dias||a.nombre.localeCompare(b.nombre));
  hoyEs.recuperar=turnos(hoyEs.recuperar);
  // Quien no entra hoy en el cupo queda anotado para el día que le toca: nadie se queda sin fecha.
  const cupo=Math.max(0,R.por_dia-hechos.recuperar);hoyEs.recuperar.forEach((p,i)=>{p.turno=i;p.proxima=i<cupo?hoy:habiles(hoy,Math.floor((i-cupo)/R.por_dia)+1);});
  // `toca`: el día que le toca por su ritmo, aunque hoy haya que contestarle por otra cosa. Es el que usa Semana.
  for(const p of personas){p.toca=p.col==='contestar'?p.proxima:p.col&&p.col!=='recuperar'?hoy:p.proxima;if(p.col&&p.col!=='recuperar')p.proxima=hoy;}
  const listos=Object.values(hechos).reduce((a,b)=>a+b,0),quedan=hoyEs.contestar.length+hoyEs.toca.length+hoyEs.segunda.length+Math.min(cupo,hoyEs.recuperar.length);
  // Los que pidieron hoy se cuentan aparte: escribirle a alguien o pasarlo de día no es lo mismo que vender.
  const pidieron=personas.filter(p=>p.c&&p.ultimo===hoy).length;
  return {hoy,R,personas,pidieron,porId:new Map(personas.map(p=>[p.id,p])),columnas:hoyEs,cupo,hechos,listos,total:listos+quedan,grupos};
 }

 // ── Lo que se dice de cada uno ──
 const compras=p=>p.c?.productos||[];
 const quiere=p=>{const a=p.chat,d=a?.datos||{};return a?.charlas?.findLast?.(z=>z.p)?.p||a?.necesita||d.productos?.slice(0,2).join(' y ')||d.categorias?.[0]||'';};
 // El dato corto de la tarjeta de Hoy: [texto, si va en rojo].
 function dato(p,hoy){
  if(p.col==='contestar'){
   if(p.reclamo)return ['Reclamo '+(d=>/^(hoy|ayer)$/.test(d)?'de '+d:'d'+d)(cuando(diaDe(p.reclamo.reclamo.desde),hoy)),true];
   const q=quiere(p);return [p.pedido?p.pedido.pedido.que||'Quiere pedir':q||'Escribió '+cuando(diaDe(p.espera),hoy),false];
  }
  if(p.vencida){
   const ct=p.c?p.c.contacto?.volver_el===p.vencida&&p.c.contacto:null,que=p.c?ct?.resultado==='tiene_stock'?'stock':ct?.nota==='Compra en otro lado'?'otro_lado':'':p.anotado?.que,dijo=p.c?ct&&ct.nota!=='Le escribimos'||p.c.manual?.revision===p.vencida:true;
   return [que==='stock'?'Tenía stock':que==='otro_lado'?'Compraba en otro lado':(dijo?'Dijo que ':'Quedó para ')+(p.vencida===hoy?'hoy':cuando(p.vencida,hoy)),false];
  }
  if(p.insiste)return [p.sinRta?'No contestó':'Insistir',false];
  if(p.col==='toca')return p.retraso?[p.retraso+(p.retraso===1?' día tarde':' días tarde'),true]:['Hoy',false];
  if(p.col==='segunda'){const l=compras(p)[0];return [l?'Llevó '+producto(l.nombre).toLowerCase():'Primer pedido hace '+p.dias+' días',false];}
  if(p.c)return [p.dias+' días sin pedir',false];
  const q=quiere(p);return [q?'Quería '+minus(q):'Escribió '+cuando(p.entrante||hoy,hoy),false];
 }
 // Por qué le toca ese día, en pocas palabras.
 const MOTIVO={stock:'Tiene stock',tiene_stock:'Tiene stock',otro_lado:'Compra en otro lado',no_contesto:'No contestó',vuelve:'Pidió tiempo',no_interesa:'No le interesaba'};
 function motivo(p,hoy){
  const c=p.c,ct=c?.contacto,nota=c?.manual?.tipo==='pausa'?c.manual.nota||'':'';
  if(nota||p.sinFecha)return nota||'En pausa';if(p.sinRta)return 'No contestó';
  if(p.fijada||p.acordada){
   if(!c)return MOTIVO[p.anotado?.que]||'';if(ct&&diaDe(ct.creado_en)>=c.ultimo&&(ct.volver_el||MOTIVO[ct.resultado]))return ct.nota||MOTIVO[ct.resultado]||'Quedó para ese día';if(!p.insiste)return 'Se cambió de día';
  }
  if(p.insiste)return 'Le escribimos '+cuando(p.contacto,hoy);if(!c)return '';if(p.fuera)return p.dias+' días sin pedir';if(c.n===1)return 'Compró una vez';
  const n=Math.max(1,Math.round(p.ritmo||0));return p.ritmo?n===1?'Pide todos los días':'Pide cada '+n+' días':'';
 }
 // Qué día se le propone para volver a escribirle, según qué contestó. Se puede cambiar en el momento.
 function propone(p,que,hoy,R=REGLAS){
  if(que==='no_contesto')return sinDomingo(sumar(hoy,p.c&&p.n>1&&!p.fuera?1:R.entre));
  if(que==='stock')return sinDomingo(sumar(hoy,p.ritmo&&!p.fuera?Math.min(15,Math.max(2,Math.round(p.ritmo))):R.entre));
  return sinDomingo(sumar(hoy,30));
 }
 // Los pasos por los que pasó, con su fecha. Salen de las charlas y los pedidos: no se guarda nada aparte.
 function camino(p,hoy){
  const l=[],pone=(k,f)=>{if(f&&f<=hoy&&l.at(-1)?.[0]!==k)l.push([k,f]);},c=p.c;
  if(!c){
   if(['nueva','charla','nr'].includes(p.grupo)){pone('nueva',p.desde);if(p.grupo!=='nueva'){pone('charla',p.inicio||p.contacto&&menor([p.contacto,p.fin])||p.desde);if(p.grupo==='nr')pone('nr',sumar(p.fin,9));}}
   return l;
  }
  const f=c.fechas,antes=menor(p.chats.map(z=>z.desde&&diaDe(z.desde)));if(antes&&antes<f[0])pone('nueva',antes);
  pone('una',f[0]);if(c.n>1)pone('hab',f[1]||f[0]);
  if(p.regreso){const i=f.indexOf(p.regreso);if(i>1){pone('dejo',sumar(f[i-1],p.limite));pone('vol',p.regreso);if(!p.vuelta)pone('hab',sumar(p.regreso,31));}}
  if(['atr','dejo','paso'].includes(p.grupo)){const t=sumar(p.esperada,1);if(p.grupo==='atr'||t<p.dejoEl)pone('atr',t);if(p.grupo!=='atr')pone(p.grupo,p.dejoEl);}
  return l;
 }
 const cambioHoy=(p,hoy)=>{const u=camino(p,hoy).at(-1);return !!u&&u[0]===p.grupo&&u[1]===hoy;};
 // Su historia, de lo último a lo primero: [color, ícono, qué, fecha o texto].
 function historia(p,hoy,o={}){
  const l=[],c=p.c,txt=f=>May(cuando(f,hoy).replace(/^el (?=\d)/,'')),pone=(f,color,ico,t,x,e,que)=>f&&l.push({f,color,ico,t,x:x||txt(f),e,que}),ped=(f,ico,t)=>{const m=o.pedidos?.get(f);pone(f,'v',ico,t,m?.salio&&m.salio!==f?txt(f)+', salió '+(/\d/.test(txt(f))?'el '+(m.salio.slice(0,7)===f.slice(0,7)?+m.salio.slice(8):larga(m.salio)):cuando(m.salio,hoy)):'','',m?.que);};
  // Lo que alguien cerró a mano: quién y cuándo. Si después no se le contestó, se puede volver a dejar pendiente (e: ese chat).
  for(const k of p.chats)if(k.cierre){const q=k.cierre.que,d=diaDe(k.cierre.en);pone(d,'g','check',{reclamo:'Reclamo resuelto',pedido:'Pedido resuelto'}[q]||'No hacía falta contestarle',txt(d)+(k.cierre.por?', '+k.cierre.por:''),(q==='espera'?!k.espera_desde&&!(k.saliente_en>k.cierre.en):!k[q])?k.id:'');}
  for(const d of o.cancelados||[])pone(d,'r','ban','Pedido cancelado');
  for(const r of o.reposiciones||[])pone(r.f,r.falta?'r':'g','undo-2',r.falta?'Reposición pendiente':'Reposición','','',r.que);
  if(c){
   const f=c.fechas,n=f.length,mes=d=>MESES[+d.slice(5,7)-1];
   if(p.grupo==='paso')pone(p.dejoEl,'r','circle-alert','Se nos pasó');else if(p.grupo==='dejo')pone(p.dejoEl,'r','circle-alert','Dejó de comprar');
   if(n>1){ped(f[n-1],'shopping-cart','Último pedido');if(o.todo)f.slice(1,-1).forEach(d=>ped(d,'shopping-cart','Pedido'));else if(n>2){const a=f[1],b=f[n-2];l.push({f:b,color:'v',ico:'shopping-cart',t:n===3?'Otro pedido':n-2+' pedidos más',x:n===3||a.slice(0,7)===b.slice(0,7)?txt(b):'De '+mes(a)+' a '+mes(b)});}}
   ped(f[0],'star','Primer pedido');
   const ct=o.contactos||(c.contacto?[c.contacto]:[]);for(const k of ct){const d=diaDe(k.creado_en),f=k===ct[0]&&p.fijada>d?p.fijada:k.volver_el,v=f&&', vuelve '+cuando(f,d);pone(d,'','phone',({no_contesto:'No contestó',tiene_stock:'Tiene stock',no_interesa:'No le interesaba',otro:k.nota||'Le escribimos'}[k.resultado])+(v||''),txt(d)+(k.autor?', '+k.autor:''),'',k.resultado!=='otro'&&k.nota);}
  }
  if(p.hablo&&!p.chats.some(k=>k.saliente_en&&diaDe(k.saliente_en)===p.hablo&&k.charlas?.some(z=>z.h>=k.saliente_en))&&!(c?.contacto&&diaDe(c.contacto.creado_en)===p.hablo))pone(p.hablo,'','phone','Le escribimos');
  for(const k of p.chats)for(const [i,z] of (k.charlas||[]).entries())pone(diaDe(z.d),'a','message-circle',z.p?'Pidió '+minus(z.p):i?'Volvió a escribir':'Escribió por primera vez');
  const lleg=p.chats.find(k=>k.datos?.llego);if(lleg)pone(diaDe(lleg.desde),'a','message-circle','Llegó por '+({'Publicidad':'la publicidad','Página':'la página'}[lleg.datos.llego]||lleg.datos.llego));
  return l.map((z,i)=>[z,i]).sort((a,b)=>b[0].f.localeCompare(a[0].f)||a[1]-b[1]).map(z=>z[0]);
 }

 // ── El mensaje, según cómo quedó. Se puede cambiar antes de mandarlo ──
 const lista=l=>l.length>1?l.slice(0,-1).join(', ')+' y '+l.at(-1):l[0]||'';
 function mensaje(p,hoy){
  if(p.c){
   const pr=compras(p).filter(q=>!q.dejo).slice(0,2).map(q=>producto(q.nombre).toLowerCase()),anoto=pr.length?'¿Te anoto '+lista(pr)+' para esta semana?':'¿Te anoto algo para esta semana?';
   if(p.vencida)return 'Hola, ¿cómo va? Quedamos en hablar '+(p.vencida===hoy?'hoy':'por estos días')+'. '+anoto;
   if(p.fuera&&p.grupo!=='una')return p.insiste?'Hola, ¿cómo va? Te escribimos de Distribuidora Marcial. ¿Necesitás reponer algo? Te paso los precios de hoy.':'Hola, ¿cómo va? Hace un tiempo que no te armamos el pedido. '+anoto;
   if(p.n===1)return p.insiste?'Hola, ¿cómo va? ¿Necesitás algo para esta semana? Te paso los precios de hoy.':'Hola, ¿cómo va? ¿Qué tal te resultó el pedido? '+anoto;
   return p.insiste?'Hola, ¿cómo va? ¿Pudiste ver lo del pedido? '+anoto:'Hola, ¿cómo va? '+anoto;
  }
  const a=p.chat;if(!a)return 'Hola, ¿cómo va?';const u=a.charlas?.at(-1),q=minus(a.charlas?.findLast?.(z=>z.p)?.p||a.necesita||''),f=u?diaDe(u.d):p.entrante||hoy,m=dif(hoy,f)<20?'hace unos días':f.slice(0,7)===hoy.slice(0,7)?'a principios de mes':'en '+MESES[+f.slice(5,7)-1],paso='te paso precio'+(a.datos?.zona==='Fuera de zona'?'.':' y día de entrega.'),hola='Hola! Te escribimos de Distribuidora Marcial. ';
  if(a.recupero?.n)return 'Hola! Somos Distribuidora Marcial. Te habíamos escrito'+(q?' por '+q:'')+'. Si todavía te sirve, '+paso+' Si no, avisame y no te molestamos más.';
  if(p.espera)return hola+'Nos escribiste '+m+(q?' por '+q:'')+' y no te contestamos, disculpá. '+(q?'¿Todavía lo necesitás? '+May(paso):'¿Qué andabas necesitando?');
  if(a.precios)return hola+May(m)+' te pasamos precios'+(q&&!/precio/.test(q)?' de '+q:'')+'. ¿Seguís necesitando? Te paso los de hoy.';
  return hola+May(m)+' hablamos'+(q?' por '+q:'')+'. ¿Seguís necesitando? Contame y te paso precio.';
 }

 const api={REGLAS,GRUPOS,FAMILIAS,AGENDA,SING,armar,turnos,dato,motivo,propone,camino,cambioHoy,historia,mensaje,quiere,producto,minus,May,lista,telefono,norm,
  f:{diaDe,sumar,dif,semana,sinDomingo,habiles,cuando,conDia,larga,MESES,SEMANA}};
 raiz.ClientesGrupos=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
