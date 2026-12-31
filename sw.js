// Service worker de la app de pedidos.
//
// Guarda en el celular el "esqueleto" de la app (el HTML y los iconos)
// para que abra al instante y siga abriendo sin señal. Los datos NO se
// cachean acá: los pedidos viajan a Supabase (POST, y GET a otro dominio)
// y esas llamadas pasan de largo, así nadie ve una lista vieja creyendo
// que es la de hoy.
//
// Al cambiar el HTML hay que subirle el número a CACHE: eso borra el
// cache viejo y obliga a bajar todo de nuevo.
const CACHE = 'dm-marcial-pedidos-311226-v47';

const SHELL = [
  './reparto-cola.js?v=ruta3012', './viajes.js?v=ruta3012', './viajes.css?v=ruta3012',
  './mensajes-pedido.js?v=clientes2912', './clientes-grupos.js?v=clientes3012d', './clientes-filtros.js?v=clientes3012b', './clientes-mes.js?v=clientes2912', './clientes-ordenar.js?v=clientes2912', './clientes-ficha.js?v=clientes3012d', './clientes-semana.js?v=clientes3012b', './clientes.js?v=clientes3012b', './clientes.css?v=retiros3112',
  './operacion.js?v=retiros3112', './operacion.css?v=retiros3112', './feteo.js?v=chips2812', './feteo.css?v=retiros3112', './feteo-avisos.js?v=feteo2812', './retiros.js?v=retiros3112', './retiros.css?v=retiros3112', './compras.js?v=lector2912', './vencimientos.js?v=vencimientos3012', './vencimientos.css?v=retiros3112', './alertas.js?v=vencimientos3012', './tareas.js?v=tareas2912', './tareas.css?v=retiros3112',
  './comprobantes-revisiones.js?v=1',
  './comprobantes.js?v=calma2612',
  './comprobantes.css?v=3143163',
  './aviso-frente.js?v=1',
  './aviso-frente.css?v=1',
  './precios-mensaje.js?v=clientes2912',
  './precios-mensaje.css?v=197',
  './',
  './index.html',
  './puesto-pasillo.html',
  './puesto-pasillo.css?v=211',
  './puesto-pasillo.js?v=225',
  './puesto-pasillo-personal.js?v=205',
  './puesto-pasillo-acceso.js?v=208',
  './backend-publico.js',
  './stock-sectores.js',
  './retiros-express.js?v=calma2712',
  './retiros-express.css?v=18145',
  './hoy.css?v=clientes3012',
  './vendor/supabase-2.45.4.min.js',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-192-any.png',
  './icons/icon-512-any.png',
  './icons/apple-touch-icon.png',
  './marca/tokens.css',
  './marca/marcial.css',
  './marca/pedidos.css?v=220',
  './marca/marca.js',
  './marca/iconos.svg',
  './marca/fuentes/manrope-latin-var.woff2',
  './marca/logo/logo-horizontal.svg',
  './marca/logo/logo-blanco.svg',
  './seguimiento-clientes.js?v=clientes2912',
  './seguimiento-datos.js',
  './seguimiento-contexto.js?v=155',
  './guia-seguimiento.html',
  './seguimiento-clientes-ui.js?v=clientes3012d',
  './seguimiento-clientes.css?v=clientes3012d',
  './whatsapp-inbox.js?v=clientes2912',
  './whatsapp-client-review.js',
  './whatsapp-agenda.js',
  './whatsapp-inbox.css?v=195',
  './whatsapp-temas.js',
  './whatsapp-carga.js?v=clientes2912',
  './whatsapp-fotos.js',
  './whatsapp-oportunidades.js',
  './whatsapp-precios.js?v=clientes2912',
  './stock.js?v=admin2212',
  './stock.css',
  './bitacora-asistencia.js?v=190',
  './bitacora.js?v=calma2812',
  './proveedores-calendario.js?v=211226q',
  './proveedores-calendario.css?v=211226q',
  './proveedores-pagos.js?v=calma2812',
  './proveedores-pagos.css?v=163',
  './bitacora.css?v=190',
  './stock-pantalla.js?v=203',
  './stock-pantalla.css?v=185',
  './preparacion.js?v=avisos2612',
  './preparacion.css',
  './reparto-vivo.js?v=remito2812',
  './reparto-mapa.js?v=memoria2612',
  './ubicacion-cliente.js?v=edicion2212',
  './ubicacion-cliente.css?v=242',
  './direcciones-pedido.js?v=edicion2212',
  './ruta-repartidor.js?v=252',
  './ruta-repartidor.css?v=252',
  './reparto-mapa.css?v=251',
  './vendor/leaflet-1.9.4/leaflet.js',
  './vendor/leaflet-1.9.4/leaflet.css',
  './turnos.js?v=170',
  './turnos.css?v=157',
  './reparto-vivo.css?v=frente2412',
  './reparto-red.js?v=117',
  './gestion.js?v=retiros3112',
  './gestion.css?v=retiros3112',
  './bonificaciones-cliente.js?v=calma2812',
  './puestos.js?v=retiros3112',
  './inicio-equipo.css?v=1','./inicio-equipo.js?v=retiros3112',
  './asistente.js?v=18145',
  './admin.js?v=tar272',
  './precios-editor.js?v=302',
  './precios-editor.css?v=304',
  './auditoria.js?v=239',
  './auditoria.css?v=149',
  './admin.css?v=240',
  './puestos.css?v=250',
  './administracion-vista.css?v=tar271',
  './reparto-fotos.js?v=165',
  './reparto-fotos.css?v=165',
  './armado-pedido.js?v=memoria2612',
  './peso-fuentes.js?v=117',
  './balanza.js?v=117',
  './armado-pedido.css?v=165',
  './reparto-control.js?v=avisos2612',
  './reparto-control.css?v=241',
  './cargar-pedido.css?v=174',
  './cargar-pedido.js?v=186',
  './pretoma-viva.css?v=permisos2912',
  './pretoma-viva.js?v=permisos2912',
  './calendario.css?v=211226r',
  './calendario.js?v=limpieza2112',
  './pantallas-compactas.css?v=211',
  './navegacion.js?v=retiros3112',
  './marca/iconos.svg?v=170',
  './pedidos-fijos.js?v=170'
];

self.addEventListener('push', e => {
  e.waitUntil((async () => {
    const dato = e.data.json();
    const texto = dato.prueba ? 'Avisos activados en este equipo.' :
      'Persona con prenda de alta visibilidad · ' + dato.hora;
    await self.registration.showNotification('Marcial · FRENTE', {
      body:texto, icon:'./icons/icon-192.png', tag:'frente-' + dato.id, data:{frente:true}
    });
    const ventanas = await self.clients.matchAll({type:'window'});
    for (const ventana of ventanas) ventana.postMessage({tipo:'aviso-frente', texto});
  })());
});

self.addEventListener('notificationclick', e => {
  if (!e.notification.data?.frente) return;
  e.notification.close();
  e.waitUntil((async () => {
    const ventanas = await self.clients.matchAll({type:'window'});
    const app = ventanas.find(v => v.url.startsWith(self.registration.scope));
    return app ? app.focus() : self.clients.openWindow(self.registration.scope);
  })());
});

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE)
      .then(c => c.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

async function activar() {
  // GitHub Pages comparte origen con otras aplicaciones. Solo retirar
  // versiones que tengan el index de este proyecto dentro de su caché.
  const index = new URL('index.html', self.registration.scope).href;
  for (const nombre of await caches.keys()) {
    if (nombre === CACHE || !nombre.startsWith('dm-')) continue;
    if (await caches.match(index, { cacheName: nombre })) await caches.delete(nombre);
  }
  await self.clients.claim();
}
self.addEventListener('activate', e => e.waitUntil(activar()));

self.addEventListener('fetch', e => {
  const req = e.request;

  // La API va por POST y a otro dominio: no se toca ni se cachea nunca.
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  // El HTML se pide primero a la red, para que una versión nueva llegue
  // sola apenas hay señal; si no hay, sale del cache.
  if (req.mode === 'navigate') {
    const pagina = new URL(req.url).pathname.endsWith('/puesto-pasillo.html') ? './puesto-pasillo.html' : './index.html';
    e.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) {
            const copy = res.clone();
            caches.open(CACHE).then(c => c.put(pagina, copy));
          }
          return res;
        })
        .catch(() => caches.match(pagina, { cacheName: CACHE }))
    );
    return;
  }

  // Iconos y manifest: del cache, y si no están, a la red.
  e.respondWith(caches.match(req, { cacheName: CACHE }).then(hit => hit || fetch(req)));
});
