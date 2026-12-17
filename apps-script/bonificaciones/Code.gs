// Versión independiente en el proyecto del editor de precios. Solo lee la hoja 1.
const FIRMA_LISTA = '__SHA256_SERVIDOR__';
function doPost(evento) {
  try {
    const datos = JSON.parse(evento.postData.contents);
    if (datos.accion !== 'bonif_lista' || !/^[a-f0-9]{64}$/.test(datos.nonce) ||
        !/^[a-f0-9]{64}$/.test(datos.firma)) throw Error();
    const firmar = mensaje => Utilities.computeHmacSha256Signature(mensaje,FIRMA_LISTA)
      .map(b => ('0' + ((b + 256) % 256).toString(16)).slice(-2)).join('');
    if (firmar('leer:'+datos.nonce) !== datos.firma) throw Error();
    const hoja = SpreadsheetApp.openById('1yMz5279kaZgj627z9x4rg0TYqO-HNuFZieT7-eugwgg').getSheetByName('1');
    if (!hoja || hoja.getSheetId() !== 0) throw Error();
    const filas = hoja.getRange(1, 1, hoja.getLastRow(), 20).getValues();
    const clave = PropertiesService.getScriptProperties().getProperty('SUPABASE_ANON_KEY');
    const r = UrlFetchApp.fetch('https://deavfpkpibvwccycszku.supabase.co/rest/v1/rpc/bonif_recibir_lista',{
      method:'post', contentType:'application/json', muteHttpExceptions:true,
      headers:{apikey:clave,Authorization:'Bearer '+clave},
      payload:JSON.stringify({p_nonce:firmar('guardar:'+datos.nonce),p_filas:extraerLista_(filas)})
    });
    return ContentService.createTextOutput(String(r.getResponseCode()));
  } catch (_) {
    return ContentService.createTextOutput('No disponible');
  }
}
function extraerLista_(filas) {
  const texto = v => String(v == null ? '' : v).trim().replace(/\s+/g,' ');
  const importe = v => typeof v === 'number' && Number.isFinite(v) && v>0 && v<=999999999999 ? v : null;
  return filas.filter(f=>texto(f[11])).map(f=>{
    const neto=importe(f[7]), costo=importe(f[8]), venta=importe(f[9]);
    const iva=neto && costo ? [10.5,21].find(t=>Math.abs(neto*(1+t/100)-costo)<=0.02) : null;
    const presentaciones=['kg','unidad','caja'].filter((_,i)=>venta && importe(f[17+i]) && Math.abs(f[17+i]-venta)<0.01);
    return {codigo:texto(f[0]),descripcion:texto(f[11]),costo,venta,iva:iva||null,
      medida:presentaciones.length===1?presentaciones[0]:null};
  });
}
