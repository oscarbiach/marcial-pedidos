/* Cola de preparación compartida. La base confirma cada movimiento; nunca despacha. */
(function () {
  'use strict';
  const pedir = window.RepartoRed.pedir;
  const $ = id => document.getElementById(id);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const etapas = { pendiente: 'Sin enviar', por_preparar: 'Por preparar', preparando: 'Preparando', listo: 'Listos' };
  const siguiente = { pendiente: 'por_preparar', por_preparar: 'preparando', preparando: 'listo' };
  const anterior = { por_preparar: 'pendiente', preparando: 'por_preparar', listo: 'preparando' };
  const accion = { pendiente: 'Enviar a preparar', por_preparar:'Empezar preparación', preparando: 'Marcar listo' };
  const icono = nombre => `<svg viewBox="0 0 24 24" aria-hidden="true"><use href="marca/iconos.svg#i-${nombre}"/></svg>`;
  const cantidadTarjeta = it => repCantidad(it).replace(/(\d)u\b/g,'$1 un.');
  const S = { filas: new Map(), pedidos: [], canal: null, timer: null, debounce: null, loading: false,
    again: false, ready: false, live: false, error: '', busy: new Set(), legacy: false, drag: null, dirty: false, usuario: '', generation: 0, revision:0,
    items: new Map(), dias: new Map(), diaActual: '', busqueda:'', turno:'todos' };
  const visibleParaUsuario = p => mateo() ? etapa(p.id)!=='pendiente' : envia()||S.turno==='todos'||Turnos.clave(p)===S.turno;
  function pedidosVisibles() {
    const {tarde} = horarioReparto();
    return S.pedidos.filter(p => repTurnoVisible(p,tarde) && visibleParaUsuario(p));
  }
  let cambioTurno;
  function programarCambioTurno() {
    clearTimeout(cambioTurno);
    cambioTurno = setTimeout(() => {
      if (activeTab === 'reparto') renderReparto();
    }, horarioReparto().espera);
  }
  const mateo = () => state.who === 'Mateo';
  const envia = () => v4()? !mateo()&&habilita('retirar') : ['Oscar','Thiago','Joaquin','PASILLO'].includes(state.who);
  // Solo enviar desde Pedidos. No convierte a quien envía en operador del tablero.
  const puedeEnviar = () => window.PuestosMarcial?.valor('_panel_v2')===true
    ? window.PuestosMarcial.envio() : envia()&&window.PuestosMarcial?.permite('reparto.enviar')!==false;
  const v4=()=>window.PuestosMarcial?.valor('_permisos_v4')===true;
  const habilita=k=>PuestosMarcial.accion('reparto.'+k);
  const opera = () => v4()?['mover','listo','volver','armado'].some(habilita):envia()||mateo();
  const soloFotos=()=>v4()&&!habilita('armado')&&(habilita('foto')||habilita('quitar_foto')||habilita('ver_foto'));
  const remito=p=>v4()?puedeMarcarRemito(p.remitoHecho):['Oscar','Joaquin'].includes(state.who);
  const etapa = id => S.filas.get(id)?.etapa || 'pendiente';
  const elegible = p => p.estado === 'Pendiente' && !p.retiro && !p.enCola && !p.errorCola && !p.eliminado_en;
  const permiso = (de, a) => opera() && (siguiente[de] === a || anterior[de] === a) &&
    de !== 'pendiente' && a !== 'pendiente' && a !== 'por_preparar' &&
    (!v4()||habilita(a==='listo'?'listo':de==='listo'?'volver':'mover'));
  const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function acceso() {
    window.RepartoMapa?.acceso();
    document.body.classList.toggle('usuario-mateo', mateo());
    if(mateo()&&!$('rv-mateo-progress')){
      const header=document.querySelector('#appShell>header'),progress=document.createElement('div'),refresh=document.createElement('button'),nav=document.createElement('button');
      progress.id='rv-mateo-progress';progress.className='rv';progress.addEventListener('click',clic);header.prepend(progress);
      refresh.id='rv-mateo-refresh';refresh.innerHTML='↻';refresh.setAttribute('aria-label','Actualizar');refresh.title='Actualizar';
      refresh.addEventListener('click',()=>activeTab==='reparto'?cargar():reload());header.insertBefore(refresh,$('whoBtn'));
      nav.id='rv-mateo-nav';nav.addEventListener('click',()=>goTab(activeTab==='reparto'?'pedidos':'reparto'));header.insertBefore(nav,refresh);
    }
    if (S.usuario !== state.who) {
      detener(); S.usuario = state.who; S.legacy = false; S.ready = false;
      S.filas.clear(); S.pedidos = []; S.busy.clear(); S.error = '';
      S.dias.clear(); S.busqueda=''; S.turno='todos';
      if (window.Preparacion) Preparacion.cerrar(false);
      if (window.RepartoControl) RepartoControl.cerrar(true);
      window.RepartoMapa?.cerrar();
      if (mateo()) { activeTab = 'reparto'; repSel = []; }
    }
    navegacion();
  }
  function navegacion() {
    if((envia()||puedeEnviar()) && state.pin && ['pedidos','reparto'].includes(activeTab)){
      if(!S.canal) iniciar();
      else if(activeTab==='reparto' && S.tabAnterior!=='reparto') programar();
    }
    S.tabAnterior=activeTab;
    const nav=$('rv-mateo-nav');if(!nav||!mateo())return;
    const reparto=activeTab==='reparto',destino=reparto?'Pedidos':'Reparto';
    nav.innerHTML=icono(reparto?'shopping-cart':'truck');
    nav.title='Ir a '+destino;nav.setAttribute('aria-label',nav.title);
    nav.setAttribute('aria-controls','tab-'+destino.toLowerCase());
  }
  function detener() {window.ViajesMarcial?.cerrar();
    cancel();
    S.generation++;
    if (S.canal) sb.removeChannel(S.canal);
    S.canal = null; S.live = false;
    clearInterval(S.timer); clearTimeout(S.debounce); clearTimeout(cambioTurno);
  }
  function programar() {
    clearTimeout(S.debounce);
    S.debounce = setTimeout(() => cargar(), 120);
  }
  function iniciar() { window.ViajesMarcial?.actualizarEstados();
    if (!state.pin || S.canal) return;
    S.canal = sb.channel('reparto-vivo-' + Date.now());
    ['prep_cola','pedidos','pedido_items','prep_items','prep_pedidos','prep_productos'].forEach(table => {
      S.canal.on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        if(!envia() || activeTab==='reparto' || (activeTab==='pedidos' && ['prep_cola','pedidos'].includes(table))) programar();
        if (window.Preparacion) Preparacion.refrescar();
        if (window.RepartoControl) RepartoControl.refrescar();
        if(table==='prep_items')window.RetiroExpress?.refrescar();
      });
    });
    S.canal.subscribe(status => {
      S.live = status === 'SUBSCRIBED';
      if (S.live) programar();
      pintar();
    });
    // Recuperación ante cortes/eventos perdidos; no es la vía principal de actualización.
    S.timer = setInterval(() => { if (!document.hidden && (activeTab === 'reparto'||((envia()||puedeEnviar())&&activeTab==='pedidos'))) cargar(); }, 15000);
    cargar();
  }
  async function cargar() {
    if (!state.pin || document.hidden) return;
    if (S.loading || S.busy.size) { S.again = true; return; }
    S.loading = true;
    const generation = S.generation, revision = S.revision;
    try {
      // Paginar evita el límite de 1000 de PostgREST. La cola se consulta solo para pedidos vigentes.
      const pedidos = [];
      const resumen = (envia()||puedeEnviar()) && activeTab==='pedidos';
      const campos = resumen ? 'id' : 'id,fecha,quien,cliente,fecha_entrega,turno,direccion,notas,estado,fecha_despacho,retiro,remito_hecho,remito_hecho_en,eliminado_en,pedido_items(id,producto,cantidad,fetear,sin_cuero,en_unidades,medida,orden,cantidad_entregada,motivo_faltante,detalle_faltante)';
      for (let desde = 0; ; desde += 500) {
        const {data,error} = await pedir(sb.from('pedidos').select(campos).eq('estado','Pendiente').is('eliminado_en',null).or('retiro.eq.false,retiro.is.null').order('id').range(desde,desde+499));
        if (error) throw error;
        pedidos.push(...(data || []));
        if (!data || data.length < 500) break;
      }
      const ids = pedidos.map(p => p.id), consultas = [];
      for (let i=0;i<ids.length;i+=75) consultas.push(sb.from('prep_cola').select('*').in('pedido_id',ids.slice(i,i+75)));
      // Aun sin pedidos verificamos la disponibilidad del esquema.
      if (!consultas.length) consultas.push(sb.from('prep_cola').select('*').limit(0));
      const colas = await Promise.all(consultas.map(q=>pedir(q)));
      for (const result of colas) if (result.error) throw result.error;
      const filas=new Map(colas.flatMap(r=>r.data||[]).map(r=>[r.pedido_id,r]));
      const itemIds=resumen ? [] : pedidos.filter(p=>['preparando','listo'].includes(filas.get(p.id)?.etapa))
        .flatMap(p=>(p.pedido_items||[]).map(i=>i.id)),detalles=[];
      for(let i=0;i<itemIds.length;i+=150){const r=await pedir(sb.from('prep_items').select('*').in('item_id',itemIds.slice(i,i+150)));if(r.error)throw r.error;detalles.push(...(r.data||[]));}
      if (generation !== S.generation || revision !== S.revision || (resumen && activeTab==='reparto')) { S.again=true; return; }
      S.filas=filas;
      if(!resumen){
        S.items=new Map(detalles.map(x=>[x.item_id,x]));
        S.pedidos=pedidos.map(mapPedido_).filter(elegible);
      }
      S.ready = true; S.error = '';
    } catch (e) {
      if (generation === S.generation && revision === S.revision) S.error = 'No se pudo sincronizar. Revisá la conexión y reintentá.';
      else S.again=true;
    } finally {
      S.loading = false;
      actualizarAccionesPedidos();pintar();
      if (S.again) { S.again = false; programar(); }
    }
  }
  function montar() {
    acceso();
    const panel = $('tab-reparto');
    if (!panel) return;
    if(window.ViajesMarcial){
      document.body.classList.toggle('reparto-vivo',activeTab==='reparto'&&!S.legacy);
      $('repClasico').hidden=!S.legacy;
      if($('rv-mateo-progress'))$('rv-mateo-progress').textContent='Reparto';
      if(activeTab==='reparto'&&!S.legacy){if(!S.canal)iniciar();window.ViajesMarcial.montar(panel)}
      if($('vj'))$('vj').hidden=S.legacy;
      return;
    }
    let root = $('rv-raiz');
    if (!root) {
      root = document.createElement('section'); root.id = 'rv-raiz'; root.className = 'rv';
      panel.prepend(root);
      root.addEventListener('click', clic);
      root.addEventListener('input',e=>{if(e.target.dataset.rv!=='buscar')return;const pos=e.target.selectionStart;S.busqueda=e.target.value;pintar();const input=root.querySelector('[data-rv="buscar"]');input?.focus({preventScroll:true});if(input?.type==='text')input.setSelectionRange(pos,pos);});
      root.addEventListener('keydown', e => {
        if (!e.target.matches('.rv-card')) return;
        const id=e.target.dataset.id, de=etapa(id);
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); abrirArmado(id); }
        const to=e.key==='ArrowRight'?siguiente[de]:e.key==='ArrowLeft'?anterior[de]:null;
        if(to&&permiso(de,to)){e.preventDefault();mover(id,to);}
      });
      root.addEventListener('pointerdown', down);
      root.addEventListener('dragstart', e => { if(e.target.closest('.rv-card'))e.preventDefault(); });
      document.addEventListener('pointermove', move);
      document.addEventListener('pointerup', up);
      document.addEventListener('pointercancel', cancel);
      root.addEventListener('lostpointercapture', cancel);
    }
    document.body.classList.toggle('reparto-vivo', activeTab === 'reparto' && !S.legacy);
    $('repClasico').hidden = mateo() || !S.legacy;
    root.hidden = S.legacy && !mateo();
    if (root.hidden || activeTab !== 'reparto') cancel();
    if (activeTab === 'reparto') { programarCambioTurno(); iniciar(); pintar(); }
  }
  function productoTarjeta(it,e) {
    const x=['preparando','listo'].includes(e)?S.items.get(it.id)||{}:{};
    const enviado=x.enviado==null?null:Number(x.enviado),faltan=x.falta&&enviado!==null?Math.max(0,Number(it.qty)-enviado-(Number(x.sustituye)||0)):0;
    const sinStock=x.falta&&enviado===0&&!x.sustituto;
    const avisos=[];
    if(sinStock)avisos.push('Sin disponibilidad');
    else if(faltan>0)avisos.push('Faltan '+cantidadTarjeta({...it,qty:faltan}));
    else if(x.falta&&enviado===null)avisos.push('Faltante por detallar');
    if(x.sustituto)avisos.push('Sustituto: '+x.sustituto+' · '+x.sustituto_cantidad+' '+(x.sustituto_medida||'un.'));
    return `<li class="${avisos.length?'rv-product-alert':x.separado?'rv-product-done':''}"><span class="${sinStock?'rv-product-unavailable':''}"><b>${esc(cantidadTarjeta(it))}</b> ${esc(it.prod)}${repTagsTexto(it)?` <em>${esc(repTagsTexto(it))}</em>`:''}</span>${avisos.map(t=>`<span class="rv-product-status">${esc(t)}</span>`).join('')}</li>`;
  }
  function tarjeta(p) {
    const e = etapa(p.id), busy = S.busy.has(p.id), next = siguiente[e];
    const fecha = etiquetaFecha(p.fechaEntrega);
    const abre=(opera()||soloFotos())&&['preparando','listo'].includes(e) || (mateo()&&e==='por_preparar');
    const remitoEditable=['preparando','listo'].includes(e)&&remito(p);
    return `<article class="rv-card${!navigator.onLine||S.error||busy?' rv-no-drag':''}" tabindex="0" data-id="${esc(p.id)}" data-etapa="${e}" aria-label="${esc(p.cliente)} · ${etapas[e]}${abre?' · Tocar para ver el pedido':''}" aria-keyshortcuts="ArrowLeft ArrowRight${abre?' Enter Space':''}" aria-busy="${busy}">
      ${envia()?`<button type="button" class="rv-quitar" data-rv="quitar" data-id="${esc(p.id)}" title="Sacar del reparto" aria-label="Sacar del reparto a ${esc(p.cliente)}" ${busy||!S.ready||S.error?'disabled':''}>${icono('x')}</button>`:''}
      ${!mateo()?`<div class="rv-card-top"><span>${esc(fecha)}</span><span>${esc(p.quien || '')}</span></div>`:''}
      <h3>${esc(p.cliente)}</h3>${window.ViajesMarcial?.estado(p.id)?`<button data-rv="viajes">${esc(window.ViajesMarcial.estado(p.id))} · Viajes</button>`:""}${e==='listo'&&p.remitoHecho&&!remitoEditable?'<div class="rv-remito-done">✓ Remito hecho</div>':''}
      ${!envia()||e==='listo'?'':Turnos.selector(p,busy||!S.ready||!!S.error)}
      <p class="rv-dir">${esc(p.direccion || 'Sin dirección')}</p>
      <ul>${p.items.map(it=>productoTarjeta(it,e)).join('')}</ul>
      ${p.notas ? `<p class="rv-note ${esReposicion(p)?'nota-reposicion':''}">${esc(p.notas)}</p>` : ''}
      ${(v4()?!mateo()&&PuestosMarcial.accion('pedido.editar'):envia())&&e!=='pendiente'?`<button data-rv="editar" data-id="${esc(p.id)}">Editar pedido</button>`:''}
      ${abre&&soloFotos()?`<button data-rv="fotos" data-id="${esc(p.id)}" ${busy||!S.ready||S.error?'disabled':''}>${icono('camera')} Fotos de productos</button>`:''}
      ${remitoEditable?`<button data-rv="marcar-remito" data-id="${esc(p.id)}" aria-pressed="${!!p.remitoHecho}" class="rv-remito-toggle" ${busy||!S.ready||S.error?'disabled':''}>${icono(p.remitoHecho?'check':'file-text')}${p.remitoHecho?'Remito hecho':'Marcar remito hecho'}</button>`:''}
      ${mateo()&&e==='por_preparar'?`<div class="rv-actions"><button class="rv-primary" data-rv="abrir-armado" data-id="${esc(p.id)}" ${busy||!S.ready||S.error?'disabled':''}>Abrir para armar</button></div>`:''}
      ${(e==='preparando'||(envia()&&e==='por_preparar')) && permiso(e,next) ? `<div class="rv-actions"><button class="rv-primary" data-rv="mover" data-id="${esc(p.id)}" data-to="${next}" ${busy || !S.ready || S.error ? 'disabled' : ''}>${busy ? 'Guardando…' : accion[e] + ' →'}</button></div>` : ''}
    </article>`;
  }
  function etiquetaFecha(f) {
    const hoy = hoyArg();
    if (!f) return 'Sin fecha de entrega';
    if (f === hoy) return 'Hoy · ' + fmtDate(f);
    if (f < hoy) return 'Atrasado · ' + fmtDate(f);
    if (f === sumarDias(hoy,1)) return 'Mañana · ' + fmtDate(f);
    return nombreDiaCorto(f) + ' · ' + fmtDate(f);
  }
  function porFecha(pedidos) {
    const hoy = hoyArg(), grupos = new Map();
    pedidos.forEach(p => {
      const key = p.fechaEntrega || 'sin-fecha';
      if (!grupos.has(key)) grupos.set(key,[]);
      grupos.get(key).push(p);
    });
    const futuros = pedidos.filter(p => p.fechaEntrega > hoy).length;
    return (futuros ? `<p class="rv-date-help">${futuros} programado${futuros === 1 ? '' : 's'}. Abrí una fecha para verlos.</p>` : '') +
      [...grupos].sort(([a],[b]) => a.localeCompare(b)).map(([key,lista]) => {
        const f = key === 'sin-fecha' ? '' : key;
        const abierto = S.busqueda.trim() ? true : S.dias.has(key) ? S.dias.get(key) : !f || f <= hoy;
        const label = f && f < hoy ? 'Atrasados · ' + fmtDate(f) : etiquetaFecha(f);
        return `<section class="rv-day ${f === hoy ? 'rv-day-today' : f && f < hoy ? 'rv-day-late' : ''}">
          <button class="rv-day-toggle" data-rv="dia" data-day="${key}" aria-expanded="${abierto}" aria-controls="rv-dia-${key}"><span>${esc(label)}</span><b>${lista.length}</b><span aria-hidden="true">${abierto ? '⌃' : '⌄'}</span></button>
          <div class="rv-day-cards" id="rv-dia-${key}" ${abierto ? '' : 'hidden'}>${abierto ? Turnos.grupos(lista,tarjeta,'reparto:fecha:'+key) : ''}</div>
        </section>`;
      }).join('');
  }
  const normalizar=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  function coincide(p){return normalizar([p.cliente,p.direccion,...p.items.map(it=>it.prod)].join(' ')).includes(normalizar(S.busqueda).trim());}
  function pintar() {
    const r = $('rv-raiz'); if (!r || r.hidden || activeTab !== 'reparto') return;
    if (S.drag) { S.dirty = true; return; }
    const hoy = hoyArg();
    if (S.diaActual !== hoy) { S.diaActual = hoy; S.dias.clear(); }
    const old = new Map([...r.querySelectorAll('.rv-card')].map(el => [el.dataset.id, el.getBoundingClientRect()]));
    const foco = document.activeElement?.closest('[data-rv]');
    const focusKey = foco && { id: foco.dataset.id, action: foco.dataset.rv, to: foco.dataset.to, day: foco.dataset.day };
    const scrolls = [...r.querySelectorAll('.rv-list')].map(el => [el.dataset.col,el.scrollTop]);
    const cols = opera() ? ['preparando','listo'] : ['pendiente','por_preparar','preparando','listo'];
    const visibles = pedidosVisibles();
    const total = visibles.filter(p => etapa(p.id) !== 'pendiente').length;
    const listos = visibles.filter(p => etapa(p.id) === 'listo').length;
    const conexion=`<span class="rv-connection ${S.live && !S.error && navigator.onLine ? 'online' : ''}" role="status">${!navigator.onLine ? 'Sin conexión' : S.error ? 'Sin sincronizar' : S.live ? 'En vivo' : 'Reconectando…'}</span>`;
    const resumen=`<div class="rv-summary"><b aria-label="${listos} de ${total} pedidos listos">${mateo()?`${listos}/${total}`:`${listos} de ${total} listos`}</b><div class="rv-progress" role="progressbar" aria-label="Pedidos listos" aria-valuemin="0" aria-valuemax="${total || 1}" aria-valuenow="${listos}"><i style="width:${total ? listos/total*100 : 0}%"></i></div>${(v4()?habilita('control_ver'):opera())?`<button class="rv-truck" data-rv="camioneta" aria-label="Camioneta: controlar y cargar" title="Controlar y cargar" ${!total||listos!==total||!S.ready||S.error?'disabled':''}>${mateo()?icono('truck'):'Camioneta · Controlar y cargar →'}</button>`:''}</div>`;
    if(mateo()){
      const barra=$('rv-mateo-progress'),contenido=resumen.replace(/<\/div>$/,`<button class="rv-ruta" data-rv="mi-ruta" aria-label="Mi ruta" title="Viajes">${icono('map-pin')}<span>Viajes</span></button></div>`)+conexion;
      if(barra&&barra._html!==contenido){barra._html=contenido;barra.innerHTML=contenido;}
    }
    const html = `${mateo()?'':`<header class="rv-header"><div><span class="rv-eyebrow">DEPÓSITO · REPARTO</span><h2>Preparación en vivo</h2></div>
      <div class="rv-status"><button data-rv="viajes">Viajes</button>${conexion}
      ${window.RepartoMapa?.puedePlanificar()?'<button data-rv="planificar">Armar ruta</button>':''}
      <button data-rv="refresh" aria-label="Actualizar preparación">↻ Actualizar</button>${(v4()?habilita('hojas'):opera())?'<button data-rv="hojas">Hojas de reparto</button>':''}</div></header>${resumen}`}
      ${S.error ? `<div class="rv-error" role="alert">${esc(S.error)} <button data-rv="refresh">Reintentar</button></div>` : ''}
      ${mateo()||envia()?'':Turnos.filtros(S.turno,'data-rv-turno')}
      <div class="rv-board ${mateo() ? 'rv-mateo' : envia()?'rv-oficina':''}">${cols.map(e => {
        const pedidos = visibles.filter(p => {
          const fase=etapa(p.id);
          return (fase===e||(opera()&&e==='preparando'&&fase==='por_preparar'))&&(e!=='pendiente'||coincide(p));
        }).sort((a,b) => {
          if(e === 'pendiente') return (a.fechaEntrega || '9999').localeCompare(b.fechaEntrega || '9999');
          if (e==='preparando'||e==='listo') {
            if (a.remitoHecho!==b.remitoHecho) return a.remitoHecho?-1:1;
            // PostgREST devuelve las marcas en UTC. Comparar el texto conserva los microsegundos.
            if (a.remitoHecho && a.remitoHechoEn!==b.remitoHechoEn) return a.remitoHechoEn<b.remitoHechoEn?-1:1;
          }
          return String(S.filas.get(a.id)?.enviado_en || '').localeCompare(String(S.filas.get(b.id)?.enviado_en || '')) || a.id.localeCompare(b.id);
        });
        const contenido=mateo()?pedidos.map(tarjeta).join(''):
          e==='pendiente'?porFecha(pedidos):Turnos.grupos(pedidos,tarjeta,'reparto:'+e);
        return `<section class="rv-column rv-${e}" data-stage="${e}" aria-label="${etapas[e]}"><h3><span class="rv-dot"></span>${etapas[e]}<b>${pedidos.length}</b></h3>${e==='pendiente'?`<input class="rv-search" data-rv="buscar" type="text" inputmode="search" aria-label="Buscar en Sin enviar" placeholder="Buscar pedido…" autocomplete="off" value="${esc(S.busqueda)}">`:''}<div class="rv-list" data-col="${e}">${contenido || `<div class="rv-empty"><b>${!S.ready ? 'Cargando pedidos…' : e==='pendiente'&&S.busqueda.trim()?'Sin coincidencias':e==='por_preparar'?'Todo al día':'Sin pedidos'}</b>${!mateo()&&!(e==='pendiente'&&S.busqueda.trim())?`<p>${e === 'por_preparar' ? 'Cuando el equipo envíe un pedido, aparece acá.' : e === 'listo' ? 'Los pedidos preparados se reúnen acá.' : 'Arrastrá un pedido hasta acá.'}</p>`:''}</div>`}</div></section>`;
      }).join('')}</div>`;
    if (r._html === html) return;
    const remitosPrevios=new Map([...r.querySelectorAll('.rv-listo [data-rv="marcar-remito"]')].map(b=>[
      b.dataset.id,{pendiente:b.getAttribute('aria-pressed')==='false',inicio:Number(b.closest('.rv-card').dataset.inicioRemito)}
    ]));
    r._html = html;
    r.innerHTML = html;
    if(!reduced())for(const b of r.querySelectorAll('.rv-listo [data-rv="marcar-remito"][aria-pressed="true"]')){
      const previo=remitosPrevios.get(b.dataset.id),ahora=performance.now();
      const inicio=previo?.pendiente?ahora:previo?.inicio;
      if(!Number.isFinite(inicio)||ahora-inicio>=1050)continue;
      const card=b.closest('.rv-card');
      card.dataset.inicioRemito=String(inicio);
      card.style.setProperty('--demora-remito',(inicio-ahora)+'ms');
      card.classList.add('rv-remito-confirmado');
    }
    scrolls.forEach(([col,top]) => { const el = r.querySelector(`[data-col="${col}"]`); if (el) el.scrollTop = top; });
    if (focusKey) [...r.querySelectorAll('[data-rv]')].find(el => el.dataset.id === focusKey.id && el.dataset.rv === focusKey.action && el.dataset.to === focusKey.to && el.dataset.day === focusKey.day)?.focus({preventScroll:true});
    if (!reduced()) r.querySelectorAll('.rv-card').forEach(el => {
      const prev = old.get(el.dataset.id), now = el.getBoundingClientRect();
      if (prev) {
        const x = prev.left-now.left, y = prev.top-now.top;
        if (x || y) el.animate([{transform:`translate(${x}px,${y}px)`,opacity:.75},{transform:'none',opacity:1}],{duration:380,easing:'cubic-bezier(.16,1,.3,1)'});
      } else el.animate([{opacity:0,transform:'translateY(14px)'},{opacity:1,transform:'none'}],{duration:300,easing:'ease-out'});
    });
  }
  function botonPedido(p){
    if(!puedeEnviar()||!elegible(p)||despActivo)return '';
    return `<button type="button" class="remito-btn rv-enviar" data-envio-pedido="${esc(p.id)}" data-accion="${etapa(p.id)==='pendiente'?'enviar':'ver'}"  onclick="event.stopPropagation();RepartoVivo.accionPedido(this)" ${S.busy.has(p.id)||(!S.ready&&!S.error)?'disabled':''}>${textoEnvio(p.id)}</button>`;
  }
  function textoEnvio(id){
    if(S.busy.has(id))return 'Guardando…';
    if(S.error)return 'Reintentar conexión';
    if(!S.ready)return 'Consultando reparto…';
    const e=etapa(id);
    return icono(e==='pendiente'?'truck':'circle-check')+(e==='pendiente'?'ENVIAR A REPARTO':esc(window.ViajesMarcial?.estado(id)||etapas[e]||'EN PREPARACIÓN'));
  }
  function actualizarAccionesPedidos(){
    if(!puedeEnviar())return;
    $('pedidosList')?.querySelectorAll('[data-envio-pedido]').forEach(b=>{
      const id=b.dataset.envioPedido,html=textoEnvio(id);
      if(b._textoEnvio!==html){b.innerHTML=html;b._textoEnvio=html;}
      const enReparto=etapa(id)!=='pendiente';
      b.dataset.accion=enReparto?'ver':'enviar';
      b.closest('[data-pid]')?.classList.toggle('cal-enviado',enReparto);
      b.setAttribute('aria-label',enReparto?'En reparto · '+etapas[etapa(id)]:'Enviar a reparto');
      b.disabled=S.busy.has(id)||(!S.ready&&!S.error);
    });
  }
  function accionPedido(b){
    const id=b.dataset.envioPedido; if(window.ViajesMarcial?.estado(id))return window.ViajesMarcial.abrir();
    if(!puedeEnviar()||activeTab!=='pedidos'||despActivo)return;
    if(S.error || !S.ready){cargar();return;}
    if(etapa(id)==='pendiente'){mover(id,'preparando',true);return;}
    if(window.PuestosMarcial?.visibleTab('reparto')===false||(!envia()&&window.PuestosMarcial?.visibleTab('reparto')!==true)){toast('El pedido ya está en reparto.');return;}
    const p=state.pedidos.find(p=>p.id===id);
    
    if(p && !S.pedidos.some(p=>p.id===id))S.pedidos.push(p);
    S.legacy=false;goTab('reparto');
    const card=$('rv-raiz')?.querySelector(`.rv-card[data-id="${CSS.escape(id)}"]`);
    card?.focus({preventScroll:true});card?.scrollIntoView({block:'nearest'});
  }
  async function mover(id, to, despacho=false) {
    const accion=to==='pendiente'?'retirar':to==='listo'?'listo':etapa(id)==='pendiente'?'enviar':etapa(id)==='listo'?'volver':'mover';
    if(window.PuestosMarcial?.permite('reparto.'+accion)===false){toast('Tu puesto no permite mover pedidos.');return;}
    const de = etapa(id), fila = S.filas.get(id);
    const generation = S.generation;
    const permitido=despacho ? ((puedeEnviar()&&de==='pendiente'&&to==='preparando')||(envia()&&de!=='pendiente'&&to==='pendiente')) : permiso(de,to);
    if (!permitido || S.busy.has(id) || !S.ready || S.error) return;
    if (!navigator.onLine) { toast('Sin conexión. El pedido no se movió.'); return; }
    S.revision++; S.busy.add(id); actualizarAccionesPedidos();pintar();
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
    finally { if (generation === S.generation) { S.busy.delete(id); actualizarAccionesPedidos();pintar(); cargar(); } }
  }
  async function marcarRemito(id) {
    if (!['preparando','listo'].includes(etapa(id))||S.busy.has(id)||!S.ready||S.error) return;
    if (!navigator.onLine) { toast('Sin conexión. El remito no se cambió.'); return; }
    const p=S.pedidos.find(p=>p.id===id), generation=S.generation;
    if(!p||!remito(p))return;
    S.revision++; S.busy.add(id); pintar();
    try {
      const result=await pedir(sbMarcarRemito(id,!p.remitoHecho));
      if(!result?.ok)throw new Error(result?.error||'No se pudo guardar el remito.');
    } catch(e) { if(generation===S.generation)toast(e.message||'No se pudo guardar el remito.'); }
    finally { if(generation===S.generation){S.busy.delete(id);await cargar();pintar();} }
  }
  function clic(e) {
    if (Date.now() < (S.noClickUntil || 0)) { e.preventDefault(); return; }
    const filtro=e.target.closest('[data-rv-turno]');
    if(filtro&&!mateo()){S.turno=filtro.dataset.rvTurno;pintar();return;}
    const b = e.target.closest('[data-rv]');
    if (!b) {
      const card = e.target.closest('.rv-card');
      if (card && !e.target.closest('a,input,select,label')) abrirArmado(card.dataset.id);
      return;
    }
    if (b.dataset.rv==='viajes') return window.ViajesMarcial.abrir();
    if (b.disabled || (!v4()&&!opera()&&!['refresh','dia','fotos','marcar-remito'].includes(b.dataset.rv))) return;
    if (b.dataset.rv==='abrir-armado'||b.dataset.rv==='fotos') abrirArmado(b.dataset.id);
    if (b.dataset.rv === 'marcar-remito') marcarRemito(b.dataset.id);
    if (b.dataset.rv === 'dia') { S.dias.set(b.dataset.day,b.getAttribute('aria-expanded') !== 'true'); pintar(); }
    if (b.dataset.rv === 'mover') mover(b.dataset.id,b.dataset.to);
    if (b.dataset.rv === 'refresh') cargar();
    if(b.dataset.rv==='quitar'&&envia()){const p=S.pedidos.find(x=>x.id===b.dataset.id);if(p)mover(p.id,'pendiente',true);}
    if(b.dataset.rv==='editar'&&(v4()?!mateo()&&PuestosMarcial.accion('pedido.editar'):envia())&&etapa(b.dataset.id)!=='pendiente'){const p=S.pedidos.find(x=>x.id===b.dataset.id);if(p)openPedidoEdit(p.id,p);}
    if (b.dataset.rv === 'remito' && envia()) RepartoControl.remito(b.dataset.id);
    if (b.dataset.rv === 'camioneta'&&(!v4()||habilita('control_ver'))) RepartoControl.camioneta(pedidosVisibles().filter(p=>etapa(p.id)==='listo').map(p=>p.id));
    if (b.dataset.rv === 'hojas'&&(!v4()||habilita('hojas'))) { S.legacy = true; montar(); renderReparto(); }
    if(b.dataset.rv==='planificar'){
      const turnos=new Set(pedidosVisibles().filter(p=>p.fechaEntrega===hoyArg()&&etapa(p.id)!=='pendiente').map(p=>p.turno||''));
      window.RepartoMapa?.planificar(hoyArg(),turnos.size===1?[...turnos][0]:undefined);
    }
    if (b.dataset.rv === 'mi-ruta'&&(!v4()||habilita('mi_ruta'))) window.ViajesMarcial.abrir();
  }
  async function abrirArmado(id) {
    if(!soloFotos()&&(!opera()||window.PuestosMarcial?.permite('reparto.armado')===false))return;
    const p = S.pedidos.find(x => x.id === id);
    if(p && mateo() && etapa(id)==='por_preparar'){
      if(!await mover(id,'preparando') || !mateo() || activeTab!=='reparto')return;
    }
    if (p && ['preparando','listo'].includes(etapa(id)) && !S.busy.has(id)) {
      if(etapa(id)==='listo'&&!mateo()&&!soloFotos()) RepartoControl.remito(p.id);
      else Preparacion.abrirPedido(p);
    }
  }
  function down(e) {
    const card = e.target.closest('.rv-card');
    if (S.drag || !card || e.target.closest('button,input,a,select,label') || e.button !== 0 || !e.isPrimary || S.busy.has(card.dataset.id) || !S.ready || S.error || !navigator.onLine) return;
    const de = etapa(card.dataset.id);
    const mode = e.pointerType === 'touch' ? 'pending' : 'drag';
    if (!permiso(de,siguiente[de]) && !permiso(de,anterior[de])) return;
    const d = S.drag = {card,id:card.dataset.id,from:de,mode,version:S.filas.get(card.dataset.id)?.version || 0,pointer:e.pointerId,x:e.clientX,y:e.clientY,lastX:e.clientX,lastY:e.clientY,locked:false};
    // Captura inmediata: un movimiento rápido no se pierde al salir de la tarjeta.
    card.setPointerCapture(e.pointerId);
    if (mode === 'drag') e.preventDefault();
    else d.hold=setTimeout(()=>{if(S.drag===d&&d.mode==='pending'){d.mode='drag';iniciarDrag(d);posicionarDrag(d);}},220);
  }
  function move(e) {
    const d = S.drag; if (!d || e.pointerId !== d.pointer) return;
    const scrollDelta=d.lastY-e.clientY;
    d.lastX = e.clientX; d.lastY = e.clientY;
    const dx = e.clientX-d.x, dy = e.clientY-d.y;
    if(d.mode==='pending'&&Math.hypot(dx,dy)>=8){
      clearTimeout(d.hold);
      d.mode=Math.abs(dy)>Math.abs(dx)?'scroll':'drag';
      if(d.mode==='scroll')d.locked=true;
    }
    if(d.mode==='scroll'){
      e.preventDefault();
      const list=d.card.closest('.rv-list'),before=list.scrollTop;
      list.scrollTop+=scrollDelta;
      window.scrollBy(0,scrollDelta-(list.scrollTop-before));
      return;
    }
    if (d.mode === 'drag') {
      if (!d.locked && Math.hypot(dx,dy) >= 6) iniciarDrag(d);
      if (d.locked) { e.preventDefault(); posicionarDrag(d); }
      return;
    }
  }
  function iniciarDrag(d) {
    d.locked = true;
    const rect = d.card.getBoundingClientRect();
    d.offsetX = d.x-rect.left; d.offsetY = d.y-rect.top;
    const ghost = document.createElement('div'); ghost.className = 'rv rv-ghost';
    ghost.setAttribute('aria-hidden','true'); ghost.inert = true; ghost.style.width = rect.width+'px';
    const clone = d.card.cloneNode(true); clone.removeAttribute('data-id'); ghost.appendChild(clone);
    document.body.appendChild(ghost); d.ghost = ghost;
    d.card.classList.add('rv-origin'); document.body.classList.add('rv-arrastrando');
    $('rv-raiz').querySelectorAll('[data-stage]').forEach(el => {
      el.classList.toggle('rv-drop-allowed',!el.contains(d.card)&&permiso(d.from,el.dataset.stage));
    });
    d.raf = requestAnimationFrame(tickDrag);
  }
  function destino(x,y,d) {
    const el = document.elementFromPoint(x,y)?.closest('.rv-column[data-stage]');
    return el && $('rv-raiz').contains(el) && !el.contains(d.card) && permiso(d.from,el.dataset.stage) ? el : null;
  }
  function posicionarDrag(d) {
    d.ghost.style.transform = `translate(${d.lastX-d.offsetX}px,${d.lastY-d.offsetY}px)`;
    const el = destino(d.lastX,d.lastY,d);
    if (d.over !== el) {
      d.over?.classList.remove('rv-drop-over'); el?.classList.add('rv-drop-over'); d.over = el;
    }
  }
  function tickDrag(time) {
    const d = S.drag; if (!d || d.mode !== 'drag' || !d.locked) return;
    if (activeTab !== 'reparto' || document.hidden) { cancel(); return; }
    const factor = Math.min(2,(time-(d.frameTime || time-16))/16); d.frameTime = time;
    const velocidad = (y,top,bottom) => y < top+55 ? -Math.min(14,(top+55-y)/4) : y > bottom-55 ? Math.min(14,(y-bottom+55)/4) : 0;
    const top = document.querySelector('#appShell>header')?.getBoundingClientRect().bottom || 0;
    const bottom = ['bottomNav','installBar'].reduce((limite,id) => {
      const r = $(id)?.getBoundingClientRect(); return r?.height ? Math.min(limite,r.top) : limite;
    },innerHeight);
    const list = document.elementFromPoint(d.lastX,Math.max(top+1,Math.min(d.lastY,bottom-1)))?.closest('.rv-list');
    let scrolled = false;
    if (list && list.scrollHeight > list.clientHeight) {
      const r = list.getBoundingClientRect(), before = list.scrollTop;
      list.scrollTop += velocidad(d.lastY,Math.max(top,r.top),Math.min(bottom,r.bottom))*factor;
      scrolled = list.scrollTop !== before;
    }
    if (!scrolled) {
      window.scrollBy(0,velocidad(d.lastY,top,bottom)*factor);
    }
    posicionarDrag(d);
    d.raf = requestAnimationFrame(tickDrag);
  }
  function up(e) {
    const d = S.drag; if (!d || e.pointerId !== d.pointer) return;
    const to = d.locked && d.mode === 'drag' ? destino(e.clientX,e.clientY,d)?.dataset.stage : null;
    S.noClickUntil = d.locked ? Date.now()+350 : 0;
    cancel();
    if (to) {
      if (d.version !== (S.filas.get(d.id)?.version || 0) || !S.pedidos.some(p => p.id === d.id)) { toast('El pedido cambió mientras lo movías. Revisá su estado.'); return; }
      mover(d.id,to);
    }
  }
  function cancel() {
    const d = S.drag; S.drag = null;
    if (d) {
      clearTimeout(d.hold);
      cancelAnimationFrame(d.raf);
      if (d.card.hasPointerCapture(d.pointer)) d.card.releasePointerCapture(d.pointer);
      d.ghost?.remove();
      d.card.classList.remove('rv-origin');
      document.body.classList.remove('rv-arrastrando');
      $('rv-raiz')?.querySelectorAll('.rv-drop-allowed,.rv-drop-over').forEach(el => el.classList.remove('rv-drop-allowed','rv-drop-over'));
      if (d.locked) S.noClickUntil = Date.now()+350;
    }
    if (S.dirty) { S.dirty = false; pintar(); }
  }
  function volver() { S.legacy = false; montar(); renderReparto(); }
  window.addEventListener('online', () => { if (S.canal) cargar(); });
  window.addEventListener('offline', pintar);
  window.addEventListener('blur', cancel);
  window.addEventListener('pageshow',()=>{cancel();if(S.canal)cargar();});
  document.addEventListener('keydown', e => { if (e.key === 'Escape') cancel(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) cancel(); else if (S.canal) { if(activeTab==='reparto')renderReparto(); cargar(); } });
  window.RepartoVivo = { quitarLibre:id=>mover(id,'pendiente',true), hojas:()=>{if(!v4()||habilita("hojas")){S.legacy=true;montar();renderReparto()}}, etapa, envia, botonPedido, accionPedido, montar, acceso, navegacion, volver, refrescar: programar, activo: () => !S.legacy, detener };
})();
