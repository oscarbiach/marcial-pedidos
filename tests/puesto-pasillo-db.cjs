const assert = require('node:assert/strict');
const fs = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto');

async function comprobar() {
  const db = new PGlite({ extensions: { pgcrypto } });
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      grant usage on schema auth to authenticated;
      create schema extensions;
      create extension pgcrypto schema extensions;
      create function auth.uid() returns uuid language sql
        as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
      create table auth.users (id uuid primary key, email text, raw_app_meta_data jsonb);
      create table auth.sessions (user_id uuid references auth.users);
      create table notas_acceso (user_id uuid primary key, nombre text);
      create table seg_usuarios (user_id uuid primary key, nombre text, ve_todo boolean);
      create function public.seg_es_ve_todo() returns boolean language sql security definer
        as $$ select coalesce((select ve_todo from public.seg_usuarios where user_id = auth.uid()), false) $$;
      create function public.stock_es_admin() returns boolean language sql
        as $$ select coalesce(current_setting('test.admin', true), '') = 'yes' $$;
      create table pedidos(id text primary key, cliente text, fecha_entrega date, retiro boolean,
        estado text default 'Pendiente', eliminado_en timestamptz);
      create table pedido_items(id bigint generated always as identity primary key, pedido_id text references pedidos,
        producto text, cantidad numeric, medida text, en_unidades boolean, fetear boolean, sin_cuero boolean, orden integer);
      create table productos(nombre_key text primary key, unidad text, unidades_por_caja integer, caja_en text, alterna_unidad boolean);
      insert into productos values ('pan', 'caja', 12, 'u', false);
      insert into pedidos(id, cliente, fecha_entrega, retiro) values
        ('retiro', 'Cliente privado', timezone('America/Argentina/Buenos_Aires', now())::date, true),
        ('reparto', 'Otro cliente', timezone('America/Argentina/Buenos_Aires', now())::date, false),
        ('pasado', 'Ayer', timezone('America/Argentina/Buenos_Aires', now())::date - 1, true),
        ('futuro', 'Mañana', timezone('America/Argentina/Buenos_Aires', now())::date + 1, true),
        ('s-fecha', 'Sin fecha', null, true);
      insert into pedidos(id, cliente, fecha_entrega, retiro, estado, eliminado_en) values
        ('cancelado', 'Cancelado', timezone('America/Argentina/Buenos_Aires', now())::date, true, 'Cancelado', null),
        ('papelera', 'Eliminado', timezone('America/Argentina/Buenos_Aires', now())::date, true, 'Pendiente', now());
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
    const claveAnterior = await valor('select puesto_pasillo_privado.renovar_clave()');
    await db.exec(fs.readFileSync('supabase/migrations/20261202_puesto_pasillo_pin.sql', 'utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261202_puesto_pasillo_pin_reinicio.sql', 'utf8'));
    await db.exec(fs.readFileSync('supabase/migrations/20261203_puesto_pasillo_retiros_hoy.sql', 'utf8'));
    const hoy = await valor("select timezone('America/Argentina/Buenos_Aires', now())::date::text");
    const cambiarPin = pin => valor('select public.puesto_pasillo_pin_guardar($1)', [pin]);
    const iniciar = pin => valor('select public.puesto_pasillo_iniciar($1)', [pin]);
    const cerrar = clave => valor('select public.puesto_pasillo_cerrar($1)', [clave]);
    const pin = '354729';

    await db.exec("set test.uid = '00000000-0000-0000-0000-000000000001'; set role authenticated");
    await assert.rejects(cambiarPin(pin), /No tenés permiso/);
    await assert.rejects(valor('select public.puesto_pasillo_activar()'), /permission denied/);
    await db.exec("set test.admin = 'yes'");
    await assert.rejects(cambiarPin('1234'), /6 números/);
    await cambiarPin(pin);
    assert.deepEqual(await preparar('retiro', 'ver'), { es_hoy: true, numero: null, listo: false });
    assert.deepEqual(await preparar('futuro', 'listo'), { es_hoy: false, numero: null, listo: false });
    await assert.rejects(preparar('reparto', 'listo'), /no está disponible/);

    await db.exec('reset role; set role anon; reset test.uid');
    await assert.rejects(tablero(claveAnterior, 'retiros_tarjetas'), /Acceso del puesto/);
    await assert.rejects(preparar('retiro', 'listo'), /permission denied/);
    await assert.rejects(cambiarPin(pin), /permission denied/);
    for (let i = 0; i < 5; i++) {
      assert.match((await iniciar('111111')).error, /incorrecto/);
    }
    assert.match((await iniciar(pin)).error, /Demasiados intentos/);
    await db.exec("reset role; update puesto_pasillo_privado.pin set ventana = now() - interval '16 minutes'; set role anon");
    const { clave } = await iniciar(pin);
    assert.match(clave, /^[a-f0-9]{64}$/);
    await assert.rejects(tablero(clave, 'pedidos'), /Vista no válida/);
    const { filas: tarjetas } = await tablero(clave, 'retiros_tarjetas');
    assert.equal(tarjetas.length, 1);
    const [tarjeta] = tarjetas;
    assert.deepEqual(Object.keys(tarjeta).sort(), ['cliente', 'fecha', 'items', 'listo']);
    assert.equal(tarjeta.cliente, 'Cliente privado');
    assert.equal(tarjeta.fecha, hoy);
    assert.equal(tarjeta.listo, false);
    assert.deepEqual(tarjeta.items.map(i => [i.producto, i.cantidad, i.medida]),
      [['Pan', 2, 'caja'], ['Pan', 4, 'unidad']]);
    const filasStock = (await tablero(clave, 'stock_consulta')).filas;
    assert.equal(filasStock.find(x => x.cliente === 'Cliente privado').items.length, 2);
    assert.deepEqual(Object.keys(filasStock[0]).sort(), ['cliente', 'fecha', 'items', 'retiro']);

    await db.exec("reset role; set role authenticated; set test.uid = '00000000-0000-0000-0000-000000000001'");
    const listo = await preparar('retiro', 'listo');
    assert.equal(listo.listo, true);
    assert.deepEqual(await preparar('retiro', 'preparando'), { ...listo, listo: false });
    assert.deepEqual(await preparar('retiro', 'listo'), listo);
    await db.exec('reset role; set role anon');
    assert.equal((await tablero(clave, 'retiros_tarjetas')).filas[0].listo, true);
    await db.exec("reset role; update pedidos set fecha_entrega = fecha_entrega + 1 where id = 'retiro'; set role anon");
    assert.deepEqual((await tablero(clave, 'retiros_tarjetas')).filas, []);
    await db.exec("reset role; update pedidos set fecha_entrega = fecha_entrega - 1 where id = 'retiro'; set role anon");
    assert.deepEqual((await tablero(clave, 'retiros_tarjetas')).filas, [tarjeta]);

    await db.exec('reset role; set role authenticated');
    await preparar('retiro', 'listo');
    await db.exec("reset role; update pedidos set estado = 'Despachado' where id = 'retiro'; set role anon");
    assert.deepEqual((await tablero(clave, 'retiros_tarjetas')).filas, []);

    await db.exec("reset role; update pedidos set estado = 'Pendiente' where id = 'retiro'; set role authenticated");
    assert.deepEqual(await preparar('retiro', 'ver'), { es_hoy: true, numero: null, listo: false });
    await db.exec('reset role; set role anon');
    const segundaSesion = (await iniciar(pin)).clave;
    assert.notEqual(segundaSesion, clave);
    await cerrar(clave);
    await assert.rejects(tablero(clave, 'retiros_tarjetas'), /Acceso del puesto/);
    assert.equal((await tablero(segundaSesion, 'retiros_tarjetas')).filas[0].listo, false);
    await db.exec(`
      reset role;
      insert into puesto_pasillo_privado.sesiones (hash, vence)
      values (sha256(convert_to('sesión vencida', 'UTF8')), now() - interval '1 day');
      set role authenticated;
    `);
    await cambiarPin('460281');
    await db.exec('reset role');
    assert.equal(await valor('select (select count(*) from puesto_pasillo_privado.sesiones)::integer'), 1);
    await db.exec('set role anon');
    await assert.rejects(tablero(segundaSesion, 'retiros_tarjetas'), /Acceso del puesto/);
    assert.equal((await iniciar(pin)).ok, false);
    assert.equal((await iniciar('460281')).ok, true);

    await db.exec(`
      reset role;
      insert into auth.users values
        ('00000000-0000-0000-0000-000000000002', 'pasillo@usuarios.marcial.invalid', '{"marcial_perfil":"pasillo"}'),
        ('00000000-0000-0000-0000-000000000001', 'admin@test.invalid', '{}');
      insert into auth.sessions select id from auth.users;
    `);
    // Las firmas presentes en producción se usan para probar que la migración amplía
    // los operadores de cada función sin dar acceso a la identidad compartida.
    const reparto = [
      ['prep_mover', 'text,text,integer,p_quien text'],
      ['prep_confirmar', 'text,text,p_quien text,text,boolean'],
      ['prep_cargar', 'text,text,p_quien text'],
      ['prep_revisar_peso', 'text,bigint,boolean,numeric,text,p_quien text'],
      ['despachar_con_faltantes', 'text[],jsonb,p_quien text']
    ];
    for (const [nombre, argumentos] of reparto) {
      await db.exec(`create function public.${nombre}(${argumentos}) returns text language plpgsql as $$
        begin
          if p_quien is null or p_quien not in ('Oscar','Thiago','Joaquin') then raise exception 'Operador inválido'; end if;
          return p_quien;
        end $$;`);
    }
    await db.exec(fs.readFileSync('supabase/migrations/20261203_puesto_pasillo_operativo.sql', 'utf8'));
    const validarPin = p => valor('select public.puesto_pasillo_validar_pin($1)', [p]);
    const kiosco = () => valor('select public.puesto_pasillo_kiosco()');
    await db.exec('set role anon');
    await assert.rejects(validarPin('460281'), /permission denied/);
    await assert.rejects(kiosco(), /permission denied/);
    await db.exec('set role service_role');
    assert.deepEqual(await validarPin('460281'), { ok: true });
    await db.exec("set role authenticated; reset test.admin; set test.uid = '00000000-0000-0000-0000-000000000001'");
    await assert.rejects(kiosco(), /corresponde a PASILLO/);
    await assert.rejects(valor("select public.prep_mover('', '', 0, 'PASILLO')"), /Operador inválido/);

    await db.exec("set test.uid = '00000000-0000-0000-0000-000000000002'");
    assert.equal(await valor('select public.proveedores_llegadas_acceso()'), true);
    assert.equal(await valor('select public.seg_es_ve_todo()'), true);
    assert.equal(await valor('select public.seg_es_gestor()'), false);
    assert.equal(await valor("select public.prep_mover('', '', 0, 'PASILLO')"), 'PASILLO');
    await assert.rejects(valor("select public.prep_mover('', '', 0, 'Oscar')"), /Operador inválido/);
    const claveKiosco = await kiosco();
    await db.exec('set role anon');
    assert.deepEqual((await tablero(claveKiosco, 'retiros_tarjetas')).filas, [tarjeta]);

    await db.exec("set role authenticated; set test.admin = 'yes'; set test.uid = '00000000-0000-0000-0000-000000000001'");
    await cambiarPin(pin);
    await db.exec('set role anon');
    await assert.rejects(tablero(claveKiosco, 'retiros_tarjetas'), /Acceso del puesto/);
    await db.exec('reset role');
    assert.equal(await valor('select (select count(*) from auth.sessions)::integer'), 1);
    console.log('PASILLO: PIN, permisos operativos, sesiones de kiosco y ciclo de retiros verificados.');
  } finally {
    await db.close();
  }
}

comprobar().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
