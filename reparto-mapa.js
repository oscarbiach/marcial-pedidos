// Mapa muestra ubicaciones y viajes activos. La edición del recorrido vive en Reparto.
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
  const ubicado = c => c && !c.ubicacion_pendiente && Number.isFinite(c.latitud) && Number.isFinite(c.longitud);
  const S = {
    abierto:false, fecha:'', turno:'todos', paraHoy:true, soloPendientes:false,
    pedidosMapa:new Map(), clientes:new Map(), pendientes:new Map(), entregados:new Map(),
    aviso:null, ubicando:null, buscar:'', opener:null
  };
  let mapa, capa, marcadores = new Map(), leaflet;

  // state, sb, hoyArg y toast son globales del script principal de index.html.
  const editor=()=>EDITORES.includes(state.who);
  const puede = () => typeof state !== 'undefined' && (window.PuestosMarcial?.habilitado('mapa',editor()) ?? editor());
  const permisoMapa=(k,base=editor())=>window.PuestosMarcial?.valor('mapa.'+k)??base;
  const verTodos=()=>permisoMapa('ver_todos'), planifica=()=>verTodos()&&permisoMapa('ruta');
  const puedeVerRutas=()=>puede()&&verTodos()&&permisoMapa('vivo',planifica());
  const puedePin=c=>c&&!c.extra&&permisoMapa('ubicaciones')&&permisoMapa(c.destino?'destinos':ubicado(c)?'corregir':'ubicar');
  function acceso(cambio=false){
    document.querySelectorAll('[data-tab="mapa"]').forEach(b=>b.hidden=!puede());
    if(cambio&&S.abierto){
      const opener=S.opener;
      cerrar();
      if(puede())abrir(opener);
    }
  }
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
        <div><span class="rm-eyebrow">CLIENTES · REPARTO</span><h2 id="rm-titulo">Mapa</h2></div>
        <div class="rm-controles">
          <label class="rm-check"><input type="checkbox" data-rm="pendientes"> Solo con pedido</label>
          <label class="rm-check"><input type="checkbox" data-rm="hoy" checked> Para hoy</label>
          <label class="rm-turno"><select data-rm="turno" aria-label="Turno del pedido"><option value="todos">Todos los turnos</option><option value="manana">TURNO MAÑANA</option><option value="tarde">TURNO TARDE</option><option value="">SIN TURNO</option></select></label>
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
          <details class="rm-sin" open><summary></summary>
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
    return r;
  }

  async function abrir(opener) {
    if (!puede()) return;
    const r = montar();
    r.querySelector('.rm-resumen').hidden=!puedeVerRutas();
    r.querySelector('.rm-lista').hidden=!puedeVerRutas();
    r.querySelector('.rm-sin').hidden=!permisoMapa('ubicaciones');
    r.querySelector('.rm-cerrar').setAttribute('aria-label',editor()?'Volver a Reparto':'Volver a Pedidos');
    if(!permisoMapa('alternar',true)){S.soloPendientes=true;r.querySelector('[data-rm="pendientes"]').checked=true;}
    S.opener = opener || null; S.abierto = true; S.fecha = S.paraHoy?hoyArg():(S.fecha || hoyArg());
    r.hidden = false;
    r.querySelector('[data-rm="hoy"]').checked=S.paraHoy;

    r.querySelector('[data-rm="turno"]').value = S.turno;
    r.querySelector('.rm-cerrar').focus({ preventScroll: true });
    pintarPanel();
    try { await cargarLeaflet(); }
    catch (e) { S.aviso = { tipo: 'error', texto: e.message }; pintarPanel(); return; }
    if (!S.abierto) return;
    iniciarMapa();
    vistaInicial();
    conectar();
    clearInterval(reloj);reloj=setInterval(repasar,5000);
    await cargar();
    cargarVivo();
  }
  let revision=0,timerVivo,rutas=[],elegida='',trazo,pines,ultimaVista='';
  function programarVivo(){clearTimeout(timerVivo);timerVivo=setTimeout(cargarVivo,120)}
  async function cargarVivo(){
    if(!S.abierto||!mapa||!puedeVerRutas())return;
    const n=++revision;ultimoVivo=Date.now();
    const {data,error}=await sb.rpc('reparto_gestion_paradas',{x:{a:'mapaVivo'}});
    if(n!==revision||!S.abierto||!puedeVerRutas())return;
    if(error){ultimoVivo=Date.now()-REPASO_VIVO+SIN_AVISOS;ultimaVista='';rutas=[];mostrarVivo();$('rm-raiz').querySelector('.rm-resumen').textContent='No se pudo actualizar la ruta';ultimaVista='';return}
    rutas=data||[];mostrarVivo()
  }
  function mostrarVivo(){
    const w=rutas.find(w=>w.id===elegida)||rutas[0],ps=w?.paradas||[];
    if(!rutas.some(w=>w.id===elegida))elegida='';
    const firma=JSON.stringify([rutas,w?.id]);
    if(firma===ultimaVista)return;
    ultimaVista=firma;
    const root=$('rm-raiz'),res=root.querySelector('.rm-resumen');
    res.innerHTML=rutas.length>1?'<select data-rm="rutaViva" aria-label="Ruta visible" style="width:100%;padding:8px">'+rutas.map((r,j)=>'<option value="'+esc(r.id)+'" '+(w===r?'selected':'')+'>'+esc(r.estado)+' · '+esc(r.fecha.split('-').reverse().slice(0,2).join('/'))+' · '+esc(r.paradas?.[0]?.cliente)+'</option>').join('')+'</select>':w?'<b>'+esc(w.estado)+' · '+ps.filter(p=>p.resultado).length+'/'+ps.length+'</b>':'Sin rutas en curso';
    const lista=root.querySelector('.rm-lista');
    lista.innerHTML=ps.map((p,i)=>'<li><button type="button" data-rm="enfocarPin" data-id="'+i+'" style="width:100%;text-align:left;padding:10px" '+(!p.geo?'disabled':'')+'>'+esc(['Entregado','Realizada'].includes(p.resultado)?'✓':p.pos)+' · '+esc(p.cliente)+(p.resultado?' · '+esc(p.resultado):'')+'</button></li>').join('');
    pines??=L.layerGroup().addTo(mapa);pines.clearLayers();
    trazo??=recorrido(mapa);
    const pts=ps.filter(p=>Array.isArray(p.geo)&&p.geo.length===2&&p.geo.every(Number.isFinite)),dep=[DEPOSITO.latitud,DEPOSITO.longitud];
    const ok=p=>['Entregado','Realizada'].includes(p.resultado);
    const coords=[dep,...pts.map(p=>p.geo),dep];
    trazo(coords,pts.map(ok));
    for(const p of pts){
      const pin=pinEstado(ok(p)?'entregado':'pendiente',ok(p)?0:p.pos);
      const m=L.marker(p.geo,{icon:pin.icon,zIndexOffset:1800,title:p.cliente}).addTo(pines).bindTooltip(esc(p.cliente));
      entradaPin(m.getElement()?.firstElementChild,50*p.pos)
    }
    if(pts.length&&root.dataset.ruta!==w.id)mapa.fitBounds(coords,{padding:[42,42],maxZoom:15});
    root.dataset.ruta=w?.id||'';
    lista.onclick=e=>{const p=ps[e.target.closest('[data-id]')?.dataset.id];if(p?.geo)mapa.setView(p.geo,16)}
  }
  function cerrar() {
    if (!S.abierto) return;
    S.abierto = false; S.ubicando = null;
    revision++;clearTimeout(timerVivo);pines?.clearLayers();trazo?.([],[]);ultimaVista=elegida='';rutas=[];
    $('rm-raiz').dataset.ruta='';$('rm-raiz').querySelector('.rm-lista').replaceChildren();$('rm-raiz').querySelector('.rm-resumen').replaceChildren();
    desconectar();
    const r = $('rm-raiz'); if (r) r.hidden = true;
    if (S.opener?.isConnected) S.opener.focus({preventScroll:true});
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
  // Todo lo leído queda en memoria. Los avisos en vivo modifican solo la fila que
  // cambió; las lecturas completas quedan para abrir, «Actualizar» y los repasos.
  const REPASO_VIVO=60000, REPASO_PEDIDOS=120000, REPASO_CLIENTES=600000, SIN_AVISOS=30000;
  const CAMPOS_PEDIDO=['id','cliente_id','cliente','estado','direccion_id','turno','fecha_entrega','fecha_despacho','retiro','eliminado_en'];
  const CAMPOS_CLIENTE=['id','nombre','direccion','latitud','longitud','ubicacion_pendiente','eliminado_en'];
  const CAMPOS_DESTINO=['id','cliente_id','alias','direccion','latitud','longitud'];
  const D={clientes:new Map(),destinos:new Map(),pedidos:new Map()};
  let canal,canalClientes,conectadoEn=0,avisos=false,avisosClientes=false,reloj,timerPedidos,timerClientes,timerPintar;
  let ultimoVivo=0,ultimosPedidos=0,ultimosClientes=0,fallaPedidos=false,fallaClientes=false;
  let genPedidos=0,genClientes=0,enCursoPedidos=null,enCursoClientes=null,buscados=new Set();

  const numero=v=>v==null?null:Number(v);
  const punto=f=>({...f,latitud:numero(f.latitud),longitud:numero(f.longitud)});
  const elegir=(f,campos)=>Object.fromEntries(campos.map(k=>[k,f[k]]));
  // Un aviso sin todos los campos (o sin permiso) no alcanza para actualizar la fila.
  const filaDe=(m,campos)=>!m?.errors?.length&&m?.new&&campos.every(k=>k in m.new)?elegir(m.new,campos):null;

  function conectar(){
    desconectarCanales();conectadoEn=Date.now();
    const propio=canal=sb.channel('mapa-vivo-'+Date.now());
    propio.on('postgres_changes',{event:'*',schema:'public',table:'reparto_pulso'},programarVivo);
    propio.on('postgres_changes',{event:'*',schema:'public',table:'pedidos'},avisoPedido);
    // SUBSCRIBED confirma el canal; este mensaje confirma los avisos de la base.
    propio.on('system',{},m=>{
      if(propio!==canal||m.extension!=='postgres_changes')return;
      const antes=avisos;avisos=m.status==='ok';
      // Lo que cambió antes de quedar conectado no llegó por aviso: se lee una vez.
      if(avisos&&!antes&&ultimosPedidos){leerPedidos();cargarVivo()}
    });
    propio.subscribe(estado=>{if(propio===canal&&estado!=='SUBSCRIBED')avisos=false});
    conectarClientes();
  }
  // Va aparte: si la base todavía no publica estas tablas, el error no corta los avisos de pedidos.
  function conectarClientes(){
    const propio=canalClientes=sb.channel('mapa-clientes-'+Date.now());
    propio.on('postgres_changes',{event:'*',schema:'public',table:'clientes'},avisoCliente);
    propio.on('postgres_changes',{event:'*',schema:'public',table:'cliente_direcciones'},avisoDestino);
    propio.on('system',{},m=>{
      if(propio!==canalClientes||m.extension!=='postgres_changes')return;
      const antes=avisosClientes;avisosClientes=m.status==='ok';
      if(avisosClientes&&!antes&&ultimosClientes)leerClientes();
      if(!avisosClientes){canalClientes=null;sb.removeChannel(propio)}
    });
    propio.subscribe(estado=>{if(propio===canalClientes&&estado!=='SUBSCRIBED')avisosClientes=false});
  }
  function desconectarCanales(){
    const viejos=[canal,canalClientes];canal=canalClientes=null;avisos=avisosClientes=false;
    for(const c of viejos)if(c)sb.removeChannel(c);
  }
  function desconectar(){
    desconectarCanales();clearInterval(reloj);
    clearTimeout(timerPedidos);clearTimeout(timerClientes);clearTimeout(timerPintar);
    genPedidos++;genClientes++;enCursoPedidos=enCursoClientes=null;
    ultimoVivo=ultimosPedidos=ultimosClientes=0;buscados.clear();
  }
  // Red de seguridad: con avisos, un repaso espaciado; sin avisos, cada 30 segundos.
  function repasar(){
    if(!S.abierto||document.hidden||!navigator.onLine||!ultimosPedidos)return;
    const ahora=Date.now(),vencio=(desde,cada)=>ahora-desde>=cada;
    if(!avisos&&vencio(conectadoEn,REPASO_VIVO))conectar();
    if(vencio(ultimoVivo,avisos?REPASO_VIVO:SIN_AVISOS))cargarVivo();
    if(!enCursoPedidos&&vencio(ultimosPedidos,avisos&&!fallaPedidos?REPASO_PEDIDOS:SIN_AVISOS))leerPedidos();
    if(!enCursoClientes&&vencio(ultimosClientes,fallaClientes?SIN_AVISOS:REPASO_CLIENTES))leerClientes();
  }

  function correspondePedido(p){
    if(p.eliminado_en||p.retiro===true)return false;
    if(!S.paraHoy)return p.estado==='Pendiente';
    return p.fecha_entrega?p.fecha_entrega===S.fecha&&['Pendiente','Despachado'].includes(p.estado):p.estado==='Despachado'&&p.fecha_despacho===S.fecha;
  }
  function aplicarPedido({id,fila}){
    if(fila&&correspondePedido(fila))D.pedidos.set(id,fila);else D.pedidos.delete(id);
  }
  function aplicarFila(tabla,{id,fila}){
    if(fila&&!fila.eliminado_en)D[tabla].set(id,punto(fila));else D[tabla].delete(id);
  }
  function avisoPedido(m){
    if(!S.abierto)return;
    const borrado=m?.eventType==='DELETE'&&m.old?.id,fila=borrado?null:filaDe(m,CAMPOS_PEDIDO);
    if(!borrado&&!fila){clearTimeout(timerPedidos);timerPedidos=setTimeout(leerPedidos,400);return}
    const cambio={id:borrado||fila.id,fila};
    // Si hay una lectura en camino puede traer la versión anterior: se vuelve a aplicar al llegar.
    enCursoPedidos?.push(cambio);
    aplicarPedido(cambio);buscarFaltantes();programarPintado();
  }
  function avisoFila(tabla,campos,m){
    if(!S.abierto)return;
    const borrado=m?.eventType==='DELETE'&&m.old?.id,fila=borrado?null:filaDe(m,campos);
    // Con acceso limitado, la base decide qué clientes corresponden.
    if((!borrado&&!fila)||!verTodos()){programarClientes();return}
    const cambio={tabla,id:borrado||fila.id,fila};
    enCursoClientes?.push(cambio);aplicarFila(tabla,cambio);programarPintado();
  }
  const avisoCliente=m=>avisoFila('clientes',CAMPOS_CLIENTE,m), avisoDestino=m=>avisoFila('destinos',CAMPOS_DESTINO,m);
  function programarClientes(){clearTimeout(timerClientes);timerClientes=setTimeout(leerClientes,1500)}
  function programarPintado(){clearTimeout(timerPintar);timerPintar=setTimeout(()=>{if(S.abierto){armar();refrescar()}},80)}
  // Un pedido puede traer un cliente o una dirección recién creados. Cada uno se busca una sola vez.
  function buscarFaltantes(){
    if(!ultimosClientes||enCursoClientes)return;
    let falta=false;
    for(const p of D.pedidos.values()){
      for(const [id,donde] of [[p.cliente_id,D.clientes],[p.direccion_id,D.destinos]]){
        if(!id||donde.has(id)||buscados.has(id))continue;
        buscados.add(id);falta=true;
      }
    }
    if(falta)programarClientes();
  }

  async function pedidosConsulta(fecha){
    const base=()=>sb.from('pedidos').select(CAMPOS_PEDIDO.join(',')).is('eliminado_en',null).not('retiro','is',true);
    if(!S.paraHoy)return base().eq('estado','Pendiente').range(0,4999);
    const [conFecha,sinFecha]=await Promise.all([
      base().eq('fecha_entrega',fecha).in('estado',['Pendiente','Despachado']).range(0,4999),
      base().is('fecha_entrega',null).eq('estado','Despachado').eq('fecha_despacho',fecha).range(0,4999)
    ]);
    return {error:conFecha.error||sinFecha.error,data:[...(conFecha.data||[]),...(sinFecha.data||[])]};
  }
  async function leerPedidos(){
    if(!S.abierto)return;
    clearTimeout(timerPedidos);
    const gen=++genPedidos,cambios=enCursoPedidos=[];ultimosPedidos=Date.now();
    try{
      const {data,error}=await pedidosConsulta(S.fecha);
      if(error)throw error;
      if(gen!==genPedidos)return;
      D.pedidos=new Map((data||[]).filter(correspondePedido).map(p=>[p.id,p]));
      cambios.forEach(aplicarPedido);enCursoPedidos=null;fallaPedidos=false;
    }catch(e){if(gen!==genPedidos)return;enCursoPedidos=null;fallaPedidos=e||true}
    buscarFaltantes();terminarLectura();
  }
  async function leerClientes(){
    if(!S.abierto)return;
    clearTimeout(timerClientes);
    const gen=++genClientes,cambios=enCursoClientes=[];ultimosClientes=Date.now();
    try{
      const [cli,destinos]=await Promise.all([
        !verTodos()?sb.rpc('marcial_mapa_cartera'):sb.from('clientes').select('id,nombre,direccion,latitud,longitud,ubicacion_pendiente').is('eliminado_en',null).order('nombre').range(0,4999),
        sb.from('cliente_direcciones').select(CAMPOS_DESTINO.join(',')).range(0,4999)
      ]);
      const error=cli.error||destinos.error;if(error)throw error;
      if(gen!==genClientes)return;
      D.clientes=new Map(cli.data.map(c=>[c.id,punto(c)]));
      D.destinos=new Map((destinos.data||[]).map(d=>[d.id,punto(d)]));
      cambios.forEach(c=>aplicarFila(c.tabla,c));enCursoClientes=null;fallaClientes=false;
    }catch(e){if(gen!==genClientes)return;enCursoClientes=null;fallaClientes=e||true}
    buscarFaltantes();terminarLectura();
  }
  function terminarLectura(){
    if(!S.abierto||enCursoPedidos||enCursoClientes)return;
    const e=fallaClientes||fallaPedidos;
    S.aviso=e?{ tipo:'error', texto:navigator.onLine?'No se pudieron cargar las ubicaciones. '+mensaje(e):'Sin conexión: no se pudieron cargar las ubicaciones.', reintentar:true }:null;
    armar();refrescar();
  }
  const cargar=()=>Promise.all([leerClientes(),leerPedidos()]);
  // Cruza lo que está en memoria con el turno elegido. No consulta la base.
  function armar(){
    S.clientes=new Map(D.clientes);
    const porNombre=new Map([...D.clientes.values()].map(c=>[normal(c.nombre),c.id]));
    const usados=new Set([...D.pedidos.values()].map(p=>p.direccion_id));
    for(const d of D.destinos.values()){
      const c=D.clientes.get(d.cliente_id);if(!c||(!d.alias&&!usados.has(d.id)))continue;
      S.clientes.set(d.id,{...d,nombre:c.nombre+' · '+(d.alias||'Otra entrega'),destino:true});
    }
    S.pendientes=new Map();S.entregados=new Map();S.pedidosMapa=new Map();
    for(const p of D.pedidos.values()){
      if(!verTodos()&&p.cliente_id&&!S.clientes.has(p.cliente_id))continue;
      if(S.turno!=='todos'&&(p.turno||'')!==S.turno)continue;
      const id=p.direccion_id?(S.clientes.has(p.direccion_id)?p.direccion_id:null):p.cliente_id&&S.clientes.has(p.cliente_id)?p.cliente_id:porNombre.get(normal(p.cliente));
      if(!id)continue;
      S.pedidosMapa.set(id,(S.pedidosMapa.get(id)||0)+1);
      const m=p.estado==='Despachado'?S.entregados:S.pendientes;m.set(id,(m.get(id)||0)+1);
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
    const guardada = c.destino ? c.direccion : direccion ?? c.direccion, tabla = c.destino ? 'destinos' : 'clientes';
    const poner = datos => { const f = D[tabla].get(id); if (f) D[tabla].set(id, { ...f, ...datos }); armar(); refrescar(); };
    const nuevo = { direccion:guardada, latitud:lat, longitud:lng, ubicacion_pendiente:false };
    poner(nuevo);
    try {
      const { error } = await sb.rpc(c.destino?'cliente_destino_ubicar':'cliente_direccion_ubicar', { p_id: id, p_latitud: lat, p_longitud: lng, p_anterior: antes.direccion, ...(!c.destino?{p_direccion:guardada}:{}) });
      if (error) throw error;
      // Una lectura que haya salido antes de guardar no debe volver al punto anterior.
      poner(nuevo);enCursoClientes?.push({tabla,id,fila:D[tabla].get(id)});
    } catch (error) {
      poner(antes);
      toast(navigator.onLine ? 'No se pudo guardar la ubicación. ' + mensaje(error) : 'Sin conexión: la ubicación no se guardó.');
      return;
    }
    const local=!c.destino&&state.clientes?.find(x=>normal(x.n)===normal(c.nombre));if(local)local.d=guardada;
    toast(`Ubicación de ${c.nombre} guardada`);
  }

  function mensaje(e) {
    const m = String(e?.message || '');
    if (/fetch|network|Load failed/i.test(m)) return 'Revisá la conexión y reintentá.';
    return m || 'Reintentá en unos segundos.';
  }

  function clic(e) {
    const b = e.target.closest('[data-rm]'); if (!b || b.disabled) return;
    const id = b.dataset.id;
    switch (b.dataset.rm) {
      case 'cerrar': goTab(editor()?'reparto':'pedidos'); break;

      case 'ubicar': if(puedePin(S.clientes.get(id)))elegirUbicacion(id); break;
      case 'recargar': cargar();cargarVivo();break;
    }
  }
  function cambio(e){
    const t=e.target;
    if(t.dataset.rm==='rutaViva'){elegida=t.value;mostrarVivo();return}
    if(t.dataset.rm==='pendientes'){S.soloPendientes=t.checked||!permisoMapa('alternar',true);t.checked=S.soloPendientes;refrescar();return}
    if(t.dataset.rm==='hoy'){S.paraHoy=t.checked;S.fecha=hoyArg();leerPedidos()}
    if(t.dataset.rm==='turno'){S.turno=t.value;armar();refrescar()}
  }
  // ── Mapa ────────────────────────────────────────────────────────────
  // Un pedido pendiente manda sobre uno ya despachado del mismo cliente.
  const estadoCliente = id => S.pendientes.has(id) ? 'pendiente' : S.entregados.has(id) ? 'entregado' : 'libre';
  function iconoMarcador(c) {
    return pinEstado(estadoCliente(c.id),0);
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
      if(S.soloPendientes&&!S.pedidosMapa.has(c.id))continue;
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
      m.setZIndexOffset(S.pendientes.has(c.id) ? 600 : S.entregados.has(c.id) ? 400 : 0);
    }
    for (const [id, m] of marcadores) if (!visibles.has(id)) { capa.removeLayer(m); marcadores.delete(id); }
  }
  function tooltip(id) {
    const c = S.clientes.get(id); if (!c) return '';
    const p = S.pendientes.get(id), d = S.entregados.get(id);
    const chips = c.extra?'<span class="rm-chip">Parada extra</span>':[p ? `<span class="rm-chip rm-chip-pendiente">${p} pedido${p > 1 ? 's' : ''} en reparto</span>` : '',
      d ? `<span class="rm-chip rm-chip-entregado">✓ ${d} despachado${d > 1 ? 's' : ''}</span>` : ''].join('') || `<span class="rm-chip">${S.pedidosMapa.has(id)?'Pedido pendiente':'Sin pedidos con estos filtros'}</span>`;
    return `<div class="rm-tip-cab"><b>${esc(c.nombre)}</b></div>
      <div class="rm-tip-dir">${icono('map-pin')}<span>${esc(c.direccion || 'Sin dirección cargada')}</span></div>
      <div class="rm-tip-chips">${chips}</div>
      `; 
  }
  function clicMarcador(id){marcadores.get(id)?.openTooltip()}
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
  function distanciaRecta(p) {
    let d = 0; const rad = x => x * Math.PI / 180;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i], dLat = rad(b.latitud - a.latitud), dLng = rad(b.longitud - a.longitud);
      const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.latitud)) * Math.cos(rad(b.latitud)) * Math.sin(dLng / 2) ** 2;
      d += 2 * 6371000 * Math.asin(Math.sqrt(h));
    }
    return d;
  }

  function refrescar(){pintarPanel();actualizarMarcadores()}
  function pintarPanel(){pintarAviso();pintarSin();pintarUbicando()}
  function pintarAviso() {
    const r = $('rm-raiz')?.querySelector('.rm-aviso'); if (!r) return;
    const a = S.aviso;
    r.innerHTML = !a ? '' : `<div class="rm-msg rm-msg-${a.tipo}" role="${a.tipo === 'error' ? 'alert' : 'status'}">${esc(a.texto)}
      ${a.reintentar ? '<button type="button" data-rm="recargar">Reintentar</button>' : ''}</div>`;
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
  function planificar(){if(puedePlanificar())goTab('reparto')}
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
        const n=numeros[0]||0, listo=grupo.every(p=>['Entregado','Realizada'].includes(p.resultado)),pin=listo?pinEstado('entregado',0):pinEstado('pendiente',n);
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
      const ids=seleccion.filter(k=>coordenadas.has(k)),listos=new Set(pedidos.filter(p=>['Entregado','Realizada'].includes(p.resultado)).map(p=>p.pedido));
      dibujar(ids.length?[deposito,...ids.map(k=>coordenadas.get(k)),deposito]:[],ids.map(k=>listos.has(k)));
    }
    return {actualizar:dibujarPedidos,ajustar,remove(){cerrado=true;obs.disconnect();m.remove()}};
  }
  window.RepartoMapa = Object.freeze({ recorrido,pinEstado,entradaPin,mapaDePedidos, origen:DEPOSITO,optimizarSalida:async paradas=>{if(!puedePlanificar()||!permisoMapa("optimizar")||!permisoMapa("orden"))throw Error("Sin permiso para optimizar"); const r=await matrizViaje([DEPOSITO,...paradas]);return {orden:ordenOptimo(r.costo).slice(1),calles:r.calles}}, transito, horaTransito, planificar, puedePlanificar, abrir, cerrar, puede, acceso, cargarLeaflet, abierto: () => S.abierto });
})();
