// Turns blocks of grid cells into smooth outlines. Shallow areas may grow by up to half a cell (5 m) but keep every cell centre.
export const T = 64, A = 4, N = T + 2 * A; // tile size and overlap, in cells
const RANK = [0, 6, 5, 4, 3, 0, 2, 1, 0]; // class to shallowness: 0 deepest or unknown, 5 too shallow, 6 above water
const SEG = { 1: [[3, 0]], 2: [[0, 1]], 3: [[3, 1]], 4: [[1, 2]], 5: [[1, 0], [3, 2]], 6: [[0, 2]], 7: [[3, 2]], 8: [[2, 3]], 9: [[2, 0]], 10: [[0, 3], [2, 1]], 11: [[2, 1]], 12: [[1, 3]], 13: [[1, 0]], 14: [[0, 3]] };
const M = N + 2;
function rings(mask, iso) {
  const F = new Float32Array(M * M); let any = false;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = Math.min(N - 1, Math.max(0, x + a)), Y = Math.min(N - 1, Math.max(0, y + b)); if (mask[Y * N + X]) s += (2 - Math.abs(a)) * (2 - Math.abs(b)) / 16; }
    const m = mask[y * N + x]; if (m) any = true; F[(y + 1) * M + x + 1] = m ? Math.max(s, .7) : Math.min(s, iso < .5 ? .5 : .3);
  }
  if (!any) return [];
  const next = new Map(), pt = new Map(), id = (x, y, e) => e === 0 ? 2 * (y * M + x) : e === 2 ? 2 * ((y + 1) * M + x) : e === 3 ? 2 * (y * M + x) + 1 : 2 * (y * M + x + 1) + 1;
  for (let y = 0; y < M - 1; y++) for (let x = 0; x < M - 1; x++) {
    const a = F[y * M + x], b = F[y * M + x + 1], c = F[(y + 1) * M + x + 1], d = F[(y + 1) * M + x];
    const k = (a > iso) | (b > iso) << 1 | (c > iso) << 2 | (d > iso) << 3; if (!SEG[k]) continue;
    const P = e => { const i = id(x, y, e); if (!pt.has(i)) { const t = (p, q) => (iso - p) / (q - p); pt.set(i, e === 0 ? [x + t(a, b), y] : e === 1 ? [x + 1, y + t(b, c)] : e === 2 ? [x + t(d, c), y + 1] : [x, y + t(a, d)]); } return i; };
    for (const [f, g] of SEG[k]) next.set(P(f), P(g));
  }
  const out = [];
  while (next.size) { const first = next.keys().next().value, r = []; let i = first; do { r.push(pt.get(i)); const j = next.get(i); next.delete(i); i = j; } while (i !== first && i !== undefined); out.push(r); }
  return out; // in tile units, where cell x covers x+.5 to x+1.5
}
export function tile(classAt, tx, ty) { // returns outlines in grid units
  const ox = tx * T - A, oy = ty * T - A, c = new Uint8Array(N * N), r = new Int8Array(N * N); let any = false;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const k = c[y * N + x] = classAt(ox + x, oy + y); if (k) any = true; r[y * N + x] = k ? RANK[k] : -1; }
  if (!any) return null;
  for (let pass = 0; pass < 2; pass++) { const q = r.slice(); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (q[y * N + x] < 0) { let m = -1; for (let b = Math.max(0, y - 1); b <= Math.min(N - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(N - 1, x + 1); a++) m = Math.max(m, q[b * N + a]); r[y * N + x] = m; } }
  const go = (f, iso) => rings(Uint8Array.from(r, f), iso).map(g => g.map(([x, y]) => [ox + x - .5, oy + y - .5]));
  return { water: go((_, i) => c[i] > 0 ? 1 : 0, .5), unknown: go((_, i) => c[i] === 5 ? 1 : 0, .5), depth: [1, 2, 3, 4, 5, 6].map(k => go(v => v >= k ? 1 : 0, .27)) };
}
export function curve(path, rs) { // soft corners through the middle of each side
  for (const r of rs) { const n = r.length, m = i => { const a = r[i % n], b = r[(i + 1) % n]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }; path.moveTo(...m(0)); for (let i = 1; i <= n; i++) path.quadraticCurveTo(...r[i % n], ...m(i)); path.closePath(); }
  return path;
}
