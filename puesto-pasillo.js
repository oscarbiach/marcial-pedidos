(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const menu = document.querySelector('.ps-menu');
  const vistas = { retiros: 'Retiros de hoy', stock: 'Stock comprometido' };
  const acceso = window.PuestoPasilloAcceso;
  const reloj = new Intl.DateTimeFormat('es-AR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Argentina/Buenos_Aires' });
  const calendario = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Argentina/Buenos_Aires' });
  const cantidadFmt = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 3 });
  const buscado = new URL(location.href);
  let vista = Object.hasOwn(vistas, buscado.searchParams.get('vista')) ? buscado.searchParams.get('vista') : 'stock';
  let clave = acceso.leer();
  if (!clave) {
    acceso.volver(true);
    return;
  }
  let datos = [];
  let retiroSinDatos = 'Cargando retiros…';
  let firma;
  let pagina = 0;
  let paginasRetiros = [];
  let ajusteRetiros;
  let peticion;
  let compromisos = [];
  let ultimoStock = 0;
  let falloStock = false;
  let pedida = 0;
  let fallosSeguidos = 0;
  let tocada = Date.now();
  const hora = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'America/Argentina/Buenos_Aires' });
  const CADA = 10000;
  const NOCHE = { desde: 22, hasta: 5 };

  if (buscado.hash) {
    buscado.hash = '';
    history.replaceState(null, '', buscado);
  }

  function elemento(tag, texto, clase) {
    const nodo = document.createElement(tag);
    nodo.textContent = texto;
    if (clase) nodo.className = clase;
    return nodo;
  }

  function estadoPantalla() {
    menu.hidden = false;
    const mostrarIdentidad = vista !== 'stock';
    $('ps-titulo').textContent = mostrarIdentidad ? vistas[vista] : 'PASILLO';
    $('ps-identidad').hidden = !mostrarIdentidad;
    $('ps-pantalla').hidden = vista !== 'retiros';
    for (const boton of menu.querySelectorAll('[data-vista]')) {
      const seleccionada = boton.dataset.vista === vista;
      boton.toggleAttribute('aria-current', seleccionada);
      if (seleccionada) boton.setAttribute('aria-current', 'page');
      $('ps-' + boton.dataset.vista).hidden = !seleccionada;
    }
  }

  function tarjetaRetiro({ cliente, fecha: entrega, items }, desde = 0, hasta = items.length) {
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
      tarjeta.append(elemento('p', 'Productos ' + (desde + 1) + '–' + hasta + ' de ' + items.length, 'ps-continuacion'));
    }
    return tarjeta;
  }

  function mostrarPaginaRetiros() {
    const lista = $('ps-listos');
    const pie = $('ps-pagina-listos');
    const paginas = paginasRetiros.length;
    lista.replaceChildren(...(paginasRetiros[pagina] || [
      elemento('li', retiroSinDatos || 'No hay pedidos listos para retirar hoy', 'ps-vacio')
    ]));
    pie.hidden = paginas < 2;
    pie.textContent = pie.hidden ? '' : 'Página ' + (pagina + 1) + ' de ' + paginas;
  }

  function retiros() {
    const lista = $('ps-listos');
    const pie = $('ps-pagina-listos');
    const pedidos = datos.map(pedido => ({ ...pedido, items: Array.isArray(pedido.items) ? pedido.items : [] }));
    const tarjetas = pedidos.map(pedido => tarjetaRetiro(pedido));
    pagina = 0;
    paginasRetiros = [];
    pie.hidden = true;
    lista.replaceChildren(...tarjetas);

    const limite = document.documentElement.clientHeight - window.scrollY
      - parseFloat(getComputedStyle($('ps-retiros')).paddingBottom)
      - parseFloat(getComputedStyle(lista.parentElement).borderBottomWidth);
    const cabe = (altoPie = 0) => lista.getBoundingClientRect().bottom + altoPie <= limite + 0.5;

    if (tarjetas.length && cabe()) {
      paginasRetiros.push(tarjetas);
    } else if (tarjetas.length) {
      pie.textContent = 'Página 1';
      pie.hidden = false;
      const altoPie = pie.getBoundingClientRect().height;
      lista.replaceChildren();

      function guardarPagina() {
        if (lista.children.length) paginasRetiros.push(Array.from(lista.children));
        lista.replaceChildren();
      }

      for (const [i, tarjeta] of tarjetas.entries()) {
        lista.append(tarjeta);
        if (cabe(altoPie)) continue;
        tarjeta.remove();
        guardarPagina();
        lista.append(tarjeta);
        const pedido = pedidos[i];
        if (cabe(altoPie) || pedido.items.length < 2) continue;

        // Solo se divide un pedido cuando su tarjeta completa supera una pantalla.
        for (let desde = 0; desde < pedido.items.length;) {
          let hasta = desde + 1;
          let menor = hasta + 1;
          let mayor = pedido.items.length;
          while (menor <= mayor) {
            const corte = Math.floor((menor + mayor) / 2);
            lista.replaceChildren(tarjetaRetiro(pedido, desde, corte));
            if (cabe(altoPie)) {
              hasta = corte;
              menor = corte + 1;
            } else mayor = corte - 1;
          }
          lista.replaceChildren(tarjetaRetiro(pedido, desde, hasta));
          desde = hasta;
          if (desde < pedido.items.length) guardarPagina();
        }
      }
      guardarPagina();
    }
    mostrarPaginaRetiros();
  }

  function reacomodarRetiros() {
    if (vista !== 'retiros' || !clave || ajusteRetiros) return;
    ajusteRetiros = requestAnimationFrame(() => {
      ajusteRetiros = undefined;
      if (vista === 'retiros' && clave) retiros();
    });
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
    usuario: () => clave && vista === 'stock' ? 'PASILLO' : null,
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

  const pintores = { retiros, stock: StockPantalla.render };
  const consultas = { retiros: 'retiros_tarjetas', stock: 'stock_consulta' };

  async function actualizar() {
    if (peticion || !clave || document.hidden) return;
    pedida = Date.now();
    const actual = new AbortController();
    const pendiente = vista;
    peticion = actual;
    const limite = setTimeout(() => actual.abort(), 8000);
    try {
      const respuesta = await acceso.pedir('puesto_pasillo_tablero', {
        p_clave: clave, p_vista: consultas[pendiente]
      }, actual.signal);
      const cuerpo = respuesta.cuerpo;
      if (peticion !== actual) return;
      if (cuerpo?.code === '42501' || respuesta.status === 401 || respuesta.status === 403) {
        limpiarVista();
        acceso.borrar();
        acceso.volver(true);
        return;
      }
      if (!respuesta.ok || !Array.isArray(cuerpo?.filas)) throw Error('Consulta incompleta');
      fallosSeguidos = 0;
      datos = pendiente === 'retiros' ? cuerpo.filas.filter(pedido => pedido.listo === true) : cuerpo.filas;
      if (pendiente === 'retiros') retiroSinDatos = '';
      if (pendiente === 'stock') {
        ultimoStock = Date.now();
        falloStock = false;
      }
      $('ps-conexion').textContent = 'Actualizado ' + reloj.format(new Date(cuerpo.actualizado));
      const nueva = JSON.stringify(datos);
      if (nueva !== firma) {
        if (pendiente === 'stock') compromisos = prepararCompromisos(datos);
        pintores[pendiente]();
        firma = nueva;
      }
    } catch {
      if (peticion !== actual) return;
      fallosSeguidos++;
      if (pendiente === 'stock') falloStock = true;
      else {
        datos = [];
        retiroSinDatos = 'No se pudieron cargar los retiros';
        firma = undefined;
      }
      $('ps-conexion').textContent = 'Sin datos actualizados · Reintentando';
      pintores[pendiente]();
    } finally {
      clearTimeout(limite);
      if (peticion === actual) peticion = undefined;
    }
  }

  // Con avisos de la base, una lectura de respaldo por minuto. Sin avisos: de día cada 10 segundos,
  // y de noche sin nadie en la pantalla, una vez por minuto.
  // Si la base falla varias veces seguidas, cada 30 segundos para no sumarle carga.
  function espera() {
    if (fallosSeguidos > 2) return 30000;
    if (enVivo && !fallosSeguidos) return 60000;
    const h = Number(hora.format(new Date()));
    const noche = h >= NOCHE.desde || h < NOCHE.hasta;
    return noche && Date.now() - tocada >= 120000 ? 60000 : CADA;
  }

  function tic() {
    const ms = espera();
    if (ms === CADA || Date.now() - pedida >= ms - 1000) actualizar();
  }

  // La tabla pasillo_avisos solo dice que algo cambió. El primer aviso se atiende enseguida;
  // una seguidilla se junta en una lectura cada 10 segundos, nunca más que sin avisos.
  let cliente;
  let enVivo = false;
  let espera10;
  function aviso() {
    if (espera10) return;
    espera10 = setTimeout(() => {
      espera10 = undefined;
      if (peticion) aviso();
      else actualizar();
    }, Math.max(300, pedida + CADA - Date.now()));
  }

  function escuchar() {
    const { url, anon } = window.MarcialBackend || {};
    if (!url || !window.supabase?.createClient) return;
    try {
      // Sin sesión: no lee ni toca la del resto de la app.
      cliente = window.supabase.createClient(url, anon, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'marcial.pasillo.avisos' }
      });
      cliente.channel('pasillo-avisos')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'pasillo_avisos' }, aviso)
        .on('system', {}, m => {
          if (m.extension !== 'postgres_changes') return;
          const antes = enVivo;
          enVivo = m.status === 'ok';
          // Lo que cambió antes de quedar conectado no llegó por aviso: se lee una vez.
          if (enVivo && !antes) aviso();
        })
        .subscribe(estado => { if (estado !== 'SUBSCRIBED') enVivo = false; });
    } catch {
      enVivo = false;
    }
  }

  function tocar() {
    tocada = Date.now();
    if (!enVivo && tocada - pedida >= CADA) actualizar();
  }

  function detener() {
    peticion?.abort();
    peticion = undefined;
    datos = [];
    retiroSinDatos = 'Cargando retiros…';
    firma = undefined;
    pagina = 0;
    paginasRetiros = [];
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
    estadoPantalla();
    if (vista === 'stock') StockPantalla.abrir(monitor);
    else pintores[vista]();
    actualizar();
  }

  function limpiarVista() {
    // Cortar los avisos nunca puede impedir salir del puesto.
    try { cliente?.removeAllChannels(); } catch { /* ya estaba cortado */ }
    enVivo = false;
    StockPantalla.cerrar();
    detener();
    clave = null;
    $('ps-shell').hidden = true;
    $('ps-listos').replaceChildren();
    document.exitFullscreen?.().catch(() => {});
  }

  async function salirDelKiosco() {
    const anterior = clave;
    limpiarVista();
    acceso.borrar();
    try {
      await acceso.pedir('puesto_pasillo_cerrar', { p_clave: anterior }, AbortSignal.timeout(1500));
    } catch {
      // El acceso local se cierra incluso si se perdió la conexión.
    }
    acceso.volver();
  }

  menu.addEventListener('click', e => {
    const boton = e.target.closest('[data-vista]');
    if (boton && boton.dataset.vista !== vista) irA(boton.dataset.vista);
  });
  $('ps-pantalla').onclick = () => document.documentElement.requestFullscreen?.().catch(() => {
    $('ps-conexion').textContent = 'Usá F11 para ver en pantalla completa.';
  });
  $('ps-salir').onclick = salirDelKiosco;
  window.addEventListener('storage', evento => {
    if (evento.key !== acceso.almacenamiento || evento.newValue === clave) return;
    limpiarVista();
    acceso.volver();
  });
  document.addEventListener('visibilitychange', actualizar);
  document.addEventListener('fullscreenchange', reacomodarRetiros);
  window.addEventListener('resize', reacomodarRetiros);
  document.fonts?.ready.then(reacomodarRetiros);
  window.addEventListener('online', actualizar);
  for (const evento of ['pointerdown', 'pointermove', 'keydown']) window.addEventListener(evento, tocar, { capture: true, passive: true });
  setInterval(tic, CADA);
  setInterval(() => {
    if (vista !== 'retiros' || !clave || document.hidden || paginasRetiros.length < 2) return;
    pagina = (pagina + 1) % paginasRetiros.length;
    mostrarPaginaRetiros();
  }, 12000);

  irA(vista);
  escuchar();
})();
