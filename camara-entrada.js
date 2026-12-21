(() => {
  'use strict';
  const clave = 'marcial.camara.entrada.visor';
  const seleccion = 'marcial.camara.seleccionada';
  const conexionGuardada = 'marcial.camara.conexion';
  const local = 'http://127.0.0.1:19426/';
  const red = 'https://marcial-camaras.local:19427/';
  const esTablet = /iPad|iPhone|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const puestos = [...document.querySelectorAll('[data-camara-entrada]')];
  let dialogo, origen, timer, peticion, imagenURL, sesion = 0, servidor = '', autorizacion = '';
  let control, moviendo = false;
  let repetir, reloj, gesto, ultimoPaso = -500;
  const rutaPosicion = 'api/camaras/frente/posicion';
  // El visor del kiosco tiene sesión propia, sin el panel de puestos.
  const permite = clave => window.PuestosMarcial?.permite(clave) !== false;
  const puedeMover = () => permite('menu.camara') && permite('camara.mover');
  function soltar() {
    clearInterval(repetir);
    gesto = null;
    dialogo?.querySelector('.camara-video')?.classList.remove('arrastrando');
  }
  async function posicion(accion = '') {
    if (!puedeMover()) return;
    const version = sesion;
    const panel = dialogo.querySelector('.camara-posicion');
    const texto = panel.querySelector('output');
    if (!dialogo.open || panel.hidden || dialogo.querySelector('select').value !== 'frente' || panel.dataset.ocupado) return;
    let ruta = rutaPosicion;
    if (accion === 'temporal') {
      const [h,m] = panel.querySelectorAll('input');
      if (!h.reportValidity() || !m.reportValidity()) return;
      const minutos = Number(h.value)*60 + Number(m.value);
      if (minutos < 1) { texto.textContent = 'Elegí al menos un minuto.'; return; }
      ruta += '/temporal?minutos=' + minutos;
    } else if (accion) ruta += '/' + accion;
    if (accion === 'habitual' && !confirm('¿Reemplazar la vista habitual de Frente por la imagen actual?')) return;
    const ocupado = !!accion;
    if (ocupado) {
      panel.dataset.ocupado = '1';
      texto.textContent = 'Aplicando…';
    }
    const abortar = new AbortController();
    const limite = setTimeout(() => abortar.abort(), ocupado ? 35000 : 5000);
    try {
      const r = await consultar(ruta, abortar.signal, ocupado ? 'POST' : 'GET');
      const datos = await r.json();
      if (version !== sesion || (!ocupado && panel.dataset.ocupado)) return;
      if (datos.error) { texto.textContent = datos.error; return; }
      const fin = datos.hasta ? new Date(datos.hasta*1000).toLocaleString('es-AR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}) : '';
      panel.querySelector('[data-accion="terminar"]').hidden = !fin;
      panel.querySelector('[data-accion="habitual"]').hidden = !!fin;
      panel.querySelector('[data-vista]').textContent = fin ? 'Temporal hasta el ' + fin : 'Vista habitual';
      panel.querySelector('[data-retorno]').textContent = datos.estado;
      if (ocupado) texto.textContent = accion === 'temporal' ? 'Plazo iniciado. Podés cerrar el visor.' :
        accion === 'habitual' ? 'Vista habitual guardada.' : 'Regreso solicitado. El seguimiento sigue activo.';
    } catch {
      if (version === sesion) texto.textContent = 'No se pudo confirmar la posición. Revisá la conexión con la PC.';
    } finally {
      clearTimeout(limite);
      if (ocupado) delete panel.dataset.ocupado;
    }
  }

  function habilitarMovimiento() {
    const video = dialogo.querySelector('.camara-video');
    const grupo = dialogo.querySelector('[data-camara-controles]');
    const panel = dialogo.querySelector('.camara-posicion');
    const acceso = grupo.querySelector('[data-posicion]');
    const permitido = () => puedeMover() && dialogo.open && !document.hidden && grupo.getClientRects().length && !panel.dataset.ocupado;
    acceso.onclick = () => {
      panel.hidden = !panel.hidden;
      acceso.setAttribute('aria-expanded',String(!panel.hidden));
      clearInterval(reloj);
      if (!panel.hidden) {
        panel.querySelector('output').textContent = '';
        posicion();
        reloj = setInterval(() => posicion(), 4000);
      }
    };
    for (const boton of panel.querySelectorAll('[data-accion]')) boton.onclick = () => posicion(boton.dataset.accion);
    const sostener = direccion => {
      clearInterval(repetir);
      mover(direccion);
      repetir = setInterval(() => permitido() ? mover(direccion) : soltar(), 510);
    };
    for (const [i,nombre] of ['arriba','izquierda','abajo','derecha'].entries()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.setAttribute('aria-label','Mover hacia ' + nombre);
      b.title = 'Mantener para mover hacia ' + nombre;
      b.innerHTML = '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" style="transform:rotate(' + [0,-90,180,90][i] + 'deg)"><path d="M5 15l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      b.onpointerdown = e => {
        if (!permitido() || !e.isPrimary || e.button !== 0) return;
        e.preventDefault(); b.setPointerCapture(e.pointerId); sostener(nombre);
      };
      b.onclick = e => { if (!e.detail && permitido()) mover(nombre); };
      b.onlostpointercapture = soltar;
      grupo.querySelector('.camara-pad').append(b);
    }
    video.onpointerdown = e => {
      if (!permitido() || !e.isPrimary || e.button !== 0 || !imagenURL) return;
      e.preventDefault(); video.setPointerCapture(e.pointerId);
      gesto = {id:e.pointerId,x:e.clientX,y:e.clientY};
      video.classList.add('arrastrando');
    };
    video.onpointermove = e => {
      if (gesto?.id !== e.pointerId) return;
      const x=e.clientX-gesto.x, y=e.clientY-gesto.y;
      if (Math.max(Math.abs(x),Math.abs(y)) < 24) { clearInterval(repetir); gesto.dir=''; return; }
      // El dedo desplaza la imagen. El motor gira en el sentido opuesto.
      const dir = Math.abs(x)>Math.abs(y) ? (x>0?'izquierda':'derecha') : (y>0?'arriba':'abajo');
      if (gesto.dir !== dir) { gesto.dir=dir; sostener(dir); }
    };
    video.onlostpointercapture = soltar;
    for (const evento of ['pointerup','pointercancel','blur']) window.addEventListener(evento, soltar);
    dialogo.addEventListener('keydown',e => {
      const dir = {ArrowUp:'arriba',ArrowDown:'abajo',ArrowLeft:'izquierda',ArrowRight:'derecha'}[e.key];
      if (!dir || e.target.closest('select,input,textarea') || !permitido()) return;
      e.preventDefault();
      if (!e.repeat) sostener(dir);
    });
    window.addEventListener('keyup',e => { if (e.key.startsWith('Arrow')) soltar(); });
  }
  const imagenes = new Set();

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
    try { return validar(localStorage.getItem(clave) || (esTablet ? red : local)); } catch { return esTablet ? red : local; }
  }
  function recordarConexion(password) {
    try {
      if (password && dialogo.querySelector('[name=recordar]').checked) {
        localStorage.setItem(conexionGuardada, JSON.stringify({servidor, password}));
      } else localStorage.removeItem(conexionGuardada);
    } catch {
      dialogo.querySelector('[data-camara-aviso]').textContent = 'La conexión funciona, pero este navegador no permitió recordarla.';
    }
  }
  function cargarConexion() {
    try {
      const recordar = localStorage.getItem(conexionGuardada + '.recordar') !== '0';
      dialogo.querySelector('[name=recordar]').checked = recordar;
      const guardada = JSON.parse(localStorage.getItem(conexionGuardada));
      if (recordar && guardada?.servidor === direccion() && typeof guardada.password === 'string') {
        dialogo.querySelector('[name=clave]').value = guardada.password;
      }
    } catch {}
  }
  function limpiarImagen() {
    const img = dialogo.querySelector('img');
    img.hidden = true;
    img.removeAttribute('src');
    for (const url of imagenes) URL.revokeObjectURL(url);
    imagenes.clear();
    imagenURL = null;
  }
  function detener() {
    soltar();
    clearInterval(reloj);
    dialogo.querySelector('.camara-posicion').hidden = true;
    dialogo.querySelector('[data-posicion]').setAttribute('aria-expanded','false');
    dialogo.querySelector('.camara-video').classList.remove('movible');
    sesion++;
    clearTimeout(timer);
    peticion?.abort();
    control?.abort();
    moviendo = false;
    limpiarImagen();
  }
  function estado(texto, vivo = false) {
    const e = dialogo.querySelector('[data-camara-estado]');
    e.textContent = texto;
    e.classList.toggle('en-vivo', vivo);
    dialogo.querySelector('[data-camara-vacio]').hidden = vivo;
  }
  async function consultar(ruta, signal, method = 'GET', body) {
    const r = await fetch(new URL(ruta, servidor), {
      signal, method, body, mode:'cors', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
      headers: autorizacion ? {Authorization:autorizacion} : {}
    });
    if (r.status === 401) { const e = Error('Ingresá la clave de conexión en Configurar.'); e.auth = true; throw e; }
    if (r.status === 403 && body) throw Error('Código de vinculación incorrecto.');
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
      imagenes.add(nueva);
      const img = new Image(), anterior = imagenURL;
      img.alt = 'Imagen en vivo de la cámara seleccionada';
      img.src = nueva;
      try { await img.decode(); } catch { throw Error('No se pudo mostrar la imagen. Reintentando…'); }
      if (version !== sesion || peticion.signal.aborted || document.hidden || !dialogo.open) return;
      // La imagen visible no cambia hasta que la siguiente está decodificada.
      // Evita el destello negro de Safari al cambiar src en el mismo elemento.
      img.hidden = false;
      dialogo.querySelector('.camara-video img').replaceWith(img);
      imagenURL = nueva;
      if (anterior) requestAnimationFrame(() => { URL.revokeObjectURL(anterior); imagenes.delete(anterior); });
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
  async function prepararAvisos(id) {
    const boton = dialogo.querySelector('[data-push]');
    boton.hidden = id !== 'frente';
    if (boton.hidden) return;
    const destino = servidor;
    const ruta = 'api/camaras/frente/avisos';
    async function api(accion, sub, pin) {
      if (servidor !== destino) throw Error('Volvé a conectar la cámara.');
      return (await consultar(ruta, AbortSignal.timeout(15000), accion ? 'POST' : 'GET',
        accion ? JSON.stringify({accion, sub, pin}) : undefined)).json();
    }
    boton.textContent = 'Activar avisos';
    boton.disabled = false;
    boton.onclick = () => alert('En iPhone abrí Marcial desde la pantalla de inicio con iOS 16.4 o superior. En PC usá Chrome o Edge.');
    if (!('Notification' in window) || !navigator.serviceWorker || !('PushManager' in window)) return;
    boton.disabled = true;
    try {
      const {clave} = await api();
      const key = Uint8Array.from(atob(clave.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
      const reg = await Promise.race([navigator.serviceWorker.ready,
        new Promise((_,reject) => setTimeout(() => reject(Error('Actualizá la app.')), 12000))]);
      const pm = reg.pushManager;
      let sub = await pm.getSubscription();
      let activo = sub && (await api('estado', sub)).activo;
      function mostrar() {
        boton.textContent = activo ? 'Avisos activos ✓' : 'Activar avisos';
        boton.disabled = false;
      }
      mostrar();
      boton.onclick = async () => {
        boton.disabled = true;
        try {
          if (activo) {
            if (!confirm('¿Desactivar avisos de FRENTE en este dispositivo?')) return;
            await api('baja', sub);
            activo = false;
            await sub.unsubscribe();
            sub = null;
            return;
          }
          if (await Notification.requestPermission() !== 'granted') {
            alert('Permití las notificaciones de Marcial en los ajustes de este dispositivo.');
            return;
          }
          sub = await pm.getSubscription() || await pm.subscribe({userVisibleOnly:true, applicationServerKey:key});
          const pin = prompt('Ingresá el código de 12 dígitos de vincular.txt de la PC de cámaras.');
          if (!pin) return;
          const resultado = await api('alta', sub, pin.trim());
          activo = resultado.ok;
          if (!activo) alert('No se pudo confirmar el envío de prueba. Volvé a intentar.');
        } catch (e) { alert('No se pudo cambiar el aviso. ' + e.message); }
        finally { mostrar(); }
      };
    } catch (e) {
      boton.disabled = false;
      boton.textContent = 'Reintentar avisos';
      boton.onclick = () => prepararAvisos(id);
    }
  }
  async function elegir(mover = false) {
    detener();
    const id = dialogo.querySelector('select').value;
    if (!id) return;
    dialogo.querySelector('[data-camara-controles]').hidden = dialogo.querySelector('select').selectedOptions[0]?.dataset.movimiento !== 'true';
    dialogo.querySelector('[data-posicion]').hidden = id !== 'frente';
    prepararAvisos(id);
    dialogo.querySelector('.camara-video').classList.toggle('movible', !dialogo.querySelector('[data-camara-controles]').hidden);
    try { localStorage.setItem(seleccion,id); } catch {}
    estado('Conectando…');
    const version = sesion;
    if (mover && puedeMover()) {
      peticion = new AbortController();
      const limite = setTimeout(() => peticion.abort(), 8000);
      try { await consultar('api/camaras/' + encodeURIComponent(id) + '/abrir', peticion.signal, 'POST'); }
      catch { if(version === sesion) dialogo.querySelector('[data-camara-aviso]').textContent = 'No se pudo recuperar la posición guardada. Podés seguir viendo la cámara.'; }
      finally { clearTimeout(limite); }
      if (version !== sesion) return;
    }
    fotograma(id, sesion);
  }
  async function conectar(mover = false) {
    detener();
    const version = sesion;
    dialogo.querySelector('select').hidden = true;
    dialogo.querySelector('[data-camara-controles]').hidden = true;
    const campo = dialogo.querySelector('[name=servidor]');
    try { servidor = validar(campo.value); }
    catch(e) { estado(e.message); return; }
    const password = dialogo.querySelector('[name=clave]').value;
    autorizacion = password ? 'Basic ' + btoa(Array.from(new TextEncoder().encode('marcial:' + password), b => String.fromCharCode(b)).join('')) : '';
    estado('Conectando…');
    peticion = new AbortController();
    const controller = peticion;
    const limite = setTimeout(() => controller.abort(), 15000);
    try {
      const datos = await (await consultar('api/camaras',peticion.signal)).json();
      if (version !== sesion) return;
      if (!Array.isArray(datos.camaras) || !datos.camaras.length) throw Error('Cámara sin conectar.');
      const select = dialogo.querySelector('select');
      select.replaceChildren(...datos.camaras.filter(c => /^[a-z0-9_-]+$/.test(c.id)).map(c => {
        const option = new Option(c.nombre,c.id); option.dataset.movimiento = String(c.movimiento === true); return option;
      }));
      if (!select.options.length) throw Error('No hay cámaras configuradas.');
      let anterior;try { anterior = localStorage.getItem(seleccion); } catch {}
      if ([...select.options].some(o => o.value === anterior)) select.value = anterior;
      select.hidden = false;
      try { localStorage.setItem(clave,servidor); } catch {}
      recordarConexion(password);
      dialogo.querySelector('details').open = false;
      elegir(mover);
    } catch(e) {
      if (version !== sesion) return;
      estado(e.name === 'TypeError' || e.name === 'AbortError' ? 'Cámara sin conectar. Revisá que la PC de cámaras esté encendida y permití el acceso a la red local.' : e.message);
      dialogo.querySelector('details').open = true;
      if (!e.auth && dialogo.open && !document.hidden) timer = setTimeout(() => conectar(false), 5000);
    } finally { clearTimeout(limite); }
  }
  async function mover(direccion) {
    if (!puedeMover()) return;
    if (performance.now()-ultimoPaso < 285 || dialogo.querySelector('.camara-posicion').dataset.ocupado) return;
    if (!dialogo.open || moviendo || document.hidden || dialogo.querySelector('[data-camara-controles]').hidden) return;
    const id = dialogo.querySelector('select').value, version = sesion;
    if (!id) return;
    moviendo = true;
    ultimoPaso = performance.now();
    const controller = control = new AbortController();
    const limite = setTimeout(() => controller.abort(), 5000);
    try {
      await consultar('api/camaras/' + encodeURIComponent(id) + '/mover/' + direccion, controller.signal, 'POST');
      if (version === sesion) dialogo.querySelector('[data-camara-aviso]').textContent = '';
    } catch {
      if (version === sesion) dialogo.querySelector('[data-camara-aviso]').textContent = 'No se pudo mover la cámara. Volvé a intentar.';
    } finally { clearTimeout(limite); if (version === sesion) moviendo = false; }
  }
  function abrir(boton) {
    if (!permite('menu.camara')) return;
    origen = boton;
    if (!dialogo) {
      dialogo = document.createElement('dialog');
      dialogo.id = 'camara-configuracion';
      dialogo.setAttribute('aria-labelledby','camara-titulo');
      dialogo.innerHTML = `<div class="camara-cab"><h2 id="camara-titulo">Cámaras</h2><button type="button" data-camara-cerrar aria-label="Cerrar cámaras">×</button></div>
        <div class="camara-barra"><select aria-label="Elegir cámara" hidden></select>
          <button type="button" data-push hidden>Activar avisos</button>
          <div class="camara-controles" data-camara-controles role="group" aria-label="Mover cámara" hidden>
            <button type="button" data-posicion aria-expanded="false" hidden>Posición y plazo</button>
            <span>Arrastrá la imagen o mantené pulsado</span><div class="camara-pad"></div>
          </div><span data-camara-estado role="status">Cámara sin conectar</span></div>
        <section class="camara-posicion" hidden>
          <div><strong data-vista>Posición de Frente</strong> <span data-retorno></span></div>
          <div><label><input type="number" min="0" max="999" value="8" required> h</label>
          <label><input type="number" min="0" max="59" value="0" required> min</label>
          <button type="button" class="camara-guardar" data-accion="temporal">Usar esta vista por plazo</button>
          <button type="button" data-accion="centrar">Centrar</button>
          <button type="button" data-accion="habitual" hidden>Guardar como habitual</button>
          <button type="button" data-accion="terminar" hidden>Terminar ahora</button></div>
          <output aria-live="polite"></output>
        </section>
        <div class="camara-video"><img alt="Imagen en vivo de la cámara seleccionada" hidden><div data-camara-vacio>La imagen aparecerá acá cuando haya señal.</div></div>
        <p data-camara-aviso aria-live="polite"></p>
        <details><summary>Configurar conexión</summary><form>
          <label for="camara-url">Dirección de la PC de cámaras</label>
          <input id="camara-url" name="servidor" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" required>
          <p>En esta PC: http://127.0.0.1:19426/. En el iPad: https://marcial-camaras.local:19427/, conectado al Wi-Fi del depósito y con el certificado instalado.</p>
          <label for="camara-clave">Clave de conexión</label>
          <input id="camara-clave" name="clave" type="password" autocomplete="off" placeholder="Solo si el servicio pide una clave">
          <label class="camara-recordar"><input name="recordar" type="checkbox" checked> Recordar en este dispositivo</label>
          <p>Marcial se conectará automáticamente la próxima vez. Desmarcá esta opción para borrar la conexión guardada.</p>
          <div class="camara-acciones"><button type="submit" class="camara-guardar">Conectar</button></div>
        </form></details>`;
      document.body.append(dialogo);
      dialogo.querySelector('[name=recordar]').onchange = e => {
        try {
          localStorage.setItem(conexionGuardada + '.recordar', e.target.checked ? '1' : '0');
          if (!e.target.checked) localStorage.removeItem(conexionGuardada);
        } catch {}
      };
      dialogo.querySelector('[name=servidor]').oninput = e => {
        let nueva;
        try { nueva = validar(e.target.value); } catch {}
        if (nueva !== servidor) {
          dialogo.querySelector('[name=clave]').value = '';
          autorizacion = '';
          detener();
          dialogo.querySelector('[data-camara-controles]').hidden = true;
          estado('Ingresá la clave de esta conexión y tocá Conectar.');
        }
      };
      dialogo.querySelector('[data-camara-cerrar]').onclick = () => dialogo.close();
      dialogo.querySelector('select').onchange = () => {
        if (!permite('camara.elegir')) return;
        dialogo.querySelector('[data-camara-aviso]').textContent = '';
        elegir(true);
      };
      habilitarMovimiento();
      dialogo.querySelector('form').onsubmit = e => {
        e.preventDefault();
        if (permite('camara.configurar')) conectar(true);
      };
      dialogo.addEventListener('close', () => {
        detener(); origen?.focus();
      });
      document.addEventListener('visibilitychange', () => {
        if (!dialogo.open) return;
        if (document.hidden) { detener(); estado('Video en pausa'); }
        else conectar();
      });
    }
    const campo = dialogo.querySelector('[name=servidor]'), destino = direccion();
    if (campo.value !== destino) dialogo.querySelector('[name=clave]').value = '';
    campo.value = destino;
    cargarConexion();
    dialogo.showModal();
    dialogo.querySelector('[data-camara-cerrar]').focus();
    dialogo.querySelector('[data-camara-aviso]').textContent = '';
    conectar(true);
  }
  const icono = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg>';
  for (const puesto of puestos) {
    puesto.classList.add('camara-acceso');
    puesto.innerHTML = '<button type="button" data-camara-abrir aria-label="Ver cámaras" title="Ver cámaras" aria-haspopup="dialog">' + icono + (puesto.hasAttribute('data-camara-compacta') ? '' : '<span>Ver cámaras</span>') + '</button>';
    puesto.querySelector('button').onclick = e => abrir(e.currentTarget);
  }
  const permisosVisor = ['menu.camara','camara.mover','camara.configurar','camara.elegir'];
  let anteriores = permisosVisor.map(permite);
  window.addEventListener('marcial-permisos', () => {
    const actuales = permisosVisor.map(permite);
    const revocado = anteriores.some((valor,i) => valor && !actuales[i]);
    anteriores = actuales;
    if (!permite('menu.camara')) document.getElementById('aviso-frente')?.remove();
    if (dialogo?.open && revocado) {
      soltar();
      detener();
      dialogo.close();
    }
  });
  navigator.serviceWorker?.addEventListener('message', e => {
    if (e.data?.tipo !== 'aviso-frente' || document.hidden || !permite('menu.camara')) return;
    document.getElementById('aviso-frente')?.remove();
    const aviso = document.createElement('button');
    aviso.id = 'aviso-frente';
    aviso.type = 'button';
    aviso.setAttribute('role','status');
    aviso.style.cssText = 'position:fixed;z-index:2147483647;top:calc(14px + env(safe-area-inset-top));left:50%;transform:translateX(-50%);width:max-content;max-width:92vw;background:#102842;color:white;border:1px solid #96dc78;border-radius:14px;padding:14px 18px;font:600 15px system-ui;box-shadow:0 4px 20px #0003;cursor:pointer';
    aviso.textContent = 'FRENTE · ' + e.data.texto + '   ×';
    aviso.onclick = () => aviso.remove();
    (document.querySelector('dialog[open]') || document.body).append(aviso);
    setTimeout(() => aviso.remove(), 12000);
  });
})();
