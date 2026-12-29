// Copia de noche las fotos nuevas de Marcial al Drive de esta cuenta. Solo agrega: nunca borra ni cambia la app.
// Pasos: instalar(), publicar «copia-fotos» con la huella que muestra, probar(), mirar las tres fotos y prender().
const SERVICIO='https://deavfpkpibvwccycszku.supabase.co/functions/v1/copia-fotos';
const RAIZ='Fotos de Marcial', ZONA='America/Argentina/Buenos_Aires';
const MESES=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
// Las fotos sueltas de los chats no se copian (pedido del 29/12/2026). Los comprobantes que llegan por WhatsApp sí: la app los guarda en Comprobantes.
const AFUERA=['WhatsApp'];
const TIPOS={'image/jpeg':'jpg','image/jpg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic','image/gif':'gif','application/pdf':'pdf'};
// Lado más corto de la foto copiada. Los papeles y capturas van más grandes para que se lea la letra chica.
const CORTO={Pedidos:750,Feteo:750}, CORTO_PAPEL=900, CALIDAD=50;
// Google permite 6 minutos por vuelta y 90 por día. Se usa menos de la mitad.
const VUELTA=4*60*1000, VUELTAS=10, POR_LOTE=40, NOCHES=3;

const guardado_=()=>PropertiesService.getScriptProperties();
const leer_=(k,nada)=>JSON.parse(guardado_().getProperty(k)||'null')??nada;
const guardar_=(k,v)=>guardado_().setProperty(k,JSON.stringify(v));
const hex_=b=>b.map(v=>('0'+(v&255).toString(16)).slice(-2)).join('');

function instalar(){
 let clave=leer_('CLAVE');
 if(!clave){
  clave=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,Array.from({length:8},()=>Utilities.getUuid()).join('')));
  guardar_('CLAVE',clave);
 }
 const huella=hex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,clave));
 console.log('Huella para publicar copia-fotos: '+huella);
 return huella;
}
// Desde esta noche, a la 1. Hasta que se corre, no se copia nada solo.
function prender(){quitar_(['copiar','seguir']);ScriptApp.newTrigger('copiar').timeBased().atHour(1).everyDays(1).inTimezone(ZONA).create();}
// Copia solo tres, para mirar cómo quedan antes de la primera noche.
function probar(){const {nombres}=trabajar_(3);console.log(nombres.join('\n')||'No hay fotos nuevas');return nombres;}
function copiar(){guardar_('VUELTA',0);seguir();}
function seguir(){
 quitar_(['seguir']);
 const n=leer_('VUELTA',0)+1;guardar_('VUELTA',n);
 // La primera vez son muchas: sigue en otra vuelta, y si no alcanza, la noche siguiente. Si algo falló, espera más.
 const otra=minutos=>{if(n<VUELTAS)ScriptApp.newTrigger('seguir').timeBased().after(minutos*60*1000).create();};
 let r;try{r=trabajar_(Infinity);}catch(e){otra(10);throw e;}
 if(r.quedan)otra(1);
 console.log('Copiadas: '+r.nombres.length+(r.quedan?' (faltan más)':' (al día)'));
}
function quitar_(cuales){for(const t of ScriptApp.getProjectTriggers())if(cuales.includes(t.getHandlerFunction()))ScriptApp.deleteTrigger(t);}

function trabajar_(tope){
 const candado=LockService.getScriptLock(),nombres=[];
 if(!candado.tryLock(1000))return {nombres,quedan:true};
 try{
  const fin=Date.now()+VUELTA,sesion={carpetas:{},nombres:{},primera:true};
  for(;;){
   const lote=lista_(Math.min(POR_LOTE,tope-nombres.length));
   for(const foto of lote.fotos){
    if(Date.now()>fin)return {nombres,quedan:true};
    const nombre=AFUERA.includes(foto.tipo)?null:una_(foto,sesion);
    guardar_('HASTA',{desde:foto.creado,id:foto.id});
    if(nombre)nombres.push(nombre);
   }
   if(!lote.mas)return {nombres,quedan:false};
   if(nombres.length>=tope)return {nombres,quedan:true};
  }
 }finally{candado.releaseLock();}
}

function lista_(limite){
 const r=UrlFetchApp.fetch(SERVICIO,{method:'post',contentType:'application/json',muteHttpExceptions:true,
  headers:{'x-copia-clave':leer_('CLAVE','')},payload:JSON.stringify({...leer_('HASTA',{}),limite})});
 if(r.getResponseCode()!==200)throw Error('No se pudo pedir la lista de fotos ('+r.getResponseCode()+')');
 return JSON.parse(r.getContentText());
}

function una_(foto,sesion){
 try{
  // Si la vuelta anterior se cortó justo después de guardar, la primera ya puede estar.
  if(sesion.primera){
   const ya=Drive.Files.list({q:"appProperties has { key='foto' and value='"+foto.id+"' } and trashed=false",fields:'files(id)',pageSize:1});
   sesion.primera=false;
   if(ya.files.length)return null;
  }
  const r=foto.url&&UrlFetchApp.fetch(foto.url,{muteHttpExceptions:true});
  if(!r||[400,404].includes(r.getResponseCode())){console.warn('La foto ya no está en la app: '+foto.id);return null;}
  if(r.getResponseCode()!==200)throw Error('no se pudo bajar ('+r.getResponseCode()+')');
  const original=r.getBlob().getBytes(),chica=achicar_(foto,original);
  const carpeta=carpetaDe_(foto,sesion),nombre=nombreDe_(foto,sesion.nombres,carpeta),cuando=new Date(foto.momento).toISOString();
  Drive.Files.create({name:nombre,parents:[carpeta],createdTime:cuando,modifiedTime:cuando,appProperties:{foto:foto.id},
   description:'Copia de la app de Marcial. Original: '+foto.balde+'/'+foto.ruta},
   Utilities.newBlob(chica||original,foto.mime,nombre),{fields:'id'});
  guardado_().deleteProperty('FALLA');
  return nombre;
 }catch(e){
  // Se reintenta. Si la misma foto falla tres noches distintas, se anota y se sigue con las demás.
  const hoy=Utilities.formatDate(new Date(),ZONA,'yyyy-MM-dd'),antes=leer_('FALLA',{});
  const noches=antes.id===foto.id?[...new Set([...antes.noches,hoy])]:[hoy];
  if(noches.length<NOCHES){guardar_('FALLA',{id:foto.id,noches});throw Error('Foto '+foto.id+': '+e.message);}
  guardado_().deleteProperty('FALLA');
  console.error('Foto salteada después de '+NOCHES+' noches: '+foto.id+' ('+e.message+')');
  guardar_('SALTEADAS',[...leer_('SALTEADAS',[]),foto.id].slice(-100));
  return null;
 }
}

function achicar_(foto,original){
 if(!/^image\/jpe?g$/.test(foto.mime))return null;
 try{
  const r=achicarJpg_(Uint8Array.from(original),CORTO[foto.tipo]||CORTO_PAPEL,CALIDAD);
  return r&&Array.from(new Int8Array(r.buffer));
 }catch(e){console.warn('Se guarda original '+foto.id+': '+e.message);return null;}
}

function carpetaDe_(foto,sesion){
 const [anio,mes]=Utilities.formatDate(new Date(foto.momento),ZONA,'yyyy-MM').split('-');
 let padre=null,camino='';
 for(const nombre of [RAIZ,foto.tipo,anio+'-'+mes+' '+MESES[mes-1]]){
  camino+='/'+nombre;
  padre=sesion.carpetas[camino]||(sesion.carpetas[camino]=carpeta_(camino,nombre,padre));
 }
 return padre;
}
// Se recuerda cada carpeta por su identificador: se puede mover o cambiar de nombre sin que se duplique.
function carpeta_(camino,nombre,padre){
 const clave='CARPETA '+camino,guardada=leer_(clave);
 if(guardada)try{if(!Drive.Files.get(guardada,{fields:'trashed'}).trashed)return guardada;}
  catch(e){if(!/not found|no se encontr/i.test(e.message))throw e;}
 const id=Drive.Files.create({name:nombre,mimeType:'application/vnd.google-apps.folder',...(padre?{parents:[padre]}:{})},null,{fields:'id'}).id;
 guardar_(clave,id);
 return id;
}

// Ejemplo: «28-12-2026 14.35 hs - Kiosco Inventado - Jamón cocido 4,350 kg.jpg»
function nombreDe_(foto,usados,carpeta){
 const limpio=t=>String(t).replace(/[\\/:*?"<>|\u0000-\u001f]+/g,' ').replace(/\s+/g,' ').trim().slice(0,70).trim();
 const numero=(n,dec)=>{const [e,d]=Number(n).toFixed(dec).split('.');return e.replace(/\B(?=(\d{3})+$)/g,'.')+(d&&(dec===3||Number(d))?','+d:'');};
 const partes=[Utilities.formatDate(new Date(foto.momento),ZONA,'dd-MM-yyyy HH.mm')+' hs',limpio(foto.cliente||'')||'Sin identificar'];
 const que=limpio(foto.detalle||'')+(foto.kg>0?' '+numero(foto.kg,3)+' kg':'');
 if(que.trim())partes.push(que.trim());
 if(foto.importe>0)partes.push(({ARS:'$',USD:'US$'}[foto.moneda||'ARS']||limpio(foto.moneda))+' '+numero(foto.importe,2));
 const base=partes.join(' - '),n=(usados[carpeta+base]=(usados[carpeta+base]||0)+1);
 return base+(n>1?' ('+n+')':'')+'.'+(TIPOS[foto.mime]||'jpg');
}
