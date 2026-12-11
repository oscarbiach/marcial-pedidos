"""Dos accesos privados, mismas conexiones a las cámaras. Sin puertos públicos."""
import argparse
import asyncio
import json
import socket
import ssl
import time
from pathlib import Path

from aiohttp import web
from zeroconf import ServiceInfo
from zeroconf.asyncio import AsyncZeroconf
from servidor import Camera, application
from preparar_red import renew


def local_ip():
    with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as probe:
        # UDP connect selects the default interface without sending a packet.
        probe.connect(('192.0.2.1', 9))
        return probe.getsockname()[0]


async def run(folder):
    data = json.loads((folder / 'config.local.json').read_text(encoding='utf-8-sig'))
    cameras = {c['id']: (c['nombre'], Camera(c['rtsp'], False, c.get('posicion'), c.get('ptz'))) for c in data['camaras']}
    password = (folder / 'clave.local.txt').read_text().strip()
    if len(password) < 16:
        raise ValueError('Falta una clave de conexión segura')
    address = local_ip()
    renew(folder)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(folder / 'tls' / 'servidor.pem', folder / 'tls' / 'servidor-key.pem')
    first = next(iter(cameras.values()))[1]
    local = web.AppRunner(application(first, '', True, cameras=cameras), access_log=None)
    remote = web.AppRunner(application(first, password, False, cameras=cameras, manage_cameras=False), access_log=None)
    setup = web.Application()

    async def onboarding(request):
        return web.Response(text='''<!doctype html><html lang="es"><meta name="viewport" content="width=device-width,initial-scale=1"><meta charset="utf-8"><title>Cámaras Marcial · iPad</title><style>body{font:18px system-ui;max-width:680px;margin:40px auto;padding:20px;color:#173453}li{margin:20px 0}a{color:#14634f}code{overflow-wrap:anywhere}</style><h1>Cámaras en tu iPad</h1><p>Conectá el iPad al Wi-Fi del depósito y abrí esta página en Safari.</p><ol><li><a href="/Marcial-Camaras.mobileconfig">Descargar certificado de Marcial</a>.</li><li>Abrí Ajustes → General → VPN y gestión de dispositivos → Marcial Cámaras e instalá el perfil.</li><li>En Ajustes → General → Información → Ajustes de confianza de los certificados, habilitá <b>Marcial Camaras Local</b>.</li><li>En Marcial Pedidos, tocá el botón de cámara → Configurar conexión. Usá <code>https://marcial-camaras.local:19427/</code> y la clave de conexión que está en la PC de oficina.</li></ol><p>Si el navegador solicita acceso a la red local, permitilo. El video aparece dentro de Marcial. Esta PC debe permanecer encendida y conectada.</p></html>''', content_type='text/html', headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})

    async def certificate(request):
        return web.FileResponse(folder / 'tls' / 'Marcial-Camaras.mobileconfig', headers={'Content-Type':'application/x-apple-aspen-config','Content-Disposition':'attachment; filename="Marcial-Camaras.mobileconfig"'})

    setup.router.add_get('/', onboarding)
    setup.router.add_get('/Marcial-Camaras.mobileconfig', certificate)
    installer = web.AppRunner(setup, access_log=None)
    runners = [local, remote, installer]
    discovery = None
    try:
        for runner in runners:
            await runner.setup()
        await web.TCPSite(local, '127.0.0.1', 19426).start()
        await web.TCPSite(remote, address, 19427, ssl_context=context).start()
        await web.TCPSite(installer, address, 19428).start()
        discovery = AsyncZeroconf(interfaces=[address])
        service = ServiceInfo('_https._tcp.local.', 'Marcial Camaras._https._tcp.local.',
                              addresses=[socket.inet_aton(address)], port=19427, server='marcial-camaras.local.')
        await discovery.async_register_service(service)
        print('Cámaras disponibles en esta PC y en la red privada.', flush=True)
        checked = time.monotonic()
        while True:
            await asyncio.sleep(20)
            if local_ip() != address:
                raise RuntimeError('Cambió la red: reiniciar el servicio para actualizar la dirección')
            if any(c.worker.done() for _, c in cameras.values()):
                raise RuntimeError('Reiniciar una conexión detenida')
            if time.monotonic() - checked > 3600:
                if renew(folder):
                    context.load_cert_chain(folder / 'tls' / 'servidor.pem', folder / 'tls' / 'servidor-key.pem')
                checked = time.monotonic()
    finally:
        if discovery:
            await discovery.async_unregister_all_services()
            await discovery.async_close()
        for runner in reversed(runners):
            await runner.cleanup()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--carpeta', type=Path, required=True)
    args = parser.parse_args()
    asyncio.run(run(args.carpeta))
