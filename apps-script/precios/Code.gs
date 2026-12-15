/* Editor autenticado. La publicación sigue saliendo de Lista y su columna K.
 * El número de fila se resuelve de nuevo en cada operación.
 * El cambio y su historial se escriben en una única petición atómica de Sheets.
 */
const PRECIOS = {
  archivo: '1yMz5279kaZgj627z9x4rg0TYqO-HNuFZieT7-eugwgg',
  hoja: 'Lista',
  publico: '1H9JxYDK4FEBnCGfpImrr--rMzoRliwkFea2Jxp-ZMWU',
  hojaPublica: 'Sheet1',
  historial: 'Historial precios app',
  supabase: 'https://deavfpkpibvwccycszku.supabase.co'
};
const CAMPOS_PRECIO = {kilo: 6, unidad: 7, caja: 8, publicar: 10};

function doGet() {
  return respuesta_({servicio: 'Marcial precios', version: 1});
}

function doPost(evento) {
  try {
    const texto = evento && evento.postData && evento.postData.contents;
    if (!texto || texto.length > 16000) fallo_('SOLICITUD', 'Solicitud inválida.');
    const solicitud = JSON.parse(texto);
    const usuario = autenticar_(solicitud.token,solicitud.accion);
    let resultado;
    switch (solicitud.accion) {
      case 'listar': resultado = listar_(); break;
      case 'guardar': resultado = guardar_(solicitud, usuario); break;
      case 'historial': resultado = historial_(); break;
      case 'estado': resultado = estado_(solicitud.identidad); break;
      default: fallo_('SOLICITUD', 'Operación desconocida.');
    }
    return respuesta_({ok: true, datos: resultado});
  } catch (error) {
    return respuesta_({ok: false, codigo: error.codigo || 'ERROR',
      mensaje: error.codigo ? error.message : 'No se pudo completar la operación. Reintentá.'});
  }
}

function respuesta_(datos) {
  return ContentService.createTextOutput(JSON.stringify(datos)).setMimeType(ContentService.MimeType.JSON);
}
function fallo_(codigo, mensaje) {
  const error = new Error(mensaje);
  error.codigo = codigo;
  throw error;
}
function autenticar_(token,accion) {
  if (typeof token !== 'string' || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
    fallo_('SESION', 'Volvé a ingresar a la aplicación.');
  }
  const clave = PropertiesService.getScriptProperties().getProperty('SUPABASE_ANON_KEY');
  if (!clave) fallo_('CONFIGURACION', 'El editor todavía no está configurado.');
  const headers = {apikey: clave, Authorization: 'Bearer ' + token};
  const auth = UrlFetchApp.fetch(PRECIOS.supabase + '/auth/v1/user', {headers: headers, muteHttpExceptions: true});
  if (auth.getResponseCode() !== 200) fallo_('SESION', 'Tu sesión venció. Volvé a ingresar.');
  const usuario = JSON.parse(auth.getContentText());
  const permiso = UrlFetchApp.fetch(PRECIOS.supabase + '/rest/v1/rpc/marcial_mi_puesto', {
    method: 'post', headers: headers, contentType: 'application/json', payload: '{}', muteHttpExceptions: true
  });
  const reglas = permiso.getResponseCode()===200 ? JSON.parse(permiso.getContentText()) : {};
  if (reglas._panel_v2!==true || reglas['admin.precios']!==true ||
      (accion==='guardar' && reglas['precios.editar']!==true) ||
      (accion==='historial' && reglas['precios.historial']!==true)) {
    fallo_('PERMISO', 'Tu cuenta no tiene permiso para editar la lista.');
  }
  return {id: usuario.id, nombre: usuario.user_metadata && usuario.user_metadata.nombre || usuario.email || usuario.id};
}
function normalizar_(valor) {
  return String(valor == null ? '' : valor).normalize('NFC').trim().replace(/\s+/g, ' ');
}
function clave_(identidad) {
  return JSON.stringify([identidad.codigo, identidad.nombre, identidad.rubro].map(normalizar_));
}
function hash_(valor) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, JSON.stringify(valor), Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function productos_(valores, formulas, primeraFila) {
  let rubro = '';
  let tipoCaja = 'CAJA';
  const productos = [];
  valores.forEach(function (fila, indice) {
    const nombre = normalizar_(fila[0]);
    if (!nombre) return;
    if (normalizar_(fila[7]).toUpperCase() === 'UNIDAD') {
      rubro = nombre;
      tipoCaja = normalizar_(fila[8]).toUpperCase() === 'PACK' ? 'PACK' : 'CAJA';
      return;
    }
    if (!rubro) return;
    const original = Array.from({length: 11}, function (_, i) { return fila[i] == null ? '' : fila[i]; });
    const calculos = formulas[indice] || [];
    const identidad = {codigo: normalizar_(fila[9]), nombre: nombre, rubro: rubro};
    const precios = {};
    const bloqueados = {};
    Object.keys(CAMPOS_PRECIO).forEach(function (campo) {
      const columna = CAMPOS_PRECIO[campo];
      precios[campo] = campo === 'publicar' ? normalizar_(fila[columna]) === 'Sí' :
        (typeof fila[columna] === 'number' && Number.isFinite(fila[columna]) ? fila[columna] : null);
      bloqueados[campo] = Boolean(calculos[columna]);
    });
    productos.push({identidad: identidad, precios: precios, bloqueados: bloqueados, tipoCaja: tipoCaja,
      version: hash_([identidad, original, calculos]), fila: primeraFila + indice, original: original,
      motivo: identidad.codigo ? '' : 'Falta el código Dubix. Completalo en la lista para habilitar la edición.'});
  });
  const cantidades = {};
  productos.forEach(function (p) { const k = clave_(p.identidad); cantidades[k] = (cantidades[k] || 0) + 1; });
  productos.forEach(function (p) {
    if (cantidades[clave_(p.identidad)] > 1) p.motivo = 'Hay más de una fila con este código, nombre y rubro. Revisá las presentaciones en la lista.';
  });
  return productos;
}
function leer_() {
  const archivo = SpreadsheetApp.openById(PRECIOS.archivo);
  const hoja = archivo.getSheetByName(PRECIOS.hoja);
  const rango = hoja.getRange(25, 1, Math.max(1, hoja.getLastRow() - 24), 11);
  return {archivo: archivo, hoja: hoja, productos: productos_(rango.getValues(), rango.getFormulas(), 25)};
}
function visible_(producto) {
  const copia = Object.assign({}, producto);
  delete copia.original;
  delete copia.fila;
  return copia;
}
function listar_() {
  return {productos: leer_().productos.map(visible_), leidoEn: new Date().toISOString()};
}
function localizar_(productos, identidad) {
  const coincidencias = productos.filter(function (p) { return clave_(p.identidad) === clave_(identidad); });
  if (coincidencias.length !== 1) fallo_('IDENTIDAD', 'El producto cambió de nombre, rubro o código, o tiene filas repetidas. Actualizá la lista.');
  return coincidencias[0];
}
function validarCambio_(producto, solicitud) {
  if (producto.motivo) fallo_('IDENTIDAD', producto.motivo);
  if (producto.version !== solicitud.version) fallo_('CONFLICTO', 'Otro cambio se guardó antes. Actualizá el producto y revisá los valores.');
  const cambios = solicitud.cambios;
  if (!cambios || typeof cambios !== 'object' || Array.isArray(cambios)) fallo_('VALOR', 'Faltan los cambios.');
  Object.keys(cambios).forEach(function (campo) {
    if (!Object.prototype.hasOwnProperty.call(CAMPOS_PRECIO, campo)) fallo_('VALOR', 'Campo no editable.');
    if (producto.bloqueados[campo]) fallo_('FORMULA', 'Ese valor se calcula con una fórmula. Actualizá su origen en Sheets.');
    const valor = cambios[campo];
    if (campo === 'publicar') {
      if (typeof valor !== 'boolean') fallo_('VALOR', 'Elegí si el producto se publica.');
    } else if (valor !== null && (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0 || valor > 1000000000)) {
      fallo_('VALOR', 'Ingresá un precio mayor a cero o dejá el campo vacío.');
    }
  });
  return Object.keys(cambios).filter(function (campo) { return cambios[campo] !== producto.precios[campo]; });
}
function guardar_(solicitud, usuario) {
  if (!/^[a-f0-9-]{36}$/i.test(solicitud.operacion || '')) fallo_('SOLICITUD', 'Falta identificar el intento de guardado.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fallo_('OCUPADO', 'Hay otro guardado en curso. Reintentá.');
  try {
    const datos = leer_();
    const historial = datos.archivo.getSheetByName(PRECIOS.historial);
    if (!historial) fallo_('CONFIGURACION', 'Falta preparar el historial de precios.');
    const firma = hash_([usuario.id, solicitud.identidad, solicitud.version, solicitud.cambios]);
    const repetida = historial.getRange('A:A').createTextFinder(solicitud.operacion).matchEntireCell(true).findNext();
    if (repetida) {
      const registro = historial.getRange(repetida.getRow(), 1, 1, 11).getValues()[0];
      if (registro[9] !== firma) fallo_('SOLICITUD', 'Este intento de guardado corresponde a otro cambio.');
      return {guardado: true, repetido: true, en: registro[1], producto: visible_(localizar_(datos.productos, solicitud.identidad))};
    }
    const producto = localizar_(datos.productos, solicitud.identidad);
    const campos = validarCambio_(producto, solicitud);
    if (!campos.length) return {guardado: false, producto: visible_(producto)};
    const despues = Object.assign({}, producto.precios, solicitud.cambios);
    const ahora = new Date().toISOString();
    // Se vuelve a leer justo antes de escribir. Las filas reordenadas se localizan por su identidad.
    const actual = localizar_(leer_().productos, solicitud.identidad);
    validarCambio_(actual, solicitud);
    const requests = campos.map(function (campo) {
      const valor = solicitud.cambios[campo];
      const celda = campo === 'publicar' ? {stringValue: valor ? 'Sí' : 'No'} :
        (valor === null ? {stringValue: '-'} : {numberValue: valor});
      return {updateCells: {range: {sheetId: datos.hoja.getSheetId(), startRowIndex: actual.fila - 1,
        endRowIndex: actual.fila, startColumnIndex: CAMPOS_PRECIO[campo], endColumnIndex: CAMPOS_PRECIO[campo] + 1},
        rows: [{values: [{userEnteredValue: celda}]}], fields: 'userEnteredValue'}};
    });
    const registro = [solicitud.operacion, ahora, usuario.id, usuario.nombre, producto.identidad.codigo,
      producto.identidad.nombre, producto.identidad.rubro, JSON.stringify(producto.precios), JSON.stringify(despues), firma,
      JSON.stringify(campos)];
    requests.push({appendCells: {sheetId: historial.getSheetId(), rows: [{values: registro.map(function (v) {
      return {userEnteredValue: {stringValue: String(v)}};
    })}], fields: 'userEnteredValue'}});
    escribir_(requests);
    SpreadsheetApp.flush();
    const comprobado = localizar_(leer_().productos, solicitud.identidad);
    if (campos.some(function (c) { return comprobado.precios[c] !== despues[c]; })) {
      fallo_('COMPROBAR', 'El guardado quedó registrado, pero hubo otro cambio en Sheets. Actualizá para comprobar el resultado.');
    }
    return {guardado: true, en: ahora, producto: visible_(comprobado)};
  } finally {
    lock.releaseLock();
  }
}
function escribir_(requests) {
  const respuesta = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + PRECIOS.archivo + ':batchUpdate', {
    method: 'post', contentType: 'application/json', headers: {Authorization: 'Bearer ' + ScriptApp.getOAuthToken()},
    payload: JSON.stringify({requests: requests}), muteHttpExceptions: true
  });
  if (respuesta.getResponseCode() !== 200) {
    const detalle = JSON.parse(respuesta.getContentText());
    console.error('Sheets HTTP ' + respuesta.getResponseCode() + ' ' + (detalle.error && detalle.error.message || ''));
    fallo_('GUARDADO', 'Google Sheets no confirmó el guardado. Reintentá con el mismo cambio.');
  }
}
function historial_() {
  const hoja = SpreadsheetApp.openById(PRECIOS.archivo).getSheetByName(PRECIOS.historial);
  if (!hoja || hoja.getLastRow() < 2) return [];
  const desde = Math.max(2, hoja.getLastRow() - 49);
  return hoja.getRange(desde, 1, hoja.getLastRow() - desde + 1, 11).getValues().reverse().map(function (f) {
    return {en: f[1], autor: f[3], codigo: f[4], nombre: f[5], rubro: f[6], antes: JSON.parse(f[7]), despues: JSON.parse(f[8]), campos: JSON.parse(f[10])};
  });
}
function estado_(identidad) {
  const producto = localizar_(leer_().productos, identidad);
  const hoja = SpreadsheetApp.openById(PRECIOS.publico).getSheetByName(PRECIOS.hojaPublica);
  const filas = hoja.getRange(25, 1, Math.max(1, hoja.getLastRow() - 24), 10).getValues();
  if (filas.some(function (f) { return f.some(function (v) { return /^#(REF!|ERROR!|N\/A|VALUE!)/.test(String(v)); }); })) {
    return {coincide: false, publicar: producto.precios.publicar};
  }
  const coincidencias = productos_(filas, [], 25).filter(function (p) { return clave_(p.identidad) === clave_(identidad); });
  const coincide = producto.precios.publicar ? coincidencias.length === 1 && ['kilo', 'unidad', 'caja'].every(function (c) {
    return producto.precios[c] === coincidencias[0].precios[c];
  }) : coincidencias.length === 0;
  return {coincide: coincide, publicar: producto.precios.publicar, version: producto.version};
}
