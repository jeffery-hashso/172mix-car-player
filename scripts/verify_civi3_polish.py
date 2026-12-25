"""Visual & geometry verification for v2.3.0:
- Xiaomi Civi 3 centered dual-pill ZERO-extra-height wing layout (portrait library & player)
- Relocated heart button (beside title) & EQ button (in DJ toolbar)
- Xiaomi Civi 3 landscape left & right pill clearance
- 4-style real waveform visualizer (mirror-bars, ribbon-wave, radial-ring, led-matrix)
- Real Web PCM decoded waveform progress scrubber + golden drop markers
"""
import json
import os
import sys
import time

sys.path.insert(0, os.path.dirname(__file__))
from cdp import Chrome

BASE = 'http://127.0.0.1:3172'
OUT_DIR = os.path.join(os.path.dirname(__file__), '..', 'docs', 'screenshots')
os.makedirs(OUT_DIR, exist_ok=True)


def check_geometry(ch):
    return ch.js("""(() => {
      const pill = document.getElementById('simCutoutPill');
      const selectors = [
        '.top-rail button', '.top-rail .brand-badge', '.top-rail .fav-pill',
        '.stage-top button', '.channel-bar button',
        '.mini-bar button', '.turntable-wrap', '.stage-deck-right button',
        '.now-meta button', '.car-toast:not(.hidden)'
      ];
      const overlaps = [];
      if (pill) {
        const pr = pill.getBoundingClientRect();
        for (const sel of selectors) {
          for (const el of document.querySelectorAll(sel)) {
            const style = getComputedStyle(el);
            if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') continue;
            const r = el.getBoundingClientRect();
            if (r.width === 0 || r.height === 0) continue;
            const hit = !(r.right <= pr.left + 1 || r.left >= pr.right - 1 || r.bottom <= pr.top + 1 || r.top >= pr.bottom - 1);
            if (hit) {
              overlaps.push({
                id: el.id || el.className,
                text: (el.textContent || '').trim().slice(0, 20),
                rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]
              });
            }
          }
        }
      }
      const rectOf = (el) => {
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)];
      };
      return {
        ok: overlaps.length === 0,
        cutoutCenter: document.documentElement.dataset.cutoutCenter || '',
        vizStyle: document.documentElement.dataset.viz || '',
        pillRect: rectOf(pill),
        topRailRect: rectOf(document.querySelector('.top-rail')),
        stageTopRect: rectOf(document.querySelector('.stage-top')),
        favBtnRect: rectOf(document.getElementById('btnNowFav')),
        eqBtnRect: rectOf(document.getElementById('btnStageEq')),
        waveHint: document.getElementById('waveAnalysisHint')?.textContent || '',
        dropPins: document.querySelectorAll('#dropMarkers .drop-pin').length,
        hasWave: !document.getElementById('scrubberWrap')?.classList.contains('no-wave'),
        overlaps,
        scrollX: document.documentElement.scrollWidth - window.innerWidth,
        scrollY: document.documentElement.scrollHeight - window.innerHeight
      };
    })()""")


def wait_for_real_waveform(ch, timeout_sec=10):
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        ready = ch.js("!document.getElementById('scrubberWrap')?.classList.contains('no-wave')")
        if ready:
            return True
        time.sleep(0.4)
    return False


def set_viz_style(ch, viz):
    ch.js(f"""(() => {{
      for (let i = 0; i < 6; i++) {{
        if (document.documentElement.dataset.viz === '{viz}') break;
        document.getElementById('btnVizStyle')?.click();
      }}
    }})()""")
    time.sleep(0.45)


def run_group(port, w, h, mob, sim, steps):
    ch = Chrome(port=port, width=w, height=h)
    out = {}
    try:
        ch.viewport(w, h, mobile=mob, scale=1)
        url = f'{BASE}/?sim_cutout={sim}' if sim else f'{BASE}/'
        ch.goto(url, wait=2.2)
        ch.js("document.querySelector('#trackList .track-row')?.click()")
        wait_for_real_waveform(ch, timeout_sec=12)
        time.sleep(0.8)
        for name, open_player, viz in steps:
            if open_player:
                is_open = ch.js("document.getElementById('playerView')?.classList.contains('is-open')")
                if not is_open:
                    ch.js("document.getElementById('miniOpenBtn')?.click()")
                    time.sleep(0.7)
            if viz:
                set_viz_style(ch, viz)
            # Advance audio slightly so waveform shows played vs unplayed split nicely
            ch.js("(() => { const a = document.getElementById('audioEl'); if (a && a.duration > 40 && a.currentTime < 25) a.currentTime = Math.round(a.duration * 0.36); })()")
            time.sleep(0.4)
            chk = check_geometry(ch)
            ch.screenshot(os.path.join(OUT_DIR, f'v23-{name}.png'))
            out[name] = chk
            print(f'{name} ({w}x{h}): ok={chk["ok"]} viz={chk["vizStyle"]} wave={chk["hasWave"]} drops={chk["dropPins"]} hint="{chk["waveHint"]}" topRail={chk["topRailRect"]} stageTop={chk["stageTopRect"]} overlaps={chk["overlaps"]}')
    finally:
        ch.close()
    return out


def main():
    results = {}
    results.update(run_group(9361, 393, 873, True, 'civi3-portrait', [
        ('civi3-portrait-library', False, None),
        ('civi3-portrait-player',  True,  'mirror-bars'),
    ]))
    results.update(run_group(9362, 873, 393, True, 'civi3-land-left', [
        ('civi3-land-left-player', True, 'ribbon-wave'),
    ]))
    results.update(run_group(9363, 873, 393, True, 'civi3-land-right', [
        ('civi3-land-right-player', True, 'led-matrix'),
    ]))
    results.update(run_group(9364, 1920, 720, False, '', [
        ('car-1920x720-mirror', True, 'mirror-bars'),
        ('car-1920x720-ribbon', True, 'ribbon-wave'),
        ('car-1920x720-radial', True, 'radial-ring'),
        ('car-1920x720-led',    True, 'led-matrix'),
    ]))
    out_json = os.path.join(os.path.dirname(__file__), 'v23_verify.json')
    with open(out_json, 'w', encoding='utf-8') as f:
        json.dump(results, f, ensure_ascii=False, indent=2)


if __name__ == '__main__':
    main()
