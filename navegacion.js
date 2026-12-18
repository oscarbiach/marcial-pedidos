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
    const secundarios=[...nav.querySelectorAll('[data-tab]')].filter(b=>!['cargar','pedidos','reparto','clientes'].includes(b.dataset.tab));
    const iconos={pagos:'wallet',notas:'notebook-pen'};
    for(const b of secundarios){
      const nombre=iconos[b.dataset.tab];
      if(nombre){
        const svg=mIco(nombre,'ico-sm');
        if(movil)b.querySelector('span').innerHTML=svg;
        else b.insertAdjacentHTML('afterbegin',svg);
      }
      const titulo={whatsapp:'Consultar precios',tarifas:'Editar precios'}[b.dataset.tab];
      if(titulo)b.lastChild.textContent=titulo;
      panel.append(b);
    }
    const grupos=[
      ['Precios',['whatsapp','tarifas']],
      ['Operación',['mapa','stock','llegadas','bitacora']],
      ['Administración',['comprobantes','pagos','notas']]
    ].map(([nombre,ids])=>{
      const titulo=document.createElement('strong');
      titulo.textContent=nombre;
      const items=ids.map(id=>secundarios.find(b=>b.dataset.tab===id)).filter(Boolean);
      panel.append(titulo,...items);
      return {titulo,items};
    });
    const boton=document.createElement('button');
    boton.type='button';boton.className='nav-mas'+(movil?' bn-item':'');
    boton.setAttribute('aria-expanded','false');boton.setAttribute('aria-controls',panel.id);
    boton.innerHTML='<span>'+mIco('layout-dashboard','ico-sm')+'</span>Más';
    nav.append(boton,panel);
    const icono=boton.firstElementChild, base=icono.innerHTML;
    const visible=b=>!b.hidden && b.dataset.puestoVisible!=='no' && getComputedStyle(b).display!=='none';
    function actualizar(){
      const disponibles=secundarios.filter(visible);
      grupos.forEach(({titulo,items})=>titulo.hidden=!items.some(b=>disponibles.includes(b)));
      boton.hidden=!disponibles.length;
      if(boton.hidden && abierto===boton)cerrar();
      const activo=disponibles.find(b=>b.classList.contains('on'));
      const nombre=activo?.textContent.trim();
      boton.setAttribute('aria-label',nombre?'Más secciones · '+nombre:'Más secciones');
      boton.lastChild.textContent=activo&&!movil?({tarifas:'Tarifas',whatsapp:'Precios'}[activo.dataset.tab]||nombre):'Más';
      const svg=activo?.querySelector('svg');
      if(svg)icono.replaceChildren(svg.cloneNode(true));
      else icono.innerHTML=base;
      if(!movil){
        const seleccionado=activo?boton:[...nav.children].find(b=>b.classList.contains('on')&&visible(b));
        nav.style.setProperty('--nav-x',(seleccionado?.offsetLeft||0)+'px');
        nav.style.setProperty('--nav-w',(seleccionado?.offsetWidth||0)+'px');
      }
    }
    const cambios=new MutationObserver(actualizar);
    for(const b of nav.querySelectorAll('[data-tab]'))cambios.observe(b,{attributes:true,attributeFilter:['class','hidden','style','data-puesto-visible']});
    if(window.ResizeObserver)new ResizeObserver(actualizar).observe(nav);
    window.addEventListener('resize',actualizar);
    document.fonts?.ready.then(actualizar);
    actualizar();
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
