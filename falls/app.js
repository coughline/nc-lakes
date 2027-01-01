import { tile, T, curve } from './smooth.js';
import { W, H, LOW, CELL, toGrid, cls, depthAt, bearing, metres, lookAhead } from './core.js';
const $ = i => document.getElementById(i), v = $('v'), x = v.getContext('2d'), FT = 3.28084, HOUR = 36e5;
const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('falls.' + k)) ?? d; } catch { return d; } }, set(k, a) { try { localStorage.setItem('falls.' + k, JSON.stringify(a)); } catch { } } };
// ---------- settings and lake level ----------
let draft = store.get('draft', 2.75), sound = store.get('sound', true), track = store.get('track', true);
let level = store.get('level', { ft: 250, at: Date.parse('2026-12-31T12:00:00-05:00'), src: 'usgs' });
const lvl = () => level.ft;
const json = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
async function newest() { // 62614 is lake surface elevation above NGVD 1929, the same datum as the map
  const d = await json('https://api.waterdata.usgs.gov/ogcapi/v1/collections/latest-continuous/items?f=json&skipGeometry=true&limit=10&parameter_code=62614&monitoring_location_id=USGS-02087182');
  return d.features.map(f => ({ ft: +f.properties.value, at: Date.parse(f.properties.time) }));
}
async function older() { // backup only: USGS is retiring this address in early 2027
  const d = await json('https://waterservices.usgs.gov/nwis/iv/?format=json&sites=02087182&parameterCd=62614');
  return d.value.timeSeries.flatMap(t => t.values.flatMap(a => a.value.map(b => ({ ft: +b.value, at: Date.parse(b.dateTime) }))));
}
let tried = 0;
async function getLevel(force) {
  if (!force && level.src === 'you') return;
  tried = Date.now(); $('live').disabled = true;
  let ok = false;
  for (const f of [newest, older]) {
    try {
      const a = (await f()).filter(r => r.ft > 235 && r.ft < 270 && r.at).sort((p, q) => q.at - p.at)[0];
      if (a) { level = { ...a, src: 'usgs' }; store.set('level', level); ok = true; break; }
    } catch (e) { console.warn(f.name, e.message); }
  }
  $('live').disabled = false; paint(); if (force && !ok) $('lsrc').textContent = 'Couldn’t reach USGS. Still using the level above.';
}
const day = t => new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
function levelNote() {
  if (level.src === 'you') return 'You set this on ' + day(level.at) + '.';
  const old = Date.now() - level.at > 24 * HOUR;
  return 'USGS reading from ' + new Date(level.at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) + (old ? '. This is old, so get a new one before you go.' : '.');
}
// ---------- depth grid ----------
let D = null, G = null;
const o = document.createElement('canvas'); o.width = W; o.height = H; const ox = o.getContext('2d');
const hex = h => (255 << 24 | parseInt(h.slice(5, 7), 16) << 16 | parseInt(h.slice(3, 5), 16) << 8 | parseInt(h.slice(1, 3), 16)) >>> 0;
const COL = ['#ffffff', '#ffffff', '#a4523a', '#e2ab62', '#d3ddb0', '#33545c', '#7fbdb4', '#2f8491', '#0e4a5a'], C = COL.map(hex), INK = hex('#12333c'), WHITE = hex('#ffffff');
const at = (X, Y) => { X |= 0; Y |= 0; return X < 0 || Y < 0 || X >= W || Y >= H ? -1 : Y * W + X; };
const classAt = (X, Y) => { const i = at(X, Y); return i < 0 ? 0 : cls(D[i], G[i], lvl(), draft); };
const here = p => { const i = at(p[0], p[1]); return i < 0 ? { kind: 'none' } : depthAt(D[i], G[i], lvl()); };
const unzip = async f => { const r = await fetch(f); if (!r.ok) throw new Error(f + ' ' + r.status); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))); };
async function load() {
  const b = new Uint8Array(await (await unzip('depth.bin')).arrayBuffer());
  if (b.length !== 2 * W * H) throw new Error('depth file size'); D = b.subarray(0, W * H); G = b.subarray(W * H); paint();
}
function paint() {
  const l = lvl();
  $('lv').value = l; $('lt').textContent = l.toFixed(1) + ' ft'; $('dr').value = draft; $('dt').textContent = draft + ' ft (' + draft * 12 + ' in)'; $('lsrc').textContent = levelNote();
  const stale = level.src === 'usgs' && Date.now() - level.at > 24 * HOUR;
  $('lev').textContent = 'Lake ' + l.toFixed(1) + ' ft' + (level.src === 'you' ? ', set by you' : stale ? ', from ' + day(level.at) : '');
  const key = [['Above water', 1], ['Under ' + draft + ' ft, too shallow', 2], [draft + ' to ' + (draft + 2) + ' ft, take care', 3], [draft + 2 + ' to 10 ft', 4], ['10 to 20 ft', 6], ['20 to 30 ft', 7], ['Over 30 ft', 8], ['Depth unknown', 5], ['Water, not mapped', 9]];
  $('key').replaceChildren(...key.map(([t, c]) => { const s = document.createElement('span'); s.textContent = t; s.style.setProperty('--c', c === 9 ? UNMAPPED : c === 5 ? 'repeating-linear-gradient(135deg,#33545c 0 2px,#fff 2px 5px)' : COL[c]); return s; }));
  if (D) {
    const t = new Uint32Array(256), u = new Uint32Array(256), im = ox.createImageData(W, H), q = new Uint32Array(im.data.buffer);
    for (let i = 0; i < 256; i++) { t[i] = C[cls(i, 0, l, draft)]; u[i] = C[cls(1, i, l, draft)]; }
    for (let i = 0; i < q.length; i++) {
      const c = D[i]; if (!c) { if (D[i - 1] || D[i + 1] || D[i - W] || D[i + W]) q[i] = INK; continue; }
      let z = c === 1 ? u[G[i]] : t[c]; if (z === C[5] && (i % W + (i / W | 0)) % 12 > 4) z = WHITE; q[i] = z;
    }
    ox.putImageData(im, 0, 0); tiles.clear();
  }
  status(); showTip(); draw();
}
// ---------- land, for context ----------
const RW = 1725, RH = 2225, RX = -600, RY = -1200, UNMAPPED = '#c9dbda'; // relief cells are 20 m
let relief = null, land = null;
const BAND = ['#f7f2ec', '#f2eae1', '#ece2d6', '#e5d9ca', '#decfbd'], SHADE = ['#e9e1d8', '#e3d9cd', '#dcd0c1', '#d5c7b5', '#cebda8'];
function shapes(list, closed, u = 2) { // groups lines into tiles, so only those on screen are drawn
  const tiles = new Map();
  for (const a of list) {
    let X = a[0], Y = a[1], x0 = X, x1 = X, y0 = Y, y1 = Y; const k = (X / u / 250 | 0) + ',' + (Y / u / 250 | 0);
    let g = tiles.get(k); if (!g) tiles.set(k, g = { p: new Path2D(), b: [1e9, 1e9, -1e9, -1e9] });
    g.p.moveTo(X / u, Y / u); for (let i = 2; i < a.length; i += 2) { X += a[i]; Y += a[i + 1]; g.p.lineTo(X / u, Y / u); x0 = Math.min(x0, X); x1 = Math.max(x1, X); y0 = Math.min(y0, Y); y1 = Math.max(y1, Y); }
    if (closed) g.p.closePath(); const b = g.b; b[0] = Math.min(b[0], x0 / u); b[1] = Math.min(b[1], y0 / u); b[2] = Math.max(b[2], x1 / u); b[3] = Math.max(b[3], y1 / u);
  }
  return [...tiles.values()];
}
async function loadLand() {
  const [a, j] = await Promise.all([unzip('relief.bin').then(r => r.arrayBuffer()), unzip('land.bin').then(r => r.json())]);
  const b = new Uint8Array(a), c = document.createElement('canvas'); c.width = RW; c.height = RH; const g = c.getContext('2d'), im = g.createImageData(RW, RH), q = new Uint32Array(im.data.buffer), L = [...BAND, ...SHADE].map(hex);
  for (let i = 0; i < q.length; i++) q[i] = L[b[i]]; g.putImageData(im, 0, 0); relief = c;
  land = { ramps: j.ramps, water: shapes(j.water, true, 4), streams: shapes(j.streams), local: shapes(j.roads.local), mid: shapes(j.roads.mid), major: shapes(j.roads.major), labels: [[2122, 1842, 'Falls Dam', 0], [1290, 680, 'Beaverdam (not mapped)', 0], ...j.labels.sort((m, n) => m[3] - n[3])] };
  draw();
}
// ---------- smooth outlines, made as they come on screen ----------
const tiles = new Map(), LAYER = [7, 6, 4, 3, 2, 1].map(c => COL[c]); let hatch = null;
const stripes = () => { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 16, 16); g.strokeStyle = '#33545c'; g.lineWidth = 5; for (const a of [-16, 0, 16]) { g.beginPath(); g.moveTo(a - 4, 20); g.lineTo(a + 20, -4); g.stroke(); } return x.createPattern(c, 'repeat'); };
function drawDepths(x0, y0, x1, y1) {
  if (!D) return; if (s < 1.2) { x.imageSmoothingEnabled = true; x.drawImage(o, 0, 0); return; }
  hatch ||= stripes(); hatch.setTransform(new DOMMatrix().scale(1 / s / 2)); const t0 = performance.now(); let more = false; x.lineJoin = 'round';
  for (let ty = Math.max(0, y0 / T | 0); ty * T < Math.min(y1, H); ty++) for (let tx = Math.max(0, x0 / T | 0); tx * T < Math.min(x1, W); tx++) {
    const k = ty * 100 + tx; let t = tiles.get(k);
    if (t === undefined) {
      if (performance.now() - t0 > 24) { more = true; const w = Math.min(T, W - tx * T), h = Math.min(T, H - ty * T); x.drawImage(o, tx * T, ty * T, w, h, tx * T, ty * T, w, h); continue; }
      const r = tile(classAt, tx, ty), P = a => a.length ? curve(new Path2D(), a) : null; t = r && { water: P(r.water), unknown: P(r.unknown), depth: r.depth.map(P) };
      if (tiles.size > 400) tiles.delete(tiles.keys().next().value); tiles.set(k, t);
    }
    if (!t?.water) continue; const k2 = devicePixelRatio || 1, px = (n, off) => Math.round(k2 * (n * T * s + off)); // whole pixels, so tiles meet without a seam
    x.save(); const M = x.getTransform(); x.setTransform(1, 0, 0, 1, 0, 0); x.beginPath(); x.rect(px(tx, tX), px(ty, tY), px(tx + 1, tX) - px(tx, tX), px(ty + 1, tY) - px(ty, tY)); x.clip(); x.setTransform(M); x.save(); x.clip(t.water, 'evenodd'); x.fillStyle = COL[8]; x.fillRect(tx * T - 1, ty * T - 1, T + 2, T + 2);
    t.depth.forEach((p, i) => { if (i === 4 && t.unknown) { x.fillStyle = hatch; x.fill(t.unknown, 'evenodd'); } if (p) { x.fillStyle = LAYER[i]; x.fill(p, 'evenodd'); } });
    x.restore(); x.strokeStyle = '#12333c'; x.lineWidth = Math.min(2.5, 1 + s / 4) / s; x.stroke(t.water); x.restore();
  }
  if (more) setTimeout(draw);
}
// ---------- saved data, on this phone only ----------
const db = new Promise((ok, no) => { const r = indexedDB.open('falls', 1); r.onupgradeneeded = () => { r.result.createObjectStore('track', { autoIncrement: true }); r.result.createObjectStore('notes', { autoIncrement: true }); }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const tx = async (s, mode, f) => { const d = await db; return new Promise((ok, no) => { const t = d.transaction(s, mode), r = f(t.objectStore(s)); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); }); };
let notes = [], trail = [];
const count = async () => { const n = await tx('track', 'readonly', s => s.count()); $('cnt').textContent = `Track points: ${n}. Depths: ${notes.filter(a => a.type === 'depth').length}. Hazards: ${notes.filter(a => a.type === 'hazard').length}.`; };
async function addNote(n) { await tx('notes', 'readwrite', s => s.add(n)); notes.push(n); draw(); }
async function readAll() { notes = await tx('notes', 'readonly', s => s.getAll()); draw(); }
// ---------- position ----------
let fix = null, heading = null, follow = false, watch = null, last = null, ahead = null, lock = null, audio = null, saved = null;
const moving = () => fix && fix.speed > 1;
function onFix(p) {
  const c = p.coords, g = toGrid(c.latitude, c.longitude), now = { g, t: p.timestamp, lat: c.latitude, lon: c.longitude, acc: c.accuracy, speed: 0 };
  if (last) { const m = metres(last.g, g), s = (now.t - last.t) / 1000; if (m >= 8 || s > 5) { if (m >= 8 && m > c.accuracy / 3) heading = bearing(last.g, g); now.derived = s > 0 ? m / s : 0; last = now; } else now.derived = fix?.derived; } else last = now;
  now.speed = c.speed ?? now.derived ?? 0; if (c.heading != null && !Number.isNaN(c.heading) && now.speed > 1) heading = c.heading;
  fix = now;
  if (track && c.accuracy <= 30 && (!saved || metres(saved.g, g) >= 10)) {
    saved = now; trail.push(g); if (trail.length > 5000) trail.shift();
    tx('track', 'readwrite', s => s.add({ t: now.t, lat: +now.lat.toFixed(6), lon: +now.lon.toFixed(6), acc: Math.round(c.accuracy), mps: +now.speed.toFixed(1), level: lvl() })).catch(e => console.warn(e));
  }
  if (follow) centre(); status(); draw();
}
function onErr(e) { if (e.code === 1) { stop(); say('Location is blocked', 'Allow location for this site in your browser settings, then tap Start.'); } else { fix = null; ahead = null; status(); draw(); } }
function say(a, b, s = 'idle') { $('depth').textContent = a; $('sub').textContent = b; $('bar').dataset.s = s; }
const far = m => { const f = m * FT; return f < 1000 ? Math.max(50, Math.round(f / 50) * 50) + ' ft' : (f / 5280).toFixed(1) + ' mi'; };
const words = d => d.kind === 'none' ? ['No depth here', 'Shore, a bridge, or water this map doesn’t cover.'] : d.kind === 'unknown' ? ['Unknown', 'No reliable depth here. Go slowly.']
  : d.kind === 'dry' ? ['Above water', 'The map shows this spot dry at today’s level.'] : d.kind === 'least' ? [Math.floor(d.ft * 10) / 10 + ' ft or more', 'Never seen dry in satellite images.']
  : d.kind === 'rough' ? ['Roughly ' + Math.round(d.ft) + ' ft', 'From old maps. Could be off by 10 ft or more.'] : ['About ' + d.ft.toFixed(1) + ' ft', 'From satellite shorelines. Allow at least a foot.'];
function status() {
  const on = watch != null; $('log').disabled = $('mark').disabled = !fix; $('mph').textContent = fix ? Math.round(fix.speed * 2.23694) + ' mph' : '';
  if (!on) { ahead = null; warn(null); return; }
  if (!fix) { say('Finding you', 'Waiting for a GPS signal.'); warn(null); return; }
  if (!D) { say('Loading depths', 'One moment.'); return; }
  const k = classAt(...fix.g), [a, b] = words(here(fix.g));
  say(a, fix.acc > 30 ? 'GPS is only good to ' + far(fix.acc) + '.' : b, k === 1 || k === 2 ? 'shallow' : k === 3 ? 'caution' : 'ok');
  ahead = moving() && heading != null ? lookAhead(classAt, fix.g, heading, fix.speed) : null;
  const z = notes.filter(n => n.type === 'hazard').map(n => ({ n, g: n.g ?? (n.g = toGrid(n.lat, n.lon)) })).find(({ g }) => { if (!moving() || heading == null) return false; const m = metres(fix.g, g), off = Math.abs((bearing(fix.g, g) - heading + 540) % 360 - 180); return m < Math.max(150, fix.speed * 30) && m * Math.sin(Math.min(off, 90) * Math.PI / 180) < 25 && off < 90; });
  if (z) { const m = metres(fix.g, z.g); if (!ahead || ahead.kind !== 'shallow' || m < ahead.m) ahead = { kind: 'hazard', m }; }
  warn(ahead);
}
let alarmed = false, beeped = 0, clearSince = 0;
function warn(h) {
  const w = $('warn'), hot = h && (h.kind === 'shallow' || h.kind === 'hazard');
  w.hidden = !h;
  if (h) {
    const s = Math.round(h.m / Math.max(fix.speed, 1)), t = far(h.m) + (s < 100 ? ', ' + s + ' seconds' : '');
    w.dataset.s = hot ? 'shallow' : h.kind === 'caution' ? 'caution' : 'note';
    w.textContent = h.kind === 'shallow' ? 'Too shallow in ' + t : h.kind === 'hazard' ? 'Your marked hazard in ' + t : h.kind === 'caution' ? 'Getting shallow in ' + t : h.kind === 'unknown' ? 'Unknown depth in ' + far(h.m) : 'Shore or unmapped water in ' + far(h.m);
  }
  const now = Date.now();
  if (hot) { const close = h.m / Math.max(fix.speed, 1) < 12; if (!alarmed || now - beeped > (close ? 3000 : 12000)) { beep(close); beeped = now; } alarmed = true; clearSince = 0; }
  else if (alarmed) { clearSince ||= now; if (now - clearSince > 4000) alarmed = false; }
}
function beep(close) {
  if (!sound) return; navigator.vibrate?.(close ? [250, 100, 250, 100, 250] : [250, 100, 250]);
  if (!audio) return; for (let i = 0; i < (close ? 3 : 2); i++) { const a = audio.createOscillator(), b = audio.createGain(), t = audio.currentTime + i * .28; a.frequency.value = 880; b.gain.setValueAtTime(.5, t); b.gain.exponentialRampToValueAtTime(.001, t + .22); a.connect(b).connect(audio.destination); a.start(t); a.stop(t + .23); }
}
const awake = async () => { try { if (watch != null && !document.hidden) lock = await navigator.wakeLock?.request('screen'); } catch { } };
function start() {
  if (!navigator.geolocation) return say('No location', 'This browser can’t share your position.');
  audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); navigator.storage?.persist?.();
  watch = navigator.geolocation.watchPosition(onFix, onErr, { enableHighAccuracy: true, maximumAge: 1000, timeout: 20000 });
  $('leg').open = false; follow = true; if (s < 1.5) { s = 1.5; } $('go').textContent = 'Stop'; $('follow').setAttribute('aria-pressed', true); awake(); status(); getLevelIfOld();
}
function stop() { navigator.geolocation.clearWatch(watch); watch = null; $('leg').open = store.get('legend', true); fix = last = heading = saved = null; lock?.release?.(); $('go').textContent = 'Start'; setFollow(false); warn(null); say('Falls Lake', 'Tap Start to use your location.'); status(); draw(); }
const getLevelIfOld = () => { if (level.src === 'usgs' && Date.now() - level.at > HOUR && Date.now() - tried > HOUR / 4) getLevel(); };
// ---------- map ----------
let s = 1, tX = 0, tY = 0, pin = null, ramp = null, raf = 0;
const SHOW = [0, 0, .12, .45, 1.3]; // smallest zoom for: key places, highways, towns, creeks, local roads
function draw() {
  cancelAnimationFrame(raf); raf = requestAnimationFrame(() => {
    const k = devicePixelRatio || 1; x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, v.clientWidth, v.clientHeight);
    x.setTransform(k * s, 0, 0, k * s, k * tX, k * tY); 
    const x0 = -tX / s, y0 = -tY / s, x1 = x0 + v.clientWidth / s, y1 = y0 + v.clientHeight / s, seen = g => g.b[0] < x1 && g.b[2] > x0 && g.b[1] < y1 && g.b[3] > y0;
    const line = (l, c, w) => { x.strokeStyle = c; x.lineWidth = w / s; for (const g of l) if (seen(g)) x.stroke(g.p); };
    x.imageSmoothingEnabled = true; if (relief) x.drawImage(relief, RX, RY, RW * 2, RH * 2);
    x.lineJoin = x.lineCap = 'round';
    if (land) { x.fillStyle = UNMAPPED; for (const g of land.water) if (seen(g)) x.fill(g.p, 'evenodd'); if (s > .3) line(land.streams, UNMAPPED, 2); }
    drawDepths(x0, y0, x1, y1);
    if (land) { const z = Math.min(1.6, Math.max(.6, s)); if (s > .4) line(land.local, '#b5a595', 1.1 * z); line(land.mid, '#fff', 3.6 * z); line(land.major, '#fff', 5 * z); line(land.mid, '#6b8086', 1.7 * z); line(land.major, '#33545c', 2.8 * z); }
    x.lineCap = 'butt'; x.setTransform(k, 0, 0, k, 0, 0);
    const P = g => [g[0] * s + tX, g[1] * s + tY];
    if (trail.length > 1) { x.beginPath(); trail.forEach((g, i) => i ? x.lineTo(...P(g)) : x.moveTo(...P(g))); x.lineWidth = 5; x.strokeStyle = '#fff'; x.stroke(); x.lineWidth = 2; x.strokeStyle = '#12333c'; x.stroke(); }
    x.lineJoin = 'round'; const taken = [];
    if (s > .14) for (const [a, b, t] of land?.ramps ?? []) { // a white boat on a dark disc
      const [X, Y] = P([a, b]), q = s > .6 ? 13 : 9; x.beginPath(); x.arc(X, Y, q, 0, 7); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#0e4a5a'; x.fill();
      const u = q / 13; x.beginPath(); x.moveTo(X - 8 * u, Y + u); x.lineTo(X + 8 * u, Y + u); x.lineTo(X + 5 * u, Y + 6 * u); x.lineTo(X - 5 * u, Y + 6 * u); x.closePath(); x.moveTo(X - u, Y - u); x.lineTo(X - u, Y - 8 * u); x.lineTo(X + 6 * u, Y - u); x.closePath(); x.fillStyle = '#fff'; x.fill(); taken.push([X - q - 2, Y - q - 2, X + q + 2, Y + q + 2]);
      if (s > .3) { x.font = '700 15px "Familjen Grotesk",system-ui,sans-serif'; const w = x.measureText(t).width; const l = X + q + 6 + w > v.clientWidth - 4 ? X - q - 6 - w : X + q + 6; x.lineWidth = 4; x.strokeStyle = '#fff'; x.strokeText(t, l, Y + 5); x.fillStyle = '#12333c'; x.fillText(t, l, Y + 5); taken.push([l - 4, Y - 11, l + w + 4, Y + 11]); }
    }
    for (const [a, b, t, r] of land?.labels ?? []) {
      if (s < SHOW[r]) continue; let [X, Y] = P([a, b]); if (X < -80 || Y < -10 || X > v.clientWidth + 80 || Y > v.clientHeight + 10) continue;
      x.font = (r < 2 ? '700 ' : '500 ') + (r < 3 ? 15 : 14) + 'px "Familjen Grotesk",system-ui,sans-serif'; const w = x.measureText(t).width;
      X = r ? X - w / 2 : X + 8; if (!r) { const over = X + w + 4 - v.clientWidth; if (over > 0) X -= over < 40 ? over : w + 22; }
      const q = [X - 6, Y - 16, X + w + 6, Y + 8]; if (taken.some(c => c[0] < q[2] && c[2] > q[0] && c[1] < q[3] && c[3] > q[1])) continue; taken.push(q);
      x.lineWidth = 4; x.strokeStyle = '#fff'; x.strokeText(t, X, Y); x.fillStyle = r > 2 ? '#33545c' : '#12333c'; x.fillText(t, X, Y);
    }
    for (const n of notes) { const [X, Y] = P(n.g ?? (n.g = toGrid(n.lat, n.lon))); x.beginPath(); if (n.type === 'hazard') { x.moveTo(X, Y - 11); x.lineTo(X + 11, Y + 9); x.lineTo(X - 11, Y + 9); x.closePath(); x.fillStyle = '#a4523a'; } else { x.arc(X, Y, 6, 0, 7); x.fillStyle = '#12333c'; } x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); x.fill(); }
    if (pin) { const [X, Y] = P(pin); x.beginPath(); x.arc(X, Y, 9, 0, 7); x.lineWidth = 5; x.strokeStyle = '#12333c'; x.stroke(); x.lineWidth = 2.5; x.strokeStyle = '#fff'; x.stroke(); }
    if (fix) {
      const [X, Y] = P(fix.g); x.beginPath(); x.arc(X, Y, Math.max(0, fix.acc / CELL * s), 0, 7); x.fillStyle = '#12333c22'; x.fill();
      if (moving() && heading != null) { const r = heading * Math.PI / 180, L = Math.max(150, fix.speed * 30) / CELL * s; x.beginPath(); x.moveTo(X, Y); x.lineTo(X + Math.sin(r) * L, Y - Math.cos(r) * L); x.lineWidth = 6; x.strokeStyle = '#fff'; x.stroke(); x.lineWidth = 3; x.strokeStyle = '#12333c'; x.stroke(); }
      x.save(); x.translate(X, Y); x.beginPath(); if (heading != null) { x.rotate(heading * Math.PI / 180); x.moveTo(0, -17); x.lineTo(12, 14); x.lineTo(0, 7); x.lineTo(-12, 14); x.closePath(); } else x.arc(0, 0, 10, 0, 7); x.lineWidth = 6; x.strokeStyle = '#fff'; x.stroke(); x.fillStyle = '#12333c'; x.fill(); x.restore();
    }
  });
}
const centre = () => { if (!fix) return; tX = v.clientWidth / 2 - fix.g[0] * s; tY = v.clientHeight * .6 - fix.g[1] * s; };
function setFollow(f) { follow = f; $('follow').setAttribute('aria-pressed', f); if (f) { centre(); draw(); } }
function fit() { const w = v.clientWidth, h = v.clientHeight; s = Math.min(w / W, h / H); tX = (w - W * s) / 2; tY = (h - H * s) / 2; draw(); }
function zoom(f, a, b) { const n = Math.min(12, Math.max(.1, s * f)); tX = a - (a - tX) * n / s; tY = b - (b - tY) * n / s; s = n; if (follow) centre(); draw(); }
function showTip() { const t = $('tip'); t.hidden = !pin || !D; if (t.hidden) return; const [a, b] = ramp ? ramp.slice(2) : words(here(pin)), e = document.createElement('b'); e.textContent = a; t.replaceChildren(e, b); }
let sized = false; new ResizeObserver(() => { const k = devicePixelRatio || 1; v.width = v.clientWidth * k; v.height = v.clientHeight * k; if (!sized && v.clientWidth) { sized = true; fit(); } else { if (follow) centre(); draw(); } }).observe($('m'));
const ps = new Map(); let mv = 0; const pos = e => { const b = v.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
v.onpointerdown = e => { v.setPointerCapture(e.pointerId); if (!ps.size) mv = 0; ps.set(e.pointerId, pos(e)); };
v.onpointermove = e => {
  if (!ps.has(e.pointerId)) return; const a = ps.get(e.pointerId), b = pos(e);
  if (ps.size === 1) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]); mv += d; if (mv < 8) return; if (follow) setFollow(false); tX += b[0] - a[0]; tY += b[1] - a[1]; }
  else { const q = [...ps].find(z => z[0] !== e.pointerId)[1]; mv = 99; zoom(Math.hypot(b[0] - q[0], b[1] - q[1]) / Math.max(1, Math.hypot(a[0] - q[0], a[1] - q[1])), (b[0] + q[0]) / 2, (b[1] + q[1]) / 2); }
  ps.set(e.pointerId, b); draw();
};
v.onpointerup = e => { const b = pos(e); ps.delete(e.pointerId); if (!ps.size && mv < 8) { const g = [(b[0] - tX) / s, (b[1] - tY) / s]; ramp = s > .14 && land?.ramps.find(r => metres(r, g) * s / CELL < 24) || null; pin = pin && metres(pin, g) * s / CELL < 20 ? null : ramp ? ramp.slice(0, 2) : g; showTip(); draw(); } };
v.onpointercancel = e => ps.delete(e.pointerId);
v.addEventListener('wheel', e => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0015), ...pos(e)); }, { passive: false });
$('in').onclick = () => zoom(1.5, v.clientWidth / 2, v.clientHeight / 2); $('out').onclick = () => zoom(1 / 1.5, v.clientWidth / 2, v.clientHeight / 2);
$('follow').onclick = () => fix ? setFollow(!follow) : fit();
$('go').onclick = () => watch == null ? start() : stop();
// ---------- logging ----------
const stamp = () => ({ t: fix.t, lat: +fix.lat.toFixed(6), lon: +fix.lon.toFixed(6), acc: Math.round(fix.acc), level: lvl(), levelAt: level.at });
let held = null;
$('log').onclick = () => { held = stamp(); const d = here(fix.g); held.map = d.ft != null ? +d.ft.toFixed(1) : null; held.mapKind = d.kind; $('lhint').textContent = 'The map says: ' + words(d)[0].toLowerCase() + '.'; $('ft').value = ''; $('dlog').returnValue = ''; $('dlog').showModal(); };
$('dlog').onclose = async () => { const f = parseFloat($('ft').value); if ($('dlog').returnValue !== 'ok' || !(f >= 0)) return; try { await addNote({ type: 'depth', ft: f, ...held }); flash('Saved ' + f + ' ft.'); } catch { flash('Could not save that. Your phone’s storage may be full.'); } };
$('mark').onclick = async () => { try { await addNote({ type: 'hazard', ...stamp() }); flash('Hazard marked here.'); } catch { flash('Could not save that. Your phone’s storage may be full.'); } };
let fl = 0; function flash(t) { const e = $('tip'); e.hidden = false; e.textContent = t; clearTimeout(fl); fl = setTimeout(showTip, 3000); }
$('more').onclick = () => { $('dmore').showModal(); count().catch(() => { }); };
$('lv').oninput = () => { level = { ft: +$('lv').value, at: Date.now(), src: 'you' }; store.set('level', level); paint(); };
$('dr').oninput = () => { draft = +$('dr').value; store.set('draft', draft); paint(); };
$('leg').open = store.get('legend', true); $('leg').ontoggle = () => { if (watch == null) store.set('legend', $('leg').open); }; // folds by itself under way, so it never hides the boat
$('live').onclick = () => getLevel(true);
$('snd').checked = sound; $('trk').checked = track; $('snd').onchange = e => store.set('sound', sound = e.target.checked); $('trk').onchange = e => store.set('track', track = e.target.checked);
$('exp').onclick = async () => {
  const data = { app: 'Falls Lake depth', saved: new Date().toISOString(), notes: notes.map(({ g, ...n }) => n), track: await tx('track', 'readonly', a => a.getAll()) };
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })); a.download = 'falls-lake-' + new Date().toISOString().slice(0, 10) + '.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1e4);
};
let sure = 0; $('del').onclick = async e => { if (Date.now() - sure > 5000) { sure = Date.now(); e.target.textContent = 'Tap again to delete'; setTimeout(() => e.target.textContent = 'Delete all', 5000); return; } sure = 0; await tx('track', 'readwrite', a => a.clear()); await tx('notes', 'readwrite', a => a.clear()); notes = []; trail = []; e.target.textContent = 'Delete all'; count(); draw(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) { awake(); getLevelIfOld(); } });
addEventListener('online', getLevelIfOld); setInterval(getLevelIfOld, HOUR / 4); setInterval(() => { if (watch != null && fix && Date.now() - fix.t > 15000) { fix = null; ahead = null; status(); draw(); } }, 5000);
paint(); load().catch(e => { console.error(e); say('Map didn’t load', 'Close the app and open it again with a signal.'); }); loadLand().catch(e => console.warn(e)); readAll().catch(() => { }); getLevelIfOld(); document.fonts?.ready.then(draw);
if ('serviceWorker' in navigator) {
  const had = navigator.serviceWorker.controller; // after an update, reload once, but never while under way
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had && watch == null && !document.querySelector('dialog[open]')) location.reload(); });
  navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
}
