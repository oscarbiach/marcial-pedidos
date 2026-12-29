// Achica una foto JPG: menos tamaño y más compresión, sin servicios externos ni costo.
// Devuelve null si no conviene o no se puede; en ese caso se guarda el archivo original.
// Decodificar está en Decodificador.gs (jpeg-js 0.4.4, sin cambios).

// «corto» es la medida del lado más corto: una captura muy larga conserva el ancho y se sigue leyendo.
function achicarJpg_(entrada,corto,calidad){
 if(entrada.length<4||entrada[0]!==0xFF||entrada[1]!==0xD8)return null;
 // Sin tolerancia: una foto dañada se guarda tal cual, no una versión inventada.
 const foto=decode(entrada,{useTArray:true,formatAsRGBA:false,tolerantDecoding:false,maxResolutionInMP:50});
 const k=Math.min(1,corto/Math.min(foto.width,foto.height));
 const chica=k<1?reducir_(foto,Math.max(1,Math.round(foto.width*k)),Math.max(1,Math.round(foto.height*k))):foto;
 const salida=comprimir_(chica,calidad,giro_(entrada));
 return salida.length<entrada.length*.95?salida:null;
}

// Los celulares guardan la foto acostada y anotan aparte cómo girarla. Se lee esa anotación para no perderla.
function giro_(b){
 for(let i=2;i+10<b.length&&b[i]===0xFF;){
  const largo=b[i+2]<<8|b[i+3];
  if(b[i+1]===0xDA)break;
  if(b[i+1]===0xE1&&b[i+4]===0x45&&b[i+5]===0x78&&b[i+6]===0x69&&b[i+7]===0x66){
   const t=i+10,fin=i+2+largo,chico=b[t]===0x49;
   const n=(p,c)=>{let v=0;for(let j=0;j<c;j++)v=v*256+(b[p+(chico?c-1-j:j)]||0);return v;};
   const lista=t+n(t+4,4);
   for(let j=0,total=n(lista,2);j<total&&lista+14+j*12<=fin;j++){
    const p=lista+2+j*12;
    if(n(p,2)===0x0112){const g=n(p+8,2);return g>=2&&g<=8?g:1;}
   }
   return 1;
  }
  i+=2+largo;
 }
 return 1;
}

// Promedia los puntos de cada zona: así las letras y los números de la balanza se siguen leyendo.
function reducir_(foto,w,h){
 const tramos=(de,a)=>Array.from({length:a},(_,i)=>{
  const ini=i*de/a,fin=(i+1)*de/a,p=[];
  for(let j=Math.floor(ini);j<Math.min(de,Math.ceil(fin-1e-9));j++)p.push([j,(Math.min(fin,j+1)-Math.max(ini,j))*a/de]);
  return p;
 });
 const W=foto.width,o=foto.data,medio=new Float32Array(w*foto.height*3),r=new Uint8Array(w*h*3),tx=tramos(W,w),ty=tramos(foto.height,h);
 for(let y=0;y<foto.height;y++)for(let x=0;x<w;x++){
  let R=0,G=0,B=0;const t=tx[x];
  for(let q=0;q<t.length;q++){const p=(y*W+t[q][0])*3,f=t[q][1];R+=o[p]*f;G+=o[p+1]*f;B+=o[p+2]*f;}
  const d=(y*w+x)*3;medio[d]=R;medio[d+1]=G;medio[d+2]=B;
 }
 const n=w*3,fila=new Float32Array(n);
 for(let y=0;y<h;y++){
  fila.fill(0);
  for(const [j,f] of ty[y])for(let x=0,p=j*n;x<n;x++)fila[x]+=medio[p+x]*f;
  for(let x=0,d=y*n;x<n;x++)r[d+x]=fila[x]+.5;
 }
 return {width:w,height:h,data:r};
}

const ZIGZAG_=[0,1,8,16,9,2,3,10,17,24,32,25,18,11,4,5,12,19,26,33,40,48,41,34,27,20,13,6,7,14,21,28,35,42,49,56,57,50,43,36,29,22,15,23,30,37,44,51,58,59,52,45,38,31,39,46,53,60,61,54,47,55,62,63];
const CUANTO_LUZ_=[16,11,10,16,24,40,51,61,12,12,14,19,26,58,60,55,14,13,16,24,40,57,69,56,14,17,22,29,51,87,80,62,18,22,37,56,68,109,103,77,24,35,55,64,81,104,113,92,49,64,78,87,103,121,120,101,72,92,95,98,112,100,103,99];
const CUANTO_COLOR_=[17,18,24,47,99,99,99,99,18,21,26,66,99,99,99,99,24,26,56,99,99,99,99,99,47,66,99,99,99,99,99,99].concat(Array(32).fill(99));

// JPG común (4:2:0) con tablas de compresión calculadas para cada foto.
function comprimir_({width:w,height:h,data:o},calidad,giro){
 const escala=calidad<50?5000/calidad:200-calidad*2;
 const tabla=t=>t.map(v=>Math.min(255,Math.max(1,Math.floor((v*escala+50)/100))));
 const cuantos=[tabla(CUANTO_LUZ_),tabla(CUANTO_COLOR_)];
 const mx=Math.ceil(w/16),my=Math.ceil(h/16),W=mx*16,H=my*16;
 const Y=new Float32Array(W*H),U=new Float32Array(W*H/4),V=new Float32Array(W*H/4);
 for(let y=0;y<H;y++)for(let x=0;x<W;x++){
  const p=(Math.min(y,h-1)*w+Math.min(x,w-1))*3,r=o[p],g=o[p+1],b=o[p+2],c=(y>>1)*(W>>1)+(x>>1);
  Y[y*W+x]=.299*r+.587*g+.114*b-128;
  U[c]+=(-.168736*r-.331264*g+.5*b)/4;V[c]+=(.5*r-.418688*g-.081312*b)/4;
 }
 const cos=[];for(let u=0;u<8;u++)for(let x=0;x<8;x++)cos.push(Math.cos((2*x+1)*u*Math.PI/16)*(u?.5:Math.SQRT1_2/2));
 // Primera vuelta: valores de cada cuadradito de 8x8 y cuántas veces aparece cada símbolo.
 const veces=[0,1,2,3].map(()=>new Uint32Array(257)),pasos=[],previo=[0,0,0],tmp=new Float32Array(64),zz=new Int32Array(64);
 const bits=v=>32-Math.clz32(Math.abs(v));
 const anotar=(t,s,v,n)=>{veces[t][s]++;pasos.push(t<<8|s,v<0?v+(1<<n)-1:v);};
 const bloque=(plano,ancho,x0,y0,comp)=>{
  const c=comp?1:0,q=cuantos[c];
  for(let y=0;y<8;y++)for(let u=0;u<8;u++){let s=0;for(let x=0,p=(y0+y)*ancho+x0;x<8;x++)s+=plano[p+x]*cos[u*8+x];tmp[y*8+u]=s;}
  for(let i=0;i<64;i++){
   const pos=ZIGZAG_[i],u=pos&7,v=pos>>3;let s=0;for(let y=0;y<8;y++)s+=tmp[y*8+u]*cos[v*8+y];
   zz[i]=Math.round(s/q[pos]);
  }
  const dif=zz[0]-previo[comp];previo[comp]=zz[0];
  let n=bits(dif);anotar(c,n,dif,n);
  let ceros=0;
  for(let i=1;i<64;i++){
   if(!zz[i]){ceros++;continue;}
   while(ceros>15){anotar(2+c,0xF0,0,0);ceros-=16;}
   n=bits(zz[i]);anotar(2+c,ceros<<4|n,zz[i],n);ceros=0;
  }
  if(ceros)anotar(2+c,0,0,0);
 };
 for(let j=0;j<my;j++)for(let i=0;i<mx;i++){
  for(let k=0;k<4;k++)bloque(Y,W,i*16+(k&1)*8,j*16+(k>>1)*8,0);
  bloque(U,W>>1,i*8,j*8,1);bloque(V,W>>1,i*8,j*8,2);
 }
 const tablas=veces.map(tablaDe_),s=[];
 const marca=(m,datos)=>s.push(0xFF,m,(datos.length+2)>>8,(datos.length+2)&255,...datos);
 s.push(0xFF,0xD8);
 marca(0xE0,[0x4A,0x46,0x49,0x46,0,1,1,0,0,1,0,1,0,0]);
 if(giro>1)marca(0xE1,[0x45,0x78,0x69,0x66,0,0,0x4D,0x4D,0,0x2A,0,0,0,8,0,1,0x01,0x12,0,3,0,0,0,1,0,giro,0,0,0,0,0,0]);
 cuantos.forEach((q,i)=>marca(0xDB,[i,...ZIGZAG_.map(p=>q[p])]));
 marca(0xC0,[8,h>>8,h&255,w>>8,w&255,3,1,0x22,0,2,0x11,1,3,0x11,1]);
 tablas.forEach((t,i)=>marca(0xC4,[(i>>1)<<4|i&1,...t.largos,...t.valores]));
 marca(0xDA,[3,1,0,2,0x11,3,0x11,0,63,0]);
 // Segunda vuelta: escribe los datos con esas tablas.
 let caja=0,llenos=0;
 const poner=(v,n)=>{
  for(let i=n-1;i>=0;i--){caja=caja<<1|v>>i&1;if(++llenos===8){s.push(caja);if(caja===255)s.push(0);caja=0;llenos=0;}}
 };
 for(let i=0;i<pasos.length;i+=2){
  const t=pasos[i]>>8,simbolo=pasos[i]&255,n=t<2?simbolo:simbolo&15;
  poner(tablas[t].codigo[simbolo],tablas[t].largo[simbolo]);
  if(n)poner(pasos[i+1],n);
 }
 while(llenos)poner(1,1);
 s.push(0xFF,0xD9);
 return Uint8Array.from(s);
}

// Códigos más cortos para lo que más se repite, de hasta 16 pasos (procedimiento K.2 de la norma JPEG).
function tablaDe_(veces){
 const f=Array.from(veces),otros=Array(257).fill(-1),tam=Array(257).fill(0),cuenta=Array(64).fill(0);
 f[256]=1; // reservado: ningún código puede ser todo unos
 for(;;){
  let a=-1,b=-1;
  for(let i=0;i<257;i++)if(f[i]){if(a<0||f[i]<=f[a]){b=a;a=i;}else if(b<0||f[i]<=f[b])b=i;}
  if(b<0)break;
  f[a]+=f[b];f[b]=0;
  for(tam[a]++;otros[a]>=0;){a=otros[a];tam[a]++;}
  otros[a]=b;
  for(tam[b]++;otros[b]>=0;){b=otros[b];tam[b]++;}
 }
 for(const n of tam)if(n)cuenta[n]++;
 for(let i=63;i>16;i--)while(cuenta[i]>0){
  let j=i-2;while(!cuenta[j])j--;
  cuenta[i]-=2;cuenta[i-1]++;cuenta[j+1]+=2;cuenta[j]--;
 }
 let ult=16;while(ult&&!cuenta[ult])ult--;
 cuenta[ult]--;
 const valores=[];for(let n=1;n<64;n++)for(let i=0;i<256;i++)if(tam[i]===n)valores.push(i);
 const largos=cuenta.slice(1,17),codigo=[],largo=[];
 for(let n=1,c=0,k=0;n<=16;n++,c<<=1)for(let i=0;i<largos[n-1];i++,k++,c++){codigo[valores[k]]=c;largo[valores[k]]=n;}
 return {largos,valores,codigo,largo};
}
