'use strict';
(() => {
  const boton=document.getElementById('adm-tab-puestos');
  const panel=document.getElementById('adm-puestos');
// Acciones de interfaz. Las mutaciones de negocio conservan sus controles en Supabase.
const controles={
 'menu.camara':'[data-g=avisos-frente]',
 'pedido.faltantes':'#despChkBody .chk-opt.warn',
 'reparto.mover':'[data-rv=mover][data-to=preparando]',
 'reparto.ruta':'[data-rr=entregar],[data-rr=deshacer],[data-rr=cobro]',
 'pedido.crear':'#cargarSubmitBtn',
 'pedido.editar':'[data-rv="editar"],[data-rc="editar"],[onclick*="openPedidoEdit"]',
 'pedido.multiple':'#despBtn,[onclick*="entrarDespacho"]',
 'pedido.historial':'[onclick*="toggleDespachados"]',
 'pedido.ver_papelera':'#papeleraFab',
 'pedido.papelera':'[onclick*="confirmDeletePedido"]',
 'pedido.restaurar':'[onclick*="restorePedidoUi"]',
 'pedidos.vaciar_papelera':'#papVaciarBtn',
 'pedidos.confirmar_pago':'.pago-pedido[aria-pressed="false"]',
 'pedido.desmarcar_pago':'.pago-pedido[aria-pressed="true"]',
 'pedido.remito':'.remito-btn[aria-pressed="false"],[data-rv="marcar-remito"][aria-pressed="false"]',
 'pedido.desmarcar_remito':'.remito-btn[aria-pressed="true"],[data-rv="marcar-remito"][aria-pressed="true"]',
 'pedido.fijos':'#fijos,[onclick*="CalendarioPedidos.fijos"]',
 'pedido.fijo_crear':'[data-fijo="nuevo"]','pedido.fijo_editar':'[data-fijo="editar"]','pedido.fijo_quitar':'[data-fijo="quitar"]',
 'pedido.foto_retiro':'[data-rx-add]','pedido.quitar_foto':'[data-rx-delete]','pedido.peso_retiro':'[data-rx-peso]',
 'pedido.direccion_nueva':'[data-dp="nueva"]','pedido.pendientes':'[data-pac="cargar"]','pedido.descartar':'[data-pac="descartar"]',
 'pedido.calendario':'.cal-vistas','pedido.habilitar_retiro':'label:has(#n_retiro)',
 'reparto.enviar':'[data-envio-pedido]','reparto.retirar':'[data-rv="quitar"]',
 'reparto.listo':'[data-rv=mover][data-to=listo],#ap-finalizar',
 'reparto.volver':'[data-ap="etapa"][data-to="preparando"]',
 'reparto.armado':'[data-rv="abrir-armado"]',
 'reparto.peso':'[data-ap="peso"],[data-ap="sustituto_peso"],[data-ap="leer-foto"],[data-a=peso]',
 'reparto.foto':'[data-ap=foto],[data-ap=foto-sub],[data-a=foto]',
 'reparto.quitar_foto':'[data-ap^="quitar-foto"]',
 'reparto.ver_foto':'[data-ap^="ver-foto"],[data-rc="foto"],[data-a=ver],[data-rx-view]',
 'reparto.faltante':'[data-ap=falta],[data-a=falta],[data-a=faltaG]',
 'reparto.sustituir':'[data-ap=reemplazar],[data-ap=sustituye]',
 'reparto.control':'[data-a=control]','reparto.control_ver':'[data-rv=camioneta]','reparto.revision':'[data-rc=peso],[data-review=si],[data-review=no]',
 'reparto.cargar':'[data-rc=cargar],[data-a=cargar]',
 'reparto.hojas':'[data-rv=hojas],[data-a2=hoja]','reparto.hoja_copiar':'[data-a2=hoja]',
 'reparto.mi_ruta':'[data-rv=mi-ruta]','reparto.llegar':'[data-rr=llegue]','reparto.entregar':'[data-rr=entregar]',
 'reparto.deshacer':'[data-rr=deshacer]','reparto.cobrar':'[data-rr=cobro]',
 'reparto.productos':'[data-a=tipo]','reparto.juntar':'[data-a=juntar]','reparto.separar':'[data-a=separar]',
 'reparto.deshacer_preparacion':'[data-ap=despreparar]',
 'mapa.ubicaciones':'.rm-sin','mapa.filtros':'.rm-turno,.rm-check:has([data-rm=hoy]),.rm-fecha',
 'mapa.alternar':'.rm-check:has([data-rm=pendientes])','mapa.optimizar':'[data-a2=orden]',
 'mapa.guardar':'[data-rm=guardar]','mapa.descartar':'[data-rm=descartar],[data-rm=volver]',
 'mapa.quitar':'[data-rm=quitar]','mapa.orden':'[data-rm=subir],[data-rm=bajar],.rm-asa',
 'mapa.entregas':'[data-rm=entregas]',
 'comprobantes.crear':'#cp-new','comprobantes.editar':'#cp-edit','comprobantes.confirmar':'#cp-confirm,#cp-panel button.confirm',
 'comprobantes.reabrir':'#cp-panel form[data-confirmado] button[value=rev]',
 'comprobantes.eliminar':'#cp-delete','comprobantes.restaurar':'#cp-restore',
 'comprobantes.archivos':'#cp-panel [data-file],#cp-panel .preview','comprobantes.historial':'#cp-history',
 'comprobantes.revisar':'#cp-panel .review-start','comprobantes.planilla':'#cp-panel a[href*="docs.google"]',
 'comprobantes.papelera':'#cp-panel [data-f=trash],#cp-panel option[value=trash]',
 'comprobantes.buscar':'#cp-panel .workspace nav',
 'bitacora.pausa':'[data-bt=pausa],[data-bt=reanudar]',
 'bitacora.personal':'[data-bt=agregar]','bitacora.fichar':'[data-bt=marcar]',
 'bitacora.corregir':'[data-bt=editar],[data-bt=fichar],[data-bt=registro]',
 'bitacora.eliminar':'[data-bt=eliminar]','bitacora.dia':'[data-bt=dia]','bitacora.quitar_dia':'[data-bt=quitar-dia]',
 'bitacora.calcular':'[data-bt=calcular]','bitacora.anular':'[data-bt=pago-pendiente]',
 'bitacora.pagos':'[data-bt=pagar]','bitacora.historial':'[data-bt=historial-pagos]',
 'bitacora.exportar':'[data-bt=exportar]','bitacora.diaria':'[data-bt=diaria]','bitacora.semanal':'[data-bt=semanal]',
 'stock.monitor':'[data-sp=completa]','stock.recuento':'[onclick*="StockUI.abrirRecuento"]',
 'stock.contar':'[onchange*="StockUI.contar"],[onclick*="StockUI.factor"]','stock.cerrar':'[onclick*="StockUI.confirmarCierre"]',
 'stock.anular':'[onclick*="StockUI.anularRecuento"]','stock.borrar':'[onclick*="StockUI.borrarMov"]',
 'stock.movimientos':'[onclick*="StockUI.nuevoMovimiento"]',
 'stock.importar':'[onclick*="StockUI.elegir"],[onclick*="StockUI.pegarTexto"]',
 'stock.anular_importacion':'[onclick*="StockUI.anularImp"]','stock.vincular':'[onclick*="StockUI.vincular"]',
 'stock.crear':'[onclick*="StockUI.productoNuevo"]','stock.exportar':'[onclick*="StockUI.descargarAjuste"]',
 'seguimiento.etiquetar':'[data-sc=et-toggle],[data-adm=seg-et]',
 'seguimiento.etiquetas':'[data-d=et-nueva],[data-d=et-edit]',
 'seguimiento.borrar_etiqueta':'[data-d=et-borrar]','seguimiento.agenda':'[data-sc=mover],[data-sc=sacar]',
 'seguimiento.contacto':'[data-sc=resultado]','seguimiento.escribi':'[data-sc=escribi]',
 'seguimiento.decision':'[data-sc=resolver],[data-op=sacar]','seguimiento.reactivar':'[data-sc=reactivar],[data-sc=retomar],[data-d=reactivar]',
 'seguimiento.regla':'[data-para=reemplazo],[data-para=excepcion],[data-para=retirado]',
 'seguimiento.cerrar_regla':'[data-sc=deshacer]','seguimiento.semana':'[data-sc=semana],#sg-preparar',
 'seguimiento.copiar':'[data-sc=copiar],#sg-copy','clientes.vendedor':'[data-sc=vendedor-sel]',
 'clientes.baja':'[data-adm=cli-baja]','clientes.crear':'[data-adm=cli-nuevo]','clientes.restaurar':'[data-adm=cli-restaurar]',
 'clientes.fusion':'[data-adm=cli-fusionar]','clientes.bonif':'#adm-bonificaciones [data-guardar],#adm-bonificaciones .bc-alta',
 'productos.crear':'[data-g=nuevo-producto],[data-g=crear-pendiente]','productos.editar':'[data-g=editar-producto]',
 'productos.eliminar':'[data-g=eliminar-producto]','productos.restaurar':'[data-g=restaurar-producto]',
 'productos.alias':'[data-g=vincular],[data-g=descartar],[data-g=restaurar]','productos.detectar':'[data-g=detectar]',
 'precios.mensaje':'#pm-panel,#pm-pedido,#pm-ver,[data-pm-add]','precios.copiar':'#pm-copiar','precios.editar':'[data-pe=save]','precios.historial':'[data-pe=history]',
 'whatsapp.leer':'[data-wa=chat]','whatsapp.vincular':'[data-wa=vincular]','whatsapp.reclamo':'[data-wa=reclamo-guardar]',
 'admin.clientes':'[data-ficha-nombre]','admin.pin':'#adm-pasillo form','admin.kiosco':'#pasilloKiosco',
 'admin.historial_editar':'[data-adm=his-reabrir],#adm-ped-guardar,[data-adm=ayer]',
 'camara.configurar':'#avisos-frente details',
 'pagos.editar':'[data-pgv=editar]','pagos.config':'[data-pgv=config]','pagos.crear':'[data-pgv=nuevo]',
 'pagos.eliminar':'[data-pgv=eliminar]','pagos.restaurar':'[data-pgv=restaurar]','pagos.transferir':'[data-pgv=transferir]','pagos.reabrir':'[data-pgv=reabrir]',
 'notas.avisos':'#notas-bell,.gestion-oficina #notas-bell','notas.crear':'[data-g=nueva-nota]','notas.edicion':'[data-g=editar-nota]',
 'notas.resolver':'[data-g=estado-nota][data-state=resuelta]','notas.archivar':'[data-g=estado-nota][data-state=archivada]','notas.reabrir':'[data-g=estado-nota][data-state=pendiente]',
 'llegadas.fijas':'[data-cp=fijos]','llegadas.editor':'[data-cp=editar]','llegadas.crear':'[data-cp=nuevo]',
 'llegadas.eliminar':'.cp-dialog [data-eliminar]','llegadas.restaurar':'[data-cp=deshacer]',
 'llegadas.recibir':'[data-cp=recibido][aria-pressed=false]','llegadas.pendiente':'[data-cp=recibido][aria-pressed=true]'
};
const estilo=document.createElement('style');
document.head.append(estilo);
function aplicarControles(){
 const css=[];
 for(const [clave,selector] of Object.entries(controles)){
   if(clave==='notas.avisos'&&(reglas['menu.alertas']===true||reglas['menu.mensajes']===true||reglas['menu.tareas']===true))continue; // la campanita también avisa las tareas, los vencimientos y quién espera en WhatsApp
   if(reglas[clave]===false)css.push('html body :is('+selector+'){display:none!important}');
 }
 estilo.textContent=css.join('\n');
}

  const el=(tag,text,attrs={})=>{
    const n=document.createElement(tag);
    if(text!==null)n.textContent=text;
    Object.assign(n,attrs);return n;
  };
  const accion=(texto,fn)=>{
    const n=el('button',texto,{type:'button',className:'adm-btn'});n.onclick=fn;return n;
  };
  const tabKey=t=>t==='whatsapp'&&Object.hasOwn(reglas,'precios.consultar')?'precios.consultar':'menu.'+t;
  let reglas={}, identidad=null, carga=0, datos, modo, elegido;
  const ajustesAdmin=['productos','clientes','historial','auditoria','pasillo'];
  const seccionesAdmin=[...ajustesAdmin,'precios'];
  function accesoPanel(s){
    if(!state.pin||identidad!==state.who)return false;
    if(s==='bonificaciones')return accionPanel('admin.bonificaciones');
    if(s==='puestos')return window.PuestosMarcial.permitido();
    if(!seccionesAdmin.includes(s))return false;
    return reglas._panel_v2===true ? reglas['admin.'+s]===true :
      !!window.GestionUI?.admin() && reglas['admin.'+s]!==false;
  }
  // La pantalla y la ficha del usuario comparten los mismos requisitos.
  const requisitos={
    'clientes.crear':['admin.clientes'],'clientes.editar':['admin.clientes'],
    'clientes.nombre':['clientes.editar'],'clientes.direccion':['clientes.editar'],'clientes.observaciones':['clientes.editar'],
    'clientes.baja':['admin.clientes'],'clientes.restaurar':['admin.clientes'],'clientes.fusion':['admin.clientes'],
    'clientes.vendedor':['clientes.editar'],'clientes.historial':['admin.clientes'],
    'clientes.bonif':['admin.bonificaciones'],
    'productos.crear':['admin.productos'],'productos.editar':['admin.productos'],
    'productos.eliminar':['admin.productos'],'productos.restaurar':['admin.productos'],
    'productos.alias':['admin.productos'],'productos.detectar':['admin.productos'],
    'productos.nombre':['productos.editar'],'productos.medidas':['productos.editar'],
    'productos.caja':['productos.editar'],'productos.feteado':['productos.editar'],'productos.activar':['productos.editar'],
    'productos.preparacion':['admin.productos'],'admin.historial_editar':['admin.historial']
  };
  function faltaPanel(k,leer){
    for(const padre of requisitos[k]||[]){
      if(leer(padre)===false)return padre;
      const superior=faltaPanel(padre,leer);if(superior)return superior;
    }
    return '';
  }
  function accionPanel(k){
    if(!state.pin||identidad!==state.who)return false;
    const leer=key=>seccionesAdmin.some(s=>'admin.'+s===key)?accesoPanel(key.slice(6)):
      reglas._acciones_v3===true ? reglas[key]===true : !!window.GestionUI?.admin()&&reglas[key]!==false;
    return leer(k)&&!faltaPanel(k,leer);
  }
  window.PuestosMarcial={
    accionPanel,
    seccion:accesoPanel,
    envio:()=>identidad===state.who && !!state.pin && reglas._panel_v2===true && reglas['reparto.enviar']===true && reglas['menu.pedidos']!==false,
    permitido:()=>!!state.pin && identidad===state.who && (reglas['puestos.administrar']===true || (reglas['admin.puestos_ver']===true && (reglas._panel_v2===true||!!window.GestionUI?.admin()))),
    valor:k=>reglas[k],
    // Las reglas v4 ya llegan con los requisitos aplicados por el servidor.
    accion:k=>!!state.pin && identidad===state.who && reglas[k]===true,
    abrir,
    visibleTab:t=>identidad===state.who && state.pin ? reglas['menu.'+t] : undefined,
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
    if(error)throw Error(error.message);
    return data;
  }
  function coincideUsuario(usuarios,args){
    const u=usuarios.find(x=>x.id===args.p_id);
    if(!u || u.puesto!==args.p_puesto || !u.excepciones)return false;
    return Object.keys(u.excepciones).length===Object.keys(args.p_reglas).length &&
      Object.entries(args.p_reglas).every(([k,v])=>u.excepciones[k]===v);
  }
  function aplicar(reglasNuevas){
    const enviaba=window.PuestosMarcial.envio();
    const anterior=reglas;
    reglas=reglasNuevas;window.dispatchEvent(new Event('marcial-permisos'));
    const llave=document.getElementById('adminBtn');
    if(llave)llave.dataset.acceso=[...ajustesAdmin,'puestos'].some(accesoPanel)?'si':'no';
    const afectado=Object.keys({...anterior,...reglas}).some(k=>
      /^(admin\.|puestos\.|precios\.|clientes\.|productos\.|seguimiento\.|_panel|_acciones)/.test(k)&&anterior[k]!==reglas[k]);
    if(afectado){
      document.getElementById('eq-dialog')?.close();
      if(window.AdminUI?.abierto())window.AdminUI.cerrar();
      document.querySelector?.('#gestion-modal[data-catalogo]')?.remove();
      window.GestionUI?.invalidarCatalogo?.();
    }
    boton.hidden=!window.PuestosMarcial.permitido();
    aplicarControles();
    for(const sec of ajustesAdmin){
      const tab=document.getElementById('adm-tab-'+sec);
      if(tab){
        tab.hidden=!accesoPanel(sec);
        if(tab.hidden&&tab.getAttribute('aria-selected')==='true')document.getElementById('adminPanel')?.classList.remove('open');
      }
    }
    const mateo=document.getElementById('rv-mateo-nav');
    if(mateo)mateo.dataset.puestoVisible=(reglas['menu.pedidos']===false||reglas['menu.reparto']===false)?'no':'si';
    if(boton.hidden){panel.replaceChildren();if(!panel.hidden)document.getElementById('adminPanel')?.classList.remove('open');}
    document.querySelectorAll('#pcNav [data-tab],#bottomNav [data-tab]').forEach(b=>{
      const valor=reglas[tabKey(b.dataset.tab)];
      if(valor===undefined)delete b.dataset.puestoVisible;
      else b.dataset.puestoVisible=valor?'si':'no';
    });
    const cambia=k=>anterior[k]!==reglas[k];
    const moduloCambia=m=>cambia('menu.'+m)||Object.keys({...anterior,...reglas}).some(k=>k.startsWith(m+'.')&&cambia(k));
    if(moduloCambia('notas')||cambia('puestos.administrar'))window.GestionUI?.actualizarPermisos?.();
    if(moduloCambia('pagos'))window.ProveedoresPagos?.actualizarPermisos?.();
    if(cambia('menu.bitacora'))window.Bitacora?.iniciar();
    if(cambia('menu.stock')||cambia('puestos.administrar'))window.StockUI?.actualizarPermisos?.();
    document.body.classList.toggle('precios-delegados',reglas[tabKey('whatsapp')]===true);
    const cambiaRemito=cambia('pedido.remito')||cambia('pedido.desmarcar_remito')||cambia('_permisos_v4');
    const cambiaPlan=['reparto.enviar','menu.reparto','mapa.guardar','_panel_v2'].some(cambia);
    if((cambiaRemito||cambiaPlan||enviaba!==window.PuestosMarcial.envio())&&state.pin&&typeof activeTab!=='undefined'&&activeTab==='pedidos'){
      window.RepartoVivo?.navegacion();
      if(typeof renderPedidos==='function')renderPedidos();
    }
    if(state.pin && typeof activeTab!=='undefined' && activeTab==='reparto'){
      const cambioReparto=Object.keys({...anterior,...reglas}).some(k=>k.startsWith('reparto.')&&cambia(k));
      if(cambiaRemito||cambioReparto)window.RepartoVivo?.refrescar();
      if(['reparto.ruta','reparto.llegar','reparto.entregar','reparto.cobrar','reparto.foto'].some(cambia)){
        window.ViajesMarcial?.actualizarPermisos?.();
      }
    }
    if(anterior._permisos_v4 && ['mapa.entregas','mapa.operar_entregas','reparto.mi_ruta','menu.mapa','reparto.ruta'].some(cambia))window.RutaRepartidor?.cerrar?.();
    window.RepartoMapa?.acceso(true);
    if(reglas['seguimiento.ficha']===false)document.getElementById('clModal')?.classList.remove('open');
    window.CalendarioProveedores?.iniciar();
    if(typeof activeTab!=='undefined' && state.pin){
      const delegado=['mapa','llegadas','comprobantes'].includes(activeTab);
      const sinAcceso=delegado && !(activeTab==='mapa'?window.RepartoMapa?.puede():
        activeTab==='llegadas'?window.CalendarioProveedores?.permitido():window.Comprobantes?.permitido());
      const sinReparto=activeTab==='reparto' && state.who==='Juan Marcos' && reglas['menu.reparto']!==true;
      if(sinReparto || sinAcceso || reglas[tabKey(activeTab)]===false || activeTab==='sin-acceso')setTab('pedidos');
    }
  }
  // Los permisos cambian pocas veces: se revisan al entrar, al guardar un puesto
  // y cada 5 minutos. La base los controla igual en cada operación.
  const CADA_MS=300000, AL_VOLVER_MS=60000;
  let ultima=-Infinity, enCurso=0;
  function revisar(edad){
    if(document.hidden)return;
    const id=typeof state==='undefined' || !state.pin ? null : state.who;
    if(id===identidad && (!id || enCurso || performance.now()-ultima<edad))return;
    actualizar();
  }
  async function actualizar(){
    const id=typeof state==='undefined' || !state.pin ? null : state.who;
    const numero=++carga;
    if(id!==identidad){identidad=id;datos=null;aplicar({});}
    if(!id){ultima=-Infinity;return;}
    enCurso=numero;
    try{
      const nuevas=await rpc('marcial_mi_puesto');
      if(numero===carga&&state.who===id&&nuevas?._baja){
        await volverALogin_('Esta cuenta fue dada de baja.');
        location.reload();return false;
      }
      if(numero!==carga || !state.pin || state.who!==id)return false;
      if(!nuevas || Array.isArray(nuevas) || typeof nuevas!=='object')return false;
      ultima=performance.now();
      if(JSON.stringify(reglas)!==JSON.stringify(nuevas))aplicar(nuevas);
      return true;
    }catch{ultima=-Infinity; /* Conservar las restricciones vigentes si se corta la conexión y reintentar en la próxima vuelta. */ }
    finally{if(enCurso===numero)enCurso=0;}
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

  const categorias=[
    ['Asistente Marcial','users','asistente'],
    ['Mapa','map-pin','menu.mapa mapa'],
    ['Pedidos','shopping-cart','menu.pedidos menu.cargar pedido pedidos renglones'],
    ['Reparto','truck','menu.reparto reparto'],
    ['Precios','tag','precios admin.precios admin.bonificaciones clientes.bonif'],
    ['Clientes','users','menu.clientes menu.mensajes seguimiento clientes'],
    ['Comprobantes','file-text','menu.comprobantes comprobantes'],
    ['Feteo','scissors','menu.feteo feteo'],
    ['Ventas y retiros','hand-coins','menu.retiros retiros'],
    ['Compras','receipt-text','menu.compras compras'],
    ['Vencimientos','calendar-clock','menu.vencimientos'],
    ['Alertas','triangle-alert','menu.alertas'],
    ['Tareas','clipboard-list','menu.tareas tareas'],
    ['Llegadas','calendar-days','menu.llegadas llegadas'],
    ['Pagos','wallet','menu.pagos pagos'],
    ['Bitácora','clock','menu.bitacora bitacora'],
    ['Stock','boxes','menu.stock stock'],
    ['Productos','package','productos'],
    ['WhatsApp','message-circle','menu.whatsapp whatsapp'],
    ['Notas','notebook-pen','menu.notas notas'],
    ['Avisos de FRENTE','bell','menu.camara camara'],
    ['Administración','settings','admin puestos']
  ];
  const dependencias={
   'reparto.enviar':'menu.pedidos','mapa.destinos':'mapa.ubicaciones','mapa.ubicar':'mapa.ubicaciones','mapa.corregir':'mapa.ubicaciones',
   'mapa.cambiar_direccion':'mapa.ubicaciones','mapa.ruta':'mapa.ver_todos','mapa.guardar':'mapa.ruta',
   'mapa.optimizar':'mapa.orden','mapa.operar_entregas':'mapa.entregas','mapa.agregar':'mapa.ruta','mapa.extra':'mapa.agregar','mapa.limpiar':'mapa.quitar',
   'mapa.quitar':'mapa.ruta','mapa.orden':'mapa.ruta','mapa.descartar':'mapa.ruta',
   'comprobantes.revisar':'comprobantes.historial','comprobantes.restaurar':'comprobantes.papelera',
   'reparto.entregar':'reparto.ruta','reparto.deshacer':'reparto.ruta','reparto.cobrar':'reparto.ruta',
   'menu.mensajes':'menu.clientes','feteo.tiempos':'menu.feteo','retiros.anular':'menu.retiros','compras.controlar':'menu.compras','tareas.dar':'menu.tareas','precios.editar':'admin.precios','precios.historial':'admin.precios','admin.pin':'admin.pasillo',
   'admin.historial_editar':'admin.historial','clientes.bonif':'admin.bonificaciones',
   'pedido.fijo_crear':'pedido.fijos','pedido.fijo_editar':'pedido.fijos','pedido.fijo_quitar':'pedido.fijos'
  };
  const normalizar=v=>String(v||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
  const critico=k=>!!datos.detalle?.[k]?.sensible;
  let seccion='Mapa',descartar=null;
  function revisarCambios(cambios,destino){
    return new Promise(resolve=>{
      const dlg=el('dialog',null,{className:'per-confirmacion'});
      dlg.setAttribute('aria-label','Confirmar permisos sensibles');
      const paso=el('small','PERMISOS SENSIBLES · 1 DE 2'),titulo=el('h2','Revisá el alcance'),lista=el('ul',null);
      for(const c of cambios)lista.append(el('li',c.titulo+' · '+(c.valor===null?'Heredar':c.valor?'Permitir':'Bloquear')));
      const pie=el('div',null,{className:'per-confirmar-pie'});
      const seguir=accion('Revisé los cambios',()=>{
        paso.textContent='PERMISOS SENSIBLES · 2 DE 2';titulo.textContent='Confirmá el cambio';
        const campo=el('input',null,{placeholder:'CONFIRMAR',autocomplete:'off'});
        const label=el('label','Escribí CONFIRMAR para guardar los cambios en '+destino+'.');
        label.append(campo);pie.before(label);
        seguir.textContent='Confirmar y guardar';seguir.disabled=true;
        campo.oninput=()=>seguir.disabled=campo.value!=='CONFIRMAR';
        seguir.onclick=()=>{if(campo.value==='CONFIRMAR')dlg.close('si')};campo.focus();
      });
      seguir.classList.add('per-peligro');
      const cancelar=accion('Cancelar',()=>dlg.close());pie.append(cancelar,seguir);
      if(cambios.some(c=>c.clave==='asistente.usar'&&c.valor===true))lista.append(el('li','Incluye consultas de clientes, precios e importes disponibles aunque esos módulos estén bloqueados. No habilita cambios ni envíos.'));
      dlg.append(paso,titulo,el('p',destino),lista,pie);
      dlg.onclose=()=>{dlg.remove();resolve(dlg.returnValue==='si')};
      dlg.addEventListener('keydown',e=>e.stopPropagation());
      document.body.append(dlg);dlg.showModal();cancelar.focus();
    });
  }
  const permisosEquipo={
    alta:'puestos.alta_usuario',
    usuario:'puestos.baja_usuario',
    puesto:'puestos.eliminar_puesto'
  };
  function puedeGestionarEquipo(tipo){
    return PuestosMarcial.accion('puestos.administrar') && PuestosMarcial.accion(permisosEquipo[tipo]);
  }
  function gestionarEquipo(accionEquipo,ficha,miembros){
    if(!puedeGestionarEquipo(accionEquipo))return;
    const alta=accionEquipo==='alta',persona=accionEquipo==='usuario';
    const dlg=el('dialog',null);dlg.id='eq-dialog';dlg.setAttribute('aria-labelledby','eq-titulo');
    const form=el('form',null),titulo=el('h2',alta?'Nuevo usuario':persona?'Eliminar usuario':'Eliminar puesto');
    titulo.id='eq-titulo';form.append(titulo);
    const problema=alta?'':persona
      ?ficha.nombre===identidad?'No podés eliminar tu propia cuenta.':''
      :miembros.length?'Reasigná primero a '+miembros.map(u=>u.nombre).join(', ')+'.':'';
    const aviso=el('p',problema||(alta?'La cuenta recibirá los permisos del puesto. Usá un PIN exclusivo de seis números.':
      persona?'Se bloqueará el ingreso de '+ficha.nombre+'. Sus pedidos y registros seguirán disponibles.':
      'Se eliminará el puesto «'+ficha.nombre+'». Esta acción es permanente.'));
    form.append(aviso);
    const campo=(label,input)=>{const l=el('label',label);l.append(input);form.append(l);return input;};
    let nombre,rol,pin,repetir;
    if(alta){
      nombre=campo('Nombre de ingreso',el('input',null,{required:true,autocomplete:'off',maxLength:40,minLength:2}));
      rol=campo('Puesto',selector([['','Elegí un puesto'],...datos.puestos.map(p=>[p.id,p.nombre])],'',()=>{}));rol.required=true;
      const secreto=()=>el('input',null,{type:'password',inputMode:'numeric',required:true,pattern:'[0-9]{6}',maxLength:6,autocomplete:'new-password'});
      pin=campo('PIN de 6 números',secreto());repetir=campo('Repetir PIN',secreto());
    }else if(!problema){
      nombre=campo('Escribí «'+ficha.nombre+'» para confirmar',el('input',null,{required:true,autocomplete:'off'}));
    }
    const error=el('div','');error.setAttribute('role','alert');
    const pie=el('footer',null),cancelar=accion(problema?'Volver':'Cancelar',()=>dlg.close());
    cancelar.className='adm-btn';
    const aceptar=el('button',alta?'Crear usuario':'Eliminar',{type:'submit',className:'adm-btn '+(alta?'primario':'eq-rojo')});
    pie.append(cancelar);if(!problema)pie.append(aceptar);
    form.append(error,pie);dlg.append(form);
    const autor=identidad,version=datos.version;
    let enviando=false;
    dlg.oncancel=e=>{if(enviando)e.preventDefault()};
    dlg.onclose=()=>dlg.remove();
    form.onsubmit=async e=>{
      e.preventDefault();
      if(problema||enviando||autor!==identidad||!puedeGestionarEquipo(accionEquipo))return;
      const texto=nombre.value.trim();
      if(alta&&pin.value!==repetir.value){error.textContent='Los PIN no coinciden.';return;}
      if(!alta&&texto!==ficha.nombre){error.textContent='El nombre no coincide.';return;}
      if(!confirm(alta?'¿Crear la cuenta de '+texto+' con el puesto '+rol.selectedOptions[0].textContent+'?':'¿Confirmás la eliminación de '+texto+'?'))return;
      enviando=true;form.inert=true;aceptar.textContent='Guardando…';
      try{
        const {data}=await sb.auth.getSession();
        if(!data.session||autor!==identidad||!puedeGestionarEquipo(accionEquipo))throw Error('Revisá tu sesión y los permisos.');
        const r=await fetch(LOGIN_URL.replace(/login$/,'equipo-marcial'),{
          method:'POST',headers:{apikey:SB_ANON,Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},
          body:JSON.stringify({accion:accionEquipo,version,nombre:texto,confirmacion:texto,id:alta?undefined:ficha.id,puesto:rol?.value,pin:pin?.value})
        });
        const resp=await r.json();
        if(!resp.ok)throw Error(resp.error||'No se pudo guardar. Actualizá el panel.');
        dlg.close();
        await InicioMarcial.directorio();
        if(identidad!==autor||panel.hidden)return;
        const actualizado=await rpc('marcial_panel_puestos');
        if(identidad!==autor||panel.hidden)return;
        datos=actualizado;
        elegido=(modo==='usuario'?datos.usuarios.find(u=>u.nombre===(alta?texto:identidad))||datos.usuarios[0]:datos.puestos[0]).id;
        pintar();
        const avisoPanel=panel.querySelector('.per-aviso');
        if(avisoPanel)avisoPanel.textContent=resp.aviso||(alta?'Usuario creado.':persona?'Usuario dado de baja.':'Puesto eliminado.');
      }catch(err){
        if(dlg.open)error.textContent=err.message;else mostrarError(Error('Cambio registrado. Volvé a abrir Permisos para actualizar.'));
      }finally{
        enviando=false;form.inert=false;aceptar.textContent=alta?'Crear usuario':'Eliminar';
      }
    };
    panel.append(dlg);dlg.showModal();(alta?nombre:cancelar).focus();
  }
  function pintar(copia){
    const persona=modo==='usuario',filas=persona?datos.usuarios:datos.puestos;
    const ficha=filas.find(x=>x.id===elegido);
    const nuevo=!persona&&!ficha;
    const inicial=persona?ficha.excepciones:ficha?.reglas;
    const reglasForm={...(copia?.reglas||inicial)};
    if(nuevo&&!copia)for(const k of Object.keys(datos.catalogo))if(k!=='asistente.usar')reglasForm[k]=false;
    let puestoId=persona?ficha.puesto:null, filtro='todo',ocupado=false;
    const soloLectura=!reglas['puestos.administrar'];
    const miembros=datos.usuarios.filter(u=>u.puesto===elegido);
    const cambios=()=>Object.keys(datos.catalogo).filter(k=>reglasForm[k]!==inicial?.[k]);
    panel.replaceChildren();aviso.textContent='';aviso.className='per-aviso';
    const cab=el('div',null,{className:'per-cab'}),segmento=el('div',null,{className:'per-segmento'});
    const barra=el('div',null,{className:'per-barra'});
    const nombre=el('input',null,{value:copia?copia.nombre+' (copia)':ficha?.nombre||'',required:true,maxLength:80});
    const modificado=()=>nuevo||cambios().length>0||(persona?puestoId!==ficha.puesto:nombre.value.trim()!==ficha.nombre);
    descartar=()=>!ocupado&&(!modificado()||confirm('Hay cambios sin guardar. ¿Querés descartarlos?'));
    const navegar=fn=>()=>{if(descartar())fn()};
    for(const [tipo,titulo] of [['puesto','Puestos'],['usuario','Usuarios']]){
      const b=accion(titulo,()=>{if(modo===tipo||!descartar())return;
        elegido=persona?puestoId||datos.puestos[0].id:(miembros[0]||datos.usuarios[0]).id;
        modo=tipo;pintar();});
      b.setAttribute('aria-pressed',String(modo===tipo));segmento.append(b);
    }
    const lista=selector(filas.map(x=>[x.id,x.nombre]),elegido||'',v=>{
      if(!descartar()){lista.value=elegido||'';return}elegido=v;pintar();
    });
    lista.setAttribute('aria-label',persona?'Usuario':'Puesto');barra.append(lista);
    if(!persona&&!soloLectura){
      if(ficha)barra.append(accion('Duplicar',navegar(()=>{elegido=null;pintar(ficha)})));
      barra.append(accion('Nuevo puesto',navegar(()=>{elegido=null;pintar()})));
    }
    if(!soloLectura){
      const gestionar=(texto,tipo,clase)=>{
        if(!puedeGestionarEquipo(tipo))return;
        const b=accion(texto,()=>{if(!ocupado&&(!modificado()||!descartar||descartar()))gestionarEquipo(tipo,ficha,miembros);});
        b.className=clase;barra.append(b);
      };
      if(persona)gestionar('Nuevo usuario','alta','eq-alta');
      if(ficha)gestionar(persona?'Eliminar usuario':'Eliminar puesto',modo,'eq-baja');
    }
    cab.append(segmento,barra);
    const form=el('form',null),info=el('div',null,{className:'per-info'}),resumen=el('div',null);
    const destino=persona?ficha.nombre:(nuevo?'Nuevo puesto':ficha.nombre);
    resumen.append(el('strong',destino),el('small',persona?'Las excepciones individuales prevalecen sobre el puesto.':
      miembros.length?'Afecta a '+miembros.map(u=>u.nombre).join(', ')+'. Revisá excepciones y límites en Usuarios.':'Sin usuarios asignados'));
    const etiqueta=el('label',persona?'Puesto asignado ':'Nombre del puesto ');
    if(persona){
      const asignado=selector(datos.puestos.map(p=>[p.id,p.nombre]),puestoId||'',v=>{puestoId=v||null;actualizarFilas()});
      asignado.disabled=soloLectura;etiqueta.append(asignado);
    }else{nombre.disabled=soloLectura;nombre.oninput=()=>actualizarFilas();etiqueta.append(nombre)}
    info.append(resumen,etiqueta);
    const busqueda=el('div',null,{className:'per-busqueda'});
    const buscar=el('input',null,{type:'search',placeholder:'Buscar módulo o permiso'});
    buscar.setAttribute('aria-label',buscar.placeholder);buscar.onkeydown=e=>{if(e.key==='Enter')e.preventDefault()};
    const filtroSelect=selector([['todo','Todos los permisos'],['limitados','Con requisitos pendientes'],['activos','Permitidos'],['bloqueados','Bloqueados'],['riesgo','Sensibles'],['propio',persona?'Excepciones':'Personalizados'],['cambios','Cambios sin guardar']],filtro,v=>{filtro=v;actualizarFilas()});
    filtroSelect.setAttribute('aria-label','Filtrar permisos');
    const limitados=accion('',()=>{
      buscar.value='';filtro=filtroSelect.value=filtro==='limitados'?'todo':'limitados';
      actualizarFilas();grupos.scrollTop=0;
    });
    limitados.className='per-ver-limites';
    busqueda.append(buscar,filtroSelect,limitados);
    const cuerpo=el('div',null,{className:'per-cuerpo'}),menu=el('div',null,{className:'per-menu'}),grupos=el('div',null,{className:'per-grupos'});
    const pie=el('div',null,{className:'per-pie'}),guardar=el('button','Guardar cambios',{type:'submit',className:'adm-btn primario'});
    const contador=el('span',''),deshacer=accion('Descartar',()=>{if(!ocupado){if(nuevo)elegido=datos.puestos[0].id;pintar()}});
    guardar.hidden=deshacer.hidden=soloLectura;pie.append(aviso,contador,deshacer,guardar);
    cuerpo.append(menu,grupos);form.append(info,busqueda,cuerpo,pie);panel.append(cab,form);
    const sinResultados=el('p','No hay coincidencias. Probá con otro nombre.',{className:'per-vacio',hidden:true});
    const controles=[],items=[],catalogo=datos.catalogo;
    const resolver=(k,u)=>{
      const p=persona?datos.puestos.find(p=>p.id===puestoId)?.reglas:reglasForm;
      if(k==='asistente.usar')return persona&&reglasForm[k]===true;
      const valor=reglasForm[k]??p?.[k];
      if(valor!==undefined)return valor;
      const base=datos.detalle?.[k]?.base;
      if(base==='panel_original')return u?!!u.admin:undefined;
      if(base==='envio_original')return u?['Oscar','Thiago','Joaquin'].includes(u.nombre)&&resolver('reparto.mover',u)===true:undefined;
      if(base==='todos')return true;
      if(base==='ruta')return u?['Oscar','Thiago','Joaquin'].includes(u.nombre):undefined;
      if(base==='admin')return u?u.admin&&resolver('puestos.administrar',u):undefined;
      if(base)return resolver(base,u);
      if(k==='precios.consultar')return u?.acceso?.iniciales?.[k]??false;
      if(!u||!k.startsWith('menu.'))return undefined;
      return resolverInicial(k,u);
    };
    function resolverInicial(k,u){
      if(Object.hasOwn(u.acceso?.iniciales||{},k))return u.acceso.iniciales[k];
      const quien=u.nombre;
      if(k==='menu.comprobantes')return u.admin;
      if(k==='menu.mapa'||k==='menu.pagos')return ['Oscar','Joaquin','Thiago'].includes(quien);
      if(k==='menu.llegadas'||k==='menu.notas')return ['Oscar','Joaquin','Thiago','PASILLO'].includes(quien);
      if(k==='menu.bitacora')return ['Oscar','Joaquin','Juan Marcos'].includes(quien);
      if(['menu.feteo','menu.retiros','menu.compras','menu.vencimientos','menu.alertas','menu.tareas','menu.mensajes'].includes(k))return false;
      if(k==='menu.reparto')return quien!=='Juan Marcos';
      if(k==='menu.stock')return ['Oscar','Joaquin','Juan Marcos','PASILLO'].includes(quien);
      if(['menu.clientes','menu.whatsapp'].includes(k))return ['Oscar','Joaquin','Juan Marcos','Charly','PASILLO','Thiago'].includes(quien)&&!(k==='menu.whatsapp'&&quien==='Thiago');
      return k!=='menu.cargar'||quien!=='Mateo';
    };
    function valor(k){
      if(persona)return resolver(k,ficha);
      if(!miembros.length)return resolver(k,null);
      const valores=new Set(miembros.map(u=>resolver(k,u)));
      return valores.size===1?[...valores][0]:undefined;
    }
    // Las hojas históricas solo se consultan o copian. Conservar las reglas
    // originales en puestos y excepciones al guardar los demás cambios.
    const retiradas=new Set(['pedido.hoja','reparto.hoja_guardar','reparto.hoja_eliminar','camara.mover','camara.elegir']);
    const claves=Object.keys(catalogo).filter(k=>!retiradas.has(k)&&(persona||k!=='asistente.usar'));
    const padres=key=>datos.requisitos?.[key]||requisitos[key]||(dependencias[key]?[dependencias[key]]:[]);
    const tipo=k=>categorias.find(([_,__,pat])=>pat.split(' ').some(p=>k===p||k.split('.')[0]===p))?.[0]||'Otros';
    // Los módulos con un segundo control propio no se habilitan con el menú.
    function limite(k,u){
      if(!u||!datos.detalle)return '';
      if(u.acceso)return u.acceso.bloqueos?.[k]||'';
      if(datos.requisitos && (datos.requisitos[k]||['pedido.remito','pedido.desmarcar_remito','pedidos.vaciar_papelera','reparto.enviar','reparto.retiros','reparto.ver_foto','bitacora.diaria','bitacora.semanal'].includes(k)))return '';
      const quien=u.nombre;
      if(k==='admin.puestos_ver'&&datos.detalle?.['admin.clientes']?.base==='panel_original')return '';
      if(tipo(k)==='Precios')return '';
      if(['panel_original','envio_original'].includes(datos.detalle[k]?.base))return '';
      if(datos.detalle?.['productos.preparacion']&&Object.hasOwn(requisitos,k))return '';
      if(!datos.detalle?.['productos.preparacion']&&!u.admin&&/^(clientes\.(baja|restaurar|fusion|bonif|historial))$/.test(k))return 'Actualización de permisos pendiente';
      if(!u.admin&&(/^(admin\.|puestos\.|productos\.|precios\.(editar|historial))/.test(k)||['pedido.remito','pedido.desmarcar_remito','pedidos.vaciar_papelera'].includes(k)||(k.startsWith('stock.')&&k!=='stock.monitor')))return 'Requiere cuenta administradora';
      if(k.startsWith('bitacora.')&&!['bitacora.fichar','bitacora.pausa','bitacora.horarios','bitacora.dia'].includes(k)&&quien!=='Joaquin')return 'Requiere supervisión en Bitácora';
      if(['reparto.enviar','reparto.retirar'].includes(k)&&!['Oscar','Joaquin','Thiago','PASILLO'].includes(quien))return 'Requiere acceso de despacho';
      if(k==='menu.reparto')return '';
      if(!datos.requisitos&&quien==='Juan Marcos'&&k.startsWith('reparto.'))return 'Reparto disponible solo para consulta';
      if(k==='menu.cargar'&&quien==='Mateo')return 'Requiere perfil de carga';
      return '';
    }
    const secciones=[...categorias,['Otros','settings','']].filter(([t])=>claves.some(k=>tipo(k)===t));
    if(!secciones.some(([t])=>seccion===t))seccion=secciones[0]?.[0];
    for(const [titulo,icono] of secciones){
      const grupo=el('section',null,{className:'per-grupo'}),cabecera=el('div',null,{className:'per-titulo'});
      const n=el('small','');cabecera.append(el('h3',titulo),n);grupo.append(cabecera);
      const b=accion('',()=>{seccion=titulo;buscar.value='';filtro='todo';filtroSelect.value=filtro;actualizarFilas();grupos.scrollTop=0});
      const badge=el('span','');b.innerHTML=mIco(icono,'ico-sm');b.append(el('span',titulo),badge);menu.append(b);
      const filas=[];
      const ordenPrecios=['precios.consultar','precios.mensaje','precios.copiar','admin.precios','precios.editar','precios.historial','admin.bonificaciones','clientes.bonif'];
      const orden=k=>titulo==='Precios'?ordenPrecios.indexOf(k):k.startsWith('menu.')?-2:k==='mapa.ubicaciones'?-1:critico(k)?1:0;
      for(const k of claves.filter(k=>tipo(k)===titulo).sort((a,b)=>orden(a)-orden(b)||catalogo[a].localeCompare(catalogo[b],'es'))){
        const fila=el('div',null,{className:'per-fila'+(critico(k)?' per-riesgo':'')});
        fila.dataset.permiso=k;
        const detalle=el('div',null,{className:'per-detalle'}),tituloFila=el('strong',catalogo[k]),origen=el('small','');
        if(critico(k))tituloFila.append(el('em','Sensible'));
        detalle.append(tituloFila,origen);
        const ayuda=datos.detalle?.[k]?.ayuda;
        if(ayuda)detalle.append(el('small',ayuda,{className:'per-ayuda'}));
        const vinculo=el('div',null,{className:'per-requisitos'});
        detalle.append(vinculo);
        const restaurar=accion(persona?'Heredar del puesto':'Usar valor original',()=>{delete reglasForm[k];actualizarFilas();check.focus()});
        restaurar.className='per-heredar';
        const llave=el('label',null,{className:'per-llave'}),check=el('input',null,{type:'checkbox',disabled:soloLectura});
        check.setAttribute('role','switch');check.setAttribute('aria-label',catalogo[k]);
        const estado=el('span','');llave.append(check,estado);
        check.onchange=()=>{
          reglasForm[k]=check.checked;aviso.textContent='';
          if(titulo==='Precios'&&check.checked){
            const visitados=new Set();
            const activar=key=>{
              if(visitados.has(key))return;
              visitados.add(key);
              for(const padre of padres(key)){
                if(!ordenPrecios.includes(padre))continue;
                if(valor(padre)!==true)reglasForm[padre]=true;
                activar(padre);
              }
            };
            activar(k);
          }
          actualizarFilas();
        };
        fila.append(detalle,restaurar,llave);grupo.append(fila);
        const item={fila,k,texto:normalizar([titulo,catalogo[k],ayuda,k].join(' '))};filas.push(item);
        controles.push(()=>{
          const propio=Object.hasOwn(reglasForm,k),v=valor(k);
          check.checked=v===true;check.indeterminate=v===undefined;
          estado.textContent=v===undefined?'Automático':v?'Permitido':'Bloqueado';
          const pendientes=new Set(),visitados=new Set();
          function revisar(key){
            if(visitados.has(key))return;
            visitados.add(key);
            for(const dep of padres(key)){
              if(valor(dep)===false||(persona&&ficha.acceso?.bloqueos?.[dep]))pendientes.add(dep);
              revisar(dep);
            }
          }
          revisar(k);
          const fijo=persona&&ficha.acceso?.bloqueos?.[k];
          const restriccion=persona ? (fijo||(v?limite(k,ficha):'')) : '';
          check.disabled=soloLectura||!!fijo;
          if(fijo){check.checked=check.indeterminate=false;estado.textContent='Restringido';}
          const limitado=!fijo&&v===true&&(!!restriccion||pendientes.size>0);
          if(limitado)estado.textContent='Limitado';
          origen.textContent=(persona?(propio?'Excepción individual':Object.hasOwn(datos.puestos.find(p=>p.id===puestoId)?.reglas||{},k)?'Heredado del puesto':'Valor automático'):(propio?'Configurado en el puesto':'Valor inicial'));
          if(k==='asistente.usar')origen.textContent='Permiso individual · Independiente del puesto';
          fila.classList.toggle('per-incompleto',limitado);
          vinculo.replaceChildren();vinculo.hidden=true;
          if(fijo){
            origen.textContent=fijo;
            fila.classList.add('per-restringido');
          }else if((padres(k).length&&(!v||limitado||padres(k).some(x=>!x.startsWith('menu.'))))||limitado){
            vinculo.hidden=false;
            vinculo.append(el('span',pendientes.size?'Requiere':padres(k).length?'Depende de':'Acceso limitado'));
            for(const dep of (pendientes.size?pendientes:padres(k))){
              const saltar=accion((catalogo[dep]||dep)+' →',()=>{
                buscar.value='';filtro=filtroSelect.value='todo';seccion=tipo(dep);filtrar();
                const destino=grupos.querySelector('[data-permiso="'+dep+'"]');
                destino?.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth'});
                destino?.querySelector('input')?.focus({preventScroll:true});
              });
              saltar.className='per-ir';vinculo.append(saltar);
            }
            if(restriccion&&limitado)vinculo.append(el('span',restriccion));
          }
          item.limitado=limitado;
          restaurar.hidden=k==='asistente.usar'||soloLectura||!!fijo||!propio||(!persona&&k!=='precios.consultar'&&!k.startsWith('menu.')&&!datos.detalle?.[k]?.base);
          fila.classList.toggle('per-pendiente',reglasForm[k]!==inicial?.[k]);item.valor=fijo||limitado?false:v;
        });
      }
      grupos.append(grupo);items.push({b,grupo,filas,n,badge,titulo});
    }
    grupos.append(sinResultados);
    function filtrar(){
      const q=normalizar(buscar.value),general=!!q||filtro!=='todo';let total=0;
      for(const {b,grupo,filas,n,badge,titulo} of items){
        let visibles=0,activos=0;
        for(const {fila,k,valor:v,texto,limitado} of filas){
          fila.hidden=!texto.includes(q)||!({todo:true,limitados:limitado,activos:v===true,bloqueados:v===false&&!limitado,riesgo:critico(k),propio:Object.hasOwn(reglasForm,k),cambios:reglasForm[k]!==inicial?.[k]})[filtro];
          if(!fila.hidden){visibles++;if(v)activos++}
        }
        grupo.hidden=!visibles||(!general&&titulo!==seccion);
        b.setAttribute('aria-pressed',String(!general&&titulo===seccion));badge.textContent=visibles;
        n.textContent=activos+' de '+visibles+' permitidos';
        if(!grupo.hidden)total+=visibles;
      }
      sinResultados.hidden=total!==0;
    }
    function actualizarFilas(){
      controles.forEach(fn=>fn());filtrar();
      const nLim=items.flatMap(i=>i.filas).filter(i=>i.limitado).length;
      limitados.hidden=!nLim&&filtro!=='limitados';
      limitados.setAttribute('aria-pressed',String(filtro==='limitados'));
      limitados.textContent=filtro==='limitados'?'Ver todos':'⚠ '+nLim+(nLim===1?' limitado':' limitados');
      if(persona&&datos.detalle?.['admin.clientes']?.base==='panel_original'){
        const visibles=ajustesAdmin.filter(s=>valor('admin.'+s)===true);
        if(valor('admin.puestos_ver')||ficha.admin&&valor('puestos.administrar'))visibles.push('puestos');
        resumen.querySelector('small').textContent=(visibles.length?'Administración visible · '+visibles.map(s=>({productos:'Productos',clientes:'Clientes',historial:'Historial',auditoria:'Auditoría',pasillo:'PASILLO',puestos:'Puestos'}[s])).join(', '):'Administración oculta · activá una sección en Administración')+
          ' · Planificar desde Pedidos en PC '+(valor('reparto.enviar')&&valor('mapa.guardar')&&valor('menu.pedidos')!==false&&valor('menu.reparto')!==false?'habilitado':'deshabilitado');
      }
      const n=cambios().length;
      contador.textContent=soloLectura?'Solo lectura':n?n+' cambio'+(n===1?'':'s'):modificado()?'Sin guardar':'Sin cambios';
      guardar.disabled=ocupado||!modificado();deshacer.disabled=guardar.disabled;
    }
    buscar.oninput=()=>{filtrar();grupos.scrollTop=0};actualizarFilas();
    form.onsubmit=async e=>{
      e.preventDefault();if(ocupado||soloLectura||!modificado())return;
      if(!persona&&!nombre.value.trim()){nombre.focus();return}
      ocupado=true;guardar.disabled=true;cab.inert=true;cuerpo.inert=true;info.inert=true;deshacer.disabled=true;
      const usuario=identidad;
      try{
        const args={p_version:datos.version,p_tipo:modo,p_id:elegido||null,p_nombre:persona?null:nombre.value.trim(),p_puesto:puestoId,p_reglas:{...reglasForm}};
        if(datos.detalle){
          const rev=await rpc('marcial_revisar_accesos',{p_solicitud:args});
          if(!form.isConnected||boton.hidden||identidad!==usuario||panel.hidden)return;
          if(rev.cambios.length){
            const objetivo=persona?ficha.nombre:nombre.value.trim()+(miembros.length?' · '+miembros.map(u=>u.nombre).join(', '):'');
            if(!await revisarCambios(rev.cambios,objetivo))return;
            args.p_revision=rev.token;args.p_confirmacion='CONFIRMAR';
          }
        }
        if(!form.isConnected||boton.hidden||identidad!==usuario||panel.hidden)return;
        await rpc('marcial_guardar_puesto',args);
        await actualizar();
        if(!panel.hidden&&!boton.hidden&&form.isConnected&&identidad===usuario){
          const actualizado=await rpc('marcial_panel_puestos');
          if(!form.isConnected||boton.hidden||identidad!==usuario)return;
          if(persona&&!coincideUsuario(actualizado.usuarios,args))throw Error('La ficha guardada no coincide con tus cambios. Volvé a abrirla para revisar los permisos.');
          datos=actualizado;if(nuevo)elegido=datos.puestos.find(p=>p.nombre===nombre.value.trim())?.id;
          pintar();aviso.textContent='Cambios guardados.';
        }
      }catch(err){mostrarError(err)}finally{
        ocupado=false;cab.inert=false;cuerpo.inert=false;info.inert=false;if(form.isConnected)actualizarFilas();
      }
    };
  }
  window.addEventListener('focus',()=>revisar(AL_VOLVER_MS));
  window.addEventListener('online',()=>revisar(AL_VOLVER_MS));
  document.addEventListener('visibilitychange',()=>revisar(AL_VOLVER_MS));
  setInterval(()=>revisar(CADA_MS),30000);
  actualizar();
})();
