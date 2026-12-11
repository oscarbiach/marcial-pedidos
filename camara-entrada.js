(() => {
  'use strict';
  const clave = 'marcial.camara.entrada.visor';
  const seleccion = 'marcial.camara.seleccionada';
  const local = 'http://127.0.0.1:19426/';
  const puestos = [...document.querySelectorAll('[data-camara-entrada]')];
  let dialogo, origen, timer, peticion, imagenURL, sesion = 0, servidor = '', autorizacion = '';

  function validar(valor) {
    let url;
    try { url = new URL(valor.trim()); }
    catch { throw Error('Ingresá una dirección válida.'); }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
      throw Error('Usá HTTPS. En esta PC también podés usar http://127.0.0.1:19426/.');
    }
    if (url.username || url.password || url.search || url.hash) throw Error('La dirección debe ir sin usuario, clave ni parámetros.');
    return url.origin + '/';
  }
  function direccion() {
    try { return validar(localStorage.getItem(clave) || local); } catch { return local; }
  }
  function limpiarImagen() {
    const img = dialogo.querySelector('img');
    img.hidden = true;
    img.removeAttribute('src');
    if (imagenURL) URL.revokeObjectURL(imagenURL);
    imagenURL = null;
  }
  function detener() {
    sesion++;
    clearTimeout(timer);
    peticion?.abort();
    limpiarImagen();
  }
  function estado(texto, vivo = false) {
    const e = dialogo.querySelector('[data-camara-estado]');
    e.textContent = texto;
    e.classList.toggle('en-vivo', vivo);
    dialogo.querySelector('[data-camara-vacio]').hidden = vivo;
  }
  async function consultar(ruta, signal) {
    const r = await fetch(new URL(ruta, servidor), {
      signal, mode:'cors', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
      headers: autorizacion ? {Authorization:autorizacion} : {}
    });
    if (r.status === 401) throw Error('Ingresá la clave de conexión en Configurar.');
    if (!r.ok) throw Error('Cámara sin señal. Reintentando…');
    return r;
  }
  async function fotograma(id, version) {
    if (version !== sesion || !dialogo.open || document.hidden) return;
    peticion = new AbortController();
    let demora = 250;
    const limite = setTimeout(() => { if (version === sesion) { peticion.abort(); limpiarImagen(); estado('Cámara sin señal. Reintentando…'); } }, 4000);
    try {
      const info = await (await consultar('api/camaras/' + encodeURIComponent(id) + '/estado', peticion.signal)).json();
      if (info.modo !== 'rtsp') throw Error('Cámara sin conectar: el servicio está en modo de prueba.');
      if (info.estado !== 'en_vivo') throw Error('Cámara sin señal. Reintentando…');
      const r = await consultar('api/camaras/' + encodeURIComponent(id) + '/foto.jpg', peticion.signal);
      const blob = await r.blob();
      if (blob.type !== 'image/jpeg') throw Error('La cámara no entregó una imagen válida.');
      if (version !== sesion || document.hidden || !dialogo.open) return;
      const nueva = URL.createObjectURL(blob);
      const img = dialogo.querySelector('img'), anterior = imagenURL;
      imagenURL = nueva;
      img.src = nueva;
      try { await img.decode(); } catch { throw Error('No se pudo mostrar la imagen. Reintentando…'); }
      finally { if (anterior) URL.revokeObjectURL(anterior); }
      if (version !== sesion) return;
      img.hidden = false;
      estado('En vivo', true);
    } catch (e) {
      if (version !== sesion) return;
      demora = 1500;
      limpiarImagen();
      estado(e.name === 'TypeError' ? 'Sin conexión con la PC de cámaras. Revisá la red y el permiso de acceso a la red local.' : e.name === 'AbortError' ? 'Cámara sin señal. Reintentando…' : e.message);
    } finally {
      clearTimeout(limite);
      if (version === sesion && dialogo.open && !document.hidden) timer = setTimeout(() => fotograma(id, version), demora);
    }
  }
  function elegir() {
    detener();
    const id = dialogo.querySelector('select').value;
    if (!id) return;
    try { localStorage.setItem(seleccion,id); } catch {}
    estado('Conectando…');
    fotograma(id, sesion);
  }
  async function conectar() {
    detener();
    const version = sesion;
    dialogo.querySelector('select').hidden = true;
    const campo = dialogo.querySelector('[name=servidor]');
    try { servidor = validar(campo.value); }
    catch(e) { estado(e.message); return; }
    const password = dialogo.querySelector('[name=clave]').value;
    autorizacion = password ? 'Basic ' + btoa(Array.from(new TextEncoder().encode('marcial:' + password), b => String.fromCharCode(b)).join('')) : '';
    estado('Conectando…');
    peticion = new AbortController();
    const limite = setTimeout(() => peticion.abort(), 4000);
    try {
      const datos = await (await consultar('api/camaras',peticion.signal)).json();
      if (version !== sesion) return;
      if (!Array.isArray(datos.camaras) || !datos.camaras.length) throw Error('Cámara sin conectar.');
      const select = dialogo.querySelector('select');
      select.replaceChildren(...datos.camaras.filter(c => /^[a-z0-9_-]+$/.test(c.id)).map(c => new Option(c.nombre,c.id)));
      if (!select.options.length) throw Error('No hay cámaras configuradas.');
      let anterior;try { anterior = localStorage.getItem(seleccion); } catch {}
      if ([...select.options].some(o => o.value === anterior)) select.value = anterior;
      select.hidden = false;
      try { localStorage.setItem(clave,servidor); } catch {}
      dialogo.querySelector('details').open = false;
      elegir();
    } catch(e) {
      if (version !== sesion) return;
      estado(e.name === 'TypeError' || e.name === 'AbortError' ? 'Cámara sin conectar. Revisá que la PC de cámaras esté encendida y permití el acceso a la red local.' : e.message);
      dialogo.querySelector('details').open = true;
    } finally { clearTimeout(limite); }
  }
  function abrir(boton) {
    origen = boton;
    if (!dialogo) {
      dialogo = document.createElement('dialog');
      dialogo.id = 'camara-configuracion';
      dialogo.setAttribute('aria-labelledby','camara-titulo');
      dialogo.innerHTML = `<div class="camara-cab"><h2 id="camara-titulo">Cámaras</h2><button type="button" data-camara-cerrar aria-label="Cerrar cámaras">×</button></div>
        <div class="camara-barra"><select aria-label="Elegir cámara" hidden></select><span data-camara-estado role="status">Cámara sin conectar</span></div>
        <div class="camara-video"><img alt="Imagen en vivo de la cámara seleccionada" hidden><div data-camara-vacio>La imagen aparecerá acá cuando haya señal.</div></div>
        <details><summary>Configurar conexión</summary><form>
          <label for="camara-url">Dirección de la PC de cámaras</label>
          <input id="camara-url" name="servidor" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" required>
          <p>En esta PC: http://127.0.0.1:19426/. Desde el iPad se necesita la dirección HTTPS de esta PC en la red.</p>
          <label for="camara-clave">Clave de conexión</label>
          <input id="camara-clave" name="clave" type="password" autocomplete="off" placeholder="Solo si el servicio pide una clave">
          <p>La clave se usa mientras esta ventana está abierta; no se guarda.</p>
          <div class="camara-acciones"><button type="submit" class="camara-guardar">Conectar</button></div>
        </form></details>`;
      document.body.append(dialogo);
      dialogo.querySelector('[data-camara-cerrar]').onclick = () => dialogo.close();
      dialogo.querySelector('select').onchange = elegir;
      dialogo.querySelector('form').onsubmit = e => { e.preventDefault(); conectar(); };
      dialogo.addEventListener('close', () => {
        detener(); autorizacion = ''; dialogo.querySelector('[name=clave]').value = ''; origen?.focus();
      });
      document.addEventListener('visibilitychange', () => {
        if (!dialogo.open) return;
        if (document.hidden) { detener(); estado('Video en pausa'); }
        else conectar();
      });
    }
    dialogo.querySelector('[name=servidor]').value = direccion();
    dialogo.showModal();
    dialogo.querySelector('[data-camara-cerrar]').focus();
    conectar();
  }
  const icono = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>';
  for (const puesto of puestos) {
    puesto.classList.add('camara-acceso');
    puesto.innerHTML = '<button type="button" data-camara-abrir aria-label="Ver cámaras" title="Ver cámaras" aria-haspopup="dialog">' + icono + (puesto.hasAttribute('data-camara-compacta') ? '' : '<span>Ver cámaras</span>') + '</button>';
    puesto.querySelector('button').onclick = e => abrir(e.currentTarget);
  }
})();
