(function(){
 'use strict';
 const $=id=>document.getElementById(id),norm=s=>String(s||'').trim().toLowerCase();
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function aplicar(prefix,cliente,direccion,destino){
  const input=$(prefix+'_direccion');input.value=direccion||'';input.dataset.auto='';
  input.dataset.destino=JSON.stringify({cliente,direccion:input.value,destino});
  window.actualizarChipExtras?.(prefix);
 }
 async function nueva(prefix,cliente,direccion){
  const r=await UbicacionCliente.elegir({nombre:cliente,direccion,guardarDestino:true});
  if(!r)return {cancelado:true};
  const destino={id:crypto.randomUUID(),...r};aplicar(prefix,cliente,r.direccion,destino);return destino;
 }
 async function abrir(prefix){
  const cliente=$(prefix+'_cliente').value.trim();if(!cliente){toast('Primero elegí un cliente.');return;}
  const d=document.createElement('dialog');d.className='uc-dialog dp-dialog';d.setAttribute('aria-label','Dirección de entrega');
  d.innerHTML='<div class="uc-cab"><h2>Dirección de entrega</h2><button type="button" data-dp="cerrar" aria-label="Cerrar direcciones">×</button></div><div class="dp-opciones">Cargando direcciones…</div>';
  document.body.append(d);d.showModal();let cerrado=false;
  const cerrar=()=>{cerrado=true;d.close();d.remove();};
  d.addEventListener('cancel',e=>{e.preventDefault();cerrar();});d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-dp="cerrar"]'))cerrar();});
  try{
   const {data,error}=await sb.rpc('cliente_direcciones_leer',{p_cliente:cliente});if(error)throw error;if(cerrado)return;
   const opciones=d.querySelector('.dp-opciones'),habitual=data?.habitual;
   opciones.innerHTML=`${habitual?.direccion?`<button type="button" data-dp="habitual"><b>Dirección habitual</b><small>${esc(habitual.direccion)}</small></button>`:''}
    ${(data?.direcciones||[]).map((x,i)=>`<button type="button" data-dp="guardada" data-i="${i}"><b>${esc(x.alias)}</b><small>${esc(x.direccion)}</small></button>`).join('')}
    <button type="button" data-dp="nueva"><b>Otra dirección</b><small>Solo este pedido, o guardarla con un nombre.</small></button>`;
   opciones.addEventListener('click',e=>{
    const b=e.target.closest('[data-dp]');if(!b)return;
    if(b.dataset.dp==='habitual'){aplicar(prefix,cliente,habitual.direccion,null);cerrar();}
    if(b.dataset.dp==='guardada'){const x=data.direcciones[Number(b.dataset.i)];aplicar(prefix,cliente,x.direccion,{id:x.id,direccion:x.direccion});cerrar();}
    if(b.dataset.dp==='nueva'){cerrar();nueva(prefix,cliente,'');}
   });
  }catch(e){if(!cerrado)d.querySelector('.dp-opciones').textContent='No se pudieron leer las direcciones. Cerrá y volvé a intentar.';}
 }
 async function preparar(prefix,cliente,direccion,retiro,original){
  if(retiro||!direccion)return original?.direccionId?null:undefined;
  const input=$(prefix+'_direccion');let guardado;
  try{guardado=JSON.parse(input.dataset.destino||'null');}catch{}
  if(guardado&&norm(guardado.cliente)===norm(cliente)&&guardado.direccion===direccion)return guardado.destino;
  if(original&&norm(original.cliente)===norm(cliente)&&original.direccion===direccion)return undefined;
  const habitual=state.clientes.find(c=>norm(c.n)===norm(cliente));
  if(habitual?.d===direccion)return original?.direccionId?null:undefined;
  return nueva(prefix,cliente,direccion);
 }
 function reset(prefix){const input=$(prefix+'_direccion');if(input)delete input.dataset.destino;}
 for(const prefix of ['n','p']){
  const input=$(prefix+'_direccion');if(!input)continue;
  const b=document.createElement('button');b.type='button';b.className='dp-elegir';b.textContent='Elegir dirección';
  b.addEventListener('click',()=>abrir(prefix));input.after(b);
  input.addEventListener('input',()=>reset(prefix));
 }
 window.DireccionesPedido=Object.freeze({preparar,reset});
})();
