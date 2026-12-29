// Números, fechas y códigos tal como vienen impresos en un papel argentino.
// La IA solo copia lo que ve; el valor lo decide este archivo, siempre igual.

// «7.350» puede ser siete mil trescientos cincuenta o siete kilos y medio: se devuelven todas las lecturas
// posibles, primero la más común para ese dato ('plata' o 'peso').
export function valores(texto,clase='plata'){
 const t=String(texto??'').replace(/[^\d.,-]/g,'').replace(/^[.,]+|[.,-]+$/g,'')
 if(!/\d/.test(t))return []
 const signo=t.startsWith('-')?-1:1,s=t.replace(/-/g,''),lista=[]
 const sumar=x=>{const v=signo*Number(x);if(Number.isFinite(v)&&!lista.includes(v))lista.push(v)}
 const puntos=s.split('.').length-1,comas=s.split(',').length-1
 if(puntos&&comas){ // el último separador es el decimal
  const decimal=s.lastIndexOf(',')>s.lastIndexOf('.')?',':'.'
  sumar(s.replaceAll(decimal===','?'.':',','').replace(decimal,'.'))
 }else if(puntos+comas>1)sumar(s.replace(/[.,]/g,''))
 else if(!puntos&&!comas)sumar(s)
 else{
  const [entero,resto]=s.split(/[.,]/),decimal=entero+'.'+resto
  if(resto.length!==3)sumar(decimal)
  else if(clase==='peso'||/^0*$/.test(entero)){sumar(decimal);sumar(entero+resto)}
  else if(comas){sumar(decimal);sumar(entero+resto)}
  else{sumar(entero+resto);sumar(decimal)}
 }
 return lista
}
export const valor=(texto,clase)=>valores(texto,clase)[0]??null

// Día/mes/año. «12/2027» o «12/27» es el último día de ese mes (así vienen los vencimientos).
export function fecha(texto){
 const t=String(texto??'').trim()
 let a,m,d,x=t.match(/(\d{4})-(\d{1,2})-(\d{1,2})/)
 if(x)[,a,m,d]=x.map(Number)
 else if(x=t.match(/(\d{1,2})\s*[\/.\- ]\s*(\d{1,2})\s*[\/.\- ]\s*(\d{4}|\d{2})\b/)){[,d,m,a]=x.map(Number)}
 else if(x=t.match(/^\D*(\d{1,2})\s*[\/.-]\s*(\d{4}|\d{2})\b/)){[,m,a]=x.map(Number);d=0}
 else if(x=t.toLowerCase().match(/(\d{1,2})\s*(?:de\s+|[\/.-]\s*)?(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)[a-z]*\.?\s*(?:de\s+|del\s+|[\/.-]\s*)?(\d{4}|\d{2})\b/)){
  d=+x[1];m=['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'].indexOf(x[2]==='set'?'sep':x[2])+1;a=+x[3]
 }else return null
 if(a<100)a+=2000
 const f=new Date(Date.UTC(a,d?m-1:m,d||0))
 if(m<1||m>12||a<2000||a>2100||(d&&f.getUTCDate()!==d))return null
 return f.toISOString().slice(0,10)
}

const digitos=t=>String(t??'').replace(/\D/g,'')
// CUIT y CBU traen dígitos de control: si no cierran, algún número se leyó mal.
export function cuit(texto){
 const s=digitos(texto);if(s.length!==11)return null
 const r=11-[5,4,3,2,7,6,5,4,3,2].reduce((n,k,i)=>n+k*s[i],0)%11
 return (r===11?0:r===10?9:r)===+s[10]?s:null
}
export function cbu(texto){
 const s=digitos(texto);if(s.length!==22)return null
 const bien=(b,k)=>(10-k.reduce((n,x,i)=>n+x*b[i],0)%10)%10===+b.at(-1)
 return bien(s.slice(0,8),[7,1,3,9,7,1,3])&&bien(s.slice(8),[3,9,7,1,3,9,7,1,3,9,7,1,3])?s:null
}
// «0001 - 00012345» y «1-12345» quedan 0001-00012345.
export function comprobante(texto){
 const t=String(texto??'').trim(),x=t.match(/(\d{1,5})\s*[-–—\s]\s*(\d{3,8})\b/),s=digitos(t)
 if(x)return x[1].padStart(4,'0')+'-'+x[2].padStart(8,'0')
 if(s.length===12||s.length===13)return s.slice(0,-8)+'-'+s.slice(-8)
 return t||null
}
