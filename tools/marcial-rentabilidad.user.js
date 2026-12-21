// ==UserScript==
// @name         Marcial – Rentabilidad Dubix
// @namespace    https://github.com/oscarbiach
// @version      2.9.3
// @description  Marcial Ventas · Rentabilidad, acuerdos por cliente, sugerencias y controles de venta en Dubix.
// @match        https://app.dubix.com.ar/*
// @match        https://oscarbiach.github.io/marcial-pedidos/*
// @run-at       document-idle
// @noframes
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        GM_registerMenuCommand
// @connect      docs.google.com
// @connect      googleusercontent.com
// @connect      accounts.google.com
// @updateURL    https://raw.githubusercontent.com/oscarbiach/marcial-pedidos/main/tools/marcial-rentabilidad.user.js
// @downloadURL  https://raw.githubusercontent.com/oscarbiach/marcial-pedidos/main/tools/marcial-rentabilidad.user.js
// ==/UserScript==

(function(){
(function(g){
'use strict';
const norm=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ').trim();
function num(s){if(typeof s==='number')return Number.isFinite(s)?s:null; s=String(s??'').trim().replace(/[$%\s]/g,'');if(!s||s==='-')return null;if(s.includes(',')){s=s.replace(/\./g,'').replace(',','.')}else if(/^[-+]?\d{1,3}(\.\d{3})+$/.test(s)){s=s.replace(/\./g,'')}if(!/^[-+]?\d+(\.\d+)?$/.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null}
function sheetNum(s){if(typeof s==='number')return Number.isFinite(s)?s:null;const t=String(s??'').trim().replace(/[$\s]/g,'');if(!/^[-+]?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(t))return null;const n=Number(t.replace(/,/g,''));return Number.isFinite(n)?n:null}
function csv(s){const out=[];let row=[],cell='',q=false; s=String(s).replace(/^\uFEFF/,'');for(let i=0;i<s.length;i++){const c=s[i];if(q){if(c==='"'&&s[i+1]==='"'){cell+='"';i++}else if(c==='"')q=false;else cell+=c}else if(c==='"'){q=true}else if(c===','){row.push(cell);cell=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&s[i+1]==='\n')i++;row.push(cell);out.push(row);row=[];cell=''}else cell+=c}if(row.length||cell){row.push(cell);out.push(row)}return out}
function catalog(rows){const map={};let group='';for(const r of rows){const code=norm(r[0]),name=String(r[1]??'').trim(),net=sheetNum(r[7]),gross=sheetNum(r[8]);if(!code&&name)group=name.split(/\s+-\s+/)[0];if(!code||!name||(!Number.isFinite(net)&&!Number.isFinite(gross)))continue;if(!/^([A-Z0-9][A-Z0-9 ._/-]{0,39})$/.test(code))continue;const item={code,name,group,net,gross,list:sheetNum(r[9])};if(map[code]&&(map[code].net!==net||map[code].gross!==gross))map[code]={ambiguous:true,code};else if(!map[code])map[code]=item}return map}
function calc(lines,cat,basis='gross',discount=0){let revenue=0,cost=0,missing=[],known=0;let items=lines.map(l=>{const item=cat[norm(l.code)],unit=item&&!item.ambiguous?item[basis]:null;const amount=basis==='net'?l.gross/(1+l.vat/100):l.gross;if(!Number.isFinite(amount)||!Number.isFinite(l.qty)||l.qty<=0||!Number.isFinite(unit)||unit<=0){missing.push(l.code||l.name||'Sin código');return {...l,margin:null}}const sales=amount*(1-discount),c=unit*l.qty;revenue+=sales;cost+=c;known++;return {...l,revenue:sales,cost:c,profit:sales-c,margin:sales>0?(sales-c)/sales*100:null}});return {revenue,cost,profit:revenue-cost,margin:revenue>0?(revenue-cost)/revenue*100:null,known,missing,items,complete:lines.length>0&&missing.length===0}}
function status(profit,margin,threshold){return !Number.isFinite(profit)||!Number.isFinite(margin)?'unknown':profit<0?'red':margin<threshold?'orange':'green'}

const key=s=>norm(s).replace(/(\d),(\d)/g,'$1.$2').replace(/[^A-Z0-9.]+/g,' ').trim();
function deals(rows){
 if(norm(rows[0]?.[0])!=='CLIENTE'||norm(rows[0]?.[4])!=='BONIFICACION'||norm(rows[0]?.[5])!=='PRECIO FINAL') throw Error('Formato de acuerdos desconocido');
 let client='',alias='',out=[];const cols=rows[0].map(norm),k=cols.indexOf('CODIGO DUBIX'),l=cols.indexOf('CLIENTE DUBIX'),m=cols.indexOf('PRODUCTO SIN CODIGO');
 for(const r of rows.slice(1)){
  if(norm(r[0])){client=norm(r[0]);alias=norm(r[l])}
  const name=String(r[1]||'').trim(),rate=sheetNum(String(r[4]||'').replace('%','')),price=sheetNum(r[5]),base=sheetNum(r[3]);
  if(norm(r[k])==="OMITIR")continue;
  if(client&&name&&((rate>0&&rate<=100)||(price>0&&price<base)))out.push({client,name,rate,price,base,alias,cost:cols[2]==='COSTO'?sheetNum(r[2]):null,sku:norm(r[k]||(norm(rows[0][9])==='CODIGO'?r[9]:'')),raw:norm(r[m]),note:String(r[8]||'').trim()});
 }
 for(const d of out)if(d.sku.startsWith('?')){d.sku=d.sku.slice(1);d.note='Confirmar si corresponde';d.pending=true}
 return out;
}
function addUncodedCosts(cat,terms){
 for(const d of terms||[]){
  if(d.client!=='GENERAL'||!d.raw||d.sku)continue;
  const code='@'+d.raw;
  if(cat[code]||!(d.cost>0))cat[code]={code,ambiguous:true};
  else cat[code]={code,name:d.name,gross:d.cost,source:'Clientes bonificaciones'};
 }
}
function boxSize(d,item,cat){
 if(d.client!=='GENERAL')return 0;
 const counts=new Set();
 for(const desc of [d.raw,item.rawName,cat[item.code]?.name]){
  const m=norm(desc).match(/(?:^|[\s(])(\d+)\s*(?:X\s*CAJA\b|U(?:NIDADES)?\s*$)/);
  if(m&&+m[1]>0)counts.add(+m[1]);
 }
 return counts.size===1?[...counts][0]:null;
}
function boxes(d,item,cat){
 const size=boxSize(d,item,cat);
 if(!(size>0))return null;
 const count=Math.floor(item.qty/size),units=count*size;
 return {size,count,units,loose:+(item.qty-units).toFixed(6)};
}
function matchesDeal(d,code){return !!code&&!!d.code&&d.code.split('|').map(norm).includes(code)}
function selectTerms(terms,client){
 if(!client||client==='GENERAL')return [];
 const candidates=terms.filter(d=>d.client!=='GENERAL'&&(d.alias===client||d.client===client));
 return new Set(candidates.map(d=>d.client)).size===1?candidates:[];
}
function advise(items,cat,terms,history,ratio){
 const alerts=[],tips=[],seen=new Map(),names=new Map();
 for(const p of Object.values(cat)){
  if(!p.name)continue;
  const k=key(p.name);names.set(k,names.has(k)?null:p.code);
 }
 const linked=terms.map(d=>({...d,code:d.sku?d.sku:d.raw?'@'+d.raw:cat[norm(d.name)]?.code||names.get(key(d.name))}));
 for(const i of items)seen.set(i.code,(seen.get(i.code)||0)+1);
 for(const [code,count] of seen)if(count>1)alerts.push(code+' repetido en '+count+' renglones');
 for(const i of items){
  const unit=i.gross*(1-ratio)/i.qty,list=cat[i.code]?.list;
  const match=linked.filter(d=>matchesDeal(d,i.code)&&!d.note);
  if(cat[i.code]&&i.profit<0)alerts.push(i.code+' por debajo del costo');
  if(match.length>1)alerts.push(i.code+' tiene varios acuerdos. Revisar');
  else if(match.length===1&&match[0].price>0){
   if(Math.abs(unit-match[0].price)>0.05)alerts.push(i.code+' difiere del precio acordado con IVA. Revisá también la bonificación general');
  }else if(list>0&&Math.abs(unit/list-1)>=0.09999999)alerts.push(i.code+' difiere un 10% o más de la lista con IVA');
 }
 const previous=new Map();
 for(const order of history)for(const row of order){
  if(!previous.has(row.code))previous.set(row.code,[]);
  previous.get(row.code).push(row.qty);
 }
 for(const [code,qty] of [...previous].sort((a,b)=>b[1].length-a[1].length)){
  if(qty.length<2||!cat[code]?.name)continue;
  qty.sort((a,b)=>a-b);
  const mid=(qty[Math.floor(qty.length/2)]+qty[Math.floor((qty.length-1)/2)])/2;
  if(!seen.has(code))tips.push({code,text:cat[code].name+' · en '+qty.length+' de '+history.length+' compras'});
  else if(qty.length>=3&&items.filter(i=>i.code===code).reduce((a,i)=>a+i.qty,0)>=3*mid)alerts.push(code+' llega al triple de lo habitual o más');
 }
 for(const d of linked)if(d.code&&!d.code.includes('|')&&!seen.has(d.code)&&!d.note&&!previous.has(d.code))tips.push({code:d.code,text:d.name+' · con acuerdo'});
 const basket=key(items.map(i=>i.name).join(' '));
 for(const [trigger,offer,label] of [[/HAMBURG|BLEND|PAN LISO/,/CHEDDAR/,'Cheddar'],[/HAMBURG|BLEND|CHEDDAR/,/PAPAS|SIMPLOT|SWIFT|MCCAIN/,'Papas fritas'],[/MOZZARELLA|MUZZARELLA|HARINA/,/TOMATE/,'Tomate triturado'],[/TOMATE TRITURADO|PIZZA/,/OREGANO/,'Orégano'],[/PAPAS|SIMPLOT|MCCAIN/,/MAYONESA|KETCHUP|ADEREZO/,'Aderezos']]){
  if(trigger.test(basket)&&!offer.test(basket)&&!tips.some(t=>offer.test(key(t.text))))tips.push({offer,text:label+' · complemento'});
 }
 return {alerts:[...new Set(alerts)],tips:tips.slice(0,4),linked};
}

g.MarcialCore={boxes,addUncodedCosts,selectTerms,matchesDeal,advise,deals,norm,num,sheetNum,csv,catalog,calc,status};
})(globalThis);



// Solo nombres completos. No inferir códigos a partir de coincidencias parciales.
const equivalences=new Map([
 ['Mozzarella Barra - Carassai','PROD-023','Mozzarella',/MOZZARELLA BARRA/],
 ['Tybo - Carassai','PROD-020','Tybo',/\bTYBO\b/],
 ['Salame de Campo - Bosio','PROD-130','Salame',/SALAME DE CAMPO TIRA/],
 ['Panceta Ahumada c/Cuero Entera - Nahuel','580','Panceta',/PANCETA AHUMADA (?:C\/|CON )CUERO/],
 ['Panceta Ahumada c/Cuero Mitad Nahuel','580','Panceta',/PANCETA AHUMADA (?:C\/|CON )CUERO/],
 ['Panceta Ahumada c/Cuero Mitad - Nahuel','580','Panceta',/PANCETA AHUMADA (?:C\/|CON )CUERO/],
 ['Queso Azul Don Cristobaal 1/2 horma','PROD-493','Roquefort',/ROQUEFORT/],
 ['Carne picada Comun 5kg - La Morena','MO-002','Picada',/LA MORENA CARNE PICADA(?! BLEND)/],
 ['Pan Liso Golden - Kalis','PROD-468','Golden',/LISO\s*-\s*GOLDEN\s+48\s*U/],
 ['Cheddar 140 Fetas - Tonadita','PROD-477','Cheddar',/CHEDDAR.*140\s*FETAS/],
 ['Pan Liso XL Clasico - Kalis','PROD-473','Liso',/LISO XL - CLASICO/]
].map(([name,code,query,pattern])=>[MarcialCore.norm(name),{code,query,pattern}]));
function knownItem(line){return equivalences.get(MarcialCore.norm(line.name))}
function packUnits(rule){return ({'PROD-468':48,'PROD-473':28,'PROD-477':6})[rule?.code]||0}
function mappedProduct(line,cat,rule){
 const p=cat[rule.code],pack=packUnits(rule),kg=!pack;
 if(!p||!(line.qty>0)||!Number.isFinite(line.qty)||p.ambiguous||!rule.pattern.test(MarcialCore.norm(p.name)))return null;
 if(line.dubixMeasure)return {...line,code:p.code,query:rule.query,amount:line.qty};
 const box=/^cajas?$/i.test(line.unit),weighed=/^(kg|kilos?)$/i.test(line.unit);
 if(!weighed&&!box&&!/^(unidad|unidades|piezas?|un\.?)$/i.test(line.unit))return null;
 if(box&&(kg||line.expectedUnits!==undefined&&line.expectedUnits!==line.qty*pack))return null;
 if(!kg&&(weighed||!Number.isInteger(line.qty)))return null;
 return {...line,code:p.code,query:rule.query,amount:box?line.qty*pack:line.qty,verifyKg:kg,verifyPack:box?pack:0};
}
function resolveProduct(line,cat){
 const words=s=>MarcialCore.norm(s).replace(/(\d),(\d)/g,'$1.$2').replace(/(\d)(KG|GR|U)\b/g,'$1 $2').replace(/[^A-Z0-9.]+/g,' ').trim().split(' ').filter(Boolean);
 if(!line.name||!Number.isFinite(line.qty)||line.qty<=0)return null;
 const rule=knownItem(line);if(rule)return mappedProduct(line,cat,rule);
 const segments=line.name.split(/\s+-\s+/);
 const [title,brand]=segments;
 const eq=(a,b)=>words(a).sort().join(' ')===words(b).sort().join(' ');
 const list=Object.values(cat).filter(p=>!p.ambiguous&&p.code&&p.name);
 const exact=list.filter(p=>eq(p.name,line.name)||p.code.startsWith('@')&&eq(p.code.slice(1).replace(/\(\d+\s*X\s*CAJA\)$/i,''),line.name)||segments.length===2&&brand&&eq(p.name,title)&&eq(p.group,brand));
 let candidates=exact;
 if(!exact.length&&brand&&segments.length===2){
  const needed=words(title).filter(w=>w!=='PAN');
  candidates=list.filter(p=>{
   const tokens=words(p.name);
   return eq(p.group,brand)&&needed.length>=2&&needed.every(w=>tokens.includes(w))&&
    !['XL','CLASICO','GOLDEN','FETAS','CHIPS','SACHET','DOBLE'].some(w=>tokens.includes(w)&&!needed.includes(w));
  });
 }
 if(candidates.length!==1)return null;
 const p=candidates[0];
 return quantityFor(line,p,title);
}
function quantityFor(line,p,title){
 if(line.dubixMeasure)return {...line,code:p.code,amount:line.qty,query:title.replace(/^pan /i,'').split(' ')[0]};
 const raw=p.code.startsWith('@')?p.code.slice(1):'';
 const pack=raw.match(/\((\d+)\s*X\s*CAJA\)$/i);
 let qty=line.qty;
 if(/^cajas?$/i.test(line.unit)){
  const m=pack||MarcialCore.norm(p.name).match(/(\d+)\s*U(?:NIDADES)?(?:\s*X\s*CAJA)?$/);
  if(!m||!Number.isInteger(line.qty)||!Number(m[1]))return null;
  qty*=Number(m[1]);
  if(line.expectedUnits!==undefined&&line.expectedUnits!==qty)return null;
 }else if(!/^(kg|kilos?|unidades?|unidad|piezas?|bolsas?|latas?|potes?|botellas?)$/i.test(line.unit))return null;
 if(!Number.isFinite(qty)||(!/^(kg|kilos?)$/i.test(line.unit)&&!Number.isInteger(qty)))return null;
 return {...line,code:p.code,amount:qty,countedPack:!!pack,query:title.replace(/^pan /i,'').split(' ')[0]};
}

function linkKey(line){
 return 'marcial.link.v1.'+JSON.stringify([GM_getValue('marcial.sheet',''),...[line.name,line.unit,line.note].map(MarcialCore.norm)]);
}
function linkedLine(line,p){
 if(knownItem(line)?.code===p?.code&&p)return mappedProduct(line,{[p.code]:p},knownItem(line));
 if(!p?.code||p.ambiguous||!p.name||!(line.qty>0)||!Number.isFinite(line.qty))return null;
 const title=p.code.replace(/^@/,'');
 const forced=quantityFor(line,p,title);
 return forced?{...forced,query:title,linked:true}:null;
}
function validatePlan(task,cat){
 if(!task.lines?.length)return {error:'El pedido está vacío.'};
 const pending=[],planned=[];
 const lines=task.lines.map(source=>{
  if(source.manualOnly)return {source,item:null};
  const saved=source.override||GM_getValue(linkKey(source),null);
  const p=saved&&(cat[saved.code]||(/^PROD-\d+$/.test(saved.code)&&saved.fromDetail?{...saved}:null));
  const item=saved?(p&&p.name===saved.name&&p.group===saved.group?linkedLine(source,p):null):resolveProduct(source,cat);
  if(item&&p?.fromDetail)item.expectedName=p.name;
  return {source,item};
 });
 const seen=new Set(),repeated=new Set();
 for(const {item} of lines)if(item){
  if(seen.has(item.code))repeated.add(item.code);
  seen.add(item.code);
 }
 for(const {source,item} of lines){
  if(!item)pending.push({source,reason:source.missingKg?'Vinculá el producto para cargarlo sin peso.':source.manualOnly?'Pendiente de carga manual.':'Falta verificar el producto o la presentación.'});
  else if(repeated.has(item.code))pending.push({source,reason:'Código repetido · '+item.code+'. Revisá ambos renglones.'});
  else planned.push({...item,source});
 }
 return {planned,pending};
}


const bridge='marcial.transfer.';
function takeTicket(){
 const m=location.hash.match(/^#marcial-pedido=([a-f0-9-]{36})$/);
 if(!m)return;
 history.replaceState(history.state,'',location.pathname+location.search);
 const id=bridge+m[1],task=GM_getValue(id,null);
 GM_setValue(id,null);
 if(task&&task.created<=Date.now()&&Date.now()-task.created<120000&&task.ref&&task.client&&Array.isArray(task.lines)&&task.lines.length)return task;
}
// Consultar la misma ficha de preparación que usa Pesos y fotos, sin modificarla.
function savedWeights(key,visiblePhotos=[]){
 return new Promise(resolve=>{
  const script=document.createElement('script'),event='mv-weights-'+crypto.randomUUID();
  const finish=items=>{clearTimeout(timer);document.removeEventListener(event,receive);resolve(items)};
  const receive=e=>{try{finish(JSON.parse(e.detail))}catch{finish(null)}};
  const timer=setTimeout(()=>finish(null),9500);
  document.addEventListener(event,receive,{once:true});
  script.dataset.order=key;script.dataset.event=event;
  script.dataset.visible=JSON.stringify(visiblePhotos);
  script.textContent=`(async()=>{
   const {order,event,visible}=document.currentScript.dataset;
   const shown=JSON.parse(visible);
   let items=null;
   try{
    const {data:r,error}=await sb.rpc('prep_leer',{p_id:order});
    if(!error&&String(r?.pedido?.id)===order){
     const flags=new Map((r.productos||[]).map(p=>[p.nombre,p.se_pesa]));
     const products=mapPedido_(r.pedido).items;
     items=products.map(it=>{
      const x=(r.items||[]).find(x=>String(x.item_id)===String(it.id));
      const id=String(it.id);
      const same=l=>l.name===it.prod&&l.qty===it.qty;
      const matches=shown.filter(same);
      const permitted=matches.some(l=>l.photo===id)||matches.length===1&&products.filter(p=>p.prod===it.prod&&p.qty===it.qty).length===1;
      const paths=permitted&&!x?.falta&&!x?.sustituto?[...new Set([x?.foto,...(Array.isArray(x?.fotos_extra)?x.fotos_extra:[])].filter(p=>typeof p==='string'&&p))]:[];
      return {id,paths,name:it.prod,qty:it.qty,kg:Number(x?.peso)||null,needs:!!(flags.get(it.prod)||it.fetear||it.unidades==='kg'||x?.medida_real==='kg'),changed:!!(x?.falta||x?.sustituto)};
     });
     const paths=[...new Set(items.flatMap(it=>it.paths))];
     const urls=new Map();
     if(paths.length)try{
      const signed=await sb.storage.from('preparacion').createSignedUrls(paths,600);
      for(const p of signed.data||[])if(p.signedUrl)urls.set(p.path,p.signedUrl);
     }catch{}
     for(const it of items){it.photoCount=it.paths.length;it.urls=it.paths.map(p=>urls.get(p)).filter(Boolean);delete it.paths}
    }
   }catch{}
   document.dispatchEvent(new CustomEvent(event,{detail:JSON.stringify(items)}));
  })();`;
  try{document.documentElement.append(script);script.remove()}catch{finish(null)}
 });
}
function eligibleView(section){
 return section.querySelector('button[data-a2="detalleRemito"]');
}
function matchPrepared(order,items,l){
 const same=x=>x.name===l.name&&x.qty===l.qty;
 const hits=Array.isArray(items)?items.filter(same):[];
 const exact=l.photo&&hits.find(x=>x.id===l.photo);
 return {hits,item:exact||(hits.length===1&&order.lines.filter(same).length===1?hits[0]:null)};
}
function draftPhotos(order,items,before){
 return order.lines.map((l,i)=>{
  const {item}=matchPrepared(order,items,l);
  if(!l.hasPhoto||!item||item.changed)return before[i];
  const urls=(item.urls||[]).filter(src=>{
   try{const u=new URL(src);return u.protocol==='https:'&&u.hostname.endsWith('.supabase.co')&&u.pathname.startsWith('/storage/v1/object/sign/preparacion/')}catch{return false}
  });
  return urls.length?urls:before[i];
 });
}
function draftLines(order,items){
 return order.lines.map(l=>{
  const {item,hits}=matchPrepared(order,items,l);
  const saved=item&&!item.changed&&item.kg>0&&Number.isFinite(item.kg)?item.kg:l.kg;
  const weigh=!!(saved||hits.some(x=>x.needs||x.kg>0)||/^(kg|kgs|kilos?|kilogramos?)$/i.test(l.unit));
  return dispatchLine({name:l.name,note:l.note,qty:l.qty,unit:l.unit,weightInput:weigh,photoCount:Math.max(l.photoCount||0,item?.photoCount||0),manualOnly:!!(l.issue||hits.some(x=>x.changed)),unverified:!item},saved);
 });
}
function readyOrder(card){
 const root=card.closest('#rc-raiz:not([hidden])'),mark=card.querySelector('button[data-rc="remito"]');
 return !!(root&&root.querySelector('#rc-title')?.textContent.trim()==='Resumen para remito'&&!root.querySelector('.rc-error,.rc-weight-dialog,.rc-viewer')&&card.dataset.pedido&&
 mark&&!mark.disabled&&mark.dataset.id===card.dataset.pedido&&mark.getAttribute('aria-pressed')==='false'&&card.querySelector('.rc-status')?.textContent.trim()==='Completo'&&!card.querySelector('.rc-edit-warning,.rc-sub-row,.rc-missing,.rc-not-sent'));
}
// Conservar la cantidad de despacho y el dato de balanza por separado.
function dispatchLine(line,saved){
 const unit=/^(un\.?|u|unidad|unidades)$/i.test(line.unit)?'unidad':line.unit;
 const base={...line,unit};
 return {...base,savedValue:saved>0?saved:undefined};
}
function actualLine(row){
 const [product,amount,photo]=row.cells;
 if(!product||!amount||!photo)return;
 const name=product.querySelector('b')?.textContent.trim();
 const note=[...product.querySelectorAll('span')].map(el=>el.textContent.trim()).join(' · ');
 const value=amount.querySelector('.rc-weight-ok,strong,button')?.textContent.trim()||'';
 const m=value.match(/^(\d+(?:\.\d{3})*(?:,\d{1,3})?)\s+(.+)$/);
 const hasPhoto=!!photo.querySelector('[data-rc="foto"] img');
 const doubt=!!amount.querySelector('.rc-weight-doubt,.rc-warning')||!m||/por pesar|sin peso/i.test(value);
 const kg=m&&/^kg$/i.test(m[2]);
 if(!name||(!hasPhoto&&doubt&&!/por pesar|sin peso/i.test(value)))return;
 const needsKg=doubt||kg&&hasPhoto&&!amount.querySelector('.rc-weight-ok')&&!amount.querySelector('span');
 if(needsKg)return {name,note,qty:0,unit:'kg',review:true};
 if(!m)return;
 const qty=Number(m[1].replace(/\./g,'').replace(',','.'));
 if(!Number.isFinite(qty)||qty<=0)return;
 const alt=[...amount.querySelectorAll('span')].map(x=>x.textContent.trim().match(/^(\d+(?:\.\d{3})*(?:,\d{1,3})?)\s+(un\.?|unidad|unidades|cajas?|piezas?|bolsas?|latas?|potes?|botellas?)$/i)).filter(Boolean);
 if(kg&&alt.length===1)return dispatchLine({name,note,qty:Number(alt[0][1].replace(/\./g,'').replace(',','.')),unit:alt[0][2]},qty);
 return {name,note,qty,unit:m[2]==='un.'?'unidad':m[2],measured:!!kg};
}
function cardData(card){
 if(!readyOrder(card))return;
 const title=card.querySelector('.rc-order-top h3');
 const client=title&&[...title.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').trim();
 const lines=[...card.querySelectorAll('.rc-table-wrap tbody tr')].map(actualLine);
 if(!client||!lines.length||lines.some(x=>!x))return;
 return {client,label:client,ref:card.dataset.pedido,lines,created:Date.now()};
}
function sendSummary(card,button){
 const task=cardData(card);
 if(!task)return alert('Revisá los pesos, faltantes y productos en el resumen para remito.');
 const photos=()=>[...card.querySelectorAll('.rc-table-wrap tbody tr')].map(row=>[...row.querySelectorAll('[data-rc="foto"] img')].map(img=>img.src));
 const before=photos();
 reviewWeights(task,before,()=>{
  const current=cardData(card);
  return current?.ref===task.ref&&current.client===task.client&&JSON.stringify(current.lines)===JSON.stringify(task.lines)&&JSON.stringify(photos())===JSON.stringify(before);
 },button);
}
function launchTask(task,b){
   const cache=GM_getValue('marcial.catalog.v2',{});
   if(cache.catalogVersion===7&&cache.catalog&&Date.now()-cache.syncedAt<900000){
    const reason=validatePlan(task,cache.catalog).error;
    if(reason)return alert(reason);
   }
   const token=crypto.randomUUID(),id=bridge+token;
   GM_setValue(id,task);
   b.disabled=true;
   const tab=window.open('about:blank','_blank');
   if(!tab){GM_setValue(id,null);b.disabled=false;return alert('Chrome bloqueó la pestaña. Volvé a tocar Abrir en Dubix desde la ficha.')}
   tab.opener=null;tab.location.replace('https://app.dubix.com.ar/#marcial-pedido='+token);
   setTimeout(()=>{b.disabled=false},650);
   setTimeout(()=>GM_setValue(id,null),120000);return true;

}
function readReady(view){
 const ref=eligibleView(view)?.dataset.k;
 const client=view.querySelector(':scope > h3')?.firstChild?.textContent.trim();
 const rows=[...view.querySelectorAll(':scope > .renglon')];
 if(!ref||!client||!rows.length)return;
 const lines=[];
 for(const row of rows){
  const desc=row.querySelector(':scope > div'),label=desc?.querySelector('b');
  const m=label?.textContent.trim().match(/^(\d+(?:[.,]\d{1,3})?)\s+(.+)$/);
  if(!m)return;
  const issue=row.classList.contains('falla')||!!desc.querySelector('br')||desc.querySelectorAll('b').length!==1;
  const qty=Number(m[1].replace(',','.')),unit=m[2].trim();
  const raw=[...desc.childNodes].filter(n=>n.nodeType===3).map(n=>n.textContent).join('').replace(/^\s*·\s*/,'').trim();
  const note=raw.match(/\s+((?:fetear\b|pieza entera\b|sin fetear\b|sin cuero\b|con cuero\b).*)$/i)?.[1]||'';
  const name=raw.slice(0,raw.length-note.length).trim();
  const extra=[...desc.querySelectorAll('small')];
  const shown=extra[0]?.textContent.trim().match(/^(\d+(?:[.,]\d{1,3})?)\s*kg$/i);
  if(!name||!(qty>=0))return;
  const kg=shown?Number(shown[1].replace(',','.')):null;
  if(shown&&!(kg>0))return;
  const photo=row.querySelector('button[data-a2="galeria"]');
  lines.push({name,qty,unit,note,kg,issue:issue||!qty||extra.length>1||!!(extra.length&&!shown),photo:photo?.dataset.i||'',photoCount:Number(photo?.textContent?.match(/\((\d+)\)/)?.[1]||0),hasPhoto:!!photo});
 }
 return {ref,client,label:client,lines,early:!!view.querySelector('.renglon.enproceso'),done:!!view.querySelector('.vj-remito-estado.hecho')};
}
async function fromReady(view,b){
 const order=readReady(view);
 if(!order)return alert('No se pudo leer la ficha. Revisá los productos antes de abrir Dubix.');
 const photos=()=>[...view.querySelectorAll(':scope > .renglon')].map(row=>[...row.querySelectorAll('button[data-a2="galeria"] img')].map(img=>img.src));
 const before=photos(),same=()=>view.isConnected&&JSON.stringify(readReady(view))===JSON.stringify(order)&&JSON.stringify(photos())===JSON.stringify(before);
 const label=b.textContent;
 b.disabled=true;b.textContent='Consultando pesos…';
 let items;
 try{items=await savedWeights(order.ref,order.lines.filter(l=>l.hasPhoto&&l.photo).map(({name,qty,photo})=>({name,qty,photo})))}finally{b.disabled=false;b.textContent=label}
 if(!same())return alert('Cambió la ficha. Volvé a abrirla para revisar los datos actuales.');
 const lines=draftLines(order,items);
 reviewWeights({...order,lines,created:Date.now()},draftPhotos(order,items,before),same,b);
}
function photoKg(text){
 const values=[];
 for(const row of text.split(/\r?\n/)){
  if(/precio|importe|tara|bruto|total|vencimiento|[$€]|\/\s*kg|kg\s*\/|por kg/i.test(row))continue;
  const normalized=row.replace(/(\d)\s*([.,])\s*(\d)/g,'$1$2$3').replace(/\bk\s+g\b/gi,'kg');
  const matches=[...normalized.matchAll(/(?:^|[^\d.,])(\d{1,3}[.,]\d{1,3})\s*(kg|kgs|kilos?)\b/gi)];
  if(!matches.length&&/^(?:peso(?: neto)?\s*:?\s*|kg\s*:?\s*)?\d{1,2}[.,]\d{3}$/i.test(normalized.trim()))matches.push(normalized.trim().match(/(\d{1,2}[.,]\d{3})$/));
  for(const m of matches)values.push(Number(m[1].replace(',','.')));
 }
 return values.length===1&&values[0]>0&&values[0]<=150?values[0]:null;
}
// El motor se descarga sin credenciales. Solo el worker aislado recibe píxeles.
async function localReader(frame,signal){
 const files=await Promise.all(['tesseract.js@5.1.1/dist/worker.min.js','tesseract.js-core@5.1.1/tesseract-core-lstm.wasm.js','@tesseract.js-data/eng@1.0.0/4.0.0_best_int/eng.traineddata.gz'].map(async path=>{
  const r=await fetch('https://cdn.jsdelivr.net/npm/'+path,{signal,credentials:'omit',referrerPolicy:'no-referrer',cache:'force-cache'});
  if(!r.ok)throw Error('Motor no disponible');
  return r.arrayBuffer();
 }));
 if(signal.aborted)throw Error();
 const chan=new MessageChannel(),port=chan.port1;
 const exchange=(msg,transfer=[])=>new Promise((resolve,reject)=>{
  const timer=setTimeout(()=>reject(Error('Tiempo agotado')),18000);
  port.onmessage=e=>{if(e.data.id!==msg.id)return;clearTimeout(timer);e.data.error?reject(Error()):resolve(e.data.text)};
  port.postMessage(msg,transfer);
 });
 function sandbox(){
  addEventListener('message',e=>{
   if(e.source!==parent||!e.ports.length)return;
   const port=e.ports[0],files=e.data;
   const url=URL.createObjectURL(new Blob([files[1],'\n;\n',files[0]],{type:'text/javascript'}));
   const w=new Worker(url);
   let id=0;
   function call(action,payload){
    return new Promise((resolve,reject)=>{
     const jobId=String(++id);
     w.onerror=()=>reject(Error());
     w.onmessage=({data:m})=>{
      if(m.jobId!==jobId)return;
      if(m.status==='resolve')resolve(m.data);
      if(m.status==='reject')reject(Error());
     };
     w.postMessage({workerId:'local',jobId,action,payload});
    });
   }
   port.onmessage=async({data:m})=>{
    try{
     let text='';
     if(!m.id){
      await call('load',{options:{lstmOnly:true,logging:false}});
      await call('loadLanguage',{langs:[{code:'eng',data:new Uint8Array(files[2])}],options:{cacheMethod:'none',gzip:true,lstmOnly:true}});
      await call('initialize',{langs:'eng',oem:1,config:{}});
      await call('setParameters',{params:{tessedit_pageseg_mode:'11'}});
     }else{
      const r=await call('recognize',{image:new Uint8Array(m.bytes),options:{},output:{text:true,blocks:false,hocr:false,tsv:false}});
      text=r.text||'';
     }
     port.postMessage({id:m.id,text});
    }catch{port.postMessage({id:m.id,error:true})}
   };
  },{once:true});
 }
 frame.hidden=true;frame.setAttribute('sandbox','allow-scripts');
 frame.srcdoc='<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'unsafe-inline\' \'wasm-unsafe-eval\' blob:; worker-src blob:; connect-src \'none\'"><script>('+sandbox.toString()+')()</script>';
 frame.onload=()=>frame.contentWindow?.postMessage(files,'*',[chan.port2,...files]);
 document.body.append(frame);
 signal.addEventListener('abort',()=>port.close(),{once:true});
 await exchange({id:0});
 let id=0;
 return async url=>{
  const u=new URL(url,location.href);
  if(u.protocol!=='blob:'&&!(u.protocol==='https:'&&u.hostname.endsWith('.supabase.co')&&u.pathname.startsWith('/storage/v1/object/sign/preparacion/')))throw Error();
  const r=await fetch(u,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal});
  if(!r.ok)throw Error();
  const blob=await r.blob();
  if(blob.size>16000000||!/^image\/(jpeg|png|webp)$/i.test(blob.type))throw Error();
  const bitmap=await createImageBitmap(blob),canvas=document.createElement('canvas');
  const scale=Math.min(1.6,1900/Math.max(bitmap.width,bitmap.height));
  canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
  const c=canvas.getContext('2d');c.filter='grayscale(1) contrast(1.4)';c.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();
  const bytes=await (await new Promise(ok=>canvas.toBlob(ok,'image/png'))).arrayBuffer();
  const first=await exchange({id:++id,bytes},[bytes]);
  const value=photoKg(first);
  if(!value||/\b(?:kg|kgs|kilos?)\b/i.test(first))return value;
  // Si solo se distinguen dígitos, exigir la misma lectura con otro contraste.
  c.filter='none';
  const pixels=c.getImageData(0,0,canvas.width,canvas.height);
  for(let i=0;i<pixels.data.length;i+=4){
   const gray=pixels.data[i]>135?255:0;
   pixels.data[i]=pixels.data[i+1]=pixels.data[i+2]=gray;
  }
  c.putImageData(pixels,0,0);
  const retry=await (await new Promise(ok=>canvas.toBlob(ok,'image/png'))).arrayBuffer();
  return photoKg(await exchange({id:++id,bytes:retry},[retry]))===value?value:null;
 };
}
function reviewWeights(task,photos,check,btn){
 if(document.querySelector('dialog[data-mv-check]'))return;
 const dialog=document.createElement('dialog'),frame=document.createElement('iframe'),controller=new AbortController();
 dialog.dataset.mvCheck='1';
 dialog.style.cssText='position:fixed;inset:0;margin:auto;width:min(610px,94vw);max-width:94vw;max-height:88dvh;overflow:auto;overscroll-behavior:contain;background:white;color:#142f4d;border:0;border-radius:16px;padding:0 16px;box-sizing:border-box;box-shadow:0 12px 45px #112c4b40;font:14px system-ui';
 function el(tag,parent,text,style=''){const n=document.createElement(tag);n.textContent=text;n.style.cssText=style;if(tag==='button')n.type='button';parent.append(n);return n}
 const style='padding:10px 12px;border:0;border-radius:10px;cursor:pointer;font:600 14px system-ui;';
 const ctl='min-width:0;box-sizing:border-box;width:100%;font:500 16px system-ui;background:white;color:#102f55;border-radius:8px;border:1px solid #8ba2b8;padding:8px;';
 el('h3',dialog,task.client,'margin:16px 0 5px;font-size:20px');
 el('p',dialog,task.done?'Este pedido ya tiene remito. Revisá el comprobante existente para evitar duplicados.':task.lines.some(l=>l.weightInput!==undefined)?'Revisá los pesos y cantidades. Podés completar los kilos acá o dejar el producto pendiente en Dubix. Solo se prepara un borrador.':'Ingresá el valor final. La medida se toma del renglón de Dubix. Solo se prepara un borrador.','margin:0 0 12px');
 const format=n=>String(n).replace('.',',');
 let catalog=GM_getValue('marcial.catalog.v2',{}).catalog||{};
 dialog.tabIndex=-1;dialog.setAttribute('autofocus','');
 const fields=task.lines.map((line,i)=>{
  const box=el('div',dialog,'','border-top:1px solid #dce4ed;padding:12px 0;scroll-margin:18px');
  el('b',box,line.name,'font-size:15px;overflow-wrap:anywhere');
  el('div',box,['Pedido · '+(line.measure||(line.qty?format(line.qty)+' '+line.unit:'sin cantidad')),line.note].filter(Boolean).join(' · '),'color:#50657a;margin:4px 0');
  const urls=photos[i]||[];
  if(urls.length){
   const strip=el('div',box,'','display:flex;gap:6px;overflow:auto;margin:7px 0');
   for(const src of urls){
    const img=el('img',strip,'','height:76px;max-width:100%;object-fit:contain;border-radius:7px;cursor:zoom-in');
    img.alt='Foto de '+line.name;img.referrerPolicy='no-referrer';img.src=src;
    img.onclick=()=>{img.style.height=img.style.height==='76px'?'auto':'76px'};
   }
  }
  const input=el('input',box,'',ctl+'margin:7px 0 2px');
  input.setAttribute('aria-label','Valor para Dubix de '+line.name);
  input.inputMode='decimal';input.placeholder='Cantidad o peso';
  const preset=line.weightInput?line.savedValue:line.savedValue||line.expectedUnits||line.qty;
  if(line.weightInput)input.placeholder='Ingresá el peso real en kg';
  input.value=preset>0?format(preset):'';
  const autoKg=line.weightInput===true&&!line.manualOnly&&!line.savedValue&&!line.measured;
  const read=(autoKg||line.weightInput===undefined&&!task.early)&&!line.savedValue&&!line.measured&&urls.length===1&&!(line.photoCount>1);
  const status=el('div',box,autoKg&&read?'Leyendo el peso de la foto…':autoKg&&line.photoCount>1?'Varias fotos · revisá el peso total e ingresalo en kg':autoKg&&line.photoCount&&!urls.length?'No se pudo abrir la foto · ingresá los kg':line.manualOnly?'Faltante o cambio · revisalo en Dubix':line.weightInput?(line.savedValue?'Peso guardado (kg) · podés corregirlo':'Sin peso · se agrega el producto para completar los kg en Dubix'):line.unverified?'Sin verificar · revisá si corresponde ingresar kg':read?'Revisando foto…':line.savedValue||line.measured?'Valor guardado · revisalo':input.value?'Cantidad del pedido · revisá el valor':'Completá el valor','color:#87510a;font-size:13px;margin:5px 0');
  const change=el('button',box,'Cambiar producto',style+'background:#e8f1fc;color:#164269;font-size:13px;padding:7px 10px');
  const skip=el('button',box,line.weightInput?'Dejar peso vacío':'Completar en Dubix',style+'background:transparent;color:#435975;font-size:13px;padding:7px');
  const detail=el('div',box,'','margin-top:5px;color:#006957;overflow-wrap:anywhere');
  const area=el('div',box,'');area.hidden=true;
  const search=el('input',area,'',ctl+'margin:6px 0');search.placeholder='Producto, marca o código';
  const options=el('select',area,'',ctl);options.setAttribute('aria-label','Cambiar '+line.name);
  const remember=el('label',area,'','display:flex;gap:5px;align-items:center;margin-top:7px');
  const save=el('input',remember,'');save.type='checkbox';el('span',remember,'Recordar vínculo en este navegador');
  const f={i,input,status,urls,read,edited:false,skip:!!line.manualOnly,save,chosen:null,kg:!!line.weightInput};
  if(line.manualOnly){input.disabled=change.disabled=skip.disabled=true;skip.textContent='Pendiente en Dubix'}
  const mode=el('button',box,'Ingresar peso (kg)',style+'background:#e8f1fc;color:#164269;font-size:13px;padding:7px 10px');
  mode.hidden=line.weightInput!==false||!!line.manualOnly;
  mode.onclick=()=>{
   f.kg=!f.kg;skip.textContent=f.kg?'Dejar peso vacío':'Completar en Dubix';f.manual=false;f.edited=true;
   input.value=f.kg?'':format(line.qty);
   input.placeholder=f.kg?'Peso real en kg':'Cantidad';
   mode.textContent=f.kg?'Volver a cantidad':'Ingresar peso (kg)';
   status.textContent=f.kg?'Ingresá el peso real en kg':'Cantidad del pedido';input.focus();
  };
  function showChoice(){
   const p=f.chosen;
   detail.textContent=p?'Dubix · '+[p.code,p.group,p.name].filter(Boolean).join(' · '):'';
   save.disabled=!p;
  }
  function filter(){
   const words=MarcialCore.norm(search.value).split(' ').filter(Boolean);
   const found=Object.values(catalog).filter(p=>p.name&&p.code&&!p.ambiguous&&words.every(w=>MarcialCore.norm([p.code,p.group,p.name].join(' ')).includes(w)));
   options.replaceChildren(new Option(found.length?'Elegí un producto':'Sin resultados · podés vincular en Dubix',''));
   for(const p of found.slice(0,100))options.add(new Option([p.code,p.group,p.name].filter(Boolean).join(' · '),p.code));
   if(f.chosen&&found.slice(0,100).includes(f.chosen))options.value=f.chosen.code;
  }
  change.onclick=()=>{area.hidden=!area.hidden;if(!area.hidden){filter();search.focus()}};
  search.oninput=()=>{f.chosen=null;save.checked=false;showChoice();filter()};
  options.onchange=()=>{f.chosen=catalog[options.value]||null;showChoice();f.edited=true};
  showChoice();
  input.onfocus=()=>{if(!autoKg)f.edited=true};input.oninput=()=>{f.manual=true;f.edited=true;status.textContent=f.kg?'Peso manual (kg)':'Editado a mano'};
  skip.onclick=()=>{f.skip=!f.skip;f.edited=true;input.disabled=change.disabled=mode.disabled=f.skip;area.hidden=true;skip.textContent=f.skip?(f.kg?'Volver a ingresar peso':'Volver a incluir'):(f.kg?'Dejar peso vacío':'Completar en Dubix');status.textContent=f.skip?(f.kg?'Se agrega el producto sin completar los kg':'Queda pendiente en Dubix'):'Revisá el valor'};
  f.refresh=filter;return f;
 });
 const foot=el('div',dialog,'','position:sticky;bottom:0;background:white;display:flex;gap:8px;justify-content:flex-end;padding:10px 0;border-top:1px solid #dae4ed');
 el('button',foot,'Cancelar',style+'color:#153052;background:#edf3f8').onclick=()=>dialog.close();
 const go=el('button',foot,'Confirmar y abrir Dubix ↗',style+'background:#12355b;color:white');
 go.onclick=e=>{
  if(!e.isTrusted||go.disabled||!dialog.open)return;
  if(fields.some(f=>f.kg&&f.read&&!f.edited&&!f.skip&&!f.input.value&&f.status.textContent.startsWith('Leyendo'))&&!confirm('Todavía hay fotos en lectura. ¿Continuar sin esos pesos?'))return;
  try{
   const lines=[];
   for(const {i,input,status,skip,chosen,save,manual,kg} of fields){
    const source=task.lines[i];
    if(source.manualOnly||skip&&!kg){lines.push({...source,manualOnly:true});continue}
    if(kg&&(skip||!input.value.trim())){
     const line={...source,manualOnly:false,missingKg:true,weightInput:true,dubixMeasure:true,orderQty:source.qty,savedValue:undefined,requested:false,review:false};
     if(chosen)line.override={code:chosen.code,name:chosen.name,group:chosen.group,remember:save.checked};
     lines.push(line);continue;
    }
    const raw=input.value.trim(),qty=Number(raw.replace(',','.'));
    if(!/^\d+(?:[.,]\d{1,3})?$/.test(raw)||!(qty>0&&qty<=10000)){
     status.textContent='Ingresá un valor positivo con hasta 3 decimales';input.focus();return;
    }
    const line={...source,dubixMeasure:true,entered:!!manual&&!kg,manualKg:!!kg&&!!manual,savedValue:kg?qty:source.savedValue,orderQty:source.qty,qty,requested:false,review:false};
    if(chosen)line.override={code:chosen.code,name:chosen.name,group:chosen.group,remember:save.checked};
    lines.push(line);
   }
   if(!check())throw Error('El pedido o las fotos cambiaron. Volvé a abrir el pedido.');
   go.disabled=true;
   if(launchTask({...task,lines,created:Date.now()},btn))dialog.close();else go.disabled=false;
  }catch(err){go.disabled=false;alert(err.message)}
 };
 dialog.onclose=()=>{controller.abort();frame.remove();dialog.remove()};
 document.body.append(dialog);dialog.showModal();
 if(!Object.keys(catalog).length||Date.now()-(GM_getValue(CACHE,{}).syncedAt||0)>300000)loadCosts(false).then(r=>{if(dialog.open&&r.catalog){catalog=r.catalog;fields.forEach(f=>f.refresh())}}).catch(()=>{});
 const pending=fields.filter(f=>f.read);
 if(!pending.length)return;
 const timeout=setTimeout(()=>controller.abort(),90000);
 const manual=f=>{if(!f.edited)f.status.textContent=f.kg?'No se pudo confirmar el peso · revisá la foto e ingresá los kg':'Revisá la foto y el valor'};
 controller.signal.onabort=()=>pending.forEach(f=>{if(!f.input.value)manual(f)});
 (async()=>{
  const read=await localReader(frame,controller.signal);
  for(const f of pending){
   if(controller.signal.aborted)return;
   if(f.edited)continue;
   try{
    const v=await read(f.urls[0]);
    if(f.edited||controller.signal.aborted)continue;
    if(!v){manual(f);continue}
    if(f.kg){
     if(!f.skip&&!f.input.value.trim()&&dialog.open&&!go.disabled){
      f.input.value=format(v);f.edited=true;
      f.status.textContent='Foto · '+format(v)+' kg · verificá el valor antes de confirmar';
      f.status.style.color='#006957';
     }
     continue;
    }
    f.status.textContent='Foto · '+format(v)+' kg sugeridos. ';
    const use=el('button',f.status,'Usar valor',style+'color:#153052;background:#edf3f8');
    use.onclick=()=>{f.input.value=format(v);f.input.oninput()};
   }catch{manual(f)}
  }
 })().catch(()=>pending.forEach(manual)).finally(()=>{clearTimeout(timeout);frame.remove()});
}
function pickupPhotos(ctx){
 return [...ctx.dlg.querySelectorAll('.rx-body .rx-product')].map(row=>[...row.querySelectorAll('[data-rx-view] img')].map(img=>img.src));
}
function reviewPickup(ctx,btn){
 const task=pickupTask(ctx),photos=pickupPhotos(ctx);
 const same=()=>{
  const next=pickupContext();
  return next?.dlg===ctx.dlg&&next.id===ctx.id&&next.client===ctx.client&&
   JSON.stringify(pickupTask(next).lines)===JSON.stringify(task.lines)&&JSON.stringify(pickupPhotos(next))===JSON.stringify(photos);
 };
 return reviewWeights(task,photos,same,btn);
}
const pickupSelector='.order-card.retiro.Pendiente[data-pid],.pedido-blk.retiro.Pendiente[data-pid]';
function eligiblePickup(card){
 if(!card?.isConnected||!card.matches(pickupSelector)||card.matches('.en-cola,.es-repo,.desp-ok,.desp-sel,.blk-error')||card.closest('[aria-hidden="true"]'))return false;
 const mark=card.querySelector('.remito-btn:not(.rv-enviar)');
 return !!card.dataset.pid&&!!mark&&!mark.disabled&&!mark.classList.contains('hecho')&&mark.getAttribute('aria-pressed')==='false'&&/^openPedidoDetail\(/.test(card.getAttribute('onclick')||'');
}
function pickupContext(){
 const modal=document.querySelector('#detailModal.open');
 const camera=modal?.querySelector('#detailBody [data-retiro-fotos]');
 if(!camera||!modal.querySelector('#detailBody .sp-Pendiente'))return;
 const id=camera.dataset.retiroFotos;
 const card=[...document.querySelectorAll(pickupSelector)].find(c=>c.dataset.pid===id&&eligiblePickup(c));
 const client=modal.querySelector('#detailTitle')?.textContent.trim();
 if(!card||!client||client!==card.querySelector('.oc-main,.blk-cliente')?.textContent.trim())return;
 const dlg=document.querySelector('dialog.rx-dialog[open]');
 if(dlg&&dlg.querySelector('header h2')?.textContent.trim()!==client)return;
 return {camera,client,card,dlg,id,modal};
}
function pickupTask(ctx){
 const {client,id,modal,dlg}=ctx;
 const details=[...modal.querySelectorAll('#detailBody .detail-item.qty-left')];
 const items=[...dlg.querySelectorAll('.rx-body .rx-product')];
 const error=m=>{throw Error(m)};
 if(!items.length||items.length!==details.length)error('Cambió la lista de productos. Volvé a abrir el retiro.');
 if(dlg.querySelector('.rx-error,.rf-viewer,[data-rx-retry]:not([hidden])')||dlg.querySelector('.rx-global')?.textContent.trim())error('Revisá los cambios pendientes en Fotos y pesos.');
 const seen=new Set();
 const lines=items.map((row,i)=>{
  const name=row.querySelector('.rx-name b')?.textContent.trim(),input=row.querySelector('input[data-rx-peso]');
  const key=input?.dataset.rxPeso;
  if(!key||seen.has(key)||input.readOnly||input.disabled||!name)error('Verificá el estado del retiro antes de continuar.');
  seen.add(key);
  const status=row.querySelector('[data-rx-status]')?.textContent.trim();
  if((status&&status!=='Guardado')||(input.value!==input.defaultValue&&status!=='Guardado'))error('Esperá a que se guarde el peso de '+name+' y volvé a tocar Armar en Dubix.');
  const detail=details[i],desc=detail.querySelector(':scope > span');
  const original=desc&&[...desc.childNodes].filter(x=>x.nodeType===3).map(n=>n.textContent).join('').trim();
  if(original!==name)error('El pedido cambió. Volvé a abrirlo para verificar los productos.');
  const note=[...desc.querySelectorAll('.fetear-tag,.cuero-tag')].map(x=>x.textContent.trim()).join(' ');
  const measure=detail.querySelector(':scope > b')?.textContent.trim()||'';
  const fresh=row.querySelector('.rx-name span')?.textContent.trim();
  const short=measure.replace(/\s*\(=[^)]*\)\s*$/,'');
  const grouped=/^\d+ un\.$/.test(short)&&/^\d+ cajas?(?: \+ \d+u)?$/.test(fresh);
  if(!fresh||(!grouped&&fresh!==short&&fresh!==short.replace(/ un\.$/,'u')))error('Cambió la cantidad de '+name+'. Volvé a abrir el retiro.');
  const entered=input.value.trim(),num=t=>Number(t.replace(',','.'));
  if(entered){
   if(!/^\d+(?:[.,]\d{1,3})?$/.test(entered)||!(num(entered)>0&&num(entered)<=10000))error('Revisá los kilos de '+name);

  }
  const dispatch=data=>dispatchLine(data,entered?num(entered):null);
  if(knownItem({name})?.code==='PROD-493'&&/^×\s*0[.,]5$/.test(measure))return dispatch({name,note,qty:0.5,unit:"horma",review:true});
  const m=measure.match(/^(\d+(?:[.,]\d+)?)\s*(kg|un\.?|unidades?|unidad|cajas?|tiras?|piezas?|bolsas?|potes?|botellas?|latas?)(?:\s*\(=\s*(\d+(?:[.,]\d+)?)\s*(kg|un\.?)\))?$/i);
  if(!m||!(num(m[1])>0))return dispatch({name,note,measure,qty:0,unit:'sin confirmar'});
  let qty=num(m[1]),unit=/^un\.?$/i.test(m[2])?'unidad':m[2].toLowerCase();
  if(m[3]&&(/^tiras?$/.test(unit)||m[4]==='kg')){
   qty=num(m[3]);unit=m[4]==='kg'?'kg':'unidad';
  }
  if(knownItem({name})?.code==='PROD-493'&&unit!=='kg')return dispatch({name,note,qty,unit,review:true});
  return dispatch({name,note,qty,unit,requested:unit==='kg',expectedUnits:m[3]&&/^cajas?$/.test(unit)?num(m[3]):undefined});
 });
 return {client,label:client,ref:id,lines,created:Date.now()};
}
let pickupBusy=false;
async function openPickup(card,btn){
 if(pickupBusy||!eligiblePickup(card))return;
 const id=card.dataset.pid;
 pickupBusy=true;btn.disabled=true;
 try{
  if(!document.querySelector('#detailModal.open'))card.click();
  const ctx=pickupContext();
  if(!ctx||ctx.id!==id)throw Error('No se pudo verificar el retiro seleccionado. Abrí el detalle y revisá Fotos y pesos.');
  if(!ctx.dlg)ctx.camera.click();
  for(let n=0;n<120;n++){
   const next=pickupContext();
   if(!next||next.id!==id||!next.dlg)return;
   if(next.dlg.querySelector('.rx-product')){

    reviewPickup(next,btn);return;
   }
   await new Promise(resolve=>setTimeout(resolve,100));
  }
  throw Error('No se pudieron leer todos los productos del retiro. Revisá Fotos y pesos.');
 }catch(e){alert(e.message)}
 finally{pickupBusy=false;btn.disabled=false}
}
function attachPickups(){
 const used=new Set();
 function add(parent,card,anchor){
  let btn=parent.querySelector('[data-mv-pickup]');
  if(btn&&btn.mvSource===card){used.add(btn);return}
  btn=document.createElement('button');btn.dataset.mvPickup='1';btn.mvSource=card;btn.type='button';
  btn.textContent='Armar en Dubix ↗';
  btn.style.cssText='display:block;grid-column:1/-1;flex-shrink:0;margin:6px auto;padding:6px 9px;max-width:100%;border:0;border-radius:9px;background:#102f55;color:#fff;font:600 12px system-ui;cursor:pointer;line-height:1.35';
  for(const type of ['pointerdown','mousedown','touchstart','dblclick'])btn.addEventListener(type,e=>e.stopPropagation());
  btn.onclick=e=>{e.preventDefault();e.stopPropagation();if(e.isTrusted&&!btn.disabled)openPickup(card,btn)};
  if(anchor)anchor.after(btn);else parent.append(btn);
  used.add(btn);
 }
 for(const card of document.querySelectorAll(pickupSelector))if(eligiblePickup(card))add(card,card);
 const ctx=pickupContext();
 if(ctx){
  add(ctx.camera.parentElement,ctx.card,ctx.camera);
  if(ctx.dlg?.querySelector('.rx-product input[data-rx-peso]:not([readonly])'))add(ctx.dlg,ctx.card,ctx.dlg.querySelector('.rx-body'));
 }
 for(const old of document.querySelectorAll('[data-mv-pickup]'))if(!used.has(old))old.remove();
}
function attachCards(){
 attachPickups();
 const used=new Set();
 for(const card of document.querySelectorAll('.simple.revision > section,#rc-raiz:not([hidden]) .rc-order')){
  const summary=card.matches('.rc-order');
  const anchor=summary?card.querySelector('.rc-actions'):eligibleView(card);
  if(!anchor||summary&&(!readyOrder(card)||card.querySelector('tbody')&&!cardData(card)))continue;
  let b=card.querySelector('[data-dubix-open]');
  if(b){used.add(b);continue}
  b=document.createElement('button');used.add(b);
  b.type='button';b.dataset.dubixOpen='1';
  b.textContent='Revisar y abrir en Dubix ↗';
  b.style.cssText='display:block;margin:8px 0 8px auto;border:1px solid #173c63;border-radius:11px;background:#102f55;color:white;box-shadow:0 3px 8px #102f5522;font:600 14px system-ui;cursor:pointer;padding:10px 16px';
  b.addEventListener('pointerdown',e=>e.stopPropagation());
  b.onclick=e=>{
   e.stopPropagation();e.preventDefault();
   if(!e.isTrusted||b.disabled||!card.isConnected)return;
   if(!summary)return fromReady(card,b);
   if(!readyOrder(card))return;
   if(!card.querySelector('tbody')){
    card.querySelector('button[data-rc="expandir"][aria-expanded="false"]')?.click();
    const next=[...document.querySelectorAll('#rc-raiz:not([hidden]) .rc-order')].find(c=>c.dataset.pedido===card.dataset.pedido);
    if(!next||!readyOrder(next))return;
    attachCards();
    return sendSummary(next,next.querySelector('[data-dubix-open]')||b);
   }
   sendSummary(card,b);
  };
  anchor.after(b);
  if(summary&&cardData(card)?.lines.some(l=>l.review))b.textContent='Revisar peso y abrir en Dubix ↗';
 }
 for(const old of document.querySelectorAll('[data-dubix-open]'))if(!used.has(old))old.remove();
}
let running;
const CACHE='marcial.catalog.v2';
const SHEET='marcial.sheet';
if(typeof location!=='undefined'&&location.hostname==='oscarbiach.github.io'){
 attachCards();setInterval(attachCards,850);return;
}
const ticket=typeof location!=='undefined'?takeTicket():null;

function localSettings(){return {...GM_getValue(CACHE,{}),basis:'gross',threshold:10}}
function setSheet(){
 const current=GM_getValue(SHEET,'');
 const value=prompt('Pegá el enlace de la planilla de costos de Google Sheets (pestaña 1). Debés tener permiso de lectura.',current);
 if(value===null)return false;
 const m=value.trim().match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)(?:\/|$)/);
 if(!m){alert('El enlace no corresponde a una planilla de Google Sheets.');return false;}
 GM_setValue(SHEET,'https://docs.google.com/spreadsheets/d/'+m[1]+'/edit');
 GM_setValue(CACHE,{catalog:{},syncedAt:0,catalogVersion:7});
 return true;
}
GM_registerMenuCommand('Configurar planilla de costos',()=>{if(setSheet())location.reload()});
function getCsv(url){return new Promise((resolve,reject)=>GM_xmlhttpRequest({method:'GET',url,anonymous:false,nocache:true,timeout:20000,onload:r=>{if(r.status!==200||/^\s*<!?html/i.test(r.responseText)||/<title>.*Sign in/i.test(r.responseText))reject(Error('Google no permitió leer la planilla. Iniciá sesión con una cuenta autorizada.'));else resolve(r.responseText)},onerror:()=>reject(Error('No hay conexión con Google Sheets.')),ontimeout:()=>reject(Error('Google tardó demasiado en responder.'))}))}
function readClientLinks(rows){
 const cols=rows[0].map(MarcialCore.norm),a=cols.indexOf('CLIENTE MARCIAL'),b=cols.indexOf('RAZON SOCIAL DUBIX');
 if(a<0||b<0)return [];
 return rows.slice(1).filter(r=>r[a]?.trim()&&r[b]?.trim()).map(r=>({client:MarcialCore.norm(r[a]),alias:MarcialCore.norm(r[b])}));
}
async function loadCosts(force){
 const cache=localSettings(),sheet=GM_getValue(SHEET,'');
 if(!sheet)return {...cache,syncError:'Configurá el enlace privado de costos.'};
 if(!force&&cache.catalogVersion===7&&cache.catalog&&Date.now()-cache.syncedAt<300000)return cache;
 if(running)return running;
 running=(async()=>{try{
  const id=sheet.match(/^https:\/\/docs\.google\.com\/spreadsheets\/d\/([A-Za-z0-9_-]+)\/edit$/)?.[1];
  if(!id)throw Error('Enlace inválido. Configurá nuevamente la planilla.');
  const t=await getCsv('https://docs.google.com/spreadsheets/d/'+id+'/export?format=csv&gid=0');
  const catalog=MarcialCore.catalog(MarcialCore.csv(t));
  if(Object.keys(catalog).length<10)throw Error('La pestaña 1 no tiene la estructura esperada.');
  let terms=null,clientLinks=[];
  try{
   const rows=MarcialCore.csv(await getCsv('https://docs.google.com/spreadsheets/d/'+id+'/export?format=csv&gid=639232046'));
   terms=MarcialCore.deals(rows);clientLinks=readClientLinks(rows);
  }catch{}
  if(GM_getValue(SHEET,'')!==sheet)throw Error('Cambió la planilla. Actualizá nuevamente.');
  MarcialCore.addUncodedCosts(catalog,terms);
  const result={catalog,terms,clientLinks,catalogVersion:7,syncedAt:Date.now(),source:'Google Sheets',syncError:''};
  GM_setValue(CACHE,result);return {...result,basis:'gross',threshold:10};
 }catch(e){return {...cache,syncError:String(e.message||e)}}finally{running=null}})();return running;
}

(()=>{'use strict';const C=MarcialCore;let settings={basis:'gross',threshold:10,catalog:{},syncedAt:0},host,shadow,collapsed=false,last='',lastSync=0,pos=null;const ars=n=>Number.isFinite(n)?new Intl.NumberFormat('es-AR',{style:'currency',currency:'ARS',minimumFractionDigits:2,maximumFractionDigits:2}).format(n):'—';const pct=n=>Number.isFinite(n)?n.toLocaleString('es-AR',{minimumFractionDigits:1,maximumFractionDigits:1})+'%':'—';
const money=/\$\s*[-\d.,]+/g,qtyRe=/^\s*([-\d.,]+)\s*\[[^\]]+\]\s*$/;const visible=e=>e?.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
function parts(e){const list=[];const walker=document.createTreeWalker(e,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT,{acceptNode(n){if(n.nodeType===1){if(n.matches('script,style,[aria-hidden=true],button,svg'))return NodeFilter.FILTER_REJECT;if(n.matches('input,select'))return NodeFilter.FILTER_ACCEPT;return NodeFilter.FILTER_SKIP}return n.textContent.trim()?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP}});let n;while(n=walker.nextNode()){let t=n.nodeType===1?n.value:n.textContent;for(const s of String(t??'').split(/\n/)){if(s.trim())list.push(s.trim())}}return list}
function parseTextRow(text,code){
 if(code.startsWith('@'))text=code+' '+text;
 const t=text.replace(/[\u200b\u200e\u200f\u00ad]/g,'').replace(/\s+/g,' ').trim();
 if(t.length>1000||!C.norm(t).startsWith(code+' '))return null;
 const m=t.slice(code.length).trim().match(/^(.+?)\s+([0-9][0-9.,]*)\s*\[\s*([^\]]+)\s*\]\s*\$\s*([0-9.,]+)\s*([0-9.,]+)\s*%\s*([0-9.,]+)\s*%\s*\$\s*([0-9.,]+)$/i);
 if(!m)return null;
 const qty=C.num(m[2]),vat=C.num(m[6]),gross=C.num(m[7]);
 if(qty>0&&Number.isFinite(gross)&&Number.isFinite(vat))return {code,name:settings.catalog[code]?.name||m[1],rawName:m[1],bonus:C.num(m[5]),qty,vat,gross};
 return null;
}
function codeFor(t){
 if(!t)return '';
 if(settings.catalog[t]||/^PROD[- ]?[0-9]+$/.test(t)||mapped.has(t))return t;
 return rawMap.get(t)||'';
}
let mapped=new Set(),rawMap=new Map();
function prepareCodes(){
 mapped.clear();rawMap.clear();
 for(const d of settings.terms||[]){
  if(d.sku)for(const sku of d.sku.split('|').map(C.norm))mapped.add(sku);
  if(d.raw)rawMap.set(d.raw,'@'+d.raw);
 }
}
function visibleRows(t){
 const segment=t.match(/Precio\s+Unit\.\s+Bonif\.\s+Al[ií]c\.\s+IVA\s+Subtotal\s+([\s\S]*?)Subtotal\s+ítems/i);
 if(!segment)return [];
 const lines=segment[1].split(/\n+/).map(x=>x.replace(/[\u200b\u200e\u200f\u00ad]/g,'').trim()).filter(Boolean);
 const rows=[];
 for(let i=0;i<lines.length;i++){
  const code=codeFor(C.norm(lines[i]));if(!code)continue;
  for(let j=i+1;j<=Math.min(i+12,lines.length);j++){
   const row=parseTextRow(lines.slice(i,j).join(' '),code);
   if(row){rows.push(row);break}
  }
 }
 return rows;
}
function parseCandidate(e,anchor){const alt=parseTextRow(e.innerText||"",codeFor(C.norm(anchor.textContent)));if(alt)return {...alt,el:e};let p=parts(e);if(p.length<5||p.length>30)return null;const code=codeFor(C.norm(anchor.textContent));if(code.startsWith("@"))p.unshift(code);let qidx=p.findIndex(s=>qtyRe.test(s)),qmatch=qidx>=0?p[qidx].match(qtyRe):null;if(!qmatch){qidx=p.findIndex((s,i)=>/^\d[\d.,]*$/.test(s)&&/^\[[^\]]+\]$/.test(p[i+1]||''));if(qidx>=0)qmatch=[null,p[qidx]]}if(!qmatch)return null;const joined=p.slice(qidx+1).join(' '),mon=joined.match(money)||[],rates=joined.match(/[-\d.,]+\s*%/g)||[];if(mon.length!==2||rates.length!==2)return null;const qty=C.num(qmatch[1]),vat=C.num(rates[1]),gross=C.num(mon[1]);if(!(qty>0)||!Number.isFinite(gross)||!Number.isFinite(vat))return null;return {code,name:settings.catalog[code]?.name||p.slice(1,qidx).join(' ')||code,rawName:p.slice(1,qidx).join(' '),bonus:C.num(rates[0]),qty,vat,gross,el:e}}
function findRows(){const arr=[],seen=new Set();const tw=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);let n;while(n=tw.nextNode()){let t=C.norm(n.textContent);if(!t||t.length>180||!codeFor(t))continue;let a=n.parentElement;if(!visible(a))continue;for(let e=a,i=0;e&&e!==document.body&&i<8;e=e.parentElement,i++){let r=parseCandidate(e,a);if(r){if(!seen.has(e)){arr.push({...r,anchor:a});seen.add(e)}break}}}return arr}
function extractTotal(t){const m=t.match(/Subtotal\s+ítems\s*\$\s*([-\d.,]+)/i);return m?C.num(m[1]):null}
function extractDiscount(t){const m=t.match(/Bonificaci[oó]n general\s*(?:Porcentaje|Importe|%|\$|[−\d.,\s-])*?\$\s*([-\d.,]+)/i);return m?C.num(m[1]):null}
function documentKind(text=document.body.innerText){
 // La búsqueda por razón social y las columnas de importes existen en ambas pantallas.
 const head=text.split(/(?:^|\n)\s*Detalles(?:\s|$)|Precio\s+Unit\./i,1)[0];
 const lines=head.split(/\n|\t/).map(C.norm);
 const fields=[...document.querySelectorAll('input:not([type=hidden]),[role=combobox]')].filter(visible);
 const labels=fields.flatMap(e=>[e.getAttribute('aria-label'),e.getAttribute('placeholder'),...[...(e.labels||[])].map(l=>l.innerText)]).filter(Boolean).map(C.norm);
 const tokens=lines.concat(labels);
 if(tokens.some(t=>/^(?:PROVEEDOR(?:A)?(?:\s*[:*]|\s|$)|(?:BUSCAR|SELECCIONAR|ELEGIR) PROVEEDOR\b)|\b(?:FACTURA|REMITO|NOTA DE (?:CREDITO|DEBITO)|COMPROBANTES?) (?:DE )?COMPRAS?\b/.test(t)))return 'purchase';
 const client=tokens.some(t=>/^CLIENTE\s*[:*]?(?:\s|$)|^(?:BUSCAR|SELECCIONAR|ELEGIR) CLIENTE\b/.test(t));
 const sales=lines.some(t=>/\b(?:FACTURA|REMITO|NOTA DE (?:CREDITO|DEBITO)|COMPROBANTE) DE VENTA\b/.test(t));
 return client||sales?'sale':'unknown';
}
function getOrder(){const t=document.body.innerText;if(documentKind(t)!=='sale')return null;prepareCodes();if(!/Subtotal\s+ítems/i.test(t)||!/Bonificaci[oó]n general/i.test(t)||!/Precio Unit\./i.test(t))return null;const total=extractTotal(t),discount=extractDiscount(t);let rows=findRows();const expected=t.match(/Detalles\s+(\d+)\s+[íi]tems?/i),count=expected?+expected[1]:null;const alternate=visibleRows(t);const matches=rs=>total!==null&&Math.abs(total-rs.reduce((s,r)=>s+r.gross,0))<=Math.max(1,total*0.0001)&&(count===null||count===rs.length);if(!matches(rows)&&matches(alternate))rows=alternate;const rowTotal=rows.reduce((s,r)=>s+r.gross,0);let issues=[];if(total===null)issues.push('No se pudo verificar el subtotal.');else if(Math.abs(total-rowTotal)>Math.max(1,total*0.0001))issues.push('Hay renglones o cambios todavía sin interpretar.');if(count!==null&&count!==rows.length)issues.push('No se reconocieron todos los renglones.');if(discount===null&&total>0)issues.push('No se pudo verificar la bonificación general.');if(discount!==null&&total>0&&(discount<0||discount>total))issues.push('Bonificación general inválida.');const ratio=total>0&&discount!==null?discount/total:0;return {total,discount,rows,issues,ratio}}
// Attach a small isolated, non-interactive badge to the product name cell.
// Shadow DOM keeps these values out of the order parser and Dubix's submitted data.
const rowBadges=new Map();
function removeBadges(){for(const b of rowBadges.values())b.remove();rowBadges.clear()}
function nameElement(item,used){
 const target=C.norm(item.rawName||item.name);
 const root=item.el||document.body;
 const walk=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
 let n,best=null;while(n=walk.nextNode()){
  if(C.norm(n.textContent)!==target)continue;
  const e=n.parentElement;if(!visible(e)||used.has(e)||e.closest('#marcial-profit-overlay'))continue;
  if(item.anchor){
   const a=item.anchor.getBoundingClientRect(),r=e.getBoundingClientRect();
   if(Math.abs(a.top-r.top)>Math.max(a.height,r.height,10))continue;
  }else{
   // When only the visible-text fallback recovered a row, match the name and exact
   // code in the same small visible ancestor so a search dropdown cannot be decorated.
   let valid=false;
   for(let a=e,i=0;a&&a!==document.body&&i<7;a=a.parentElement,i++){
    const t=(a.innerText||'').replace(/\s+/g,' ').trim();
    if(t.length>1000)break;
    const r=parseTextRow(t,item.code);
    if(r&&Math.abs(r.gross-item.gross)<0.01&&r.qty===item.qty){valid=true;break}
   }
   if(!valid)continue;
  }
  best=e;break;
 }
 return best;
}
let privateView=!!GM_getValue("mv.private",false),selected=-1;
function showBadges(items,usable){
 const used=new Set();
 for(const item of items){
  const el=nameElement(item,used);if(!el)continue;used.add(el);
  let b=rowBadges.get(el);
  if(!b||!b.isConnected){
   b=document.createElement('span');b.dataset.marcialRowProfit='1';
   b.style.cssText='display:inline-flex;vertical-align:middle;margin-inline-start:7px;white-space:nowrap;pointer-events:auto;max-width:100%;';
   for(const type of ["pointerdown","mousedown","pointerup","dblclick","keydown","keyup"])b.addEventListener(type,e=>e.stopPropagation());b.attachShadow({mode:'open'});el.appendChild(b);rowBadges.set(el,b);
  }
  b.onclick=e=>{e.preventDefault();e.stopPropagation();selected=items.indexOf(item);collapsed=false;render();shadow.querySelector('#body').scrollTop=0};
  const known=usable&&Number.isFinite(item.profit)&&Number.isFinite(item.margin);
  const tone=known?C.status(item.profit,item.margin,settings.threshold):'unknown';
  const palette={green:['#166534','#dcfce7'],orange:['#9a3412','#ffedd5'],red:['#991b1b','#fee2e2'],unknown:['#475569','#e2e8f0']};
  const [fg,bg]=palette[tone];

  const compact=String(item.rawName||item.name).length>32;
  const label=compact&&known?pct(item.margin):(known?ars(item.profit)+' · '+pct(item.margin):'Sin margen verificado');
  const title=known?'Ganancia bruta total del renglón, con IVA y bonificaciones':'No se pudo verificar la ganancia del renglón';
  if(compact&&el.firstChild!==b){el.prepend(b);b.style.marginInline='0 6px'}
  if(b.dataset.label!==label||b.dataset.tone!==tone){
   b.dataset.label=label;b.dataset.tone=tone;
   b.shadowRoot.innerHTML='<style>@media print{:host{display:none!important}}</style><button type="button" aria-label="'+title+': '+label+'" style="display:inline-block;font:600 11px system-ui;line-height:1.4;padding:2px 6px;cursor:pointer;border:none;border-radius:20px;color:'+fg+';background:'+bg+'">'+esc(label)+'</button>';
  }
 }
 for(const [e,b] of rowBadges){if(!used.has(e)||!e.isConnected){b.remove();rowBadges.delete(e)}}
}
function windowControls(head){
 const box=shadow.querySelector('section'),body=shadow.querySelector('#body');
 let size=GM_getValue('mv.size',null);
 const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
 function fit(){
  host.style.width=clamp(size?.w||345,285,innerWidth-12)+'px';
  host.style.maxWidth='calc(100vw - 12px)';
  const max=innerHeight-(host.style.top?12:Math.min(82,innerHeight*.15)+6);
  if(!host.style.top)host.style.bottom=Math.min(82,innerHeight*.15)+'px';
  box.style.height=size&&!collapsed&&!privateView?clamp(size.h,175,max)+'px':'auto';
  box.style.maxHeight=max+'px';
  body.style.maxHeight=Math.max(40,max-head.offsetHeight-2)+'px';
  if(host.style.left)host.style.left=clamp(host.offsetLeft,0,innerWidth-host.offsetWidth)+'px';
  if(host.style.top)host.style.top=clamp(host.offsetTop,0,innerHeight-host.offsetHeight)+'px';
 }
 function remember(){
  GM_setValue('mv.size',size);
  GM_setValue('mv.xy',host.style.left?{x:host.offsetLeft,y:host.offsetTop}:null);
 }
 head.title='Arrastrá para mover · Doble clic para restaurar tamaño y posición';
 head.addEventListener('dblclick',e=>{
  if(e.target.closest('button'))return;
  size=null;Object.assign(host.style,{top:'',left:'',right:'18px',bottom:'82px'});fit();remember();
 });
 for(const edge of ['n','s','e','w','ne','nw','se','sw']){
  const grip=document.createElement('div');
  grip.className='grip';grip.title='Arrastrá para ajustar el tamaño';
  const vert=edge.includes('n')?'top':'bottom',side=edge.includes('w')?'left':'right';
  grip.style.cssText='position:absolute;touch-action:none;z-index:2;cursor:'+edge+'-resize;'+(edge.length===2?vert+':0;'+side+':0;width:17px;height:17px;':/[ns]/.test(edge)?vert+':0;left:17px;right:17px;height:7px;':side+':0;top:17px;bottom:17px;width:7px;');
  if(edge==='se')grip.style.background='linear-gradient(135deg,transparent 31%,#acc6df 32% 37%,transparent 38% 49%,#acc6df 50% 55%,transparent 56%)';
  shadow.append(grip);
  grip.onpointerdown=e=>{
   if(e.button!==0)return;
   e.preventDefault();grip.setPointerCapture(e.pointerId);
   const r=host.getBoundingClientRect(),x=e.clientX,y=e.clientY;
   grip.onpointermove=t=>{
    const dx=t.clientX-x,dy=t.clientY-y;
    const w=clamp(r.width+(edge.includes('e')?dx:edge.includes('w')?-dx:0),285,edge.includes('w')?r.right:innerWidth-r.left);
    const h=clamp(r.height+(edge.includes('s')?dy:edge.includes('n')?-dy:0),175,edge.includes('n')?r.bottom:innerHeight-r.top);
    size={w,h:collapsed||privateView?size?.h||450:h};
    Object.assign(host.style,{left:(edge.includes('w')?r.right-w:r.left)+'px',top:(edge.includes('n')&&!collapsed&&!privateView?r.bottom-h:r.top)+'px',bottom:'auto',right:'auto'});
    fit();
   };
   grip.onlostpointercapture=()=>{grip.onpointermove=null;remember()};
  };
 }
 window.addEventListener('resize',fit);
 fit();return fit;
}
let fitWindow;
function make(){host=document.createElement('div');host.id='marcial-profit-overlay';host.style.cssText='position:fixed;right:18px;bottom:82px;z-index:2147483640;width:345px;max-width:calc(100vw - 28px);';shadow=host.attachShadow({mode:'open'});shadow.innerHTML=`<style>:host{font:13px/1.45 system-ui;color:#f5faff;font-variant-numeric:tabular-nums}*{box-sizing:border-box}section{display:flex;flex-direction:column; background:radial-gradient(ellipse at top right,#234f80,transparent 54%),linear-gradient(145deg,#102f55,#091f3e);border:1px solid #ffffff2b;border-radius:22px;box-shadow:0 15px 40px #081d4144;overflow:hidden}header,.row,.foot,.opts,.value{display:flex;align-items:center;gap:8px}header{flex:none;touch-action:none;padding:14px 16px 8px;cursor:grab;user-select:none}header span{flex:1;font-weight:750;letter-spacing:1.3px;font-size:11px}button,summary{cursor:pointer;color:inherit;font:inherit}button{border:none;border-radius:9px;background:#ffffff14;padding:6px 9px}button:hover{background:#ffffff28}header button{height:30px;width:30px;padding:0;display:grid;place-items:center;font-size:19px}.inside{flex:1 1 auto;min-height:0;padding:6px 17px 16px;overflow:auto;max-height:calc(100dvh - 146px);scrollbar-width:thin;scrollbar-color:#799abb transparent;overflow-wrap:anywhere}.big{font-size:clamp(20px,6vw,30px);letter-spacing:-1px;font-weight:720;line-height:1.3}.value{flex-wrap:wrap;margin:4px 0}.pill{background:#ffffff12;border-radius:18px;padding:4px 8px;font-weight:700}.green{color:#66ebba}.orange{color:#ffc277}.red{color:#ff8e94}.small,.unknown{color:#bbcee5;font-size:11.5px}.row,.opts,.foot{justify-content:space-between;padding:3px 0}.amount{font-weight:680;text-align:right}.track{height:5px;border-radius:10px;background:#ffffff1a;margin:12px 0 4px}.track i{display:block;height:100%;background:currentColor;border-radius:10px}.risk,.focus,.group .group{border-radius:12px;padding:10px 12px;margin:10px 0;background:#ffffff0d}.risk{color:#ffd08c;background:#ffae3220;font-size:12px}.group,details,.foot{border-top:1px solid #ffffff21;padding-top:11px;margin-top:12px;font-size:12px}.group strong{display:block;margin-bottom:4px}.group button{margin-top:7px;color:#92ffdb}.opts{font-size:11px;gap:3px}input{accent-color:#59dfaf;vertical-align:middle}summary{color:#cbdef6;font-weight:600}details[open] summary{margin-bottom:8px}.foot{padding-bottom:0;gap:4px}.foot button{font-size:11px}.foot span{flex:1}.focus button{float:right}@media print{:host{display:none!important}}</style><section><header><svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="#66ebba" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2 18l7-8 5 4 8-10m-8 0h8v8"/></svg><span>MARCIAL VENTAS</span><button id="eye" aria-label="Privacidad"><svg width="18" height="18" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="2"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path id="slash" d="M3 3L21 21"/></svg></button><button id="min">−</button></header><div class="inside" id="body"></div></section>`;document.body.appendChild(host);const head=shadow.querySelector('header');shadow.querySelector('#min').onclick=()=>{collapsed=!collapsed;render()};
shadow.querySelector('#eye').onclick=()=>{privateView=!privateView;GM_setValue('mv.private',privateView);selected=-1;render()};
const saved=GM_getValue('mv.xy',null);if(saved){Object.assign(host.style,{right:'auto',bottom:'auto',left:saved.x+'px',top:saved.y+'px'})}
fitWindow=windowControls(head);head.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;head.setPointerCapture(e.pointerId);let r=host.getBoundingClientRect(),dx=e.clientX-r.left,dy=e.clientY-r.top;const move=e=>{host.style.right='auto';host.style.bottom='auto';host.style.left=Math.max(0,Math.min(innerWidth-r.width,e.clientX-dx))+'px';host.style.top=Math.max(0,Math.min(innerHeight-r.height,e.clientY-dy))+'px'};head.addEventListener('pointermove',move);head.addEventListener('lostpointercapture',()=>{head.removeEventListener('pointermove',move);GM_setValue('mv.xy',{x:host.offsetLeft,y:host.offsetTop})},{once:true})})}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

const prefs=GM_getValue('marcial.options',{deals:true,tips:true,checks:true});
function customer(){
 const input=[...document.querySelectorAll('input[placeholder*="Razón social" i],input[aria-label="Cliente" i],input[placeholder*="documento/CUIT" i]')].find(visible);
 const name=C.norm(input?.value).replace(/\s*\[(?:CUIT|CUIL|DNI|CDI|DOC)[^\]]*\]\s*$/,'').trim();
 return !name||name.includes('CONSUMIDOR FINAL')||input===document.activeElement?'':name;
}
let adding=false,transferring=false,feedback=null;
const saleKey=o=>JSON.stringify(o.rows.map(r=>[r.code,r.qty,r.gross,r.bonus]));
const productInput=()=>{
 const fields=[...document.querySelectorAll('input')].filter(e=>visible(e)&&!e.readOnly&&!e.disabled&&
  [e.placeholder,e.getAttribute('aria-label')].some(t=>/^(?:(?:AGREGAR|BUSCAR|SELECCIONAR) (?:UN )?)?PRODUCTO(?:S)?(?: (?:O |Y )?SERVICIO(?:S)?|\/SERVICIO)?(?:\.{3}|…)?$/.test(C.norm(t))));
 return fields.length===1?fields[0]:null;
};
function tipRow(t,i){
 const codes=t.code?[t.code]:Object.values(settings.catalog||{}).filter(p=>p.name&&!p.ambiguous&&t.offer.test(C.norm(p.name))).map(p=>p.code);
 const choices=[...new Set(codes)].filter(code=>code&&!settings.catalog[code]?.ambiguous);
 const buttons=choices.length>1?'<select aria-label="Elegir producto" style="width:100%;padding:5px;margin-top:4px;border-radius:6px;color:#103256;background:white"><option value="">Elegí una presentación</option>'+choices.map(c=>'<option value="'+esc(c)+'">'+esc(settings.catalog[c].name+' · '+c)+'</option>').join('')+'</select>':'';
 return '<div style="display:flex;align-items:center;gap:8px;margin:5px 0"><div style="flex:1;min-width:0">'+esc(t.text)+buttons+'</div>'+
 (choices.length?'<button type="button" data-tip="'+i+'" data-code="'+esc(choices.length===1?choices[0]:'')+'" title="Agregar al detalle" aria-label="Agregar '+esc(t.text.split(' · ')[0])+' al detalle" style="width:28px;height:28px;padding:0;flex:none;border-radius:9px;font:bold 20px/1 system-ui;background:#b2f4df;color:#0c3851;cursor:pointer" '+(adding||transferring?'disabled':'')+'>+</button>':'<small>Revisar código</small>')+'</div>';
}
function agreed(row,client,terms,cat){
 if(!terms?.length)return {review:'No se pudieron verificar los acuerdos'};
 const matches=d=>C.matchesDeal({code:d.code||d.sku||(d.raw?'@'+d.raw:'')},row.code);
 const own=terms.filter(d=>d.client!=='GENERAL'&&(d.client===client||d.alias===client));
 if(new Set(own.map(d=>d.client)).size>1)return {review:'Cliente con varias equivalencias'};
 const custom=C.advise([],cat,own,[],0).linked.filter(matches);
 const rules=custom.length?custom:terms.filter(d=>d.client==='GENERAL'&&matches(d));
 if(!rules.length)return {};
 if(rules.length!==1||rules[0].pending)return {review:'Acuerdo ambiguo'};
 const d=rules[0];
 if(d.note&&C.norm(d.note)!=='POR CAJA')return {review:'Confirmar condición del acuerdo'};
 if(!custom.length||d.note){
  const split=C.boxes({...d,client:'GENERAL'},row,cat);
  if(!split)return {review:'Verificar unidades por caja'};
  if(!split.count)return {review:'Solo por caja completa de '+split.size+'. Revisá la cantidad antes de bonificar.'};
  if(split.loose)return {review:'Separá '+split.units+' al '+d.rate+'% y '+split.loose+' sin descuento'};
 }
 const unit=row.gross/row.qty;
 if(!(unit>0)||!(d.price>0)||!(d.base>0)||!Number.isFinite(row.bonus))return {review:'Verificar importes del acuerdo'};
 if(Math.abs(unit-d.price)<=0.05)return {done:true};
 if(row.bonus!==0)return {review:'Bonificación previa. Revisar sin acumular'};
 const rounding=0.06;
 if(Math.abs(unit-d.base)>rounding)return {review:'Precio base distinto. Final acordado '+ars(d.price)+' con IVA'};
 const rate=d.rate>0?d.rate:Math.round((1-d.price/d.base)*10000)/100;
 if(!(rate>0&&rate<100)||Math.abs(d.base*(1-rate/100)-d.price)>Math.min(1,d.base*0.00005+0.015))return {review:'Revisar porcentaje y precio final'};
 const price=unit*(1-rate/100);return {rate,price,target:d.price};
}
// Esta función solo se invoca desde el + de Venta sugerida.
async function discountSuggestion(order,r,client,original,wait){
 const context=()=>documentKind()==='sale'&&!transferring&&customer()===client&&!settings.syncError&&Date.now()-settings.syncedAt<900000;
 if(!context()||order.ratio||order.discount!==0)return 'Revisá el cliente, la planilla y la bonificación general.';
 const deal=agreed(r,client,settings.terms,settings.catalog);
 if(deal.review)return deal.review;
 if(deal.done)return 'Ya tiene el precio acordado.';
 if(!deal.rate)return '';
 const rate=String(deal.rate).replace('.',',')+'%';
 const manual='Revisá Bonif. · acuerdo '+rate+'.';
 const node=findRows().find(x=>x.code===r.code)?.el;
 const rates=node?[...node.querySelectorAll('span,div,td,p')].filter(e=>visible(e)&&/^\s*\d+(?:[.,]\d+)?\s*%\s*$/.test(e.innerText||'')):[];
 const cells=rates.filter(e=>!rates.some(c=>e!==c&&e.contains(c)));
 if(cells.length!==2||C.num(cells[0].innerText)!==0||C.num(cells[1].innerText)!==r.vat)return manual;
 const cell=cells[0];
 cell.scrollIntoView({block:'nearest'});
 const rect=cell.getBoundingClientRect();
 const top=document.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
 if(!top||!(top===cell||cell.contains(top))||rect.left>=cells[1].getBoundingClientRect().left)return manual;
 const before=new Set([...document.querySelectorAll('input')].filter(visible));
 const initial=getOrder();
 if(!context()||!initial||initial.issues.length||initial.discount!==0||saleKey(initial)!==saleKey(order))return manual;
 cell.click();await wait(330);
 const field=document.activeElement;
 const loc=field?.getBoundingClientRect();
 if(!(field instanceof HTMLInputElement)||!visible(field)||!node.contains(field)||before.has(field)||field.disabled||field.readOnly||
    Math.abs(loc.top+loc.height/2-rect.top-rect.height/2)>25||Math.abs(loc.left+loc.width/2-rect.left-rect.width/2)>75||
    !['decimal','numeric'].includes(field.inputMode)&&field.type!=='number'&&field.getAttribute('role')!=='spinbutton'||
    C.num(field.value)!==0||!context()||!node.isConnected)return manual;
 Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(field,String(deal.rate).replace('.',field.type==='number'?'.':','));
 field.dispatchEvent(new Event('input',{bubbles:true}));
 if(field.isConnected&&context()){
  field.dispatchEvent(new Event('change',{bubbles:true}));
  if(field.isConnected&&document.activeElement===field)field.blur();
 }
 for(let n=0;n<18;n++){
  await wait(160);
  if(!context())break;
  const fresh=getOrder(),matches=fresh?.rows.filter(x=>x.code===r.code)||[],after=matches[0];
  if(!fresh||fresh.issues.length||fresh.discount!==0||matches.length!==1)continue;
  if(saleKey({rows:fresh.rows.filter(x=>x.code!==r.code)})!==original)break;
  if(after.qty===r.qty&&after.vat===r.vat&&Math.abs(after.bonus-deal.rate)<0.001&&Math.abs(after.gross/after.qty-deal.price)<=0.06){
   const diff=Math.abs(after.gross/after.qty-deal.target);
   return 'Bonificación verificada · '+rate+'.'+(diff>0.05?' Diferencia por redondeo de '+ars(diff)+' por kg o unidad.':'');
  }
 }
 return 'No pude confirmar el '+rate+'. Revisá el importe y Bonif. antes de continuar.';
}
async function addTip(code,client,original){
 if(adding||transferring||!code||!code.replace(/^@/,'').trim())return;
 const status=text=>{feedback={text,client,until:Date.now()+12000}};
 const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
 const same=()=>{
  const o=getOrder();
  if(!o||o.issues.length||customer()!==client||documentKind()!=='sale'||saleKey(o)!==original||transferring)throw Error('Cambió la venta. Revisá el detalle.');
  if(o.rows.some(r=>r.code===code))throw Error('El producto ya está en el detalle.');
 };
 let input,restore,clicked=false;
 const query=code.replace(/^@/,'');
 const type=value=>{
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,value);
  input.dispatchEvent(new Event('input',{bubbles:true}));
  input.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,key:value.slice(-1)}));
 };
 adding=true;
 try{
  same();
  if(settings.syncError||Date.now()-settings.syncedAt>=900000)throw Error('Actualizá la planilla antes de agregar.');
  status('Buscando '+query+'…');render();
  if(!productInput()){
   const toggle=[...document.querySelectorAll('label,[role=checkbox],.dx-checkbox,span')].find(e=>visible(e)&&C.norm(e.innerText)==='CODIGO DE BARRA');
   if(toggle){restore=toggle.closest('label,[role=checkbox],.dx-checkbox')||toggle;restore.click();await wait(400)}
  }
  same();input=productInput();
  if(!input||input.disabled||input.readOnly)throw Error('Abrí el buscador de productos de Dubix.');
  if(input.value.trim())throw Error('Terminá la búsqueda abierta en Dubix.');
  const options=()=>{
   const matches=new Set();
   for(const el of document.querySelectorAll('[role=option],.dx-list-item,li,div,span,td,p')){
    if(!el.isConnected||el.textContent.length>320||!visible(el)||el.closest('header,nav,button,[aria-disabled=true],[data-marcial-row-profit]'))continue;
    const t=C.norm(el.innerText);
    if(t!==C.norm(query)&&!(el.matches('[role=option],.dx-list-item,li')&&t.startsWith(C.norm(query)+' ')))continue;
    const option=el.closest('[role=option],.dx-list-item,li')||el;
    let parent=option;
    for(let n=0;n<5&&parent&&parent!==document.body;n++,parent=parent.parentElement){
     if(parent.innerText.length>450||/Nuevo producto|Nuevo servicio|Subtotal|Bonif\.|\[(kg|u)\]/i.test(parent.innerText))break;
     if(parent.innerText.includes('$')){matches.add(option);break}
     if(option!==el)break;
    }
   }
   return [...matches];
  };
  const before=new Set(options());
  input.click();input.focus();type(query);
  let choice;
  for(let n=0;n<30;n++){
   await wait(n?130:400);same();
   if(productInput()!==input||input.value!==query)throw Error('Cambió la búsqueda de productos.');
   const found=options().filter(o=>!before.has(o));
   if(found.length>1)throw Error('Varias coincidencias para '+query+'. Elegí el producto en Dubix.');
   if(found.length===1){choice=found[0];break}
  }
  if(!choice)throw Error('Sin coincidencia exacta para '+query+'. Revisá el producto en Dubix.');
  same();choice.scrollIntoView({block:'nearest'});
  if(!choice.isConnected||!visible(choice)||choice.closest('a,button,[role=button]'))throw Error('La opción cambió.');
  clicked=true;choice.click();
  for(let n=0;n<32;n++){
   await wait(140);
   const o=getOrder();
   if(!o||customer()!==client)throw Error('Cambió el comprobante. Revisá el detalle.');
   const rows=o.rows.filter(r=>r.code===code);
   if(rows.length===1&&!o.issues.length&&saleKey({rows:o.rows.filter(r=>r.code!==code)})===original){
    const outcome=await discountSuggestion(o,rows[0],client,original,wait);
    status(query+' agregado. '+(outcome?outcome+' ':'')+'Revisá '+(/\[kg\]/i.test(rows[0].el?.innerText||'')?'el peso':'la cantidad')+' y el precio.');return;
   }
  }
  throw Error('Revisá el detalle antes de repetir. No pude confirmar '+query+'.');
 }catch(e){status(e.message)}
 finally{
  if(documentKind()==='sale'&&customer()===client){
   if(!clicked&&input?.isConnected&&input.value===query&&document.activeElement===input){type('');input.blur()}
   if(restore?.isConnected&&productInput()&&!productInput().value)restore.click();
  }
  adding=false;render();
 }
}
function assistant(order,result,ready){
 const client=customer(),id='marcial.orders.'+GM_getValue(SHEET,'')+'|'+client;
 const history=client?GM_getValue(id,[]):[];
 const terms=ready?settings.terms||[]:[];
 const own=C.selectTerms(terms,client);
 const general=terms.filter(d=>d.client==='GENERAL').map(d=>({...d,code:d.sku||(d.raw?'@'+d.raw:'')}));
 const present=d=>order.rows.some(i=>C.matchesDeal(d,i.code));
 const check=!order.issues.length;
 const {alerts,tips,linked}=C.advise(check?result.items:[],ready?settings.catalog:{},own,history,order.ratio);
 const boxLines=[];
 if(check)for(const item of order.rows){
  const rules=general.filter(d=>C.matchesDeal(d,item.code));
  if(!rules.length||linked.some(d=>C.matchesDeal(d,item.code)))continue;
  const d=rules[0],x=C.boxes(d,item,settings.catalog);
  if(rules.length!==1||!x){alerts.push(d.name+' · verificar tamaño de caja');continue}
  if(!x.count){
   if(item.bonus>0)alerts.push(d.name+' · hay bonificación sin completar una caja de '+x.size);
   continue;
  }
  const split=x.loose?' Separá en dos renglones. '+x.units+' al '+d.rate+'% y '+x.loose+' sin bonificar.':'';
  const calcItem=result.items[order.rows.indexOf(item)];
  let preview='';
  if(calcItem&&result.complete&&item.bonus===0&&!order.ratio&&d.rate>0&&d.rate<100&&Number.isFinite(calcItem.revenue)&&x.units<=item.qty){
   const reduction=Math.round(calcItem.revenue*x.units/item.qty*d.rate)/100;
   const sale=result.revenue-reduction;
   preview='<details><summary>Simular bonificación</summary>Descuento '+ars(reduction)+'<br>Ganancia del comprobante '+ars(sale-result.cost)+' · '+pct(sale>0?(sale-result.cost)*100/sale:null)+'<div class="small">Solo simulación. No cambia Dubix.</div></details>';
  }
  boxLines.push('<div class="group"><b>'+esc(d.name)+'</b> · '+x.count+' caja'+(x.count===1?'':'s')+' de '+x.size+' · '+d.rate+'%'+
   '<div>'+x.units+' unidades bonificables'+(x.loose?' y '+x.loose+' sueltas':'')+'</div>'+split+preview+'</div>');
  if(x.loose&&item.bonus>0)alerts.push(d.name+' · revisá las unidades sueltas');
  else if(!x.loose&&item.bonus!==d.rate)alerts.push(d.name+' · revisar bonificación de caja del '+d.rate+'%');
  if(order.ratio>0)alerts.push(d.name+' · revisá también la bonificación general');
 }
 const line=d=>(present(d)?'<div class="small" style="color:#88cbff">En el comprobante'+(d.note?' · confirmar condición':'')+'</div>':'')+'<div class="row"><span>'+esc(d.name)+(d.note?' · '+esc(d.note):'')+'</span><b>'+ (d.rate>0?esc(d.rate)+'% ':'')+(d.price>0?ars(d.price):'')+'</b></div>';
 const block=(title,content)=>'<div class="group"><strong>'+title+'</strong>'+content+'</div>';
 const options=Object.entries({deals:'Acuerdos',tips:'Sugerencias',checks:'Control'}).map(([k,v])=>'<label><input type="checkbox" data-pref="'+k+'" '+(prefs[k]?'checked':'')+'>'+v+'</label>').join('');
 let html='<div class="opts">'+options+'</div>';
 if(linked.some(d=>d.pending&&present(d)))alerts.push('Confirmá qué productos incluye el acuerdo antes de bonificar');
 if(prefs.checks)html+=block('Control de errores',!check||!ready||result.missing.length?'<div>Control parcial. Revisá los avisos de arriba.</div>':'')+(alerts.length?'<div class="risk">'+alerts.map(esc).join('<br>')+'</div>':check&&ready&&result.complete?'<div class="green">Sin alertas en los controles disponibles</div>':'');
 if(prefs.deals)html+=block('Bonificaciones sugeridas · '+esc(own[0]?.client||client||'sin cliente identificado'),!ready||!settings.terms?'<div>Acuerdos sin verificar</div>':
 (own.length?linked.map(d=>line(d)+(!d.code?'<div class="small">Verificar producto a mano</div>':'')).join(''):client?'<div>Sin coincidencia exacta en la hoja</div>':'')+
 boxLines.join(''));
 if(prefs.tips)html+=block('Venta sugerida',(check&&tips.length?'<div class="small">El + aplica la bonificación si corresponde.</div>':'')+(!check?'Revisá los renglones':tips.length?tips.map(tipRow).join(''):'Sin sugerencias por ahora')+
 (feedback?.client===client&&feedback.until>Date.now()?'<div role="status" style="color:#b2f4df;margin:5px 0">'+esc(feedback.text)+'</div>':'')+
 (client?'<div class="small">'+history.length+' compras guardadas en este navegador</div>':'')+
 (client&&check&&result.complete?'<button id="remember">Guardar compra de '+esc(client)+'</button>':''));
 return {html,client,original:saleKey(order),save:()=>{
  if(client!==customer()||!client)return;
  const totals=new Map();
  for(const i of order.rows)totals.set(i.code,(totals.get(i.code)||0)+i.qty);
  const rows=[...totals].map(([code,qty])=>({code,qty}));
  if(JSON.stringify(history[0])===JSON.stringify(rows)&&!confirm('La última compra guardada es idéntica. ¿Es otra venta?'))return;
  if(confirm('¿Guardar esta compra confirmada de '+client+' para sugerencias locales? Solo se guardan códigos y cantidades asociados al cliente. No se emite nada en Dubix.')){
   GM_setValue(id,[rows,...GM_getValue(id,[])].slice(0,10));render();
  }
 }};
}

function render(){let order=getOrder();if(!order){selected=-1;if(host){host.style.display='none';if(last){shadow.querySelector('#body').replaceChildren();last=''}}removeBadges();return}if(!host){if(document.getElementById('marcial-profit-overlay'))return;make();}host.style.display='block';const result=C.calc(order.rows,settings.catalog||{},settings.basis,order.ratio);let stale=Date.now()-settings.syncedAt>15*60*1000;let issues=[...order.issues];if(result.missing.length)issues.push('Sin costo en la planilla. Se excluyen de la venta y la ganancia mostradas: '+result.items.filter(i=>!Number.isFinite(i.cost)).map(i=>i.code.replace(/^@/,'')+' · '+i.name+' ('+ars(i.gross*(1-order.ratio))+')').join(', '));if(stale)issues.push('Costos no actualizados en los últimos 15 minutos.');if(settings.syncError)issues.push('No se pudo sincronizar: '+settings.syncError);const usable=!order.issues.length&&!stale&&!settings.syncError;
const partial=usable&&!result.complete&&result.known>0;
const valid=usable&&result.known>0;
if(privateView)removeBadges();else showBadges(result.items,usable);
const eye=shadow.querySelector('#eye'),min=shadow.querySelector('#min');
eye.title=privateView?'Mostrar importes':'Ocultar importes';eye.setAttribute('aria-pressed',String(privateView));shadow.querySelector('#slash').style.display=privateView?'':'none';
min.textContent=collapsed?'+':'−';min.title=collapsed?'Expandir':'Minimizar';
const panel=privateView?{}:assistant(order,result,!stale&&!settings.syncError);
const tone=i=>C.status(i.profit,i.margin,settings.threshold),cls=valid?tone(result):'unknown';
const row=(label,v,c='')=>'<div class="row"><span>'+esc(label)+'</span><span class="amount '+c+'">'+esc(v)+'</span></div>';
const it=result.items[selected],low=usable&&prefs.checks?result.items.filter(i=>i.profit<0||Number.isFinite(i.margin)&&i.margin<10):[];
let html=privateView?'<div class="small">Modo privado · Importes ocultos</div>':'<div class="small">'+(partial?'<b class="orange">Ganancia parcial · '+result.known+'/'+order.rows.length+' renglones</b>':'Ganancia bruta · con IVA')+'</div><div class="value"><span class="big">'+(valid?ars(result.profit):'—')+'</span><span class="pill '+cls+'">'+(valid?pct(result.margin):'—')+'</span></div>';
if(!privateView&&!collapsed){
 if(valid&&!partial)html+='<div class="track '+cls+'"><i style="width:'+Math.min(100,Math.max(0,result.margin*10))+'%"></i></div>'+row('Objetivo 10%',result.profit<0?'Pérdida':result.margin>=10?'Alcanzado':'Revisar',cls);
 if(it&&usable&&!Number.isFinite(it.cost))html+='<div class="focus"><button id="closeLine" aria-label="Cerrar detalle">×</button><b>'+esc(it.name)+'</b><div>Falta el costo con IVA de '+esc(it.code)+' en la columna I. Actualizá tras completar la planilla.</div></div>';
 else if(it&&usable)html+='<div class="focus"><button id="closeLine" aria-label="Cerrar detalle">×</button><b>'+esc(it.name)+'</b>'+row('Costo',ars(it.cost))+row('Ganancia',ars(it.profit),tone(it))+row('Venta mínima al 10%¹',ars(Math.ceil(it.cost*100/.9)/100))+'<div class="small">¹ Total del renglón después de descuentos</div></div>';
 if(issues.length)html+='<div class="risk">'+issues.map(esc).join('<br>')+'</div>';
 if(!order.rows.length)html+='Agregá productos para calcular.';
 if(low.length)html+='<div class="risk">Margen bajo o pérdida · '+low.map(i=>esc(i.name)).join(', ')+'</div>';
 html+='<details><summary>Ver detalles · '+result.known+'/'+order.rows.length+' con costo</summary>'+row(partial?'Venta con costo conocido':'Venta de mercadería',valid?ars(result.revenue):'—')+row(partial?'Costo parcial':'Costo de mercadería',valid?ars(result.cost):'—')+result.items.map(i=>row(i.name,usable?ars(i.profit):'—',usable?tone(i):'unknown')).join('')+'</details>'+panel.html+
 '<div class="foot"><span class="small"><b class="'+(stale||settings.syncError?'orange':'green')+'">●</b> '+(settings.syncedAt?new Date(settings.syncedAt).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit'}):'Sin sincronizar')+' · Sheets</span><button id="config">Configurar</button><button id="sync">Actualizar</button></div>';
}
if(last!==html){const body=shadow.querySelector('#body'),open=[...body.querySelectorAll('details')].map(d=>d.open),scroll=body.scrollTop;body.innerHTML=html;body.querySelectorAll('details').forEach((d,i)=>d.open=!!open[i]);body.scrollTop=scroll;
const close=body.querySelector('#closeLine');if(close)close.onclick=()=>{selected=-1;render()};
if(body.querySelector('#sync')){
 for(const el of body.querySelectorAll('[data-pref]'))el.onchange=()=>{prefs[el.dataset.pref]=el.checked;GM_setValue('marcial.options',prefs);render()};
 
 shadow.querySelector('#sync').onclick=()=>sync(true);shadow.querySelector('#config').onclick=()=>{if(setSheet()){settings={...settings,catalog:{},syncedAt:0,syncError:''};sync(true)}};}last=html;fitWindow()}
 for(const b of shadow.querySelectorAll('[data-tip]'))b.onclick=e=>{
  e.stopPropagation();e.preventDefault();
  if(!e.isTrusted||b.disabled)return;
  const pick=b.parentElement.querySelector('select');
  if(pick&&!pick.value){pick.focus();try{pick.showPicker()}catch{}return}
  addTip(pick?pick.value:b.dataset.code,panel.client,panel.original);
 };
 const btn=shadow.querySelector('#remember');if(btn)btn.onclick=panel.save;
 if(host.style.left)host.style.left=Math.max(0,Math.min(parseFloat(host.style.left),innerWidth-host.offsetWidth))+"px";
 if(host.style.top)host.style.top=Math.max(0,Math.min(parseFloat(host.style.top),innerHeight-host.offsetHeight))+'px';
 if(Date.now()-lastSync>60000)sync(false)}


async function transfer(task){
 if(documentKind()==='purchase'||adding||transferring)return;
 transferring=true;
 const box=document.createElement('div');
 box.style.cssText='position:fixed;top:12px;right:18px;z-index:2147483645;width:320px;max-width:90vw';
 const root=box.attachShadow({mode:'open'});
 root.innerHTML='<style>:host{font:13px system-ui;color:#153059}@media print{:host{display:none!important}}section{background:white;border-radius:12px;box-shadow:0 5px 20px #1233;border:1px solid #abc;padding:12px;max-height:30vh;overflow:auto}button{float:right;cursor:pointer}p{margin:6px 0}</style><section><button type="button">Detener</button><strong>'+esc(task.label)+'</strong><p></p><div>'+task.lines.map(l=>'<p>'+esc(String(l.qty).replace('.',',')+' · '+l.name)+' <b>'+esc(l.note)+'</b></p>').join('')+'</div></section>';
 document.body.append(box);
 let stop=false,stage='Abriendo Ventas',scan=false;
 const report=s=>{root.querySelector('p').textContent=s};
 const warn=s=>{const p=root.querySelector('p');p.style.cssText='color:#863400;background:#fff1dc;padding:8px;border-radius:6px;font-weight:600';report(s)};
 root.querySelector('button').onclick=()=>{stop=true;box.remove()};
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 let onForm=false;
 const guard=()=>{const kind=documentKind();if(kind==='purchase'||onForm&&kind!=='sale'){stop=true;box.remove();throw Error('Fuera de Ventas')}};
 const pause=async ms=>{await wait(ms);guard();if(stop)throw Error('Detenido')};
 const until=async(fn,ms=9000)=>{
  const end=Date.now()+ms;
  while(Date.now()<end){if(stop)throw Error('Detenido');const v=fn();if(v)return v;await pause(150)}
  throw Error(stage);
 };
 const txt=(s,parent=document.body)=>[...parent.querySelectorAll('button,a,span,div,li,p,strong,b,small,label,h1,h2,h3,h4,td')].filter(el=>el.childElementCount<5&&el.textContent.length<180&&C.norm(el.textContent)===C.norm(s)&&visible(el)).reverse();
 const hit=e=>{
  const r=e.getBoundingClientRect();
  const top=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
  return top&&(e===top||e.contains(top)||top.contains(e));
 };
 const first=s=>exactText(s).find(hit);
 const tap=el=>{guard();
  const rect=el.getBoundingClientRect();
  for(const type of ['pointerover','mouseover','mouseenter','pointerdown','mousedown','pointerup','mouseup','click']){
   if(!el.isConnected)break;
   const E=type.startsWith('pointer')?PointerEvent:MouseEvent;
   el.dispatchEvent(new E(type,{bubbles:type!=='mouseenter',cancelable:true,clientX:rect.left+rect.width/2,clientY:rect.top+rect.height/2,button:0,buttons:type.endsWith('down')?1:0}));
  }
 };
 const exactText=s=>{
  const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT),res=[];
  let node;while(node=w.nextNode()){
   if(C.norm(node.textContent)!==C.norm(s))continue;
   const e=node.parentElement;
   if(visible(e)&&!e.closest('script,style')&&!/NUEVO (CLIENTE|PRODUCTO|SERVICIO)/.test(C.norm(e.innerText)))res.push(e);
  }
  return [...new Set([...res,...txt(s)])].filter((e,i,arr)=>!arr.some(m=>m!==e&&e.contains(m)));
 };
 const editor=()=>[...document.querySelectorAll('input')].find(e=>visible(e)&&/razón social|documento\/CUIT/i.test(e.placeholder||e.getAttribute('aria-label')||''));
 const scanToggle=()=>{
  const el=first('Código de barra')||first('Código de barras')||[...document.querySelectorAll('label,.dx-checkbox,[role=checkbox]')].find(e=>visible(e)&&/^CODIGO DE BARRAS?$/.test(C.norm(e.innerText)));
  return el?.closest('label,[role=checkbox],.dx-checkbox')||el;
 };
 const product=()=>productInput();
 const type=(el,value)=>{guard();
  el.click();el.focus();el.select();
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,String(value));
  el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new KeyboardEvent('keyup',{bubbles:true,key:String(value).slice(-1)}));
 };
 const step=s=>{stage=s;report(s+'…')};
 const clean=s=>C.norm(s).replace(/\s*\[(CUIT|CUIL|DNI|CDI|DOC)[^\]]*\]\s*$/,'').trim();
 try{
  step('Verificando catálogo y cantidades');
  await sync(true);
  guard();if(stop)return;
  if(settings.syncError||settings.catalogVersion!==7||Date.now()-settings.syncedAt>=900000)throw Error('No hay costos actualizados. Actualizá la planilla.');
  if(!Array.isArray(settings.terms))throw Error('No se pudieron verificar los acuerdos de clientes. Actualizá la planilla.');
  const preflight=validatePlan(task,settings.catalog);
  if(preflight.error)throw Error(preflight.error);
  step('Abriendo Ventas');
  await until(()=>editor()||first('Ventas'),18000);
  if(editor())throw Error('Ya hay un comprobante abierto. Se conservó sin cambios.');
  await pause(900);
  if(editor())throw Error('Ya hay un comprobante abierto.');
  const listing=()=>documentKind()!=='purchase'&&/comprobantes de venta/i.test(document.body.innerText);
  const salesMenu=()=>exactText('Comprobantes').find(e=>{
   let p=e;for(let i=0;i<7&&p&&p!==document.body;i++,p=p.parentElement){
    if(p.innerText?.length>650)break;
    if(/Presupuestos/i.test(p.innerText)&&/Recibos/i.test(p.innerText))return true;
   }
   return false;
  });
  for(let i=0;i<3&&!listing()&&!editor();i++){
   step('Abriendo Ventas '+(i+1));
   const nav=first('Ventas');
   if(!salesMenu()&&nav)tap(nav);
   await pause(500);
   const menu=salesMenu();
   if(menu){
    step('Seleccionando Comprobantes de Ventas');
    const r=menu.getBoundingClientRect(),target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    const el=target&&C.norm(target.innerText)==='COMPROBANTES'?target:menu;
    if(i===0)tap(el);else if(i===1)el.click();else (el.closest('a,button,[role=menuitem]')||el).click();
    await pause(1550);
   }
  }
  if(editor()||!listing())throw Error('No se pudo verificar el listado. No se cambió el comprobante.');
  {
  step('Buscando el botón Factura');
  const create=await until(()=>[...document.querySelectorAll('button,[role=button],.dx-button')].find(e=>visible(e)&&[e.innerText,e.getAttribute('aria-label'),e.title].some(t=>C.norm(t)==='FACTURA')));
  if(!listing()||editor())throw Error("Cambió la pantalla");tap(create);}
  step('Esperando el formulario vacío');
  const input=await until(editor);await pause(850);
  const empty=await until(()=>getOrder());
  if(!/Nueva Factura/i.test(document.body.innerText)||empty.rows.length||empty.total!==0||empty.issues.length||!['','CONSUMIDOR FINAL'].includes(clean(input.value)))throw Error('El comprobante ya tenía datos. No se modificó.');
  onForm=true;guard();
  const plan=validatePlan(task,settings.catalog);
  if(plan.error)throw Error(plan.error);
  const planned=plan.planned;
  step('Buscando el cliente '+task.client);
  const aliases=[...new Set([...(settings.terms||[]),...(settings.clientLinks||[])].filter(d=>d.client===C.norm(task.client)&&d.alias).map(d=>d.alias))];
  // El pedido sigue en memoria en esta pestaña. Solo se reanuda antes del primer renglón.
  const alias=aliases.length===1?aliases[0]:null;
  const lookup=alias||task.client;
  const originalUrl=location.href;
  const sameDraft=()=>{
   guard();
   const o=getOrder();
   if(stop||!box.isConnected||location.href!==originalUrl||!input.isConnected||editor()!==input||
      !/Nueva Factura/i.test(document.body.innerText)||!o||o.rows.length||o.total!==0||o.issues.length)
    throw Error('Cambió el comprobante. No se agregaron productos.');
  };
  const menuOpen=()=>input.getAttribute('aria-expanded')==='true'||!!input.closest('[aria-expanded=true]')||
   /\+\s*Nuevo cliente/i.test(document.body.innerText);
  const validName=value=>!!clean(value)&&!/^CONSUMIDOR FINAL\b/.test(clean(value));
  async function automaticClient(){
   if(aliases.length>1)return false;
   type(input,lookup);await pause(800);
   const search=()=>{
    const filter=e=>!e.closest('header,nav,button')&&!/NUEVO CLIENTE/i.test(e.innerText);
    const candidates=[...document.querySelectorAll('div,span,p,li,td,[role=option]')].filter(e=>{
     if(e.textContent.length>220||!visible(e)||!filter(e))return false;
     const t=C.norm(e.innerText);
     const name=t.split(/\s*(?:CUIT|CUIL|DNI)\s*/)[0].trim();return /(?:CUIT|CUIL|DNI)\s*[\d-]/.test(t)&&(name===C.norm(lookup)||name.endsWith(' '+C.norm(lookup)));
    });
    const unique=candidates.filter(n=>!candidates.some(m=>n!==m&&n.contains(m)));
    if(unique.length)return unique.length===1&&unique[0];
    const exact=exactText(lookup).filter(n=>{
     if(!filter(n))return false;
     for(let p=n,i=0;i<4&&p;i++,p=p.parentElement){
      if(/NUEVO CLIENTE/i.test(p.innerText)&&C.norm(p.innerText).startsWith('+ NUEVO CLIENTE'))return false;
      if(/CUIT|CUIL|DNI/.test(p.innerText)||p.matches('[role=option],.dx-list-item'))return true;
     }
     return false;
    });
    return exact.length===1&&exact[0];
   };
   let option;
   for(let n=0;n<27;n++){
    if(C.norm(input.value)!==C.norm(lookup))return false;
    option=search();if(option)break;
    await pause(150);
   }
   sameDraft();
   if(!option||!option.isConnected)return false;
   const item=option.closest('[role=option],.dx-list-item')||option;
   const identity=C.norm(item.innerText);
   tap(item);await pause(650);
   const name=clean(input.value);
   return !menuOpen()&&validName(input.value)&&
    (alias?name===alias:name===C.norm(task.client)||identity===name||identity.startsWith(name+' '));
  }
  async function chooseCustomer(){
   sameDraft();
   warn('Precarga en pausa. Elegí el cliente correcto en Dubix y revisá su nombre antes de reanudar.');
   const panel=document.createElement('div');
   panel.style.cssText='padding:0 0 10px;border-bottom:1px solid #dae4ed';
   const info=document.createElement('div'),resume=document.createElement('button');
   info.style.cssText='overflow-wrap:anywhere;margin:6px 0 10px;line-height:1.4';
   resume.type='button';resume.textContent='Reanudar';
   resume.style.cssText='float:none;width:100%;padding:9px;border:none;border-radius:9px;background:#12385d;color:white;font-weight:600';
   panel.append(info,resume);root.querySelector('p').after(panel);
   const section=root.querySelector('section');section.style.maxHeight='min(420px,80vh)';section.scrollTop=0;
   let accepted='',picked='',shown='';
   const remember=e=>{
    if(!e.isTrusted)return;
    if(e.type==='input'){if(e.target===input)picked='';return}
    const option=e.target.closest?.('[role=option],.dx-list-item,.ng-option,.ant-select-item-option');
    if(option&&!option.closest('nav,header')&&!/nuevo cliente/i.test(option.innerText))
     picked=C.norm(option.innerText).split(/\s*[\[(]?(?:CUIT|CUIL|DNI|CDI|DOC)\b/)[0].trim();
   };
   const candidate=()=>{
    const value=C.norm(input.value);
    const identified=/\[(?:CUIT|CUIL|DNI|CDI|DOC)\b[^\]]*\d[^\]]*\]$/.test(value);
    return validName(value)&&!menuOpen()&&
     (identified||picked===clean(value))?value:'';
   };
   document.addEventListener('input',remember,true);
   document.addEventListener('pointerdown',remember,true);
   document.addEventListener('click',remember,true);
   resume.onclick=e=>{
    if(!e.isTrusted||resume.disabled||!shown||candidate()!==shown)return;
    accepted=shown;resume.disabled=true;
   };
   try{
    while(true){
     sameDraft();
     shown=candidate();
     info.textContent=shown?'Cliente elegido en Dubix · '+input.value.trim():'Seleccioná un cliente de la lista de Dubix. Escribir el nombre solo no alcanza.';
     resume.disabled=!shown;resume.style.opacity=shown?'1':'.48';
     await pause(250);
     if(!accepted)continue;
     await pause(500);sameDraft();
     if(candidate()!==accepted){accepted='';continue}
     if(Date.now()-settings.syncedAt>=900000){
      await sync(true);sameDraft();
      if(settings.syncError||Date.now()-settings.syncedAt>=900000||!Array.isArray(settings.terms))throw Error('Actualizá la planilla antes de continuar.');
      const refreshed=validatePlan(task,settings.catalog);
      if(refreshed.error||JSON.stringify(refreshed.planned)!==JSON.stringify(planned))throw Error('Cambió el catálogo. Volvé a abrir el pedido.');
      if(candidate()!==accepted){accepted='';continue}
     }
     return;
    }
   }finally{
    document.removeEventListener('input',remember,true);
    document.removeEventListener('pointerdown',remember,true);
    document.removeEventListener('click',remember,true);
    panel.remove();section.style.maxHeight='';root.querySelector('p').style.cssText='';
   }
  }
  if(!await automaticClient())await chooseCustomer();
  sameDraft();
  const confirmedCustomer=C.norm(input.value);
  const confirmedForm=input.closest?.('form');
  const sameClientField=()=>!!(confirmedForm?.isConnected&&editor()&&confirmedForm.contains(editor())&&sameCustomer()&&/\[(CUIT|CUIL|DNI|CDI|DOC)/.test(confirmedCustomer));
  const sameCustomer=()=>C.norm(editor()?.value)===confirmedCustomer;
  // Solo durante la precarga de una venta nueva, después de que Dubix aplica los datos del cliente.
  const defaults=[
   {label:/^PUNTO (?:DE )?VENTA$/,title:'Punto de venta',target:'manual (00099)',match:/^MANUAL\s*\(\s*00099\s*\)$/},
   {label:/^CONDICION DE VENTA$/,title:'Condición de venta',target:'Cuenta corriente',match:/^CUENTA CORRIENTE$/}
  ];
  const labelKey=t=>C.norm(t).replace(/[\s:*]+$/,'');
  const controlSelector='select,.dx-selectbox,.dx-dropdowneditor,.ng-select,.ant-select,.p-dropdown,[role=combobox],button[aria-haspopup=listbox],input:not([type=hidden])';
  const fieldFor=spec=>{
   const find=els=>{
    const list=[...new Set(els.filter(visible).map(x=>x.closest('.dx-selectbox,.dx-dropdowneditor,.ng-select,.ant-select,.p-dropdown')||x.closest('[role=combobox]')||x))];
    return list.length===1?list[0]:null;
   };
   const fields=[...document.querySelectorAll(controlSelector)].filter(visible);
   const direct=fields.filter(x=>[x.getAttribute('aria-label'),...[...(x.labels||[])].map(l=>l.innerText)].some(t=>t&&spec.label.test(labelKey(t))));
   if(direct.length)return find(direct);
   const labels=[...document.querySelectorAll('label,div,span,p,strong')].filter(x=>x.textContent.length<45&&visible(x)&&spec.label.test(labelKey(x.textContent)));
   const inner=labels.filter(x=>!labels.some(y=>x!==y&&x.contains(y)));
   if(inner.length!==1)return null;
   for(let n=inner[0],i=0;n&&n!==document.body&&i<5;n=n.parentElement,i++){
    const inside=fields.filter(f=>n.contains(f));
    if(inside.length)return find(inside);
   }
  };
  const matchesField=spec=>{
   const el=fieldFor(spec);
   if(!el)return false;
   const value=el.tagName==='SELECT'?el.selectedOptions[0]?.textContent:
    el.matches('input')?el.value:el.querySelector('input:not([type=hidden])')?.value||el.getAttribute('aria-valuetext')||el.querySelector('.ng-value-label,.ant-select-selection-item,.p-dropdown-label')?.innerText||el.innerText;
   return spec.match.test(C.norm(value));
  };
  const ensureClient=()=>{
   guard();
   if(stop||!sameCustomer()||getOrder()?.rows.length!==0)throw Error('Cambió el cliente o el comprobante.');
  };
  const options=()=>[...document.querySelectorAll('[role=option],.dx-list-item,.dropdown-item,.ng-option,.ant-select-item-option,[role=listbox] li,.dx-list-item-content')].filter(visible);
  async function preset(spec){
   step('Seleccionando '+spec.target);
   ensureClient();
   if(matchesField(spec))return;
   const field=fieldFor(spec);
   if(!field||field.disabled||field.matches('[aria-disabled=true],.dx-state-disabled'))return;
   if(field.tagName==='SELECT'){
    const choices=[...field.options].filter(o=>!o.disabled&&!o.closest('optgroup[disabled]')&&spec.match.test(C.norm(o.textContent)));
    if(choices.length!==1)return;
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,'value').set.call(field,choices[0].value);
    field.dispatchEvent(new Event('input',{bubbles:true}));
    field.dispatchEvent(new Event('change',{bubbles:true}));
   }else{
    const before=new Set(options());
    const trigger=field.querySelector('.dx-dropdowneditor-button,.ng-arrow-wrapper,.ant-select-selector,.p-dropdown-trigger,[aria-haspopup=listbox]')||field;
    if(!trigger.matches('.dx-dropdowneditor-button,.ng-arrow-wrapper,.ant-select-selector,.p-dropdown-trigger,[role=combobox],[aria-haspopup=listbox],.dx-selectbox,.dx-dropdowneditor,input[readonly]'))return;
    tap(trigger);
    let choice;
    for(let i=0;i<18;i++){
     await pause(125);
     const open=options().filter(o=>!before.has(o)&&!o.closest('[aria-disabled=true],.dx-state-disabled')&&spec.match.test(C.norm(o.innerText)));
     const distinct=open.filter(o=>!open.some(other=>other!==o&&other.contains(o)));
     if(distinct.length>1)break;
     if(distinct.length===1){choice=distinct[0];break}
    }
    ensureClient();
    if(!choice){
     if(trigger.isConnected&&(field.matches('[aria-expanded=true]')||field.querySelector('[aria-expanded=true]')||options().some(o=>!before.has(o))))tap(trigger);
     await pause(200);return;
    }
    choice.scrollIntoView({block:'nearest'});
    if(!choice.isConnected||!hit(choice))throw Error('Revisá '+spec.title+' antes de continuar.');
    tap(choice);
   }
   await pause(450);
   ensureClient();
  }
  for(const spec of defaults)await preset(spec);
  ensureClient();
  if(planned.length&&!product()&&scanToggle()){scanToggle().click();scan=true;await pause(500)}
  const loaded=[],pendingItems=plan.pending.slice(),checkRows=[];
  const sheetAtStart=GM_getValue(SHEET,'');
  const formGuard=()=>{
   guard();
   if(stop||!box.isConnected)throw Error('Carga cancelada.');
   if(location.href!==originalUrl||(!input.isConnected&&!sameClientField()))throw Error('Cambió la pantalla de venta. No se continuará en otra ficha.');
   if(!sameCustomer())throw Error('El cliente de Dubix ya no coincide con el que confirmaste.');
   if(GM_getValue(SHEET,'')!==sheetAtStart)throw Error('Cambió la planilla de costos.');
  };
  const draft=()=>{
   formGuard();
   const o=getOrder();
   if(!o)throw Error('No se encontró el detalle de la venta.');
   if(o.issues.length)throw Error(o.issues.join(' '));
   return o;
  };
  async function settled(){
   for(let n=0;n<18;n++){
    formGuard();
    const o=getOrder();
    if(o&&!o.issues.length)return o;
    await pause(180);
   }
   return draft();
  }
  async function waitForDetail(){
   try{return await settled()}catch(err){
    formGuard();
    warn('Precarga en pausa. '+err.message+' Terminá de editar el renglón y tocá Reanudar.');
    const button=document.createElement('button');
    button.type='button';button.textContent='Reanudar';button.style.cssText='float:none;background:#103457;color:white;border:0;border-radius:8px;padding:9px 14px';
    root.querySelector('p').after(button);
    let retry=false;
    button.onclick=e=>{if(e.isTrusted)retry=true};
    try{
     while(true){
      await pause(250);formGuard();
      if(!retry)continue;
      retry=false;
      try{return draft()}catch(e){formGuard();warn('Todavía no puedo verificar el detalle. '+e.message)}
     }
    }finally{button.remove()}
   }
  }
  async function addOne(line){
   const before=await settled(),key=saleKey(before),i=before.rows.length;
   if(before.rows.some(r=>r.code===line.code))return 'El código ya figura en el detalle.';
   const unchanged=()=>{if(saleKey(draft())!==key)throw Error('Cambió el detalle de la venta.')};
   const added=()=>{
    const o=draft();
    if(o.rows.length!==i+1||saleKey({rows:o.rows.filter(r=>r.code!==line.code)})!==key)throw Error('Revisá los renglones del comprobante.');
    return o.rows.find(r=>r.code===line.code);
   };
   step('Buscando '+line.name);
   let field=product();
   for(let n=0;!field&&n<15;n++){await pause(160);field=product()}
   if(!field){unchanged();return 'No se encontró el buscador de productos. Desactivá Código de barra y reintentá.';}
   unchanged();
   if(field.value.trim())return 'Terminá la búsqueda abierta y reintentá.';
   type(field,line.query);await pause(700);
   const lookupProduct=()=>{
    const matches=exactText(line.code.replace(/^@/,'')).filter(e=>{
     if(e.closest('header,nav,button,[data-marcial-row-profit]'))return false;
     for(let p=e,n=0;p&&n<6;p=p.parentElement,n++){
      if(p.innerText.length>450||/Nuevo producto|Nuevo servicio/i.test(p.innerText))return false;
      if(p.innerText.includes("$")&&C.norm(p.innerText).includes(C.norm(line.query)))return true;
     }
     return false;
    });
    if(matches.length)return matches.length===1&&matches[0];
    if(line.code.startsWith('@'))return false;
    const entries=[...document.querySelectorAll('li,div,span,[role=option]')].filter(e=>e.textContent.length<200&&visible(e)&&e.innerText.includes("$")&&C.norm(e.innerText).includes(C.norm(line.query))&&C.norm(e.innerText).split(' ').includes(line.code)&&!/Nuevo producto/i.test(e.innerText));
    const opts=entries.filter(e=>!entries.some(m=>m!==e&&e.contains(m)));return opts.length===1&&opts[0];
   };
   let found;
   for(let n=0;n<24;n++){
    if(!sameCustomer())throw Error('Cambió el cliente.');
    found=lookupProduct();if(found)break;
    await pause(150);
   }
   if(!found){
    if(product()!==field||C.norm(field.value)!==C.norm(line.query))throw Error('Cambió la búsqueda de productos.');
    type(field,'');field.blur();await pause(250);unchanged();
    return 'Dubix no devolvió una coincidencia única para '+line.code+'.';
   }
   unchanged();
   if(!found.isConnected||field!==product()||C.norm(field.value)!==C.norm(line.query))throw Error('Cambió la búsqueda de productos.');
   tap(found.closest('[role=option],.dx-list-item')||found);
   // En edición Dubix sustituye el código y la cantidad por campos.
   const codeLabel=C.norm(line.code.replace(/^@/,''));
   const codeField=()=>[...document.querySelectorAll('input')].find(e=>e!==product()&&C.norm(e.value)===codeLabel&&visible(e));
   const finishEdit=async()=>{
    formGuard();
    const heading=exactText('General').find(e=>!e.closest('button,a,[role=button],label')&&C.norm(e.innerText)==='GENERAL');
    if(heading)tap(heading);
    await pause(350);
   };
   step('Verificando '+line.code);
   let row;
   for(let n=0;n<34;n++){
    if(!sameCustomer())throw Error('Cambió el cliente.');
    row=findRows().find(r=>r.code===line.code);
    if(row)break;
    if(n===4&&codeField())await finishEdit();
    await pause(150);
   }
   if(!row){
    unchanged();
    if(field.isConnected&&field.value&&C.norm(field.value)===C.norm(line.query)){type(field,'');field.blur();await pause(300)}
    unchanged();return 'Dubix no confirmó el renglón. Revisá el detalle antes de vincular.';
   }
   await until(()=>{const o=getOrder();return o&&!o.issues.length&&o.rows.length===i+1},3500);
   added();
   try{
   if(line.expectedName&&C.norm(row.rawName)!==C.norm(line.expectedName))throw Error('Cambió la descripción del producto.');
   const qtyNode=()=>[...row.el.querySelectorAll('span,div,td,p')].find(n=>qtyRe.test(n.innerText||'')&&visible(n));
   const q=qtyNode()||['kg','u','un','caja'].flatMap(u=>exactText(row.qty+' ['+u+']')).find(e=>row.el.contains(e));
   const measureText=(q?.innerText||row.el.innerText).trim();
   const measures=[...measureText.matchAll(/(?:^|\s)[\d.,]+\s*\[\s*([^\]]+?)\s*\]/gi)];
   if(measures.length!==1)throw Error('No se pudo leer la medida de Dubix.');
   const measure=measures[0][1].toLowerCase();
   const kg=/^(kg|kgs|kilos?|kilogramos?)$/.test(measure);
   const units=/^(u|un|und|unid|unidad|unidades)\.?$/.test(measure);
   const boxes=/^(caja|cajas|cj)\.?$/.test(measure);
   if(!kg&&!units&&!boxes)throw Error('Medida de Dubix pendiente de revisión ['+measure+'].');
   const src=line.source||line,origin=src.unit,ordered=src.orderQty??src.qty;
   const byBox=/^cajas?$/i.test(origin);
   async function openQty(row,q){
    if(!q)throw Error(stage);
    const pos=q.getBoundingClientRect(),rowTop=pos.top,rowLeft=pos.left+(pos.width||0)/2;
    tap(q);await pause(350);
    const active=await until(()=>{
     const candidates=[...document.querySelectorAll('input')].filter(e=>visible(e)&&(e.inputMode==='decimal'||e.inputMode==='numeric'||e.role==='spinbutton'||e.getAttribute('role')==='spinbutton'||e.type==='number')&&Math.abs(e.getBoundingClientRect().top-rowTop)<50&&Math.abs(e.getBoundingClientRect().left-rowLeft)<140&&C.num(e.value)===row.qty);
     const aligned=candidates.filter(e=>{
      const r=e.getBoundingClientRect();
      return rowLeft>=r.left-10&&rowLeft<=r.left+(r.width||0)+10;
     });
     return aligned.length===1?aligned[0]:candidates.length===1&&candidates[0];
    },2500);
    // Durante la edición, la cantidad deja de ser texto y el subtotal puede ser transitorio.
    formGuard();
    const codeInput=codeField();
    let sameRow=row.el.isConnected&&row.el.contains(active)&&C.norm(row.el.innerText).includes(codeLabel);
    if(codeInput){
     sameRow=false;
     for(let p=active.parentElement;p&&p!==document.body;p=p.parentElement){
      if(!p.contains(codeInput))continue;
      const nums=[...p.querySelectorAll('input')].filter(e=>visible(e)&&(e.type==='number'||e.getAttribute('role')==='spinbutton'||e.inputMode==='decimal'||e.inputMode==='numeric'));
      sameRow=nums[0]===active&&Math.abs(codeInput.getBoundingClientRect().top-active.getBoundingClientRect().top)<35;
      break;
     }
    }
    if(!active.isConnected||active.disabled||active.readOnly||!sameRow)throw Error('No se confirmó el editor de cantidad.');
    return active;
   }
   if(src.missingKg){
    if(!kg)throw Error('Falta peso, pero la medida es ['+measure+']. Revisá la cantidad.');
    const initial=row.qty;
    line.amount=null;line.qty=null;line.unit=measure;
    line.reviewMessage=line.name+' · falta completar el peso real en Dubix.';
    line.clearWeight=async keepOpen=>{
     formGuard();
     const matches=findRows().filter(r=>r.code===line.code);
     if(matches.length!==1||matches[0].qty!==initial)throw Error('El renglón cambió.');
     const current=matches[0];
     const cell=[...current.el.querySelectorAll('span,div,td,p')].find(n=>visible(n)&&qtyRe.test(n.innerText||'')&&/\[\s*(kg|kgs|kilos?|kilogramos?)\s*\]/i.test(n.innerText));
     if(!cell)throw Error('No se pudo verificar el campo de kilos.');
     const active=await openQty(current,cell);
     formGuard();
     if(C.num(active.value)!==initial)throw Error('Cambió el valor del campo.');
     type(active,'');await pause(240);formGuard();
     if(!active.isConnected||active.value.trim())throw Error('Dubix asignó un valor automático.');
     if(keepOpen){
      active.focus();
      return;
     }
     active.dispatchEvent(new Event('change',{bubbles:true}));active.blur();await pause(350);
     if(codeField())await finishEdit();
     if(findRows().some(r=>r.code===line.code&&r.qty!=null))throw Error('Dubix repuso una cantidad al salir del campo.');
    };
    return;
   }
   let amount=line.qty;
   if(src.manualKg&&!kg)throw Error('Ingresaste kilos y Dubix usa ['+measure+']. Revisá la cantidad a mano.');
   if(!src.entered){
    if(kg){
     if(src.savedValue>0)amount=src.savedValue;
     else if(!/^(kg|kilos?)$/i.test(origin))throw Error('Falta el peso para Dubix [kg].');
    }else if(boxes){
     if(!byBox)throw Error('Verificá la cantidad de cajas en Dubix.');
     amount=ordered;
    }else if(byBox){
     const pack=C.norm(row.rawName).match(/(\d+)\s*(?:U(?:NIDADES)?(?:\s*X\s*CAJA)?|X\s*CAJA)\)?$/);
     const total=pack?Number(pack[1])*ordered:src.expectedUnits;
     if(!total||src.expectedUnits&&src.expectedUnits!==total)throw Error('Revisá las unidades por caja en Dubix.');
     amount=total;
    }else if(/^(kg|kilos?|horma|sin confirmar)$/i.test(origin)){
     throw Error('Falta la cantidad de unidades en Dubix.');
    }else amount=ordered;
   }
   if(!(amount>0&&amount<=10000)||(!kg&&!Number.isInteger(amount)))throw Error('Revisá el valor para ['+measure+'] en Dubix.');
   line.amount=amount;line.unit=measure;line.qty=amount;
   if(amount!==src.qty)line.converted='Verificá '+line.name+' · '+String(amount).replace('.',',')+' ['+measure+'] en Dubix.';
   if(row.qty!==line.amount){
    step('Cargando cantidad de '+line.name);
    const active=await openQty(row,q);
    type(active,String(line.amount).replace('.',active.type==='number'?'.':','));await pause(300);
    formGuard();
    if(active.isConnected){active.dispatchEvent(new Event('change',{bubbles:true}));active.blur()}
    await pause(180);
    if(codeField()||active.isConnected&&visible(active)&&active.parentElement)await finishEdit();
    await pause(420);
   }
   step('Verificando cantidad de '+line.name);
   await until(()=>getOrder()?.rows.some(r=>r.code===line.code&&Math.abs(r.qty-line.amount)<0.00001),4000);
   }catch(e){
    if(codeField())await finishEdit();
    await settled();const actual=added();
    if(!actual||product()?.value.trim()||document.activeElement?.matches('input[type=number],[role=spinbutton]'))throw e;
    if(/^(kg|kgs|kilos?|kilogramos?)$/i.test(line.unit)&&Math.abs(actual.qty-line.amount)<0.00501&&Math.abs(actual.qty-line.amount)>0.00001){
     line.reviewMessage=line.name+' · Dubix muestra '+String(actual.qty).replace('.',',')+' kg. Ingresado '+String(line.amount).replace('.',',')+' kg. Revisá el redondeo.';
     return;
    }
    line.reviewMessage='Revisión manual · '+line.code+' '+line.name+' ya está en el detalle. '+e.message+' Verificá el valor antes de emitir.';
   }
   added();
  }
  for(const line of planned){
   let reason;
   const beforeKey=saleKey(await waitForDetail());
   try{reason=await addOne(line)}
   catch(err){
    const recovered=await waitForDetail();
    if(saleKey(recovered)!==beforeKey){
     const current=recovered.rows.filter(r=>r.code===line.code);
     if(current.length!==1||saleKey({rows:recovered.rows.filter(r=>r.code!==line.code)})!==beforeKey)throw err;
     line.reviewMessage='Ya agregado · '+line.name+'. Verificá el valor y la medida en Dubix.';
    }else
    reason='No se pudo agregar. Revisá el buscador o cambiá el producto.';
   }
   if(reason)pendingItems.push({source:line.source,reason});
   else{
    loaded.push(line);
    const choice=line.source.override;
    if(choice?.remember&&!line.reviewMessage&&choice.code===line.code){
     GM_setValue(linkKey(line.source),{code:choice.code,name:choice.name,group:choice.group});
    }
    if(line.reviewMessage)checkRows.push(line.reviewMessage);
   }
  }
  const finalOrder=await waitForDetail();
  if(finalOrder.rows.length!==loaded.length||!loaded.every(l=>finalOrder.rows.some(r=>r.code===l.code&&(l.reviewMessage||l.weight||Math.abs(r.qty-l.amount)<0.00001))))throw Error('Revisá las cantidades cargadas.');
  const blanks=loaded.filter(l=>l.clearWeight);
  const blankWarnings=[];
  if(blanks.length&&scan&&product()&&scanToggle()){scanToggle().click();scan=false;await pause(400)}
  for(const [index,line] of blanks.entries()){
   try{await line.clearWeight(index===blanks.length-1)}
   catch(err){blankWarnings.push(line.name+' · '+err.message+' Revisá el valor automático de Dubix antes de emitir.')}
  }
  const warnings=blankWarnings.concat(checkRows).concat(loaded.filter(l=>l.converted&&!l.reviewMessage).map(l=>l.converted));
  for(const spec of defaults)if(!matchesField(spec))warnings.push('Revisá '+spec.title+' · se esperaba '+spec.target);
  const pending=loaded.filter(l=>l.weight||l.requested&&!l.countedPack);
  if(pending.length)warnings.unshift('Peso pendiente de revisión. Verificá los kg reales de '+pending.map(l=>l.name+(l.requested?' (cantidad pedida)':' (valor provisional de Dubix)')).join(', '));
  const summary=(loaded.length-checkRows.length)+' de '+task.lines.length+' verificados en la precarga. Sin bonificación automática en la precarga. ';
  if(warnings.length)warn(summary+warnings.join(' · '));
  else report(summary+'Revisá los pesos y precios antes de emitir.');
  if(pendingItems.length){
   const section=root.querySelector('section');
   section.style.maxHeight='min(72vh,580px)';section.scrollTop=0;
   const list=document.createElement('div');root.querySelector('p').after(list);
   const heading=document.createElement('strong');list.append(heading);
   let left=pendingItems.length;
   const update=()=>heading.textContent=left?'Pendientes · '+left+' de '+task.lines.length:'Sin pendientes de vinculación';
   update();
   const el=(parent,tag,text,style='')=>{
    const x=document.createElement(tag);x.textContent=text;x.style.cssText=style;
    if(tag==='button')x.type='button';
    parent.append(x);return x;
   };
   const btnCss='float:none;border:0;border-radius:8px;padding:8px 10px;font:600 12px system-ui;margin:4px 4px 0 0;';
   const control='box-sizing:border-box;width:100%;padding:7px;margin:4px 0;border:1px solid #b6c6d8;border-radius:7px;background:white;color:#102f55';
   const catalog=Object.values(settings.catalog).filter(p=>p.name&&p.code&&!p.ambiguous);
   for(const {source,reason} of pendingItems){
    const card=el(list,'div','','border-top:1px solid #dae4ed;margin-top:9px;padding:10px 0;line-height:1.4');
    el(card,'b',source.name);
    el(card,'div',[source.missingKg?'Peso pendiente':source.dubixMeasure?'Valor para Dubix · '+source.qty:source.measure||source.qty+' '+source.unit,source.note].filter(Boolean).join(' · '));
    const msg=el(card,'div',reason,'color:#93470a;margin:4px 0');
    const link=el(card,'button','Vincular o cambiar',btnCss+'background:#12385d;color:white');
    const manual=el(card,'button','Cargar a mano',btnCss+'background:#e7eff8;color:#173b64');
    const area=el(card,'div','');area.hidden=true;
    const search=el(area,'input','',control);search.placeholder='Nombre, marca o código de Dubix';
    const select=el(area,'select','',control);select.setAttribute('aria-label','Producto de Dubix para '+source.name);
    const hint=el(area,'div','','font-size:12px;color:#385673');
    const save=el(area,'button','Vincular y agregar',btnCss+'background:#006957;color:white');
    const selectedProduct=()=>catalog.find(p=>p.code===select.value);
    function preview(){
     const p=selectedProduct(),mapped=p&&linkedLine(source,p);
     const exists=p&&getOrder()?.rows.some(r=>r.code===p.code);
     save.disabled=!mapped;save.style.opacity=mapped?'1':'.5';
     save.textContent=exists?'Vincular sin duplicar':'Vincular y agregar';
     hint.textContent=!p?'Se recordará en este navegador.':!mapped?'No se puede verificar la cantidad o la caja. Cargalo a mano.':
      p.code+' · '+p.name+(exists?' · Ya está en el detalle. Revisá su cantidad.':source.missingKg?' · Peso pendiente':' · Cantidad prevista '+mapped.amount)+(source.missingKg?'':' · Se recordará en este navegador.');
    }
    function filter(){
     for(const row of getOrder()?.rows||[]){
      if(/^PROD-\d+$/.test(row.code)&&row.rawName&&!catalog.some(p=>p.code===row.code)&&!settings.catalog[row.code])
       catalog.push({code:row.code,name:row.rawName,fromDetail:true});
     }
     const words=C.norm(search.value).split(' ').filter(Boolean);
     const found=catalog.filter(p=>words.every(w=>C.norm([p.code,p.name,p.group].join(' ')).includes(w)));
     select.replaceChildren(new Option(found.length?'Elegí el producto correcto':'Sin coincidencias · podés cargarlo a mano',''));
     for(const p of found.slice(0,100))select.add(new Option([p.code,p.group,p.name].filter(Boolean).join(' · '),p.code));
     preview();
    }
    link.onclick=()=>{area.hidden=!area.hidden;if(!area.hidden){filter();search.focus()}};
    manual.onclick=()=>{
     if(transferring||stop||(!input.isConnected&&!sameClientField())||location.href!==originalUrl||!sameCustomer()||documentKind()!=='sale')return;
     area.hidden=true;msg.textContent='Pendiente manual · agregalo en el detalle de Dubix.';
     link.textContent='Vincular o cambiar';manual.hidden=true;
     if(!product()&&sameCustomer()&&documentKind()==='sale')scanToggle()?.click();
     if(sameCustomer()&&documentKind()==='sale')product()?.focus();
    };
    search.oninput=filter;select.onchange=preview;
    if(source.manualOnly&&source.weightInput!==undefined){link.hidden=true;continue}
    const suggested=validatePlan({lines:[{...source,manualOnly:false}]},settings.catalog).planned?.[0];
    if(suggested){
     const retry=el(card,'button','Reintentar '+suggested.code,btnCss+'background:#e8f1fc;color:#173b64');
     retry.onclick=e=>{
      if(!e.isTrusted||transferring||adding||stop||search.disabled)return;
      area.hidden=false;search.value=suggested.code;filter();select.value=suggested.code;preview();
      if(!save.disabled)return save.onclick(e,true);
     };
    }
    search.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();e.stopPropagation()};
    save.onclick=async (e,retryOnly=false)=>{
     if(!e.isTrusted||save.disabled||transferring||adding||stop)return;
     const p=selectedProduct(),line=retryOnly&&p?{...suggested,query:p.code.replace(/^@/,'')}:p&&linkedLine(source,p);
     if(!line)return;
     transferring=true;save.disabled=true;search.disabled=true;select.disabled=true;link.disabled=true;
     const previous=root.querySelector('p').textContent;
     let toggleBack=false;
     try{
      const o=draft();
      if(Date.now()-settings.syncedAt>=900000||settings.syncError)throw Error('Actualizá la planilla antes de vincular.');
      const existing=o.rows.filter(r=>r.code===p.code);
      if(existing.length>1)throw Error('Hay varios renglones con ese código. Revisalos a mano.');
      if(existing.length){
       if(!confirm('¿Vincular '+source.name+' con '+p.code+' · '+existing[0].rawName+' que ya está en Dubix? No se sumarán cantidades. Revisá el total manualmente.'))return;
      }else{
       if(!product()&&scanToggle()){scanToggle().click();toggleBack=true;await pause(450)}
       if(source.missingKg)line.source=source;
       const issue=await addOne(line);
       if(issue)throw Error(issue);
      }
      const rows=draft().rows.filter(r=>r.code===p.code);
      if(rows.length!==1)throw Error('No pude confirmar el renglón. Revisá el detalle.');
      if(p.fromDetail&&C.norm(rows[0].rawName)!==C.norm(p.name))throw Error('Cambió el producto. Volvé a verificar el código.');
      if(line.clearWeight){
       if(toggleBack&&product()&&scanToggle()){scanToggle().click();toggleBack=false;await pause(400)}
       link.hidden=true;manual.hidden=true;area.hidden=true;
       for(const b of card.querySelectorAll('button'))b.hidden=true;
       msg.textContent=line.name+' agregado. Completá el peso en Dubix.';
       try{await line.clearWeight(true)}catch(err){msg.textContent+=' '+err.message+' Revisá el valor automático.'}
       left--;update();return;
      }
      if(line.reviewMessage)throw Error(line.reviewMessage+' No se guardó el vínculo.');
      const persist=!retryOnly||source.override?.remember;
      if(persist)GM_setValue(linkKey(source),{code:p.code,name:p.name,group:p.group,fromDetail:!!p.fromDetail});
      msg.textContent=(persist?'Vinculado · ':'En el detalle · ')+p.code+' · '+(rows[0].rawName||p.name)+(existing.length?' · Revisá el total manualmente.':line.weight?' · Revisá el peso.':' · Revisá la cantidad.');
      msg.style.color='#006957';area.hidden=true;link.hidden=true;manual.hidden=true;for(const b of card.querySelectorAll('button'))b.hidden=true;left--;update();
      if(!persist)return;
      const undo=el(card,'button','Olvidar vínculo',btnCss);
      undo.onclick=()=>{GM_setValue(linkKey(source),null);undo.remove();msg.textContent='Se olvidó el vínculo. El renglón de Dubix se conservó.'};
     }catch(err){msg.textContent=err.message}
     finally{
      if(toggleBack&&sameCustomer()&&documentKind()==='sale'&&product()&&!product().value)scanToggle()?.click();
      transferring=false;search.disabled=false;select.disabled=false;link.disabled=false;report(previous);preview();
     }
    };
   }
  }
 }catch(e){warn('Carga detenida. '+e.message+' Revisá lo cargado antes de continuar.')}
 finally{
  transferring=false;
  if(scan&&documentKind()==='sale'&&product()&&scanToggle())scanToggle().click();
  root.querySelector('button').textContent='Cerrar';
  if(documentKind()==='purchase')box.remove();
  const displayed=editor();
  if(displayed){
   const initial=C.norm(displayed.value);
   const clearOld=setInterval(()=>{if(documentKind()!=='sale'||!box.isConnected||!displayed.isConnected||C.norm(displayed.value)!==initial){box.remove();clearInterval(clearOld)}},500);
  }
 }
}

async function sync(force){lastSync=Date.now();try{let r=await loadCosts(force);settings={...settings,...r};render()}catch(e){settings.syncError=String(e);render()}}
settings={...settings,...localSettings()};if(settings.catalogVersion!==7){settings.catalog={};settings.syncedAt=0}render();if(ticket)transfer(ticket);setInterval(render,500);document.addEventListener('input',()=>setTimeout(render,50),true);document.addEventListener('change',()=>setTimeout(render,50),true);
})();

})();

