(() => {
  'use strict';

  async function pedir(funcion, args) {
    const { data, error } = await RepartoRed.pedir(sb.rpc(funcion, args));
    if (error) throw error;
    return data;
  }

  function detalle(id) {
    const panel = document.getElementById('ps-turno');
    if (!panel) return;
    const usuario = state.who;
    let turno;
    let ocupado = false;
    panel.innerHTML = '<h4>Turno de retiro</h4><p role="status"></p><button type="button" class="btn btn-outline"></button>';
    const mensaje = panel.querySelector('p');
    const boton = panel.querySelector('button');

    function mostrar() {
      mensaje.textContent = turno?.numero
        ? 'N.º ' + String(turno.numero).padStart(3, '0') + ' · ' + (turno.listo ? 'Listo para retirar' : 'En preparación')
        : 'El pedido todavía no aparece en la pantalla de retiros.';
      boton.textContent = !turno?.numero ? 'Asignar número de retiro'
        : turno.listo ? 'Volver a preparación' : 'Marcar listo para retirar';
    }

    async function actualizar(accion) {
      if (ocupado || state.who !== usuario) return;
      ocupado = true;
      boton.disabled = true;
      try {
        turno = await pedir('puesto_pasillo_retiro', { p_pedido: id, p_accion: accion });
        if (!panel.isConnected || state.who !== usuario) return;
        boton.onclick = () => actualizar(!turno.numero ? 'registrar' : turno.listo ? 'preparando' : 'listo');
        mostrar();
      } catch {
        mensaje.textContent = 'No se pudo actualizar el turno.';
        boton.textContent = 'Reintentar';
        boton.onclick = () => actualizar(accion);
      } finally {
        ocupado = false;
        boton.disabled = false;
      }
    }

    mensaje.textContent = 'Consultando turno…';
    boton.textContent = 'Asignar número de retiro';
    actualizar('ver');
  }

  function administrar() {
    const panel = document.getElementById('adm-pasillo');
    if (!panel || panel.firstChild) return;
    panel.innerHTML = `
      <div class="ps-admin">
        <p>Activá el perfil de consulta en el navegador de la PC del pasillo. Cada enlace nuevo reemplaza al anterior.</p>
        <button type="button" class="btn btn-outline" data-ps="crear">Generar enlace de acceso</button>
        <div data-ps="enlace" hidden>
          <label>Enlace para la PC <input type="text" readonly spellcheck="false" autocomplete="off"></label>
          <button type="button" class="btn btn-outline" data-ps="copiar">Copiar enlace</button>
        </div>
        <p role="status"></p>
      </div>`;
    const contenido = panel.firstElementChild;
    const boton = panel.querySelector('[data-ps="crear"]');
    const campo = panel.querySelector('input');
    const mensaje = panel.querySelector('[role="status"]');

    boton.onclick = async () => {
      const usuario = state.who;
      boton.disabled = true;
      mensaje.textContent = 'Generando acceso…';
      try {
        const clave = await pedir('puesto_pasillo_activar');
        if (!contenido.isConnected || state.who !== usuario) return;
        const url = new URL('puesto-pasillo.html', location.href);
        url.hash = new URLSearchParams({ activar: clave }).toString();
        campo.value = url.href;
        panel.querySelector('[data-ps="enlace"]').hidden = false;
        mensaje.textContent = 'Abrí el enlace en la PC del pasillo para activarla.';
      } catch {
        mensaje.textContent = 'No se pudo generar el enlace. Revisá la conexión y tu acceso de administración.';
      } finally {
        boton.disabled = false;
      }
    };

    panel.querySelector('[data-ps="copiar"]').onclick = async () => {
      try {
        await navigator.clipboard.writeText(campo.value);
        mensaje.textContent = 'Enlace copiado.';
      } catch {
        campo.focus();
        campo.select();
        mensaje.textContent = 'Copiá el enlace seleccionado.';
      }
    };
  }

  window.PuestoPasilloPersonal = {
    detalle,
    administrar,
    cerrar() {
      document.getElementById('adm-pasillo')?.replaceChildren();
    }
  };
})();
