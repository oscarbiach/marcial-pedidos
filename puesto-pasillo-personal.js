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
    panel.innerHTML = '<h4>Tablero de retiros</h4><p role="status"></p><button type="button" class="btn btn-outline"></button>';
    const mensaje = panel.querySelector('p');
    const boton = panel.querySelector('button');

    function mostrar() {
      boton.hidden = !turno.es_hoy;
      if (!turno.es_hoy) {
        mensaje.textContent = 'El tablero muestra los retiros con fecha de entrega de hoy.';
        return;
      }
      mensaje.textContent = turno.listo ? 'Listo para retirar' : 'En preparación';
      boton.textContent = turno.listo ? 'Volver a preparación' : 'Marcar listo para retirar';
      boton.onclick = () => actualizar(turno.listo ? 'preparando' : 'listo');
    }

    async function actualizar(accion) {
      if (ocupado || state.who !== usuario) return;
      ocupado = true;
      boton.disabled = true;
      try {
        turno = await pedir('puesto_pasillo_retiro', { p_pedido: id, p_accion: accion });
        if (!panel.isConnected || state.who !== usuario) return;
        mostrar();
      } catch {
        mensaje.textContent = 'No se pudo actualizar el tablero.';
        boton.hidden = false;
        boton.textContent = 'Reintentar';
        boton.onclick = () => actualizar(accion);
      } finally {
        ocupado = false;
        boton.disabled = false;
      }
    }

    mensaje.textContent = 'Consultando tablero…';
    boton.hidden = true;
    actualizar('ver');
  }

  function administrar() {
    const panel = document.getElementById('adm-pasillo');
    if (!panel || panel.firstChild) return;
    panel.innerHTML = `
      <form class="ps-admin">
        <p>Elegí el PIN de 6 números para el usuario PASILLO. Si cambiás el PIN, se cierran las sesiones abiertas de ese usuario.</p>
        <label>PIN de PASILLO <input type="password" inputmode="numeric" minlength="6" maxlength="6" pattern="[0-9]{6}" autocomplete="new-password" required></label>
        <button type="submit" class="btn btn-outline">Guardar PIN</button>
        <p role="status"></p>
      </form>`;
    const formulario = panel.firstElementChild;
    const boton = formulario.querySelector('button');
    const campo = formulario.querySelector('input');
    const mensaje = formulario.querySelector('[role="status"]');

    formulario.onsubmit = async evento => {
      evento.preventDefault();
      if (boton.disabled) return;
      const usuario = state.who;
      boton.disabled = true;
      mensaje.textContent = 'Guardando PIN…';
      try {
        await pedir('puesto_pasillo_pin_guardar', { p_pin: campo.value });
        if (!formulario.isConnected || state.who !== usuario) return;
        campo.value = '';
        mensaje.textContent = 'PIN guardado. Elegí PASILLO en el selector de usuarios.';
      } catch {
        mensaje.textContent = 'No se pudo guardar el PIN. Revisá la conexión y tu acceso de administración.';
      } finally {
        boton.disabled = false;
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
