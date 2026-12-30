const {defineConfig} = require('@playwright/test');
module.exports = defineConfig({testDir:'./tests',testMatch:['reparto.spec.cjs','admin.spec.cjs','seguimiento-v2.spec.cjs','precios-editor.spec.cjs','puesto-pasillo.spec.cjs','menos-consultas.spec.cjs','viajes-consultas.spec.cjs','finalizar-pc.spec.cjs','ruta-cambios.spec.cjs','mapa-consultas.spec.cjs','feteo.spec.cjs'],workers:1,
  use:{headless:true,viewport:{width:1440,height:1000}},
  webServer:{command:'node tests/serve.cjs',port:require('./tests/entorno.cjs').port,reuseExistingServer:false}});
