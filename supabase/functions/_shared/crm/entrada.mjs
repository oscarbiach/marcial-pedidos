// La copia para Clientes de lo que entra y sale por WhatsApp. `items` es lo que arma wa-central/router.mjs y `normalizar`, su misma función:
// quién es, hacia dónde va y si es un grupo se decide en un solo lugar. Solo lo que hace falta: ni archivos ni el mensaje original.
const SIN_USO=['reaction','system','unsupported','unknown','ephemeral','edit','revoke']
const textoDe=(m,tipo)=>[m.text?.body,m[tipo]?.caption,m.interactive?.button_reply?.title,m.interactive?.list_reply?.title,m.button?.text].find(x=>typeof x==='string')??null
export const paraMensajes=(items,linea,normalizar)=>items.flatMap(({message:m,conversation:c,direction,phone_number_id,nombre})=>{
 const e=String(phone_number_id)===linea&&normalizar(m,c||{},linea,direction);if(!e||SIN_USO.includes(e.kind))return []
 const k=m.kapso||{},entrante=e.direction==='inbound',persona=e.tel||c?.business_scoped_user_id||k.business_scoped_user_id||(entrante?m.from_user_id:m.to_user_id);if(!persona)return []
 // Meta agrega «referral» al mensaje de quien tocó un anuncio.
 return [{id:e.id,telefono:String(persona),nombre:entrante?c?.contact_name||k.contact_name||nombre||null:null,entrante,tipo:e.kind,texto:textoDe(m,e.kind),at:e.at,...entrante&&m.referral&&{llego:'Publicidad'}}]
})

// Nunca frena lo demás: si esto falla, los comprobantes y los pedidos siguen su camino, y el repaso de cada cinco minutos lo vuelve a traer.
export async function guardarMensajes(db,items,linea,normalizar){
 try{
  const l=paraMensajes(items,linea,normalizar);if(!l.length)return 0
  const {data,error}=await db.rpc('crm_recibir',{p_phone:linea,p_events:l});if(error)throw Error(error.code||'base')
  return data
 }catch(e){console.error('mensajes',e.message);return 0}
}
