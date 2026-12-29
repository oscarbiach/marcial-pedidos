// Una sola puerta a la IA. El pedido y la respuesta tienen la misma forma con OpenAI y con Claude:
// cambiar de proveedor es cambiar el secreto LECTOR_IA ('openai' o 'claude'), sin tocar a quien la usa.
// Si el elegido se queda sin crédito o no contesta, se sigue con el otro cuando su clave está cargada.
// Precios en dólares por millón de tokens: entrada, entrada repetida (caché) y salida.
export const MODELOS={
 openai:{economico:{modelo:'gpt-6-luna',precio:[.1,.01,.5]},preciso:{modelo:'gpt-6.2-sol',precio:[2,.1,10]}},
 claude:{economico:{modelo:'claude-haiku-5-5',precio:[.1,.01,.5]},preciso:{modelo:'claude-sonnet-5-6',precio:[2,.1,10]}}
}
export const proveedorDe=env=>env.LECTOR_IA==='claude'?'claude':'openai'

const base64=bytes=>{
 const partes=[]
 // Bloques múltiplos de tres: así no queda relleno en el medio.
 for(let i=0;i<bytes.length;i+=24576)partes.push(btoa(String.fromCharCode(...bytes.subarray(i,i+24576))))
 return partes.join('')
}
const costo=([entrada,cache,salida],u)=>Number(((u.entrada*entrada+u.cache*cache+u.salida*salida)/1e6).toFixed(9))

const PROVEEDORES={
 openai:{
  url:'https://api.openai.com/v1/responses',
  cabeceras:env=>({Authorization:'Bearer '+env.OPENAI_API_KEY}),
  cuerpo:(p,modelo)=>({
   model:modelo,store:false,max_output_tokens:p.max,reasoning:{effort:p.esfuerzo},instructions:p.instrucciones,
   input:[{role:'user',content:[
    ...p.adjuntos.map(a=>a.mime==='application/pdf'
     ?{type:'input_file',filename:'documento.pdf',file_data:'data:'+a.mime+';base64,'+base64(a.bytes)}
     :{type:'input_image',image_url:'data:'+a.mime+';base64,'+base64(a.bytes),detail:p.detalle}),
    {type:'input_text',text:p.texto}]}],
   text:{format:{type:'json_schema',name:p.nombre,strict:true,schema:p.esquema}}
  }),
  // A veces manda un mensaje de más junto al bueno: vale el último que sea JSON.
  textos:r=>r.status==='completed'?(r.output||[]).filter(m=>m.type==='message').flatMap(m=>m.content||[]).filter(c=>c.type==='output_text').map(c=>c.text):[],
  uso:r=>{const u=r.usage||{},cache=u.input_tokens_details?.cached_tokens||0;return {entrada:(u.input_tokens||0)-cache,cache,salida:u.output_tokens||0}}
 },
 claude:{
  url:'https://api.anthropic.com/v1/messages',
  cabeceras:env=>({'x-api-key':env.ANTHROPIC_API_KEY,'anthropic-version':'2026-10-21'}),
  cuerpo:(p,modelo)=>({
   model:modelo,max_tokens:p.max,system:p.instrucciones,
   output_config:{effort:p.esfuerzo,format:{type:'json_schema',schema:p.esquema}},
   messages:[{role:'user',content:[
    ...p.adjuntos.map(a=>({type:a.mime==='application/pdf'?'document':'image',source:{type:'base64',media_type:a.mime,data:base64(a.bytes)}})),
    {type:'text',text:p.texto}]}]
  }),
  textos:r=>r.stop_reason==='end_turn'?(r.content||[]).filter(c=>c.type==='text').map(c=>c.text):[],
  uso:r=>{const u=r.usage||{};return {entrada:(u.input_tokens||0)+(u.cache_creation_input_tokens||0),cache:u.cache_read_input_tokens||0,salida:u.output_tokens||0}}
 }
}
const json=t=>{try{const d=JSON.parse(t);return d&&typeof d==='object'?d:null}catch{return null}}

const CLAVES={openai:'OPENAI_API_KEY',claude:'ANTHROPIC_API_KEY'}
export const hayClave=env=>Object.values(CLAVES).some(k=>env[k])
const claves=env=>{const primero=proveedorDe(env);return [primero,primero==='claude'?'openai':'claude'].filter(p=>env[CLAVES[p]])}

// Devuelve {estado:'ok'|'cuota'|'servicio'|'formato', datos, uso}. Nunca propaga el mensaje del proveedor ni el documento.
// `registrar(modelo,precio,llamar)` envuelve cada llamada para anotar el gasto; si falla, no se llama y el error sigue de largo.
export async function pedir(pedido,env,opciones={}){
 let r={estado:'servicio',datos:null,uso:null}
 for(const proveedor of claves(env)){r=await intentar(proveedor,pedido,env,opciones);if(r.estado==='ok'||r.estado==='formato')break}
 return r
}
async function intentar(proveedor,pedido,env,{enviar=fetch,espera=90000,registrar=(_m,_p,llamar)=>llamar()}){
 const {modelo,precio}=MODELOS[proveedor][pedido.nivel],api=PROVEEDORES[proveedor],inicio=Date.now()
 const p={esfuerzo:'low',detalle:'original',max:16000,adjuntos:[],...pedido},uso={proveedor,modelo,entrada:0,cache:0,salida:0,usd:0,ms:0}
 let cuerpo=null
 const {status}=await registrar(modelo,precio,async()=>{
  try{
   const r=await enviar(api.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(espera),headers:{'Content-Type':'application/json',...api.cabeceras(env)},body:JSON.stringify(api.cuerpo(p,modelo))})
   cuerpo=await r.json();Object.assign(uso,api.uso(cuerpo))
   return {status:r.status,body:{usage:{input_tokens:uso.entrada+uso.cache,output_tokens:uso.salida,input_tokens_details:{cached_tokens:uso.cache}}}}
  }catch{return {status:0,body:null}}
 })
 uso.ms=Date.now()-inicio;uso.usd=costo(precio,uso)
 if(status!==200){
  // Sin crédito, OpenAI contesta 429 y Claude 400 con «credit balance».
  const sinCredito=status===429||/credit balance|insufficient_quota/i.test(JSON.stringify(cuerpo?.error||''))
  return {estado:sinCredito?'cuota':'servicio',codigo:status,datos:null,uso}
 }
 const datos=api.textos(cuerpo).map(json).filter(Boolean).at(-1)
 return {estado:datos?'ok':'formato',datos:datos||null,uso}
}
