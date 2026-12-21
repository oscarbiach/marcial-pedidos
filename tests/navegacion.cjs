async function abrirAcceso(page,selector){
 const acceso=page.locator(selector);
 const boton=page.locator('#pcNav .nav-mas');
 if(!await acceso.isVisible() && await boton.isVisible() && await boton.getAttribute('aria-expanded')==='false'){
  await boton.click();
 }
 await acceso.click();
}
module.exports={abrirAcceso};
