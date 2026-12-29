// Entrega al script de Google Drive la lista de fotos nuevas, con un enlace que vence a los 15 minutos para bajar cada una.
// Solo lee. No guarda, no cambia y no borra nada.
// La clave la crea el script y no sale de Google: acá queda solo su huella, que se pone al publicar la función.
// Se publica con verify_jwt=false porque revisa su propia clave antes de tocar la base.
const HUELLA = '__SHA256_CLAVE__'

const responder = (cuerpo: unknown, status = 200) =>
  new Response(JSON.stringify(cuerpo), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })

async function autorizado(clave: string | null) {
  if (!clave || !/^[a-f0-9]{64}$/.test(clave) || !/^[a-f0-9]{64}$/.test(HUELLA)) return false
  const suma = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(clave)))
  let distinto = 0
  suma.forEach((v, i) => distinto |= v ^ parseInt(HUELLA.slice(i * 2, i * 2 + 2), 16))
  return distinto === 0
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' }, 405)
  if (!await autorizado(req.headers.get('x-copia-clave'))) return responder({ error: 'Sin permiso' }, 401)
  try {
    const q = await req.json().catch(() => ({}))
    const url = Deno.env.get('SUPABASE_URL')!, llave = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    const pedir = async (ruta: string, cuerpo: unknown) => {
      const r = await fetch(url + ruta, {
        method: 'POST',
        headers: { apikey: llave, Authorization: 'Bearer ' + llave, 'Content-Type': 'application/json' },
        body: JSON.stringify(cuerpo),
        signal: AbortSignal.timeout(25000),
      })
      if (!r.ok) throw Error(ruta.split('?')[0] + ' ' + r.status)
      return r.json()
    }
    const limite = Math.min(100, Math.max(1, Math.trunc(Number(q.limite)) || 40))
    const fotos = await pedir('/rest/v1/rpc/copia_fotos_lista', { p_desde: q.desde ?? null, p_id: q.id ?? null, p_limite: limite })
    const enlaces = new Map<string, string>()
    for (const balde of new Set<string>(fotos.map((f: { balde: string }) => f.balde))) {
      const rutas = fotos.filter((f: { balde: string }) => f.balde === balde).map((f: { ruta: string }) => f.ruta)
      for (const x of await pedir('/storage/v1/object/sign/' + encodeURIComponent(balde), { expiresIn: 900, paths: rutas })) {
        if (x.signedURL) enlaces.set(balde + '/' + x.path, url + '/storage/v1' + x.signedURL)
      }
    }
    return responder({
      fotos: fotos.map((f: { balde: string; ruta: string }) => ({ ...f, url: enlaces.get(f.balde + '/' + f.ruta) ?? null })),
      mas: fotos.length === limite,
    })
  } catch (error) {
    console.error('Copia de fotos:', (error as Error).message)
    return responder({ error: 'No se pudo leer la lista de fotos' }, 502)
  }
})
