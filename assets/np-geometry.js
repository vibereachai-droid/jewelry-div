/* Name pendant: geometry. Letters, diamond cuts, stone placement and chain. No DOM and no scene in here.
   Units: letters are built in "em" (1 = font size) and scaled to millimeters by the scene. */
import * as THREE from './three.module.min.js';

export const DEPTH = 0.05, BEVEL = 0.026; let GROW = 0.013;    // slab, rounded edge, and how much every stroke is thickened
export const FRONT = DEPTH / 2 + BEVEL;                        // z of the front face
const V2 = THREE.Vector2, V3 = THREE.Vector3, D = Math.PI / 180;

/* ---------- letters ---------- */

const area = (p) => { let a = 0; for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j].x * p[i].y - p[i].x * p[j].y; return a / 2; };
const inside = (q, p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i].y > q.y) !== (p[j].y > q.y) && q.x < (p[j].x - p[i].x) * (q.y - p[i].y) / (p[j].y - p[i].y) + p[i].x) c = !c; return c; };

function flatten(glyph, upm) {
  const out = []; let cur = null, x = 0, y = 0; const k = 1 / upm;
  const push = (a, b) => { const l = cur[cur.length - 1]; if (!l || Math.hypot(l.x - a, l.y - b) > 0.0012) cur.push(new V2(a, b)); };
  for (const c of glyph.path.commands) {
    if (c.type === 'M') { if (cur) out.push(cur); cur = []; push(c.x * k, c.y * k); }
    else if (c.type === 'L') push(c.x * k, c.y * k);
    else if (c.type === 'Q' || c.type === 'C') {
      const n = c.type === 'Q' ? 6 : 9;
      for (let i = 1; i <= n; i++) {
        const t = i / n, s = 1 - t;
        if (c.type === 'Q') push((s * s * x + 2 * s * t * c.x1 + t * t * c.x) * k, (s * s * y + 2 * s * t * c.y1 + t * t * c.y) * k);
        else push((s * s * s * x + 3 * s * s * t * c.x1 + 3 * s * t * t * c.x2 + t * t * t * c.x) * k, (s * s * s * y + 3 * s * s * t * c.y1 + 3 * s * t * t * c.y2 + t * t * t * c.y) * k);
      }
    } else if (c.type === 'Z') { if (cur) out.push(cur); cur = null; }
    if (c.x !== undefined) { x = c.x; y = c.y; }
  }
  if (cur) out.push(cur);
  return out.map((p) => { while (p.length > 2 && p[0].distanceTo(p[p.length - 1]) < 0.0012) p.pop(); return p; }).filter((p) => p.length > 2 && Math.abs(area(p)) > 1e-5);
}

/* Extrudes one glyph with THREE.ExtrudeGeometry, then gives the side walls smooth normals. */
function extrude(shapes) {
  const g = new THREE.ExtrudeGeometry(shapes, { depth: DEPTH, bevelEnabled: true, bevelThickness: BEVEL, bevelSize: GROW, bevelSegments: 4, steps: 1, curveSegments: 1 });
  g.translate(0, 0, -DEPTH / 2);
  const P = g.attributes.position.array, n = P.length / 3, N = new Float32Array(P.length), map = new Map(), F = new Float32Array(P.length / 3);
  const caps = g.groups.filter((q) => q.materialIndex === 0), isCap = new Uint8Array(n);
  caps.forEach((q) => isCap.fill(1, q.start, q.start + q.count));
  for (let i = 0; i < n; i += 3) {
    const a = i * 3, ux = P[a + 3] - P[a], uy = P[a + 4] - P[a + 1], uz = P[a + 5] - P[a + 2], vx = P[a + 6] - P[a], vy = P[a + 7] - P[a + 1], vz = P[a + 8] - P[a + 2];
    let x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx; const l = Math.hypot(x, y, z) || 1;
    F[i] = x / l; F[i + 1] = y / l; F[i + 2] = z / l;
    if (isCap[i]) continue;
    for (let v = i; v < i + 3; v++) { const key = Math.round(P[v * 3] * 2e4) + ',' + Math.round(P[v * 3 + 1] * 2e4) + ',' + Math.round(P[v * 3 + 2] * 2e4); let s = map.get(key); if (!s) map.set(key, s = []); s.push(i); s.key = key; }
  }
  for (let i = 0; i < n; i += 3) for (let v = i; v < i + 3; v++) {
    if (isCap[i]) { N[v * 3 + 2] = F[i + 2] > 0 ? 1 : -1; continue; }
    const s = map.get(Math.round(P[v * 3] * 2e4) + ',' + Math.round(P[v * 3 + 1] * 2e4) + ',' + Math.round(P[v * 3 + 2] * 2e4)); let x = 0, y = 0, z = 0;
    for (const f of s) if (F[f] * F[i] + F[f + 1] * F[i + 1] + F[f + 2] * F[i + 2] > 0.55) { x += F[f]; y += F[f + 1]; z += F[f + 2]; }
    const l = Math.hypot(x, y, z) || 1; N[v * 3] = x / l; N[v * 3 + 1] = y / l; N[v * 3 + 2] = z / l;
  }
  g.dispose();
  return { P: new Float32Array(P), N };
}

/* One prepared glyph: outlines, extruded mesh and the position of its dot. Kept in a small cache so typing stays instant. */
export function prepareGlyph(font, glyph, ch, goldDot) {
  let c = flatten(glyph, font.unitsPerEm); if (!c.length) return { empty: true, adv: glyph.advanceWidth / font.unitsPerEm };
  const big = c.reduce((a, b) => Math.abs(area(b)) > Math.abs(area(a)) ? b : a), sg = Math.sign(area(big));
  let dot = null;
  if (ch === 'i' || ch === 'j') {
    const outer = c.filter((p) => Math.sign(area(p)) === sg), lo = (p) => Math.min(...p.map((q) => q.y)), hi = (p) => Math.max(...p.map((q) => q.y));
    if (outer.length > 1) {
      const top = outer.reduce((a, b) => lo(b) > lo(a) ? b : a), rest = outer.filter((p) => p !== top);
      if (lo(top) > Math.max(...rest.map(hi)) - 0.08) {
        const b = new THREE.Box2().setFromPoints(top), m = b.getCenter(new V2()), s = b.getSize(new V2());
        dot = { x: m.x, y: m.y, r: Math.max(s.x, s.y) / 2 };
        if (!goldDot) c = c.filter((p) => p !== top);
      }
    }
  }
  const outers = c.filter((p) => Math.sign(area(p)) === sg), holes = c.filter((p) => Math.sign(area(p)) !== sg), shapes = outers.map((p) => new THREE.Shape(p));
  for (const h of holes) { let best = -1; outers.forEach((o, i) => { if (inside(h[0], o) && (best < 0 || Math.abs(area(o)) < Math.abs(area(outers[best])))) best = i; }); if (best >= 0) shapes[best].holes.push(new THREE.Path(h)); }
  return { adv: glyph.advanceWidth / font.unitsPerEm, contours: c, sg, dot, ...extrude(shapes) };
}

/* ---------- the finished silhouette as a small picture: used for rounding, joins and stone placement ---------- */

const cv = typeof document !== 'undefined' ? document.createElement('canvas') : null;
function silhouette(items, box, res) {
  const W = Math.min(2048, Math.ceil((box.x1 - box.x0) * res)), H = Math.ceil((box.y1 - box.y0) * res);
  cv.width = W; cv.height = H; const c = cv.getContext('2d', { willReadFrequently: true });
  c.fillStyle = c.strokeStyle = '#fff'; c.lineJoin = 'round'; c.setTransform(res, 0, 0, res, -box.x0 * res, -box.y0 * res); c.lineWidth = 2 * GROW;
  for (const it of items) {
    c.beginPath();
    for (const p of it.g.contours) { p.forEach((q, i) => i ? c.lineTo(q.x + it.x, q.y) : c.moveTo(q.x + it.x, q.y)); c.closePath(); }
    c.fill('nonzero'); c.stroke();
  }
  const d = c.getImageData(0, 0, W, H).data, m = new Uint8Array(W * H); for (let i = 0; i < m.length; i++) m[i] = d[i * 4 + 3] > 127 ? 1 : 0;
  c.setTransform(1, 0, 0, 1, 0, 0);
  return { W, H, m, res, x0: box.x0, y0: box.y0, at(x, y) { const i = Math.floor((x - this.x0) * res), j = Math.floor((y - this.y0) * res); return i < 0 || j < 0 || i >= W || j >= H ? 0 : m[j * W + i]; } };
}

/* Rounded, pillow-like surface over the strokes. Solves lap(h) = -1 inside the letters: across any stroke sqrt(2h) is a half circle,
   so thick and thin strokes both read as rounded, polished gold. Returns a normal map (half float) and the local half width. */
const HALF = new Uint16Array(4097); for (let i = 0; i <= 4096; i++) HALF[i] = THREE.DataUtils.toHalfFloat(i / 2048 - 1);
function pillow(s) {
  const { W, H, m } = s, h = new Float32Array(W * H), idx = [[], []];
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) if (m[j * W + i]) idx[(i + j) & 1].push(j * W + i);
  const A = idx.map((q) => Int32Array.from(q)), w = 1.86;
  for (let it = 0; it < 44; it++) for (const q of A) for (let k = 0; k < q.length; k++) { const p = q[k]; h[p] += w * ((h[p - 1] + h[p + 1] + h[p - W] + h[p + W] + 1) / 4 - h[p]); }
  const t = new Uint16Array(W * H * 2); t.fill(HALF[2048]);
  let nx = new Float32Array(W * H), ny = new Float32Array(W * H);
  for (const q of A) for (const p of q) {
    const gx = (h[p + 1] - h[p - 1]) / 2, gy = (h[p + W] - h[p - W]) / 2, z = Math.sqrt(Math.max(2 * h[p], 0)) / 0.74, l = Math.hypot(gx, gy, z) || 1;
    nx[p] = -gx / l; ny[p] = -gy / l;
  }
  for (let r = 0; r < 2; r++) { // a light smoothing removes pixel steps along the edges
    const ax = nx.slice(), ay = ny.slice();
    for (const q of A) for (const p of q) { let sx = 2 * nx[p], sy = 2 * ny[p], c = 2; for (const o of [p - 1, p + 1, p - W, p + W]) if (m[o]) { sx += nx[o]; sy += ny[o]; c++; } ax[p] = sx / c; ay[p] = sy / c; }
    nx = ax; ny = ay;
  }
  for (const q of A) for (const p of q) for (const o of [p, p - 1, p + 1, p - W, p + W]) if (o === p || !m[o]) { t[o * 2] = HALF[Math.round((nx[p] + 1) * 2048)]; t[o * 2 + 1] = HALF[Math.round((ny[p] + 1) * 2048)]; }
  s.h = h;
  return t;
}

/* Separate pieces of the silhouette, to be joined with small gold bridges. */
function pieces(s) {
  const st = 2, w = Math.floor(s.W / st), h = Math.floor(s.H / st), L = new Int16Array(w * h), out = []; const on = (i) => s.m[Math.floor(i / w) * st * s.W + (i % w) * st];
  for (let i = 0; i < w * h; i++) if (!L[i] && on(i)) {
    const id = out.length + 1, q = [i], edge = []; L[i] = id; let n = 0;
    while (q.length) {
      const p = q.pop(), x = p % w, y = (p / w) | 0; n++; let e = false;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const o = Y * w + X; if (!on(o)) e = true; else if (!L[o]) { L[o] = id; q.push(o); } }
      if (e) edge.push([s.x0 + (x + .5) * st / s.res, s.y0 + (y + .5) * st / s.res]);
    }
    if (n > 12) out.push({ edge });
  }
  return out;
}
function bridge(a, b) { let d = 1e9, r = null; const sa = Math.max(1, (a.length / 260) | 0), sb = Math.max(1, (b.length / 260) | 0); for (let i = 0; i < a.length; i += sa) for (let j = 0; j < b.length; j += sb) { const q = Math.hypot(a[i][0] - b[j][0], a[i][1] - b[j][1]); if (q < d) { d = q; r = [a[i], b[j]]; } } return { d, r }; }

/* ---------- a whole name ---------- */

export function buildName(font, cache, text, o) {
  GROW = o.grow ?? 0.013; const T = [performance.now()], lapse = () => T.push(performance.now());
  const chars = [...text], items = []; let pen = 0, prev = null; const space = 0.2;
  chars.forEach((ch, i) => {
    const gl = font.charToGlyph(ch); if (ch === ' ') { pen += space; prev = null; return; }
    const dotKey = (ch === 'i' || ch === 'j') && !o.diamonds ? 'g' : '', key = gl.index + ch + dotKey;
    let g = cache.get(key); if (!g) { g = prepareGlyph(font, gl, ch, !!dotKey); cache.set(key, g); if (cache.size > 90) cache.delete(cache.keys().next().value); }
    if (prev) pen += font.getKerningValue(prev, gl) / font.unitsPerEm;
    if (!g.empty) items.push({ g, x: pen, i, ch });
    pen += g.adv; prev = gl;
  });
  if (!items.length) return null;
  // bring neighbors together until their strokes really overlap, like a cut and soldered name
  const rows = 160, y0 = -0.6, y1 = 1.2, row = (y) => Math.min(rows - 1, Math.max(0, Math.floor((y - y0) / (y1 - y0) * rows)));
  const prof = (g) => { if (g.pf) return g.pf; const l = new Float32Array(rows).fill(9), r = new Float32Array(rows).fill(-9); for (const p of g.contours) for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const n = Math.max(1, Math.ceil(Math.abs(p[i].y - p[j].y) * rows)); for (let k = 0; k <= n; k++) { const y = row(p[j].y + (p[i].y - p[j].y) * k / n), x = p[j].x + (p[i].x - p[j].x) * k / n; l[y] = Math.min(l[y], x - GROW); r[y] = Math.max(r[y], x + GROW); } } return g.pf = { l, r }; };
  lapse(); let pull = 0;
  for (let k = 1; k < items.length; k++) {
    items[k].x -= pull;
    if (items[k].i !== items[k - 1].i + 1) continue;
    const a = prof(items[k - 1].g), b = prof(items[k].g), dx = items[k].x - items[k - 1].x; let s = 0;
    const lap = (t) => { let n = 0; for (let y = 0; y < rows; y++) if (a.r[y] > -5 && b.l[y] < 5 && a.r[y] - (b.l[y] + dx - t) > 0.012) n++; return n; };
    if (lap(0) > 9) { while (s > -0.2 && lap(s) > 9) s -= 0.01; } else while (s <= 0.16 && lap(s) < 3) s += 0.01; // never melted together, never apart
    if (s <= 0.16) { items[k].x -= s; pull += s; }
  }
  const bb = new THREE.Box2(); for (const it of items) for (const p of it.g.contours) for (const q of p) bb.expandByPoint(new V2(q.x + it.x, q.y));
  bb.expandByScalar(GROW);
  const pad = 0.05, box = { x0: bb.min.x - pad, x1: bb.max.x + pad, y0: bb.min.y - pad, y1: bb.max.y + pad }, res = Math.min(420, 2040 / (box.x1 - box.x0), o.maxRes || 420), s = silhouette(items, box, res); lapse(); const normals = pillow(s); lapse();

  // merged mesh of all letters
  let n = 0; for (const it of items) n += it.g.P.length; const P = new Float32Array(n), N = new Float32Array(n); let k = 0;
  for (const it of items) { P.set(it.g.P, k); N.set(it.g.N, k); for (let i = k; i < k + it.g.P.length; i += 3) P[i] += it.x; k += it.g.P.length; }

  // accent diamonds: every i and j dot, or one stone before the first letter
  const accents = [], R = o.accentRadius;
  if (o.diamonds) {
    for (const it of items) if (it.g.dot) { let y = it.g.dot.y; const x = it.x + it.g.dot.x; while (y < 1.3 && ring(s, x, y - (o.accentHeight - 0.01) * 0, R * 0.96, o.accentHeight * 0.98)) y += 0.01; accents.push({ x, y }); }
    if (!accents.length) { const f = items[0], ys = f.g.contours.flat().map((q) => q.y), mid = Math.min(...ys) * .35 + Math.max(...ys) * .65 * .55; let x = f.x + Math.min(...f.g.contours.flat().map((q) => q.x)); x -= 0.3; while (!ring(s, x + 0.01, mid, R, o.accentHeight) && x < bb.max.x) x += 0.01; accents.push({ x: x - 0.012, y: mid, lead: true }); }
  }
  // bridges
  const parts = pieces(s), rods = []; const joined = parts.splice(0, 1);
  while (parts.length) { let best = null; parts.forEach((p, i) => joined.forEach((q) => { const b = bridge(q.edge, p.edge); if (!best || b.d < best.d) best = { ...b, i }; })); joined.push(parts.splice(best.i, 1)[0]); if (best.d < 0.6) rods.push(best.r); }
  const edges = joined.flatMap((q) => q.edge);
  for (const a of accents) { const b = bridge([[a.x, a.y]], edges); if (b.r) rods.push([[a.x, a.y], b.r[1]]); a.foot = b.r && b.r[1]; }

  lapse();
  // chain loops: outer top corners of the first and last letters
  const corner = (it, dir) => { let b = -1e9, r = null; const body = it.g.contours.reduce((m, p) => Math.abs(area(p)) > Math.abs(area(m)) ? p : m); for (const q of body) { if (accents.some((a) => Math.hypot((q.x + it.x - a.x) / (R + .1), (q.y - a.y) / (o.accentHeight + .1)) < 1)) continue; const v = dir * q.x * .75 + q.y; if (v > b) { b = v; r = q; } } r ||= it.g.contours[0][0]; return new V2(r.x + it.x, r.y); };
  const e = 0.72, L = corner(items[0], -1).add(new V2(-e, 0.7).multiplyScalar(GROW)), Rr = corner(items[items.length - 1], 1).add(new V2(e, 0.7).multiplyScalar(GROW));
  const stones = o.diamonds && o.pave !== 'none' ? placeStones(items, s, accents, [L, Rr], o) : []; lapse();
  const full = bb.clone(); stones.forEach((q) => { full.expandByPoint(new V2(q.x - q.r, q.y - q.r)); full.expandByPoint(new V2(q.x + q.r, q.y + q.r)); }); accents.forEach((a) => { full.expandByPoint(new V2(a.x - R, a.y - o.accentHeight)); full.expandByPoint(new V2(a.x + R, a.y + o.accentHeight)); });
  return { P, N, normals, W: s.W, H: s.H, box: { x0: s.x0, y0: s.y0, x1: s.x0 + s.W / res, y1: s.y0 + s.H / res }, bounds: full, letters: bb, chars: items.map((q) => q.ch), accents, rods, stones, left: L, right: Rr, count: items.length, ms: T.slice(1).map((t, i) => Math.round(t - T[i])) };
}

/* true when any gold touches an oval of the given size */
function ring(s, x, y, rx, ry) { if (s.at(x, y)) return true; for (const f of [1, .55]) for (let a = 0; a < 20; a++) if (s.at(x + Math.cos(a * Math.PI / 10) * rx * f, y + Math.sin(a * Math.PI / 10) * ry * f)) return true; return false; }

/* Every place that holds a small diamond: position, size, which letter it belongs to, and the direction that points away from the gold.
   light: along the lowest edge. full: the same, plus the middle of every stroke. outline: all the way around every letter. */
function placeStones(items, s, accents, loops, o) {
  const around = o.pave === 'outline', r = o.paveRadius * (around ? .8 : 1), out = [], gap = 2.05, lift = GROW + r * (around ? .66 : .74);
  const free = (x, y, q) => { for (const p of out) if (Math.hypot(p.x - x, p.y - y) < (p.r + q) * gap / 2) return false; for (const a of accents) if (Math.hypot((a.x - x) / (o.accentRadius + q * 1.4), (a.y - y) / (o.accentHeight + q * 1.4)) < 1) return false; for (const l of loops) if (Math.hypot(l.x - x, l.y - y) < q + .035) return false; return true; };
  items.forEach((it, letter) => { for (const p of it.g.contours) {
    const up = it.g.sg, L = p.length; if (!around && Math.sign(area(p)) !== up) continue;
    for (let i = 0; i < L; i++) {
      const a = p[i], b = p[(i + 1) % L], len = a.distanceTo(b), nx = (b.y - a.y) / len * up, ny = -(b.x - a.x) / len * up; if (!around && ny > -0.42) continue;
      const m = Math.max(1, Math.ceil(len / (around ? .004 : .006)));
      for (let k = 0; k < m; k++) {
        const t = k / m, x = a.x + (b.x - a.x) * t + it.x + nx * lift, y = a.y + (b.y - a.y) * t + ny * lift;
        if (!free(x, y, r) || ring(s, x, y, r * .55, r * .55) || (around && (s.at(x + nx * r * 1.25, y + ny * r * 1.25) || s.at(x + nx * r * 1.9, y + ny * r * 1.9)))) continue; // no stones squeezed into narrow gaps
        if (!around) { let hit = false; for (let q = y - r; q > s.y0; q -= .012) if (s.at(x, q)) { hit = true; break; } if (hit) continue; }
        out.push({ x, y, r, under: true, letter, a: Math.atan2(ny, nx) });
      }
    }
  } });
  if (o.pave === 'full') {
    const c = [], { W, H, h, res } = s, min = r * .92 * res;
    for (let j = 2; j < H - 2; j += 1) for (let i = 2; i < W - 2; i += 1) { const p = j * W + i, v = h[p]; if (v <= 0) continue; const a = Math.sqrt(2 * v); if (a < min) continue; if ((v >= h[p - 1] && v >= h[p + 1]) || (v >= h[p - W] && v >= h[p + W]) || (v >= h[p - W - 1] && v >= h[p + W + 1]) || (v >= h[p - W + 1] && v >= h[p + W - 1])) { const g = Math.hypot(h[p + 1] - h[p - 1], h[p + W] - h[p - W]) / 2; if (g < a * .3) c.push([s.x0 + (i + .5) / res, s.y0 + (j + .5) / res, a / res]); } }
    const mid = items.map((it) => { let a = 9, b = -9; for (const p of it.g.contours) for (const q of p) { a = Math.min(a, q.x); b = Math.max(b, q.x); } return it.x + (a + b) / 2; });
    let cur = c.length ? c.reduce((a, b) => a[0] - a[1] * .4 < b[0] - b[1] * .4 ? a : b) : null, last = null;
    while (cur) {
      const q = Math.min(r, cur[2] * .8), st = { x: cur[0], y: cur[1], r: q, under: false, letter: mid.reduce((b, v, i) => Math.abs(v - cur[0]) < Math.abs(mid[b] - cur[0]) ? i : b, 0), a: last ? last.a : 0 }; out.push(st); let bd = 1e9, nx = null;
      for (let i = c.length - 1; i >= 0; i--) { const e = c[i], w = Math.min(r, e[2] * .8), d = Math.hypot(e[0] - cur[0], e[1] - cur[1]); if (d < (q + w) * gap / 2) { c.splice(i, 1); continue; } if (d < bd && free(e[0], e[1], w)) { bd = d; nx = e; } }
      if (nx && bd < r * 3.4) st.a = Math.atan2(nx[1] - st.y, nx[0] - st.x) + Math.PI / 2; last = nx && bd < r * 3.4 ? st : null;
      cur = nx;
    }
  }
  const n = {}; for (const p of out) p.id = p.letter + ':' + (n[p.letter] = (n[p.letter] ?? -1) + 1);
  return out;
}

/* ---------- diamond cuts ---------- */

/* Each cut is a list of facet planes (n.p = d). The table faces +z and the girdle is at z = 0. The shader traces light through these same planes. */
export const CUTS = ['Round', 'Radiant', 'Princess'];

export function cutPlanes(name) {
  const P = [], g = 0.02, add = (x, y, z, d) => { const l = Math.hypot(x, y, z); P.push([x / l, y / l, z / l, d / l]); }, tilt = (a, t, up, d) => add(Math.cos(a * D) * t, Math.sin(a * D) * t, up, d);
  if (name === 'Round') { // 57 facets: 57 % table, crown 34.5 degrees, pavilion 40.9 degrees
    const table = .57, tc = Math.tan(34.5 * D), tp = Math.tan(40.9 * D), c0 = (1 - table) * tc; add(0, 0, 1, g + c0);
    for (let a = 0; a < 360; a += 45) {
      tilt(a, tc, 1, tc + g); tilt(a, tp, -1, tp + g);
      for (const d of [11.25, 33.75]) { tilt(a + d, tc * 1.234, 1, tc * 1.234 + g); tilt(a + d, tp * 1.055, -1, tp * 1.055 + g); }
      const t = tc * .582; tilt(a + 22.5, t, 1, t * table * .935 + g + c0);
    }
    return { planes: P, hw: 1, hh: 1, outline: Array.from({ length: 72 }, (_, i) => new V2(Math.cos((i * 5 + .13) * D), Math.sin((i * 5 + .13) * D))) };
  }
  const sq = name === 'Princess', hw = sq ? .92 : 1, hh = sq ? .92 : 1.14, c = sq ? 0 : .3;
  const outline = (sq ? [[hw, hh], [-hw, hh], [-hw, -hh], [hw, -hh]] : [[hw, hh - c], [hw - c, hh], [c - hw, hh], [-hw, hh - c], [-hw, c - hh], [c - hw, -hh], [hw - c, -hh], [hw, c - hh]]).map((q) => new V2(...q));
  const h = (a) => Math.max(...outline.map((q) => q.x * Math.cos(a * D) + q.y * Math.sin(a * D)));
  const dep = sq ? 1.25 : 1.12, ch = sq ? .22 : .27, tb = sq ? .70 : .66, fans = sq ? [[26, 1], [14, 1.07], [4.5, 1.16]] : [[31, 1], [18, 1.06], [6, 1.14]];
  add(0, 0, 1, g + ch);
  for (let a = 0; a < 360; a += 90) {
    for (const [d, f] of fans) for (const e of [-d, d]) { const t = dep / h(a + e) * f; tilt(a + e, t, -1, t * h(a + e) + g); }
    const t = ch / (hw * (1 - tb)); tilt(a, t, 1, t * h(a) + g);
    if (!sq) { const q = dep / h(a + 45) * 1.05; tilt(a + 45, q, -1, q * h(a + 45) + g); tilt(a + 45, t * .95, 1, t * .95 * h(a + 45) + g); }
    for (const d of [-20, 20]) { const k = t * .81; tilt(a + d, k, 1, k * h(a + d) + g); }
    if (sq) { const k = t * .576; tilt(a + 45, k, 1, k * h(a + 45) * .985 + g); }
  }
  return { planes: P, hw, hh, outline };
}

/* Turns facet planes into a mesh with flat facets by clipping a block. */
export function cutGeometry(cut) {
  const E = cut.outline, sides = [];
  for (let i = 0; i < E.length; i++) { const a = E[i], b = E[(i + 1) % E.length]; const l = a.distanceTo(b); if (l < 1e-5) continue; const nx = (b.y - a.y) / l, ny = -(b.x - a.x) / l; sides.push([nx, ny, 0, nx * a.x + ny * a.y]); }
  const all = [...cut.planes, ...sides];
  const pos = [], nor = [], B = 3;
  all.forEach((p, k) => {
    const n = new V3(p[0], p[1], p[2]), u = new V3().crossVectors(Math.abs(n.z) < .9 ? new V3(0, 0, 1) : new V3(1, 0, 0), n).normalize(), v = new V3().crossVectors(n, u), c = n.clone().multiplyScalar(p[3]);
    let poly = [[-B, -B], [B, -B], [B, B], [-B, B]].map(([a, b]) => c.clone().addScaledVector(u, a).addScaledVector(v, b));
    for (let j = 0; j < all.length && poly.length; j++) if (j !== k) { const q = all[j], f = (w) => q[0] * w.x + q[1] * w.y + q[2] * w.z - q[3], out = []; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], fa = f(a), fb = f(b); if (fa <= 1e-7) out.push(a); if ((fa < -1e-7 && fb > 1e-7) || (fa > 1e-7 && fb < -1e-7)) out.push(a.clone().lerp(b, fa / (fa - fb))); } poly = out; }
    if (poly.length < 3) return;
    for (let i = 1; i < poly.length - 1; i++) for (const w of [poly[0], poly[i], poly[i + 1]]) { pos.push(w.x, w.y, w.z); nor.push(n.x, n.y, n.z); }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); return g;
}

/* ---------- small gold parts ---------- */

export function merge(list) {
  const p = [], n = []; for (let g of list) { if (g.index) { const q = g.toNonIndexed(); g.dispose(); g = q; } p.push(g.attributes.position.array); n.push(g.attributes.normal.array); g.dispose(); }
  const len = p.reduce((a, b) => a + b.length, 0), P = new Float32Array(len), N = new Float32Array(len); let k = 0; p.forEach((a, i) => { P.set(a, k); N.set(n[i], k); k += a.length; });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); return g;
}
export function rod(a, b, r, seg = 10) { const d = new V3().subVectors(b, a), g = new THREE.CapsuleGeometry(r, Math.max(d.length(), 1e-4), 4, seg); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new V3(0, 1, 0), d.clone().normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); return g; }

/* Claw setting for an accent stone, in the stone's own units (half width = 1). */
export function accentSetting(name, cut) {
  const E = cut.outline, L = [], loop = (f, z, r) => { const c = new THREE.CatmullRomCurve3(E.filter((_, i) => E.length < 12 || i % 2 === 0).map((q) => new V3(q.x * f, q.y * f, z)), true, 'catmullrom', E.length < 12 ? .02 : .5); L.push(new THREE.TubeGeometry(c, E.length < 12 ? 64 : 80, r, 8, true)); };
  loop(.93, -.24, .085); loop(.62, -.62, .075);
  const at = name === 'Radiant' ? [50, 130, 230, 310] : [45, 135, 225, 315];
  for (const a of at) {
    const u = new V2(Math.cos(a * D), Math.sin(a * D)); let best = E[0], b = -9; for (const q of E) { const v = q.clone().normalize().dot(u); if (v > b) { b = v; best = q; } }
    const o = best.clone().normalize(), top = new V3(best.x + o.x * .015, best.y + o.y * .015, .10), low = new V3(best.x * .62, best.y * .62, -.66), mid = new V3(best.x + o.x * .055, best.y + o.y * .055, -.16);
    L.push(rod(low, mid, .075, 8), rod(mid, top, .082, 8)); const tip = new THREE.SphereGeometry(.115, 14, 10); tip.scale(1, 1, .8); tip.translate(best.x * .985 - o.x * .02, best.y * .985 - o.y * .02, .125); L.push(tip);
  }
  return merge(L);
}

/* ---------- chain ---------- */

/* One link of the chain: a diamond-cut cable. Long octagonal link, square wire, flat cut faces that flash one at a time. */
export const CHAIN = { length: 2.05, width: 1.42, wire: 0.37, pitch: 1.27 };
export function linkGeometry() {
  const { length: l, width: w, wire: t } = CHAIN, a = w / 2 - t / 2, b = l / 2 - t / 2, c = .27, path = [[a, b - c], [a - c * .86, b], [-a + c * .86, b], [-a, b - c], [-a, -b + c], [-a + c * .86, -b], [a - c * .86, -b], [a, -b + c]], n = path.length;
  const h = t / 2, k = h * .42, sec = [[h, -h + k], [h, h - k], [h - k, h], [-h + k, h], [-h, h - k], [-h, -h + k], [-h + k, -h], [h - k, -h]], rings = [];
  for (let i = 0; i < n; i++) { const p = new V2(...path[(i + n - 1) % n]), q = new V2(...path[i]), r = new V2(...path[(i + 1) % n]), d1 = q.clone().sub(p).normalize(), d2 = r.clone().sub(q).normalize(), n1 = new V2(d1.y, -d1.x), n2 = new V2(d2.y, -d2.x), m = n1.clone().add(n2).normalize(), s = 1 / m.dot(n1); rings.push(sec.map(([u, z]) => new V3(q.x + m.x * u * s, q.y + m.y * u * s, z))); }
  const P = []; for (let i = 0; i < n; i++) for (let j = 0; j < sec.length; j++) { const A = rings[i][j], B = rings[(i + 1) % n][j], C = rings[(i + 1) % n][(j + 1) % sec.length], E = rings[i][(j + 1) % sec.length]; for (const v of [A, C, B, A, E, C]) P.push(v.x, v.y, v.z); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals();
  // make sure the faces look outward
  const N = g.attributes.normal.array; let s = 0; for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i + 1]) < b - c) s += Math.sign(P[i]) * (Math.abs(P[i]) - a) * N[i];
  if (s < 0) { for (let i = 0; i < P.length; i += 9) for (let q = 0; q < 3; q++) { const z = P[i + 3 + q]; P[i + 3 + q] = P[i + 6 + q]; P[i + 6 + q] = z; } g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); }
  return g;
}

/* Hanging curve (catenary) of a given length between two points in space; gravity is -y. */
export function catenary(A, B, len, n = 48, out = []) {
  const dx = B.x - A.x, dz = B.z - A.z, h = Math.max(Math.hypot(dx, dz), 1e-3), v = B.y - A.y, chord = Math.hypot(h, v), s = Math.max(len, chord * 1.0005), k = Math.sqrt(s * s - v * v) / h;
  let u = k < 3 ? Math.sqrt(6 * (k - 1)) : Math.log(2 * k) + Math.log(Math.log(2 * k)); u = Math.max(u, 1e-4); for (let i = 0; i < 12; i++) { const f = Math.sinh(u) / u - k, d = (u * Math.cosh(u) - Math.sinh(u)) / (u * u); u = Math.max(1e-4, u - f / d); }
  const a = h / (2 * u), x0 = h / 2 - a * Math.atanh(THREE.MathUtils.clamp(v / s, -.999999, .999999)), c = -a * Math.cosh(-x0 / a); out.length = 0;
  const s0 = Math.sinh(-x0 / a); // equal steps along the curve, not along x: the sides are steep
  for (let i = 0; i <= n; i++) { const x = i === n ? h : x0 + a * Math.asinh(s0 + (s * i / n) / a), t = x / h; out.push(new V3(A.x + dx * t, A.y + a * Math.cosh((x - x0) / a) + c, A.z + dz * t)); }
  return out;
}
