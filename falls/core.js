// Pure maths: no page or phone access, so it can be tested on its own.
export const W = 2250, H = 2033, CELL = 10, E0 = 696750, N0 = 3998530; // 10 m grid, UTM zone 17N
export const LOW = 245.08; // lowest lake level a satellite image covers
// class: 0 land or unmapped, 1 above water, 2 too shallow, 3 caution, 4 to 10 ft, 5 unknown, 6 to 20, 7 to 30, 8 deeper
export function toGrid(lat, lon) {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), ep = e2 / (1 - e2), r = Math.PI / 180;
  const p = lat * r, s = Math.sin(p), c = Math.cos(p), t = Math.tan(p) ** 2, C = ep * c * c, A = (lon + 81) * r * c;
  const n = a / Math.sqrt(1 - e2 * s * s);
  const M = a * ((1 - e2 / 4 - 3 * e2 ** 2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 ** 2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p)
    + (15 * e2 ** 2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  const E = 500000 + .9996 * n * (A + (1 - t + C) * A ** 3 / 6 + (5 - 18 * t + t * t + 72 * C - 58 * ep) * A ** 5 / 120);
  const N = .9996 * (M + n * Math.tan(p) * (A * A / 2 + (5 - t + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * t + t * t + 600 * C - 330 * ep) * A ** 6 / 720));
  return [(E - E0) / CELL, (N0 - N) / CELL];
}
const big = d => d >= 30 ? 8 : d >= 20 ? 7 : d >= 10 ? 6 : 4;
export function cls(c, g, level, draft) {
  if (!c) return 0;
  if (c === 2) return 5;
  if (c === 1) { const d = Math.max(level - LOW, level - (205 + g / 5)); return d < draft ? 5 : d < draft + 2 ? 3 : big(d); }
  const d = level - (244 + c / 20);
  return d <= 0 ? 1 : d < draft ? 2 : d < draft + 2 ? 3 : big(d);
}
// kind: none, unknown, dry, seen (from satellites), least (at least this deep), rough (old maps)
export function depthAt(c, g, level) {
  if (!c) return { kind: 'none' };
  if (c === 2) return { kind: 'unknown' };
  if (c === 1) {
    const least = level - LOW, est = level - (205 + g / 5);
    if (est >= least + 1.5) return { kind: 'rough', ft: est, least };
    return least < 1 ? { kind: 'unknown' } : { kind: 'least', ft: least };
  }
  const ft = level - (244 + c / 20);
  return ft <= 0 ? { kind: 'dry', ft } : { kind: 'seen', ft };
}
export const bearing = (a, b) => (Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI + 360) % 360;
export const metres = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) * CELL;
// Looks along the heading, three cells wide, for the distance covered in `secs`. Returns the first hazard.
// Shallow water needs two cells together, so one odd cell does not raise an alarm.
export function lookAhead(classAt, pos, heading, speed, secs = 30) {
  const reach = Math.max(150, speed * secs), r = heading * Math.PI / 180, ux = Math.sin(r), uy = -Math.cos(r);
  let before = 0, soft = null, gap = null;
  for (let m = 10; m <= reach; m += 10) {
    let n = 0, c3 = 0, none = 0, unk = 0;
    for (const o of [-1, 0, 1]) {
      const k = classAt(pos[0] + ux * m / CELL - uy * o, pos[1] + uy * m / CELL + ux * o);
      if (k === 1 || k === 2) n++; else if (k === 3) c3++; else if (k === 0) none++; else if (k === 5) unk++;
    }
    if (n + before >= 2) return { kind: 'shallow', m: before ? m - 10 : m };
    before = n;
    if (!gap && none === 3) { gap = { kind: 'edge', m }; if (!soft) return gap; return soft; }
    if (!soft && unk >= 2) soft = { kind: 'unknown', m };
    if (!soft && c3 >= 2) soft = { kind: 'caution', m };
  }
  return soft;
}
