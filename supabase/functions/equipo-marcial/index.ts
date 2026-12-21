import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const url=Deno.env.get('SUPABASE_URL')!
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const anon=Deno.env.get('SUPABASE_ANON_KEY')!
const options={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}}
const admin=createClient(url,key,options)
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'}
const fail=(error:string,status=400)=>Response.json({error},{headers,status})
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{headers})
  if(req.method!=='POST')return fail('Método inválido',405)
  try{
    const {accion,nombre,pin,puesto,id,version,confirmacion}=await req.json()
    if(typeof nombre!=='string'||!nombre.trim()||nombre.length>80)return fail('Nombre inválido')
    if(accion==='ingresar'){
      if(typeof pin!=='string'||!/^\d{6}$/.test(pin))return fail('PIN incorrecto',401)
      const origen=(req.headers.get('x-forwarded-for')||'').split(',')[0].trim()||'sin ip'
      const {data,error}=await admin.rpc('equipo_ingreso',{alias:nombre,origen})
      if(error)return fail('No se pudo comprobar la cuenta',503)
      if(data.esperar)return fail('Demasiados intentos. Esperá 15 minutos.',429)
      if(!data.correo)return fail('PIN incorrecto',401)
      const login=createClient(url,anon,options)
      const {data:sesion}=await login.auth.signInWithPassword({email:data.correo,password:data.sello+pin})
      if(!sesion.session)return fail('PIN incorrecto',401)
      await admin.from('intentos_pin').update({exito:true}).eq('id',data.intento)
      return Response.json({quien:nombre,access_token:sesion.session.access_token,refresh_token:sesion.session.refresh_token},{headers})
    }
    const token=req.headers.get('authorization')?.replace(/^Bearer /i,'')
    if(!token||token===anon)return fail('Ingresá de nuevo',401)
    const {data:{user}}=await admin.auth.getUser(token)
    if(!user)return fail('Sesión vencida',401)
    if(!['alta','usuario','puesto'].includes(accion)||confirmacion!==nombre||!Number.isSafeInteger(version))return fail('Confirmación incorrecta')
    if(accion==='alta'&&(!/^[\p{L}][\p{L} .'-]{1,39}$/u.test(nombre)||typeof pin!=='string'||!/^\d{6}$/.test(pin)))return fail('Revisá el nombre y los seis números del PIN')
    const {data,error}=await admin.rpc('equipo_operar',{actor:user.id,accion,objetivo:accion==='alta'?puesto:id,version_actual:version,etiqueta:nombre})
    if(error)return fail(error.code==='P0001'?error.message:'Revisá los datos y actualizá el panel.')
    if(accion==='alta'){
      const result=await admin.auth.admin.createUser({email:crypto.randomUUID()+'@usuarios.marcial.invalid',password:data.sello+pin,email_confirm:true,
        app_metadata:{equipo:{nombre,autor:user.id,puesto,version}}})
      if(result.error)return fail('No se pudo crear la cuenta. Actualizá Permisos y revisá el nombre y el puesto.')
    }
    if(accion==='usuario'){
      const result=await admin.auth.admin.updateUserById(id,{ban_duration:'876000h'})
      if(result.error)return Response.json({ok:true,aviso:'Baja aplicada en Marcial. Quedó pendiente el bloqueo de la sesión en Supabase.'},{headers})
    }
    return Response.json({ok:true},{headers})
  }catch{return fail('No se pudo completar la operación. Verificá el panel antes de reintentar.',500)}
})
