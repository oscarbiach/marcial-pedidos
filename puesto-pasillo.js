(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const menu = document.querySelector('.ps-menu');
  const vistas = { retiros: 'Retiros de pedidos', pedidos: 'Pedidos pendientes', stock: 'Stock comprometido' };
  const credencial = 'marcial.puesto-pasillo';
  const { normalizar } = window.MarcialSectoresStock;
  const { url, anon } = window.MarcialBackend;
  const reloj = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
  const calendario = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const cantidadFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
  const claveValida = valor => /^[a-f0-9]{64}$/.test(valor || '');
  const buscado = new URL(location.href);
  const claveEnlace = new URLSearchParams(buscado.hash.slice(1)).get('activar');
  let vista = Object.hasOwn(vistas, buscado.searchParams.get('vista')) ? buscado.searchParams.get('vista') : 'retiros';
  let clave = claveEnlace || guardarClave();
  let datos = [];
  let firma;
  let pagina = 0;
  let peticion;
  let compromisos = [];
  let ultimoStock = 0;
  let falloStock = false;

  if (buscado.hash) {
    buscado.hash = '';
    history.replaceState(null, '', buscado);
  }

  function guardarClave(valor) {
    try {
      if (valor === undefined) return localStorage.getItem(credencial);
      if (valor === null) localStorage.removeItem(credencial);
      else localStorage.setItem(credencial, valor);
    } catch {
      // Con almacenamiento deshabilitado el acceso dura hasta cerrar la pestaña.
    }
    return null;
  }

  function elemento(tag, texto, clase) {
    const nodo = document.createElement(tag);
    nodo.textContent = texto;
    if (clase) nodo.className = clase;
    return nodo;
  }

  function estadoPantalla(activo) {
    $('ps-acceso').hidden = activo;
    menu.hidden = !activo;
    const mostrarIdentidad = activo && vista !== 'stock';
    $('ps-titulo').textContent = mostrarIdentidad ? vistas[vista] : 'Puesto Pasillo';
    $('ps-identidad').hidden = !mostrarIdentidad;
    $('ps-pantalla').hidden = vista !== 'retiros';
    for (const boton of menu.querySelectorAll('[data-vista]')) {
      const seleccionada = boton.dataset.vista === vista;
      boton.toggleAttribute('aria-current', seleccionada);
      if (seleccionada) boton.setAttribute('aria-current', 'page');
      $('ps-' + boton.dataset.vista).hidden = !activo || !seleccionada;
    }
  }

  function tarjetaRetiro({ cliente, fecha: entrega, items }, desde, hasta) {
    const tarjeta = elemento('li', '', 'ps-tarjeta');
    const encabezado = elemento('div', '', 'ps-tarjeta-encabezado');
    encabezado.append(elemento('h3', cliente || 'Pedido para retirar'), elemento('p', fecha(entrega)));
    tarjeta.append(encabezado);
    if (!items.length) {
      tarjeta.append(elemento('p', 'Sin productos cargados', 'ps-tarjeta-vacia'));
      return tarjeta;
    }
    const productos = elemento('ul', '', 'ps-productos-retiro');
    for (const item of items.slice(desde, hasta)) {
      const fila = elemento('li', '');
      fila.append(elemento('span', producto(item)), elemento('strong', cantidad(item)));
      productos.append(fila);
    }
    tarjeta.append(productos);
    if (desde || hasta < items.length) {
      tarjeta.append(elemento('p', 'Productos ' + (desde + 1) + '–' + Math.min(hasta, items.length)
        + ' de ' + items.length, 'ps-continuacion'));
    }
    return tarjeta;
  }

  function filasDePedidos(pedidos, lista, pie, vacio) {
    const porPagina = 2;
    const porTarjeta = 3;
    const tarjetas = pedidos.flatMap(pedido => {
      const items = Array.isArray(pedido.items) ? pedido.items : [];
      const pedidoVisible = { ...pedido, items };
      return Array.from({ length: Math.max(1, Math.ceil(items.length / porTarjeta)) }, (_, i) =>
        ({ pedido: pedidoVisible, desde: i * porTarjeta }));
    });
    const paginas = Math.max(1, Math.ceil(tarjetas.length / porPagina));
    const actual = pagina % paginas;
    const visibles = tarjetas.slice(actual * porPagina, (actual + 1) * porPagina);
    lista.replaceChildren(...visibles.map(({ pedido, desde }) => tarjetaRetiro(pedido, desde, desde + porTarjeta)));
    if (!visibles.length) lista.append(elemento('li', vacio, 'ps-vacio'));
    pie.hidden = paginas === 1;
    pie.textContent = paginas > 1 ? 'Página ' + (actual + 1) + ' de ' + paginas : '';
  }

  function retiros() {
    filasDePedidos(datos.filter(pedido => !pedido.listo), $('ps-preparando'), $('ps-pagina-prep'), 'Sin pedidos en preparación');
    filasDePedidos(datos.filter(pedido => pedido.listo), $('ps-listos'), $('ps-pagina-listos'), 'Sin pedidos listos por ahora');
  }

  function cantidad(item) {
    const q = Number(item.cantidad);
    const nombre = { caja: q === 1 ? 'caja' : 'cajas', tira: q === 1 ? 'tira' : 'tiras', unidad: 'un.', kg: 'kg' };
    return cantidadFmt.format(q) + (item.medida ? ' ' + (nombre[item.medida] || item.medida) : '');
  }

  function producto(item) {
    const detalle = item.fetear
      ? (/panceta/i.test(item.producto) ? (item.sinCuero ? ' · Fetear sin cuero' : ' · Fetear con cuero') : ' · Fetear')
      : '';
    return item.producto + detalle;
  }

  const fecha = valor => valor ? valor.slice(0, 10).split('-').reverse().join('/') : 'Sin fecha';

  function pedidos() {
    const lista = $('ps-lista-pedidos');
    const buscador = normalizar($('ps-buscar').value.trim());
    const soloRetiros = $('ps-solo-retiros').checked;
    const abiertas = new Set([...lista.querySelectorAll('details[open]')].map(e => e.dataset.fila));
    const filtrados = datos.flatMap((fila, indice) => {
      const turno = fila.numero ? String(fila.numero).padStart(3, '0') : '';
      if ((soloRetiros && !fila.retiro) || (buscador && !normalizar(fila.cliente).includes(buscador)
        && (!turno || !turno.includes(buscador)))) return [];
      const detalle = elemento('details', '');
      detalle.dataset.fila = JSON.stringify([fila.cliente, fila.fecha, fila.numero, indice]);
      detalle.open = abiertas.has(detalle.dataset.fila);
      const resumen = elemento('summary', fila.cliente);
      const modalidad = fila.retiro ? 'Retiro' : 'Reparto';
      const estado = turno ? ' · N.º ' + turno + (fila.listo ? ' · Listo para retirar' : ' · En preparación') : '';
      resumen.append(elemento('span', modalidad + ' · ' + fecha(fila.fecha) + estado));
      const items = elemento('ul', '');
      items.append(...fila.items.map(item => elemento('li', cantidad(item) + ' · ' + producto(item))));
      detalle.append(resumen, items);
      return [detalle];
    });
    lista.replaceChildren(...filtrados);
    if (!filtrados.length) lista.append(elemento('p', 'No hay pedidos para esta búsqueda.', 'ps-sin-filas'));
  }

  function prepararCompromisos(filas) {
    return filas.map(fila => ({
      cliente: fila.cliente || '',
      fechaEntrega: fila.fecha || '',
      estado: 'Pendiente',
      retiro: fila.retiro,
      items: fila.items.map(item => ({
        prod: item.producto,
        qty: Number(item.cantidad) || 0,
        unidades: item.medida || false,
        fetear: !!item.fetear,
        sinCuero: !!item.sinCuero
      }))
    }));
  }

  function sumarCompromisos(pedidosPendientes) {
    const grupos = new Map();
    for (const pedido of pedidosPendientes) {
      for (const it of pedido.items) {
        const id = JSON.stringify([it.prod.toLowerCase(), it.unidades, it.fetear, it.sinCuero]);
        if (!grupos.has(id)) grupos.set(id, { ...it, qty: 0 });
        grupos.get(id).qty += it.qty;
      }
    }
    return [...grupos.values()];
  }

  StockPantalla.conectarPuesto({
    usuario: () => claveValida(clave) && vista === 'stock' ? 'Puesto Pasillo' : null,
    pedidos: () => compromisos,
    hoy: () => calendario.format(new Date()),
    totales: sumarCompromisos,
    etiqueta: item => {
      const qty = Math.round(item.qty * 100) / 100;
      return item.unidades ? cantidad({ cantidad: qty, medida: item.unidades }) : '× ' + qty;
    },
    conexion: () => ({ ultimo: ultimoStock, fallos: Number(falloStock) }),
    shell: () => $('ps-shell'),
    entrarMonitor() {},
    salirMonitor: () => StockPantalla.mostrar(),
    actualizar,
    alAbrir() {},
    enfocar: () => menu.querySelector('[data-vista="stock"]').focus(),
    aviso: texto => { $('ps-conexion').textContent = texto; }
  });

  const pintores = { retiros, pedidos, stock: StockPantalla.render };
  const consultas = { retiros: 'retiros_tarjetas', pedidos: 'pedidos', stock: 'pedidos' };

  async function actualizar() {
    if (peticion || !claveValida(clave) || document.hidden) return;
    const actual = new AbortController();
    const pendiente = vista;
    peticion = actual;
    const limite = setTimeout(() => actual.abort(), 8000);
    try {
      const respuesta = await fetch(url + '/rest/v1/rpc/puesto_pasillo_tablero', {
        method: 'POST',
        cache: 'no-store',
        headers: { apikey: anon, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_clave: clave, p_vista: consultas[pendiente] }),
        signal: actual.signal
      });
      const cuerpo = await respuesta.json();
      if (peticion !== actual) return;
      if (cuerpo.code === '42501' || respuesta.status === 401 || respuesta.status === 403) {
        cerrar('El acceso venció o fue reemplazado.');
        return;
      }
      if (!respuesta.ok || !Array.isArray(cuerpo.filas)) throw Error('Consulta incompleta');
      guardarClave(clave);
      datos = cuerpo.filas;
      if (pendiente === 'stock') {
        ultimoStock = Date.now();
        falloStock = false;
      }
      const nueva = JSON.stringify(datos);
      if (nueva !== firma) {
        if (pendiente === 'retiros') pagina = 0;
        if (pendiente === 'stock') compromisos = prepararCompromisos(datos);
        pintores[pendiente]();
        firma = nueva;
      }
      $('ps-conexion').textContent = 'Actualizado ' + reloj.format(new Date(cuerpo.actualizado));
    } catch {
      if (peticion !== actual) return;
      if (pendiente === 'stock') falloStock = true;
      else {
        datos = [];
        firma = undefined;
      }
      pintores[pendiente]();
      $('ps-conexion').textContent = 'Sin datos actualizados · Reintentando';
    } finally {
      clearTimeout(limite);
      if (peticion === actual) peticion = undefined;
    }
  }

  function detener() {
    peticion?.abort();
    peticion = undefined;
    datos = [];
    firma = undefined;
    pagina = 0;
    compromisos = [];
    ultimoStock = 0;
    falloStock = false;
  }

  function irA(siguiente) {
    const destino = new URL(location.href);
    const monitor = siguiente === 'stock' && destino.searchParams.get('pantalla') === 'comprometido';
    StockPantalla.cerrar();
    detener();
    vista = siguiente;
    const direccion = new URL(location.href);
    direccion.searchParams.set('vista', vista);
    if (!monitor) direccion.searchParams.delete('pantalla');
    history.replaceState(null, '', direccion);
    $('ps-conexion').textContent = 'Actualizando…';
    estadoPantalla(true);
    if (vista === 'stock') StockPantalla.abrir(monitor);
    else pintores[vista]();
    actualizar();
  }

  function cerrar(mensaje = '') {
    StockPantalla.cerrar();
    detener();
    clave = null;
    guardarClave(null);
    estadoPantalla(false);
    Object.values(pintores).forEach(pintar => pintar());
    $('ps-conexion').textContent = mensaje;
    document.exitFullscreen?.().catch(() => {});
  }

  menu.addEventListener('click', e => {
    const boton = e.target.closest('[data-vista]');
    if (boton && boton.dataset.vista !== vista) irA(boton.dataset.vista);
  });
  $('ps-pantalla').onclick = () => document.documentElement.requestFullscreen?.().catch(() => {
    $('ps-conexion').textContent = 'Usá F11 para ver en pantalla completa.';
  });
  $('ps-salir').onclick = () => cerrar();
  $('ps-buscar').oninput = pedidos;
  $('ps-solo-retiros').onchange = pedidos;
  window.addEventListener('hashchange', () => {
    const destino = new URL(location.href);
    const nuevaClave = new URLSearchParams(destino.hash.slice(1)).get('activar');
    if (!destino.hash) return;
    destino.hash = '';
    history.replaceState(null, '', destino);
    if (!claveValida(nuevaClave)) return;
    clave = nuevaClave;
    irA(vista);
  });
  document.addEventListener('visibilitychange', actualizar);
  window.addEventListener('online', actualizar);
  setInterval(actualizar, 10000);
  setInterval(() => {
    if (vista !== 'retiros' || !clave || document.hidden) return;
    pagina++;
    retiros();
  }, 12000);

  if (claveValida(clave)) irA(vista);
  else cerrar();
})();
