const {test,expect} = require('@playwright/test');
const clone = value => JSON.parse(JSON.stringify(value));
const initial = [
  {identidad:{codigo:'C1',nombre:'CUADRADA',rubro:'Variedad Carnes'},precios:{kilo:19875,unidad:null,caja:null,publicar:true},bloqueados:{},tipoCaja:'CAJA',version:'v1',motivo:''},
  {identidad:{codigo:'5',nombre:'Crema 5 lts',rubro:'Lac Cor'},precios:{kilo:7301.538461538461,unidad:null,caja:null,publicar:false},bloqueados:{},tipoCaja:'CAJA',version:'v2',motivo:''},
  {identidad:{codigo:'',nombre:'Sin código',rubro:'Kalis'},precios:{kilo:null,unidad:100,caja:4800,publicar:false},bloqueados:{},tipoCaja:'CAJA',version:'v3',motivo:'Falta el código Dubix. Completalo en la lista para habilitar la edición.'},
  {identidad:{codigo:'P2',nombre:'Con fórmula',rubro:'Kalis'},precios:{kilo:null,unidad:800,caja:38400,publicar:true},bloqueados:{unidad:true,caja:true},tipoCaja:'CAJA',version:'v4',motivo:''}
];
async function open(page, options={}) {
  const state = {products:clone(initial), writes:[], operations:new Map(), history:[], failOnce:options.failOnce, conflict:options.conflict};
  await page.route('https://script.google.com/**',async route=>{
    const body=route.request().postDataJSON();
    let data;
    if(body.accion==='listar') {if(state.holdList) await state.holdList; data={productos:state.products};}
    if(body.accion==='estado') {const p=state.products.find(p=>p.identidad.codigo===body.identidad.codigo);data={coincide:true,publicar:p.precios.publicar,version:p.version};}
    if(body.accion==='historial') data=state.history;
    if(body.accion==='guardar') {
      state.writes.push(body);
      if(state.conflict)return route.fulfill({json:{ok:false,codigo:'CONFLICTO',mensaje:'Otro cambio se guardó antes. Actualizá el producto y revisá los valores.'}});
      if(state.operations.has(body.operacion))data=state.operations.get(body.operacion);
      else {
        const p=state.products.find(p=>p.identidad.codigo===body.identidad.codigo),before=clone(p.precios);
        Object.assign(p.precios,body.cambios);p.version+='x';
        data={guardado:true,producto:clone(p)};state.operations.set(body.operacion,data);
        state.history.push({nombre:p.identidad.nombre,en:'2026-12-02T15:00:00Z',autor:'Oscar',antes:before,despues:clone(p.precios),campos:Object.keys(body.cambios)});
      }
      if(state.failOnce){state.failOnce=false;return route.abort();}
    }
    await route.fulfill({json:{ok:true,datos:data}});
  });
  await page.route('**/editor-prueba',route=>route.fulfill({contentType:'text/html;charset=utf-8',body:`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="marca/tokens.css"><link rel="stylesheet" href="admin.css"><link rel="stylesheet" href="precios-editor.css"></head><body style="margin:0;font-family:var(--m-fuente)"><main id="admin-modal" style="height:95vh;max-width:1400px;margin:15px auto"><h1>Lista de precios</h1><section id="adm-precios" style="height:80vh;padding:16px"></section></main><script>window.sb={auth:{getSession:async()=>({data:{session:{access_token:'test.jwt.signature'}}})}};window.GestionUI={admin:()=>true};</script><script src="precios-editor.js"></script><script>PreciosEditor.abrir();</script></body></html>`}));
  await page.goto('http://127.0.0.1:4173/editor-prueba');
  await expect(page.locator('#pe-message')).toHaveText('4 productos en la lista original');
  return state;
}
test('guarda el precio y la publicación, comprueba el espejo y muestra el historial',async({page},testInfo)=>{
  const s=await open(page);
  await page.getByRole('button',{name:'CUADRADA',exact:true}).click();
  await page.screenshot({path:testInfo.outputPath('editor-escritorio.png')});
  await page.getByLabel('Precio por kilo', {exact:true}).fill('20123,45');
  await page.getByLabel('Publicar en la lista para clientes').uncheck();
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.locator('#pe-message')).toHaveText('Guardado en Sheets.');
  await expect(page.locator('#pe-status')).toHaveText('El producto ya está fuera de la lista pública.');
  expect(s.writes[0].cambios).toEqual({kilo:20123.45,publicar:false});
  await page.getByRole('button',{name:'Historial',exact:true}).click();
  await expect(page.locator('.pe-history')).toContainText('Oscar');
  await expect(page.locator('.pe-history')).toContainText('20.123,45');
});
test('reintentar después de perder la respuesta conserva operación e importes decimales',async({page})=>{
  const s=await open(page,{failOnce:true});
  await page.getByRole('button',{name:'Crema 5 lts',exact:true}).click();
  await page.getByLabel('Publicar en la lista para clientes').check();
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.getByRole('button',{name:'Reintentar guardado'})).toBeEnabled();
  await expect(page.getByLabel('Precio por kilo',{exact:true})).toBeDisabled();
  await page.getByRole('button',{name:'Reintentar guardado'}).click();
  await expect(page.locator('#pe-message')).toHaveText('Guardado en Sheets.');
  expect(s.writes[0].operacion).toBe(s.writes[1].operacion);
  expect(s.writes[0].cambios).toEqual({publicar:true});
  expect(s.products[1].precios.kilo).toBe(7301.538461538461);
  expect(s.history).toHaveLength(1);
});
test('conserva fórmulas y señala productos que requieren verificar su código',async({page})=>{
  const s=await open(page);
  await page.getByRole('button',{name:'Sin código',exact:true}).click();
  await expect(page.getByRole('button',{name:'Guardar cambios'})).toBeDisabled();
  await expect(page.locator('.pe-warning')).toContainText('Falta el código Dubix');
  await page.getByRole('button',{name:'Con fórmula',exact:true}).click();
  await expect(page.getByLabel('Precio por unidad',{exact:false})).toBeDisabled();
  await page.getByLabel('Publicar en la lista para clientes').uncheck();
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.locator('#pe-message')).toHaveText('Guardado en Sheets.');
  expect(s.writes[0].cambios).toEqual({publicar:false});
});
test('el conflicto mantiene el borrador y exige recargar antes de sobrescribir',async({page})=>{
  const s=await open(page,{conflict:true});
  await page.getByRole('button',{name:'CUADRADA',exact:true}).click();
  await page.getByLabel('Precio por kilo',{exact:true}).fill('22000');
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.locator('#pe-message')).toContainText('Otro cambio');
  await expect(page.getByLabel('Precio por kilo',{exact:true})).toHaveValue('22000');
  expect(s.history).toHaveLength(0);
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(page.locator('#pe-message')).toContainText('Guardá o descartá');
});
test('la edición y el historial permiten volver a la lista en el teléfono',async({page},testInfo)=>{
  await page.setViewportSize({width:390,height:844});
  await open(page);
  await page.getByRole('button',{name:'CUADRADA',exact:true}).click();
  await expect(page.getByRole('button',{name:'Guardar cambios'})).toBeVisible();
  await page.screenshot({path:testInfo.outputPath('editor-celular.png')});
  await page.getByLabel('Precio por kilo',{exact:true}).fill('20100');
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.locator('#pe-message')).toHaveText('Guardado en Sheets.');
  await page.getByRole('button',{name:'Volver a la lista'}).click();
  await expect(page.locator('#pe-list')).toBeVisible();
  await page.getByRole('button',{name:'Historial',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Últimos cambios'})).toBeVisible();
  await page.getByRole('button',{name:'Volver a la lista'}).click();
  await expect(page.locator('#pe-list')).toBeVisible();
});
test('actualizar evita perder una edición durante la lectura y normaliza importes equivalentes',async({page})=>{
  const s=await open(page);
  await page.getByRole('button',{name:'CUADRADA',exact:true}).click();
  let release;
  s.holdList=new Promise(resolve=>{release=resolve;});
  await page.getByRole('button',{name:'Actualizar',exact:true}).click();
  await expect(page.getByLabel('Precio por kilo',{exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Guardar cambios'})).toBeDisabled();
  s.products[0].precios.kilo=20100;s.products[0].version='v5';release();
  await expect(page.getByLabel('Precio por kilo',{exact:true})).toBeEnabled();
  await expect(page.getByLabel('Precio por kilo',{exact:true})).toHaveValue('20100');
  await page.getByLabel('Precio por kilo',{exact:true}).fill('20100.0');
  await page.getByRole('button',{name:'Guardar cambios'}).click();
  await expect(page.locator('#pe-message')).toHaveText('No hay cambios para guardar.');
  await page.getByRole('button',{name:'Crema 5 lts',exact:true}).click();
  await expect(page.locator('#pe-detail h3')).toHaveText('Crema 5 lts');
  expect(s.writes).toHaveLength(0);
});
