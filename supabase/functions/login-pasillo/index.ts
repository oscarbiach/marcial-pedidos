import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4'

const origenes = ['https://oscarbiach.github.io', 'http://localhost:8765']
const opciones = { auth: { persistSession: false, autoRefreshToken: false } }

Deno.serve(async (req) => {
  const origen = req.headers.get('origin')
  const headers = {
    'Access-Control-Allow-Origin': origenes.includes(origen ?? '') ? origen! : origenes[0],
    'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
    'Vary': 'Origin',
  }
  const responder = (cuerpo: unknown, status: number) =>
    new Response(JSON.stringify(cuerpo), { status, headers })

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405)

  const cuerpo = await req.json().catch(() => null)
  const pin = cuerpo?.pin
  if (cuerpo?.quien !== 'PASILLO' || typeof pin !== 'string' || !/^[0-9]{6}$/.test(pin)) {
    return responder({ error: 'El PIN de PASILLO tiene 6 números.' }, 400)
  }

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const credencial = Deno.env.get('MARCIAL_PASILLO_PASSWORD')
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, opciones)
    const validacion = await admin.rpc('puesto_pasillo_validar_pin', { p_pin: pin })
    if (validacion.error || !credencial) throw Error('Configuración de PASILLO incompleta')
    if (!validacion.data?.ok) {
      return responder({ error: validacion.data?.error || 'PIN incorrecto para PASILLO' }, 400)
    }

    const cliente = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, opciones)
    const { data, error } = await cliente.auth.signInWithPassword({
      email: 'pasillo@usuarios.marcial.invalid',
      password: credencial,
    })
    if (error || !data.session || data.user?.app_metadata.marcial_perfil !== 'pasillo') {
      throw Error('La cuenta operativa de PASILLO no está disponible')
    }
    return responder({
      quien: 'PASILLO',
      access_token: data.session.access_token,
      refresh_token: data.session.refresh_token,
    }, 200)
  } catch {
    return responder({ error: 'No se pudo iniciar PASILLO. Probá de nuevo.' }, 503)
  }
})
