const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

async function comprobar() {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql
        as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create function public.stock_es_admin() returns boolean language sql
        as $$ select coalesce(current_setting('test.admin', true), '') = 'yes' $$;
      create table pedidos(id text primary key, cliente text, fecha_entrega date, retiro boolean,
        estado text default 'Pendiente', eliminado_en timestamptz);
      create table pedido_items(id bigint generated always as identity primary key, pedido_id text references pedidos,
        producto text, cantidad numeric, medida text, en_unidades boolean, fetear boolean, sin_cuero boolean, orden integer);
      create table productos(nombre_key text primary key, unidad text, unidades_por_caja integer, caja_en text, alterna_unidad boolean);
      insert into productos values ('pan', 'caja', 12, 'u', false);
      insert into pedidos(id, cliente, fecha_entrega, retiro) values
        ('retiro', 'Cliente privado', '2026-12-02', true), ('reparto', 'Otro cliente', '2026-12-02', false);
      insert into pedido_items(pedido_id, producto, cantidad, en_unidades, orden) values
        ('retiro', 'Pan', 2, false, 0), ('reparto', 'pan', 3, false, 0), ('retiro', 'Pan', 4, true, 1);
    `);
    await db.exec(fs.readFileSync('supabase/migrations/20261202_puesto_pasillo.sql', 'utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202_puesto_pasillo_tarjetas.sql', 'utf8'));

    async function valor(sql, args = []) {
      const { rows } = await db.query(sql + ' as resultado', args);
      return rows[0].resultado;
    }
    const preparar = (id, accion) => valor('select public.puesto_pasillo_retiro($1, $2)', [id, accion]);
    const tablero = (clave, vista) => valor('select public.puesto_pasillo_tablero($1, $2)', [clave, vista]);
    const activar = () => valor('select public.puesto_pasillo_activar()');

    await db.exec("set test.uid = '00000000-0000-0000-0000-000000000001'; set role authenticated");
    await assert.rejects(activar(), /No tenés permiso/);
    await db.exec("set test.admin = 'yes'");
    const clave = await activar();
    assert.match(clave, /^[a-f0-9]{64}$/);
    assert.deepEqual(await preparar('retiro', 'ver'), { numero: null, listo: null });
    const inicial = await preparar('retiro', 'registrar');
    assert.deepEqual(await preparar('retiro', 'registrar'), inicial);
    await assert.rejects(preparar('reparto', 'registrar'), /no está disponible/);

    await db.exec('reset role; set role anon; reset test.uid');
    await assert.rejects(tablero('a'.repeat(64), 'retiros'), /Acceso del puesto/);
    await assert.rejects(preparar('retiro', 'listo'), /permission denied/);
    await assert.rejects(activar(), /permission denied/);
    assert.deepEqual((await tablero(clave, 'retiros')).filas, [inicial]);
    const [tarjeta] = (await tablero(clave, 'retiros_tarjetas')).filas;
    assert.deepEqual(Object.keys(tarjeta).sort(), ['cliente', 'fecha', 'items', 'listo']);
    assert.equal(tarjeta.cliente, 'Cliente privado');
    assert.equal(tarjeta.fecha, '2026-12-02');
    assert.deepEqual(tarjeta.items.map(i => [i.producto, i.cantidad, i.medida]),
      [['Pan', 2, 'caja'], ['Pan', 4, 'unidad']]);
    const filasStock = (await tablero(clave, 'stock')).filas;
    assert.deepEqual(filasStock.map(x => [x.medida, x.cantidad]), [['caja', 5], ['unidad', 4]]);
    assert.ok(filasStock.every(x => !Object.hasOwn(x, 'cliente')));
    const consulta = (await tablero(clave, 'pedidos')).filas;
    assert.equal(consulta.find(x => x.cliente === 'Cliente privado').items.length, 2);

    await db.exec("reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-000000000001'");
    assert.deepEqual(await preparar('retiro', 'listo'), { ...inicial, listo: true });
    assert.deepEqual(await preparar('retiro', 'preparando'), inicial);
    await preparar('retiro', 'listo');
    await db.exec('reset role; set role anon');
    assert.deepEqual((await tablero(clave, 'retiros')).filas, [{ ...inicial, listo: true }]);
    assert.equal((await tablero(clave, 'retiros_tarjetas')).filas[0].listo, true);
    await db.exec("reset role; update pedidos set estado = 'Despachado' where id = 'retiro'; set role anon");
    assert.deepEqual((await tablero(clave, 'retiros')).filas, []);
    assert.deepEqual((await tablero(clave, 'retiros_tarjetas')).filas, []);

    await db.exec("reset role; update pedidos set estado = 'Pendiente' where id = 'retiro'; set role authenticated");
    const reapertura = await preparar('retiro', 'registrar');
    assert.equal(reapertura.listo, false);
    assert.notEqual(reapertura.numero, inicial.numero);
    const claveNueva = await activar();
    await db.exec('reset role; set role anon');
    await assert.rejects(tablero(clave, 'retiros'), /Acceso del puesto/);
    assert.deepEqual((await tablero(claveNueva, 'retiros')).filas, [reapertura]);
    console.log('Puesto Pasillo: alta, permisos, consulta y ciclo de turnos verificados.');
  } finally {
    await db.close();
  }
}

comprobar().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
