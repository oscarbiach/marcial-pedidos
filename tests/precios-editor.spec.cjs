const {baseURL:testURL}=require('./entorno.cjs');
const {test,expect} = require('@playwright/test');
const clone = value => JSON.parse(JSON.stringify(value));
const initial = [
  {identidad:{codigo:'C1',nombre:'CUADRADA',rubro:'Variedad Carnes'},precios:{kilo:19875,unidad:null,caja:null,publicar:true},bloqueados:{},tipoCaja:'CAJA',version:'v1',motivo:''},
  {identidad:{codigo:'5',nombre:'Crema 5 lts',rubro:'Lac Cor'},precios:{kilo:7301.538461538461,unidad:null,caja:null,publicar:false},bloqueados:{},tipoCaja:'CAJA',version:'v2',motivo:''},
  {identidad:{codigo:'',nombre:'Sin código',rubro:'Kalis'},precios:{kilo:null,unidad:100,caja:4800,publicar:false},bloqueados:{},tipoCaja:'CAJA',version:'v3',motivo:'Falta el código Dubix. Completalo en la lista para habilitar la edición.'},
  {identidad:{codigo:'P2',nombre:'Con fórmula',rubro:'Kalis'},precios:{kilo:null,unidad:800,caja:38400,publicar:true},bloqueados:{unidad:true,caja:true},tipoCaja:'CAJA',version:'v4',motivo:''}
];
async function open(page, options={}) {
  const state = {products:clone(options.products || initial), reads:0, writes:[], operations:new Map(), history:[], failOnce:options.failOnce, conflict:options.conflict};
  await page.route('https://script.google.com/**',async route=>{
    const body=route.request().postDataJSON();
    let data;
    if(body.accion==='listar') {state.reads++; if(state.holdList) await state.holdList; data={productos:options.publication&&body.origen==='Lista'?options.publication:state.products,origen:options.base?body.origen:'Lista'};}
    if(body.accion==='estado') {const p=state.products.find(p=>p.identidad.codigo===body.identidad.codigo);data={coincide:true,publicar:p.precios.publicar,version:p.version};}
    if(body.accion==='historial') data=state.history;
    if(body.accion==='deshacer'){state.writes.push(body);data={cantidad:state.history[0].filas.length};state.history[0].deshecho=true;}
    if(body.accion==='guardar') {
      state.writes.push(body);
      if(body.lote)return route.fulfill({json:{ok:true,datos:{cantidad:body.lote.length}}});
      if(state.conflict && (!options.conflictCode || body.identidad.codigo===options.conflictCode))return route.fulfill({json:{ok:false,codigo:'CONFLICTO',mensaje:'Otro cambio se guardó antes. Actualizá el producto y revisá los valores.'}});
      if(state.operations.has(body.operacion))data=state.operations.get(body.operacion);
      else {
        const p=state.products.find(p=>p.identidad.codigo===body.identidad.codigo),before=clone(p.precios);
        Object.assign(p.precios,body.cambios);p.version+='x';
        if(p.base){const con=p.neto?p.precios.costo*(1+p.precios.iva/100):p.precios.costo;p.precios.venta=con*(1+p.precios.recargo/100);p.ultimo={en:new Date().toISOString(),autor:'Oscar'};}
        data={guardado:true,producto:clone(p)};state.operations.set(body.operacion,data);
        state.history.push({nombre:p.identidad.nombre,en:'2026-12-02T15:00:00Z',autor:'Oscar',antes:before,despues:clone(p.precios),campos:Object.keys(body.cambios)});
      }
      if(state.failOnce && (!options.failCode || body.identidad.codigo===options.failCode)){state.failOnce=false;return route.abort();}
    }
    await route.fulfill({json:{ok:true,datos:data}});
  });
  await page.route('**/editor-prueba',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="marca/tokens.css"><link rel="stylesheet" href="admin.css"><link rel="stylesheet" href="precios-editor.css"><link rel="stylesheet" href="administracion-vista.css"><style>*{box-sizing:border-box}</style></head><body style="margin:0;font-family:var(--m-fuente)"><main id="admin-modal" style="height:95vh;max-width:1400px;margin:15px auto"><h1>Lista de precios</h1><section id="adm-precios" style="height:80vh;padding:16px"></section></main><script>window.sb={auth:{getSession:async()=>({data:{session:{access_token:'test.jwt.signature',user:{id:'oscar'}}}})}};window.GestionUI={admin:()=>true};window.state={who:''};</script><script src="precios-editor.js"></script><script>PreciosEditor.abrir();</script></body></html>`}));
  await page.goto(testURL+'/editor-prueba');
  await expect(page.locator('#pe-message')).toHaveText(state.products.length+' productos en la lista original');
  return state;
}
const cell=(page,field,name)=>page.getByLabel(field+' · '+name,{exact:true});
const lapiz=(page,name)=>page.getByRole('button',{name:'Editar · '+name,exact:true});
// La lista abre bloqueada: toca el lápiz del producto si todavía está cerrado.
const editar=async(page,name)=>{if(await lapiz(page,name).count())await lapiz(page,name).click();};
const save=page=>page.getByRole('button',{name:'Guardar cambios',exact:true});
test.use({timezoneId:'America/Argentina/Buenos_Aires'});
test('muestra dos decimales, redondea ediciones y conserva la precisión de precios sin cambios',async({page})=>{
  const s=await open(page);
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('19875,00');
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toHaveValue('7301,54');
  await editar(page,'Crema 5 lts');await cell(page,'Precio por kilo','Crema 5 lts').fill('7301.54');
  await expect(save(page)).toBeDisabled();
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('20000,005');
  await editar(page,'Crema 5 lts');await cell(page,'Publicar','Crema 5 lts').check();
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('20000,01');
  expect(s.writes.map(w=>w.cambios)).toEqual([{kilo:20000.01},{publicar:true}]);
  expect(s.products[1].precios.kilo).toBe(7301.538461538461);
});
test('edita varias filas en la grilla y guarda únicamente las celdas modificadas',async({page},testInfo)=>{
  const s=await open(page);
  await page.screenshot({path:testInfo.outputPath('grilla-escritorio.png')});
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('20123,45');
  await editar(page,'CUADRADA');await cell(page,'Publicar','CUADRADA').uncheck();
  await editar(page,'Crema 5 lts');await cell(page,'Publicar','Crema 5 lts').check();
  await expect(page.locator('#pe-pending')).toHaveText('2 filas sin guardar');
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  await expect(page.getByRole('row').filter({hasText:'CUADRADA'})).toContainText('fuera de la lista pública');
  expect(s.writes.map(w=>w.cambios)).toEqual([{kilo:20123.45,publicar:false},{publicar:true}]);
  expect(s.products[1].precios.kilo).toBe(7301.538461538461);
  await page.getByRole('button',{name:'Historial',exact:true}).click();
  await expect(page.locator('.pe-history')).toHaveCount(2);
  await expect(page.locator('.pe-history').first()).toContainText('20.123,45');
  await page.getByRole('button',{name:'Volver a la lista'}).click();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('20123,45');
});
test('conserva el foco al tabular y no reconstruye la tabla al editar una celda',async({page})=>{
  await open(page);
  await page.evaluate(()=>{
    window.cellRemoved=false;
    const input=document.querySelector('[data-pe-field="kilo"]');
    new MutationObserver(()=>{if(!input.isConnected) window.cellRemoved=true;}).observe(document.querySelector('#pe-body'),{childList:true,subtree:true});
  });
  await editar(page,'CUADRADA');
  const price=cell(page,'Precio por kilo','CUADRADA');
  await price.fill('23000');
  await price.press('Tab');
  await expect(cell(page,'Precio por unidad','CUADRADA')).toBeFocused();
  await expect(price).toHaveValue('23000');
  expect(await page.evaluate(()=>window.cellRemoved)).toBe(false);
});
test('una respuesta perdida en la segunda fila reintenta solo esa operación',async({page})=>{
  const s=await open(page,{failOnce:true,failCode:'5'});
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('21000');
  await editar(page,'Crema 5 lts');await cell(page,'Publicar','Crema 5 lts').check();
  await save(page).click();
  await expect(page.getByRole('button',{name:'Reintentar guardado'})).toBeEnabled();
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toBeDisabled();
  await expect(page.locator('#pe-pending')).toHaveText('1 fila sin guardar');
  await page.getByRole('button',{name:'Reintentar guardado'}).click();
  await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
  expect(s.writes.map(w=>w.identidad.codigo)).toEqual(['C1','5','5']);
  expect(s.writes[1].operacion).toBe(s.writes[2].operacion);
  expect(s.history).toHaveLength(2);
});
test('protege fórmulas y códigos, y valida todas las filas antes de guardar',async({page})=>{
  const s=await open(page);
  await expect(cell(page,'Precio por unidad','Sin código')).toBeDisabled();
  await expect(lapiz(page,'Sin código')).toHaveCount(0);
  await editar(page,'Con fórmula');
  await expect(cell(page,'Publicar','Con fórmula')).toBeEnabled();
  await expect(cell(page,'Precio por unidad','Con fórmula')).toBeDisabled();
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('21000');
  await editar(page,'Crema 5 lts');await cell(page,'Precio por kilo','Crema 5 lts').fill('-1');
  await save(page).click();
  await expect(page.locator('#pe-message')).toContainText('Crema 5 lts');
  expect(s.writes).toHaveLength(0);
  await editar(page,'Crema 5 lts');await cell(page,'Precio por kilo','Crema 5 lts').fill('7301,538461538461');
  await editar(page,'Con fórmula');await cell(page,'Publicar','Con fórmula').uncheck();
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  expect(s.writes[1].cambios).toEqual({publicar:false});
});
test('conserva las filas pendientes tras un conflicto y no repite las ya guardadas',async({page})=>{
  const s=await open(page,{conflict:true,conflictCode:'5'});
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('22000');
  await editar(page,'Crema 5 lts');await cell(page,'Precio por kilo','Crema 5 lts').fill('7400');
  await save(page).click();
  await expect(page.locator('#pe-message')).toContainText('1 fila guardada.');
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toHaveValue('7400');
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toBeDisabled();
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(page.locator('#pe-message')).toContainText('Guardá o descartá');
  await save(page).click();
  expect(s.writes).toHaveLength(2);
  await page.getByRole('button',{name:'Descartar cambios'}).click();
  s.conflict=false;
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toHaveValue('7301,54');
});
test('731 productos usan páginas livianas y conservan borradores al buscar y paginar',async({page},testInfo)=>{
  const products=Array.from({length:731},(_,i)=>({...clone(initial[0]),identidad:{codigo:'D'+i,nombre:'Producto '+i,rubro:'Rubro'},version:'v'+i}));
  const s=await open(page,{products});
  await expect(page.locator('#pe-body tr')).toHaveCount(50);
  await expect(page.locator('#pe-range')).toHaveText('1–50 de 731');
  await editar(page,'Producto 0');await cell(page,'Precio por kilo','Producto 0').fill('25000');
  await page.getByRole('button',{name:'Siguiente',exact:true}).click();
  await editar(page,'Producto 50');await cell(page,'Precio por kilo','Producto 50').fill('26000');
  await page.getByRole('searchbox',{name:'Buscar precio'}).fill('Producto 730');
  await expect(page.locator('#pe-body tr')).toHaveCount(1);
  await expect(cell(page,'Precio por kilo','Producto 730')).toBeVisible();
  await expect(page.locator('#pe-pending')).toHaveText('2 filas sin guardar');
  await page.getByRole('searchbox',{name:'Buscar precio'}).fill('');
  await expect(cell(page,'Precio por kilo','Producto 0')).toHaveValue('25000');
  await page.locator('#pe-filter').selectOption('pendientes');
  await expect(page.locator('#pe-body tr')).toHaveCount(2);
  await page.locator('[data-pe=clear]').click();
  await expect(page.locator('#pe-body tr')).toHaveCount(50);
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  expect(s.writes.map(w=>w.identidad.codigo)).toEqual(['D0','D50']);
  await page.screenshot({path:testInfo.outputPath('grilla-731.png')});
});
test('en el teléfono se edita por tarjetas sin desplazamiento horizontal',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  await open(page);
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('20100');
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
  expect(await page.locator('#adm-precios').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  expect(await page.locator('#pe-list').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  // El nombre usa todo el ancho de la tarjeta y el lápiz queda a la derecha.
  const [fila,boton]=await Promise.all([page.locator('#pe-body tr').first().boundingBox(),lapiz(page,'CUADRADA').boundingBox()]);
  expect(fila.x+fila.width-boton.x-boton.width).toBeLessThan(20);
  await page.screenshot({path:testInfo.outputPath('grilla-celular.png')});
});
test('actualizar bloquea la edición durante la lectura y los valores equivalentes no ensucian la fila',async({page})=>{
  const s=await open(page); let release;
  s.holdList=new Promise(resolve=>{release=resolve;});
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toBeDisabled();
  await expect(lapiz(page,'CUADRADA')).toBeDisabled();
  s.products[0].precios.kilo=20100;s.products[0].version='v5';release();
  await expect(lapiz(page,'CUADRADA')).toBeEnabled();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toBeDisabled();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('20100,00');
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('20100.0');
  await expect(save(page)).toBeDisabled();
  expect(s.writes).toHaveLength(0);
});
test('reabrir conserva borradores y reutiliza datos sin duplicar eventos; otro usuario no los hereda',async({page})=>{
  const s=await open(page);
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('21500');
  for(let i=0;i<3;i++){
    await page.evaluate(()=>{PreciosEditor.cerrar();PreciosEditor.abrir();});
    await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('21500');
  }
  expect(s.reads).toBe(1);
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
  expect(s.writes).toHaveLength(1);
  await editar(page,'CUADRADA');await cell(page,'Precio por kilo','CUADRADA').fill('99999');
  await page.evaluate(()=>{PreciosEditor.cerrar();sb.auth.getSession=async()=>({data:{session:{access_token:'another',user:{id:'joaquin'}}}});PreciosEditor.abrir();});
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('21500,00');
  await expect(save(page)).toBeDisabled();
  expect(s.reads).toBe(2);
});

test('Hoja 1 permite previsualizar y guardar costo y margen sobre el costo sin perder borradores',async({page},info)=>{
 const s=await open(page,{base:true,products:[{...initial[0],base:true,medida:'kg',precios:{costo:800,margen:20,recargo:25,iva:21,venta:1000},ultimo:null}]});
 const costo=page.getByLabel('Costo con IVA · CUADRADA'), margen=page.getByLabel('Margen · CUADRADA');
 await expect(page.locator('#pe-body')).not.toContainText('IVA incluido');
 const [c,m]=await Promise.all([costo.boundingBox(),margen.boundingBox()]);
 expect(Math.abs(c.y-m.y)).toBeLessThan(1);
 await editar(page,'CUADRADA');await costo.fill('900');await margen.fill('33,33');
 await expect(page.getByLabel('Precio con IVA · CUADRADA')).toHaveValue('1.199,97');
 await page.screenshot({path:info.outputPath('costos.png')});
 await page.locator('[data-source=Lista]').click();await expect(costo).toHaveValue('900,00');
 await margen.fill('abc');await save(page).click();expect(s.writes).toHaveLength(0);
 await margen.fill('33.33');await save(page).click();
 await expect(page.locator('.pe-row-status')).toContainText('Guardado en Hoja 1');
 expect(s.writes[0].origen).toBe('1');expect(s.writes[0].cambios).toEqual({costo:900,recargo:33.33});
});

test('aumento masivo por proveedor incluye otras páginas y permite quitar excepciones',async({page},info)=>{
 const products=Array.from({length:55},(_,i)=>({identidad:{codigo:'P'+i,nombre:'Queso '+i,rubro:i===54?'Otro':'Finca'},base:true,version:'v'+i,precios:{costo:800,margen:20,recargo:25,iva:21,venta:1000},bloqueados:{costo:i===53}}));
 const s=await open(page,{base:true,products});
 await page.getByText('+ Aumento masivo').click();
 const dlg=page.locator('.pe-batch');
 await dlg.getByLabel('Buscar proveedor o producto').fill('finca');
 await dlg.getByText('Seleccionar todos (53)').click();
 await dlg.locator('input[type=checkbox]').first().uncheck();
 await dlg.getByLabel('Aumento porcentual').fill('5');
 await dlg.getByText('Revisar aumento').click();
 await expect(dlg.locator('section label')).toHaveCount(52);
 await expect(dlg.locator('section label').first()).toContainText('1.050,00');
 await page.screenshot({path:info.outputPath('lote.png')});
 expect(s.writes.length).toBe(0);await dlg.getByText('Confirmar y guardar').click();
 await expect(page.locator('#pe-message')).toContainText('52 costos actualizados');
 expect(s.writes[0].lote).toEqual(products.slice(1,53).map(x=>x.version));expect(s.writes[0].aumento).toBe(5);
});
test('Publicación abre el costo editable de Hoja 1',async({page})=>{
 const p={...initial[0],base:true,filaBase:2,version:'v',precios:{costo:800,margen:20,recargo:25,iva:21,venta:1000}};
 await open(page,{base:true,products:[p],publication:[{...initial[0],editor:p,filaBase:2,bloqueados:{kilo:true}}]});
 await page.locator('[data-source=Lista]').click();await expect(page.getByRole('button',{name:/Editar precio · CUADRADA/})).toBeDisabled();
 await editar(page,'CUADRADA');await page.getByRole('button',{name:/Editar precio · CUADRADA/}).click();
 await expect(page.getByLabel('Costo con IVA · CUADRADA')).toBeEnabled();
 await page.getByLabel('Costo con IVA · CUADRADA').fill('900');
 await expect(page.locator('.pe-preview')).toContainText('1.125,00');
 await page.getByText('Cancelar',{exact:true}).click();
 await expect(page.locator('[data-source=Lista]')).toHaveAttribute('aria-pressed','true');
});

test('el historial confirma la restauración del lote completo una sola vez',async({page})=>{
 const s=await open(page);
 s.history.push({id:'lote1',autor:'Oscar',en:new Date().toISOString(),aumento:5,filas:Array.from({length:76},(_,i)=>({nombre:'Queso '+i,antes:{costo:800,venta:1000},despues:{costo:840,control:'x',total:76}}))});
 const history=page.getByRole('button',{name:'Historial',exact:true});
 await history.click();await page.getByText('Deshacer aumento').click();
 await expect(page.locator('dialog article')).toHaveCount(76);
 await page.getByText('Cancelar',{exact:true}).click();expect(s.writes.length).toBe(0);
 await page.getByText('Deshacer aumento').click();await page.getByText('Restaurar precios').click();
 await expect(page.locator('#pe-message')).toContainText('76 precios restaurados');
 expect(s.writes[0].loteOriginal).toBe('lote1');
 await history.click();await expect(page.getByText('Deshecho',{exact:true})).toBeVisible();
});

const base=(codigo,nombre,precios,mas={})=>({identidad:{codigo,nombre,rubro:'Carnes'},base:true,neto:false,medida:'kg',version:codigo,motivo:'',bloqueados:{},ultimo:null,...mas,precios});
const seis=(page,nombre)=>Promise.all(['Costo sin IVA','IVA','Costo con IVA','Margen','Precio sin IVA','Precio con IVA'].map(l=>page.getByLabel(l+' · '+nombre,{exact:true}).inputValue()));
const picada=()=>base('A1','Picada',{costo:8840,margen:25,recargo:33.33333333,iva:10.5,venta:8840/0.75});

test('los seis importes se mueven juntos y cada dato conserva lo que corresponde',async({page},info)=>{
 const s=await open(page,{base:true,products:[picada()]});
 const f=l=>page.getByLabel(l+' · Picada',{exact:true}), venta='11.786,67';
 expect(await seis(page,'Picada')).toEqual(['8.000,00','10.5','8.840,00','33,33','10.666,67',venta]);
 await expect(page.locator('.pe-row-status')).toHaveText('Sin cambios en la app');
 // Costo: se mueve el precio y queda el margen. También si se escribe sin IVA o con punto de miles.
 await editar(page,'Picada');await f('Costo con IVA').fill('9.945');
 expect(await seis(page,'Picada')).toEqual(['9.000,00','10.5','9.945','33,33','12.000,00','13.260,00']);
 await expect(page.locator('[data-antes=conVenta]')).toHaveText('Antes '+venta);
 await expect(page.locator('[data-antes=recargo]')).toHaveText('Queda igual');
 await page.screenshot({path:info.outputPath('seis.png')});
 await f('Costo sin IVA').fill('9500');
 expect(await seis(page,'Picada')).toEqual(['9500','10.5','10.497,50','33,33','12.666,67','13.996,67']);
 await f('Margen').click();await expect(f('Costo sin IVA')).toHaveValue('9.500,00');
 // Precio: se mueve el margen y queda el costo.
 await f('Precio con IVA').fill('15000');
 expect(await seis(page,'Picada')).toEqual(['9.500,00','10.5','10.497,50','42,89','13.574,66','15000']);
 // IVA: quedan el costo y el precio con IVA.
 await f('IVA').focus();await f('IVA').selectOption('21');
 expect(await seis(page,'Picada')).toEqual(['8.675,62','21','10.497,50','42,89','12.396,69','15.000,00']);
 await f('Precio sin IVA').fill('10000');await expect(f('Precio con IVA')).toHaveValue('12.100,00');
 await save(page).click();await expect(page.locator('.pe-row-status')).toContainText('Guardado en Hoja 1');
 await expect(page.locator('.pe-row-status')).toContainText(/Hoy \d\d:\d\d · Oscar/);
 expect(s.writes).toHaveLength(1);const c=s.writes[0].cambios;
 expect(Object.keys(c).sort()).toEqual(['costo','iva','recargo']);expect([c.costo,c.iva]).toEqual([10497.5,21]);
 expect(c.costo*(1+c.recargo/100)).toBeCloseTo(12100,4);
 await page.getByRole('button',{name:'Historial',exact:true}).click();
 for(const t of ['8.840,00','10,50 % → 21,00 %','33,33 % → 15,27 %','12.100,00'])await expect(page.locator('#pe-history')).toContainText(t);
});
test('volver al valor original no deja nada para guardar y un dato mal escrito no se guarda',async({page})=>{
 const s=await open(page,{base:true,products:[picada()]});
 const f=l=>page.getByLabel(l+' · Picada',{exact:true});
 for(const [l,otro,original] of [['Costo con IVA','9000','8840'],['Costo sin IVA','9000','8000'],['Margen','40','33,33'],['Precio con IVA','12000','11786,67'],['Precio sin IVA','12000','10.666,67']]){
  await editar(page,'Picada');await f(l).fill(otro);await expect(save(page)).toBeEnabled();
  await f(l).fill(original);await expect(save(page)).toBeDisabled();
 }
 await editar(page,'Picada');await f('IVA').selectOption('21');await f('IVA').selectOption('10.5');await expect(save(page)).toBeDisabled();
 for(const [l,v,m] of [['Precio con IVA','5000','por debajo del costo'],['Costo con IVA','0','costo de compra'],['Margen','-3','dos decimales'],['Costo con IVA','12,345','dos decimales'],['Precio con IVA','','dos decimales']]){
  await editar(page,'Picada');await f(l).fill(v);await f(l).press('Tab');
  await expect(page.locator('.pe-row-status')).toContainText(m);
  await save(page).click();expect(s.writes).toHaveLength(0);
  await page.getByRole('button',{name:'Descartar cambios'}).click();
  expect(await seis(page,'Picada')).toEqual(['8.000,00','10.5','8.840,00','33,33','10.666,67','11.786,67']);
 }
});
test('respeta el costo cargado sin IVA, los protegidos, la alícuota desconocida y quién puede editar',async({page})=>{
 const s=await open(page,{base:true,products:[
  base('N','Neto',{costo:100,margen:20,recargo:25,iva:21,venta:151.25},{neto:true}),
  base('F','Con fórmula',{costo:4746,margen:20,recargo:25,iva:21,venta:5932.5},{bloqueados:{costo:true}}),
  base('S','Sin alícuota',{costo:1000,margen:20,recargo:25,iva:null,venta:1250}),
  base('E','Especial',{costo:1000,margen:null,recargo:null,iva:21,venta:900},{motivo:'Cálculo especial. Revisá en Hoja 1.',bloqueados:{margen:true,recargo:true}})]});
 const f=(l,n)=>page.getByLabel(l+' · '+n,{exact:true});
 expect(await seis(page,'Neto')).toEqual(['100,00','21','121,00','25,00','125,00','151,25']);
 await editar(page,'Neto');await f('Costo con IVA','Neto').fill('1000');await expect(f('Costo sin IVA','Neto')).toHaveValue('826,45');
 await editar(page,'Con fórmula');await expect(f('Margen','Con fórmula')).toBeEnabled();
 await expect(f('Costo con IVA','Con fórmula')).toBeDisabled();await expect(f('Costo sin IVA','Con fórmula')).toBeDisabled();
 await f('Precio con IVA','Con fórmula').fill('6000');
 await editar(page,'Sin alícuota');await expect(f('Costo con IVA','Sin alícuota')).toBeEnabled();await expect(f('Costo sin IVA','Sin alícuota')).toBeDisabled();await f('IVA','Sin alícuota').selectOption('10.5');
 await expect(f('Costo sin IVA','Sin alícuota')).toBeEnabled();await expect(f('Costo sin IVA','Sin alícuota')).toHaveValue('904,98');
 for(const l of ['Costo con IVA','IVA','Margen','Precio con IVA'])await expect(f(l,'Especial')).toBeDisabled();
 await expect(f('Precio con IVA','Especial')).toHaveValue('900,00');
 await save(page).click();await expect(page.locator('#pe-message')).toHaveText('3 filas guardadas en Sheets.');
 expect(s.writes.map(w=>w.cambios)[0]).toEqual({costo:826.4463});expect(s.writes[2].cambios).toEqual({iva:10.5});
 expect(Object.keys(s.writes[1].cambios)).toEqual(['recargo']);
 await page.evaluate(()=>{window.PuestosMarcial={permite:k=>k!=='precios.editar',seccion:()=>true};PreciosEditor.cerrar();PreciosEditor.abrir();});
 for(const l of ['Costo con IVA','IVA','Margen','Precio con IVA'])await expect(f(l,'Neto')).toBeDisabled();
 await expect(page.locator('.pe-editar')).toHaveCount(0);
});
test('los seis importes entran sin desplazamiento en celular, tableta y PC',async({page},info)=>{
 await page.clock.setFixedTime('2026-12-30T15:00:00Z');
 await open(page,{base:true,products:[{...picada(),ultimo:{en:'2026-12-02T15:00:00Z',autor:'Oscar'}},base('B','Bondiola con un nombre bastante largo feteada x 5 kg',{costo:1234567.89,margen:20,recargo:25,iva:21,venta:1543209.86})]});
 for(const [w,h] of [[360,800],[820,1100],[1180,800],[1366,768],[1440,900]]){
  await page.setViewportSize({width:w,height:h});
  await editar(page,'Picada');await page.getByLabel('Costo con IVA · Picada').fill('9000');
  for(const q of ['#adm-precios','#pe-list'])expect(await page.locator(q).evaluate(e=>e.scrollWidth<=e.clientWidth),w+' '+q).toBe(true);
  expect(await page.locator('[data-pe-field=conVenta]').evaluateAll(l=>l.every(i=>i.scrollWidth<=i.clientWidth)),w+' importe cortado').toBe(true);
  await page.screenshot({path:info.outputPath('ancho-'+w+'.png')});
 }
 await expect(page.locator('.pe-row-status').first()).toContainText('2/12 12:00 · Oscar');
});
test('tocar un precio en Publicación abre los mismos seis importes',async({page},info)=>{
 const p=picada();
 const s=await open(page,{base:true,products:[p],publication:[{...p,base:undefined,precios:{kilo:11786.67,unidad:null,caja:null,publicar:true},bloqueados:{kilo:true},editor:p}]});
 await page.locator('[data-source=Lista]').click();await lapiz(page,'Picada').click();await page.getByRole('button',{name:/Editar precio · Picada/}).click();
 expect(await seis(page,'Picada')).toEqual(['8.000,00','10.5','8.840,00','33,33','10.666,67','11.786,67']);
 await expect(page.getByText('Guardar precio')).toBeDisabled();
 await page.getByLabel('Precio con IVA · Picada').fill('12000');
 await expect(page.locator('.pe-preview')).toContainText('12.000,00');
 await page.screenshot({path:info.outputPath('ventana.png')});
 await page.getByText('Guardar precio').click();await expect(page.locator('dialog')).toHaveCount(0);
 expect(s.writes).toHaveLength(1);expect(8840*(1+s.writes[0].cambios.recargo/100)).toBeCloseTo(12000,4);
});
test('la lista abre bloqueada y el lápiz habilita un solo producto',async({page},info)=>{
 const s=await open(page,{base:true,products:[picada(),{...picada(),identidad:{codigo:'B2',nombre:'Nalga',rubro:'Carnes'},version:'B2'}]});
 const f=(l,n)=>page.getByLabel(l+' · '+n,{exact:true}), abiertos=()=>page.locator('#pe-body [data-pe-field]:enabled').count();
 expect(await abiertos()).toBe(0);
 await page.screenshot({path:info.outputPath('bloqueada.png')});
 await lapiz(page,'Picada').click();
 expect(await abiertos()).toBe(6);await expect(f('Costo con IVA','Picada')).toBeFocused();await expect(f('Margen','Nalga')).toBeDisabled();
 // Sin cambios, abrir otro producto cierra el anterior.
 await lapiz(page,'Nalga').click();
 expect(await abiertos()).toBe(6);await expect(f('Margen','Picada')).toBeDisabled();
 // Con cambios sin guardar quedan abiertos los dos, y la cruz deja ese producto como estaba.
 await f('Costo con IVA','Nalga').fill('9000');await lapiz(page,'Picada').click();await f('Margen','Picada').fill('40');
 expect(await abiertos()).toBe(12);
 await page.getByRole('button',{name:'Cancelar los cambios · Nalga'}).click();
 await expect(f('Costo con IVA','Nalga')).toHaveValue('8.840,00');await expect(page.locator('#pe-pending')).toHaveText('1 fila sin guardar');
 expect(await abiertos()).toBe(6);
 await save(page).click();await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
 expect(await abiertos()).toBe(0);expect(s.writes.map(w=>w.cambios)).toEqual([{recargo:40}]);
 // Buscar, actualizar o volver a entrar también la deja bloqueada.
 await lapiz(page,'Nalga').click();await page.getByRole('button',{name:'Dejar de editar · Nalga'}).click();expect(await abiertos()).toBe(0);
 await lapiz(page,'Nalga').click();await page.evaluate(()=>{PreciosEditor.cerrar();PreciosEditor.abrir();});expect(await abiertos()).toBe(0);
 await lapiz(page,'Nalga').click();await page.getByRole('button',{name:'Actualizar',exact:true}).click();
 await expect(lapiz(page,'Nalga')).toBeEnabled();expect(await abiertos()).toBe(0);
});
test('el lápiz va entre el nombre y los importes, y abrir un producto no desacomoda los renglones',async({page})=>{
 const nombres=['Picada','Bondiola con un nombre bastante largo feteada x 5 kg','Nalga'];
 await open(page,{base:true,products:nombres.map((nombre,i)=>({...picada(),identidad:{codigo:'A'+i,nombre,rubro:'Carnes'},version:'v'+i}))});
 const caja=l=>l.boundingBox(), cerca=(a,b,t=1)=>expect(Math.abs(a-b)).toBeLessThanOrEqual(t);
 for(const w of [1180,1440,2560]){
  await page.setViewportSize({width:w,height:900});
  await page.evaluate(()=>{document.querySelector('#admin-modal').style.maxWidth='none';});
  const x=[];
  for(const n of nombres){
   const numero=page.getByLabel('Precio con IVA · '+n,{exact:true}), antes=await caja(numero);
   const [b,c]=await Promise.all([caja(lapiz(page,n)),caja(page.getByLabel('Costo sin IVA · '+n,{exact:true}).locator('..'))]);
   x.push(b.x);cerca(b.y+b.height/2,c.y+c.height/2);cerca(b.height,c.height,2);expect(b.x+b.width).toBeLessThan(c.x);expect(c.x-b.x-b.width).toBeLessThan(16);
   await lapiz(page,n).click();
   // El importe no se corre al abrir, y escribir no cambia el alto del renglón.
   const despues=await caja(numero), fila=page.locator('.pe-abierto');
   cerca(antes.x+antes.width,despues.x+despues.width);cerca(antes.y,despues.y);
   const alto=(await caja(fila)).height;await page.getByLabel('Margen · '+n,{exact:true}).fill('50');
   cerca(alto,(await caja(fila)).height);
   await page.getByRole('button',{name:'Cancelar los cambios · '+n,exact:true}).click();
  }
  for(const otro of x)cerca(otro,x[0],0.5);
 }
});
test('el último cambio muestra el nombre y no el correo de la cuenta',async({page})=>{
 await page.clock.setFixedTime('2026-12-30T15:00:00Z');
 await open(page,{base:true,products:['oscar.prueba@ejemplo.com','otra.persona@ejemplo.com','Joaquin'].map((autor,i)=>({...picada(),identidad:{codigo:'A'+i,nombre:'P'+i,rubro:'Carnes'},version:'v'+i,ultimo:{en:'2026-12-30T14:00:00Z',autor}}))});
 await page.evaluate(()=>{sb.auth.getSession=async()=>({data:{session:{access_token:'a',user:{id:'oscar',email:'oscar.prueba@ejemplo.com'}}}});state.who='Oscar';PreciosEditor.cerrar();PreciosEditor.abrir();});
 await expect(page.locator('.pe-row-status')).toHaveText(['Hoy 11:00 · Oscar','Hoy 11:00 · otra.persona','Hoy 11:00 · Joaquin']);
});
test('Costo con IVA y Precio con IVA se destacan de las otras columnas',async({page})=>{
 await open(page,{base:true,products:[picada(),{...picada(),identidad:{codigo:'B2',nombre:'Nalga',rubro:'Carnes'},version:'B2'}]});
 const estilo=l=>page.getByLabel(l+' · Picada',{exact:true}).evaluate(i=>{const c=getComputedStyle(i),m=getComputedStyle(i.closest('td'),'::after');return {alto:parseFloat(c.fontSize),peso:Number(c.fontWeight),color:c.color,marco:m.content==='none'?'':m.borderLeftWidth+' '+m.borderRightWidth};});
 for(const ancho of [1440,820,390]){
  await page.setViewportSize({width:ancho,height:900});
  const [costo,venta,comun]=await Promise.all(['Costo con IVA','Precio con IVA','Precio sin IVA'].map(estilo));
  expect(costo).toEqual(venta);expect(costo.peso).toBeGreaterThan(comun.peso);expect(costo.alto).toBeGreaterThan(comun.alto);
  expect(comun.marco).toBe('');expect(costo.marco).toBe(ancho===1440?'2px 2px':'');
 }
 for(const t of ['Costo con IVA','Precio con IVA']){await page.setViewportSize({width:1440,height:900});await expect(page.getByRole('columnheader',{name:t,exact:true})).toHaveCSS('background-color','rgb(24, 97, 81)');}
 // El marco no tapa los casilleros, y mientras se edita se sigue viendo en verde lo que se movió.
 await page.setViewportSize({width:1440,height:900});
 await lapiz(page,'Picada').click();await page.getByLabel('Costo con IVA · Picada').click();await page.getByLabel('Costo con IVA · Picada').fill('9000');
 await expect(page.locator('td:has([data-pe-field=conVenta]) .pe-calculado')).toHaveCSS('background-color','rgb(227, 245, 232)');
});
