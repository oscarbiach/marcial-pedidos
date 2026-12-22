import json, re, html, subprocess, tempfile
from pathlib import Path
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from threading import Thread
server=ThreadingHTTPServer(('127.0.0.1',0),SimpleHTTPRequestHandler)
Thread(target=server.serve_forever,daemon=True).start()
root=Path.cwd()
out=Path("capturas")
out.mkdir(exist_ok=True)
page=Path("prueba.html")
page.write_text("""<body><script src="ubicacion-cliente.js"></script><script>
const map={setView(){return this},on(){},remove(){},invalidateSize(){}};
const L={map:()=>map,tileLayer:()=>({addTo(){}}),divIcon(){},marker:()=>({addTo(){return this},on(){}})};
window.RepartoMapa={cargarLeaflet:async()=>{}};
window.fetch=async()=>({json:async()=>({features:[{properties:{street:'Calle',housenumber:123,city:'Santa Fe'}}]})});
window.sb={functions:{invoke:async()=>({data:{url:'https://maps.google.com/?q=-31.65,-60.71'}})}};
(async()=>{
for(const enlace of ['https://maps.app.goo.gl/ejemplo','https://www.google.com/maps/place/Calle+123/@-32,-61,15z/data=!3d-31.65!4d-60.71','https://www.google.com/maps?query=-31.65%2C-60.71']){
 const prom=UbicacionCliente.elegir({enlace});
 await new Promise(r=>setTimeout(r,100));
 document.querySelector('.uc-confirmar').click();
 const res=await prom;
 if(res.latitud!==-31.65||res.longitud!==-60.71||!res.direccion.includes('Calle 123'))throw Error('pin');
}
document.body.dataset.qa='bien';
})()
</script>""")
width,height,scene=1000,800,"maps"
with tempfile.TemporaryDirectory() as profile:
  result=subprocess.run(['google-chrome','--headless','--disable-gpu','--disable-background-networking','--no-first-run','--disable-dev-shm-usage','--user-data-dir='+profile,'--virtual-time-budget=4500','--window-size='+str(width)+','+str(height),'--screenshot='+str(out/(scene+'.png')),'--dump-dom','http://127.0.0.1:'+str(server.server_port)+'/'+page.name],capture_output=True,text=True,timeout=50)
  assert 'data-qa="bien"' in result.stdout,result.stdout[-250:]
  print("MAPS_OK")
# Comprobar los recursos públicos de Pages por separado. Sin sesiones ni consultas a pedidos.
import urllib.request,time,concurrent.futures
def comprobar(path):
  actual=(root/path).read_bytes()
  url='https://oscarbiach.github.io/marcial-pedidos/'+(path if path!='index.html' else '')
  if path not in ('sw.js','index.html'):url+='?v=edicion2212'
  for attempt in range(5):
    try:
      req=urllib.request.Request(url,headers={'Cache-Control':'no-cache','User-Agent':'Marcial-Pedidos-Release-Check'})
      with urllib.request.urlopen(req,timeout=12) as response:
        if response.status==200 and response.read()==actual:
          print('PAGES_OK',path,flush=True)
          return True
    except Exception as e:
      print('PAGES_RETRY',path,type(e).__name__,flush=True)
    if attempt<4:time.sleep(6)
  print('PAGES_DISTINTO',path,flush=True)
  return False
if 'edicion2212' in (root/'sw.js').read_text():
  with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
    if not all(list(pool.map(comprobar,["viajes.js","ubicacion-cliente.js","direcciones-pedido.js","sw.js","index.html"]))):
      raise SystemExit('Revisar versión de Pages')
