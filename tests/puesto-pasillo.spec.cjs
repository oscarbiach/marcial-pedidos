const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 1360, height: 768 } });

test('Puesto Pasillo activa el navegador y solo consulta la vista seleccionada', async ({ page }) => {
  const clave = 'a'.repeat(64);
  const consultas = [];
  let revocado = false;
  const filas = {
    retiros: [ ...Array.from({ length: 9 }, (_, i) => ({ numero: i + 1, listo: false })), { numero: 24, listo: true } ],
    pedidos: [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: true, numero: 24, listo: true,
      items: [{ producto: 'Pan para hamburguesa', cantidad: 3, medida: 'caja' }] }],
    stock: [{ producto: 'Pan para hamburguesa', fecha: '2026-12-02', cantidad: 5, medida: 'caja' }]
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
  await page.goto(url);
  await expect(page.getByRole('heading', { name: 'Activá este navegador' })).toBeVisible();
  expect(consultas).toHaveLength(0);

  await page.goto(url + '#activar=' + clave);
  await expect(page.getByText('Actualizado 09:42')).toBeVisible();
  await expect(page.locator('#ps-preparando li')).toHaveCount(9);
  await expect(page.locator('#ps-listos li')).toHaveText('024');
  await expect(page.getByText('Cliente de prueba')).toHaveCount(0);
  expect(consultas).toEqual(['retiros']);
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);

  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await page.getByRole('searchbox', { name: 'Buscar pedido' }).fill('024');
  await page.getByText('Cliente de prueba').click();
  await expect(page.getByText('3 cajas · Pan para hamburguesa')).toBeVisible();
  await page.getByRole('button', { name: 'Stock comprometido' }).click();
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('panes');
  await expect(page.getByText('5 cajas')).toBeVisible();
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('freezer');
  await expect(page.getByText('5 cajas')).toHaveCount(0);

  revocado = true;
  await page.getByRole('button', { name: 'Retiros', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Activá este navegador' })).toBeVisible();
  await expect(page.getByText('El acceso venció o fue reemplazado.')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('marcial.puesto-pasillo'))).toBeNull();
});
