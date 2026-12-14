/* Calendario de recepción de pedidos a proveedores. */
(()=>{
  'use strict';
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const icon = id => '<svg class="cp-icon" aria-hidden="true"><use href="marca/iconos.svg#i-'+id+'"/></svg>';
  const dias = ['Lunes','Martes','Miércoles','Jueves','Viernes'];
  const clave = v => String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
  const fecha = iso => new Date(iso+'T12:00:00Z');
  const sumar = (iso,n) => { const d=fecha(iso);d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10); };
  const lunes = iso => sumar(iso,-((fecha(iso).getUTCDay()+6)%7));
  const format = (iso,options)=> fecha(iso).toLocaleDateString('es-AR',{...options,timeZone:'UTC'});
  function intervalo(inicio){
    const fin=sumar(inicio,4),mismoMes=inicio.slice(0,7)===fin.slice(0,7);
    const primero=format(inicio,{day:'numeric',...(!mismoMes && {month:'short'}),...(inicio.slice(0,4)!==fin.slice(0,4) && {year:'numeric'})});
    return primero+' – '+format(fin,{day:'numeric',month:'long',year:'numeric'});
  }
  function montar(root,datos,hoy,permitido){
    let semana=lunes(hoy()),filas=[],lectura=0,editor=null,ocupado=false,drag=null,noClick=0,vivo=true,ultimaEliminada=null;
    const eventos=new AbortController();
    root.innerHTML='<div class="cp-header"><div><div class="cp-kicker">Proveedores</div><h2>Calendario de llegadas</h2></div><div class="cp-header-actions"><button type="button" class="cp-fixed-open" data-cp="fijos">Pedidos fijos</button><button type="button" class="cp-primary" data-cp="nuevo">'+icon('plus')+'Nueva llegada</button></div></div>'+
      '<div class="cp-bar"><div class="cp-periodo"><div class="cp-calicon">'+icon('calendar-days')+'</div><div><small>Semana del</small><h3 aria-live="polite"></h3></div></div>'+
      '<nav aria-label="Cambiar semana"><button type="button" data-cp="anterior" aria-label="Semana anterior">'+icon('chevron-left')+'</button><button type="button" data-cp="hoy">Esta semana</button><button type="button" data-cp="siguiente" aria-label="Semana siguiente">'+icon('chevron-right')+'</button></nav></div>'+
      '<div class="cp-undo" role="status" hidden><span></span><button type="button" data-cp="deshacer">Deshacer</button></div><div class="cp-board" aria-label="Llegadas de lunes a viernes"></div><p class="cp-status" role="status"></p>';
    const board=root.querySelector('.cp-board'),status=root.querySelector('.cp-status');
    function pintar(){
      board.innerHTML=dias.map((nombre,i)=>{
        const dia=sumar(semana,i),lista=filas.filter(p=>p.fecha===dia).sort((a,b)=>(a.hora||'99').localeCompare(b.hora||'99')||a.proveedor.localeCompare(b.proveedor,'es'));
        return '<section data-dia="'+dia+'" class="cp-day'+(dia===hoy()?' cp-today':'')+'"><div class="cp-dia-head"><div><small>'+nombre+'</small><strong>'+format(dia,{day:'numeric',month:'short'})+'</strong></div>'+
          (dia===hoy()?'<span class="cp-today-label">Hoy</span>':'')+'<button class="cp-add" data-cp="nuevo" data-fecha="'+dia+'" aria-label="Programar llegada el '+nombre.toLowerCase()+'">'+icon('plus')+'</button></div>'+
          (lista.length?lista.map(p=>'<article tabindex="0" class="cp-card'+(p.recibido?' cp-recibido':'')+'" data-cp="editar" data-id="'+esc(p.id)+'" aria-label="Editar llegada de '+esc(p.proveedor)+'"><span class="cp-time">'+icon('clock')+(p.hora?esc(p.hora.slice(0,5))+' h':'Sin horario')+'</span><b>'+esc(p.proveedor)+'</b><span class="cp-det">'+esc(p.detalle)+'</span>'+(p.fija_id?'<span class="cp-fija">↻ Fijo'+(p.fecha!==p.fecha_original?' · Reprogramado':'')+'</span>':'')+'<button type="button" class="cp-received-toggle" data-cp="recibido" data-id="'+esc(p.id)+'" aria-pressed="'+!!p.recibido+'" aria-label="Recibido: '+esc(p.proveedor)+'">'+icon('check')+'</button></article>').join(''):'<p class="cp-empty">Sin llegadas</p>')+'</section>';
      }).join('');
    }
    async function cargar(){
      if(!vivo)return;
      cancelarDrag();
      const turno=++lectura;filas=[];board.innerHTML='';status.textContent='Cargando llegadas…';
      root.querySelector('.cp-periodo h3').textContent=intervalo(semana);
      try{
        const lista=await datos.leer(semana,sumar(semana,4));
        if(turno!==lectura||!permitido())return;
        filas=lista;status.textContent='';pintar();
      }catch{
        if(turno!==lectura||!permitido())return;
        status.innerHTML='No se pudieron cargar las llegadas. <button data-cp="actualizar">Reintentar</button>';
      }
    }
    function abrirEditor(dia,p){
      if(editor)return;
      const doc=document.createElement('dialog');doc.className='cp-dialog';editor=doc;
      const id=p?.id||crypto.randomUUID();
      const unidades={caja:'Cajas',unidad:'Unidades',kg:'Kg',pack:'Packs',tira:'Tiras'};
      const items=[],notas=[];
      // Texto legible y compatible con las llegadas anteriores y sus repeticiones.
      for(const linea of (p?.detalle||'').split('\n').filter(Boolean)){
        const m=linea.match(/^(\d+(?:[.,]\d+)?)\s+(cajas?|unidades?|un\.?|kg|packs?|tiras?)\s+(?:·\s+)?(.+)$/i);
        if(m){const u=clave(m[2]);items.push({nombre:m[3],cantidad:m[1],unidad:u.startsWith('caja')?'caja':u.startsWith('un')?'unidad':u.startsWith('pack')?'pack':u.startsWith('tira')?'tira':'kg'});}
        else notas.push(linea);
      }
      doc.innerHTML='<form><div class="cp-dialog-head"><h3>'+(p?'Editar llegada':'Nueva llegada')+'</h3><button type="button" data-cerrar aria-label="Cerrar">'+icon('x')+'</button></div>'+
        '<label>Proveedor<input name="proveedor" maxlength="120" required autofocus autocomplete="off" value="'+esc(p?.proveedor)+'" placeholder="Buscar o escribir proveedor"></label><div class="cp-opciones" data-proveedores hidden></div><p class="cp-ayuda" data-proveedor-error hidden></p>'+
        '<label>Agregar producto<input name="buscarProducto" autocomplete="off" maxlength="200" placeholder="Buscar o escribir un producto"></label><div class="cp-opciones" data-productos hidden></div>'+
        '<div class="cp-product-rows" aria-label="Productos de la llegada"></div>'+
        '<label>Detalle adicional <small>(opcional)</small><textarea name="detalle" maxlength="3000" rows="2" placeholder="Observaciones">'+esc(notas.join('\n'))+'</textarea></label>'+
        '<div class="cp-fields"><label>Fecha de llegada<input name="fecha" type="date" required value="'+dia+'"></label>'+
        '<label>Hora <small>(opcional)</small><input name="hora" type="time" value="'+esc(p?.hora?.slice(0,5))+'"></label></div>'+
        (!p?'<label class="cp-recepcion cp-repeat"><input name="fija" type="checkbox"> Repetir cada semana</label><p class="cp-ayuda" data-repeticion hidden></p>':p.fija_id?'<p class="cp-ayuda">Editás solo esta llegada. La repetición se administra en Pedidos fijos.</p>':'')+
        '<div class="cp-form-error" role="alert"></div><footer>'+(p?'<button type="button" class="cp-delete" data-eliminar>Eliminar llegada</button>':'')+'<button type="button" data-cerrar>Cancelar</button><button type="submit" class="cp-primary">Guardar llegada</button></footer></form>';
      root.append(doc);doc.showModal();
      const form=doc.querySelector('form'),error=doc.querySelector('[role="alert"]');
      const renglones=doc.querySelector('.cp-product-rows');
      function dibujarItems(){
        renglones.innerHTML=items.map((it,i)=>'<div class="cp-product-row"><div class="cp-product-name"><b>'+esc(it.nombre)+'</b><button type="button" data-quitar="'+i+'" aria-label="Quitar '+esc(it.nombre)+'">'+icon('x')+'</button></div><div class="cp-product-values"><label>Cantidad<input data-cantidad="'+i+'" aria-label="Cantidad de '+esc(it.nombre)+'" inputmode="decimal" autocomplete="off" maxlength="16" value="'+esc(it.cantidad)+'" required></label><label>Medida<select data-unidad="'+i+'" aria-label="Medida de '+esc(it.nombre)+'">'+Object.entries(unidades).map(([v,n])=>'<option value="'+v+'"'+(it.unidad===v?' selected':'')+'>'+n+'</option>').join('')+'</select></label></div></div>').join('');
        renglones.querySelectorAll('[data-cantidad]').forEach(e=>e.oninput=()=>{items[Number(e.dataset.cantidad)].cantidad=e.value;e.setCustomValidity('');});
        renglones.querySelectorAll('[data-unidad]').forEach(e=>e.onchange=()=>items[Number(e.dataset.unidad)].unidad=e.value);
        renglones.querySelectorAll('[data-quitar]').forEach(e=>{e.textContent='×';e.onclick=()=>{items.splice(Number(e.dataset.quitar),1);dibujarItems();};});
      }
      dibujarItems();
      let proveedores=[...new Set(filas.map(x=>x.proveedor))];
      function opciones(input,contenedor,lista,elegir,nuevo){
        function dibujar(){
          const q=clave(input.value),items=lista().filter(n=>q.split(/\s+/).every(t=>clave(n).includes(t))).slice(0,40);
          contenedor.replaceChildren();
          function boton(texto,valor){const b=document.createElement('button');b.type='button';b.textContent=texto;b.onmousedown=e=>e.preventDefault();b.onclick=()=>{elegir(valor);contenedor.hidden=true;};contenedor.append(b);}
          items.forEach(n=>boton(n,n));
          if(q&&!lista().some(n=>clave(n)===q))boton(nuevo+' “'+input.value.trim()+'”',input.value.trim());
          contenedor.hidden=!contenedor.childElementCount;
        }
        input.addEventListener('focus',dibujar);input.addEventListener('input',dibujar);
        input.addEventListener('keydown',e=>{
          if(e.key==='ArrowDown'){e.preventDefault();contenedor.querySelector('button')?.focus();}
          if(e.key==='Escape'&&!contenedor.hidden){e.preventDefault();e.stopPropagation();contenedor.hidden=true;}
          if(e.key==='Enter'){e.preventDefault();if(input.value.trim()){elegir(input.value.trim());contenedor.hidden=true;}}
        });
        contenedor.addEventListener('keydown',e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();(e.key==='ArrowDown'?e.target.nextElementSibling:e.target.previousElementSibling)?.focus();}});
        doc.addEventListener('click',e=>{if(e.target!==input&&!contenedor.contains(e.target))contenedor.hidden=true;});
        return dibujar;
      }
      const proveedor=form.elements.proveedor;
      const refrescar=opciones(proveedor,doc.querySelector('[data-proveedores]'),()=>proveedores,n=>{proveedor.value=n;},'Usar nuevo proveedor');
      function agregar(n){
        n=n.replace(/[\r\n]+/g,' ').trim();if(!n)return false;
        let i=items.findIndex(it=>clave(it.nombre)===clave(n));
        if(i<0){const medida=datos.medida?.(n);items.push({nombre:n,cantidad:'1',unidad:unidades[medida]?medida:'unidad'});i=items.length-1;dibujarItems();}
        form.elements.buscarProducto.value='';error.textContent='';
        const cantidad=renglones.querySelector('[data-cantidad="'+i+'"]');cantidad.focus();cantidad.select();return true;
      }
      opciones(form.elements.buscarProducto,doc.querySelector('[data-productos]'),()=>datos.productos?.()||[],agregar,'Agregar');
      datos.proveedores?.().then(nombres=>{
        if(editor!==doc||!permitido())return;
        proveedores=[...new Set([...nombres,...proveedores])].sort((a,b)=>a.localeCompare(b,'es'));
        if(document.activeElement===proveedor)refrescar();
      }).catch(()=>{if(editor===doc){const aviso=doc.querySelector('[data-proveedor-error]');aviso.hidden=false;aviso.textContent='No se pudo leer la lista de proveedores. Podés escribir el nombre y guardarlo.';}});
      form.addEventListener('change',()=>{
        const ayuda=form.querySelector('[data-repeticion]');
        if(ayuda){const marcada=form.elements.fija.checked;ayuda.hidden=!marcada;const d=form.elements.fecha.value;ayuda.textContent=d?'Todos los '+format(d,{weekday:'long'})+' desde el '+format(d,{day:'numeric',month:'short'})+'.':'';}
      });
      let guardando=false;
      doc.addEventListener('close',()=>{doc.remove();if(editor===doc)editor=null;});
      doc.addEventListener('cancel',e=>{if(guardando)e.preventDefault();});
      doc.querySelectorAll('[data-cerrar]').forEach(b=>b.onclick=()=>doc.close());
      const eliminar=doc.querySelector('[data-eliminar]');
      if(eliminar)eliminar.onclick=async()=>{
        if(guardando||!permitido())return;
        guardando=true;error.textContent='';form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=true);
        try{
          const resultado=await datos.eliminar(p,true);
          if(!vivo||!permitido()||editor!==doc)return;
          ultimaEliminada={...p,version:resultado.version};
          const aviso=root.querySelector('.cp-undo');aviso.hidden=false;
          aviso.querySelector('span').textContent='Llegada de '+p.proveedor+' eliminada.';
          doc.close();await cargar();
        }catch(e){error.textContent=e.message||'No se pudo eliminar. Reintentá.';}
        finally{guardando=false;form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=false);}
      };
      form.onsubmit=async e=>{
        e.preventDefault();if(!permitido()||guardando)return;
        const pendiente=form.elements.buscarProducto.value.trim();if(pendiente&&!agregar(pendiente))return;
        const f=new FormData(form),fechaElegida=f.get('fecha'),nombre=f.get('proveedor').trim();
        if(!nombre){error.textContent='Escribí el nombre del proveedor.';return;}
        if([0,6].includes(fecha(fechaElegida).getUTCDay())){error.textContent='Elegí una fecha de lunes a viernes.';return;}
        const lineas=[];
        for(const [i,it] of items.entries()){
          const texto=it.cantidad.trim(),cantidad=Number(texto.replace(',','.'));
          if(!/^\d+(?:[.,]\d+)?$/.test(texto)||!Number.isFinite(cantidad)||cantidad<=0){error.textContent='Ingresá una cantidad mayor que cero para '+it.nombre+'.';renglones.querySelector('[data-cantidad="'+i+'"]').focus();return;}
          lineas.push(texto.replace('.',',')+' '+(cantidad===1?{caja:'caja',unidad:'unidad',kg:'kg',pack:'pack',tira:'tira'}[it.unidad]:unidades[it.unidad].toLowerCase())+' · '+it.nombre);
        }
        const detalle=[...lineas,f.get('detalle').trim()].filter(Boolean).join('\n');
        if(detalle.length>3000){error.textContent='El detalle admite hasta 3000 caracteres.';return;}
        const nueva={id,proveedor:nombre,detalle,fecha:fechaElegida,hora:f.get('hora')||null,recibido:!!p?.recibido};
        error.textContent='';guardando=true;
        form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=true);
        try{
          if(p?.fija_id)await datos.guardarFija(nueva,p,false);
          else if(f.has('fija'))await datos.crearFija(nueva);
          else await datos.guardar(nueva,p?.version??0);
          if(!permitido()||!root.isConnected||editor!==doc)return;
          doc.close();semana=lunes(fechaElegida);await cargar();
        }catch(e){
          error.textContent=e.message||'No se pudo guardar. Reintentá.';
        }finally{guardando=false;form.querySelectorAll('button,input,textarea,select').forEach(x=>x.disabled=false);}
      };
    }
    root.onclick=e=>{
      const b=e.target.closest('[data-cp]');if(!b||!permitido()||ocupado||Date.now()<noClick)return;
      switch(b.dataset.cp){
        case 'deshacer': restaurar();break;
        case 'fijos': abrirFijos();break;
        case 'recibido': {const p=filas.find(x=>x.id===b.dataset.id);if(p)recibir(p,b);break;}
        case 'nuevo': abrirEditor(b.dataset.fecha||(lunes(hoy())===semana && hoy()<=sumar(semana,4)?hoy():semana));break;
        case 'editar': {const p=filas.find(x=>x.id===b.dataset.id);if(p)abrirEditor(p.fecha,p);break;}
        case 'anterior':semana=sumar(semana,-7);cargar();break;
        case 'siguiente':semana=sumar(semana,7);cargar();break;
        case 'hoy':semana=lunes(hoy());cargar();break;
        case 'actualizar':cargar();break;
      }
    };
    async function restaurar(){
      if(!ultimaEliminada||ocupado)return;ocupado=true;
      const aviso=root.querySelector('.cp-undo'),boton=aviso.querySelector('button');boton.disabled=true;
      try{
        await datos.eliminar(ultimaEliminada,false);
        if(!vivo||!permitido())return;
        semana=lunes(ultimaEliminada.fecha);ultimaEliminada=null;aviso.hidden=true;await cargar();
      }catch(e){status.textContent=e.message||'No se pudo recuperar. Reintentá.';}
      finally{ocupado=false;boton.disabled=false;}
    }
    root.addEventListener('keydown',e=>{if(e.target.matches('.cp-card')&&['Enter',' '].includes(e.key)){e.preventDefault();e.target.click();}},{signal:eventos.signal});
    async function recibir(p,boton){
      ocupado=true;const card=boton.closest('.cp-card'),valor=!p.recibido;
      boton.disabled=true;card.classList.toggle('cp-recibido',valor);boton.setAttribute('aria-pressed',String(valor));
      card.setAttribute('aria-busy','true');status.textContent='';
      try{
        const nueva={...p,recibido:valor};
        if(p.fija_id)await datos.guardarFija(nueva,p,false);else await datos.guardar(nueva,p.version);
        const lista=await datos.leer(semana,sumar(semana,4));
        if(!vivo||!permitido())return;
        filas=lista;const actual=filas.find(x=>x.id===p.id);
        if(actual){card.classList.toggle('cp-recibido',!!actual.recibido);boton.setAttribute('aria-pressed',String(!!actual.recibido));}
        else pintar();
      }catch(e){if(vivo&&permitido()){await cargar();status.textContent=e.message||'No se pudo guardar. Reintentá.';}}
      finally{ocupado=false;boton.disabled=false;card.removeAttribute('aria-busy');}
    }
    async function abrirFijos(){
      if(editor)return;
      const doc=document.createElement('dialog');doc.className='cp-dialog cp-fixed-dialog';editor=doc;
      doc.innerHTML='<div class="cp-dialog-head"><h3>Pedidos fijos</h3><button type="button" data-cerrar aria-label="Cerrar">'+icon('x')+'</button></div><p class="cp-ayuda">Se repiten cada semana mientras estén activos.</p><div class="cp-fixed-list"></div><p role="status" class="cp-form-error"></p>';
      root.append(doc);doc.showModal();let guardando=false;
      doc.querySelector('[data-cerrar]').onclick=()=>{if(!guardando)doc.close();};
      doc.addEventListener('cancel',e=>{if(guardando)e.preventDefault();});
      doc.addEventListener('close',()=>{doc.remove();if(editor===doc)editor=null;if(vivo)cargar();});
      const lista=doc.querySelector('.cp-fixed-list'),error=doc.querySelector('[role="status"]');
      async function leer(){
        lista.textContent='Cargando…';
        try{
          const fijos=await datos.fijos();if(editor!==doc||!permitido())return;
          lista.innerHTML=fijos.map(f=>'<div class="cp-fixed-row"><div><b>'+esc(f.proveedor)+'</b><span>'+format(f.inicio,{weekday:'long'})+(f.hora?' · '+esc(f.hora.slice(0,5)):'')+'</span></div><button type="button" role="switch" aria-checked="'+!f.hasta+'" aria-label="Pedido fijo de '+esc(f.proveedor)+'" data-fijo="'+esc(f.id)+'"><span class="cp-switch-track"></span><span>'+(!f.hasta?'Activo':'Desactivado')+'</span></button></div>').join('')||'<p>No hay pedidos fijos.</p>';
          lista.querySelectorAll('[data-fijo]').forEach(b=>b.onclick=async()=>{
            if(guardando||!permitido())return;guardando=true;error.textContent='';doc.querySelectorAll('button').forEach(x=>x.disabled=true);
            try{const f=fijos.find(x=>x.id===b.dataset.fijo);await datos.activarFija(f,!!f.hasta);await leer();}
            catch(e){error.textContent=e.message||'No se pudo guardar. Reintentá.';await leer();}
            finally{guardando=false;doc.querySelectorAll('button').forEach(x=>x.disabled=false);}
          });
        }catch(e){lista.textContent='';error.textContent=e.message||'No se pudieron cargar los pedidos fijos.';}
      }
      await leer();
    }
    async function mover(p,dia){
      if(ocupado||!permitido()||p.fecha===dia)return;
      ocupado=true;root.setAttribute('aria-busy','true');status.textContent='Guardando cambio…';
      try{
        const nueva={...p,fecha:dia};
        if(p.fija_id)await datos.guardarFija(nueva,p,false);else await datos.guardar(nueva,p.version);
        if(vivo&&permitido())await cargar();
      }catch(e){
        // Una respuesta perdida puede haber guardado el cambio: releer antes de reintentar.
        if(vivo&&permitido()){await cargar();status.textContent=e.message||'No se pudo mover. Reintentá.';}
      }finally{ocupado=false;root.removeAttribute('aria-busy');}
    }
    function cancelarDrag(){
      const d=drag;drag=null;if(!d)return;
      clearTimeout(d.timer);cancelAnimationFrame(d.raf);d.ghost?.remove();d.card.classList.remove('cp-origin');
      if(d.card.hasPointerCapture(d.pointer))d.card.releasePointerCapture(d.pointer);
      board.querySelectorAll('.cp-over').forEach(x=>x.classList.remove('cp-over'));
      if(d.activo||d.scroll)noClick=Date.now()+400;
    }
    function destino(d){const el=document.elementFromPoint(d.x,d.y)?.closest('[data-dia]');return el&&board.contains(el)?el:null;}
    function posicionar(d){
      d.ghost.style.transform='translate('+(d.x-d.ox)+'px,'+(d.y-d.oy)+'px)';
      board.querySelectorAll('.cp-over').forEach(x=>x.classList.remove('cp-over'));destino(d)?.classList.add('cp-over');
    }
    function iniciar(d){
      if(d.activo)return;d.activo=true;
      const r=d.card.getBoundingClientRect();d.ox=d.sx-r.left;d.oy=d.sy-r.top;
      d.ghost=d.card.cloneNode(true);d.ghost.removeAttribute('data-id');d.ghost.removeAttribute('data-cp');
      d.ghost.classList.add('cp-ghost');d.ghost.setAttribute('aria-hidden','true');d.ghost.inert=true;d.ghost.style.width=r.width+'px';
      document.body.append(d.ghost);d.card.classList.add('cp-origin');posicionar(d);
      function tick(){if(drag!==d)return;if(!root.getClientRects().length||document.hidden){cancelarDrag();return;}const top=90,bottom=innerHeight-75;const v=d.y<top?-12:d.y>bottom?12:0;if(v)window.scrollBy(0,v);posicionar(d);d.raf=requestAnimationFrame(tick);}d.raf=requestAnimationFrame(tick);
    }
    root.addEventListener('pointerdown',e=>{
      const card=e.target.closest('.cp-card');if(!card||e.target.closest('button')||drag||ocupado||editor||!permitido()||e.button!==0||!e.isPrimary)return;
      const p=filas.find(x=>x.id===card.dataset.id);if(!p)return;
      drag={card,p,pointer:e.pointerId,sx:e.clientX,sy:e.clientY,x:e.clientX,y:e.clientY,touch:e.pointerType==='touch'};
      card.setPointerCapture(e.pointerId);const d=drag;
      if(d.touch)d.timer=setTimeout(()=>{if(drag===d&&!d.scroll)iniciar(d);},240);
    },{signal:eventos.signal});
    root.addEventListener('pointermove',e=>{
      const d=drag;if(!d||e.pointerId!==d.pointer)return;const anterior=d.y;d.x=e.clientX;d.y=e.clientY;
      if(!d.activo&&Math.hypot(d.x-d.sx,d.y-d.sy)>7){clearTimeout(d.timer);if(d.touch)d.scroll=true;else iniciar(d);}
      if(d.scroll){e.preventDefault();window.scrollBy(0,anterior-d.y);}
      if(d.activo){e.preventDefault();posicionar(d);}
    },{signal:eventos.signal});
    root.addEventListener('pointerup',e=>{const d=drag;if(!d||e.pointerId!==d.pointer)return;d.x=e.clientX;d.y=e.clientY;const dia=d.activo?destino(d)?.dataset.dia:null;cancelarDrag();if(dia)mover(d.p,dia);},{signal:eventos.signal});
    root.addEventListener('pointercancel',cancelarDrag,{signal:eventos.signal});
    root.addEventListener('lostpointercapture',cancelarDrag,{signal:eventos.signal});
    window.addEventListener('blur',cancelarDrag,{signal:eventos.signal});
    document.addEventListener('keydown',e=>{if(e.key==='Escape')cancelarDrag();},{signal:eventos.signal});
    cargar();
    return {cargar,cerrar(){vivo=false;++lectura;cancelarDrag();eventos.abort();editor?.close();editor=null;root.onclick=null;root.replaceChildren();}};
  }

  const permitido=()=>{
    const base=['Oscar','Joaquin','Thiago','PASILLO'].includes(state.who) && !!state.pin;
    return window.PuestosMarcial?.habilitado('llegadas',base) ?? base;
  };
  const datos={
    async eliminar(p,eliminar){const {data,error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_eliminar',{p_id:p.id,p_version:p.version,p_fija:p.fija_id||null,p_original:p.fecha_original||null,p_eliminar:eliminar}));if(error)throw error;return data;},
    medida:n=>(state.products||[]).find(p=>clave(p.n)===clave(n))?.u,
    async fijos(){const {data,error}=await RepartoRed.pedir(sb.from('proveedores_llegadas_fijas').select('id,proveedor,inicio,hora,hasta').order('proveedor'));if(error)throw error;return data||[];},
    async activarFija(f,activo){const {error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_fija_activar',{p_id:f.id,p_activo:activo,p_anterior:f.hasta||null}));if(error)throw error;},
    productos:()=>[...new Set((state.products||[]).filter(p=>p.act!==false).map(p=>p.n))].sort((a,b)=>a.localeCompare(b,'es')),
    async proveedores(){
      if(window.PuestosMarcial?.permite('llegadas.proveedor')===false)return [];
      const {data,error}=await RepartoRed.pedir(sb.from('llegadas_proveedores').select('nombre').order('nombre').limit(1000));
      if(error)throw error;return (data||[]).map(p=>p.nombre);
    },
    async leer(desde,hasta){
      const {data,error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_leer',{p_desde:desde,p_hasta:hasta}));
      if(error)throw error;return data||[];
    },
    async crearFija(fila){
      const {error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_fija_crear',{p_id:fila.id,p_proveedor:fila.proveedor,p_detalle:fila.detalle,p_fecha:fila.fecha,p_hora:fila.hora}));
      if(error)throw error;
    },
    async guardarFija(fila,original,detener){
      const {error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_fija_guardar',{p_fija:original.fija_id,p_original:original.fecha_original,p_proveedor:fila.proveedor,p_detalle:fila.detalle,p_fecha:fila.fecha,p_hora:fila.hora,p_recibido:fila.recibido,p_version:original.version,p_detener:detener}));
      if(error)throw error;
    },
    async guardar(fila,version){
      const {error}=await RepartoRed.pedir(sb.rpc('proveedores_llegadas_guardar',{p_id:fila.id,p_proveedor:fila.proveedor,p_detalle:fila.detalle,p_fecha:fila.fecha,p_hora:fila.hora,p_recibido:fila.recibido,p_version:version}));
      if(error)throw error;
    }
  };
  let vista=null, usuario=null;
  window.CalendarioProveedores={montar,permitido,iniciar(){
    document.body.classList.toggle('cp-acceso',permitido());
    if(!permitido() || usuario!==state.who){vista?.cerrar();vista=null;}
    usuario=state.who;
  },abrir(){
    if(!permitido())return;
    if(vista)vista.cargar();else vista=montar(document.getElementById('cal-proveedores'),datos,hoyArg,permitido);
  }};
})();
