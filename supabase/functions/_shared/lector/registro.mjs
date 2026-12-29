// Guarda cada lectura en `lecturas_ia`: una fila por documento. Es para aprender y medir; si no se puede guardar, la lectura sigue igual.
export async function anotar(db,{modulo,referencia,huella='',lectura,pasos}){
 const usd=Number(pasos.reduce((n,p)=>n+(p.uso?.usd||0),0).toFixed(6))
 try{await db.from('lecturas_ia').insert({modulo,referencia,huella,lectura,pasos,usd})}catch{/* Queda sin registrar. */}
}
