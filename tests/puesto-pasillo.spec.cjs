const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 1360, height: 768 } });

test('PASILLO ingresa con PIN y solo muestra Stock comprometido y Pedidos', async ({ page }) => {
  const clave = 'a'.repeat(64);
  const consultas = [];
  let cerrada = false;
  let revocado = false;
  const item = { producto: 'Pan para hamburguesa', cantidad: 3, medida: 'caja' };
  const filas = {
    retiros_tarjetas: [
      ...['Almacén del Centro', 'Rotisería La Esquina', 'Bar La Plaza'].map(cliente =>
        ({ cliente, fecha: '2026-12-02', listo: false, items: [{ ...item, producto: 'Pan clásico' }] })),
      { cliente: 'Cliente de prueba', fecha: '2026-12-02', listo: true,
        items: [item, ...Array.from({ length: 6 }, (_, i) => ({ ...item, producto: 'Producto extra ' + (i + 1) }))] }
    ],
    stock_consulta: [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: true,
      items: [item, { ...item, cantidad: 2 }] }]
  };
  await page.route('https://**/*', route => route.abort());
  await page.route('**/vendor/supabase-*.min.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.supabase = { createClient: () => ({ auth: {
      getSession: async () => ({ data: { session: localStorage.getItem('test.personal') ? { access_token: 'test' } : null } }),
      signOut: async opciones => {
        localStorage.setItem('test.scope', opciones.scope);
        localStorage.removeItem('test.personal');
        return {};
      },
      onAuthStateChange: () => ({})
    }}) };` }));
  await page.route('**/rest/v1/rpc/puesto_pasillo_iniciar', route => {
    const valido = route.request().postDataJSON().p_pin === '354729';
    return route.fulfill({ json: valido ? { ok: true, clave } : { ok: false, error: 'PIN incorrecto para PASILLO' } });
  });
  await page.route('**/rest/v1/rpc/puesto_pasillo_cerrar', route => {
    cerrada = route.request().postDataJSON().p_clave === clave;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/rest/v1/rpc/puesto_pasillo_tablero', async route => {
    const consulta = route.request().postDataJSON();
    consultas.push(consulta.p_vista);
    expect(consulta.p_clave).toBe(clave);
    expect(route.request().headers()).not.toHaveProperty('authorization');
    await route.fulfill(revocado ? { status: 401, json: { code: '42501' } }
      : { json: { filas: filas[consulta.p_vista], actualizado: '2026-12-02T12:42:00Z' } });
  });
  const root = 'http://localhost:4173/';
  const url = root + 'puesto-pasillo.html';
  await page.clock.install();
  await page.goto(url + '#activar=' + clave);
  await expect(page.locator('#whoPinName')).toHaveText('PASILLO');
  expect(consultas).toHaveLength(0);
  expect(new URL(page.url()).hash).toBe('');
  expect(await page.evaluate(() => localStorage.getItem('marcial.pasillo.sesion'))).toBeNull();

  await page.getByRole('button', { name: 'No soy yo' }).click();
  await page.getByRole('button', { name: 'Mateo', exact: true }).click();
  await expect(page.locator('#pinInput')).toHaveAttribute('maxlength', '4');
  await page.getByRole('button', { name: 'No soy yo' }).click();
  await page.getByRole('button', { name: 'PASILLO', exact: true }).click();
  const pin = page.locator('#pinInput');
  await expect(pin).toHaveAttribute('maxlength', '6');
  await pin.fill('111111');
  await pin.press('Enter');
  await expect(page.locator('#pinError')).toHaveText('PIN incorrecto para PASILLO');
  await page.evaluate(() => {
    localStorage.setItem('test.personal', '1');
    localStorage.setItem('dm_ped_who', 'Oscar');
    localStorage.setItem('dm_ped_cache', 'historial de ejemplo');
  });
  await pin.fill('354729');
  await pin.press('Enter');
  await expect(page).toHaveURL(/puesto-pasillo\.html\?vista=stock$/);
  const opciones = page.locator('.ps-menu [data-vista]');
  await expect(opciones).toHaveText(['Stock comprometido', 'Pedidos']);
  await expect.poll(() => consultas).toEqual(['stock_consulta']);
  expect(await page.evaluate(() => [
    localStorage.getItem('test.scope'), localStorage.getItem('dm_ped_who'), localStorage.getItem('dm_ped_cache')
  ])).toEqual(['local', null, null]);
  expect(new URL(page.url()).hash).toBe('');

  const stock = page.locator('#stock-pantalla');
  await expect(stock.getByRole('heading', { name: 'Pedidos de clientes' })).toBeVisible();
  await expect(stock.locator('.sc-cliente')).toContainText('5 cajas');
  await page.getByRole('combobox', { name: 'Sector' }).selectOption('panes');
  await stock.getByRole('button', { name: 'Ver en monitor' }).click();
  await expect(stock.locator('#sm-cantidad')).toHaveText('5 cajas');
  await expect(stock.locator('#sm-filas')).toContainText('Cliente de prueba');
  await stock.getByRole('button', { name: 'Salir', exact: true }).click();

  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Retiros de hoy', exact: true })).toBeVisible();
  await expect(page.getByText('Actualizado 09:42')).toBeVisible();
  await expect(page.locator('#ps-preparando > li')).toHaveCount(2);
  await expect(page.locator('#ps-listos h3').first()).toHaveText('Cliente de prueba');
  await expect(page.locator('#ps-listos .ps-productos-retiro li').first()).toHaveText('Pan para hamburguesa3 cajas');
  await expect(page.locator('#ps-listos').getByText('02/12/2026').first()).toBeVisible();
  await expect(page.locator('#ps-retiros').getByText('024', { exact: true })).toHaveCount(0);
  expect(consultas.at(-1)).toBe('retiros_tarjetas');
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
  await page.clock.fastForward(12000);
  await expect(page.locator('#ps-listos').getByText('Producto extra 6')).toBeVisible();
  await expect(page.locator('#ps-preparando').getByText('Bar La Plaza')).toBeVisible();

  filas.retiros_tarjetas = [];
  await page.clock.fastForward(10000);
  await expect(page.locator('#ps-preparando')).toHaveText('Sin retiros de hoy en preparación');

  await page.getByRole('button', { name: 'Cambiar usuario' }).click();
  await expect(page.getByRole('button', { name: 'PASILLO', exact: true })).toBeVisible();
  expect(cerrada).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('marcial.pasillo.sesion'))).toBeNull();

  await page.getByRole('button', { name: 'PASILLO', exact: true }).click();
  await pin.fill('354729');
  await pin.press('Enter');
  await expect(stock.locator('.sc-cliente')).toContainText('5 cajas');
  revocado = true;
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await expect(page.locator('#whoPinName')).toHaveText('PASILLO');
  expect(await page.evaluate(() => localStorage.getItem('marcial.pasillo.sesion'))).toBeNull();
});
