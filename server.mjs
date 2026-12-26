import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { Readable } from 'node:stream';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');
const PORT = Number(process.env.PORT || 3172);
const HOST = process.env.HOST || '0.0.0.0';
const CACHE_DIR = process.env.CACHE_DIR ? path.resolve(process.env.CACHE_DIR) : path.join(__dirname, 'cache');
const AUDIO_DIR = path.join(CACHE_DIR, 'audio');
const DROPS_DIR = path.join(CACHE_DIR, 'drops');
const INDEX_FILE = path.join(CACHE_DIR, 'index.json');
const FAVORITES_FILE = path.join(CACHE_DIR, 'favorites.json');
const CUSTOM_BG_FILE = path.join(CACHE_DIR, 'custom_bg.jpg');
fs.mkdirSync(AUDIO_DIR, { recursive: true });
fs.mkdirSync(DROPS_DIR, { recursive: true });

const UPSTREAM = 'https://www.172mix.com';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

// Simple TTL cache to keep car browsing snappy and gentle on upstream
const cache = new Map();
function getCache(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.exp) {
    cache.delete(key);
    return null;
  }
  return hit.val;
}
function setCache(key, val, ttlMs = 5 * 60 * 1000) {
  if (cache.size > 400) {
    const firstKey = cache.keys().next().value;
    cache.delete(firstKey);
  }
  cache.set(key, { val, exp: Date.now() + ttlMs });
}

function decodeHtml(str = '') {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function absUrl(u = '') {
  if (!u) return '';
  if (u.startsWith('http://') || u.startsWith('https://')) return u;
  if (u.startsWith('//')) return 'https:' + u;
  return UPSTREAM + (u.startsWith('/') ? u : '/' + u);
}

// Curated genre catalog matching 172mix.com navigation
const GENRE_TREE = [
  {
    slug: 'cswq',
    name: '串烧舞曲',
    subs: [
      { slug: 'cswq', name: '全部串烧' },
      { slug: 'zwcs', name: '中文串烧' },
      { slug: 'ywcs', name: '英文串烧' },
      { slug: 'zycs', name: '中英串烧' },
      { slug: 'jpcs', name: '精品串烧' },
      { slug: 'slcs', name: '实录串烧' },
      { slug: 'jbcs', name: '酒吧串烧' }
    ]
  },
  {
    slug: 'sole',
    name: '独家舞曲',
    isRank: true,
    subs: [
      { slug: 'sole', name: '全部独家', isRank: true }
    ]
  },
  {
    slug: 'ygzq',
    name: '越鼓专区',
    subs: [
      { slug: 'ygzq', name: '全部越鼓' },
      { slug: 'LakHouse', name: 'Lak House' },
      { slug: 'prod', name: 'PRODUCER VN' },
      { slug: 'zwyng', name: '中文越南鼓' }
    ]
  },
  {
    slug: 'zwwq',
    name: '中文舞曲',
    subs: [
      { slug: 'zwwq', name: '全部中文' },
      { slug: 'lak', name: 'LakHouse' },
      { slug: 'proghouse', name: 'Prog House' },
      { slug: 'electro', name: 'Electro House' },
      { slug: 'ddddd', name: '中文 Funky' },
      { slug: 'wxsmg', name: '无心睡眠鼓' },
      { slug: 'electromelbourne', name: 'ElectroMelbourne' },
      { slug: 'club', name: 'Dance Club' },
      { slug: 'dissco', name: '中文的士高' }
    ]
  },
  {
    slug: 'house',
    name: '电音House',
    subs: [
      { slug: 'house', name: '全部电音' },
      { slug: 'ElectroHouse', name: 'ElectroHouse' },
      { slug: 'funkyhouse', name: 'FunkyHouse' },
      { slug: 'mashup', name: 'Mashup' },
      { slug: 'hardstyle', name: 'Hardstyle' },
      { slug: 'edm', name: 'EDM/Bounce' },
      { slug: 'bigroom', name: 'Bigroom' },
      { slug: 'techno', name: 'Techno' },
      { slug: 'kaichang', name: '开场Opening' }
    ]
  },
  {
    slug: 'gwwq',
    name: '国外舞曲',
    subs: [
      { slug: 'gwwq', name: '全部国外' },
      { slug: 'melbourne', name: 'Melbourne' },
      { slug: 'clubhouse', name: 'ClubHouse' },
      { slug: 'prog', name: 'Prog House' },
      { slug: 'deephouse', name: 'DeepHouse' },
      { slug: 'techhouse', name: 'TechHouse' },
      { slug: 'bass', name: 'BassHouse' },
      { slug: 'top40', name: 'Top40' }
    ]
  },
  {
    slug: 'jbww',
    name: '酒吧外文',
    subs: [
      { slug: 'jbww', name: '全部外文' },
      { slug: 'hiphop', name: 'HipHop/Rnb' },
      { slug: 'funky', name: 'Funk/Reggae' },
      { slug: 'OldSchool', name: 'Old School' },
      { slug: 'landiao', name: '暖场/蓝调' }
    ]
  },
  {
    slug: 'dj7suo',
    name: 'Dj7索专区',
    subs: [
      { slug: 'dj7suo', name: '全部Dj7索' },
      { slug: 'dj7suocs', name: '私房串烧' },
      { slug: 'Dj7suodq', name: '独家单曲' },
      { slug: 'dj7suoxg', name: '单曲修改' },
      { slug: 'dj7suozl', name: '收藏整理' }
    ]
  }
];

async function fetchText(targetUrl, extraHeaders = {}) {
  const res = await fetch(targetUrl, {
    headers: {
      'User-Agent': UA,
      'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
      Referer: UPSTREAM + '/',
      ...extraHeaders
    }
  });
  if (!res.ok) {
    throw new Error(`Upstream HTTP ${res.status} for ${targetUrl}`);
  }
  return res.text();
}

function parseTrackListFromHtml(html) {
  const tracks = [];
  const seen = new Set();

  // Primary: structured <li class="track-item"> blocks in genre, search, sole, album detail
  const liRegex = /<li[^>]*class="[^"]*track-item[^"]*"[^>]*>([\s\S]*?)<\/li>/gi;
  let m;
  while ((m = liRegex.exec(html)) !== null) {
    const block = m[1];
    if (block.includes('track-title')) continue;
    const linkMatch = block.match(/href="https?:\/\/(?:www|m)\.172mix\.com\/play\/(\d+)"[^>]*?(?:title="([^"]+)")?[^>]*>([\s\S]*?)<\/a>/i);
    if (!linkMatch) continue;
    const id = linkMatch[1];
    if (seen.has(id)) continue;
    seen.add(id);

    const rawTitle = linkMatch[2] || linkMatch[3] || '';
    const name = decodeHtml(rawTitle);
    const dateMatch = block.match(/class="[^"]*track-(?:date|time)[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
    const date = dateMatch ? decodeHtml(dateMatch[1]) : '';
    const isHot = block.includes('has-pos') || block.includes('class="positioned"');

    if (name) {
      tracks.push({
        id,
        name,
        date,
        isHot,
        link: `${UPSTREAM}/play/${id}`
      });
    }
  }

  // Fallback for pages with <div class="track-item">
  if (tracks.length === 0) {
    const divRegex = /<div[^>]*class="[^"]*track-item[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>?/gi;
    while ((m = divRegex.exec(html)) !== null) {
      const block = m[1];
      const linkMatch = block.match(/href="https?:\/\/(?:www|m)\.172mix\.com\/play\/(\d+)"[^>]*?(?:title="([^"]+)")?[^>]*>([\s\S]*?)<\/a>/i);
      if (!linkMatch) continue;
      const id = linkMatch[1];
      if (seen.has(id)) continue;
      seen.add(id);
      const name = decodeHtml(linkMatch[2] || linkMatch[3] || '');
      const dateMatch = block.match(/class="[^"]*track-(?:date|time)[^"]*"[^>]*>([\s\S]*?)<\/span>/i);
      const date = dateMatch ? decodeHtml(dateMatch[1]) : '';
      if (name) {
        tracks.push({ id, name, date, isHot: false, link: `${UPSTREAM}/play/${id}` });
      }
    }
  }

  const hasNext = /rel="next"/i.test(html) || /aria-label="下一页/i.test(html);
  return { tracks, hasNext };
}

function parseAlbumsFromHtml(html) {
  const albums = [];
  const parts = html.split(/<div[^>]*class="page-albums-item[^"]*"[^>]*>/i);
  for (let i = 1; i < parts.length; i++) {
    const seg = parts[i].slice(0, 6000);
    const idMatch = seg.match(/href="https?:\/\/www\.172mix\.com\/album\/(\d+)"/i);
    if (!idMatch) continue;
    const id = idMatch[1];
    const titleMatch = seg.match(/<h3[^>]*class="album-title"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
    const coverMatch = seg.match(/data-src="([^"]+)"/i) || seg.match(/<img[^>]*src="([^"]+)"/i);
    const dateMatch = seg.match(/class="album-date[^"]*"[^>]*>([\s\S]*?)<\/span>/i);

    const previewTracks = [];
    const tRegex = /href="https?:\/\/www\.172mix\.com\/play\/(\d+)"[^>]*title="([^"]+)"/gi;
    const seenT = new Set();
    let tm;
    while ((tm = tRegex.exec(seg)) !== null) {
      if (seenT.has(tm[1])) continue;
      const titleText = decodeHtml(tm[2]);
      if (titleText.startsWith('试听') || titleText.startsWith('收藏') || titleText.startsWith('下载')) continue;
      seenT.add(tm[1]);
      previewTracks.push({ id: tm[1], name: titleText });
      if (previewTracks.length >= 3) break;
    }

    albums.push({
      id,
      name: titleMatch ? decodeHtml(titleMatch[1]) : `DJ专辑 #${id}`,
      cover: coverMatch ? absUrl(coverMatch[1]) : `${UPSTREAM}/assets/images/cover.png`,
      date: dateMatch ? decodeHtml(dateMatch[1]) : '',
      previewTracks
    });
  }
  const hasNext = /rel="next"/i.test(html);
  return { albums, hasNext };
}

async function getChartTracks(type = 'day') {
  const valid = ['day', 'week', 'top', 'last'];
  const t = valid.includes(type) ? type : 'day';
  const cacheKey = `chart:${t}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const raw = await fetchText(`${UPSTREAM}/track-medias?type=${t}`, {
    'X-Requested-With': 'XMLHttpRequest',
    Accept: 'application/json'
  });
  const json = JSON.parse(raw);
  const tracks = (json.data || []).map((item) => ({
    id: String(item.id),
    name: decodeHtml(item.name || ''),
    cover: absUrl(item.cover || ''),
    listens: item.listens != null ? String(item.listens) : '',
    date: item.created_at || '',
    category: item.category?.name || '',
    categorySlug: (item.category?.link || '').split('/').pop() || '',
    link: item.link || `${UPSTREAM}/play/${item.id}`
  }));

  const result = { type: t, tracks, hasNext: false };
  setCache(cacheKey, result, 5 * 60 * 1000);
  return result;
}

async function getGenreTracks(slug, sort = 'new', page = 1) {
  const safeSlug = String(slug || 'cswq').replace(/[^a-zA-Z0-9_-]/g, '');
  const validSorts = ['new', 'pos', 'week', 'month', 'year', 'down', 'fav'];
  const safeSort = validSorts.includes(sort) ? sort : 'new';
  const safePage = Math.max(1, Math.min(200, Number(page) || 1));

  const cacheKey = `genre:${safeSlug}:${safeSort}:${safePage}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  let targetUrl;
  if (safeSlug === 'sole') {
    targetUrl = safePage > 1 ? `${UPSTREAM}/ranks/sole/page/${safePage}` : `${UPSTREAM}/ranks/sole`;
  } else {
    const base = safeSort === 'new' ? `${UPSTREAM}/genre/${safeSlug}` : `${UPSTREAM}/genre/${safeSlug}/${safeSort}`;
    targetUrl = safePage > 1 ? `${base}/page/${safePage}` : base;
  }

  const html = await fetchText(targetUrl);
  // Extract only the main left column (before sidebar) to avoid mixing sidebar chart tracks into genre list
  const mainStart = html.indexOf('class="page-tracks"');
  const pagStart = html.indexOf('class="pagination-wrap');
  const pagEnd = pagStart !== -1 ? html.indexOf('</nav>', pagStart) : -1;
  const targetSection = mainStart !== -1 && pagStart !== -1
    ? html.slice(mainStart, pagEnd !== -1 ? pagEnd + 10 : pagStart + 5000)
    : html;

  const { tracks, hasNext } = parseTrackListFromHtml(targetSection);
  const result = { slug: safeSlug, sort: safeSort, page: safePage, tracks, hasNext };
  setCache(cacheKey, result, 3 * 60 * 1000);
  return result;
}

async function getSearchTracks(query, order = 'new', page = 1) {
  const q = String(query || '').trim().slice(0, 60);
  if (!q) return { query: '', order: 'new', page: 1, total: 0, tracks: [], hasNext: false };

  const validOrders = ['new', 'listen', 'down'];
  const safeOrder = validOrders.includes(order) ? order : 'new';
  const safePage = Math.max(1, Math.min(100, Number(page) || 1));

  const cacheKey = `search:${q}:${safeOrder}:${safePage}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const url = `${UPSTREAM}/searches?query=${encodeURIComponent(q)}&order=${safeOrder}&cid=0&page=${safePage}`;
  const html = await fetchText(url);

  const totalMatch = html.match(/共搜索到\s*<span[^>]*>(\d+)<\/span>/i);
  const total = totalMatch ? Number(totalMatch[1]) : 0;

  const mainStart = html.indexOf('class="page-tracks search-tracks"');
  const mainEnd = html.indexOf('</section>', mainStart > -1 ? mainStart : 0);
  const section = mainStart !== -1 && mainEnd !== -1 ? html.slice(mainStart, mainEnd) : html;

  const { tracks, hasNext } = parseTrackListFromHtml(section);
  const result = { query: q, order: safeOrder, page: safePage, total, tracks, hasNext };
  setCache(cacheKey, result, 3 * 60 * 1000);
  return result;
}

async function getAlbums(order = 'hot', page = 1) {
  const validOrders = ['update', 'hot', 'last'];
  const safeOrder = validOrders.includes(order) ? order : 'hot';
  const safePage = Math.max(1, Math.min(50, Number(page) || 1));

  const cacheKey = `albums:${safeOrder}:${safePage}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const base = `${UPSTREAM}/album/order-${safeOrder}`;
  const targetUrl = safePage > 1 ? `${base}/page/${safePage}` : base;
  const html = await fetchText(targetUrl);
  const mainStart = html.indexOf('class="page-albums"');
  const pagStart = html.indexOf('class="pagination-wrap');
  const pagEnd = pagStart !== -1 ? html.indexOf('</nav>', pagStart) : -1;
  const section = mainStart !== -1 && pagStart !== -1
    ? html.slice(mainStart, pagEnd !== -1 ? pagEnd + 10 : pagStart + 5000)
    : html;

  const { albums, hasNext } = parseAlbumsFromHtml(section);
  const result = { order: safeOrder, page: safePage, albums, hasNext };
  setCache(cacheKey, result, 10 * 60 * 1000);
  return result;
}

async function getAlbumDetail(albumId, page = 1) {
  const safeId = String(albumId || '').replace(/[^0-9]/g, '');
  const safePage = Math.max(1, Math.min(50, Number(page) || 1));
  if (!safeId) throw new Error('Invalid album id');

  const cacheKey = `album:${safeId}:${safePage}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const targetUrl = safePage > 1 ? `${UPSTREAM}/album/${safeId}/page/${safePage}` : `${UPSTREAM}/album/${safeId}`;
  const html = await fetchText(targetUrl);

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const albumTitle = titleMatch ? decodeHtml(titleMatch[1].split(/[-_|,]/)[0]) : `DJ专辑 #${safeId}`;
  const coverMatch = html.match(/class="album-cover"[\s\S]*?(?:data-src|src)="([^"]+)"/i);

  const mainStart = html.indexOf('class="page-tracks"');
  const pagStart = html.indexOf('class="pagination-wrap');
  const pagEnd = pagStart !== -1 ? html.indexOf('</nav>', pagStart) : -1;
  const section = mainStart !== -1 && pagStart !== -1
    ? html.slice(mainStart, pagEnd !== -1 ? pagEnd + 10 : pagStart + 5000)
    : html;

  const { tracks, hasNext } = parseTrackListFromHtml(section);
  const result = {
    id: safeId,
    name: albumTitle,
    cover: coverMatch ? absUrl(coverMatch[1]) : '',
    page: safePage,
    tracks,
    hasNext
  };
  setCache(cacheKey, result, 5 * 60 * 1000);
  return result;
}

async function getTrackDetail(trackId) {
  const safeId = String(trackId || '').replace(/[^0-9]/g, '');
  if (!safeId) throw new Error('Invalid track id');

  const cacheKey = `track:${safeId}`;
  const cached = getCache(cacheKey);
  if (cached) return cached;

  const html = await fetchText(`${UPSTREAM}/play/${safeId}`);

  // Extract var media = { id, name, link, category, src }
  const srcMatch = html.match(/src:\s*"(https?:\/\/[^"]+\.(?:m4a|mp3|aac|flac|ogg)[^"]*)"/i)
    || html.match(/(?:m4a|mp3):\s*"(https?:\/\/[^"]+)"/i);

  if (!srcMatch) {
    throw new Error('Could not locate audio stream URL for track ' + safeId);
  }

  const audioUrl = srcMatch[1];
  const nameMatch = html.match(/var\s+media\s*=\s*\{[\s\S]*?name:\s*"([^"]+)"/i)
    || html.match(/<h1[^>]*class="header-title[^"]*"[^>]*>([\s\S]*?)<\/h1>/i);
  const categoryMatch = html.match(/var\s+media\s*=\s*\{[\s\S]*?category:\s*"([^"]*)"/i)
    || html.match(/分类：<a[^>]*>([^<]+)<\/a>/i);
  const bitrateMatch = html.match(/音质：([^<]+)</i);
  const sizeMatch = html.match(/大小：([^<]+)</i);
  const favMatch = html.match(/收藏：(\d+)/i);
  const dateMatch = html.match(/时间：([^<]+)</i);

  // Extract prev/next from .track-jump
  const prevMatch = html.match(/href="https?:\/\/www\.172mix\.com\/play\/(\d+)"[^>]*title="([^"]+)"[^>]*class="btn-jump">\s*上一首/i);
  const nextMatch = html.match(/href="https?:\/\/www\.172mix\.com\/play\/(\d+)"[^>]*title="([^"]+)"[^>]*class="btn-jump">\s*下一首/i);

  // Deterministic pleasant random cover from 172mix's own cover pool (0001..0030)
  const coverNum = String((Number(safeId) % 25) + 1).padStart(4, '0');
  const cover = `${UPSTREAM}/storage/images/random/${coverNum}.jpg`;

  const result = {
    id: safeId,
    name: nameMatch ? decodeHtml(nameMatch[1]) : `172Mix #${safeId}`,
    category: categoryMatch ? decodeHtml(categoryMatch[1]) : 'DJ舞曲',
    bitrate: bitrateMatch ? decodeHtml(bitrateMatch[1]) : '320 Kbps',
    size: sizeMatch ? decodeHtml(sizeMatch[1]) : '',
    favorites: favMatch ? Number(favMatch[1]) : 0,
    date: dateMatch ? decodeHtml(dateMatch[1]) : '',
    cover,
    audioUrl,
    proxyAudioUrl: `/api/audio?id=${encodeURIComponent(safeId)}`,
    prev: prevMatch ? { id: prevMatch[1], name: decodeHtml(prevMatch[2]) } : null,
    next: nextMatch ? { id: nextMatch[1], name: decodeHtml(nextMatch[2]) } : null
  };

  setCache(cacheKey, result, 15 * 60 * 1000);
  return result;
}

// ============================================================================
// Custom Wallpaper Storage (cache/custom_bg.jpg) — avoids localStorage quota limits
// ============================================================================
function sniffImage(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return { kind: 'jpg', mime: 'image/jpeg' };
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return { kind: 'png', mime: 'image/png' };
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return { kind: 'webp', mime: 'image/webp' };
  return null;
}

function readRawBody(req, limit = 12 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('图片文件过大（上限 12MB）'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function serveCustomWallpaper(req, res) {
  let st;
  try {
    st = fs.statSync(CUSTOM_BG_FILE);
  } catch {
    return sendJson(res, { error: 'No custom wallpaper' }, 404);
  }
  if (!st.isFile() || st.size <= 0) return sendJson(res, { error: 'No custom wallpaper' }, 404);
  let mime = 'image/jpeg';
  try {
    const fd = fs.openSync(CUSTOM_BG_FILE, 'r');
    const head = Buffer.alloc(12);
    fs.readSync(fd, head, 0, 12, 0);
    fs.closeSync(fd);
    const info = sniffImage(head);
    if (info) mime = info.mime;
  } catch {}
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': st.size,
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Access-Control-Allow-Origin': '*'
  });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(CUSTOM_BG_FILE);
  stream.on('error', () => { if (!res.writableEnded) res.end(); });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

// ============================================================================
// Offline Audio Cache (cache/audio/{id}.m4a + cache/index.json)
// ============================================================================
const MAX_DOWNLOADS = 2;
const cacheState = {
  cached: {},       // id -> { size, cachedAt, name, category, cover }
  downloading: {},  // id -> { percent, loaded, total, name, category, queued, startedAt }
  failed: {},       // id -> { error, at }
  queue: [],        // [{ id, name, category, cover }]
  active: new Map(), // id -> { controller, cancelled }
  slotCount: 0,
  totalBytes: 0
};

function sanitizeTrackId(id) {
  return String(id || '').replace(/[^0-9]/g, '').slice(0, 20);
}

function recomputeTotalBytes() {
  cacheState.totalBytes = Object.values(cacheState.cached).reduce((sum, m) => sum + (Number(m.size) || 0), 0);
}

function saveCacheIndex() {
  try {
    const tmp = INDEX_FILE + '.tmp';
    const payload = JSON.stringify({ version: 1, updatedAt: Date.now(), cached: cacheState.cached }, null, 2);
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, INDEX_FILE);
  } catch (err) {
    console.error('[Cache] 写入索引失败:', err.message);
  }
}

function loadCacheIndex() {
  try {
    if (!fs.existsSync(INDEX_FILE)) return;
    const idx = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
    const cached = {};
    for (const [id, meta] of Object.entries(idx.cached || {})) {
      const safeId = sanitizeTrackId(id);
      const file = path.join(AUDIO_DIR, `${safeId}.m4a`);
      if (!safeId || !fs.existsSync(file)) continue;
      const st = fs.statSync(file);
      cached[safeId] = {
        size: st.size,
        cachedAt: meta.cachedAt || Math.round(st.mtimeMs),
        name: meta.name || '',
        category: meta.category || '',
        cover: meta.cover || ''
      };
    }
    cacheState.cached = cached;
    recomputeTotalBytes();
  } catch (err) {
    console.error('[Cache] 读取索引失败:', err.message);
  }
}
loadCacheIndex();

function getCacheStatus() {
  return {
    cached: cacheState.cached,
    downloading: cacheState.downloading,
    failed: cacheState.failed,
    totalBytes: cacheState.totalBytes,
    active: cacheState.active.size,
    queued: cacheState.queue.length
  };
}

function pumpDownloadQueue() {
  while (cacheState.active.size < MAX_DOWNLOADS && cacheState.queue.length > 0) {
    const job = cacheState.queue.shift();
    startDownloadJob(job);
  }
}

function enqueueCacheDownload({ id, name, category, cover }) {
  const safeId = sanitizeTrackId(id);
  if (!safeId) return { ok: false, status: 'invalid', error: 'Invalid track id' };

  if (cacheState.cached[safeId]) {
    const file = path.join(AUDIO_DIR, `${safeId}.m4a`);
    if (fs.existsSync(file)) return { ok: true, id: safeId, status: 'cached' };
    delete cacheState.cached[safeId];
    recomputeTotalBytes();
  }
  if (cacheState.downloading[safeId]) {
    return { ok: true, id: safeId, status: cacheState.downloading[safeId].queued ? 'queued' : 'downloading' };
  }

  delete cacheState.failed[safeId];
  cacheState.downloading[safeId] = {
    percent: 0,
    loaded: 0,
    total: 0,
    name: String(name || ''),
    category: String(category || ''),
    queued: true,
    startedAt: Date.now()
  };
  cacheState.queue.push({ id: safeId, name: String(name || ''), category: String(category || ''), cover: String(cover || '') });
  pumpDownloadQueue();
  const status = cacheState.downloading[safeId]?.queued === false ? 'started' : 'queued';
  return { ok: true, id: safeId, status };
}

async function startDownloadJob(job) {
  const { id } = job;
  const dl = cacheState.downloading[id];
  if (!dl) return;

  dl.queued = false;
  dl.startedAt = Date.now();
  const ctl = { controller: new AbortController(), cancelled: false };
  cacheState.active.set(id, ctl);

  const tmpPath = path.join(AUDIO_DIR, `${id}.tmp`);
  const finalPath = path.join(AUDIO_DIR, `${id}.m4a`);
  let ws = null;

  try {
    const detail = await getTrackDetail(id);
    if (ctl.cancelled) throw new Error('cancelled');

    const upstream = await fetch(detail.audioUrl, {
      headers: { 'User-Agent': UA, Referer: UPSTREAM + '/', 'Accept-Encoding': 'identity' },
      signal: ctl.controller.signal
    });
    if (!upstream.ok || !upstream.body) {
      throw new Error(`Upstream HTTP ${upstream.status}`);
    }

    const total = Number(upstream.headers.get('content-length')) || 0;
    dl.total = total;
    dl.name = dl.name || detail.name || '';
    dl.category = dl.category || detail.category || '';

    ws = fs.createWriteStream(tmpPath);
    ws.on('error', () => {});
    const reader = upstream.body.getReader();
    let loaded = 0;
    let lastTick = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (ctl.cancelled) {
        try { await reader.cancel(); } catch {}
        throw new Error('cancelled');
      }
      const buf = Buffer.from(value);
      loaded += buf.length;
      if (!ws.write(buf)) await once(ws, 'drain');
      dl.loaded = loaded;
      const now = Date.now();
      if (total > 0) {
        dl.percent = Math.min(99, Math.floor((loaded / total) * 100));
      } else if (now - lastTick > 250) {
        // Unknown length: asymptotic progress until complete
        dl.percent = Math.min(95, Math.floor(loaded / (loaded + 2 * 1024 * 1024) * 100));
      }
      lastTick = now;
    }

    await new Promise((resolve, reject) => {
      ws.once('error', reject);
      ws.end(resolve);
    });
    ws = null;

    if (loaded === 0) throw new Error('Empty audio stream');
    if (ctl.cancelled) throw new Error('cancelled');

    const st = await fs.promises.stat(tmpPath);
    await fs.promises.rename(tmpPath, finalPath);

    cacheState.cached[id] = {
      size: st.size,
      cachedAt: Date.now(),
      name: detail.name || job.name || '',
      category: detail.category || job.category || '',
      cover: job.cover || detail.cover || ''
    };
    recomputeTotalBytes();
    saveCacheIndex();
    console.log(`[Cache] 已离线缓存 ${id} · ${(st.size / 1048576).toFixed(1)} MB · ${cacheState.cached[id].name}`);
  } catch (err) {
    try { if (ws) ws.destroy(); } catch {}
    try { fs.rmSync(tmpPath, { force: true }); } catch {}
    if (err.message !== 'cancelled' && !ctl.cancelled) {
      cacheState.failed[id] = { error: err.message || 'download failed', at: Date.now() };
      console.error(`[Cache] 下载失败 ${id}: ${err.message}`);
    }
  } finally {
    cacheState.active.delete(id);
    delete cacheState.downloading[id];
    pumpDownloadQueue();
  }
}

function cancelDownloadJob(id) {
  const idx = cacheState.queue.findIndex((j) => j.id === id);
  if (idx >= 0) {
    cacheState.queue.splice(idx, 1);
  }
  const ctl = cacheState.active.get(id);
  if (ctl) {
    ctl.cancelled = true;
    try { ctl.controller.abort(); } catch {}
    cacheState.active.delete(id);
  }
  delete cacheState.downloading[id];
  try { fs.rmSync(path.join(AUDIO_DIR, `${id}.tmp`), { force: true }); } catch {}
}

function removeCache(opt = {}) {
  if (opt.all) {
    for (const id of Array.from(cacheState.active.keys())) cancelDownloadJob(id);
    for (const job of cacheState.queue.splice(0)) delete cacheState.downloading[job.id];
    for (const id of Object.keys(cacheState.downloading)) delete cacheState.downloading[id];
    for (const name of fs.readdirSync(AUDIO_DIR)) {
      if (/\.(m4a|tmp)$/i.test(name)) {
        try { fs.rmSync(path.join(AUDIO_DIR, name), { force: true }); } catch {}
      }
    }
    cacheState.cached = {};
    cacheState.failed = {};
    cacheState.totalBytes = 0;
    cacheState.active.clear();
    saveCacheIndex();
    return { ok: true, removed: 'all', totalBytes: 0 };
  }
  const id = sanitizeTrackId(opt.id);
  if (!id) return { ok: false, error: 'Invalid track id' };
  cancelDownloadJob(id);
  delete cacheState.cached[id];
  delete cacheState.failed[id];
  try { fs.rmSync(path.join(AUDIO_DIR, `${id}.m4a`), { force: true }); } catch {}
  recomputeTotalBytes();
  saveCacheIndex();
  return { ok: true, removed: id, totalBytes: cacheState.totalBytes };
}

function readJsonBody(req, limit = 128 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function serveLocalAudio(req, res, filePath, stat) {
  const baseHeaders = {
    'Content-Type': 'audio/mp4',
    'Accept-Ranges': 'bytes',
    'X-Cache': 'HIT',
    'Cache-Control': 'no-cache',
    'Access-Control-Allow-Origin': '*',
    'Cross-Origin-Resource-Policy': 'cross-origin'
  };
  const range = req.headers.range;

  if (range) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
    if (!m || (m[1] === '' && m[2] === '')) {
      res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    let start;
    let end;
    if (m[1] === '') {
      const suffix = Number(m[2]);
      start = Math.max(0, stat.size - suffix);
      end = stat.size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] === '' ? stat.size - 1 : Math.min(Number(m[2]), stat.size - 1);
    }
    if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= stat.size) {
      res.writeHead(416, { 'X-Cache': 'HIT', 'Content-Range': `bytes */${stat.size}` });
      res.end();
      return;
    }
    res.writeHead(206, {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': end - start + 1
    });
    if (req.method === 'HEAD') return res.end();
    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => { if (!res.writableEnded) res.end(); });
    res.on('close', () => stream.destroy());
    stream.pipe(res);
    return;
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size });
  if (req.method === 'HEAD') return res.end();
  const stream = fs.createReadStream(filePath);
  stream.on('error', () => { if (!res.writableEnded) res.end(); });
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

async function handleAudioProxy(req, res, targetUrl, trackId) {
  // 1) Offline-first: serve cached local file with HTTP 206 Range support
  const safeId = sanitizeTrackId(trackId);
  if (safeId) {
    const localPath = path.join(AUDIO_DIR, `${safeId}.m4a`);
    try {
      const st = fs.statSync(localPath);
      if (st.isFile() && st.size > 0) {
        return serveLocalAudio(req, res, localPath, st);
      }
    } catch {}
    if (!targetUrl) {
      try {
        const detail = await getTrackDetail(safeId);
        targetUrl = detail.audioUrl;
      } catch (err) {
        res.writeHead(502, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: '无法解析音频地址', detail: err.message }));
        return;
      }
    }
  }

  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    res.writeHead(400, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Invalid audio URL' }));
    return;
  }

  // Strict allowlist to prevent open proxy / SSRF
  if (!parsed.hostname.endsWith('172mix.com')) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ error: 'Forbidden audio host' }));
    return;
  }

  const headers = {
    'User-Agent': UA,
    Referer: UPSTREAM + '/',
    'Accept-Encoding': 'identity'
  };
  if (req.headers.range) {
    headers.Range = req.headers.range;
  }

  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });

  try {
    const upstreamRes = await fetch(parsed.toString(), {
      headers,
      signal: controller.signal
    });

    const resHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Cross-Origin-Resource-Policy': 'cross-origin',
      'Cache-Control': 'public, max-age=3600',
      'Accept-Ranges': upstreamRes.headers.get('accept-ranges') || 'bytes',
      'Content-Type': upstreamRes.headers.get('content-type') || 'audio/mp4',
      'X-Cache': 'MISS'
    };

    const contentLength = upstreamRes.headers.get('content-length');
    const contentRange = upstreamRes.headers.get('content-range');
    if (contentLength) resHeaders['Content-Length'] = contentLength;
    if (contentRange) resHeaders['Content-Range'] = contentRange;

    res.writeHead(upstreamRes.status, resHeaders);
    if (!upstreamRes.body || req.method === 'HEAD') {
      res.end();
      return;
    }

    const nodeStream = Readable.fromWeb(upstreamRes.body);
    nodeStream.on('error', () => {
      if (!res.writableEnded) res.end();
    });
    nodeStream.pipe(res);
  } catch (err) {
    if (err.name === 'AbortError') return;
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: 'Audio stream unavailable', detail: err.message }));
    }
  }
}

async function handleImageProxy(req, res, targetUrl) {
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    res.writeHead(400);
    res.end();
    return;
  }
  if (!parsed.hostname.endsWith('172mix.com')) {
    res.writeHead(403);
    res.end();
    return;
  }
  try {
    const upstreamRes = await fetch(parsed.toString(), {
      headers: { 'User-Agent': UA, Referer: UPSTREAM + '/' }
    });
    if (!upstreamRes.ok) {
      res.writeHead(upstreamRes.status);
      res.end();
      return;
    }
    const buf = Buffer.from(await upstreamRes.arrayBuffer());
    res.writeHead(200, {
      'Content-Type': upstreamRes.headers.get('content-type') || 'image/jpeg',
      'Cache-Control': 'public, max-age=86400',
      'Access-Control-Allow-Origin': '*'
    });
    res.end(buf);
  } catch {
    res.writeHead(502);
    res.end();
  }
}

function getLanUrls() {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        urls.push(`http://${net.address}:${PORT}`);
      }
    }
  }
  return urls;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json; charset=utf-8'
};

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*'
  });
  res.end(JSON.stringify(data));
}

function serveStatic(req, res, pathname) {
  const safePath = pathname === '/' ? '/index.html' : pathname;
  const fullPath = path.normalize(path.join(PUBLIC_DIR, safePath));
  if (!fullPath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(fullPath, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(fullPath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const urlObj = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const { pathname, searchParams } = urlObj;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, HEAD, POST, DELETE, OPTIONS',
      'Access-Control-Allow-Headers': 'Range, Content-Type'
    });
    res.end();
    return;
  }

  try {
    if (pathname === '/api/genres') {
      return sendJson(res, { genres: GENRE_TREE, lanUrls: getLanUrls(), port: PORT });
    }
    if (pathname === '/api/wallpaper/custom') {
      if (req.method === 'GET' || req.method === 'HEAD') {
        return serveCustomWallpaper(req, res);
      }
      if (req.method === 'POST') {
        try {
          const buf = await readRawBody(req);
          const info = sniffImage(buf);
          if (!info) return sendJson(res, { ok: false, error: '仅支持 JPG / PNG / WebP 图片' }, 415);
          const tmp = CUSTOM_BG_FILE + '.tmp';
          fs.writeFileSync(tmp, buf);
          fs.renameSync(tmp, CUSTOM_BG_FILE);
          res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
          res.end(JSON.stringify({ ok: true, size: buf.length, kind: info.kind, url: `/api/wallpaper/custom?t=${Date.now()}` }));
        } catch (err) {
          sendJson(res, { ok: false, error: err.message || '保存壁纸失败' }, 400);
        }
        return;
      }
      if (req.method === 'DELETE') {
        try { fs.rmSync(CUSTOM_BG_FILE, { force: true }); } catch {}
        return sendJson(res, { ok: true });
      }
      return sendJson(res, { error: 'Method Not Allowed' }, 405);
    }
    if (pathname === '/api/cache/status') {
      return sendJson(res, getCacheStatus());
    }
    if (pathname === '/api/cache/download' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = enqueueCacheDownload(body || {});
      return sendJson(res, result, result.ok ? 200 : 400);
    }
    if (pathname === '/api/cache/remove' && req.method === 'POST') {
      const body = await readJsonBody(req);
      const result = removeCache(body || {});
      return sendJson(res, result, result.ok ? 200 : 400);
    }
    if (pathname === '/api/favorites') {
      if (req.method === 'POST') {
        const body = await readJsonBody(req, 512 * 1024);
        const favorites = Array.isArray(body?.favorites) ? body.favorites : [];
        try {
          fs.writeFileSync(FAVORITES_FILE, JSON.stringify({ updatedAt: Date.now(), favorites }, null, 2), 'utf8');
        } catch {}
        return sendJson(res, { ok: true, count: favorites.length });
      }
      let favorites = [];
      try {
        favorites = JSON.parse(fs.readFileSync(FAVORITES_FILE, 'utf8')).favorites || [];
      } catch {}
      return sendJson(res, { favorites });
    }
    if (pathname === '/api/charts') {
      const type = searchParams.get('type') || 'day';
      return sendJson(res, await getChartTracks(type));
    }
    if (pathname === '/api/genre') {
      const slug = searchParams.get('slug') || 'cswq';
      const sort = searchParams.get('sort') || 'new';
      const page = searchParams.get('page') || '1';
      return sendJson(res, await getGenreTracks(slug, sort, page));
    }
    if (pathname === '/api/search') {
      const q = searchParams.get('q') || '';
      const order = searchParams.get('order') || 'new';
      const page = searchParams.get('page') || '1';
      return sendJson(res, await getSearchTracks(q, order, page));
    }
    if (pathname === '/api/albums') {
      const order = searchParams.get('order') || 'hot';
      const page = searchParams.get('page') || '1';
      return sendJson(res, await getAlbums(order, page));
    }
    if (pathname === '/api/album') {
      const id = searchParams.get('id');
      const page = searchParams.get('page') || '1';
      return sendJson(res, await getAlbumDetail(id, page));
    }
    if (pathname === '/api/track') {
      const id = searchParams.get('id');
      return sendJson(res, await getTrackDetail(id));
    }
    if (pathname === '/api/drops') {
      const id = sanitizeTrackId(searchParams.get('id'));
      if (!id) return sendJson(res, { ready: false, error: 'Invalid track id' }, 400);
      const dropFile = path.join(DROPS_DIR, `${id}.json`);
      if (req.method === 'POST') {
        const body = await readJsonBody(req, 256 * 1024);
        if (!Array.isArray(body?.waveform) || body.waveform.length < 16 || body.waveform.length > 512) {
          return sendJson(res, { ok: false, error: 'Invalid waveform payload' }, 400);
        }
        const payload = {
          ready: true,
          id,
          duration: Math.max(0, Math.round(Number(body.duration) || 0)),
          waveform: body.waveform.map((v) => Math.max(0.04, Math.min(1, Number(v) || 0.1))),
          bass: Array.isArray(body.bass)
            ? body.bass.slice(0, body.waveform.length).map((v) => Math.max(0.04, Math.min(1, Number(v) || 0.1)))
            : [],
          drops: Array.isArray(body.drops)
            ? body.drops.map((d) => Math.max(0, Math.round(Number(d) || 0))).filter((d) => d > 0).slice(0, 40)
            : [],
          method: String(body.method || 'web-pcm-bass').slice(0, 40),
          savedAt: Date.now()
        };
        const tmp = dropFile + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
        fs.renameSync(tmp, dropFile);
        return sendJson(res, { ok: true, id, drops: payload.drops.length });
      }
      try {
        if (fs.existsSync(dropFile)) {
          const cached = JSON.parse(fs.readFileSync(dropFile, 'utf8'));
          if (cached && Array.isArray(cached.waveform) && cached.waveform.length >= 16) {
            return sendJson(res, { ...cached, ready: true });
          }
        }
      } catch {}
      return sendJson(res, { ready: false, id });
    }
    if (pathname === '/api/audio') {
      const target = searchParams.get('url');
      const trackId = searchParams.get('id');
      return handleAudioProxy(req, res, target, trackId);
    }
    if (pathname === '/api/image') {
      const target = searchParams.get('url');
      return handleImageProxy(req, res, target);
    }

    serveStatic(req, res, pathname);
  } catch (err) {
    console.error('[API Error]', pathname, err.message);
    sendJson(res, { error: err.message || 'Server error' }, 500);
  }
});

server.listen(PORT, HOST, () => {
  console.log(`\n========================================`);
  console.log(`  172Mix Car Deck 已启动!`);
  console.log(`  本机访问: http://localhost:${PORT}`);
  for (const u of getLanUrls()) {
    console.log(`  车机局域网访问: ${u}`);
  }
  console.log(`========================================\n`);
});
