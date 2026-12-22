/* Dirección manual, enlace de Maps o coordenadas confirmadas por el usuario. */
(function () {
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normal = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const cache = new Map();
  let activo = false;
  function separar(direccion) {
    const partes = String(direccion || '').split(',').map(x=>x.trim()).filter(Boolean);
    if(partes.length>2&&normal(partes.at(-1))==='santa fe'&&/sauce viejo|santo tom[eé]|recreo|franck|esperanza/i.test(partes.at(-2)))partes.pop();const ultima=(partes.at(-1)||'').replace(/^[a-z]?\d{4}[a-z]{0,3}\s+/i,'');
    const ciudades = ['Santa Fe','Santo Tomé','Colastiné','San José del Rincón','Sauce Viejo','Recreo','Esperanza','Franck','Arroyo Leyes'];
    const localidad = ciudades.find(x=>normal(x)===normal(ultima) || (normal(x)==='santo tome' && /santo ?tome|santoto/.test(normal(ultima))));
    return { direccion: localidad ? partes.slice(0,-1).join(', ') : String(direccion || ''), localidad: localidad || 'Santa Fe' };
  }
  async function elegir(opciones = {}) {
    if (activo) return null;
    activo = true;
    const extra=!!opciones.extra;
    const inicio = separar(opciones.direccion), previo = document.activeElement;
    const d = document.createElement('dialog'); d.className='uc-dialog';
    d.setAttribute('aria-label','Confirmar dirección y ubicación');
    d.innerHTML=`<div class="uc-cab"><div><h2>${esc(opciones.nombre || 'Ubicación del cliente')}</h2><p>${extra?'Solo para este recorrido. Podés agregarla sin pin y ubicarla después.':'Pegá un enlace de Google Maps o buscá por dirección.'}</p></div><button type="button" data-uc="cancelar" aria-label="Cerrar ubicación">×</button></div>
      ${extra?`<label class="uc-tarea">¿Qué hay que hacer?<input maxlength="160" required placeholder="Ej. Buscar cajas en el depósito" value="${esc(opciones.tarea)}"></label>`:''}
      <form class="uc-busqueda"><label>Dirección<input name="direccion" maxlength="240" autocomplete="street-address" value="${esc(inicio.direccion)}" placeholder="Calle y número o enlace de Maps"></label>
      <label>Localidad<input name="localidad" maxlength="70" list="uc-localidades" value="${esc(inicio.localidad)}" required autocomplete="address-level2"></label>
      <datalist id="uc-localidades">${['Santa Fe','Santo Tomé','San José del Rincón','Sauce Viejo','Recreo','Esperanza','Franck','Arroyo Leyes'].map(c=>`<option value="${c}">`).join('')}</datalist>
      <button type="submit" class="uc-buscar">Buscar en el mapa</button>
      ${opciones.guardarDestino?'<div class="uc-guardar"><label><input type="checkbox" name="guardarDestino"> Guardar para otros pedidos</label><input name="alias" maxlength="80" placeholder="Nombre: Local, Depósito…" aria-label="Nombre de la dirección" hidden></div>':''}</form>
      <div class="uc-alternativa">
        <input aria-label="Coordenadas o enlace de Google Maps" placeholder="Pegá coordenadas o un enlace de Google Maps" autocomplete="off">
        <button type="button" data-uc="coordenadas">Ver punto</button>
      </div>
      <div class="uc-resultados" aria-label="Direcciones encontradas"></div><p class="uc-mensaje" role="status"></p>
      <div class="uc-mapa" aria-label="Mapa para confirmar la ubicación"></div>
      <div class="uc-pie"><span>Podés arrastrar el pin o tocar el mapa.</span><div><button type="button" data-uc="cancelar">Cancelar</button><button type="button" data-uc="confirmar" class="uc-confirmar" disabled>${extra?'Agregar sin pin':'Confirmar ubicación'}</button></div></div>`;
    document.body.append(d);d.showModal();
    const form=d.querySelector('form'), dir=form.elements.direccion, ciudad=form.elements.localidad;
    const mensaje=d.querySelector('.uc-mensaje'), resultados=d.querySelector('.uc-resultados'), confirmar=d.querySelector('[data-uc="confirmar"]');
    form.elements.guardarDestino?.addEventListener('change',()=>{form.elements.alias.hidden=!form.elements.guardarDestino.checked;if(!form.elements.alias.hidden)form.elements.alias.focus();});
    let mapa, pin, punto=null, busqueda=0, ctrl, terminado=false, ultimaConsulta=0;
    let resolver;
    const respuesta=new Promise(r=>{resolver=r;});
    const textoCompleto=()=>[dir.value.trim(),ciudad.value.trim()].filter(Boolean).join(', ');
    const cerrar=valor=>{
      if(terminado)return;terminado=true;busqueda++;ctrl?.abort();mapa?.remove();d.close();d.remove();activo=false;
      if(previo?.isConnected)previo.focus({preventScroll:true});resolver(valor);
    };
    const tarea=d.querySelector('.uc-tarea input');
    function validarExtra(){
      if(!extra)return;
      confirmar.disabled=!tarea.value.trim();
      confirmar.textContent=opciones.tarea?(punto?'Guardar cambios':'Guardar sin pin'):(punto?'Agregar parada':'Agregar sin pin');
    }
    if(extra){tarea.focus();tarea.addEventListener('input',validarExtra);validarExtra()}
    const invalidar=()=>{busqueda++;ctrl?.abort();punto=null;confirmar.disabled=true;validarExtra();resultados.replaceChildren();if(pin){mapa.removeLayer(pin);pin=null;}mensaje.textContent='Buscá la nueva dirección o marcá el lugar en el mapa.';};
    dir.addEventListener('input',invalidar);ciudad.addEventListener('input',invalidar);
    function colocar(lat,lng,centrar=false){
      if(!Number.isFinite(lat)||!Number.isFinite(lng)||terminado)return;
      punto={latitud:lat,longitud:lng};
      if(!mapa)return;
      if(pin)pin.setLatLng([lat,lng]);
      else {
        pin=L.marker([lat,lng],{draggable:true,icon:L.divIcon({className:'uc-pin',html:'<span>●</span>',iconSize:[32,32],iconAnchor:[16,16]})}).addTo(mapa);
        pin.on('dragend',()=>{busqueda++;ctrl?.abort();const p=pin.getLatLng();colocar(p.lat,p.lng);});
      }
      if(centrar)mapa.setView([lat,lng],17);
      confirmar.disabled=false;
      validarExtra();
      mensaje.textContent='¿El pin está en el lugar correcto? Ajustalo si hace falta y confirmá.';
    }
    const coordenadas=d.querySelector('.uc-alternativa input');
    coordenadas.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();d.querySelector('[data-uc="coordenadas"]').click()}});
    const usarEnlace=valor=>{
      coordenadas.value=valor;invalidar();
      d.querySelector('[data-uc="coordenadas"]').click();
    };
    coordenadas.addEventListener('input',()=>{
      invalidar();
      if(/^https?:\/\//i.test(coordenadas.value.trim()))usarEnlace(coordenadas.value.trim());
    });
    dir.addEventListener('paste',e=>{
      const valor=e.clipboardData?.getData('text').trim();
      if(/^https?:\/\//i.test(valor)){e.preventDefault();dir.value='';usarEnlace(valor)}
    });
    async function completarDireccion(lat,lng){
      const gen=busqueda, actual=ctrl=new AbortController();
      const limite=setTimeout(()=>actual.abort(),4000);
      mensaje.textContent='Buscando la dirección del pin…';
      try{
        const r=await fetch('https://photon.komoot.io/reverse?lat='+lat+'&lon='+lng+'&limit=1&radius=0.1',{signal:actual.signal,referrerPolicy:'no-referrer'});
        const p=(await r.json()).features?.[0]?.properties;
        if(terminado||gen!==busqueda)return;
        if(p?.street){
          dir.value=[p.street,p.housenumber].filter(Boolean).join(' ');
          ciudad.value=p.city||p.town||p.village||'';
          mensaje.textContent='Dirección aproximada. Revisá el pin antes de confirmar.';
          return;
        }
      }catch{}finally{clearTimeout(limite)}
      if(!terminado&&gen===busqueda)mensaje.textContent='Podés confirmar el pin sin escribir una dirección.';
    }
    d.addEventListener('cancel',e=>{e.preventDefault();cerrar(null);});
    d.addEventListener('keydown',e=>{if(e.key==='Escape')e.stopPropagation();});
    d.addEventListener('click',async e=>{
      const accion=e.target.closest('[data-uc]')?.dataset.uc;
      if(accion==='cancelar')cerrar(null);
      if(accion==='coordenadas'){
        const valor=d.querySelector('.uc-alternativa input').value.trim();
        let texto=valor;
 if(/^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/)/i.test(valor)){
 const gen=++busqueda;
 mensaje.textContent='Buscando punto…';
 try{const r=await sb.functions.invoke('reparto-enlace-maps',{body:{url:valor}});if(terminado||gen!==busqueda)return;texto=r.data?.url||valor}catch{if(terminado||gen!==busqueda)return}
 }
        let nombre='';
        try{
          const url=new URL(texto);
          const parte=url.pathname.match(/\/(?:place|search)\/([^/]+)/)?.[1];
          nombre=(url.searchParams.get('destination')||url.searchParams.get('q')||url.searchParams.get('query')||decodeURIComponent((parte||'').replace(/\+/g,' '))).trim();
          if(/^[-+\d.]+\s*[,;]|°|^place_id:|^loc:/i.test(nombre))nombre='';
        }catch{}
        try{texto=decodeURIComponent(texto)}catch{}
        const xy=texto.match(/!2d(-?\d+(?:\.\d+)?)!3d(-?\d+(?:\.\d+)?)/i);
        const par=texto.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/i)
          ||(xy&&[null,xy[2],xy[1]])
          ||texto.match(/(?:^|[?&](?:q|query|ll|destination)=|\/place\/)(?:loc:)?(-?\d+(?:\.\d+)?)\s*[,;]\s*\+?(-?\d+(?:\.\d+)?)(?:$|[&/?#])/i)
          ||(!nombre&&texto.match(/\/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|$)/i));
        if(nombre&&(!dir.value.trim()||!par)){
          const info=separar(nombre);dir.value=info.direccion;
          ciudad.value=nombre.includes(',')&&info.direccion===nombre?'':info.localidad;
          if(!par){invalidar();if(!ciudad.value)ciudad.value='Santa Fe';form.requestSubmit();return}
        }
        if(!par||Math.abs(+par[1])>90||Math.abs(+par[2])>180){
          mensaje.textContent='Copiá las coordenadas con clic derecho en Google Maps, por ejemplo -31.642243, -60.696985. No pudimos leer ese enlace.';return;
        }
        busqueda++;ctrl?.abort();resultados.replaceChildren();colocar(+par[1],+par[2],true);
        if(!dir.value.trim())completarDireccion(+par[1],+par[2]);
      }
      if(accion==='confirmar'&&extra){
        if(!tarea.value.trim())return;
        cerrar({nombre:tarea.value.trim(),direccion:dir.value.trim()?textoCompleto():'',latitud:punto?.latitud??null,longitud:punto?.longitud??null});return;
      }
      if(accion==='confirmar'&&punto){
        const guardar=form.elements.guardarDestino?.checked,alias=form.elements.alias?.value.trim();
        if(guardar&&!alias){mensaje.textContent='Dale un nombre a esta dirección, por ejemplo Local o Depósito.';form.elements.alias.focus();return;}
        cerrar({direccion:dir.value.trim()?textoCompleto():[punto.latitud,punto.longitud].join(', '),...punto,...(guardar?{alias}:{})});
      }
    });
    form.addEventListener('submit',async e=>{
      e.preventDefault();if(!dir.value.trim()||!form.reportValidity()||!mapa)return;
      if(Date.now()-ultimaConsulta<1100)return;
      const clave=normal(textoCompleto()), gen=++busqueda;ctrl?.abort();ctrl=new AbortController();const actual=ctrl;
      ultimaConsulta=Date.now();punto=null;confirmar.disabled=true;if(pin){mapa.removeLayer(pin);pin=null;}
      resultados.replaceChildren();mensaje.textContent='Buscando dirección…';form.querySelector('button').disabled=true;
      const limite=setTimeout(()=>actual.abort(),20000);
      try {
        let lista=cache.get(clave);
        if(!lista){
          const params=new URLSearchParams({direccion:dir.value.trim(),provincia:'Santa Fe',localidad_censal:ciudad.value.trim(),max:'5'});
          const r=await fetch('https://apis.datos.gob.ar/georef/api/direcciones?'+params,{signal:actual.signal});
          if(!r.ok)throw new Error('No se pudo consultar la dirección.');
          const j=await r.json();lista=(j.direcciones||[]).filter(x=>Number.isFinite(x.ubicacion?.lat)&&Number.isFinite(x.ubicacion?.lon));
          if(lista.length)cache.set(clave,lista);
        }
        if(terminado||gen!==busqueda)return;
        if(!lista.length){mensaje.textContent='No encontramos esa dirección. Pegá coordenadas o tocá el mapa para ubicarla.';return;}
        if(lista.length===1){colocar(lista[0].ubicacion.lat,lista[0].ubicacion.lon,true);}
        else{
          mensaje.textContent='Hay varias coincidencias. Elegí la dirección correcta.';
          lista.forEach(x=>{const b=document.createElement('button');b.type='button';b.textContent=x.nomenclatura;
            b.addEventListener('click',()=>{colocar(x.ubicacion.lat,x.ubicacion.lon,true);resultados.replaceChildren();});resultados.append(b);});
        }
      } catch(e){if(!terminado&&gen===busqueda)mensaje.textContent='La búsqueda no respondió. Podés reintentar o marcar el punto en el mapa.';}
      finally{clearTimeout(limite);if(!terminado&&ctrl===actual){form.querySelector('button').disabled=false;validarExtra()}}
    });
    try{
      await window.RepartoMapa.cargarLeaflet();if(terminado)return respuesta;
      mapa=L.map(d.querySelector('.uc-mapa'),{zoomControl:true}).setView([-31.64,-60.70],12);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> · Búsqueda: <a href="https://datosgobar.github.io/georef-ar-api/" target="_blank" rel="noopener">Georef Argentina</a>'}).addTo(mapa);
      mapa.on('click',e=>{busqueda++;ctrl?.abort();colocar(e.latlng.lat,e.latlng.lng);});
      if(punto)colocar(punto.latitud,punto.longitud,true);
      else if(opciones.enlace)usarEnlace(opciones.enlace);
      else if(!busqueda&&Number.isFinite(opciones.latitud)&&Number.isFinite(opciones.longitud))colocar(opciones.latitud,opciones.longitud,true);
      else mensaje.textContent='Escribí la dirección y la localidad para buscar.';
      requestAnimationFrame(()=>{if(!terminado)mapa.invalidateSize();});
    }catch(e){mensaje.textContent=extra?'Mapa no disponible. Podés agregar la parada sin pin.':'No se pudo abrir el mapa. Cerrá y volvé a intentar.';}
    return respuesta;
  }
  window.UbicacionCliente=Object.freeze({elegir});
})();
