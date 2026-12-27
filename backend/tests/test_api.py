from contextlib import asynccontextmanager
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase

from httpx import ASGITransport, AsyncClient

from trace_api.main import create_app

API = "/api/v1"


@asynccontextmanager
async def running(database):
    app = create_app(database)
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
            yield client


class APITests(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.db = Path(temp.name) / "trace.db"
        self.client = await self.enterAsyncContext(running(self.db))

    async def test_frontend_and_seekable_video(self):
        home = await self.client.get("/")
        self.assertEqual(home.status_code, 200)
        self.assertIn('href="workspace.html"', home.text)
        workspace = await self.client.get("/workspace.html")
        self.assertIn('data-mode="api"', workspace.text)
        self.assertIn('connections.html?iris=1', home.text)
        for name in ('ui.js', 'answer.mjs', 'report.mjs', 'plan.mjs', 'iris.css'):
            module = await self.client.get('/iris/' + name)
            self.assertEqual(module.status_code, 200)
            self.assertIn('css' if name.endswith('.css') else 'javascript', module.headers['content-type'])
        for name in ("network", "trail"):
            response = await self.client.get(
                f"/media/{name}.mp4", headers={"Range": "bytes=0-63"}
            )
            self.assertEqual(response.status_code, 206)
            self.assertEqual(response.headers["content-type"], "video/mp4")
            self.assertEqual(len(response.content), 64)
            self.assertEqual(response.content[4:8], b"ftyp")

    async def test_preview_cases_track_demo_ledgers(self):
        for scenario in ("early", "late"):
            preview = (await self.client.get(f"/media/{scenario}.json")).json()
            response = await self.client.post(
                f"{API}/cases/demo", params={"late_credit": scenario == "late"}
            )
            self.assertEqual(response.status_code, 201)
            actual = response.json()["analysis"]
            saved = preview["analysis"]
            self.assertEqual(preview["evidence"], [])
            self.assertEqual(saved["edges"], actual["edges"])
            self.assertEqual(saved["peers"], actual["peers"])
            self.assertEqual({n["id"]: n for n in saved["nodes"]},
                             {n["id"]: n for n in actual["nodes"]})

    async def test_demo_persists_only_investigation(self):
        self.assertEqual((await self.client.get("/health")).json()["status"], "ok")
        schema = (await self.client.get("/openapi.json")).json()
        self.assertIn(f"{API}/cases", schema["paths"])
        ledger = (await self.client.get(f"{API}/demo")).json()
        response = await self.client.post(f"{API}/cases", json=ledger)
        self.assertEqual(response.status_code, 201)
        case = response.json()
        summary = case["summary"]
        self.assertEqual(summary["transfers"], 6)
        self.assertEqual(summary["accounts"], 7)
        self.assertNotIn("BUYER_", self.db.read_bytes().decode("utf8", errors="ignore"))
        async with running(self.db) as reopened:
            self.assertEqual((await reopened.get(f"{API}/cases")).json(), [summary])
            url = f"{API}/cases/{summary['id']}"
            self.assertEqual((await reopened.get(url)).json(), case)

    async def test_comparison_inputs_work_with_local_api_without_saving_cases(self):
        page = await self.client.get("/connections.html")
        self.assertIn('data-mode="api"', page.text)
        ledgers = (await self.client.get("/complaints.json")).json()
        self.assertEqual(len(ledgers), 5)
        for ledger in ledgers:
            response = await self.client.post(f"{API}/analyse", json=ledger)
            self.assertEqual(response.status_code, 200)
            data = response.json()
            self.assertEqual(data["summary"]["source_id"], ledger["source_id"])
            self.assertEqual(data["analysis"]["edges"][0]["id"], ledger["source_id"])
        self.assertEqual((await self.client.get(f"{API}/cases")).json(), [])

    async def test_receipts_are_append_only_and_report_matches(self):
        case = (await self.client.post(f"{API}/cases/demo")).json()
        url = f"{API}/cases/{case['summary']['id']}"
        receipt = {
            "receipt_id": "R-01", "transaction_id": "CHAI", "merchant_id": "TEA",
            "amount_paise": 2000, "paid_at": "2026-01-20T04:37:00Z",
        }
        response = await self.client.post(f"{url}/evidence", json=receipt)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["mismatches"], [])
        duplicate = await self.client.post(f"{url}/evidence", json=receipt)
        self.assertEqual(duplicate.status_code, 409)
        receipt.update(receipt_id="R-02", amount_paise=2500, merchant_id="B",
                       paid_at="2026-01-20T04:44:00Z")
        mismatch = await self.client.post(f"{url}/evidence", json=receipt)
        self.assertEqual(mismatch.json()["mismatches"], ["merchant_id", "amount_paise", "paid_at"])
        receipt.update(receipt_id="R-03", transaction_id="H0")
        outside = await self.client.post(f"{url}/evidence", json=receipt)
        self.assertEqual(outside.status_code, 422)
        report = await self.client.get(f"{url}/report")
        self.assertIn("attachment", report.headers["content-disposition"])
        self.assertEqual(report.json(), (await self.client.get(url)).json())
        self.assertEqual(report.json()["analysis"], case["analysis"])
        self.assertEqual(report.json()["evidence"], [response.json(), mismatch.json()])

    async def test_bad_input_and_missing_cases(self):
        ledger = (await self.client.get(f"{API}/demo")).json()
        for change in [
            {"source_id": "missing"}, {"disputed_paise": 5_000_001},
            {"disputed_paise": False}, {"disputed_paise": 0}, {"unexpected": True},
        ]:
            response = await self.client.post(f"{API}/cases", json=ledger | change)
            self.assertEqual(response.status_code, 422)
            self.assertNotIn("BUYER_", response.text)
        self.assertEqual((await self.client.get(f"{API}/cases")).json(), [])
        self.assertEqual((await self.client.get(f"{API}/cases/missing")).status_code, 404)
        self.assertEqual((await self.client.get(f"{API}/cases?limit=0")).status_code, 422)

    async def test_scenario_does_not_change_original(self):
        record = (await self.client.post(f"{API}/cases/demo")).json()
        payload = (await self.client.get(f"{API}/demo")).json()
        payload["transactions"][-1]["amount_paise"] = 1450
        payload["disputed_paise"] //= 2
        result = await self.client.post(f"{API}/analyse", json=payload)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.json()["analysis"]["edges"][-1]["amount_paise"], 1450)
        self.assertEqual(result.json()["summary"]["disputed_paise"], 2500000)
        payload["transactions"][-1]["amount_paise"] = 2001
        self.assertEqual((await self.client.post(f"{API}/analyse", json=payload)).status_code, 422)
        self.assertEqual((await self.client.get(f"{API}/cases")).json(), [record["summary"]])
        original = await self.client.get(f"{API}/cases/{record['summary']['id']}")
        self.assertEqual(original.json(), record)

    async def test_network_review_saved_in_report(self):
        source = (await self.client.get(f"{API}/demo?example=relay")).json()
        case = (await self.client.post(f"{API}/cases", json=source)).json()
        review = case["analysis"]["network"]
        self.assertEqual({p["kind"] for p in review["patterns"]},
                         {"relay", "cycle", "fan_out", "fan_in"})
        response = await self.client.get(f"{API}/cases/{case['summary']['id']}/report")
        self.assertEqual(response.json()["analysis"]["network"], review)
        self.assertEqual((await self.client.get(f"{API}/demo?example=unknown")).status_code, 422)
        payroll = (await self.client.get(f"{API}/demo?example=payroll")).json()
        other = (await self.client.post(f"{API}/analyse", json=payroll)).json()
        self.assertEqual(other["analysis"]["network"]["patterns"][0]["priority"], "context")
        self.assertEqual((await self.client.get(f"{API}/cases")).json(), [case["summary"]])

    async def test_late_credit(self):
        response = await self.client.post(f"{API}/cases/demo?late_credit=true")
        self.assertEqual(response.status_code, 201)
        graph = response.json()["analysis"]
        self.assertNotIn("SALE", {tx["id"] for tx in graph["edges"]})
        self.assertIn("CHAI", {tx["id"] for tx in graph["edges"]})
