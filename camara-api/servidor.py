import argparse
import asyncio
import base64
import contextlib
import getpass
import hmac
import ipaddress
import json
import re
import os
import ssl
import time
import subprocess
from xml.sax.saxutils import escape
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from aiohttp import web, ClientSession, ClientTimeout, ClientError
import imageio_ffmpeg


BASE = "/api/camaras/entrada"
FRESH = 5
VIEWER = Path(__file__).with_name("visor.html")


class Camera:
    def __init__(self, source, demo, preset=None, ptz=None):
        self.demo = demo
        self.source = source
        self.frame = None
        self.stamp = 0
        self.at = None
        self.sequence = 0
        self.condition = asyncio.Condition()
        self.worker = None
        self.binary = imageio_ffmpeg.get_ffmpeg_exe()
        self.preset = preset
        self.ptz = ptz or preset
        self.pose_lock = asyncio.Lock()
        self.last_pose = 0

    async def command_ptz(self, method, inside, config=None):
        p = config or self.ptz
        action = 'http://www.onvif.org/ver20/ptz/wsdl/' + method
        body = ('<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope" xmlns:tt="http://www.onvif.org/ver10/schema" xmlns:tptz="http://www.onvif.org/ver20/ptz/wsdl"><s:Body>'
                f'<tptz:{method}><tptz:ProfileToken>' + escape(p['perfil']) + '</tptz:ProfileToken>'
                + inside + f'</tptz:{method}></s:Body></s:Envelope>')
        async with ClientSession(timeout=ClientTimeout(total=3)) as client:
            async with client.post(p['url'], data=body.encode(), headers={'Content-Type':f'application/soap+xml; charset=utf-8; action="{action}"', 'SOAPAction':f'"{action}"'}) as response:
                content = await response.text()
                if response.status != 200 or 'Fault' in content:
                    raise ValueError('La cámara rechazó el movimiento')

    async def move(self, direction):
        vectors = {'izquierda':(-1,0), 'derecha':(1,0), 'arriba':(0,1), 'abajo':(0,-1)}
        if direction not in vectors:
            raise web.HTTPBadRequest()
        if not self.ptz:
            raise web.HTTPConflict(text='Esta cámara no tiene control de movimiento')
        if self.pose_lock.locked():
            raise web.HTTPConflict(text='Movimiento en curso')
        async with self.pose_lock:
            x,y = vectors[direction]
            try:
                await self.command_ptz('ContinuousMove', f'<tptz:Velocity><tt:PanTilt x="{x}" y="{y}"/></tptz:Velocity><tptz:Timeout>PT1S</tptz:Timeout>')
                await asyncio.sleep(0.15)
            finally:
                # Corte en la propia cámara + Stop: no depende de soltar un botón ni del navegador.
                await self.command_ptz('Stop', '<tptz:PanTilt>true</tptz:PanTilt><tptz:Zoom>false</tptz:Zoom>')

    async def position(self):
        if not self.preset:
            return False
        async with self.pose_lock:
            if time.monotonic() - self.last_pose < 5:
                return True
            await self.command_ptz('GotoPreset', '<tptz:PresetToken>' + escape(self.preset['token']) + '</tptz:PresetToken>', self.preset)
            self.last_pose = time.monotonic()
            return True

    def ready(self):
        return self.frame is not None and time.monotonic() - self.stamp < FRESH

    def command(self):
        input_args = (
            ["-re", "-f", "lavfi", "-i", "testsrc2=size=640x360:rate=4"]
            if self.demo else
            ["-rtsp_transport", "tcp", "-timeout", "6000000", "-i", self.source]
        )
        return [self.binary, "-hide_banner", "-nostdin", "-loglevel", "error",
                *input_args, "-map", "0:v:0", "-an", "-sn", "-dn",
                "-vf", "fps=4,scale='min(960,iw)':-2", "-q:v", "5",
                "-c:v", "mjpeg", "-f", "mpjpeg", "pipe:1"]

    async def read_frame(self, stream):
        # FFmpeg's multipart output supplies an exact length for each JPEG.
        headers = (await stream.readuntil(b"\r\n\r\n")).split(b"\r\n")
        length = next((int(h.split(b":", 1)[1]) for h in headers
                       if h.lower().startswith(b"content-length:")), 0)
        if not 0 < length <= 8_000_000:
            raise ValueError("Fotograma inválido")
        return await stream.readexactly(length)

    async def pump(self):
        while True:
            proc = None
            try:
                proc = await asyncio.create_subprocess_exec(
                    *self.command(), stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.DEVNULL,
                    **({'creationflags': subprocess.CREATE_NO_WINDOW} if os.name == 'nt' else {}))
                while True:
                    frame = await asyncio.wait_for(self.read_frame(proc.stdout), timeout=12)
                    async with self.condition:
                        self.frame = frame
                        self.stamp = time.monotonic()
                        self.at = datetime.now(timezone.utc).isoformat(timespec="milliseconds")
                        self.sequence += 1
                        self.condition.notify_all()
            except (OSError, EOFError, ValueError, asyncio.LimitOverrunError, asyncio.TimeoutError):
                pass
            finally:
                async with self.condition:
                    self.frame = None
                    self.condition.notify_all()
                if proc is not None:
                    if proc.returncode is None:
                        with contextlib.suppress(ProcessLookupError):
                            proc.kill()
                    # Drain pipes before waiting, including on shutdown.
                    await proc.communicate()
            await asyncio.sleep(2)

    async def lifecycle(self, app):
        self.worker = asyncio.create_task(self.pump())
        try:
            yield
        finally:
            self.worker.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self.worker


def application(camera, password, loopback, cameras=None, allowed_origins=None, manage_cameras=True):
    cameras = cameras or {"entrada": ("Entrada", camera)}
    origins = set(allowed_origins or ["https://oscarbiach.github.io"])

    credentials = base64.b64encode(("marcial:" + password).encode()) if password else None

    @web.middleware
    async def protect(request, handler):
        if loopback and request.host.split(":")[0].lower() not in {"localhost", "127.0.0.1"}:
            raise web.HTTPForbidden()
        origin = request.headers.get("Origin")
        if origin and origin not in origins:
            raise web.HTTPForbidden()
        if not origin and request.headers.get("Sec-Fetch-Site") in {"cross-site", "same-site"}:
            raise web.HTTPForbidden()
        if request.method == "OPTIONS":
            if not origin or request.headers.get("Access-Control-Request-Method") not in {"GET", "POST"}:
                raise web.HTTPForbidden()
            return web.Response(status=204)
        if credentials:
            actual = request.headers.get("Authorization", "").encode()
            if not hmac.compare_digest(actual, b"Basic " + credentials):
                raise web.HTTPUnauthorized(headers={"WWW-Authenticate": 'Basic realm="Camara Marcial", charset="UTF-8"'})
        return await handler(request)

    app = web.Application(middlewares=[protect])
    if manage_cameras:
        for _, device in cameras.values():
            app.cleanup_ctx.append(device.lifecycle)

    async def headers(request, response):
        response.headers["Cache-Control"] = "no-store"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["X-Frame-Options"] = "SAMEORIGIN"
        if request.headers.get("Origin") in origins:
            response.headers["Access-Control-Allow-Origin"] = request.headers["Origin"]
            response.headers["Vary"] = "Origin"
            response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
            response.headers["Access-Control-Allow-Headers"] = "Authorization"
            if request.headers.get("Access-Control-Request-Private-Network") == "true":
                response.headers["Access-Control-Allow-Private-Network"] = "true"
        if request.headers.get("Origin"):
            response.headers.pop("WWW-Authenticate", None)
    app.on_response_prepare.append(headers)

    async def view(request):
        return web.Response(text=VIEWER.read_text(encoding="utf-8"), content_type="text/html")

    def selected(request):
        item = cameras.get(request.match_info.get("camera_id", "entrada"))
        if item is None:
            raise web.HTTPNotFound()
        return item[1]

    async def catalog(request):
        return web.json_response({"camaras": [{"id": key, "nombre": name, "movimiento": bool(getattr(device, 'ptz', None))} for key, (name, device) in cameras.items()]})

    async def status(request):
        camera = selected(request)
        return web.json_response({"camara": request.match_info.get("camera_id", "entrada"), "modo": "ensayo" if camera.demo else "rtsp",
                                  "estado": "en_vivo" if camera.ready() else "sin_senal",
                                  "ultimo_fotograma_utc": camera.at})

    async def position(request):
        device = selected(request)
        try:
            moved = await device.position()
        except (OSError, ValueError, asyncio.TimeoutError, ClientError):
            raise web.HTTPServiceUnavailable(text='No se pudo recuperar la posición')
        return web.json_response({'posicion': 'guardada' if moved else 'sin_cambios'})

    async def move(request):
        try:
            await selected(request).move(request.match_info['direction'])
        except (OSError, ValueError, asyncio.TimeoutError, ClientError):
            raise web.HTTPServiceUnavailable(text='No se pudo mover la cámara')
        return web.json_response({'ok': True})

    def require_live(camera):
        if not camera.ready():
            raise web.HTTPServiceUnavailable(text='{"error":"sin_senal"}', content_type="application/json",
                                             headers={"Retry-After": "2"})

    async def photo(request):
        camera = selected(request)
        require_live(camera)
        return web.Response(body=camera.frame, content_type="image/jpeg")

    async def live(request):
        camera = selected(request)
        require_live(camera)
        response = web.StreamResponse(headers={"Content-Type": "multipart/x-mixed-replace; boundary=marcial"})
        await response.prepare(request)
        last = -1
        try:
            while camera.ready():
                async with camera.condition:
                    await asyncio.wait_for(camera.condition.wait_for(
                        lambda: camera.sequence != last or not camera.ready()), timeout=FRESH)
                    if not camera.ready():
                        break
                    frame, last = camera.frame, camera.sequence
                head = f"--marcial\r\nContent-Type: image/jpeg\r\nContent-Length: {len(frame)}\r\n\r\n".encode()
                await asyncio.wait_for(response.write(head + frame + b"\r\n"), timeout=FRESH)
        except (ConnectionError, asyncio.TimeoutError):
            pass
        return response

    async def preflight(request):
        return web.Response(status=204)

    app.router.add_get("/", view)
    app.router.add_get("/api/camaras", catalog)
    app.router.add_get("/api/camaras/{camera_id}/estado", status)
    app.router.add_get("/api/camaras/{camera_id}/foto.jpg", photo)
    app.router.add_get("/api/camaras/{camera_id}/vivo.mjpeg", live)
    app.router.add_post("/api/camaras/{camera_id}/abrir", position)
    app.router.add_post("/api/camaras/{camera_id}/mover/{direction}", move)
    app.router.add_route("OPTIONS", "/api/{tail:.*}", preflight)
    return app


def main():
    arg = argparse.ArgumentParser(description="API de la cámara de entrada de Marcial.")
    arg.add_argument("--demo", action="store_true", help="Señal de prueba sin cámara")
    arg.add_argument("--host", default="127.0.0.1", help="127.0.0.1 o IPv4 privada de esta PC")
    arg.add_argument("--port", type=int, default=19426)
    arg.add_argument("--cert", help="Certificado HTTPS en PEM")
    arg.add_argument("--key", help="Clave del certificado en PEM")
    arg.add_argument("--config", help="JSON privado de cámaras: id, nombre y rtsp")
    args = arg.parse_args()
    local = args.host == "127.0.0.1"
    if not local:
        try:
            address = ipaddress.IPv4Address(args.host)
        except ValueError:
            arg.error("--host debe ser una IPv4 de la PC")
        if not any(address in ipaddress.ip_network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")):
            arg.error("Usá la IP privada de la PC de la oficina")
        if not args.cert or not args.key:
            arg.error("Para acceso desde el iPad se requieren --cert y --key")
    if bool(args.cert) != bool(args.key):
        arg.error("Indicá certificado y clave juntos")
    source = ""
    cameras = None
    if args.config:
        if args.demo:
            arg.error("No combines cámaras reales con --demo")
        try:
            data = json.loads(Path(args.config).read_text(encoding="utf-8-sig"))
            cameras = {}
            for entry in data["camaras"]:
                key, name, url = entry["id"], entry["nombre"], entry["rtsp"]
                if not re.fullmatch(r"[a-z0-9_-]+", key) or key in cameras or not name:
                    raise ValueError()
                parsed = urlsplit(url)
                if parsed.scheme != "rtsp" or not parsed.hostname:
                    raise ValueError()
                cameras[key] = (name, Camera(url, False, entry.get('posicion'), entry.get('ptz')))
            if not cameras:
                raise ValueError()
        except (OSError, ValueError, KeyError, TypeError):
            arg.error("Revisá el archivo privado de configuración de cámaras")
    elif not args.demo:
        source = os.environ.get("MARCIAL_CAMERA_RTSP") or getpass.getpass("URL RTSP de tu cámara (entrada oculta): ")
        try:
            parsed = urlsplit(source)
            ok = parsed.scheme == "rtsp" and bool(parsed.hostname)
        except ValueError:
            ok = False
        if not ok:
            arg.error("Se necesita la URL RTSP del equipo")
    password = ""
    if not local:
        password = os.environ.get("MARCIAL_VISOR_PASSWORD") or getpass.getpass("Elegí una clave para el visor (usuario marcial): ")
        if not password:
            arg.error("Falta la clave del visor")
    ctx = None
    if args.cert:
        ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        ctx.load_cert_chain(args.cert, args.key)
    if args.demo:
        print("Modo de ensayo. Las imágenes son sintéticas.", flush=True)
    web.run_app(application(Camera(source, args.demo), password, local, cameras=cameras),
                host=args.host, port=args.port, ssl_context=ctx, access_log=None)


if __name__ == "__main__":
    main()
