/* Los dos menús usan los botones originales, con sus permisos y destinos. */
(()=>{
  const celular=matchMedia('(max-width:767.98px)');
  let abierto=null;
  const actualizadores=[];
  const accesos=()=>({comprobantes:!!window.Comprobantes?.permitido(),pagos:!!window.ProveedoresPagos?.permitido()});
  const tesoreria=tab=>['comprobantes','pagos'].includes(tab);
  // La navegación conserva los dos destinos y permisos, pero muestra un único acceso.
  function actualizarTesoreria(){
    const a=accesos(),revision=window.Comprobantes?.filtro?.()==='rev';
    const actual=activeTab==='pagos'?'pagos':revision?'revision':'comprobantes';
    for(const panel of document.querySelectorAll('.tesoreria-tabs')){
      panel.querySelectorAll('button').forEach(b=>{
        const k=b.dataset.tesoreria;
        b.hidden=k==='pagos'?!a.pagos:!a.comprobantes;
        b.setAttribute('aria-pressed',String(k===actual));
      });
    }
    actualizadores.forEach(fn=>fn());
  }
  function irTesoreria(k){
    const a=accesos();
    if(k==='pagos'&&!a.pagos||k!=='pagos'&&!a.comprobantes)return;
    goTab(k==='pagos'?'pagos':'comprobantes');
    if(activeTab==='comprobantes')window.Comprobantes?.filtrar?.(k==='revision'?'rev':'');
    actualizarTesoreria();
  }
  for(const destino of ['comprobantes','pagos']){
    const raiz=document.getElementById('tab-'+destino);
    const tabs=document.createElement('div');tabs.className='tesoreria-tabs';
    tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Tesorería');
    for(const [k,etiqueta] of [['comprobantes','Comprobantes recibidos'],['pagos','Pagos a proveedores'],['revision','Por revisar']]){
      const b=document.createElement('button');b.type='button';b.dataset.tesoreria=k;b.textContent=etiqueta;b.onclick=()=>irTesoreria(k);tabs.append(b);
    }
    raiz.prepend(tabs);
  }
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
    const principales=['cargar','pedidos','reparto','clientes'];
    const secundarios=[...nav.querySelectorAll('[data-tab]')].filter(b=>!movil||!principales.includes(b.dataset.tab));
    const iconos={pagos:'wallet',notas:'notebook-pen'};
    for(const b of secundarios){
      const nombre=iconos[b.dataset.tab];
      if(nombre){
        const svg=mIco(nombre,'ico-sm');
        if(movil)b.querySelector('span').innerHTML=svg;
        else b.insertAdjacentHTML('afterbegin',svg);
      }
      const titulo={whatsapp:'Consultar precios',tarifas:'Editar precios',comprobantes:'Tesorería',pagos:'Tesorería'}[b.dataset.tab];
      if(titulo)b.lastChild.textContent=titulo;
      panel.append(b);
    }
    const grupos=[
      ['Pedidos',principales],
      ['Precios',['whatsapp','tarifas']],
      ['Operación',['tareas','feteo','retiros','compras','vencimientos','alertas','mapa','stock','llegadas','bitacora']],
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
    if(!movil){
      const inicio=document.getElementById('inicio-btn');
      const admin=document.getElementById('adminBtn');
      const etiqueta=document.createElement('span');
      etiqueta.textContent='Administración';
      const administrar=grupos.at(-1);
      administrar.items.push(admin);
      secundarios.push(inicio,admin);
      function ubicarAccesos(){
        if(celular.matches){
          etiqueta.remove();
          document.getElementById('appTitle').before(inicio);
          document.getElementById('whoBtn').before(admin);
        }else{
          panel.prepend(inicio);
          admin.append(etiqueta);
          panel.append(admin);
        }
        actualizar();
      }
      celular.addEventListener('change',ubicarAccesos);
      queueMicrotask(ubicarAccesos);
      admin.addEventListener('click',()=>cerrar(true));
    }
    const icono=boton.firstElementChild, base=icono.innerHTML;
    const visible=b=>!b.hidden && b.dataset.puestoVisible!=='no' && getComputedStyle(b).display!=='none';
    function actualizar(){
      const a=accesos();
      const destino=tesoreria(activeTab)&&a[activeTab]?activeTab:a.comprobantes?'comprobantes':a.pagos?'pagos':null;
      for(const b of secundarios.filter(b=>tesoreria(b.dataset.tab)))b.toggleAttribute('data-tesoreria-oculto',b.dataset.tab!==destino);
      const disponibles=secundarios.filter(visible);
      grupos.forEach(({titulo,items})=>titulo.hidden=!items.some(b=>disponibles.includes(b)));
      boton.hidden=!disponibles.length;
      if(boton.hidden && abierto===boton)cerrar();
      const activo=disponibles.find(b=>b.classList.contains('on'));
      const nombre=activo?.textContent.trim();
      const titulo=movil?'Más secciones':'Módulos';
      boton.setAttribute('aria-label',nombre?titulo+' · '+nombre:titulo);
      boton.lastChild.textContent=movil?'Más':titulo;
      const svg=movil&&activo?.querySelector('svg');
      if(svg)icono.replaceChildren(svg.cloneNode(true));
      else icono.innerHTML=base;
      if(!movil){
        const seleccionado=activo?boton:[...nav.children].find(b=>b.classList.contains('on')&&visible(b));
        nav.style.setProperty('--nav-x',(seleccionado?.offsetLeft||0)+'px');
        nav.style.setProperty('--nav-w',(seleccionado?.offsetWidth||0)+'px');
      }
    }
    const cambios=new MutationObserver(actualizar);
    for(const b of secundarios)cambios.observe(b,{attributes:true,attributeFilter:['class','hidden','style','data-puesto-visible','data-acceso']});
    cambios.observe(document.body,{attributes:true,attributeFilter:['class']});
    if(window.ResizeObserver)new ResizeObserver(actualizar).observe(nav);
    window.addEventListener('resize',actualizar);
    document.fonts?.ready.then(actualizar);
    actualizadores.push(actualizar);actualizar();
    boton.addEventListener('click',()=>{
      if(abierto===boton){cerrar();return;}
      cerrar();abierto=boton;boton.setAttribute('aria-expanded','true');
    });
    nav.addEventListener('focusout',e=>{if(abierto===boton && e.relatedTarget && !nav.contains(e.relatedTarget))cerrar();});
  }
  document.addEventListener('pointerdown',e=>{if(abierto&&!abierto.parentElement.contains(e.target))cerrar();});
  document.addEventListener('keydown',e=>{if(abierto&&e.key==='Escape'){e.preventDefault();cerrar(true);}});
  celular.addEventListener('change',()=>cerrar());
  window.TesoreriaMarcial={actualizar:actualizarTesoreria};
  window.addEventListener('marcial-permisos',actualizarTesoreria);
  actualizarTesoreria();
  window.cerrarMenuSecciones=()=>cerrar(!!abierto?.nextElementSibling.contains(document.activeElement));
})();
