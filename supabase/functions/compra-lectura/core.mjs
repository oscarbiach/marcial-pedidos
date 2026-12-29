import {leerRemito} from '../_shared/lector/leer.mjs'
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
// `previa` dice si se puede leer y qué se leyó antes de esas mismas fotos; `bajar` trae cada foto con el permiso de quien pide. Devuelve {status, body}.
export async function leerCompra(pedido,env,{hoy,previa,bajar,guardar,...opciones}){
 const {id,fotos}=pedido||{},no=(status,error)=>({status,body:{error}})
 if(!new RegExp('^'+UUID+'$').test(id)||!Array.isArray(fotos)||!fotos.length||fotos.length>8||!fotos.every(f=>new RegExp('^compra/'+id+'/'+UUID+'\\.(jpg|pdf)$').test(f)))return no(400,'pedido')
 const huella=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(fotos.join('\n')))),n=>n.toString(16).padStart(2,'0')).join('')
 const antes=await previa(id,huella)
 if(!antes)return no(403,'permiso')
 if(antes.lectura)return {status:200,body:{lectura:antes.lectura}}
 if(!antes.puede)return no(429,'limite')
 const adjuntos=await Promise.all(fotos.map(bajar))
 if(adjuntos.some(a=>!a))return no(404,'foto')
 if(adjuntos.reduce((n,a)=>n+a.bytes.length,0)>20e6)return no(413,'tamaño')
 // La pantalla espera un minuto: entre todas las lecturas no pueden pasarse.
 const r=await leerRemito(adjuntos,env,{hoy,espera:27000,plazo:50000,...opciones})
 if(!r.lectura)return no(502,r.estado)
 await guardar({modulo:'compras',referencia:id,huella,lectura:r.lectura,pasos:r.pasos})
 return {status:200,body:{lectura:r.lectura}}
}
