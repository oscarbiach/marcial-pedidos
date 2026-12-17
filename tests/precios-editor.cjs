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
  const sheet={getSheetId:()=>data.base?0:2,getLastRow:()=>data.rows.length+24,getRange(){return {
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
        if(request.updateCells){const u=request.updateCells;assert.equal(u.fields,'userEnteredValue');const value=u.rows[0].values[0].userEnteredValue;if(data.base){
          const n=u.range.startRowIndex,col=u.range.startColumnIndex;
          if(col===9)data.formulas[n][9]=value.formulaValue;
          else data.rows[n][col]=value.numberValue;
          continue;
        }
        data.rows[u.range.startRowIndex-24][u.range.startColumnIndex]=value.numberValue??value.stringValue;}
        if(request.appendCells)data.log.push(...request.appendCells.rows.map(row=>row.values.map(v=>v.userEnteredValue.stringValue)));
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

{
 const {data,call,save}=fixture();data.base=true;
 data.rows=[['','Quesos','','','','','','','','PRECIO VENTA'],['A','Queso','','','','','',100,121,151.25]];
 data.formulas=[[],['','','','','','','','','=H2+H2*21%','=I2/0.8']];
 const get=()=>call('leerCostos_').productos[0];
 const op=cambios=>({origen:'1',operacion:crypto.randomUUID(),identidad:get().identidad,version:get().version,cambios});
 assert.equal(get().precios.margen,20);
 for(const cambios of [{margen:100},{costo:null},{venta:20},{publicar:true}])assert.throws(()=>save(op(cambios)));
 const old=op({costo:120});data.rows[1][7]=105;assert.throws(()=>save(old));assert.equal(data.batches,0);
 const req=op({costo:110,margen:25});save(req);save(req);assert.equal(data.batches,1);
 assert.equal(data.rows[1][7],110);assert.equal(data.formulas[1][8],'=H2+H2*21%');assert.equal(data.formulas[1][9],'=I2/0.75');
 data.formulas[1][8]='';data.formulas[1][9]='=I2+I2*50%';save(op({costo:150}));
 assert.equal(data.rows[1][8],150);assert.equal(data.formulas[1][9],'=I2+I2*50%');
 data.formulas[1][9]='=I3/0.8';assert.throws(()=>save(op({margen:10})));
}

{
 const {data,call,save}=fixture();data.base=true;
 data.rows=[1,2].map(()=>['A','Queso','','','','','',100,121,151.25]);
 data.formulas=[1,2].map(i=>['','','','','','','','','','=I'+i+'/0.8']);
 const p=call('leerCostos_').productos[1];
 assert.match(p.identidad.nombre,/Fila 2$/);
 const req={origen:'1',operacion:crypto.randomUUID(),identidad:p.identidad,version:p.version,cambios:{costo:140}};
 save(req);assert.equal(data.rows[0][8],121);assert.equal(data.rows[1][8],140);
 data.rows.pop();data.formulas.pop();assert.throws(()=>save({...req,operacion:crypto.randomUUID()}));
}

{
 const {data,call,save}=fixture();data.base=true;
 data.rows=[1,2].map(n=>['A'+n,'Queso','','','','','',100,121,151.25]);
 data.formulas=[['','','','','','','','','','=I1/0.8'],['','','','','','','','','=H2+H2*21%','=I2/0.75']];
 const op=()=>({origen:'1',operacion:crypto.randomUUID(),aumento:5,lote:call('leerCostos_').productos.map(p=>p.version)});
 const req=op();data.rows[1][7]=104;assert.throws(()=>save(req));assert.equal(data.batches,0);
 data.rows[1][7]=100;assert.throws(()=>save({...req,lote:[req.lote[0],req.lote[0]]}));
 assert.throws(()=>save({...req,aumento:-5}));
 assert.equal(save(req).cantidad,2);assert.equal(save(req).repetido,true);assert.equal(data.batches,1);
 assert.equal(data.rows[0][8],127.05);assert.equal(data.rows[1][7],105);
 assert.equal(data.formulas[0][9],'=I1/0.8');assert.equal(data.formulas[1][9],'=I2/0.75');assert.equal(data.log.length,3);
}

{
 const {data,call,save}=fixture();data.base=true;
 data.rows=Array.from({length:76},(_,i)=>['K'+i,'Pan','','','','','',100,121,151.25]);
 data.formulas=data.rows.map((_,i)=>['','','','','','','','',i?'':'=H1+H1*21%','=I'+(i+1)+'/0.8']);
 const req={origen:'1',operacion:crypto.randomUUID(),aumento:5,lote:call('leerCostos_').productos.map(p=>p.version)};
 const original=clone(data.rows);
 save(req);
 const undo={accion:'deshacer',operacion:crypto.randomUUID(),loteOriginal:req.operacion};
 assert.equal(call('historialAgrupado_')[0].filas.length,76);
 data.rows[40][8]=200;assert.throws(()=>save(undo),/Pan/);assert.equal(data.batches,1);
 data.rows[40][8]=127.05;data.formulas[40][9]='=I41/0.75';assert.throws(()=>save(undo),/Pan/);
 data.formulas[40][9]='=I41/0.8';
 const last=data.log.pop();assert.throws(()=>save(undo));data.log.push(last);
 assert.equal(save(undo).cantidad,76);assert.deepEqual(data.rows,original);
 assert.equal(save(undo).repetido,true);assert.throws(()=>save({...undo,operacion:crypto.randomUUID()}));
 assert.equal(data.batches,2);assert.equal(call('historialAgrupado_')[1].deshecho,true);
}
