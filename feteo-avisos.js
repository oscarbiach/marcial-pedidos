/* Lo que falta en Feteo (guantes, film…), en la campanita de los administradores.
   Se lee una vez al entrar y otra solo si alguien marca o saca un faltante. Nada se repite por reloj. */
(()=>{
 'use strict';
 const O=Operacion;
 let quien=null,datos=null,canal=null,vivo=false,pendiente=false,turno=0;
 const permitido=()=>O.permitido('feteo')&&PuestosMarcial.accion('puestos.administrar')===true&&window.GestionUI?.avisosPermitidos()===true;
 const nombres=l=>l.map(x=>x.clave).join(', ').replace(/, ([^,]*)$/,' y $1');
 function texto(){
  if(!datos?.faltantes.length||quien!==state.who||!permitido())return null;
  return {titulo:'Falta '+nombres(datos.faltantes),texto:'Lo marcó '+[...new Set(datos.faltantes.map(x=>x.autor===quien?'vos':x.autor))].join(' y ')+'.'};
 }
 async function leer(){
  if(document.hidden){pendiente=true;return;}
  pendiente=false;const n=++turno,antes=datos;
  try{
   const r=await O.rpc('feteo_faltantes_leer');if(n!==turno)return;datos=r;
   const nuevos=antes?r.faltantes.filter(x=>x.autor!==quien&&!antes.faltantes.some(y=>y.clave===x.clave)):[];
   if(nuevos.length){toast('Feteo: falta '+nombres(nuevos));sonar();}
  }catch{/* La campanita conserva lo último. */}
  window.GestionUI?.actualizarCampana();
 }
 function sonar(){const b=document.getElementById('notas-bell');if(!b)return;b.classList.remove('g-suena');void b.offsetWidth;b.classList.add('g-suena');}
 function revisar(){
  const va=permitido();if(va&&canal&&quien===state.who)return;
  if(!va&&!canal)return;
  if(canal)sb.removeChannel(canal);canal=null;datos=null;turno++;vivo=pendiente=false;quien=state.who;
  if(!va){window.GestionUI?.actualizarCampana();return;}
  // Canal propio: si fallara, las notas siguen llegando.
  const este=canal=sb.channel('feteo-faltantes').on('postgres_changes',{event:'UPDATE',schema:'public',table:'feteo_pulso'},m=>{
   // Un peso o un pedido no cambian los faltantes: no se consulta.
   if(este===canal&&m.new.faltantes!==datos?.revision)leer();
  }).on('system',{},m=>{
   if(este!==canal||m?.extension!=='postgres_changes')return;
   const volvio=!vivo&&m.status==='ok';vivo=m.status==='ok';if(volvio||!datos)leer();
  });
  este.subscribe(e=>{if(este===canal&&e!=='SUBSCRIBED'){const primera=!vivo&&!datos;vivo=false;if(primera&&e!=='CLOSED')leer();}});
 }
 window.addEventListener('marcial-permisos',revisar);
 document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pendiente&&canal)leer();});
 window.FeteoAvisos={texto};
})();
