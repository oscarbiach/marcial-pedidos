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
// margen es sobre la venta; recargo es la misma ganancia medida sobre el costo.
const CAMPOS_COSTO = ['costo', 'margen', 'recargo', 'iva'];
const ALICUOTAS = [10.5, 21];

function doGet() {
  return respuesta_({servicio: 'Marcial precios', version: 2});
}

function doPost(evento) {
  try {
    const texto = evento && evento.postData && evento.postData.contents;
    if (!texto || texto.length > 115000) fallo_('SOLICITUD', 'Solicitud inválida.');
    const solicitud = JSON.parse(texto);
    const usuario = autenticar_(solicitud.token,solicitud.accion);
    let resultado;
    switch (solicitud.accion) {
      case 'listar': resultado = solicitud.origen==='1'?{origen:'1',productos:conUltimo_(leerCostos_())}:listar_(solicitud.editor); break;
      case 'deshacer':
      case 'guardar': resultado = guardar_(solicitud, usuario); break;
      case 'historial': resultado = solicitud.agrupar?historialAgrupado_():historial_(); break;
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
      (['guardar','deshacer'].includes(accion) && reglas['precios.editar']!==true) ||
      (['historial','deshacer'].includes(accion) && reglas['precios.historial']!==true)) {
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
      filaBase:Number((String(calculos[6]).match(/'1'![$]?R[$]?(\d+)/)||[])[1])||null,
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
// Solo se editan entradas y fórmulas reconocidas de la misma fila.
function costos_(valores, formulas) {
  let rubro = '';
  const filas = [], vistos = new Map();
  valores.forEach((v,i)=>{
    const n=i+1, f=formulas[i], codigo=normalizar_(v[0]);
    if (normalizar_(v[9]).toUpperCase()==='PRECIO VENTA') {rubro=normalizar_(v[1]);return;}
    const nombre=normalizar_(v[11])||normalizar_(v[1]);
    if (!nombre || (!codigo && !f[9] && !v[9])) return;
    const identidad={nombre,codigo,rubro};
    const limpio=x=>normalizar_(x).toUpperCase().replace(/[\s$]/g,'');
    const suma=limpio(f[8]).match(new RegExp('^=H'+n+'[+]H'+n+'[*](\\d+(?:[.]\\d+)?)%$'));
    const resta=limpio(f[7]).match(new RegExp('^=I'+n+'/(1[.]\\d+)$'));
    const neto=!!suma, col=neto?7:8;
    const venta=limpio(f[9]), prefijo='=I'+n;
    const div=venta.match(new RegExp('^'+prefijo+'/(0[.]\\d+|1)$'));
    const rec=venta.match(new RegExp('^'+prefijo+'[+]I'+n+'[*](\\d+(?:[.]\\d+)?)%$'));
    const positivo=x=>Number.isFinite(x)&&x>0;
    // Un precio escrito a mano equivale a la ganancia que deja. Al editarlo vuelve a ser una fórmula.
    const manual=!f[9]&&positivo(v[8])&&positivo(v[9])&&v[9]>=v[8];
    const factor=div?Number(div[1]):rec?100/(100+Number(rec[1])):manual?v[8]/v[9]:0;
    const iva=suma?Number(suma[1]):resta?Number(((Number(resta[1])-1)*100).toFixed(4)):
      positivo(v[7])&&positivo(v[8])?ALICUOTAS.find(t=>Math.abs(v[7]*(1+t/100)-v[8])<=.02)??null:null;
    const medida=['kg','unidad','caja'].filter((_,j)=>positivo(v[17+j])&&Math.abs(v[17+j]-v[9])<.01).join(' / ');
    const precios={costo:Number.isFinite(v[col])?v[col]:null,margen:factor?Number(((1-factor)*100).toFixed(8)):null,venta:positivo(v[9])?v[9]:null,
      recargo:rec?Number(rec[1]):factor?Number(((1/factor-1)*100).toFixed(8)):null,iva};
    const bloqueados={costo:!!f[col]||!Number.isFinite(v[col])||v[col]<0,margen:!factor,recargo:!factor,iva:!suma&&!resta&&!!f[7]};
    const motivo=!factor||!(positivo(v[8])&&positivo(v[9])||v[col]===0&&v[8]===0&&v[9]===0)?'Cálculo especial. Revisá en Hoja 1.':'';
    const p={identidad,precios,bloqueados,neto,medida,base:true,motivo,fila:n,filaBase:n,
      interno:{manual,conIva:v[8],formulaIva:!!resta},
      version:hash_(['1',identidad,v.slice(7,10),f.slice(7,10),medida])};
    const key=clave_(identidad);
    vistos.set(key,(vistos.get(key)||0)+1);filas.push(p);
  });
  // En las presentaciones repetidas el usuario elige una fila concreta.
  for(const p of filas)if(vistos.get(clave_(p.identidad))>1){
    p.identidad.nombre+=' · Fila '+p.fila;
    p.version=hash_([p.version,p.fila]);
    p.repetido=true;
  }
  return filas;
}
function leerCostos_(){
  const archivo=SpreadsheetApp.openById(PRECIOS.archivo), hoja=archivo.getSheetByName('1');
  if(!hoja||hoja.getSheetId()!==0) fallo_('CONFIGURACION','No se encontró la Hoja 1.');
  const r=hoja.getRange(1,1,hoja.getLastRow(),20);
  return {archivo,hoja,productos:costos_(r.getValues(),r.getFormulas())};
}
// Cada cambio deja en su lugar lo que no se tocó: con el costo se mueve la venta, con el IVA solo los importes sin IVA.
function celdasBase_(p,cambios){
  const n=p.fila, celdas=[], fijo=(x,d)=>x.toFixed(d).replace(/[.]?0+$/,'');
  const poner=(col,valor)=>celdas.push({updateCells:{range:{sheetId:0,startRowIndex:n-1,endRowIndex:n,startColumnIndex:col,endColumnIndex:col+1},
    rows:[{values:[{userEnteredValue:typeof valor==='string'?{formulaValue:valor}:{numberValue:valor}}]}],fields:'userEnteredValue'}});
  const costo=cambios.costo, iva=cambios.iva===undefined?p.precios.iva:cambios.iva;
  if(p.neto){
    if(cambios.iva!==undefined)poner(8,'=H'+n+'+H'+n+'*'+iva+'%');
    if(costo!==undefined)poner(7,costo);
    else if(cambios.iva!==undefined)poner(7,Number((p.interno.conIva/(1+iva/100)).toFixed(4)));
  }else{
    if(costo!==undefined)poner(8,costo);
    if(cambios.iva!==undefined||costo!==undefined&&iva&&!p.bloqueados.iva&&!p.interno.formulaIva)poner(7,'=I'+n+'/'+fijo(1+iva/100,6));
  }
  if(cambios.margen!==undefined)poner(9,'=I'+n+'/'+Number((1-cambios.margen/100).toFixed(6)));
  else if(cambios.recargo!==undefined||costo!==undefined&&p.interno.manual)
    poner(9,'=I'+n+'+I'+n+'*'+fijo(cambios.recargo===undefined?p.precios.recargo:cambios.recargo,8)+'%');
  return celdas;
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
  delete copia.interno;
  return copia;
}
// La fecha sale del historial de la app. Lo que se cambia a mano en Sheets no queda registrado.
function conUltimo_(datos){
  const h=datos.archivo.getSheetByName(PRECIOS.historial), ultimos=new Map(), total=h?h.getLastRow():0;
  if(total>1){
    const desde=Math.max(2,total-4999);
    for(const f of h.getRange(desde,1,total-desde+1,7).getValues())
      if(f[0])ultimos.set(clave_({codigo:f[4],nombre:f[5],rubro:f[6]}),{en:String(f[1]),autor:f[3]});
  }
  return datos.productos.map(p=>Object.assign(visible_(p),{ultimo:ultimos.get(clave_(p.identidad))||null}));
}
function listar_(editor) {
  const productos=leer_().productos.map(visible_);
  if(editor){
    const base=new Map(conUltimo_(leerCostos_()).map(p=>[p.filaBase,p]));
    for(const p of productos){
      const b=base.get(p.filaBase);
      if(b&&(p.identidad.codigo?p.identidad.codigo===b.identidad.codigo:
        normalizar_(p.identidad.nombre)===b.identidad.nombre.replace(/ · Fila \d+$/,'')))p.editor=b;
    }
  }
  return {productos, leidoEn: new Date().toISOString()};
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
  if (cambios.margen !== undefined && cambios.recargo !== undefined) fallo_('VALOR', 'El margen llegó dos veces. Actualizá la lista.');
  Object.keys(cambios).forEach(function (campo) {
    if(producto.base){
      if(producto.precios.costo===0&&!cambios.costo)fallo_('VALOR','Completá el costo de compra.');
      const valor=cambios[campo];
      if(!CAMPOS_COSTO.includes(campo)||producto.bloqueados[campo])fallo_('FORMULA','Campo protegido en Hoja 1.');
      // El costo admite cuatro decimales para que el importe con IVA cierre al centavo.
      const [minimo,maximo,decimales]={costo:[.01,1000000000,4],margen:[0,99.99,2],recargo:[0,100000,8],iva:[0,100,2]}[campo];
      if(!Number.isFinite(valor)||valor<minimo||valor>maximo||Number(valor.toFixed(decimales))!==valor||campo==='iva'&&!ALICUOTAS.includes(valor))
        fallo_('VALOR','Revisá el costo, el IVA y el margen.');
      return;
    }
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
// Un lote queda registrado junto a todos los costos en la misma operación de Sheets.
function aumentar_(s,u){
  const porcentaje=s.aumento, versiones=s.lote;
  if(s.origen!=='1'||!Array.isArray(versiones)||!versiones.length||versiones.length>1500||
     new Set(versiones).size!==versiones.length||!versiones.every(v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v))||
     !Number.isFinite(porcentaje)||porcentaje<=0||porcentaje>1000||Number(porcentaje.toFixed(2))!==porcentaje)
    fallo_('VALOR','Revisá los productos y el porcentaje de aumento.');
  const firma=hash_(['aumento',u.id,porcentaje,versiones]);
  const historial=prepararHistorial_(SpreadsheetApp.openById(PRECIOS.archivo));
  if(!historial)fallo_('CONFIGURACION','Falta el historial de precios.');
  const previa=historial.getRange('A:A').createTextFinder(s.operacion).matchEntireCell(true).findNext();
  if(previa){
    if(historial.getRange(previa.getRow(),1,1,11).getValues()[0][9]!==firma)fallo_('SOLICITUD','Operación distinta.');
    return {cantidad:versiones.length,repetido:true};
  }
  const mapa=new Map();
  for(const p of leerCostos_().productos)mapa.set(p.version,mapa.has(p.version)?null:p);
  const requests=[], registros=[], ahora=new Date().toISOString();
  for(const v of versiones){
    const p=mapa.get(v);
    if(!p)fallo_('CONFLICTO','Cambió un producto en Hoja 1. No se aplicó el lote. Actualizá y revisá la selección.');
    const costo=Math.round(p.precios.costo*(10000+Math.round(porcentaje*100))/100)/100;
    if(!p.precios.costo||costo<=p.precios.costo)fallo_('VALOR','Revisá el costo de '+p.identidad.nombre);
    validarCambio_(p,{version:v,cambios:{costo}});
    requests.push(...celdasBase_(p,{costo}));
    const registro=[s.operacion,ahora,u.id,u.nombre,p.identidad.codigo,p.identidad.nombre,p.identidad.rubro,
      JSON.stringify(p.precios),JSON.stringify({costo,neto:p.neto,aumento:porcentaje,total:versiones.length,
        control:hash_([s.operacion,clave_(p.identidad),p.precios,costo,p.neto,porcentaje,versiones.length])}),firma,JSON.stringify(['costo'])];
    registros.push({values:registro.map(x=>({userEnteredValue:{stringValue:String(x)}}))});
  }
  requests.push({appendCells:{sheetId:historial.getSheetId(),rows:registros,fields:'userEnteredValue'}});
  escribir_(requests);
  return {cantidad:versiones.length};
}
function guardar_(solicitud, usuario) {
  if (!/^[a-f0-9-]{36}$/i.test(solicitud.operacion || '')) fallo_('SOLICITUD', 'Falta identificar el intento de guardado.');
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) fallo_('OCUPADO', 'Hay otro guardado en curso. Reintentá.');
  try {
    if(solicitud.accion==='deshacer')return deshacer_(solicitud,usuario);
    if(solicitud.lote!==undefined)return aumentar_(solicitud,usuario);
    const leer=solicitud.origen==='1'?leerCostos_:leer_;
    const datos = leer();
    const historial = prepararHistorial_(datos.archivo);
    if (!historial) fallo_('CONFIGURACION', 'Falta preparar el historial de precios.');
    const firma = hash_([usuario.id, solicitud.identidad, solicitud.version, solicitud.cambios]);
    const repetida = historial.getRange('A:A').createTextFinder(solicitud.operacion).matchEntireCell(true).findNext();
    if (repetida) {
      const registro = historial.getRange(repetida.getRow(), 1, 1, 11).getValues()[0];
      if (registro[9] !== firma) fallo_('SOLICITUD', 'Este intento de guardado corresponde a otro cambio.');
      return {guardado: true, repetido: true, en: registro[1], producto: Object.assign(visible_(localizar_(datos.productos, solicitud.identidad)), {ultimo: {en: registro[1], autor: registro[3]}})};
    }
    const producto = localizar_(datos.productos, solicitud.identidad);
    const campos = validarCambio_(producto, solicitud);
    if (!campos.length) return {guardado: false, producto: visible_(producto)};
    const despues = Object.assign({}, producto.precios, solicitud.cambios);
    const ahora = new Date().toISOString();
    // Se vuelve a leer justo antes de escribir. Las filas reordenadas se localizan por su identidad.
    const actual = localizar_(leer().productos, solicitud.identidad);
    validarCambio_(actual, solicitud);
    const aplicar = Object.fromEntries(campos.map(c => [c, solicitud.cambios[c]]));
    const requests = actual.base ? celdasBase_(actual, aplicar) : campos.map(function (campo) {
      const valor = solicitud.cambios[campo];
      const celda = campo === 'publicar' ? {stringValue: valor ? 'Sí' : 'No'} :
        (valor === null ? {stringValue: '-'} : {numberValue: valor});
      return {updateCells: {range: {sheetId: datos.hoja.getSheetId(), startRowIndex: actual.fila - 1,
        endRowIndex: actual.fila, startColumnIndex: CAMPOS_PRECIO[campo], endColumnIndex: CAMPOS_PRECIO[campo] + 1},
        rows: [{values: [{userEnteredValue: celda}]}], fields: 'userEnteredValue'}};
    });
    const registro = [solicitud.operacion, ahora, usuario.id, usuario.nombre, producto.identidad.codigo,
      producto.identidad.nombre, producto.identidad.rubro, JSON.stringify(producto.precios), JSON.stringify(producto.base?resultado_(actual,aplicar):despues), firma,
      JSON.stringify(campos)];
    requests.push({appendCells: {sheetId: historial.getSheetId(), rows: [{values: registro.map(function (v) {
      return {userEnteredValue: {stringValue: String(v)}};
    })}], fields: 'userEnteredValue'}});
    escribir_(requests);
    SpreadsheetApp.flush();
    const comprobado = localizar_(leer().productos, solicitud.identidad);
    if (campos.some(function (c) { return comprobado.precios[c] !== despues[c]; })) {
      fallo_('COMPROBAR', 'El guardado quedó registrado, pero hubo otro cambio en Sheets. Actualizá para comprobar el resultado.');
    }
    return {guardado: true, en: ahora, producto: Object.assign(visible_(comprobado), {ultimo: {en: ahora, autor: usuario.nombre}})};
  } finally {
    lock.releaseLock();
  }
}
// Lo que queda después del cambio, para mostrarlo en el historial.
function resultado_(p,c){
  const iva=c.iva===undefined?p.precios.iva:c.iva;
  const recargo=c.recargo!==undefined?c.recargo:c.margen!==undefined?Number(((1/(1-c.margen/100)-1)*100).toFixed(8)):p.precios.recargo;
  const costo=c.costo!==undefined?c.costo:p.neto&&c.iva!==undefined?Number((p.interno.conIva/(1+iva/100)).toFixed(4)):p.precios.costo;
  const conIva=p.neto?costo*(1+iva/100):costo;
  return {costo,iva,recargo,margen:Number((recargo/(100+recargo)*100).toFixed(8)),venta:Number((conIva*(1+recargo/100)).toFixed(2)),neto:p.neto};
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
// Se inicializa dentro del bloqueo de escritura, sin modificar las hojas comerciales.
function prepararHistorial_(archivo){
  let h=archivo.getSheetByName(PRECIOS.historial);
  if(!h)h=archivo.insertSheet(PRECIOS.historial,archivo.getNumSheets());
  if(!h.getLastRow()){
    h.getRange(1,1,1,11).setValues([['Operación','Fecha','Usuario','Autor','Código Dubix','Producto','Rubro','Antes','Después','Comprobación','Campos']])
      .setFontWeight('bold').setBackground('#186151').setFontColor('#ffffff');
    h.setFrozenRows(1);
    SpreadsheetApp.flush();
  }
  return h;
}
function operaciones_(h){
  if(!h||h.getLastRow()<2)return [];
  const grupos=new Map();
  for(const f of h.getRange(2,1,h.getLastRow()-1,11).getValues()){
    if(!f[0])continue;
    const id=String(f[0]),despues=JSON.parse(f[8]);
    if(!grupos.has(id))grupos.set(id,{id,en:f[1],autor:f[3],aumento:despues.aumento,revierte:despues.revierte,filas:[]});
    grupos.get(id).filas.push({codigo:f[4],nombre:f[5],rubro:f[6],antes:JSON.parse(f[7]),despues,campos:JSON.parse(f[10])});
  }
  for(const op of grupos.values())if(op.revierte&&grupos.has(op.revierte))grupos.get(op.revierte).deshecho=true;
  return Array.from(grupos.values()).reverse();
}
function historialAgrupado_(){
  const ops=operaciones_(SpreadsheetApp.openById(PRECIOS.archivo).getSheetByName(PRECIOS.historial));
  return ops.filter((op,i)=>i<50||op.aumento).map(op=>op.aumento||op.revierte?op:Object.assign({en:op.en,autor:op.autor},op.filas[0]));
}
function deshacer_(s,u){
  const h=SpreadsheetApp.openById(PRECIOS.archivo).getSheetByName(PRECIOS.historial);
  const ops=operaciones_(h),op=ops.find(o=>o.id===s.loteOriginal);
  if(!op||!op.aumento)fallo_('SOLICITUD','No se encontró ese aumento en el historial.');
  const repetida=ops.find(o=>o.id===s.operacion);
  if(repetida&&repetida.revierte===op.id)return {cantidad:repetida.filas.length,repetido:true};
  if(repetida||op.deshecho)fallo_('CONFLICTO','El lote ya fue deshecho. Volvé a abrir el historial.');
  const mapa=new Map(),requests=[],registros=[],ahora=new Date().toISOString();
  for(const p of leerCostos_().productos){
    const k=clave_(p.identidad);mapa.set(k,mapa.has(k)?null:p);
  }
  for(const f of op.filas){
    const key=clave_(f),p=mapa.get(key),a=f.antes,d=f.despues;
    mapa.delete(key);
    if(!p||p.motivo||p.bloqueados.costo||p.neto!==d.neto||p.precios.costo!==d.costo||
       !(Math.abs(p.precios.margen-a.margen)<=1e-6)||!Number.isFinite(a.costo)||a.costo<=0||a.costo>=d.costo||
       d.aumento!==op.aumento||d.total!==op.filas.length||d.control!==hash_([op.id,key,a,d.costo,d.neto,d.aumento,d.total])||
       Math.abs(a.costo*(p.neto?1+p.precios.iva/100:1)/(1-p.precios.margen/100)-a.venta)>.01)
      fallo_('CONFLICTO','Revisá «'+f.nombre+'». Cambió el producto o falta información del aumento. No se restauró ninguna fila.');
    requests.push(...celdasBase_(p,{costo:a.costo}));
    const datos=[s.operacion,ahora,u.id,u.nombre,f.codigo,f.nombre,f.rubro,JSON.stringify(p.precios),
      JSON.stringify({costo:a.costo,venta:a.venta,neto:p.neto,revierte:op.id}),hash_([s.operacion,op.id]),JSON.stringify(['costo'])];
    registros.push({values:datos.map(x=>({userEnteredValue:{stringValue:String(x)}}))});
  }
  requests.push({appendCells:{sheetId:h.getSheetId(),rows:registros,fields:'userEnteredValue'}});
  escribir_(requests);
  return {cantidad:registros.length};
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
