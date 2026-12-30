(function (yo) {
  'use strict';
  const ENDPOINT = 'https://script.google.com/macros/s/AKfycbxnAHpiGHnLkX5CDKa18bZIMq3ApS-zd0HnYcWggt3eKWvEiLzOZaI6ifM2tvNbqU1WfQ/exec';
  const SHEET = 'https://docs.google.com/spreadsheets/d/1yMz5279kaZgj627z9x4rg0TYqO-HNuFZieT7-eugwgg/edit#gid=2040565669';
  const $ = id => document.getElementById(id);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const norm = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const money = value => value === null ? '—' : value.toLocaleString('es-AR', {style:'currency', currency:'ARS', maximumFractionDigits:2});
  const PAGE_SIZE = 50;
  const fields = ['kilo','unidad','caja'];
  const labels = {kilo:'Precio por kilo',unidad:'Precio por unidad',caja:'Precio por caja'};
  const priceFormat = new Intl.NumberFormat('es-AR', {useGrouping:false,minimumFractionDigits:2,maximumFractionDigits:2});
  const inputValue = value => value === null ? '' : priceFormat.format(value);
  const draftOf = p => p.base?textos(inicio(p)):({kilo:inputValue(p.precios.kilo),unidad:inputValue(p.precios.unidad),caja:inputValue(p.precios.caja),publicar:p.precios.publicar});
  const state = {base:true,items:[], pending:new Map(), statuses:new Map(), publication:new Map(), rows:new Map(),
    query:'', category:'', filter:'todos', page:0, busy:false, loading:false, error:'', saved:'',
    open:false, editing:null, owner:null, email:'', generation:0, visit:0, loaded:0, searchTimer:null, timer:null, checking:false};

  // Hoja 1: tres datos mandan (costo con IVA, margen sobre el costo e IVA) y de ahí salen los seis importes.
  const baseFields=['sinCosto','iva','conCosto','recargo','sinVenta','conVenta'];
  const baseLabels={sinCosto:'Costo sin IVA',iva:'IVA',conCosto:'Costo con IVA',recargo:'Margen',sinVenta:'Precio sin IVA',conVenta:'Precio con IVA'};
  const amount=new Intl.NumberFormat('es-AR',{useGrouping:true,minimumFractionDigits:2,maximumFractionDigits:2});
  const show=n=>Number.isFinite(n)?amount.format(n):'';
  const cents=n=>Math.round((n+Number.EPSILON)*100)/100;
  const conIva=(p,costo)=>p.neto?costo*(1+p.precios.iva/100):costo;
  const inicio=p=>({con:p.precios.costo===null?null:conIva(p,p.precios.costo),recargo:p.precios.recargo??null,iva:p.precios.iva??null,venta:p.precios.venta});
  function textos(m){
    const d=m.iva===null?NaN:1+m.iva/100, venta=m.recargo===null?m.venta:m.con*(1+m.recargo/100);
    return {sinCosto:show(m.con/d),iva:m.iva===null?'':String(m.iva),conCosto:m.con===null?'':show(m.con),
      recargo:m.recargo===null?'':show(m.recargo),sinVenta:show(venta/d),conVenta:venta===null?'':show(venta),m,mal:'',escritos:[]};
  }
  // Acepta 12500, 12500,50, 12.500,50 y 12500.50.
  function leerNumero(raw){
    let t=raw.trim();
    if(t.includes(','))t=t.replace(/\./g,'').replace(',','.');
    else if(/^[1-9]\d{0,2}(\.\d{3})+$/.test(t))t=t.replace(/\./g,'');
    return /^\d+(\.\d{1,2})?$/.test(t)?Number(t):NaN;
  }
  function calcular(p,actual,campo,texto){
    const o=inicio(p), original=textos(o), m={...actual};
    if(campo==='iva'){if(texto)m.iva=Number(texto);return m;}
    const n=leerNumero(texto), d=1+m.iva/100, igual=show(n)===original[campo];
    if(!Number.isFinite(n))throw Error('Usá números con hasta dos decimales.');
    if(campo==='conCosto'||campo==='sinCosto'){
      if(!n||n>1e9)throw Error('Revisá el costo de compra.');
      // Se usa el mismo redondeo que queda en la planilla. Volver al valor original no cuenta como cambio.
      if(igual&&(campo==='conCosto'||m.iva===o.iva))m.con=o.con;
      else{
        const con=campo==='conCosto'?n:n*d;
        m.con=p.neto?Number((con/d).toFixed(4))*d:cents(con);
      }
    }else if(campo==='recargo'){
      if(n>1e5)throw Error('Revisá el margen.');
      m.recargo=igual?o.recargo:n;
    }else{
      if(!(m.con>0))throw Error('Completá el costo de compra.');
      if(n>1e9)throw Error('Revisá el precio.');
      const venta=campo==='conVenta'?n:cents(n*d), previa=m.con*(1+o.recargo/100)/(campo==='conVenta'?1:d);
      if(show(n)===show(previa))m.recargo=o.recargo;
      else if(venta<cents(m.con))throw Error('El precio no puede quedar por debajo del costo.');
      else m.recargo=Number((Math.max(0,venta/m.con-1)*100).toFixed(8));
    }
    return m;
  }
  // Cambia un importe y arrastra los demás. Un texto incompleto no mueve nada.
  function escribir(p,values,campo,texto){
    values[campo]=texto;
    const grupo=['sinCosto','conCosto'].includes(campo)?['sinCosto','conCosto']:campo==='iva'?['iva']:['recargo','sinVenta','conVenta'];
    const escritos=[...values.escritos.filter(k=>!grupo.includes(k)),campo];
    try{Object.assign(values,textos(calcular(p,values.m,campo,texto)),{[campo]:texto,escritos});}
    catch(error){values.mal=error.message;values.escritos=escritos;}
  }
  const bloqueado=(p,campo)=>{
    const b=p.bloqueados||{};
    if(!p.base)return Boolean(b[campo]);
    if(campo==='iva')return Boolean(b.iva);
    return Boolean(campo.endsWith('Costo')?b.costo:b.recargo);
  };
  // La lista se abre bloqueada. El lápiz abre un producto; con cambios sin guardar sigue abierto.
  const puedeEditar=()=>window.PuestosMarcial?.permite('precios.editar')!==false;
  const abierto=index=>state.editing===index||state.pending.has(index);
  const LAPIZ='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4.5L16.5 4a2 2 0 0 1 3 0l.5.5a2 2 0 0 1 0 3L8.5 19 4 20Zm10.5-14 3.5 3.5"/></svg>';
  const CRUZ='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  // El programa de Google anota el correo de la cuenta: en pantalla va el nombre.
  const autor=a=>a&&a===state.email&&yo()||String(a??'').split('@')[0];
  const cuando=u=>{
    const f=new Date(u.en);if(isNaN(f))return '';
    const dia=x=>x.toLocaleDateString('es-AR'), hoy=new Date(), ayer=new Date();ayer.setDate(ayer.getDate()-1);
    const fecha=dia(f)===dia(hoy)?'Hoy':dia(f)===dia(ayer)?'Ayer':f.toLocaleDateString('es-AR',{day:'numeric',month:'numeric',...(f.getFullYear()===hoy.getFullYear()?{}:{year:'2-digit'})});
    return fecha+' '+f.toLocaleTimeString('es-AR',{hour:'2-digit',minute:'2-digit',hour12:false});
  };
  async function api(action, data = {}) {
    const session = await sb.auth.getSession();
    const token = session.data?.session?.access_token;
    if (!token) throw new Error('Tu sesión venció. Volvé a ingresar.');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 55000);
    try {
      // text/plain evita un preflight que Apps Script no ofrece. El servidor verifica el JWT y el permiso.
      const response = await fetch(ENDPOINT, {method:'POST', headers:{'Content-Type':'text/plain;charset=UTF-8'},
        body:JSON.stringify({accion:action, token, ...data}), signal:controller.signal, credentials:'omit', redirect:'follow'});
      if (!response.ok) throw new Error('No se pudo conectar con la lista. Reintentá.');
      let result;
      try { result = await response.json(); }
      catch (_) { throw new Error('El servicio de precios no respondió correctamente. Reintentá.'); }
      if (!result.ok) { const error = new Error(result.mensaje); error.code = result.codigo; throw error; }
      return result.datos;
    } catch (error) {
      if (error.name === 'AbortError' || error instanceof TypeError) {
        throw new Error('No llegó la confirmación. Reintentá el mismo guardado para comprobarlo.');
      }
      throw error;
    } finally { clearTimeout(timeout); }
  }
  function mode(){
    const root=$('adm-precios'), base=state.base;
    root.classList.toggle('pe-base',base);
    root.querySelectorAll('[data-source]').forEach(b=>b.setAttribute('aria-pressed',String((b.dataset.source==='1')===base)));
    const headers=base?['Producto',...baseFields.map(k=>baseLabels[k]),'Último cambio']:['Producto','Kilo','Unidad','Caja / pack','Publicar','Estado'];
    root.querySelector('thead tr').innerHTML=headers.map(h=>'<th scope="col">'+h+'</th>').join('');
    root.querySelectorAll('#pe-filter option').forEach(o=>o.hidden=base&&['publicos','internos'].includes(o.value));
    root.querySelector('.pe-tools a').href=base?SHEET.split('#')[0]+'#gid=0':SHEET;
    root.querySelector('.pe-help').textContent=(puedeEditar()?'Tocá el lápiz de un producto para editarlo. ':'')+(base?'Guardás directamente en Hoja 1, en pesos. El margen es la ganancia sobre el costo, igual que en Dubix. Bonificaciones se sincroniza cada 5 minutos.':'Los importes se calculan en Hoja 1: con el producto abierto, tocá el importe para cambiar costo y margen.');
  }
  function baseInput(p,values,k){
    const label=baseLabels[k]+' · '+p.identidad.nombre;
    if(k!=='iva')return '<div class="pe-number"><span>'+(k==='recargo'?'%':'$')+'</span><input type="text" inputmode="decimal" autocomplete="off" data-pe-field="'+k+'" aria-label="'+esc(label)+'" value="'+esc(values[k])+'"></div>';
    const opciones=[...new Set(['10.5','21',values.iva])].sort((x,y)=>x-y);
    return '<div class="pe-number"><select data-pe-field="iva" aria-label="'+esc(label)+'">'+opciones.map(v=>'<option value="'+v+'"'+(v===values.iva?' selected':'')+(v?'':' disabled')+'>'+(v?v.replace('.',',')+' %':'—')+'</option>').join('')+'</select></div>';
  }
  function baseCells(p,values){
    return baseFields.map(k=>'<td data-label="'+baseLabels[k]+'">'+baseInput(p,values,k)+'<small class="pe-antes" data-antes="'+k+'"></small></td>').join('')+
      '<td class="pe-row-status" data-label="Último cambio"><div><b></b><span></span></div></td>';
  }
  // Actualiza los importes que se movieron sin tocar el que se está escribiendo.
  function pintarBase(caja,p,values,modificado){
    const original=draftOf(p);
    caja.querySelectorAll('[data-pe-field]').forEach(input=>{
      const k=input.dataset.peField, cambio=values[k]!==original[k];
      if(input!==document.activeElement&&input.value!==values[k])input.value=values[k];
      input.parentElement.classList.toggle('pe-calculado',modificado&&cambio&&!values.escritos.includes(k));
      const antes=caja.querySelector('[data-antes="'+k+'"]');
      if(!antes)return;
      const previo=k==='iva'?original.iva.replace('.',',')+' %':original[k];
      antes.textContent=!modificado?'':cambio&&original[k]?'Antes '+previo:k==='recargo'?'Queda igual':'';
    });
  }
  function baseChanges(p,values){
    if(values.mal)throw Error(values.mal);
    const o=inicio(p), m=values.m, patch={};
    if(m.con!==o.con)patch.costo=p.neto?Number((m.con/(1+m.iva/100)).toFixed(4)):m.con;
    if(m.recargo!==o.recargo)patch.recargo=m.recargo;
    if(m.iva!==o.iva)patch.iva=m.iva;
    return patch;
  }
  function batch(){
    if(!state.base||state.busy||state.loading||window.PuestosMarcial?.permite('precios.editar')===false)return;
    if(state.pending.size){state.error='Guardá o descartá los cambios antes del aumento.';feedback();return;}
    const dialog=document.createElement('dialog'),chosen=new Set(), items=state.items, owner=state.owner;
    dialog.className='pe-batch';dialog.setAttribute('aria-label','Aumento masivo');
    dialog.innerHTML='<header><h3>Aumento masivo de costos</h3><button class="adm-btn" aria-label="Cerrar aumento">×</button></header>'+
      '<p>Se conserva el margen de cada producto. Los costos sin IVA se aumentan antes de sumar el impuesto.</p>'+
      '<div class="pe-filters"><input type="search" aria-label="Buscar proveedor o producto" placeholder="Proveedor, producto o código"><select aria-label="Filtrar rubro"></select>'+
      '<label>Aumento % <input inputmode="decimal" placeholder="Ej. 5" aria-label="Aumento porcentual"></label></div>'+
      '<div class="pe-pick"><button class="adm-btn"></button><button class="adm-btn">Quitar selección</button><span></span></div>'+
      '<section></section><p role="status"></p><footer><button class="adm-btn">Volver</button><button class="adm-btn primario">Revisar aumento</button></footer>';
    const [close,all,none,back,next]=dialog.querySelectorAll('button'), [search,rate]=dialog.querySelectorAll('input');
    const category=dialog.querySelector('select'), list=dialog.querySelector('section'), msg=dialog.querySelector('[role=status]');
    search.value=state.query;category.innerHTML=$('pe-category').innerHTML;category.value=state.category;
    let review=false,request=null,sending=false,filtered=[],blocked=false;
    const eligible=p=>!p.motivo&&!p.bloqueados.costo&&p.precios.costo>0;
    const percent=()=>/^\d+(?:[.,]\d{1,2})?$/.test(rate.value.trim())?Number(rate.value.trim().replace(',','.')):0;
    function render(){
      const terms=norm(search.value).split(/\s+/).filter(Boolean),pct=percent();
      const matches=review?[...chosen]:items.filter(p=>(!category.value||category.value===p.identidad.rubro)&&terms.every(t=>(p.search+' '+norm(p.identidad.rubro)).includes(t)));
      filtered=matches.filter(eligible);
      dialog.querySelector('.pe-pick').hidden=review;
      category.hidden=search.hidden=review;rate.disabled=review;
      all.textContent='Seleccionar todos ('+filtered.length+')';all.disabled=!filtered.length;
      none.disabled=!chosen.size;
      dialog.querySelector('.pe-pick span').textContent=(matches.length-filtered.length)+' sin costo o protegidos';
      let invalid=0;
      list.innerHTML=matches.map((p,i)=>{
        const c=p.precios.costo,newCost=Math.round(c*(10000+Math.round(pct*100))/100)/100;
        const valid=newCost>c&&newCost<=1e9;
        if(!valid&&chosen.has(p))invalid++;
        const sale=conIva(p,newCost)*(1+p.precios.recargo/100);
        return '<label>'+ (review?'':'<input type="checkbox" data-i="'+i+'" '+(chosen.has(p)?'checked ':'')+(eligible(p)?'':'disabled')+'>')+
          '<span><b>'+esc(p.identidad.nombre)+'</b><small>'+esc(p.identidad.codigo+' · '+p.identidad.rubro)+' · '+(eligible(p)?'Margen '+inputValue(p.precios.recargo)+' %':'Sin costo o protegido')+'</small></span>'+
          '<span><small>Costo '+(p.neto?'sin':'con')+' IVA</small>'+money(c)+(review?' → <b>'+money(newCost)+'</b>':'')+'</span>'+
          '<span><small>Venta</small>'+money(p.precios.venta)+(review?' → <b>'+money(sale)+'</b>':'')+'</span></label>';
      }).join('')||'<p>Sin coincidencias</p>';
      list.onchange=e=>{const p=matches[e.target.dataset.i];if(p&&eligible(p)){if(e.target.checked)chosen.add(p);else chosen.delete(p);summary();}};
      function summary(){
        msg.textContent=chosen.size+' seleccionados en total'+(review?' · +'+pct+' % en Hoja 1':' · Incluye selecciones de otros filtros.');
        if(review&&invalid)msg.textContent=invalid+' costos quedarían iguales o fuera de rango. Revisá el porcentaje.';
        next.disabled=!chosen.size||pct<=0||pct>1000||review&&!!invalid;
        none.disabled=!chosen.size;
      }
      summary();next.textContent=review?'Confirmar y guardar':'Revisar aumento';
    }
    search.oninput=category.onchange=render;
    rate.oninput=()=>{const n=percent();next.disabled=!chosen.size||n<=0||n>1000;msg.textContent=(!n||n>1000)?'Ingresá un porcentaje de 0,01 a 1000.':chosen.size+' seleccionados en total';};
    all.onclick=()=>{filtered.forEach(p=>chosen.add(p));render();};
    none.onclick=()=>{chosen.clear();render();};
    close.onclick=()=>{if(!sending)dialog.close();};
    back.onclick=()=>{if(!review||request||blocked)dialog.close();else{review=false;render();}};
    dialog.onkeydown=e=>e.stopPropagation();dialog.oncancel=e=>{if(sending)e.preventDefault();};
    dialog.onclose=()=>{dialog.remove();if((blocked||request)&&state.owner===owner&&state.open)load();};
    next.onclick=async()=>{
      if(sending||blocked)return;
      if(!review){review=true;render();list.scrollTop=0;return;}
      if(!request)request={origen:'1',operacion:crypto.randomUUID(),aumento:percent(),lote:[...chosen].map(p=>p.version)};
      sending=state.busy=true;state.generation++;next.disabled=back.disabled=close.disabled=true;msg.textContent='Guardando el lote en Hoja 1…';
      try{
        const result=await api('guardar',request);
        if(owner!==state.owner)return;
        if(result.cantidad!==chosen.size)throw Error('No llegó la confirmación del lote.');
        request=null;state.loaded=0;dialog.close();
        state.busy=false;
        if(state.open){await load();state.saved=result.cantidad+' costos actualizados en Hoja 1. Márgenes conservados.';feedback();}
      }catch(e){
        if(owner!==state.owner)return;
        blocked=['CONFLICTO','VALOR','FORMULA','PERMISO','SOLICITUD','IDENTIDAD'].includes(e.code);
        msg.textContent=e.message;next.textContent='Reintentar el mismo lote';next.disabled=blocked;back.textContent='Cerrar y actualizar';
      }finally{sending=false;if(owner===state.owner)state.busy=false;close.disabled=back.disabled=false;}
    };
    $('adm-precios').append(dialog);render();dialog.showModal();
  }
  function popup(title,content,label,submit){
    if(state.busy||state.loading||window.PuestosMarcial?.permite('precios.editar')===false)return;
    if(state.pending.size){state.error='Guardá o descartá los cambios pendientes primero.';feedback();return;}
    const dialog=document.createElement('dialog'), owner=state.owner;
    dialog.className='pe-batch pe-quick';dialog.setAttribute('aria-label',title);
    dialog.innerHTML='<header><h3>'+esc(title)+'</h3><button class="adm-btn" aria-label="Cerrar">×</button></header>'+content+
      '<p role="status"></p><footer><button class="adm-btn">Cancelar</button><button class="adm-btn primario">'+label+'</button></footer>';
    const [close,cancel,ok]=dialog.querySelectorAll('button'),msg=dialog.querySelector('[role=status]');
    let sending=false,attempt=null;
    close.onclick=cancel.onclick=()=>{if(!sending)dialog.close();};
    dialog.oncancel=e=>{if(sending)e.preventDefault();};
    dialog.onkeydown=e=>e.stopPropagation();
    dialog.onclose=()=>dialog.remove();
    ok.onclick=async()=>{
      if(sending)return;
      if(!attempt)attempt=submit(dialog);
      if(!attempt)return;
      const top=$('pe-list').scrollTop;
      sending=state.busy=true;state.generation++;ok.disabled=cancel.disabled=close.disabled=true;
      dialog.querySelectorAll('input,select').forEach(i=>i.disabled=true);msg.textContent='Guardando en Hoja 1…';
      try{
        const result=await api(attempt.action,attempt.payload);
        if(state.owner!==owner)return;
        if(attempt.action==='deshacer'&&result.cantidad!==attempt.count)throw Error('No se pudo confirmar la restauración.');
        dialog.close();state.busy=false;state.loaded=0;
        if(state.open){
          await load();
          if(state.owner!==owner||!state.open)return;
          $('pe-list').scrollTop=top;
          state.saved=attempt.action==='deshacer'?'Aumento deshecho · '+result.cantidad+' precios restaurados en Hoja 1.':'Precio guardado en Hoja 1.';
          if(state.error)state.error=state.saved+' Actualizá para ver los cambios.';
          feedback();
        }
      }catch(e){
        if(owner!==state.owner)return;
        msg.textContent=e.message;
        const stop=['CONFLICTO','VALOR','FORMULA','PERMISO','SOLICITUD','IDENTIDAD','COMPROBAR'].includes(e.code);
        ok.hidden=stop;ok.disabled=false;ok.textContent='Reintentar';cancel.textContent='Cerrar';
      }finally{sending=false;if(state.owner===owner)state.busy=false;cancel.disabled=close.disabled=false;}
    };
    $('adm-precios').append(dialog);dialog.showModal();return {dialog,ok,msg};
  }
  // Sin alícuota conocida, los importes sin IVA esperan a que se elija una.
  const campoCerrado=(p,values,k)=>bloqueado(p,k)||p.base&&values.m.iva===null&&k.startsWith('sin');
  function quickPrice(p){
    if(!p)return;
    const values=draftOf(p);
    const content='<p>'+esc(p.identidad.codigo+' · '+p.identidad.rubro+' · '+(p.medida||'Hoja 1'))+'</p>'+
      '<div class="pe-seis">'+baseFields.map(k=>'<label>'+baseLabels[k]+baseInput(p,values,k)+'</label>').join('')+'</div><div class="pe-preview">Precio con IVA <strong>'+money(p.precios.venta)+'</strong></div>';
    const ui=popup(p.identidad.nombre,content,'Guardar precio',()=>({action:'guardar',payload:{origen:'1',operacion:crypto.randomUUID(),identidad:p.identidad,version:p.version,cambios:changes(p,values)}}));
    if(!ui)return;
    const {dialog,ok,msg}=ui, preview=dialog.querySelector('.pe-preview strong');ok.disabled=true;
    dialog.querySelectorAll('[data-pe-field]').forEach(i=>i.disabled=campoCerrado(p,values,i.dataset.peField));
    dialog.oninput=e=>{
      escribir(p,values,e.target.dataset.peField,e.target.value);
      ok.disabled=true;
      try{
        const patch=changes(p,values);
        ok.disabled=!Object.keys(patch).length;
        preview.textContent=money(p.precios.venta)+(patch.costo||patch.recargo!==undefined?' → '+money(values.m.con*(1+values.m.recargo/100)):'');
        msg.textContent='';
      }catch(error){msg.textContent=error.message;preview.textContent='—';}
      pintarBase(dialog,p,values,!ok.disabled);
      dialog.querySelectorAll('[data-pe-field]').forEach(i=>i.disabled=campoCerrado(p,values,i.dataset.peField));
    };
    dialog.onchange=()=>{if(!values.mal){Object.assign(values,textos(values.m),{escritos:values.escritos});const activo=document.activeElement;if(activo?.dataset.peField&&activo.tagName==='INPUT')activo.value=values[activo.dataset.peField];pintarBase(dialog,p,values,!ok.disabled);}};
    dialog.querySelector('.pe-seis input:enabled')?.select();
  }
  function restore(op){
    const n=op.filas.length;
    popup('¿Deshacer el aumento del '+op.aumento+' %?',
      '<p>Se restaurarán los costos anteriores de '+n+' productos en Hoja 1 y se recalcularán los precios de venta. Si alguno cambió, se cancela todo el lote.</p>'+
      '<section>'+op.filas.map(f=>'<article><b>'+esc(f.nombre)+'</b><small>Costo '+(f.despues.neto?'sin':'con')+' IVA · '+money(f.despues.costo)+' → '+money(f.antes.costo)+' · Venta anterior '+money(f.antes.venta)+'</small></article>').join('')+'</section>',
      'Restaurar precios',()=>({action:'deshacer',count:n,payload:{operacion:crypto.randomUUID(),loteOriginal:op.id}}));
  }
  function batchEntry(e){
    const canUndo=e.aumento&&!e.deshecho&&e.filas.every(f=>f.despues.control&&f.despues.total===e.filas.length)&&window.PuestosMarcial?.permite('precios.editar')!==false;
    return '<article class="pe-history pe-group"><div><b>'+(e.revierte?'Restauración':('Aumento +'+esc(e.aumento)+' %'))+' · '+e.filas.length+' productos</b><small>'+esc(new Date(e.en).toLocaleString('es-AR'))+' · '+esc(autor(e.autor))+'</small></div>'+
      (e.deshecho?'<strong>Deshecho</strong>':canUndo?'<button class="adm-btn" data-undo="'+esc(e.id)+'">Deshacer aumento</button>':e.aumento?'<small>Restauración no disponible</small>':'')+
      '<details><summary>Ver productos</summary>'+e.filas.map(f=>'<div>'+esc(f.nombre)+' · '+money(f.antes.costo)+' → '+money(f.despues.costo)+'</div>').join('')+'</details></article>';
  }
  function mount() {
    const root = $('adm-precios');
    if (root.firstChild) return;
    root.innerHTML = '<div class="pe-modes"><button type="button" data-source="1">Costos y márgenes · Hoja 1</button><button type="button" data-source="Lista">Publicación</button><button type="button" data-pe="batch">+ Aumento masivo</button></div><div class="pe-tools">' +
      '<label>Producto<input id="pe-search" type="search" placeholder="Buscar producto o código Dubix…" aria-label="Buscar precio"></label>' +
      '<label>Rubro<select id="pe-category" aria-label="Rubro"></select></label>' +
      '<label>Estado<select id="pe-filter" aria-label="Publicación"><option value="todos">Todos</option><option value="publicos">Publicados</option><option value="internos">Internos</option><option value="revisar">Para revisar</option><option value="pendientes">Sin guardar</option></select></label><button type="button" class="adm-btn" data-pe="clear">Limpiar filtros</button>' +
      '<button type="button" class="adm-btn" data-pe="refresh">Actualizar</button><button type="button" class="adm-btn" data-pe="history">Historial</button>' +
      '<a href="' + SHEET + '" target="_blank" rel="noopener">Abrir Sheets</a></div>' +
      '<div id="pe-message" class="pe-message" role="status" aria-live="polite"></div>' +
      '<div class="pe-list" id="pe-list"><table><thead><tr><th scope="col">Producto</th><th scope="col">Kilo</th><th scope="col">Unidad</th><th scope="col">Caja / pack</th><th scope="col">Publicar</th><th scope="col">Estado</th></tr></thead><tbody id="pe-body"></tbody></table></div>' +
      '<div id="pe-history" class="pe-history-panel" hidden></div>' +
      '<div class="pe-pager" id="pe-pager"><span id="pe-range"></span><button type="button" class="adm-btn chico" data-pe="prev">Anterior</button><button type="button" class="adm-btn chico" data-pe="next">Siguiente</button></div>' +
      '<div class="pe-footer"><span id="pe-pending" role="status"></span><button type="button" class="adm-btn" data-pe="cancel">Descartar cambios</button><button type="button" class="adm-btn primario" data-pe="save">Guardar cambios</button></div>' +
      '<p class="pe-help">Pestaña «Lista» de Google Sheets · Publicar muestra el producto en la lista pública. Dejá vacías las presentaciones que no vendés. Bonificaciones usa la Hoja 1.</p>';
    mode();$('pe-search').value = state.query;
    $('pe-filter').value = state.filter;
    categories();
    // Asignar los eventos una sola vez evita acumularlos al reabrir Administración.
    root.oninput = event => {
      if (event.target.id === 'pe-search') {
        state.query = event.target.value; clearTimeout(state.searchTimer);
        state.searchTimer = setTimeout(() => {state.page = 0; renderPage();}, 100);
        return;
      }
      edit(event);
    };
    root.onchange = event => {
      if(state.base&&event.target.dataset.peField){cerrarCampo(event.target);return;}
      if (event.target.id === 'pe-category') state.category = event.target.value;
      else if (event.target.id === 'pe-filter') state.filter = event.target.value;
      else return;
      state.page = 0; renderPage();
    };
    root.onclick = event => {
      const action = event.target.closest('[data-pe]')?.dataset.pe;
      const lapiz=event.target.closest('[data-editar]');
      if(lapiz){alternar(Number(lapiz.dataset.editar));return;}
      const link=event.target.closest('[data-edit-price]');
      const target=link&&state.items[Number(link.dataset.editPrice)];
      if(target){quickPrice(target.editor);return;}
      const source=event.target.closest('[data-source]')?.dataset.source;
      if(source && (source==='1')!==state.base && !state.loading && !state.busy){
        if(state.pending.size){state.error='Guardá o descartá los cambios antes de cambiar de vista.';feedback();return;}
        state.base=source==='1';state.items=[];state.rows.clear();state.loaded=0;state.page=0;
        state.query=state.category='';state.filter='todos';$('adm-precios').replaceChildren();mount();load();return;
      }
      if (action === 'clear') {
        state.query = $('pe-search').value = ''; state.category = $('pe-category').value = '';
        state.filter = $('pe-filter').value = 'todos'; state.page = 0; showGrid(); renderPage();
      }
      if(action==='batch')batch();
      if (action === 'refresh') load();
      if (action === 'save') save();
      if (action === 'cancel') cancel();
      if (action === 'history') history();
      if (action === 'back') showGrid();
      if (action === 'prev' || action === 'next') {state.page += action === 'next' ? 1 : -1; renderPage(); $('pe-list').scrollTop = 0;}
    };
    renderPage(); feedback();
  }
  function categories() {
    const select = $('pe-category'); if (!select) return;
    const values = [...new Set(state.items.map(p => p.identidad.rubro))];
    if (!values.includes(state.category)) state.category = '';
    select.innerHTML = '<option value="">Todos los rubros</option>' + values.map(c => '<option value="' + esc(c) + '">' + esc(c) + '</option>').join('');
    select.value = state.category;
  }
  function feedback() {
    if (!state.open || !$('pe-message')) return;
    $('pe-message').className = 'pe-message' + (state.error ? ' pe-error' : '');
    $('pe-message').textContent = state.error || (state.loading ? 'Leyendo la lista original…' : state.saved || state.items.length + ' productos en la lista original');
    const n = state.pending.size, uncertain = [...state.pending.values()].some(d => d.uncertain);
    $('pe-pending').textContent = n ? n + (n === 1 ? ' fila sin guardar' : ' filas sin guardar') : '';
    const root = $('adm-precios'), saveButton = root.querySelector('[data-pe="save"]');
    saveButton.textContent = state.busy ? 'Guardando…' : uncertain ? 'Reintentar guardado' : 'Guardar cambios';
    const bulk=root.querySelector('[data-pe=batch]');
    bulk.hidden=!state.base||window.PuestosMarcial?.permite('precios.editar')===false;
    bulk.disabled=state.loading||state.busy||!state.items.length;
    saveButton.disabled = state.busy || state.loading || !n;
    root.querySelector('[data-pe="cancel"]').disabled = state.busy || state.loading || !n || uncertain;
    root.querySelector('[data-pe="refresh"]').disabled = state.busy || state.loading;
  }
  function renderPage() {
    const body = $('pe-body'); if (!body || !state.open) return;
    state.editing = null;
    const terms = norm(state.query).split(/\s+/).filter(Boolean);
    const matches = [];
    state.items.forEach((p,i) => {
      if (terms.some(term=>!p.search.includes(term)) || state.category && p.identidad.rubro !== state.category) return;
      if (state.filter === 'pendientes' && !state.pending.has(i)) return;
      if (state.filter === 'publicos' && !p.precios.publicar || state.filter === 'internos' && p.precios.publicar ||
          state.filter === 'revisar' && !p.motivo && !p.repetido && p.precios.costo!==0) return;
      matches.push(i);
    });
    state.page = Math.max(0, Math.min(state.page, Math.max(0, Math.ceil(matches.length / PAGE_SIZE) - 1)));
    const offset = state.page * PAGE_SIZE;
    body.innerHTML = matches.slice(offset, offset + PAGE_SIZE).map(index => {
      const p = state.items[index], d = state.pending.get(index), values = d?.values || draftOf(p);
      const name = p.identidad.nombre;
      const quick=p.editor&&!p.editor.motivo&&puedeEditar();
      const cells = p.base?baseCells(p,values):fields.map(key => {
        const label = (key === 'caja' && p.tipoCaja === 'PACK' ? 'Precio por pack' : labels[key]) + ' · ' + name;
        if(quick&&p.bloqueados[key]){
          const active=values[key]||!fields.some(k=>values[k])&&key==='kilo';
          return '<td'+(active?'':' class="pe-vacio"')+' data-label="'+esc(label.split(' · ')[0])+'">'+(active?'<button type="button" class="pe-amount" data-edit-price="'+index+'" aria-label="Editar precio · '+esc(name)+' · '+key+'">'+(values[key]?money(p.precios[key]):'Editar')+'</button>':'—')+'</td>';
        }
        return '<td data-label="' + esc(label.split(' · ')[0]) + '"><div class="pe-number"><span aria-hidden="true">$</span><input type="text" inputmode="decimal" autocomplete="off" placeholder="—" data-pe-field="' + key + '" aria-label="' + esc(label) + '" value="' + esc(values[key]) + '"></div>' +
          (p.bloqueados[key] ? '<small>Fórmula de Sheets</small>' : '') + '</td>';
      }).join('');
      return '<tr data-index="' + index + '"><th scope="row"><div class="pe-producto"><div><span>' + esc(name) + '</span><small>' + esc(p.identidad.codigo || 'Sin código') + ' · ' + esc(p.identidad.rubro) + (p.base&&p.neto?' · Costo cargado sin IVA':'') + (p.base&&p.medida?' · '+esc(p.medida):'') + (p.base&&p.bloqueados.costo?' · Costo calculado en Sheets':'') + '</small></div>' + (puedeEditar()&&!p.motivo?'<button type="button" class="pe-editar" data-editar="'+index+'"></button>':'') + '</div></th>' + cells + (p.base?'</tr>':
        '<td class="pe-publish" data-label="Publicar"><label class="pe-switch"><input type="checkbox" data-pe-field="publicar" aria-label="Publicar · ' + esc(name) + '" ' + (values.publicar ? 'checked' : '') + '><span></span><b></b></label></td><td class="pe-row-status"></td></tr>');
    }).join('') || '<tr><td colspan="8" class="pe-empty">No hay productos para esta búsqueda.</td></tr>';
    state.rows = new Map([...body.querySelectorAll('tr[data-index]')].map(row => [Number(row.dataset.index),row]));
    for (const index of state.rows.keys()) updateRow(index);
    $('pe-range').textContent = matches.length ? (offset + 1) + '–' + Math.min(offset + PAGE_SIZE, matches.length) + ' de ' + matches.length : '0 productos';
    $('adm-precios').querySelector('[data-pe="prev"]').disabled = !state.page;
    $('adm-precios').querySelector('[data-pe="next"]').disabled = offset + PAGE_SIZE >= matches.length;
  }
  function updateRow(index, resetValues = false) {
    const row = state.rows.get(index), p = state.items[index];
    if (!row || !p || !state.open) return;
    const d = state.pending.get(index), suelto = abierto(index), quieto = state.loading || state.busy;
    row.classList.toggle('pe-abierto', suelto);
    row.classList.toggle('pe-modified', Boolean(d));
    row.classList.toggle('pe-invalid', Boolean(d?.error));
    row.querySelectorAll('[data-pe-field]').forEach(input => {
      const field = input.dataset.peField;
      input.disabled = Boolean(!suelto || !puedeEditar() || quieto || p.motivo || (p.base?campoCerrado(p,d?.values||draftOf(p),field):p.bloqueados[field]) || d?.uncertain || d?.conflict);
      if (resetValues) {
        const value = (d?.values || draftOf(p))[field];
        if (field === 'publicar') input.checked = value; else input.value = value;
      }
    });
    row.querySelectorAll('[data-edit-price]').forEach(b=>{b.disabled=!suelto||quieto;});
    const boton=row.querySelector('[data-editar]');
    if(boton){
      const texto=!suelto?'Editar':d?'Cancelar los cambios':'Dejar de editar';
      if(boton.title!==texto){boton.title=texto;boton.setAttribute('aria-label',texto+' · '+p.identidad.nombre);boton.innerHTML=suelto?CRUZ:LAPIZ;}
      boton.disabled=Boolean(quieto||d?.uncertain);
    }
    if(p.base)pintarBase(row,p,d?.values||draftOf(p),Boolean(d));
    const text = d?.error || p.motivo || (d ? 'Sin guardar' : state.statuses.get(index) || (p.base&&p.precios.costo===0?'Falta costo':p.repetido?'Repetido · verificá la fila':''));
    const status=row.querySelector('.pe-row-status');
    if(!p.base){status.textContent = text;return;}
    status.querySelector('b').textContent=text;
    status.querySelector('span').textContent=p.ultimo?cuando(p.ultimo)+' · '+autor(p.ultimo.autor):p.ultimo===null?'Sin cambios en la app':'';
  }
  function changes(p, values) {
    if(p.base){
      const patch=baseChanges(p,values);
      if(p.precios.costo===0&&Object.keys(patch).length&&!patch.costo)throw Error('Completá el costo de compra.');
      return patch;
    }
    const patch = {};
    for (const key of fields) {
      const value = values[key].trim();
      if (value === inputValue(p.precios[key])) continue;
      if (value && !/^\d+(?:[.,]\d+)?$/.test(value)) throw new Error('Ingresá el importe sin separadores de miles. Podés usar coma para los decimales.');
      const parsed = value ? Number(value.replace(',', '.')) : null;
      if (parsed !== null && (!Number.isFinite(parsed) || parsed <= 0 || parsed > 1000000000)) throw new Error('El precio debe ser mayor a cero. Para quitarlo, dejá la celda vacía.');
      const rounded = parsed === null ? null : Number(inputValue(parsed).replace(',', '.'));
      if (rounded !== null && rounded <= 0) throw new Error('El precio mínimo es 0,01. Para quitarlo, dejá la celda vacía.');
      // El redondeo visible no modifica por sí solo la precisión guardada en Sheets.
      if (inputValue(rounded) !== inputValue(p.precios[key])) patch[key] = rounded;
    }
    if (values.publicar !== p.precios.publicar) patch.publicar = values.publicar;
    return patch;
  }
  // Abre un producto para editarlo o lo vuelve a cerrar dejando sus valores como estaban.
  function alternar(index) {
    const p=state.items[index], d=state.pending.get(index), previo=state.editing;
    if(!p||p.motivo||state.busy||state.loading||d?.uncertain||!puedeEditar())return;
    if(abierto(index)){state.pending.delete(index);state.editing=null;state.error='';}
    else{state.editing=index;state.saved='';}
    if(previo!==null&&previo!==index)updateRow(previo);
    updateRow(index,true);feedback();
    // Con mouse o teclado se puede escribir enseguida; en el celular no se abre el teclado solo.
    const fila=state.rows.get(index);
    if(fila&&abierto(index)&&matchMedia('(pointer:fine)').matches)((!p.neto&&fila.querySelector('[data-pe-field=conCosto]:enabled'))||fila.querySelector('.pe-number input:enabled'))?.select();
  }
  function edit(event) {
    const field = event.target.dataset.peField, row = event.target.closest('tr[data-index]');
    if (!field || !row || state.busy || state.loading || event.target.disabled) return;
    const index = Number(row.dataset.index), p = state.items[index];
    const d = state.pending.get(index) || {values:draftOf(p), operation:null, uncertain:false, conflict:false, error:''};
    if (d.uncertain || d.conflict || p.motivo || bloqueado(p,field)) return;
    if (p.base) escribir(p,d.values,field,event.target.value);
    else d.values[field] = field === 'publicar' ? event.target.checked : event.target.value;
    d.operation = null; d.error = ''; state.error = ''; state.saved = '';
    let dirty = true;
    try {dirty = Object.keys(changes(p,d.values)).length > 0;} catch (_) { /* validar al guardar */ }
    if (dirty) state.pending.set(index,d); else state.pending.delete(index);
    // No reemplazar la tabla al escribir ni al salir de una celda: conserva foco y selección.
    updateRow(index); feedback();
  }
  // Al salir de una celda se acomoda el número escrito o se explica qué falta.
  function cerrarCampo(input){
    const index=Number(input.closest('tr[data-index]')?.dataset.index), p=state.items[index], d=state.pending.get(index);
    if(!p||state.busy||state.loading)return;
    if(d?.values.mal)d.error=d.values.mal;
    else{
      if(d)Object.assign(d.values,textos(d.values.m),{escritos:d.values.escritos});
      input.value=(d?.values||draftOf(p))[input.dataset.peField];
    }
    updateRow(index);
  }
  function showGrid() {
    if (!$('pe-history')) return;
    $('pe-history').hidden = true; $('pe-list').hidden = false; $('pe-pager').hidden = false;
  }
  async function load() {
    if (state.loading || state.busy) return;
    if (state.pending.size) {state.error = 'Guardá o descartá las filas pendientes antes de actualizar.'; feedback(); return;}
    const generation = ++state.generation;
    clearTimeout(state.timer); state.publication.clear();
    state.loading = true; state.editing = null; state.error = ''; state.saved = ''; feedback();
    for (const index of state.rows.keys()) updateRow(index);
    try {
      const data = await api('listar',{editor:true,origen:state.base?'1':'Lista'});
      if (generation !== state.generation) return;
      state.base=data.origen==='1';if(state.open)mode();
      state.items = data.productos.map(p => ({...p, search:norm(p.identidad.nombre + ' ' + p.identidad.codigo)}));
      state.statuses.clear(); state.loaded = Date.now();
      if (state.open) {
        categories();showGrid();
      }
    } catch (error) {if (generation === state.generation) state.error = error.message;}
    finally {
      if (generation === state.generation) {state.loading = false; renderPage(); feedback();}
    }
  }
  async function save() {
    if (state.busy || state.loading || !state.pending.size) return;
    const queue = [...state.pending], owner = state.owner;
    for (const [index,d] of queue) {
      try {
        if (d.conflict) throw new Error('Descartá los cambios y actualizá la lista para revisar la versión nueva.');
        if (!d.operation) d.operation = {origen:state.base?'1':'Lista',operacion:crypto.randomUUID(),identidad:state.items[index].identidad,version:state.items[index].version,cambios:changes(state.items[index],d.values)};
      } catch (error) {d.error = error.message; state.error = state.items[index].identidad.nombre + ': ' + error.message; updateRow(index); feedback(); return;}
    }
    state.generation++;state.busy = true; state.error = ''; state.saved = 'Guardando 1 de ' + queue.length + ' filas…';
    for (const index of state.rows.keys()) updateRow(index);
    feedback(); let saved = 0;
    try {
      for (const [index,d] of queue) {
        if (state.owner !== owner || !state.open) break;
        state.saved = 'Guardando ' + (saved + 1) + ' de ' + queue.length + ' filas…'; feedback();
        try {
          const result = await api('guardar',d.operation);
          if (state.owner !== owner) return;
          const p = result.producto;
          state.items[index] = {...p,search:norm(p.identidad.nombre + ' ' + p.identidad.codigo)};
          state.pending.delete(index); if(state.editing===index)state.editing=null; saved++;
          if(p.base)state.statuses.set(index,'Guardado en Hoja 1');
          else {
          state.statuses.set(index,'Guardado en Sheets. Comprobando publicación…');
          state.publication.set(index,{version:p.version,identidad:p.identidad,attempts:0,next:0});}
          updateRow(index,true);
        } catch (error) {
          if (state.owner !== owner) return;
          d.uncertain = !['CONFLICTO','IDENTIDAD','FORMULA','VALOR','SOLICITUD','PERMISO','SESION','CONFIGURACION','COMPROBAR'].includes(error.code);
          d.conflict = ['CONFLICTO','IDENTIDAD','FORMULA','COMPROBAR'].includes(error.code);
          if (!d.uncertain) d.operation = null;
          d.error = error.message;
          state.error = (saved ? saved + (saved === 1 ? ' fila guardada. ' : ' filas guardadas. ') : '') + state.items[index].identidad.nombre + ': ' + error.message + ' Las filas pendientes se conservan.';
          updateRow(index); break;
        }
      }
      if (!state.pending.size) state.saved = saved + (saved === 1 ? ' fila guardada en Sheets.' : ' filas guardadas en Sheets.');
      else if (!state.error) state.saved = 'El guardado se pausó al cerrar. Las filas pendientes se conservan.';
    } finally {
      if (state.owner === owner) {
        state.busy = false;
        if(state.open&&(state.base||state.filter==='pendientes'))renderPage();
        for (const index of state.rows.keys()) updateRow(index);
        feedback(); checkPublication();
      }
    }
  }
  async function checkPublication() {
    clearTimeout(state.timer);
    if (!state.open || state.checking || state.busy || !state.publication.size) return;
    const entry = [...state.publication].find(([,q]) => q.next <= Date.now());
    if (!entry) {state.timer = setTimeout(checkPublication,20000); return;}
    const [index,q] = entry, owner = state.owner;
    state.checking = true;
    try {
      const result = await api('estado',{identidad:q.identidad});
      if (state.owner !== owner || state.publication.get(index) !== q) return;
      let status;
      if (result.version !== q.version) status = 'Hubo otro cambio en Sheets. Actualizá para verlo.';
      else if (result.coincide) status = result.publicar ? 'Guardado · lista pública actualizada.' : 'Guardado · fuera de la lista pública.';
      else status = 'Guardado · lista pública pendiente.';
      state.statuses.set(index,status);
      if (result.coincide || result.version !== q.version || ++q.attempts >= 3) state.publication.delete(index);
      else q.next = Date.now() + 20000;
      updateRow(index);
    } catch (_) {
      if (state.owner === owner && state.publication.get(index) === q) {
        state.publication.delete(index); state.statuses.set(index,'Guardado en Sheets. Publicación sin comprobar.'); updateRow(index);
      }
    } finally {state.checking = false; if (state.open) state.timer = setTimeout(checkPublication,0);}
  }
  function cancel() {
    if (state.busy || state.loading || [...state.pending.values()].some(d => d.uncertain)) return;
    state.pending.clear(); state.editing = null; state.error = ''; state.saved = '';
    for (const index of state.rows.keys()) updateRow(index,true);
    feedback();
  }
  const porciento=n=>n===null||n===undefined?'—':show(n)+' %';
  async function history() {
    if (!$('pe-history').hidden) {showGrid(); return;}
    $('pe-list').hidden = true; $('pe-pager').hidden = true; $('pe-history').hidden = false;
    $('pe-history').innerHTML = '<button type="button" class="adm-btn" data-pe="back">Volver a la lista</button><h3>Últimos cambios</h3><p>Cargando historial…</p>';
    const generation = state.generation;
    try {
      const entries = await api('historial',{agrupar:true});
      if (!state.open || generation !== state.generation || $('pe-history').hidden) return;
      $('pe-history').innerHTML = '<button type="button" class="adm-btn" data-pe="back">Volver a la lista</button><h3>Últimos cambios</h3>' +
        (entries.map(e => e.filas?batchEntry(e):'<article class="pe-history"><b>' + esc(e.nombre) + '</b><small>' + esc(new Date(e.en).toLocaleString('es-AR')) + ' · ' + esc(autor(e.autor)) + '</small>' +
          [...e.campos,...(e.despues.recargo!==undefined&&e.antes.venta!==e.despues.venta?['venta']:[])].map(c => '<div>' + esc({costo:e.despues.neto?'Costo sin IVA':'Costo con IVA',margen:'Margen sobre la venta',recargo:'Margen',iva:'IVA',venta:'Precio con IVA',kilo:'Kilo',unidad:'Unidad',caja:'Caja / pack',publicar:'Publicar'}[c]) + ' · ' + (c === 'publicar' ? (e.antes[c] ? 'Sí' : 'No') : ['margen','recargo','iva'].includes(c)?porciento(e.antes[c]):money(e.antes[c])) + ' → ' + (c === 'publicar' ? (e.despues[c] ? 'Sí' : 'No') : ['margen','recargo','iva'].includes(c)?porciento(e.despues[c]):money(e.despues[c])) + '</div>').join('') + '</article>').join('') || '<p>No hay cambios registrados desde la app.</p>');
      $('pe-history').onclick=event=>{
        const id=event.target.closest('[data-undo]')?.dataset.undo;
        if(id)restore(entries.find(e=>e.id===id));
      };
    } catch (error) {if (state.open && generation === state.generation) {state.error = error.message; feedback();}}
  }
  function close() {
    state.open = false; state.visit++; clearTimeout(state.timer); clearTimeout(state.searchTimer);
    state.rows.clear();
    const root = $('adm-precios'); if (root) root.replaceChildren();
  }
  async function open() {
    if (!(window.PuestosMarcial?.seccion('precios')??window.GestionUI?.admin())) return;
    const visit = ++state.visit;
    const session = await sb.auth.getSession();
    if (visit !== state.visit || !(window.PuestosMarcial?.seccion('precios')??window.GestionUI?.admin())) return;
    const owner = session.data?.session?.user?.id;
    if (!owner) return;
    state.email = session.data.session.user.email || '';
    if (owner !== state.owner) {
      state.base=true;state.query=state.category='';state.page=0;state.filter='todos';
      state.generation++; state.owner = owner; state.items = []; state.pending.clear(); state.statuses.clear(); state.publication.clear();
      state.loaded = 0; state.busy = false; state.loading = false; state.error = ''; state.saved = '';
    }
    state.open = true; mount();
    if (!state.loaded || Date.now() - state.loaded > 60000 && !state.pending.size && !state.busy) load();
    else {renderPage(); feedback(); checkPublication();}
  }
  setInterval(async()=>{
    if(document.querySelector('.pe-batch')||!state.open||document.hidden||state.busy||state.loading||state.pending.size||state.editing!==null||!$('pe-history')?.hidden||Date.now()-state.loaded<60000)return;
    const gen=state.generation,base=state.base;
    if(state.refreshing)return;
    state.refreshing=true;
    try{
      const data=await api('listar',{editor:true,origen:base?'1':'Lista'});
      if(document.querySelector('.pe-batch')||gen!==state.generation||!state.open||state.busy||state.pending.size||state.editing!==null||!$('pe-history')?.hidden||$('pe-body').contains(document.activeElement))return;
      if(state.items.length!==data.productos.length||data.productos.some((p,i)=>p.version!==state.items[i].version||p.editor?.version!==state.items[i].editor?.version)){
        state.items=data.productos.map(p=>({...p,search:norm(p.identidad.nombre+' '+p.identidad.codigo)}));
        state.statuses.clear();state.publication.clear();categories();renderPage();
      }
      state.loaded=Date.now();
    }catch(_){if(gen===state.generation&&state.open&&!state.pending.size){state.error='No se pudo actualizar la lista. Reintentá con Actualizar.';feedback();}}
    finally{state.refreshing=false;}
  },30000);
  window.addEventListener('beforeunload', event => {
    if (state.pending.size || state.busy) {event.preventDefault(); event.returnValue = '';}
  });
  window.PreciosEditor = {abrir:open,cerrar:close};
})(() => typeof state === 'undefined' ? '' : state.who);
