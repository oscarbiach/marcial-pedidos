/* Seguimiento de clientes: trae los pedidos y lo que cada uno anotó, calcula a quién le toca cada día (motor: seguimiento-clientes.js, función agenda()) y guarda los cambios.
   Las pantallas las dibuja el módulo Clientes (clientes.js), la ficha clientes-ficha.js y Semana, clientes-semana.js. Acá quedan el arrastre de una tarjeta a
   otro día (PC), los datos que la ficha muestra en «Más datos» (datos()) y los diálogos de etiquetas y de avisos «Dejó de llevar».
   · El día lo calcula el motor (último pedido + su frecuencia). Lo que la persona hace se guarda aparte (seguimiento-datos.js,
     tabla seg_agenda): moverlo de día y «Le escribí». «Sin seguimiento» es la decisión 'pausa' de siempre y
     «Retomar» la cierra. Nada de eso cambia pedidos, fechas ni cálculos. Las acciones se ven de inmediato, avisan y tienen «Deshacer»; si el guardado falla
     vuelven atrás con un mensaje. Mientras una tarjeta se guarda no se la puede volver a mover.
   · Mientras la base no tenga las tablas (hace falta aprobación) Semana muestra los días calculados y no ofrece mover, marcar ni pausar.
   Usa, de index.html: state, setTab, esc, mIco, toast y google.script.run.
   El historial largo (más de 7 días) se pide aparte con historialAntiguo() y se guarda acá, sin tocar state.pedidos, para no interferir con el buscador
   de Pedidos. Elegir un cliente NO es un contacto: no se registra nada. */
(function () {
  'use strict';
  const S = window.SegClientes, F = S.fechas;
  const VIEJO_MS = 10 * 60 * 1000;   // el historial se vuelve a pedir si tiene más de 10 minutos
  const DATOS_VIEJOS_MS = 60 * 1000; // las decisiones y la agenda se vuelven a leer si tienen más de 1 minuto (otra persona pudo cambiar algo)
  const PLAZO = { datos: 20000, escritura: 20000 };    // una lectura de decisiones que no responde en 20 s se da por fallida (igual que el historial)
  const V2_VACIO = { instalado: false, yo: null, etiquetas: [], usuarios: [], clientes: [] };
  const E = {
    historial: null, cargando: false, error: false, ts: 0, calc: null, huella: '', ag: null,
    datos: { estado: 'pendiente', decisiones: [], reglas: [], agenda: [], agendaOk: false, agendaMensaje: '', v2: V2_VACIO, ts: 0, ultimoOk: 0, cargando: false, error: false, mensaje: '' },
    semana: 0,   // Semana: 0 es esta y 1, la que viene
    contactos: new Map(), ops: new Map(), guardandoMeta: new Set(),
    agendaMapa: new Map(),   // clave del cliente → { fecha, ciclo, escrito } (lo guardado, más lo que se acaba de cambiar y se está guardando)
    sobre: { pausar: new Map(), cerrar: new Set(), meta: new Map() },   // `meta`: vendedor / etiquetas / último contacto recién cambiados (clave del cliente → parcial)   // decisiones que se ven aplicadas antes de que la base conteste (pausar / retomar)
    ver: 0,                  // sube con cada cambio de lo que se ve antes de que la base conteste (para recalcular)
    guardando: new Set(),    // clientes con un guardado en curso: no se los puede volver a mover
    dlg: null, aviso: null, deshacer: null, arr: null, ocupado: false, renderPendiente: false, cerrados: new Set(),
  };
  const $ = id => document.getElementById(id);
  // state y activeTab son `let` de index.html: no cuelgan de window, se leen directo (con typeof por si todavía no existen).
  const estadoApp = () => (typeof state !== 'undefined' ? state : null);
  const pestana = () => (typeof activeTab !== 'undefined' ? activeTab : '');
  const hoy = () => { const st = estadoApp(); return (st && st.today) || F.ymd(new Date()); };
  // esc() de index.html no escapa las comillas: para texto dentro de un atributo ("...") se usa este.
  const at = t => esc(t).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  // Dos columnas desde 1024 px de ancho (el CSS hace lo mismo con la misma medida): calendario de 7 columnas + ficha al costado. Más angosto: lista por día
  // y la ficha ocupa el lugar de la lista.
  const ancho = () => !!(window.matchMedia && window.matchMedia('(min-width: 1024px)').matches);
  const dormir = ms => new Promise(r => setTimeout(r, ms));

  // título, subtítulo, ícono y tono de color de cada bloque del motor. Se usan en la ficha y en la insignia que ve WhatsApp; el color nunca es la única señal.
  const TITULOS = {
    atender: ['Atender', 'Los marcaron para escribirles hoy, aunque el cálculo no los destaque.', 'message-circle', 'marca'],
    alta: ['Prioridad alta', 'Ya pasó mucho más de lo que suelen tardar, o hoy es su día de pedir.', 'triangle-alert', 'error'],
    semana: ['Les tocaba esta semana', 'Su ciclo ya venció y no pidieron desde el lunes.', 'calendar-clock', 'aviso'],
    recuperacion: ['Recuperación', 'Compraban y cortaron hace más de 35 días.', 'rotate-ccw', 'info'],
    unica: ['Compra única', 'Pidieron una sola vez: para convertir.', 'user-plus', 'neutro'],
  };
  const ESTADOS_AL_DIA = { ciclo: ['Dentro de su ciclo', 'circle-check', 'ok'], semana: ['Pidió esta semana', 'circle-check', 'ok'], inactivo: ['Inactivo', 'clock', 'neutro'] };
  const ESTADOS_MANUAL = { atender: ['Atender', 'message-circle', 'marca'], recuperacion: ['Recuperación', 'rotate-ccw', 'info'], pausa: ['Sin seguimiento', 'pause', 'neutro'] };
  const MOTIVOS_EXCEPCION = ['Ya no lo usa', 'Lo compra en otro lado', 'Pedido ocasional', 'Otro'];
  // nombres de los destinos de una decisión (para contar quién cambió qué)
  const DESTINOS = { atender: 'Atender', recuperacion: 'Recuperación', pausa: 'Sin seguimiento' };

  // ── Datos ──
  function mezclar() {
    const vistos = new Set(), todos = [];
    ((estadoApp() && estadoApp().pedidos) || []).concat(E.historial || []).forEach(p => { if (p && !vistos.has(p.id)) { vistos.add(p.id); todos.push(p); } });
    const aliases = new Map((E.datos.aliases || []).map(a=>[S.norm(a.alias),a.nombre]));
    return sinBajas(todos.map(p=>aliases.has(S.norm(p.cliente))?{...p,cliente:aliases.get(S.norm(p.cliente))}:p));
  }
  // Clientes dados de baja (Administración): no figuran en Clientes, salvo que tengan un pedido posterior a la baja.
  function sinBajas(lista) {
    const bajas = (estadoApp() && estadoApp().clientesBaja) || [];
    if (!bajas.length) return lista;
    const baja = new Map(bajas.map(b => [S.norm(b.n), b.baja])), vuelven = new Set();
    lista.forEach(p => { const k = S.norm(p.cliente), b = baja.get(k); if (b && String(p.fechaPedido || p.fecha).slice(0, 10) > b) vuelven.add(k); });
    return lista.filter(p => { const k = S.norm(p.cliente); return !baja.has(k) || vuelven.has(k); });
  }
  // Decisiones que se ven: las guardadas, más lo que se acaba de pausar o retomar y todavía no confirmó la base.
  function decisionesVista() {
    const l = E.datos.decisiones.filter(x => !E.sobre.cerrar.has(x.id) && !E.sobre.pausar.has(x.clave));
    E.sobre.pausar.forEach(x => l.push(x));
    return l;
  }
  function recalcular() {
    const todos = mezclar();
    const huella = hoy() + '|' + E.datos.ts + '|' + E.datos.estado + '|' + E.ver + '|' + JSON.stringify(todos.map(p=>[p.id,p.cliente,p.estado,p.fecha,p.fechaPedido,p.fechaDespacho,p.fechaEntrega,p.notas,p.items,p.eliminado_en])) + '|' + JSON.stringify((estadoApp() && estadoApp().clientesBaja) || []);
    if (E.calc && E.huella === huella) return E.calc;
    E.huella = huella; E.calc = S.calcular(todos, hoy(), datosOk() ? { decisiones: decisionesVista(), reglas: E.datos.reglas, usuario: usuarioMotor(), meta: metaMapa() } : undefined);
    return E.calc;
  }
  // Seguimiento v2: quién es (seg_yo, no state.who), qué clientes ve y con qué etiquetas/vendedor. Sin la migración (v2.instalado false) todo queda como antes.
  const v2 = () => E.datos.v2 || V2_VACIO;
  const v2Activo = () => datosOk() && v2().instalado && !!v2().yo;
  const sinAsignar = () => datosOk() && v2().instalado && !v2().yo;
  const esGestor = () => v2Activo() && !!v2().yo.gestor;         // administrador o ve_todo: asigna vendedor y etiquetas
  const gestionaEtiquetas = (clave) => window.PuestosMarcial?.valor('_permisos_v4')
    ? v2Activo() && PuestosMarcial.accion('seguimiento.'+clave) : esGestor();
  const abreEtiquetas = () => gestionaEtiquetas('etiquetas') || gestionaEtiquetas('borrar_etiqueta');
  const puedeEtiquetar = () => window.PuestosMarcial?.valor('_permisos_v4')
    ? gestionaEtiquetas('etiquetar') : esGestor() || (v2Activo() && !!v2().yo.puede_etiquetar);
  const usuarioMotor = () => (v2Activo() ? { nombre: v2().yo.nombre, ve_todo: !!v2().yo.ve_todo, ve_sin_vendedor: !!v2().yo.ve_sin_vendedor } : sinAsignar() ? { nombre: '', ve_todo: false } : undefined);   // sin clientes asignados no se ve ninguno (ni en el buscador)
  function metaMapa() {
    if (!v2Activo()) return undefined;
    const et = new Map(v2().etiquetas.map(e => [e.id, e])), m = new Map();
    v2().clientes.forEach(x => m.set(x.clave, { vendedor: x.vendedor, etiquetas: (x.etiquetas || []).map(id => et.get(id)).filter(Boolean), contacto: x.contacto || null }));
    E.sobre.meta.forEach((x, k) => m.set(k, Object.assign({ vendedor: null, etiquetas: [], contacto: null }, m.get(k) || {}, x)));
    return m;
  }
  function pedirHistorial() {
    if (E.cargando) return;
    E.cargando = true; E.error = false; render();
    const antes = E.ts;
    // Una conexión que se corta a mitad de camino puede dejar la consulta sin resolver nunca: se la da por fallida a los 20 s.
    const vence = setTimeout(() => { if (E.cargando && E.ts === antes) { E.cargando = false; E.error = true; render(); } }, 20000);
    // El historial llega entero o no llega (la consulta falla si se corta una página): nunca se calcula con una parte.
    google.script.run
      .withSuccessHandler(extra => { clearTimeout(vence); E.historial = Array.isArray(extra) ? extra : []; E.ts = Date.now(); E.cargando = false; E.error = false; E.huella = ''; render(); avisar(); })
      .withFailureHandler(() => { clearTimeout(vence); E.cargando = false; E.error = true; render(); avisar(); })
      .historialAntiguo();
  }
  // Quién ve la pestaña: solo los de CONFIG.usuarios. Es solo de interfaz (la base deja leer los pedidos a cualquier sesión con PIN válido).
  function puedeVer(who) { return (S.CONFIG.usuarios || []).some(u => S.norm(u) === S.norm(who)); }
  // Quién ve Clientes también en el celular táctil: solo los de CONFIG.celular (Oscar y Joaquin). Solo de interfaz.
  function puedeCelular(who) { return puedeVer(who) && (S.CONFIG.celular || []).some(u => S.norm(u) === S.norm(who)); }
  function aplicarAcceso() {
    const st = estadoApp(), ok = !!st && puedeVer(st.who);
    document.body.classList.toggle('seg-visible', ok);
    document.body.classList.toggle('seg-celular', ok && puedeCelular(st.who));   // muestra el ícono en la barra de abajo del celular
    if (!ok && pestana() === 'clientes' && typeof setTab === 'function') setTab('pedidos');
    return ok;
  }
  function abrir() {
    if (!$('cl-raiz') || !aplicarAcceso()) return;
    E.aviso = null; E.semana = F.diaSemana(hoy()) === 0 ? 1 : 0;
    Clientes.entrar();
    if (!E.historial || Date.now() - E.ts > VIEJO_MS) pedirHistorial(); else render();
    cargarDatos();
    if (window.WhatsAppUI && WhatsAppUI.cargarVinculos) WhatsAppUI.cargarVinculos();   // para «Le escribimos …»
  }
  // Cuando llegan los datos de WhatsApp se sabe a quién se le escribió y su número: se vuelve a dibujar (render no corta un arrastre).
  document.addEventListener('wa:vinculos', () => { if (pestana() === 'clientes' && E.calc) render(); });

  // ── Decisiones, reglas y agenda ──
  let almacen = null;
  function almacenActual() {
    if (almacen) return almacen;
    const D = window.SegDatos; if (!D) return null;
    const quien = () => { const st = estadoApp(); return st && st.who; };
    if (typeof sandboxActivo === 'function' && sandboxActivo()) {
      // modo prueba: algunos clientes ya movidos o con «Le escribí» para que el calendario se vea con vida (solo mientras no se haya guardado nada)
      const semilla = () => { try { const d = JSON.parse(localStorage.getItem('dm_sandbox_datos')); return window.SegDemo && SegDemo.agendaInicial ? SegDemo.agendaInicial(hoy(), (d && d.pedidos) || []) : {}; } catch (e) { return {}; } };
      almacen = D.almacenLocal({ storage: window.localStorage, clave: 'dm_sandbox_seg', quien, hoy, semilla });
    } else if (typeof sb !== 'undefined') almacen = D.almacenBase({ sb, hoy });
    return almacen;
  }
  const datosOk = () => E.datos.estado === 'ok';
  // Con la migración v2 el permiso lo dice la base (seg_yo); sin ella, la lista de nombres de siempre (solo de interfaz).
  const esEditor = () => { if (v2().instalado) return !!v2().yo; const st = estadoApp(); return !!st && (S.CONFIG.editores || []).some(u => S.norm(u) === S.norm(st.who)); };
  const puedeEditar = () => datosOk() && esEditor();                  // pausar, retomar y resolver avisos
  const puedeAgendar = () => puedeEditar() && E.datos.agendaOk;       // mover de día y «Le escribí» (necesitan la tabla seg_agenda)
  // Lee las decisiones, reglas y agenda guardadas. Si falla pero ya había una lectura buena, se sigue con ella avisando que puede estar desactualizada;
  // si nunca hubo una buena, no se muestra un calendario que podría incluir a clientes pausados (ver cuerpo).
  async function cargarDatos(silencioso) {
    const al = almacenActual();
    if (!al) { E.datos = Object.assign({}, E.datos, { estado: 'noInstalado' }); E.huella = ''; render(); return; }
    if (E.datos.cargando || E.guardando.size || E.guardandoMeta.size) return;   // con un guardado en curso no se pisa lo que se ve (se vuelve a leer en el próximo refresco)
    E.datos.cargando = true; if (!silencioso) render();
    let r, vence;
    try {
      r = await Promise.race([al.cargar(), new Promise(res => { vence = setTimeout(() => res({ estado: 'error', decisiones: [], reglas: [], mensaje: 'tardó demasiado en responder' }), PLAZO.datos); })]);
    } catch (e) { r = { estado: 'error', decisiones: [], reglas: [], mensaje: String((e && e.message) || e) }; }
    clearTimeout(vence);
    const previo = E.datos;
    if (r.estado === 'ok') {
      E.datos = { estado: 'ok', decisiones: r.decisiones, reglas: r.reglas, agenda: r.agenda || [], agendaOk: !!r.agendaOk, agendaMensaje: r.agendaMensaje || '', v2: r.v2 || V2_VACIO, aliases: r.aliases || [], ts: Date.now(), ultimoOk: Date.now(), cargando: false, error: false, mensaje: '' };
      E.agendaMapa = new Map((r.agenda || []).map(x => [x.clave, { fecha: x.fecha || null, ciclo: x.ciclo || null, escrito: x.escrito || null, por: x.por || '' }]));
    } else if (r.estado === 'error' && previo.ultimoOk) E.datos = Object.assign({}, previo, { cargando: false, error: true, mensaje: r.mensaje || '' });
    else { E.datos = { estado: r.estado, decisiones: [], reglas: [], agenda: [], agendaOk: false, agendaMensaje: '', v2: V2_VACIO, ts: Date.now(), ultimoOk: 0, cargando: false, error: false, mensaje: r.mensaje || '' }; E.agendaMapa = new Map(); }
    E.huella = ''; E.sobre.meta.clear();   // lo guardado ya llegó: las marcas provisorias sobran
    render(); avisar();
  }

  // ── Para WhatsApp (whatsapp-inbox.js) ──
  // Al lado de cada chat se muestra el mismo cálculo que en esta pestaña: estado, avisos y últimos pedidos del cliente vinculado.
  // Cuando llega el historial o las decisiones se avisa con un evento, para que WhatsApp se redibuje sin consultar nada por su cuenta.
  const avisar = () => document.dispatchEvent(new CustomEvent('seg:actualizado'));
  function asegurar() {
    if (!E.cargando && (!E.historial ? !E.error : Date.now() - E.ts > VIEJO_MS)) pedirHistorial();
    if (E.datos.estado === 'pendiente' && !E.datos.cargando) cargarDatos(true);
  }
  // Nombre de un pedido o de un chat → clave del cliente (los nombres unificados comparten la misma).
  function aliasClave(nombre) {
    if (E.aliasDe !== E.calc) {
      E.aliasDe = E.calc; const de = new Map(); E.calc.clientes.forEach(c => c.pedidoIds.forEach(id => de.set(String(id), c.clave)));
      E.alias = new Map(); mezclar().forEach(p => { const c = de.get(String(p.id)); if (c) E.alias.set(S.norm(p.cliente), c); });
    }
    const k = S.norm(nombre); return E.alias.get(k) || k;
  }
  // Los pedidos de un cliente, del más nuevo al más viejo.
  function pedidosDe(k) {
    const c = clienteDe(k), ids = c && new Set(c.pedidoIds);   // sin `c`: lo sigue otra persona, pero está esperando respuesta
    return mezclar().filter(p => ids ? ids.has(String(p.id)) : S.norm(p.cliente) === k).sort((a, b) => String(b.fechaPedido || b.fecha).localeCompare(String(a.fechaPedido || a.fecha)));
  }
  // Los días de los pedidos que se le cancelaron: no cuentan para ninguna cuenta, pero quedan en su historia.
  const cancelados = k => [...new Set(mezclar().filter(p => p.estado === 'Cancelado' && !p.eliminado_en && p.cliente && p.fecha && aliasClave(p.cliente) === k).map(p => String(p.fecha).slice(0, 10)))];
  function buscarCliente(nombre) {
    const calc = recalcular(), k = S.norm(nombre);
    let c = calc.clientes.find(x => x.clave === k);
    if (!c) {   // un nombre corto unificado con «<nombre> - <negocio>» (CONFIG.unificar): se lo busca por sus pedidos
      const p = mezclar().find(x => S.norm(x.cliente) === k);
      if (p) c = calc.clientes.find(x => x.pedidoIds.includes(String(p.id)));
    }
    return c || null;
  }
  // { estado: 'cargando' | 'error' | 'sinpedidos' | 'ok', c, insignia: [texto, ícono, tono], pedidos (los últimos, del más nuevo al más viejo) }
  function contexto(nombre, opciones) {
    if (!nombre) return { estado: 'sinpedidos' };
    if (!(opciones && opciones.sinCargar)) asegurar();
    if (!E.historial) return { estado: E.error ? 'error' : 'cargando' };
    const c = buscarCliente(nombre);
    if (!c) return { estado: 'sinpedidos' };
    const r = { estado: 'ok', c, insignia: estado(c), alDia: c.bloque === 'notocar', pausaRevisar: !!(c.manual && c.manual.revisar) };
    if (opciones && opciones.pedidos) {
      const ids = new Set(c.pedidoIds);
      r.pedidos = mezclar().filter(p => ids.has(String(p.id))).sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))).slice(0, opciones.pedidos);
    }
    return r;
  }
  function verCliente(nombre) {
    const c = E.historial && buscarCliente(nombre);
    E.abrirCon = c ? c.clave : null;
    if (typeof setTab === 'function') setTab('clientes');
  }

  // «Atender» y «Recuperación» vuelven solos a automático cuando el cliente pide de nuevo (decisión del usuario, 13/10). El motor ya lo muestra así;
  // acá se deja cerrada la decisión en el guardado (así un pedido que se cancele después no la revive) y se avisa qué clientes volvieron.
  async function cerrarAutomaticos(lista) {
    const al = almacenActual(), pend = lista.filter(x => !E.cerrados.has(x.id));
    if (!al || !pend.length || !puedeEditar() || E.ocupado) return;
    pend.forEach(x => E.cerrados.add(x.id));
    const hechos = [];
    for (const x of pend) {
      let r; try { r = await al.cerrarDecision({ clave: x.clave, nombre: x.nombre, espera: x.id, cierre: 'pedido_nuevo' }); } catch (e) { r = { ok: false }; }
      if (r.ok && !r.yaEstaba) hechos.push(x); else if (!r.ok && !r.conflicto) E.cerrados.delete(x.id);   // si falló por otra cosa se reintenta en el próximo refresco
    }
    if (!hechos.length) return;
    const dest = x => (x.tipo === 'atender' ? 'Atender' : 'Recuperación');
    E.aviso = { tono: 'info', html: hechos.length === 1
      ? `<b>${esc(hechos[0].nombre)}</b> pidió de nuevo (${esc(corta(hechos[0].fecha))}): volvió solo a automático (estaba en ${esc(dest(hechos[0]))}).`
      : `<b>${hechos.length} clientes</b> pidieron de nuevo y volvieron solos a automático: ${esc(hechos.map(x => `${x.nombre} (${dest(x)})`).join(', '))}.` };
    await cargarDatos(true);
  }

  // ── Textos ──
  const ico = (n, c) => (window.mIco ? mIco(n, c) : '');
  const hora = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const corta = s => F.fmtCorta(s);
  // estado que se ve en la insignia: [texto, ícono, tono]. Una decisión manual manda sobre el estado calculado.
  function estado(c) {
    const m = c.manual;
    if (m) return m.tipo === 'pausa' && m.revisar ? ['Revisar pausa', 'clock', 'aviso'] : ESTADOS_MANUAL[m.tipo];
    return c.bloque === 'notocar' ? ESTADOS_AL_DIA[c.motivo] : [TITULOS[c.bloque][0], TITULOS[c.bloque][2], TITULOS[c.bloque][3]];
  }

  const diaLargo = f => (f === hoy() ? 'hoy' : f === F.sumarDias(hoy(), 1) ? 'mañana' : F.fechaLarga(f));

  const RES = { tiene_stock: 'Tiene stock', no_interesa: 'No le interesa por ahora', no_contesto: 'No contestó', otro: 'Otro' };
  const quienSoy = () => { const st = estadoApp(); return (v2Activo() && v2().yo.nombre) || (st && st.who) || ''; };

  const estadoSinClientes = () => `<div class="sc-estado" role="status"><b>No tenés clientes asignados todavía.</b><p>Cuando te asignen clientes, vas a ver acá a quién escribirle cada día. Si esperabas verlos, avisale a quien administra la app.</p></div>`;

  // ── Panel principal ──
  // `deQuienes()` da la lista del momento ([{clave, nombre, atrasado}]): los de hoy o, con `titulo`, los del grupo que se está viendo en Personas.
  function prepararSeguimiento(deQuienes, titulo) {
    const fecha = hoy(), usuario = estadoApp()?.who;
    const pendientes = () => deQuienes().filter(t => !E.guardando.has(t.clave));
    const lista = [...new Map(pendientes().map(t => [t.clave, t])).values()];
    const mensajes = [
      'Buen día! Todo en orden? Te anoto algo para esta semana?',
      'Buen día! Cómo andás? Necesitás reponer algo esta semana?',
      'Hola! Todo bien? Te sumo algo al próximo reparto?',
      'Buenas! Cómo va? Te hace falta algo para esta semana?'
    ];
    const dlg = document.createElement('dialog');
    dlg.setAttribute('aria-labelledby', 'sg-titulo');
    dlg.style.cssText = 'margin:auto;width:min(500px,94vw);max-height:90dvh;box-sizing:border-box;padding:20px;border:0;border-radius:18px;color:#102842;background:white;box-shadow:0 16px 60px #10284244;font:15px/1.4 system-ui';
    dlg.innerHTML = `<form method="dialog" style="display:grid;gap:12px">
      <div style="display:flex;align-items:center;justify-content:space-between">
        <strong id="sg-titulo" style="font-size:19px">${esc(titulo || 'Seguimiento de hoy')}</strong>
        <button class="sv-btn small" type="submit">Cerrar</button>
      </div>
      <div>Elegí a quiénes escribirles. Copiar la lista no envía mensajes ni marca contactos.</div>
      <input type="search" class="sv-field" placeholder="Buscar cliente" aria-label="Buscar cliente" style="width:100%;padding:10px">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <b id="sg-total" aria-live="polite"></b><button type="button" class="sv-btn small" id="sg-clear">Limpiar selección</button>
      </div>
      <div style="overflow:auto;max-height:32dvh">${lista.map(t =>
        `<label style="display:flex;align-items:center;gap:12px;padding:11px 4px;border-bottom:1px solid #e3e8ef;cursor:pointer">
          <input style="width:19px;height:19px;accent-color:#102842" type="checkbox">
          <span>${esc(t.nombre)}${t.atrasado ? ' · Atrasado' : ''}</span></label>`).join('')}
        <span id="sg-empty" hidden>Sin coincidencias</span>
      </div>
      <label>Elegí un mensaje<select id="sg-modelo" style="display:block;box-sizing:border-box;width:100%;min-width:0;font:inherit;padding:8px;border:1px solid #bccada;border-radius:8px;background:white;color:inherit">
        <option>Habitual</option><option>Reposición</option><option>Próximo reparto</option><option>Informal</option>
      </select></label>
      <label>Mensaje de WhatsApp<textarea rows="3" maxlength="1000" style="display:block;box-sizing:border-box;width:100%;font:inherit;padding:8px;border:1px solid #bccada;border-radius:8px">${esc(mensajes[0])}</textarea></label>
      <button type="button" id="sg-copy" style="padding:13px;border:0;border-radius:10px;background:#102842;color:white;font:inherit;cursor:pointer">Copiar para ChatGPT</button>
      <div role="status"></div><textarea hidden readonly rows="6" aria-label="Pedido para copiar"></textarea>
    </form>`;
    const el = s => dlg.querySelector(s), checks = [...dlg.querySelectorAll('[type=checkbox]')];
    const seleccion = () => lista.filter((_, i) => checks[i].checked);
    const msg = el('textarea'), btn = el('#sg-copy'), aviso = el('[role=status]'), manual = el('[readonly]');
    function actualizar() {
      const q = S.norm(el('[type=search]').value), n = seleccion().length;
      checks.forEach((x,i) => x.parentElement.style.display = S.norm(lista[i].nombre).includes(q) ? 'flex' : 'none');
      el('#sg-empty').hidden = checks.some(x => x.parentElement.style.display !== 'none');
      el('#sg-total').textContent = n + ' de ' + lista.length + ' seleccionados';
      btn.disabled = !n || !msg.value.trim();
      btn.style.opacity = btn.disabled ? '.5' : '1';
      manual.hidden = true;
      aviso.textContent = '';
    }
    const modelo = el('#sg-modelo');
    let actual = 0;
    modelo.onchange = () => {
      mensajes[actual] = msg.value;
      actual = modelo.selectedIndex;
      msg.value = mensajes[actual];
      actualizar();
    };
    dlg.oninput = actualizar;
    el('#sg-clear').onclick = () => { checks.forEach(x => x.checked = false); actualizar(); };
    btn.onclick = async () => {
      const elegidos = seleccion(), vigentes = pendientes();
      const hoyAR = new Intl.DateTimeFormat('sv-SE', {timeZone:'America/Argentina/Buenos_Aires'}).format(new Date());
      if (!puedeAgendar() || E.datos.error || fecha !== hoyAR || hoy() !== fecha || estadoApp()?.who !== usuario ||
          elegidos.some(t => !vigentes.some(v => v.clave === t.clave && v.nombre === t.nombre))) {
        aviso.textContent = 'La agenda cambió o está desactualizada. Cerrá y actualizá antes de copiar.';
        return;
      }
      const pedido = '@Seguimiento Marcial\nRevisá estos destinatarios' + (titulo ? '' : ' de hoy') + ' y pedime confirmación antes de enviar por WhatsApp.\n' +
        JSON.stringify({fecha, clientes:elegidos.map(t => t.nombre), mensaje:msg.value.trim()}, null, 2);
      try {
        await navigator.clipboard.writeText(pedido);
        aviso.textContent = 'Copiado. Pegalo en ChatGPT. Si no se activa el complemento, elegí @Seguimiento Marcial.';
      } catch {
        manual.value = pedido; manual.hidden = false; manual.select();
        aviso.textContent = 'Copiá el texto seleccionado y pegalo en ChatGPT.';
      }
    };
    dlg.onclose = () => dlg.remove();
    document.body.appendChild(dlg); actualizar(); dlg.showModal();
  }

  // ── La ficha (la dibuja clientes-ficha.js) ──
  const PLAZOS = { mismoDia: () => 'para el mismo día', diaSiguiente: () => 'para el día siguiente', anticipado: pz => `con ${pz.mediana} días de anticipación` };
  // Lo que se ve en «Más datos». Sale de lo ya cargado: no consulta nada.
  function datos(k) {
    const c = clienteDe(k); if (!c) return null;
    const lista = (estadoApp() || {}), ficha = (lista.clientes || []).find(x => S.norm(x.n) === S.norm(c.nombre)), suyas = new Set((c.etiquetas || []).map(e => e.id)), m = c.manual;
    const ctx = SegContexto.analizar({ cliente: c, clientes: E.calc.clientes, pedidos: mezclar(), catalogo: lista.products || [], contactos: [], hoy: hoy(), reglas: E.datos.reglas || [] });
    return {
      ocupado: E.guardandoMeta.has(k), direccion: (ficha && ficha.d) || '', despacho: c.ultimaEntrega || '',
      pide: [c.diasHab.length ? S.textoDias(c.diasHab) : '', c.plazo && PLAZOS[c.plazo.tipo] ? PLAZOS[c.plazo.tipo](c.plazo) : ''].filter(Boolean).join(', '),
      // El vendedor lo cambia un administrador; quien ve a todos lo lee. Las etiquetas, solo si hay alguna creada.
      vendedor: v2Activo() && (v2().yo.ve_todo || esGestor()) ? { nombre: c.vendedor || '', lista: esGestor() ? v2().usuarios.map(u => u.nombre) : null } : null,
      etiqueta: !!puedeEtiquetar(), etiquetas: (puedeEtiquetar() ? v2().etiquetas : c.etiquetas || []).map(e => ({ id: e.id, nombre: e.nombre, dia: e.dia_semana ? S.DIAS[e.dia_semana] : '', si: suyas.has(e.id) })),
      ofrecer: ctx.sugerencias.map(x => x.nombre), anotado: m && m.tipo !== 'pausa' && m.nota ? { nota: m.nota, por: m.autor || '', dia: m.desde || '' } : null,
      avisos: c.cambiosProductos,
    };
  }
  // Las reposiciones de un cliente: no cuentan como compra, pero hay que saberlas antes de hablarle.
  const reposiciones = k => mezclar().filter(p => esReposicion(p) && p.estado !== 'Cancelado' && !p.eliminado_en && p.cliente && aliasClave(p.cliente) === k);
  const cerrarVentanas = () => window.Clientes?.cerrar();

  // ── Pantalla ──
  const bannerAviso = () => `<div class="sc-banner sc-t-${E.aviso.tono || 'aviso'}" role="alert">${ico(E.aviso.tono === 'error' ? 'circle-alert' : 'info', 'ico-sm')}<p>${E.aviso.html}</p><button type="button" class="sc-x" data-sc="cerrar-aviso" aria-label="Cerrar aviso">${ico('x', 'ico-sm')}</button></div>`;
  // Avisos de la pantalla (guardado, conflicto, datos viejos): se ven arriba y se pueden cerrar.
  function avisos() {
    const t = [];
    if (E.datos.error) t.push(`<p class="sc-aviso sc-aviso--error" role="alert">No se pudieron actualizar las pausas y movimientos. Lo que ves es de las ${esc(hora(E.datos.ultimoOk))} y puede estar desactualizado. <button type="button" class="sc-link" data-sc="reintentar-datos">Reintentar</button></p>`);
    else if (esEditor() && (E.datos.estado === 'ok' || E.datos.estado === 'noInstalado') && !E.datos.agendaOk) t.push(`<p class="sc-aviso sc-aviso--agenda">El calendario muestra los días calculados. Todavía no se puede mover a los clientes de día ni marcar «Le escribí»${E.datos.agendaMensaje ? ` <span class="sc-muted">(${esc(E.datos.agendaMensaje)})</span>` : ''}.</p>`);
    if (E.aviso) t.push(bannerAviso());   // con la ficha abierta se ve también adentro (la dibuja clientes-ficha.js)
    return t.join('');
  }
  // Sin poder leer las decisiones guardadas no se muestra el calendario: podría incluir a clientes que están sin seguimiento.
  const bloqueado = () => E.datos.estado === 'error' || E.datos.estado === 'sinPermiso';
  function estadoDatos() {
    const sinPermiso = E.datos.estado === 'sinPermiso';
    return `<div class="sc-estado" role="alert"><b>${sinPermiso ? 'Tu usuario todavía no tiene permiso para el seguimiento.' : 'No se pudieron cargar las pausas y los movimientos.'}</b><p>${sinPermiso ? 'Avisale a quien administra la app. Mientras tanto no se muestra el calendario.' : 'Sin eso, el calendario podría incluir a clientes que están sin seguimiento. Revisá la conexión y probá de nuevo.'}${E.datos.mensaje ? ` <span class="sc-muted">(${esc(E.datos.mensaje)})</span>` : ''}</p><button type="button" class="sc-accion" data-sc="reintentar-datos">Reintentar</button></div>`;
  }
  function render() {
    if (E.arr && E.arr.activo) { E.renderPendiente = true; return; }   // no se redibuja a mitad de un arrastre
    // Mientras no están todos los pedidos no se muestra a nadie: el módulo Clientes (clientes.js) dice qué pasa.
    const decir = (estadoC, html) => Clientes.recibir(estadoC, html && `<div class="sc">${html}</div>`);
    if ((E.cargando && !E.historial) || (E.datos.estado === 'pendiente' && almacenActual())) return decir('cargando');
    if (E.error && !E.historial) {
      // Sin el historial completo no se muestra ninguna clasificación: con una parte de los pedidos saldría un ritmo falso.
      return decir('mal', `<div class="sc-estado" role="alert"><b>No se pudo traer el historial de pedidos.</b><p>Sin el historial no se puede ver cada cuánto pide cada cliente. Revisá la conexión y probá de nuevo.</p><button type="button" class="sc-accion" data-sc="reintentar">Reintentar</button></div>`);
    }
    const calc = recalcular();
    if (!calc.clientes.length && !calc.ocultos && !sinAsignar() && !Clientes.sinSeguimiento()) return decir('mal', `<div class="sc-estado"><b>Todavía no hay pedidos para analizar.</b><p>Cuando se carguen pedidos, acá aparece a quién escribirle cada día.</p></div>`);
    // Los grupos y el día de cada uno los decide clientes-grupos.js: Hoy, Personas y Semana dicen lo mismo.
    const proximas = Clientes.armar(calc, { hoy: hoy(), agenda: E.agendaMapa, alias: aliasClave });
    E.ag = S.agenda(calc, { hoy: hoy(), agenda: E.agendaMapa, pedidos: mezclar(), insistir: ClientesGrupos.REGLAS.entre, proximas });
    const aviso = E.cargando ? '<p class="sc-aviso">Actualizando historial…</p>'
      : E.error ? `<p class="sc-aviso sc-aviso--error" role="alert">No se pudo actualizar el historial. Lo que ves es de las ${esc(hora(E.ts))} y puede estar desactualizado. <button type="button" class="sc-link" data-sc="reintentar">Reintentar</button></p>` : '';
    if (bloqueado()) return decir('mal', estadoDatos());
    const sinClientes = sinAsignar() || (v2Activo() && !calc.clientes.length && calc.ocultos > 0);
    if (sinClientes && !Clientes.sinSeguimiento()) return decir('mal', estadoSinClientes());
    const av = aviso + avisos();
    Clientes.recibir('ok', '', av && `<div class="sc">${av}</div>`);
    if (E.abrirCon) { const k = E.abrirCon; E.abrirCon = null; Clientes.verFicha(k); }
    restaurarFoco();
    if (calc.cierresPendientes.length && !E.dlg && !(E.arr && E.arr.activo)) setTimeout(() => cerrarAutomaticos(calc.cierresPendientes), 0);
  }

  // ── Acciones ──

  // ═══ Mover de día, «Le escribí», sin seguimiento y resolver avisos ═══
  const clienteDe = k => (E.calc && E.calc.clientes.find(x => x.clave === k)) || null;
  // Al cerrar un diálogo o redibujar, el foco vuelve a donde estaba la persona (el botón de la ficha o la tarjeta del cliente), no al principio de la página.
  function restaurarFoco() {
    const f = E.foco; if (!f) return;
    const d = $('sc-dlg'); if (d && d.open) return;   // con un diálogo abierto el foco es del diálogo; se restaura al cerrarlo
    if (f.etq) { E.foco = null; const b = document.querySelector('#cl-raiz [data-op="etiquetas"]'); if (b) b.focus({ preventScroll: true }); return; }
    const btn = f.acc && document.querySelector(`#cl-ficha [data-sc="${f.acc}"][data-k="${CSS.escape(f.k)}"]${f.e ? `[data-e="${CSS.escape(f.e)}"]` : ''}`);
    if (btn && btn.disabled) return;   // se está guardando: el botón se habilita al terminar y recién ahí recibe el foco
    E.foco = null;
    if (btn) btn.focus({ preventScroll: true });
  }

  function dialogo() {
    let d = $('sc-dlg');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'sc-dlg'; d.className = 'sc-dlg'; d.setAttribute('aria-labelledby', 'sc-dlg-t');
      d.addEventListener('close', () => { E.dlg = null; if (E.renderPendiente) { E.renderPendiente = false; render(); } restaurarFoco(); });
      document.body.appendChild(d);
    }
    return d;
  }
  function abrirDlg(html, foco) {
    cerrarToast();
    const d = dialogo(); d.innerHTML = html;
    if (!d.open) { if (d.showModal) d.showModal(); else d.setAttribute('open', ''); }
    const el = foco ? d.querySelector(foco) : null; if (el) el.focus();
  }
  function cerrarDlg() { const d = $('sc-dlg'); if (d && d.open) d.close(); }
  const errorDlg = txt => { const e = document.querySelector('#sc-dlg .sc-dlg-err'); if (e) { e.textContent = txt; e.hidden = !txt; } };
  const ocupar = (si) => { E.ocupado = si; document.querySelectorAll('#sc-dlg button, #sc-dlg input, #sc-dlg textarea, #sc-dlg select').forEach(x => { x.disabled = si; }); };

  // Un cambio de agenda (mover o «Le escribí») se ve enseguida; si la base no lo guarda, vuelve atrás con un mensaje. Mientras se guarda, el cliente queda
  // bloqueado (no se puede volver a mover: sin dobles envíos). Las llamadas son idempotentes (repetirlas deja lo mismo). `deshacer` = { tipo, previa } deja el
  // aviso con «Deshacer».
  // Una escritura que no responde en PLAZO.escritura se da por fallida (la pantalla vuelve atrás); como la operación lleva su propio id, reintentarla es seguro.
  const conPlazo = (promesa, ms) => { let t; return Promise.race([Promise.resolve(promesa), new Promise(res => { t = setTimeout(() => res({ ok: false, error: 'tardó demasiado en responder: probá de nuevo', timeout: true }), ms || PLAZO.escritura); })]).finally(() => clearTimeout(t)); };
  // Id de una operación: se genera UNA vez y se reutiliza en los reintentos mientras sea la misma solicitud (misma `huella`); una solicitud distinta lleva un id nuevo.
  const idNuevo = () => (window.crypto && crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
  function opId(clave, huella) { const o = E.ops.get(clave); if (o && o.huella === huella) return o.id; const n = { id: idNuevo(), huella }; E.ops.set(clave, n); return n.id; }
  async function agendaCambio(c, nueva, llamada, texto, deshacer) {
    const k = c.clave;
    if (E.guardando.has(k) || !puedeAgendar()) return false;
    const previa = E.agendaMapa.get(k) || null;
    E.guardando.add(k); E.agendaMapa.set(k, nueva); E.ver++; E.huella = ''; render();
    let r; try { r = await conPlazo(llamada()); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.guardando.delete(k);
    if (r && r.ok) { E.ver++; E.huella = ''; render(); E.foco = null; if (deshacer) avisoAccion(texto, { agenda: { k, nombre: c.nombre, tipo: deshacer.tipo, previa } }); else toastCorto(texto); return true; }
    if (previa) E.agendaMapa.set(k, previa); else E.agendaMapa.delete(k);
    E.ver++; E.huella = '';
    E.aviso = { tono: 'error', html: esc(`No se pudo guardar${r && r.error ? ' (' + r.error + ')' : ''}. ${c.nombre} sigue donde estaba.`) }; render();
    return false;
  }
  const toastCorto = txt => { if (typeof toast === 'function') return toast(txt); E.aviso = { tono: 'ok', html: esc(txt) }; render(); };
  const filaDe = k => E.agendaMapa.get(k) || { fecha: null, ciclo: null, escrito: null };
  // Lo mueve a otro día de la semana que se ve (arrastrando).
  function moverA(k, fecha) {
    const c = clienteDe(k), t = E.ag && E.ag.porCliente.get(k); if (!c || !t || !puedeAgendar() || E.guardando.has(k)) return false;
    if (t.dia === fecha || !(fecha >= hoy() && fecha <= E.ag.hasta)) return false;
    return agendaCambio(c, { ...filaDe(k), fecha, ciclo: c.ultimo }, () => almacenActual().agendar({ clave: k, fecha, ciclo: c.ultimo }), `${c.nombre}: ahora le toca ${diaLargo(fecha)}.`, { tipo: 'mover' });
  }
  // Se le abrió WhatsApp desde su ficha o su tarjeta: queda «le escribí hoy». Si ya estaba marcado, no se toca.
  async function escribio(k) {
    const c = clienteDe(k), fila = filaDe(k); if (!c || !puedeAgendar() || E.guardando.has(k)) return false;
    if (fila.escrito === hoy()) return true;
    return agendaCambio(c, { ...fila, escrito: hoy(), por: quienSoy() }, () => almacenActual().escribi({ clave: k, fecha: hoy() }), `Anotado: le escribiste a ${c.nombre}.`, { tipo: 'escribi' });
  }
  // Otro día para escribirle, hasta cuatro meses adelante. Si hoy se le escribió y no se anotó qué contestó, queda anotado que se le escribió y para cuándo vuelve.
  async function otroDia(k, fecha) {
    const c = clienteDe(k), fila = filaDe(k); if (!c || !puedeAgendar() || E.guardando.has(k) || !(fecha > hoy()) || fecha > F.sumarDias(hoy(), 120)) return false;
    if (fila.escrito && fila.escrito >= c.ultimo) return registrarResultado(k, 'otro', fecha, 'Le escribimos');
    return agendaCambio(c, { ...fila, fecha, ciclo: c.ultimo }, () => almacenActual().agendar({ clave: k, fecha, ciclo: c.ultimo }), `${c.nombre}: le escribimos ${diaLargo(fecha)}.`, { tipo: 'mover' });
  }
  // Lo que acaba de anotar otra persona, tal como llega en el aviso en vivo: no consulta nada.
  function agendaEnVivo(x) {
    const al = almacenActual(), k = al && al.claveDe && al.claveDe(x.cliente); if (!k || E.datos.estado !== 'ok' || E.guardando.has(k)) return;
    E.agendaMapa.set(k, { fecha: x.fecha || null, ciclo: x.ciclo || null, escrito: x.escrito || null, por: x.por || '' });
    if (x.contacto) { E.sobre.meta.set(k, Object.assign({}, E.sobre.meta.get(k) || {}, { contacto: x.contacto })); E.contactos.delete(k); }
    E.ver++; E.huella = ''; if (pestana() === 'clientes') render();
  }
  async function deshacerAgenda(d) {
    const c = clienteDe(d.k); if (!c || !puedeAgendar() || E.guardando.has(d.k)) return;
    const ahora = filaDe(d.k), p = d.previa || { fecha: null, ciclo: null, escrito: null }, al = almacenActual();
    if (d.tipo === 'mover') await agendaCambio(c, { ...ahora, fecha: p.fecha, ciclo: p.ciclo }, () => al.agendar({ clave: d.k, fecha: p.fecha, ciclo: p.ciclo || c.ultimo }), `${c.nombre}: volvió a como estaba.`);
    else await agendaCambio(c, { ...ahora, escrito: p.escrito, por: p.por }, () => al.escribi({ clave: d.k, fecha: p.escrito }), `${c.nombre}: volvió a como estaba.`);
  }

  // `nota` y `revision` (día en que vuelve) son optativas. Devuelve si quedó guardado.
  async function pausar(k, { nota = '', revision = '' } = {}) {
    const c = clienteDe(k); if (!c || !puedeEditar() || E.guardando.has(k)) return false;
    const previo = c.manual, st = estadoApp();
    E.guardando.add(k); cerrarDlg();
    E.sobre.pausar.set(k, { id: 'tmp-' + k, clave: k, nombre: c.nombre, tipo: 'pausa', motivo: 'otro', nota, revision, desde: hoy(), pedidosConocidos: c.pedidoIds, autor: (st && st.who) || '', creado: new Date().toISOString(), version: 1, vigente: true });
    E.ver++; E.huella = ''; render();
    let r; try { r = await almacenActual().decidir({ clave: k, nombre: c.nombre, tipo: 'pausa', motivo: 'otro', nota, revision, conocidos: c.pedidoIds, espera: previo ? previo.id : null }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.guardando.delete(k);
    if (r.ok) { await recargar(); E.sobre.pausar.delete(k); E.ver++; E.huella = ''; render(); avisoAccion(`${c.nombre}: ${revision ? 'en pausa hasta ' + diaLargo(revision) : nota ? 'no se le escribe más' : 'quedó sin seguimiento'}.`, { k, nombre: c.nombre, nuevoId: r.id, previo }); return true; }
    E.sobre.pausar.delete(k); E.ver++; E.huella = '';
    if (r.conflicto) { await conflicto(c, r); return false; }
    E.aviso = { tono: 'error', html: esc(`No se pudo guardar${r.error ? ' (' + r.error + ')' : ''}. ${c.nombre} sigue donde estaba.`) }; render();
    return false;
  }
  // «Retomar» (cierra la pausa) y «Volver a automático» (cierra Atender o Recuperación).
  async function cerrarDecision(k, cierre) {
    const c = clienteDe(k); if (!c || !puedeEditar() || E.guardando.has(k) || !c.manual) return;
    const previo = c.manual;
    E.guardando.add(k); E.sobre.cerrar.add(previo.id); E.ver++; E.huella = ''; render();
    let r; try { r = await almacenActual().cerrarDecision({ clave: c.clave, nombre: c.nombre, espera: previo.id, cierre }); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.guardando.delete(k);
    if (r.ok) { await recargar(); E.sobre.cerrar.delete(previo.id); E.ver++; E.huella = ''; render(); avisoAccion(`${c.nombre}: ${cierre === 'retomado' ? 'se retomó el seguimiento' : 'volvió a automático'}.`, { k, nombre: c.nombre, nuevoId: null, previo }); return; }
    E.sobre.cerrar.delete(previo.id); E.ver++; E.huella = '';
    if (r.conflicto) { await conflicto(c, r); return; }
    E.aviso = { tono: 'error', html: esc(`No se pudo guardar${r.error ? ' (' + r.error + ')' : ''}. ${c.nombre} sigue donde estaba.`) }; render();
  }
  // Otra persona cambió al cliente antes: no se pisa su decisión. Se vuelve a leer y se avisa quién fue.
  async function conflicto(c, r) {
    cerrarDlg(); await recargar();
    const a = r.actual, que = a ? `${a.autor ? esc(a.autor) : 'Otra persona'} ya lo cambió a «${esc(DESTINOS[a.tipo] || a.tipo)}»` : 'Otra persona ya cambió su estado';
    E.aviso = { tono: 'aviso', html: `<b>${esc(c.nombre)}:</b> ${que}. Se actualizó la pantalla; revisalo y, si hace falta, volvé a intentarlo.` }; render();
  }
  // Si justo hay una lectura en curso se espera a que termine y se vuelve a leer (lo que se acaba de guardar tiene que verse).
  async function recargar() { for (let i = 0; i < 100 && E.datos.cargando; i++) await dormir(50); await cargarDatos(true); }

  // Aviso con «Deshacer» (vuelve a como estaba; el historial queda). Se cierra solo.
  let temporizador = null;
  function avisoAccion(texto, deshacer) {
    E.deshacer = deshacer;
    let t = $('sc-toast');
    if (!t) { t = document.createElement('div'); t.id = 'sc-toast'; t.className = 'sc-toast'; t.setAttribute('role', 'status'); t.setAttribute('aria-live', 'polite'); document.body.appendChild(t); }
    t.innerHTML = `<span>${esc(texto)}</span><button type="button" class="sc-link sc-link--claro" data-sc="deshacer">${ico('undo-2', 'ico-sm')}Deshacer</button><button type="button" class="sc-x sc-x--claro" data-sc="cerrar-toast" aria-label="Cerrar">${ico('x', 'ico-sm')}</button>`;
    t.hidden = false; clearTimeout(temporizador); temporizador = setTimeout(cerrarToast, 12000);
  }
  function cerrarToast() { const t = $('sc-toast'); if (t) t.hidden = true; E.deshacer = null; clearTimeout(temporizador); }
  async function deshacer() {
    const d = E.deshacer; if (!d || E.ocupado) return; cerrarToast();
    if (d.fn) { try { await d.fn(); } catch (e) { toastCorto(e.message || 'No se pudo deshacer.'); } return; }
    if (d.agenda) return deshacerAgenda(d.agenda);
    const al = almacenActual(), c = clienteDe(d.k); E.ocupado = true; let r;
    if (d.regla) {   // se acaba de crear una regla de producto: se deshace sin pedir confirmación (se hizo hace segundos)
      r = await al.cerrarRegla(d.regla); E.ocupado = false;
      if (r.ok) { await recargar(); render(); toastCorto('Se vuelve a avisar.'); }
      else { E.aviso = { tono: 'error', html: esc(`No se pudo deshacer${r.error ? ' (' + r.error + ')' : ''}.`) }; render(); }
      return;
    }
    if (!d.previo) r = await al.cerrarDecision({ clave: d.k, nombre: d.nombre, espera: d.nuevoId, cierre: 'deshecha' });
    else {
      const p = d.previo;
      r = await al.decidir({ clave: d.k, nombre: d.nombre, tipo: p.tipo, motivo: p.motivo || 'otro', nota: p.nota, revision: p.revision, conocidos: p.conocidos, espera: d.nuevoId });
    }
    E.ocupado = false;
    if (r.ok) { await recargar(); render(); toastCorto(`${d.nombre}: volvió a como estaba.`); }
    else if (r.conflicto) await conflicto(c || { nombre: d.nombre }, r);
    else { E.aviso = { tono: 'error', html: esc(`No se pudo deshacer${r.error ? ' (' + r.error + ')' : ''}.`) }; render(); }
  }

  // ═══ Seguimiento v2: resultado de contacto, etiquetas, vendedor e historial ═══
  // Se ve enseguida (sale de «Esperando» y, con día, aparece ese día); si la base no lo guarda, vuelve atrás con un mensaje. La operación lleva un id que se reutiliza en los reintentos.
  async function registrarResultado(k, resultado, volver, nota) {
    const c = clienteDe(k); if (!c || !puedeAgendar() || E.guardando.has(k)) return false;
    const id = opId('contacto:' + k, [resultado, volver || '', nota || ''].join('|')), fila = filaDe(k);
    const nueva = resultado === 'no_contesto' ? { fecha: fila.fecha, ciclo: fila.ciclo, escrito: null } : volver ? { fecha: volver, ciclo: c.ultimo, escrito: null, por: quienSoy() } : fila;
    const previoMeta = E.sobre.meta.get(k);
    E.sobre.meta.set(k, Object.assign({}, previoMeta || {}, { contacto: { resultado, volver_el: volver || null, nota: nota || null, autor: quienSoy(), creado_en: new Date().toISOString() } }));
    const texto = `${c.nombre}: ${(resultado === 'otro' && nota ? nota : RES[resultado]).toLowerCase()}${volver ? `; le escribimos ${diaLargo(volver)}` : resultado === 'no_contesto' ? '; vuelve a pendiente' : ''}.`;
    const ok = await agendaCambio(c, nueva, () => almacenActual().contactoRegistrar({ id, clave: k, resultado, volver_el: volver, nota, ciclo: c.ultimo }), texto, null);
    if (ok) { E.ops.delete('contacto:' + k); await recargar(); E.contactos.delete(k); E.ver++; E.huella = ''; render(); }
    else { if (previoMeta) E.sobre.meta.set(k, previoMeta); else E.sobre.meta.delete(k); E.ver++; E.huella = ''; render(); }
    return ok;
  }

  // Historial de contactos de la ficha (últimos 30, desde seg_contactos)
  async function cargarContactos(k, forzar) {
    if (!v2Activo()) return;
    const previo = E.contactos.get(k);
    if (!forzar && previo && previo.estado === 'ok' && Date.now() - previo.ts < 30000) return;
    E.contactos.set(k, { estado: previo && previo.estado === 'ok' ? 'ok' : 'cargando', lista: previo ? previo.lista : [], ts: previo ? previo.ts : 0 });
    let r; try { r = await conPlazo(almacenActual().contactosLeer(k)); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.contactos.set(k, r && r.ok ? { estado: 'ok', lista: r.lista, ts: Date.now() } : { estado: 'error', lista: [], mensaje: (r && r.error) || '', ts: 0 });
    return E.contactos.get(k).lista;
  }
  async function cambiarEtiqueta(k, eid) {
    const c = clienteDe(k); if (!c || !puedeEtiquetar() || E.guardandoMeta.has(k)) return;
    const act = new Set((c.etiquetas || []).map(e => e.id)); if (act.has(eid)) act.delete(eid); else act.add(eid);
    const ids = [...act], objs = ids.map(id => v2().etiquetas.find(e => e.id === id)).filter(Boolean), previo = E.sobre.meta.get(k);
    E.guardandoMeta.add(k); E.sobre.meta.set(k, Object.assign({}, previo || {}, { etiquetas: objs })); E.foco = { k, acc: 'et-toggle', e: eid }; E.ver++; E.huella = ''; render();
    let r; try { r = await conPlazo(almacenActual().clienteEtiquetas({ clave: k, etiquetas: ids })); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.guardandoMeta.delete(k);
    if (r && r.ok) { await recargar(); E.ver++; E.huella = ''; render(); return; }
    if (previo) E.sobre.meta.set(k, previo); else E.sobre.meta.delete(k);
    E.ver++; E.huella = ''; E.aviso = { tono: 'error', html: esc(`No se pudieron guardar las etiquetas${r && r.error ? ' (' + r.error + ')' : ''}. ${c.nombre} sigue como estaba.`) }; render();
  }
  async function cambiarVendedor(k, nombre) {
    const c = clienteDe(k); if (!c || !esGestor() || E.guardandoMeta.has(k)) return;
    const v = nombre || null; if ((c.vendedor || null) === v) return;
    const previo = E.sobre.meta.get(k);
    E.guardandoMeta.add(k); E.sobre.meta.set(k, Object.assign({}, previo || {}, { vendedor: v })); E.foco = { k, acc: 'vendedor-sel' }; E.ver++; E.huella = ''; render();
    let r; try { r = await conPlazo(almacenActual().clienteVendedor({ clave: k, vendedor: v })); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    E.guardandoMeta.delete(k);
    if (r && r.ok) { await recargar(); E.ver++; E.huella = ''; render(); toastCorto(`${c.nombre}: ${v ? 'ahora es de ' + v : 'quedó en atención general'}.`); return; }
    if (previo) E.sobre.meta.set(k, previo); else E.sobre.meta.delete(k);
    E.ver++; E.huella = ''; E.aviso = { tono: 'error', html: esc(`No se pudo cambiar el vendedor${r && r.error ? ' (' + r.error + ')' : ''}. ${c.nombre} sigue como estaba.`) }; render();
  }

  // Gestión de etiquetas (administrador o ve_todo): crear, editar (nombre, día fijo, «aparecer aunque ya se les habló») y borrar.
  const DIAS_FIJOS = [[1, 'Lunes'], [2, 'Martes'], [3, 'Miércoles'], [4, 'Jueves'], [5, 'Viernes'], [6, 'Sábado']];
  const usoEtiqueta = id => v2().clientes.filter(x => (x.etiquetas || []).includes(id)).length;
  function pasoEtiquetas() {
    const d = E.dlg; if (!d) return;
    const err = '<p class="sc-dlg-err" role="alert" hidden></p>';
    if (d.modo === 'form') {
      const f = d.form;
      abrirDlg(`<form class="sc-dlg-c" data-d="form-etiqueta" novalidate><h3 id="sc-dlg-t">${d.nueva ? 'Nueva etiqueta' : 'Editar etiqueta'}</h3>
        <label class="sc-campo"><span>Nombre</span><input type="text" name="nombre" maxlength="60" autocomplete="off" value="${at(f.nombre)}" placeholder="Por ejemplo: Santo Tomé"></label>
        <label class="sc-campo"><span>Día fijo de la semana <span class="sc-muted">(opcional)</span></span><select name="dia"><option value="">Sin día fijo</option>${DIAS_FIJOS.map(([n, t]) => `<option value="${n}"${Number(f.dia) === n ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
        <p class="sc-dlg-n">Con día fijo, a los clientes con esta etiqueta se les escribe ese día de la semana (el primero desde que les toca).</p>
        <label class="sc-check"><input type="checkbox" name="siempre"${f.siempre ? ' checked' : ''}><span><b>Aparecer aunque ya se les habló</b><small>Figuran cada semana ese día, aunque hayan pedido o se les haya escrito. Solo tiene efecto con un día fijo.</small></span></label>
        ${err}<div class="sc-dlg-pie"><button type="button" class="sc-btn" data-d="et-lista">Cancelar</button><button type="submit" class="sc-accion" data-d-aplicar>Guardar etiqueta</button></div></form>`, 'input[name="nombre"]');
    } else if (d.modo === 'borrar') {
      const e = v2().etiquetas.find(x => x.id === d.borrando); if (!e) { d.modo = 'lista'; return pasoEtiquetas(); }
      abrirDlg(`<div class="sc-dlg-c"><h3 id="sc-dlg-t">¿Borrar la etiqueta «${esc(e.nombre)}»?</h3><p class="sc-dlg-s">Se la saca de los <b>${usoEtiqueta(e.id)}</b> clientes que la tienen y deja de aplicar su día fijo. <b>No cambia pedidos ni clientes.</b></p>${err}
        <div class="sc-dlg-pie"><button type="button" class="sc-btn" data-d="et-lista">Cancelar</button><button type="button" class="sc-accion" data-d="et-borrar-ok">${ico('trash-2', 'ico-sm')}Borrar etiqueta</button></div></div>`, '[data-d="et-lista"]');
    } else {
      const l = v2().etiquetas;
      abrirDlg(`<div class="sc-dlg-c"><h3 id="sc-dlg-t">Etiquetas de grupo</h3><p class="sc-dlg-s">Agrupan clientes (por zona, por ejemplo) y pueden fijar el día en que se les escribe.</p>
        ${l.length ? `<ul class="sc-etl">${l.map(e => `<li><div class="sc-etl-d"><b>${esc(e.nombre)}</b><span class="sc-muted">${e.dia_semana ? `Los ${esc(S.DIAS[e.dia_semana])}${e.siempre ? ' · aparece siempre' : ''}` : 'Sin día fijo'} · ${usoEtiqueta(e.id)} ${usoEtiqueta(e.id) === 1 ? 'cliente' : 'clientes'}</span></div>
          <button type="button" class="sc-btn sc-btn--chico" data-d="et-edit" data-e="${at(e.id)}" aria-label="${at('Editar ' + e.nombre)}">${ico('pencil', 'ico-sm')}Editar</button><button type="button" class="sc-btn sc-btn--chico" data-d="et-borrar" data-e="${at(e.id)}" aria-label="${at('Borrar ' + e.nombre)}">${ico('trash-2', 'ico-sm')}Borrar</button></li>`).join('')}</ul>` : '<p class="sc-vacio">Todavía no hay etiquetas.</p>'}
        ${err}<div class="sc-dlg-pie"><button type="button" class="sc-btn" data-d="cerrar">Cerrar</button><button type="button" class="sc-accion" data-d="et-nueva">${ico('plus', 'ico-sm')}Nueva etiqueta</button></div></div>`, '[data-d="et-nueva"]');
    }
  }
  function abrirEtiquetas() {
    if (!abreEtiquetas()) return;
    E.foco = { etq: true }; E.dlg = { paso: 'etiquetas', modo: 'lista' };
    pasoEtiquetas();
  }
  async function guardarEtiqueta(form) {
    if(!gestionaEtiquetas('etiquetas'))return;
    const d = E.dlg; if (!d || d.modo !== 'form' || E.ocupado) return;
    const nombre = form.querySelector('[name="nombre"]').value.trim(), dia = form.querySelector('[name="dia"]').value, siempre = form.querySelector('[name="siempre"]').checked;
    if (!nombre) return errorDlg('Escribí el nombre de la etiqueta.');
    d.form = { id: d.form.id, nombre, dia, siempre };
    errorDlg(''); ocupar(true);
    let r; try { r = await conPlazo(almacenActual().etiquetaGuardar({ id: d.form.id, nombre, dia_semana: dia ? Number(dia) : null, siempre })); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    ocupar(false);
    if (r && r.ok) { ocupar(true); await recargar(); ocupar(false); d.modo = 'lista'; pasoEtiquetas(); E.aviso = { tono: 'ok', html: esc(`Etiqueta «${nombre}» guardada.`) }; render(); return; }
    errorDlg(`No se pudo guardar${r && r.error ? ': ' + r.error : ''}.`);
  }
  async function borrarEtiqueta() {
    if(!gestionaEtiquetas('borrar_etiqueta'))return;
    const d = E.dlg; if (!d || d.modo !== 'borrar' || E.ocupado) return;
    errorDlg(''); ocupar(true);
    let r; try { r = await conPlazo(almacenActual().etiquetaBorrar(d.borrando)); } catch (e) { r = { ok: false, error: String((e && e.message) || e) }; }
    ocupar(false);
    if (r && r.ok) { ocupar(true); await recargar(); ocupar(false); d.modo = 'lista'; pasoEtiquetas(); render(); return; }
    errorDlg(`No se pudo borrar${r && r.error ? ': ' + r.error : ''}.`);
  }

  // ── Avisos «Dejó de llevar»: producto retirado, con reemplazo, o excepción de este cliente ──
  const claveProd = nombre => S.norm(S.nombreProducto(nombre));
  function abrirAviso(k, claveProducto) {
    const c = clienteDe(k); if (!c || !puedeEditar()) return;
    const q = c.dejoDeTodos.find(x => x.clave === claveProducto); if (!q) return;
    E.foco = { k, acc: 'resolver', e: claveProducto }; E.dlg = { k, paso: 'aviso', producto: claveProducto };
    const afectados = S.alcanceAviso(E.calc, claveProducto);
    const cat = ((estadoApp() && estadoApp().products) || []), delCatalogo = cat.find(p => claveProd(p.n) === claveProducto);
    const baja = delCatalogo && delCatalogo.act === false ? `<p class="sc-dlg-n">${ico('info', 'ico-sm')}Está dado de baja en Productos.</p>` : '';
    const lista = afectados.slice(0, 8).map(a => esc(a.nombre)).join(', ') + (afectados.length > 8 ? ` y ${afectados.length - 8} más` : '');
    const opciones = cat.filter(p => p.act !== false && claveProd(p.n) !== claveProducto).map(p => `<option value="${at(p.n)}"></option>`).join('');
    const chips = MOTIVOS_EXCEPCION.map(m => `<label class="sc-chipsel"><input type="radio" name="motivo" value="${at(m)}"><span>${esc(m)}</span></label>`).join('');
    abrirDlg(`<form class="sc-dlg-c" data-d="form-aviso" novalidate><h3 id="sc-dlg-t">¿Qué pasó con ${esc(q.nombre)}?</h3>
      <p class="sc-dlg-s"><b>${esc(c.nombre)}</b> lo llevó ${q.veces} ${q.veces === 1 ? 'vez' : 'veces'}; la última, hace ${q.hace} ${q.hace === 1 ? 'día' : 'días'}.</p>${baja}
      <div class="sc-radios" role="radiogroup" aria-label="Qué pasó con el producto">
        <label class="sc-radio sc-radio--g"><input type="radio" name="regla" value="retirado"><span><b>Ya no lo vendemos</b><small>Se deja de avisar en todos los clientes.</small></span></label>
        <label class="sc-radio sc-radio--g"><input type="radio" name="regla" value="reemplazo"><span><b>Hay otro producto parecido</b><small>En todos los clientes se ve quién ya lleva el otro y a quién ofrecérselo.</small></span></label>
        <label class="sc-radio sc-radio--g"><input type="radio" name="regla" value="excepcion"><span><b>Es algo de este cliente</b><small>Se deja de avisar solo en ${esc(c.nombre)}.</small></span></label></div>
      <div class="sc-sub-campos" data-para="reemplazo" hidden><label class="sc-campo"><span>¿Cuál es el otro producto?</span><input type="text" name="sustituto" list="sc-dl-prods" autocomplete="off" placeholder="Escribí y elegí de la lista"></label><datalist id="sc-dl-prods">${opciones}</datalist></div>
      <div class="sc-sub-campos" data-para="excepcion" hidden><fieldset class="sc-fs"><legend>Motivo <span class="sc-muted">(opcional)</span></legend><div class="sc-chipsels">${chips}</div></fieldset>
        <label class="sc-campo"><span>Nota <span class="sc-muted">(opcional)</span></span><textarea name="nota" rows="2" maxlength="500"></textarea></label>
        <label class="sc-campo"><span>Revisar el <span class="sc-muted">(opcional)</span></span><input type="date" name="revision" class="sc-fecha-in" min="${at(F.sumarDias(hoy(), 1))}"></label>
        <p class="sc-dlg-n">Si vuelve a comprarlo y lo deja otra vez, se avisa de nuevo.</p></div>
      <div class="sc-alcance" data-para="retirado reemplazo" hidden>${ico('users', 'ico-sm')}<p><b>Vale para todos los clientes.</b> Hoy ${afectados.length === 1 ? 'lo dejó 1' : `lo dejaron ${afectados.length}`}: ${lista}.</p></div>
      <p class="sc-dlg-err" role="alert" hidden></p>
      <div class="sc-dlg-pie"><button type="button" class="sc-btn" data-d="cerrar">Cancelar</button><button type="submit" class="sc-accion" data-d-aplicar>Guardar</button></div></form>`, 'input[name="regla"]');
  }
  function sincronizarAviso(form) {
    const v = (form.querySelector('input[name="regla"]:checked') || {}).value || '';
    form.querySelectorAll('[data-para]').forEach(x => { x.hidden = !x.dataset.para.split(' ').includes(v); });
    const b = form.querySelector('[data-d-aplicar]'); if (b) b.textContent = v === 'retirado' || v === 'reemplazo' ? 'Guardar para todos' : 'Guardar';
  }
  async function guardarAviso(form) {
    const k = E.dlg && E.dlg.k, cp = E.dlg && E.dlg.producto, c = clienteDe(k); if (!c || E.ocupado) return;
    const q = c.dejoDeTodos.find(x => x.clave === cp), tipo = (form.querySelector('input[name="regla"]:checked') || {}).value;
    if (!q) return errorDlg('Este aviso ya no figura: la pantalla se actualizó.');
    if (!tipo) return errorDlg('Elegí qué pasó con el producto.');
    const p = { tipo, producto: q.nombre, productoNombre: q.nombre };
    if (tipo === 'reemplazo') {
      const txt = form.querySelector('[name="sustituto"]').value.trim();
      const prod = ((estadoApp() && estadoApp().products) || []).find(x => x.act !== false && S.norm(x.n) === S.norm(txt));
      if (!prod) return errorDlg('Elegí el otro producto de la lista del catálogo.');
      if (claveProd(prod.n) === cp) return errorDlg('El otro producto tiene que ser distinto.');
      p.sustituto = prod.n; p.sustitutoNombre = prod.n;
    }
    if (tipo === 'excepcion') {
      p.clave = c.clave; p.nombre = c.nombre; p.motivo = (form.querySelector('input[name="motivo"]:checked') || {}).value || '';
      p.nota = form.querySelector('[name="nota"]').value.trim(); p.revision = form.querySelector('[name="revision"]').value || '';
      if (p.revision && p.revision <= hoy()) return errorDlg('La fecha de revisión tiene que ser posterior a hoy.');
    }
    errorDlg(''); ocupar(true);
    const r = await almacenActual().crearRegla(p);
    ocupar(false);
    if (r.ok) { ocupar(true); await recargar(); ocupar(false); cerrarDlg(); avisoRegla(tipo === 'retirado' ? `${q.nombre}: ya no se vende. No se avisa más.` : tipo === 'reemplazo' ? `${q.nombre}: se ofrece ${p.sustituto}.` : `${q.nombre}: no se avisa más en ${c.nombre}.`, r.id); }
    else errorDlg(`No se pudo guardar${r.error ? ': ' + r.error : ''}.`);
  }
  // Las reglas se deshacen desde el aviso (reactiva el aviso, que se vuelve a calcular con el historial) o desde «Cambios de productos».
  const avisoRegla = (texto, reglaId) => avisoAccion(texto, { regla: reglaId });
  function abrirReactivar(k, reglaId, tipo) {
    const c = clienteDe(k); if (!c || !puedeEditar()) return;
    const global = tipo === 'retirado' || tipo === 'cambio' || tipo === 'alternativa';
    E.foco = { k, acc: 'reactivar', e: reglaId }; E.dlg = { k, paso: 'reactivar', regla: reglaId };
    abrirDlg(`<div class="sc-dlg-c" data-d="reactivar"><h3 id="sc-dlg-t">¿Volver a avisar?</h3>
      <p class="sc-dlg-s">${global ? 'Se vuelve a mirar en <b>todos los clientes</b> quién dejó de llevar este producto.' : `Se vuelve a mirar si <b>${esc(c.nombre)}</b> dejó de llevar este producto.`}</p>
      <p class="sc-dlg-err" role="alert" hidden></p>
      <div class="sc-dlg-pie"><button type="button" class="sc-btn" data-d="cerrar">Cancelar</button><button type="button" class="sc-accion" data-d="reactivar-ok">${global ? 'Avisar en todos' : 'Volver a avisar'}</button></div></div>`, '[data-d="reactivar-ok"]');
  }
  async function reactivar() {
    const id = E.dlg && E.dlg.regla; if (!id || E.ocupado) return;
    errorDlg(''); ocupar(true);
    const r = await almacenActual().cerrarRegla(id);
    ocupar(false);
    if (r.ok) { ocupar(true); await recargar(); ocupar(false); cerrarDlg(); render(); toastCorto('Se vuelve a avisar.'); }
    else errorDlg(`No se pudo reactivar${r.error ? ': ' + r.error : ''}.`);
  }

  // ── Arrastrar (PC): se agarra una tarjeta y se suelta en otro día (mover). Con teclado y en
  //    celular se usa «Cambiar» de la ficha. El estilo es el de Pedidos (copia flotante que sigue al cursor, hueco en el lugar de origen). ──
  function iniciarArrastre(ev, el) {
    if (!puedeEditar() || E.ocupado || ev.button !== 0 || ev.pointerType === 'touch' || !ancho() || E.guardando.has(el.dataset.k)) return;
    E.arr = { k: el.dataset.k, el, sx: ev.clientX, sy: ev.clientY, x: ev.clientX, y: ev.clientY, activo: false, id: ev.pointerId, zona: null, raf: 0 };
    try { el.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura: igual funciona dentro de la ventana */ }
  }
  // ¿Se puede soltar acá? Un día de hoy en adelante (si hay agenda).
  const zonaValida = z => !!z && z.dataset.zona === 'dia' && puedeAgendar() && z.dataset.fecha >= hoy();
  function empezarArrastre(a) {
    a.activo = true; cerrarToast();
    document.body.classList.add('sc-arrastrando'); $('cl-raiz').classList.add('sc--arr');
    a.el.classList.add('daytask--arr');
    const r = a.el.getBoundingClientRect(); a.dx = a.sx - r.left; a.dy = a.sy - r.top;
    const pos = document.createElement('div'); pos.className = 'sc-ghost-pos';
    const clon = a.el.cloneNode(true); clon.classList.remove('daytask--arr'); clon.classList.add('sc-ghost-card'); clon.removeAttribute('data-sc'); clon.removeAttribute('aria-current'); clon.style.width = r.width + 'px';
    pos.appendChild(clon); document.body.appendChild(pos); a.ghost = pos;
    const vuelta = () => {
      if (E.arr !== a) return;
      const zona = 90, dy = a.y < zona ? -Math.ceil((zona - a.y) / 5) : (a.y > window.innerHeight - zona ? Math.ceil((a.y - (window.innerHeight - zona)) / 5) : 0); if (dy) window.scrollBy(0, dy);
      a.raf = requestAnimationFrame(vuelta);
    };
    a.raf = requestAnimationFrame(vuelta);
    posicionar(a);
  }
  function posicionar(a) {
    a.ghost.style.transform = `translate(${a.x - a.dx}px, ${a.y - a.dy}px)`;
    const el = document.elementFromPoint(a.x, a.y), z = el && el.closest ? el.closest('[data-zona]') : null, nueva = zonaValida(z) ? z : null;
    if (nueva !== a.zona) { if (a.zona) a.zona.classList.remove('sc-zona--sobre'); if (nueva) nueva.classList.add('sc-zona--sobre'); a.zona = nueva; }
    // sobre «Esta semana» / «Semana que viene»: tras un instante se cambia de semana (la tarjeta sigue en la mano)
    const sb = el && el.closest ? el.closest('[data-sc="semana"]') : null;
    if (sb && Number(sb.dataset.s) !== E.semana) { if (a.dwell !== sb) { clearTimeout(a.dt); a.dwell = sb; a.dt = setTimeout(() => { if (E.arr === a) { E.semana = Number(sb.dataset.s); a.zona = null; Clientes.pintar(); posicionar(a); } }, 450); } }
    else if (a.dwell) { clearTimeout(a.dt); a.dwell = null; }
  }
  function moverArrastre(ev) {
    const a = E.arr; if (!a || ev.pointerId !== a.id) return;
    if (!a.activo) { if (Math.hypot(ev.clientX - a.sx, ev.clientY - a.sy) < 6) return; empezarArrastre(a); }
    a.x = ev.clientX; a.y = ev.clientY; posicionar(a);
  }
  function limpiarArrastre() {
    const a = E.arr; if (!a) return;
    cancelAnimationFrame(a.raf); clearTimeout(a.dt);
    if (a.ghost) a.ghost.remove();
    document.body.classList.remove('sc-arrastrando'); const r = $('cl-raiz'); if (r) r.classList.remove('sc--arr');
    document.querySelectorAll('.sc-zona--sobre').forEach(x => x.classList.remove('sc-zona--sobre'));
    a.el.classList.remove('daytask--arr');
    try { a.el.releasePointerCapture(a.id); } catch (e) { /* ya no la tenía */ }
    E.arr = null;
    if (E.renderPendiente && !$('sc-dlg')?.open) { E.renderPendiente = false; render(); }
  }
  function soltarArrastre(ev) {
    const a = E.arr; if (!a || ev.pointerId !== a.id) return;
    const fue = a.activo, k = a.k, z = a.zona, zona = z && z.dataset.zona, fecha = z && z.dataset.fecha;
    limpiarArrastre();
    if (!fue) return;   // fue un clic: lo resuelve el evento click (abre la ficha)
    E.sinClick = true; setTimeout(() => { E.sinClick = false; }, 60);
    if (zona === 'dia') moverA(k, fecha);
  }
  const cancelarArrastre = () => { if (E.arr) limpiarArrastre(); };

  document.addEventListener('pointerdown', ev => { const a = ev.target.closest && ev.target.closest('#cl-raiz .daytask[data-arr]'); if (a) iniciarArrastre(ev, a); });
  document.addEventListener('pointermove', moverArrastre);
  document.addEventListener('pointerup', soltarArrastre);
  document.addEventListener('pointercancel', cancelarArrastre);
  window.addEventListener('blur', cancelarArrastre);
  // Al pasar de PC a celular (o al revés) el calendario cambia de forma
  if (window.matchMedia) { const mq = window.matchMedia('(min-width: 1024px)'), alCambiar = () => { if (pestana() === 'clientes' && E.calc) render(); }; if (mq.addEventListener) mq.addEventListener('change', alCambiar); else if (mq.addListener) mq.addListener(alCambiar); }

  document.addEventListener('click', ev => {
    const d = ev.target.closest && ev.target.closest('#sc-dlg [data-d]');
    if (d) {
      const a = d.dataset.d;
      if (a === 'cerrar') cerrarDlg();
      else if (a === 'et-nueva') { E.dlg = Object.assign(E.dlg, { modo: 'form', nueva: true, form: { id: idNuevo(), nombre: '', dia: '', siempre: false } }); pasoEtiquetas(); }
      else if (a === 'et-edit') { const e = v2().etiquetas.find(x => x.id === d.dataset.e); if (e) { E.dlg = Object.assign(E.dlg, { modo: 'form', nueva: false, form: { id: e.id, nombre: e.nombre, dia: e.dia_semana || '', siempre: !!e.siempre } }); pasoEtiquetas(); } }
      else if (a === 'et-borrar') { E.dlg = Object.assign(E.dlg, { modo: 'borrar', borrando: d.dataset.e }); pasoEtiquetas(); }
      else if (a === 'et-borrar-ok') borrarEtiqueta();
      else if (a === 'et-lista') { E.dlg.modo = 'lista'; pasoEtiquetas(); }
      else if (a === 'reactivar-ok') reactivar();
      return;
    }
    const t = ev.target.closest && ev.target.closest('#sc-toast [data-sc]');
    if (t) { if (t.dataset.sc === 'deshacer') deshacer(); else cerrarToast(); return; }
    const b = ev.target.closest && ev.target.closest('#cl-raiz [data-sc], #cl-ficha [data-sc]');
    if (!b) return;
    const a = b.dataset.sc, k = b.dataset.k;
    if (a === 'semana') { E.semana = Number(b.dataset.s); Clientes.pintar(); }
    else if (a === 'et-toggle') cambiarEtiqueta(k, b.dataset.e);
    else if (a === 'reintentar') pedirHistorial();
    else if (a === 'reintentar-datos') cargarDatos();
    else if (a === 'cerrar-aviso') { E.aviso = null; render(); }
    else if (a === 'resolver') abrirAviso(k, b.dataset.e);
    else if (a === 'reactivar') abrirReactivar(k, b.dataset.e, b.dataset.t);
  });
  document.addEventListener('submit', ev => {
    const f = ev.target; if (!f || !f.matches) return;
    if (f.matches('#sc-dlg form[data-d="form-aviso"]')) { ev.preventDefault(); guardarAviso(f); }
    else if (f.matches('#sc-dlg form[data-d="form-etiqueta"]')) { ev.preventDefault(); guardarEtiqueta(f); }
  });
  document.addEventListener('change', ev => {
    const f = ev.target.closest && ev.target.closest('#sc-dlg form[data-d="form-aviso"]'); if (f && ev.target.name === 'regla') sincronizarAviso(f);
    const t = ev.target;
    if (t && t.matches && t.matches('select[data-sc="vendedor-sel"]')) cambiarVendedor(t.dataset.k, t.value);
  });
  // Teclado: flechas arriba/abajo pasan de una tarjeta a otra (abrirla es Enter o Espacio); Escape cancela un arrastre.
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && E.arr) { ev.preventDefault(); cancelarArrastre(); return; }
    const raiz = $('cl-raiz'); if (!raiz || !raiz.contains(ev.target)) return;
    const cl = ev.target.classList; if (!cl) return;
    const sel = cl.contains('daytask') ? '.daytask' : '';
    if (!sel || (ev.key !== 'ArrowDown' && ev.key !== 'ArrowUp')) return;
    const filas = [...raiz.querySelectorAll(sel)].filter(x => x.offsetParent !== null), i = filas.indexOf(ev.target), j = i + (ev.key === 'ArrowDown' ? 1 : -1);
    if (filas[j]) { ev.preventDefault(); filas[j].focus(); }
  });
  window.SegUI = {
    abrir, render, aplicarAcceso, puedeVer, puedeCelular, cerrarVentanas, pedirHistorial, cargarDatos, contexto, verCliente, asegurar,
    // Para el módulo Clientes (clientes.js y clientes-ficha.js). Las que guardan devuelven si quedó guardado.
    recargar, escribio, otroDia, agendaEnVivo, pausar, retomar: k => cerrarDecision(k, 'retomado'), registrar: registrarResultado, pedidosDe, cancelados, reposiciones, preparar: prepararSeguimiento, abrirEtiquetas,
    contactos: k => cargarContactos(k), datos, avisoDeshacer: (texto, fn) => avisoAccion(texto, { fn }),
    puede: () => ({ editar: puedeEditar(), agendar: puedeAgendar(), etiquetas: !!abreEtiquetas() }),
    // Administración cambió pedidos o clientes: se descarta el cálculo guardado para rehacerlo con los datos nuevos.
    invalidar() { E.huella = ''; E.calc = null; },
    alRefrescar() {
      if (pestana() !== 'clientes') { cerrarVentanas(); return; }
      render();
      if (Date.now() - E.datos.ts > DATOS_VIEJOS_MS && !E.datos.cargando && E.datos.estado !== 'pendiente' && !E.dlg && !E.arr && !E.guardando.size) cargarDatos(true);
    },
    _estado: E, _plazo: PLAZO,
  };
})();
