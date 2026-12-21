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
        Object.assign(p.precios,body.cambios);if(p.base)p.precios.venta=p.precios.costo/(1-p.precios.margen/100);p.version+='x';
        data={guardado:true,producto:clone(p)};state.operations.set(body.operacion,data);
        state.history.push({nombre:p.identidad.nombre,en:'2026-12-02T15:00:00Z',autor:'Oscar',antes:before,despues:clone(p.precios),campos:Object.keys(body.cambios)});
      }
      if(state.failOnce && (!options.failCode || body.identidad.codigo===options.failCode)){state.failOnce=false;return route.abort();}
    }
    await route.fulfill({json:{ok:true,datos:data}});
  });
  await page.route('**/editor-prueba',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="marca/tokens.css"><link rel="stylesheet" href="admin.css"><link rel="stylesheet" href="precios-editor.css"><link rel="stylesheet" href="administracion-vista.css"></head><body style="margin:0;font-family:var(--m-fuente)"><main id="admin-modal" style="height:95vh;max-width:1400px;margin:15px auto"><h1>Lista de precios</h1><section id="adm-precios" style="height:80vh;padding:16px"></section></main><script>window.sb={auth:{getSession:async()=>({data:{session:{access_token:'test.jwt.signature',user:{id:'oscar'}}}})}};window.GestionUI={admin:()=>true};</script><script src="precios-editor.js"></script><script>PreciosEditor.abrir();</script></body></html>`}));
  await page.goto(testURL+'/editor-prueba');
  await expect(page.locator('#pe-message')).toHaveText(state.products.length+' productos en la lista original');
  return state;
}
const cell=(page,field,name)=>page.getByLabel(field+' · '+name,{exact:true});
const save=page=>page.getByRole('button',{name:'Guardar cambios',exact:true});
test('muestra dos decimales, redondea ediciones y conserva la precisión de precios sin cambios',async({page})=>{
  const s=await open(page);
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('19875,00');
  await expect(cell(page,'Precio por kilo','Crema 5 lts')).toHaveValue('7301,54');
  await cell(page,'Precio por kilo','Crema 5 lts').fill('7301.54');
  await expect(save(page)).toBeDisabled();
  await cell(page,'Precio por kilo','CUADRADA').fill('20000,005');
  await cell(page,'Publicar','Crema 5 lts').check();
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('20000,01');
  expect(s.writes.map(w=>w.cambios)).toEqual([{kilo:20000.01},{publicar:true}]);
  expect(s.products[1].precios.kilo).toBe(7301.538461538461);
});
test('edita varias filas en la grilla y guarda únicamente las celdas modificadas',async({page},testInfo)=>{
  const s=await open(page);
  await page.screenshot({path:testInfo.outputPath('grilla-escritorio.png')});
  await cell(page,'Precio por kilo','CUADRADA').fill('20123,45');
  await cell(page,'Publicar','CUADRADA').uncheck();
  await cell(page,'Publicar','Crema 5 lts').check();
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
  const price=cell(page,'Precio por kilo','CUADRADA');
  await price.fill('23000');
  await price.press('Tab');
  await expect(cell(page,'Precio por unidad','CUADRADA')).toBeFocused();
  await expect(price).toHaveValue('23000');
  expect(await page.evaluate(()=>window.cellRemoved)).toBe(false);
});
test('una respuesta perdida en la segunda fila reintenta solo esa operación',async({page})=>{
  const s=await open(page,{failOnce:true,failCode:'5'});
  await cell(page,'Precio por kilo','CUADRADA').fill('21000');
  await cell(page,'Publicar','Crema 5 lts').check();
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
  await expect(cell(page,'Precio por unidad','Con fórmula')).toBeDisabled();
  await cell(page,'Precio por kilo','CUADRADA').fill('21000');
  await cell(page,'Precio por kilo','Crema 5 lts').fill('-1');
  await save(page).click();
  await expect(page.locator('#pe-message')).toContainText('Crema 5 lts');
  expect(s.writes).toHaveLength(0);
  await cell(page,'Precio por kilo','Crema 5 lts').fill('7301,538461538461');
  await cell(page,'Publicar','Con fórmula').uncheck();
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('2 filas guardadas en Sheets.');
  expect(s.writes[1].cambios).toEqual({publicar:false});
});
test('conserva las filas pendientes tras un conflicto y no repite las ya guardadas',async({page})=>{
  const s=await open(page,{conflict:true,conflictCode:'5'});
  await cell(page,'Precio por kilo','CUADRADA').fill('22000');
  await cell(page,'Precio por kilo','Crema 5 lts').fill('7400');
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
  await cell(page,'Precio por kilo','Producto 0').fill('25000');
  await page.getByRole('button',{name:'Siguiente',exact:true}).click();
  await cell(page,'Precio por kilo','Producto 50').fill('26000');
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
  await cell(page,'Precio por kilo','CUADRADA').fill('20100');
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
  expect(await page.locator('#adm-precios').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  expect(await page.locator('#pe-list').evaluate(e=>e.scrollWidth<=e.clientWidth)).toBe(true);
  await page.screenshot({path:testInfo.outputPath('grilla-celular.png')});
});
test('actualizar bloquea la edición durante la lectura y los valores equivalentes no ensucian la fila',async({page})=>{
  const s=await open(page); let release;
  s.holdList=new Promise(resolve=>{release=resolve;});
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toBeDisabled();
  s.products[0].precios.kilo=20100;s.products[0].version='v5';release();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toBeEnabled();
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('20100,00');
  await cell(page,'Precio por kilo','CUADRADA').fill('20100.0');
  await expect(save(page)).toBeDisabled();
  expect(s.writes).toHaveLength(0);
});
test('reabrir conserva borradores y reutiliza datos sin duplicar eventos; otro usuario no los hereda',async({page})=>{
  const s=await open(page);
  await cell(page,'Precio por kilo','CUADRADA').fill('21500');
  for(let i=0;i<3;i++){
    await page.evaluate(()=>{PreciosEditor.cerrar();PreciosEditor.abrir();});
    await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('21500');
  }
  expect(s.reads).toBe(1);
  await save(page).click();
  await expect(page.locator('#pe-message')).toHaveText('1 fila guardada en Sheets.');
  expect(s.writes).toHaveLength(1);
  await cell(page,'Precio por kilo','CUADRADA').fill('99999');
  await page.evaluate(()=>{PreciosEditor.cerrar();sb.auth.getSession=async()=>({data:{session:{access_token:'another',user:{id:'joaquin'}}}});PreciosEditor.abrir();});
  await expect(cell(page,'Precio por kilo','CUADRADA')).toHaveValue('21500,00');
  await expect(save(page)).toBeDisabled();
  expect(s.reads).toBe(2);
});

test('Hoja 1 permite previsualizar y guardar costo y margen sin perder borradores',async({page},info)=>{
 const s=await open(page,{base:true,products:[{...initial[0],base:true,medida:'kg',precios:{costo:800,margen:20,venta:1000}}]});
 const costo=page.getByLabel('Costo con IVA · CUADRADA'), margen=page.getByLabel('Margen · CUADRADA');
 await expect(page.locator('#pe-body')).not.toContainText('IVA incluido');
 const [c,m]=await Promise.all([costo.boundingBox(),margen.boundingBox()]);
 expect(Math.abs(c.y-m.y)).toBeLessThan(1);
 await costo.fill('900');await margen.fill('25');
 await expect(page.locator('.pe-sale')).toContainText('1.200,00');
 await page.screenshot({path:info.outputPath('costos.png')});
 await page.locator('[data-source=Lista]').click();await expect(costo).toHaveValue('900');
 await margen.fill('100');await save(page).click();expect(s.writes).toHaveLength(0);
 await margen.fill('25');await save(page).click();
 await expect(page.locator('.pe-row-status')).toContainText('Guardado en Hoja 1');
 expect(s.writes[0].origen).toBe('1');expect(s.writes[0].cambios).toEqual({costo:900,margen:25});
});

test('aumento masivo por proveedor incluye otras páginas y permite quitar excepciones',async({page},info)=>{
 const products=Array.from({length:55},(_,i)=>({identidad:{codigo:'P'+i,nombre:'Queso '+i,rubro:i===54?'Otro':'Finca'},base:true,version:'v'+i,precios:{costo:800,margen:20,venta:1000},bloqueados:{costo:i===53}}));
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
 const p={...initial[0],base:true,filaBase:2,version:'v',precios:{costo:800,margen:20,venta:1000}};
 await open(page,{base:true,products:[p],publication:[{...initial[0],editor:p,filaBase:2,bloqueados:{kilo:true}}]});
 await page.locator('[data-source=Lista]').click();await page.getByRole('button',{name:/Editar precio · CUADRADA/}).click();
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
