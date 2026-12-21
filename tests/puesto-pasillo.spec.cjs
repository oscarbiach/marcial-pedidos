const { test, expect } = require('@playwright/test');

test.use({ viewport: { width: 1360, height: 768 }, serviceWorkers: 'block' });

test('PASILLO abre la app normal y entra y sale del kiosco con su sesión', async ({ page }) => {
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
        items: [item, ...Array.from({ length: 5 }, (_, i) => ({ ...item, producto: 'Producto extra ' + (i + 1) }))] },
      ...Array.from({ length: 5 }, (_, i) => ({
        cliente: 'Retiro extra ' + (i + 1), fecha: '2026-12-02', listo: true, items: i === 0 ? [item, item] : [item]
      }))
    ],
    stock_consulta: [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: true,
      items: [item, { ...item, cantidad: 2 }] }]
  };
  await page.route('https://**/*', route => route.abort());
  await page.route('**/vendor/supabase-*.min.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.supabase = { createClient: () => ({
      auth: {
        getSession: async () => ({ data: { session: JSON.parse(localStorage.getItem('test.session')) } }),
        setSession: async () => {
          const sesion = { access_token: 'operativo', user: { app_metadata: { marcial_perfil: 'pasillo' } } };
          localStorage.setItem('test.session', JSON.stringify(sesion));
          return { data: { session: sesion } };
        },
        onAuthStateChange: () => ({})
      },
      from() {
        const consulta = new Proxy({}, { get: (_, metodo) => metodo === 'then'
          ? resolver => Promise.resolve({ data: [] }).then(resolver)
          : () => consulta });
        return consulta;
      },
      rpc: async name => ({ data: name === 'puesto_pasillo_kiosco' ? '${clave}'
        : name === 'marcial_viajes' ? {viajes:[], libres:[], plan:false}
        : name === 'seg_yo' ? { nombre: 'PASILLO', ve_todo: true, gestor: false } : [] }),
      channel() {
        const canal = { on: () => canal, subscribe: fn => { fn?.('SUBSCRIBED'); return canal; } };
        return canal;
      },
      removeChannel() {}
    }) };` }));
  await page.route('**/functions/v1/login-pasillo', route => {
    const { pin, quien } = route.request().postDataJSON();
    expect(quien).toBe('PASILLO');
    return route.fulfill(pin === '354729'
      ? { json: { quien, access_token: 'operativo', refresh_token: 'refresco' } }
      : { status: 400, json: { error: 'PIN incorrecto para PASILLO' } });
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
  await pin.fill('354729');
  await pin.press('Enter');
  const botonKiosco = page.getByRole('button', { name: 'Modo kiosco', exact: true });
  await expect(botonKiosco).toBeVisible();
  await expect(page.locator('#whoBtn')).toHaveText('PASILLO');
  await expect(page.locator('#pcNav > button:visible')).toHaveText(['Módulos']);
  const mas = page.locator('#pcNav .nav-mas');
  await mas.click();
  await expect(page.locator('#pcNav-secciones button:visible')).toHaveText(['Inicio','Cargar','Pedidos','Reparto','Clientes','Consultar precios','Stock','Llegadas','Notas']);
  await mas.click();
  await expect(page.locator('#adminBtn')).toBeHidden();
  expect(consultas).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1360);
  for (const tab of ['cargar', 'clientes', 'whatsapp', 'stock', 'llegadas', 'notas', 'pedidos', 'reparto']) {
    const boton = page.locator('#pcNav [data-tab="' + tab + '"]');
    if (!await boton.isVisible()) await mas.click();
    await boton.click();
    await expect(page.locator('#tab-' + tab)).toBeVisible();
  }
  await expect(page.locator('#vj-titulo')).toBeVisible();
  await expect(page.locator('#tab-reparto')).not.toContainText('Cannot read');
  await botonKiosco.click();
  await expect(page).toHaveURL(/puesto-pasillo\.html\?vista=stock$/);
  const opciones = page.locator('.ps-menu [data-vista]');
  await expect(opciones).toHaveText(['Stock comprometido', 'Pedidos']);
  await expect.poll(() => consultas).toEqual(['stock_consulta']);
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
  await page.route('**/api/camaras**',r=>r.fulfill({json:{camaras:[]}}));
  await page.getByRole('button',{name:'Ver cámaras',exact:true}).click();
  const camara=page.locator('#camara-configuracion');
  await expect(camara).toBeVisible();
  await expect(camara.locator('[role=status]')).toHaveText('Cámara sin conectar.');
  await camara.getByRole('button',{name:'Cerrar cámaras'}).click();
  await expect(camara).not.toBeVisible();

  await expect(page.getByText('Actualizado 09:42')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Listos para retirar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'En preparación' })).toHaveCount(0);
  await expect(page.locator('#ps-retiros').getByText('Almacén del Centro')).toHaveCount(0);
  await expect(page.locator('#ps-listos h3').first()).toHaveText('Cliente de prueba');
  await expect(page.locator('#ps-listos .ps-productos-retiro li').first()).toHaveText('Pan para hamburguesa3 cajas');
  await expect(page.locator('#ps-listos').getByText('02/12/2026').first()).toBeVisible();
  await expect(page.locator('#ps-retiros').getByText('024', { exact: true })).toHaveCount(0);
  expect(consultas.at(-1)).toBe('retiros_tarjetas');
  const lista = page.locator('#ps-listos');
  const pie = page.locator('#ps-pagina-listos');
  await expect(lista.locator('.ps-tarjeta')).toHaveCount(6);
  await expect(lista.getByText('Producto extra 5')).toBeVisible();
  await expect(pie).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
  await page.clock.fastForward(12000);
  await expect(lista.locator('.ps-tarjeta')).toHaveCount(6);
  await expect(pie).toBeHidden();
  await expect(page.locator('#ps-retiros').getByText('Bar La Plaza')).toHaveCount(0);

  await page.setViewportSize({ width: 1360, height: 640 });
  await expect(pie).toBeHidden();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(640);
  await page.setViewportSize({ width: 1360, height: 500 });
  await expect(pie).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(500);
  await page.setViewportSize({ width: 1360, height: 768 });
  await expect(pie).toBeHidden();
  await expect(lista.locator('.ps-tarjeta')).toHaveCount(6);

  const pedidoLargo = filas.retiros_tarjetas[3];
  pedidoLargo.items = Array.from({ length: 36 }, (_, i) => ({ ...item, producto: 'Renglón ' + (i + 1) }));
  await page.clock.fastForward(10000);
  await expect(pie).toBeVisible();
  const paginas = Number((await pie.textContent()).split(' de ')[1]);
  const renglones = new Set();
  for (let i = 0; i < paginas; i++) {
    const productos = await lista.getByText(/^Renglón /).allTextContents();
    productos.forEach(producto => renglones.add(producto));
    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(768);
    if (i + 1 < paginas) {
      const consulta = page.waitForResponse('**/rest/v1/rpc/puesto_pasillo_tablero');
      await page.clock.fastForward(12000);
      await (await consulta).finished();
    }
  }
  expect(renglones.size).toBe(36);

  const nuevoListo = filas.retiros_tarjetas[0];
  nuevoListo.listo = true;
  pedidoLargo.items = [item];
  await page.clock.fastForward(10000);
  await expect(page.locator('#ps-listos').getByText(nuevoListo.cliente)).toBeVisible();
  for (const tarjeta of filas.retiros_tarjetas) tarjeta.listo = false;
  await page.clock.fastForward(10000);
  await expect(page.locator('#ps-listos')).toHaveText('No hay pedidos listos para retirar hoy');

  await page.getByRole('button', { name: 'Volver a la app' }).click();
  await expect(botonKiosco).toBeVisible();
  await expect(page.locator('#tab-reparto')).toBeVisible();
  expect(cerrada).toBe(true);
  expect(await page.evaluate(() => localStorage.getItem('marcial.pasillo.sesion'))).toBeNull();

  await botonKiosco.click();
  await expect(stock.locator('.sc-cliente')).toContainText('5 cajas');
  revocado = true;
  await page.getByRole('button', { name: 'Pedidos', exact: true }).click();
  await expect(botonKiosco).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('marcial.pasillo.sesion'))).toBeNull();
});
