// Pasa los mensajes que ya normaliza la entrada de WhatsApp al formato de crm_recibir. Solo lo que hace falta: ni archivos ni el mensaje original.
const persona=e=>e.phone_number||e.business_scoped_user_id||''
export const paraMensajes=eventos=>eventos.filter(e=>!e.status_only&&persona(e)&&!esGrupo(e)&&!['reaction','system','unsupported'].includes(e.message_type)).map(e=>({
 id:e.whatsapp_message_id,telefono:persona(e),nombre:e.direction==='inbound'?e.display_name:null,entrante:e.direction==='inbound',tipo:e.message_type,texto:e.content,at:e.occurred_at,...deAnuncio(e)&&{llego:'Publicidad'}}))
// Meta agrega «referral» al mensaje de quien tocó un anuncio.
const deAnuncio=e=>e.direction==='inbound'&&!!e.raw_payload?.message?.referral
const esGrupo=e=>{const m=e.raw_payload?.message||{};return !!(m.group_id||m.recipient_type==='group'||/@g\.us$/.test(m.from||'')||/@g\.us$/.test(m.to||''))}

// Nunca frena lo demás: si esto falla, los comprobantes y los pedidos siguen su camino.
export async function guardarMensajes(db,eventos){
 try{
  const por={}
  for(const [i,m] of paraMensajes(eventos).entries()){const e=eventos.find(x=>x.whatsapp_message_id===m.id);(por[e.phone_number_id]||=[]).push(m)}
  let n=0
  for(const [linea,lista] of Object.entries(por)){const {data,error}=await db.rpc('crm_recibir',{p_phone:linea,p_events:lista});if(error)throw Error(error.code);n+=data}
  return n
 }catch(e){console.error('mensajes',e.message);return 0}
}
