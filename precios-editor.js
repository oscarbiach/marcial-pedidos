(function () {
  'use strict';
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxnAHpiGHnLkX5CDKa18bZIMq3ApS-zd0HnYcWggt3eKWvEiLzOZaI6ifM2tvNbqU1WfQ/exec';
  const SHEET = 'https://docs.google.com/spreadsheets/d/1yMz5279kaZgj627z9x4rg0TYqO-HNuFZieT7-eugwgg/edit#gid=2040565669';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const money = value => value === null ? '—' : value.toLocaleString('es-AR', {style:'currency', currency:'ARS', maximumFractionDigits:2});
  const identity = item => JSON.stringify(item.identidad);
  const state = {items:[], query:'', category:'', filter:'todos', selected:null, draft:null, operation:null,
    busy:false, loading:false, error:'', saved:'', status:'', timer:null, open:false, generation:0, uncertain:false};

  async function api(action, data = {}) {
    const session = await sb.auth.getSession();
    const token = session.data?.session?.access_token;
    if (!token) throw new Error('Tu sesión venció. Volvé a ingresar.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55000);
    try {
      // text/plain evita un preflight que Apps Script no ofrece. El servidor verifica el JWT y el permiso.
      const response = await fetch(ENDPOINT, {method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({accion:action, token, ...data}), signal:controller.signal, credentials:'omit', redirect:'follow'});
      if (!response.ok) throw new Error('No se pudo conectar con la lista. Reintentá.');
      let result;
      try { result = await response.json(); }
      catch (_) { throw new Error('El servicio de precios no respondió correctamente. Reintentá.'); }
      if (!result.ok) { const error = new Error(result.mensaje); error.code = result.codigo; throw error; }
      return result.datos;
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof TypeError) {
        throw new Error('No llegó la confirmación. Reintentá el mismo guardado para comprobarlo.');
      }
      throw error;
    } finally { clearTimeout(timeout); }
  }
  function mount() {
    const root = $('adm-precios');
    if (root.firstChild) return;
    root.innerHTML = `<div class="pe-tools">
      <input id="pe-search" type="search" placeholder="Buscar producto o código Dubix…" aria-label="Buscar precio">
      <select id="pe-category" aria-label="Rubro"><option value="">Todos los rubros</option></select>
      <select id="pe-filter" aria-label="Publicación"><option value="todos">Todos</option><option value="publicos">Publicados</option><option value="internos">Internos</option><option value="revisar">Para revisar</option></select>
      <button type="button" class="adm-btn" data-pe="refresh">Actualizar</button>
      <button type="button" class="adm-btn" data-pe="history">Historial</button>
      <a href="${SHEET}" target="_blank" rel="noopener">Abrir Sheets</a>
    </div><div id="pe-message" role="status" aria-live="polite"></div>
    <div class="pe-layout"><div class="pe-list" id="pe-list"></div><div class="pe-detail" id="pe-detail"></div></div>`;
    $('pe-search').value = state.query;
    $('pe-filter').value = state.filter;
    root.addEventListener('input', event => {
      if (event.target.id === 'pe-search') {state.query = event.target.value; renderList();}
      const field = event.target.dataset.peField;
      if (field && state.draft && !state.busy && !state.uncertain) {
        state.draft[field] = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
        state.error = ''; renderMessages();
      }
    });
    root.addEventListener('change', event => {
      if (event.target.id === 'pe-category') state.category = event.target.value;
      if (event.target.id === 'pe-filter') state.filter = event.target.value;
      renderList();
    });
    root.addEventListener('click', event => {
      const button = event.target.closest('[data-pe]');
      if (!button) return;
      const action = button.dataset.pe;
      if (action === 'select') select(state.items[Number(button.dataset.index)]);
      if (action === 'refresh') load();
      if (action === 'save') save();
      if (action === 'cancel') cancel();
      if (action === 'history') history();
      if (action === 'back') {
        if (hasChanges()) {state.error = 'Guardá o descartá el cambio antes de volver.'; renderMessages(); return;}
        state.selected = null; state.draft = null; renderDetail(); renderList();
      }
    });
  }
  function renderMessages() {
    const message = $('pe-message');
    if (!message) return;
    message.className = state.error ? 'pe-message pe-error' : 'pe-message';
    message.textContent = state.error || (state.loading ? 'Leyendo la lista original…' : state.saved || `${state.items.length} productos en la lista original`);
  }
  function renderList() {
    const list = $('pe-list');
    if (!list) return;
    const query = norm(state.query);
    const rows = state.items.map((item, index) => ({item, index})).filter(({item}) => {
      const matches = norm(item.identidad.nombre + ' ' + item.identidad.codigo).includes(query);
      const category = !state.category || item.identidad.rubro === state.category;
      const filter = state.filter === 'todos' || state.filter === 'revisar' && item.motivo ||
        state.filter === 'publicos' && item.precios.publicar || state.filter === 'internos' && !item.precios.publicar;
      return matches && category && filter;
    });
    list.innerHTML = `<table><thead><tr><th>Producto</th><th>Kilo</th><th>Unidad</th><th>Caja / pack</th><th>Publicar</th></tr></thead><tbody>${rows.map(({item:p,index}) =>
      `<tr class="${state.selected && identity(state.selected) === identity(p) ? 'pe-selected' : ''}"><td><button type="button" data-pe="select" data-index="${index}" ${state.busy || state.uncertain || state.loading ? 'disabled' : ''}>${esc(p.identidad.nombre)}</button><small>${esc(p.identidad.codigo || 'Sin código')} · ${esc(p.identidad.rubro)}${p.motivo ? ' · Revisar' : ''}</small></td><td>${money(p.precios.kilo)}</td><td>${money(p.precios.unidad)}</td><td>${money(p.precios.caja)}</td><td>${p.precios.publicar ? 'Sí' : 'No'}</td></tr>`
    ).join('')}</tbody></table>${!rows.length ? '<p class="pe-empty">No hay productos para esta búsqueda.</p>' : ''}`;
    $('adm-precios').classList.toggle('pe-editing', Boolean(state.selected));
  }
  function select(item) {
    if (state.busy || state.uncertain || state.loading) return;
    if (state.selected && hasChanges()) {state.error = 'Guardá o descartá el cambio abierto antes de elegir otro producto.'; renderMessages(); return;}
    state.selected = item;
    state.draft = {kilo:inputValue(item.precios.kilo), unidad:inputValue(item.precios.unidad), caja:inputValue(item.precios.caja), publicar:item.precios.publicar};
    state.operation = null; state.error = ''; state.saved = ''; state.status = '';
    renderDetail(); renderList(); renderMessages();
  }
  const inputValue = value => value === null ? '' : String(value).replace('.', ',');
  function hasChanges() {
    if (!state.selected || !state.draft) return false;
    return ['kilo','unidad','caja'].some(k => state.draft[k] !== inputValue(state.selected.precios[k])) || state.draft.publicar !== state.selected.precios.publicar;
  }
  function renderDetail() {
    const detail = $('pe-detail'), p = state.selected;
    if (!detail) return;
    if (!p) {detail.innerHTML = '<p class="pe-empty">Elegí un producto para editar su precio o publicación.</p>'; return;}
    const disabled = state.busy || state.uncertain || state.loading;
    detail.innerHTML = `<button type="button" class="adm-btn pe-back" data-pe="back" ${disabled ? 'disabled' : ''}>Volver a la lista</button>
      <h3>${esc(p.identidad.nombre)}</h3><p class="pe-subtitle">${esc(p.identidad.rubro)} · Código Dubix ${esc(p.identidad.codigo || 'pendiente')}</p>
      ${p.motivo ? `<p class="pe-warning">${esc(p.motivo)}</p>` : ''}
      ${['kilo','unidad','caja'].map((key,index) => `<label class="pe-field">${['Precio por kilo','Precio por unidad',p.tipoCaja === 'PACK' ? 'Precio por pack' : 'Precio por caja'][index]}
        <input data-pe-field="${key}" type="text" inputmode="decimal" autocomplete="off" value="${esc(state.draft[key])}" ${disabled || p.motivo || p.bloqueados[key] ? 'disabled' : ''}>
        ${p.bloqueados[key] ? '<small>Calculado por fórmula en Sheets.</small>' : ''}</label>`).join('')}
      <p class="pe-help">Dejá vacío el precio de una modalidad que no usás. Los importes son precios de venta.</p>
      <label class="pe-publish"><input type="checkbox" data-pe-field="publicar" ${state.draft.publicar ? 'checked' : ''} ${disabled || p.motivo || p.bloqueados.publicar ? 'disabled' : ''}> Publicar en la lista para clientes</label>
      <div class="pe-actions"><button type="button" class="adm-btn primario" data-pe="save" ${state.busy || state.loading || p.motivo ? 'disabled' : ''}>${state.busy ? 'Guardando…' : state.uncertain ? 'Reintentar guardado' : 'Guardar cambios'}</button><button type="button" class="adm-btn" data-pe="cancel" ${disabled ? 'disabled' : ''}>Descartar</button></div>
      <p id="pe-status" class="pe-status" role="status">${esc(state.status)}</p>`;
  }
  async function load() {
    if (state.loading || state.busy || state.uncertain) return;
    if (hasChanges()) {state.error = 'Guardá o descartá el cambio abierto antes de actualizar.'; renderMessages(); return;}
    const generation = ++state.generation;
    state.loading = true; state.error = ''; renderMessages(); renderList(); renderDetail();
    try {
      const data = await api('listar');
      if (!state.open || generation !== state.generation) return;
      const previous = state.selected;
      state.items = data.productos;
      state.loading = false;
      const categories = [...new Set(state.items.map(p => p.identidad.rubro))];
      $('pe-category').innerHTML = '<option value="">Todos los rubros</option>' + categories.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      $('pe-category').value = state.category;
      state.selected = null; state.draft = null;
      if (previous) {const next = state.items.find(p => identity(p) === identity(previous)); if (next) select(next);}
      renderList(); renderDetail();
    } catch (error) {if (state.open && generation === state.generation) state.error = error.message;}
    finally {if (generation === state.generation) {state.loading = false; renderMessages(); renderList(); renderDetail();}}
  }
  function changes() {
    const patch = {};
    for (const key of ['kilo','unidad','caja']) {
      const value = state.draft[key].trim();
      if (value === inputValue(state.selected.precios[key])) continue;
      if (value && !/^\d+(?:[.,]\d+)?$/.test(value)) throw new Error('Ingresá el importe sin separadores de miles. Podés usar coma para los decimales.');
      const parsed = value ? Number(value.replace(',', '.')) : null;
      if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1000000000)) throw new Error('El precio debe ser mayor a cero. Para quitarlo, dejá el campo vacío.');
      if (parsed !== state.selected.precios[key]) patch[key] = parsed;
    }
    if (state.draft.publicar !== state.selected.precios.publicar) patch.publicar = state.draft.publicar;
    return patch;
  }
  async function save() {
    if (state.busy || state.loading || !state.selected || state.selected.motivo) return;
    try {
      if (!state.operation) {
        const patch = changes();
        if (!Object.keys(patch).length) {cancel(); state.saved = 'No hay cambios para guardar.'; renderMessages(); return;}
        state.operation = {operacion:crypto.randomUUID(), identidad:state.selected.identidad, version:state.selected.version, cambios:patch};
      }
    } catch (error) {state.error = error.message; renderMessages(); return;}
    state.busy = true; state.error = ''; renderMessages(); renderDetail(); renderList();
    const operation = state.operation;
    try {
      const result = await api('guardar', operation);
      if (!state.open || operation !== state.operation) return;
      const index = state.items.findIndex(p => identity(p) === identity(result.producto));
      if (index >= 0) state.items[index] = result.producto;
      state.uncertain = false; state.busy = false; state.operation = null;
      state.selected = null; state.draft = null; select(result.producto);
      state.saved = 'Guardado en Sheets.';
      state.status = 'Comprobando la lista pública…';
      checkPublication(identity(result.producto));
    } catch (error) {
      if (!state.open || operation !== state.operation) return;
      state.error = error.message;
      state.uncertain = !['CONFLICTO','IDENTIDAD','FORMULA','VALOR','SOLICITUD','PERMISO','SESION','CONFIGURACION','COMPROBAR'].includes(error.code);
      if (!state.uncertain) state.operation = null;
    } finally {if (state.open) {state.busy = false; renderMessages(); renderDetail(); renderList();}}
  }
  async function checkPublication(selectedKey) {
    clearTimeout(state.timer);
    if (!state.open || !state.selected || identity(state.selected) !== selectedKey) return;
    try {
      const result = await api('estado', {identidad:state.selected.identidad});
      if (!state.open || !state.selected || identity(state.selected) !== selectedKey) return;
      if (result.version !== state.selected.version) {
        state.status = 'Hubo otro cambio en Sheets después de este guardado. Actualizá para verlo.';
        if ($('pe-status')) $('pe-status').textContent = state.status;
        return;
      }
      state.status = result.coincide ? (result.publicar ? 'La lista pública ya muestra estos valores.' : 'El producto ya está fuera de la lista pública.') : 'Guardado. La lista pública todavía se está actualizando.';
      if (!result.coincide) state.timer = setTimeout(() => checkPublication(selectedKey), 20000);
    } catch (_) {
      if (state.open && state.selected && identity(state.selected) === selectedKey) state.status = 'Guardado en Sheets. No se pudo comprobar todavía la lista pública.';
    }
    if ($('pe-status')) $('pe-status').textContent = state.status;
  }
  function cancel() {
    if (state.busy || state.uncertain) return;
    const selected = state.selected;
    state.selected = null; state.draft = null; state.operation = null; state.error = '';
    if (selected) select(selected);
  }
  async function history() {
    if (state.busy || state.uncertain || hasChanges()) {state.error = 'Guardá o descartá el cambio abierto antes de ver el historial.'; renderMessages(); return;}
    state.selected = null; state.draft = null; renderList();
    $('pe-detail').innerHTML = '<p class="pe-empty">Cargando historial…</p>';
    try {
      const entries = await api('historial');
      if (!state.open || state.selected) return;
      $('pe-detail').innerHTML = '<button type="button" class="adm-btn pe-back" data-pe="back">Volver a la lista</button><h3>Últimos cambios</h3>' + (entries.map(e => `<article class="pe-history"><b>${esc(e.nombre)}</b><small>${esc(new Date(e.en).toLocaleString('es-AR'))} · ${esc(e.autor)}</small>${e.campos.map(c => `<div>${esc({kilo:'Kilo',unidad:'Unidad',caja:'Caja / pack',publicar:'Publicar'}[c])} · ${c === 'publicar' ? (e.antes[c] ? 'Sí' : 'No') : money(e.antes[c])} → ${c === 'publicar' ? (e.despues[c] ? 'Sí' : 'No') : money(e.despues[c])}</div>`).join('')}</article>`).join('') || '<p>No hay cambios registrados desde la app.</p>');
      $('adm-precios').classList.add('pe-editing');
    } catch (error) {state.error = error.message; renderMessages();}
  }
  function close() {
    state.open = false; state.generation++; state.loading = false; clearTimeout(state.timer);
    state.items = []; state.selected = null; state.draft = null; state.operation = null; state.uncertain = false; state.busy = false;
    const root = $('adm-precios'); if (root) root.replaceChildren();
  }
  window.addEventListener('beforeunload', event => {
    if (hasChanges() || state.busy || state.uncertain) {event.preventDefault(); event.returnValue = '';}
  });
  window.PreciosEditor = {
    abrir() {if (!window.GestionUI?.admin()) return; state.open = true; mount(); if (!state.items.length) load();},
    cerrar:close
  };
})();
