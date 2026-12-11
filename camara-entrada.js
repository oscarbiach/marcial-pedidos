(() => {
  'use strict';
  const clave = 'marcial.camara.entrada.visor';
  const puestos = [...document.querySelectorAll('[data-camara-entrada]')];
  let dialogo;
  let origen;

  function validar(valor) {
    let url;
    try { url = new URL(valor.trim()); }
    catch { throw Error('Ingresá una dirección válida del visor.'); }
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) {
      throw Error('Usá la dirección HTTPS del visor. La demo en esta PC permite http://127.0.0.1:19426/.');
    }
    if (url.username || url.password || url.search || url.hash) {
      throw Error('Ingresá la dirección del visor sin usuario, contraseña ni parámetros. El visor pedirá su clave al abrirse.');
    }
    return url.href;
  }

  function direccion() {
    try { return validar(localStorage.getItem(clave) || ''); }
    catch { return ''; }
  }

  function actualizar() {
    const url = direccion();
    for (const puesto of puestos) {
      const enlace = puesto.querySelector('[data-camara-abrir]');
      enlace.href = url || '#';
      enlace.title = url ? 'Abrir el visor de la entrada en otra pestaña' : 'Configurar la cámara de entrada';
      puesto.querySelector('[data-camara-configurar]').hidden = !url;
    }
  }

  function configurar(boton) {
    origen = boton;
    if (!dialogo) {
      dialogo = document.createElement('dialog');
      dialogo.id = 'camara-configuracion';
      dialogo.setAttribute('aria-labelledby', 'camara-titulo');
      dialogo.innerHTML = `<form>
        <div class="camara-cab"><h2 id="camara-titulo">Cámara de entrada</h2><button type="button" data-camara-cerrar aria-label="Cerrar cámara">×</button></div>
        <p>Guardá la dirección del visor que abre desde este dispositivo. El video se abrirá en otra pestaña.</p>
        <label for="camara-url">Dirección del visor</label>
        <input id="camara-url" name="visor" type="url" inputmode="url" autocomplete="off" autocapitalize="none" spellcheck="false" placeholder="https://camara.marcial.local:19426/" required aria-describedby="camara-ayuda">
        <p id="camara-ayuda">En el iPad, usá la dirección HTTPS de la PC de oficina. La clave se ingresa al abrir el visor.</p>
        <p class="camara-error" role="alert"></p>
        <div class="camara-acciones"><button type="button" data-camara-quitar>Quitar dirección</button><button type="submit" class="camara-guardar">Guardar dirección</button></div>
        <details><summary>Probar la demo en esta PC</summary><p>Solo en la PC que ejecuta la API. Muestra imágenes de ensayo.</p><a href="http://127.0.0.1:19426/" target="_blank" rel="noopener noreferrer">Abrir demo local ↗</a></details>
      </form>`;
      document.body.append(dialogo);
      const campo = dialogo.querySelector('input');
      const error = dialogo.querySelector('.camara-error');
      dialogo.querySelector('[data-camara-cerrar]').onclick = () => dialogo.close();
      dialogo.addEventListener('close', () => {
        if (origen?.isConnected) (origen.hidden ? origen.parentElement.querySelector('[data-camara-abrir]') : origen)?.focus();
      });
      dialogo.addEventListener('submit', evento => {
        evento.preventDefault();
        let url;
        try { url = validar(campo.value); }
        catch (e) { error.textContent = e.message; return; }
        try { localStorage.setItem(clave, url); }
        catch { error.textContent = 'Este navegador no pudo guardar la dirección. Revisá el almacenamiento del sitio.'; return; }
        actualizar();
        dialogo.close();
      });
      dialogo.querySelector('[data-camara-quitar]').onclick = () => {
        try { localStorage.removeItem(clave); }
        catch { error.textContent = 'No se pudo quitar la dirección. Volvé a intentar.'; return; }
        actualizar();
        dialogo.close();
      };
    }
    dialogo.querySelector('input').value = direccion();
    dialogo.querySelector('.camara-error').textContent = '';
    dialogo.querySelector('[data-camara-quitar]').hidden = !direccion();
    dialogo.showModal();
    dialogo.querySelector('input').focus();
  }

  for (const puesto of puestos) {
    puesto.classList.add('camara-acceso');
    puesto.innerHTML = `<a data-camara-abrir target="_blank" rel="noopener noreferrer"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/></svg><span>Ver entrada</span></a><button type="button" data-camara-configurar aria-label="Configurar cámara de entrada" title="Configurar cámara de entrada">⚙</button>`;
    puesto.querySelector('[data-camara-abrir]').addEventListener('click', evento => {
      if (direccion()) return;
      evento.preventDefault();
      configurar(evento.currentTarget);
    });
    puesto.querySelector('[data-camara-configurar]').onclick = evento => configurar(evento.currentTarget);
  }
  window.addEventListener('storage', evento => { if (evento.key === clave || evento.key === null) actualizar(); });
  actualizar();
})();
