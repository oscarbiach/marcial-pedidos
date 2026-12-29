/* Clientes, pestaña «Por mes»: cuatro números y, al tocar uno, su detalle. Recibe lo que ya contó la base (crm_mes): acá no se consulta nada. */
window.ClientesMes=(()=>{
 'use strict';
 const {esc}=Operacion,MESES=ClientesGrupos.f.MESES,y=ClientesGrupos.lista,MOTIVOS=['sin_respuesta','no_siguio','dejo'];
 const duracion=m=>m==null?'—':m<60?m+' min':m<1020?Math.floor(m/60)+' h'+(m%60?' '+m%60:''):Math.round(m/510)+' días',uno=(n,a,b)=>n+' '+(n===1?a:b),pct=(a,b)=>Math.round(100*a/b)+' %';
 const CORTES=[['rubro','Rubro'],['zona','Zona'],['llego','Cómo llegó'],['producto','Producto'],['categoria','Categoría'],['volumen','Volumen']];
 // Barras: [texto, lo que dice a la derecha, ancho de 0 a 100, si es de compras].
 const barras=l=>'<ul class="cm-barras">'+l.map(([t,n,w,si])=>'<li><span>'+t+'</span><b>'+n+'</b><i'+(si?' class="cm-si"':'')+'><i style="width:'+Math.min(100,w)+'%"></i></i></li>').join('')+'</ul>',cuentan=l=>{const max=Math.max(1,...l.map(x=>x.n));return barras(l.map(x=>[esc(x.v),x.n,100*x.n/max]));};
 const panel=(t,x,k='')=>'<section'+(k?' class="'+k+'"':'')+'><h4>'+t+'</h4>'+x+'</section>',poco=t=>'<p>'+t+'</p>';
 const DETALLE={
  nuevas(m,s,a){
   const de=k=>(m.desglose[k]||[]).filter(x=>x.v!=null).sort((x,z)=>z.n-x.n).slice(0,6),pasos=[['Les contestamos',m.contestadas],['Les pasamos precios',m.cotizadas],['Compraron',m.primer_pedido,true],['Se perdieron',m.perdidas]],piden=de('producto'),llego=de('llego');
   return panel('Qué pasó ese mes',barras(pasos.map(([t,n,si])=>[t,n,100*n/Math.max(1,m.nuevas,...pasos.map(x=>x[1])),si]))+(a.volvieron?poco('Además, '+(a.volvieron===1?'una persona que ya había escrito volvió':a.volvieron+' personas que ya habían escrito volvieron')+' a escribir.'):''))+
    panel('Qué piden',piden.length?cuentan(piden):poco('Todavía no hay datos de ese mes.'))+panel('Cómo llegaron',llego.length?cuentan(llego):poco('Ninguno lo dijo ese mes.'))+
    panel('Piden y no trabajamos',a.no_hay.length?'<span class="cm-marcas">'+a.no_hay.map(x=>'<span class="cm-marca">'+esc(x.v)+' '+x.n+'</span>').join('')+'</span>':poco('Nada anotado ese mes.'));
  },
  compraron(m,s){
   const k=s.corte||'rubro',l=((s.solo_mes===false?m.desglose_todo:m.desglose)[k]||[]).slice().sort((x,z)=>(x.v==null)-(z.v==null)||z.c-x.c||z.n-x.n).filter((x,i)=>i<6||x.v==null),elige=(n,t,o,v)=>'<select data-ver="'+n+'" aria-label="'+t+'">'+o.map(([x,y])=>'<option value="'+x+'"'+(x===v?' selected':'')+'>'+y+'</option>').join('')+'</select>';
   return panel('Quiénes compraron','<div class="cm-ver">'+elige('corte','Ver por',CORTES,k)+elige('solo_mes','De cuándo',[['1','Este mes'],['','Desde siempre']],s.solo_mes===false?'':'1')+'</div>'+(l.length?barras(l.map(x=>[x.v==null?'<i>Sin dato</i>':esc(x.v),x.c+' de '+x.n,100*x.c/x.n,true])):poco('No hay datos de ese mes.')))+
    panel('Por qué se perdieron'+(m.perdidas?' '+m.perdidas:''),m.motivos.length?barras(m.motivos.map(x=>[esc(x.motivo),x.n,100*x.n/m.perdidas])):poco('Ese mes no se perdió ninguna.'));
  },
  tardamos(m,s,a,p,mesAnt){
   const H=new Map(a.horas),hs=[...H.keys()],de=Math.min(8,...hs),ha=Math.max(18,...hs),alto=Math.max(1,...H.values()),picos=[...H].sort((x,z)=>z[1]-x[1]||x[0]-z[0]).slice(0,2).map(x=>x[0]).sort((x,z)=>x-z),li=(t,n,x)=>'<li><span>'+t+(x?'<small>En '+mesAnt+': '+x+'</small>':'')+'</span><b>'+n+'</b></li>';
   return panel('Cómo venimos contestando','<ul class="cl-lista cm-datos-mes">'+li('A quien escribe por primera vez',duracion(a.minutos_nuevos),p.minutos_nuevos!=null&&duracion(p.minutos_nuevos))+li('En menos de '+m.minutos+' minutos',a.respondidos?pct(a.a_tiempo,a.respondidos):'—',p.respondidos&&pct(p.a_tiempo,p.respondidos))+li('Siguen sin respuesta',a.sin_contestar,(p.respondidos||p.sin_contestar)&&String(p.sin_contestar))+'</ul>'+poco('Es lo que tardamos en la mitad de los casos, contando solo el horario de atención. Incluye a los clientes.'))+
    panel('A qué hora escriben',a.horas.length?poco('Lo más fuerte es a las '+y(picos.map(String))+'.')+'<ol class="cm-horas">'+Array.from({length:ha-de+1},(_,i)=>{const k=de+i,n=H.get(k)||0;return '<li title="A las '+k+': '+n+'"'+(picos.includes(k)?' class="cm-pico"':'')+'><b>'+(picos.includes(k)?n:'')+'</b><i style="height:'+(n?Math.max(4,Math.round(110*n/alto)):1)+'px"></i><span>'+k+'</span><span class="m-oculto">: '+n+'</span></li>';}).join('')+'</ol>':poco('No hay datos de ese mes.'));
  },
  recuperados(m,s,a){
   const r=a.recuperar,suma=k=>MOTIVOS.reduce((n,x)=>n+(r[x]?.[k]||0),0),es=suma('escritos'),lleva=a.llevaron.map(x=>Operacion.conMedida(x.q,x.m)),lineas=[['sin_respuesta','Nadie les había contestado'],['no_siguio','No habían respondido más'],['dejo','Habían dejado de comprar']].filter(([k])=>r[k]).map(([k,t])=>'<li><span>'+t+'</span><b>'+uno(r[k].escritos,'escrito','escritos')+', '+uno(r[k].compraron,'compró','compraron')+'</b></li>').join('');
   return panel('Qué pasó con los que volvimos a escribir',es?barras([['Les escribimos',es,100],['Contestaron',suma('contestaron'),100*suma('contestaron')/es],['Compraron',a.recuperados,100*a.recuperados/es,true]]):poco('Ese mes no se le volvió a escribir a nadie.'))+
    panel('Quiénes eran',es?'<ul class="cl-lista cm-datos-mes">'+lineas+(a.pedidos?'<li><span>Se llevaron, en '+uno(a.pedidos,'pedido','pedidos')+'</span><b>'+esc(y(lleva))+'</b></li>':'')+'</ul>':poco('Aparecen cuando se le escribe a alguien desde la columna Recuperar.'))+
    '<p class="cm-nota"><b>Recuperado</b> es a quien le volvimos a escribir desde Recuperar y compró dentro de los '+m.dias_compra+' días. En plata no se puede medir: los pedidos no guardan el importe.</p>';
  }
 };
 function numeros(m,s){
  const a=m.medidas,p=m.antes,k=DETALLE[s.detalle]?s.detalle:'compraron',ant=new Date(m.mes+'T12:00:00Z');ant.setUTCMonth(ant.getUTCMonth()-1);const mesAnt=MESES[ant.getUTCMonth()],hubo=p.nuevas||p.respondidos,es=MOTIVOS.reduce((n,x)=>n+(a.recuperar[x]?.escritos||0),0);
  const num=(v,t,n,x)=>'<button type="button" data-op="detalle" data-k="'+v+'" aria-expanded="'+(v===k)+'"><span>'+t+'</span><strong>'+String(n).replace(/ ([a-zí]+)/g,'<small>$1</small>')+'</strong><em>'+(x||'&nbsp;')+'</em></button>';
  return '<div class="cm-cuatro">'+num('nuevas','Consultas nuevas',m.nuevas,hubo&&'En '+mesAnt+': '+p.nuevas)+num('compraron','Compraron',m.primer_pedido,hubo&&'En '+mesAnt+': '+p.primer_pedido)+num('tardamos','Tardamos en contestar',duracion(a.minutos),p.respondidos&&'En '+mesAnt+': '+duracion(p.minutos))+num('recuperados','Recuperados',a.recuperados,es?'Les escribimos a '+es:'No le escribimos a nadie')+'</div>'+
   '<div class="cm-detalle cm-de-'+k+'">'+DETALLE[k](m,s,a,p,mesAnt)+'</div>';
 }

 const primero=(f,n=0)=>{const d=new Date((f||hoyArg()).slice(0,8)+'01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+n);return d.toISOString().slice(0,10);};
 // s: {mes, detalle, corte, solo_mes}; desde: desde cuándo se guardan los mensajes.
 function dibujar(s,desde){
  const m=s.mes;if(!m)return '<p class="cl-nada">Cargando…</p>';const f=m.mes,t=MESES[+f.slice(5,7)-1]+' '+f.slice(0,4),ir=(n,i,x,no)=>'<button type="button" class="cl-btn" data-op="mes" data-k="'+primero(f,n)+'" aria-label="'+x+'"'+(no?' disabled':'')+'>'+mIco(i)+'</button>';
  return '<div class="cm-mes">'+ir(-1,'chevron-left','Mes anterior',f<=(desde?primero(ClientesGrupos.f.diaDe(desde)):primero('',-3)))+'<h2>'+t[0].toUpperCase()+t.slice(1)+'</h2>'+ir(1,'chevron-right','Mes siguiente',f>=primero(''))+'</div>'+numeros(m,s);
 }
 return {dibujar};
})();
