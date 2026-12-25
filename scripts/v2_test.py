"""v2.0 acceptance test: 5 real viewports, player stage, scrub, wallpaper API, 10 EQ presets, speed, cues, perf."""
import json
import os
import sys
import time
import urllib.error
import urllib.request

sys.path.insert(0, os.path.dirname(__file__))
from cdp import Chrome

BASE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:3199"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SHOTS = os.path.join(ROOT, "docs", "screenshots")
os.makedirs(SHOTS, exist_ok=True)
errors = []


def check(name, cond, detail=""):
    print(f"[{'PASS' if cond else 'FAIL'}] {name} {detail}")
    if not cond:
        errors.append(f"{name} {detail}")


_opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))


def post(path, payload):
    req = urllib.request.Request(BASE + path, data=json.dumps(payload).encode("utf-8"), headers={"Content-Type": "application/json"}, method="POST")
    return json.loads(_opener.open(req, timeout=10).read().decode("utf-8"))


def http_req(path, method="GET"):
    req = urllib.request.Request(BASE + path, method=method)
    try:
        r = _opener.open(req, timeout=10)
        return r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read()


# ---- reset backend state ----
post("/api/cache/remove", {"all": True})
post("/api/favorites", {"favorites": []})
http_req("/api/wallpaper/custom", "DELETE")

VIEWPORTS = [(1920, 720, 2), (1280, 480, 2), (960, 360, 2), (360, 800, 1), (800, 360, 1)]

LIB_JS = """(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => el.getBoundingClientRect();
  const inView = (el) => { if (!el) return false; const b = r(el); return b.width > 0 && b.height > 0 && b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1; };
  const cols = (el) => { const cs = getComputedStyle(el); return cs.display === 'grid' ? cs.gridTemplateColumns.split(' ').filter(Boolean).length : 1; };
  const rows = Array.from(document.querySelectorAll('#trackList .track-row'));
  const sampleRow = rows.find((x) => !x.classList.contains('playing')) || rows[0];
  const rowCS = sampleRow ? getComputedStyle(sampleRow) : null;
  let backdropCount = 0;
  document.querySelectorAll('*').forEach((el) => { const bf = getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter; if (bf && bf !== 'none') backdropCount++; });
  const miniBar = q('#miniBar');
  return {
    vw: innerWidth, vh: innerHeight,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    overflowY: document.documentElement.scrollHeight - innerHeight,
    libVisible: !q('#libraryView').classList.contains('hidden'),
    playerHidden: q('#playerView').classList.contains('hidden'),
    railH: Math.round(r(q('.top-rail')).height),
    favPill: { text: q('#btnFavChannel').textContent.replace(/\\s+/g, ' ').trim(), inView: inView(q('#btnFavChannel')), h: Math.round(r(q('#btnFavChannel')).height) },
    miniBar: { inView: inView(miniBar), h: Math.round(r(miniBar).height), bottom: Math.round(r(miniBar).bottom) },
    trackCols: cols(q('#trackList')),
    rowCount: rows.length,
    rowOverflow: rows.filter((x) => x.scrollWidth > x.clientWidth + 1 || r(x).right > innerWidth + 1).length,
    rowMinH: rows[0] ? Math.round(r(rows[0]).height) : 0,
    rowBg: rowCS ? rowCS.backgroundColor : '',
    rowContain: rowCS ? rowCS.contain : '',
    rowBackdrop: rowCS ? (rowCS.backdropFilter || 'none') : '',
    backdropCount,
    blurVar: getComputedStyle(document.documentElement).getPropertyValue('--bg-blur').trim(),
    img: { complete: q('#bgWallpaperImg').complete, nw: q('#bgWallpaperImg').naturalWidth, inView: inView(q('#bgWallpaperImg')), filter: getComputedStyle(q('#bgWallpaperImg')).filter },
    actionsInView: ['btnSearch', 'btnEq', 'btnTheme'].every((id) => inView(q('#' + id)) && r(q('#' + id)).width >= 28),
    miniCtrlsInView: ['miniPlay', 'miniNext', 'miniExpandBtn'].every((id) => inView(q('#' + id)) && r(q('#' + id)).width >= 26)
  };
})()"""

PLAYER_JS = """(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => el.getBoundingClientRect();
  const inView = (el) => { if (!el) return false; const b = r(el); return b.width > 0 && b.height > 0 && b.left >= -1 && b.top >= -1 && b.right <= innerWidth + 1 && b.bottom <= innerHeight + 1; };
  const ids = ['btnBackLibrary', 'btnNowFav', 'btnStageEq', 'btnStageTheme', 'btnQueue', 'btnSpeed', 'btnDrop', 'btnCueA', 'btnCueB', 'btnMode', 'seekRange', 'btnPlayPause', 'btnPrev', 'btnNext', 'btnRew', 'btnFwd', 'btnMute', 'volumeRange', 'turntableWrap', 'nowTitle', 'spectrumCanvas'];
  const bad = ids.filter((id) => !inView(q('#' + id)));
  const small = ['btnBackLibrary', 'btnNowFav', 'btnStageEq', 'btnStageTheme', 'btnQueue', 'btnSpeed', 'btnDrop', 'btnCueA', 'btnCueB', 'btnMode', 'btnPlayPause'].filter((id) => r(q('#' + id)).height < 24 || r(q('#' + id)).width < 24);
  const tt = r(q('#turntableWrap'));
  const deck = r(q('.stage-deck-right'));
  const vis = r(q('.stage-visual'));
  const landscape = innerWidth > innerHeight;
  const overlapFree = landscape ? (tt.right <= deck.left + 2 && tt.left >= vis.left - 2) : (tt.bottom <= deck.top + 4);
  const img = q('#bgWallpaperImg');
  const titleCS = getComputedStyle(q('#nowTitle'));
  return {
    vw: innerWidth, vh: innerHeight,
    playerVisible: !q('#playerView').classList.contains('hidden'),
    libHidden: q('#libraryView').classList.contains('hidden'),
    dataView: document.documentElement.dataset.view,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    overflowY: document.documentElement.scrollHeight - innerHeight,
    badControls: bad, smallControls: small,
    tt: { x: Math.round(tt.left), y: Math.round(tt.top), w: Math.round(tt.width), h: Math.round(tt.height) },
    deck: { x: Math.round(deck.left), y: Math.round(deck.top), w: Math.round(deck.width), bottom: Math.round(deck.bottom) },
    deckInView: deck.left >= -1 && deck.right <= innerWidth + 1 && deck.bottom <= innerHeight + 1 && deck.top >= -1,
    overlapFree,
    spectrumH: Math.round(r(q('.spectrum-strip')).height),
    titleFont: titleCS.fontSize,
    titleVis: inView(q('#nowTitle')),
    img: { nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete, filter: getComputedStyle(img).filter, fit: getComputedStyle(img).objectFit, src: img.getAttribute('src') },
    djToolbarWrap: (() => { const t = q('.dj-toolbar'); return t.scrollWidth <= t.clientWidth + 2; })(),
    playing: !q('#miniIconPause').classList.contains('hidden'),
    status: q('#playStatusText').textContent
  };
})()"""

MODAL_JS = """(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => el.getBoundingClientRect();
  const m = document.querySelector('.modal-backdrop:not(.hidden) .modal-sheet');
  if (!m) return { open: false };
  const b = r(m);
  const close = m.querySelector('.sheet-close');
  const cb = close ? r(close) : null;
  return {
    open: true, id: m.parentElement.id,
    top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right),
    fits: b.top >= -1 && b.bottom <= innerHeight + 1 && b.left >= -1 && b.right <= innerWidth + 1,
    scrollable: m.scrollHeight > m.clientHeight + 1,
    closeInView: !!cb && cb.width >= 30 && cb.height >= 30 && cb.top >= 0 && cb.bottom <= innerHeight + 1 && cb.right <= innerWidth + 1,
    bg: getComputedStyle(m).backgroundColor,
    cols: (() => { const c = m.querySelector('.theme-cols, .eq-layout'); return c ? getComputedStyle(c).gridTemplateColumns.split(' ').filter(Boolean).length : 0; })()
  };
})()"""

c = Chrome(port=9339, width=1200, height=800)


def wait_rows(ch, min_rows=5, tries=24):
    for _ in range(tries):
        if ch.js("document.querySelectorAll('#trackList .track-row').length") >= min_rows:
            return True
        time.sleep(0.5)
    return False


try:
    # =====================================================================
    # PART A — 5 viewports: layout + screenshots
    # =====================================================================
    for (w, h, exp_cols) in VIEWPORTS:
        tag = f"{w}x{h}"
        c.viewport(w, h)
        c.goto(BASE, wait=2.2)
        wait_rows(c)
        time.sleep(0.4)
        m = c.js(LIB_JS)
        print(f"\n=== {tag} LIBRARY ===", json.dumps(m, ensure_ascii=False))
        check(f"{tag} 曲库页 零溢出", m["overflowX"] <= 0 and m["overflowY"] <= 0, f"x={m['overflowX']} y={m['overflowY']}")
        check(f"{tag} 顶栏紧凑 clamp(42-58)", 40 <= m["railH"] <= 60, f"railH={m['railH']}")
        check(f"{tag} 独立收藏胶囊常驻顶栏可见", m["favPill"]["inView"] and "收藏" in m["favPill"]["text"], str(m["favPill"]))
        check(f"{tag} 迷你播放条在视口内", m["miniBar"]["inView"] and abs(m["miniBar"]["bottom"] - h) <= 1 and m["miniBar"]["h"] >= 44, str(m["miniBar"]))
        check(f"{tag} 曲目网格 {exp_cols} 列", m["trackCols"] == exp_cols, f"cols={m['trackCols']} rows={m['rowCount']}")
        check(f"{tag} 曲目行无溢出", m["rowOverflow"] == 0, f"rowOverflow={m['rowOverflow']}")
        check(f"{tag} 行实体半透明底+contain 无毛玻璃", m["rowCount"] >= 5 and "0.8" in m["rowBg"] and (m["rowContain"] == "content" or "layout" in m["rowContain"]) and m["rowBackdrop"] == "none", f"rows={m['rowCount']} bg={m['rowBg']} contain={m['rowContain']} bd={m['rowBackdrop']}")
        check(f"{tag} 全局 0 个 backdrop-filter 元素", m["backdropCount"] == 0, f"count={m['backdropCount']}")
        check(f"{tag} 默认背景模糊 0px 且壁纸加载", m["blurVar"] == "0px" and m["img"]["nw"] >= 1900, f"{m['blurVar']} nw={m['img']['nw']} filter={m['img']['filter']}")
        check(f"{tag} 顶栏按钮与迷你条控件可点击", m["actionsInView"] and m["miniCtrlsInView"], f"{m['actionsInView']} {m['miniCtrlsInView']}")
        c.screenshot(os.path.join(SHOTS, f"v2-{tag}-library.png"))

        # Play first row, open player stage
        c.js("document.querySelectorAll('#trackList .track-row')[0].click()")
        time.sleep(2.4)
        c.js("document.getElementById('miniOpenBtn').click()")
        time.sleep(1.3)
        p = c.js(PLAYER_JS)
        print(f"=== {tag} PLAYER ===", json.dumps(p, ensure_ascii=False))
        check(f"{tag} 切到独立播放页", p["playerVisible"] and p["libHidden"] and p["dataView"] == "player")
        check(f"{tag} 播放页 零溢出", p["overflowX"] <= 0 and p["overflowY"] <= 0, f"x={p['overflowX']} y={p['overflowY']}")
        check(f"{tag} 关键控件全部在视口内且可点击", len(p["badControls"]) == 0 and len(p["smallControls"]) == 0, f"bad={p['badControls']} small={p['smallControls']}")
        check(f"{tag} 唱盘-控制区不重叠", p["overlapFree"], f"tt={p['tt']} deck={p['deck']}")
        check(f"{tag} 右侧/下方卡片在视口内", p["deckInView"], str(p["deck"]))
        check(f"{tag} 壁纸锐利(blur 0px, cover, 高清加载)", "blur(0px)" in p["img"]["filter"] and p["img"]["fit"] == "cover" and p["img"]["nw"] >= 1900, f"filter={p['img']['filter']} nw={p['img']['nw']} nh={p['img']['nh']}")
        check(f"{tag} 标题清晰可见", p["titleVis"] and float(p["titleFont"].replace("px", "")) >= 17, f"font={p['titleFont']}")
        check(f"{tag} 正在播放且频谱条可见", p["playing"] and p["spectrumH"] >= 28, f"playing={p['playing']} specH={p['spectrumH']}")
        check(f"{tag} DJ 工具条不横向溢出", p["djToolbarWrap"])
        # emulation sanity: wider-than-tall check
        c.screenshot(os.path.join(SHOTS, f"v2-{tag}-player.png"))

        # Theme modal
        c.js("document.getElementById('btnStageTheme').click()")
        time.sleep(0.55)
        md = c.js(MODAL_JS)
        print(f"=== {tag} THEME MODAL ===", json.dumps(md, ensure_ascii=False))
        check(f"{tag} 主题弹窗实体底板且在视口内", md["open"] and md["id"] == "themeModal" and md["fits"] and md["closeInView"] and md["bg"].endswith(")") and md["bg"] != "rgba(0, 0, 0, 0)", json.dumps(md, ensure_ascii=False))
        if h <= 560 and w > h:
            check(f"{tag} 矮横屏主题弹窗自动双栏", md["cols"] == 2, f"cols={md['cols']}")
        c.screenshot(os.path.join(SHOTS, f"v2-{tag}-theme-modal.png"))
        c.js("document.querySelector('#themeModal .sheet-close').click()")
        time.sleep(0.25)

        # EQ modal
        c.js("document.getElementById('btnStageEq').click()")
        time.sleep(0.55)
        ed = c.js(MODAL_JS)
        eq_info = c.js("({presets: document.querySelectorAll('#eqPresets .preset-btn').length, bands: document.querySelectorAll('#eqBands .eq-slider').length, labels: Array.from(document.querySelectorAll('#eqPresets .preset-btn')).map(b => b.textContent.trim())})")
        print(f"=== {tag} EQ MODAL ===", json.dumps(ed, ensure_ascii=False), json.dumps(eq_info, ensure_ascii=False))
        check(f"{tag} EQ 弹窗实体底板/在视口内/关闭可点", ed["open"] and ed["id"] == "eqModal" and ed["fits"] and ed["closeInView"], json.dumps(ed, ensure_ascii=False))
        check(f"{tag} EQ 含 10 套预设 + 5 段", eq_info["presets"] == 10 and eq_info["bands"] == 5, str(eq_info["presets"]))
        if h <= 560 and w > h:
            check(f"{tag} 矮横屏 EQ 弹窗自动双栏", ed["cols"] == 2, f"cols={ed['cols']}")
        c.screenshot(os.path.join(SHOTS, f"v2-{tag}-eq-modal.png"))
        c.js("document.querySelector('#eqModal .sheet-close').click()")
        time.sleep(0.25)

        # Search & queue modal (library view)
        c.js("document.getElementById('btnBackLibrary').click()")
        time.sleep(0.35)
        c.js("document.getElementById('btnSearch').click()")
        time.sleep(0.5)
        sd = c.js(MODAL_JS)
        check(f"{tag} 搜索弹窗在视口内", sd["open"] and sd["id"] == "searchModal" and sd["fits"] and sd["closeInView"], json.dumps(sd, ensure_ascii=False))
        if tag in ("1280x480", "360x800"):
            c.screenshot(os.path.join(SHOTS, f"v2-{tag}-search-modal.png"))
        c.js("document.querySelector('#searchModal .sheet-close').click()")
        time.sleep(0.2)
        c.js("document.getElementById('btnOpenPlayer').click()")
        time.sleep(0.35)
        c.js("document.getElementById('btnQueue').click()")
        time.sleep(0.5)
        qd = c.js(MODAL_JS)
        check(f"{tag} 队列弹窗在视口内", qd["open"] and qd["id"] == "queueModal" and qd["fits"] and qd["closeInView"], json.dumps(qd, ensure_ascii=False))
        if tag == "1280x480":
            c.screenshot(os.path.join(SHOTS, f"v2-{tag}-queue-modal.png"))
        c.js("document.querySelector('#queueModal .sheet-close').click()")
        time.sleep(0.2)
        # pause for clean next viewport
        c.js("document.getElementById('btnPlayPause').click()")
        time.sleep(0.3)
        errs = [e for e in c.console_errors() if e.startswith("EXCEPTION")]
        check(f"{tag} 无 JS 运行时异常", len(errs) == 0, str(errs[:2]))
        c.events.clear()

    # =====================================================================
    # PART B — Functional tests at 1920x720
    # =====================================================================
    c.viewport(1920, 720)
    c.goto(BASE, wait=2.2)
    wait_rows(c)
    time.sleep(0.4)
    c.js("document.querySelectorAll('#trackList .track-row')[0].click()")
    time.sleep(2.6)
    c.js("document.getElementById('miniOpenBtn').click()")
    time.sleep(0.8)

    # ---- B1: 10 EQ presets ----
    presets = [
        ("flat", [0, 0, 0, 0, 0], 0, 0, "原声直出"),
        ("sub-bass", [8, 5, -1, 1, 3], 65, 25, "车载重低音"),
        ("super-bass", [11, 7, -2, 2, 4], 95, 35, "超重咚鼓/越鼓"),
        ("club-dj", [8, 5, -2, 4, 7], 75, 65, "夜店炸街"),
        ("car-3d", [5, 2, 1, 3, 5], 45, 95, "全景3D环绕"),
        ("vocal-hi", [-1, 1, 4, 6, 3], 15, 20, "粤语/国语清透"),
        ("electro", [7, 4, -1, 3, 8], 60, 55, "电音脉冲 EDM"),
        ("classic-cd", [3, 2, 1, 2, 3], 30, 30, "车载发烧 CD"),
        ("highway", [5, -2, 3, 4, 2], 40, 20, "高速抗噪舒适"),
        ("late-night", [3, 2, 0, -2, -3], 20, 15, "深夜护耳轻柔"),
    ]
    c.js("document.getElementById('btnStageEq').click()")
    time.sleep(0.5)
    all_eq_ok = True
    for (key, gains, bass, virt, name) in presets:
        c.js(f"document.querySelector('#eqPresets .preset-btn[data-preset=\"{key}\"]').click()")
        time.sleep(0.15)
        st = c.js("""(() => { const p = JSON.parse(localStorage.getItem('172mix_car_prefs_v1'));
          return { preset: p.eqPreset, gains: p.eqGains, bass: p.bassBoost, virt: p.virtualizer,
            cur: document.getElementById('eqCurrentName').textContent,
            active: document.querySelector('#eqPresets .preset-btn.active')?.dataset.preset,
            bassSlider: document.getElementById('bassBoostRange').value, virtSlider: document.getElementById('virtualizerRange').value,
            bassLabel: document.getElementById('bassBoostVal').textContent, virtLabel: document.getElementById('virtualizerVal').textContent,
            bandVals: Array.from(document.querySelectorAll('#eqBands .eq-slider')).map(s => Number(s.value)) }; })()""")
        ok = (st["preset"] == key and st["gains"] == gains and st["bass"] == bass and st["virt"] == virt
              and name in st["cur"] and st["active"] == key and int(st["bassSlider"]) == bass and int(st["virtSlider"]) == virt
              and st["bassLabel"] == f"{bass}%" and st["virtLabel"] == f"{virt}%" and st["bandVals"] == gains)
        if not ok:
            all_eq_ok = False
            print("   preset mismatch", key, st)
    check("10 套专业音效预设逐一切换(增益/BassBoost/Virtualizer 全同步)", all_eq_ok)
    # manual enhancements -> custom
    c.js("""(() => { const b = document.getElementById('bassBoostRange'); b.value = 88; b.dispatchEvent(new Event('input', {bubbles:true})); const v = document.getElementById('virtualizerRange'); v.value = 77; v.dispatchEvent(new Event('input', {bubbles:true})); })()""")
    time.sleep(0.2)
    st = c.js("(() => { const p = JSON.parse(localStorage.getItem('172mix_car_prefs_v1')); return {preset: p.eqPreset, bass: p.bassBoost, virt: p.virtualizer, cur: document.getElementById('eqCurrentName').textContent}; })()")
    check("手动调节 BassBoost/Virtualizer 切为自定义 EQ", st["preset"] == "custom" and st["bass"] == 88 and st["virt"] == 77 and "自定义" in st["cur"], str(st))
    c.js("document.querySelector('#eqPresets .preset-btn[data-preset=\"club-dj\"]').click()")
    time.sleep(0.15)
    c.js("document.querySelector('#eqModal .sheet-close').click()")
    time.sleep(0.3)

    # ---- B2: DJ Speed ----
    rates = []
    for _ in range(6):
        c.js("document.getElementById('btnSpeed').click()")
        time.sleep(0.12)
        rates.append(c.js("({label: document.getElementById('speedLabel').textContent, rate: document.getElementById('audioEl').playbackRate, pref: JSON.parse(localStorage.getItem('172mix_car_prefs_v1')).playbackRate, active: document.getElementById('btnSpeed').classList.contains('active')})"))
    labels = [r["label"] for r in rates]
    check("DJ 变速循环 6 档 0.85x→1.15x→1.0x", labels == ["1.05x", "1.10x", "1.15x", "0.85x", "0.95x", "1.0x"], str(labels))
    check("DJ 变速同步 audio.playbackRate 与持久化", all(abs(r["rate"] - float(r["label"].replace("x", ""))) < 0.001 and abs(r["pref"] - r["rate"]) < 0.001 for r in rates), str(rates[:3]))
    c.js("document.getElementById('btnSpeed').click()"); time.sleep(0.1)
    c.js("document.getElementById('btnSpeed').click()"); time.sleep(0.1)  # -> 1.10x
    sp = c.js("({label: document.getElementById('speedLabel').textContent, rate: document.getElementById('audioEl').playbackRate, active: document.getElementById('btnSpeed').classList.contains('active')})")
    check("DJ 变速 1.10x 劲爆生效且按钮高亮", sp["label"] == "1.10x" and abs(sp["rate"] - 1.10) < 0.001 and sp["active"], str(sp))

    # ---- B3: Cue A/B ----
    c.js("document.getElementById('audioEl').currentTime = 12.4")
    time.sleep(0.25)
    c.js("document.getElementById('btnCueA').click()")
    time.sleep(0.25)
    a_state = c.js("(() => { const cues = JSON.parse(localStorage.getItem('172mix_car_cues_v1') || '{}'); const id = Object.keys(cues)[0]; return {id, cues: cues[id], label: document.getElementById('btnCueA').textContent, active: document.getElementById('btnCueA').classList.contains('active'), toast: document.getElementById('carToast').textContent}; })()")
    check("Cue A 打点保存到 localStorage", a_state["cues"] and abs(a_state["cues"].get("a", -1) - 12.4) < 2.2 and "Cue A" in a_state["label"] and a_state["active"], json.dumps(a_state, ensure_ascii=False))
    c.js("document.getElementById('audioEl').currentTime = 44.2")
    time.sleep(0.25)
    c.js("document.getElementById('btnCueB').click()")
    time.sleep(0.25)
    b_state = c.js("(() => { const cues = JSON.parse(localStorage.getItem('172mix_car_cues_v1') || '{}'); const id = Object.keys(cues)[0]; return {cues: cues[id], label: document.getElementById('btnCueB').textContent, active: document.getElementById('btnCueB').classList.contains('active')}; })()")
    check("Cue B 打点保存 (2 个 Cue 并存)", b_state["cues"] and abs(b_state["cues"].get("b", -1) - 44.2) < 2.2 and "Cue B" in b_state["label"] and b_state["active"], json.dumps(b_state, ensure_ascii=False))
    c.js("document.getElementById('audioEl').currentTime = 2")
    time.sleep(0.2)
    c.js("document.getElementById('btnCueA').click()")
    time.sleep(0.35)
    jumped = c.js("({t: document.getElementById('audioEl').currentTime, toast: document.getElementById('carToast').textContent})")
    check("点击已打点 Cue A 精准跳转", abs(jumped["t"] - a_state["cues"]["a"]) < 2.5 and "Cue A" in jumped["toast"], str(jumped))

    # ---- B4: Drop jump ----
    c.js("document.getElementById('audioEl').currentTime = 1")
    time.sleep(0.2)
    c.js("document.getElementById('btnDrop').click()")
    time.sleep(0.35)
    drop = c.js("({t: document.getElementById('audioEl').currentTime, dur: document.getElementById('audioEl').duration, toast: document.getElementById('carToast').textContent})")
    check("高潮直达跳至 25%", abs(drop["t"] - drop["dur"] * 0.25) < 3.0 and "高潮直达" in drop["toast"], str(drop))

    # ---- B5: Turntable scrubbing (pointer events) ----
    c.js("document.getElementById('audioEl').pause()")
    time.sleep(0.35)
    c.js("document.getElementById('audioEl').currentTime = 20")
    time.sleep(0.25)
    scrub_js = """(() => {
      const wrap = document.getElementById('turntableWrap');
      const r = wrap.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width * 0.36;
      const ev = (type, angle) => new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: cx + rad * Math.cos(angle), clientY: cy + rad * Math.sin(angle) });
      window.__scrub = { cx, cy, rad, ev, start: 20 };
      wrap.dispatchEvent(ev('pointerdown', 0));
      return { overlayHidden: document.getElementById('scrubOverlay').classList.contains('hidden'), delta: document.getElementById('scrubDelta').textContent };
    })()"""
    s0 = c.js(scrub_js)
    check("搓盘 pointerdown: 显示 DJ 时间浮层", s0["overlayHidden"] is False and "⏩" in s0["delta"], str(s0))
    mid_delta = None
    for step in range(1, 25):
        ang = step / 24 * 6.283185307179586
        out = c.js(f"document.getElementById('turntableWrap').dispatchEvent(window.__scrub.ev('pointermove', {ang}))")
        if step == 12:
            mid = c.js("({delta: document.getElementById('scrubDelta').textContent, time: document.getElementById('scrubTime').textContent, overlay: !document.getElementById('scrubOverlay').classList.contains('hidden'), tf: document.getElementById('vinylSpin').style.transform})")
            mid_delta = mid
            c.screenshot(os.path.join(SHOTS, "v2-1920x720-player-scrub-overlay.png"))
    mid2 = c.js("({delta: document.getElementById('scrubDelta').textContent, time: document.getElementById('scrubTime').textContent})")
    print("SCRUB MID:", mid_delta, "FULL:", mid2)
    check("顺时针半圈浮层显示 ⏩ +00:15 与目标时间", mid_delta and mid_delta["overlay"] and "⏩ +00:15" in mid_delta["delta"] and "/" in mid_delta["time"] and "rotate(" in mid_delta["tf"], str(mid_delta))
    check("顺时针整圈浮层显示 ⏩ +00:30", "⏩ +00:30" in mid2["delta"], str(mid2))
    c.js("document.getElementById('turntableWrap').dispatchEvent(window.__scrub.ev('pointerup', 6.283185307179586))")
    time.sleep(0.35)
    after_fwd = c.js("({t: document.getElementById('audioEl').currentTime, overlayHidden: document.getElementById('scrubOverlay').classList.contains('hidden'), toast: document.getElementById('carToast').textContent})")
    check("顺时针搓盘一圈(常规曲 ±30s)后进度 +30s", abs(after_fwd["t"] - 50) <= 1.6 and after_fwd["overlayHidden"] and "顺时针快进" in after_fwd["toast"], str(after_fwd))

    # counter-clockwise half turn from 50 -> 35
    c.js("document.getElementById('audioEl').currentTime = 50")
    time.sleep(0.2)
    c.js("""(() => { const wrap = document.getElementById('turntableWrap'); wrap.dispatchEvent(window.__scrub.ev('pointerdown', 0)); })()""")
    for step in range(1, 13):
        ang = -step / 12 * 3.141592653589793
        c.js(f"document.getElementById('turntableWrap').dispatchEvent(window.__scrub.ev('pointermove', {ang}))")
    ccw = c.js("({delta: document.getElementById('scrubDelta').textContent, time: document.getElementById('scrubTime').textContent})")
    c.js("document.getElementById('turntableWrap').dispatchEvent(window.__scrub.ev('pointerup', -3.141592653589793))")
    time.sleep(0.35)
    after_ccw = c.js("({t: document.getElementById('audioEl').currentTime, overlayHidden: document.getElementById('scrubOverlay').classList.contains('hidden'), toast: document.getElementById('carToast').textContent})")
    check("逆时针半圈浮层 ⏪ -00:15 且松手后进度 -15s", "⏪ -00:15" in ccw["delta"] and abs(after_ccw["t"] - 35) <= 1.6 and after_ccw["overlayHidden"] and "逆时针快退" in after_ccw["toast"], f"{ccw} | {after_ccw}")

    # resume playing for perf test
    c.js("document.getElementById('btnPlayPause').click()")
    time.sleep(1.2)

    # ---- B6: Performance: canvas gradients cached & on-demand viz loop ----
    c.js("""(() => { window.__gradCount = 0; const orig = CanvasRenderingContext2D.prototype.createLinearGradient; if (!orig.__patched) { const patched = function(...a) { window.__gradCount++; return orig.apply(this, a); }; patched.__patched = true; CanvasRenderingContext2D.prototype.createLinearGradient = patched; } })()""")
    time.sleep(1.6)
    gc_player = c.js("window.__gradCount")
    check("播放页频谱运行期间 0 次 createLinearGradient 分配", gc_player == 0, f"count={gc_player}")
    snap1 = c.js("document.getElementById('spectrumCanvas').toDataURL()")
    time.sleep(0.6)
    snap2 = c.js("document.getElementById('spectrumCanvas').toDataURL()")
    check("播放页播放时频谱实时动画(帧变化)", snap1 != snap2)
    # switch theme -> exactly one gradient rebuild
    c.js("document.getElementById('btnStageTheme').click()"); time.sleep(0.45)
    c.js("document.querySelector('.theme-card[data-theme-opt=\"sapphire\"]').click()"); time.sleep(0.35)
    gc_theme = c.js("window.__gradCount")
    check("切换主题仅重建一次缓存渐变", gc_theme == 1, f"count={gc_theme}")
    c.js("document.querySelector('.theme-card[data-theme-opt=\"neon-rain\"]').click()"); time.sleep(0.3)
    c.js("document.querySelector('#themeModal .sheet-close').click()"); time.sleep(0.25)
    # back to library -> viz loop stops
    c.js("document.getElementById('btnBackLibrary').click()")
    time.sleep(0.6)
    snapA = c.js("document.getElementById('spectrumCanvas').toDataURL()")
    time.sleep(0.9)
    snapB = c.js("document.getElementById('spectrumCanvas').toDataURL()")
    check("回到曲库页后频谱循环停止(画布静止, 零空转)", snapA == snapB and c.js("document.getElementById('audioEl').paused") is False)

    # ---- B7: Custom wallpaper (server disk persistence) ----
    img_path = os.path.join(ROOT, "public", "wallpapers", "rainy-night-drive.jpg")
    c.js("document.getElementById('btnTheme').click()")
    time.sleep(0.5)
    c.set_file_input("#bgFileInput", [img_path])
    up = None
    for _ in range(40):
        time.sleep(0.4)
        up = c.js("(() => { const img = document.getElementById('bgWallpaperImg'); return {bg: document.documentElement.dataset.bg, src: img.getAttribute('src'), nw: img.naturalWidth, nh: img.naturalHeight, complete: img.complete, saved: JSON.parse(localStorage.getItem('172mix_car_bg_v1') || '{}'), label: document.getElementById('bgCurrentLabel').textContent}; })()")
        if up["bg"] == "custom" and "/api/wallpaper/custom" in (up["src"] or "") and up["complete"] and up["nw"] > 0:
            break
    print("UPLOAD RESULT:", json.dumps(up, ensure_ascii=False))
    check("本地上传 → 服务端落盘 /api/wallpaper/custom 并应用", up["bg"] == "custom" and "/api/wallpaper/custom" in (up["src"] or "") and up["nw"] > 0, str(up["src"]))
    check("图片已缩放至最大边 1920 JPEG", up["nw"] == 1920 and up["nh"] == 1280, f"{up['nw']}x{up['nh']}")
    check("localStorage 仅存轻量 URL 元数据(无 Base64)", "dataUrl" not in up["saved"] and "/api/wallpaper/custom" in up["saved"].get("url", "") and len(json.dumps(up["saved"])) < 300, json.dumps(up["saved"], ensure_ascii=False))
    ls_size = c.js("(localStorage.getItem('172mix_car_bg_v1') || '').length")
    check("localStorage 壁纸键体积极小(<300 字符)", ls_size < 300, f"len={ls_size}")
    code, hdrs, body = http_req("/api/wallpaper/custom")
    ct = hdrs.get("Content-Type") or hdrs.get("content-type") or ""
    check("GET /api/wallpaper/custom → 200 image/jpeg", code == 200 and "image/jpeg" in ct and len(body) > 20000 and body[:3] == b"\xff\xd8\xff", f"code={code} ct={ct} bytes={len(body)}")
    c.screenshot(os.path.join(SHOTS, "v2-custom-wallpaper-modal-1920x720.png"))
    c.js("document.querySelector('#themeModal .sheet-close').click()")
    time.sleep(0.3)
    # custom wallpaper shown in player stage sharply
    c.js("document.getElementById('btnOpenPlayer').click()")
    time.sleep(0.7)
    pw = c.js("(() => { const img = document.getElementById('bgWallpaperImg'); const cs = getComputedStyle(img); return {src: img.getAttribute('src'), nw: img.naturalWidth, filter: cs.filter, bg: document.documentElement.dataset.bg, view: document.documentElement.dataset.view}; })()")
    check("独立播放页清晰显示自定义壁纸(0px 模糊)", pw["bg"] == "custom" and "/api/wallpaper/custom" in pw["src"] and pw["nw"] == 1920 and "blur(0px)" in pw["filter"], str(pw))
    c.screenshot(os.path.join(SHOTS, "v2-1920x720-player-custom-wallpaper.png"))
    # native callback simulation
    c.js("window.onAndroidWallpaperSaved('/api/wallpaper/custom?t=123456')")
    time.sleep(0.6)
    nat = c.js("({src: document.getElementById('bgWallpaperImg').getAttribute('src'), bg: document.documentElement.dataset.bg, saved: JSON.parse(localStorage.getItem('172mix_car_bg_v1') || '{}')})")
    check("原生回调 onAndroidWallpaperSaved 生效", "t=123456" in (nat["src"] or "") and nat["bg"] == "custom" and "t=123456" in nat["saved"].get("url", ""), str(nat))
    # clear custom via UI (DELETE)
    c.js("document.getElementById('btnStageTheme').click()"); time.sleep(0.45)
    c.js("document.getElementById('btnClearCustomBg').click()"); time.sleep(0.8)
    cl = c.js("({bg: document.documentElement.dataset.bg, src: document.getElementById('bgWallpaperImg').getAttribute('src'), nw: document.getElementById('bgWallpaperImg').naturalWidth, saved: JSON.parse(localStorage.getItem('172mix_car_bg_v1') || '{}')})")
    code_del, _, _ = http_req("/api/wallpaper/custom")
    check("移除自定义背景图 → 回退雨夜车窗 + DELETE 生效", cl["bg"] == "rainy" and "rainy-night-drive.jpg" in (cl["src"] or "") and cl["nw"] >= 1900 and code_del == 404 and cl["saved"].get("mode") == "rainy", f"{cl} del_get={code_del}")
    c.js("document.querySelector('#themeModal .sheet-close').click()"); time.sleep(0.25)
    # error fallback: bad URL
    c.js("document.getElementById('btnStageTheme').click()"); time.sleep(0.4)
    c.js("(() => { const i = document.getElementById('bgUrlInput'); i.value = '/not-exists-wallpaper.jpg'; document.getElementById('btnApplyBgUrl').click(); })()")
    time.sleep(1.0)
    fb = c.js("({bg: document.documentElement.dataset.bg, src: document.getElementById('bgWallpaperImg').getAttribute('src'), toast: document.getElementById('carToast').textContent})")
    check("自定义壁纸加载失败自动回退并 toast 提示", fb["bg"] == "rainy" and "rainy-night-drive.jpg" in (fb["src"] or ""), str(fb))
    c.js("document.querySelector('#themeModal .sheet-close').click()"); time.sleep(0.25)

    # ---- B8: Favorites pill + auto offline cache regression ----
    c.js("document.getElementById('btnBackLibrary').click()")
    time.sleep(0.4)
    c.js("document.querySelectorAll('#trackList .track-row .row-fav-btn')[1].click()")
    time.sleep(1.0)
    check("收藏后顶部胶囊计数+1 且行内出现缓存中徽章", c.js("document.getElementById('favPillCount').textContent") == "1" and c.js("(document.querySelector('#trackList .cache-badge')?.textContent || '')").startswith("↓"), c.js("document.querySelector('#trackList .cache-badge')?.textContent"))
    c.js("document.getElementById('btnFavChannel').click()")
    time.sleep(0.8)
    fv = c.js("({active: document.getElementById('btnFavChannel').classList.contains('active'), rows: document.querySelectorAll('#trackList .track-row').length, barHidden: document.getElementById('favCacheBar').classList.contains('hidden'), stats: document.getElementById('cacheStatsText').textContent, anyChannel: !!document.querySelector('.channel-btn.active')})")
    check("独立收藏胶囊直达我的收藏列表", fv["active"] and fv["rows"] == 1 and fv["barHidden"] is False and fv["anyChannel"] is False, str(fv))
    done = False
    for _ in range(70):
        time.sleep(1.0)
        st = c.js("({badge: document.querySelector('#trackList .cache-badge')?.textContent || '', stats: document.getElementById('cacheStatsText').textContent})")
        if "已离线" in st["badge"] and "已离线 1 首" in st["stats"]:
            done = True
            break
    check("收藏自动离线缓存完成并显示统计", done, str(st))
    c.screenshot(os.path.join(SHOTS, "v2-favorites-offline-1920x720.png"))
    # cleanup
    c.js("document.querySelectorAll('#trackList .row-fav-btn')[0].click()")
    time.sleep(2.0)
    cs = c.js("fetch('/api/cache/status').then(r => r.json())", await_promise=True)
    check("取消收藏自动释放离线缓存", c.js("document.getElementById('favPillCount').textContent") == "0" and len(cs["cached"]) == 0, json.dumps(cs, ensure_ascii=False)[:120])

    c.drain(0.2)
    errs = [e for e in c.console_errors() if e.startswith("EXCEPTION") or e.startswith("CONSOLE.error")]
    check("功能测试全程无 JS 运行时异常", len(errs) == 0, str(errs[:3]))
finally:
    c.close()
    post("/api/cache/remove", {"all": True})
    post("/api/favorites", {"favorites": []})
    http_req("/api/wallpaper/custom", "DELETE")

print("\nRESULT:", "ALL PASS" if not errors else f"{len(errors)} FAILED")
for e in errors:
    print(" -", e)
sys.exit(1 if errors else 0)
