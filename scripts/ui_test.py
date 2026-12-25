"""UI E2E test: themes, backgrounds, cache, offline playback, resolutions."""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
from cdp import Chrome

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3199"

# Reset server-side cache/favorites for a deterministic run
import urllib.request
_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
def _post(path, payload):
    req = urllib.request.Request(BASE + path, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
    try:
        _opener.open(req, timeout=10).read()
    except Exception as e:
        print("reset warn:", e)
_post("/api/cache/remove", {"all": True})
_post("/api/favorites", {"favorites": []})

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "scripts", "shots")
os.makedirs(SHOTS, exist_ok=True)
errors = []


def check(name, cond, detail=""):
    status = "PASS" if cond else "FAIL"
    print(f"[{status}] {name} {detail}")
    if not cond:
        errors.append(f"{name} {detail}")


c = Chrome(port=9333, width=1200, height=800)
try:
    c.viewport(1200, 800)
    c.goto(BASE, wait=5)

    # ---------- 1. Boot state ----------
    boot = c.js("""(() => {
      const cs = getComputedStyle(document.documentElement);
      return {
        theme: document.documentElement.dataset.theme,
        bg: document.documentElement.dataset.bg,
        rows: document.querySelectorAll('#trackList .track-row').length,
        blur: cs.getPropertyValue('--bg-blur').trim(),
        dim: cs.getPropertyValue('--bg-dim').trim(),
        panel: cs.getPropertyValue('--bg-panel').trim(),
        glass: cs.getPropertyValue('--glass-blur').trim(),
        playGrad: cs.getPropertyValue('--play-grad').trim(),
        clockColor: getComputedStyle(document.getElementById('clusterClock')).color,
        title: document.getElementById('nowTitle').textContent,
        favBarHidden: document.getElementById('favCacheBar').classList.contains('hidden'),
        ringStroke: document.getElementById('ringFill').getAttribute('stroke'),
        canvasW: document.getElementById('spectrumCanvas').width
      };
    })()""")
    print("BOOT:", json.dumps(boot, ensure_ascii=False))
    check("默认主题 neon-rain", boot["theme"] == "neon-rain")
    check("默认背景 rainy", boot["bg"] == "rainy")
    check("曲库加载", boot["rows"] > 0, f"rows={boot['rows']}")
    check("默认模糊4px/暗化42%", boot["blur"] == "4px" and abs(float(boot["dim"]) - 0.42) < 0.001, f"{boot['blur']} {boot['dim']}")
    check("霓虹玻璃面板 token", "0.54" in boot["panel"] and "18px" in boot["glass"] and "145%" in boot["glass"], boot["panel"] + " | " + boot["glass"])
    check("暖黄时钟", boot["clockColor"] == "rgb(246, 208, 77)", boot["clockColor"])
    check("唱盘进度环渐变", "url(#ringGrad)" == boot["ringStroke"])
    check("收藏缓存条默认隐藏", boot["favBarHidden"] is True)
    c.screenshot(os.path.join(SHOTS, "01_neon_rain_1200x800.png"))

    # wallapper image loaded
    bg_ok = c.js("""(() => new Promise(res => {
      const im = new Image();
      im.onload = () => res({w: im.naturalWidth, h: im.naturalHeight});
      im.onerror = () => res(null);
      im.src = '/wallpapers/rainy-night-drive.jpg';
    }))()""", await_promise=True)
    print("BG IMAGE:", bg_ok)
    check("雨夜壁纸资源可加载", bg_ok is not None and bg_ok["w"] >= 1900, str(bg_ok))

    # ---------- 2. Theme modal + 6 themes ----------
    c.js("document.getElementById('btnTheme').click()")
    time.sleep(0.5)
    check("主题弹窗打开", c.js("!document.getElementById('themeModal').classList.contains('hidden')"))
    c.screenshot(os.path.join(SHOTS, "02_theme_modal_1200x800.png"))
    theme_cards = c.js("Array.from(document.querySelectorAll('.theme-card')).map(e => e.dataset.themeOpt)")
    check("6 套主题卡片", theme_cards == ["neon-rain", "honda-red", "sapphire", "champagne", "night", "day"], str(theme_cards))

    theme_vars = {}
    for key in ["honda-red", "sapphire", "champagne", "night", "day", "neon-rain"]:
        c.js(f"document.querySelector('.theme-card[data-theme-opt=\"{key}\"]').click()")
        time.sleep(0.35)
        tv = c.js("""(() => {
          const cs = getComputedStyle(document.documentElement);
          return {
            theme: document.documentElement.dataset.theme,
            chassis: cs.getPropertyValue('--bg-chassis').trim(),
            primary: cs.getPropertyValue('--accent-amber').trim(),
            secondary: cs.getPropertyValue('--accent-cyan').trim(),
            gold: cs.getPropertyValue('--accent-gold').trim(),
            meta: document.querySelector('meta[name=theme-color]').content,
            active: document.querySelector('.theme-card.active')?.dataset.themeOpt,
            saved: JSON.parse(localStorage.getItem('172mix_car_prefs_v1')).theme
          };
        })()""")
        theme_vars[key] = tv
        check(f"主题切换 {key}", tv["theme"] == key and tv["active"] == key and tv["saved"] == key, json.dumps(tv, ensure_ascii=False))
        if key in ("honda-red", "sapphire", "champagne", "day"):
            c.screenshot(os.path.join(SHOTS, f"03_theme_{key}.png"))
    check("neon-rain 配色 token", theme_vars["neon-rain"]["primary"] == "#00E5FF" and theme_vars["neon-rain"]["secondary"] == "#FF3B9A" and theme_vars["neon-rain"]["gold"] == "#F6D04D")
    check("honda-red 配色", theme_vars["honda-red"]["chassis"] == "#09080A" and theme_vars["honda-red"]["primary"] == "#FF2442")
    check("sapphire 配色", theme_vars["sapphire"]["chassis"] == "#060D1A" and theme_vars["sapphire"]["secondary"] == "#818CF8")
    check("champagne 配色", theme_vars["champagne"]["chassis"] == "#0B0A08" and theme_vars["champagne"]["primary"] == "#E6B86A")
    check("night 配色", theme_vars["night"]["primary"] == "#FF7A1A")
    check("day 配色", theme_vars["day"]["chassis"] == "#EAEFF5" and theme_vars["day"]["primary"] == "#E55A00")

    # ---------- 3. Background presets / sliders / custom ----------
    for mode in ["accord", "aurora", "solid", "rainy"]:
        c.js(f"document.querySelector('.bg-card[data-bg-opt=\"{mode}\"]').click()")
        time.sleep(0.3)
        st = c.js("({bg: document.documentElement.dataset.bg, saved: JSON.parse(localStorage.getItem('172mix_car_bg_v1')).mode, label: document.getElementById('bgCurrentLabel').textContent})")
        check(f"内置背景 {mode}", st["bg"] == mode and st["saved"] == mode, json.dumps(st, ensure_ascii=False))
        if mode in ("accord", "aurora"):
            c.screenshot(os.path.join(SHOTS, f"04_bg_{mode}.png"))

    # sliders
    c.js("""(() => {
      const b = document.getElementById('bgBlurRange'); b.value = 12; b.dispatchEvent(new Event('input', {bubbles:true}));
      const d = document.getElementById('bgDimRange'); d.value = 64; d.dispatchEvent(new Event('input', {bubbles:true}));
    })()""")
    time.sleep(0.3)
    sl = c.js("""(() => { const cs = getComputedStyle(document.documentElement); const p = JSON.parse(localStorage.getItem('172mix_car_prefs_v1'));
      return {blur: cs.getPropertyValue('--bg-blur').trim(), dim: cs.getPropertyValue('--bg-dim').trim(), pBlur: p.bgBlur, pDim: p.bgDim, l1: document.getElementById('bgBlurVal').textContent, l2: document.getElementById('bgDimVal').textContent}; })()""")
    check("背景滑块实时生效并持久化", sl["blur"] == "12px" and abs(float(sl["dim"]) - 0.64) < 0.001 and sl["pBlur"] == 12 and sl["pDim"] == 64 and sl["l1"] == "12px" and sl["l2"] == "64%", json.dumps(sl))
    # restore default sliders
    c.js("""(() => {
      const b = document.getElementById('bgBlurRange'); b.value = 4; b.dispatchEvent(new Event('input', {bubbles:true}));
      const d = document.getElementById('bgDimRange'); d.value = 42; d.dispatchEvent(new Event('input', {bubbles:true}));
    })()""")

    # custom URL
    c.js("""(() => { const i = document.getElementById('bgUrlInput'); i.value = '/wallpapers/rainy-night-drive.jpg?custom=1'; document.getElementById('btnApplyBgUrl').click(); })()""")
    time.sleep(0.8)
    st = c.js("({bg: document.documentElement.dataset.bg, saved: JSON.parse(localStorage.getItem('172mix_car_bg_v1')), customVar: document.documentElement.style.getPropertyValue('--bg-custom-image')})")
    check("自定义 URL 背景", st["bg"] == "custom" and "custom=1" in st["saved"].get("url", "") and "custom=1" in st["customVar"], json.dumps(st, ensure_ascii=False))

    # local file upload (use the wallpaper itself as test upload, 2000px wide -> should downscale to 1920)
    test_img = os.path.join(ROOT, "public", "wallpapers", "rainy-night-drive.jpg")
    c.set_file_input("#bgFileInput", [test_img])
    for _ in range(20):
        time.sleep(0.4)
        cur = c.js("JSON.parse(localStorage.getItem('172mix_car_bg_v1') || '{}')")
        if cur.get("mode") == "custom" and str(cur.get("dataUrl", "")).startswith("data:image/jpeg"):
            break
    data_len = len(cur.get("dataUrl", ""))
    check("本地上传背景图 -> JPEG 持久化 localStorage", cur.get("mode") == "custom" and data_len > 10000, f"storage={cur.get('name')} dataUrlLen={data_len} bytes≈{data_len*3//4//1024}KB")
    # verify resized image max width 1920
    dims = c.js("""(() => new Promise(res => { const im = new Image(); im.onload = () => res({w: im.naturalWidth, h: im.naturalHeight}); im.onerror = () => res(null); im.src = JSON.parse(localStorage.getItem('172mix_car_bg_v1')).dataUrl; }))()""", await_promise=True)
    check("离屏 canvas 缩放最大宽 1920", dims and dims["w"] <= 1920 and dims["w"] == 1920, str(dims))
    c.js("document.querySelector('.bg-card[data-bg-opt=\"rainy\"]').click()")
    time.sleep(0.3)
    c.screenshot(os.path.join(SHOTS, "05_theme_modal_custom_uploaded.png"))
    c.js("document.querySelector('#themeModal .sheet-close').click()")
    time.sleep(0.3)

    # ---------- 4. Cache / favorites flow ----------
    c.js("window.__fetchLog = []; const _f = window.fetch.bind(window); window.fetch = (...a) => { window.__fetchLog.push(String(a[0])); return _f(...a); };")
    # click fav on first two rows via JS
    c.js("document.querySelectorAll('#trackList .track-row .row-fav-btn')[0].click()")
    time.sleep(0.4)
    c.js("document.querySelectorAll('#trackList .track-row .row-fav-btn')[1].click()")
    time.sleep(1.2)
    st = c.js("({favs: JSON.parse(localStorage.getItem('172mix_car_favs_v1')).length, badge: document.querySelector('#trackList .cache-badge')?.textContent, toast: document.getElementById('carToast').textContent, log: window.__fetchLog.filter(u => u.includes('/api/cache'))})")
    print("FAV STATE:", json.dumps(st, ensure_ascii=False))
    check("收藏保存 localStorage(2首)", st["favs"] == 2)
    check("自动触发缓存下载 API", any("/api/cache/download" in u for u in st["log"]))
    check("下载中徽章动态百分比", st.get("badge") is not None and ("缓存中" in st.get("badge", "") or "排队" in st.get("badge", "") or "已离线" in st.get("badge", "")), str(st.get("badge")))
    c.screenshot(os.path.join(SHOTS, "06_caching_progress.png"))

    # wait for both cached
    final = None
    for _ in range(60):
        time.sleep(1.0)
        final = c.js("""(() => {
          const badges = Array.from(document.querySelectorAll('#trackList .cache-badge')).map(b => b.textContent + '|' + b.className);
          return {badges, now: document.getElementById('nowCacheBadge').textContent};
        })()""")
        if len(final["badges"]) >= 2 and all("已离线" in b and "cached" in b for b in final["badges"]):
            break
    print("CACHE FINAL:", json.dumps(final, ensure_ascii=False))
    check("两首收藏均显示 ✓ 已离线 徽章", len(final["badges"]) >= 2 and all("✓ 已离线" in b for b in final["badges"]), str(final["badges"]))

    # switch to favorites channel
    c.js("document.querySelector('.channel-btn[data-channel=\"favorites\"]').click()")
    time.sleep(0.8)
    fav = c.js("""(() => ({
      rows: document.querySelectorAll('#trackList .track-row').length,
      barHidden: document.getElementById('favCacheBar').classList.contains('hidden'),
      stats: document.getElementById('cacheStatsText').textContent,
      btnAll: document.getElementById('btnCacheAll').textContent,
      btnClearDisabled: document.getElementById('btnClearCache').disabled,
      badges: Array.from(document.querySelectorAll('#trackList .cache-badge')).map(b => b.textContent)
    }))()""")
    print("FAV VIEW:", json.dumps(fav, ensure_ascii=False))
    check("我的收藏列表 2 首", fav["rows"] == 2)
    check("离线缓存工具条显示", fav["barHidden"] is False)
    check("离线统计文本", fav["stats"].startswith("已离线 2 首 · ") and "MB" in fav["stats"], fav["stats"])
    check("全部缓存按钮(已全部缓存)", "已全部缓存" in fav["btnAll"] and True)
    check("清理缓存按钮可用", fav["btnClearDisabled"] is False)
    c.screenshot(os.path.join(SHOTS, "07_favorites_offline_1200x800.png"))

    # offline-first playback: click first favorite row; should NOT call /api/track
    c.js("window.__fetchLog = []; document.querySelectorAll('#trackList .track-row')[0].click()")
    time.sleep(2.5)
    pb = c.js("""(() => { const a = document.getElementById('audioEl'); return {
      src: a.getAttribute('src'), paused: a.paused, t: a.currentTime, dur: a.duration,
      status: document.getElementById('playStatusText').textContent,
      extra: document.getElementById('nowExtra').textContent,
      quality: document.getElementById('qualityBadge').textContent,
      nowBadge: document.getElementById('nowCacheBadge').textContent + '|' + document.getElementById('nowCacheBadge').className,
      favBtn: document.getElementById('btnNowFav').classList.contains('favorited'),
      log: window.__fetchLog.slice()
    }; })()""")
    print("OFFLINE PLAY:", json.dumps(pb, ensure_ascii=False))
    check("离线优先播放: 不请求 /api/track", not any("/api/track" in u for u in pb["log"]), str(pb["log"]))
    check("离线优先播放: 直接 /api/audio?id=本地缓存", "/api/audio?id=" in (pb["src"] or ""), str(pb["src"]))
    check("离线播放已开始且有时长", pb["paused"] is False and pb["t"] > 0.3 and pb["dur"] > 30, f"t={pb['t']} dur={pb['dur']}")
    check("离线播放 UI 状态", "离线播放" in pb["status"] and "已离线缓存" in pb["extra"] and pb["quality"] == "本地缓存" and "已离线" in pb["nowBadge"], json.dumps({k: pb[k] for k in ['status','extra','quality','nowBadge']}, ensure_ascii=False))
    check("正在播放曲目现在收藏高亮", pb["favBtn"] is True)
    hits = [r for r in c.network_responses() if "/api/audio" in r["url"]]
    hit = hits[-1] if hits else None
    print("AUDIO RESP:", hit["status"] if hit else None, (hit["headers"].get("x-cache") or hit["headers"].get("X-Cache")) if hit else None)
    check("音频响应 206 + X-Cache HIT", hit is not None and hit["status"] == 206 and str(hit["headers"].get("x-cache") or hit["headers"].get("X-Cache")).upper() == "HIT")
    c.screenshot(os.path.join(SHOTS, "08_offline_playing_1200x800.png"))

    # unfavorite currently playing track -> cache removed
    c.js("document.getElementById('btnNowFav').click()")
    time.sleep(2.0)
    st = c.js("({favs: JSON.parse(localStorage.getItem('172mix_car_favs_v1')).length, status: null})")
    print("AFTER UNFAV:", st)
    check("取消收藏后本地收藏剩 1 首", st["favs"] == 1)
    # check the removed track badge gone / cache status via fetch
    cs = c.js("fetch('/api/cache/status').then(r => r.json())")
    time.sleep(0.5)
    # fetch promise: use awaitPromise
    cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
    print("CACHE AFTER UNFAV:", json.dumps(cs, ensure_ascii=False))
    check("取消收藏自动删除缓存文件", len(cs["cached"]) == 1 and cs["totalBytes"] > 0)

    # clear cache
    c.js("document.getElementById('btnClearCache').click()")
    time.sleep(1.5)
    cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
    check("清理缓存 -> 0 首", len(cs["cached"]) == 0 and cs["totalBytes"] == 0, json.dumps(cs, ensure_ascii=False))

    # ---------- 5. Console errors ----------
    c.drain(0.2)
    errs = c.console_errors()
    print("CONSOLE ERRORS:", errs)
    check("无 JS 运行时异常", len([e for e in errs if e.startswith("EXCEPTION")]) == 0, str(errs))
finally:
    c.close()

print("\nRESULT:", "ALL PASS" if not errors else f"{len(errors)} FAILED")
for e in errors:
    print(" -", e)
sys.exit(1 if errors else 0)
