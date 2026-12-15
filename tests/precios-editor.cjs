const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const source = fs.readFileSync(require('node:path').join(__dirname,'../apps-script/precios/Code.gs'),'utf8');
const clone = x => JSON.parse(JSON.stringify(x));

function fixture() {
  const data = {rows:[['Kalis','','','','','','KILO','UNIDAD','CAJA'],
    ['Pan 48 unidades','','','','','','-',706,33864,'PROD-468','Sí'],
    ['Pan 30 unidades','','','','','','-',978,29340,'PROD-470','No']],
    formulas:[[],[],[]], log:[['Operación']], batches:0, reads:0, denied:false, failBefore:false, failAfter:false};
  const history = {getSheetId:()=>9,getLastRow:()=>data.log.length,getRange(row,col,count,width){
    if(typeof row==='string')return {createTextFinder:value=>({matchEntireCell(){return this;},findNext(){const i=data.log.findIndex(r=>r[0]===value);return i<0?null:{getRow:()=>i+1};}})};
    return {getValues:()=>clone(data.log.slice(row-1,row-1+count).map(r=>r.slice(col-1,col-1+width)))};
  }};
  const sheet={getSheetId:()=>2,getLastRow:()=>data.rows.length+24,getRange(){return {
    getValues(){data.reads++;if(data.onRead)data.onRead(data.reads);return clone(data.rows);},getFormulas:()=>clone(data.formulas)
  };}};
  const context=vm.createContext({console,SpreadsheetApp:{openById:()=>({getSheetByName:name=>name==='Historial precios app'?history:sheet}),flush(){}},
    Utilities:{DigestAlgorithm:{SHA_256:'sha256'},Charset:{UTF_8:'utf8'},computeDigest:(a,t)=>Array.from(crypto.createHash('sha256').update(t).digest())},
    LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})},
    PropertiesService:{getScriptProperties:()=>({getProperty:()=> 'test-anon'})},ScriptApp:{getOAuthToken:()=> 'test-owner'},
    ContentService:{MimeType:{JSON:'json'},createTextOutput:text=>({setMimeType:()=>text})},
    UrlFetchApp:{fetch(url,options){
      const result=(status,body)=>({getResponseCode:()=>status,getContentText:()=>JSON.stringify(body)});
      if(url.endsWith('/auth/v1/user'))return result(200,{id:'u1',email:'admin@example.test'});
      if(url.endsWith('/rpc/marcial_mi_puesto'))return result(200,{_panel_v2:true,'admin.precios':!data.denied,'precios.editar':!data.denied,'precios.historial':!data.denied});
      if(!url.endsWith(':batchUpdate'))throw new Error('Unexpected URL');
      data.batches++;
      if(data.failBefore){data.failBefore=false;return result(500,{});}
      const {requests}=JSON.parse(options.payload);
      for(const request of requests){
        if(request.updateCells){const u=request.updateCells;assert.equal(u.fields,'userEnteredValue');const value=u.rows[0].values[0].userEnteredValue;data.rows[u.range.startRowIndex-24][u.range.startColumnIndex]=value.numberValue??value.stringValue;}
        if(request.appendCells)data.log.push(request.appendCells.rows[0].values.map(v=>v.userEnteredValue.stringValue));
      }
      if(data.failAfter){data.failAfter=false;return result(500,{});}
      return result(200,{});
    }}
  });
  vm.runInContext(source,context);
  const call=(name,...args)=>context[name](...args);
  const product=()=>call('listar_').productos[0];
  const request=(patch={unidad:800})=>({operacion:crypto.randomUUID(),identidad:product().identidad,version:product().version,cambios:patch});
  const save=req=>call('guardar_',req,{id:'u1',nombre:'Oscar'});
  return {data,call,product,request,save};
}

let f=fixture(),r=f.request();
f.save(r);
assert.equal(f.data.rows[1][7],800);
assert.equal(f.data.rows[1][8],33864);
assert.equal(f.data.rows[1][9],'PROD-468');
assert.equal(f.data.log.length,2);
assert.equal(f.data.batches,1);
assert.equal(f.save(r).repetido,true);
assert.equal(f.data.batches,1);
assert.throws(()=>f.save({...r,cambios:{unidad:900}}),/otro cambio/);

f=fixture();r=f.request();
[f.data.rows[1],f.data.rows[2]]=[f.data.rows[2],f.data.rows[1]];
f.save(r);
assert.equal(f.data.rows[2][7],800);
assert.equal(f.data.rows[1][7],978);

f=fixture();r=f.request();f.data.rows[1][7]=720;
assert.throws(()=>f.save(r),/Otro cambio/);assert.equal(f.data.batches,0);
f=fixture();r=f.request();f.data.onRead=read=>{if(read===4)f.data.rows[1][7]=720;};
assert.throws(()=>f.save(r),/Otro cambio/);assert.equal(f.data.batches,0);

f=fixture();f.data.formulas[1][7]='=1+705';r=f.request();
assert.throws(()=>f.save(r),/fórmula/);assert.equal(f.data.batches,0);
f.save(f.request({publicar:false}));assert.equal(f.data.rows[1][10],'No');
assert.equal(f.data.formulas[1][7],'=1+705');

f=fixture();f.data.rows.push(clone(f.data.rows[1]));r=f.request();
assert.throws(()=>f.save(r),/repetidas/);
f=fixture();f.data.rows[1][9]='';r=f.request();assert.throws(()=>f.save(r),/código Dubix/);
f=fixture();f.data.rows[2][9]='PROD-468';f.save(f.request());assert.equal(f.data.rows[2][7],978);

f=fixture();for(const cambios of [{unidad:-1},{unidad:'900'},{publicar:'Sí'},{codigo:'PROD-1'},{unidad:Infinity}]){
 assert.throws(()=>f.save(f.request(cambios)));
}assert.equal(f.data.batches,0);
f.save(f.request({caja:null,publicar:false}));assert.equal(f.data.rows[1][8],'-');assert.equal(f.data.rows[1][10],'No');

f=fixture();r=f.request();f.data.failAfter=true;
assert.throws(()=>f.save(r),/no confirmó/);assert.equal(f.data.log.length,2);
assert.equal(f.save(r).repetido,true);assert.equal(f.data.batches,1);
f=fixture();r=f.request();f.data.failBefore=true;
assert.throws(()=>f.save(r),/no confirmó/);assert.equal(f.data.log.length,1);assert.equal(f.data.rows[1][7],706);
f.save(r);assert.equal(f.data.log.length,2);

f=fixture();assert.equal(JSON.parse(f.call('doPost',{postData:{contents:JSON.stringify({accion:'listar'})}})).codigo,'SESION');
f.data.denied=true;assert.equal(JSON.parse(f.call('doPost',{postData:{contents:JSON.stringify({accion:'guardar',token:'test.jwt.signature',...f.request()})}})).codigo,'PERMISO');
assert.equal(f.data.batches,0);
console.log('Precios · guardado atómico, movimientos, conflictos, fórmulas, duplicados, validación, reintentos y permisos verificados');
