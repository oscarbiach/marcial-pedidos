// Despliegue independiente. FIRMA_LISTA se inyecta solo al crear la versión.
const FIRMA_LISTA='__SHA256_SERVIDOR__';
const ARCHIVO='1yMz5279kaZgj627z9x4rg0TYqO-HNuFZieT7-eugwgg', GID=639232046;
function doPost(e){
 const lock=LockService.getScriptLock();let diagnostico=false;
 try{
  const q=JSON.parse(e.postData.contents);
  if(q.accion!=='acuerdos'||!/^[a-f0-9]{64}$/.test(q.nonce))throw Error();
  const firmar=t=>Utilities.computeHmacSha256Signature('ac:'+t+':'+q.nonce,FIRMA_LISTA)
   .map(v=>('0'+((v+256)%256).toString(16)).slice(-2)).join('');
  if(q.firma!==firmar('leer')||!lock.tryLock(12000))throw Error();
  const clave=PropertiesService.getScriptProperties().getProperty('SUPABASE_ANON_KEY');
  const rpc=(fn,args)=>{
   const resp=UrlFetchApp.fetch('https://deavfpkpibvwccycszku.supabase.co/rest/v1/rpc/'+fn,{
    method:'post',contentType:'application/json',muteHttpExceptions:true,
    headers:{apikey:clave,Authorization:'Bearer '+clave},payload:JSON.stringify(args)});
   if(resp.getResponseCode()!==200)throw Error('RPC '+resp.getResponseCode());
   return JSON.parse(resp.getContentText());
  };
  const ss=SpreadsheetApp.openById(ARCHIVO),h=ss.getSheetByName('Clientes bonificaciones');
  if(!h||h.getSheetId()!==GID)throw Error('Hoja incorrecta');
  const leer=()=>{const r=h.getRange(1,1,h.getLastRow(),9);return {v:r.getValues(),f:r.getFormulas()};};
  const original=leer(),estado=extraer_(original);
  const cambios=rpc('ac_sincronizar',{p_nonce:firmar('guardar'),p_filas:estado.filas});
  diagnostico=true;const pedidos=plan_(original,estado,cambios);
  const api='https://sheets.googleapis.com/v4/spreadsheets/'+ARCHIVO;
  const headers={Authorization:'Bearer '+ScriptApp.getOAuthToken()};
  const meta=JSON.parse(UrlFetchApp.fetch(api+'?fields=sheets(properties(sheetId),protectedRanges(protectedRangeId,description,range,warningOnly,editors))',{headers}).getContentText());
  const info=meta.sheets.find(s=>s.properties.sheetId===GID);
  const owner='__OPERADOR__',nombre='Marcial · Costo y venta sincronizados';
  const proteccion=(info.protectedRanges||[]).find(p=>p.description===nombre);
  const ajustes={range:{sheetId:GID,startColumnIndex:2,endColumnIndex:4},description:nombre,warningOnly:false,editors:{users:[owner],groups:[],domainUsersCanEdit:false}};
  if(!proteccion)pedidos.push({addProtectedRange:{protectedRange:ajustes}});
  else if(proteccion.warningOnly||!proteccion.editors?.users?.includes(owner)||proteccion.editors.domainUsersCanEdit||proteccion.editors.groups?.length||proteccion.editors.users.some(mail=>mail!==owner&&mail!=='__PROPIETARIO__')||proteccion.range.endRowIndex)
    pedidos.push({updateProtectedRange:{protectedRange:{...ajustes,protectedRangeId:proteccion.protectedRangeId},fields:'range,warningOnly,editors'}});
  if(pedidos.length){
   if(JSON.stringify(original)!==JSON.stringify(leer()))throw Error('Cambios durante la lectura');
   const res=UrlFetchApp.fetch(api+':batchUpdate',{method:'post',headers,contentType:'application/json',muteHttpExceptions:true,payload:JSON.stringify({requests:pedidos})});
   if(res.getResponseCode()!==200)throw Error('Sheets '+res.getResponseCode()+' '+JSON.parse(res.getContentText()).error.message.slice(0,180));
  }
  rpc('ac_confirmar',{p_nonce:firmar('confirmar'),p_total:pedidos.length});
  return ContentService.createTextOutput(JSON.stringify({ok:true,protegido:!!proteccion,rango:proteccion?.range,soloAviso:!!proteccion?.warningOnly,operador:proteccion?.editors?.users?.includes(owner),editores:proteccion?.editors?.users?.length,grupos:proteccion?.editors?.groups?.length,acciones:pedidos.map(x=>Object.keys(x)[0]).slice(0,3)}));
 }catch(error){console.error(error.message);return ContentService.createTextOutput(diagnostico?String(error.message).replace(/[a-f0-9]{32,}/g,'...').slice(0,230):'No disponible');}
 finally{if(lock.hasLock())lock.releaseLock();}
}
function extraer_({v,f}){
 if(v[0][0]!=='CLIENTE'||v[0][1]!=='PRODUCTOS'||v[0][4]!=='BONIFICACION')throw Error('Encabezado incorrecto');
 const filas=[],grupos=new Map();
 let h='',ultimo=1;
 for(let i=1;i<v.length;i++){
  const row=v[i],n=i+1;
  if(row[0]){h=String(row[0]).trim();grupos.set(h,n);ultimo=n;}
  const p=String(row[1]||'').trim();
  if(!p)continue;
  grupos.set(h,n);ultimo=n;
  const [c,venta,desc]=row.slice(2,5),caja=String(row[8]||'').trim().toUpperCase();
  const item={n,h,p,c:typeof c==='number'?c:null,v:typeof venta==='number'?venta:null,
    d:desc===''?0:typeof desc==='number'?desc*100:null,b:caja==='POR CAJA'};
  if((!f[i][5]&&row[5]!=='')||!h||!['','POR CAJA'].includes(caja)||f[i][4]||f[i][8]||f[i][1]||f[i][0])item.error=true;
  filas.push(item);
 }
 return {filas,grupos,ultimo};
}
function plan_({v,f},estado,cambios){
 const requests=[],altas=new Map();
 function poner(n,col,valor,formato){
  const celda={};
  if(valor!=null)celda.userEnteredValue=typeof valor==='number'?{numberValue:valor}:typeof valor==='object'?valor:{stringValue:valor};
  if(formato)celda.userEnteredFormat={numberFormat:formato};
  requests.push({updateCells:{start:{sheetId:GID,rowIndex:n-1,columnIndex:col},rows:[{values:[celda]}],fields:'userEnteredValue'+(formato?',userEnteredFormat.numberFormat':'')}});
 }
 const dinero={type:'NUMBER',pattern:'"$" #,##0.00'},pct={type:'PERCENT',pattern:'0.00%'};
 function escribir(n,x,nueva){
  const r=nueva?[]:v[n-1],form=nueva?[]:f[n-1];
  if(nueva)poner(n,1,x.p);
  for(const [col,importe] of [[2,x.c],[3,x.v],[4,x.d/100]]){
   if(nueva||form[col]||(importe==null?r[col]!=='' : !(col===4&&importe===0&&r[col]==='')&&(typeof r[col]!=='number'||Math.abs(r[col]-importe)>1e-10)))
    poner(n,col,importe,col===4?pct:dinero);
  }
  if(nueva||Boolean(r[8])!==x.b)poner(n,8,x.b?'POR CAJA':null);
  const formulas=['=IF(D'+n+'="","",D'+n+'*(1-E'+n+'))','=IF(OR(C'+n+'="",F'+n+'=""),"",F'+n+'-C'+n+')','=IF(OR(C'+n+'="",C'+n+'=0,F'+n+'=""),"",(F'+n+'-C'+n+')/C'+n+')'];
  formulas.forEach((formulaValue,i)=>{if(!form[5+i]&&(!r[5+i]||nueva))poner(n,5+i,{formulaValue},i===2?pct:dinero);});
 }
 for(const x of cambios){
  if(x.borrar){for(const i of [1,2,3,4,8])poner(x.n,i,null);}
  else if(x.n)escribir(x.n,x,false);
  else{if(!altas.has(x.h))altas.set(x.h,[]);altas.get(x.h).push(x);}
 }
 const nuevos=[],inserciones=[];
 for(const [h,items] of altas){
  if(estado.grupos.has(h))inserciones.push([estado.grupos.get(h),items]);
  else nuevos.push({titulo:h},...items);
 }
 if(nuevos.length)inserciones.unshift([estado.ultimo,nuevos]);
 for(const [pos,items] of inserciones.sort((a,b)=>b[0]-a[0])){
  requests.push({insertDimension:{range:{sheetId:GID,dimension:'ROWS',startIndex:pos,endIndex:pos+items.length},inheritFromBefore:true}});
  items.forEach((x,i)=>{if(x.titulo)poner(pos+i+1,0,x.titulo);else escribir(pos+i+1,x,true);});
 }
 return requests;
}
