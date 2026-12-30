/* Alertas: solo lo que pide hacer algo. Sacar lo vencido y vender lo que vence dentro de los días elegidos: entra por la fecha, sin ninguna estimación.
   Los datos, los avisos en vivo y las piezas de pantalla están en vencimientos.js: abrir esta pantalla después de la otra no consulta.
   La barra muestra lo que se vendió de verdad, según Pedidos. A quién ofrecérselo aparece recién al abrir el producto. */
(()=>{
 'use strict';
 const V=Vencimientos,O=Operacion,{esc}=O,{E,boton,columna,tarjeta}=V,ico=(n,c='')=>mIco(n,c);
 const permitido=()=>O.permitido('alertas'),lista=l=>l.join(', ').replace(/, ([^,]*)$/,' y $1');

 // ── La campanita: un solo renglón, aunque haya cincuenta lotes ──
 function aviso(){
  const r=V.resumen();if(!r||!permitido())return null;V.nuevoDia();
  const {sacar:s,vender:v,productos:p,distintos:n}=r;if(!s&&!v)return null;
  return {tipo:s?'vencido':'vence',titulo:[s&&s+' para sacar',v&&v+' para vender ya'].filter(Boolean).join(' y '),texto:(n>p.length?p.join(', ')+' y '+(n-p.length)+' más':lista(p))+'.'};
 }

 // ── Con cuántos días se avisa. Se guarda cuando se deja de tocar ──
 let dias=null,luego=0;
 const cuantos=()=>dias??V.datos()?.avisar??20;
 function mover(paso){
  const n=cuantos(),d=paso>0?n<10?n+1:n+5:n<=10?n-1:n-5;dias=Math.min(120,Math.max(1,d));V.pintar();clearTimeout(luego);
  luego=setTimeout(async()=>{const n=dias;try{if(n!==V.datos()?.avisar)V.recibir(await V.propio(()=>O.rpc('vencimientos_avisar_antes',{p_dias:n})));}catch(e){toast(e.message);}if(dias===n)dias=null;V.pintar();},700);
 }
 const avisar=()=>'<span class="vn-av">Avisar'+boton('dias',ico('minus'),'','data-k="-1" aria-label="Menos días"')+'<b>'+cuantos()+'</b>'+boton('dias',ico('plus'),'','data-k="1" aria-label="Más días"')+'días antes</span>';

 // ── Un lote para vender: cuándo vence, cuánto se vendió y cuánto queda ──
 function tira(l){const e=Math.max(Number(l.entraron)||0,Number(l.quedan)),v=e-l.quedan,k=Math.max(1,Math.min(20,Math.ceil(e))),a=v<=0?0:l.quedan<=0?k:Math.min(k-1,Math.max(1,Math.round(v/e*k)));return '<i class="vn-tira" aria-hidden="true">'+Array.from({length:k},(_,i)=>'<i'+(i<a?'':' class="s"')+'></i>').join('')+'</i>';}
 function cuenta(l){
  const v=Math.round((Math.max(Number(l.entraron)||0,Number(l.quedan))-l.quedan)*1000)/1000,kg=l.aparte?V.aparte(l)+' sin descontar':'';
  return '<em class="vn-ve">'+tira(l)+'<i class="vn-vq"><i>'+(v>0?(v===1?'Se vendió ':'Se vendieron ')+O.cant(v)+(kg?' y '+kg:''):kg?'Salieron '+kg:'Todavía no se vendió')+'</i><strong>'+V.queda(l)+'</strong></i></em>';
 }
 const vender=l=>'<li class="vn-al"><div class="vn-d">'+V.dias(l)+'</div>'+V.abre(l,'<b>'+esc(l.producto)+'</b><span>'+V.lote(l.lote)+V.vence(l)+'</span>'+cuenta(l))+V.tilde(l)+'</li>';
 const sacar=l=>tarjeta(l,boton('fin',ico('check','ico-sm')+'Ya se sacó','vn-saco','data-id="'+l.id+'"'+V.quieto(l)),'vn-dosp');
 const GRUPOS=[['sacar','rojo','Sacar','triangle-alert',sacar,'No hay nada vencido.'],['vender','naranja','Vender ya','tag',vender,'Nada por vencer en estos días.']];

 function cuerpo(){
  const D=V.datos();if(!D)return V.cargando(2);
  const l=D.lotes.filter(V.coincide),g=GRUPOS.map(([k,c,t,i,f,no])=>({k,c,t,i,f,no,l:l.filter(x=>x.va===k)}));
  const ver=(x,tope)=>{const n=E.ver[x.k]||E.q.trim()?x.l.length:tope;return (x.l.length?'<ul>'+x.l.slice(0,n).map(x.f).join('')+'</ul>':x.no?V.nada(x.no):'')+(x.l.length>n?boton('mas','Ver '+(x.l.length-n)+' más','vn-mas','data-k="'+x.k+'"'):'')+(x.k==='sacar'&&O.permitido('vencimientos')?boton('sacados','Ver los que ya se sacaron','vn-mas'):'');};
  if(V.cel()){const x=g[E.col??1];return '<div class="vn-cts vn-par">'+g.map((x,i)=>V.contador(i,x.c,x.l.length,x.t)).join('')+'</div><div class="vn-uno '+x.c+'">'+ver(x,15)+'</div>';}
  return '<div class="vn-ta">'+g.map(x=>columna(x.c,x.t,x.i,x.l.length,ver(x,12))).join('')+'</div>';
 }
 function dibujar(raiz){
  if(!raiz.querySelector('.vn')){raiz.innerHTML='<section class="vn vn-alertas"><div class="vn-barra"><h1>Alertas</h1><div class="vn-avisar"></div><div class="vn-filtro"></div>'+V.buscador+boton('buscar',ico('sliders-horizontal'),'vn-lupa','aria-label="Filtrar"')+'</div><div class="vn-avisos"></div><div class="vn-cuerpo"></div></section>';V.buscar(raiz);}
  const p=s=>raiz.querySelector(s);V.barra(raiz);V.poner(p('.vn-avisar'),avisar());V.poner(p('.vn-avisos'),V.avisos('alertas'));V.poner(p('.vn-cuerpo'),cuerpo());
 }
 V.modulo('alertas',dibujar,async(op,b)=>{
  if(op==='dias'){mover(+b.dataset.k);return true;}
  if(op==='col'){E.col=+b.dataset.k;E.ver={};V.pintar();return true;}
 });
 window.Alertas={permitido,aviso,abrir(){goTab('alertas');}};
})();
