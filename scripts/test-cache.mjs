// API smoke test for cache + audio endpoints (run: node scripts/test-cache.mjs [baseUrl])
const base = process.argv[2] || 'http://127.0.0.1:3199';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function j(path, opt) {
  const res = await fetch(base + path, opt);
  const text = await res.text();
  try { return { status: res.status, body: JSON.parse(text) }; } catch { return { status: res.status, body: text }; }
}

const charts = await j('/api/charts?type=day');
const tracks = charts.body.tracks || [];
console.error('charts:', charts.status, 'tracks:', tracks.length);
const t1 = tracks[0];
const t2 = tracks[1];
const detail = await j('/api/track?id=' + t1.id);
console.error('track detail:', detail.status, detail.body.name, '|', detail.body.proxyAudioUrl, '| audioUrl:', (detail.body.audioUrl || '').slice(0, 70));

// Remote proxy (MISS)
const head = await fetch(base + '/api/audio?id=' + t1.id, { headers: { Range: 'bytes=0-1023' } });
console.error('audio MISS (no cache yet):', head.status, head.headers.get('x-cache'), head.headers.get('content-range'), 'len', head.headers.get('content-length'));
await head.arrayBuffer();

// Enqueue 2 downloads concurrently + 1 extra to test limit
const r1 = await j('/api/cache/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t1.id, name: t1.name, category: t1.category }) });
const r2 = await j('/api/cache/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t2.id, name: t2.name, category: t2.category }) });
console.error('download req:', r1.status, JSON.stringify(r1.body), '|', r2.status, JSON.stringify(r2.body));
const dup = await j('/api/cache/download', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t1.id }) });
console.error('dup req:', JSON.stringify(dup.body));

let status;
for (let i = 0; i < 60; i++) {
  await sleep(1000);
  status = (await j('/api/cache/status')).body;
  const dl = Object.entries(status.downloading).map(([k, v]) => `${k}:${v.percent}%`).join(', ');
  console.error(`t=${i + 1}s cached=${Object.keys(status.cached).join(',')} downloading=[${dl}] total=${status.totalBytes}`);
  if (Object.keys(status.cached).length >= 2 || Object.keys(status.downloading).length === 0) break;
}
console.error('final status:', JSON.stringify(status));

// HIT + range
const hit = await fetch(base + '/api/audio?id=' + t1.id, { headers: { Range: 'bytes=100-199' } });
const buf = Buffer.from(await hit.arrayBuffer());
console.error('audio HIT range:', hit.status, hit.headers.get('x-cache'), hit.headers.get('content-range'), 'len', buf.length, hit.headers.get('content-type'));

const hitFull = await fetch(base + '/api/audio?id=' + t1.id);
console.error('audio HIT full:', hitFull.status, hitFull.headers.get('x-cache'), hitFull.headers.get('content-length'));
await hitFull.arrayBuffer();

// Remove one, then all
const rm1 = await j('/api/cache/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: t1.id }) });
console.error('remove one:', JSON.stringify(rm1.body));
const st2 = (await j('/api/cache/status')).body;
console.error('after remove one cached keys:', Object.keys(st2.cached));
const rmAll = await j('/api/cache/remove', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) });
console.error('remove all:', JSON.stringify(rmAll.body));
console.error('after remove all:', JSON.stringify((await j('/api/cache/status')).body));
