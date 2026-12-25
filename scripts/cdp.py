"""Minimal Chrome DevTools Protocol helper (websocket-client based)."""
import base64
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.request

import websocket

CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"


class Chrome:
    def __init__(self, port=9333, width=1200, height=800, user_dir=None):
        self.port = port
        self.width = width
        self.height = height
        self.user_dir = user_dir or tempfile.mkdtemp(prefix="cdp_172mix_")
        self._own_dir = user_dir is None
        self.proc = subprocess.Popen(
            [
                CHROME,
                "--headless=new",
                f"--remote-debugging-port={port}",
                f"--user-data-dir={self.user_dir}",
                f"--window-size={width},{height}",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-extensions",
                "--no-proxy-server",
                "--autoplay-policy=no-user-gesture-required",
                "--force-device-scale-factor=1",
                "--allow-file-access-from-files",
                "about:blank",
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        self.ws = None
        self.msg_id = 0
        self.events = []
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        deadline = time.time() + 20
        ws_url = None
        while time.time() < deadline:
            try:
                with opener.open(f"http://127.0.0.1:{port}/json", timeout=2) as r:
                    targets = json.loads(r.read().decode("utf-8"))
                for t in targets:
                    if t.get("type") == "page":
                        ws_url = t["webSocketDebuggerUrl"]
                        break
                if ws_url:
                    break
            except Exception:
                time.sleep(0.3)
        if not ws_url:
            raise RuntimeError("Chrome DevTools endpoint not ready")
        self.ws = websocket.create_connection(ws_url, timeout=60, suppress_origin=True)
        self.send("Page.enable")
        self.send("Runtime.enable")
        self.send("Log.enable")
        self.send("Network.enable")
        self.send("DOM.enable")

    def close(self):
        try:
            if self.ws:
                self.ws.close()
        except Exception:
            pass
        try:
            self.proc.terminate()
            self.proc.wait(timeout=5)
        except Exception:
            try:
                self.proc.kill()
            except Exception:
                pass
        if self._own_dir:
            shutil.rmtree(self.user_dir, ignore_errors=True)

    def send(self, method, params=None, timeout=60):
        self.msg_id += 1
        mid = self.msg_id
        self.ws.settimeout(timeout)
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        while True:
            raw = self.ws.recv()
            if not raw:
                raise RuntimeError("CDP socket closed")
            msg = json.loads(raw)
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(f"{method} error: {msg['error']}")
                return msg.get("result", {})
            if "method" in msg:
                self.events.append(msg)

    def drain(self, wait=0.15):
        """Collect pending events."""
        self.ws.settimeout(wait)
        while True:
            try:
                raw = self.ws.recv()
            except Exception:
                break
            if not raw:
                break
            try:
                msg = json.loads(raw)
            except Exception:
                continue
            if "method" in msg:
                self.events.append(msg)
        self.ws.settimeout(60)

    def js(self, expr, await_promise=False):
        res = self.send(
            "Runtime.evaluate",
            {
                "expression": expr,
                "returnByValue": True,
                "awaitPromise": await_promise,
                "userGesture": True,
            },
        )
        if "exceptionDetails" in res:
            raise RuntimeError("JS exception: " + json.dumps(res["exceptionDetails"], ensure_ascii=False)[:800])
        return res.get("result", {}).get("value")

    def goto(self, url, wait=3.0):
        self.send("Page.navigate", {"url": url})
        time.sleep(wait)

    def viewport(self, width, height, mobile=False, scale=1):
        self.send(
            "Emulation.setDeviceMetricsOverride",
            {
                "width": width,
                "height": height,
                "deviceScaleFactor": scale,
                "mobile": mobile,
            },
        )

    def screenshot(self, path, full=False):
        params = {"format": "png", "captureBeyondViewport": full}
        res = self.send("Page.captureScreenshot", params)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(base64.b64decode(res["data"]))
        return path

    def set_file_input(self, selector, files):
        doc = self.send("DOM.getDocument", {"depth": 1})
        node = self.send("DOM.querySelector", {"nodeId": doc["root"]["nodeId"], "selector": selector})
        if not node.get("nodeId"):
            raise RuntimeError(f"selector not found: {selector}")
        self.send("DOM.setFileInputFiles", {"nodeId": node["nodeId"], "files": files})

    def console_errors(self):
        errs = []
        for ev in self.events:
            m = ev.get("method")
            p = ev.get("params", {})
            if m == "Runtime.exceptionThrown":
                d = p.get("exceptionDetails", {})
                errs.append("EXCEPTION: " + str(d.get("text")) + " " + str((d.get("exception") or {}).get("description", ""))[:300])
            elif m == "Runtime.consoleAPICalled" and p.get("type") in ("error", "warning"):
                args = " ".join(str(a.get("value", a.get("description", ""))) for a in p.get("args", []))
                errs.append(f"CONSOLE.{p.get('type')}: {args[:300]}")
            elif m == "Log.entryAdded":
                e = p.get("entry", {})
                if e.get("level") == "error":
                    errs.append("LOG: " + str(e.get("text")) + " " + str(e.get("url", "")))
        return errs

    def network_responses(self):
        out = []
        for ev in self.events:
            if ev.get("method") == "Network.responseReceived":
                r = ev["params"]["response"]
                out.append({"url": r.get("url"), "status": r.get("status"), "headers": r.get("headers", {})})
        return out
