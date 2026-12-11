/* Ruta del día: la oficina arma a mano el orden de las paradas sobre el mapa.
   Nada se reordena solo. OSRM solo dibuja el recorrido en el orden elegido;
   si no responde, se unen las paradas con líneas rectas. */
(function () {
  'use strict';
  const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  const LEAFLET = 'vendor/leaflet-1.9.4/';
  const CENTRO = [-31.6333, -60.7000]; // Santa Fe capital
  const EDITORES = ['Oscar', 'Thiago', 'Joaquin'];
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icono = (n, cls = '') => `<svg class="ico ico-sm ${cls}" aria-hidden="true"><use href="marca/iconos.svg#i-${n}"/></svg>`;
  const normal = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const ubicado = c => c && Number.isFinite(c.latitud) && Number.isFinite(c.longitud);
  const S = { abierto: false, fecha: '', clientes: new Map(), pendientes: new Map(), paradas: [], guardado: [], version: 0,
    meta: null, cargando: false, guardando: false, aviso: null, conflicto: false, soloPendientes: false, ubicando: null,
    buscar: '', ruta: { key: '', modo: null }, generacion: 0, encuadrar: false, opener: null, drag: null };
  let mapa, capa, linea, marcadores = new Map(), leaflet, trazoTimer, trazoCtrl;

  // state, sb, hoyArg y toast son globales del script principal de index.html.
  const puede = () => typeof state !== 'undefined' && EDITORES.includes(state.who);

  function cargarLeaflet() {
    if (window.L) return Promise.resolve();
    return leaflet || (leaflet = new Promise((ok, mal) => {
      const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = LEAFLET + 'leaflet.css';
      document.head.prepend(css);
      const s = document.createElement('script'); s.src = LEAFLET + 'leaflet.js';
      s.onload = ok; s.onerror = () => { leaflet = null; s.remove(); mal(new Error('No se pudo cargar el mapa. Revisá la conexión.')); };
      document.head.append(s);
    }));
  }

  function montar() {
    let r = $('rm-raiz');
    if (r) return r;
    r = document.createElement('section');
    r.id = 'rm-raiz'; r.className = 'rm'; r.hidden = true;
    r.setAttribute('role', 'dialog'); r.setAttribute('aria-modal', 'true'); r.setAttribute('aria-labelledby', 'rm-titulo');
    r.innerHTML = `<div class="rm-cab">
        <div><span class="rm-eyebrow">DEPÓSITO · REPARTO</span><h2 id="rm-titulo">Ruta del día</h2></div>
        <div class="rm-controles">
          <label class="rm-fecha">Día <input type="date" data-rm="fecha"></label>
          <label class="rm-check"><input type="checkbox" data-rm="pendientes"> Solo con pedidos</label>
          <button type="button" class="rm-cerrar" data-rm="cerrar" aria-label="Cerrar ruta del día">${icono('x')}<span>Cerrar</span></button>
        </div>
      </div>
      <div class="rm-cuerpo">
        <div class="rm-mapa-caja"><div id="rm-mapa" class="rm-mapa" role="application" aria-label="Mapa de clientes"></div>
          <div class="rm-ubicando" hidden></div></div>
        <aside class="rm-panel" aria-label="Paradas de la ruta">
          <div class="rm-resumen" aria-live="polite"></div>
          <div class="rm-aviso"></div>
          <ol class="rm-lista"></ol>
          <div class="rm-acciones"></div>
          <details class="rm-sin"><summary></summary>
            <input type="text" inputmode="search" class="rm-buscar" data-rm="buscar" placeholder="Buscar cliente sin ubicación…" aria-label="Buscar cliente sin ubicación" autocomplete="off">
            <ul class="rm-sin-lista"></ul>
          </details>
        </aside>
      </div>`;
    document.body.appendChild(r);
    r.addEventListener('click', clic);
    r.addEventListener('change', cambio);
    r.addEventListener('input', e => { if (e.target.dataset.rm === 'buscar') { S.buscar = e.target.value; pintarSin(); } });
    r.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (S.ubicando) { S.ubicando = null; pintarUbicando(); } else cerrar();
    });
    const lista = r.querySelector('.rm-lista');
    lista.addEventListener('pointerdown', arrastreInicio);
    lista.addEventListener('pointermove', arrastreMover);
    lista.addEventListener('pointerup', arrastreFin);
    lista.addEventListener('pointercancel', arrastreFin);
    return r;
  }

  async function abrir(opener) {
    if (!puede()) { toast('Solo la oficina arma la ruta del día.'); return; }
    const r = montar();
    S.opener = opener || null; S.abierto = true; S.fecha = S.fecha || hoyArg();
    r.hidden = false; document.body.classList.add('rm-abierto');
    r.querySelector('[data-rm="fecha"]').value = S.fecha;
    r.querySelector('.rm-cerrar').focus({ preventScroll: true });
    pintarPanel();
    try { await cargarLeaflet(); }
    catch (e) { S.aviso = { tipo: 'error', texto: e.message }; pintarPanel(); return; }
    if (!S.abierto) return;
    iniciarMapa();
    await cargar();
  }

  function cerrar() {
    if (!S.abierto) return;
    S.abierto = false; S.ubicando = null; S.generacion++;
    clearTimeout(trazoTimer); trazoCtrl?.abort(); trazoCtrl = null; S.ruta = { key: '', modo: null };
    const r = $('rm-raiz'); if (r) r.hidden = true;
    document.body.classList.remove('rm-abierto');
    if (S.paradas.length && !iguales(S.paradas, S.guardado)) toast('Los cambios sin guardar quedaron en este equipo.');
    if (S.opener?.isConnected) S.opener.focus({ preventScroll: true });
  }

  function iniciarMapa() {
    if (mapa) { requestAnimationFrame(() => mapa.invalidateSize()); return; }
    mapa = L.map('rm-mapa', { zoomControl: true, attributionControl: true }).setView(CENTRO, 11);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'
    }).addTo(mapa);
    capa = L.layerGroup().addTo(mapa);
    mapa.on('click', e => { if (S.ubicando) ubicar(S.ubicando, e.latlng); });
    requestAnimationFrame(() => mapa.invalidateSize());
  }

  // ── Datos ───────────────────────────────────────────────────────────
  async function cargar() {
    const gen = ++S.generacion, fecha = S.fecha;
    S.cargando = true; S.aviso = null; S.conflicto = false; pintarPanel();
    try {
      const [cli, ruta, ped] = await Promise.all([
        sb.from('clientes').select('id,nombre,direccion,latitud,longitud').is('eliminado_en', null).order('nombre').range(0, 4999),
        sb.from('repartos_del_dia').select('*').eq('fecha', fecha).maybeSingle(),
        sb.from('pedidos').select('cliente_id,cliente').eq('fecha_entrega', fecha).eq('estado', 'Pendiente')
          .is('eliminado_en', null).not('retiro', 'is', true)
      ]);
      const err = cli.error || ruta.error || ped.error;
      if (err) throw err;
      if (gen !== S.generacion) return;
      S.clientes = new Map(cli.data.map(c => [c.id, { ...c, latitud: c.latitud == null ? null : Number(c.latitud), longitud: c.longitud == null ? null : Number(c.longitud) }]));
      const porNombre = new Map(cli.data.map(c => [normal(c.nombre), c.id]));
      S.pendientes = new Map();
      for (const p of ped.data) {
        const id = p.cliente_id && S.clientes.has(p.cliente_id) ? p.cliente_id : porNombre.get(normal(p.cliente));
        if (id) S.pendientes.set(id, (S.pendientes.get(id) || 0) + 1);
      }
      S.meta = ruta.data || null;
      S.version = ruta.data?.version || 0;
      S.guardado = (ruta.data?.paradas || []).slice();
      const vigentes = S.guardado.filter(id => S.clientes.has(id));
      S.paradas = vigentes.slice();
      const quitadas = S.guardado.length - vigentes.length;
      const borrador = leerBorrador(fecha);
      if (borrador && borrador.base === S.version && !iguales(borrador.paradas, S.guardado)) {
        S.paradas = borrador.paradas.filter((id, i, a) => S.clientes.has(id) && a.indexOf(id) === i);
        S.aviso = { tipo: 'info', texto: 'Recuperamos cambios sin guardar de esta ruta.' };
      } else if (borrador) borrarBorrador(fecha);
      if (quitadas) S.aviso = { tipo: 'aviso', texto: `${quitadas === 1 ? 'Una parada se quitó' : quitadas + ' paradas se quitaron'} porque el cliente ya no está activo. Guardá para confirmar.` };
      S.encuadrar = true;
    } catch (e) {
      if (gen !== S.generacion) return;
      S.aviso = { tipo: 'error', texto: navigator.onLine ? 'No se pudo cargar la ruta. ' + mensaje(e) : 'Sin conexión: no se pudo cargar la ruta.', reintentar: true };
    } finally {
      if (gen === S.generacion) { S.cargando = false; refrescar(); }
    }
  }

  async function guardar() {
    if (S.guardando || S.cargando) return;
    const fecha = S.fecha, paradas = S.paradas.slice(), key = clave();
    const ruta = S.ruta.key === key && S.ruta.modo === 'calles' ? S.ruta : null;
    S.guardando = true; S.aviso = null; pintarAcciones(); pintarAviso();
    try {
      const { data, error } = await sb.rpc('ruta_dia_guardar', {
        p_fecha: fecha, p_paradas: paradas, p_version: S.version,
        p_distancia_m: ruta ? Math.round(ruta.dist) : null, p_duracion_s: ruta ? Math.round(ruta.dur) : null
      });
      if (error) throw error;
      if (fecha !== S.fecha) return;
      S.meta = data; S.version = data.version; S.guardado = (data.paradas || []).slice();
      if (iguales(S.paradas, S.guardado)) borrarBorrador(fecha); else guardarBorrador();
      S.aviso = null; toast('Ruta guardada');
    } catch (e) {
      if (fecha !== S.fecha) return;
      if (e?.code === '40001') { S.conflicto = true; S.aviso = { tipo: 'error', texto: mensaje(e) }; }
      else S.aviso = { tipo: 'error', texto: (navigator.onLine ? 'No se pudo guardar. ' + mensaje(e) : 'Sin conexión: la ruta no se guardó.') + ' Tus cambios quedan en este equipo.', guardar: true };
    } finally {
      S.guardando = false; pintarAcciones(); pintarAviso(); pintarResumen();
    }
  }

  async function ubicar(id, latlng) {
    const c = S.clientes.get(id); if (!c) return;
    const lat = Math.round(latlng.lat * 1e6) / 1e6, lng = Math.round(latlng.lng * 1e6) / 1e6;
    S.ubicando = null; pintarUbicando();
    const antes = { latitud: c.latitud, longitud: c.longitud };
    c.latitud = lat; c.longitud = lng; refrescar(false);
    const { error } = await sb.rpc('cliente_ubicar', { p_id: id, p_latitud: lat, p_longitud: lng });
    if (error) {
      Object.assign(c, antes); refrescar(false);
      toast(navigator.onLine ? 'No se pudo guardar la ubicación. ' + mensaje(error) : 'Sin conexión: la ubicación no se guardó.');
      return;
    }
    toast(`Ubicación de ${c.nombre} guardada`);
  }

  function mensaje(e) {
    const m = String(e?.message || '');
    if (/fetch|network|Load failed/i.test(m)) return 'Revisá la conexión y reintentá.';
    return m || 'Reintentá en unos segundos.';
  }

  // ── Borrador local: si se corta la conexión, el orden no se pierde ──
  const claveBorrador = f => 'marcial.ruta.borrador.' + f;
  function leerBorrador(f) { try { const b = JSON.parse(localStorage.getItem(claveBorrador(f))); return b && Array.isArray(b.paradas) ? b : null; } catch { return null; } }
  function borrarBorrador(f) { try { localStorage.removeItem(claveBorrador(f)); } catch {} }
  function guardarBorrador() {
    try {
      if (iguales(S.paradas, S.guardado)) borrarBorrador(S.fecha);
      else localStorage.setItem(claveBorrador(S.fecha), JSON.stringify({ base: S.version, paradas: S.paradas }));
    } catch {}
  }

  // ── Cambios en el orden ─────────────────────────────────────────────
  function cambiarParadas(nuevas) {
    if (S.cargando) return;
    S.paradas = nuevas;
    if (S.aviso?.tipo !== 'error') S.aviso = null;
    guardarBorrador(); refrescar(false);
  }
  const agregar = id => { if (!S.paradas.includes(id)) cambiarParadas([...S.paradas, id]); };
  const quitar = id => cambiarParadas(S.paradas.filter(x => x !== id));
  function mover(desde, hasta) {
    if (hasta < 0 || hasta >= S.paradas.length || desde === hasta) return;
    const p = S.paradas.slice(); const [x] = p.splice(desde, 1); p.splice(hasta, 0, x); cambiarParadas(p);
  }

  function clic(e) {
    const b = e.target.closest('[data-rm]'); if (!b || b.disabled) return;
    const id = b.dataset.id, i = S.paradas.indexOf(id);
    switch (b.dataset.rm) {
      case 'cerrar': cerrar(); break;
      case 'subir': mover(i, i - 1); enfocar(id, 'subir'); break;
      case 'bajar': mover(i, i + 1); enfocar(id, 'bajar'); break;
      case 'quitar': quitar(id); break;
      case 'ubicar': S.ubicando = id; pintarUbicando(); break;
      case 'cancelar-ubicar': S.ubicando = null; pintarUbicando(); break;
      case 'ver': verEnMapa(id); break;
      case 'guardar': guardar(); break;
      case 'descartar': borrarBorrador(S.fecha); S.paradas = S.guardado.filter(x => S.clientes.has(x)); S.aviso = null; refrescar(false); break;
      case 'recargar': borrarBorrador(S.fecha); cargar(); break;
    }
  }
  function cambio(e) {
    const t = e.target;
    if (t.dataset.rm === 'pendientes') { S.soloPendientes = t.checked; refrescar(false); }
    if (t.dataset.rm === 'fecha' && t.value && t.value !== S.fecha) {
      if (S.paradas.length && !iguales(S.paradas, S.guardado)) toast('Los cambios sin guardar del otro día quedaron en este equipo.');
      S.fecha = t.value; S.ubicando = null; pintarUbicando(); cargar();
    }
  }
  function enfocar(id, accion) {
    requestAnimationFrame(() => $('rm-raiz')?.querySelector(`.rm-lista [data-rm="${accion}"][data-id="${CSS.escape(id)}"]:not(:disabled)`)?.focus({ preventScroll: true }));
  }
  function verEnMapa(id) {
    const c = S.clientes.get(id); if (!ubicado(c) || !mapa) return;
    mapa.setView([c.latitud, c.longitud], Math.max(mapa.getZoom(), 15));
    marcadores.get(id)?.openTooltip();
  }

  // ── Arrastrar paradas (mouse y dedo) ────────────────────────────────
  function arrastreInicio(e) {
    const asa = e.target.closest('.rm-asa'); if (!asa || S.cargando) return;
    e.preventDefault();
    S.drag = { id: asa.dataset.id, pointer: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
    e.currentTarget.classList.add('rm-arrastrando');
    marcarArrastre();
  }
  function arrastreMover(e) {
    if (!S.drag || e.pointerId !== S.drag.pointer) return;
    const items = [...e.currentTarget.querySelectorAll('.rm-parada')];
    const destino = items.findIndex(li => { const r = li.getBoundingClientRect(); return e.clientY >= r.top && e.clientY < r.bottom; });
    const desde = S.paradas.indexOf(S.drag.id);
    if (destino >= 0 && destino !== desde) {
      const p = S.paradas.slice(); const [x] = p.splice(desde, 1); p.splice(destino, 0, x);
      S.paradas = p; pintarLista(); marcarArrastre(); actualizarMarcadores();
    }
  }
  function arrastreFin(e) {
    if (!S.drag || e.pointerId !== S.drag.pointer) return;
    S.drag = null; e.currentTarget.classList.remove('rm-arrastrando');
    cambiarParadas(S.paradas.slice());
  }
  function marcarArrastre() {
    $('rm-raiz')?.querySelectorAll('.rm-parada').forEach(li => li.classList.toggle('rm-movida', li.dataset.id === S.drag?.id));
  }

  // ── Mapa ────────────────────────────────────────────────────────────
  function iconoMarcador(c) {
    const n = S.paradas.indexOf(c.id) + 1, pend = S.pendientes.has(c.id);
    const cls = 'rm-pin' + (n ? ' rm-pin-orden' : '') + (pend ? ' rm-pin-pendiente' : '');
    const tam = n ? 32 : 20;
    return { key: cls + n, icon: L.divIcon({ className: 'rm-pin-caja', html: `<span class="${cls}">${n || ''}</span>`, iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2] }) };
  }
  function actualizarMarcadores() {
    if (!mapa) return;
    const visibles = new Set();
    for (const c of S.clientes.values()) {
      if (!ubicado(c)) continue;
      if (S.soloPendientes && !S.pendientes.has(c.id) && !S.paradas.includes(c.id)) continue;
      visibles.add(c.id);
      const { key, icon } = iconoMarcador(c);
      let m = marcadores.get(c.id);
      if (!m) {
        m = L.marker([c.latitud, c.longitud], { icon, keyboard: true, title: c.nombre, riseOnHover: true });
        m._rmKey = key;
        m.bindTooltip(() => tooltip(c.id), { direction: 'top', offset: [0, -12] });
        m.on('click', () => clicMarcador(c.id));
        m.on('keypress', ev => { if (ev.originalEvent.key === 'Enter') clicMarcador(c.id); });
        m.addTo(capa); marcadores.set(c.id, m);
      } else {
        const ll = m.getLatLng();
        if (ll.lat !== c.latitud || ll.lng !== c.longitud) m.setLatLng([c.latitud, c.longitud]);
        if (m._rmKey !== key) { m.setIcon(icon); m._rmKey = key; }
      }
      m.setZIndexOffset(S.paradas.includes(c.id) ? 1000 : S.pendientes.has(c.id) ? 500 : 0);
    }
    for (const [id, m] of marcadores) if (!visibles.has(id)) { capa.removeLayer(m); marcadores.delete(id); }
  }
  function tooltip(id) {
    const c = S.clientes.get(id); if (!c) return '';
    const n = S.paradas.indexOf(id) + 1, p = S.pendientes.get(id);
    return `<b>${n ? n + '. ' : ''}${esc(c.nombre)}</b>${c.direccion ? '<br>' + esc(c.direccion) : ''}${p ? `<br><span class="rm-tip-ped">${p} pedido${p > 1 ? 's' : ''} para el día</span>` : ''}${n ? '' : '<br><i>Tocá para agregar a la ruta</i>'}`;
  }
  function clicMarcador(id) {
    if (S.ubicando || S.cargando) return;
    if (!S.paradas.includes(id)) { agregar(id); return; }
    const li = $('rm-raiz')?.querySelector(`.rm-parada[data-id="${CSS.escape(id)}"]`);
    if (li) { li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); li.classList.remove('rm-destello'); void li.offsetWidth; li.classList.add('rm-destello'); }
  }
  function encuadrar() {
    if (!mapa) return;
    const puntos = S.paradas.map(id => S.clientes.get(id)).filter(ubicado);
    const base = puntos.length >= 2 ? puntos : [...S.clientes.values()].filter(c => ubicado(c) && (!S.soloPendientes || S.pendientes.has(c.id)));
    if (base.length === 1) mapa.setView([base[0].latitud, base[0].longitud], 15);
    else if (base.length) mapa.fitBounds(L.latLngBounds(base.map(c => [c.latitud, c.longitud])), { padding: [36, 36], maxZoom: 16 });
  }

  // ── Trazado: respeta el orden manual ────────────────────────────────
  const clave = () => S.paradas.filter(id => ubicado(S.clientes.get(id))).map(id => { const c = S.clientes.get(id); return `${id}@${c.latitud},${c.longitud}`; }).join('|');
  function trazar() {
    if (!mapa) return;
    const key = clave();
    if (key === S.ruta.key && S.ruta.modo !== null) return;
    clearTimeout(trazoTimer); trazoCtrl?.abort(); trazoCtrl = null;
    const puntos = S.paradas.map(id => S.clientes.get(id)).filter(ubicado);
    if (puntos.length < 2) { quitarLinea(); S.ruta = { key, modo: puntos.length ? 'uno' : null }; pintarResumen(); return; }
    const recta = () => { dibujar(puntos.map(c => [c.latitud, c.longitud]), true); S.ruta = { key, modo: 'recta', dist: distanciaRecta(puntos), dur: null }; pintarResumen(); };
    if (!navigator.onLine || puntos.length > 100) { recta(); return; }
    S.ruta = { key, modo: 'cargando' }; pintarResumen();
    dibujar(puntos.map(c => [c.latitud, c.longitud]), true, true);
    trazoTimer = setTimeout(async () => {
      const ctrl = new AbortController(); trazoCtrl = ctrl;
      const limite = setTimeout(() => ctrl.abort(), 10000);
      try {
        const coords = puntos.map(c => `${c.longitud.toFixed(6)},${c.latitud.toFixed(6)}`).join(';');
        const r = await fetch(`${OSRM}${coords}?overview=full&geometries=geojson&steps=false&alternatives=false`, { signal: ctrl.signal });
        if (!r.ok) throw new Error('OSRM ' + r.status);
        const j = await r.json();
        if (j.code !== 'Ok' || !j.routes?.[0]?.geometry?.coordinates?.length) throw new Error(j.code || 'Sin ruta');
        if (trazoCtrl !== ctrl || clave() !== key) return;
        const ruta = j.routes[0];
        dibujar(ruta.geometry.coordinates.map(([lng, lat]) => [lat, lng]), false);
        S.ruta = { key, modo: 'calles', dist: ruta.distance, dur: ruta.duration };
        pintarResumen();
      } catch (_) {
        if (trazoCtrl === ctrl && clave() === key) recta();
      } finally { clearTimeout(limite); if (trazoCtrl === ctrl) trazoCtrl = null; }
    }, 350);
  }
  function dibujar(latlngs, recta, provisoria = false) {
    quitarLinea();
    linea = L.polyline(latlngs, { color: recta ? '#5B87BF' : '#1F4675', weight: recta ? 3 : 5, opacity: provisoria ? .45 : .9, dashArray: recta ? '8 8' : null, interactive: false }).addTo(mapa);
  }
  function quitarLinea() { if (linea) { mapa.removeLayer(linea); linea = null; } }
  function distanciaRecta(p) {
    let d = 0; const rad = x => x * Math.PI / 180;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dLat = rad(b.latitud - a.latitud), dLng = rad(b.longitud - a.longitud);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLng / 2) ** 2;
      d += 2 * 6371000 * Math.asin(Math.sqrt(h));
    }
    return d;
  }

  // ── Panel ───────────────────────────────────────────────────────────
  function refrescar(conEncuadre = true) {
    if (!S.abierto) return;
    pintarPanel(); actualizarMarcadores(); trazar();
    if (conEncuadre && S.encuadrar && mapa) { S.encuadrar = false; encuadrar(); }
  }
  function pintarPanel() { pintarResumen(); pintarAviso(); pintarLista(); pintarAcciones(); pintarSin(); pintarUbicando(); }
  const km = m => m >= 1000 ? (m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' m';
  const minutos = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  function pintarResumen() {
    const r = $('rm-raiz')?.querySelector('.rm-resumen'); if (!r) return;
    const n = S.paradas.length, sinUbic = S.paradas.filter(id => !ubicado(S.clientes.get(id))).length;
    const pend = S.pendientes.size, enRuta = S.paradas.filter(id => S.pendientes.has(id)).length;
    let trazo = '';
    if (S.ruta.modo === 'cargando') trazo = '<span class="rm-dato rm-suave">Calculando recorrido…</span>';
    else if (S.ruta.modo === 'calles') trazo = `<span class="rm-dato"><b>${km(S.ruta.dist)}</b></span><span class="rm-dato"><b>≈ ${minutos(S.ruta.dur)}</b> de manejo</span>`;
    else if (S.ruta.modo === 'recta') trazo = `<span class="rm-dato"><b>${km(S.ruta.dist)}</b> en línea recta</span><span class="rm-dato rm-suave">Sin recorrido por calles</span>`;
    const estado = S.cargando ? 'Cargando…' : S.guardando ? 'Guardando…' : !iguales(S.paradas, S.guardado) ? 'Sin guardar' : S.meta ? `Guardada${S.meta.actualizado_por ? ' por ' + esc(S.meta.actualizado_por) : ''}` : 'Sin ruta guardada';
    r.innerHTML = `<div class="rm-resumen-fila"><b class="rm-total">${n} parada${n === 1 ? '' : 's'}</b><span class="rm-estado ${!iguales(S.paradas, S.guardado) ? 'rm-sucio' : ''}">${estado}</span></div>
      <div class="rm-resumen-fila">${trazo}</div>
      ${pend ? `<p class="rm-nota"><span class="rm-punto rm-punto-pendiente"></span>${enRuta} de ${pend} cliente${pend === 1 ? '' : 's'} con pedidos del día en la ruta</p>` : ''}
      ${sinUbic ? `<p class="rm-nota rm-nota-aviso">${sinUbic} parada${sinUbic === 1 ? '' : 's'} sin ubicación: no entra${sinUbic === 1 ? '' : 'n'} en el recorrido.</p>` : ''}`;
  }
  function pintarAviso() {
    const r = $('rm-raiz')?.querySelector('.rm-aviso'); if (!r) return;
    const a = S.aviso;
    r.innerHTML = !a ? '' : `<div class="rm-msg rm-msg-${a.tipo}" role="${a.tipo === 'error' ? 'alert' : 'status'}">${esc(a.texto)}
      ${S.conflicto ? '<button type="button" data-rm="recargar">Recargar ruta</button>' : a.reintentar ? '<button type="button" data-rm="recargar">Reintentar</button>' : a.guardar ? '<button type="button" data-rm="guardar">Reintentar</button>' : ''}</div>`;
  }
  function pintarLista() {
    const r = $('rm-raiz')?.querySelector('.rm-lista'); if (!r) return;
    if (!S.paradas.length) {
      r.innerHTML = S.cargando ? '' : `<li class="rm-vacia">${icono('map-pin')}<b>La ruta está vacía</b><span>Tocá los clientes en el mapa en el orden en que los vas a visitar.</span></li>`;
      return;
    }
    const total = S.paradas.length;
    r.innerHTML = S.paradas.map((id, i) => {
      const c = S.clientes.get(id) || { nombre: 'Cliente', direccion: '' }, p = S.pendientes.get(id), sin = !ubicado(c);
      return `<li class="rm-parada${sin ? ' rm-sin-ubic' : ''}" data-id="${esc(id)}">
        <button type="button" class="rm-asa" data-id="${esc(id)}" aria-label="Arrastrar ${esc(c.nombre)}" title="Arrastrar para reordenar" tabindex="-1">${icono('grip-vertical')}</button>
        <span class="rm-num" aria-hidden="true">${i + 1}</span>
        <button type="button" class="rm-cliente" data-rm="ver" data-id="${esc(id)}" ${sin ? 'disabled' : ''}>
          <b>${esc(c.nombre)}</b><small>${sin ? 'Sin ubicación' : esc(c.direccion || 'Sin dirección')}${p ? ` · <span class="rm-ped">${p} pedido${p > 1 ? 's' : ''}</span>` : ''}</small></button>
        <span class="rm-ops">
          ${sin ? `<button type="button" data-rm="ubicar" data-id="${esc(id)}" aria-label="Ubicar ${esc(c.nombre)} en el mapa" title="Ubicar en el mapa">${icono('map-pin')}</button>` : ''}
          <button type="button" data-rm="subir" data-id="${esc(id)}" aria-label="Subir ${esc(c.nombre)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${icono('chevron-up')}</button>
          <button type="button" data-rm="bajar" data-id="${esc(id)}" aria-label="Bajar ${esc(c.nombre)}" title="Bajar" ${i === total - 1 ? 'disabled' : ''}>${icono('chevron-down')}</button>
          <button type="button" class="rm-quitar" data-rm="quitar" data-id="${esc(id)}" aria-label="Quitar ${esc(c.nombre)} de la ruta" title="Quitar">${icono('x')}</button>
        </span></li>`;
    }).join('');
  }
  function pintarAcciones() {
    const r = $('rm-raiz')?.querySelector('.rm-acciones'); if (!r) return;
    const sucio = !iguales(S.paradas, S.guardado), ocupado = S.cargando || S.guardando;
    r.innerHTML = `<button type="button" class="rm-principal" data-rm="guardar" ${!sucio || ocupado || S.conflicto ? 'disabled' : ''}>${icono('save')}${S.guardando ? 'Guardando…' : 'Guardar ruta'}</button>
      ${sucio && !ocupado ? `<button type="button" data-rm="descartar">${icono('rotate-ccw')}Deshacer cambios</button>` : ''}`;
  }
  function pintarSin() {
    const r = $('rm-raiz')?.querySelector('.rm-sin'); if (!r) return;
    const todos = [...S.clientes.values()].filter(c => !ubicado(c));
    r.querySelector('summary').innerHTML = `${icono('map-pin')} Clientes sin ubicación <b>${todos.length}</b>`;
    const q = normal(S.buscar);
    const lista = todos.filter(c => !q || normal(c.nombre + ' ' + (c.direccion || '')).includes(q))
      .sort((a, b) => (S.pendientes.has(b.id) - S.pendientes.has(a.id)) || a.nombre.localeCompare(b.nombre, 'es'));
    const ul = r.querySelector('.rm-sin-lista');
    ul.innerHTML = !todos.length ? '<li class="rm-suave">Todos los clientes tienen ubicación.</li>'
      : (lista.slice(0, 40).map(c => `<li><span><b>${esc(c.nombre)}</b><small>${esc(c.direccion || 'Sin dirección')}${S.pendientes.has(c.id) ? ' · <span class="rm-ped">con pedido</span>' : ''}</small></span>
          <button type="button" data-rm="ubicar" data-id="${esc(c.id)}" ${S.ubicando === c.id ? 'aria-pressed="true"' : ''}>${icono('map-pin')}Ubicar</button></li>`).join('')
        || '<li class="rm-suave">Sin coincidencias.</li>') + (lista.length > 40 ? `<li class="rm-suave">Y ${lista.length - 40} más: buscá por nombre.</li>` : '');
  }
  function pintarUbicando() {
    const r = $('rm-raiz'); if (!r) return;
    const b = r.querySelector('.rm-ubicando'), c = S.clientes.get(S.ubicando);
    r.classList.toggle('rm-modo-ubicar', !!c);
    b.hidden = !c;
    b.innerHTML = c ? `<span>${icono('map-pin')} Tocá el mapa donde está <b>${esc(c.nombre)}</b>${c.direccion ? ` · ${esc(c.direccion)}` : ''}</span><button type="button" data-rm="cancelar-ubicar">Cancelar</button>` : '';
    if (!c) S.ubicando = null;
    r.querySelectorAll('.rm-sin-lista [data-rm="ubicar"]').forEach(x => x.toggleAttribute('aria-pressed', x.dataset.id === S.ubicando));
  }

  window.RepartoMapa = Object.freeze({ abrir, cerrar, puede, abierto: () => S.abierto });
})();
