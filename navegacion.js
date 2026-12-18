/* Los dos menús usan los botones originales, con sus permisos y destinos. */
(()=>{
  const compacto=matchMedia('(max-width:1439.98px)');
  const celular=matchMedia('(max-width:767.98px)');
  let abierto=null;
  function cerrar(devolverFoco=false){
    if(!abierto)return;
    const boton=abierto;abierto=null;
    boton.setAttribute('aria-expanded','false');
    if(devolverFoco)boton.focus({preventScroll:true});
  }
  for(const id of ['pcNav','bottomNav']){
    const nav=document.getElementById(id),movil=id==='bottomNav';
    const panel=document.createElement('div');
    panel.id=id+'-secciones';panel.className='nav-secciones';
    const secundarios=[...nav.querySelectorAll('[data-tab]')].filter(b=>(movil||b.dataset.tab!=='tarifas')&&!['cargar','pedidos','reparto'].includes(b.dataset.tab));
    const iconos={pagos:'wallet',notas:'notebook-pen'};
    for(const b of secundarios){
      const nombre=iconos[b.dataset.tab];
      if(nombre){
        const svg=mIco(nombre,'ico-sm');
        if(movil)b.querySelector('span').innerHTML=svg;
        else b.insertAdjacentHTML('afterbegin',svg);
      }
      panel.append(b);
    }
    const boton=document.createElement('button');
    boton.type='button';boton.className='nav-mas'+(movil?' bn-item':'');
    boton.setAttribute('aria-expanded','false');boton.setAttribute('aria-controls',panel.id);
    boton.innerHTML='<span>'+mIco('layout-dashboard','ico-sm')+'</span>Más';
    nav.append(boton,panel);
    boton.addEventListener('click',()=>{
      if(abierto===boton){cerrar();return;}
      cerrar();abierto=boton;boton.setAttribute('aria-expanded','true');
    });
    nav.addEventListener('focusout',e=>{if(abierto===boton && e.relatedTarget && !nav.contains(e.relatedTarget))cerrar();});
  }
  document.addEventListener('pointerdown',e=>{if(abierto&&!abierto.parentElement.contains(e.target))cerrar();});
  document.addEventListener('keydown',e=>{if(abierto&&e.key==='Escape'){e.preventDefault();cerrar(true);}});
  compacto.addEventListener('change',()=>cerrar());
  celular.addEventListener('change',()=>cerrar());
  window.cerrarMenuSecciones=()=>cerrar(!!abierto?.nextElementSibling.contains(document.activeElement));
})();
