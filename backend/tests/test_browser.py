"""Run with python backend/tests/test_browser.py using Playwright and Chromium."""
import json
import os
import secrets
from pathlib import Path
from shutil import which
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from urllib.error import HTTPError
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[2]


def start(test, hosted, db, password):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = str(sock.getsockname()[1])
    base = "http://127.0.0.1:" + port
    command = (["node", "hosted/dev.mjs"] if hosted else
               [sys.executable, "-m", "uvicorn", "trace_api.main:app", "--log-level", "warning"])
    env = dict(os.environ, TRACE_DB=str(db))
    if hosted:
        env["TRACE_PASSWORD"] = password
    process = subprocess.Popen(command + ["--port", port], env=env,
                               cwd=ROOT if hosted else ROOT / "backend")
    test.addCleanup(process.wait, timeout=10)
    test.addCleanup(process.terminate)
    deadline = time.monotonic() + 30
    while process.poll() is None and time.monotonic() < deadline:
        try:
            with urlopen(base + "/", timeout=1):
                return base
        except HTTPError as error:
            if hosted and error.code == 401:
                return base
            raise
        except OSError:
            time.sleep(.1)
    raise RuntimeError("Could not start " + base)


def download(page, selector):
    with page.expect_download() as saved:
        page.locator(selector).click()
    return json.loads(saved.value.path().read_bytes())


class BrowserFlows(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        driver = sync_playwright().start()
        cls.addClassCleanup(driver.stop)
        executable = os.getenv("TRACE_CHROMIUM") or which("google-chrome")
        if not executable and not Path(driver.chromium.executable_path).exists():
            if os.getenv("GITHUB_ACTIONS"):
                raise RuntimeError("Chromium is required for browser checks")
            raise unittest.SkipTest("Install Chromium with python -m playwright install chromium")
        cls.browser = driver.chromium.launch(executable_path=executable)
        cls.addClassCleanup(cls.browser.close)
        cls.split = subprocess.check_output(["node", "tests/benchmark.mjs", "--case", "2"], cwd=ROOT)

    def exercise(self, hosted, width):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        password = secrets.token_urlsafe()
        base = start(self, hosted, Path(folder.name) / "cases.db", password)
        if hosted:
            with self.assertRaises(HTTPError) as denied:
                urlopen(base + "/api/v1/demo", timeout=3)
            self.assertEqual(denied.exception.code, 401)
        context = self.browser.new_context(base_url=base, viewport={"width": width, "height": 850},
                                           http_credentials={"username": "trace", "password": password} if hosted else None,
                                           reduced_motion="reduce", has_touch=width < 600,
                                           is_mobile=width < 600)
        self.addCleanup(context.close)
        page = context.new_page()
        page.set_default_timeout(7000)
        errors = []
        page.on("pageerror", lambda err: errors.append(str(err)))
        page.goto("/workspace.html")
        expect(page.locator("#case")).to_be_visible()
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth <= innerWidth"))
        tea = page.locator(".vertex").filter(has_text="TEA")
        tea.focus()
        page.keyboard.press("Enter")
        expect(tea).to_be_focused()
        page.locator('[data-view="receipt"]').click()
        page.select_option('[name="transaction_id"]', "CHAI")
        page.click("#fill")
        page.fill('[name="amount"]', "21.00")
        page.click("#evidence [type=submit]")
        expect(page.locator("#history")).to_contain_text("Check amount")
        original = download(page, "#export")
        self.assertEqual(original["evidence"][0]["mismatches"], ["amount_paise"])

        page.click("#simulate")
        page.click("#shift")
        page.click("#run")
        expect(page.locator("#reason-title")).to_have_text("Original vs what-if")
        page.keyboard.press("Escape")
        edited = download(page, "#export")
        self.assertEqual(edited["simulation"]["original_case"], original["summary"]["id"])
        self.assertEqual(edited["evidence"], [])
        self.assertNotIn("SALE", [e["id"] for e in edited["analysis"]["edges"]])
        page.click("#restore")
        page.click("#library")
        page.set_input_files("#file", {"name": "split.json", "mimeType": "application/json",
                                      "buffer": self.split})
        expect(page.locator("#case h1")).to_have_text("Synthetic ledger 2")
        page.click('[data-view="patterns"]')
        expect(page.locator("#queue-total")).to_have_text("0 for review")
        page.click("#rapid-review summary")
        self.assertGreaterEqual(page.locator("#rapid-pairs p").count(), 2)
        page.click(".ranking summary")
        expect(page.locator("#score-terms")).to_contain_text("Quick forwarding")
        page.click("#library")
        page.click("#manage")
        boxes = page.locator("#saved input")
        expect(boxes).to_have_count(2)
        boxes.first.check()
        boxes.last.check()
        expect(page.locator("#delete-case")).to_be_disabled()
        batch = download(page, "#batch-export")
        self.assertEqual(len(batch), 2)
        self.assertIn(original["summary"]["id"], [c["summary"]["id"] for c in batch])
        boxes.first.uncheck()
        page.once("dialog", lambda dialog: dialog.accept())
        page.click("#delete-case")
        expect(boxes).to_have_count(1)
        expect(page.locator("#saved")).to_contain_text("Synthetic ledger 2")
        page.locator("#saved a").click()
        expect(page.locator("#picker")).to_be_hidden()
        expect(page.locator("#case h1")).to_have_text("Synthetic ledger 2")
        page.click("#library")
        page.click("#manage")
        boxes.first.check()
        page.once("dialog", lambda dialog: dialog.accept())
        page.click("#delete-case")
        expect(page.locator("#saved")).to_contain_text("No saved investigations")
        expect(page.locator("#case")).to_be_hidden()

        page.goto("/connections.html?iris=1")
        expect(page.locator("#status")).to_contain_text("4 of 5")
        question = page.get_by_label("Ask about this investigation")
        question.fill("What connects UPI-241 & UPI-279?")
        question.press("Enter")
        page.locator(".source").filter(has_text="UPI-263-T2").first.click()
        expect(page.locator('[data-visit="UPI-263"] details[open]')).to_be_visible()
        page.click("#all")
        expect(page.locator("#status")).to_contain_text("5 of 5")
        self.assertEqual(errors, [])

    def test_local_desktop(self):
        self.exercise(False, 1366)

    def test_hosted_mobile(self):
        self.exercise(True, 390)


if __name__ == "__main__":
    unittest.main(verbosity=2)
