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
  const S = { abierto: false, fecha: '', turno: 'todos', enReparto:false, paraHoy:true, minutosParada:5, pedidosMapa:new Map(), clientes: new Map(), candidatos:new Set(), pendientes: new Map(), entregados: new Map(), optimizando: false, anterior: null, paradas: [], guardado: [], version: 0,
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
  const verEntregas=()=>puede()&&permisoMapa('entregas')&&(window.PuestosMarcial?.valor('_permisos_v4')||armaRuta());
  function actualizarDatos(){
    if(S.abierto&&!S.cargando&&!S.guardando&&!S.drag&&!S.optimizando&&!S.aviso?.volver&&iguales(S.paradas,S.guardado))cargar();
  }

  // state, sb, hoyArg y toast son globales del script principal de index.html.
  const editor=()=>EDITORES.includes(state.who);
  const puede = () => typeof state !== 'undefined' && (window.PuestosMarcial?.habilitado('mapa',editor()) ?? editor());
  const permisoMapa=(k,base=editor())=>window.PuestosMarcial?.valor('mapa.'+k)??base;
  const verTodos=()=>permisoMapa('ver_todos'), planifica=()=>verTodos()&&permisoMapa('ruta');
  const permiteExtra=()=>armaRuta()&&permisoMapa('agregar')&&permisoMapa('guardar')&&permisoMapa('extra',true);
  const permiteLimpiar=()=>armaRuta()&&permisoMapa('quitar')&&permisoMapa('guardar')&&permisoMapa('limpiar',true);
  const puedePin=c=>c&&!c.extra&&permisoMapa('ubicaciones')&&permisoMapa(c.destino?'destinos':ubicado(c)?'corregir':'ubicar');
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
          <div class="rm-herramientas" hidden></div><div class="rm-sugerencia"></div>
          <div class="rm-pendientes-pin" hidden></div>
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
      S.candidatos.clear();S.clientes.clear();S.pedidosMapa.clear();S.pendientes.clear();S.entregados.clear();
      S.paradas=[];S.guardado=[];S.ubicando=null;S.aviso=null;
      actualizarMarcadores();trazar();
    }
    S.opener = opener || null; S.abierto = true; S.fecha = S.paraHoy?hoyArg():(S.fecha || hoyArg());
    r.hidden = false;
    r.querySelector('[data-rm="en-reparto"]').checked=S.enReparto;
    r.querySelector('[data-rm="hoy"]').checked=S.paraHoy;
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
  // La misma cartografía y la misma política de respaldo en Mapa y Reparto.
  function mapaBase(contenedor) {
    const mapa = L.map(contenedor, { zoomControl:true, attributionControl:true, zoomSnap:0.5 });
    const base = L.tileLayer(MAPA_BASE, { maxZoom: 19, attribution: 'Mapa &copy; Esri, HERE, Garmin, ' + OSM_ATRIB }).addTo(mapa);
    let fallas = 0, cargadas = 0;
    base.on('tileload', () => { cargadas++; });
    base.on('tileerror', () => {
      if (++fallas < 4 || cargadas > fallas || !mapa.hasLayer(base) || !navigator.onLine) return;
      mapa.removeLayer(base);
      L.tileLayer(MAPA_RESPALDO, { maxZoom: 19, attribution: OSM_ATRIB }).addTo(mapa);
    });
    return mapa;
  }
  function marcarDeposito(mapa) {
    L.marker([DEPOSITO.latitud, DEPOSITO.longitud], {
      icon: L.divIcon({ className: 'rm-pin-caja', html: `<span class="rm-pin rm-pin-deposito">${icono('house')}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }),
      title: DEPOSITO.nombre, keyboard: false, zIndexOffset: -1000
    }).bindTooltip(`<div class="rm-tip-cab"><b>${DEPOSITO.nombre}</b></div><div class="rm-tip-dir">${icono('map-pin')}<span>${DEPOSITO.direccion}</span></div><div class="rm-tip-accion">Salida y regreso de todas las rutas</div>`,
      { direction: 'top', offset: [0, -19], className: 'rm-tip', opacity: 1 }).addTo(mapa);
  }
  function iniciarMapa() {
    if (mapa) { requestAnimationFrame(() => mapa.invalidateSize()); return; }
    mapa = mapaBase('rm-mapa').fitBounds(VISTA);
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
    marcarDeposito(mapa);
    mapa.on('click', e => { if (S.ubicando) ubicar(S.ubicando, e.latlng); });
    requestAnimationFrame(() => mapa.invalidateSize());
  }

  // ── Datos ───────────────────────────────────────────────────────────
  async function pedidosConsulta(fecha){
    let q=sb.from('pedidos').select('id,cliente_id,cliente,estado,direccion_id,turno,fecha_entrega').is('eliminado_en',null).not('retiro','is',true);
    if(!S.paraHoy&&!S.enReparto)return q.eq('estado','Pendiente').range(0,4999);
    const [conFecha,sinFecha]=await Promise.all([
      q.eq('fecha_entrega',fecha).in('estado',['Pendiente','Despachado']).range(0,4999),
      sb.from('pedidos').select('id,cliente_id,cliente,estado,direccion_id,turno,fecha_entrega,fecha_despacho').is('eliminado_en',null).not('retiro','is',true).is('fecha_entrega',null).eq('estado','Despachado').eq('fecha_despacho',fecha).range(0,4999)
    ]);
    return {error:conFecha.error||sinFecha.error,data:[...(conFecha.data||[]),...(sinFecha.data||[]).filter(p=>!p.fecha_entrega&&p.fecha_despacho===fecha)]};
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
      S.candidatos=new Set();S.pendientes = new Map(); S.entregados = new Map();S.pedidosMapa=new Map();
      const enReparto=new Set((cola.data||[]).map(x=>x.pedido_id));
      for (const p of ped.data) {
        if(!verTodos() && p.cliente_id && !S.clientes.has(p.cliente_id))continue;
        if(turno!=='todos'&&(p.turno||'')!==turno)continue;
        const id = p.direccion_id ? (S.clientes.has(p.direccion_id)?p.direccion_id:null) : p.cliente_id && S.clientes.has(p.cliente_id) ? p.cliente_id : porNombre.get(normal(p.cliente));
        if(!id)continue;
        S.pedidosMapa.set(id,(S.pedidosMapa.get(id)||0)+1);
        if(S.enReparto&&p.estado==='Pendiente'&&!enReparto.has(p.id))continue;
        if(enReparto.has(p.id))S.candidatos.add(id);
        const m = p.estado === 'Despachado' ? S.entregados : S.pendientes;m.set(id, (m.get(id) || 0) + 1);
      }
      S.anterior = null;
      S.meta = ruta.data?.version ? ruta.data : null;
      S.version = ruta.data?.version || 0;
      S.guardado = (ruta.data?.paradas || []).slice();
      for(const [id,x] of Object.entries(S.meta?.extras||{}))if(S.guardado.includes(id))S.clientes.set(id,{...x,id,extra:true});
      const vigentes = S.guardado.filter(id => S.clientes.has(id)&&(conPedido(id)||S.clientes.get(id).extra));
      S.paradas = vigentes.slice();
      const quitadas = S.guardado.length - vigentes.length;
      const borrador = armaRuta()?leerBorrador(fecha):null;
      if (borrador && borrador.base === S.version && !iguales(borrador.paradas, S.guardado)) {
        if(permiteExtra())for(const x of borrador.extras||[]){
          if(!S.clientes.has(x.id)&&borrador.paradas.includes(x.id))S.clientes.set(x.id,{...x,extra:true});
        }
        S.paradas = borrador.paradas.filter((id, i, a) => S.clientes.has(id) && a.indexOf(id) === i && (S.clientes.get(id).extra || S.candidatos.has(id) || (S.guardado.includes(id)&&S.entregados.has(id))));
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
    if (!armaRuta() || !permisoMapa('guardar') || S.guardando || S.cargando || S.optimizando) return;
    const fecha = S.fecha, turno=S.turno, gen=S.generacion, paradas = S.paradas.slice(), key = clave();
    const ruta = S.ruta.key === key && S.ruta.modo === 'calles' ? S.ruta : null;
    S.guardando = true; S.aviso = null; pintarAcciones(); pintarAviso();
    try {
      const extras=extrasNuevas();
      const { data, error } = await sb.rpc(extras.length?'ruta_guardar_con_extras':'ruta_turno_guardar', {
        ...(extras.length?{p_extras:extras}:{}),
        p_fecha: fecha, p_turno: turno, p_paradas: paradas, p_version: S.version,
        p_distancia_m: ruta ? Math.round(ruta.dist) : null, p_duracion_s: ruta ? Math.round(ruta.dur) : null
      });
      if (error) throw error;
      if (fecha !== S.fecha || turno!==S.turno || gen!==S.generacion) return;
      S.anterior=null;
      S.meta = data; S.version = data.version; S.guardado = (data.paradas || []).slice();
      if (iguales(S.paradas, S.guardado)) borrarBorrador(fecha); else guardarBorrador();
      const fuera=[...S.candidatos].filter(id=>!S.guardado.includes(id)).length;
      S.aviso = { tipo: 'info', texto: !paradas.length?'Ruta vacía guardada. Los pedidos siguen en Reparto.':fuera?'Ruta guardada. Quedaron '+fuera+' destinos fuera del recorrido.':'Ruta guardada. Mateo ya puede verla en este turno.' }; toast('Ruta guardada');cargarEntregas();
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
  function extrasNuevas(){
    return S.paradas.filter(id=>S.clientes.get(id)?.extra&&!S.guardado.includes(id))
      .map(id=>{const {nombre,direccion,latitud,longitud}=S.clientes.get(id);return {id,nombre,direccion,latitud,longitud}});
  }
  function guardarBorrador() {
    if(!armaRuta())return;
    try {
      if (iguales(S.paradas, S.guardado)) borrarBorrador(S.fecha);
      else localStorage.setItem(claveBorrador(S.fecha), JSON.stringify({ base: S.version, paradas: S.paradas, extras:extrasNuevas() }));
    } catch {}
  }

  // ── Cambios en el orden ─────────────────────────────────────────────
  function cambiarParadas(nuevas) {
    if (!armaRuta()||S.cargando) return;
    S.paradas = nuevas;
    if (S.aviso?.tipo !== 'error') S.aviso = null;
    guardarBorrador(); refrescar();
  }
  const agregar = id => { if (permisoMapa('agregar') && S.candidatos.has(id) && !S.paradas.includes(id)) cambiarParadas([...S.paradas, id]); };
  async function paradaExtra(id){
    if(!permiteExtra()||S.guardando||S.cargando||S.optimizando)return;
    const anterior=id?S.clientes.get(id):null,fecha=S.fecha,turno=S.turno,version=S.version;
    if(id&&(!anterior?.extra||anterior.hecha||!permisoMapa('quitar')))return;
    const x=await window.UbicacionCliente.elegir({nombre:id?'Editar parada extra':'Nueva parada extra',extra:true,
      tarea:anterior?.nombre,direccion:anterior?.direccion,latitud:anterior?.latitud,longitud:anterior?.longitud});
    if(!x||!S.abierto||!permiteExtra())return;
    if(fecha!==S.fecha||turno!==S.turno||version!==S.version||S.cargando||id&&!S.paradas.includes(id)){
      toast('La ruta cambió. Volvé a agregar la parada.');return;
    }
    const key=crypto.randomUUID();
    S.clientes.set(key,{...x,id:key,extra:true});
    cambiarParadas(id?S.paradas.map(k=>k===id?key:k):[...S.paradas,key]);
    $('rm-raiz').querySelector('.rm-parada[data-id="'+key+'"]')?.scrollIntoView({block:'nearest'});
  }
  function limpiar(){
    if(!permiteLimpiar()||!S.paradas.length||S.guardando||S.cargando||S.optimizando)return;
    const franja=S.turno==='manana'?'turno mañana':S.turno==='tarde'?'turno tarde':'sin turno';
    if(!confirm('¿Quitar todas las paradas del '+S.fecha.split('-').reverse().join('/')+' · '+franja+'? Los pedidos y cobros se conservan. Mateo verá el cambio cuando guardes.'))return;
    S.anterior=S.paradas.slice();cambiarParadas([]);
    S.aviso={tipo:'info',texto:'Ruta limpia en este equipo. Guardá para actualizar Mi ruta.',volver:true};
    pintarAviso();
  }
  function quitar(id){
    if(!permisoMapa('quitar')||S.cargando||S.guardando||S.optimizando)return;
    if(S.paradas.length===1&&S.guardado.length&&!permiteLimpiar()){toast('Tu puesto no permite vaciar la ruta.');return}
    const panel=$('rm-raiz').querySelector('.rm-panel'),i=S.paradas.indexOf(id);
    const antes=panel.querySelectorAll('.rm-quitar')[i];if(!antes)return;
    const y=antes.getBoundingClientRect().top;
    cambiarParadas(S.paradas.filter(x=>x!==id));
    const siguiente=panel.querySelectorAll('.rm-quitar')[i];
    if(siguiente)panel.scrollTop+=siguiente.getBoundingClientRect().top-y;
  }
  function mover(desde, hasta) {
    if (!permisoMapa('orden') || hasta < 0 || hasta >= S.paradas.length || desde === hasta) return;
    const p = S.paradas.slice(); const [x] = p.splice(desde, 1); p.splice(hasta, 0, x); cambiarParadas(p);
  }

  function clic(e) {
    const b = e.target.closest('[data-rm]'); if (!b || b.disabled) return;
    const id = b.dataset.id, i = S.paradas.indexOf(id);
    switch (b.dataset.rm) {
      case 'cerrar': goTab(editor()?'reparto':'pedidos'); break;
      case 'entregas': if(verEntregas())window.RutaRepartidor?.abrir(S.fecha,S.turno); break;
      case 'subir': mover(i, i - 1); enfocar(id, 'subir'); break;
      case 'bajar': mover(i, i + 1); enfocar(id, 'bajar'); break;
      case 'agregar': agregar(id); break;
      case 'extra': paradaExtra(id);break;
      case 'limpiar': limpiar();break;
      case 'quitar': quitar(id); break;
      case 'ubicar': if(puedePin(S.clientes.get(id)))elegirUbicacion(id); break;
      case 'cancelar-ubicar': S.ubicando = null; pintarUbicando(); break;
      case 'ver': verEnMapa(id); break;
      case 'guardar': guardar(); break;
      case 'optima': armarOptima(); break;
      case 'recalcular': if(armaRuta()&&permisoMapa('optimizar')&&!S.optimizando&&!S.cargando&&!S.guardando)trazar(true);break;
      case 'volver': if(permisoMapa('descartar'))volverAnterior(); break;
      case 'descartar': if(!permisoMapa('descartar'))return; S.anterior=null; borrarBorrador(S.fecha); S.paradas = S.guardado.filter(x => S.clientes.has(x)); S.aviso = null; refrescar(); break;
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
    return pinEstado(estadoCliente(c.id),S.paradas.indexOf(c.id)+1);
  }
  function pinEstado(est,n) {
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
      if(S.enReparto&&!S.candidatos.has(c.id)&&!S.paradas.includes(c.id))continue;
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
    const chips = c.extra?'<span class="rm-chip">Parada extra</span>':[p ? `<span class="rm-chip rm-chip-pendiente">${p} pedido${p > 1 ? 's' : ''} en reparto</span>` : '',
      d ? `<span class="rm-chip rm-chip-entregado">✓ ${d} despachado${d > 1 ? 's' : ''}</span>` : ''].join('') || `<span class="rm-chip">${S.pedidosMapa.has(id)?'Pedido sin enviar a reparto':'Sin pedidos con estos filtros'}</span>`;
    return `<div class="rm-tip-cab">${n ? `<span class="rm-tip-n">${n}</span>` : ''}<b>${esc(c.nombre)}</b></div>
      <div class="rm-tip-dir">${icono('map-pin')}<span>${esc(c.direccion || 'Sin dirección cargada')}</span></div>
      <div class="rm-tip-chips">${chips}</div>
      <div class="rm-tip-accion">${!armaRuta()?'Activá En reparto para armar una ruta':n ? `Parada ${n} de ${S.paradas.length} · tocá para verla en la lista` : S.candidatos.has(id) ? `Tocá para sumarla como parada ${S.paradas.length + 1}` : 'Sin pedidos EN REPARTO de este turno · no se agrega'}</div>`;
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
  // Solo se consulta al pedirlo. Nunca en cada actualización de la base.
  async function transito(tipo,puntos){
    if(!sb.functions?.invoke||!navigator.onLine||puntos.length>50)return null;
    const pares=puntos.map(p=>[+Number(p.latitud).toFixed(6),+Number(p.longitud).toFixed(6)]);
    const ctrl=new AbortController(),limite=setTimeout(()=>ctrl.abort(),11000);
    try{
      const {data:t,error}=await Promise.race([
        sb.functions.invoke('transito-marcial',{body:{tipo,puntos:pares},signal:ctrl.signal}),
        new Promise(resolve=>ctrl.signal.addEventListener('abort',()=>resolve({error:true}),{once:true}))
      ]);
      if(error||!Number.isFinite(t?.hora))return null;
      const valido=v=>Number.isFinite(v)&&v>=0;
      if(tipo==='matriz')return t.tiempos?.length===pares.length&&t.tiempos.every(f=>f.length===pares.length&&f.every(valido))?t:null;
      return valido(t.dur)&&valido(t.dist)&&t.linea?.length>1&&t.linea.every(p=>p.length===2&&p.every(Number.isFinite))?t:null;
    }catch{return null}finally{clearTimeout(limite)}
  }
  const horaTransito=ms=>new Date(ms).toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Argentina/Buenos_Aires'});
  function trazar(enVivo=false) {
    if (!mapa) return;
    const key = clave();
    if (!enVivo && key === S.ruta.key && S.ruta.modo !== null) return;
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
      if(enVivo&&S.fecha===hoyArg()){
        const t=await transito('ruta',puntos);
        if(trazoCtrl!==ctrl||clave()!==key||ctrl.signal.aborted)return;
        if(t){
          dibujar(t.linea,false);
          S.ruta={key,modo:'calles',dist:t.dist,dur:t.dur,hora:t.hora};
          pintarResumen();return;
        }
      }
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
    const ids = [...new Set([...S.paradas, ...(permisoMapa('agregar')?S.candidatos:[])])];
    return { ubicados: ids.filter(id => ubicado(S.clientes.get(id))), sinUbic: ids.filter(id => !ubicado(S.clientes.get(id))),
      pendSinUbic: [...S.candidatos].filter(id => S.clientes.has(id) && !ubicado(S.clientes.get(id))).length };
  }
  async function matrizViaje(puntos) {
    if (navigator.onLine && puntos.length <= 100) {
      const ctrl = new AbortController(), limite = setTimeout(() => ctrl.abort(), 15000);
      try {
        const coords = puntos.map(c => `${c.longitud.toFixed(6)},${c.latitud.toFixed(6)}`).join(';');
        const r = await fetch(`${OSRM_TABLA}${coords}?annotations=duration,distance`, { signal: ctrl.signal });
        if (!r.ok) throw new Error('OSRM ' + r.status);
        const j = await r.json();
        const ok = j.code === 'Ok' && j.durations?.length === puntos.length && j.durations.every(f => Array.isArray(f)&&f.length===puntos.length&&f.every(v=>Number.isFinite(v)&&v>=0));
        if (ok) return { costo: j.durations, calles: true };
      } catch (_) { /* sigue con distancias en línea recta */ } finally { clearTimeout(limite); }
    }
    return { costo: puntos.map(a => puntos.map(b => a === b ? 0 : distanciaRecta([a, b]))), calles: false };
  }
  // Circuito que sale del punto 0 (Distribuidora Marcial) y vuelve al depósito.
  // Held-Karp conserva el costo por subconjunto y última parada. Los sentidos de calle importan.
  function ordenOptimo(m){
    const n=m.length, k=n-1;
    if(k<2)return Array.from({length:n},(_,i)=>i);
    if(k<=15){
      const fin=(1<<k)-1, costos=new Float64Array((fin+1)*k).fill(Infinity);
      const previo=new Int8Array(costos.length).fill(-1);
      for(let j=0;j<k;j++)costos[(1<<j)*k+j]=m[0][j+1];
      for(let mask=1;mask<=fin;mask++){
        for(let j=0;j<k;j++){
          if(!(mask&(1<<j)))continue;
          const resto=mask^(1<<j),pos=mask*k+j;
          for(let i=0;i<k;i++){
            if(!(resto&(1<<i)))continue;
            const valor=costos[resto*k+i]+m[i+1][j+1];
            if(valor<costos[pos]){costos[pos]=valor;previo[pos]=i}
          }
        }
      }
      let ultimo=0;
      for(let j=1;j<k;j++)if(costos[fin*k+j]+m[j+1][0]<costos[fin*k+ultimo]+m[ultimo+1][0])ultimo=j;
      const camino=[];
      for(let mask=fin;mask;){
        camino.push(ultimo+1);
        const anterior=previo[mask*k+ultimo];mask^=1<<ultimo;ultimo=anterior;
      }
      return [0,...camino.reverse()];
    }
    // Comparar el orden actual y varios comienzos. Mejorar por reinserción y reversión dirigidas.
    const costo=p=>p.reduce((v,x,i)=>v+m[x][p[(i+1)%n]],0);
    const plazo=performance.now()+210;
    let mejor=Array.from({length:n},(_,i)=>i),precio=costo(mejor);
    const inicios=mejor.slice(1).sort((a,b)=>m[0][a]-m[0][b]);
    for(const inicio of inicios.slice(0,12)){
      const p=[0,inicio],libres=new Set(inicios);libres.delete(inicio);
      while(libres.size){
        let sig;
        for(const x of libres)if(sig===undefined||m[p.at(-1)][x]<m[p.at(-1)][sig])sig=x;
        p.push(sig);libres.delete(sig);
      }
      let c=costo(p);
      if(c<precio){mejor=p.slice();precio=c}
      for(let vuelta=0;vuelta<30&&performance.now()<plazo;vuelta++){
        const antes=c;
        for(let i=1;i<n;i++){
          const a=p[i-1],x=p[i],b=p[(i+1)%n];
          let pos=i,delta=0;
          for(let j=1;j<=n;j++){
            if(i===j||i+1===j)continue;
            const u=p[j-1],v=p[j%n];
            const d=m[a][b]+m[u][x]+m[x][v]-m[a][x]-m[x][b]-m[u][v];
            if(d<delta-1e-6){pos=j;delta=d}
          }
          if(pos!==i){p.splice(i,1);p.splice(pos>i?pos-1:pos,0,x)}
        }
        for(let i=1;i<n-1;i++){
          let cambio=0;
          for(let j=i+1;j<n;j++){
            cambio+=m[p[j]][p[j-1]]-m[p[j-1]][p[j]];
            const a=p[i-1],b=p[(j+1)%n];
            if(cambio+m[a][p[j]]+m[p[i]][b]<m[a][p[i]]+m[p[j]][b]-1e-6){
              p.splice(i,j-i+1,...p.slice(i,j+1).reverse());break;
            }
          }
        }
        c=costo(p);
        if(c<precio){mejor=p.slice();precio=c}
        if(c>=antes-1e-6)break;
      }
      if(performance.now()>=plazo)break;
    }
    return mejor;
  }
  async function armarOptima() {
    if (!armaRuta()||!permisoMapa('optimizar')||!permisoMapa('orden')||S.optimizando || S.cargando) return;
    const { ubicados, sinUbic } = candidatosOptima();
    if (!ubicados.length) return;
    const fecha = S.fecha, gen = S.generacion, antes = S.paradas.slice();
    S.optimizando = true; pintarSugerencia(); pintarAcciones();
    try {
      const puntos = [DEPOSITO, ...ubicados.map(id => S.clientes.get(id))];
      const t=fecha===hoyArg()?await transito('matriz',puntos):null;
      const { costo, calles } = t?{costo:t.tiempos,calles:true}:await matrizViaje(puntos);
      if (fecha !== S.fecha || gen !== S.generacion || !S.abierto || !iguales(antes,S.paradas)||!iguales(ubicados,candidatosOptima().ubicados)) return;
      const orden = ordenOptimo(costo).slice(1).map(i => ubicados[i - 1]);
      cambiarParadas([...orden, ...sinUbic]);
      if(fecha===hoyArg())trazar(true);
      S.anterior = antes.length && !iguales(antes, S.paradas) ? antes : null;
      S.aviso = { tipo: 'info', texto: `Orden sugerido para ${orden.length} paradas${t?' · Orden con tránsito de TomTom a las '+horaTransito(t.hora)+'.':calles ? (orden.length<=15?' · Menor tiempo según calles y sentidos.':' · Tiempo aproximado por calles.') : ' · Ruta estimada en línea recta. No tiene en cuenta calles ni sentidos.'}${sinUbic.length?' Sin pin al final: '+sinUbic.length+'.':''} Revisá y guardá para compartir.`, volver: !!S.anterior };
      pintarAviso(); encuadrar();
    } finally { S.optimizando = false; pintarSugerencia(); pintarAcciones(); }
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
    r.querySelector('[data-rm="entregas"]').hidden=!verEntregas();
    r.querySelector('[data-rm="turno"] option[value="todos"]').disabled=S.enReparto;
    pintarResumen(); pintarAviso(); pintarSugerencia(); pintarPendientesPin(); pintarLista(); pintarAcciones(); pintarSin(); pintarUbicando();
  }
  const km = m => m >= 1000 ? (m / 1000).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' km' : Math.round(m) + ' m';
  const minutos = s => { const m = Math.round(s / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`; };
  function pintarResumen() {
    const r = $('rm-raiz')?.querySelector('.rm-resumen'); if (!r) return;
    const anterior=r.querySelector('.rm-trazo')?.offsetHeight||0;
    if(!armaRuta()){
      r.innerHTML=`<div class="rm-resumen-fila"><b class="rm-total">${S.pedidosMapa.size} destinos con pedido</b></div><p class="rm-nota">${S.paraHoy?'Para hoy':'Pedidos pendientes de todas las fechas'} · ${S.turno==='todos'?'Todos los turnos':S.turno==='manana'?'Turno mañana':S.turno==='tarde'?'Turno tarde':'Sin turno'}</p><div class="rm-ayuda">${icono('truck')}${planifica()?'Activá <b>En reparto</b> para armar y guardar la ruta.':verTodos()?'Toda la cartera':'Clientes de tu cartera'}</div>`;
      return;
    }
    const n = S.paradas.length, sinUbic = S.paradas.filter(id => !ubicado(S.clientes.get(id))).length;
    const pend = S.candidatos.size, enRuta = S.paradas.filter(id => S.candidatos.has(id)).length;
    let trazo = '';
    if (S.ruta.modo === 'cargando') trazo = '<span class="rm-dato rm-suave">Calculando recorrido…</span>';
    else if (S.ruta.modo === 'calles') trazo = `<div class="rm-estimado"><span>Tiempo estimado total${sinUbic?' · parcial':''}</span><strong>≈ ${minutos(S.ruta.dur+(n-sinUbic)*S.minutosParada*60)}</strong><small>${km(S.ruta.dist)} · ${minutos(S.ruta.dur)} de manejo + entregas${sinUbic?' ubicadas':''}. Incluye regreso.</small><label><input type="number" inputmode="numeric" min="0" max="60" step="1" data-rm="minutos" aria-label="Minutos por entrega" value="${S.minutosParada}"> min por entrega</label></div>`;
    else if (S.ruta.modo === 'recta') trazo = `<span class="rm-dato"><b>${km(S.ruta.dist)}</b> en línea recta</span><span class="rm-dato rm-suave">Sin recorrido por calles</span>`;
    const estado = S.cargando ? 'Cargando…' : S.guardando ? 'Guardando…' : !iguales(S.paradas, S.guardado) ? 'Sin guardar' : S.meta ? `Guardada${S.meta.actualizado_por ? ' por ' + esc(S.meta.actualizado_por) : ''}` : 'Sin ruta guardada';
    r.innerHTML = `<div class="rm-resumen-fila"><b class="rm-total">${n} parada${n === 1 ? '' : 's'}</b><span class="rm-estado ${!iguales(S.paradas, S.guardado) ? 'rm-sucio' : ''}">${estado}</span></div>
      <div class="rm-resumen-fila rm-trazo" style="min-height:${S.ruta.modo==='cargando'?anterior:0}px">${trazo}</div>
      ${n>sinUbic&&permisoMapa('optimizar')&&S.fecha===hoyArg()?`<div class="rm-resumen-fila rm-vivo"><small>${S.ruta.modo==='cargando'?'Calculando…':S.ruta.hora?'Tránsito · TomTom '+horaTransito(S.ruta.hora):'Sin tránsito en vivo'}</small><button type="button" data-rm="recalcular" ${S.ruta.modo==='cargando'?'disabled':''} title="Actualiza tiempos y recorrido sin cambiar el orden">Recalcular ruta</button></div>`:''}
      ${S.meta && S.guardado.length && iguales(S.paradas, S.guardado) ? `<p class="rm-nota">Ruta del ${esc(S.fecha.split('-').reverse().join('/'))} · ${S.turno==='manana'?'TURNO MAÑANA':S.turno==='tarde'?'TURNO TARDE':'SIN TURNO'} · visible para Mateo.</p>` : ''}
      ${!S.meta&&!S.cargando?'<p class="rm-nota">Hasta que guardes, Mateo ve los pedidos despachados por orden de carga.</p>':''}
      ${pend>enRuta&&S.meta?`<p class="rm-nota rm-nota-aviso">${pend-enRuta} fuera de la ruta. Revisá las paradas y guardá para que Mateo los vea.</p>`:''}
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
  function pintarPendientesPin(){
    const box=$('rm-raiz').querySelector('.rm-pendientes-pin');
    const faltan=[...S.candidatos].filter(id=>!S.paradas.includes(id)&&!ubicado(S.clientes.get(id)));
    box.hidden=!armaRuta()||S.cargando||!faltan.length;
    box.innerHTML=box.hidden?'':`<strong>Falta ubicar · ${faltan.length}</strong>`+faltan.map(id=>{
      const c=S.clientes.get(id);
      return `<div class="rm-gris"><div><b>${esc(c.nombre)}</b><small>${esc(c.direccion||'Sin dirección')} · ${c.ubicacion_pendiente?'Por confirmar':'Sin pin'}</small></div>
        ${puedePin(c)?`<button type="button" data-rm="ubicar" data-id="${esc(id)}">Ubicar</button>`:''}
        ${permisoMapa('agregar')?`<button type="button" data-rm="agregar" data-id="${esc(id)}">Sumar</button>`:''}</div>`;
    }).join('');
  }
  function pintarSugerencia() {
    const r = $('rm-raiz')?.querySelector('.rm-sugerencia'); if (!r) return;
    const { ubicados, pendSinUbic } = candidatosOptima(), pend = S.candidatos.size;
    if (!armaRuta() || S.cargando || !ubicados.length || !permisoMapa('orden')) { r.innerHTML = ''; return; }
    const extra = S.paradas.filter(id => !S.candidatos.has(id) && ubicado(S.clientes.get(id))).length;
    r.innerHTML = `<div class="rm-sug">
      <div class="rm-sug-txt"><b>${S.optimizando ? 'Calculando el mejor orden…' : 'Orden sugerido'}</b>
        <span>Ordena ${pend ? `los ${pend} cliente${pend === 1 ? '' : 's'} en reparto` : ''}${extra ? `${pend ? ' y ' : ''}${extra} parada${extra===1?' adicional':'s adicionales'}` : ''}, saliendo y volviendo al depósito.${pendSinUbic ? ` ${pendSinUbic} sin pin al final, fuera del cálculo.` : ''}</span></div>
      <button type="button" class="rm-sug-btn" data-rm="optima" ${S.optimizando || S.guardando ? 'disabled' : ''}>${icono('truck')}${S.optimizando ? 'Calculando…' : 'Ordenar por tiempo'}</button></div>`;
  }
  function pintarLista() {
    const r = $('rm-raiz')?.querySelector('.rm-lista'); if (!r) return;
    if(!armaRuta()){
      r.innerHTML=S.cargando?'':`<li class="rm-vacia">${icono('map-pin')}<b>Explorá los clientes en el mapa</b><span>Pasá por un pin para ver su dirección y sus pedidos.</span></li>`;
      return;
    }
    if (!S.paradas.length) {
      r.innerHTML = S.cargando ? '' : `<li class="rm-vacia">${icono('map-pin')}<b>La ruta está vacía</b><span>Tocá los pines en orden o armá el recorrido con los pedidos de este turno.</span></li>`;
      return;
    }
    const total = S.paradas.length;
    r.innerHTML = S.paradas.map((id, i) => {
      const c = S.clientes.get(id) || { nombre: 'Cliente', direccion: '' }, p = S.pendientes.get(id), sin = !ubicado(c);
      const parada=entregas.find(x=>x.id===id),registrados=parada?.pedidos.filter(x=>x.entrega?.entregado)||[];
      const cobros=[...new Set(registrados.map(x=>({efectivo:'Efectivo',transferencia:'Transferencia',no_cobrado:'No cobrado',registrado:'Pago registrado'}[x.entrega.cobro])))].join(' · ');
      return `<li class="rm-parada${c.extra?' rm-extra':''}${sin ? ' rm-sin-ubic' : ''}" data-id="${esc(id)}">
        <button type="button" class="rm-asa" data-id="${esc(id)}" aria-label="Arrastrar ${esc(c.nombre)}" title="Arrastrar para reordenar" tabindex="-1">${icono('grip-vertical')}</button>
        <span class="rm-num" aria-hidden="true">${i + 1}</span>
        <button type="button" class="rm-cliente" data-rm="ver" data-id="${esc(id)}" ${sin ? 'disabled' : ''}>
          <b>${esc(c.nombre)}</b>${c.extra?`<small class="rm-tarea">${(parada?.hecha??c.hecha)?'✓ Realizada':'Parada extra'}</small>`:''}<small>${sin ? esc(c.direccion||'Sin ubicación') : esc(c.direccion || 'Sin dirección')}${p ? ` · <span class="rm-ped">${p} pedido${p > 1 ? 's' : ''}</span>` : ''}</small>${parada?.llegada_en&&registrados.length<parada.pedidos.length?'<small class="rm-llegada">● En el cliente</small>':''}${registrados.length?`<small class="rm-entrega-ok">✓ ${registrados.length} entregado${registrados.length===1?'':'s'} · ${esc(cobros)}</small>`:''}</button>
        <span class="rm-ops">
          ${c.extra&&permiteExtra()&&permisoMapa('quitar')&&!(parada?.hecha??c.hecha)?`<button type="button" data-rm="extra" data-id="${esc(id)}" aria-label="Editar parada ${esc(c.nombre)}">${sin?'Ubicar':'Editar'}</button>`:''}
          ${sin && puedePin(c) ? `<button type="button" data-rm="ubicar" data-id="${esc(id)}" aria-label="Ubicar ${esc(c.nombre)} en el mapa" title="Ubicar en el mapa">${icono('map-pin')} Ubicar</button>` : ''}
          <button type="button" data-rm="subir" data-id="${esc(id)}" aria-label="Subir ${esc(c.nombre)}" title="Subir" ${i === 0 ? 'disabled' : ''}>${icono('chevron-up')}</button>
          <button type="button" data-rm="bajar" data-id="${esc(id)}" aria-label="Bajar ${esc(c.nombre)}" title="Bajar" ${i === total - 1 ? 'disabled' : ''}>${icono('chevron-down')}</button>
          <button type="button" class="rm-quitar" data-rm="quitar" data-id="${esc(id)}" aria-label="Quitar ${esc(c.nombre)} de la ruta" title="Quitar">${icono('x')}</button>
        </span></li>`;
    }).join('')+`<li class="rm-regreso">${icono('house')}<span><b>Regreso a Distribuidora Marcial</b><small>${DEPOSITO.direccion}</small></span></li>`;
  }
  function pintarAcciones() {
    const r = $('rm-raiz')?.querySelector('.rm-acciones'); if (!r) return;
    const barra=$('rm-raiz').querySelector('.rm-herramientas');
    barra.hidden=!permiteExtra()&&!permiteLimpiar();
    const bloqueo=S.guardando||S.cargando||S.optimizando;
    barra.innerHTML=barra.hidden?'':`${permiteExtra()?`<button type="button" data-rm="extra" ${bloqueo?'disabled':''}>+ Parada extra</button>`:''}
      ${permiteLimpiar()?`<button type="button" data-rm="limpiar" ${bloqueo||!S.paradas.length?'disabled':''}>Limpiar ruta</button>`:''}`;
    if(!armaRuta()){r.innerHTML='';return;}
    const sucio = !iguales(S.paradas, S.guardado), ocupado = S.cargando || S.guardando || S.optimizando;
    r.innerHTML = `<button type="button" class="rm-principal" data-rm="guardar" ${!sucio || ocupado || S.conflicto ? 'disabled' : ''}>${icono('save')}${S.guardando ? 'Guardando…' : 'Guardar ruta para Mateo'}</button>
      ${sucio && !ocupado ? `<button type="button" data-rm="descartar">${icono('rotate-ccw')}Deshacer cambios</button>` : ''}`;
  }
  function pintarSin() {
    const r = $('rm-raiz')?.querySelector('.rm-sin'); if (!r) return;
    const todos = [...S.clientes.values()].filter(c => !c.extra&&!ubicado(c));
    r.querySelector('summary').innerHTML = `${icono('map-pin')} Ubicaciones de clientes ${todos.length ? `<b>${todos.length} por ubicar</b>` : ''}`;
    const q = normal(S.buscar);
    const lista = (q ? [...S.clientes.values()].filter(c=>!c.extra) : todos).filter(c => !q || normal(c.nombre + ' ' + (c.direccion || '')).includes(q))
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

  const puedePlanificar=()=>puede()&&planifica();
  function planificar(dia=hoyArg(),turno=horarioReparto().tarde?'tarde':'manana'){
    if(!puedePlanificar())return;
    S.enReparto=true;S.paraHoy=dia===hoyArg();S.fecha=dia;S.turno=turno;
    goTab('mapa');
  }
  // El tablero tiene su propio conjunto de paradas, sin tocar el borrador de Mapa.
  // La geometría se guarda por tramo. Un cambio de entrega sólo repinta su destino.
  function recorrido(m){
    const capa=L.layerGroup().addTo(m);
    let firma='',estados=[],tramos=[],timer,ctrl,fin=false;
    const movimiento=()=>!matchMedia('(prefers-reduced-motion: reduce)').matches;
    function revelar(linea,delay,duration){
      const path=linea.getElement();
      if(!movimiento()||!path?.animate)return;
      const len=path.getTotalLength();
      if(!len)return;
      const dash=len+'px '+(len+4)+'px';
      path.animate([{strokeDasharray:dash,strokeDashoffset:len+'px'},{strokeDasharray:dash,strokeDashoffset:'0px'}],
       {duration,delay,easing:'cubic-bezier(.35,.05,.35,1)',fill:'backwards'});
    }
    function pintar(partes,calle){
      capa.clearLayers();
      const ms=Math.max(130,Math.min(720,2300/partes.length));
      tramos=partes.map((p,i)=>{
        const vuelta=i===partes.length-1;
        const tipo=vuelta?'regreso':estados[i]?'entregado':'pendiente';
        const linea=L.polyline(p,{interactive:false,color:vuelta?'#d76a17':estados[i]?'#158550':'#224f93',weight:vuelta?4:5,opacity:calle?.96:.8,dashArray:vuelta?'9 8':calle?null:'6 6',className:'rt-tramo rt-'+tipo}).addTo(capa);
        revelar(linea,90+i*ms,ms);
        return linea
      })
    }
    function actualizar(pts,hechos){
      const key=JSON.stringify(pts),antes=estados;estados=hechos;
      if(key===firma){
        tramos.slice(0,-1).forEach((l,i)=>{
          if(antes[i]===hechos[i])return;
          l.setStyle({color:hechos[i]?'#158550':'#224f93'});
          const el=l.getElement();el.classList.toggle('rt-entregado',hechos[i]);el.classList.toggle('rt-pendiente',!hechos[i]);
          el.getAnimations?.().forEach(a=>a.cancel());revelar(l,0,740)
        });return
      }
      firma=key;clearTimeout(timer);ctrl?.abort();capa.clearLayers();tramos=[];
      if(pts.length<3)return;
      pintar(pts.slice(1).map((p,i)=>[pts[i],p]),false);
      if(!navigator.onLine||pts.length>100)return;
      timer=setTimeout(async()=>{
        const own=ctrl=new AbortController(),timeout=setTimeout(()=>own.abort(),9000);
        try{
          const dir=pts.map(([lat,lng])=>lng+','+lat).join(';');
          const res=await fetch(OSRM+dir+'?overview=false&geometries=geojson&steps=true&alternatives=false',{signal:own.signal});
          if(!res.ok)return;
          const legs=(await res.json()).routes?.[0]?.legs;
          if(fin||ctrl!==own||firma!==key||legs?.length!==pts.length-1)return;
          const partes=legs.map(l=>l.steps.flatMap(s=>s.geometry.coordinates.map(([x,y])=>[y,x])));
          if(partes.every(p=>p.length>1))pintar(partes,true)
        }catch{}finally{clearTimeout(timeout)}
      },440)
    }
    m.once('unload',()=>{fin=true;clearTimeout(timer);ctrl?.abort()});
    return actualizar
  }
  function entradaPin(el,delay){
    if(!el?.animate||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
    const frames=[{opacity:0,transform:'translateY(-44px) scale(.4)'},{opacity:1,transform:'translateY(3px) scale(1.18,.88)',offset:.49},{transform:'translateY(-6px) scale(.97,1.06)',offset:.68},{transform:'translateY(1px) scale(1.03,.98)',offset:.86},{transform:'none'}];
    el.animate(frames,{duration:740,delay,fill:'backwards',easing:'ease-out'});
    const onda=document.createElement('i');onda.className='rt-onda';el.parentElement.append(onda);
    const efecto=onda.animate([{transform:'scale(.65)',opacity:.9},{transform:'scale(2.45)',opacity:0}],{duration:820,delay:delay+315,easing:'ease-out',fill:'both'});
    efecto.onfinish=()=>onda.remove()
  }
  function mapaDePedidos(box, tocar) {
    box.classList.add('rt-cartografia');
    const m=mapaBase(box), marcas=L.layerGroup().addTo(m), deposito=[DEPOSITO.latitud,DEPOSITO.longitud];
    marcarDeposito(m);
    let ultimaVista='',limites='',  puntos=[], cerrado=false;
    const ajustar=()=>{m.invalidateSize();m.fitBounds(puntos.length?[deposito,...puntos]:VISTA,{paddingTopLeft:[42,66],paddingBottomRight:[48,Math.min(98,Math.max(60,box.clientHeight*.21))],maxZoom:15,animate:false})};
    // La lista de paradas ocupa parte del mapa cuando cambia la selección.
    const obs=new ResizeObserver(()=>{
      if(cerrado||!box.offsetWidth||!box.offsetHeight)return;
      ajustar();despejar()
    });
    obs.observe(box);
    const leyenda=L.control({position:'bottomleft'});
    leyenda.onAdd=()=>{
      const el=L.DomUtil.create('div','rm-leyenda');
      el.innerHTML='<span><i class="rm-ley rm-ley-pendiente"></i>Pendiente</span><span><i class="rm-ley rm-ley-entregado">✓</i>Entregado</span><span><i class="rt-ley-regreso"></i>Regreso</span><span><i class="rm-ley rm-ley-deposito">'+icono('house')+'</i>Depósito</span>';
      L.DomEvent.disableClickPropagation(el);return el;
    };
    leyenda.addTo(m);
    const dibujar=recorrido(m);
    let previos=new Map();
    // Alejar los símbolos que se superponen sin cambiar las coordenadas de la ruta.
    const guias=L.layerGroup().addTo(m);
    let anclas=[];
    function despejar(){
      if(cerrado||!anclas.length||!box.offsetWidth)return;
      guias.clearLayers();
      const real=ll=>m.latLngToContainerPoint(ll);
      const tam=m.getSize(),ocupados=[real(deposito)];
      const destinos=anclas.map(a=>real(a.ll));
      const radios=[41,54,74,94,118,146,180];
      const opciones=Array.from({length:16},(_,i)=>i*Math.PI/8);
      anclas.forEach(({pin,ll},i)=>{
        const p=destinos[i];
        let pos=p;
        if(p.x>=-28&&p.y>=-28&&p.x<=tam.x+28&&p.y<=tam.y+28&&ocupados.some(o=>p.distanceTo(o)<39)){
          let mejor=Infinity;
          for(const r of radios){
            if(r>mejor)break;
            for(const ang of opciones){
              const q=p.add([Math.round(Math.cos(ang)*r),Math.round(Math.sin(ang)*r)]);
              if(q.x<24||q.y<25||q.x>tam.x-24||q.y>tam.y-35||ocupados.some(o=>q.distanceTo(o)<39))continue;
              const costo=r+(destinos.some((o,j)=>j>i&&q.distanceTo(o)<39)?48:0)-Math.min(15,...ocupados.map(o=>q.distanceTo(o)-39))*.25;
              if(costo<mejor){pos=q;mejor=costo}
            }
          }
        }
        ocupados.push(pos);
        const target=pos===p?ll:m.containerPointToLatLng(pos);
        if(pos!==p){
          L.polyline([ll,target],{color:'#334a69',weight:1.7,opacity:.9,interactive:false}).addTo(guias);
          L.circleMarker(ll,{color:'#fff',weight:1.5,fillColor:'#163a64',fillOpacity:1,radius:4,interactive:false}).addTo(guias);
        }
        pin.setLatLng(target);
        const tip=pin.getTooltip();tip.options.direction=pos.y<124?'bottom':'top';tip.options.offset=L.point(0,pos.y<124?19:-19);
      });
    }
    m.on('zoomend moveend resize',despejar);
    function dibujarPedidos(pedidos,seleccion,ajuste=false) {
      if(cerrado)return;
      const vista=JSON.stringify([seleccion,pedidos.map(p=>[p.pedido,p.geo,p.cliente,p.direccion,p.resultado])]);
      if(!ajuste&&vista===ultimaVista)return;
      ultimaVista=vista;
      anclas=[];guias.clearLayers();marcas.clearLayers();
      const grupos=new Map(),coordenadas=new Map();
      for(const p of pedidos){
        const key=p.geo.join(',');
        if(!grupos.has(key))grupos.set(key,[]);
        grupos.get(key).push(p);coordenadas.set(p.pedido,p.geo);
      }
      puntos=[...grupos.values()].map(g=>g[0].geo);
      const encuadre=JSON.stringify([...grupos.keys()].sort());
      if(limites!==encuadre||ajuste){limites=encuadre;ajustar()}
      for(const grupo of grupos.values()){
        const numeros=grupo.map(p=>seleccion.indexOf(p.pedido)+1).filter(Boolean).sort((a,b)=>a-b);
        const n=numeros[0]||0, listo=grupo.every(p=>p.resultado==='Entregado'),pin=listo?pinEstado('entregado',0):pinEstado('pendiente',n);
        const title=grupo.map(p=>p.cliente).join(' · ');
        const mk=L.marker(grupo[0].geo,{title,keyboard:true,riseOnHover:true,icon:pin.icon,zIndexOffset:n?900:300}).addTo(marcas);
        anclas.push({pin:mk,ll:grupo[0].geo});
        const el=mk.getElement();
        if(grupo.some(p=>previos.get(p.pedido)!==seleccion.indexOf(p.pedido)+'/'+p.resultado))entradaPin(el.querySelector('.rm-pin'),previos.size?0:Math.min(60*n,540));
        mk.getElement().setAttribute('aria-label',grupo.length>1?grupo.length+' pedidos · '+title:title);
        if(grupo.length>1){
          const badge=document.createElement('b');badge.className='rm-juntos';badge.textContent=grupo.length;mk.getElement().appendChild(badge);
        }
        const contenido=grupo.map(p=>{
          const pos=seleccion.indexOf(p.pedido)+1;
          return '<div class="rm-tip-cab">'+(pos?'<span class="rm-tip-n">'+pos+'</span>':'')+'<b>'+esc(p.cliente)+'</b></div>';
        }).join('');
        mk.bindTooltip(contenido+'<div class="rm-tip-dir">'+icono('map-pin')+esc(grupo[0].direccion||'')+'</div><div class="rm-tip-accion">'+(grupo.length>1?'Elegir pedido':n?'Ver en la lista':'Sumar a la ruta')+'</div>',{direction:'top',offset:[0,-pin.tam/2-4],className:'rm-tip',opacity:1});
        const elegir=()=>{mk.closeTooltip();tocar(grupo)};
        mk.on('click',elegir);mk.on('keypress',ev=>{if(ev.originalEvent.key==='Enter')elegir()});
      }
      previos=new Map(pedidos.map(p=>[p.pedido,seleccion.indexOf(p.pedido)+'/'+p.resultado]));despejar();
      const ids=seleccion.filter(k=>coordenadas.has(k)),listos=new Set(pedidos.filter(p=>p.resultado==='Entregado').map(p=>p.pedido));
      dibujar(ids.length?[deposito,...ids.map(k=>coordenadas.get(k)),deposito]:[],ids.map(k=>listos.has(k)));
    }
    return {actualizar:dibujarPedidos,ajustar,remove(){cerrado=true;obs.disconnect();m.remove()}};
  }
  window.RepartoMapa = Object.freeze({ recorrido,pinEstado,entradaPin,mapaDePedidos, origen:DEPOSITO,optimizarSalida:async paradas=>{if(!puedePlanificar()||!permisoMapa("optimizar")||!permisoMapa("orden"))throw Error("Sin permiso para optimizar"); const r=await matrizViaje([DEPOSITO,...paradas]);return {orden:ordenOptimo(r.costo).slice(1),calles:r.calles}}, transito, horaTransito, planificar, puedePlanificar, abrir, cerrar, puede, acceso, cargarLeaflet, abierto: () => S.abierto });
})();
