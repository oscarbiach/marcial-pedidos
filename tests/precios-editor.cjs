const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto');
const source = fs.readFileSync(require('node:path').join(__dirname,'../apps-script/precios/Code.gs'),'utf8');
const clone = x => JSON.parse(JSON.stringify(x));

// Calcula H, I y J como Sheets, para comprobar los importes y no solo las fórmulas.
function calcular(data,n){
  const col={H:7,I:8,J:9};
  for(let vuelta=0;vuelta<3;vuelta++)for(const c of [7,8,9]){
    const f=data.formulas[n][c];if(!f)continue;
    const cuenta=f.slice(1).replace(/([HIJ])(\d+)/g,(_,l,r)=>data.rows[r-1]?.[col[l]]||0).replace(/([\d.]+)%/g,'($1/100)');
    data.rows[n][c]=Number(Function('return '+cuenta)().toFixed(9));
  }
}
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
          assert.equal(Object.keys(value).length,1);
          while(data.formulas[n].length<10)data.formulas[n].push('');
          data.formulas[n][col]=value.formulaValue||'';
          if(value.numberValue!==undefined)data.rows[n][col]=value.numberValue;
          calcular(data,n);continue;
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

// Los seis importes de la grilla: costo sin y con IVA, alícuota, ganancia sobre el costo y venta.
{
 const armar=(fila,formulas)=>{const x=fixture();x.data.base=true;x.data.rows=[['','Carnes','','','','','','','','PRECIO VENTA'],['A','Picada','','','','','',...fila]];
  x.data.formulas=[[],['','','','','','','',...formulas]];
  const get=()=>x.call('leerCostos_').productos[0];
  const guardar=cambios=>x.save({origen:'1',operacion:crypto.randomUUID(),identidad:get().identidad,version:get().version,cambios});
  const fila2=()=>x.data.rows[1].slice(7,10).map(v=>Number(v.toFixed(2)));
  return {...x,get,guardar,fila2,f:()=>x.data.formulas[1].slice(7,10)};};
 const cerca=(a,b)=>assert.ok(Math.abs(a-b)<.005,a+' no es '+b);

 // Costo con IVA cargado y sin IVA calculado, al 10,5 %.
 let x=armar([8000,8840,11786.67],['=I2/1.105','','=I2/0.75']),p=x.get();
 assert.equal(p.neto,false);assert.equal(p.precios.iva,10.5);assert.equal(p.precios.margen,25);assert.equal(p.precios.recargo,33.33333333);
 let r=x.guardar({costo:9945});
 assert.deepEqual(x.fila2(),[9000,9945,13260]);assert.deepEqual(x.f(),['=I2/1.105','','=I2/0.75']);
 assert.deepEqual(clone(r.producto.ultimo.autor),'Oscar');assert.ok(Date.parse(r.producto.ultimo.en));assert.equal(r.producto.interno,undefined);
 // El margen de la pantalla es sobre el costo y deja el mismo precio que el sistema anterior.
 x.guardar({recargo:33.33});assert.equal(x.f()[2],'=I2+I2*33.33%');cerca(x.fila2()[2],13259.67);assert.equal(x.get().precios.recargo,33.33);
 // Un precio elegido queda exacto y no pierde la relación con el costo.
 x.guardar({recargo:Number(((13500/9945-1)*100).toFixed(8))});assert.equal(x.fila2()[2],13500);assert.match(x.f()[2],/^=I2\+I2\*[\d.]+%$/);
 // El IVA mueve solo los importes sin IVA.
 x.guardar({iva:21});assert.deepEqual(x.f().slice(0,2),['=I2/1.21','']);assert.deepEqual(x.fila2(),[8219.01,9945,13500]);assert.equal(x.get().precios.iva,21);
 // Todo junto en una sola escritura, con su historial.
 const antes=x.data.batches;x.guardar({costo:1105,recargo:25,iva:10.5});assert.equal(x.data.batches,antes+1);
 assert.deepEqual(x.fila2(),[1000,1105,1381.25]);
 const ultimo=JSON.parse(x.data.log.at(-1)[8]);
 assert.deepEqual(ultimo,{costo:1105,iva:10.5,recargo:25,margen:20,venta:1381.25,neto:false});
 assert.deepEqual(JSON.parse(x.data.log.at(-1)[10]),['costo','recargo','iva']);
 x.guardar({recargo:0});assert.equal(x.f()[2],'=I2+I2*0%');assert.equal(x.get().precios.recargo,0);
 const n=x.data.batches;
 for(const c of [{iva:27},{iva:'21'},{iva:null},{recargo:-1},{recargo:100001},{recargo:1/3},{costo:1.00001},{costo:0},{venta:20},{margen:20,recargo:25}])assert.throws(()=>x.guardar(c),JSON.stringify(c));
 assert.equal(x.data.batches,n);

 // Costo sin IVA cargado: se guarda ahí y el IVA se puede cambiar sin mover el precio.
 x=armar([100,121,151.25],['','=H2+H2*21%','=I2/0.8']);p=x.get();
 assert.equal(p.neto,true);assert.equal(p.precios.iva,21);assert.equal(p.precios.recargo,25);
 x.guardar({costo:110.5041});assert.deepEqual(x.fila2(),[110.5,133.71,167.14]);
 x=armar([100,121,151.25],['','=H2+H2*21%','=I2/0.8']);x.guardar({iva:10.5});
 assert.equal(x.f()[1],'=H2+H2*10.5%');assert.deepEqual(x.fila2(),[109.5,121,151.25]);assert.equal(x.get().neto,true);assert.equal(x.get().precios.iva,10.5);
 x.guardar({iva:21,costo:200});assert.deepEqual(x.fila2(),[200,242,302.5]);

 // Precio escrito a mano: se puede editar y vuelve a seguir al costo.
 x=armar([8000,8840,11786.37],['=I2/1.105','','']);p=x.get();
 assert.equal(p.motivo,'');assert.equal(Number(p.precios.recargo.toFixed(2)),33.33);
 x.guardar({costo:9945});cerca(x.fila2()[2],13259.67);assert.match(x.f()[2],/^=I2\+I2\*33\.3\d+%$/);
 x=armar([8000,8840,11786.37],['=I2/1.105','','']);x.guardar({iva:21});assert.equal(x.fila2()[2],11786.37);assert.equal(x.f()[2],'');
 // Un precio por debajo del costo sigue protegido.
 x=armar([8000,8840,8000],['=I2/1.105','','']);assert.match(x.get().motivo,/Cálculo especial/);
 // El aumento masivo también los mueve y se puede deshacer.
 x=armar([8000,8840,11786.37],['=I2/1.105','','']);
 const lote={origen:'1',operacion:crypto.randomUUID(),aumento:10,lote:[x.get().version]};
 x.save(lote);assert.equal(x.fila2()[1],9724);cerca(x.fila2()[2],12965.01);
 x.save({accion:'deshacer',operacion:crypto.randomUUID(),loteOriginal:lote.operacion});assert.deepEqual(x.fila2(),[8000,8840,11786.37]);

 // También cuando la ganancia del precio a mano no cierra en el último decimal.
 x=armar([1133/1.21,1133,1479.9],['=I2/1.21','','']);
 const ajustado={origen:'1',operacion:crypto.randomUUID(),aumento:10,lote:[x.get().version]};
 x.save(ajustado);x.save({accion:'deshacer',operacion:crypto.randomUUID(),loteOriginal:ajustado.operacion});
 assert.equal(x.fila2()[1],1133);cerca(x.fila2()[2],1479.9);

 // Un costo sin IVA que no sigue a ninguna fórmula conocida no se toca.
 x=armar([8000,8840,11050],['=H9*2','','=I2/0.8']);assert.equal(x.get().bloqueados.iva,true);assert.throws(()=>x.guardar({iva:21}));
 x.guardar({costo:1105});assert.equal(x.f()[0],'=H9*2');

 // La lista trae quién cambió cada producto por última vez.
 x=armar([8000,8840,11050],['=I2/1.105','','=I2/0.8']);
 const lista=()=>x.call('conUltimo_',x.call('leerCostos_'))[0];
 assert.equal(lista().ultimo,null);assert.equal(lista().interno,undefined);assert.equal(lista().fila,undefined);
 x.guardar({costo:9000});assert.equal(lista().ultimo.autor,'Oscar');assert.equal(lista().ultimo.en,x.data.log.at(-1)[1]);
}
console.log('Precios · IVA, ganancia sobre el costo, precio elegido y último cambio verificados');
