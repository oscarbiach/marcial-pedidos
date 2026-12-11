import base64
import unittest
from aiohttp.test_utils import TestClient, TestServer
from servidor import application

ORIGIN = "https://oscarbiach.github.io"

class FakeCamera:
    def __init__(self, frame, demo=False):
        self.frame, self.demo, self.at, self.live = frame, demo, "2026-12-11T14:00:00Z", True
    def ready(self):
        return self.live
    async def lifecycle(self, app):
        yield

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
        self.assertEqual(await r.json(), {"camaras": [{"id":"entrada","nombre":"Entrada"},{"id":"patio","nombre":"Patio"}]})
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

if __name__ == "__main__":
    unittest.main()
