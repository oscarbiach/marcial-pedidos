'use strict';
(() => {
  const boton=document.getElementById('adm-tab-puestos');
  const panel=document.getElementById('adm-puestos');
  const estilo=document.createElement('style');
  estilo.textContent=`
    body.puesto-sin-pago .pago-pedido,body.puesto-sin-papelera #papVaciarBtn,.adm-tabs [role=tab][hidden],#appShell [data-puesto-visible="no"],body #bottomNav [data-puesto-visible="no"]{display:none!important}
    body.puesto-sin-revision .review-start,body.puesto-sin-mover :is([data-rv="mover"],[data-rv="quitar"]),
    body.puesto-sin-camara .camara-acceso,body.puesto-sin-remito :is(.remito-btn,[data-rv="marcar-remito"]),
    body.puesto-sin-crear #cp-new,body.puesto-sin-editar #cp-edit,
    body.puesto-sin-confirmar :is(#cp-confirm,#cp-panel button.confirm),
    body.puesto-sin-eliminar :is(#cp-delete,#cp-restore){display:none!important}
    #admin-modal[data-seccion="puestos"]{width:min(1120px,96vw)}
    #adm-puestos .puestos-info{padding:12px 16px;border-radius:12px;background:#eef4fb;font-size:14px;line-height:1.45;color:#254463}
    #adm-puestos button{cursor:pointer}
    .puestos-llave input::before{transition:left .14s}
    .puestos-llave input{transition:background .14s}
    .puestos-fila:hover{background:#f7faff}
    #adm-puestos:not([hidden]){display:block;min-width:0;overflow:auto;padding-bottom:0;scroll-padding-bottom:76px}
    #adm-puestos[hidden]{display:none}
    .puestos-cab,.puestos-herramientas,.puestos-pie,.puestos-filtros{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
    .puestos-cab{padding:8px 0 16px;border-bottom:1px solid #dde6e4}
    .puestos-cab [aria-pressed]{border-radius:20px;padding:7px 18px}
    .puestos-cab [aria-pressed=true]{background:#173650;color:white;border-color:#173650}
    .puestos-herramientas{margin-inline-start:auto}
    #adm-puestos select,#adm-puestos input:not([type=checkbox]){box-sizing:border-box;max-width:100%;min-width:0;padding:9px 12px;color:inherit;background:white;border:1px solid #cbd7d4;border-radius:8px;font:inherit}
    #adm-puestos form{margin:0;padding:0;min-height:0}
    .puestos-filtros{justify-content:space-between;margin:18px 0}
    .puestos-filtros input[type=search]{width:min(340px,100%)}
    .puestos-filtros label{display:flex;gap:8px;align-items:center;font-size:13px}
    .puestos-filtros summary{cursor:pointer;color:#356457;font-size:13px}
    .puestos-filtros details[open] label{margin:8px 0}
    .puestos-grupos{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));align-items:start;gap:18px}.puestos-columna{display:grid;gap:16px;min-width:0}@media(max-width:850px){.puestos-grupos{grid-template-columns:1fr}}
    #adm-puestos fieldset{box-sizing:border-box;min-width:0;margin:0;background:#fff;border:1px solid #d8e3df;border-radius:12px;padding:0 14px 4px}
    #adm-puestos legend{padding:0 6px;font-size:16px;font-weight:700;color:#1e493e}
    .puestos-fila{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:58px;padding:6px 2px;border-bottom:1px solid #e3ebe8}
    .puestos-fila:last-child{border:0}
    #adm-puestos [hidden]{display:none!important}
    .puestos-pie{position:sticky;bottom:0;z-index:1;justify-content:flex-end;padding:10px 0 max(10px,env(safe-area-inset-bottom));background:white;border-top:1px solid #dce5df}
    .puestos-pie p:empty{display:none}
    .puestos-detalle{display:grid;gap:3px}.puestos-detalle strong{font-size:15px;font-weight:600}
    .puestos-detalle small,.puestos-restaurar{font-size:12px;color:#526760}
    .puestos-restaurar{justify-self:start;padding:0;border:0;background:transparent;text-decoration:underline;text-align:left;cursor:pointer}
    .puestos-llave{display:grid;justify-items:center;gap:2px;min-width:60px;font-size:11px;cursor:pointer}
    #adm-puestos .puestos-llave input{appearance:none;position:relative;box-sizing:border-box;display:block;width:46px;height:27px;min-height:0;padding:0;margin:0;border:0;border-radius:99px;background:#758493;cursor:pointer}
    .puestos-llave input::before{content:'';position:absolute;top:3px;left:3px;width:21px;height:21px;border-radius:50%;background:white}
    #adm-puestos .puestos-llave input:checked{background:#198754}
    .puestos-llave input:checked::before{left:22px}.puestos-llave input:indeterminate::before{left:12px}
    .puestos-llave input:focus-visible{outline:3px solid #3178a7;outline-offset:3px}
    @media(max-width:560px){.puestos-herramientas{margin:0;width:100%}.puestos-filtros{align-items:start}.puestos-filtros input[type=search]{width:100%}}
  `;
  document.head.append(estilo);
  const el=(tag,text,attrs={})=>{
    const n=document.createElement(tag);
    if(text!==null)n.textContent=text;
    Object.assign(n,attrs);return n;
  };
  const accion=(texto,fn)=>{
    const n=el('button',texto,{type:'button',className:'adm-btn'});n.onclick=fn;return n;
  };
  const tabKey=t=>'menu.'+t;
  let reglas={}, identidad=null, carga=0, datos, modo, elegido, disponible=true;
  window.PuestosMarcial={
    permitido:()=>reglas['puestos.administrar']===true,
    abrir,
    visibleTab:t=>identidad===state.who && state.pin ? reglas[tabKey(t)] : undefined,
    habilitado(t,automatico){
      return !!state.pin && (this.visibleTab(t) ?? automatico);
    },
    actualizar,
    permite:k=>reglas[k]!==false,
    destino(t){
      if(reglas[tabKey(t)]!==false)return t;
      if(state.who==='Mateo')return ['reparto','pedidos'].find(x=>reglas[tabKey(x)]!==false)||'sin-acceso';
      const nav=document.getElementById(esCelular()?'bottomNav':'pcNav');
      return [...nav.querySelectorAll('button[data-tab]')].find(b=>
        Object.hasOwn(TAB_TITLES,b.dataset.tab) && reglas[tabKey(b.dataset.tab)]!==false &&
        !b.hidden && !bloqueadaEnCelular(b.dataset.tab) && getComputedStyle(b).display!=='none')?.dataset.tab || 'sin-acceso';
    }
  };
  async function rpc(nombre,args={}) {
    const {data,error}=await sb.rpc(nombre,args);
    if(error){if(nombre==='marcial_mi_puesto' && error.code==='PGRST202')disponible=false;throw Error(error.message);}
    return data;
  }
  function aplicar(reglasNuevas){
    reglas=reglasNuevas;
    boton.hidden=reglas['puestos.administrar']!==true;
    document.body.classList.toggle('puesto-sin-revision',reglas['comprobantes.revisar']===false);
    document.body.classList.toggle('puesto-sin-mover',reglas['reparto.mover']===false);
    const mateo=document.getElementById('rv-mateo-nav');
    if(mateo)mateo.dataset.puestoVisible=(reglas['menu.pedidos']===false||reglas['menu.reparto']===false)?'no':'si';
    for(const op of ['crear','editar','confirmar','eliminar'])
      document.body.classList.toggle('puesto-sin-'+op,reglas['comprobantes.'+op]===false);
    document.body.classList.toggle('puesto-sin-camara',reglas['menu.camara']===false);
    if(reglas['menu.camara']===false)document.querySelector('[data-camara-cerrar]')?.click();
    document.body.classList.toggle('puesto-sin-remito',reglas['pedido.remito']===false);
    document.body.classList.toggle('puesto-sin-pago',Object.keys(reglas).length>0 && reglas['pedidos.confirmar_pago']!==true);
    document.body.classList.toggle('puesto-sin-papelera',Object.keys(reglas).length>0 && reglas['pedidos.vaciar_papelera']!==true);
    if(boton.hidden){panel.replaceChildren();if(!panel.hidden)document.getElementById('adminPanel')?.classList.remove('open');}
    document.querySelectorAll('#pcNav [data-tab],#bottomNav [data-tab]').forEach(b=>{
      const valor=reglas[tabKey(b.dataset.tab)];
      if(valor===undefined)delete b.dataset.puestoVisible;
      else b.dataset.puestoVisible=valor?'si':'no';
    });
    window.RepartoMapa?.acceso();
    window.CalendarioProveedores?.iniciar();
    if(typeof activeTab!=='undefined' && state.pin){
      const delegado=['mapa','llegadas','comprobantes'].includes(activeTab);
      const sinAcceso=delegado && !(activeTab==='mapa'?window.RepartoMapa?.puede():
        activeTab==='llegadas'?window.CalendarioProveedores?.permitido():window.Comprobantes?.permitido());
      if(sinAcceso || reglas[tabKey(activeTab)]===false || activeTab==='sin-acceso')setTab('pedidos');
    }
  }
  async function actualizar(){
    const id=typeof state==='undefined' || !state.pin ? null : state.who;
    const numero=++carga;
    if(id!==identidad){identidad=id;datos=null;aplicar({});}
    if(!id || !disponible)return;
    try{
      const nuevas=await rpc('marcial_mi_puesto');
      if(numero===carga && state.pin && state.who===id && nuevas && !Array.isArray(nuevas) && typeof nuevas==='object' && (boton.hidden===Boolean(nuevas['puestos.administrar']) || JSON.stringify(reglas)!==JSON.stringify(nuevas)))aplicar(nuevas);
    }catch{ /* Conservar las restricciones vigentes si se corta la conexión. */ }
  }
  function selector(opciones,valor,metodo){
    const n=el('select',null);
    for(const [k,t] of opciones)n.add(new Option(t,k));
    n.value=valor;n.onchange=()=>metodo?.(n.value);return n;
  }
  function mostrarError(e){aviso.textContent=e.message;aviso.focus();}
  const aviso=el('p','',{tabIndex:-1});aviso.setAttribute('role','status');
  async function abrir(){
    const usuario=identidad;
    panel.textContent='Cargando puestos…';
    try{
      const resultado=await rpc('marcial_panel_puestos');
      if(boton.hidden || identidad!==usuario || panel.hidden)return;
      datos=resultado;modo='puesto';
      elegido=datos.usuarios.find(u=>u.nombre===usuario)?.puesto || datos.puestos[0]?.id;
      pintar();
    }catch(e){panel.replaceChildren(aviso);mostrarError(e);}
  }
  function pintar(copia){
    const persona=modo==='usuario';
    panel.scrollTop=0;
    const filas=persona?datos.usuarios:datos.puestos;
    const ficha=filas.find(x=>x.id===elegido);
    const nuevo=!persona && !ficha;
    const reglasForm={...(copia?.reglas || (persona?ficha.excepciones:ficha?.reglas))};
    if(nuevo && !copia)for(const k of Object.keys(datos.catalogo))reglasForm[k]=false;
    let puestoId=persona?ficha.puesto:null;
    panel.replaceChildren();aviso.textContent='';
    const cab=el('div',null,{className:'puestos-cab'});
    panel.append(cab);
    const barra=el('section',null,{className:'puestos-herramientas'});
    for(const [tipo,titulo] of [['puesto','Puestos'],['usuario','Usuarios']]){
      const b=accion(titulo,()=>{
        if(modo===tipo)return;
        elegido=persona ? puestoId||datos.puestos[0].id : (datos.usuarios.find(u=>u.puesto===elegido)||datos.usuarios[0]).id;
        modo=tipo;pintar();
      });
      b.setAttribute('aria-pressed',String(modo===tipo));cab.append(b);
    }
    cab.append(barra);
    const lista=selector(filas.map(x=>[x.id,x.nombre]),elegido||'',v=>{elegido=v;pintar();});
    lista.setAttribute('aria-label',persona?'Usuario':'Puesto');barra.append(lista);
    if(!persona){
      barra.append(accion('Nuevo puesto',()=>{elegido=null;pintar();}));
      if(ficha)barra.append(accion('Duplicar',()=>{elegido=null;pintar(ficha);}));
    }
    const form=el('form',null);panel.append(form);
    const etiqueta=el('label',persona?'Puesto asignado ':'Nombre del puesto ');
    const nombre=el('input',null,{value:copia?copia.nombre+' (copia)':ficha?.nombre||'',required:true,maxLength:80});
    if(persona){
      etiqueta.append(selector(datos.puestos.map(p=>[p.id,p.nombre]),puestoId||'',v=>{puestoId=v||null;actualizarFilas();}));
    }else etiqueta.append(nombre);
    const filtros=el('div',null,{className:'puestos-filtros'});
    const buscar=el('input',null,{type:'search',placeholder:'Buscar módulo o permiso'});
    buscar.setAttribute('aria-label',buscar.placeholder);
    buscar.onkeydown=e=>{if(e.key==='Enter')e.preventDefault();};
    filtros.append(buscar);
    if(persona || nuevo)filtros.append(etiqueta);
    else {
      const editar=el('details',null);
      editar.append(el('summary','Cambiar nombre'),etiqueta);filtros.append(editar);
    }
    const grupos=el('div',null,{className:'puestos-grupos'});
    const columnas=[el('div',null,{className:'puestos-columna'}),el('div',null,{className:'puestos-columna'})];
    grupos.append(...columnas);
    const sinResultados=el('p','No hay coincidencias.',{hidden:true});
    sinResultados.setAttribute('role','status');
    const ayuda=el('p','', {className:'puestos-info'});
    form.append(filtros,ayuda,grupos,sinResultados);
    const normalizar=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    buscar.oninput=()=>{
      const texto=normalizar(buscar.value);
      let total=0;
      for(const grupo of grupos.querySelectorAll('fieldset')){
        let visibles=0;
        for(const fila of grupo.querySelectorAll('.puestos-fila')){
          fila.hidden=!fila.dataset.busqueda.includes(texto);
          if(!fila.hidden)visibles++;
        }
        grupo.hidden=visibles===0;total+=visibles;
      }
      sinResultados.hidden=total!==0;
    };
    const controles=[];
    function actualizarFilas(){
      const miembros=datos.usuarios.filter(u=>u.puesto===elegido).map(u=>u.nombre);
      ayuda.textContent=(persona?'Solo cambia '+ficha.nombre+'. Las excepciones se mantienen al cambiar de puesto. ':
        miembros.length?'Afecta a '+miembros.join(', ')+'. ':'Sin usuarios asignados. ')+
        'Automático conserva la vista actual. Mapa, Llegadas y Comprobantes admiten acceso por puesto. Los demás módulos mantienen sus requisitos de acceso. Solo los administradores pueden gestionar puestos.';
      for(const actualizar of controles)actualizar();
    }
    const secciones=[
      ['Módulos visibles',['menu']],['Pedidos',['pedido','pedidos','renglones']],
      ['Reparto',['reparto']],['Comprobantes',['comprobantes']],['Bitácora',['bitacora']],['Stock',['stock']],['Clientes',['clientes']],['Productos',['productos']],['Notas',['notas']],
      ['Llegadas de proveedores',['llegadas']],['Pagos a proveedores',['pagos']],['Administración',['puestos']]
    ];
    for(const [titulo,familias] of secciones){
      const grupo=el('fieldset',null);grupo.append(el('legend',titulo));
      for(const [clave,t] of Object.entries(datos.catalogo).sort((a,b)=>a[1].localeCompare(b[1],'es'))){
        const familia=clave.split('.')[0];
        if(!familias.includes(familia))continue;
        const modulo=familia==='menu';
        const fila=el('div',null,{className:'puestos-fila'});
        const detalle=el('div',null,{className:'puestos-detalle'});
        const nombreFila=t;
        fila.dataset.busqueda=normalizar(titulo+' '+nombreFila);
        detalle.append(el('strong',nombreFila));
        const origen=el('small','');
        let heredar;
        if(persona || modulo){
          heredar=accion(persona?'Heredar del puesto':'Usar vista automática',()=>{
            delete reglasForm[clave];actualizarFilas();check.focus();
          });
          heredar.className='puestos-restaurar';
          detalle.append(origen,heredar);
        }
        const llave=el('label',null,{className:'puestos-llave'});
        const check=el('input',null,{type:'checkbox'});
        check.setAttribute('role','switch');check.setAttribute('aria-label',nombreFila);
        const estado=el('span','');
        check.onchange=()=>{reglasForm[clave]=check.checked;actualizarFilas();};
        controles.push(()=>{
          const propio=Object.hasOwn(reglasForm,clave);
          const valor=propio?reglasForm[clave]:persona?datos.puestos.find(p=>p.id===puestoId)?.reglas[clave]:undefined;
          check.checked=valor===true;
          check.indeterminate=valor===undefined && modulo;
          estado.textContent=check.indeterminate?'Automático':check.checked?(modulo?'Habilitado':'Activo'):(modulo?'Oculto':'Inactivo');
          origen.hidden=!persona;
          origen.textContent=persona?(propio?'Excepción individual':'Heredado del puesto'):'';
          if(heredar)heredar.hidden=!propio;
        });
        llave.append(check,estado);fila.append(detalle,llave);
        grupo.append(fila);
      }
      if(grupo.children.length>1)columnas[['menu','clientes','productos','puestos','bitacora','stock','comprobantes'].includes(familias[0])?0:1].append(grupo);
    }
    actualizarFilas();
    const pie=el('div',null,{className:'puestos-pie'}),guardar=el('button','Guardar cambios',{type:'submit',className:'adm-btn primario'});
    pie.append(aviso,guardar);form.append(pie);
    form.onsubmit=async e=>{
      e.preventDefault();guardar.disabled=true;
      try{
        await rpc('marcial_guardar_puesto',{p_version:datos.version,p_tipo:modo,p_id:elegido||null,p_nombre:persona?null:nombre.value.trim(),p_puesto:puestoId,p_reglas:reglasForm});
        await actualizar();
        if(!panel.hidden && !boton.hidden && form.isConnected){datos=await rpc('marcial_panel_puestos');
          if(!form.isConnected || boton.hidden)return;
          if(nuevo)elegido=datos.puestos.find(p=>p.nombre===nombre.value.trim())?.id;
          pintar();aviso.textContent='Cambios guardados.';}
      }catch(err){mostrarError(err);}finally{guardar.disabled=false;}
    };
  }
  window.addEventListener('focus',actualizar);
  setInterval(()=>{if(!document.hidden)actualizar();},30000);
  actualizar();
})();
