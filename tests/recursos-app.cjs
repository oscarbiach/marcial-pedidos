// Controles locales del paquete publicado y la actualización sin conexión.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const read = path => fs.readFileSync(path, 'utf8');
const scope = 'https://example.org/marcial-pedidos/';
const listeners = {};
const deleted = [];
const caches = {
  keys: async () => ['otra-app', 'dm-otro-proyecto', 'dm-anterior', actual],
  match: async (url, options) => url === scope + 'index.html' && options.cacheName !== 'dm-otro-proyecto',
  delete: async key => deleted.push(key)
};
const self = {
  addEventListener: (name, fn) => { listeners[name] = fn; },
  registration: { scope },
  clients: { claim: async () => {} }
};
const [actual, shell] = vm.runInNewContext(read('sw.js') + '\n;[CACHE,SHELL]', { self, caches, URL });
const urls = new Set(shell.map(path => new URL(path, scope).href));
assert.equal(urls.size, shell.length, 'Hay recursos repetidos');
for (const asset of shell) {
  const file = asset.split('?')[0];
  assert.ok(file === './' || fs.statSync(file).isFile(), asset);
}
for (const file of ['index.html', 'puesto-pasillo.html']) {
  const html = read(file);
  for (const [,path] of html.matchAll(/(?:src|href)="([\w./-]+\.(?:css|js)(?:\?[^"]*)?)"/g)) {
    assert.ok(urls.has(new URL(path,scope).href), file+' necesita '+path);
  }
  for (const [,script] of html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)) {
    new vm.Script(script, { filename:file });
  }
}
for (const file of fs.readdirSync('.').filter(name => name.endsWith('.js'))) {
  new vm.Script(read(file), { filename:file });
}
const turnos = read('index.html').match(/function repTurnoVisible\([^]*?\n\}/)[0];
const visible = vm.runInNewContext('('+turnos+')');
assert.equal(visible({turno:'tarde'},false),false);
assert.equal(visible({turno:'tarde'},true),true);
assert.equal(visible({turno:'manana'},false),true);
assert.equal(visible({},false),true);

listeners.activate({ waitUntil: promise => promise.then(() => {
  assert.deepEqual(deleted, ['dm-anterior']);
  console.log('OK · Sintaxis, actualización y '+urls.size+' recursos de Marcial Pedidos.');
}).catch(error => {console.error(error);process.exitCode=1;}) });
