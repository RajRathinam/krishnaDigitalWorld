// Tiny helpers to write Lottie (bodymovin 5.7) JSON by code.
// Used by generate.mjs to build the festival animations in assets/animations/festival/.
// Conventions:
//   - every animation loops seamlessly: periodic values use whole-number cycles over the comp length (op)
//   - layers named TINT_PRIMARY / TINT_ACCENT / TINT_LINE can be recoloured in the app with lottie-react-native `colorFilters`
//     (keypath "<layer name>"), so one animation fits every festival palette

export const FR = 30;
export const TAU = Math.PI * 2;

const r3 = (x) => Math.round(x * 100) / 100;
const arr = (v) => (Array.isArray(v) ? v.map(r3) : [r3(v)]);

export const hex = (h, a = 1) => {
  const n = parseInt(h.replace('#', ''), 16);
  return [r3(((n >> 16) & 255) / 255), r3(((n >> 8) & 255) / 255), r3((n & 255) / 255), a];
};

/** static property */
export const st = (v) => ({ a: 0, k: Array.isArray(v) ? v.map(r3) : r3(v) });
const isAnim = (v) => v && typeof v === 'object' && !Array.isArray(v) && v.a !== undefined;
const prop = (v) => (isAnim(v) ? v : st(v));

export const EASE = { o: { x: [0.333], y: [0] }, i: { x: [0.667], y: [1] } };
export const EASE_OUT = { o: { x: [0.2], y: [0] }, i: { x: [0.3], y: [1] } };
export const LIN = { o: { x: [0], y: [0] }, i: { x: [1], y: [1] } };

/** keyframes: [{ t, v, hold?, ease? }] */
export const anim = (kfs, ease = EASE) => ({
  a: 1,
  k: kfs.map((kf, idx) => {
    const out = { t: r3(kf.t), s: arr(kf.v) };
    if (idx < kfs.length - 1) {
      if (kf.hold) out.h = 1;
      else { const e = kf.ease || ease; out.o = e.o; out.i = e.i; }
    }
    return out;
  }),
});

/** shorthand: kf(t, v, opts) */
export const kf = (t, v, o = {}) => ({ t, v, ...o });

/**
 * Sample fn(t) every `step` frames from 0 to op, linear between samples.
 * When a value jumps by more than `jump` between two samples (a particle wrapping around), the first sample is held.
 */
export const sampled = (fn, op, { step = 2, jump = Infinity } = {}) => {
  const kfs = [];
  for (let t = 0; t < op; t += step) kfs.push({ t, v: fn(t) });
  kfs.push({ t: op, v: fn(op) });
  for (let i = 0; i < kfs.length - 1; i++) {
    const a = arr(kfs[i].v); const b = arr(kfs[i + 1].v);
    if (a.some((x, j) => Math.abs(x - b[j]) > jump)) kfs[i].hold = true;
  }
  return anim(kfs, LIN);
};

/** sin wave with whole cycles over op */
export const osc = (t, op, cycles = 1, phase = 0) => Math.sin(TAU * (cycles * t / op + phase));
/** 0..1 sawtooth with whole cycles over op */
export const saw = (t, op, cycles = 1, phase = 0) => { const x = cycles * t / op + phase; return x - Math.floor(x); };
export const lerp = (a, b, f) => a + (b - a) * f;
export const clamp01 = (x) => Math.max(0, Math.min(1, x));

// ---------- shapes ----------
export const el = (w, h, x = 0, y = 0) => ({ ty: 'el', d: 1, s: prop([w, h]), p: prop([x, y]), nm: 'Ellipse' });
export const circle = (d, x = 0, y = 0) => el(d, d, x, y);
export const rc = (w, h, r = 0, x = 0, y = 0) => ({ ty: 'rc', d: 1, s: prop([w, h]), p: prop([x, y]), r: prop(r), nm: 'Rect' });
export const star = (points, outer, inner, x = 0, y = 0, rot = 0) => ({
  ty: 'sr', sy: 1, d: 1, pt: st(points), p: st([x, y]), r: prop(rot), ir: prop(inner), is: st(0), or: prop(outer), os: st(0), nm: 'Star',
});
const pts = (list) => list.map((p) => [r3(p[0]), r3(p[1])]);
/** path; v = vertices, i/o = tangents relative to each vertex */
export const sh = (v, i, o, closed = true) => ({
  ty: 'sh', d: 1, nm: 'Path',
  ks: { a: 0, k: { i: pts(i || v.map(() => [0, 0])), o: pts(o || v.map(() => [0, 0])), v: pts(v), c: closed } },
});
/** polyline / polygon of straight segments */
export const poly = (v, closed = true) => sh(v, null, null, closed);
/** smooth path through points (Catmull-Rom to Bezier) */
export const smooth = (v, closed = false, tension = 1 / 6) => {
  const n = v.length; const I = []; const O = [];
  for (let k = 0; k < n; k++) {
    const prev = v[closed ? (k - 1 + n) % n : Math.max(0, k - 1)];
    const next = v[closed ? (k + 1) % n : Math.min(n - 1, k + 1)];
    const dx = (next[0] - prev[0]) * tension; const dy = (next[1] - prev[1]) * tension;
    I.push([-dx, -dy]); O.push([dx, dy]);
  }
  return sh(v, I, O, closed);
};
/** a pointed leaf / petal from base (0,0) to tip (0,-len) (negative len points down) */
export const leaf = (len, wid) => sh(
  [[0, 0], [0, -len]],
  [[-wid, -len * 0.3], [wid * 0.7, len * 0.35]],
  [[wid, -len * 0.3], [-wid * 0.7, len * 0.35]],
);
/** teardrop flame: tip at (0,-h), bottom at (0,0) */
export const flame = (h, w) => sh(
  [[0, -h], [w, -h * 0.36], [0, 0], [-w, -h * 0.36]],
  [[-w * 0.3, h * 0.25], [0, -h * 0.3], [w * 0.62, 0], [0, h * 0.24]],
  [[w * 0.3, h * 0.25], [0, h * 0.24], [-w * 0.62, 0], [0, -h * 0.3]],
);
/** circular arc points with Bezier tangents (angles in degrees, y down) */
export const arcPoints = (cx, cy, r, a0, a1, segments = 4) => {
  const out = []; const step = (a1 - a0) / segments; const k = (4 / 3) * Math.tan((Math.abs(step) * Math.PI / 180) / 4) * r;
  for (let s = 0; s <= segments; s++) {
    const a = (a0 + step * s) * Math.PI / 180;
    const p = [cx + r * Math.cos(a), cy + r * Math.sin(a)];
    const t = [-Math.sin(a) * k, Math.cos(a) * k]; // tangent in the direction of growing angle, length k (sign of step handled below)
    const sign = step >= 0 ? 1 : -1;
    out.push({ p, i: [-t[0] * sign, -t[1] * sign], o: [t[0] * sign, t[1] * sign] });
  }
  return out;
};
/** open arc as a stroke path */
export const arc = (cx, cy, r, a0, a1, segments = 4) => {
  const a = arcPoints(cx, cy, r, a0, a1, segments);
  return sh(a.map((q) => q.p), a.map((q) => q.i), a.map((q) => q.o), false);
};

// ---------- styles ----------
export const fill = (color, opacity = 100) => ({ ty: 'fl', c: st(hex(color)), o: prop(opacity), r: 1, bm: 0, nm: 'Fill' });
export const stroke = (color, width = 2, opacity = 100) => ({ ty: 'st', c: st(hex(color)), o: prop(opacity), w: prop(width), lc: 2, lj: 2, ml: 4, bm: 0, nm: 'Stroke' });
export const trim = (s, e, o = 0) => ({ ty: 'tm', s: prop(s), e: prop(e), o: prop(o), m: 1, nm: 'Trim' });

export const tr = ({ p = [0, 0], a = [0, 0], s = [100, 100], r = 0, o = 100 } = {}) => ({
  ty: 'tr', p: prop(p), a: prop(a), s: prop(s), r: prop(r), o: prop(o), sk: st(0), sa: st(0), nm: 'Transform',
});
/** group: `items` are listed TOP first (Lottie order); use gs() to list bottom first */
export const gr = (items, t = {}, nm = 'Group') => ({ ty: 'gr', nm, it: [...items, tr(t)], np: items.length, cix: 2, bm: 0 });
/** group from items listed BOTTOM first (easier to read) */
export const gs = (bottomFirst, t = {}, nm = 'Group') => gr([...bottomFirst].reverse(), t, nm);
/** pivot transform: scale/rotate around (x,y) */
export const pivot = (x, y, extra = {}) => ({ a: [x, y], p: [x, y], ...extra });

// ---------- layers / composition ----------
const pad3 = (v, z) => {
  if (isAnim(v)) return { ...v, k: v.k.map((q) => ({ ...q, s: q.s.length === 2 ? [...q.s, z] : q.s })) };
  return st(v.length === 2 ? [...v, z] : v);
};
/** shape layer from shapes listed BOTTOM first */
export const layer = (nm, bottomFirst, { p = [0, 0], a = [0, 0], s = [100, 100], r = 0, o = 100 } = {}) => ({
  ddd: 0, ty: 4, nm, sr: 1,
  ks: { o: prop(o), r: prop(r), p: pad3(p, 0), a: pad3(a, 0), s: pad3(s, 100) },
  ao: 0, shapes: [...bottomFirst].reverse(), bm: 0,
});

/** composition from layers listed BOTTOM first */
export const comp = (nm, w, h, op, bottomFirst) => ({
  v: '5.7.4', fr: FR, ip: 0, op, w, h, nm, ddd: 0, assets: [],
  layers: [...bottomFirst].reverse().map((l, idx) => ({ ...l, ind: idx + 1, ip: 0, op, st: 0 })),
  markers: [],
});

// deterministic random
export const rng = (seed) => () => {
  seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
