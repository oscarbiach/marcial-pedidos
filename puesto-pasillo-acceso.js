(() => {
  'use strict';

  const almacenamiento = 'marcial.pasillo.sesion';
  const anterior = 'marcial.puesto-pasillo';
  const claveValida = clave => /^[a-f0-9]{64}$/.test(clave || '');

  async function pedir(funcion, datos, signal) {
    const { url, anon } = window.MarcialBackend;
    const respuesta = await fetch(url + '/rest/v1/rpc/' + funcion, {
      method: 'POST',
      cache: 'no-store',
      headers: { apikey: anon, 'Content-Type': 'application/json' },
      body: JSON.stringify(datos),
      signal
    });
    const texto = await respuesta.text();
    return { ok: respuesta.ok, status: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
  }

  function leer() {
    try {
      localStorage.removeItem(anterior);
      const clave = localStorage.getItem(almacenamiento);
      return claveValida(clave) ? clave : null;
    } catch {
      return null;
    }
  }

  function guardar(clave) {
    if (!claveValida(clave)) throw Error('No se pudo iniciar PASILLO.');
    localStorage.setItem(almacenamiento, clave);
  }

  function borrar() {
    try {
      localStorage.removeItem(almacenamiento);
    } catch {
      // El navegador puede bloquear el almacenamiento local.
    }
  }

  function abrir() {
    location.replace(new URL('puesto-pasillo.html', location.href));
  }

  function volver(alPin = false) {
    const destino = new URL('./', location.href);
    if (alPin) destino.searchParams.set('usuario', 'pasillo');
    location.replace(destino);
  }

  async function ingresar(pin) {
    const respuesta = await pedir('puesto_pasillo_iniciar', { p_pin: pin }, AbortSignal.timeout(10000));
    if (!respuesta.ok || !respuesta.cuerpo) throw Error('No se pudo conectar.');
    return respuesta.cuerpo;
  }

  window.PuestoPasilloAcceso = { almacenamiento, pedir, leer, guardar, borrar, abrir, volver, ingresar };
})();
