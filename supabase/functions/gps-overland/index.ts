// Overland envía su propia credencial Bearer. Nunca se acepta una identidad del cuerpo.
const reply=(status:number)=>Response.json({result:status===200?'ok':'error'},{status,headers:{'Cache-Control':'no-store'}});
type Punto={geometry?:{type?:string,coordinates?:number[]},properties?:{timestamp?:string,horizontal_accuracy?:number}};
Deno.serve(async req=>{
 if(req.method!=='POST')return reply(405);
 const token=/^Bearer ([a-f0-9]{64})$/i.exec(req.headers.get('Authorization')||'')?.[1];
 if(!token)return reply(401);
 if(Number(req.headers.get('content-length'))>2_000_000)return reply(413);
 try{
  const body=await req.json().catch(()=>null);
  if(!Array.isArray(body?.locations))return reply(400);
  const inicio=Date.parse(body.trip?.start);
  if(body.trip&&!Number.isFinite(inicio))return reply(400);
  let instante=0,lat=null,lng=null;
  if(body.trip){
   const puntos:Punto[]=[body.trip.current_location,body.current,...body.locations];
   for(const p of puntos){
    const t=Date.parse(p?.properties?.timestamp||''),a=p?.properties?.horizontal_accuracy;
    if(!Number.isFinite(t)||t<=instante||t>Date.now()+5000||t<inicio||p?.geometry?.type!=='Point'||(a!=null&&(a<0||a>80)))continue;
    const [x,y]=p.geometry.coordinates||[];
    if(!Number.isFinite(x)||!Number.isFinite(y)||Math.abs(x)>180||Math.abs(y)>90)continue;
    instante=t;lat=y;lng=x;
   }
  }
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))),b=>b.toString(16).padStart(2,'0')).join('');
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const r=await fetch(Deno.env.get('SUPABASE_URL')+'/rest/v1/rpc/gps_overland_recibir',{
   method:'POST',headers:{apikey:key,Authorization:'Bearer '+key,'Content-Type':'application/json'},
   body:JSON.stringify({p_hash:hash,p_inicio:body.trip?new Date(inicio).toISOString():null,
    p_instante:instante?new Date(instante).toISOString():null,p_lat:lat,p_lng:lng}),signal:AbortSignal.timeout(6000)});
  return reply(!r.ok?503:await r.json()===true?200:401);
 }catch{return reply(503)}
});
