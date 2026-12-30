// El lector de Compras (supabase/functions/compra-lectura) con la IA simulada: sin internet y sin gastar. Papeles inventados.
import assert from 'node:assert/strict'
import {leerCompra} from '../supabase/functions/compra-lectura/core.mjs'
import {leerRemito} from '../supabase/functions/_shared/lector/leer.mjs'
import {interpretar} from '../supabase/functions/_shared/lector/remito.mjs'
const hoy='2026-12-28',id='11111111-1111-4111-8111-111111111111',foto='compra/'+id+'/22222222-2222-4222-8222-222222222222.jpg',bytes=new Uint8Array([255,216,255,1,2,3,255,217])
const renglon=x=>({codigo:'',texto:'',bultos:'',cantidad:'',unidad:'',kilos:'',precio:'',descuento:'',importe:'',vence:'',a_mano:'',dudoso:false,...x})
const factura={tipo:'Factura',letra:'A',proveedor:'Proveedor Inventado',cuit:'',numero:'1-222',fecha:'20/12/2026',columnas:[],renglones:[renglon({codigo:'1',texto:'PAN X 6',cantidad:'2',unidad:'CJ',precio:'1.000,00',importe:'2.000,00'})],pie:[{concepto:'Neto gravado',importe:'2.000,00'},{concepto:'IVA 21 %',importe:'420,00'}],total:'2.420,00'}
const resp=(status,cuerpo)=>({status,json:async()=>cuerpo})
const openai=d=>resp(200,{status:'completed',output:[{type:'message',content:[{type:'output_text',text:JSON.stringify(d)}]}],usage:{input_tokens:2000,input_tokens_details:{cached_tokens:500},output_tokens:300}})
const claude=d=>resp(200,{stop_reason:'end_turn',content:[{type:'text',text:JSON.stringify(d)}],usage:{input_tokens:1500,cache_read_input_tokens:500,output_tokens:300}})
async function pedir({pedido={id,fotos:[foto]},previa={lectura:null,puede:true},env={OPENAI_API_KEY:'o'},cola=[openai(factura)],bajar=async()=>({mime:'image/jpeg',bytes})}={}){
 const guardado=[],llamadas=[]
 const r=await leerCompra(pedido,env,{hoy,previa:async()=>previa,bajar,guardar:async x=>guardado.push(x),enviar:async(url,o)=>{llamadas.push([new URL(url).host,JSON.parse(o.body).model]);return cola.shift()}})
 return {...r,guardado,llamadas}
}

// Lee, guarda una sola vez y anota lo que costó
let r=await pedir();const l=r.body.lectura
assert.deepEqual([r.status,r.guardado.length,r.llamadas],[200,1,[['api.openai.com','gpt-6-luna']]]);assert.equal(r.guardado[0].huella.length,64);assert.equal(r.guardado[0].pasos[0].uso.usd,.000305)
assert.deepEqual([l.tipo,l.numero,l.fecha,l.total,l.con_iva,l.items[0].cantidad,l.items[0].unidad,l.items[0].precio,l.avisos],['Factura','0001-00000222','2026-12-20',2420,false,2,'caja',1000,[]])
// Lo ya leído no se paga de nuevo; sin permiso, pasado el tope o con una foto ajena no se llama a la IA
r=await pedir({previa:{lectura:l,puede:true}});assert.deepEqual([r.status,r.llamadas.length,r.guardado.length],[200,0,0])
for(const [mas,status] of [[{previa:null},403],[{previa:{lectura:null,puede:false}},429],[{bajar:async()=>null},404],[{pedido:null},400],[{pedido:{id,fotos:[]}},400],[{pedido:{id,fotos:[foto.replace(id,'33333333-3333-4333-8333-333333333333')]}},400],[{pedido:{id,fotos:Array(9).fill(foto)}},400]]){r=await pedir(mas);assert.deepEqual([r.status,r.llamadas.length,r.guardado.length],[status,0,0])}
// Si la IA no contesta, la pantalla sigue con el lector gratuito y no queda nada guardado
r=await pedir({cola:[resp(500,{}),resp(500,{})]});assert.deepEqual([r.status,r.guardado.length],[502,0])
// Lee Claude; si no puede, sigue OpenAI, y con LECTOR_IA=openai va primero
r=await pedir({env:{OPENAI_API_KEY:'o',ANTHROPIC_API_KEY:'c'},cola:[claude(factura)]});assert.deepEqual([r.body.lectura.total,r.llamadas],[2420,[['api.anthropic.com','claude-haiku-5-5']]])
r=await pedir({env:{OPENAI_API_KEY:'o',ANTHROPIC_API_KEY:'c',LECTOR_IA:'openai'},cola:[resp(429,{error:{code:'insufficient_quota'}}),claude(factura)]});assert.deepEqual([r.body.lectura.total,r.llamadas.map(x=>x[0])],[2420,['api.openai.com','api.anthropic.com']])

// El modelo preciso entra solo si la cuenta no cierra, y lo que sigue sin cerrar queda marcado
const mal={...factura,renglones:[renglon({texto:'PAN X 6',cantidad:'7',unidad:'CJ',precio:'1.000,00',importe:'2.000,00'})]},con=async(...cola)=>{const n=[];return {...await leerRemito([],{},{hoy,consultar:async p=>{n.push(p.nivel);const datos=cola.shift();return {estado:datos?'ok':'servicio',datos,uso:{usd:0}}}}),n}}
r=await con(mal,factura);assert.deepEqual([r.n,r.lectura.items[0].cantidad,r.lectura.items[0].dudoso],[['economico','preciso'],2,false])
r=await con(mal,mal);assert.equal(r.lectura.items[0].dudoso,true)
// Un remito sin precios no tiene cuenta para comprobar: se lee dos veces y se compara
const remito={...factura,tipo:'Remito',letra:'R',renglones:[renglon({texto:'QUESO BARRA',cantidad:'3',unidad:'UN'})],pie:[],total:''};r=await con(remito,remito);assert.deepEqual([r.n,r.lectura.items[0].cantidad,r.lectura.total],[['economico','economico'],3,null])
// Si las dos lecturas no coinciden y el preciso no contesta, lo que cambió queda marcado
const otro={...remito,renglones:[renglon({texto:'QUESO BARRA',cantidad:'8',unidad:'UN'})]};r=await con(remito,otro);assert.deepEqual([r.n,r.estado,r.lectura.items[0].dudoso],[['economico','economico','preciso'],'ok',true])
// El plazo vale entre todas las lecturas
const esperas=[];await leerRemito([],{},{hoy,espera:27000,plazo:200,consultar:async(p,e,o)=>{esperas.push(o.espera);await new Promise(s=>setTimeout(s,60));return {estado:'servicio',datos:null,uso:{usd:0}}}});assert.ok(esperas.length===2&&esperas.every(e=>e===1000),'nunca pasa del plazo')
// Por kilo: la cantidad son los kilos y los bultos van aparte
const kilos=interpretar({...factura,renglones:[renglon({texto:'JAMON COCIDO',bultos:'4',kilos:'20,500',precio:'100,00',importe:'2.050,00'})],pie:[{concepto:'Neto',importe:'2.050,00'}],total:'2.050,00'},{hoy}).lectura.items[0];assert.deepEqual([kilos.cantidad,kilos.unidad,kilos.bultos,kilos.kilos],[20.5,'kg',4,null])
console.log('OK · Lector de Compras: lee, comprueba las cuentas, no paga dos veces, respeta permisos y tope, y lee Claude primero.')
