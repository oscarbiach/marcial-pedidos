/* Clientes: los filtros. «Le interesa» son los rubros; el producto se busca escribiendo, y los nombres que quieren decir lo mismo van juntos (Muzzarella y «Mozzarella barra 4 kg»). Sirven igual para quien compra y para quien solo escribió por WhatsApp, en Hoy y en Personas. Son cuentas puras: no consulta nada.
   De quien no tiene chat se sabe por sus pedidos: qué lleva, cada cuánto y cuánto. El rubro sale de su nombre y la zona, de su dirección. */
(raiz=>{
 'use strict';
 const G=raiz.ClientesGrupos||require('./clientes-grupos.js'),{norm,f:F,May}=G,FZ='Fuera de zona',SIN='-';
 const RUBRO=[['Pizzería',/pizz/],['Rotisería',/rotis|pollos|empanad/],['Sandwichería',/sand?wich|sangu|miga/],['Hamburguesería',/hamburg|burger/],['Fiambrería',/fiambr/],['Panadería',/panad|panific|confiter/],['Kiosco',/kiosc|kiosk|maxik|drugst/],['Comedor o catering',/comedor|catering|vianda|escuela|colegio|jardin/],['Bar o restaurante',/\bbar\b|resto|restau|parrill|cantina|cafe|cervec|buffet|club/],['Almacén o despensa',/almacen|despens|autoserv|super|minimerc|mercad|market/],['Revendedor',/revend|distrib|mayorist/]];
 const CATEGORIA=[['Congelados',/papas? (fritas|baston|noisett)|bastones|noisett|congelad|medallon|nugget|hamburg|rabas|helado/],['Panificados',/\bpan(es)?\b|tapas?\b|prepizza|pre pizza|figaz|pebete|tortill|galletit|tostad/],['Quesos',/queso|mozz?ar|muzz?ar|tybo|sardo|cheddar|reggian|provol|cremoso|roquef|barra|port salut|pategras|gouda/],['Fiambres',/jamon|panceta|salame|salamin|mortad|bondiola|paleta|salchich|fiambre|lomito|leberw|longan|chorizo|picada/],['Lácteos',/\bcrema\b|manteca|leche|yogur|ricota|dulce de leche/],['Bebidas',/gaseosa|\bagua\b|cerveza|vino|jugo|coca|fernet|soda/],['Golosinas',/alfajor|caramel|chocolat|golosin|turron|chicle/],['Almacén',/aceite|aceitun|harina|arroz|fideo|tomate|mayones|ketchup|mostaza|azucar|\bsal\b|vinagre|atun|pimenton|oregano|conserva|salsa|aderezo|huevo|palmito|morron|anan|durazno/]];
 const CARACT={11:'Buenos Aires',341:'Rosario',342:'Santa Fe',343:'Paraná',351:'Córdoba',3404:'Gálvez',3405:'San Javier',3406:'San Jorge',3408:'San Cristóbal',3482:'Reconquista',3492:'Rafaela',3493:'Sunchales',3496:'Esperanza',3497:'Llambi Campbell',3498:'San Justo'};
 const QUEDO={hab:'Habitual',atr:'Habitual',vol:'Habitual',una:'Compró una vez',dejo:'Dejó de comprar',paso:'Dejó de comprar',nueva:'Nadie le contestó',charla:'En charla',nr:'No respondió más'};
 const categoria=n=>CATEGORIA.find(([,r])=>r.test(norm(n)))?.[0]||'';
 // Cómo se llama un producto sin la marca, el corte ni el peso. El primero que coincide manda; lo que no está acá queda con sus dos primeras palabras.
 const TIPO=[['Pan de hamburguesa',/\bpan(es)?\b.*hamburg/],['Pan de pancho',/\bpan(es)?\b.*panch/],['Pan de miga',/\bmiga\b/],['Prepizza',/pre ?pizza/],['Tapas de empanada',/empanada/],['Tapas de pascualina',/pascualina/],['Mozzarella',/mozzarella/],['Queso rallado',/rallad/],['Queso cheddar',/cheddar/],['Queso cremoso',/cremoso/],['Queso sardo',/sardo/],['Queso azul',/queso azul|roquef/],['Provoleta',/provol/],['Queso en barra',/queso.*(barra|tybo)|tybo/],['Ricota',/ricota/],
  ['Jamón cocido',/jamon.*cocid|^jamon$/],['Jamón crudo',/jamon.*crud/],['Paleta',/paleta/],['Salame',/salam/],['Mortadela',/mortadela/],['Panceta',/panceta/],['Bondiola',/bondiola/],['Lomito',/lomito.*(ahum|cocid|cerdo)|^lomito$/],['Salchicha',/salchicha/],['Chorizo',/chorizo/],['Papas fritas',/papas? (frita|baston|congel)|bastones/],['Medallón y hamburguesa',/medallon|hamburguesa/],
  ['Aceitunas',/aceituna/],['Aceite',/aceite/],['Harina',/harina/],['Fideos',/fideo/],['Arroz',/arroz/],['Tomate',/tomate/],['Mayonesa',/mayonesa/],['Ketchup',/ketchup|catchup/],['Mostaza',/mostaza/],['Azúcar',/azucar/],['Atún',/\batun\b/],['Manteca',/manteca/],['Dulce de leche',/dulce de leche/],['Crema de leche',/\bcrema\b/],['Leche',/\bleche\b/],['Huevos',/huevo/]];
 // Muzza, muzzarella, mozarela… se escriben de muchas formas y son lo mismo. Mientras se escribe («muz») también encuentra.
 const unir=t=>t.replace(/\bm[uo]z+(a\w*)?/g,(_,r)=>r?'mozzarella':'moz');
 const producto=n=>{const t=unir(norm(G.producto(n)));return TIPO.find(([,r])=>r.test(t))?.[0]||May(t.split(' ').filter(p=>p.length>2||/\d/.test(p)).slice(0,2).join(' '));};
 // Lo que se sabe de una persona. `ayuda`: {direccion(nombre), renglones(c) → promedio por pedido, zonas}.
 function datos(p,ayuda={}){
  const a=p.chat,d=a?.datos||{},c=p.c,nombre=norm(p.nombre),lleva=(c?.productos||[]).filter(x=>!x.dejo).map(x=>x.nombre);
  const x={rubro:a?.rubro||c&&RUBRO.find(([,r])=>r.test(nombre))?.[0]||'',zona:d.zona||'',ciudad:a?.localidad||'',llego:d.llego||'',volumen:d.volumen||'',frecuencia:d.frecuencia||'',
   categorias:[...new Set([...(d.categorias||[]),...lleva.map(categoria)].filter(Boolean))],productos:[...new Set([...(d.productos||[]).map(May),...lleva.slice(0,8).map(n=>May(G.producto(n)))])],tipos:[...new Set([...(d.productos||[]),...lleva].map(producto).filter(Boolean))],numero:''};
  if(c){
   if(!x.zona&&!x.ciudad){const dir=norm(ayuda.direccion?.(c.nombre));if(dir)x.zona=(ayuda.zonas||[]).find(z=>dir.includes(norm(z)))||'';}
   if(!x.frecuencia)x.frecuencia=c.n===1?'Una vez':p.ritmo<=9?'Semanal':p.ritmo<=18?'Quincenal':'Mensual';
   if(!x.volumen){const n=ayuda.renglones?.(c);if(n)x.volumen=n>=8?'Grande':n>=4?'Mediano':'Chico';}
  }
  // Si no dijo su ciudad, la característica del número da una pista. Se muestra como lo que es y no cuenta como dato.
  if(!x.zona&&!x.ciudad){const n=/^549?(\d{8,})$/.exec(p.tel||'')?.[1]||'';x.numero=CARACT[n.slice(0,4)]||CARACT[n.slice(0,3)]||CARACT[n.slice(0,2)]||'';}
  return x;
 }
 const donde=x=>x.ciudad||(x.zona===FZ?FZ:x.zona)||x.numero||'';

 // Cada filtro dice qué valores tiene una persona. Sin valores es «Sin dato».
 const hace=(p,f)=>f?F.dif(p.hoy,f):null,tramo=n=>n==null?[]:[n<7&&'7',n<31&&'31',n<92?'92':'mas'];
 const FILTROS={
  interes:['Le interesa',(p,x)=>x.categorias],
  producto:['Producto',(p,x)=>x.tipos],   // no es una lista larga: se busca escribiendo
  llego:['Cómo llegó',(p,x)=>[x.llego]],rubro:['Rubro',(p,x)=>[x.rubro]],
  zona:['Zona o ciudad',(p,x)=>[x.zona,x.ciudad&&x.ciudad!==x.zona&&'l:'+x.ciudad,x.numero&&'n:'+x.numero]],
  volumen:['Volumen',(p,x)=>[x.volumen]],frecuencia:['Cada cuánto compra',(p,x)=>[x.frecuencia]],
  precio:['Precio',p=>p.chat?[p.chats.some(c=>c.datos?.pidio_precio)?'si':p.chat.sin_leer?'':'no',p.chats.some(c=>c.precios)&&'dimos']:[]],
  quedo:['Cómo quedó',p=>[QUEDO[p.grupo],...p.chats.filter(c=>c.etapa==='perdida').map(c=>'m:'+(c.motivo_perdida||'Otro'))]],
  veces:['Cuántas veces habló',p=>{const n=p.chats.reduce((s,c)=>s+(c.charlas?.length||0),0);return [n>1?'mas':n?'una':''];}],
  cuando:['Cuándo habló',p=>[...tramo(hace(p,p.entrante)),...new Set(p.chats.flatMap(c=>(c.charlas||[]).map(z=>'x:'+F.diaDe(z.d).slice(0,7))))]],
  ultimo:['Último pedido',p=>p.c?[...tramo(p.dias),...new Set([p.ultimo.slice(0,7)].map(m=>'x:'+m))]:['nunca']],
  etiqueta:['Etiqueta',p=>(p.c?.etiquetas||[]).map(e=>e.nombre)],
  vendedor:['Vendedor',p=>[p.c?.vendedor]]   // solo aparece a quien ve clientes de más de una persona
 };
 const TRAMOS=[['7','Últimos 7 días'],['31','Último mes'],['92','Últimos 3 meses'],['mas','Hace más de 3 meses']];
 const FIJO={veces:[['una','Una sola vez'],['mas','Más de una vez']],precio:[['si','Pidió precio'],['no','No pidió precio'],['dimos','Le pasamos precios']],cuando:TRAMOS,ultimo:[...TRAMOS,['nunca','Nunca compró']],frecuencia:[],quedo:[...new Set(Object.values(QUEDO))].map(x=>[x,x])};
 const mes=m=>May(F.MESES[+m.slice(5,7)-1])+' '+m.slice(0,4);
 const valores=(k,p)=>FILTROS[k][1](p,p.info).filter(Boolean),falta=l=>l.every(v=>v.startsWith('n:')),coincide=(k,v,p)=>{const l=valores(k,p);return v===SIN?falta(l):l.includes(v);};
 const texto=p=>p.busca??=unir(norm([p.nombre,p.tel,G.telefono(p.tel),p.info.rubro,donde(p.info),...p.info.productos,...p.info.categorias,...p.chats.flatMap(c=>[c.telefono,c.nombre,c.ofrece,c.necesita,c.resumen,c.nota,c.pedido?.que,c.reclamo?.que,...(c.charlas||[]).map(z=>z.p)]),...(p.c?.productos||[]).map(x=>x.nombre)].filter(Boolean).join(' ')));
 // El número se encuentra escrito como sea: 3425550148, 342 555-0148, +54 9 342…
 const busca=(p,q)=>{if(!q)return true;const n=q.replace(/\D/g,'');return texto(p).includes(unir(q))||n.length>=5&&/^[\d\s+().-]+$/.test(q)&&p.chats.some(c=>(c.telefono||'').includes(n.replace(/^0/,'')));};
 const activos=f=>Object.entries(f||{}).filter(([k,v])=>v&&FILTROS[k]);
 const pasa=(p,f,q,menos)=>busca(p,q)&&activos(f).every(([k,v])=>k===menos||coincide(k,v,p));
 const dice=(k,v)=>v===SIN?'Sin dato':FIJO[k]?.find(x=>x[0]===v)?.[1]||(v.startsWith('x:')?mes(v.slice(2)):v.startsWith('n:')?'Número de '+v.slice(2):v.startsWith('m:')?'Se perdió: '+v.slice(2):v.replace(/^[a-z]:/,''));
 // Las opciones de un filtro, con cuántos hay de cada una según lo demás que esté elegido: [[grupo o '', [[valor, texto, cantidad]…]]…]
 function opciones(k,base,f,q,L={}){
  const n=new Map(),hay=new Set();let sin=0,haySin=false;
  for(const p of base){const v=valores(k,p),va=pasa(p,f,q,k);if(falta(v)){haySin=true;if(va)sin++;}for(const x of v){hay.add(x);if(va)n.set(x,(n.get(x)||0)+1);}}
  const puesto=f?.[k]||'',op=v=>[v,dice(k,v),n.get(v)||0],de=l=>l.filter(v=>v&&v!==SIN&&(hay.has(v)||v===puesto)).map(op),con=p=>de([...new Set([...hay,puesto])].filter(v=>v.startsWith(p)).sort((a,b)=>(n.get(b)||0)-(n.get(a)||0)||a.localeCompare(b))),resto=con('').filter(([v])=>!/^[a-z]:/.test(v)).map(x=>x[0]);
  const orden={interes:L.categorias,llego:L.llegadas,rubro:L.rubros,volumen:L.volumenes,frecuencia:[...(L.frecuencias||[]),'Una vez','Semanal','Quincenal','Mensual'],zona:[...(L.zonas||[]),FZ]}[k]||[],meses=()=>de([...hay].filter(v=>v.startsWith('x:')).sort().reverse());
  const g=k==='cuando'?[['',de(TRAMOS.map(x=>x[0]))],['Habló en',meses()]]:k==='ultimo'?[['',de(FIJO.ultimo.map(x=>x[0]))],['Pidió en',meses()]]:k==='quedo'?[['',de(FIJO.quedo.map(x=>x[0]))],['Se perdió por',con('m:').map(([v,,c])=>[v,v.slice(2),c])]]:k==='zona'?[['',de([...new Set([...orden,...resto])])],['Ciudades',con('l:')],['No la dijo: según su número',con('n:').map(([v,,c])=>[v,v.slice(2),c])]]:[['',de(FIJO[k]?.length?FIJO[k].map(x=>x[0]):[...new Set([...orden,...resto])])]];
  if(haySin||puesto===SIN)g.push(['',[[SIN,'Sin dato',sin]]]);
  return g.filter(x=>x[1].length);
 }
 const api={FILTROS,FZ,SIN,datos,producto,unir,donde,categoria,valores,coincide,busca,pasa,activos,dice,opciones};
 raiz.ClientesFiltros=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
