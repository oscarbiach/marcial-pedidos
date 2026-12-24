// Aviso de FRENTE: persona con prenda de alta visibilidad.
// La detección y el envío viven en la PC de cámaras; sw.js recibe la notificación.
// Acá solo se muestra dentro de la app y se activa o desactiva en este dispositivo.
(() => {
  'use strict';
  // Claves del visor anterior: conservan la conexión ya guardada en cada equipo.
  const claveServidor = 'marcial.camara.entrada.visor';
  const claveConexion = 'marcial.camara.conexion';
  const esTablet = /iPad|iPhone|Android/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inicial = esTablet ? 'https://marcial-camaras.local:19427/' : 'http://127.0.0.1:19426/';
  const permite = clave => window.PuestosMarcial?.permite(clave) !== false;
  let dialogo, sesion = 0;

  function validar(valor) {
    let url;
    try { url = new URL(valor.trim()); }
    catch { throw Error('Ingresá una dirección válida.'); }
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname))) {
      throw Error('Usá HTTPS. En la PC de cámaras también podés usar http://127.0.0.1:19426/.');
    }
    if (url.username || url.password || url.search || url.hash) throw Error('La dirección debe ir sin usuario, clave ni parámetros.');
    return url.origin + '/';
  }
  function conexionGuardada() {
    let servidor = inicial, password = '';
    try { servidor = validar(localStorage.getItem(claveServidor) || inicial); } catch {}
    try {
      const c = JSON.parse(localStorage.getItem(claveConexion));
      if (c?.servidor === servidor && typeof c.password === 'string') password = c.password;
    } catch {}
    return {servidor, password};
  }
  function recordar(servidor, password) {
    try {
      localStorage.setItem(claveServidor, servidor);
      if (password && dialogo.querySelector('[name=recordar]').checked) localStorage.setItem(claveConexion, JSON.stringify({servidor, password}));
      else localStorage.removeItem(claveConexion);
    } catch {}
  }
  const estado = texto => { dialogo.querySelector('[role=status]').textContent = texto; };

  async function conectar() {
    const turno = ++sesion, boton = dialogo.querySelector('[data-push]'), detalle = dialogo.querySelector('details');
    const vigente = () => turno === sesion && dialogo.open;
    boton.hidden = true;
    if (!('Notification' in window) || !navigator.serviceWorker || !('PushManager' in window)) {
      estado('Este navegador no admite avisos. En iPhone abrí Marcial desde la pantalla de inicio con iOS 16.4 o superior. En PC usá Chrome o Edge.');
      return;
    }
    let servidor;
    const password = dialogo.querySelector('[name=clave]').value;
    try { servidor = validar(dialogo.querySelector('[name=servidor]').value); }
    catch (e) { estado(e.message); detalle.open = true; return; }
    const autorizacion = password ? 'Basic ' + btoa(Array.from(new TextEncoder().encode('marcial:' + password), b => String.fromCharCode(b)).join('')) : '';
    async function api(accion, sub, pin) {
      const r = await fetch(new URL('api/camaras/frente/avisos', servidor), {
        method: accion ? 'POST' : 'GET', body: accion ? JSON.stringify({accion, sub, pin}) : undefined,
        signal: AbortSignal.timeout(15000), mode:'cors', credentials:'omit', cache:'no-store', referrerPolicy:'no-referrer',
        headers: autorizacion ? {Authorization:autorizacion} : {}
      });
      if (r.status === 401) throw Error('Ingresá la clave de conexión.');
      if (r.status === 403 && accion) throw Error('Código de vinculación incorrecto.');
      if (!r.ok) throw Error('La PC de cámaras no respondió bien. Volvé a intentar.');
      return r.json();
    }
    estado('Conectando…');
    try {
      const {clave} = await api();
      const key = Uint8Array.from(atob(clave.replace(/-/g,'+').replace(/_/g,'/')), c => c.charCodeAt(0));
      const reg = await Promise.race([navigator.serviceWorker.ready,
        new Promise((_, reject) => setTimeout(() => reject(Error('Actualizá la app y volvé a intentar.')), 12000))]);
      const pm = reg.pushManager;
      let sub = await pm.getSubscription();
      let activo = !!(sub && (await api('estado', sub)).activo);
      if (!vigente()) return;
      recordar(servidor, password);
      detalle.open = false;
      const mostrar = () => {
        estado(activo ? 'Avisos activos en este dispositivo.' : 'Avisos desactivados en este dispositivo.');
        boton.textContent = activo ? 'Desactivar avisos' : 'Activar avisos';
        boton.disabled = false;
        boton.hidden = false;
      };
      mostrar();
      boton.onclick = async () => {
        let falla = '';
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
            falla = 'Permití las notificaciones de Marcial en los ajustes de este dispositivo.';
            return;
          }
          sub = await pm.getSubscription() || await pm.subscribe({userVisibleOnly:true, applicationServerKey:key});
          const pin = prompt('Ingresá el código de 12 dígitos de vincular.txt de la PC de cámaras.');
          if (!pin) return;
          activo = !!(await api('alta', sub, pin.trim())).ok;
          if (!activo) falla = 'No se pudo confirmar el envío de prueba. Volvé a intentar.';
        } catch (e) { falla = 'No se pudo cambiar el aviso. ' + e.message; }
        finally { if (vigente()) { mostrar(); if (falla) estado(falla); } }
      };
    } catch (e) {
      if (!vigente()) return;
      estado(['TypeError','AbortError','TimeoutError'].includes(e.name)
        ? 'Sin conexión con la PC de cámaras. Para cambiar los avisos conectate al Wi-Fi del depósito. Si ya estaban activos, siguen activos.' : e.message);
      detalle.open = true;
    }
  }
  function abrir() {
    if (!permite('menu.camara')) return;
    if (!dialogo) {
      dialogo = document.createElement('dialog');
      dialogo.id = 'avisos-frente';
      dialogo.setAttribute('aria-labelledby', 'avisos-frente-titulo');
      dialogo.innerHTML = `<header><h2 id="avisos-frente-titulo">Avisos de FRENTE</h2><button type="button" data-cerrar aria-label="Cerrar avisos de FRENTE">×</button></header>
        <p>Te avisa cuando aparece una persona con prenda de alta visibilidad.</p>
        <p role="status"></p>
        <button type="button" class="af-principal" data-push hidden></button>
        <details><summary>Conexión con la PC de cámaras</summary><form>
          <label>Dirección<input name="servidor" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" required></label>
          <label>Clave de conexión<input name="clave" type="password" autocomplete="off"></label>
          <label class="af-recordar"><input name="recordar" type="checkbox" checked> Recordar en este dispositivo</label>
          <button type="submit">Conectar</button>
        </form></details>`;
      document.body.append(dialogo);
      dialogo.querySelector('[data-cerrar]').onclick = () => dialogo.close();
      dialogo.addEventListener('close', () => { sesion++; });
      const servidor = dialogo.querySelector('[name=servidor]');
      // La clave de un servidor nunca se envía a otro.
      servidor.oninput = () => {
        sesion++;
        dialogo.querySelector('[name=clave]').value = '';
        dialogo.querySelector('[data-push]').hidden = true;
        estado('Ingresá la clave de esta conexión y tocá Conectar.');
      };
      dialogo.querySelector('form').onsubmit = e => { e.preventDefault(); if (permite('camara.configurar')) conectar(); };
    }
    const c = conexionGuardada();
    dialogo.querySelector('[name=servidor]').value = c.servidor;
    dialogo.querySelector('[name=clave]').value = c.password;
    dialogo.querySelector('details').hidden = !permite('camara.configurar');
    dialogo.showModal();
    conectar();
  }
  window.AvisosFrente = {abrir, permitido: () => permite('menu.camara')};

  window.addEventListener('marcial-permisos', () => {
    if (permite('menu.camara')) return;
    document.getElementById('aviso-frente')?.remove();
    if (dialogo?.open) dialogo.close();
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
