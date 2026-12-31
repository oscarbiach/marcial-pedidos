// Remitos y facturas: primero lee el modelo económico. Si las cuentas cierran, listo. Si no hay cuentas para comprobar, lee dos veces y compara.
// El modelo preciso entra solo cuando algo no cierra o las dos lecturas no coinciden.
import {pedir} from './ia.mjs'
import * as remito from './remito.mjs'

const NUMEROS=['codigo','cantidad','kilos','precio','vence']
const igual=(a,b)=>typeof a==='number'&&typeof b==='number'?Math.abs(a-b)<.011:(a??null)===(b??null)
const distintos=(a,b)=>NUMEROS.filter(k=>!igual(a?.[k],b?.[k]))
const arriba=['tipo','numero','fecha','total']
const coinciden=(a,b)=>arriba.every(k=>igual(a[k],b[k]))&&a.items.length===b.items.length&&a.items.every((i,n)=>!distintos(i,b.items[n]).length)
const graves=r=>r.problemas.filter(p=>p.que!=='a_mano')

// Devuelve {estado, lectura, pasos}: `pasos` trae cada consulta a la IA con lo que transcribió y lo que costó, para el registro.
// `plazo`: lo que pueden tardar entre todas las lecturas. Si no alcanza, vuelve lo leído hasta ahí.
export async function leerRemito(adjuntos,env,{hoy,notas='',consultar=pedir,espera=90000,plazo=270000,...opciones}={}){
 const fin=Date.now()+plazo,pasos=[],paso=async(nivel)=>{
  const r=await consultar(remito.pedido(adjuntos,{nivel,notas}),env,{...opciones,espera:Math.max(1000,Math.min(espera,fin-Date.now()))});pasos.push({nivel,estado:r.estado,datos:r.datos,uso:r.uso})
  return r.estado==='ok'?remito.interpretar(r.datos,{hoy}):r.estado
 }
 const a=await paso('economico');let otra=null
 if(typeof a!=='string'&&!graves(a).length){
  if(a.comprobado)return {estado:'ok',lectura:a.lectura,pasos}
  const b=await paso('economico')
  if(typeof b!=='string'){if(coinciden(a.lectura,b.lectura))return {estado:'ok',lectura:a.lectura,pasos};otra=b.lectura}
 }
 const c=await paso('preciso')
 if(typeof c==='string')return typeof a==='string'?{estado:c,lectura:null,pasos}:{estado:'ok',lectura:marcar(a,otra),pasos}
 return {estado:'ok',lectura:elegir(c,typeof a==='string'?null:a),pasos}
}
// Quedó solo el económico: lo que cambió entre sus dos lecturas se marca para mirar.
function marcar(a,otra){
 const par=otra?.items.length===a.lectura.items.length,items=a.lectura.items.map((i,n)=>otra&&(!par||distintos(i,otra.items[n]).some(k=>k!=='codigo'))?{...i,dudoso:true}:i),lectura={...a.lectura,items}
 return {...lectura,avisos:foto(lectura,a)}
}
// Renglón por renglón queda el preciso, salvo que solo al económico le cierre la cuenta. Lo que ninguna cuenta comprueba y no coincide se marca para mirar.
function elegir(c,a){
 const par=a&&a.lectura.items.length===c.lectura.items.length,todo=c.comprobado&&!graves(c).length
 const items=c.lectura.items.map((i,n)=>{
  if(!par)return i
  const j=a.lectura.items[n];if(!c.seguros[n]&&a.seguros[n])return {...j,texto:i.texto}
  const dif=distintos(i,j).filter(k=>k!=='codigo'&&!(c.seguros[n]&&(k==='cantidad'||k==='precio')))
  return dif.length&&!(todo&&!dif.includes('vence')&&!dif.includes('kilos'))?{...i,dudoso:true}:i
 })
 // El económico suele copiar las anotaciones a mano que el preciso pasa por alto: no se pierden.
 const aMano=l=>l.avisos.filter(x=>x.startsWith('Escrito a mano')),avisos=par&&!aMano(c.lectura).length?[...c.lectura.avisos,...aMano(a.lectura)]:c.lectura.avisos
 const lectura={...c.lectura,items,avisos}
 return {...lectura,avisos:foto(lectura,c)}
}
function foto(l,r){
 const mal=l.items.filter(i=>i.dudoso).length
 return !l.items.length||mal>=Math.max(3,l.items.length/3)&&!r.comprobado?['La foto se lee mal. Si podés, sacala de nuevo más cerca, derecha y con más luz.',...l.avisos]:l.avisos
}
