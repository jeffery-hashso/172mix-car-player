"""Resolution adaptation test for HOPOD 10th-gen Accord head units."""
import json
import os
import sys
import time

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


METRICS_JS = """(() => {
  const q = (s) => document.querySelector(s);
  const r = (el) => el.getBoundingClientRect();
  const cols = (el) => getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length;
  const deck = q('.player-deck'), body = q('.cockpit-body'), lib = q('.library-deck');
  const kids = Array.from(deck.children).map(r);
  const rows = Array.from(document.querySelectorAll('#trackList .track-row'));
  const rowOverflow = rows.filter((row) => row.scrollWidth > row.clientWidth + 1).length;
  const rowChildOut = rows.filter((row) => {
    const rr = r(row);
    return Array.from(row.querySelectorAll('.row-actions, .row-main, .row-idx')).some((c) => { const cr = r(c); return cr.right > rr.right + 1 || cr.left < rr.left - 1; });
  }).length;
  const cr = r(q('.channel-bar'));
  const br = r(q('.brand-cluster'));
  return {
    vw: innerWidth, vh: innerHeight,
    overflowX: document.documentElement.scrollWidth - innerWidth,
    overflowY: document.documentElement.scrollHeight - innerHeight,
    bodyScrollOverflow: body.scrollHeight - body.clientHeight,
    bodyOverflowY: getComputedStyle(body).overflowY,
    deckW: Math.round(r(deck).width), deckH: Math.round(r(deck).height),
    deckOverflow: deck.scrollHeight - deck.clientHeight,
    lastKidBottom: Math.round(Math.max(...kids.map((k) => k.bottom))),
    deckBottom: Math.round(r(deck).bottom),
    turntable: Math.round(r(q('.turntable-wrap')).width),
    vinyl: Math.round(r(q('.vinyl-disc')).width),
    playBtn: Math.round(r(q('#btnPlayPause')).width),
    trackDisplay: getComputedStyle(q('#trackList')).display,
    trackCols: cols(q('#trackList')),
    rowCount: rows.length, rowOverflow, rowChildOut,
    rowH: rows[0] ? Math.round(r(rows[0]).height) : 0,
    rowTitleFont: rows[0] ? getComputedStyle(rows[0].querySelector('.row-title')).fontSize : '',
    libW: Math.round(r(lib).width),
    channelBelowBrand: cr.top >= br.bottom - 1,
    channelH: Math.round(cr.height),
    railH: Math.round(r(q('.top-rail')).height)
  };
})()"""

ALBUM_JS = """(() => {
  const g = document.getElementById('albumGrid');
  const cards = Array.from(g.querySelectorAll('.album-card'));
  const r = (el) => el.getBoundingClientRect();
  const gcols = getComputedStyle(g).gridTemplateColumns.split(' ').filter(Boolean).length;
  const out = cards.filter((c) => { const cr = r(c); return cr.right > innerWidth + 1 || c.scrollWidth > c.clientWidth + 1; }).length;
  const sc = Array.from(document.querySelectorAll('#subChips .sub-chip, #subActions .play-all-btn, #subActions .sort-chip'));
  const subOut = sc.filter((c) => r(c).top > r(c.closest('.sub-toolbar')).bottom + 1).length;
  return { cards: cards.length, cols: gcols, cardH: cards[0] ? Math.round(r(cards[0]).height) : 0, out, subOut };
})()"""

MODAL_JS = """(() => {
  const m = document.getElementById('themeModal');
  const sheet = m.querySelector('.modal-sheet');
  const sr = sheet.getBoundingClientRect();
  return {
    visible: !m.classList.contains('hidden'),
    sheetTop: Math.round(sr.top), sheetBottom: Math.round(sr.bottom), sheetH: Math.round(sr.height),
    vh: innerHeight, fitsViewport: sr.top >= -1 && sr.bottom <= innerHeight + 1,
    scrollable: sheet.scrollHeight > sheet.clientHeight,
    cards: document.querySelectorAll('.theme-card').length
  };
})()"""

cases = [
    ("1200x800", 1200, 800, 476),
    ("1280x720", 1280, 720, 476),
    ("1920x720", 1920, 720, 500),
    ("1920x1200", 1920, 1200, 600),
    ("2000x1200", 2000, 1200, 600),
    ("880x700", 880, 700, None),
    ("1024x600", 1024, 600, 420),
]

c = Chrome(port=9335, width=1200, height=800)
try:
    for name, w, h, exp_deck in cases:
        c.viewport(w, h)
        c.goto(BASE, wait=4.5)
        m = c.js(METRICS_JS)
        print(f"\n=== {name} ===")
        print(json.dumps(m, ensure_ascii=False))
        c.screenshot(os.path.join(SHOTS, f"10_res_{name}.png"))

        if name == "880x700":
            check(f"{name} 无横向溢出", m["overflowX"] <= 0, f"overflowX={m['overflowX']}")
            check(f"{name} 分屏自动切换纵向触控布局", m["bodyOverflowY"] in ("auto", "scroll") and m["deckW"] >= w - 20, f"deckW={m['deckW']} bodyOverflowY={m['bodyOverflowY']}")
            check(f"{name} 频道栏换行不挤压", m["channelBelowBrand"] is True, f"channelBelowBrand={m['channelBelowBrand']}")
            check(f"{name} 曲目行无溢出", m["rowOverflow"] == 0 and m["rowChildOut"] == 0, f"rowOverflow={m['rowOverflow']} childOut={m['rowChildOut']}")
            full = c.screenshot(os.path.join(SHOTS, f"10_res_{name}_full.png"), full=True)
        else:
            check(f"{name} 无横向溢出", m["overflowX"] <= 0, f"overflowX={m['overflowX']}")
            if name == "1024x600":
                check(f"{name} 紧凑布局无横向溢出", m["overflowX"] <= 0 and m["deckOverflow"] <= 1, f"deckOverflow={m['deckOverflow']}")
            else:
                check(f"{name} 零纵向溢出(整页)", m["overflowY"] <= 0, f"overflowY={m['overflowY']}")
                check(f"{name} 左侧播放台紧凑不裁切", m["deckOverflow"] <= 1 and m["lastKidBottom"] <= m["deckBottom"] + 1, f"deckOverflow={m['deckOverflow']} lastKidBottom={m['lastKidBottom']} deckBottom={m['deckBottom']}")
            check(f"{name} 曲目行无溢出/错位", m["rowOverflow"] == 0 and m["rowChildOut"] == 0, f"rowOverflow={m['rowOverflow']} childOut={m['rowChildOut']}")
            if exp_deck:
                check(f"{name} 左台宽度={exp_deck}", abs(m["deckW"] - exp_deck) <= 1, f"deckW={m['deckW']}")

        if name == "1920x720":
            check("1920x720 左台 500px", m["deckW"] == 500, str(m["deckW"]))
            check("1920x720 唱盘 184px", m["turntable"] == 184, str(m["turntable"]))
            check("1920x720 曲目列表 2 列网格", m["trackDisplay"] == "grid" and m["trackCols"] == 2, f"{m['trackDisplay']} x{m['trackCols']}")
        elif name == "1200x800":
            check("1200x800 曲目列表单列", m["trackCols"] == 1, str(m["trackCols"]))
            check("1200x800 左台 476px", m["deckW"] == 476, str(m["deckW"]))
        elif name == "1920x1200":
            check("1920x1200 大屏字体放大(曲目标题≥19px)", float(m["rowTitleFont"].replace("px", "")) >= 19, m["rowTitleFont"])
            check("1920x1200 唱盘放大", m["turntable"] >= 280, str(m["turntable"]))
            check("1920x1200 左台 600px", m["deckW"] == 600, str(m["deckW"]))
        elif name == "2000x1200":
            check("2000x1200 零溢出", m["overflowX"] <= 0 and m["overflowY"] <= 0, f"{m['overflowX']},{m['overflowY']}")

        # Album grid check
        c.js("document.querySelector('.channel-btn[data-channel=\"albums\"]').click()")
        time.sleep(1.6)
        al = c.js(ALBUM_JS)
        print("ALBUMS:", json.dumps(al, ensure_ascii=False))
        c.screenshot(os.path.join(SHOTS, f"11_albums_{name}.png"))
        if name == "1920x720":
            check("1920x720 DJ专辑 3 列网格", al["cols"] == 3 and al["cards"] > 0, f"cols={al['cols']} cards={al['cards']}")
        if name in ("1920x1200", "2000x1200"):
            check(f"{name} DJ专辑 3 列网格", al["cols"] == 3, f"cols={al['cols']}")
        check(f"{name} 专辑卡片无溢出", al["out"] == 0, f"out={al['out']}")

        # Theme modal check
        c.js("document.getElementById('btnTheme').click()")
        time.sleep(0.5)
        md = c.js(MODAL_JS)
        print("MODAL:", json.dumps(md, ensure_ascii=False))
        c.screenshot(os.path.join(SHOTS, f"12_theme_modal_{name}.png"))
        check(f"{name} 主题弹窗在视口内", md["visible"] and md["fitsViewport"], f"top={md['sheetTop']} bottom={md['sheetBottom']} vh={md['vh']}")
        c.js("document.querySelector('#themeModal .sheet-close').click()")
        time.sleep(0.2)

    # Live spectrum colors per theme (canvas pixel sampling)
    c.viewport(1200, 800)
    c.goto(BASE, wait=4.5)
    c.js("document.querySelectorAll('#trackList .track-row')[0].click()")
    time.sleep(2.5)
    spectrum_colors = {}
    for key in ["neon-rain", "honda-red", "sapphire", "day"]:
        c.js(f"document.documentElement.dataset.theme = '{key}'")
        time.sleep(0.7)
        px = c.js("""(() => {
          const cv = document.getElementById('spectrumCanvas');
          const cx = cv.getContext('2d');
          const d = cx.getImageData(0, 0, cv.width, cv.height).data;
          let r = 0, g = 0, b = 0, n = 0, maxB = 0;
          for (let i = 0; i < d.length; i += 4) {
            if (d[i + 3] > 120) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; if (d[i + 2] > maxB) maxB = d[i + 2]; }
          }
          return { opaque: n, r: Math.round(r / (n || 1)), g: Math.round(g / (n || 1)), b: Math.round(b / (n || 1)), maxB };
        })()""")
        spectrum_colors[key] = px
        print("SPECTRUM", key, px)
        if key == "neon-rain":
            check("neon-rain 频谱含青蓝/品红/暖黄像素", px["opaque"] > 200 and px["g"] > 40 and px["r"] > 60 and px["b"] > 40, str(px))
            c.screenshot(os.path.join(SHOTS, "13_playing_spectrum_neon_rain.png"))
        if key == "day":
            check("day 频谱亮色主题渲染", px["opaque"] > 200, str(px))

    c.drain(0.2)
    errs = [e for e in c.console_errors() if e.startswith("EXCEPTION")]
    check("全分辨率测试无 JS 异常", len(errs) == 0, str(errs))
finally:
    c.close()

print("\nRESULT:", "ALL PASS" if not errors else f"{len(errors)} FAILED")
for e in errors:
    print(" -", e)
sys.exit(1 if errors else 0)
