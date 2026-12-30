export async function validJob(req,db){
 const raw=req.headers.get('x-cobros-secret')
 if(req.method!=='POST'||!raw||raw.length<32||raw.length>200)return false
 const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))
 const p_digest=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('')
 const {data,error}=await db.rpc('wa_bus_check_job',{p_digest})
 return !error&&data===true
}
