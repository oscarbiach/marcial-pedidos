// Lee las fotos de una compra. La llama la pantalla de Compras una vez, al abrir «Controlar».
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.45.4"
import {leerCompra} from "./core.mjs"
import {anotar} from "../_shared/lector/registro.mjs"
const env=Object.fromEntries(['OPENAI_API_KEY','ANTHROPIC_API_KEY','LECTOR_IA','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_ANON_KEY'].map(k=>[k,Deno.env.get(k)||'']))
const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'POST, OPTIONS','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors})
 const auth=req.headers.get('authorization')||''
 if(req.method!=='POST'||!/^Bearer \S+$/i.test(auth))return Response.json({error:'permiso'},{status:403,headers:cors})
 const user=createClient(env.SUPABASE_URL,env.SUPABASE_ANON_KEY,{global:{headers:{Authorization:auth}},auth:{persistSession:false}})
 const r=await leerCompra(await req.json().catch(()=>null),env,{
  hoy:new Date(Date.now()-3*36e5).toISOString().slice(0,10),
  previa:async(p_id:string,p_huella:string)=>(await user.rpc('compra_lectura_previa',{p_id,p_huella})).data,
  bajar:async(ruta:string)=>{const {data}=await user.storage.from('marcial-operacion').download(ruta);return data&&{mime:ruta.endsWith('.pdf')?'application/pdf':'image/jpeg',bytes:new Uint8Array(await data.arrayBuffer())}},
  guardar:(x:any)=>anotar(db,x)
 }).catch(()=>({status:500,body:{error:'interno'}}))
 return Response.json(r.body,{status:r.status,headers:cors})
})
