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
  const root = require('./entorno.cjs').localhost+'/';
  const url = root + 'puesto-pasillo.html';
  await page.clock.install({ time: new Date('2026-12-02T12:42:00Z') });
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
  await expect(page.getByRole('heading',{name:'Mis rutas'})).toBeVisible();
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
  await expect(page.getByRole('button',{name:'Ver cámaras',exact:true})).toHaveCount(0);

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

test('Pasillo consulta cada 10 segundos de día y una vez por minuto de noche sin nadie', async ({ browser }) => {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1360, height: 768 } });
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  let n = 0;
  let falla = false;
  let filas = [];
  await page.route('https://**/*', route => {
    if (!route.request().url().includes('puesto_pasillo_tablero')) return route.abort();
    n++;
    return route.fulfill(falla ? { status: 500, json: { message: 'corte' } } : { json: { filas, actualizado: '2026-12-02T12:42:00Z' } });
  });
  // Sin conexión de avisos, y sin llegar nunca a la base real: https no cubre los avisos en vivo (wss).
  let avisos = 0;
  await page.routeWebSocket(/.*/, ws => { avisos++; ws.close(); });
  await page.clock.install({ time: new Date('2026-12-02T23:50:00Z') }); // 20:50 en Argentina
  await page.addInitScript(() => localStorage.setItem('marcial.pasillo.sesion', 'a'.repeat(64)));
  await page.goto(require('./entorno.cjs').localhost + '/puesto-pasillo.html?vista=stock');
  await expect.poll(() => n).toBe(1);
  const pasar = async ms => { for (let i = 0; i < ms; i += 5000) { await page.clock.runFor(5000); await page.waitForTimeout(8); } };
  const contar = async ms => { const antes = n; await pasar(ms); return n - antes; };

  const dia = await contar(600000);
  expect(dia).toBeGreaterThanOrEqual(58);
  await pasar(3600000); // pasa a las 22
  const noche = await contar(600000);
  expect(noche).toBeGreaterThanOrEqual(9);
  expect(noche).toBeLessThanOrEqual(11);
  // Aunque sea de noche, lo nuevo aparece solo y nunca figura como desactualizado.
  await expect(page.locator('#stock-pantalla')).not.toContainText('Datos pendientes de actualizar');
  filas = [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: false, items: [{ producto: 'Pan para hamburguesa', cantidad: 5, medida: 'caja' }] }];
  await pasar(60000);
  await expect(page.locator('#stock-pantalla')).toContainText('5 cajas');
  // Si alguien toca la pantalla, se actualiza en el momento y sigue cada 10 segundos.
  await pasar(15000);
  let antes = n;
  await page.keyboard.press('Shift');
  await expect.poll(() => n).toBe(antes + 1);
  expect(await contar(60000)).toBeGreaterThanOrEqual(5);

  await page.clock.setSystemTime(new Date('2026-12-03T12:00:00Z')); // 9 de la mañana
  expect(await contar(60000)).toBeGreaterThanOrEqual(5);
  falla = true;
  await pasar(40000);
  await expect(page.locator('#ps-conexion')).toContainText('Reintentando');
  const corte = await contar(300000);
  expect(corte).toBeGreaterThanOrEqual(9);
  expect(corte).toBeLessThanOrEqual(11);
  falla = false;
  await pasar(30000);
  await expect(page.locator('#ps-conexion')).toContainText('Actualizado');
  expect(await contar(60000)).toBeGreaterThanOrEqual(5);
  expect(avisos).toBeGreaterThan(0);
  console.log('Pasillo, 10 min de día', dia, '10 min de noche', noche, '5 min con la base caída', corte);
  expect(errores).toEqual([]);
  await page.close();
});

test('Pasillo con avisos en vivo: una lectura por minuto y lo nuevo aparece enseguida', async ({ browser }) => {
  const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 1360, height: 768 } });
  const errores = [];
  page.on('pageerror', e => errores.push(e.message));
  let n = 0;
  let filas = [];
  await page.route('https://**/*', route => {
    if (!route.request().url().includes('puesto_pasillo_tablero')) return route.abort();
    n++;
    return route.fulfill({ json: { filas, actualizado: '2026-12-02T12:42:00Z' } });
  });
  await page.route('**/vendor/supabase-2.45.4.min.js', route => route.fulfill({ contentType: 'text/javascript', body: `
    window.supabase = { createClient: () => ({
      channel() {
        const c = { on(tipo, filtro, f) { if (tipo === 'system') window.sistema = f; else { window.avisar = f; window.tabla = filtro.table; } return c; },
          subscribe(f) { window.estado = f; return c; } };
        return c;
      },
      removeAllChannels() { window.cerrado = true; }
    }) };` }));
  await page.clock.install({ time: new Date('2026-12-02T13:00:00Z') }); // 10 de la mañana
  await page.addInitScript(() => localStorage.setItem('marcial.pasillo.sesion', 'a'.repeat(64)));
  await page.goto(require('./entorno.cjs').localhost + '/puesto-pasillo.html?vista=stock');
  await expect.poll(() => n).toBe(1);
  const pasar = async ms => { for (let i = 0; i < ms; i += 1000) { await page.clock.runFor(1000); await page.waitForTimeout(8); } };
  const contar = async ms => { const antes = n; await pasar(ms); return n - antes; };
  const sistema = status => page.evaluate(s => { window.estado('SUBSCRIBED'); window.sistema({ extension: 'postgres_changes', status: s }); }, status);
  const avisar = () => page.evaluate(() => window.avisar({}));

  // Si la base todavía no tiene los avisos, todo sigue como siempre.
  await sistema('error');
  expect(await contar(60000)).toBeGreaterThanOrEqual(5);

  await sistema('ok');
  await pasar(12000);
  expect(await page.evaluate(() => window.tabla)).toBe('pasillo_avisos');
  const calma = await contar(600000);
  expect(calma).toBeGreaterThanOrEqual(9);
  expect(calma).toBeLessThanOrEqual(11);
  await expect(page.locator('#stock-pantalla')).not.toContainText('Datos pendientes de actualizar');

  // Tras un rato en calma, un pedido nuevo se ve en un segundo.
  const previa = n;
  for (let i = 0; i < 70 && n === previa; i++) await pasar(1000);
  expect(n).toBe(previa + 1);
  await pasar(15000);
  filas = [{ cliente: 'Cliente de prueba', fecha: '2026-12-02', retiro: false, items: [{ producto: 'Pan para hamburguesa', cantidad: 5, medida: 'caja' }] }];
  await avisar();
  await pasar(1000);
  await expect(page.locator('#stock-pantalla')).toContainText('5 cajas');

  // Muchos avisos seguidos nunca suman más lecturas que hoy.
  const antes = n;
  for (let i = 0; i < 60; i++) { await avisar(); await pasar(1000); }
  const seguidos = n - antes;
  expect(seguidos).toBeLessThanOrEqual(7);
  expect(seguidos).toBeGreaterThanOrEqual(5);

  // Si se corta la conexión de avisos, vuelve solo a cada 10 segundos.
  await page.evaluate(() => window.estado('CHANNEL_ERROR'));
  expect(await contar(60000)).toBeGreaterThanOrEqual(5);
  console.log('Pasillo con avisos, 10 min en calma', calma, '1 min con avisos sin parar', seguidos);
  expect(errores).toEqual([]);
  await page.close();
});
