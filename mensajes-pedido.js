/* De lo que alguien escribe («mandame para mañana 2 cajas de aceite y 5 kg de paleta») a renglones de pedido.
   Es cuenta del equipo: no usa IA ni consulta nada. Si no está seguro de un producto, no elige: lo deja para que lo elija una persona. */
(()=>{
 'use strict';
 const {palabras,parecida}=PreciosMensaje;
 const NUM={un:1,una:1,uno:1,dos:2,tres:3,cuatro:4,cinco:5,seis:6,siete:7,ocho:8,nueve:9,diez:10,doce:12,quince:15,veinte:20,media:.5,medio:.5};
 const MED=[[/^cajas?$|^cajon(es)?$|^bultos?$/,'caja'],[/^kgs?$|^kilos?$|^k$/,'kg'],[/^tiras?$/,'tira'],[/^(unidad(es)?|u|un|piezas?|hormas?|barras?|bolsas?|paquetes?|bidon(es)?|baldes?|latas?|frascos?|potes?|cilindros?)$/,'unidad']];
 const medida=w=>MED.find(([r])=>r.test(w))?.[1];
 // Palabras que no nombran un producto.
 const SOBRAN=new Set('de del la el los las lo un una y e o x con para por en a al me te nos mas hoy manana semana mes dia favor quiero queremos necesito mandame mandanos agregame sumame pasame hola buen buena dia tarde precio kg kilo gr g ml l lt litro cc siempre cada que hay sale lunes martes miercole miercoles jueve jueves vierne viernes sabado domingo feteado feteada fetear pieza'.split(' '));
 const sinTilde=t=>String(t??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 // «900ml» y «900 ml» son lo mismo.
 const partir=t=>palabras(String(t??'').replace(/(\d)(?=[a-z])/gi,'$1 ').replace(/([a-z])(?=\d)/gi,'$1 ')),nombra=t=>partir(t).filter(w=>!SOBRAN.has(w));
 const SIEMPRE=/\blo (de siempre|mismo)\b/;

 // [{q,m,frase,fetear}] de una lista escrita con comas, renglones o «y».
 function leer(texto){
  let ultima=null;const l=[];
  for(const parte of String(texto||'').split(/[;\n]+|,(?!\d)|\s+(?:y|e|más|mas)\s+(?!medi[oa]\b)/i)){
   const ws=parte.trim().split(/\s+/).filter(Boolean);let q=null,m=null,i=0;
   for(;i<ws.length;i++){
    const w=sinTilde(ws[i]).replace(/^x(?=\d)/,''),n=w.match(/^(\d+(?:[.,]\d+)?)(kgs?|kilos?|k)?$/),v=n?Number(n[1].replace(',','.')):NUM[w];
    if(v==null)continue;
    // Un número adentro del nombre («aceite 900», «harina 0000») es del producto, salvo que diga la medida («aceite 2 cajas»).
    const sigue=sinTilde(ws[i+1]).replace(/[^a-z]/g,''),md=n?.[2]?'kg':medida(sigue);
    if(!md&&nombra(ws.slice(0,i).join(' ')).length)continue;
    if(!n&&!md&&!nombra(ws.slice(i+1).join(' ')).length)continue;
    if(/^0\d/.test(w)||!(v>0))continue;
    q=v;m=md||null;ws.splice(i,md&&!n?.[2]?2:1);break;
   }
   const frase=ws.join(' ').replace(/^(de|del|x)\s+/i,'').trim(),t=nombra(frase);if(!t.length)continue;
   if(q!=null){m??=ultima;ultima=m;}
   l.push({q,m,frase:frase.replace(/[.!?¡¿]+$/,''),t,fetear:/\bfete/i.test(parte)});
  }
  return l;
 }
 // De una lista de nombres, los que más se parecen. completo: están todas las palabras que dijo.
 const indices=new WeakMap();
 function indice(nombres){let i=indices.get(nombres);if(!i)indices.set(nombres,i=nombres.map(n=>({n,w:partir(n)})));return i;}
 function parecidos(t,nombres){
  let mejor=0,l=[];
  for(const c of indice(nombres)){
   const n=t.filter(x=>c.w.some(w=>w===x||x.length>4&&parecida(x,w))).length;if(!n)continue;
   const p=n+(c.w[0]===t[0]?.5:0);if(p>mejor){mejor=p;l=[];}if(p===mejor)l.push(c.n);
  }
  return {l,completo:Math.floor(mejor)===t.length};
 }
 // prod vacío: hay que elegirlo entre `opciones`. Lo que ya compra decide entre los parecidos («el aceite» es el de siempre).
 function renglones(texto,{nombres,suele=[],ultimo}){
  if(SIEMPRE.test(sinTilde(texto)))return (ultimo?.renglones||[]).map(r=>({prod:r.p,q:r.q,m:r.m,fetear:r.f,sinCuero:r.s,frase:'',opciones:[]}));
  const de=new Map(nombres.map(n=>[sinTilde(n),n]));
  return leer(texto).map(r=>{
   const {l,completo}=parecidos(r.t,nombres),suyo=suele.map(n=>de.get(sinTilde(n))).find(n=>l.includes(n));
   return {prod:completo?suyo||(l.length===1?l[0]:''):'',q:r.q,m:r.m,fetear:r.fetear,frase:r.frase,opciones:l.slice(0,20)};
  });
 }

 // «para mañana», «para el jueves», «el 31/12»: el día de entrega, contando desde el día en que lo escribió. Sin día claro, vacío.
 const mas=(f,n)=>{const d=new Date(f+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10);};
 function entrega(texto,dia,hoy){
  const t=sinTilde(texto);let f='';
  const s=['domingo','lunes','martes','miercoles','jueves','viernes','sabado'].findIndex(x=>RegExp('\\b'+x+'\\b').test(t)),n=t.match(/\b(\d{1,2})\/(\d{1,2})\b/);
  if(/\bpasado manana\b/.test(t))f=mas(dia,2);
  else if(/(?<!\b(?:a|por|de|en) la )\bmanana\b/.test(t))f=mas(dia,1);
  else if(n&&n[2]>=1&&n[2]<=12&&n[1]>=1&&n[1]<=31){f=dia.slice(0,4)+'-'+n[2].padStart(2,'0')+'-'+n[1].padStart(2,'0');if(f<dia)f=(+dia.slice(0,4)+1)+f.slice(4);}
  else if(s>=0)f=mas(dia,(s-new Date(dia+'T12:00:00Z').getUTCDay()+7)%7||7);
  else if(/\bpara hoy\b|\bhoy (mismo|a la|si)\b/.test(t))f=dia;
  return {fecha:f>=hoy?f:'',turno:/\b(a|por|de) la manana\b|\btemprano\b/.test(t)?'manana':/\b(a|por) la tarde\b/.test(t)?'tarde':''};
 }
 window.MensajesPedido={leer,parecidos,renglones,entrega,nombra};
})();
