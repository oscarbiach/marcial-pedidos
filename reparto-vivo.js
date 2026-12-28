/* Cola de preparación compartida. La base confirma cada movimiento; nunca despacha. */
(function () {
  'use strict';
  const pedir = window.RepartoRed.pedir;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const etapas = { pendiente: 'Sin enviar', por_preparar: 'Por preparar', preparando: 'Preparando', listo: 'Listos' };
  const icono = nombre => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="marca/iconos.svg#i-${nombre}"/></svg>`;
  const S = { filas: new Map(), canal: null, timer: null, debounce: null, loading: false,
    again: false, ready: false, live: false, error: '', busy: new Set(), usuario: '', generation: 0, revision:0 };
  const mateo = () => state.who === 'Mateo';
  const envia = () => v4()? !mateo()&&habilita('retirar') : ['Oscar','Thiago','Joaquin','PASILLO'].includes(state.who);
  // Solo enviar desde Pedidos. No convierte a quien envía en operador del tablero.
  const puedeEnviar = () => window.PuestosMarcial?.valor('_panel_v2')===true
    ? window.PuestosMarcial.envio() : envia()&&window.PuestosMarcial?.permite('reparto.enviar')!==false;
  const v4=()=>window.PuestosMarcial?.valor('_permisos_v4')===true;
  const habilita=k=>PuestosMarcial.accion('reparto.'+k);
  const enIpad = () => window.ViajesMarcial?.esTablet?.() ?? (/iPad/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
  const etapa = id => S.filas.get(id)?.etapa || 'pendiente';
  const elegible = p => p.estado === 'Pendiente' && !p.retiro && !p.enCola && !p.errorCola && !p.eliminado_en;
  // Las hojas anteriores se conservan como historial. La operación física se hace en el iPad.
  const estilos = document.createElement('style');
  estilos.textContent = `
    #rc-raiz [data-rc="cerrar"] {
      background: #fff1f2; color: #be123c; border-color: #fecdd3;
    }
    #rc-raiz [data-rc="cerrar"] { min-height: 44px; min-width: 44px; font-weight: 800; }
    body.rv-lectura #rc-raiz [data-rc="editar"] {display:none!important}
  `;
  document.head.appendChild(estilos);
  function acceso() {
    document.body.classList.toggle('rv-lectura', !enIpad());
    window.RepartoMapa?.acceso();
    document.body.classList.toggle('usuario-mateo', mateo());
    if(mateo()&&!$('rv-mateo-progress')){
      const header=document.querySelector('#appShell>header'),progress=document.createElement('div'),refresh=document.createElement('button'),nav=document.createElement('button');
      progress.id='rv-mateo-progress';progress.className='rv';progress.textContent='Reparto';header.prepend(progress);
      refresh.id='rv-mateo-refresh';refresh.innerHTML='↻';refresh.setAttribute('aria-label','Actualizar');refresh.title='Actualizar';
      refresh.addEventListener('click',()=>activeTab==='reparto'?reanudar():reload());header.insertBefore(refresh,$('whoBtn'));
      nav.id='rv-mateo-nav';nav.addEventListener('click',()=>goTab(activeTab==='reparto'?'pedidos':'reparto'));header.insertBefore(nav,refresh);
    }
    if (S.usuario !== state.who) {
      detener(); S.usuario = state.who; S.ready = false;
      S.filas.clear(); S.busy.clear(); S.error = '';
      if (window.Preparacion) Preparacion.cerrar(false);
      if (window.RepartoControl) RepartoControl.cerrar(true);
      window.RepartoMapa?.cerrar();
      if (mateo()) { activeTab = 'reparto'; repSel = []; }
    }
    navegacion();
  }
  function navegacion() {
    barraPlan();
    if(state.pin && tabViva() && (S.canal || envia() || puedeEnviar())){
      if(!S.canal) iniciar();
      else if(activeTab !== S.tabAnterior) reanudar();
    }
    S.tabAnterior=activeTab;
    const nav=$('rv-mateo-nav');if(!nav||!mateo())return;
    const reparto=activeTab==='reparto',destino=reparto?'Pedidos':'Reparto';
    nav.innerHTML=icono(reparto?'shopping-cart':'truck');
    nav.title='Ir a '+destino;nav.setAttribute('aria-label',nav.title);
    nav.setAttribute('aria-controls','tab-'+destino.toLowerCase());
  }
  function detener() {
    marcados.clear();titular='';S.generation++;
    const canal = S.canal;
    S.canal = null; S.live = false; S.loading = false; S.again = false;
    S.tabAnterior = ''; S.intentos = 0; S.lecturaSimple = false; S.ultimoIntento = 0; S.dirty = false;
    cancelAnimationFrame(S.encolado); S.encolado = null;
    clearInterval(S.timer); clearTimeout(S.debounce);
    clearTimeout(S.reintento); S.reintento = S.debounce = null;
    if (canal) sb.removeChannel(canal);

    window.ViajesMarcial?.cerrar();
  }
  function repintar() {
    if (document.hidden || !state.pin) return;
    actualizarAccionesPedidos();
    
  }
  // Agrupar ráfagas sin postergar indefinidamente una lectura cuando hay actividad continua.
  function programar() {
    if (!state.pin || document.hidden || S.debounce) return;
    if (S.loading || S.busy.size) { S.again = true; return; }
    S.debounce = setTimeout(() => { S.debounce = null; cargar(); }, window.ViajesMarcial?.emergencia?.()?900:45);
  }
  const tabViva = () => activeTab === 'reparto' || (activeTab === 'pedidos' && (envia() || puedeEnviar()));
  function reanudar() {
    if (!state.pin || document.hidden || !S.canal || !tabViva()) return;
    if (!S.live && !S.reintento && navigator.onLine && S.intentos > 0) reconectar();
    programar();
    window.ViajesMarcial?.invalidar?.();
  }
  // El aviso trae la fila completa: si se pudo aplicar, no hace falta volver a leer toda la cola.
  function aplicarCambio(tabla, cambio) {
    if (!S.ready || S.busy.size || S.error || document.hidden || !tabViva()) return false;
    const baja = cambio.eventType === 'DELETE', fila = baja ? cambio.old : cambio.new;
    if (!fila) return false;
    if (tabla === 'prep_cola' && fila.pedido_id != null) {
      const previa = S.filas.get(fila.pedido_id);
      if (!baja && !fila.etapa) return false;
      if (!baja && Number(fila.version) < Number(previa?.version || 0)) return true;
      if (baja) S.filas.delete(fila.pedido_id);
      else S.filas.set(fila.pedido_id, fila);
    } else return false;
    if (S.loading) S.revision++;
    if (!S.encolado) S.encolado = requestAnimationFrame(() => { S.encolado = null; repintar(); });
    return true;
  }
  function reconectar() {
    clearTimeout(S.reintento); S.reintento = null;
    if (!state.pin || !S.canal || S.live || document.hidden || !navigator.onLine) return;
    const anterior = S.canal;
    S.canal = null;
    sb.removeChannel(anterior);
    conectar();
  }
  function conectar() {
    S.conectandoDesde = Date.now();
    const canal = S.canal = sb.channel('reparto-vivo-' + Date.now());
    const vigente = () => canal === S.canal && !!state.pin;
    // El esquema privado sólo emite una señal sin información del pedido.
    canal.on('postgres_changes', {event: '*', schema: 'public', table: 'reparto_pulso'}, () => {
      if (vigente() && !document.hidden && tabViva()) window.ViajesMarcial?.invalidar?.();
    });
    for (const table of ['prep_cola','pedidos','pedido_items','prep_items','prep_pedidos','prep_productos']) {
      canal.on('postgres_changes', {event: '*', schema: 'public', table}, cambio => {
        if (!vigente() || document.hidden) return;
        if (tabViva()) {
          if (table === 'prep_cola') {
            if (!aplicarCambio(table, cambio)) programar();
          }
          if (activeTab==='reparto'||table==='prep_cola'||table==='pedidos') window.ViajesMarcial?.invalidar?.();
        }
        window.Preparacion?.refrescar(table, cambio);
        window.RepartoControl?.refrescar(table, cambio);
        if (table === 'prep_items') window.RetiroExpress?.refrescar();
      });
    }
    // SUBSCRIBED confirma el canal, no la suscripción de PostgreSQL.
    // Una tabla fuera de la publicación invalida todo el grupo.
    function estadoDatos(ok) {
      if (!vigente()) return;
      if (ok && !S.live) window.ArmadoPedido?.refrescar(); // Pudo cambiar algo durante el corte.
      if (ok && !S.live) window.RepartoControl?.refrescar(); // Pudo cambiar algo durante el corte.
      S.live = ok;
      if (ok) {
        clearTimeout(S.reintento); S.reintento = null; S.intentos = 0;
        reanudar();
      } else if (!S.reintento) {
        const espera = Math.min(30000, 2000 * 2 ** Math.min(S.intentos++, 4));
        S.reintento = setTimeout(reconectar, espera + Math.random() * 1000);
      }
    }
    canal.on('system', {}, mensaje => {
      if (mensaje.extension === 'postgres_changes') estadoDatos(mensaje.status === 'ok');
    });
    canal.subscribe(status => {
      if (status !== 'SUBSCRIBED') estadoDatos(false);
    });
  }
  function iniciar() {
    if (!state.pin || S.canal) return;
    S.intentos = 0;
    conectar();
    window.ViajesMarcial?.actualizarEstados();
    // Respaldo ante eventos perdidos. Una sola consulta por ciclo y ninguna en segundo plano.
    S.timer = setInterval(() => {
      if (!state.pin || document.hidden || !tabViva()) return;
      if (!S.live && !S.reintento && Date.now()-S.conectandoDesde>15000) reconectar();
      // Si la última lectura falló, no esperar un minuto para reintentar.
      const alDia=S.ready&&!S.error;
      const intervalo=window.ViajesMarcial?.emergencia?.() ? (S.live&&alDia?60000:15000) : (S.live?(alDia?60000:15000):8000);
      if (navigator.onLine && !S.loading && !S.busy.size && Date.now() - (S.ultimoIntento || 0) >= intervalo) cargar();
    }, 4000);
    cargar();
  }
  const unaFila = v => Array.isArray(v) ? v[0] : v;
  const camposCola = 'id,prep_cola(pedido_id,etapa,version,enviado_en)';
  // Los productos y el avance se leen juntos en marcial_viajes.
  async function leerPagina(desde,generation){
    const leer=campos=>pedir(sb.from('pedidos').select(campos).eq('estado','Pendiente').is('eliminado_en',null).or('retiro.eq.false,retiro.is.null').order('id').range(desde,desde+499));
    if(!S.lecturaSimple){
      const r=await leer(camposCola);
      // Solo dividir la consulta cuando falta la relación en el esquema.
      // Ante saturación, dividirla genera más lecturas y deja el modo lento activo.
      if(generation!==S.generation || !navigator.onLine || !['PGRST200','PGRST201'].includes(r.error?.code))return r;
    }
    const r=await leer('id');if(r.error||generation!==S.generation)return r;
    const ids=r.data.map(t=>t.id),filas=new Map();
    for(let i=0;i<ids.length;i+=75){
      const q=await pedir(sb.from('prep_cola').select('pedido_id,etapa,version,enviado_en').in('pedido_id',ids.slice(i,i+75)));
      if(q.error||generation!==S.generation)return q;
      for(const fila of q.data||[])filas.set(fila.pedido_id,fila);
    }
    for(const p of r.data)p.prep_cola=filas.get(p.id);
    S.lecturaSimple=true;return r
  }
  async function cargar() {
    if (!state.pin || document.hidden) return;
    if (S.loading || S.busy.size) { S.again = true; return; }
    clearTimeout(S.debounce); S.debounce = null;
    S.ultimoIntento = Date.now();
    S.loading = true; S.again = false;
    const generation = S.generation, revision = S.revision;
    try {
      // Las relaciones por PK/FK dan una foto consistente del pedido, la cola y sus productos.
      // Solo se piden campos visibles. Las fotos se cargan bajo demanda en el detalle.
      const filas = new Map();
      for (let desde = 0; ; desde += 500) {
        const {data,error} = await leerPagina(desde,generation);
        if (generation !== S.generation) return;
        if (revision !== S.revision) { S.again = true; return; }
        if (error) throw error;
        for (const row of data || []) {
          const fila = unaFila(row.prep_cola);
          if (fila) filas.set(row.id, fila);
        }
        if (!data || data.length < 500) break;
      }
      S.filas = filas;
      S.ready = true; S.error = ''; S.ultimoIntento = Date.now();
    } catch (e) {
      if (generation !== S.generation) return;
      if (revision === S.revision) S.error = 'No se pudo sincronizar. Revisá la conexión y reintentá.';
      else S.again = true;
    } finally {
      if (generation === S.generation) {
        S.loading = false;
        actualizarAccionesPedidos(); 
        if (S.again) { S.again = false; programar(); }
      }
    }
  }
  function montar(){
    acceso();
    const panel=$('tab-reparto');
    if(!panel||activeTab!=='reparto')return;
    document.body.classList.add('reparto-vivo');
    if(!S.canal)iniciar();
    if($('rv-mateo-progress'))$('rv-mateo-progress').textContent='Reparto';
    window.ViajesMarcial?.montar(panel)
  }
  const marcados=new Set();let titular='';
  function puedePlan(){return !!state.pin&&window.ViajesMarcial?.puedeArmar()&&PuestosMarcial.accion('mapa.guardar')&&PuestosMarcial.accion('reparto.enviar')&&PuestosMarcial.visibleTab('reparto')!==false}
  function barraPlan(){
    if(titular!==state.who||!state.pin){marcados.clear();titular=state.who}
    const b=$('planPedidos');if(!b)return;
    b.hidden=!puedePlan()||despActivo;
    b.textContent=marcados.size?'Ver mapa · '+marcados.size:'Armar reparto'
  }
  function planificar(){
    barraPlan();
    if(!puedePlan())return;
    const ids=[...marcados];marcados.clear();actualizarAccionesPedidos();
    ViajesMarcial.desdePedidos(ids)
  }
  const textoEnvio=id=>esc(window.ViajesMarcial?.estado(id)||(marcados.has(id)?'✓ En selección':'+ Ruta'));
  function botonPedido(p){
    if(!puedePlan()||!elegible(p)||despActivo)return '';
    return '<button type="button" class="rv-sumar" onmousedown="event.stopPropagation()" data-envio-pedido="'+esc(p.id)+'" aria-pressed="'+marcados.has(p.id)+'" onclick="event.stopPropagation();RepartoVivo.accionPedido(this)">'+textoEnvio(p.id)+'</button>'
  }
  function actualizarAccionesPedidos(){
    barraPlan();if(activeTab!=='pedidos')return;
    const habilitado=puedePlan();
    $('pedidosList')?.querySelectorAll('[data-envio-pedido]').forEach(b=>{
      const id=b.dataset.envioPedido,asignado=window.ViajesMarcial?.estado(id);
      if(asignado)marcados.delete(id);
      const html=textoEnvio(id);if(b.innerHTML!==html)b.innerHTML=html;
      b.hidden=!habilitado;b.setAttribute('aria-pressed',String(marcados.has(id)));
      b.closest('[data-pid]')?.classList.toggle('cal-enviado',!!asignado)
    });barraPlan()
  }
  function accionPedido(b){
    barraPlan();
    if(!puedePlan()||activeTab!=='pedidos'||despActivo)return;
    const id=b.dataset.envioPedido,p=state.pedidos.find(p=>p.id===id);if(!p||!elegible(p))return;
    if(ViajesMarcial.estado(id))return ViajesMarcial.verEnTablero(id,p.fechaEntrega);
    if(marcados.has(id))marcados.delete(id);else marcados.add(id);
    actualizarAccionesPedidos()
  }
  window.addEventListener('marcial-permisos',actualizarAccionesPedidos);
  async function mover(id, to, despacho=false) {
    if(window.ViajesMarcial?.estado(id))return false;
    const accion=to==='pendiente'?'retirar':to==='listo'?'listo':etapa(id)==='pendiente'?'enviar':etapa(id)==='listo'?'volver':'mover';
    if(window.PuestosMarcial?.permite('reparto.'+accion)===false){toast('Tu puesto no permite mover pedidos.');return;}
    const de = etapa(id), fila = S.filas.get(id);
    const generation = S.generation;
    const permitido=despacho ? ((puedeEnviar()&&de==='pendiente'&&to==='preparando')||(envia()&&de!=='pendiente'&&to==='pendiente')) : false;
    if (!permitido || S.busy.has(id) || !S.ready || S.error) return;
    if (!navigator.onLine) { toast('Sin conexión. El pedido no se movió.'); return; }
    S.revision++; S.busy.add(id); actualizarAccionesPedidos();
    try {
      const {data,error} = await pedir(accion==='enviar'&&window.PuestosMarcial?.valor('_panel_v2')===true ? sb.rpc('marcial_enviar_reparto',{p_id:id,p_version:fila?.version||0}) : sb.rpc('prep_mover',{p_id:id,p_etapa:to,p_version:fila?.version || 0,p_quien:state.who}));
      if (error) throw error;
      if (generation !== S.generation) return;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error('No llegó la confirmación. Actualizá antes de reintentar.');
      S.revision++; S.filas.set(id,row);
      toast(to==='pendiente'?'Se sacó del reparto. El pedido sigue en Pedidos.':'Pedido en '+etapas[to].toLowerCase());
      return true;
    } catch (e) { if(generation===S.generation){if(e.code==='REPARTO_TIMEOUT')S.error='Verificando el estado del pedido…';toast(e.message || 'No se pudo mover el pedido.');} }
    finally { if (generation === S.generation) { S.busy.delete(id); actualizarAccionesPedidos(); window.ViajesMarcial?.invalidar(); cargar(); } }
  }
  function volver(){if(activeTab!=='reparto')goTab('reparto');else window.ViajesMarcial?.volverLista?.()}
  window.addEventListener('online', reanudar);
  window.addEventListener('pageshow',reanudar);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)reanudar()});
  window.RepartoVivo={enVivo:()=>S.live&&tabViva(),barraPlan,planificar,quitarLibre:id=>mover(id,'pendiente',true),etapa,envia,botonPedido,accionPedido,montar,acceso,navegacion,volver,refrescar:programar,repintar,activo:()=>true,detener};
})();