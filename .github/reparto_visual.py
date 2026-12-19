import json, re, html, subprocess, tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
root=Path.cwd()
source=(root/'index.html').read_text()
styles='\n'.join(re.findall(r'<link [^>]*rel="stylesheet"[^>]*>|<style[^>]*>.*?</style>',source,re.S))
out=Path('capturas')
out.mkdir(exist_ok=True)
markup="""<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self' 'unsafe-inline' file:; style-src 'self' 'unsafe-inline' file:; font-src 'self' data:; img-src 'self' data:; connect-src 'none'">
"""+styles+"""</head><body class="reparto-vivo">
<div id="appShell"><header><span class="m-marca hdr-marca" role="img" aria-label="Marcial Distribuidora"><img src="marca/logo/logo-horizontal.svg" alt="" width="196" height="36"></span><h1 id="appTitle">Reparto</h1></header><main><div id="tab-reparto" class="tab-panel active"></div></main></div>
<div hidden id="res"></div>
<script>
const screenQA='SCREEN_QA', ipad=screenQA.startsWith('ipad'),state={pin:'QA',who:'QA',hojas:[]},activeTab='reparto';
if(ipad)Object.defineProperty(navigator,'userAgent',{value:'iPad'});
Object.defineProperty(navigator,'onLine',{value:false});
if(!ipad)document.body.classList.add('rv-lectura');
const check=[], by=s=>document.querySelector(s);
const record=()=>by('#res').textContent=JSON.stringify(check);
const test=(ok,msg)=>{check.push([!!ok,msg]);record()};
window.onerror=(message,file,row)=>test(false,String(message).slice(0,110)+' at '+row);
window.onunhandledrejection=e=>test(false,String(e.reason).slice(0,120));
const day='2026-12-18';
const pedido=(pedido,cliente,pos)=>{let tareas=['Panceta ahumada','Queso cheddar','Papas congeladas','Pan de hamburguesa'].map((producto,j)=>({id:pedido+j,producto,cantidad:j+1,medida:j<2?'kg':'caja',zona:['Frío','Frío','Freezer','Secos'][j],detalle:j?'':'Fetear sin cuero',hecho:false,imagenes:[],pesar:j<2}));
return {pedido,cliente,pos,tareas,notas:'Separar en dos bolsas',turno:'manana',fecha:day,items:tareas,etapa:'preparando',bajas:{},controles:{},cargas:{},geo:[-31.62+pos/100,-60.70+pos/200],direccion:'Calle de ejemplo '+pos,prueba:false}};
const A=pedido('A','Rotisería del Parque',1),B=pedido('B','Café Las Acacias',2),C=pedido('C','Pizzería Central',3);
const w={id:'R1',fecha:day,version:1,estado:'Preparando',paradas:[A,B],total:2,terminadas:0,separados:[],nombre:'Ruta 1 · 18/12',prueba:false};
const otra={...w,id:"R2",creado:"2026-12-18T12:48:20Z"};w.creado="2026-12-18T12:35:11Z";
const lista={hoy:day,plan:!ipad,oficina:!ipad,viajes:screenQA==="pc-elegir"?[w,otra]:[w],libres:ipad?[]:[C],dias:{}};
window.PuestosMarcial={permite:()=>true,accion:()=>true};
const calls=[];
if(screenQA==='pc-corregir'||screenQA==='ipad-pasos')A.tareas[0].hecho=true;
if(screenQA==='pc-pin')C.geo=null;
if(screenQA==='pc-salida'){w.estado='En la calle';w.salida='2026-12-18T12:35:00Z'}
window.UbicacionCliente={elegir:async()=>({latitud:-31.60,longitud:-60.69})};
const sb={from(table){return {select(){return this},is(){return this},eq(){return this},async maybeSingle(){return {data:table==='pedidos'?{cliente_id:7,direccion_id:8,cliente:C.cliente,direccion:C.direccion,estado:'Pendiente',retiro:false}:{id:8,cliente_id:7,direccion:C.direccion}}}}},rpc:async(name,args)=>{
const {x}=args;
if(name==='cliente_destino_ubicar'&&args.p_id===8){calls.push(name);return {}}
if(x.a==='corregirPaso'&&x.paso==='armado'&&x.i==='A0'&&x.k==='A'){
 calls.push(x.a); A.tareas[0].hecho=false; w.version++;return {data:{detalle:w,v:w.id}}
}
if(x.a==='deshacerSalida'&&x.enDeposito==='si'){calls.push(x.a);w.estado='Preparando';w.salida=null;w.version++;return {data:{detalle:w,v:w.id}}}
if(!['lista','detalle','estados'].includes(x.a))throw Error('Acción fuera de prueba');return {data:x.a==='lista'?lista:x.a==='detalle'?w:{}}}};
</script>
<script src="marca/marca.js"></script><script src="reparto-mapa.js"></script><script src="viajes.js"></script><script src="retiros-express.js"></script>
<script>
const delay=ms=>new Promise(y=>setTimeout(y,ms));
const click=async(s)=>{const el=by(s);if(!el)throw Error('Falta '+s);el.click();await delay(100)};
const action=a=>'[data-a2="'+a+'"]';
const dims=el=>{let r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(Math.round)};
async function runQA(){
 ViajesMarcial.montar(by('#tab-reparto'));await delay(350);
 if(screenQA==='ipad-pasos'){
  await click(action('pasos'));await click(action('verPaso')+'[data-k="carga"]');
  test(by('dialog .cargado').dataset.ped==='B','orden inverso en iPad');
  test(by('dialog [aria-pressed="true"]').dataset.k==='carga','pestaña actual');
  await click('dialog summary');test(calls.length===0,'consulta sin escritura');
 }else if(ipad){
  const tarjeta=by('.reunir');test(tarjeta&&by('.reunir .destino').innerText===A.cliente,'cliente en el resumen');
  test(document.querySelectorAll('.reunir .actual').length===2&&document.querySelectorAll('.reunir .renglon').length===4,'4 productos, 2 de frío');
  if(screenQA==='ipad-peso'){await click('.reunir .renglon span');test(!!by('input[data-f="pesada"]'),'tocar producto abre cámara de pesaje')}
  else test(dims(by('.reunir .go'))[3]>=44,'acción grande');
 }else if(screenQA==='pc-pin'){
  await click(action('ponerPin'));
  test(calls.length===1&&calls[0]==='cliente_destino_ubicar','destino alternativo');
  test(!by(action('ponerPin'))&&C.geo[0]===-31.60,'pin en la tarjeta');
  const retiro={retiro:true,id:'QA',cliente:'QA',estado:'Pendiente'};
  test(RetiroExpress.boton(retiro,true).includes('rx-rapido'),'cámara retiro');
  test(!RetiroExpress.boton({...retiro,estado:'Despachado'},true),'sin editar despachado');
  PuestosMarcial.accion=k=>k!=='pedido.foto_retiro';
  test(!RetiroExpress.boton(retiro,true),'cámara por permiso');
 }else if(screenQA==='pc-salida'){
  await click(action('ver'));await click(action('errorSalida'));
  test(!calls.length,'salida pide confirmar');
  await click(action('confirmarRegresoCarga'));test(!by(action('errorSalida'))&&calls[0]==='deshacerSalida','deshacer salida');
 }else if(screenQA==='pc-elegir'){
  await click(action('elegirRuta'));const dlg=by('#vj-panel');
  test(dlg.innerText.includes('09:35')&&dlg.innerText.includes('09:48'),'rutas homónimas');
  const rect=dlg.getBoundingClientRect();
  test(Math.abs(rect.top+rect.height/2-innerHeight/2)<18&&Math.abs(rect.left+rect.width/2-innerWidth/2)<18,'selector centrado '+dims(dlg));
 }else if(screenQA!=='pc-bandeja'){
  await click(action('ver'));await click(action('ficha'));
  test(!!by(action('reorden')),'acceso desde ficha');
  if(screenQA==='pc-corregir'){
   await click(action('elegirCobro')+'[data-i="Cobrar"]');
   await click(action('verPaso')+'[data-k="carga"]');
   test(by('.cargado').dataset.ped==='B','carga inversa');
   await click(action('verPaso')+'[data-k="armado"]');
   await click('.cargado summary');
   await click('.cargado '+action('ficha'));
   test(by('#vj-instruccion').value==='Cobrar','conserva elección de cobro');
   await click(action('revisarPaso'));await click(action('elegirPaso')+'[data-i="armado"]');
   await click(action('productoPaso'));
   test(!calls.length&&by(action('confirmarPaso')),'corrección requiere confirmación');
   await click(action('confirmarPaso'));test(calls[0]==='corregirPaso'&&!A.tareas[0].hecho,'reabrir producto');
  }
  if(screenQA==='pc-ruta'){
   await click(action('pendientes'));await click(action('incorporarEn'));await delay(200);
   const fila=by('.rt-revisar.nueva'), r=fila.getBoundingClientRect(), fin=fila.previousElementSibling.getBoundingClientRect();
   const drag=(type,y)=>fila.dispatchEvent(new PointerEvent(type,{pointerId:2,pointerType:'mouse',isPrimary:true,button:0,clientX:r.left+30,clientY:y,bubbles:true,cancelable:true}));
   drag('pointerdown',r.top+r.height/2);drag('pointermove',fin.top+fin.height/2);drag('pointerup',fin.top+fin.height/2);await delay(150);
   test(by('#vj-revision').children[1].classList.contains('nueva'),'alta movida al segundo lugar');
   test(document.querySelectorAll('.leaflet-marker-icon').length>=3,'pines de Leaflet');
  }
 }else test(!!by(action('elegirRuta')),'agregar desde la tarjeta');
 await delay(350);
 if(screenQA==='pc-ruta')test(by('#vj-revision [data-orden]')&&!by(action('arriba'))&&!by(action('abajo')),'paradas arrastrables sin flechas');
 const alvo=by(ipad?'.guia':screenQA==='pc-ficha'?'.revision':['pc-corregir','pc-salida'].includes(screenQA)?'.vj-etapas':'.rt-board');
 test(alvo&&alvo.clientWidth>0,'región visible '+(alvo?dims(alvo):'-'));
 test(document.documentElement.scrollWidth<=innerWidth,'sin desborde horizontal');
 const bad=Array.from(document.querySelectorAll('#vj button,.destino,.rt-revisar,.accion,.renglon')).filter(el=>el.offsetWidth&&el.scrollWidth>el.clientWidth+3);
 test(!bad.length,'sin recortes '+bad.map(x=>x.className).join(' '));
 test(!by('#vj-aviso')?.innerText?.trim(),'sin alertas');
 test(true,'fin');
}
runQA().catch(e=>test(false,String(e)));
</script></body></html>"""
Path('Mini.java').write_text("""
import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.File;
public class Mini{
 public static void main(String[] args)throws Exception{
  BufferedImage source=ImageIO.read(new File(args[0]));
  double factor=Math.min(760.0/source.getWidth(),700.0/source.getHeight());
  int w=(int)(factor*source.getWidth()),h=(int)(factor*source.getHeight());
  BufferedImage mini=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);
  Graphics2D graph=mini.createGraphics();
  graph.drawImage(source.getScaledInstance(w,h,Image.SCALE_AREA_AVERAGING),0,0,null);
  graph.dispose();
  ImageIO.write(mini,"jpg",System.out);
 }
}
""")
subprocess.run(['javac','Mini.java'],check=True)
failed=[]
for scene,width,height in [('ipad-resumen',768,1024),('ipad-peso',1024,768),('pc-bandeja',1920,1080),('pc-ficha',1366,768),('pc-ruta',1440,900),('pc-elegir',1366,768),('pc-pin',1366,768),('pc-corregir',1366,768),('ipad-pasos',768,1024),('pc-salida',1366,768)]:
 page=root/'prueba_local.html'
 page.write_text(markup.replace('SCREEN_QA',scene))
 with tempfile.TemporaryDirectory() as profile:
  result=subprocess.run(['google-chrome','--headless','--disable-gpu','--disable-background-networking','--no-first-run','--disable-dev-shm-usage','--user-data-dir='+profile,'--virtual-time-budget=4500','--window-size='+str(width)+','+str(height),'--screenshot='+str(out/(scene+'.png')),'--dump-dom','http://127.0.0.1:'+str(server.server_port)+'/'+page.name],capture_output=True,text=True,timeout=25)
 m=re.search(r'<div [^>]*id="res"[^>]*>(.*?)</div>',result.stdout,re.S)
 checks=json.loads(html.unescape(m.group(1))) if m and m.group(1) else []
 print('VISUAL',scene,json.dumps(checks),flush=True)
 if scene in ('pc-ficha','pc-ruta','ipad-pasos','pc-corregir') and (out/(scene+'.png')).exists():
  import base64,shutil
  if shutil.which('java'):
   pic=subprocess.check_output(['java','-Djava.awt.headless=true','Mini',str(out/(scene+'.png'))])
   encoded=base64.b64encode(pic).decode()
   for i in range(0,len(encoded),2048):print('QA_IMG',scene,encoded[i:i+2048])
 if not checks: print(result.stderr[-340:])
 if not checks or not all(x[0] for x in checks) or checks[-1][1]!='fin': failed.append(scene)
if failed: raise SystemExit('Revisar '+str(failed))
