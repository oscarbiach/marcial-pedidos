// No se envían nombres, pedidos ni direcciones al proveedor.
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Cache-Control':'no-store'};
const reply=(data:unknown,status=200)=>Response.json(data,{headers,status});
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers});
 if(req.method!=='POST')return reply({},405);
 try{
  const url=Deno.env.get('SUPABASE_URL')!,service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const authorization=req.headers.get('Authorization')||'';
  const rpc=async(name:string,body:object,server=false)=>{
   const res=await fetch(url+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey:service,Authorization:server?'Bearer '+service:authorization,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(2500)});
   return res.ok && await res.json()===true;
  };
  const {tipo,puntos}=await req.json();
  if(!['matriz','ruta'].includes(tipo)||!Array.isArray(puntos)||puntos.length<2||puntos.length>50||
    puntos.some(p=>!Array.isArray(p)||p.length!==2||!p.every(Number.isFinite)||Math.abs(p[0])>90||Math.abs(p[1])>180))return reply({},400);
  const matriz=tipo==='matriz';
  if(!await rpc('marcial_puede',{p_permiso:'mapa.optimizar'}) &&
     (matriz||puntos.length!==2||!await rpc('marcial_puede',{p_permiso:'reparto.ruta'})))return reply({},403);
  const key=Deno.env.get('TOMTOM_API_KEY');
  if(!key)return reply({estado:'sin_clave'});
  if(!await rpc('transito_reservar',{p_tipo:tipo,p_n:puntos.length},true))return reply({estado:'sin_cupo'});
  const token=encodeURIComponent(key),signal=AbortSignal.timeout(8000);
  const loc=puntos.map(([latitude,longitude])=>({point:{latitude,longitude}}));
  const r=matriz?await fetch('https://api.tomtom.com/routing/matrix/2?key='+token,{
    method:'POST',signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify({origins:loc,destinations:loc,options:{traffic:'live',departAt:'now',routeType:'fastest',travelMode:'car'}})
  }):await fetch('https://api.tomtom.com/routing/1/calculateRoute/'+puntos.map(p=>p.join(',')).join(':')+'/json?traffic=true&routeType=fastest&'+(puntos.length===2?'instructionsType=text&language=es-ES&':'')+'key='+token,{signal});
  if(!r.ok)return reply({estado:'no_disponible'});
  const j=await r.json(),hora=Date.now();
  if(matriz){
   const tiempos=puntos.map(()=>Array(puntos.length).fill(null));
   for(const c of j.data)tiempos[c.originIndex][c.destinationIndex]=c.routeSummary?.travelTimeInSeconds??null;
   if(tiempos.some(f=>f.some((s:unknown)=>!Number.isFinite(s))))return reply({estado:'incompleta'});
   return reply({tiempos,hora});
  }
  const a=j.routes[0];
  return reply({hora,dist:a.summary.lengthInMeters,dur:a.summary.travelTimeInSeconds,
    giros:a.guidance?.instructions?.map((i:{routeOffsetInMeters:number,message:string})=>[i.routeOffsetInMeters,i.message]),
    linea:a.legs.flatMap((leg:{points:{latitude:number,longitude:number}[]})=>leg.points.map(p=>[p.latitude,p.longitude]))});
 }catch{return reply({estado:'no_disponible'});}
});
