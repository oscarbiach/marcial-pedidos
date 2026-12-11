import base64
import asyncio
import unittest
import tempfile
import ssl
import plistlib
from pathlib import Path
from unittest.mock import patch, AsyncMock
from datetime import datetime, timedelta, timezone
from cryptography import x509
from preparar_red import prepare, renew
from aiohttp.test_utils import TestClient, TestServer
from servidor import application, Camera

ORIGIN = "https://oscarbiach.github.io"

class FakeCamera:
    def __init__(self, frame, demo=False):
        self.frame, self.demo, self.at, self.live = frame, demo, "2026-12-11T14:00:00Z", True
    def ready(self):
        return self.live
    async def lifecycle(self, app):
        yield
    async def position(self):
        self.moves = getattr(self, 'moves', 0) + 1
        return True

class CameraTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.a, self.b = FakeCamera(b"foto-a"), FakeCamera(b"foto-b")
        app = application(self.a, "secreto-test", True, cameras={"entrada": ("Entrada", self.a), "patio": ("Patio", self.b)})
        self.client = TestClient(TestServer(app))
        await self.client.start_server()
        self.headers = {"Origin": ORIGIN, "Authorization": "Basic " + base64.b64encode(b"marcial:secreto-test").decode()}
    async def asyncTearDown(self):
        await self.client.close()
    async def test_catalog_selection_and_stale(self):
        r = await self.client.get("/api/camaras", headers=self.headers)
        self.assertEqual(await r.json(), {"camaras": [{"id":"entrada","nombre":"Entrada","movimiento":False},{"id":"patio","nombre":"Patio","movimiento":False}]})
        for key, content in [("entrada", b"foto-a"), ("patio", b"foto-b")]:
            r = await self.client.get("/api/camaras/"+key+"/foto.jpg",headers=self.headers)
            self.assertEqual(await r.read(),content)
            self.assertEqual(r.headers["Cache-Control"],"no-store")
        self.a.live=False
        r=await self.client.get("/api/camaras/entrada/foto.jpg",headers=self.headers)
        self.assertEqual(r.status,503)
        r=await self.client.get("/api/camaras/unknown/estado",headers=self.headers)
        self.assertEqual(r.status,404)
    async def test_cors_and_auth(self):
        r=await self.client.get("/api/camaras",headers={"Origin":ORIGIN})
        self.assertEqual(r.status,401)
        self.assertEqual(r.headers["Access-Control-Allow-Origin"],ORIGIN)
        self.assertNotIn("WWW-Authenticate",r.headers)
        r=await self.client.get("/api/camaras",headers={**self.headers,"Origin":"https://ajeno.test"})
        self.assertEqual(r.status,403)
        self.assertNotIn("Access-Control-Allow-Origin",r.headers)
        r=await self.client.options("/api/camaras",headers={"Origin":ORIGIN,"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization","Access-Control-Request-Private-Network":"true"})
        self.assertEqual(r.status,204)
        self.assertEqual(r.headers["Access-Control-Allow-Private-Network"],"true")
        self.assertEqual(r.headers["Access-Control-Allow-Headers"],"Authorization")
        r=await self.client.get("/api/camaras",headers={"Sec-Fetch-Site":"cross-site"})
        self.assertEqual(r.status,403)
        r=await self.client.get("/api/camaras",headers={**self.headers,"Host":"malicious.test"})
        self.assertEqual(r.status,403)
    async def test_demo_identification(self):
        self.b.demo=True
        r=await self.client.get("/api/camaras/patio/estado",headers=self.headers)
        self.assertEqual((await r.json())["modo"],"ensayo")

    async def test_position_is_explicit_authenticated_post(self):
        path='/api/camaras/entrada/abrir'
        r=await self.client.get(path,headers=self.headers)
        self.assertEqual(r.status,405)
        r=await self.client.post(path,headers={'Origin':ORIGIN})
        self.assertEqual(r.status,401)
        r=await self.client.post(path,headers={**self.headers,'Origin':'https://ajeno.test'})
        self.assertEqual(r.status,403)
        self.assertFalse(hasattr(self.a,'moves'))
        r=await self.client.options(path,headers={'Origin':ORIGIN,'Access-Control-Request-Method':'POST'})
        self.assertEqual(r.status,204)
        r=await self.client.post(path,headers=self.headers)
        self.assertEqual(r.status,200)
        self.assertEqual(self.a.moves,1)
        for _ in range(3):
            await self.client.get('/api/camaras/entrada/estado',headers=self.headers)
        self.assertEqual(self.a.moves,1)
        self.assertFalse(hasattr(self.b,'moves'))

    async def test_manual_move_requires_auth_and_valid_direction(self):
        device=Camera('',False,ptz={'url':'http://camera.test/ptz','perfil':'perfil'})
        self.a.move=device.move
        device.command_ptz=AsyncMock()
        path='/api/camaras/entrada/mover/derecha'
        r=await self.client.get(path,headers=self.headers)
        self.assertEqual(r.status,405)
        r=await self.client.post(path,headers={'Origin':ORIGIN})
        self.assertEqual(r.status,401)
        device.command_ptz.assert_not_awaited()
        r=await self.client.post('/api/camaras/entrada/mover/invalid',headers=self.headers)
        self.assertEqual(r.status,400)
        r=await self.client.post(path,headers=self.headers)
        self.assertEqual(r.status,200)
        self.assertEqual(device.command_ptz.await_args_list[0].args[0],'ContinuousMove')
        self.assertIn('<tptz:Timeout>PT1S</tptz:Timeout>',device.command_ptz.await_args_list[0].args[1])
        self.assertEqual(device.command_ptz.await_args_list[-1].args[0],'Stop')
        device.command_ptz.reset_mock()
        device.command_ptz.side_effect=[OSError('Corte de red'),None]
        r=await self.client.post(path,headers=self.headers)
        self.assertEqual(r.status,503)
        self.assertEqual(device.command_ptz.await_args_list[-1].args[0],'Stop')

class CertificateTests(unittest.IsolatedAsyncioTestCase):
    async def test_trust_profile_tls_and_renewal_keep_same_ca(self):
        with tempfile.TemporaryDirectory() as directory:
            folder=Path(directory)
            prepare(folder,'192.168.1.20')
            target=folder/'tls'
            profile=plistlib.loads((target/'Marcial-Camaras.mobileconfig').read_bytes())
            self.assertEqual(profile['PayloadContent'][0]['PayloadType'],'com.apple.security.root')
            self.assertNotIn(b'PRIVATE KEY',(target/'Marcial-Camaras.mobileconfig').read_bytes())
            context=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
            context.load_cert_chain(target/'servidor.pem',target/'servidor-key.pem')
            trusted=ssl.create_default_context(cafile=str(target/'ca.pem'))
            async def reply(reader,writer):
                writer.write(b'ok');await writer.drain();writer.close()
            server=await asyncio.start_server(reply,'127.0.0.1',0,ssl=context)
            try:
                reader,writer=await asyncio.open_connection('127.0.0.1',server.sockets[0].getsockname()[1],ssl=trusted,server_hostname='marcial-camaras.local')
                self.assertEqual(await reader.read(),b'ok')
                writer.close();await writer.wait_closed()
            finally:
                server.close();await server.wait_closed()
            original=(target/'ca.pem').read_bytes()
            self.assertFalse(renew(folder))
            future=datetime.now(timezone.utc)+timedelta(days=340)
            with patch('preparar_red.datetime') as clock:
                clock.now.return_value=future
                self.assertTrue(renew(folder))
            self.assertEqual((target/'ca.pem').read_bytes(),original)
            self.assertGreater(x509.load_pem_x509_certificate((target/'servidor.pem').read_bytes()).not_valid_after_utc,future+timedelta(days=350))


if __name__ == "__main__":
    unittest.main()
