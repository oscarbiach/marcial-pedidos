// El reloj, el detalle diario y el CSV usan los mismos tramos de bitacora_leer.
window.BitacoraAsistencia = (() => {
  const diaArg = ms => new Date(ms - 3 * 3600000).toISOString().slice(0, 10);
  const inicioDia = dia => Date.parse(dia + 'T00:00:00-03:00');
  const horaArg = valor => new Date(Date.parse(valor) - 3 * 3600000).toISOString().slice(11, 16);
  const marca = valor => valor ? fmtDate(diaArg(Date.parse(valor))) + ' ' + horaArg(valor) : '';
  const duracion = ms => {
    const s = Math.floor(ms / 1000);
    return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(n => String(n).padStart(2, '0')).join(':');
  };

  function tramosDelDia(jornadas, dia, corte) {
    const inicio = inicioDia(dia), fin = Math.min(inicio + 86400000, corte);
    const tramos = [];
    for (const j of jornadas) {
      const entrada = Date.parse(j.entrada), salida = j.salida ? Date.parse(j.salida) : corte;
      if (entrada > fin || entrada >= inicio + 86400000 || salida <= inicio) continue;
      tramos.push({j, ms: Math.max(0, Math.min(fin, salida) - Math.max(inicio, entrada))});
    }
    // Distribuir fracciones de segundo dentro del día mantiene la suma de los
    // renglones igual al total visible, incluso con varias pausas.
    tramos.sort((a, b) => Date.parse(a.j.entrada) - Date.parse(b.j.entrada));
    const acumulado = new Map();
    for (const t of tramos) {
      const previo = acumulado.get(t.j.user_id) || 0, siguiente = previo + t.ms;
      acumulado.set(t.j.user_id, siguiente);
      t.ms = (Math.floor(siguiente / 1000) - Math.floor(previo / 1000)) * 1000;
    }
    return tramos;
  }

  const total = tramos => tramos.reduce((s, t) => s + t.ms, 0);
  const normalizar = texto => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
  const atributo = valor => escAttr(esc(valor));

  function detalle(tramos, permitirCorreccion=false) {
    if (!tramos.length) return '<p>No hay horarios registrados para este día.</p>';
    return '<ul class="bt-tramos">' + tramos.map(({j, ms}) => `<li>
      <span>Entrada <b>${marca(j.entrada)}</b></span>
      <span>${j.fin_pausa ? 'Pausa' : 'Salida'} <b>${marca(j.salida) || 'Pendiente'}</b></span>
      <span>Tiempo en el día <b>${duracion(ms)}</b></span>
      ${permitirCorreccion ? `<button data-bt="editar" data-id="${atributo(j.id)}">Corregir horario</button>` : ''}</li>`).join('') + '</ul>';
  }

  function personal(d, corte) {
    const dia = diaArg(corte), tramos = tramosDelDia(d.jornadas, dia, corte);
    return `<section class="bt-hoy"><span>Tiempo trabajado hoy</span>
      <strong id="bt-reloj" role="timer" aria-live="off">${duracion(total(tramos))}</strong>
      <details id="bt-marcas-hoy"><summary>Mis fichajes de hoy</summary>${detalle(tramos)}</details></section>`;
  }

  function actualizarReloj(d, corte) {
    const reloj = document.getElementById('bt-reloj');
    if (reloj) reloj.textContent = duracion(total(tramosDelDia(d.jornadas, diaArg(corte), corte)));
  }

  function tablero(d, dia, busqueda, abiertos) {
    const corte = Date.parse(d.ahora), hoy = diaArg(corte);
    const porPersona = new Map();
    for (const tramo of tramosDelDia(d.jornadas, dia, corte)) {
      if (!porPersona.has(tramo.j.user_id)) porPersona.set(tramo.j.user_id, []);
      porPersona.get(tramo.j.user_id).push(tramo);
    }
    let conActividad = 0;
    const filas = d.personas.map(p => {
      const tramos = porPersona.get(p.user_id) || [];
      const registrado = p.dias?.find(d => d.fecha === dia);
      if (p.modalidad === 'dia') {
        if (registrado) conActividad++;
        const id = atributo(p.user_id), nombre = normalizar(p.nombre);
        const accion = registrado?.marca
          ? `<button data-bt="quitar-dia" data-id="${id}" data-fecha="${dia}" data-marca="${atributo(registrado.marca)}">Quitar día</button>`
          : registrado ? 'Registrado en los horarios de esa fecha.' : `<button data-bt="dia" data-id="${id}" data-fecha="${dia}">Registrar día trabajado</button>`;
        return `<details class="bt-fila" data-persona="${id}" data-nombre="${atributo(nombre)}"
          ${abiertos.has(p.user_id)?'open':''} ${nombre.includes(normalizar(busqueda))?'':'hidden'}>
          <summary><b>${esc(p.nombre)}</b><span class="bt-estado ${registrado?'on':''}">${registrado?'Día trabajado':'Sin registrar'}</span>
          <span class="bt-duracion">Por día</span></summary><div class="bt-dia-marcar">${accion}</div></details>`;
      }
      const enPausa = dia === hoy && Boolean(p.pausa_desde);
      const trabajando = dia === hoy && Boolean(p.activa);
      const conHoras = tramos.length > 0;
      if (conHoras) conActividad++;
      const estado = enPausa ? 'En pausa' : trabajando ? 'En jornada' : conHoras ? 'Con actividad' : 'Sin fichajes';
      const nombre = normalizar(p.nombre);
      return `<details class="bt-fila" data-persona="${atributo(p.user_id)}" data-nombre="${atributo(nombre)}"
        ${abiertos.has(p.user_id) ? 'open' : ''} ${nombre.includes(normalizar(busqueda)) ? '' : 'hidden'}>
        <summary><b>${esc(p.nombre)}</b><span class="bt-estado ${enPausa ? 'paused' : trabajando ? 'on' : ''}">${estado}</span>
        <span class="bt-duracion" title="Tiempo trabajado en el día">${duracion(total(tramos))}</span></summary>
        ${detalle(tramos,true)}${dia===hoy?`<button class="bt-dia-marcar" data-bt="fichar" data-id="${atributo(p.user_id)}">${trabajando?'Anotar salida':enPausa?'Agregar horario':'Anotar entrada'}</button>`:''}</details>`;
    });
    return `<section class="bt-diario"><div class="bt-dia-cab"><h3>Asistencia diaria</h3><button data-bt="exportar">Descargar asistencia</button></div>
      <div class="bt-dia-filtros"><label>Fecha<input type="date" id="bt-dia" value="${dia}" max="${hoy}"></label>
      <label>Buscar trabajador<input type="search" id="bt-buscar" placeholder="Nombre o apellido" value="${atributo(busqueda)}"></label></div>
      <p class="bt-conteo">Con actividad <b>${conActividad}</b> · Sin fichajes <b>${d.personas.length - conActividad}</b></p>
      <div id="bt-filas">${filas.join('')}</div><p id="bt-sin-resultados" ${d.personas.some(p=>normalizar(p.nombre).includes(normalizar(busqueda)))?'hidden':''}>No se encontraron trabajadores.</p></section>`;
  }

  function filtrar(texto) {
    const filtro = normalizar(texto);
    const filas = [...document.querySelectorAll('#bt-filas .bt-fila')];
    for (const fila of filas) fila.hidden = !fila.dataset.nombre.includes(filtro);
    document.getElementById('bt-sin-resultados').hidden = filas.some(f => !f.hidden);
  }

  function csv(filas) {
    function celda(v) {
      let texto = String(v);
      if (/^[\s]*[=+@-]|^[\t\r\n]/.test(texto)) texto = "'" + texto;
      return '"' + texto.replace(/"/g, '""') + '"';
    }
    return new Blob(['\uFEFF', filas.map(f => f.map(celda).join(';')).join('\r\n')], {type:'text/csv;charset=utf-8'});
  }

  async function informe(desde, hasta, persona, detallado, leer, vigente) {
    const cabecera = ['Fecha', 'Trabajador'];
    const filas = [cabecera.concat(detallado ? ['Entrada', 'Salida', 'Estado del registro', 'Tiempo en el día'] : ['Tiempo cerrado', 'Tiempo en curso', 'Total trabajado']).concat('Días trabajados')];
    let dia = desde, corte;
    while (dia <= hasta && vigente()) {
      const datos = await leer(dia);
      if (!vigente()) return;
      if (datos.yo.rol !== 'supervisor') throw new Error('Solo Joaquín puede descargar las horas del equipo.');
      corte ??= Date.parse(datos.ahora);
      const finSemana = sumarDias(datos.semana, 6);
      if (dia < datos.semana || dia > finSemana) throw new Error('La semana recibida no coincide con la fecha solicitada.');
      const personas = datos.personas.filter(p => !persona || p.user_id === persona);
      while (dia <= hasta && dia <= finSemana) {
        const tramos = tramosDelDia(datos.jornadas, dia, corte);
        for (const p of personas) {
          const propios = tramos.filter(t => t.j.user_id === p.user_id);
          const fechaTrabajada = p.dias?.find(d => d.fecha === dia);
          if (p.modalidad === 'dia' || fechaTrabajada?.marca) {
            if (fechaTrabajada) filas.push(detallado
              ? [dia, p.nombre, '', '', 'Día trabajado', '', 1]
              : [dia, p.nombre, '', '', '', 1]);
            if (p.modalidad === 'dia') continue;
          }
          if (detallado) {
            for (const {j, ms} of propios) filas.push([dia, p.nombre, marca(j.entrada), marca(j.salida), j.fin_pausa ? 'Pausa' : j.salida ? 'Salida' : 'Abierto', duracion(ms), '']);
          } else if (propios.length) {
            const cerrado = total(propios.filter(t => t.j.salida)), trabajado = total(propios);
            filas.push([dia, p.nombre, duracion(cerrado), duracion(trabajado - cerrado), duracion(trabajado), '']);
          }
        }
        dia = sumarDias(dia, 1);
      }
    }
    if (filas.length === 1) throw new Error('No hay fichajes para las fechas y el trabajador elegidos.');
    return csv(filas);
  }

  function exportar(d, dia, leer) {
    if (d.yo.rol !== 'supervisor') return;
    const hoy = diaArg(Date.parse(d.ahora)), m = document.createElement('div');
    m.id = 'bt-modal'; m.className = 'bt-overlay';
    m.innerHTML = `<form class="bt-dialog" role="dialog" aria-modal="true" aria-labelledby="bt-export-titulo">
      <h3 id="bt-export-titulo">Descargar asistencia</h3><div class="bt-horas">
      <label>Desde<input type="date" name="desde" required value="${dia}" max="${hoy}"></label>
      <label>Hasta<input type="date" name="hasta" required value="${dia}" max="${hoy}"></label></div>
      <label>Trabajador<select name="persona"><option value="">Todo el equipo</option>${d.personas.map(p=>`<option value="${atributo(p.user_id)}">${esc(p.nombre)}</option>`).join('')}</select></label>
      <label>Informe<select name="tipo"><option value="resumen">Resumen diario</option><option value="detalle">Detalle de asistencia</option></select></label>
      <p role="status"></p><div class="bt-form-acciones"><button type="button">Cerrar</button><button type="submit">Descargar CSV</button></div></form>`;
    document.getElementById('bt-modal')?.remove(); document.body.appendChild(m);
    const f = m.querySelector('form'), {desde,hasta,persona,tipo} = f.elements;
    const salida = f.querySelector('button[type=submit]'), aviso = f.querySelector('[role=status]');
    f.querySelector('button[type=button]').onclick = () => m.remove();
    desde.oninput = () => { hasta.min = desde.value; };
    hasta.min = desde.value; desde.focus();
    f.onsubmit = async e => {
      e.preventDefault(); if (salida.disabled) return;
      const inicio = desde.value, fin = hasta.value;
      const controles = [desde, hasta, persona, tipo, salida];
      controles.forEach(el => el.disabled = true);
      aviso.textContent = 'Preparando el archivo…';
      try {
        const archivo = await informe(inicio, fin, persona.value, tipo.value === 'detalle', leer, () => m.isConnected && activeTab === 'bitacora');
        if (!archivo || !m.isConnected) return;
        const a = document.createElement('a');
        a.href = URL.createObjectURL(archivo); a.download = `asistencia-${inicio}-${fin}.csv`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        aviso.textContent = 'Descarga iniciada.';
      } catch (err) { aviso.textContent = err.message || 'No se pudo generar el archivo. Reintentá.'; }
      finally { controles.forEach(el => el.disabled = false); }
    };
  }

  return {diaArg, personal, actualizarReloj, tablero, filtrar, exportar};
})();
