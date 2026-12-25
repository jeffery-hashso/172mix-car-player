"""Extra E2E: reload persistence, 全部缓存 flow, search/EQ/queue regression smoke."""
import json
import os
import sys
import time
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from cdp import Chrome

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3199"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "scripts", "shots")
errors = []


def check(name, cond, detail=""):
    print(f"[{'PASS' if cond else 'FAIL'}] {name} {detail}")
    if not cond:
        errors.append(f"{name} {detail}")


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def post(path, payload):
    req = urllib.request.Request(BASE + path, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
    return json.loads(_opener.open(req, timeout=10).read().decode("utf-8"))


post("/api/cache/remove", {"all": True})
post("/api/favorites", {"favorites": []})

c = Chrome(port=9336, width=1200, height=800)
try:
    c.viewport(1200, 800)
    c.goto(BASE, wait=4.5)
    # favorite 3 tracks
    for i in range(3):
        c.js(f"document.querySelectorAll('#trackList .track-row .row-fav-btn')[{i}].click()")
        time.sleep(0.35)
    time.sleep(1.0)
    # wait all cached
    cached = {}
    for _ in range(70):
        time.sleep(1.0)
        cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
        cached = cs["cached"]
        if len(cached) >= 3 and not cs["downloading"]:
            break
    check("3 首收藏全部自动缓存完成", len(cached) == 3, f"cached={list(cached.keys())} total={cs['totalBytes']}")
    # toast / badges present on non-favorite channel rows
    badges = []
    for _ in range(10):
        time.sleep(0.5)
        badges = c.js("Array.from(document.querySelectorAll('#trackList .track-row')).slice(0,3).map(r => r.querySelector('.cache-badge')?.textContent || '')")
        if all("已离线" in b for b in badges):
            break
    check("榜单行内显示 ✓ 已离线 徽章", all("已离线" in b for b in badges), str(badges))

    # reload page -> favorites + cache status persist
    c.goto(BASE, wait=4.5)
    st = c.js("""(() => ({
      favs: JSON.parse(localStorage.getItem('172mix_car_favs_v1') || '[]').length,
      badges: Array.from(document.querySelectorAll('#trackList .track-row')).slice(0,3).map(r => r.querySelector('.cache-badge')?.textContent || ''),
      statsPref: null
    }))()""")
    check("刷新后收藏持久化(3首)", st["favs"] == 3, str(st["favs"]))
    check("刷新后离线徽章恢复", all("已离线" in b for b in st["badges"]), str(st["badges"]))

    # simulate: one cache file removed behind the scenes -> favorites toolbar shows pending -> 全部缓存
    remove_id = list(cached.keys())[1]
    post("/api/cache/remove", {"id": remove_id})
    c.js("document.querySelector('.channel-btn[data-channel=\"favorites\"]').click()")
    time.sleep(5.5)  # allow idle poll (5s) to refresh status
    bar = c.js("({stats: document.getElementById('cacheStatsText').textContent, btnAll: document.getElementById('btnCacheAll').textContent, disabled: document.getElementById('btnCacheAll').disabled, badges: Array.from(document.querySelectorAll('#trackList .cache-badge')).map(b => b.textContent)})")
    print("BAR BEFORE CACHE ALL:", json.dumps(bar, ensure_ascii=False))
    check("缺失缓存时按钮显示 全部缓存 (1)", "全部缓存 (1)" in bar["btnAll"] and bar["disabled"] is False, json.dumps(bar, ensure_ascii=False))
    check("缺失项无已离线徽章", bar["badges"].count("✓ 已离线") == 2, str(bar["badges"]))
    c.screenshot(os.path.join(SHOTS, "20_favorites_partial_before_cache_all.png"))
    c.js("document.getElementById('btnCacheAll').click()")
    time.sleep(1.0)
    mid = c.js("document.getElementById('cacheStatsText').textContent + ' | ' + document.getElementById('btnCacheAll').textContent")
    print("MID:", mid)
    ok = False
    for _ in range(50):
        time.sleep(1.0)
        cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
        if len(cs["cached"]) == 3 and not cs["downloading"]:
            ok = True
            break
    time.sleep(1.2)
    after = c.js("({stats: document.getElementById('cacheStatsText').textContent, btnAll: document.getElementById('btnCacheAll').textContent, badges: Array.from(document.querySelectorAll('#trackList .cache-badge')).map(b => b.textContent)})")
    print("AFTER CACHE ALL:", json.dumps(after, ensure_ascii=False))
    check("全部缓存补齐缺失曲目", ok and after["stats"].startswith("已离线 3 首 · ") and after["badges"].count("✓ 已离线") == 3, json.dumps(after, ensure_ascii=False))
    check("全部缓存完成后按钮=已全部缓存", "已全部缓存" in after["btnAll"] and c.js("document.getElementById('btnCacheAll').disabled") is True, after["btnAll"])
    c.screenshot(os.path.join(SHOTS, "21_favorites_all_cached.png"))

    # ---------- Regression smoke: search / EQ / queue / mode / play-all ----------
    c.js("document.getElementById('btnSearch').click()")
    time.sleep(0.4)
    check("搜索弹窗打开", c.js("!document.getElementById('searchModal').classList.contains('hidden')"))
    c.js("document.querySelector('#hotSearchChips .hot-chip[data-q=\"越鼓\"]').click()")
    sr = None
    for _ in range(15):
        time.sleep(1.0)
        sr = c.js("({rows: document.querySelectorAll('#trackList .track-row').length, chip: document.querySelector('#subChips .sub-chip.active')?.textContent, modalHidden: document.getElementById('searchModal').classList.contains('hidden')})")
        if sr["rows"] > 0:
            break
    check("热搜一键搜索可用", sr["rows"] > 0 and "越鼓" in (sr["chip"] or "") and sr["modalHidden"], str(sr))

    c.js("document.getElementById('btnEq').click()")
    time.sleep(0.4)
    c.js("document.querySelector('#eqPresets .preset-btn[data-preset=\"club\"]').click()")
    time.sleep(0.3)
    eq = c.js("({badge: document.getElementById('eqBadge').textContent, saved: JSON.parse(localStorage.getItem('172mix_car_prefs_v1')).eqPreset, active: document.querySelector('#eqPresets .preset-btn.active')?.dataset.preset})")
    check("EQ 预设切换(夜店炸街)", eq["badge"] == "夜店炸街" and eq["saved"] == "club" and eq["active"] == "club", str(eq))
    c.js("document.querySelector('#eqModal .sheet-close').click()")

    c.js("document.getElementById('btnMode').click()")
    m1 = c.js("({label: document.getElementById('modeLabel').textContent, toast: document.getElementById('carToast').textContent})")
    check("播放模式切换", m1["label"] == "单曲", str(m1))
    c.js("document.getElementById('btnMode').click()")
    c.js("document.getElementById('btnMode').click()")

    # play first search result to populate queue, then check queue drawer
    c.js("document.querySelectorAll('#trackList .track-row')[0].click()")
    time.sleep(2.5)
    c.js("document.getElementById('btnQueue').click()")
    time.sleep(0.4)
    q = c.js("({open: !document.getElementById('queueModal').classList.contains('hidden'), badge: document.getElementById('queueCount').textContent, rows: document.querySelectorAll('#queueList .track-row').length, playing: document.getElementById('playStatusText').textContent})")
    check("队列弹窗可打开且含当前列表", q["open"] and int(q["badge"]) > 0 and q["rows"] > 0, str(q))
    c.js("document.querySelector('#queueModal .sheet-close').click()")

    # favorites still intact after reload + backend sync
    remote = json.loads(_opener.open(BASE + "/api/favorites", timeout=10).read().decode("utf-8"))
    check("后端收藏索引同步(3首)", len(remote.get("favorites", [])) == 3, str(len(remote.get("favorites", []))))

    c.drain(0.2)
    errs = [e for e in c.console_errors() if e.startswith("EXCEPTION")]
    check("无 JS 运行时异常", len(errs) == 0, str(errs))
finally:
    c.close()
    post("/api/cache/remove", {"all": True})
    post("/api/favorites", {"favorites": []})

print("\nRESULT:", "ALL PASS" if not errors else f"{len(errors)} FAILED")
for e in errors:
    print(" -", e)
sys.exit(1 if errors else 0)
