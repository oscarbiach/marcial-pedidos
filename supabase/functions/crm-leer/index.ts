// Lee los chats pendientes. La llama el repaso de cada cinco minutos que ya existe (wa-central), con la misma clave interna: no agrega otro reloj.
import {createClient} from "https://esm.sh/@supabase/supabase-js@2.45.4"
import {validJob} from "../_shared/job.mjs"
import {meter} from "../_shared/usage.mjs"
import {hayClave} from "../_shared/lector/ia.mjs"
import {leerPendientes} from "../_shared/crm/lectura.mjs"
// Solo Claude: sin la clave de OpenAI en `env`, ia.mjs no tiene otro a quien pedirle. Si Claude no contesta, el chat espera y se lee más tarde.
const env=Object.fromEntries(['ANTHROPIC_API_KEY','SUPABASE_URL','SUPABASE_SERVICE_ROLE_KEY'].map(k=>[k,Deno.env.get(k)||'']))
const db=createClient(env.SUPABASE_URL,env.SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false}})
Deno.serve(async req=>{
 if(!await validJob(req,db))return Response.json({error:'permiso'},{status:403})
 if(!hayClave(env))return Response.json({leidos:0,sin_leer:0})
 const registrar=(modelo:string,[entrada,cache,salida]:number[],llamar:any)=>meter(db,'crm',modelo,{input:String(entrada),cached:String(cache),output:String(salida)},llamar)
 try{return Response.json(await leerPendientes(db,env,{cuantos:20,opciones:{registrar,espera:40000}}))}
 catch(e){console.error('crm-leer',(e as Error).message);return Response.json({error:'interno'},{status:500})}
})
