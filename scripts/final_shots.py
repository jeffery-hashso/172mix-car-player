"""Capture final documentation screenshots."""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from cdp import Chrome

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3199"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "docs", "screenshots")
os.makedirs(OUT, exist_ok=True)

_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def post(path, payload):
    req = urllib.request.Request(BASE + path, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
    return json.loads(_opener.open(req, timeout=10).read().decode("utf-8"))


post("/api/cache/remove", {"all": True})
post("/api/favorites", {"favorites": []})

c = Chrome(port=9337, width=1200, height=800)
try:
    c.viewport(1200, 800)
    c.goto(BASE, wait=5)
    c.screenshot(os.path.join(OUT, "01-neon-rain-1200x800.png"))

    c.js("document.getElementById('btnTheme').click()")
    time.sleep(0.6)
    c.screenshot(os.path.join(OUT, "02-theme-background-studio.png"))
    c.js("document.querySelector('#themeModal .sheet-close').click()")
    time.sleep(0.3)

    # Favorite 1 track, wait for offline cache, play in favorites channel
    c.js("document.querySelectorAll('#trackList .track-row .row-fav-btn')[0].click()")
    for _ in range(70):
        time.sleep(1.0)
        cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
        if len(cs["cached"]) >= 1 and not cs["downloading"]:
            break
    time.sleep(1.5)
    c.js("document.querySelector('.channel-btn[data-channel=\"favorites\"]').click()")
    time.sleep(0.8)
    c.js("document.querySelectorAll('#trackList .track-row')[0].click()")
    time.sleep(3.0)
    c.screenshot(os.path.join(OUT, "03-favorites-offline-playing.png"))

    # 1920x720 HOPOD 12.3" ultra-wide
    c.viewport(1920, 720)
    c.goto(BASE, wait=4.5)
    time.sleep(1.0)
    c.screenshot(os.path.join(OUT, "04-hopod-1920x720-2col.png"))

    # 1920x1200 13" 2K
    c.viewport(1920, 1200)
    c.goto(BASE, wait=4.5)
    time.sleep(1.0)
    c.screenshot(os.path.join(OUT, "05-hopod-1920x1200-2k.png"))
finally:
    c.close()
    post("/api/cache/remove", {"all": True})
    post("/api/favorites", {"favorites": []})
print("done")
