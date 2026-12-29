/* Selección y detección local de productos. No usa IA ni inventa precios. */
(()=>{
 'use strict';
 const $=id=>document.getElementById(id),esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
 const canon=w=>/^(mozza|muzza|muzz?arella|mozz?arella|muzzarela|mozzarela)$/.test(w)?'mozzarella':w==='panes'?'pan':w.length>3&&w.endsWith('s')?w.slice(0,-1):w;
 const palabras=v=>norm(v).split(' ').filter(Boolean).map(canon);
 const key=p=>norm(p.cat)+'|'+norm(p.nombre),attr=p=>esc(encodeURIComponent(key(p)));
 const introDefault='Hola! Te paso los precios:';
 const S={api:null,who:null,elegidos:new Set(),intro:introDefault,grupos:[],firma:'',aviso:''};
 const lista=()=>S.api?.lista()||[];
 const indices=()=>{const m=new Map();for(const p of lista()){const k=key(p);m.set(k,m.has(k)?null:p);}return m;};
 function guardar(){try{sessionStorage.setItem('dm_precios_mensaje_'+S.who,JSON.stringify({elegidos:[...S.elegidos],intro:S.intro}));}catch{}}
 function sesion(){
  const who=typeof state==='undefined'?'':state.who||'';if(S.who===who)return;
  S.who=who;S.elegidos=new Set();S.intro=introDefault;S.grupos=[];S.firma='';S.aviso='';
  try{const d=JSON.parse(sessionStorage.getItem('dm_precios_mensaje_'+who));if(d){S.elegidos=new Set((d.elegidos||[]).filter(k=>typeof k==='string'));if(typeof d.intro==='string')S.intro=d.intro.slice(0,600);}}catch{}
  if($('pm-intro'))$('pm-intro').value=S.intro;if($('pm-frase'))$('pm-frase').value='';pintar();sugerencias();
 }
 function boton(p){const elegido=S.elegidos.has(key(p));return `<button type="button" class="wa-btn pr-pasar pm-agregar${elegido?' pm-elegido':''}" data-pm-add="${attr(p)}" aria-pressed="${elegido}">${elegido?'✓ Agregado':'+ Agregar'}</button>`;}
 function actualizarBotones(){document.querySelectorAll('[data-pm-add]').forEach(b=>{const si=S.elegidos.has(decodeURIComponent(b.dataset.pmAdd));b.textContent=si?'✓ Agregado':'+ Agregar';b.classList.toggle('pm-elegido',si);b.setAttribute('aria-pressed',String(si));});}
 function mensaje(){
  const m=indices(),grupos=new Map();for(const k of S.elegidos){const p=m.get(k);if(!p)continue;if(!grupos.has(p.cat))grupos.set(p.cat,[]);grupos.get(p.cat).push(p);}
  return [S.intro.trim(),...[...grupos].map(([cat,ps])=>'*'+cat+'*\n'+ps.map(p=>'• '+S.api.texto(p)).join('\n'))].filter(Boolean).join('\n\n');
 }
 function pintar(){
  if(!$('pm-elegidos'))return;const m=indices();let faltan=0;
  $('pm-elegidos').innerHTML=[...S.elegidos].map(k=>{const p=m.get(k);if(!p)faltan++;return `<li class="${p?'':'pm-no-disponible'}"><span>${p?esc(p.nombre):'Producto sin referencia actual'}<small>${p?esc(p.cat):esc(k.split('|')[1])}</small></span><button type="button" data-pm-remove="${esc(encodeURIComponent(k))}" aria-label="Quitar ${esc(p?.nombre||'producto')}">×</button></li>`;}).join('');
  $('pm-vacio').hidden=!!S.elegidos.size;$('pm-contenido').hidden=!S.elegidos.size;$('pm-count').textContent=S.elegidos.size||'';
  $('pm-ver').textContent='Ver mensaje ('+S.elegidos.size+')';$('pm-copiado').textContent='';
  $('pm-texto').value=mensaje();$('pm-copiar').disabled=!S.elegidos.size||!!faltan;
  $('pm-aviso').textContent=faltan?'Quitá los productos que ya no tienen una referencia en la lista.':S.aviso;
  actualizarBotones();
 }
 function agregar(k){if(!indices().get(k))return;S.elegidos.add(k);S.aviso='';guardar();pintar();}
 function distanciaUno(a,b){
  if(Math.abs(a.length-b.length)>1)return false;let i=0,j=0,errores=0;
  while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++errores>1)return false;if(a.length>=b.length)i++;if(b.length>=a.length)j++;}
  return errores+(i<a.length||j<b.length?1:0)<=1;
 }
 function familia(termino){
  const t=palabras(termino).join(' ');
  if(/^(?:aderezo|salsa)(?: grande| grande gastronomico| gastronomico| para hamburguesa)?$/.test(t))return 'aderezos';
  if(/^(?:papa frita|papa congelada|papa para freir)$/.test(t))return 'papas';
  if(t==='pan para hamburguesa'||t==='pan hamburguesa')return 'panes';
  if(t==='carne para hamburguesa')return 'carne';
  if(t==='cheddar'||t==='panceta')return t;
  return '';
 }
 function envaseGrande(nombre){
  return [...String(nombre).toLowerCase().matchAll(/(\d+(?:[.,]\d+)?)\s*(kg|kilos?|grs?|gramos?|g|ml|cc|lts?|litros?|l)\b/g)].some(([,n,u])=>Number(n.replace(',','.'))>= (/^(kg|kilo|lt|litro|l$)/.test(u)?1:1000));
 }
 function categoria(termino){
  const f=familia(termino);if(!f||f==='cheddar'||f==='panceta')return null;
  return lista().filter(p=>{
   const n=norm(p.nombre),c=norm(p.cat);
   if(f==='aderezos')return /mayonesa|mayodan|ketchup|mostaza|barbacoa|aderezo/.test(n+' '+c)&&!n.includes('cheddar')&&(!/grande|gastronomico/.test(norm(termino))||envaseGrande(p.nombre));
   if(f==='papas')return /\bpapas?\b/.test(n+' '+c)&&/congelad|frita|freir/.test(n+' '+c)&&!(/chips|pure|snack/.test(n));
   if(f==='panes')return /pan|kalis/.test(n+' '+c)&&/hamburg|burger|liso|golden|brioche|sesamo/.test(n)&&!(/pancho|lomo|sandwich/.test(n));
   return /hamburguesa|hamburgesa|smash|carne picada/.test(n)&&!(/pan |panes|grasa/.test(n));
  });
 }
 function buscar(termino,aproximado=false){
  const cat=categoria(termino);if(cat!==null)return cat;
  const tokens=palabras(termino);if(!tokens.length)return [];
  return lista().filter(p=>{const ws=palabras(p.nombre+' '+p.cat);return tokens.every(t=>ws.includes(t)||(aproximado&&t.length>=5&&ws.some(w=>distanciaUno(t,w))));});
 }
 function interpretar(frase){
  // WhatsApp exportado, incluso si el navegador pegó todas las líneas juntas.
  let entrada=String(frase).slice(0,4000).replace(/[\u200e\u200f\u202a-\u202e]/g,'').replace(/\[\d{1,2}:\d{2}(?::\d{2})?[^\]\n]*\]\s*[^:\n]{1,100}:\s*/g,'\n').replace(/^\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4},?\s+\d{1,2}:\d{2}[^\n]*?\s-\s[^:\n]+:\s*/gm,'');
  const contexto=/\b(?:todo[^\n,;.]*|insumos?\s+|productos?\s+)(?:para\s+)?hamburguesas?\b/i;
  const hamburguesas=contexto.test(entrada);
  if(hamburguesas)entrada=entrada.replace(contexto,'');
  const limpia=entrada.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/\b(?:hola|buenas|buenos dias|por favor|gracias|pasame|mandame|necesito|quiero|precios?|cotizame|armame|un mensaje|para el cliente|de|del|la|el|los|las)\b/gi,' ').trim().replace(/^(?:con|para)\s+/i,'');
  if(/\b(?:no|excepto|menos)\b/i.test(limpia))return [{termino:frase,opciones:[],aviso:'Escribí solamente los productos que querés incluir.'}];
  const partes=limpia.split(/[,;\n]+|\s+(?:y|e|con|ademas|además)\s+/i).map(x=>x.trim()).filter(Boolean),terminos=[];
  for(const parte of partes){
   if(buscar(parte).length||palabras(parte).length===1){terminos.push(parte);continue;}
   // Sin comas: separa solamente cuando cada tramo tiene respaldo literal.
   const ws=parte.split(/\s+/),tramos=[];let inicio=0;
   while(inicio<ws.length){let fin=ws.length;while(fin>inicio&&!buscar(ws.slice(inicio,fin).join(' ')).length)fin--;if(fin===inicio)break;tramos.push(ws.slice(inicio,fin).join(' '));inicio=fin;}
   terminos.push(...(inicio===ws.length?tramos:[parte]));
  }
  if(hamburguesas){const existentes=new Set(terminos.map(familia));for(const t of ['pan para hamburguesas','carne para hamburguesas','aderezos grandes','papas fritas','cheddar','panceta'])if(!existentes.has(familia(t)))terminos.push(t);}
  return [...new Set(terminos.map(norm))].map(termino=>{const exactas=buscar(termino),opciones=exactas.length?exactas:buscar(termino,true);return {termino,opciones:[...new Set(opciones.map(key))],aproximado:!exactas.length&&!!opciones.length};});
 }
 function detectar(){
  if(!lista().length){$('pm-detectado').textContent='Primero necesitás cargar la lista de precios.';return;}
  S.grupos=interpretar($('pm-frase').value);
  for(const g of S.grupos)if(g.opciones.length===1&&!g.aproximado)agregar(g.opciones[0]);
  sugerencias();pintar();
 }
 function sugerencias(){
  if(!$('pm-detectado'))return;const m=indices();
  $('pm-detectado').innerHTML=S.grupos.map(g=>`<section class="pm-grupo"><h4>${esc(g.termino)} <small>${g.aproximado?'¿Te referís a…?':g.opciones.length>1?'Elegí la marca o presentación':g.opciones.length?'Agregado':''}</small></h4>${!g.opciones.length?`<p>${esc(g.aviso||'No encontré una coincidencia. Probá con otro nombre.')}</p>`:`<div class="pm-opciones">${g.opciones.map(k=>{const p=m.get(k);return p?`<div><span><b>${esc(p.nombre)}</b><small>${esc(p.cat)}</small><small>${esc(S.api.texto(p).slice(p.nombre.length+2))}</small></span>${boton(p)}</div>`:'';}).join('')}</div>`}</section>`).join('');
 }
 function actualizar(){sesion();const m=indices(),firma=JSON.stringify([...S.elegidos].map(k=>m.get(k)));if(S.firma&&S.firma!==firma&&S.elegidos.size)S.aviso='El mensaje usa los precios de la última lista cargada.';S.firma=firma;pintar();sugerencias();}
 function montar(api){
  S.api=api;if(!$('pm-panel')||$('pm-texto'))return;
  const ver=document.createElement('button');ver.type='button';ver.id='pm-ver';ver.className='wa-btn';ver.onclick=()=>$('pm-panel').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});$('pm-pedido').before(ver);
  $('pm-pedido').innerHTML='<form id="pm-form"><label for="pm-frase">Pegá el mensaje del cliente o escribí los productos</label><div><textarea id="pm-frase" rows="3" maxlength="4000" placeholder="Ej.: todo para hamburguesas, aderezos grandes, papas fritas, cheddar y panceta"></textarea><button type="submit" class="wa-btn">Buscar productos</button></div></form><div id="pm-detectado" aria-live="polite"></div>';
  $('pm-panel').innerHTML='<div class="pm-cab"><h3>Tu mensaje <span id="pm-count"></span></h3><button type="button" id="pm-vaciar">Vaciar</button></div><p id="pm-vacio">Agregá productos para armar el mensaje.</p><ul id="pm-elegidos"></ul><div id="pm-contenido" hidden><label for="pm-intro">Saludo</label><input id="pm-intro" maxlength="600"><label for="pm-texto">Mensaje para copiar</label><textarea id="pm-texto" readonly rows="9"></textarea><p id="pm-aviso" role="status"></p><button type="button" id="pm-copiar" class="wa-btn wa-btn--prim">Copiar mensaje</button><span id="pm-copiado" role="status"></span></div>';
  $('pm-form').onsubmit=e=>{e.preventDefault();detectar();};
  $('pm-intro').oninput=e=>{S.intro=e.target.value;guardar();pintar();};
  $('pm-vaciar').onclick=()=>{S.elegidos.clear();S.aviso='';guardar();pintar();};
  $('pm-copiar').onclick=async()=>{if($('pm-copiar').disabled)return;try{await navigator.clipboard.writeText(mensaje());$('pm-copiado').textContent='Copiado';}catch{$('pm-texto').focus();$('pm-texto').select();$('pm-copiado').textContent='Seleccionado: copiá el texto.';}};
  $('wa-precios').addEventListener('click',e=>{const add=e.target.closest('[data-pm-add]'),remove=e.target.closest('[data-pm-remove]');if(add)agregar(decodeURIComponent(add.dataset.pmAdd));if(remove){S.elegidos.delete(decodeURIComponent(remove.dataset.pmRemove));S.aviso='';guardar();pintar();}});
  sesion();$('pm-intro').value=S.intro;pintar();
 }
 window.PreciosMensaje={montar,boton,actualizar,sesion,palabras,parecida:distanciaUno,saludo:introDefault};
})();
