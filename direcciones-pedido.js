(function(){
 'use strict';
 const $=id=>document.getElementById(id),norm=s=>String(s||'').trim().toLowerCase();
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function aplicar(prefix,cliente,direccion,destino){
  const input=$(prefix+'_direccion');input.value=direccion||'';input.dataset.auto='';
  input.dataset.destino=JSON.stringify({cliente,direccion:input.value,destino});
  window.actualizarChipExtras?.(prefix);pintar(prefix);
 }
 function nueva(prefix,cliente,direccion){
  const d=document.createElement('dialog');d.className='uc-dialog dp-dialog';d.setAttribute('aria-label','Otra dirección de entrega');
  d.innerHTML=`<form><div class="uc-cab"><h2>Otra dirección</h2><button type="button" data-dp="cerrar" aria-label="Cerrar direcciones">×</button></div><div class="dp-nueva"><label>Dirección<input name="direccion" aria-label="Dirección de entrega" placeholder="Calle o enlace de Google Maps" value="${esc(direccion)}" required maxlength="300" autocomplete="street-address"></label><label>Guardar como<input name="alias" aria-label="Nombre para guardar la dirección" placeholder="Ej.: Depósito (opcional)" maxlength="80"></label><button type="submit">Usar esta dirección</button></div></form>`;
  const campo=d.querySelector('[name="direccion"]');
  let pin=null;
  campo.addEventListener('input',()=>{pin=null});
  campo.addEventListener('paste',async e=>{
    const enlace=e.clipboardData?.getData('text').trim();
    if(!/^https?:\/\//i.test(enlace))return;
    e.preventDefault();
    const punto=await window.UbicacionCliente.elegir({nombre:cliente,enlace});
    if(punto&&d.isConnected){campo.value=punto.direccion;pin={latitud:punto.latitud,longitud:punto.longitud}}
  });
  if(!prefix){const alias=d.querySelector('[name="alias"]');alias.required=true;alias.placeholder='Ej.: Sucursal centro';d.querySelector('[type="submit"]').textContent='Guardar dirección'}
  document.body.append(d);d.showModal();const cerrar=()=>{d.close();d.remove();};
  d.addEventListener('cancel',e=>{e.preventDefault();cerrar();});d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
  d.addEventListener('click',e=>{if(e.target===d||e.target.closest('[data-dp="cerrar"]'))cerrar();});
  d.querySelector('form').addEventListener('submit',async e=>{e.preventDefault();const direccion=d.querySelector('[name="direccion"]').value.trim();if(!direccion)return;
   const alias=d.querySelector('[name="alias"]').value.trim();
   if(!prefix){
    const btn=d.querySelector('[type="submit"]');if(btn.disabled)return;btn.disabled=true;
    try{const {error}=await sb.rpc(pin?'marcial_agregar_domicilio_pin':'marcial_agregar_domicilio',{p_cliente:cliente,p_alias:alias,p_direccion:direccion,...(pin?{p_latitud:pin.latitud,p_longitud:pin.longitud}:{})});if(error)throw error;
    cerrar();abrir('',cliente);window.ViajesMarcial?.invalidar()}
    catch(err){btn.disabled=false;let m=d.querySelector('p')||d.appendChild(document.createElement('p'));m.textContent=err.message||'No se pudo guardar'}return
   }
   aplicar(prefix,cliente,direccion,{id:crypto.randomUUID(),direccion,...pin,alias:d.querySelector('[name="alias"]').value.trim()||undefined});cerrar();});
  d.querySelector('[name="direccion"]').focus();
 }
 async function abrir(prefix,nom){
  const cliente=nom||$(prefix+'_cliente').value.trim();if(!cliente){toast('Primero elegí un cliente.');return;}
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
   if(!prefix){
    opciones.querySelectorAll('button:not([data-dp=nueva])').forEach(b=>{b.disabled=true;b.style.opacity='1'});
    const alta=opciones.querySelector('[data-dp=nueva]');alta.textContent='+ Agregar dirección';
    if(!window.PuestosMarcial?.accion('pedido.direccion_nueva'))alta.remove()
   }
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
  if(!habitual||norm(habitual.d)===norm(direccion))return original?.direccionId?null:undefined;
  // Un pedido se guarda sin interrumpir la carga con un mapa. Si su destino
  // cambió, se conserva el texto en una dirección sin pin (nunca el pin anterior).
  const destino={id:crypto.randomUUID(),direccion};aplicar(prefix,cliente,direccion,destino);return destino;
 }
 function reset(prefix){$(prefix+'_destinos')?.remove();const input=$(prefix+'_direccion');if(input)delete input.dataset.destino;}
 for(const prefix of ['n','p']){
  const input=$(prefix+'_direccion');if(!input)continue;
  const b=document.createElement('button');b.type='button';b.className='dp-elegir';b.textContent='Elegir dirección';
  b.addEventListener('click',()=>abrir(prefix));input.after(b);
  input.addEventListener('input',()=>reset(prefix));
 }
 function pintar(prefix){
  const caja=$(prefix+'_destinos');if(!caja)return;
  for(const b of caja.querySelectorAll('[data-dir-id]'))b.setAttribute('aria-pressed',String(norm(b.dataset.dirId)===norm($(prefix+'_direccion').value)))
 }
 async function sugerir(prefix){
  const input=$(prefix+'_cliente'),cliente=input?.value.trim();if(!cliente)return;
  $(prefix+'_destinos')?.remove();
  const caja=document.createElement('div');caja.id=prefix+'_destinos';caja.className='dp-rapida';
  input.closest('.ac-wrap').after(caja);
  const abrirLista=document.createElement('button');abrirLista.type='button';abrirLista.textContent='Direcciones +';abrirLista.onclick=()=>abrir(prefix);caja.append(abrirLista);
  try{
   const {data,error}=await sb.rpc('cliente_direcciones_leer',{p_cliente:cliente});
   if(error||!caja.isConnected||norm(input.value)!==norm(cliente))return;
   const todas=[data?.habitual,...(data?.direcciones||[])].filter(x=>x?.direccion);
   for(const x of todas){
    const b=document.createElement('button');b.type='button';b.dataset.dirId=x.direccion;b.textContent=(x.alias?x.alias+' · ':'')+x.direccion;
    b.onclick=()=>aplicar(prefix,cliente,x.direccion,x.id?{id:x.id,direccion:x.direccion}:null);caja.insertBefore(b,abrirLista)
   }pintar(prefix)
  }catch{}
 }
 document.addEventListener('click',e=>{const btn=e.target.closest('[data-dp-cliente]');if(btn)abrir('',btn.dataset.dpCliente)});
 for(const pre of ['n','p']){
  const c=$(pre+'_cliente');if(!c)continue;
  $(pre+'_direccion')?.addEventListener('paste',async e=>{
   const enlace=e.clipboardData?.getData('text').trim(),cliente=c.value.trim();
   if(!/^https?:\/\//i.test(enlace))return;
   e.preventDefault();
   if(!cliente)return toast('Primero elegí un cliente.');
   const punto=await window.UbicacionCliente.elegir({nombre:cliente,enlace});
   if(punto&&c.value.trim()===cliente)aplicar(pre,cliente,punto.direccion,{id:crypto.randomUUID(),...punto});
  });
  c.addEventListener('input',()=>{const input=$(pre+'_direccion');if(input?.dataset.destino||input?.dataset.auto){input.value='';input.dataset.auto=''}reset(pre)});
  c.addEventListener('change',()=>{if(state.clientes?.some(x=>norm(x.n)===norm(c.value)))sugerir(pre)});
 }
 window.DireccionesPedido=Object.freeze({preparar,reset,sugerir});
})();
