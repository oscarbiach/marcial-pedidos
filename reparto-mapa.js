/* Mapa: clientes y pedidos, con rutas independientes por fecha y turno.
   El orden lo decide quien arma la ruta; "Ruta óptima" solo propone un orden
   con los pedidos del día, que se puede revisar, deshacer o guardar.
   OSRM dibuja el recorrido en el orden elegido; si no responde, se unen las paradas con líneas rectas. */
(function () {
  'use strict';
  const OSRM = 'https://router.project-osrm.org/route/v1/driving/';
  const OSRM_TABLA = 'https://router.project-osrm.org/table/v1/driving/';
  const LEAFLET = 'vendor/leaflet-1.9.4/';
  // Zona con la que abre el mapa: Santa Fe, Santo Tomé y Colastiné (de Empalme San Carlos a San José del Rincón).
  const VISTA = [[-31.725, -60.83], [-31.535, -60.555]];
  // Mapa base sin íconos de hospitales ni comercios, para que se lean los pines.
  // Si no responde, se pasa al mapa de OpenStreetMap.
  const MAPA_BASE = 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}';
  const MAPA_RESPALDO = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  const OSM_ATRIB = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';
  // Punto de partida de todas las rutas.
  const DEPOSITO = { nombre: 'Distribuidora Marcial', direccion: 'Marcial Candioti 2957', latitud: -31.642243, longitud: -60.696985 };
  const EDITORES = ['Oscar', 'Thiago', 'Joaquin'];
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icono = (n, cls = '') => `<svg class="ico ico-sm ${cls}" aria-hidden="true"><use href="marca/iconos.svg#i-${n}"/></svg>`;
  const normal = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const iguales = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  const ubicado = c => c && !c.ubicacion_pendiente && Number.isFinite(c.latitud) && Number.isFinite(c.longitud);
  const S = { abierto: false, fecha: '', turno: 'todos', enReparto:false, paraHoy:true, minutosParada:5, pedidosMapa:new Map(), clientes: new Map(), pendientes: new Map(), entregados: new Map(), optimizando: false, anterior: null, paradas: [], guardado: [], version: 0,
    meta: null, cargando: false, guardando: false, aviso: null, conflicto: false, soloPendientes: true, ubicando: null,
    buscar: '', ruta: { key: '', modo: null }, generacion: 0, opener: null, drag: null };
  let mapa, capa, linea, marcadores = new Map(), leaflet, trazoTimer, trazoCtrl, canalEntregas, relojEntregas;
  let entregas=[];
  async function cargarEntregas(){
    if(!armaRuta()||!permisoMapa('entregas')){entregas=[];return;}
    const fecha=S.fecha,turno=S.turno;
    try{const {data,error}=await sb.rpc('ruta_repartidor_leer',{p_fecha:fecha,p_turno:turno});
    if(!error&&S.abierto&&armaRuta()&&permisoMapa('entregas')&&fecha===S.fecha&&turno===S.turno){entregas=data?.paradas||[];pintarLista();}}catch{}
  }
  function actualizarDatos(){
    if(S.abierto&&!S.cargando&&!S.guardando&&!S.drag&&!S.optimizando&&iguales(S.paradas,S.guardado))cargar();
  }

  // state, sb, hoyArg y toast son globales del script principal de index.html.
  const editor=()=>EDITORES.includes(state.who);
  const puede = () => typeof state !== 'undefined' && (window.PuestosMarcial?.habilitado('mapa',editor()) ?? editor());
  const permisoMapa=(k,base=editor())=>window.PuestosMarcial?.valor('mapa.'+k)??base;
  const verTodos=()=>permisoMapa('ver_todos'), planifica=()=>verTodos()&&permisoMapa('ruta');
  const puedePin=c=>c&&permisoMapa('ubicaciones')&&permisoMapa(c.destino?'destinos':ubicado(c)?'corregir':'ubicar');
  function acceso(cambio=false){
    document.querySelectorAll('[data-tab="mapa"]').forEach(b=>b.hidden=!puede());
    if(cambio&&S.abierto){
      const opener=S.opener;
      cerrar();
      if(puede())abrir(opener);
    }
  }
  const armaRuta=()=>planifica()&&S.enReparto&&S.turno!=='todos';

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
    r.setAttribute('role', 'region'); r.setAttribute('aria-labelledby', 'rm-titulo');
    r.innerHTML = `<div class="rm-cab">
        <div><span class="rm-eyebrow">CLIENTES · ENTREGAS</span><h2 id="rm-titulo">Mapa</h2></div>
        <div class="rm-controles">
          <label class="rm-check"><input type="checkbox" data-rm="pendientes" checked> Solo con pedido</label>
          <label class="rm-check"><input type="checkbox" data-rm="hoy" checked> Para hoy</label>
          <label class="rm-turno"><select data-rm="turno" aria-label="Turno de la ruta"><option value="todos">Todos los turnos</option><option value="manana">TURNO MAÑANA</option><option value="tarde">TURNO TARDE</option><option value="">SIN TURNO</option></select></label>
          <label class="rm-check rm-filtro-reparto"><input type="checkbox" data-rm="en-reparto"> En reparto</label>
          <label class="rm-fecha" hidden>Fecha de ruta <input type="date" data-rm="fecha"></label>
          <button type="button" data-rm="entregas">Entregas y cobros</button>
          <button type="button" data-rm="recargar" aria-label="Actualizar mapa">${icono('refresh-cw')}</button>
          <button type="button" class="rm-cerrar" data-rm="cerrar" aria-label="Volver a Reparto">${icono('arrow-left')}</button>
        </div>
      </div>
      <div class="rm-cuerpo">
        <div class="rm-mapa-caja"><div id="rm-mapa" class="rm-mapa" role="application" aria-label="Mapa de clientes"></div>
          <div class="rm-ubicando" hidden></div></div>
        <aside class="rm-panel" aria-label="Paradas de la ruta">
          <div class="rm-resumen" aria-live="polite"></div>
          <div class="rm-aviso"></div>
          <div class="rm-sugerencia"></div>
          <ol class="rm-lista"></ol>
          <div class="rm-acciones"></div>
          <details class="rm-sin"><summary></summary>
            <input type="text" inputmode="search" class="rm-buscar" data-rm="buscar" placeholder="Buscar cliente para ubicar o corregir…" aria-label="Buscar ubicación de cliente" autocomplete="off">
            <ul class="rm-sin-lista"></ul>
          </details>
        </aside>
      </div>`;
    $('tab-mapa').appendChild(r);
    r.addEventListener('click', clic);
    r.addEventListener('change', cambio);
    r.addEventListener('input', e => { if (e.target.dataset.rm === 'buscar') { S.buscar = e.target.value; pintarSin(); } });
    r.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      if (S.ubicando) { S.ubicando = null; pintarUbicando(); } else goTab(editor()?'reparto':'pedidos');
    });
    const lista = r.querySelector('.rm-lista');
    lista.addEventListener('pointerdown', arrastreInicio);
    lista.addEventListener('pointermove', arrastreMover);
    lista.addEventListener('pointerup', arrastreFin);
    lista.addEventListener('pointercancel', arrastreFin);
    return r;
  }

  async function abrir(opener) {
    if (!puede()) return;
    const r = montar();
    r.querySelector('.rm-filtro-reparto').hidden=!planifica();
    r.querySelector('.rm-sin').hidden=!permisoMapa('ubicaciones');
    r.querySelector('.rm-cerrar').setAttribute('aria-label',editor()?'Volver a Reparto':'Volver a Pedidos');
    if(!permisoMapa('alternar',true)){S.soloPendientes=true;r.querySelector('[data-rm="pendientes"]').checked=true;}
    if(!planifica()){
      S.enReparto=false; r.querySelector('[data-rm="en-reparto"]').checked=false;
      S.clientes.clear();S.pedidosMapa.clear();S.pendientes.clear();S.entregados.clear();
      S.paradas=[];S.guardado=[];S.ubicando=null;S.aviso=null;
      actualizarMarcadores();trazar();
    }
    S.opener = opener || null; S.abierto = true; S.fecha = S.paraHoy?hoyArg():(S.fecha || hoyArg());
    r.hidden = false;
    r.querySelector('[data-rm="fecha"]').value = S.fecha;
    r.querySelector('[data-rm="turno"]').value = S.turno;
    r.querySelector('.rm-cerrar').focus({ preventScroll: true });
    pintarPanel();
    try { await cargarLeaflet(); }
    catch (e) { S.aviso = { tipo: 'error', texto: e.message }; pintarPanel(); return; }
    if (!S.abierto) return;
    iniciarMapa();
    vistaInicial();
    await cargar();
    cargarEntregas();
    if(!S.abierto)return;
    if(canalEntregas)sb.removeChannel(canalEntregas);
    canalEntregas=sb.channel('ruta-oficina-'+Date.now()).on('postgres_changes',{event:'*',schema:'public',table:'ruta_entregas'},cargarEntregas).on('postgres_changes',{event:'*',schema:'public',table:'ruta_llegadas'},cargarEntregas);
    for(const table of ['pedidos','prep_cola','rutas_turno','clientes','cliente_direcciones'])canalEntregas.on('postgres_changes',{event:'*',schema:'public',table},actualizarDatos);
    canalEntregas.subscribe();
    clearInterval(relojEntregas);relojEntregas=setInterval(()=>{if(!document.hidden){cargarEntregas();actualizarDatos();}},20000);
  }

  function cerrar() {
    if (!S.abierto) return;
    S.abierto = false; S.ubicando = null; S.generacion++;
    if(canalEntregas)sb.removeChannel(canalEntregas);canalEntregas=null;clearInterval(relojEntregas);entregas=[];
    clearTimeout(trazoTimer); trazoCtrl?.abort(); trazoCtrl = null; S.ruta = { key: '', modo: null };
    const r = $('rm-raiz'); if (r) r.hidden = true;
    if (S.paradas.length && !iguales(S.paradas, S.guardado)) toast('Los cambios sin guardar quedaron en este equipo.');
    if (S.opener?.isConnected) S.opener.focus({ preventScroll: true });
  }

  // En pantallas angostas la zona entera queda muy lejos: no se aleja más de 11,5.
  function vistaInicial() {
    mapa.invalidateSize({ animate: false });
    mapa.fitBounds(VISTA, { animate: false });
    if (mapa.getZoom() < 11.5) mapa.setView(L.latLngBounds(VISTA).getCenter(), 11.5, { animate: false });
  }
  function iniciarMapa() {
    if (mapa) { requestAnimationFrame(() => mapa.invalidateSize()); return; }
    mapa = L.map('rm-mapa', { zoomControl: true, attributionControl: true, zoomSnap: 0.5 }).fitBounds(VISTA);
    const base = L.tileLayer(MAPA_BASE, { maxZoom: 19, attribution: 'Mapa &copy; Esri, HERE, Garmin, ' + OSM_ATRIB }).addTo(mapa);
    let fallas = 0, cargadas = 0;
    base.on('tileload', () => { cargadas++; });
    base.on('tileerror', () => {
      if (++fallas < 4 || cargadas > fallas || !mapa.hasLayer(base) || !navigator.onLine) return;
      mapa.removeLayer(base);
      L.tileLayer(MAPA_RESPALDO, { maxZoom: 19, attribution: OSM_ATRIB }).addTo(mapa);
    });
    capa = L.layerGroup().addTo(mapa);
    const leyenda = L.control({ position: 'bottomleft' });
    leyenda.onAdd = () => {
      const d = L.DomUtil.create('div', 'rm-leyenda');
      d.innerHTML = `<span><i class="rm-ley rm-ley-libre"></i>Fuera de reparto</span><span><i class="rm-ley rm-ley-pendiente"></i>En reparto</span>
        <span><i class="rm-ley rm-ley-entregado">✓</i>Despachado</span><span><i class="rm-ley rm-ley-orden">1</i>En la ruta</span><span><i class="rm-ley rm-ley-deposito">${icono('house')}</i>Depósito</span>`;
      L.DomEvent.disableClickPropagation(d);
      return d;
    };
    leyenda.addTo(mapa);
    L.marker([DEPOSITO.latitud, DEPOSITO.longitud], {
      icon: L.divIcon({ className: 'rm-pin-caja', html: `<span class="rm-pin rm-pin-deposito">${icono('house')}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
      title: DEPOSITO.nombre, keyboard: false, zIndexOffset: -1000
    }).bindTooltip(`<div class="rm-tip-cab"><b>${DEPOSITO.nombre}</b></div><div class="rm-tip-dir">${icono('map-pin')}<span>${DEPOSITO.direccion}</span></div><div class="rm-tip-accion">Salida y regreso de todas las rutas</div>`,
      { direction: 'top', offset: [0, -19], className: 'rm-tip', opacity: 1 }).addTo(mapa);
    mapa.on('click', e => { if (S.ubicando) ubicar(S.ubicando, e.latlng); });
    requestAnimationFrame(() => mapa.invalidateSize());
  }

  // ── Datos ───────────────────────────────────────────────────────────
  function pedidosConsulta(fecha){
    let q=sb.from('pedidos').select('id,cliente_id,cliente,estado,direccion_id,turno,fecha_entrega').is('eliminado_en',null).not('retiro','is',true);
    q=S.paraHoy||S.enReparto?q.eq('fecha_entrega',fecha).in('estado',['Pendiente','Despachado']):q.eq('estado','Pendiente');
    return q.range(0,4999);
  }
  async function cargar() {
    const gen = ++S.generacion, fecha = S.fecha, turno = S.turno;
    S.cargando = true; S.aviso = null; S.conflicto = false; pintarPanel();
    try {
      const [cli, ruta, ped, destinos, cola] = await Promise.all([
        !verTodos()?sb.rpc('marcial_mapa_cartera'):sb.from('clientes').select('id,nombre,direccion,latitud,longitud,ubicacion_pendiente').is('eliminado_en', null).order('nombre').range(0, 4999),
        armaRuta()?sb.from('rutas_turno').select('*').eq('fecha', fecha).eq('turno',turno).maybeSingle():Promise.resolve({data:null}),
        pedidosConsulta(fecha),
        sb.from('cliente_direcciones').select('id,cliente_id,alias,direccion,latitud,longitud').range(0,4999),
        sb.from('prep_cola').select('pedido_id,etapa').in('etapa',['por_preparar','preparando','listo']).range(0,4999)
      ]);
      const err = cli.error || ruta.error || ped.error || destinos.error || cola.error;
      if (err) throw err;
      if (gen !== S.generacion) return;
      S.clientes = new Map(cli.data.map(c => [c.id, { ...c, latitud: c.latitud == null ? null : Number(c.latitud), longitud: c.longitud == null ? null : Number(c.longitud) }]));
      const porNombre = new Map(cli.data.map(c => [normal(c.nombre), c.id]));
      const usados=new Set([...(ruta.data?.paradas||[]),...(leerBorrador(fecha)?.paradas||[]),...ped.data.map(p=>p.direccion_id)]);
      for(const d of destinos.data||[]){
        const c=S.clientes.get(d.cliente_id);if(!c||(!d.alias&&!usados.has(d.id)))continue;
        S.clientes.set(d.id,{...d,latitud:d.latitud==null?null:Number(d.latitud),longitud:d.longitud==null?null:Number(d.longitud),nombre:c.nombre+' · '+(d.alias||'Otra entrega'),destino:true});
      }
      S.pendientes = new Map(); S.entregados = new Map();S.pedidosMapa=new Map();
      const enReparto=new Set((cola.data||[]).map(x=>x.pedido_id));
      for (const p of ped.data) {
        if(!verTodos() && p.cliente_id && !S.clientes.has(p.cliente_id))continue;
        if(turno!=='todos'&&(p.turno||'')!==turno)continue;
        const id = p.direccion_id ? (S.clientes.has(p.direccion_id)?p.direccion_id:null) : p.cliente_id && S.clientes.has(p.cliente_id) ? p.cliente_id : porNombre.get(normal(p.cliente));
        if(!id)continue;
        S.pedidosMapa.set(id,(S.pedidosMapa.get(id)||0)+1);
        if(p.estado==='Pendiente'&&!enReparto.has(p.id))continue;
        const m = p.estado === 'Despachado' ? S.entregados : S.pendientes;m.set(id, (m.get(id) || 0) + 1);
      }
      S.anterior = null;
      S.meta = ruta.data || null;
      S.version = ruta.data?.version || 0;
      S.guardado = (ruta.data?.paradas || []).slice();
      const vigentes = S.guardado.filter(id => S.clientes.has(id)&&conPedido(id));
      S.paradas = vigentes.slice();
      const quitadas = S.guardado.length - vigentes.length;
      const borrador = armaRuta()?leerBorrador(fecha):null;
      if (borrador && borrador.base === S.version && !iguales(borrador.paradas, S.guardado)) {
        S.paradas = borrador.paradas.filter((id, i, a) => S.clientes.has(id) && a.indexOf(id) === i && (S.pendientes.has(id) || (S.guardado.includes(id)&&S.entregados.has(id))));
        S.aviso = { tipo: 'info', texto: 'Recuperamos cambios sin guardar de esta ruta.' };
      } else if (borrador) borrarBorrador(fecha);
      if (quitadas) S.aviso = { tipo: 'aviso', texto: `${quitadas === 1 ? 'Una parada se quitó' : quitadas + ' paradas se quitaron'} porque ya no tiene pedidos en reparto para este turno. Guardá para confirmar.` };
    } catch (e) {
      if (gen !== S.generacion) return;
      S.aviso = { tipo: 'error', texto: navigator.onLine ? 'No se pudo cargar la ruta. ' + mensaje(e) : 'Sin conexión: no se pudo cargar la ruta.', reintentar: true };
    } finally {
      if (gen === S.generacion) { S.cargando = false; refrescar(); }
    }
  }

  async function guardar() {
    if (!armaRuta() || !permisoMapa('guardar') || S.guardando || S.cargando) return;
    const fecha = S.fecha, turno=S.turno, gen=S.generacion, paradas = S.paradas.slice(), key = clave();
    const ruta = S.ruta.key === key && S.ruta.modo === 'calles' ? S.ruta : null;
    S.guardando = true; S.aviso = null; pintarAcciones(); pintarAviso();
    try {
      const { data, error } = await sb.rpc('ruta_turno_guardar', {
        p_fecha: fecha, p_turno: turno, p_paradas: paradas, p_version: S.version,
        p_distancia_m: ruta ? Math.round(ruta.dist) : null, p_duracion_s: ruta ? Math.round(ruta.dur) : null
      });
      if (error) throw error;
      if (fecha !== S.fecha || turno!==S.turno || gen!==S.generacion) return;
      S.meta = data; S.version = data.version; S.guardado = (data.paradas || []).slice();
      if (iguales(S.paradas, S.guardado)) borrarBorrador(fecha); else guardarBorrador();
      S.aviso = { tipo: 'info', texto: 'Ruta guardada. Mateo ya puede verla en este turno.' }; toast('Ruta guardada');cargarEntregas();
    } catch (e) {
      if (fecha !== S.fecha || turno!==S.turno || gen!==S.generacion) return;
      if (e?.code === '40001') { S.conflicto = true; S.aviso = { tipo: 'error', texto: mensaje(e) }; }
      else S.aviso = { tipo: 'error', texto: (navigator.onLine ? 'No se pudo guardar. ' + mensaje(e) : 'Sin conexión: la ruta no se guardó.') + ' Tus cambios quedan en este equipo.', guardar: true };
    } finally {
      S.guardando = false; pintarAcciones(); pintarAviso(); pintarResumen();
    }
  }

  async function elegirUbicacion(id) {
    const c=S.clientes.get(id);if(!puedePin(c))return;
    const nueva=await window.UbicacionCliente.elegir({nombre:c.nombre,direccion:c.direccion,...(ubicado(c)?{latitud:c.latitud,longitud:c.longitud}:{})});
    if(nueva)await ubicar(id,{lat:nueva.latitud,lng:nueva.longitud},nueva.direccion);
    if(S.abierto)$('rm-raiz')?.querySelector('.rm-buscar')?.focus({preventScroll:true});
  }
  async function ubicar(id, latlng, direccion) {
    const c = S.clientes.get(id); if (!c) return;
    if(!puedePin(c))return;
    if(!permisoMapa('cambiar_direccion'))direccion=c.direccion;
    const lat = Math.round(latlng.lat * 1e6) / 1e6, lng = Math.round(latlng.lng * 1e6) / 1e6;
    S.ubicando = null; pintarUbicando();
    const antes = { direccion:c.direccion, latitud: c.latitud, longitud: c.longitud, ubicacion_pendiente: c.ubicacion_pendiente };
    if(!c.destino)c.direccion = direccion ?? c.direccion;
    c.latitud = lat; c.longitud = lng; c.ubicacion_pendiente = false; refrescar();
    try {
      const { error } = await sb.rpc(c.destino?'cliente_destino_ubicar':'cliente_direccion_ubicar', { p_id: id, p_latitud: lat, p_longitud: lng, p_anterior: antes.direccion, ...(!c.destino?{p_direccion:c.direccion}:{}) });
      if (error) throw error;
    } catch (error) {
      Object.assign(c, antes); refrescar();
      toast(navigator.onLine ? 'No se pudo guardar la ubicación. ' + mensaje(error) : 'Sin conexión: la ubicación no se guardó.');
      return;
    }
    const local=!c.destino&&state.clientes?.find(x=>normal(x.n)===normal(c.nombre));if(local)local.d=c.direccion;
    toast(`Ubicación de ${c.nombre} guardada`);
  }

  function mensaje(e) {
    const m = String(e?.message || '');
    if (/fetch|network|Load failed/i.test(m)) return 'Revisá la conexión y reintentá.';
    return m || 'Reintentá en unos segundos.';
  }

  // ── Borrador local: si se corta la conexión, el orden no se pierde ──
  const claveBorrador = f => 'marcial.ruta.borrador.' + f + '.' + (S.turno||'sin-turno');
  function leerBorrador(f) { try { const b = JSON.parse(localStorage.getItem(claveBorrador(f))); return b && Array.isArray(b.paradas) ? b : null; } catch { return null; } }
  function borrarBorrador(f) { try { localStorage.removeItem(claveBorrador(f)); } catch {} }
  function guardarBorrador() {
    if(!armaRuta())return;
    try {
      if (iguales(S.paradas, S.guardado)) borrarBorrador(S.fecha);
      else localStorage.setItem(claveBorrador(S.fecha), JSON.stringify({ base: S.version, paradas: S.paradas }));
    } catch {}
  }

  // ── Cambios en el orden ─────────────────────────────────────────────
  function cambiarParadas(nuevas) {
    if (!armaRuta()||S.cargando) return;
    S.paradas = nuevas;
    if (S.aviso?.tipo !== 'error') S.aviso = null;
    guardarBorrador(); refrescar();
  }
  const agregar = id => { if (permisoMapa('agregar') && S.pendientes.has(id) && !S.paradas.includes(id)) cambiarParadas([...S.paradas, id]); };
  const quitar = id => permisoMapa('quitar') && cambiarParadas(S.paradas.filter(x => x !== id));
  function mover(desde, hasta) {
    if (!permisoMapa('orden') || hasta < 0 || hasta >= S.paradas.length || desde === hasta) return;
    const p = S.paradas.slice(); const [x] = p.splice(desde, 1); p.splice(hasta, 0, x); cambiarParadas(p);
  }

  function clic(e) {
    const b = e.target.closest('[data-rm]'); if (!b || b.disabled) return;
    const id = b.dataset.id, i = S.paradas.indexOf(id);
    switch (b.dataset.rm) {
      case 'cerrar': goTab(editor()?'reparto':'pedidos'); break;
      case 'entregas': if(armaRuta()&&permisoMapa('entregas'))window.RutaRepartidor?.abrir(S.fecha,S.turno); break;
      case 'subir': mover(i, i - 1); enfocar(id, 'subir'); break;
      case 'bajar': mover(i, i + 1); enfocar(id, 'bajar'); break;
      case 'quitar': quitar(id); break;
      case 'ubicar': if(puedePin(S.clientes.get(id)))elegirUbicacion(id); break;
      case 'cancelar-ubicar': S.ubicando = null; pintarUbicando(); break;
      case 'ver': verEnMapa(id); break;
      case 'guardar': guardar(); break;
      case 'optima': armarOptima(); break;
      case 'volver': if(permisoMapa('descartar'))volverAnterior(); break;
      case 'descartar': if(!permisoMapa('descartar'))return; borrarBorrador(S.fecha); S.paradas = S.guardado.filter(x => S.clientes.has(x)); S.aviso = null; refrescar(); break;
      case 'recargar': if(S.conflicto)borrarBorrador(S.fecha);else guardarBorrador(); cargar();cargarEntregas(); break;
    }
  }
  function cambio(e) {
    const t = e.target;
    if(t.dataset.rm==='en-reparto'){
      guardarBorrador();S.enReparto=t.checked;
      if(S.enReparto&&S.turno==='todos'){S.turno=horarioReparto().tarde?'tarde':'manana';$('rm-raiz').querySelector('[data-rm="turno"]').value=S.turno;}
      entregas=[];cargar();cargarEntregas();return;
    }
    if(t.dataset.rm==='hoy'){guardarBorrador();S.paraHoy=t.checked;if(t.checked){S.fecha=hoyArg();$('rm-raiz').querySelector('[data-rm="fecha"]').value=S.fecha;}cargar();cargarEntregas();return;}
    if(t.dataset.rm==='minutos'){S.minutosParada=Math.max(0,Math.min(60,Number(t.value)||0));pintarResumen();return;}
    if(t.dataset.rm==='turno'&&t.value!==S.turno){
      guardarBorrador();S.turno=t.value;S.ubicando=null;entregas=[];pintarUbicando();cargar();cargarEntregas();
    }
    if (t.dataset.rm === 'pendientes') { S.soloPendientes = t.checked; refrescar(); }
    if (t.dataset.rm === 'fecha' && t.value && t.value !== S.fecha) {
      if (S.paradas.length && !iguales(S.paradas, S.guardado)) toast('Los cambios sin guardar del otro día quedaron en este equipo.');
      guardarBorrador();
      S.fecha = t.value; S.ubicando = null; entregas=[];pintarUbicando(); cargar();cargarEntregas();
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
    const asa = e.target.closest('.rm-asa'); if (!armaRuta()||!permisoMapa('orden')||!asa || S.cargando) return;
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
  // Un pedido pendiente manda sobre uno ya despachado del mismo cliente.
  const estadoCliente = id => S.pendientes.has(id) ? 'pendiente' : S.entregados.has(id) ? 'entregado' : 'libre';
  const conPedido = id => S.pendientes.has(id) || S.entregados.has(id);
  function iconoMarcador(c) {
    const n = S.paradas.indexOf(c.id) + 1, est = estadoCliente(c.id);
    const cls = 'rm-pin rm-pin-' + est + (n ? ' rm-pin-orden' : '');
    const tam = n ? 34 : est === 'libre' ? 18 : 28;
    const txt = n || (est === 'entregado' ? '✓' : '');
    return { key: cls + n, tam, icon: L.divIcon({ className: 'rm-pin-caja', html: `<span class="${cls}">${txt}</span>`, iconSize: [tam, tam], iconAnchor: [tam / 2, tam / 2] }) };
  }
  function actualizarMarcadores() {
    if (!mapa) return;
    const visibles = new Set();
    for (const c of S.clientes.values()) {
      if (!ubicado(c)) continue;
      if(S.enReparto&&!S.pendientes.has(c.id)&&!S.paradas.includes(c.id))continue;
      if(!S.enReparto&&S.soloPendientes&&!S.pedidosMapa.has(c.id))continue;
      visibles.add(c.id);
      const { key, icon, tam } = iconoMarcador(c);
      let m = marcadores.get(c.id);
      if (!m) {
        m = L.marker([c.latitud, c.longitud], { icon, keyboard: true, title: c.nombre, riseOnHover: true });
        m._rmKey = key;
        m.bindTooltip(() => tooltip(c.id), { direction: 'top', offset: [0, -tam / 2 - 4], className: 'rm-tip', opacity: 1 });
        m.on('click', () => clicMarcador(c.id));
        m.on('keypress', ev => { if (ev.originalEvent.key === 'Enter') clicMarcador(c.id); });
        m.addTo(capa); marcadores.set(c.id, m);
      } else {
        const ll = m.getLatLng();
        if (ll.lat !== c.latitud || ll.lng !== c.longitud) m.setLatLng([c.latitud, c.longitud]);
        if (m._rmKey !== key) { m.setIcon(icon); m._rmKey = key; m.getTooltip().options.offset = [0, -tam / 2 - 4]; }
        if (m.isTooltipOpen()) m.getTooltip().update();
      }
      m.setZIndexOffset(S.paradas.includes(c.id) ? 1000 : S.pendientes.has(c.id) ? 600 : S.entregados.has(c.id) ? 400 : 0);
    }
    for (const [id, m] of marcadores) if (!visibles.has(id)) { capa.removeLayer(m); marcadores.delete(id); }
  }
  function tooltip(id) {
    const c = S.clientes.get(id); if (!c) return '';
    const n = S.paradas.indexOf(id) + 1, p = S.pendientes.get(id), d = S.entregados.get(id);
    const chips = [p ? `<span class="rm-chip rm-chip-pendiente">${p} pedido${p > 1 ? 's' : ''} en reparto</span>` : '',
      d ? `<span class="rm-chip rm-chip-entregado">✓ ${d} despachado${d > 1 ? 's' : ''}</span>` : ''].join('') || `<span class="rm-chip">${S.pedidosMapa.has(id)?'Pedido sin enviar a reparto':'Sin pedidos con estos filtros'}</span>`;
    return `<div class="rm-tip-cab">${n ? `<span class="rm-tip-n">${n}</span>` : ''}<b>${esc(c.nombre)}</b></div>
      <div class="rm-tip-dir">${icono('map-pin')}<span>${esc(c.direccion || 'Sin dirección cargada')}</span></div>
      <div class="rm-tip-chips">${chips}</div>
      <div class="rm-tip-accion">${!armaRuta()?'Activá En reparto para armar una ruta':n ? `Parada ${n} de ${S.paradas.length} · tocá para verla en la lista` : S.pendientes.has(id) ? `Tocá para sumarla como parada ${S.paradas.length + 1}` : 'Sin pedidos EN REPARTO de este turno · no se agrega'}</div>`;
  }
  function clicMarcador(id) {
    if (S.ubicando || S.cargando) return;
    if(!armaRuta()){marcadores.get(id)?.openTooltip();return;}
    if (!S.paradas.includes(id)) { agregar(id); return; }
    const li = $('rm-raiz')?.querySelector(`.rm-parada[data-id="${CSS.escape(id)}"]`);
    if (li) { li.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); li.classList.remove('rm-destello'); void li.offsetWidth; li.classList.add('rm-destello'); }
  }
  function encuadrar() {
    if (!mapa) return;
    const puntos = S.paradas.map(id => S.clientes.get(id)).filter(ubicado);
    if (!puntos.length) return;
    // Solo mueve el mapa si alguna parada (o el depósito) quedó fuera de la vista actual.
    const b = L.latLngBounds([DEPOSITO, ...puntos].map(c => [c.latitud, c.longitud]));
    if (!mapa.getBounds().pad(-0.05).contains(b)) mapa.fitBounds(b, { padding: [48, 48], maxZoom: 15 });
  }

  // ── Trazado: respeta el orden manual ────────────────────────────────
  const clave = () => S.paradas.filter(id => ubicado(S.clientes.get(id))).map(id => { const c = S.clientes.get(id); return `${id}@${c.latitud},${c.longitud}`; }).join('|');
  function trazar() {
    if (!mapa) return;
    const key = clave();
    if (key === S.ruta.key && S.ruta.modo !== null) return;
    clearTimeout(trazoTimer); trazoCtrl?.abort(); trazoCtrl = null;
    const paradas = S.paradas.map(id => S.clientes.get(id)).filter(ubicado);
    // El recorrido sale del depósito.
    const puntos = paradas.length ? [DEPOSITO, ...paradas, DEPOSITO] : [];
    if (puntos.length < 2) { quitarLinea(); S.ruta = { key, modo: null }; pintarResumen(); return; }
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
  // ── Ruta óptima: propone el orden más corto para los pedidos del día ──
  // Entran los clientes en reparto ubicados y las paradas que ya estaban en la ruta.
  function candidatosOptima() {
    const ids = [...new Set([...S.paradas, ...S.pendientes.keys()])];
    return { ubicados: ids.filter(id => ubicado(S.clientes.get(id))), sinUbic: S.paradas.filter(id => !ubicado(S.clientes.get(id))),
      pendSinUbic: [...S.pendientes.keys()].filter(id => S.clientes.has(id) && !ubicado(S.clientes.get(id))).length };
  }
  async function matrizViaje(puntos) {
    if (navigator.onLine && puntos.length <= 100) {
      const ctrl = new AbortController(), limite = setTimeout(() => ctrl.abort(), 15000);
      try {
        const coords = puntos.map(c => `${c.longitud.toFixed(6)},${c.latitud.toFixed(6)}`).join(';');
        const r = await fetch(`${OSRM_TABLA}${coords}?annotations=duration,distance`, { signal: ctrl.signal });
        if (!r.ok) throw new Error('OSRM ' + r.status);
        const j = await r.json();
        const ok = j.code === 'Ok' && j.durations?.length === puntos.length && j.durations.every(f => f.every(Number.isFinite));
        if (ok) return { costo: j.durations, calles: true };
      } catch (_) { /* sigue con distancias en línea recta */ } finally { clearTimeout(limite); }
    }
    return { costo: puntos.map(a => puntos.map(b => a === b ? 0 : distanciaRecta([a, b]))), calles: false };
  }
  // Circuito que sale del punto 0 (Distribuidora Marcial) y vuelve al depósito.
  // Exacto hasta 9 puntos; si no, vecino más cercano + 2-opt + or-opt.
  function ordenOptimo(m) {
    const n = m.length, costo = p => { let s = m[p.at(-1)][0]; for (let i = 1; i < p.length; i++) s += m[p[i - 1]][p[i]]; return s; };
    if (n <= 2) return [...Array(n).keys()];
    if (n <= 9) {
      let mejor = null, mejorC = Infinity;
      const permutar = (p, resto) => {
        if (!resto.length) { const c = costo(p); if (c < mejorC) { mejorC = c; mejor = p.slice(); } return; }
        for (let i = 0; i < resto.length; i++) { p.push(resto[i]); permutar(p, resto.filter((_, j) => j !== i)); p.pop(); }
      };
      permutar([0], [...Array(n).keys()].slice(1));
      return mejor;
    }
    let mejor = null, mejorC = Infinity;
    for (let s = 0; s < 1; s++) {
      const p = [s], libre = new Set([...Array(n).keys()].filter(x => x !== s));
      while (libre.size) { let b = -1; for (const x of libre) if (b < 0 || m[p.at(-1)][x] < m[p.at(-1)][b]) b = x; p.push(b); libre.delete(b); }
      const c = costo(p); if (c < mejorC) { mejorC = c; mejor = p; }
    }
    let p = mejor, c = mejorC, mejoro = true, vueltas = 0;
    while (mejoro && vueltas++ < 50) {
      mejoro = false;
      for (let i = 1; i < n - 1; i++) for (let k = i + 1; k < n; k++) {
        const q = [...p.slice(0, i), ...p.slice(i, k + 1).reverse(), ...p.slice(k + 1)], cq = costo(q);
        if (cq < c - 1e-6) { p = q; c = cq; mejoro = true; }
      }
      for (let len = 1; len <= 3; len++) for (let i = 1; i + len <= n; i++) {
        const tramo = p.slice(i, i + len), resto = [...p.slice(0, i), ...p.slice(i + len)];
        for (let j = 1; j <= resto.length; j++) {
          if (j === i) continue;
          const q = [...resto.slice(0, j), ...tramo, ...resto.slice(j)], cq = costo(q);
          if (cq < c - 1e-6) { p = q; c = cq; mejoro = true; break; }
        }
      }
    }
    return p;
  }
  async function armarOptima() {
    if (!armaRuta()||!permisoMapa('optimizar')||!permisoMapa('orden')||S.optimizando || S.cargando) return;
    const { ubicados, sinUbic } = candidatosOptima();
    if (!ubicados.length) return;
    const fecha = S.fecha, gen = S.generacion, antes = S.paradas.slice();
    S.optimizando = true; pintarSugerencia();
    try {
      const puntos = [DEPOSITO, ...ubicados.map(id => S.clientes.get(id))];
      const { costo, calles } = await matrizViaje(puntos);
      if (fecha !== S.fecha || gen !== S.generacion || !S.abierto) return;
      const orden = ordenOptimo(costo).slice(1).map(i => ubicados[i - 1]);
      cambiarParadas([...orden, ...sinUbic]);
      S.anterior = antes.length && !iguales(antes, S.paradas) ? antes : null;
      S.aviso = { tipo: 'info', texto: `Ruta óptima armada con ${orden.length} paradas${calles ? '' : ' (estimada en línea recta: no se pudo consultar el recorrido por calles)'}. Revisala y guardala si te sirve.`, volver: !!S.anterior };
      pintarAviso(); encuadrar();
    } finally { S.optimizando = false; pintarSugerencia(); }
  }
  function volverAnterior() {
    if (!S.anterior) return;
    const p = S.anterior.filter(id => S.clientes.has(id)); S.anterior = null; S.aviso = null; cambiarParadas(p);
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
  function refrescar() {
    if (!S.abierto) return;
    pintarPanel(); actualizarMarcadores(); trazar();
  }
  function pintarPanel() {
    const r=$('rm-raiz');if(!r)return;
    r.querySelector('.rm-fecha').hidden=!S.enReparto||S.paraHoy;
    r.querySelector('[data-rm="entregas"]').hidden=!armaRuta()||!permisoMapa('entregas');
    r.querySelector('[data-rm="turno"] option[value="todos"]').disabled=S.enReparto;
    pintarResumen(); pintarAviso(); pintarSugerencia(); pintarLista(); pintarAcciones(); pintarSin(); pintarUbicando();
  }
  const km = m => m >= 1000 ? (m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' m';
  const minutos = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  function pintarResumen() {
    const r = $('rm-raiz')?.querySelector('.rm-resumen'); if (!r) return;
    if(!armaRuta()){
      r.innerHTML=`<div class="rm-resumen-fila"><b class="rm-total">${S.pedidosMapa.size} destinos con pedido</b></div><p class="rm-nota">${S.paraHoy?'Para hoy':'Pedidos pendientes de todas las fechas'} · ${S.turno==='todos'?'Todos los turnos':S.turno==='manana'?'Turno mañana':S.turno==='tarde'?'Turno tarde':'Sin turno'}</p><div class="rm-ayuda">${icono('truck')}${planifica()?'Activá <b>En reparto</b> para armar y guardar la ruta.':verTodos()?'Toda la cartera':'Clientes de tu cartera'}</div>`;
      return;
    }
    const n = S.paradas.length, sinUbic = S.paradas.filter(id => !ubicado(S.clientes.get(id))).length;
    const pend = S.pendientes.size, enRuta = S.paradas.filter(id => S.pendientes.has(id)).length;
    let trazo = '';
    if (S.ruta.modo === 'cargando') trazo = '<span class="rm-dato rm-suave">Calculando recorrido…</span>';
    else if (S.ruta.modo === 'calles') trazo = `<div class="rm-estimado"><span>Tiempo estimado total${sinUbic?' · parcial':''}</span><strong>≈ ${minutos(S.ruta.dur+(n-sinUbic)*S.minutosParada*60)}</strong><small>${km(S.ruta.dist)} · ${minutos(S.ruta.dur)} de manejo + entregas${sinUbic?' ubicadas':''}. Incluye regreso.</small><label><input type="number" inputmode="numeric" min="0" max="60" step="1" data-rm="minutos" aria-label="Minutos por entrega" value="${S.minutosParada}"> min por entrega</label></div>`;
    else if (S.ruta.modo === 'recta') trazo = `<span class="rm-dato"><b>${km(S.ruta.dist)}</b> en línea recta</span><span class="rm-dato rm-suave">Sin recorrido por calles</span>`;
    const estado = S.cargando ? 'Cargando…' : S.guardando ? 'Guardando…' : !iguales(S.paradas, S.guardado) ? 'Sin guardar' : S.meta ? `Guardada${S.meta.actualizado_por ? ' por ' + esc(S.meta.actualizado_por) : ''}` : 'Sin ruta guardada';
    r.innerHTML = `<div class="rm-resumen-fila"><b class="rm-total">${n} parada${n === 1 ? '' : 's'}</b><span class="rm-estado ${!iguales(S.paradas, S.guardado) ? 'rm-sucio' : ''}">${estado}</span></div>
      <div class="rm-resumen-fila">${trazo}</div>
      ${S.meta && iguales(S.paradas, S.guardado) ? `<p class="rm-nota">Ruta del ${esc(S.fecha.split('-').reverse().join('/'))} · ${S.turno==='manana'?'TURNO MAÑANA':S.turno==='tarde'?'TURNO TARDE':'SIN TURNO'} · visible para Mateo.</p>` : ''}
      ${pend ? `<p class="rm-nota"><span class="rm-punto rm-punto-pendiente"></span>${enRuta} de ${pend} cliente${pend === 1 ? '' : 's'} en reparto en la ruta</p>` : ''}
      ${S.entregados.size ? `<p class="rm-nota"><span class="rm-punto rm-punto-entregado"></span>${S.entregados.size} cliente${S.entregados.size === 1 ? '' : 's'} con pedidos ya despachados</p>` : ''}
      ${sinUbic ? `<p class="rm-nota rm-nota-aviso">${sinUbic} parada${sinUbic === 1 ? '' : 's'} sin ubicación: no entra${sinUbic === 1 ? '' : 'n'} en el recorrido.</p>` : ''}`;
  }
  function pintarAviso() {
    const r = $('rm-raiz')?.querySelector('.rm-aviso'); if (!r) return;
    const a = S.aviso;
    r.innerHTML = !a ? '' : `<div class="rm-msg rm-msg-${a.tipo}" role="${a.tipo === 'error' ? 'alert' : 'status'}">${esc(a.texto)}
      ${S.conflicto ? '<button type="button" data-rm="recargar">Recargar ruta</button>' : a.reintentar ? '<button type="button" data-rm="recargar">Reintentar</button>' : a.guardar ? '<button type="button" data-rm="guardar">Reintentar</button>' : a.volver && S.anterior ? '<button type="button" data-rm="volver">Volver al orden anterior</button>' : ''}</div>`;
  }
  function pintarSugerencia() {
    const r = $('rm-raiz')?.querySelector('.rm-sugerencia'); if (!r) return;
    const { ubicados, pendSinUbic } = candidatosOptima(), pend = S.pendientes.size;
    if (!armaRuta() || S.cargando || !pend || !ubicados.length) { r.innerHTML = ''; return; }
    const extra = S.paradas.filter(id => !S.pendientes.has(id) && ubicado(S.clientes.get(id))).length;
    r.innerHTML = `<div class="rm-sug">
      <div class="rm-sug-txt"><b>${S.optimizando ? 'Calculando el mejor orden…' : 'Ruta óptima'}</b>
        <span>Ordena los ${pend} cliente${pend === 1 ? '' : 's'} en reparto${extra ? ` y ${extra} paradas guardadas` : ''}, saliendo y volviendo al depósito.${pendSinUbic ? ` ${pendSinUbic} sin ubicación queda${pendSinUbic === 1 ? '' : 'n'} afuera.` : ''}</span></div>
      <button type="button" class="rm-sug-btn" data-rm="optima" ${S.optimizando || S.guardando ? 'disabled' : ''}>${icono('truck')}${S.optimizando ? 'Calculando…' : 'Armar ruta óptima'}</button></div>`;
  }
  function pintarLista() {
    const r = $('rm-raiz')?.querySelector('.rm-lista'); if (!r) return;
    if(!armaRuta()){
      r.innerHTML=S.cargando?'':`<li class="rm-vacia">${icono('map-pin')}<b>Explorá los clientes en el mapa</b><span>Pasá por un pin para ver su dirección y sus pedidos.</span></li>`;
      return;
    }
    if (!S.paradas.length) {
      r.innerHTML = S.cargando ? '' : `<li class="rm-vacia">${icono('map-pin')}<b>La ruta está vacía</b><span>Tocá los clientes en el mapa en el orden en que los vas a visitar.</span></li>`;
      return;
    }
    const total = S.paradas.length;
    r.innerHTML = S.paradas.map((id, i) => {
      const c = S.clientes.get(id) || { nombre: 'Cliente', direccion: '' }, p = S.pendientes.get(id), sin = !ubicado(c);
      const parada=entregas.find(x=>x.id===id),registrados=parada?.pedidos.filter(x=>x.entrega?.entregado)||[];
      const cobros=[...new Set(registrados.map(x=>({efectivo:'Efectivo',transferencia:'Transferencia',no_cobrado:'No cobrado',registrado:'Pago registrado'}[x.entrega.cobro])))].join(' · ');
      return `<li class="rm-parada${sin ? ' rm-sin-ubic' : ''}" data-id="${esc(id)}">
        <button type="button" class="rm-asa" data-id="${esc(id)}" aria-label="Arrastrar ${esc(c.nombre)}" title="Arrastrar para reordenar" tabindex="-1">${icono('grip-vertical')}</button>
        <span class="rm-num" aria-hidden="true">${i + 1}</span>
        <button type="button" class="rm-cliente" data-rm="ver" data-id="${esc(id)}" ${sin ? 'disabled' : ''}>
          <b>${esc(c.nombre)}</b><small>${sin ? 'Sin ubicación' : esc(c.direccion || 'Sin dirección')}${p ? ` · <span class="rm-ped">${p} pedido${p > 1 ? 's' : ''}</span>` : ''}</small>${parada?.llegada_en&&registrados.length<parada.pedidos.length?'<small class="rm-llegada">● En el cliente</small>':''}${registrados.length?`<small class="rm-entrega-ok">✓ ${registrados.length} entregado${registrados.length===1?'':'s'} · ${esc(cobros)}</small>`:''}</button>
        <span class="rm-ops">
          ${sin && puedePin(c) ? `<button type="button" data-rm="ubicar" data-id="${esc(id)}" aria-label="Ubicar ${esc(c.nombre)} en el mapa" title="Ubicar en el mapa">${icono('map-pin')}</button>` : ''}
          <button type="button" data-rm="subir" data-id="${esc(id)}" aria-label="Subir ${esc(c.nombre)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${icono('chevron-up')}</button>
          <button type="button" data-rm="bajar" data-id="${esc(id)}" aria-label="Bajar ${esc(c.nombre)}" title="Bajar" ${i === total - 1 ? 'disabled' : ''}>${icono('chevron-down')}</button>
          <button type="button" class="rm-quitar" data-rm="quitar" data-id="${esc(id)}" aria-label="Quitar ${esc(c.nombre)} de la ruta" title="Quitar">${icono('x')}</button>
        </span></li>`;
    }).join('')+`<li class="rm-regreso">${icono('house')}<span><b>Regreso a Distribuidora Marcial</b><small>${DEPOSITO.direccion}</small></span></li>`;
  }
  function pintarAcciones() {
    const r = $('rm-raiz')?.querySelector('.rm-acciones'); if (!r) return;
    if(!armaRuta()){r.innerHTML='';return;}
    const sucio = !iguales(S.paradas, S.guardado), ocupado = S.cargando || S.guardando;
    r.innerHTML = `<button type="button" class="rm-principal" data-rm="guardar" ${!sucio || ocupado || S.conflicto ? 'disabled' : ''}>${icono('save')}${S.guardando ? 'Guardando…' : 'Guardar ruta'}</button>
      ${sucio && !ocupado ? `<button type="button" data-rm="descartar">${icono('rotate-ccw')}Deshacer cambios</button>` : ''}`;
  }
  function pintarSin() {
    const r = $('rm-raiz')?.querySelector('.rm-sin'); if (!r) return;
    const todos = [...S.clientes.values()].filter(c => !ubicado(c));
    r.querySelector('summary').innerHTML = `${icono('map-pin')} Ubicaciones de clientes ${todos.length ? `<b>${todos.length} por ubicar</b>` : ''}`;
    const q = normal(S.buscar);
    const lista = (q ? [...S.clientes.values()] : todos).filter(c => !q || normal(c.nombre + ' ' + (c.direccion || '')).includes(q))
      .sort((a, b) => (S.pendientes.has(b.id) - S.pendientes.has(a.id)) || a.nombre.localeCompare(b.nombre, 'es'));
    const ul = r.querySelector('.rm-sin-lista');
    ul.innerHTML = !q && !todos.length ? '<li class="rm-suave">Buscá un cliente para corregir su pin.</li>'
      : (lista.slice(0, 40).map(c => `<li><span><b>${esc(c.nombre)}</b><small>${esc(c.direccion || 'Sin dirección')}${S.pendientes.has(c.id) ? ' · <span class="rm-ped">en reparto</span>' : ''}</small></span>
          <button type="button" data-rm="ubicar" ${puedePin(c)?'':'hidden'} data-id="${esc(c.id)}"  ${S.ubicando === c.id ? 'aria-pressed="true"' : ''}>${icono('map-pin')}${ubicado(c) ? 'Corregir pin' : 'Ubicar'}</button></li>`).join('')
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

  window.RepartoMapa = Object.freeze({ abrir, cerrar, puede, acceso, cargarLeaflet, abierto: () => S.abierto });
})();
