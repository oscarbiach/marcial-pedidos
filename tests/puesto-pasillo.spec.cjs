const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 1360, height: 768 } });

test('Puesto Pasillo activa el navegador y solo consulta la vista seleccionada', async ({ page }) => {
  const clave = 'a'.repeat(64);
  const consultas = [];
  let revocado = false;
  const item = { producto: 'Pan para hamburguesa', cantidad: 3, medida: 'caja' };
  const filas = {
    retiros_tarjetas: [
      ...['Almacén del Centro', 'Rotisería La Esquina', 'Bar La Plaza'].map(cliente =>
        ({ cliente, fecha: '2026-12-02', listo: false, items: [{ ...item, producto: 'Pan clásico' }] })),
      { cliente: 'Cliente de prueba', fecha: '2026-12-02', listo: true,
        items: [item, ...Array.from({ length: 6 }, (_, i) => ({ ...item, producto: 'Producto extra ' + (i + 1) }))] }
    ],
    pedidos: [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: true, numero: 24, listo: true,
      items: [item, { ...item, cantidad: 2 }] }]
  };
  await page.route('**/rest/v1/rpc/puesto_pasillo_tablero', async route => {
    const consulta = route.request().postDataJSON();
    consultas.push(consulta.p_vista);
    expect(consulta.p_clave).toBe(clave);
    expect(route.request().headers()).not.toHaveProperty('authorization');
    await route.fulfill(revocado ? { status: 401, json: { code: '42501' } }
      : { json: { filas: filas[consulta.p_vista], actualizado: '2026-12-02T12:42:00Z' } });
  });
  const url = 'http://localhost:4173/puesto-pasillo.html';
  await page.clock.install();
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Activá este navegador' })).toBeVisible();
  expect(consultas).toHaveLength(0);

  await page.goto(url + '#activar=' + clave);
  await expect(page.getByText('Actualizado 09:42')).toBeVisible();
  await expect(page.locator('#ps-preparando > li')).toHaveCount(2);
  await expect(page.locator('#ps-listos h3').first()).toHaveText('Cliente de prueba');
  await expect(page.locator('#ps-listos .ps-productos-retiro li').first()).toHaveText('Pan para hamburguesa3 cajas');
  await expect(page.locator('#ps-listos').getByText('02/12/2026').first()).toBeVisible();
  await expect(page.locator('#ps-retiros').getByText('024', { exact: true })).toHaveCount(0);
  expect(consultas).toEqual(['retiros_tarjetas']);
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
  await page.clock.fastForward(12000);
  await expect(page.locator('#ps-listos').getByText('Producto extra 6')).toBeVisible();
  await expect(page.locator('#ps-preparando').getByText('Bar La Plaza')).toBeVisible();

  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar pedido' }).fill('024');
  await page.locator('#ps-lista-pedidos').getByText('Cliente de prueba').click();
  await expect(page.getByText('3 cajas · Pan para hamburguesa')).toBeVisible();
  await page.getByRole('button', { name: 'Stock comprometido' }).click();
  const stock = page.locator('#stock-pantalla');
  await expect(stock.getByRole('heading', { name: 'Pedidos de clientes' })).toBeVisible();
  await expect(stock.locator('.sc-cliente')).toContainText('Cliente de prueba');
  await expect(stock.locator('.sc-cliente')).toContainText('5 cajas');
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('panes');
  await expect(stock.locator('#sc-lista button')).toContainText('5 cajas');
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('freezer');
  await expect(stock.getByText('5 cajas')).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('panes');
  await stock.getByRole('button', { name: 'Ver en monitor' }).click();
  await expect(stock.locator('.sm-marca h1')).toHaveText('Stock comprometido');
  await expect(stock.locator('#sm-sector')).toHaveText('Panes');
  await expect(stock.locator('#sm-filas')).toContainText('Cliente de prueba');
  await expect(stock.locator('#sm-cantidad')).toHaveText('5 cajas');
  await stock.getByRole('button', { name: 'Salir', exact: true }).click();
  await expect(stock.locator('#sc-lista button')).toContainText('5 cajas');

  await page.goto(url + '?vista=stock&pantalla=comprometido');
  await expect(stock.locator('#sm-cantidad')).toHaveText('5 cajas');
  await stock.getByRole('button', { name: 'Salir', exact: true }).click();

  revocado = true;
  await page.getByRole('button', { name: 'Retiros', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activá este navegador' })).toBeVisible();
  await expect(page.getByText('El acceso venció o fue reemplazado.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('marcial.puesto-pasillo'))).toBeNull();
});
