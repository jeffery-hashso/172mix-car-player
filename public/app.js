/* ==========================================================================
   172Mix Car Deck v2.0 — Library + Player Stage, Offline Cache, DJ Tools
   ========================================================================== */

(() => {
  'use strict';

  const STORAGE = {
    FAVS: '172mix_car_favs_v1',
    HISTORY: '172mix_car_history_v1',
    QUEUE: '172mix_car_queue_v1',
    RESUME: '172mix_car_resume_v1',
    PREFS: '172mix_car_prefs_v1',
    SEARCHES: '172mix_car_searches_v1',
    BG: '172mix_car_bg_v1',
    CUES: '172mix_car_cues_v1'
  };

  const EQ_FREQS = [60, 230, 910, 3600, 14000];
  const EQ_PRESETS = {
    'flat':       { name: '原声直出',        gains: [0, 0, 0, 0, 0],      bass: 0,  virt: 0 },
    'sub-bass':   { name: '车载重低音',      gains: [8, 5, -1, 1, 3],     bass: 65, virt: 25 },
    'super-bass': { name: '超重咚鼓/越鼓',   gains: [11, 7, -2, 2, 4],    bass: 95, virt: 35 },
    'club-dj':    { name: '夜店炸街',        gains: [8, 5, -2, 4, 7],     bass: 75, virt: 65 },
    'car-3d':     { name: '全景3D环绕',      gains: [5, 2, 1, 3, 5],      bass: 45, virt: 95 },
    'vocal-hi':   { name: '粤语/国语清透',   gains: [-1, 1, 4, 6, 3],     bass: 15, virt: 20 },
    'electro':    { name: '电音脉冲 EDM',    gains: [7, 4, -1, 3, 8],     bass: 60, virt: 55 },
    'classic-cd': { name: '车载发烧 CD',     gains: [3, 2, 1, 2, 3],      bass: 30, virt: 30 },
    'highway':    { name: '高速抗噪舒适',    gains: [5, -2, 3, 4, 2],     bass: 40, virt: 20 },
    'late-night': { name: '深夜护耳轻柔',    gains: [3, 2, 0, -2, -3],    bass: 20, virt: 15 }
  };
  const EQ_PRESET_MIGRATE = { bass: 'sub-bass', club: 'club-dj', vocal: 'vocal-hi', cruise: 'highway' };

  const SPEED_OPTIONS = [
    { rate: 0.85, label: '0.85x', tip: '舒缓' },
    { rate: 0.95, label: '0.95x', tip: '慢摇' },
    { rate: 1.0,  label: '1.0x',  tip: '原速' },
    { rate: 1.05, label: '1.05x', tip: '嗨感' },
    { rate: 1.10, label: '1.10x', tip: '劲爆' },
    { rate: 1.15, label: '1.15x', tip: '极速' }
  ];

  const THEMES = {
    'neon-rain': {
      name: '雨夜霓虹',
      meta: '#070C18',
      spectrum: ['#00E5FF', '#3E9BFF', '#FF3B9A', '#F6D04D'],
      glow: 'rgba(0, 229, 255, 0.5)'
    },
    'honda-red': {
      name: '本田红线',
      meta: '#09080A',
      spectrum: ['#B80F24', '#FF2442', '#FF5A3C', '#FFB020'],
      glow: 'rgba(255, 36, 66, 0.5)'
    },
    'sapphire': {
      name: '深海氛围',
      meta: '#060D1A',
      spectrum: ['#2563EB', '#38BDF8', '#818CF8', '#C4B5FD'],
      glow: 'rgba(56, 189, 248, 0.5)'
    },
    'champagne': {
      name: '黑金奢享',
      meta: '#0B0A08',
      spectrum: ['#B98438', '#E6B86A', '#F5D08F', '#FFF1CF'],
      glow: 'rgba(230, 184, 106, 0.5)'
    },
    'night': {
      name: '经典琥珀',
      meta: '#0D0F12',
      spectrum: ['#FF7A1A', '#FF9442', '#FFB347', '#2AD4FF'],
      glow: 'rgba(255, 122, 26, 0.45)'
    },
    'day': {
      name: '日间高对比',
      meta: '#EAEFF5',
      spectrum: ['#E55A00', '#F97316', '#F59E0B', '#0284C7'],
      glow: 'rgba(229, 90, 0, 0.3)'
    }
  };

  const BG_LABELS = {
    rainy: '雨夜车窗',
    accord: '雅阁红线夜行',
    aurora: '极光深海夜路',
    solid: '纯色仪表',
    custom: '自定义背景'
  };

  // Inline vector/gradient wallpapers rendered through the same <img> layer
  const BG_INLINE = {
    accord: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1920 1080' preserveAspectRatio='xMidYMid slice'>" +
      "<defs>" +
      "<linearGradient id='bg' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='#1A0A10'/><stop offset='.48' stop-color='#09080A'/><stop offset='1' stop-color='#240B12'/></linearGradient>" +
      "<radialGradient id='g1' cx='.82' cy='.2' r='.55'><stop offset='0' stop-color='#FF2442' stop-opacity='.68'/><stop offset='1' stop-color='#FF2442' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='g2' cx='.1' cy='.86' r='.5'><stop offset='0' stop-color='#FF5A28' stop-opacity='.42'/><stop offset='1' stop-color='#FF5A28' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='g3' cx='.52' cy='.52' r='.42'><stop offset='0' stop-color='#FF2442' stop-opacity='.22'/><stop offset='1' stop-color='#FF2442' stop-opacity='0'/></radialGradient>" +
      "<linearGradient id='st' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#FF2442' stop-opacity='0'/><stop offset='.5' stop-color='#FF5A70' stop-opacity='.9'/><stop offset='1' stop-color='#FF2442' stop-opacity='0'/></linearGradient>" +
      "<linearGradient id='st2' x1='0' y1='0' x2='1' y2='0'><stop offset='0' stop-color='#FF8A4C' stop-opacity='0'/><stop offset='.55' stop-color='#FF9A5C' stop-opacity='.7'/><stop offset='1' stop-color='#FF8A4C' stop-opacity='0'/></linearGradient>" +
      "</defs>" +
      "<rect width='1920' height='1080' fill='url(#bg)'/>" +
      "<rect width='1920' height='1080' fill='url(#g1)'/>" +
      "<rect width='1920' height='1080' fill='url(#g2)'/>" +
      "<rect width='1920' height='1080' fill='url(#g3)'/>" +
      "<g transform='rotate(-21 960 540)'>" +
      "<rect x='-500' y='380' width='2900' height='10' fill='url(#st)'/>" +
      "<rect x='-500' y='520' width='2900' height='22' fill='url(#st)'/>" +
      "<rect x='-500' y='610' width='2900' height='6' fill='url(#st2)'/>" +
      "<rect x='-500' y='730' width='2900' height='14' fill='url(#st)' opacity='.8'/>" +
      "<rect x='-500' y='860' width='2900' height='5' fill='url(#st2)'/>" +
      "</g>" +
      "<g opacity='.06' stroke='#FFFFFF' stroke-width='1'>" +
      "<path d='M0 180H1920M0 360H1920M0 540H1920M0 720H1920M0 900H1920'/>" +
      "<path d='M240 0V1080M480 0V1080M720 0V1080M960 0V1080M1200 0V1080M1440 0V1080M1680 0V1080'/>" +
      "</g></svg>"
    ),
    aurora: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
      "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1920 1080' preserveAspectRatio='xMidYMid slice'>" +
      "<defs>" +
      "<linearGradient id='bg' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#040A16'/><stop offset='.5' stop-color='#08162C'/><stop offset='1' stop-color='#03070F'/></linearGradient>" +
      "<radialGradient id='a1' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#2DD4BF' stop-opacity='.75'/><stop offset='1' stop-color='#2DD4BF' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='a2' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#818CF8' stop-opacity='.8'/><stop offset='1' stop-color='#818CF8' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='a3' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#38BDF8' stop-opacity='.6'/><stop offset='1' stop-color='#38BDF8' stop-opacity='0'/></radialGradient>" +
      "<radialGradient id='a4' cx='.5' cy='.5' r='.5'><stop offset='0' stop-color='#34D399' stop-opacity='.5'/><stop offset='1' stop-color='#34D399' stop-opacity='0'/></radialGradient>" +
      "<filter id='bl' x='-30%' y='-30%' width='160%' height='160%'><feGaussianBlur stdDeviation='46'/></filter>" +
      "</defs>" +
      "<rect width='1920' height='1080' fill='url(#bg)'/>" +
      "<g filter='url(#bl)'>" +
      "<ellipse cx='380' cy='210' rx='640' ry='250' fill='url(#a1)'/>" +
      "<ellipse cx='1380' cy='240' rx='700' ry='280' fill='url(#a2)'/>" +
      "<ellipse cx='960' cy='720' rx='760' ry='230' fill='url(#a3)'/>" +
      "<ellipse cx='260' cy='900' rx='480' ry='200' fill='url(#a4)'/>" +
      "<ellipse cx='1560' cy='820' rx='520' ry='210' fill='url(#a1)' opacity='.6'/>" +
      "</g>" +
      "<g fill='#FFFFFF' opacity='.55'>" +
      "<circle cx='160' cy='90' r='2'/><circle cx='420' cy='60' r='1.5'/><circle cx='680' cy='120' r='2'/><circle cx='940' cy='70' r='1.4'/><circle cx='1240' cy='110' r='2'/><circle cx='1520' cy='64' r='1.6'/><circle cx='1780' cy='130' r='2'/><circle cx='300' cy='170' r='1.3'/><circle cx='1100' cy='180' r='1.5'/>" +
      "</g>" +
      "<path d='M0 880 Q360 790 720 870 T1440 850 T1920 830 L1920 1080 L0 1080 Z' fill='#030710' opacity='.88'/>" +
      "<path d='M0 960 Q480 910 960 960 T1920 940 L1920 1080 L0 1080 Z' fill='#02050B'/>" +
      "</svg>"
    )
  };

  const SORT_OPTIONS = [
    { key: 'new',   label: '最新上传' },
    { key: 'week',  label: '本周热播' },
    { key: 'month', label: '本月热播' },
    { key: 'pos',   label: '站长推荐' },
    { key: 'down',  label: '热门下载' }
  ];

  const CHART_TABS = [
    { key: 'day',  label: '今日热播' },
    { key: 'week', label: '本周热播' },
    { key: 'top',  label: '站长推荐' },
    { key: 'last', label: '最新上传' }
  ];

  const ALBUM_TABS = [
    { key: 'hot',    label: '热门DJ专辑' },
    { key: 'update', label: '最新更新' },
    { key: 'last',   label: '最新入驻' }
  ];

  const DEFAULT_PREFS = {
    themeVersion: 4,
    theme: 'neon-rain',
    volume: 85,
    eqPreset: 'sub-bass',
    eqGains: [8, 5, -1, 1, 3],
    bassBoost: 65,
    virtualizer: 25,
    bgBlur: 0,
    bgDim: 42,
    playbackRate: 1.0,
    playerImmersive: true,
    idleDimSec: 60,
    idleDimLevel: 35
  };

  // Native macOS WKWebView bridge detection (Intel Mac desktop app)
  const MAC_NATIVE = (() => {
    try {
      return Boolean(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.macCar);
    } catch (_e) {
      return false;
    }
  })();

  function macPost(type, data) {
    if (!MAC_NATIVE) return;
    try {
      window.webkit.messageHandlers.macCar.postMessage({ type, ...(data || {}) });
    } catch (_e) {}
  }

  // Android native bridge detection (APK build)
  const NATIVE = (() => {
    try {
      return Boolean(window.AndroidCar && window.AndroidCar.isNative && window.AndroidCar.isNative());
    } catch (_e) {
      return false;
    }
  })();

  function bridge(method, ...args) {
    if (!NATIVE || !window.AndroidCar || typeof window.AndroidCar[method] !== 'function') return undefined;
    try {
      return window.AndroidCar[method](...args);
    } catch (err) {
      console.warn(`AndroidCar.${method} failed:`, err);
      return undefined;
    }
  }

  // State
  const state = {
    view: 'library',
    genres: [],
    lanUrls: [],
    channel: 'charts',
    subKey: 'day',
    sortIndex: 0,
    page: 1,
    hasNext: false,
    loadingList: false,
    searchQuery: '',
    activeAlbum: null,

    tracks: [],
    albums: [],

    queue: loadJson(STORAGE.QUEUE, []),
    queueIndex: -1,
    currentTrack: null,
    isPlaying: false,
    isLoadingTrack: false,
    playMode: 'list', // list | repeat | shuffle
    isSeeking: false,
    isScrubbing: false,
    pendingResumeTime: 0,

    favorites: loadJson(STORAGE.FAVS, []),
    history: loadJson(STORAGE.HISTORY, []),
    recentSearches: loadJson(STORAGE.SEARCHES, []),
    cues: loadJson(STORAGE.CUES, {}),
    prefs: (() => {
      const loaded = loadJson(STORAGE.PREFS, null);
      const merged = { ...DEFAULT_PREFS, ...(loaded || {}) };
      if (loaded && loaded.themeVersion !== 4) {
        if (loaded.themeVersion !== 3) {
          if (loaded.eqPreset) merged.eqPreset = EQ_PRESET_MIGRATE[loaded.eqPreset] || loaded.eqPreset;
          if (!EQ_PRESETS[merged.eqPreset]) merged.eqPreset = DEFAULT_PREFS.eqPreset;
          const p = EQ_PRESETS[merged.eqPreset];
          merged.eqGains = p.gains.slice();
          merged.bassBoost = p.bass;
          merged.virtualizer = p.virt;
          merged.bgBlur = 0;
          merged.playbackRate = 1.0;
          if (!THEMES[merged.theme]) merged.theme = 'neon-rain';
        }
        if (typeof loaded.playerImmersive !== 'boolean') merged.playerImmersive = true;
        if (typeof loaded.idleDimSec !== 'number') merged.idleDimSec = 60;
        if (typeof loaded.idleDimLevel !== 'number') merged.idleDimLevel = 35;
        merged.themeVersion = 4;
      }
      merged.playerImmersive = merged.playerImmersive !== false;
      merged.idleDimSec = [0, 15, 30, 60, 180, 300].includes(Number(merged.idleDimSec)) ? Number(merged.idleDimSec) : 60;
      merged.idleDimLevel = Math.max(10, Math.min(85, Math.round(Number(merged.idleDimLevel != null ? merged.idleDimLevel : 35))));
      if (!EQ_PRESETS[merged.eqPreset] && merged.eqPreset !== 'custom') {
        merged.eqPreset = 'sub-bass';
        merged.eqGains = EQ_PRESETS['sub-bass'].gains.slice();
        merged.bassBoost = EQ_PRESETS['sub-bass'].bass;
        merged.virtualizer = EQ_PRESETS['sub-bass'].virt;
      }
      if (!Array.isArray(merged.eqGains) || merged.eqGains.length < 5) {
        merged.eqGains = (EQ_PRESETS[merged.eqPreset] || EQ_PRESETS['sub-bass']).gains.slice();
      }
      merged.eqGains = merged.eqGains.slice(0, 5).map((n) => Number(n) || 0);
      merged.bassBoost = Math.max(0, Math.min(100, Math.round(Number(merged.bassBoost != null ? merged.bassBoost : 65))));
      merged.virtualizer = Math.max(0, Math.min(100, Math.round(Number(merged.virtualizer != null ? merged.virtualizer : 25))));
      merged.bgBlur = Math.max(0, Math.min(20, Math.round(Number(merged.bgBlur) || 0)));
      merged.bgDim = Math.max(20, Math.min(88, Math.round(Number(merged.bgDim) || 42)));
      const rate = Number(merged.playbackRate);
      merged.playbackRate = SPEED_OPTIONS.some((o) => Math.abs(o.rate - rate) < 0.001) ? rate : 1.0;
      return merged;
    })(),

    // Lightweight metadata only — actual custom image lives on disk via /api/wallpaper/custom
    bg: (() => {
      const loaded = loadJson(STORAGE.BG, null);
      const bg = { mode: 'rainy', url: '', name: '' };
      if (loaded && typeof loaded === 'object' && BG_LABELS[loaded.mode]) {
        if (loaded.mode === 'custom') {
          if (typeof loaded.url === 'string' && loaded.url) {
            bg.mode = 'custom';
            bg.url = loaded.url;
            bg.name = typeof loaded.name === 'string' ? loaded.name : '';
          }
        } else {
          bg.mode = loaded.mode;
        }
      }
      return bg;
    })(),

    cacheStatus: { cached: {}, downloading: {}, failed: {}, totalBytes: 0, active: 0, queued: 0 },
    cacheTimer: null,
    cacheJustCompleted: false,

    nativeQueueReady: false,
    nativeLast: null,
    nativeMuted: false,
    nativeKeepOn: false,

    queueTab: 'queue',
    sleepTimerId: null,
    sleepEndAt: 0,
    wakeLock: null
  };

  // DOM References
  const $ = (id) => document.getElementById(id);
  const audio = $('audioEl');
  const canvas = $('spectrumCanvas');
  const ctx2d = canvas.getContext('2d');

  // Web Audio Engine
  let audioCtx = null;
  let sourceNode = null;
  let eqFilters = [];
  let bassBoostFilter = null;
  let surroundCut = null;
  let surroundShelf = null;
  let panner = null;
  let lfo = null;
  let lfoGain = null;
  let analyser = null;
  let freqData = null;
  let audioGraphReady = false;
  let usingFallbackDirect = false;

  function loadJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch (_e) {
      return fallback;
    }
  }

  function saveJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_e) {
      return false;
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = $('carToast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function formatTime(sec) {
    if (!Number.isFinite(sec) || sec < 0) return '00:00';
    const s = Math.floor(sec);
    const hrs = Math.floor(s / 3600);
    const mins = Math.floor((s % 3600) / 60);
    const secs = s % 60;
    const mm = String(mins).padStart(2, '0');
    const ss = String(secs).padStart(2, '0');
    return hrs > 0 ? `${hrs}:${mm}:${ss}` : `${mm}:${ss}`;
  }

  function formatBytes(bytes) {
    const n = Number(bytes) || 0;
    if (n <= 0) return '0 MB';
    if (n >= 1073741824) return `${(n / 1073741824).toFixed(2)} GB`;
    const mb = n / 1048576;
    if (mb >= 100) return `${Math.round(mb)} MB`;
    if (mb >= 10) return `${mb.toFixed(1).replace(/\.0$/, '')} MB`;
    return `${mb.toFixed(2).replace(/\.?0+$/, '')} MB`;
  }

  function hexToRgba(hex, alpha) {
    const h = String(hex || '#00E5FF').replace('#', '');
    const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
    const num = parseInt(full.slice(0, 6), 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  function escapeHtml(str = '') {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // Favorites + Auto Offline Cache
  // =========================================================================
  function isFav(id) {
    return state.favorites.some((t) => String(t.id) === String(id));
  }

  function updateFavPill() {
    const el = $('favPillCount');
    if (el) el.textContent = String(state.favorites.length);
  }

  function persistFavorites(syncRemote = true) {
    saveJson(STORAGE.FAVS, state.favorites);
    updateFavPill();
    if (!syncRemote) return;
    const payload = JSON.stringify({ favorites: state.favorites });
    if (NATIVE) bridge('saveFavorites', payload);
    fetch('/api/favorites', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload
    }).catch(() => {});
  }

  async function syncFavoritesFromBackend() {
    try {
      const res = await fetch('/api/favorites', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      const remote = Array.isArray(data.favorites) ? data.favorites : [];
      if (remote.length > 0) {
        const seen = new Set(state.favorites.map((t) => String(t.id)));
        const merged = state.favorites.slice();
        for (const t of remote) {
          if (t && t.id && !seen.has(String(t.id))) {
            merged.push({
              id: String(t.id),
              name: t.name || '',
              category: t.category || '',
              date: t.date || '',
              cover: t.cover || ''
            });
            seen.add(String(t.id));
          }
        }
        if (merged.length !== state.favorites.length) {
          state.favorites = merged.slice(0, 300);
          saveJson(STORAGE.FAVS, state.favorites);
        }
      }
    } catch (_e) {}
    updateFavPill();
  }

  function findTrackInfo(id) {
    const sid = String(id);
    const pools = [state.tracks, state.favorites, state.history, state.queue, state.albums];
    for (const pool of pools) {
      if (!Array.isArray(pool)) continue;
      const hit = pool.find((t) => t && String(t.id) === sid);
      if (hit) return hit;
    }
    if (state.currentTrack && String(state.currentTrack.id) === sid) return state.currentTrack;
    return null;
  }

  function getCacheBadgeState(id) {
    const sid = String(id);
    const cs = state.cacheStatus;
    if (cs.cached[sid]) return { cls: 'cached', text: '已离线', title: '已离线缓存 · 断网也能秒播' };
    const dl = cs.downloading[sid];
    if (dl) {
      if (dl.queued) return { cls: 'queued', text: '排队缓存', title: '等待下载队列（最多同时 2 路）' };
      const pct = Math.max(0, Math.min(99, Math.round(Number(dl.percent) || 0)));
      return { cls: 'downloading', text: `缓存中 ${pct}%`, title: '正在后台下载离线音频...' };
    }
    if (cs.failed[sid]) return { cls: 'failed', text: '重试缓存', title: '缓存失败，点击重试' };
    return null;
  }

  function cacheBadgeHtml(id) {
    const st = getCacheBadgeState(id);
    if (!st) return '';
    return `<button type="button" class="cache-badge ${st.cls}" data-cache-id="${escapeHtml(String(id))}" title="${escapeHtml(st.title)}">${escapeHtml(st.text)}</button>`;
  }

  function syncCacheBadges() {
    document.querySelectorAll('.track-row[data-id]').forEach((row) => {
      const id = row.dataset.id;
      const meta = row.querySelector('.row-meta');
      if (!meta) return;
      let badge = meta.querySelector('.cache-badge');
      const st = getCacheBadgeState(id);
      if (!st) {
        if (badge) badge.remove();
        return;
      }
      if (!badge) {
        badge = document.createElement('button');
        badge.type = 'button';
        badge.dataset.cacheId = id;
        meta.appendChild(badge);
      }
      badge.className = `cache-badge ${st.cls}`;
      badge.textContent = st.text;
      badge.title = st.title;
    });
    renderNowCacheBadge();
  }

  function renderNowCacheBadge() {
    const el = $('nowCacheBadge');
    if (!el) return;
    const track = state.currentTrack;
    if (!track || !track.id) {
      el.classList.add('hidden');
      return;
    }
    const id = String(track.id);
    const st = getCacheBadgeState(id);
    if (!st) {
      el.classList.add('hidden');
      el.dataset.cacheId = '';
      return;
    }
    el.classList.remove('hidden', 'downloading', 'queued', 'cached', 'failed');
    el.classList.add(st.cls);
    el.textContent = st.text;
    el.title = st.title;
    el.dataset.cacheId = id;
  }

  function renderFavCacheBar() {
    const bar = $('favCacheBar');
    if (!bar) return;
    const show = state.channel === 'favorites';
    bar.classList.toggle('hidden', !show);
    if (!show) return;

    const cs = state.cacheStatus;
    const cachedIds = Object.keys(cs.cached);
    const dlCount = Object.keys(cs.downloading).length;
    let text = `已离线 ${cachedIds.length} 首 · ${formatBytes(cs.totalBytes)}`;
    if (dlCount > 0) text += ` · 缓存中 ${dlCount} 首`;
    $('cacheStatsText').textContent = text;

    const pending = state.favorites.filter((f) => {
      const id = String(f.id);
      return !cs.cached[id] && !cs.downloading[id];
    });
    const btnAll = $('btnCacheAll');
    btnAll.disabled = pending.length === 0;
    btnAll.textContent = pending.length > 0 ? `全部缓存 (${pending.length})` : '已全部缓存';

    const btnClear = $('btnClearCache');
    btnClear.disabled = cachedIds.length === 0 && dlCount === 0;
  }

  function normalizeCacheStatus(data) {
    return {
      cached: (data && data.cached) || {},
      downloading: (data && data.downloading) || {},
      failed: (data && data.failed) || {},
      totalBytes: Number(data && data.totalBytes) || 0,
      active: Number(data && data.active) || 0,
      queued: Number(data && data.queued) || 0
    };
  }

  async function refreshCacheStatus() {
    try {
      const res = await fetch('/api/cache/status', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        const prevActive = Object.keys(state.cacheStatus.downloading).length;
        state.cacheStatus = normalizeCacheStatus(data);
        const nowActive = Object.keys(state.cacheStatus.downloading).length;
        if (prevActive > 0 && nowActive === 0) state.cacheJustCompleted = true;
        syncCacheBadges();
        renderFavCacheBar();
      }
    } catch (_e) {}
    scheduleCachePoll();
    return state.cacheStatus;
  }

  function scheduleCachePoll() {
    clearTimeout(state.cacheTimer);
    const hasActive = Object.keys(state.cacheStatus.downloading).length > 0;
    state.cacheTimer = setTimeout(refreshCacheStatus, hasActive ? 800 : 5000);
  }

  async function requestCacheDownload(track) {
    if (!track || !track.id) return;
    const id = String(track.id);
    const cs = state.cacheStatus;
    if (cs.cached[id]) {
      showToast('已离线缓存，断网也能秒播');
      return;
    }
    if (cs.downloading[id]) return;

    cs.downloading[id] = { percent: 0, loaded: 0, total: 0, queued: true, name: track.name || '', category: track.category || '' };
    delete cs.failed[id];
    syncCacheBadges();
    renderFavCacheBar();

    try {
      const res = await fetch('/api/cache/download', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id,
          name: track.name || '',
          category: track.category || '',
          cover: track.cover || ''
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) throw new Error(data.error || 'download failed');
    } catch (err) {
      delete state.cacheStatus.downloading[id];
      state.cacheStatus.failed[id] = { error: err.message || 'network', at: Date.now() };
      syncCacheBadges();
      renderFavCacheBar();
      showToast('离线缓存启动失败，可点击徽章重试');
    }
    clearTimeout(state.cacheTimer);
    refreshCacheStatus();
  }

  async function removeCacheRequest(payload) {
    try {
      await fetch('/api/cache/remove', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (_e) {}
    await refreshCacheStatus();
  }

  function retryCacheDownload(id) {
    const sid = String(id);
    const st = getCacheBadgeState(sid);
    if (st && st.cls === 'cached') {
      showToast('已离线缓存 · 断网也能秒播');
      return;
    }
    if (st && (st.cls === 'downloading' || st.cls === 'queued')) return;
    const info = findTrackInfo(sid) || state.cacheStatus.cached[sid] || {};
    if (!info.name) {
      const fav = state.favorites.find((f) => String(f.id) === sid);
      if (fav) Object.assign(info, fav);
    }
    delete state.cacheStatus.failed[sid];
    requestCacheDownload({ id: sid, name: info.name || '', category: info.category || '', cover: info.cover || '' });
  }

  function cacheAllFavorites() {
    const cs = state.cacheStatus;
    const pending = state.favorites.filter((f) => {
      const id = String(f.id);
      return !cs.cached[id] && !cs.downloading[id];
    });
    if (pending.length === 0) {
      showToast('收藏曲目均已离线缓存');
      return;
    }
    pending.forEach((f) => requestCacheDownload(f));
    showToast(`开始离线缓存 ${pending.length} 首收藏（同时下载 2 路）`);
  }

  function clearAllCache() {
    const cs = state.cacheStatus;
    if (Object.keys(cs.cached).length === 0 && Object.keys(cs.downloading).length === 0) {
      showToast('当前没有离线缓存');
      return;
    }
    state.cacheStatus.cached = {};
    state.cacheStatus.downloading = {};
    state.cacheStatus.failed = {};
    state.cacheStatus.totalBytes = 0;
    syncCacheBadges();
    renderFavCacheBar();
    removeCacheRequest({ all: true });
    showToast('已清理全部离线缓存，释放车机空间');
  }

  function refreshFavoritesView() {
    if (state.channel === 'favorites' && state.subKey === 'fav') {
      state.tracks = state.favorites.slice();
      renderTrackList(state.tracks, false);
    }
  }

  function toggleFav(track) {
    if (!track || !track.id) return;
    const id = String(track.id);
    const idx = state.favorites.findIndex((t) => String(t.id) === id);
    if (idx >= 0) {
      state.favorites.splice(idx, 1);
      persistFavorites(true);
      showToast('已取消收藏，本地离线缓存已释放');
      updateNowFavButton();
      syncRowFavButtons(id);
      refreshFavoritesView();
      removeCacheRequest({ id });
    } else {
      const fav = {
        id,
        name: track.name || `172Mix #${id}`,
        category: track.category || '',
        date: track.date || '',
        cover: track.cover || ''
      };
      state.favorites.unshift(fav);
      if (state.favorites.length > 300) state.favorites.pop();
      persistFavorites(true);
      showToast('已收藏 · 正在后台自动离线缓存');
      updateNowFavButton();
      syncRowFavButtons(id);
      refreshFavoritesView();
      requestCacheDownload(fav);
    }
    renderFavCacheBar();
    renderNowCacheBadge();
    if (state.channel === 'favorites') renderSubToolbar();
  }

  function updateNowFavButton() {
    const btn = $('btnNowFav');
    const fav = Boolean(state.currentTrack && isFav(state.currentTrack.id));
    btn.classList.toggle('favorited', fav);
    const lbl = $('nowFavLabel');
    if (lbl) lbl.textContent = fav ? '已收藏' : '收藏';
  }

  function syncRowFavButtons(id) {
    const fav = isFav(id);
    document.querySelectorAll(`.row-fav-btn[data-id="${id}"]`).forEach((btn) => {
      btn.classList.toggle('favorited', fav);
    });
  }

  // =========================================================================
  // Themes + Background Studio (native <img> layer + server-persisted custom wallpaper)
  // =========================================================================
  function applyTheme(theme) {
    const key = THEMES[theme] ? theme : 'neon-rain';
    state.prefs.theme = key;
    saveJson(STORAGE.PREFS, state.prefs);
    document.documentElement.dataset.theme = key;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = THEMES[key].meta;
    document.querySelectorAll('.theme-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.themeOpt === key);
    });
    bridge('setSystemBars', THEMES[key].meta);
    rebuildSpectrumGradients();
    if (!vizRunning) drawSpectrum(false);
  }

  function saveBgPersisted() {
    // Only lightweight metadata is stored in localStorage (never multi-MB base64)
    const meta = {
      mode: state.bg.mode,
      url: (state.bg.mode === 'custom' && !/^blob:/i.test(state.bg.url || '')) ? state.bg.url : '',
      name: state.bg.name || ''
    };
    if (meta.mode === 'custom' && !meta.url) meta.mode = 'rainy';
    try {
      localStorage.setItem(STORAGE.BG, JSON.stringify(meta));
      return true;
    } catch (_e) {
      return false;
    }
  }

  function applyBgAdjust() {
    const blur = Math.max(0, Math.min(20, Math.round(Number(state.prefs.bgBlur) || 0)));
    const dim = Math.max(20, Math.min(88, Math.round(Number(state.prefs.bgDim) || 42)));
    const root = document.documentElement;
    root.style.setProperty('--bg-blur', `${blur}px`);
    root.style.setProperty('--bg-dim', String(dim / 100));
    const blurRange = $('bgBlurRange');
    const dimRange = $('bgDimRange');
    if (blurRange) {
      blurRange.value = String(blur);
      blurRange.style.setProperty('--pct', `${(blur / 20) * 100}%`);
    }
    if (dimRange) {
      dimRange.value = String(dim);
      dimRange.style.setProperty('--pct', `${((dim - 20) / 68) * 100}%`);
    }
    if ($('bgBlurVal')) $('bgBlurVal').textContent = `${blur}px`;
    if ($('bgDimVal')) $('bgDimVal').textContent = `${dim}%`;
  }

  function getBgSource(mode) {
    if (mode === 'rainy') return '/wallpapers/rainy-night-drive.jpg';
    if (mode === 'custom') return state.bg.url || '';
    if (mode === 'accord' || mode === 'aurora') return BG_INLINE[mode];
    return '';
  }

  function updateBgUI() {
    const mode = state.bg.mode || 'rainy';
    document.querySelectorAll('.bg-card[data-bg-opt]').forEach((c) => {
      c.classList.toggle('active', c.dataset.bgOpt === mode);
    });
    const thumb = $('bgCustomThumb');
    const customSrc = state.bg.url || '';
    if (thumb) {
      const has = Boolean(customSrc);
      thumb.classList.toggle('has-image', has);
      thumb.style.backgroundImage = has ? `url("${String(customSrc).replace(/"/g, '%22')}")` : '';
    }
    const clearBtn = $('btnClearCustomBg');
    if (clearBtn) clearBtn.classList.toggle('hidden', !(mode === 'custom' || customSrc));
    const label = $('bgCurrentLabel');
    if (label) {
      let text = `当前：${BG_LABELS[mode] || '雨夜车窗'}`;
      if (mode === 'custom' && state.bg.name) text += `（${state.bg.name}）`;
      label.textContent = text;
    }
    const urlInput = $('bgUrlInput');
    if (urlInput && document.activeElement !== urlInput && mode === 'custom' && /^https?:/i.test(state.bg.url || '')) {
      urlInput.value = state.bg.url;
    }
    applyBgAdjust();
  }

  function applyBackground() {
    const root = document.documentElement;
    const mode = BG_LABELS[state.bg.mode] ? state.bg.mode : 'rainy';
    state.bg.mode = mode;
    root.dataset.bg = mode;
    const img = $('bgWallpaperImg');
    if (!img) return;
    if (mode === 'solid') {
      img.classList.add('solid');
      img.removeAttribute('src');
    } else {
      const src = getBgSource(mode);
      img.classList.remove('solid');
      img.dataset.mode = mode;
      if (src) {
        if (img.getAttribute('src') !== src) img.src = src;
      } else {
        img.removeAttribute('src');
        img.classList.add('solid');
      }
    }
    updateBgUI();
  }

  function selectBgPreset(mode) {
    if (!BG_LABELS[mode]) return;
    if (mode === 'custom' && !state.bg.url) {
      showToast('请先在下方选择本地图片或输入图片 URL');
      return;
    }
    state.bg.mode = mode;
    saveBgPersisted();
    applyBackground();
    showToast(`已切换背景：${BG_LABELS[mode]}`);
  }

  function pickLocalWallpaper() {
    if (NATIVE && window.AndroidCar && typeof window.AndroidCar.pickWallpaper === 'function') {
      // Native gallery picker → decodes + EXIF-rotates + saves 172mix_cache/custom_bg.jpg
      bridge('pickWallpaper');
      showToast('请在车机图库中选择一张背景图片...');
      return;
    }
    if (MAC_NATIVE) {
      macPost('pickWallpaper');
      return;
    }
    const input = $('bgFileInput');
    if (input) {
      input.value = '';
      input.click();
    }
  }

  // Called from MainActivity after native wallpaper processing & disk persistence
  window.onAndroidWallpaperSaved = function onAndroidWallpaperSaved(url) {
    if (!url) return;
    state.bg = { mode: 'custom', url: String(url), name: '本地相册' };
    saveBgPersisted();
    applyBackground();
    showToast('已应用自定义背景图（已保存至车机本地）');
  };

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('read failed'));
      reader.readAsDataURL(file);
    });
  }

  function loadImage(src) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error('decode failed'));
      img.src = src;
    });
  }

  function resizeToJpegBlob(img, maxDim, quality) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const scale = Math.min(1, maxDim / Math.max(iw, ih));
    const w = Math.max(1, Math.round(iw * scale));
    const h = Math.max(1, Math.round(ih * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const cx = c.getContext('2d');
    cx.fillStyle = '#060A14';
    cx.fillRect(0, 0, w, h);
    if (cx.imageSmoothingEnabled) cx.imageSmoothingQuality = 'high';
    cx.drawImage(img, 0, 0, w, h);
    return new Promise((resolve, reject) => {
      c.toBlob((blob) => {
        if (blob) resolve({ blob, w, h });
        else reject(new Error('encode failed'));
      }, 'image/jpeg', quality);
    });
  }

  async function uploadCustomWallpaperBlob(blob) {
    const res = await fetch('/api/wallpaper/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) throw new Error(data.error || 'upload failed');
    return data.url || `/api/wallpaper/custom?t=${Date.now()}`;
  }

  async function handleBgFile(file) {
    if (!file) return;
    if (file.type && !/^image\//i.test(file.type)) {
      showToast('请选择图片文件（JPG / PNG / WebP）');
      return;
    }
    showToast('正在处理背景图...');
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImage(dataUrl);
      const { blob, w, h } = await resizeToJpegBlob(img, 1920, 0.84);
      let url = '';
      let persisted = false;
      try {
        url = await uploadCustomWallpaperBlob(blob);
        persisted = true;
      } catch (upErr) {
        // Fallback: keep in-memory object URL for this session only (never localStorage)
        url = URL.createObjectURL(blob);
      }
      state.bg = {
        mode: 'custom',
        url,
        name: (file.name || '本地图片').replace(/\.[^.]+$/, '').slice(0, 20)
      };
      saveBgPersisted();
      applyBackground();
      showToast(persisted
        ? `已应用并保存背景图（${w}×${h}）`
        : `背景图已应用（${w}×${h}，未能持久化，重启后可能失效）`);
    } catch (err) {
      console.warn('Wallpaper processing failed:', err);
      showToast('图片处理失败，请换一张 JPG / PNG 图片');
    }
  }

  function applyBgUrl() {
    const input = $('bgUrlInput');
    const raw = input.value.trim();
    if (!raw) {
      showToast('请输入图片 URL');
      return;
    }
    if (!/^(https?:)?\/\//i.test(raw) && !raw.startsWith('/')) {
      showToast('请输入有效的图片地址（http:// 或 https://）');
      return;
    }
    state.bg = { mode: 'custom', url: raw, name: '网络图片' };
    saveBgPersisted();
    applyBackground();
    showToast('已应用自定义背景图 URL');
  }

  async function clearCustomWallpaper() {
    try { await fetch('/api/wallpaper/custom', { method: 'DELETE' }); } catch (_e) {}
    state.bg = { mode: 'rainy', url: '', name: '' };
    saveBgPersisted();
    applyBackground();
    showToast('已移除自定义背景图，恢复雨夜车窗');
  }

  function renderThemeModalUI() {
    document.querySelectorAll('.theme-card').forEach((c) => {
      c.classList.toggle('active', c.dataset.themeOpt === state.prefs.theme);
    });
    updateBgUI();
  }

  function bindBackgroundImageEvents() {
    const img = $('bgWallpaperImg');
    if (!img) return;
    img.addEventListener('error', () => {
      if (!img.getAttribute('src')) return;
      const mode = document.documentElement.dataset.bg;
      if (mode === 'custom') {
        showToast('自定义背景图加载失败，已回退雨夜车窗');
        state.bg = { mode: 'rainy', url: '', name: '' };
        saveBgPersisted();
        applyBackground();
      } else {
        img.classList.add('solid');
        showToast('背景图加载失败，已切换纯色仪表背景');
      }
    });
  }

  // =========================================================================
  // Web Audio Graph — 5-band EQ + BassBoost + Virtualizer + FFT Analyser
  // =========================================================================
  function ensureAudioGraph() {
    if (NATIVE || audioGraphReady || usingFallbackDirect) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      audioCtx = new Ctx();
      sourceNode = audioCtx.createMediaElementSource(audio);
      eqFilters = EQ_FREQS.map((freq, idx) => {
        const filter = audioCtx.createBiquadFilter();
        filter.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
        filter.frequency.value = freq;
        filter.Q.value = 1.1;
        filter.gain.value = state.prefs.eqGains[idx] || 0;
        return filter;
      });
      // Hardware-style BassBoost simulation: low-shelf @ 85Hz
      bassBoostFilter = audioCtx.createBiquadFilter();
      bassBoostFilter.type = 'lowshelf';
      bassBoostFilter.frequency.value = 85;
      // 3D Virtualizer simulation: mid scoop + air shelf + slow auto-pan LFO
      surroundCut = audioCtx.createBiquadFilter();
      surroundCut.type = 'peaking';
      surroundCut.frequency.value = 1100;
      surroundCut.Q.value = 0.8;
      surroundShelf = audioCtx.createBiquadFilter();
      surroundShelf.type = 'highshelf';
      surroundShelf.frequency.value = 6500;
      panner = typeof audioCtx.createStereoPanner === 'function' ? audioCtx.createStereoPanner() : null;
      if (panner) {
        lfo = audioCtx.createOscillator();
        lfo.frequency.value = 0.22;
        lfoGain = audioCtx.createGain();
        lfoGain.gain.value = 0;
        lfo.connect(lfoGain);
        lfoGain.connect(panner.pan);
        try { lfo.start(); } catch (_e) {}
      }
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.78;
      freqData = new Uint8Array(analyser.frequencyBinCount);

      let prev = sourceNode;
      for (const f of eqFilters) { prev.connect(f); prev = f; }
      prev.connect(bassBoostFilter); prev = bassBoostFilter;
      prev.connect(surroundCut); prev = surroundCut;
      prev.connect(surroundShelf); prev = surroundShelf;
      if (panner) { prev.connect(panner); prev = panner; }
      prev.connect(analyser);
      analyser.connect(audioCtx.destination);
      audioGraphReady = true;
      applyEnhanceNodes();
    } catch (e) {
      console.warn('Web Audio init skipped:', e.message);
    }
  }

  function applyEnhanceNodes() {
    const bass = Number(state.prefs.bassBoost) || 0;
    const virt = Number(state.prefs.virtualizer) || 0;
    if (bassBoostFilter) bassBoostFilter.gain.value = (bass / 100) * 14;
    if (surroundCut) surroundCut.gain.value = -(virt / 100) * 4.5;
    if (surroundShelf) surroundShelf.gain.value = (virt / 100) * 5.5;
    if (lfoGain) lfoGain.gain.value = (virt / 100) * 0.32;
  }

  function applyEqGains(gains, presetName, bass, virt) {
    const src = Array.isArray(gains) && gains.length >= 5 ? gains : state.prefs.eqGains;
    state.prefs.eqGains = (src || [0, 0, 0, 0, 0]).slice(0, 5).map((n) => Math.max(-12, Math.min(12, Number(n) || 0)));
    if (presetName) state.prefs.eqPreset = presetName;
    if (typeof bass === 'number' && Number.isFinite(bass)) state.prefs.bassBoost = Math.max(0, Math.min(100, Math.round(bass)));
    if (typeof virt === 'number' && Number.isFinite(virt)) state.prefs.virtualizer = Math.max(0, Math.min(100, Math.round(virt)));
    saveJson(STORAGE.PREFS, state.prefs);

    eqFilters.forEach((f, idx) => {
      if (f && f.gain) f.gain.value = state.prefs.eqGains[idx] || 0;
    });
    applyEnhanceNodes();

    // Sync Android hardware EQ (5-band Equalizer + BassBoost + Virtualizer)
    bridge('setEqPreset', state.prefs.eqPreset || 'custom', JSON.stringify({
      gains: state.prefs.eqGains,
      bass: state.prefs.bassBoost,
      virt: state.prefs.virtualizer
    }));

    document.querySelectorAll('.eq-slider').forEach((sl, idx) => {
      const val = state.prefs.eqGains[idx] || 0;
      sl.value = val;
      const lbl = document.querySelector(`.eq-val[data-val="${idx}"]`);
      if (lbl) lbl.textContent = `${val > 0 ? '+' : ''}${val}dB`;
    });

    document.querySelectorAll('.preset-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.preset === state.prefs.eqPreset);
    });

    const bb = $('bassBoostRange');
    if (bb) {
      bb.value = state.prefs.bassBoost;
      bb.style.setProperty('--pct', `${state.prefs.bassBoost}%`);
      $('bassBoostVal').textContent = `${state.prefs.bassBoost}%`;
    }
    const vr = $('virtualizerRange');
    if (vr) {
      vr.value = state.prefs.virtualizer;
      vr.style.setProperty('--pct', `${state.prefs.virtualizer}%`);
      $('virtualizerVal').textContent = `${state.prefs.virtualizer}%`;
    }

    const presetObj = EQ_PRESETS[state.prefs.eqPreset];
    const presetLabel = presetObj ? presetObj.name : '自定义 EQ';
    const badge = $('eqBadge');
    if (badge) badge.textContent = presetLabel;
    const cur = $('eqCurrentName');
    if (cur) cur.textContent = `当前：${presetLabel}`;
    const shortMap = {
      flat: '原声', 'sub-bass': '重低音', 'super-bass': '超重越鼓', 'club-dj': '炸街',
      'car-3d': '3D环绕', 'vocal-hi': '清透人声', electro: '电音EDM', 'classic-cd': '发烧CD',
      highway: '高速抗噪', 'late-night': '深夜护耳'
    };
    const djEqShort = $('djEqShort');
    if (djEqShort) djEqShort.textContent = shortMap[state.prefs.eqPreset] || '自定义';
    syncInlineTelemetry();
  }

  function syncInlineTelemetry() {
    const inline = $('nowEqInline');
    if (!inline) return;
    const eqText = ($('eqBadge') && $('eqBadge').textContent) || '车载重低音';
    const qText = ($('qualityBadge') && $('qualityBadge').textContent) || '320K';
    inline.textContent = `${eqText} · ${qText}`;
  }

  // =========================================================================
  // Native DisplayCutout / Safe-Area Inset Bridge (Xiaomi Civi 3 zero-extra-height wing mode!)
  // =========================================================================
  window.__applyNativeSafeInsets = function (info) {
    if (!info) return;
    const data = typeof info === 'string' ? (() => { try { return JSON.parse(info); } catch (_e) { return null; } })() : info;
    if (!data) return;
    const root = document.documentElement.style;
    const px = (v) => `${Math.max(0, Math.round(Number(v) || 0))}px`;
    const centeredTop = Boolean(data.topCutoutCentered);
    // In Xiaomi Civi 3 portrait centered dual-pill mode: zero extra top band — wings flank the pill!
    root.setProperty('--native-safe-top', centeredTop ? '0px' : px(data.top));
    root.setProperty('--native-safe-right', px(data.right));
    root.setProperty('--native-safe-bottom', px(data.bottom));
    root.setProperty('--native-safe-left', px(data.left));
    root.setProperty('--cutout-w', px(data.cutoutWidth || 0));
    root.setProperty('--cutout-h', px(data.cutoutHeight || data.cutoutTop || 0));
    document.documentElement.dataset.cutoutSide = data.cutoutSide || 'none';
    document.documentElement.dataset.cutoutCenter = centeredTop ? 'true' : 'false';
  };

  function applyCutoutSimIfRequested() {
    try {
      const sim = new URLSearchParams(location.search).get('sim_cutout');
      if (!sim) return;
      const presets = {
        'civi3-portrait':   { top: 0, right: 0, bottom: 18, left: 0, topCutoutCentered: true, cutoutWidth: 98, cutoutHeight: 36, cutoutSide: 'top', pill: { left: '50%', top: '10px', width: '98px', height: '26px', tx: '-50%', ty: '0' } },
        'civi3-land-left':  { top: 0, right: 0, bottom: 14, left: 44, topCutoutCentered: false, cutoutWidth: 26, cutoutHeight: 98, cutoutSide: 'left', pill: { left: '10px', top: '50%', width: '26px', height: '98px', tx: '0', ty: '-50%' } },
        'civi3-land-right': { top: 0, right: 44, bottom: 14, left: 0, topCutoutCentered: false, cutoutWidth: 26, cutoutHeight: 98, cutoutSide: 'right', pill: { right: '10px', top: '50%', width: '26px', height: '98px', tx: '0', ty: '-50%' } }
      };
      const cfg = presets[sim];
      if (!cfg) return;
      window.__applyNativeSafeInsets(cfg);
      const pill = document.createElement('div');
      pill.id = 'simCutoutPill';
      pill.style.cssText = [
        'position:fixed', 'z-index:9999', 'pointer-events:none', 'border-radius:999px',
        'background:#05070B', 'border:1.5px solid rgba(255,60,120,0.85)',
        'box-shadow:0 0 0 2px rgba(0,0,0,0.65)',
        `width:${cfg.pill.width}`, `height:${cfg.pill.height}`,
        cfg.pill.left ? `left:${cfg.pill.left}` : '',
        cfg.pill.right ? `right:${cfg.pill.right}` : '',
        cfg.pill.top ? `top:${cfg.pill.top}` : '',
        `transform:translate(${cfg.pill.tx},${cfg.pill.ty})`
      ].filter(Boolean).join(';');
      document.body.appendChild(pill);
    } catch (_e) {}
  }

  // =========================================================================
  // 4-Style Real Audio Visualizer (镜像霓虹 / 流体声波 / 环绕脉冲 / LED峰值)
  // Driven by: (1) Web Audio live FFT/TimeDomain, (2) Native Visualizer, or (3) Real decoded PCM envelope!
  // =========================================================================
  const VIZ_STYLES = [
    { key: 'mirror-bars', label: '镜像霓虹' },
    { key: 'ribbon-wave', label: '流体声波' },
    { key: 'radial-ring', label: '环绕脉冲' },
    { key: 'led-matrix',  label: 'LED峰值' }
  ];
  const VIZ_BARS = 52;
  const radialCanvas = $('radialCanvas');
  const radialCtx = radialCanvas ? radialCanvas.getContext('2d') : null;
  const ambientCanvas = $('ambientVizCanvas');
  const ambientCtx = ambientCanvas ? ambientCanvas.getContext('2d') : null;
  const waveScrubCanvas = $('waveScrubCanvas');
  const waveScrubCtx = waveScrubCanvas ? waveScrubCanvas.getContext('2d') : null;

  let timeDomainData = null;
  let spectrumGrad = null;
  let spectrumReflectGrad = null;
  let spectrumRibbonGrad1 = null;
  let spectrumRibbonGrad2 = null;
  let spectrumRibbonGrad3 = null;
  let spectrumLineColor = 'rgba(0,229,255,0.45)';
  let spectrumPeakColor = '#FFF3B0';
  let spectrumPalette = ['#00E5FF', '#58A6FF', '#FF3B9A', '#F6D04D'];
  let spectrumIsDay = false;
  let spectrumGlow = 'rgba(0,229,255,0.62)';
  let vizRunning = false;
  let vizShouldState = false;
  let vizRaf = 0;
  let vizLast = 0;
  let simPhase = 0;
  let beatEnergy = 0.15;
  let prevBeatEnergy = 0.15;
  let shockwaveR = 0;
  let shockwaveAlpha = 0;
  const peakHold = new Float32Array(VIZ_BARS);
  const smoothBars = new Float32Array(VIZ_BARS);
  const vizSparks = Array.from({ length: 34 }, (_, idx) => ({
    x: (idx + 0.5) / 34,
    y: 0.4 + Math.random() * 0.6,
    vy: 0.002 + Math.random() * 0.004,
    vx: (Math.random() - 0.5) * 0.0012,
    r: 1.8 + Math.random() * 3.4,
    c: idx % 3
  }));

  // Real Track Waveform & Drop Analysis Cache
  state.trackAnalysis = null; // { id, waveform: number[], bass: number[], drops: number[], duration, method }
  let activeAnalysisId = '';
  let lastWavePct = -1;

  function getVizStyle() {
    const k = state.prefs.vizStyle || 'mirror-bars';
    return VIZ_STYLES.some((s) => s.key === k) ? k : 'mirror-bars';
  }

  function applyVizStyle(styleKey, announce = false) {
    const obj = VIZ_STYLES.find((s) => s.key === styleKey) || VIZ_STYLES[0];
    state.prefs.vizStyle = obj.key;
    saveJson(STORAGE.PREFS, state.prefs);
    document.documentElement.dataset.viz = obj.key;
    const lbl = $('vizStyleLabel');
    if (lbl) lbl.textContent = obj.label;
    if (radialCtx && obj.key !== 'radial-ring') {
      radialCtx.clearRect(0, 0, radialCanvas.width, radialCanvas.height);
    }
    drawSpectrum(false);
    if (announce) showToast(`波形效果：${obj.label}`);
  }

  function cycleVizStyle() {
    const cur = getVizStyle();
    const idx = VIZ_STYLES.findIndex((s) => s.key === cur);
    const next = VIZ_STYLES[(idx + 1) % VIZ_STYLES.length];
    applyVizStyle(next.key, true);
  }

  function pathRoundRect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }

  function rebuildSpectrumGradients() {
    const themeKey = document.documentElement.dataset.theme || 'neon-rain';
    const t = THEMES[themeKey] || THEMES['neon-rain'];
    spectrumPalette = t.spectrum;
    const w = canvas.width;
    const h = canvas.height;
    const baseY = Math.round(h * 0.72);
    const grad = ctx2d.createLinearGradient(0, h * 0.06, 0, baseY);
    grad.addColorStop(0, hexToRgba(t.spectrum[3], 1.0));
    grad.addColorStop(0.38, hexToRgba(t.spectrum[2], 0.96));
    grad.addColorStop(0.76, hexToRgba(t.spectrum[1], 0.90));
    grad.addColorStop(1, hexToRgba(t.spectrum[0], 0.55));
    spectrumGrad = grad;

    const rGrad = ctx2d.createLinearGradient(0, baseY, 0, h);
    rGrad.addColorStop(0, hexToRgba(t.spectrum[1], 0.34));
    rGrad.addColorStop(1, hexToRgba(t.spectrum[0], 0.0));
    spectrumReflectGrad = rGrad;

    const rb1 = ctx2d.createLinearGradient(0, 0, w, 0);
    rb1.addColorStop(0, hexToRgba(t.spectrum[0], 0.95));
    rb1.addColorStop(0.5, hexToRgba(t.spectrum[2], 0.95));
    rb1.addColorStop(1, hexToRgba(t.spectrum[3], 0.95));
    spectrumRibbonGrad1 = rb1;

    const rb2 = ctx2d.createLinearGradient(0, 0, w, 0);
    rb2.addColorStop(0, hexToRgba(t.spectrum[2], 0.85));
    rb2.addColorStop(0.5, hexToRgba(t.spectrum[0], 0.95));
    rb2.addColorStop(1, hexToRgba(t.spectrum[1], 0.85));
    spectrumRibbonGrad2 = rb2;

    const rb3 = ctx2d.createLinearGradient(0, 0, w, 0);
    rb3.addColorStop(0, hexToRgba(t.spectrum[3], 0.88));
    rb3.addColorStop(0.5, hexToRgba(t.spectrum[2], 0.92));
    rb3.addColorStop(1, hexToRgba(t.spectrum[0], 0.92));
    spectrumRibbonGrad3 = rb3;

    spectrumLineColor = hexToRgba(t.spectrum[0], themeKey === 'day' ? 0.30 : 0.48);
    spectrumPeakColor = '#FFF8CC';
    spectrumIsDay = themeKey === 'day';
    spectrumGlow = hexToRgba(t.spectrum[2], 0.68);
    lastWavePct = -1;
    drawWaveScrubber();
  }

  // Extract real PCM energy scalar (0..1) at current playback position from decoded analysis
  function getRealPcmEnergyAtNow() {
    const an = state.trackAnalysis;
    if (!an || !Array.isArray(an.waveform) || an.waveform.length === 0) return null;
    const dur = getDurationSec() || an.duration || 0;
    if (!(dur > 0)) return null;
    const ratio = Math.max(0, Math.min(0.999, getCurrentTimeSec() / dur));
    const idx = Math.floor(ratio * an.waveform.length);
    const rms = Number(an.waveform[idx]) || 0.2;
    const bass = Array.isArray(an.bass) && an.bass[idx] != null ? Number(an.bass[idx]) : rms;
    return { rms, bass };
  }

  function computeVisualBands(advance, bars) {
    let hasRealFft = false;
    if (advance && analyser && freqData && !usingFallbackDirect && !NATIVE) {
      analyser.getByteFrequencyData(freqData);
      for (let i = 0; i < 20; i++) {
        if (freqData[i] > 2) { hasRealFft = true; break; }
      }
      if (!timeDomainData) timeDomainData = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(timeDomainData);
    }
    const nativeBands = NATIVE && state.nativeLast && Array.isArray(state.nativeLast.fft) && state.nativeLast.fft.length >= 8
      ? state.nativeLast.fft
      : null;

    if (advance) simPhase += state.isPlaying ? 0.175 : 0.055;
    const pcm = getRealPcmEnergyAtNow();

    let bassSum = 0;
    let bassCnt = 0;
    const kickPulse = Math.pow(Math.max(0, Math.sin(simPhase * 1.18)), 3);
    const subPulse = Math.pow(Math.max(0, Math.sin(simPhase * 0.59 + 0.7)), 2);

    for (let i = 0; i < bars; i++) {
      const norm = i / (bars - 1);
      const dist = Math.abs(i - (bars - 1) / 2) / ((bars - 1) / 2);
      let target;
      if (state.isPlaying) {
        if (hasRealFft) {
          const bin = Math.min(freqData.length - 1, Math.floor(Math.pow(dist, 1.15) * 42) + 1);
          const raw = freqData[bin] / 255;
          // Exaggerated club dynamic expansion: punchy highs, deep contrasting lows
          const melodySweep = 0.88 + 0.28 * Math.sin(simPhase * 1.5 + i * 0.38);
          target = Math.min(1.0, Math.pow(Math.max(0.05, raw), 0.72) * 1.28 * melodySweep);
        } else if (nativeBands) {
          const bin = Math.min(nativeBands.length - 1, Math.floor(dist * (nativeBands.length - 1)));
          const raw = Math.min(1, Number(nativeBands[bin]) / 255);
          target = Math.min(1.0, Math.pow(Math.max(0.06, raw), 0.72) * 1.32);
        } else if (pcm) {
          // Real decoded PCM bass + RMS envelope with dramatic DJ club swing
          const centerPunch = 1.0 - dist * 0.42;
          const bandWeight = dist < 0.35 ? pcm.bass : (0.52 * pcm.rms + 0.48 * pcm.bass);
          const melodyA = Math.sin(simPhase * 1.9 + i * 0.44) * 0.5 + 0.5;
          const melodyB = Math.sin(simPhase * 1.1 - i * 0.28) * 0.5 + 0.5;
          const kickBoost = dist < 0.48 ? (0.72 + 0.65 * kickPulse) : (0.68 + 0.48 * subPulse);
          target = Math.max(0.08, Math.min(1.0, bandWeight * centerPunch * (0.55 + 0.75 * melodyA * melodyB) * kickBoost * 1.48));
        } else {
          // High-energy club melody simulation with sweeping traveling waves & heavy kick drops
          const arch = 1.0 - dist * 0.48;
          const sweep1 = Math.sin(simPhase * 1.85 - norm * Math.PI * 3.4) * 0.5 + 0.5;
          const sweep2 = Math.sin(simPhase * 1.15 + norm * Math.PI * 5.2) * 0.5 + 0.5;
          const harmonic = Math.pow(sweep1 * 0.62 + sweep2 * 0.38, 1.15);
          target = Math.max(0.09, Math.min(1.0, arch * (0.18 + harmonic * 0.68 + kickPulse * 0.48 + subPulse * 0.22)));
        }
      } else {
        // Atmospheric idle breathing melody wave (alive even before pressing Play!)
        const idleWave = Math.sin(simPhase * 1.1 + i * 0.32) * 0.5 + 0.5;
        const idleWave2 = Math.sin(simPhase * 0.65 - i * 0.18) * 0.5 + 0.5;
        const arch = 1.0 - dist * 0.55;
        target = Math.max(0.08, Math.min(0.46, arch * (0.10 + idleWave * 0.22 + idleWave2 * 0.14)));
      }

      if (dist < 0.34) {
        bassSum += target;
        bassCnt++;
      }

      // Fast punchy attack, dramatic lingering release
      const prev = smoothBars[i] || 0;
      smoothBars[i] = target > prev ? prev + (target - prev) * 0.72 : prev + (target - prev) * 0.22;

      // Floating glowing peak-hold caps
      if (smoothBars[i] >= peakHold[i]) peakHold[i] = smoothBars[i];
      else peakHold[i] = Math.max(smoothBars[i], peakHold[i] - 0.014);
    }

    prevBeatEnergy = beatEnergy;
    const rawBass = bassCnt > 0 ? bassSum / bassCnt : 0.15;
    beatEnergy = beatEnergy * 0.65 + rawBass * 0.35;

    // Trigger radial shockwave burst on strong kick drum peaks
    if (state.isPlaying && beatEnergy > 0.66 && beatEnergy - prevBeatEnergy > 0.05 && shockwaveAlpha < 0.25) {
      shockwaveR = 0.38;
      shockwaveAlpha = 0.85;
    }
    if (shockwaveAlpha > 0.01) {
      shockwaveR += 0.016;
      shockwaveAlpha *= 0.90;
    } else {
      shockwaveAlpha = 0;
    }

    // Subtle live bass pulse on vinyl disc glow
    const disc = $('vinylDisc');
    if (disc && state.view === 'player') {
      const sc = state.isPlaying ? (1 + Math.max(0, beatEnergy - 0.38) * 0.048) : 1;
      disc.style.transform = `scale(${sc.toFixed(3)})`;
    }

    return { hasRealFft, pcm };
  }

  function drawAmbientAtmosphere(hasRealFft) {
    if (!ambientCtx || !ambientCanvas) return;
    if (state.view !== 'player') return;
    const rect = ambientCanvas.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const targetW = Math.min(1280, Math.max(360, Math.round(rect.width)));
      const targetH = Math.max(240, Math.round(targetW * (rect.height / rect.width)));
      if (Math.abs(ambientCanvas.width - targetW) > 16 || Math.abs(ambientCanvas.height - targetH) > 16) {
        ambientCanvas.width = targetW;
        ambientCanvas.height = targetH;
      }
    }
    const w = ambientCanvas.width;
    const h = ambientCanvas.height;
    ambientCtx.clearRect(0, 0, w, h);

    const immersive = Boolean(state.prefs.playerImmersive);
    const style = getVizStyle();
    const energy = state.isPlaying ? Math.max(0.28, beatEnergy) : 0.16;

    // 1) Dramatic bottom cockpit neon aurora light wash pulsing with bass
    const auroraH = h * (0.48 + energy * 0.28);
    const gLeft = ambientCtx.createRadialGradient(w * 0.18, h * 0.95, 10, w * 0.18, h * 0.92, auroraH);
    gLeft.addColorStop(0, hexToRgba(spectrumPalette[0], 0.34 * energy + 0.08));
    gLeft.addColorStop(0.55, hexToRgba(spectrumPalette[1], 0.14 * energy));
    gLeft.addColorStop(1, 'rgba(0,0,0,0)');
    ambientCtx.fillStyle = gLeft;
    ambientCtx.fillRect(0, 0, w, h);

    const gRight = ambientCtx.createRadialGradient(w * 0.82, h * 0.95, 10, w * 0.82, h * 0.92, auroraH);
    gRight.addColorStop(0, hexToRgba(spectrumPalette[2], 0.34 * energy + 0.08));
    gRight.addColorStop(0.55, hexToRgba(spectrumPalette[3], 0.14 * energy));
    gRight.addColorStop(1, 'rgba(0,0,0,0)');
    ambientCtx.fillStyle = gRight;
    ambientCtx.fillRect(0, 0, w, h);

    const gCenter = ambientCtx.createRadialGradient(w * 0.5, h * 0.82, 8, w * 0.5, h * 0.82, h * (0.34 + energy * 0.24));
    gCenter.addColorStop(0, hexToRgba(spectrumPalette[3], 0.20 * energy));
    gCenter.addColorStop(1, 'rgba(0,0,0,0)');
    ambientCtx.fillStyle = gCenter;
    ambientCtx.fillRect(0, 0, w, h);

    // 2) Rising luminous beat sparks / embers
    const sparkSpeed = state.isPlaying ? (1.0 + energy * 2.8) : 0.45;
    for (let i = 0; i < vizSparks.length; i++) {
      const sp = vizSparks[i];
      sp.y -= sp.vy * sparkSpeed;
      sp.x += sp.vx + Math.sin(simPhase * 0.9 + i) * 0.0005;
      if (sp.y < 0.06 || sp.x < 0 || sp.x > 1) {
        sp.y = 0.72 + Math.random() * 0.26;
        sp.x = Math.random();
      }
      const alpha = Math.sin(Math.min(1, Math.max(0, (sp.y - 0.06) / 0.85)) * Math.PI) * (0.28 + energy * 0.65);
      const col = spectrumPalette[sp.c % spectrumPalette.length];
      ambientCtx.beginPath();
      ambientCtx.arc(sp.x * w, sp.y * h, sp.r * (0.85 + energy * 0.55), 0, Math.PI * 2);
      ambientCtx.fillStyle = hexToRgba(col, alpha);
      ambientCtx.fill();
    }

    // 3) Full-width exaggerated melody ribbons & surging neon waves across the stage!
    // In Immersive mode: huge dramatic centerpiece melody wave right above the retracted bottom drawer!
    // In Expanded mode: sweeping luminous harmonic aurora waves across the mid/upper stage!
    const baseY = immersive ? h * 0.82 : h * 0.76;
    const waveScale = immersive ? (h * 0.28) : (h * 0.16);
    const pts = 72;
    const stepX = w / (pts - 1);

    // 3a) In Immersive mode, draw dramatic full-bleed glowing vertical club bars rising from the bottom drawer!
    if (immersive && (style === 'mirror-bars' || style === 'led-matrix')) {
      const bars = VIZ_BARS;
      const gap = 7;
      const barW = Math.max(6, Math.floor((w - 40) / bars) - gap);
      const startX = Math.floor((w - bars * (barW + gap) + gap) / 2);
      const maxBarH = h * 0.30;
      const barGrad = ambientCtx.createLinearGradient(0, baseY - maxBarH, 0, baseY);
      barGrad.addColorStop(0, hexToRgba('#FFFFFF', 0.96));
      barGrad.addColorStop(0.18, hexToRgba(spectrumPalette[3], 0.92));
      barGrad.addColorStop(0.55, hexToRgba(spectrumPalette[2], 0.82));
      barGrad.addColorStop(1, hexToRgba(spectrumPalette[0], 0.18));

      ambientCtx.save();
      ambientCtx.shadowColor = hexToRgba(spectrumPalette[2], 0.65);
      ambientCtx.shadowBlur = spectrumIsDay ? 0 : 14;
      for (let i = 0; i < bars; i++) {
        const amp = smoothBars[i] || 0.08;
        const bh = Math.max(8, amp * maxBarH);
        const x = startX + i * (barW + gap);
        const y = baseY - bh;
        ambientCtx.fillStyle = barGrad;
        pathRoundRect(ambientCtx, x, y, barW, bh, 5);
        ambientCtx.fill();

        // Floating glowing gold peak cap above each bar
        const py = baseY - Math.max(bh + 6, (peakHold[i] || amp) * maxBarH + 8);
        ambientCtx.fillStyle = hexToRgba('#FFF8CC', 0.95);
        ambientCtx.fillRect(x, py, barW, 4);

        // Soft downward mirror reflection
        ambientCtx.fillStyle = hexToRgba(spectrumPalette[0], 0.20 * amp);
        ambientCtx.fillRect(x, baseY + 3, barW, bh * 0.34);
      }
      ambientCtx.restore();
    }

    // 3b) Sweeping multi-layer glowing melody silk ribbons (ALWAYS visible for rich club vibe!)
    const drawStageRibbon = (phaseOff, ampMult, c0, c1, c2, lineW, fillAlpha) => {
      const grad = ambientCtx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, hexToRgba(c0, 0.05));
      grad.addColorStop(0.18, hexToRgba(c0, 0.95));
      grad.addColorStop(0.5, hexToRgba(c1, 1.0));
      grad.addColorStop(0.82, hexToRgba(c2, 0.95));
      grad.addColorStop(1, hexToRgba(c2, 0.05));

      ambientCtx.save();
      ambientCtx.beginPath();
      for (let i = 0; i < pts; i++) {
        const x = i * stepX;
        const t = i / (pts - 1);
        const env = Math.sin(t * Math.PI);
        const bi = Math.min(VIZ_BARS - 1, Math.floor(t * VIZ_BARS));
        const amp = smoothBars[bi] || 0.1;
        let v;
        if (hasRealFft && timeDomainData) {
          const ti = Math.floor(t * timeDomainData.length);
          const td = ((timeDomainData[ti] - 128) / 128) * 1.9;
          v = td * 0.55 + Math.sin(simPhase * 1.4 + i * 0.26 + phaseOff) * amp * 0.95;
        } else {
          v = Math.sin(simPhase * 1.45 + i * 0.28 + phaseOff) * amp
            + 0.42 * Math.sin(simPhase * 2.35 - i * 0.19 + phaseOff * 1.7) * amp;
        }
        const y = baseY - Math.abs(v) * waveScale * ampMult * 0.42 * env + v * waveScale * ampMult * 0.65 * (0.28 + 0.72 * env);
        if (i === 0) ambientCtx.moveTo(x, y);
        else {
          const px = (i - 1) * stepX;
          ambientCtx.quadraticCurveTo(px + stepX * 0.5, y, x, y);
        }
      }
      ambientCtx.strokeStyle = grad;
      ambientCtx.lineWidth = lineW;
      ambientCtx.shadowColor = hexToRgba(c1, 0.8);
      ambientCtx.shadowBlur = spectrumIsDay ? 0 : 18;
      ambientCtx.stroke();

      if (fillAlpha > 0) {
        ambientCtx.shadowBlur = 0;
        ambientCtx.lineTo(w, baseY + 36);
        ambientCtx.lineTo(0, baseY + 36);
        ambientCtx.closePath();
        const fGrad = ambientCtx.createLinearGradient(0, baseY - waveScale, 0, baseY + 36);
        fGrad.addColorStop(0, hexToRgba(c1, fillAlpha));
        fGrad.addColorStop(1, 'rgba(0,0,0,0)');
        ambientCtx.fillStyle = fGrad;
        ambientCtx.fill();
      }
      ambientCtx.restore();
    };

    const ribbonBoost = (immersive && (style === 'ribbon-wave' || style === 'radial-ring')) ? 1.25 : 0.85;
    drawStageRibbon(2.1, 0.78 * ribbonBoost, spectrumPalette[2], spectrumPalette[3], spectrumPalette[0], 3.2, 0.14);
    drawStageRibbon(0.0, 1.05 * ribbonBoost, spectrumPalette[0], spectrumPalette[2], spectrumPalette[3], 4.6, 0.22);
    // Crisp white-hot melody core line
    drawStageRibbon(0.0, 1.05 * ribbonBoost, '#FFFFFF', '#FFF7CC', '#C8FCFF', 1.5, 0);
  }

  function drawRadialRing() {
    if (!radialCtx) return;
    const w = radialCanvas.width;
    const h = radialCanvas.height;
    const cx = w / 2;
    const cy = h / 2;
    radialCtx.clearRect(0, 0, w, h);

    const style = getVizStyle();
    const isFullRadial = style === 'radial-ring';
    const count = isFullRadial ? 72 : 56;
    const innerR = w * 0.335;
    const maxLen = w * (isFullRadial ? 0.155 : 0.105);
    radialCtx.lineCap = 'round';
    radialCtx.lineWidth = isFullRadial ? 5.2 : 3.8;

    // Expanding kick-drum shockwave ring around vinyl!
    if (shockwaveAlpha > 0.02) {
      radialCtx.save();
      radialCtx.beginPath();
      radialCtx.arc(cx, cy, w * shockwaveR, 0, Math.PI * 2);
      radialCtx.strokeStyle = hexToRgba(spectrumPalette[2], shockwaveAlpha * 0.8);
      radialCtx.lineWidth = 4;
      radialCtx.stroke();
      radialCtx.restore();
    }

    // Soft glowing bass halo behind vinyl
    const halo = radialCtx.createRadialGradient(cx, cy, innerR * 0.85, cx, cy, innerR + maxLen * (0.7 + beatEnergy * 0.6));
    halo.addColorStop(0, hexToRgba(spectrumPalette[0], 0.30 * beatEnergy + 0.08));
    halo.addColorStop(0.55, hexToRgba(spectrumPalette[2], 0.22 * beatEnergy));
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    radialCtx.fillStyle = halo;
    radialCtx.beginPath();
    radialCtx.arc(cx, cy, innerR + maxLen * 1.25, 0, Math.PI * 2);
    radialCtx.fill();

    for (let i = 0; i < count; i++) {
      const idx = Math.floor((i / count) * VIZ_BARS);
      const amp = smoothBars[idx] || 0.08;
      const angle = (i / count) * Math.PI * 2 - Math.PI / 2;
      const len = Math.max(5, Math.pow(amp, 0.85) * maxLen);
      const x1 = cx + Math.cos(angle) * innerR;
      const y1 = cy + Math.sin(angle) * innerR;
      const x2 = cx + Math.cos(angle) * (innerR + len);
      const y2 = cy + Math.sin(angle) * (innerR + len);
      const color = i % 3 === 0 ? spectrumPalette[0] : i % 3 === 1 ? spectrumPalette[2] : spectrumPalette[3];
      radialCtx.strokeStyle = hexToRgba(color, (isFullRadial ? 0.45 : 0.28) + amp * 0.65);
      radialCtx.beginPath();
      radialCtx.moveTo(x1, y1);
      radialCtx.lineTo(x2, y2);
      radialCtx.stroke();

      // Bright tip dot on tall beats
      if (amp > 0.55) {
        const tx = cx + Math.cos(angle) * (innerR + len + 6);
        const ty = cy + Math.sin(angle) * (innerR + len + 6);
        radialCtx.fillStyle = hexToRgba('#FFF8CC', amp * 0.9);
        radialCtx.beginPath();
        radialCtx.arc(tx, ty, 2.6, 0, Math.PI * 2);
        radialCtx.fill();
      }
    }
  }

  function drawSpectrum(advance) {
    if (!spectrumGrad) rebuildSpectrumGradients();
    const style = getVizStyle();
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);

    const bars = VIZ_BARS;
    const { hasRealFft } = computeVisualBands(advance, bars);
    drawRadialRing();
    drawAmbientAtmosphere(hasRealFft);

    // If immersive mode hides #spectrumStrip, skip drawing hidden small strip
    if (state.prefs.playerImmersive) return;

    const useRound = typeof ctx2d.roundRect === 'function';

    // MODE 2 & 3: 流体声波 (Hyper-Exaggerated 3-Layer Glowing Neon Melody Ribbon Wave)
    if (style === 'ribbon-wave' || style === 'radial-ring') {
      const midY = h * 0.54;
      const pts = 76;
      const stepX = w / (pts - 1);

      const drawRibbon = (layerOffset, ampScale, gradStyle, lineW, fillAlpha, glowCol) => {
        ctx2d.beginPath();
        for (let i = 0; i < pts; i++) {
          const x = i * stepX;
          const t = i / (pts - 1);
          const env = Math.sin(t * Math.PI);
          let v;
          if (hasRealFft && timeDomainData) {
            const ti = Math.floor(t * timeDomainData.length);
            const td = ((timeDomainData[ti] - 128) / 128) * 1.95;
            const bi = Math.min(bars - 1, Math.floor(t * bars));
            v = td * 0.6 + Math.sin(simPhase * 1.5 + i * 0.34 + layerOffset) * (smoothBars[bi] || 0.2) * 0.9;
          } else {
            const bi = Math.min(bars - 1, Math.floor(t * bars));
            const e = smoothBars[bi] || 0.14;
            v = Math.sin(simPhase * 1.55 + i * 0.32 + layerOffset) * e
              + 0.4 * Math.sin(simPhase * 2.4 - i * 0.22 + layerOffset) * e;
          }
          const y = midY + v * (h * 0.45) * ampScale * (0.32 + 0.68 * env);
          if (i === 0) ctx2d.moveTo(x, y);
          else {
            const px = (i - 1) * stepX;
            ctx2d.quadraticCurveTo(px + stepX * 0.5, y, x, y);
          }
        }
        ctx2d.strokeStyle = gradStyle;
        ctx2d.lineWidth = lineW;
        ctx2d.shadowColor = spectrumIsDay ? 'rgba(0,0,0,0)' : glowCol;
        ctx2d.shadowBlur = spectrumIsDay ? 0 : 18;
        ctx2d.stroke();

        if (fillAlpha > 0) {
          ctx2d.shadowBlur = 0;
          ctx2d.lineTo(w, midY);
          ctx2d.lineTo(0, midY);
          ctx2d.closePath();
          ctx2d.fillStyle = hexToRgba(spectrumPalette[2], fillAlpha);
          ctx2d.fill();
        }
      };

      ctx2d.fillStyle = spectrumLineColor;
      ctx2d.fillRect(8, midY, w - 16, 1.5);
      drawRibbon(2.2, 0.78, spectrumRibbonGrad3, 3.0, 0.10, hexToRgba(spectrumPalette[3], 0.7));
      drawRibbon(1.1, 0.94, spectrumRibbonGrad2, 3.8, 0.14, hexToRgba(spectrumPalette[0], 0.75));
      drawRibbon(0.0, 1.12, spectrumRibbonGrad1, 5.2, 0.18, spectrumGlow);
      drawRibbon(0.0, 1.12, '#FFFFFF', 1.6, 0, 'rgba(255,255,255,0.85)');
      ctx2d.shadowBlur = 0;
      return;
    }

    // MODE 4: 机头 LED 峰值矩阵 (Pioneer / Alpine High-Intensity Segmented Club Meter)
    if (style === 'led-matrix') {
      const gap = 5;
      const barW = Math.max(6, Math.floor((w - 20) / bars) - gap);
      const startX = Math.floor((w - bars * (barW + gap) + gap) / 2);
      const segs = 14;
      const segGap = 3;
      const segH = Math.max(4, Math.floor((h - 12 - segs * segGap) / segs));

      ctx2d.shadowBlur = spectrumIsDay ? 0 : 10;
      for (let i = 0; i < bars; i++) {
        const amp = smoothBars[i] || 0;
        const lit = Math.max(1, Math.min(segs, Math.round(amp * segs * 1.05)));
        const peakSeg = Math.min(segs - 1, Math.round((peakHold[i] || 0) * segs));
        const x = startX + i * (barW + gap);
        for (let s = 0; s < segs; s++) {
          const y = h - 5 - (s + 1) * (segH + segGap);
          if (s < lit) {
            const col = s >= segs - 2 ? '#FFF8CC' : s >= segs - 4 ? spectrumPalette[3] : s >= segs - 8 ? spectrumPalette[2] : spectrumPalette[0];
            ctx2d.shadowColor = hexToRgba(col, 0.8);
            ctx2d.fillStyle = hexToRgba(col, 0.96);
            ctx2d.fillRect(x, y, barW, segH);
          } else if (s === peakSeg) {
            ctx2d.shadowColor = hexToRgba(spectrumPalette[3], 0.9);
            ctx2d.fillStyle = '#FFFFFF';
            ctx2d.fillRect(x, y, barW, segH);
          } else {
            ctx2d.shadowBlur = 0;
            ctx2d.fillStyle = spectrumIsDay ? 'rgba(15,23,42,0.08)' : 'rgba(255,255,255,0.05)';
            ctx2d.fillRect(x, y, barW, segH);
            ctx2d.shadowBlur = spectrumIsDay ? 0 : 10;
          }
        }
      }
      ctx2d.shadowBlur = 0;
      return;
    }

    // MODE 1 (DEFAULT): 镜像霓虹柱状 (Exaggerated Towering Club Spectrum + Glowing Peak Caps + Reflection)
    const baseY = Math.round(h * 0.72);
    const gap = 5;
    const barW = Math.max(5, Math.floor((w - 16) / bars) - gap);
    const startX = Math.floor((w - bars * (barW + gap) + gap) / 2);
    const maxH = baseY - 10;
    const maxRefH = h - baseY - 3;

    // Glowing horizon baseline
    ctx2d.fillStyle = spectrumLineColor;
    ctx2d.fillRect(startX, baseY, bars * (barW + gap) - gap, 2);

    ctx2d.shadowColor = spectrumIsDay ? 'rgba(0,0,0,0)' : spectrumGlow;
    ctx2d.shadowBlur = spectrumIsDay ? 0 : 16;

    for (let i = 0; i < bars; i++) {
      const amp = smoothBars[i] || 0.08;
      const barH = Math.max(7, Math.floor(Math.min(1, amp * 1.04) * maxH));
      const x = startX + i * (barW + gap);
      const y = baseY - barH - 2;
      ctx2d.fillStyle = spectrumGrad;
      if (useRound) {
        ctx2d.beginPath();
        ctx2d.roundRect(x, y, barW, barH, 4);
        ctx2d.fill();
      } else {
        pathRoundRect(ctx2d, x, y, barW, barH, 4);
        ctx2d.fill();
      }

      // White-hot glowing peak cap floating above each bar
      const peakH = Math.max(barH + 4, Math.floor(Math.min(1, (peakHold[i] || amp) * 1.04) * maxH) + 5);
      const py = Math.max(2, baseY - peakH - 3);
      ctx2d.fillStyle = spectrumPeakColor;
      ctx2d.fillRect(x, py, barW, 4);
    }

    // Vivid glossy mirror reflection below the horizon
    ctx2d.shadowBlur = 0;
    ctx2d.fillStyle = spectrumReflectGrad;
    for (let i = 0; i < bars; i++) {
      const amp = smoothBars[i] || 0.08;
      const refH = Math.max(4, Math.floor(amp * maxRefH * 1.15));
      const x = startX + i * (barW + gap);
      const y = baseY + 3;
      if (useRound) {
        ctx2d.beginPath();
        ctx2d.roundRect(x, y, barW, refH, 3);
        ctx2d.fill();
      } else {
        pathRoundRect(ctx2d, x, y, barW, refH, 3);
        ctx2d.fill();
      }
    }
  }

  // =========================================================================
  // Real Full-Track Waveform Scrubber + Breakdown→Drop Analysis Engine
  // =========================================================================
  function drawWaveScrubber(forcePct) {
    const wrap = $('scrubberWrap');
    if (!waveScrubCtx || !wrap) return;
    const an = state.trackAnalysis;
    const hasWave = an && Array.isArray(an.waveform) && an.waveform.length >= 16;
    wrap.classList.toggle('no-wave', !hasWave);

    const w = waveScrubCanvas.width;
    const h = waveScrubCanvas.height;
    waveScrubCtx.clearRect(0, 0, w, h);
    if (!hasWave) return;

    const dur = getDurationSec() || an.duration || 0;
    const pct = typeof forcePct === 'number'
      ? forcePct
      : (dur > 0 ? Math.max(0, Math.min(1, getCurrentTimeSec() / dur)) : 0);

    const arr = an.waveform;
    const n = arr.length;
    const gap = 2;
    const bw = Math.max(2, (w - gap * (n - 1)) / n);
    const playedX = pct * w;

    for (let i = 0; i < n; i++) {
      const val = Math.max(0.10, Math.min(1, Number(arr[i]) || 0.15));
      const bh = Math.max(4, val * (h - 4));
      const x = i * (bw + gap);
      const y = (h - bh) / 2;
      const isPlayed = x + bw * 0.5 <= playedX;
      if (isPlayed) {
        waveScrubCtx.fillStyle = i % 2 === 0 ? hexToRgba(spectrumPalette[0], 0.92) : hexToRgba(spectrumPalette[2], 0.88);
      } else {
        waveScrubCtx.fillStyle = spectrumIsDay ? 'rgba(15, 23, 42, 0.22)' : 'rgba(255, 255, 255, 0.24)';
      }
      waveScrubCtx.fillRect(x, y, bw, bh);
    }
  }

  function renderDropMarkers() {
    const layer = $('dropMarkers');
    const hint = $('waveAnalysisHint');
    const btn = $('btnDrop');
    const badge = $('dropCountBadge');
    if (!layer) return;
    layer.innerHTML = '';

    const an = state.trackAnalysis;
    const dur = getDurationSec() || (an && an.duration) || 0;
    const drops = (an && Array.isArray(an.drops)) ? an.drops : [];

    if (drops.length > 0 && dur > 0) {
      for (const sec of drops) {
        const p = (sec / dur) * 100;
        if (p <= 1 || p >= 99) continue;
        const pin = document.createElement('span');
        pin.className = 'drop-pin';
        pin.style.left = `${p.toFixed(2)}%`;
        layer.appendChild(pin);
      }
      if (btn) btn.classList.add('has-drops');
      if (badge) {
        badge.textContent = `${drops.length}段`;
        badge.classList.remove('hidden');
      }
      if (hint) hint.textContent = `已识别 ${drops.length} 个波形高潮点`;
    } else {
      if (btn) btn.classList.remove('has-drops');
      if (badge) badge.classList.add('hidden');
      if (hint) hint.textContent = '';
    }
    drawWaveScrubber();
  }

  // Client-side Web PCM Breakdown→BassDrop detector (for Web mode tracks <= 18MB or cached)
  function analyzePcmBufferToDrops(audioBuf) {
    const ch0 = audioBuf.getChannelData(0);
    const sr = audioBuf.sampleRate || 44100;
    const dur = audioBuf.duration;
    const bars = 128;
    const samplesPerBar = Math.max(1, Math.floor(ch0.length / bars));
    const waveform = [];
    const bassArr = [];

    // 1-pole low-pass filter (~150Hz cutoff) at native sample rate (unconditionally stable, zero aliasing)
    const rc = 1 / (2 * Math.PI * 150);
    const dt = 1 / sr;
    const alpha = dt / (rc + dt);
    const maxWin = Math.max(512, Math.round(sr * 0.18)); // 180ms contiguous window per bar (~9 kick cycles)

    for (let b = 0; b < bars; b++) {
      const barStart = b * samplesPerBar;
      const barEnd = Math.min(ch0.length, barStart + samplesPerBar);
      const barLen = barEnd - barStart;
      const winLen = Math.min(barLen, maxWin);
      const start = barStart + Math.floor((barLen - winLen) / 2);
      const end = start + winLen;
      let sumSq = 0;
      let bassSq = 0;
      let lp = ch0[start] || 0;
      let cnt = 0;
      for (let i = start; i < end; i++) {
        const s = ch0[i];
        lp += alpha * (s - lp);
        sumSq += s * s;
        bassSq += lp * lp;
        cnt++;
      }
      waveform.push(Math.sqrt(sumSq / Math.max(1, cnt)));
      bassArr.push(Math.sqrt(bassSq / Math.max(1, cnt)));
    }

    const pct96 = (arr) => {
      const sorted = arr.slice().sort((a, b) => a - b);
      return Math.max(1e-6, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.96))] || 1e-6);
    };
    const normW = pct96(waveform);
    const normB = pct96(bassArr);

    const normWave = waveform.map((v) => Number(Math.max(0.06, Math.min(1, v / normW)).toFixed(3)));
    const normBass = bassArr.map((v) => Number(Math.max(0.06, Math.min(1, v / normB)).toFixed(3)));
    const drops = detectDropsFromEnvelope(normWave, normBass, dur);
    return { waveform: normWave, bass: normBass, drops, duration: Math.round(dur), method: 'web-pcm-bass' };
  }

  function detectDropsFromEnvelope(wave, bass, dur) {
    const n = wave.length;
    if (n < 16 || !(dur > 20)) return [];
    const secPerBar = dur / n;
    const score = wave.map((w, i) => 0.65 * (bass[i] != null ? bass[i] : w) + 0.35 * w);
    const minGapSec = dur >= 900 ? 95 : 32; // Long DJ 串烧 >= 15min: space drops by >=95s
    const drops = [];

    for (let i = 3; i < n - 2; i++) {
      const t = Math.round(i * secPerBar);
      if (t < 12 || t > dur - 20) continue;
      // Look back 3..8 bars for a breakdown / intro valley
      let minPrev = 1;
      for (let k = Math.max(0, i - 7); k < i; k++) {
        if (score[k] < minPrev) minPrev = score[k];
      }
      // Sustained high energy right after drop
      const postAvg = (score[i] + score[i + 1] + (score[i + 2] != null ? score[i + 2] : score[i + 1])) / 3;
      const surge = score[i] - minPrev;
      const isBreakdownToDrop = minPrev <= 0.48 && postAvg >= 0.62 && surge >= 0.22;
      if (isBreakdownToDrop) {
        if (drops.length === 0 || t - drops[drops.length - 1] >= minGapSec) {
          drops.push(t);
        }
      }
    }

    // Fallback: pick top energetic peaks spaced by minGapSec if track is compressed wall-of-sound
    if (drops.length === 0) {
      const candidates = [];
      for (let i = 2; i < n - 2; i++) {
        const t = Math.round(i * secPerBar);
        if (t >= 18 && t <= dur - 20) candidates.push({ t, s: score[i] });
      }
      candidates.sort((a, b) => b.s - a.s);
      for (const c of candidates) {
        if (drops.every((d) => Math.abs(d - c.t) >= minGapSec)) {
          drops.push(c.t);
          if (drops.length >= (dur >= 900 ? 10 : 3)) break;
        }
      }
      drops.sort((a, b) => a - b);
    }
    return drops;
  }

  async function loadTrackAnalysis(trackId) {
    const id = String(trackId || '');
    if (!id) return;
    activeAnalysisId = id;
    state.trackAnalysis = null;
    renderDropMarkers();

    const hint = $('waveAnalysisHint');
    if (hint) hint.textContent = '正在扫描波形高潮...';

    try {
      const res = await fetch(`/api/drops?id=${encodeURIComponent(id)}`);
      if (activeAnalysisId !== id) return;
      if (res.ok) {
        const data = await res.json();
        if (data && data.ready && Array.isArray(data.waveform) && data.waveform.length >= 16) {
          state.trackAnalysis = { ...data, id };
          renderDropMarkers();
          return;
        }
      }
    } catch (_e) {}

    // Web-mode client-side fallback analysis for tracks <= 18MB (singles & short mixes)
    if (!NATIVE && activeAnalysisId === id) {
      try {
        const head = await fetch(`/api/audio?id=${encodeURIComponent(id)}`, { method: 'HEAD' });
        const cl = Number(head.headers.get('content-length') || 0);
        if (cl > 0 && cl <= 18 * 1024 * 1024 && activeAnalysisId === id) {
          const bufRes = await fetch(`/api/audio?id=${encodeURIComponent(id)}`);
          const ab = await bufRes.arrayBuffer();
          if (activeAnalysisId !== id) return;
          const Ctx = window.AudioContext || window.webkitAudioContext;
          if (Ctx) {
            const tmpCtx = new Ctx();
            try {
              const decoded = await tmpCtx.decodeAudioData(ab.slice(0));
              if (activeAnalysisId !== id) return;
              const analyzed = analyzePcmBufferToDrops(decoded);
              state.trackAnalysis = { ...analyzed, id };
              renderDropMarkers();
              // Persist to server cache so next play is instant
              fetch(`/api/drops?id=${encodeURIComponent(id)}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(analyzed)
              }).catch(() => {});
              return;
            } finally {
              tmpCtx.close().catch(() => {});
            }
          }
        }
      } catch (_e) {}
    }

    if (activeAnalysisId === id && hint) {
      hint.textContent = '';
    }
  }

  function vizLoop(ts) {
    if (!vizRunning) return;
    vizRaf = requestAnimationFrame(vizLoop);
    const interval = state.isPlaying ? 32 : 55; // ~30fps playing, ~18fps gentle ambient breathing idle
    if (ts - vizLast < interval) return;
    vizLast = ts;
    drawSpectrum(true);
  }

  function updateVizLoop() {
    // Always animate dramatic club visualizer & ambient aurora when on Player Stage (both Immersive & Expanded!)
    const should = state.view === 'player';
    if (should) {
      if (!vizRunning) {
        vizRunning = true;
        vizLast = 0;
        vizRaf = requestAnimationFrame(vizLoop);
      }
    } else {
      if (vizRunning) {
        vizRunning = false;
        cancelAnimationFrame(vizRaf);
      }
      if (vizShouldState) drawSpectrum(false);
    }
    vizShouldState = should;
  }

  // =========================================================================
  // Immersive Player Drawer + Idle Auto-Dim + Hardware Seek HUD
  // =========================================================================
  const MODE_SVG_ICONS = {
    list: '<svg class="dj-svg ico-real" viewBox="0 0 24 24" width="20" height="20"><path d="M17 3l4 3.5-4 3.5V7.8H7.2a2.6 2.6 0 0 0-2.6 2.6v1.2H2.2v-1.2a5 5 0 0 1 5-5H17z" fill="url(#icoCyan)"/><path d="M7 21l-4-3.5L7 14v2.2h9.8a2.6 2.6 0 0 0 2.6-2.6v-1.2h2.4v1.2a5 5 0 0 1-5 5H7z" fill="url(#icoChrome)"/></svg>',
    repeat: '<svg class="dj-svg ico-real" viewBox="0 0 24 24" width="20" height="20"><path d="M17 3l4 3.5-4 3.5V7.8H7.2a2.6 2.6 0 0 0-2.6 2.6v1.2H2.2v-1.2a5 5 0 0 1 5-5H17z" fill="url(#icoGold)"/><path d="M7 21l-4-3.5L7 14v2.2h9.8a2.6 2.6 0 0 0 2.6-2.6v-1.2h2.4v1.2a5 5 0 0 1-5 5H7z" fill="url(#icoGold)"/><circle cx="12" cy="12" r="4.3" fill="url(#icoDarkDial)" stroke="url(#icoGold)" stroke-width="1.2"/><text x="12" y="14.5" text-anchor="middle" font-size="7.5" font-weight="900" fill="#FFF7C2" font-family="sans-serif">1</text></svg>',
    shuffle: '<svg class="dj-svg ico-real" viewBox="0 0 24 24" width="20" height="20"><path d="M16 3l5 3.6-5 3.6V8h-2.2l-3.1 4.1 3.1 3.9H16v-2.2l5 3.6-5 3.6v-2.4h-3.3L9.3 14.3 5.8 18.6H2.4v-2.4h2.2l3.1-4.1-3.1-4.1H2.4V5.6h3.4l3.5 4.4 3.4-4.4H16z" fill="url(#icoCyan)"/><path d="M16 13.8l5 3.6-5 3.6v-2.4h-3.3l-2.6-3.3 1.6-1.9 2.1 2.6H16z" fill="url(#icoRuby)"/></svg>'
  };

  function updateModeIcon(mode) {
    const wrap = $('modeIconWrap');
    if (wrap) wrap.innerHTML = MODE_SVG_ICONS[mode] || MODE_SVG_ICONS.list;
  }

  function applyPlayerImmersive(immersive, announce) {
    const val = Boolean(immersive);
    state.prefs.playerImmersive = val;
    saveJson(STORAGE.PREFS, state.prefs);
    document.documentElement.dataset.immersive = val ? 'true' : 'false';
    const pill = $('btnStageImmersive');
    if (pill) pill.classList.toggle('is-immersive', val);
    const pillLbl = $('immersivePillLabel');
    if (pillLbl) pillLbl.textContent = val ? '展开抽屉' : '沉浸展现';
    const handleLbl = $('drawerHandleLabel');
    if (handleLbl) handleLbl.textContent = val ? '上滑展开 DJ 音效与波形' : '下滑收起抽屉 · 沉浸展现';
    updateVizLoop();
    if (!val && state.view === 'player') drawSpectrum(false);
    drawWaveScrubber();
    if (announce) showToast(val ? '已切换沉浸播放 · 抽屉下收呈现高清壁纸' : '已展开完整 DJ 音效与波形抽屉');
  }

  // Idle Auto-Dim (Anti-Glare Night Driving)
  let idleDimTimer = null;
  let idleDimPillTimer = null;
  let isIdleDimmed = false;

  function renderIdleDimSettingsUI() {
    const sec = Number(state.prefs.idleDimSec) || 0;
    const lvl = Math.max(10, Math.min(85, Number(state.prefs.idleDimLevel) || 35));
    document.querySelectorAll('#idleDimSecPills .mini-pill').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.sec) === sec);
    });
    const range = $('idleDimLevelRange');
    if (range) {
      range.value = String(lvl);
      range.style.setProperty('--pct', `${((lvl - 10) / 75) * 100}%`);
    }
    const valEl = $('idleDimLevelVal');
    if (valEl) valEl.textContent = `${lvl}%`;
  }

  function enterIdleDim(manual) {
    const lvl = Math.max(10, Math.min(85, Number(state.prefs.idleDimLevel) || 35));
    const veilOpacity = Math.max(0.15, Math.min(0.90, (100 - lvl) / 100));
    isIdleDimmed = true;
    const veil = $('idleDimVeil');
    if (veil) {
      veil.classList.remove('is-waking');
      veil.style.opacity = String(veilOpacity.toFixed(2));
    }
    // Also lower Android Window / iOS UIScreen hardware brightness when supported
    bridge('setScreenBrightness', Math.max(0.05, Math.min(1.0, lvl / 100)));
    macPost('brightness', { value: Math.max(0.05, Math.min(1.0, lvl / 100)) });
    const pill = $('idleDimPill');
    const txt = $('idleDimPillText');
    if (pill && txt) {
      txt.textContent = `${manual ? '已开启护眼降亮' : '长时间未操作已降亮'}（亮度 ${lvl}%）· 轻触恢复`;
      pill.classList.remove('hidden');
      clearTimeout(idleDimPillTimer);
      idleDimPillTimer = setTimeout(() => pill.classList.add('hidden'), 2800);
    }
  }

  function wakeFromIdleDim() {
    if (!isIdleDimmed) return;
    isIdleDimmed = false;
    const veil = $('idleDimVeil');
    if (veil) {
      veil.classList.add('is-waking');
      veil.style.opacity = '0';
    }
    const pill = $('idleDimPill');
    if (pill) pill.classList.add('hidden');
    clearTimeout(idleDimPillTimer);
    bridge('setScreenBrightness', -1.0);
    macPost('brightness', { value: -1 });
  }

  function scheduleIdleDimTimer() {
    clearTimeout(idleDimTimer);
    idleDimTimer = null;
    const sec = Number(state.prefs.idleDimSec) || 0;
    if (sec <= 0) return;
    idleDimTimer = setTimeout(() => {
      enterIdleDim(false);
    }, sec * 1000);
  }

  let lastActivityReset = 0;
  function onUserActivity() {
    const now = Date.now();
    if (isIdleDimmed) {
      wakeFromIdleDim();
      lastActivityReset = now;
      scheduleIdleDimTimer();
      return;
    }
    if (now - lastActivityReset < 500) return;
    lastActivityReset = now;
    scheduleIdleDimTimer();
  }

  function initIdleDimListeners() {
    ['pointerdown', 'touchstart', 'keydown', 'wheel'].forEach((ev) => {
      window.addEventListener(ev, onUserActivity, { capture: true, passive: true });
    });
    renderIdleDimSettingsUI();
    scheduleIdleDimTimer();
  }

  // Steering Wheel / Long-Press Fast-Forward & Rewind Central HUD
  let hwSeekHudTimer = null;
  function showHwSeekHud(direction, deltaSec, currentSec, durationSec) {
    const hud = $('hwSeekHud');
    if (!hud) return;
    const isFwd = direction >= 0;
    const ico = $('hwSeekIcon');
    if (ico) {
      ico.innerHTML = isFwd
        ? '<svg class="ico-real" viewBox="0 0 24 24" width="40" height="40"><path d="M2.5 5.5l9 6.5-9 6.5zM12.5 5.5l9 6.5-9 6.5z" fill="url(#icoGold)" stroke="#FFF7D6" stroke-width="0.7" stroke-linejoin="round"/></svg>'
        : '<svg class="ico-real" viewBox="0 0 24 24" width="40" height="40"><path d="M11.5 5.5l-9 6.5 9 6.5zM21.5 5.5l-9 6.5 9 6.5z" fill="url(#icoCyan)" stroke="#E0F9FF" stroke-width="0.7" stroke-linejoin="round"/></svg>';
    }
    const deltaEl = $('hwSeekDelta');
    if (deltaEl) {
      const absSec = Math.max(1, Math.round(Math.abs(deltaSec)));
      deltaEl.textContent = `${isFwd ? '快进 +' : '快退 -'}${absSec}s`;
    }
    const timeEl = $('hwSeekTime');
    if (timeEl) {
      timeEl.textContent = `${formatTime(currentSec)} / ${formatTime(durationSec)}`;
    }
    hud.classList.remove('hidden');
    clearTimeout(hwSeekHudTimer);
    hwSeekHudTimer = setTimeout(() => hud.classList.add('hidden'), 950);
  }

  window.onAndroidSeekFeedback = function onAndroidSeekFeedback(payload) {
    try {
      const d = typeof payload === 'string' ? JSON.parse(payload) : payload;
      if (!d) return;
      const dir = Number(d.deltaMs) >= 0 ? 1 : -1;
      const deltaSec = Math.round(Math.abs(Number(d.deltaMs) || 10000) / 1000);
      const posSec = Math.max(0, (Number(d.position) || 0) / 1000);
      const durSec = Math.max(0, (Number(d.duration) || 0) / 1000);
      showHwSeekHud(dir, deltaSec, posSec, durSec);
      if (durSec > 0) updateProgressUI(posSec, durSec);
    } catch (_e) {}
  };

  function bindStepOrLongSeek(btn, direction) {
    if (!btn) return;
    let holdTimer = null;
    let repeatTimer = null;
    let longActive = false;
    let ticks = 0;

    const clearTimers = () => {
      if (holdTimer) { clearTimeout(holdTimer); holdTimer = null; }
      if (repeatTimer) { clearInterval(repeatTimer); repeatTimer = null; }
    };

    const doStepSeek = () => {
      ticks++;
      const step = ticks >= 4 ? 15 : 10;
      const delta = direction * step;
      const dur = getDurationSec();
      const cur = getCurrentTimeSec();
      if (!(dur > 0)) return;
      const target = Math.max(0, Math.min(dur - 0.5, cur + delta));
      seekToSeconds(target);
      showHwSeekHud(direction, step, target, dur);
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
      longActive = false;
      ticks = 0;
      clearTimers();
      holdTimer = setTimeout(() => {
        longActive = true;
        doStepSeek();
        repeatTimer = setInterval(doStepSeek, 350);
      }, 450);
    });

    const endHold = () => { clearTimers(); };
    btn.addEventListener('pointerup', endHold);
    btn.addEventListener('pointerleave', endHold);
    btn.addEventListener('pointercancel', endHold);
    btn.addEventListener('click', (e) => {
      clearTimers();
      if (longActive) {
        longActive = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (direction > 0) playNext();
      else playPrev();
    });
  }

  // =========================================================================
  // View Switching + Mini Bar
  // =========================================================================
  function setView(view) {
    const v = view === 'player' ? 'player' : 'library';
    state.view = v;
    const app = $('app');
    if (app) app.dataset.view = v;
    document.documentElement.dataset.view = v;
    const pv = $('playerView');
    if (pv) {
      pv.classList.toggle('is-open', v === 'player');
      pv.setAttribute('aria-hidden', v !== 'player' ? 'true' : 'false');
    }
    const lv = $('libraryView');
    if (lv) lv.setAttribute('aria-hidden', v !== 'library' ? 'true' : 'false');
    if (v === 'player') {
      if (state.currentTrack) renderNowPlayerMeta();
      updateCueButtons();
      drawSpectrum(false);
    }
    updateVizLoop();
    updateTransportUI();
    updateMiniBar();
  }

  function initPlayerSwipeDown() {
    const drawer = $('playerDrawer');
    const stageBody = $('stageBody');
    let startY = 0;
    let startX = 0;
    let tracking = false;
    let onDrawer = false;

    const onStart = (y, x, target) => {
      if (state.view !== 'player') return;
      if (target.closest('#turntableWrap') || target.closest('input')) return;
      if (target.closest('button') && !target.closest('#btnDrawerHandle')) return;
      startY = y;
      startX = x;
      tracking = true;
      onDrawer = Boolean(target.closest('#playerDrawer'));
    };

    const onEnd = (y, x) => {
      if (!tracking) return;
      tracking = false;
      const dy = y - startY;
      const dx = Math.abs(x - startX);
      if (Math.abs(dy) < 42 || Math.abs(dy) < dx * 1.2) return;
      if (dy > 42) {
        // Swipe down: first retract drawer into immersive mode; if already immersive and swiping far on background, return to library
        if (!state.prefs.playerImmersive) {
          applyPlayerImmersive(true, true);
        } else if (!onDrawer && dy > 95) {
          closePlayerView();
        }
      } else if (dy < -42) {
        // Swipe up: expand full DJ drawer
        if (state.prefs.playerImmersive) {
          applyPlayerImmersive(false, true);
        }
      }
    };

    const targetEl = $('playerView');
    if (targetEl) {
      targetEl.addEventListener('touchstart', (e) => {
        if (e.touches.length !== 1) return;
        onStart(e.touches[0].clientY, e.touches[0].clientX, e.target);
      }, { passive: true });
      targetEl.addEventListener('touchend', (e) => {
        const t = e.changedTouches && e.changedTouches[0];
        if (t) onEnd(t.clientY, t.clientX);
      }, { passive: true });
    }

    if (drawer) {
      let ptrDown = false;
      const handle = $('btnDrawerHandle');
      if (handle) {
        handle.addEventListener('pointerdown', (e) => {
          if (e.pointerType === 'touch') return;
          ptrDown = true;
          startY = e.clientY;
          startX = e.clientX;
        });
        window.addEventListener('pointerup', (e) => {
          if (!ptrDown) return;
          ptrDown = false;
          const dy = e.clientY - startY;
          if (Math.abs(dy) >= 34) {
            if (dy > 0 && !state.prefs.playerImmersive) applyPlayerImmersive(true, true);
            else if (dy < 0 && state.prefs.playerImmersive) applyPlayerImmersive(false, true);
          }
        });
      }
    }

    if (stageBody) {
      stageBody.addEventListener('click', (e) => {
        if (state.view !== 'player') return;
        if (e.target.closest('#playerDrawer') || e.target.closest('#turntableWrap') || e.target.closest('button')) return;
        applyPlayerImmersive(!state.prefs.playerImmersive, false);
      });
    }
  }

  function openPlayerView() {
    if (state.view !== 'player') setView('player');
  }

  function closePlayerView() {
    if (state.view !== 'library') setView('library');
  }

  function updateMiniBar() {
    const t = state.currentTrack;
    $('miniTitle').textContent = t ? (t.name || '加载中...') : '欢迎使用 172Mix 车机音乐台';
    $('miniSub').textContent = t
      ? `${t.category || 'DJ舞曲'}${t.offline ? ' · 离线本地缓存' : ''}`
      : '雨夜霓虹 · 点歌即播 · 收藏自动离线缓存';
    const coverUrl = t && t.cover ? `/api/image?url=${encodeURIComponent(t.cover)}` : '/icon.svg';
    if ($('miniCover').dataset.cover !== coverUrl) {
      $('miniCover').src = coverUrl;
      $('miniCover').dataset.cover = coverUrl;
    }
    $('miniDisc').classList.toggle('spinning', state.isPlaying);
    $('miniIconPlay').classList.toggle('hidden', state.isPlaying || state.isLoadingTrack);
    $('miniIconPause').classList.toggle('hidden', !state.isPlaying || state.isLoadingTrack);
    $('nowPillText').textContent = t ? (t.name || '正在播放') : '正在播放';
    $('btnOpenPlayer').classList.toggle('live', state.isPlaying);
  }

  function renderNowPlayerMeta() {
    const t = state.currentTrack;
    if (!t) return;
    $('nowTitle').textContent = t.name || '加载中...';
    $('nowCategory').textContent = t.category || 'DJ舞曲';
    if (t.offline) {
      $('nowExtra').textContent = '已离线缓存 · 本地秒播';
      $('qualityBadge').textContent = '本地缓存';
    } else if (NATIVE) {
      $('nowExtra').textContent = '后台播放服务 · 方向盘长按快进快退';
    }
    syncInlineTelemetry();
    updateNowFavButton();
    renderNowCacheBadge();
    updateCueButtons();
  }

  function paintNowTrack(track, extraText, qualityText) {
    $('nowTitle').textContent = (track && track.name) || '加载中...';
    $('nowCategory').textContent = (track && track.category) || 'DJ舞曲';
    if (typeof extraText === 'string') $('nowExtra').textContent = extraText;
    if (typeof qualityText === 'string') $('qualityBadge').textContent = qualityText;
    syncInlineTelemetry();
    const coverUrl = track && track.cover ? `/api/image?url=${encodeURIComponent(track.cover)}` : '/icon.svg';
    if ($('playerCover').dataset.cover !== coverUrl) {
      $('playerCover').src = coverUrl;
      $('playerCover').dataset.cover = coverUrl;
    }
    if (track && track.id && String(track.id) !== activeAnalysisId) {
      loadTrackAnalysis(track.id);
    }
    updateNowFavButton();
    renderNowCacheBadge();
    updateMiniBar();
    updateCueButtons();
    return coverUrl;
  }

  // =========================================================================
  // DJ Tools — Cue points, Drop jump, Speed, Turntable Scrubbing
  // =========================================================================
  function getCurrentCues() {
    if (!state.currentTrack) return {};
    return state.cues[String(state.currentTrack.id)] || {};
  }

  function updateCueButtons() {
    const a = $('btnCueA');
    const b = $('btnCueB');
    if (!a || !b) return;
    const cues = getCurrentCues();
    const aTxt = a.querySelector('.cue-text');
    const bTxt = b.querySelector('.cue-text');
    if (aTxt) aTxt.innerHTML = cues.a != null ? `Cue A <b>${formatTime(cues.a)}</b>` : '打点 Cue A';
    if (bTxt) bTxt.innerHTML = cues.b != null ? `Cue B <b>${formatTime(cues.b)}</b>` : '打点 Cue B';
    a.classList.toggle('active', cues.a != null);
    b.classList.toggle('active', cues.b != null);
    a.title = cues.a != null ? `Cue A ${formatTime(cues.a)} · 点击跳转，长按重新打点` : '点击在当前时间打点 Cue A';
    b.title = cues.b != null ? `Cue B ${formatTime(cues.b)} · 点击跳转，长按重新打点` : '点击在当前时间打点 Cue B';
  }

  function setCue(slot) {
    if (!state.currentTrack) {
      showToast('请先播放一首舞曲再打点');
      return;
    }
    const t = getCurrentTimeSec();
    if (!Number.isFinite(t) || t < 0) return;
    const id = String(state.currentTrack.id);
    const entry = state.cues[id] || (state.cues[id] = {});
    entry[slot] = Math.round(t * 10) / 10;
    saveJson(STORAGE.CUES, state.cues);
    updateCueButtons();
    showToast(`已打点 Cue ${slot.toUpperCase()} · ${formatTime(entry[slot])}`);
  }

  function jumpToCue(slot) {
    const cues = getCurrentCues();
    if (cues[slot] == null) {
      setCue(slot);
      return;
    }
    seekToSeconds(cues[slot]);
    showToast(`跳转 Cue ${slot.toUpperCase()} · ${formatTime(cues[slot])}`);
  }

  function cueShortPress(slot) {
    const cues = getCurrentCues();
    if (cues[slot] != null) jumpToCue(slot);
    else setCue(slot);
  }

  function jumpToDrop() {
    const dur = getDurationSec();
    if (!state.currentTrack || !(dur > 0)) {
      showToast('请先播放一首舞曲');
      return;
    }
    const now = getCurrentTimeSec();
    const an = state.trackAnalysis;
    const drops = (an && Array.isArray(an.drops) && an.drops.length > 0) ? an.drops : null;

    if (drops) {
      let idx = drops.findIndex((t) => t > now + 8);
      if (idx === -1) idx = 0;
      const target = drops[idx];
      seekToSeconds(target);
      showToast(`波形高潮 ${idx + 1}/${drops.length} · ${formatTime(target)}`);
      return;
    }

    // Smart DJ 串烧 fallback stepping when waveform is still analyzing
    if (dur >= 900) {
      // Long DJ 串烧: skip 50s intro on start, then hop +3.5min per tap to next track drop
      const target = now < 45 ? 52 : (now + 210 < dur - 30 ? now + 210 : 52);
      seekToSeconds(target);
      showToast(`串烧下一段高潮 · ${formatTime(target)}`);
    } else {
      const target = Math.round(dur * 0.28);
      seekToSeconds(target);
      showToast(`高潮直达 · ${formatTime(target)}`);
    }
  }

  function applyPlaybackRate(rate, announce) {
    const opt = SPEED_OPTIONS.find((o) => Math.abs(o.rate - Number(rate)) < 0.001) || SPEED_OPTIONS[2];
    state.prefs.playbackRate = opt.rate;
    saveJson(STORAGE.PREFS, state.prefs);
    try {
      audio.playbackRate = opt.rate;
      audio.preservesPitch = true;
      if ('webkitPreservesPitch' in audio) audio.webkitPreservesPitch = true;
      if ('mozPreservesPitch' in audio) audio.mozPreservesPitch = true;
    } catch (_e) {}
    bridge('setSpeed', opt.rate);
    const lbl = $('speedLabel');
    if (lbl) lbl.textContent = opt.label;
    const btn = $('btnSpeed');
    if (btn) {
      btn.classList.toggle('active', Math.abs(opt.rate - 1) > 0.001);
      btn.title = `DJ 变速：当前 ${opt.label}（${opt.tip}），点击切换`;
    }
    if (announce) {
      const dir = opt.rate === 1 ? '原速' : opt.rate > 1 ? `加速 · ${opt.tip}` : `减速 · ${opt.tip}`;
      showToast(`DJ 变速：${opt.label} ${dir}（保持原音高）`);
    }
  }

  function cycleSpeed() {
    const idx = SPEED_OPTIONS.findIndex((o) => Math.abs(o.rate - state.prefs.playbackRate) < 0.001);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    applyPlaybackRate(next.rate, true);
  }

  function getDurationSec() {
    if (NATIVE) {
      const s = state.nativeLast;
      return s && s.duration > 0 ? s.duration / 1000 : 0;
    }
    return Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
  }

  function getCurrentTimeSec() {
    if (NATIVE) {
      const s = state.nativeLast;
      return s && typeof s.position === 'number' ? s.position / 1000 : 0;
    }
    return Number.isFinite(audio.currentTime) ? audio.currentTime : 0;
  }

  function seekToSeconds(sec) {
    const dur = getDurationSec();
    let target = Math.max(0, Number(sec) || 0);
    if (dur > 0) target = Math.min(target, Math.max(0, dur - 0.3));
    if (NATIVE) {
      bridge('seekTo', Math.round(target * 1000));
      if (state.nativeLast) state.nativeLast.position = target * 1000;
    } else if (Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(target, Math.max(0, audio.duration - 0.2));
    }
    updateProgressUI(target, dur || audio.duration);
    return target;
  }

  function initTurntableScrub() {
    const wrap = $('turntableWrap');
    if (!wrap) return;
    let scrub = null;

    const centerOf = () => {
      const r = wrap.getBoundingClientRect();
      return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    };
    const angleAt = (e, c) => Math.atan2(e.clientY - c.cy, e.clientX - c.cx);

    const paintScrub = () => {
      if (!scrub) return;
      const deg = (scrub.accum * 180) / Math.PI;
      const deltaSec = scrub.target - scrub.startTime;
      $('vinylSpin').style.animation = 'none';
      $('vinylSpin').style.transform = `rotate(${deg.toFixed(2)}deg)`;
      const ico = document.querySelector('#scrubDelta .scrub-ico');
      if (ico) ico.classList.toggle('is-rev', deltaSec < 0);
      const txt = $('scrubDeltaText');
      if (txt) txt.textContent = `${deltaSec >= 0 ? '+' : '-'}${formatTime(Math.abs(deltaSec))}`;
      $('scrubTime').textContent = `${formatTime(scrub.target)} / ${formatTime(scrub.duration)}`;
    };

    wrap.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && typeof e.button === 'number' && e.button !== 0) return;
      const dur = getDurationSec();
      if (!state.currentTrack || !(dur > 0)) {
        if (!state.currentTrack) showToast('请先点歌播放，再搓动唱盘调进度');
        return;
      }
      e.preventDefault();
      try { wrap.setPointerCapture(e.pointerId); } catch (_e) {}
      const c = centerOf();
      const a = angleAt(e, c);
      const start = Math.min(getCurrentTimeSec(), Math.max(0, dur - 0.3));
      scrub = {
        pointerId: e.pointerId,
        startTime: start,
        duration: dur,
        lastAngle: a,
        accum: 0,
        target: start,
        secPerTurn: dur > 1200 ? 90 : 30
      };
      state.isScrubbing = true;
      $('vinylSpin').classList.remove('spinning');
      $('scrubOverlay').classList.remove('hidden');
      paintScrub();
    });

    wrap.addEventListener('pointermove', (e) => {
      if (!scrub) return;
      if (e.pointerId !== undefined && scrub.pointerId !== undefined && e.pointerId !== scrub.pointerId) return;
      e.preventDefault();
      const c = centerOf();
      const a = angleAt(e, c);
      let delta = a - scrub.lastAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      scrub.lastAngle = a;
      scrub.accum += delta;
      const deltaSec = (scrub.accum / (Math.PI * 2)) * scrub.secPerTurn;
      scrub.target = Math.max(0, Math.min(scrub.duration - 0.3, scrub.startTime + deltaSec));
      paintScrub();
    });

    const finish = (e, cancelled) => {
      if (!scrub) return;
      if (e && e.pointerId !== undefined && scrub.pointerId !== undefined && e.pointerId !== scrub.pointerId) return;
      const s = scrub;
      scrub = null;
      state.isScrubbing = false;
      try { wrap.releasePointerCapture(s.pointerId); } catch (_e) {}
      $('scrubOverlay').classList.add('hidden');
      const spin = $('vinylSpin');
      spin.style.animation = '';
      spin.style.transform = '';
      spin.classList.toggle('spinning', state.isPlaying && !cancelled);
      if (cancelled) return;
      const deltaSec = s.target - s.startTime;
      seekToSeconds(s.target);
      const absDelta = Math.abs(deltaSec);
      showToast(`${deltaSec >= 0 ? '顺时针快进' : '逆时针快退'} ${deltaSec >= 0 ? '+' : '-'}${formatTime(absDelta)} · 已跳转至 ${formatTime(s.target)}`);
    };

    wrap.addEventListener('pointerup', (e) => finish(e, false));
    wrap.addEventListener('pointercancel', (e) => finish(e, true));
    wrap.addEventListener('lostpointercapture', (e) => {
      if (scrub) finish(e, false);
    });
  }

  // =========================================================================
  // Playback Engine + MediaSession (Steering Wheel Buttons)
  // =========================================================================
  function syncQueueForTrack(trackObj, options = {}) {
    const id = String(trackObj.id);
    if (options.fromList && Array.isArray(options.list) && options.list.length > 0) {
      state.queue = options.list.map((t) => ({
        id: String(t.id),
        name: t.name,
        category: t.category || '',
        date: t.date || '',
        cover: t.cover || ''
      }));
      state.queueIndex = state.queue.findIndex((t) => t.id === id);
      if (state.queueIndex < 0) state.queueIndex = 0;
      saveJson(STORAGE.QUEUE, state.queue);
      updateQueueBadge();
    } else {
      let idx = state.queue.findIndex((t) => String(t.id) === id);
      if (idx === -1) {
        state.queue.unshift({
          id,
          name: trackObj.name,
          category: trackObj.category || '',
          date: trackObj.date || '',
          cover: trackObj.cover || ''
        });
        idx = 0;
        saveJson(STORAGE.QUEUE, state.queue);
        updateQueueBadge();
      }
      state.queueIndex = idx;
    }
  }

  function playTrackNative(trackObj, options = {}) {
    state.nativeQueueReady = true;
    const queue = state.queue.map((t) => ({
      id: String(t.id),
      name: t.name || '',
      category: t.category || '',
      cover: t.cover || '',
      date: t.date || ''
    }));
    const idx = Math.max(0, state.queue.findIndex((t) => String(t.id) === String(trackObj.id)));
    const autoplay = !options.silentLoad;
    const startMs = Math.max(0, Math.round((Number(options.resumeTime) || 0) * 1000));

    state.currentTrack = {
      id: String(trackObj.id),
      name: trackObj.name || '',
      category: trackObj.category || '',
      date: trackObj.date || '',
      cover: trackObj.cover || ''
    };
    state.isLoadingTrack = autoplay;
    state.isPlaying = false;

    paintNowTrack(state.currentTrack, autoplay ? '正在启动后台播放服务...' : '已就绪 · 点击播放键开始', '320K M4A');
    $('playStatusText').textContent = autoplay ? '正在连接 172Mix 音频流...' : '已就绪 · 点击播放键开始';
    highlightActiveTrackRow(String(trackObj.id));
    updateTransportUI();

    bridge('playQueue', JSON.stringify(queue), idx, autoplay, startMs);
  }

  async function playTrackById(trackObj, options = {}) {
    if (!trackObj || !trackObj.id) return;
    const id = String(trackObj.id);

    syncQueueForTrack(trackObj, options);
    if (NATIVE) {
      playTrackNative(trackObj, options);
      return;
    }

    state.isLoadingTrack = true;
    usingFallbackDirect = false;
    updateTransportUI();
    $('playStatusText').textContent = '正在连接 172Mix 音频流...';
    $('nowTitle').textContent = trackObj.name || '加载中...';
    highlightActiveTrackRow(id);

    try {
      const cachedMeta = state.cacheStatus.cached[id];
      let data;

      if (cachedMeta) {
        // Offline-first: cached file exists -> skip network resolution entirely
        const fav = state.favorites.find((f) => String(f.id) === id) || trackObj;
        data = {
          id,
          name: cachedMeta.name || fav.name || trackObj.name || '离线曲目',
          category: cachedMeta.category || fav.category || trackObj.category || 'DJ舞曲',
          date: (findTrackInfo(id) || {}).date || fav.date || '',
          size: '离线缓存',
          bitrate: '本地缓存',
          cover: cachedMeta.cover || fav.cover || trackObj.cover || '',
          audioUrl: '',
          proxyAudioUrl: `/api/audio?id=${encodeURIComponent(id)}`,
          offline: true
        };
      } else {
        try {
          const res = await fetch(`/api/track?id=${encodeURIComponent(id)}`);
          const json = await res.json();
          if (!res.ok || !json.audioUrl) throw new Error(json.error || '无法解析音频地址');
          data = json;
          data.proxyAudioUrl = `/api/audio?id=${encodeURIComponent(id)}`;
        } catch (detailErr) {
          const fav = state.favorites.find((f) => String(f.id) === id) || trackObj;
          data = {
            id,
            name: fav.name || '离线曲目',
            category: fav.category || 'DJ舞曲',
            date: fav.date || '',
            size: '离线缓存',
            bitrate: '本地缓存',
            cover: fav.cover || '',
            audioUrl: '',
            proxyAudioUrl: `/api/audio?id=${encodeURIComponent(id)}`,
            offline: true,
            offlineFallback: true
          };
        }
      }

      state.currentTrack = data;
      const extraText = data.offline
        ? `已离线缓存 · 本地秒播${data.offlineFallback ? '（离线模式）' : ''}`
        : ([data.size, data.date].filter(Boolean).join(' · ') || '172Mix 高品质音源');
      const coverUrl = paintNowTrack(data, extraText, data.offline ? '本地缓存' : `${data.bitrate || '320K'}`);
      if (data.offline) $('playStatusText').textContent = '离线播放 · 本地缓存秒开';

      addToHistory(data);
      updateMediaSession(data, coverUrl);

      state.pendingResumeTime = Number(options.resumeTime) || 0;

      if (!options.silentLoad) {
        ensureAudioGraph();
        if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      }

      audio.crossOrigin = 'anonymous';
      audio.src = data.proxyAudioUrl;
      audio.load();
      try {
        audio.playbackRate = state.prefs.playbackRate || 1.0;
        audio.preservesPitch = true;
      } catch (_e) {}

      if (!options.silentLoad) {
        await audio.play();
      } else {
        state.isLoadingTrack = false;
        $('playStatusText').textContent = state.pendingResumeTime > 10
          ? `上次听到 ${formatTime(state.pendingResumeTime)} · 点击播放续听`
          : '已就绪 · 点击播放键开始';
        updateTransportUI();
      }
    } catch (err) {
      console.error('Play track failed:', err);
      state.isLoadingTrack = false;
      state.isPlaying = false;
      updateTransportUI();
      $('playStatusText').textContent = `加载失败：${err.message}`;
      showToast('音频加载失败，请重试或切换下一首');
    }
  }

  function addToHistory(track) {
    const id = String(track.id);
    state.history = state.history.filter((t) => String(t.id) !== id);
    state.history.unshift({
      id,
      name: track.name,
      category: track.category || '',
      date: track.date || '',
      cover: track.cover || '',
      playedAt: Date.now()
    });
    if (state.history.length > 100) state.history.pop();
    saveJson(STORAGE.HISTORY, state.history);
  }

  function updateMediaSession(track, coverUrl) {
    if (NATIVE || !('mediaSession' in navigator)) return;
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: track.name,
        artist: track.category || '172Mix DJ',
        album: '172Mix 车机音乐台',
        artwork: [{ src: coverUrl, sizes: '256x256', type: 'image/jpeg' }]
      });
      navigator.mediaSession.setActionHandler('play', () => togglePlayPause(true));
      navigator.mediaSession.setActionHandler('pause', () => togglePlayPause(false));
      navigator.mediaSession.setActionHandler('previoustrack', () => playPrev());
      navigator.mediaSession.setActionHandler('nexttrack', () => playNext());
      navigator.mediaSession.setActionHandler('seekbackward', () => seekBy(-30));
      navigator.mediaSession.setActionHandler('seekforward', () => seekBy(30));
      navigator.mediaSession.setActionHandler('seekto', (d) => {
        if (Number.isFinite(d.seekTime) && audio.duration) {
          audio.currentTime = Math.min(audio.duration, Math.max(0, d.seekTime));
        }
      });
    } catch (_e) {}
  }

  // ---------- Android native state sync ----------
  let nativePollCount = 0;
  function applyNativeState(s, fromPoll) {
    if (!s || typeof s !== 'object') return;
    state.nativeLast = s;
    const id = s.trackId ? String(s.trackId) : '';
    const prevId = state.currentTrack ? String(state.currentTrack.id) : '';
    const trackChanged = Boolean(id) && id !== prevId;

    if (id) {
      state.nativeQueueReady = true;
      if (trackChanged) {
        const base = findTrackInfo(id) || {};
        const isOffline = s.source === 'local' || Boolean(s.cached);
        const track = {
          id,
          name: s.name || base.name || `172Mix #${id}`,
          category: s.category || base.category || 'DJ舞曲',
          cover: s.cover || base.cover || '',
          date: base.date || '',
          offline: isOffline,
          bitrate: isOffline ? '本地缓存' : '320K M4A',
          size: isOffline ? '离线缓存' : ''
        };
        state.currentTrack = track;
        const extra = isOffline ? '已离线缓存 · 本地秒播' : '后台播放服务 · 方向盘长按快进快退';
        const coverUrl = paintNowTrack(track, extra, track.bitrate);
        addToHistory(track);
        updateMediaSession(track, coverUrl);
        highlightActiveTrackRow(id);
      } else if (state.currentTrack && typeof s.source === 'string') {
        const isOffline = s.source === 'local' || Boolean(s.cached);
        state.currentTrack.offline = isOffline;
        $('nowExtra').textContent = isOffline ? '已离线缓存 · 本地秒播' : '后台播放服务 · 方向盘长按快进快退';
        $('qualityBadge').textContent = isOffline ? '本地缓存' : '320K M4A';
        renderNowCacheBadge();
      }
    }

    if (typeof s.index === 'number' && s.index >= 0 && state.queue.length > 0) {
      state.queueIndex = Math.min(state.queue.length - 1, s.index);
    }

    const wasPlaying = state.isPlaying;
    state.isPlaying = Boolean(s.playing);
    state.isLoadingTrack = Boolean(s.loading) && !s.playing;

    if (id || s.queueLength > 0) {
      if (s.loading && !s.playing) {
        $('playStatusText').textContent = s.source === 'local' ? '正在载入本地缓存...' : '正在连接 172Mix 音频流...';
      } else if (s.playing) {
        $('playStatusText').textContent = s.source === 'local'
          ? '离线播放 · 本地缓存秒开'
          : '后台服务播放中 · 切到导航 / 息屏不断播';
      } else if (state.currentTrack) {
        $('playStatusText').textContent = '已暂停 · 后台服务待命';
      }
    }

    if (wasPlaying !== state.isPlaying || trackChanged) updateTransportUI();

    if (typeof s.position === 'number' && typeof s.duration === 'number' && s.duration > 0) {
      updateProgressUI(s.position / 1000, s.duration / 1000);
      if (s.playing && s.position > 5000 && (!fromPoll || ++nativePollCount % 5 === 0)) {
        const now = Date.now();
        if (now - lastResumeSave > 5000 && state.currentTrack) {
          lastResumeSave = now;
          saveJson(STORAGE.RESUME, {
            track: {
              id: state.currentTrack.id,
              name: state.currentTrack.name,
              category: state.currentTrack.category,
              cover: state.currentTrack.cover
            },
            time: Math.floor(s.position / 1000),
            duration: Math.floor(s.duration / 1000),
            savedAt: now
          });
        }
      }
    }
  }

  window.onAndroidPlaybackState = function onAndroidPlaybackState(payload) {
    try {
      const s = typeof payload === 'string' ? JSON.parse(payload) : payload;
      applyNativeState(s, false);
    } catch (err) {
      console.warn('onAndroidPlaybackState parse error', err);
    }
  };

  function pollNativeState() {
    if (!NATIVE) return;
    try {
      const raw = bridge('getState');
      if (!raw) return;
      const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (s && (s.trackId || s.playing || s.queueLength > 0)) applyNativeState(s, true);
    } catch (_e) {}
  }

  function togglePlayPause(forcePlay) {
    if (NATIVE) {
      if (!state.currentTrack) {
        if (state.tracks.length > 0) {
          playTrackById(state.tracks[0], { fromList: true, list: state.tracks });
        } else {
          showToast('请先在右侧选择一首舞曲');
        }
        return;
      }
      const wantPlay = typeof forcePlay === 'boolean' ? forcePlay : !state.isPlaying;
      if (!state.nativeQueueReady && !(state.nativeLast && state.nativeLast.trackId)) {
        playTrackNative(state.currentTrack, { silentLoad: !wantPlay });
        return;
      }
      bridge(wantPlay ? 'resume' : 'pause');
      return;
    }

    if (!state.currentTrack) {
      if (state.tracks.length > 0) {
        playTrackById(state.tracks[0], { fromList: true, list: state.tracks });
      } else {
        showToast('请先在右侧选择一首舞曲');
      }
      return;
    }

    ensureAudioGraph();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const wantPlay = typeof forcePlay === 'boolean' ? forcePlay : audio.paused;
    if (wantPlay) {
      audio.play().catch((err) => {
        showToast('请再次点击播放键启动音频');
        console.warn(err);
      });
    } else {
      audio.pause();
    }
  }

  function seekBy(deltaSec) {
    if (NATIVE) {
      const s = state.nativeLast;
      if (!s || !s.duration) {
        showToast('请先播放曲目');
        return;
      }
      const nextMs = Math.max(0, Math.min(s.duration - 500, (Number(s.position) || 0) + deltaSec * 1000));
      bridge('seekTo', Math.round(nextMs));
      showToast(`${deltaSec > 0 ? '快进' : '快退'} ${Math.abs(deltaSec)} 秒 (${formatTime(nextMs / 1000)})`);
      return;
    }
    if (!audio.duration || !Number.isFinite(audio.duration)) return;
    const next = Math.max(0, Math.min(audio.duration - 1, audio.currentTime + deltaSec));
    audio.currentTime = next;
    showToast(`${deltaSec > 0 ? '快进' : '快退'} ${Math.abs(deltaSec)} 秒 (${formatTime(next)})`);
  }

  function playNext() {
    if (NATIVE && state.nativeQueueReady) {
      bridge('next');
      return;
    }
    if (state.queue.length === 0) {
      if (state.currentTrack && state.currentTrack.next) playTrackById(state.currentTrack.next);
      return;
    }
    if (state.playMode === 'shuffle' && state.queue.length > 1) {
      let nextIdx = state.queueIndex;
      while (nextIdx === state.queueIndex) nextIdx = Math.floor(Math.random() * state.queue.length);
      state.queueIndex = nextIdx;
    } else {
      state.queueIndex = (state.queueIndex + 1) % state.queue.length;
    }
    playTrackById(state.queue[state.queueIndex]);
  }

  function playPrev() {
    if (NATIVE && state.nativeQueueReady) {
      bridge('prev');
      return;
    }
    if (audio.currentTime > 6) {
      audio.currentTime = 0;
      return;
    }
    if (state.queue.length === 0) {
      if (state.currentTrack && state.currentTrack.prev) playTrackById(state.currentTrack.prev);
      return;
    }
    state.queueIndex = (state.queueIndex - 1 + state.queue.length) % state.queue.length;
    playTrackById(state.queue[state.queueIndex]);
  }

  function updateTransportUI() {
    $('iconPlay').classList.toggle('hidden', state.isPlaying || state.isLoadingTrack);
    $('iconPause').classList.toggle('hidden', !state.isPlaying || state.isLoadingTrack);
    $('iconSpin').classList.toggle('hidden', !state.isLoadingTrack);
    $('miniIconPlay').classList.toggle('hidden', state.isPlaying || state.isLoadingTrack);
    $('miniIconPause').classList.toggle('hidden', !state.isPlaying || state.isLoadingTrack);
    const spin = $('vinylSpin');
    if (spin && !state.isScrubbing) spin.classList.toggle('spinning', state.isPlaying);
    $('miniDisc').classList.toggle('spinning', state.isPlaying);
    $('liveDot').classList.toggle('live', state.isPlaying);
    $('btnOpenPlayer').classList.toggle('live', state.isPlaying);
    document.querySelectorAll('.eq-bars').forEach((el) => el.classList.toggle('paused', !state.isPlaying));
    updateVizLoop();
    if (MAC_NATIVE && state.currentTrack) {
      macPost('nowPlaying', {
        title: state.currentTrack.name || '172Mix 车机音乐台',
        artist: state.currentTrack.category || '172Mix DJ',
        playing: state.isPlaying,
        position: getCurrentTimeSec(),
        duration: getDurationSec()
      });
    }
  }

  function updateProgressUI(curr, dur) {
    const safeDur = Number.isFinite(dur) && dur > 0 ? dur : 0;
    const safeCurr = Number.isFinite(curr) && curr >= 0 ? curr : 0;
    const pct = safeDur > 0 ? Math.min(100, (safeCurr / safeDur) * 100) : 0;

    $('timeCurrent').textContent = formatTime(safeCurr);
    $('timeDuration').textContent = formatTime(safeDur);

    if (!state.isSeeking) {
      const seekRange = $('seekRange');
      seekRange.value = Math.round(pct * 10);
      seekRange.style.setProperty('--pct', `${pct}%`);
    }

    const dash = 641;
    $('ringFill').style.strokeDashoffset = String(dash - (dash * pct) / 100);
    const miniFill = $('miniProgressFill');
    if (miniFill) miniFill.style.width = `${pct.toFixed(1)}%`;

    if (state.view === 'player' && Math.abs(pct - lastWavePct) >= 0.4) {
      lastWavePct = pct;
      drawWaveScrubber(pct / 100);
    }
  }

  // Audio Element Event Listeners (Web playback mode)
  audio.addEventListener('loadedmetadata', () => {
    if (state.pendingResumeTime > 5 && state.pendingResumeTime < audio.duration - 10) {
      audio.currentTime = state.pendingResumeTime;
      showToast(`已从上次进度 ${formatTime(state.pendingResumeTime)} 续播`);
      state.pendingResumeTime = 0;
    }
    updateProgressUI(audio.currentTime, audio.duration);
  });

  audio.addEventListener('waiting', () => {
    state.isLoadingTrack = true;
    $('playStatusText').textContent = '正在缓冲音频...';
    updateTransportUI();
  });

  audio.addEventListener('playing', () => {
    state.isLoadingTrack = false;
    state.isPlaying = true;
    try {
      if (Math.abs((audio.playbackRate || 1) - (state.prefs.playbackRate || 1)) > 0.001) {
        audio.playbackRate = state.prefs.playbackRate;
        audio.preservesPitch = true;
      }
    } catch (_e) {}
    $('playStatusText').textContent = (state.currentTrack && state.currentTrack.offline)
      ? '离线播放 · 本地缓存秒开'
      : '正在播放 · 车机高清音频通道';
    updateTransportUI();
    updateMiniBar();
    if ('mediaSession' in navigator && !NATIVE) {
      try { navigator.mediaSession.playbackState = 'playing'; } catch (_e) {}
    }
  });

  audio.addEventListener('pause', () => {
    state.isPlaying = false;
    if (!state.isLoadingTrack) $('playStatusText').textContent = '已暂停';
    updateTransportUI();
    updateMiniBar();
    if ('mediaSession' in navigator && !NATIVE) {
      try { navigator.mediaSession.playbackState = 'paused'; } catch (_e) {}
    }
  });

  let lastResumeSave = 0;
  audio.addEventListener('timeupdate', () => {
    if (!state.isScrubbing) {
      updateProgressUI(audio.currentTime, audio.duration);
      if (state.view === 'library' && state.currentTrack) {
        const miniFill = $('miniProgressFill');
        const dur = audio.duration;
        if (miniFill && Number.isFinite(dur) && dur > 0) {
          miniFill.style.width = `${Math.min(100, (audio.currentTime / dur) * 100).toFixed(1)}%`;
        }
      }
    }
    const now = Date.now();
    if (state.currentTrack && audio.currentTime > 5 && now - lastResumeSave > 5000) {
      lastResumeSave = now;
      saveJson(STORAGE.RESUME, {
        track: {
          id: state.currentTrack.id,
          name: state.currentTrack.name,
          category: state.currentTrack.category,
          cover: state.currentTrack.cover
        },
        time: Math.floor(audio.currentTime),
        duration: Math.floor(audio.duration || 0),
        savedAt: now
      });
    }
  });

  audio.addEventListener('ended', () => {
    if (state.playMode === 'repeat') {
      audio.currentTime = 0;
      audio.play().catch(() => {});
    } else {
      playNext();
    }
  });

  audio.addEventListener('error', () => {
    if (NATIVE) return;
    if (!usingFallbackDirect && state.currentTrack && state.currentTrack.audioUrl) {
      usingFallbackDirect = true;
      audio.crossOrigin = null;
      audio.src = state.currentTrack.audioUrl;
      audio.play().catch(() => {});
      return;
    }
    state.isLoadingTrack = false;
    state.isPlaying = false;
    updateTransportUI();
    $('playStatusText').textContent = (state.currentTrack && state.currentTrack.offline)
      ? '本地缓存不可用，请联网后重试或点击徽章重新缓存'
      : '当前曲目无法播放，尝试下一首';
  });

  // =========================================================================
  // Library Navigation, Fetching & Rendering
  // =========================================================================
  function renderSkeletons(count = 7) {
    $('albumGrid').classList.add('hidden');
    const listEl = $('trackList');
    listEl.classList.remove('hidden');
    listEl.innerHTML = Array.from({ length: count }, () => '<div class="skeleton-row"></div>').join('');
    $('btnLoadMore').classList.add('hidden');
  }

  function buildTrackBadges(track) {
    const badges = [];
    if (track.isHot) badges.push('<span class="tag-badge tag-hot">热播</span>');
    if (track.name && track.name.includes('独家')) badges.push('<span class="tag-badge tag-exclusive">独家</span>');
    if (track.name && track.name.includes('串烧')) badges.push('<span class="tag-badge tag-mix">串烧</span>');
    if (track.category) badges.push(`<span class="tag-badge">${escapeHtml(track.category)}</span>`);
    if (track.listens) badges.push(`<span class="row-date">▶ ${escapeHtml(track.listens)}</span>`);
    if (track.date) badges.push(`<span class="row-date">${escapeHtml(track.date)}</span>`);
    badges.push(cacheBadgeHtml(track.id));
    return badges.join('');
  }

  function renderTrackList(tracks, append = false) {
    $('albumGrid').classList.add('hidden');
    const listEl = $('trackList');
    listEl.classList.remove('hidden');

    if (!append) {
      listEl.innerHTML = '';
      $('listViewport').scrollTop = 0;
    }

    if (!tracks || tracks.length === 0) {
      if (!append) {
        listEl.innerHTML = `
          <div class="empty-state">
            <h3>${state.channel === 'favorites' ? '还没有收藏任何舞曲' : '暂时没有找到相关舞曲'}</h3>
            <p>${state.channel === 'favorites'
              ? '听歌时点击爱心，收藏的曲目会自动在后台离线缓存；开进地库、隧道完全断网也能秒开播放。'
              : '可以换个频道、排序，或点击右上角搜索试试其他关键词。'}</p>
            ${state.channel === 'favorites' && state.subKey === 'fav' ? '<button class="empty-action" id="btnGoHot">去听今日热播</button>' : ''}
          </div>
        `;
        const goHot = $('btnGoHot');
        if (goHot) goHot.onclick = () => selectChannel('charts');
      }
      $('btnLoadMore').classList.add('hidden');
      renderFavCacheBar();
      return;
    }

    const startIdx = append ? listEl.querySelectorAll('.track-row').length : 0;
    const activeId = state.currentTrack ? String(state.currentTrack.id) : '';
    const frag = document.createDocumentFragment();

    tracks.forEach((t, i) => {
      const id = String(t.id);
      const isCurrent = id === activeId;
      const fav = isFav(id);
      const row = document.createElement('div');
      row.className = `track-row${isCurrent ? ' playing' : ''}`;
      row.dataset.id = id;
      row.innerHTML = `
        <div class="row-idx">
          ${isCurrent
            ? `<span class="eq-bars${state.isPlaying ? '' : ' paused'}"><i></i><i></i><i></i></span>`
            : startIdx + i + 1}
        </div>
        <div class="row-main">
          <div class="row-title">${escapeHtml(t.name)}</div>
          <div class="row-meta">${buildTrackBadges(t)}</div>
        </div>
        <div class="row-actions">
          <button class="row-action-btn row-fav-btn${fav ? ' favorited' : ''}" data-id="${id}" title="收藏（自动离线缓存）" aria-label="收藏">
            <svg class="ico-real" viewBox="0 0 24 24" width="23" height="23">
              <path class="heart-body" d="M12 20.6s-7.7-4.7-9.7-9.3C.8 7.8 2.9 4.2 6.8 4.2c2.2 0 3.9 1.2 5.2 2.9 1.3-1.7 3-2.9 5.2-2.9 3.9 0 6 3.6 4.5 7.1-2 4.6-9.7 9.3-9.7 9.3z" fill="none" stroke="url(#icoChrome)" stroke-width="2" stroke-linejoin="round"/>
            </svg>
          </button>
          <button class="row-action-btn row-add-btn" data-id="${id}" title="加入队列" aria-label="加入队列">
            <svg class="ico-real" viewBox="0 0 24 24" width="23" height="23">
              <path d="M12 5v14M5 12h14" fill="none" stroke="url(#icoCyan)" stroke-width="2.6" stroke-linecap="round"/>
            </svg>
          </button>
        </div>
      `;

      row.addEventListener('click', (e) => {
        if (e.target.closest('.cache-badge')) {
          e.stopPropagation();
          retryCacheDownload(e.target.closest('.cache-badge').dataset.cacheId || id);
          return;
        }
        if (e.target.closest('.row-fav-btn')) {
          e.stopPropagation();
          toggleFav(t);
          return;
        }
        if (e.target.closest('.row-add-btn')) {
          e.stopPropagation();
          addToQueue(t);
          return;
        }
        playTrackById(t, { fromList: true, list: state.tracks });
      });

      frag.appendChild(row);
    });

    listEl.appendChild(frag);
    $('btnLoadMore').classList.toggle('hidden', !state.hasNext);
    renderFavCacheBar();
  }

  function renderAlbumGrid(albums, append = false) {
    $('trackList').classList.add('hidden');
    const grid = $('albumGrid');
    grid.classList.remove('hidden');

    if (!append) {
      grid.innerHTML = '';
      $('listViewport').scrollTop = 0;
    }

    const frag = document.createDocumentFragment();
    albums.forEach((alb) => {
      const card = document.createElement('div');
      card.className = 'album-card';
      const cover = alb.cover ? `/api/image?url=${encodeURIComponent(alb.cover)}` : '/icon.svg';
      const previewText = (alb.previewTracks || []).map((t) => t.name).join(' / ') || '点击查看该 DJ 全部作品';
      card.innerHTML = `
        <img class="album-thumb" src="${cover}" alt="${escapeHtml(alb.name)}" loading="lazy" />
        <div class="album-info">
          <div class="album-name">${escapeHtml(alb.name)}</div>
          <div class="album-preview">${escapeHtml(previewText)}</div>
          <div class="album-date">${alb.date ? `更新 ${escapeHtml(alb.date)}` : 'DJ 精选专辑'}</div>
        </div>
      `;
      card.addEventListener('click', () => openAlbumDetail(alb));
      frag.appendChild(card);
    });
    grid.appendChild(frag);
    $('btnLoadMore').classList.toggle('hidden', !state.hasNext);
  }

  function highlightActiveTrackRow(activeId) {
    document.querySelectorAll('#trackList .track-row').forEach((row, idx) => {
      const match = row.dataset.id === String(activeId);
      row.classList.toggle('playing', match);
      const idxEl = row.querySelector('.row-idx');
      if (idxEl) {
        idxEl.innerHTML = match
          ? `<span class="eq-bars${state.isPlaying ? '' : ' paused'}"><i></i><i></i><i></i></span>`
          : String(idx + 1);
      }
    });
  }

  function addToQueue(track) {
    const id = String(track.id);
    if (!state.queue.some((t) => String(t.id) === id)) {
      state.queue.push({
        id,
        name: track.name,
        category: track.category || '',
        date: track.date || '',
        cover: track.cover || ''
      });
      saveJson(STORAGE.QUEUE, state.queue);
      updateQueueBadge();
      showToast('已添加到播放队列末尾');
    } else {
      showToast('该舞曲已在播放队列中');
    }
  }

  function updateQueueBadge() {
    $('queueCount').textContent = String(state.queue.length);
  }

  // Channel & Sub-Chip Management
  function renderSubToolbar() {
    const chipsEl = $('subChips');
    const sortBtn = $('btnSortToggle');
    const playAllBtn = $('btnPlayAll');
    chipsEl.innerHTML = '';

    if (state.channel === 'search') {
      sortBtn.classList.add('hidden');
      playAllBtn.classList.remove('hidden');
      chipsEl.innerHTML = `
        <button class="sub-chip back-chip" id="btnExitSearch">← 返回热播</button>
        <span class="sub-chip active">搜索: ${escapeHtml(state.searchQuery)}</span>
      `;
      $('btnExitSearch').onclick = () => selectChannel('charts');
      renderFavCacheBar();
      return;
    }

    if (state.channel === 'charts') {
      sortBtn.classList.add('hidden');
      playAllBtn.classList.remove('hidden');
      CHART_TABS.forEach((tab) => {
        const b = document.createElement('button');
        b.className = `sub-chip${state.subKey === tab.key ? ' active' : ''}`;
        b.textContent = tab.label;
        b.onclick = () => {
          state.subKey = tab.key;
          renderSubToolbar();
          loadCurrentView(false);
        };
        chipsEl.appendChild(b);
      });
      renderFavCacheBar();
      return;
    }

    if (state.channel === 'albums') {
      sortBtn.classList.add('hidden');
      if (state.activeAlbum) {
        playAllBtn.classList.remove('hidden');
        chipsEl.innerHTML = `
          <button class="sub-chip back-chip" id="btnBackAlbums">← 返回专辑</button>
          <span class="sub-chip active">${escapeHtml(state.activeAlbum.name)}</span>
        `;
        $('btnBackAlbums').onclick = () => {
          state.activeAlbum = null;
          renderSubToolbar();
          loadCurrentView(false);
        };
      } else {
        playAllBtn.classList.add('hidden');
        ALBUM_TABS.forEach((tab) => {
          const b = document.createElement('button');
          b.className = `sub-chip${state.subKey === tab.key ? ' active' : ''}`;
          b.textContent = tab.label;
          b.onclick = () => {
            state.subKey = tab.key;
            renderSubToolbar();
            loadCurrentView(false);
          };
          chipsEl.appendChild(b);
        });
      }
      renderFavCacheBar();
      return;
    }

    if (state.channel === 'favorites') {
      sortBtn.classList.add('hidden');
      playAllBtn.classList.remove('hidden');
      const tabs = [
        { key: 'fav', label: `我的收藏 (${state.favorites.length})` },
        { key: 'hist', label: `最近播放 (${state.history.length})` }
      ];
      tabs.forEach((tab) => {
        const b = document.createElement('button');
        b.className = `sub-chip${state.subKey === tab.key ? ' active' : ''}`;
        b.textContent = tab.label;
        b.onclick = () => {
          state.subKey = tab.key;
          renderSubToolbar();
          loadCurrentView(false);
        };
        chipsEl.appendChild(b);
      });
      renderFavCacheBar();
      return;
    }

    const genre = state.genres.find((g) => g.slug === state.channel);
    playAllBtn.classList.remove('hidden');
    if (state.channel === 'sole') {
      sortBtn.classList.add('hidden');
    } else {
      sortBtn.classList.remove('hidden');
      sortBtn.textContent = SORT_OPTIONS[state.sortIndex].label;
    }

    const subs = (genre && genre.subs) || [{ slug: state.channel, name: '全部' }];
    subs.forEach((sub) => {
      const b = document.createElement('button');
      b.className = `sub-chip${state.subKey === sub.slug ? ' active' : ''}`;
      b.textContent = sub.name;
      b.onclick = () => {
        state.subKey = sub.slug;
        renderSubToolbar();
        loadCurrentView(false);
      };
      chipsEl.appendChild(b);
    });
    renderFavCacheBar();
  }

  async function selectChannel(channel) {
    state.channel = channel;
    state.page = 1;
    state.activeAlbum = null;

    document.querySelectorAll('.channel-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.channel === channel);
    });
    const favPill = $('btnFavChannel');
    if (favPill) favPill.classList.toggle('active', channel === 'favorites');

    if (channel === 'charts') state.subKey = 'day';
    else if (channel === 'albums') state.subKey = 'hot';
    else if (channel === 'favorites') state.subKey = 'fav';
    else state.subKey = channel;

    renderSubToolbar();
    await loadCurrentView(false);
  }

  async function openAlbumDetail(album) {
    state.activeAlbum = album;
    state.page = 1;
    renderSubToolbar();
    await loadCurrentView(false);
  }

  async function loadCurrentView(append = false) {
    if (state.loadingList) return;
    state.loadingList = true;
    const loadMoreBtn = $('btnLoadMore');

    if (append) {
      state.page += 1;
      loadMoreBtn.disabled = true;
      loadMoreBtn.textContent = '加载中...';
    } else {
      state.page = 1;
      if (state.channel !== 'favorites') renderSkeletons();
    }

    try {
      if (state.channel === 'favorites') {
        const list = state.subKey === 'hist' ? state.history : state.favorites;
        state.tracks = list.slice();
        state.hasNext = false;
        renderTrackList(state.tracks, false);
        return;
      }

      if (state.channel === 'charts') {
        const res = await fetch(`/api/charts?type=${encodeURIComponent(state.subKey)}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        state.tracks = data.tracks || [];
        state.hasNext = false;
        renderTrackList(state.tracks, false);
        return;
      }

      if (state.channel === 'albums' && !state.activeAlbum) {
        const res = await fetch(`/api/albums?order=${encodeURIComponent(state.subKey)}&page=${state.page}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const batch = data.albums || [];
        state.albums = append ? state.albums.concat(batch) : batch;
        state.hasNext = Boolean(data.hasNext);
        renderAlbumGrid(batch, append);
        return;
      }

      if (state.channel === 'albums' && state.activeAlbum) {
        const res = await fetch(`/api/album?id=${encodeURIComponent(state.activeAlbum.id)}&page=${state.page}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const batch = data.tracks || [];
        state.tracks = append ? state.tracks.concat(batch) : batch;
        state.hasNext = Boolean(data.hasNext);
        renderTrackList(batch, append);
        return;
      }

      if (state.channel === 'search') {
        const res = await fetch(`/api/search?q=${encodeURIComponent(state.searchQuery)}&page=${state.page}`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const batch = data.tracks || [];
        state.tracks = append ? state.tracks.concat(batch) : batch;
        state.hasNext = Boolean(data.hasNext);
        renderTrackList(batch, append);
        return;
      }

      const sort = SORT_OPTIONS[state.sortIndex].key;
      const res = await fetch(`/api/genre?slug=${encodeURIComponent(state.subKey)}&sort=${sort}&page=${state.page}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
      const batch = data.tracks || [];
      state.tracks = append ? state.tracks.concat(batch) : batch;
      state.hasNext = Boolean(data.hasNext);
      renderTrackList(batch, append);
    } catch (err) {
      console.error('Load view error:', err);
      if (state.channel !== 'favorites') {
        const reason = err && err.message ? String(err.message) : '连接失败';
        showToast('曲库连接异常：' + reason);
        const listEl = $('trackList');
        listEl.innerHTML = `
          <div class="empty-state">
            <h3>网络不可用</h3>
            <p>当前无法连接 172Mix 在线曲库（${escapeHtml(reason)}）。你收藏并已离线缓存的曲目仍可正常播放。</p>
            <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
              <button class="empty-action" id="btnRetryView">重试加载</button>
              <button class="empty-action" id="btnGoFavOffline">打开我的收藏</button>
            </div>
          </div>
        `;
        const retryBtn = $('btnRetryView');
        if (retryBtn) retryBtn.onclick = () => loadCurrentView(false);
        const goFav = $('btnGoFavOffline');
        if (goFav) goFav.onclick = () => selectChannel('favorites');
      } else {
        showToast('读取本地收藏异常');
      }
    } finally {
      state.loadingList = false;
      loadMoreBtn.disabled = false;
      loadMoreBtn.textContent = '加载更多舞曲';
    }
  }

  // =========================================================================
  // Search, Queue, EQ, Clock, WakeLock & Fullscreen
  // =========================================================================
  function runSearch(query) {
    const q = String(query || '').trim();
    if (!q) return;
    state.searchQuery = q;
    state.recentSearches = [q, ...state.recentSearches.filter((x) => x !== q)].slice(0, 10);
    saveJson(STORAGE.SEARCHES, state.recentSearches);
    closeModal('searchModal');

    state.channel = 'search';
    document.querySelectorAll('.channel-btn').forEach((b) => b.classList.remove('active'));
    const fp = $('btnFavChannel');
    if (fp) fp.classList.remove('active');
    renderSubToolbar();
    loadCurrentView(false);
  }

  function renderRecentSearches() {
    const sec = $('recentSearchSection');
    const wrap = $('recentSearchChips');
    if (state.recentSearches.length === 0) {
      sec.classList.add('hidden');
      return;
    }
    sec.classList.remove('hidden');
    wrap.innerHTML = '';
    state.recentSearches.forEach((q) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hot-chip';
      btn.textContent = q;
      btn.onclick = () => runSearch(q);
      wrap.appendChild(btn);
    });
  }

  function renderQueueModal() {
    const list = state.queueTab === 'history' ? state.history : state.queue;
    const wrap = $('queueList');
    wrap.innerHTML = '';

    document.querySelectorAll('.qtab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.qtab === state.queueTab);
    });

    if (list.length === 0) {
      wrap.innerHTML = `<div class="empty-state"><h3>${state.queueTab === 'history' ? '暂无播放记录' : '播放队列为空'}</h3></div>`;
      return;
    }

    const activeId = state.currentTrack ? String(state.currentTrack.id) : '';
    list.forEach((t, idx) => {
      const row = document.createElement('div');
      const isCur = String(t.id) === activeId;
      row.className = `track-row${isCur ? ' playing' : ''}`;
      row.dataset.id = String(t.id);
      row.innerHTML = `
        <div class="row-idx">${idx + 1}</div>
        <div class="row-main">
          <div class="row-title">${escapeHtml(t.name)}</div>
          <div class="row-meta">${t.category ? `<span class="tag-badge">${escapeHtml(t.category)}</span>` : ''}${cacheBadgeHtml(t.id)}</div>
        </div>
      `;
      row.onclick = (e) => {
        if (e.target.closest('.cache-badge')) {
          e.stopPropagation();
          retryCacheDownload(t.id);
          return;
        }
        if (state.queueTab === 'queue') {
          state.queueIndex = idx;
          playTrackById(t);
        } else {
          playTrackById(t, { fromList: true, list: state.history });
        }
        closeModal('queueModal');
      };
      wrap.appendChild(row);
    });
  }

  function openModal(id) {
    $(id).classList.remove('hidden');
    if (id === 'searchModal') {
      renderRecentSearches();
      setTimeout(() => $('searchInput').focus(), 80);
    } else if (id === 'queueModal') {
      renderQueueModal();
    } else if (id === 'themeModal') {
      renderThemeModalUI();
    } else if (id === 'eqModal') {
      applyEqGains(state.prefs.eqGains, state.prefs.eqPreset, state.prefs.bassBoost, state.prefs.virtualizer);
    }
  }

  function closeModal(id) {
    $(id).classList.add('hidden');
  }

  function applyVolume(vol) {
    const clamped = Math.max(0, Math.min(100, Number(vol) || 0));
    state.prefs.volume = clamped;
    saveJson(STORAGE.PREFS, state.prefs);
    audio.volume = clamped / 100;
    if (NATIVE) bridge('setVolume', clamped);
    const slider = $('volumeRange');
    slider.value = clamped;
    slider.style.setProperty('--pct', `${clamped}%`);
  }

  function updateClock() {
    const d = new Date();
    const hh = String(d.getHours()).padStart(2, '0');
    const mm = String(d.getMinutes()).padStart(2, '0');
    $('clusterClock').textContent = `${hh}:${mm}`;
  }

  async function toggleWakeLock() {
    const btn = $('btnWakeLock');
    if (NATIVE) {
      state.nativeKeepOn = !state.nativeKeepOn;
      bridge('setKeepScreenOn', state.nativeKeepOn);
      btn.textContent = state.nativeKeepOn ? '已开启' : '已关闭';
      btn.classList.toggle('on', state.nativeKeepOn);
      showToast(state.nativeKeepOn ? '已开启屏幕常亮' : '已关闭屏幕常亮');
      return;
    }
    if (state.wakeLock) {
      try { await state.wakeLock.release(); } catch (_e) {}
      state.wakeLock = null;
      btn.textContent = '已关闭';
      btn.classList.remove('on');
      showToast('已关闭屏幕常亮');
      return;
    }
    if (!('wakeLock' in navigator)) {
      showToast('当前浏览器不支持 WakeLock，可在车机系统设置常亮');
      return;
    }
    try {
      state.wakeLock = await navigator.wakeLock.request('screen');
      btn.textContent = '已开启';
      btn.classList.add('on');
      showToast('已开启行驶屏幕常亮');
      state.wakeLock.addEventListener('release', () => {
        state.wakeLock = null;
        btn.textContent = '已关闭';
        btn.classList.remove('on');
      });
    } catch (_e) {
      showToast('屏幕常亮开启失败');
    }
  }

  function setSleepTimer(minutes) {
    clearTimeout(state.sleepTimerId);
    state.sleepTimerId = null;
    state.sleepEndAt = 0;

    document.querySelectorAll('#sleepTimerPills .mini-pill').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.min) === minutes);
    });

    if (minutes > 0) {
      state.sleepEndAt = Date.now() + minutes * 60 * 1000;
      state.sleepTimerId = setTimeout(() => {
        if (NATIVE) bridge('pause'); else audio.pause();
        setSleepTimer(0);
        showToast('定时关闭已触发，音乐已暂停');
      }, minutes * 60 * 1000);
      showToast(`已设置 ${minutes} 分钟后自动暂停`);
    } else {
      showToast('已取消定时关闭');
    }
  }

  // =========================================================================
  // Wire UI Events
  // =========================================================================
  function bindCueButton(btn, slot) {
    let lpTimer = null;
    let longFired = false;
    const cancel = () => { if (lpTimer) { clearTimeout(lpTimer); lpTimer = null; } };
    btn.addEventListener('pointerdown', () => {
      longFired = false;
      cancel();
      lpTimer = setTimeout(() => {
        longFired = true;
        setCue(slot);
      }, 650);
    });
    btn.addEventListener('pointerleave', cancel);
    btn.addEventListener('pointercancel', cancel);
    btn.addEventListener('click', () => {
      cancel();
      if (longFired) {
        longFired = false;
        return;
      }
      cueShortPress(slot);
    });
  }

  function bindEvents() {
    // Channels + prominent Favorites pill
    $('channelBar').addEventListener('click', (e) => {
      const btn = e.target.closest('.channel-btn');
      if (btn) selectChannel(btn.dataset.channel);
    });
    $('btnFavChannel').addEventListener('click', () => {
      if (state.view !== 'library') closePlayerView();
      selectChannel('favorites');
    });

    // View switching
    $('btnOpenPlayer').addEventListener('click', openPlayerView);
    $('miniOpenBtn').addEventListener('click', openPlayerView);
    $('miniExpandBtn').addEventListener('click', openPlayerView);
    $('btnBackLibrary').addEventListener('click', closePlayerView);

    // Mini bar transport (short press = skip, long press = continuous seek)
    $('miniPlay').addEventListener('click', (e) => { e.stopPropagation(); togglePlayPause(); });
    bindStepOrLongSeek($('miniPrev'), -1);
    bindStepOrLongSeek($('miniNext'), 1);

    // Player transport (short press = skip, long press = continuous seek)
    $('btnPlayPause').addEventListener('click', () => togglePlayPause());
    bindStepOrLongSeek($('btnNext'), 1);
    bindStepOrLongSeek($('btnPrev'), -1);
    $('btnRew').addEventListener('click', () => seekBy(-30));
    $('btnFwd').addEventListener('click', () => seekBy(30));

    // Immersive Drawer Toggle & Quick Dim
    const btnImm = $('btnStageImmersive');
    if (btnImm) btnImm.addEventListener('click', () => applyPlayerImmersive(!state.prefs.playerImmersive, true));
    const btnHandle = $('btnDrawerHandle');
    if (btnHandle) btnHandle.addEventListener('click', () => applyPlayerImmersive(!state.prefs.playerImmersive, false));
    const btnQuickDim = $('btnQuickDim');
    if (btnQuickDim) btnQuickDim.addEventListener('click', (e) => { e.stopPropagation(); setTimeout(() => enterIdleDim(true), 60); });
    const btnStageDim = $('btnStageDim');
    if (btnStageDim) btnStageDim.addEventListener('click', (e) => { e.stopPropagation(); setTimeout(() => enterIdleDim(true), 60); });

    // Idle Dim Settings inside EQ/Settings Modal
    const dimPills = $('idleDimSecPills');
    if (dimPills) {
      dimPills.addEventListener('click', (e) => {
        const pill = e.target.closest('.mini-pill');
        if (!pill) return;
        const sec = Number(pill.dataset.sec) || 0;
        state.prefs.idleDimSec = sec;
        saveJson(STORAGE.PREFS, state.prefs);
        renderIdleDimSettingsUI();
        scheduleIdleDimTimer();
        showToast(sec > 0 ? `无操作 ${sec >= 60 ? `${sec / 60} 分钟` : `${sec} 秒`} 后自动降亮护眼` : '已关闭无操作自动降亮');
      });
    }
    const dimRange = $('idleDimLevelRange');
    if (dimRange) {
      dimRange.addEventListener('input', (e) => {
        state.prefs.idleDimLevel = Math.max(10, Math.min(85, Number(e.target.value) || 35));
        saveJson(STORAGE.PREFS, state.prefs);
        renderIdleDimSettingsUI();
      });
    }
    const previewDimBtn = $('btnPreviewDim');
    if (previewDimBtn) {
      previewDimBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        closeModal('eqModal');
        setTimeout(() => enterIdleDim(true), 80);
      });
    }
    $('btnNowFav').addEventListener('click', () => {
      if (state.currentTrack) toggleFav(state.currentTrack);
      else showToast('请先播放一首舞曲再收藏');
    });
    $('nowCacheBadge').addEventListener('click', (e) => {
      e.stopPropagation();
      const id = $('nowCacheBadge').dataset.cacheId;
      if (id) retryCacheDownload(id);
    });

    // Stage shortcuts
    $('btnStageEq').addEventListener('click', () => openModal('eqModal'));
    $('btnStageTheme').addEventListener('click', () => openModal('themeModal'));

    // DJ toolbar & 4-style visualizer switcher
    $('btnSpeed').addEventListener('click', cycleSpeed);
    $('btnDrop').addEventListener('click', jumpToDrop);
    bindCueButton($('btnCueA'), 'a');
    bindCueButton($('btnCueB'), 'b');
    const btnVizStyle = $('btnVizStyle');
    if (btnVizStyle) {
      btnVizStyle.addEventListener('click', (e) => {
        e.stopPropagation();
        cycleVizStyle();
      });
    }
    const specStrip = $('spectrumStrip');
    if (specStrip) {
      specStrip.addEventListener('click', () => cycleVizStyle());
    }

    // Seek Bar
    const seekRange = $('seekRange');
    seekRange.addEventListener('pointerdown', () => { state.isSeeking = true; });
    seekRange.addEventListener('input', () => {
      const pct = Number(seekRange.value) / 10;
      seekRange.style.setProperty('--pct', `${pct}%`);
      drawWaveScrubber(pct / 100);
      const dur = getDurationSec();
      if (dur) $('timeCurrent').textContent = formatTime((dur * pct) / 100);
    });
    const commitSeek = () => {
      if (!state.isSeeking) return;
      state.isSeeking = false;
      const pct = Number(seekRange.value) / 1000;
      const dur = getDurationSec();
      if (dur > 0) seekToSeconds(dur * pct);
    };
    seekRange.addEventListener('change', commitSeek);
    seekRange.addEventListener('pointerup', commitSeek);

    // Loop / play mode
    $('btnMode').addEventListener('click', () => {
      const order = ['list', 'repeat', 'shuffle'];
      const labels = { list: '顺序', repeat: '单曲', shuffle: '随机' };
      const next = order[(order.indexOf(state.playMode) + 1) % order.length];
      state.playMode = next;
      $('modeLabel').textContent = labels[next];
      updateModeIcon(next);
      $('btnMode').classList.toggle('active', next !== 'list');
      bridge('setMode', next);
      showToast(`循环模式：${labels[next]}播放`);
    });

    // Volume & Mute
    $('volumeRange').addEventListener('input', (e) => {
      audio.muted = false;
      state.nativeMuted = false;
      applyVolume(e.target.value);
    });
    $('btnMute').addEventListener('click', () => {
      if (NATIVE) {
        state.nativeMuted = !state.nativeMuted;
        bridge('setMuted', state.nativeMuted);
        showToast(state.nativeMuted ? '已静音' : '已恢复音量');
        return;
      }
      audio.muted = !audio.muted;
      showToast(audio.muted ? '已静音' : '已恢复音量');
    });

    // Sort & Play All & Load More
    $('btnSortToggle').addEventListener('click', () => {
      state.sortIndex = (state.sortIndex + 1) % SORT_OPTIONS.length;
      $('btnSortToggle').textContent = SORT_OPTIONS[state.sortIndex].label;
      loadCurrentView(false);
    });
    $('btnPlayAll').addEventListener('click', () => {
      if (state.tracks.length === 0) return;
      playTrackById(state.tracks[0], { fromList: true, list: state.tracks });
      showToast(`已开始连播全部 ${state.tracks.length} 首舞曲`);
    });
    $('btnLoadMore').addEventListener('click', () => loadCurrentView(true));

    // Favorites offline cache toolbar
    $('btnCacheAll').addEventListener('click', cacheAllFavorites);
    $('btnClearCache').addEventListener('click', clearAllCache);

    // Top Action Keys
    $('btnSearch').addEventListener('click', () => openModal('searchModal'));
    $('btnEq').addEventListener('click', () => openModal('eqModal'));
    $('btnQueue').addEventListener('click', () => openModal('queueModal'));
    $('btnTheme').addEventListener('click', () => openModal('themeModal'));
    $('btnFullscreen').addEventListener('click', () => {
      if (!document.fullscreenElement) {
        if (document.documentElement.requestFullscreen) {
          Promise.resolve(document.documentElement.requestFullscreen()).catch(() => {});
        }
        showToast('已进入全屏车机模式');
      } else if (document.exitFullscreen) {
        Promise.resolve(document.exitFullscreen()).catch(() => {});
      }
    });

    // Theme & Background Studio
    $('themeGrid').addEventListener('click', (e) => {
      const card = e.target.closest('.theme-card');
      if (!card) return;
      const key = card.dataset.themeOpt;
      if (!THEMES[key]) return;
      applyTheme(key);
      showToast(`已切换主题：${THEMES[key].name}`);
    });
    $('bgPresetGrid').addEventListener('click', (e) => {
      const card = e.target.closest('.bg-card');
      if (!card) return;
      selectBgPreset(card.dataset.bgOpt);
    });
    $('bgUploadBtn').addEventListener('click', pickLocalWallpaper);
    $('bgFileInput').addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file) handleBgFile(file);
      e.target.value = '';
    });
    $('btnApplyBgUrl').addEventListener('click', applyBgUrl);
    $('bgUrlInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyBgUrl();
      }
    });
    $('btnClearCustomBg').addEventListener('click', clearCustomWallpaper);
    const onAdjustInput = () => {
      state.prefs.bgBlur = Number($('bgBlurRange').value);
      state.prefs.bgDim = Number($('bgDimRange').value);
      saveJson(STORAGE.PREFS, state.prefs);
      applyBgAdjust();
    };
    $('bgBlurRange').addEventListener('input', onAdjustInput);
    $('bgDimRange').addEventListener('input', onAdjustInput);

    // Modals close
    document.querySelectorAll('.sheet-close').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) closeModal(bg.id);
      });
    });

    // Search form & hot chips
    $('searchForm').addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch($('searchInput').value);
    });
    $('hotSearchChips').addEventListener('click', (e) => {
      const chip = e.target.closest('.hot-chip');
      if (chip) runSearch(chip.dataset.q);
    });
    $('btnClearRecentSearch').addEventListener('click', () => {
      state.recentSearches = [];
      saveJson(STORAGE.SEARCHES, []);
      renderRecentSearches();
    });

    // EQ Presets (10) & Sliders & BassBoost/Virtualizer
    $('eqPresets').addEventListener('click', (e) => {
      const btn = e.target.closest('.preset-btn');
      if (!btn) return;
      const key = btn.dataset.preset;
      const preset = EQ_PRESETS[key];
      if (preset) {
        applyEqGains(preset.gains, key, preset.bass, preset.virt);
        showToast(`音效切换：${preset.name}`);
      }
    });
    $('eqBands').addEventListener('input', (e) => {
      const sl = e.target.closest('.eq-slider');
      if (!sl) return;
      const idx = Number(sl.dataset.band);
      const gains = state.prefs.eqGains.slice();
      gains[idx] = Number(sl.value);
      applyEqGains(gains, 'custom', state.prefs.bassBoost, state.prefs.virtualizer);
    });
    $('bassBoostRange').addEventListener('input', (e) => {
      applyEqGains(state.prefs.eqGains, 'custom', Number(e.target.value), state.prefs.virtualizer);
    });
    $('virtualizerRange').addEventListener('input', (e) => {
      applyEqGains(state.prefs.eqGains, 'custom', state.prefs.bassBoost, Number(e.target.value));
    });

    // WakeLock & Sleep Timer
    $('btnWakeLock').addEventListener('click', toggleWakeLock);
    $('sleepTimerPills').addEventListener('click', (e) => {
      const pill = e.target.closest('.mini-pill');
      if (pill) setSleepTimer(Number(pill.dataset.min));
    });

    // Queue Modal Tabs & Clear
    document.querySelectorAll('.qtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.queueTab = btn.dataset.qtab;
        renderQueueModal();
      });
    });
    $('btnClearQueue').addEventListener('click', () => {
      state.queue = [];
      state.queueIndex = -1;
      saveJson(STORAGE.QUEUE, []);
      updateQueueBadge();
      renderQueueModal();
      showToast('已清空播放队列');
    });

    // Steering wheel / hardware media keys via keyboard (Web / Mac mode — supports long-press seek!)
    let keyHoldTimer = null;
    let keyRepeatTimer = null;
    let keyLongFired = false;
    let keyHoldCode = '';
    const clearKeyHold = () => {
      if (keyHoldTimer) { clearTimeout(keyHoldTimer); keyHoldTimer = null; }
      if (keyRepeatTimer) { clearInterval(keyRepeatTimer); keyRepeatTimer = null; }
      keyHoldCode = '';
    };
    const triggerKeyboardSeek = (dir) => {
      const dur = getDurationSec();
      const cur = getCurrentTimeSec();
      if (!(dur > 0)) return;
      const target = Math.max(0, Math.min(dur - 0.5, cur + dir * 10));
      seekToSeconds(target);
      showHwSeekHud(dir, 10, target, dur);
    };
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (e.code === 'Space' || e.key === 'MediaPlayPause') {
        e.preventDefault();
        if (!e.repeat) togglePlayPause();
      } else if (e.key === 'MediaTrackNext' || e.key === 'MediaTrackPrevious') {
        e.preventDefault();
        const dir = e.key === 'MediaTrackNext' ? 1 : -1;
        if (e.repeat) {
          if (!keyLongFired) {
            clearKeyHold();
            keyLongFired = true;
            triggerKeyboardSeek(dir);
            keyRepeatTimer = setInterval(() => triggerKeyboardSeek(dir), 350);
          }
          return;
        }
        clearKeyHold();
        keyHoldCode = e.key;
        keyLongFired = false;
        keyHoldTimer = setTimeout(() => {
          keyLongFired = true;
          triggerKeyboardSeek(dir);
          keyRepeatTimer = setInterval(() => triggerKeyboardSeek(dir), 350);
        }, 450);
      } else if (e.ctrlKey && e.key === 'ArrowRight') {
        playNext();
      } else if (e.ctrlKey && e.key === 'ArrowLeft') {
        playPrev();
      } else if (e.key === 'ArrowRight') {
        triggerKeyboardSeek(1);
      } else if (e.key === 'ArrowLeft') {
        triggerKeyboardSeek(-1);
      } else if (e.key === 'i' || e.key === 'I') {
        if (state.view === 'player') applyPlayerImmersive(!state.prefs.playerImmersive, true);
      } else if (e.key === 'Escape') {
        if (state.view === 'player') closePlayerView();
      }
    });
    window.addEventListener('keyup', (e) => {
      if (e.key === 'MediaTrackNext' || e.key === 'MediaTrackPrevious') {
        const dir = e.key === 'MediaTrackNext' ? 1 : -1;
        const wasLong = keyLongFired;
        clearKeyHold();
        keyLongFired = false;
        if (!wasLong) {
          if (dir > 0) playNext();
          else playPrev();
        }
      }
    });

    // Native Intel Mac Remote Control Bridge (MPRemoteCommandCenter / Menu Bar)
    window.__172MixMacControl = {
      togglePlay: () => togglePlayPause(),
      play: () => togglePlayPause(true),
      pause: () => togglePlayPause(false),
      next: () => playNext(),
      prev: () => playPrev(),
      seekDelta: (sec) => {
        const dur = getDurationSec();
        const cur = getCurrentTimeSec();
        if (!(dur > 0)) return;
        const target = Math.max(0, Math.min(dur - 0.5, cur + sec));
        seekToSeconds(target);
        showHwSeekHud(sec >= 0 ? 1 : -1, Math.abs(sec), target, dur);
      },
      seekTo: (sec) => seekToSeconds(sec),
      toggleImmersive: () => {
        if (state.view !== 'player') openPlayerView();
        applyPlayerImmersive(!state.prefs.playerImmersive, true);
      },
      dimNow: () => enterIdleDim(true),
      openPlayer: () => openPlayerView(),
      openSettings: () => openModal('eqModal'),
      openTheme: () => openModal('themeModal'),
      setFullscreenState: (isFs) => {
        document.documentElement.dataset.fullscreen = isFs ? 'true' : 'false';
      }
    };

    window.addEventListener('online', () => refreshCacheStatus());

    initTurntableScrub();
    initPlayerSwipeDown();
  }

  // =========================================================================
  // Boot
  // =========================================================================
  async function init() {
    if (MAC_NATIVE) {
      document.documentElement.dataset.platform = 'macos';
    }
    applyCutoutSimIfRequested();
    bindBackgroundImageEvents();
    applyTheme(state.prefs.theme || 'neon-rain');
    applyVizStyle(state.prefs.vizStyle || 'mirror-bars', false);
    applyPlayerImmersive(state.prefs.playerImmersive !== false, false);
    updateModeIcon(state.playMode || 'list');
    applyBackground();
    applyVolume(state.prefs.volume != null ? state.prefs.volume : 85);
    applyEqGains(state.prefs.eqGains, state.prefs.eqPreset || 'sub-bass', state.prefs.bassBoost, state.prefs.virtualizer);
    applyPlaybackRate(state.prefs.playbackRate || 1.0, false);
    updateQueueBadge();
    updateFavPill();
    updateCueButtons();
    updateMiniBar();
    updateClock();
    setInterval(updateClock, 15000);
    bindEvents();
    initIdleDimListeners();
    rebuildSpectrumGradients();
    setView('library');
    window.__172MIX_BOOTED = true;

    if ('serviceWorker' in navigator && !NATIVE) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const bootTasks = [syncFavoritesFromBackend(), refreshCacheStatus()];

    try {
      const res = await fetch('/api/genres');
      const data = await res.json();
      state.genres = data.genres || [];
      state.lanUrls = data.lanUrls || [];
      if (NATIVE || data.native) {
        $('lanUrlText').textContent = `APK 内置车机服务 127.0.0.1:${data.port || 17280} · 含离线缓存`;
      } else {
        $('lanUrlText').textContent = state.lanUrls.length > 0
          ? state.lanUrls.join('  /  ')
          : `http://本机IP:${data.port || 3172}`;
      }
    } catch (_e) {}

    await Promise.all(bootTasks.map((p) => Promise.resolve(p).catch(() => {})));

    await selectChannel('charts');
    renderThemeModalUI();
    updateFavPill();

    if (NATIVE) {
      setInterval(pollNativeState, 1000);
      try {
        const raw = bridge('getState');
        if (raw) {
          const s = typeof raw === 'string' ? JSON.parse(raw) : raw;
          if (s && (s.trackId || s.playing)) applyNativeState(s, true);
        }
      } catch (_e) {}
    }

    const resume = loadJson(STORAGE.RESUME, null);
    if (resume && resume.track && resume.track.id && !(NATIVE && state.nativeLast && state.nativeLast.trackId)) {
      playTrackById(resume.track, { silentLoad: true, resumeTime: resume.time || 0 });
    }

    if (!NATIVE) refreshCacheStatus();
  }

  init();
})();
