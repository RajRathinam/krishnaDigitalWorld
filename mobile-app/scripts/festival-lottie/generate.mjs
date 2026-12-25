#!/usr/bin/env node
// Builds the festival Lottie animations into assets/animations/festival/*.json
//   node scripts/festival-lottie/generate.mjs
// Every animation is drawn here in code (no third-party artwork), loops seamlessly and stays small.
// Layers named TINT_PRIMARY / TINT_ACCENT / TINT_LINE are recoloured by the app (colorFilters) to match the festival palette.
// The list of names must stay in step with backend/utils/festivalPresets.js (FESTIVAL_ANIMATIONS) and
// mobile-app/constants/festivalAnimations.ts.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  TAU, st, anim, kf, sampled, osc, saw, lerp, clamp01, el, circle, rc, star, sh, poly, smooth, leaf, flame, arcPoints, arc,
  fill, stroke, trim, gr, gs, pivot, layer, comp, rng, EASE, EASE_OUT, LIN,
} from './lottie-kit.mjs';

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'animations', 'festival');
const WHITE = '#FFFFFF';
const linear = (op, from, to) => anim([kf(0, from), kf(op, to)], LIN);
const pulse = (op, amount, cycles = 1, phase = 0, step = 3) => sampled((t) => { const k = 100 + amount * osc(t, op, cycles, phase); return [k, k]; }, op, { step });

/** a twinkling 4-point sparkle */
const twinkle = (op, x, y, size, color, cycles, phase) => gr([star(4, size, size * 0.3), fill(color)], {
  p: [x, y],
  s: sampled((t) => { const f = Math.max(0, osc(t, op, cycles, phase)); const k = 100 * f ** 1.4; return [k, k]; }, op, { step: 4 }),
  r: sampled((t) => 25 * osc(t, op, 1, phase), op, { step: 4 }),
});
const twinkleLayer = (op, seed, n, w, h, colors = ['#FFE082', WHITE], size = [6, 12], nm = 'Twinkles') => {
  const R = rng(seed);
  const items = [];
  for (let k = 0; k < n; k++) {
    items.push(twinkle(op, 8 + R() * (w - 16), 8 + R() * (h - 16), size[0] + R() * (size[1] - size[0]), colors[Math.floor(R() * colors.length)], R() < 0.6 ? 1 : 2, R()));
  }
  return layer(nm, items);
};

/** falling (or rising) particles that wrap around; shapeFn(R) returns [shape items] */
const particles = (op, { seed, n, w, h, colors, shapeFn, cyclesFn = () => 1, rise = false, sway = 14, spin = true, flip = true, opacity = () => 100, nm = 'Particles', step = 5 }) => {
  const R = rng(seed);
  const items = [];
  for (let k = 0; k < n; k++) {
    const x0 = R() * w; const ph = R(); const cyc = cyclesFn(R); const r0 = R() * 360; const dir = R() < 0.5 ? -1 : 1;
    const color = colors[Math.floor(R() * colors.length)]; const swayC = R() < 0.5 ? 1 : 2; const flipPh = R(); const o = opacity(R);
    const y0 = rise ? h + 30 : -30; const y1 = rise ? -30 : h + 30;
    items.push(gr([...shapeFn(R), fill(color, o)], {
      p: sampled((t) => [x0 + sway * osc(t, op, swayC, ph), lerp(y0, y1, saw(t, op, cyc, ph))], op, { step, jump: h / 2 }),
      r: spin ? anim([kf(0, r0), kf(op, r0 + dir * 360 * cyc)], LIN) : 0,
      s: flip ? sampled((t) => [100 * Math.cos(TAU * (2 * t / op + flipPh)), 100], op, { step }) : [100, 100],
    }));
  }
  return layer(nm, items);
};

// ─────────────────────────────── diya ───────────────────────────────
const CLAY = '#C1440E'; const CLAY_D = '#8A2A0B';
const diyaGroup = (op, ph, { x, y, s }) => {
  const glow = gs([
    gr([circle(130, 0, -36), fill('#FFC94A', 10)]),
    gr([circle(92, 0, -36), fill('#FFC94A', 16)]),
    gr([circle(60, 0, -36), fill('#FFE082', 24)]),
  ], { ...pivot(0, -36), s: sampled((t) => { const k = 100 + 7 * osc(t, op, 3, ph) + 3 * osc(t, op, 5, ph + 0.2); return [k, k]; }, op, { step: 3 }) }, 'Glow');
  const stand = gs([gr([el(50, 12, 0, 40), fill(CLAY_D)]), gr([rc(22, 18, 3, 0, 31), fill('#9C3A10')])], {}, 'Stand');
  const dots = [-36, -18, 0, 18, 36].map((dx) => gr([circle(5, dx, 13), fill('#FFC94A')]));
  const bowl = gs([
    gr([sh([[-62, -2], [62, -2], [0, 30]], [[4, 26], [0, 0], [40, 0]], [[0, 0], [-4, 26], [-40, 0]]), fill(CLAY)]),
    gr([el(56, 7, -16, 9), fill(WHITE, 22)]),
    ...dots,
    gr([el(126, 14, 0, -2), fill(CLAY_D)]),
    gr([el(110, 9, 0, -3), fill('#6B1F07')]),
    gr([el(88, 5, 0, -4), fill('#E3A21A', 55)]),
    gr([rc(4, 12, 2, 0, -8), fill('#3B2414')]),
  ], {}, 'Bowl');
  const flameG = gs([
    gr([flame(62, 13), fill('#FF7A00')]),
    gr([flame(62, 13), fill('#FFB300')], { s: [72, 78] }),
    gr([flame(62, 13), fill('#FFF3B0')], { s: [40, 50] }),
  ], {
    p: [0, -12],
    s: sampled((t) => [100 + 7 * osc(t, op, 3, ph) + 3 * osc(t, op, 7, ph * 2), 100 + 9 * osc(t, op, 4, ph + 0.3) + 4 * osc(t, op, 9, ph)], op, { step: 2 }),
    r: sampled((t) => 4 * osc(t, op, 2, ph) + 2 * osc(t, op, 5, ph + 0.1), op, { step: 2 }),
  }, 'Flame');
  return gs([glow, stand, bowl, flameG], { p: [x, y], s: [s, s] }, 'Diya');
};

const sparks = (op, n, cx, top, bottom, seed) => {
  const R = rng(seed);
  const items = [];
  for (let k = 0; k < n; k++) {
    const ph = R(); const cyc = R() < 0.5 ? 1 : 2; const dx = (R() - 0.5) * 16;
    items.push(gr([circle(3 + R() * 2.5), fill(R() < 0.5 ? '#FFE082' : '#FFB74D')], {
      p: sampled((t) => [cx + dx + 8 * osc(t, op, cyc, ph), lerp(bottom, top, saw(t, op, cyc, ph))], op, { step: 2, jump: 20 }),
      o: sampled((t) => 100 * (1 - saw(t, op, cyc, ph)), op, { step: 2, jump: 50 }),
    }));
  }
  return layer('Sparks', items);
};

const diya = () => {
  const op = 90;
  return comp('diya', 200, 200, op, [layer('Diya', [diyaGroup(op, 0, { x: 100, y: 126, s: 115 })]), sparks(op, 5, 100, 4, 44, 3)]);
};

const diyaRow = () => {
  const op = 90;
  const diyas = [50, 125, 200, 275, 350].map((x, k) => diyaGroup(op, k * 0.21, { x, y: 80, s: k === 2 ? 52 : 46 }));
  return comp('diya_row', 400, 110, op, [layer('Diyas', diyas)]);
};

// ───────────────────────────── pongal pot ─────────────────────────────
const pongalPot = () => {
  const op = 90;
  const cane = (rot, ph) => gs([
    gr([rc(9, 150, 4, 0, -75), fill('#5B8C24')]),
    gr([rc(3, 148, 1.5, -2, -75), fill('#8CC152', 70)]),
    ...[1, 2, 3, 4, 5, 6].map((k) => gr([rc(9, 2.4, 1, 0, -k * 22), fill('#2F5212')])),
    gs([
      gr([leaf(44, 9), fill('#6BAA2E')], { p: [0, -150], r: -38 }),
      gr([leaf(52, 9), fill('#4E8F22')], { p: [0, -150], r: 8 }),
      gr([leaf(40, 8), fill('#7CC23B')], { p: [0, -150], r: 48 }),
    ], { ...pivot(0, -150), r: sampled((t) => 7 * osc(t, op, 1, ph), op, { step: 3 }) }),
  ], { p: [100, 180], r: sampled((t) => rot + 1.5 * osc(t, op, 1, ph), op, { step: 3 }) });

  const fireFlame = (x, h, ph) => gs([
    gr([flame(h, h * 0.32), fill('#FF6D00')]),
    gr([flame(h, h * 0.32), fill('#FFCA28')], { s: [60, 70] }),
  ], {
    p: [x, 190],
    s: sampled((t) => [100 + 8 * osc(t, op, 3, ph), 100 + 12 * osc(t, op, 5, ph + 0.4)], op, { step: 2 }),
    r: sampled((t) => 5 * osc(t, op, 2, ph), op, { step: 2 }),
  });

  const pot = [
    gr([el(112, 92, 100, 135), fill('#C8551B')]),
    gr([el(22, 46, 70, 126), fill(WHITE, 16)]),
    ...[56, 67, 78, 89, 100, 111, 122, 133, 144].map((x) => gr([circle(5, x, 127), fill(WHITE)])),
    gr([poly([50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150].map((x, k) => [x, 142 + (k % 2 ? -5 : 5)]), false), stroke(WHITE, 2.2)]),
    ...[64, 76, 88, 100, 112, 124, 136].map((x) => gr([circle(4.5, x, 155), fill('#FFD54F')])),
    gr([rc(66, 16, 5, 100, 88), fill('#B24A16')]),
    gr([el(84, 16, 100, 80), fill('#D9682A')]),
    gr([el(70, 10, 100, 79), fill('#7A2E0E')]),
  ];
  const turmeric = (x, dir, ph) => gs([
    gr([leaf(40, 9), fill('#2E7D32')], { r: dir * 30 }),
    gr([leaf(34, 8), fill('#43A047')], { r: dir * 58 }),
  ], { p: [x, 92], r: sampled((t) => 5 * osc(t, op, 1, ph), op, { step: 3 }) });

  const bubbles = [[76, 76, 16], [89, 71, 20], [102, 68, 24], [116, 72, 19], [127, 77, 14], [95, 78, 14], [110, 78, 14]].map(([x, y, d], k) => gr([circle(d, x, y), fill('#FFFDF7')], {
    ...pivot(x, y), s: pulse(op, 9, 2 + (k % 2), k * 0.17, 2),
  }));
  const drips = [74, 100, 126].map((x, k) => gr([el(9, 16), fill('#FFFDF7')], {
    p: sampled((t) => [x, lerp(82, 106, saw(t, op, 1, k * 0.33))], op, { step: 2, jump: 10 }),
    o: sampled((t) => 100 * (1 - saw(t, op, 1, k * 0.33) ** 2), op, { step: 2, jump: 50 }),
  }));
  const steam = [82, 100, 118].map((x, k) => gr([smooth([[0, 0], [6, -10], [-6, -22], [0, -32]]), stroke(WHITE, 3.5)], {
    p: sampled((t) => [x + 3 * osc(t, op, 1, k * 0.3), lerp(66, 34, saw(t, op, 1, k * 0.33))], op, { step: 2, jump: 15 }),
    o: sampled((t) => 75 * Math.sin(Math.PI * saw(t, op, 1, k * 0.33)), op, { step: 2 }),
  }));

  return comp('pongal_pot', 200, 200, op, [
    layer('Sugarcane', [cane(-20, 0), cane(20, 0.5)]),
    layer('Fire', [
      gr([rc(70, 7, 3.5), fill('#5D4037')], { p: [100, 192], r: 10 }),
      gr([rc(70, 7, 3.5), fill('#4E342E')], { p: [100, 192], r: -10 }),
      fireFlame(70, 30, 0), fireFlame(100, 36, 0.3), fireFlame(130, 30, 0.6),
    ]),
    layer('Pot', pot),
    layer('Turmeric', [turmeric(70, -1, 0), turmeric(130, 1, 0.5)]),
    layer('Drips', drips),
    layer('Foam', [gr([el(80, 10, 100, 80), fill('#F1E4C8')]), ...bubbles]),
    layer('TINT_LINE', steam),
  ]);
};

// ───────────────────────────── sun rise ─────────────────────────────
const sunRise = () => {
  const op = 150;
  const rays = [];
  for (let k = 0; k < 12; k++) {
    const len = k % 2 ? 20 : 32;
    rays.push(gr([rc(9, len, 4.5, 0, -(60 + len / 2)), fill('#FFB300')], { r: k * 30 }));
  }
  const bob = sampled((t) => [100, 100 + 4 * osc(t, op, 1)], op, { step: 4 });
  return comp('sun_rise', 200, 200, op, [
    layer('Glow', [gr([circle(176), fill('#FFE082', 12)]), gr([circle(136), fill('#FFD54F', 18)])], { p: bob, s: pulse(op, 6, 2) }),
    layer('Rays', rays, { p: bob, r: linear(op, 0, 60) }),
    layer('Sun', [gr([circle(98), fill('#FFA000')]), gr([circle(84), fill('#FFC107')]), gr([circle(54, -10, -10), fill('#FFE082', 70)])], { p: bob, s: pulse(op, 3, 2, 0.25) }),
  ]);
};

// ───────────────────────────── sparkles ─────────────────────────────
const sparkles = () => {
  const op = 120;
  return comp('sparkles', 300, 200, op, [twinkleLayer(op, 7, 22, 300, 200, ['#FFE082', WHITE, '#FFF59D'], [6, 13])]);
};

// ───────────────────────────── petals ─────────────────────────────
const petals = () => {
  const op = 150;
  return comp('petals', 300, 300, op, [particles(op, {
    seed: 11, n: 20, w: 300, h: 300, nm: 'Petals',
    colors: ['#FF9800', '#FFB300', '#F06292', '#FFF3E0', '#FF7043', '#EC407A'],
    shapeFn: (R) => (R() < 0.5 ? [leaf(22, 9)] : [el(12, 18)]),
    cyclesFn: (R) => (R() < 0.6 ? 1 : 2),
  })]);
};

// ───────────────────────────── kolam ─────────────────────────────
const petalPath = (r0, r1, w) => sh([[0, -r0], [0, -r1]], [[-w, -(r1 - r0) * 0.25], [w * 0.66, (r1 - r0) * 0.4]], [[w, -(r1 - r0) * 0.25], [-w * 0.66, (r1 - r0) * 0.4]]);
const kolam = () => {
  const op = 180;
  const drawOn = (t0, t1) => anim([kf(0, 0, { hold: true }), kf(t0, 0), kf(t1, 100), kf(op, 100)]);
  const pop = (t0) => anim([kf(0, [0, 0], { hold: true }), kf(t0, [0, 0]), kf(t0 + 8, [120, 120]), kf(t0 + 12, [100, 100]), kf(op, [100, 100])]);
  const fade = anim([kf(0, 100), kf(150, 100), kf(168, 0), kf(op, 0)]);
  const spin = linear(op, 0, 30);
  const lines = [];
  for (let k = 0; k < 8; k++) lines.push(gr([petalPath(16, 74, 24), trim(0, drawOn(0, 80)), stroke(WHITE, 2.8)], { r: k * 45 }));
  for (let k = 0; k < 8; k++) lines.push(gr([petalPath(12, 46, 14), trim(0, drawOn(20, 100)), stroke(WHITE, 2.2)], { r: 22.5 + k * 45 }));
  lines.push(gr([circle(26), trim(0, drawOn(10, 60)), stroke(WHITE, 2.4)]));
  const pulli = [];
  for (let k = 0; k < 8; k++) {
    const a = (22.5 + k * 45) * Math.PI / 180;
    pulli.push(gr([circle(6), fill(WHITE)], { p: [Math.sin(a) * 62, -Math.cos(a) * 62], s: pop(4 + k * 3) }));
  }
  const ring = [];
  for (let k = 0; k < 16; k++) {
    const a = (k * 22.5) * Math.PI / 180;
    ring.push(gr([circle(9), fill('#FFD54F')], { p: [Math.sin(a) * 86, -Math.cos(a) * 86], s: pop(40 + k * 4) }));
  }
  const t = { p: [100, 100], r: spin, o: fade };
  return comp('kolam', 200, 200, op, [layer('TINT_LINE', [...lines, ...pulli], t), layer('TINT_ACCENT', ring, t)]);
};

// ───────────────────────────── thoranam (mango-leaf garland) ─────────────────────────────
const thoranam = () => {
  const op = 120;
  const sag = (x) => 6 + 4 * Math.sin(Math.PI * x / 400);
  const leaves = []; const flowers = [];
  for (let k = 0; k < 13; k++) {
    const x = 16 + k * 30.6;
    leaves.push(gs([
      gr([leaf(-44, 11), fill(k % 2 ? '#2E7D32' : '#43A047')]),
      gr([poly([[0, 3], [0, 40]], false), stroke('#A5D6A7', 1.2, 70)]),
    ], { p: [x, sag(x)], r: sampled((t) => 7 * osc(t, op, 2, k * 0.09) + 2 * osc(t, op, 3, k * 0.13), op, { step: 4 }) }));
    if (k < 12) {
      const fx = x + 15.3;
      flowers.push(gs([gr([circle(15), fill('#FF9800')]), gr([circle(10), fill('#FFB74D')]), gr([circle(5), fill('#FFE082')])], {
        p: sampled((t) => [fx, sag(fx) + 9 + 1.5 * osc(t, op, 2, k * 0.11)], op, { step: 4 }),
      }));
    }
  }
  return comp('thoranam', 400, 70, op, [
    layer('Rope', [gr([smooth([[0, 6], [100, 9], [200, 10], [300, 9], [400, 6]]), stroke('#8D6E63', 3)])]),
    layer('Leaves', leaves),
    layer('Flowers', flowers),
  ]);
};

// ───────────────────────────── string lights ─────────────────────────────
const stringLights = () => {
  const op = 60;
  const wire = (x) => 8 + 20 * Math.sin(Math.PI * ((x % 200) / 200));
  const pts = []; for (let x = 0; x <= 400; x += 10) pts.push([x, wire(x)]);
  const colors = ['#FF5252', '#FFD740', '#69F0AE', '#40C4FF', '#E040FB'];
  const bulbs = [];
  for (let k = 0; k < 14; k++) {
    const x = 14 + k * (372 / 13); const y = wire(x) + 7; const c = colors[k % colors.length];
    const level = (t) => 0.5 + 0.5 * osc(t, op, 2, -k / 7);
    bulbs.push(gs([
      gr([circle(26), fill(c, 100)], { o: sampled((t) => 10 + 35 * level(t), op, { step: 3 }) }),
      gr([rc(5, 5, 1, 0, -7), fill('#37474F')]),
      gr([el(10, 13, 0, 1), fill(c)], { o: sampled((t) => 55 + 45 * level(t), op, { step: 3 }) }),
      gr([circle(3, -1.6, -1), fill(WHITE, 75)]),
    ], { p: [x, y] }));
  }
  return comp('string_lights', 400, 70, op, [layer('Wire', [gr([poly(pts, false), stroke('#455A64', 1.8)])]), layer('Bulbs', bulbs)]);
};

// ───────────────────────────── sky lanterns ─────────────────────────────
const lanterns = () => {
  const op = 180;
  const R = rng(5);
  const items = [];
  for (let k = 0; k < 8; k++) {
    const x0 = 20 + R() * 260; const ph = R(); const s = 50 + R() * 60;
    items.push(gs([
      gr([circle(60), fill('#FFB74D', 16)], { o: sampled((t) => 70 + 30 * osc(t, op, 4, ph), op, { step: 3 }) }),
      gr([smooth([[-14, -18], [14, -18], [10, 18], [-10, 18]], true, 0.12), fill('#FF8F00')]),
      gr([el(14, 22, 0, 2), fill('#FFD180', 85)]),
      gr([rc(22, 3, 1.5, 0, -17), fill('#E65100')]),
      gr([circle(5, 0, 15), fill('#FFF59D')]),
    ], {
      p: sampled((t) => [x0 + 14 * osc(t, op, 1, ph), lerp(330, -40, saw(t, op, 1, ph))], op, { step: 5, jump: 150 }),
      r: sampled((t) => 5 * osc(t, op, 2, ph), op, { step: 5 }),
      s: [s, s],
    }));
  }
  return comp('lanterns', 300, 300, op, [layer('Lanterns', items)]);
};

// ───────────────────────────── peacock feather + flute ─────────────────────────────
const peacockFeather = () => {
  const op = 120;
  const barbs = [];
  for (let k = 0; k < 14; k++) {
    const y = -40 - k * 9.2; const w = 24 * Math.sin(Math.PI * (k + 1) / 15);
    barbs.push(poly([[0, y], [-w, y - 10]], false), poly([[0, y], [w, y - 10]], false));
  }
  const feather = [
    gr([sh([[0, -22], [0, -178]], [[-28, -40], [32, 36]], [[28, -40], [-32, 36]]), fill('#2E7D32', 88)]),
    gr([sh([[0, -30], [0, -170]], [[-18, -36], [22, 30]], [[18, -36], [-22, 30]]), fill('#43A047', 70)]),
    gr([...barbs, stroke('#81C784', 1.2, 75)]),
    gr([smooth([[0, 0], [1, -60], [0, -120], [-1, -150]]), stroke('#D7C48A', 2.6)]),
    gs([
      gr([el(56, 68), fill('#C9A227')]),
      gr([el(46, 58, 0, 2), fill('#2E9E5B')]),
      gr([el(34, 44, 0, 4), fill('#26B5C8')], { o: sampled((t) => 70 + 30 * osc(t, op, 2), op, { step: 3 }) }),
      gr([el(22, 30, 0, 6), fill('#1E3FA3')]),
      gr([el(10, 14, 0, 8), fill('#0A1A4F')]),
    ], { p: [0, -142], s: pulse(op, 3, 2) }, 'Eye'),
  ];
  const flute = [
    gr([rc(156, 10, 5), fill('#D9A441')]),
    gr([rc(150, 3, 1.5, 0, -2.5), fill('#F2C76B')]),
    gr([rc(6, 10, 1, -66, 0), fill('#8D5A1F')]),
    gr([rc(6, 10, 1, 60, 0), fill('#8D5A1F')]),
    ...[-30, -18, -6, 6, 18, 30].map((x) => gr([circle(5, x, 0), fill('#5D3A12')])),
    gr([circle(4, -52, 0), fill('#5D3A12')]),
    gs([
      gr([smooth([[0, 0], [-2, 10], [0, 20]]), stroke('#C62828', 2)]),
      gr([smooth([[0, 0], [3, 10], [2, 22]]), stroke('#FFB300', 2)]),
      gr([circle(6), fill('#FFC107')]),
    ], { p: [72, 5], r: sampled((t) => 12 * osc(t, op, 2), op, { step: 3 }) }),
  ];
  const notes = [0, 0.33, 0.66].map((ph, k) => gs([
    gr([el(10, 7.5), fill(WHITE)], { r: -20 }),
    gr([rc(2, 18, 1, 4.2, -9), fill(WHITE)]),
    gr([smooth([[5, -18], [11, -13], [10, -6]]), stroke(WHITE, 2)]),
  ], {
    p: sampled((t) => { const f = saw(t, op, 1, ph); return [150 + 22 * f + 5 * osc(t, op, 2, ph), lerp(130, 30, f)]; }, op, { step: 3, jump: 40 }),
    o: sampled((t) => 100 * Math.sin(Math.PI * saw(t, op, 1, ph)), op, { step: 3 }),
    s: sampled((t) => { const k2 = 80 + 30 * saw(t, op, 1, ph); return [k2, k2]; }, op, { step: 3, jump: 15 }),
  }, `Note${k}`));
  return comp('peacock_feather', 200, 200, op, [
    layer('Feather', feather, { p: [74, 188], r: sampled((t) => 20 + 5 * osc(t, op, 1), op, { step: 3 }) }),
    layer('Flute', flute, { p: [104, 152], r: -24 }),
    layer('TINT_LINE', notes),
  ]);
};

// ───────────────────────────── baby footprints (Krishna Jayanthi) ─────────────────────────────
const footprints = () => {
  const op = 150;
  const foot = [
    gr([el(17, 19, 0, -3), fill(WHITE)]),
    gr([rc(11, 13, 5, 0, 4), fill(WHITE)]),
    gr([el(12, 13, 0.5, 11), fill(WHITE)]),
    gr([circle(6.5, -4.5, -16.5), fill(WHITE)]),
    gr([circle(5, 0.8, -18), fill(WHITE)]),
    gr([circle(4.4, 5, -16), fill(WHITE)]),
    gr([circle(3.8, 8.2, -12.8), fill(WHITE)]),
    gr([circle(3.3, 10.2, -9), fill(WHITE)]),
  ];
  const steps = [];
  for (let k = 0; k < 6; k++) {
    const left = k % 2 === 0; const t0 = 8 + k * 16;
    steps.push(gs([gs(foot, { s: [left ? -100 : 100, 100] })], {
      p: [100 + (left ? -16 : 16), 178 - k * 27],
      r: left ? -6 : 6,
      s: anim([kf(0, [0, 0], { hold: true }), kf(t0, [0, 0]), kf(t0 + 6, [115, 115]), kf(t0 + 10, [100, 100]), kf(op, [100, 100])]),
      o: anim([kf(0, 0, { hold: true }), kf(t0, 0), kf(t0 + 4, 100), kf(118, 100), kf(134, 0), kf(op, 0)]),
    }));
  }
  return comp('footprints', 200, 200, op, [layer('TINT_LINE', steps)]);
};

// ───────────────────────────── gift box ─────────────────────────────
const giftBox = () => {
  const op = 90;
  const lidT = {
    a: [100, 98],
    p: anim([kf(0, [100, 98]), kf(26, [100, 100]), kf(36, [100, 66], { ease: EASE_OUT }), kf(48, [100, 62]), kf(58, [100, 64]), kf(66, [100, 98]), kf(71, [100, 93]), kf(76, [100, 98]), kf(op, [100, 98])]),
    r: anim([kf(0, 0), kf(26, 0), kf(36, -14), kf(48, -10), kf(58, -12), kf(66, 0), kf(op, 0)]),
  };
  const boxT = {
    a: [100, 175], p: [100, 175],
    s: anim([kf(0, [100, 100]), kf(24, [100, 100]), kf(30, [106, 92]), kf(36, [96, 106]), kf(42, [100, 100]), kf(64, [100, 100]), kf(67, [104, 95]), kf(72, [100, 100]), kf(op, [100, 100])]),
  };
  const rays = []; for (let k = 0; k < 10; k++) rays.push(gr([rc(4, 16, 2, 0, -32), fill('#FFD54F')], { r: k * 36 }));
  const burst = gr(rays, {
    p: [100, 94],
    s: anim([kf(0, [30, 30], { hold: true }), kf(32, [30, 30]), kf(52, [150, 150]), kf(op, [150, 150])]),
    o: anim([kf(0, 0, { hold: true }), kf(32, 100), kf(54, 0), kf(op, 0)]),
  });
  const pops = [[-44, -62], [-18, -78], [20, -76], [46, -58]].map(([dx, dy], k) => gr([star(4, 7, 2), fill('#FFF59D')], {
    p: anim([kf(0, [100, 92], { hold: true }), kf(34 + k * 2, [100, 92], { ease: EASE_OUT }), kf(58 + k * 2, [100 + dx, 92 + dy]), kf(op, [100 + dx, 92 + dy])]),
    s: anim([kf(0, [0, 0], { hold: true }), kf(34 + k * 2, [0, 0]), kf(44 + k * 2, [120, 120]), kf(66 + k * 2, [0, 0]), kf(op, [0, 0])]),
  }));
  return comp('gift_box', 200, 200, op, [
    layer('Burst', [burst]),
    layer('Shadow', [gr([el(112, 12, 100, 180), fill('#000000', 12)])]),
    layer('TINT_PRIMARY', [gr([rc(96, 72, 6, 100, 139), fill('#E53935')])], boxT),
    layer('BoxShade', [gr([rc(96, 6, 0, 100, 106), fill('#000000', 16)]), gr([rc(30, 70, 4, 133, 140), fill('#000000', 8)])], boxT),
    layer('TINT_ACCENT', [gr([rc(16, 72, 0, 100, 139), fill('#FFD54F')])], boxT),
    layer('TINT_PRIMARY', [gr([rc(108, 24, 6, 100, 98), fill('#E53935')])], lidT),
    layer('TINT_ACCENT', [
      gr([rc(16, 24, 0, 100, 98), fill('#FFD54F')]),
      gr([el(30, 18), fill('#FFD54F')], { p: [86, 80], r: -28 }),
      gr([el(30, 18), fill('#FFD54F')], { p: [114, 80], r: 28 }),
      gr([circle(13, 100, 84), fill('#FFD54F')]),
    ], lidT),
    layer('Pops', pops),
  ]);
};

// ───────────────────────────── confetti ─────────────────────────────
const confetti = () => {
  const op = 120;
  return comp('confetti', 300, 300, op, [particles(op, {
    seed: 21, n: 34, w: 300, h: 300, nm: 'Confetti', sway: 10,
    colors: ['#FF5252', '#FFD740', '#69F0AE', '#40C4FF', '#E040FB', '#FF9100'],
    shapeFn: (R) => (R() < 0.65 ? [rc(6, 11, 1)] : [circle(7)]),
    cyclesFn: (R) => (R() < 0.5 ? 1 : 2),
  })]);
};

// ───────────────────────────── christmas star ─────────────────────────────
const xmasStar = () => {
  const op = 120;
  const swing = sampled((t) => 8 * osc(t, op, 2), op, { step: 3 });
  return comp('xmas_star', 200, 200, op, [
    layer('Star', [
      gs([gr([circle(140, 100, 96), fill('#FFF59D', 14)]), gr([circle(100, 100, 96), fill('#FFF176', 20)])], { ...pivot(100, 96), s: pulse(op, 8, 2) }),
      gr([poly([[100, 0], [100, 52]], false), stroke('#B0BEC5', 1.6)]),
      gr([star(5, 46, 20, 100, 96), fill('#FFC107')]),
      gr([star(5, 30, 13, 100, 96), fill('#FFE082')]),
      gr([circle(9, 100, 96), fill('#FFFDE7')]),
    ], { a: [100, 0], p: [100, 0], r: swing }),
    twinkleLayer(op, 31, 7, 200, 200, ['#FFF59D', WHITE], [5, 9]),
    particles(op, { seed: 32, n: 10, w: 200, h: 200, colors: [WHITE], shapeFn: (R) => [circle(3 + R() * 4)], spin: false, flip: false, sway: 8, opacity: (R) => 60 + R() * 40, nm: 'Snow' }),
  ]);
};

const snow = () => {
  const op = 150;
  return comp('snow', 300, 300, op, [particles(op, {
    seed: 41, n: 28, w: 300, h: 300, colors: [WHITE], shapeFn: (R) => [circle(3 + R() * 5)], spin: false, flip: false, sway: 12,
    opacity: (R) => 55 + R() * 40, nm: 'Snow',
  })]);
};

// ───────────────────────────── crescent moon + lantern ─────────────────────────────
const crescent = () => {
  const op = 150;
  const oc = [96, 100]; const r = 60;
  const tipTop = [oc[0] + r * Math.cos(-65 * Math.PI / 180), oc[1] + r * Math.sin(-65 * Math.PI / 180)];
  const ic = [146, 100]; const ir = Math.hypot(tipTop[0] - ic[0], tipTop[1] - ic[1]);
  const aTop = Math.atan2(tipTop[1] - ic[1], tipTop[0] - ic[0]) * 180 / Math.PI; // about -114
  const outer = arcPoints(oc[0], oc[1], r, -65, -295, 4);
  const inner = arcPoints(ic[0], ic[1], ir, -aTop, 360 + aTop, 3); // bottom tip -> leftmost -> top tip
  const V = []; const I = []; const O = [];
  outer.forEach((q, k) => { V.push(q.p); I.push(k === 0 ? inner[inner.length - 1].i : q.i); O.push(k === outer.length - 1 ? inner[0].o : q.o); });
  inner.slice(1, -1).forEach((q) => { V.push(q.p); I.push(q.i); O.push(q.o); });
  const moon = sh(V, I, O, true);
  const lanternSwing = sampled((t) => 10 * osc(t, op, 1, 0.25), op, { step: 3 });
  return comp('crescent', 200, 200, op, [
    layer('Glow', [gr([circle(150, 76, 100), fill('#FFF59D', 10)]), gr([circle(110, 76, 100), fill('#FFF59D', 16)])], { ...pivot(76, 100), s: pulse(op, 6, 2) }),
    layer('Moon', [gr([moon, fill('#FFD54F')]), gr([el(10, 40, 50, 96), fill(WHITE, 25)])], { ...pivot(100, 100), r: sampled((t) => 5 * osc(t, op, 1), op, { step: 3 }) }),
    layer('MoonStar', [gr([star(5, 13, 5.5), fill('#FFF59D')], { p: [140, 98], s: pulse(op, 18, 3), r: sampled((t) => 12 * osc(t, op, 1), op, { step: 3 }) })]),
    layer('Lantern', [
      gr([poly([[165, 0], [165, 40]], false), stroke('#B0BEC5', 1.4)]),
      gr([poly([[155, 49], [175, 49], [165, 38]]), fill('#B8860B')]),
      gr([rc(18, 26, 4, 165, 62), fill('#B8860B')]),
      gr([rc(12, 20, 3, 165, 62), fill('#FFE082')], { o: sampled((t) => 70 + 30 * osc(t, op, 5), op, { step: 3 }) }),
      gr([poly([[157, 75], [173, 75], [165, 83]]), fill('#B8860B')]),
    ], { a: [165, 0], p: [165, 0], r: lanternSwing }),
    twinkleLayer(op, 51, 6, 130, 200, ['#FFF59D', WHITE], [4, 8]),
  ]);
};

// ───────────────────────────── temple bell ─────────────────────────────
const templeBell = () => {
  const op = 90;
  const swing = sampled((t) => 16 * osc(t, op, 1), op, { step: 2 });
  const clapper = gs([gr([rc(3, 84, 1.5, 100, 106), fill('#8D6E1F')]), gr([circle(16, 100, 150), fill('#8D6E1F')])], {
    ...pivot(100, 62), r: sampled((t) => 10 * osc(t, op, 1, -0.12), op, { step: 2 }),
  });
  const waveO = anim([kf(0, 0, { hold: true }), kf(22, 85), kf(40, 0), kf(66, 0, { hold: true }), kf(67, 85), kf(85, 0), kf(op, 0)]);
  const waveS = anim([kf(0, [70, 70], { hold: true }), kf(22, [70, 70]), kf(40, [125, 125]), kf(66, [125, 125], { hold: true }), kf(67, [70, 70]), kf(85, [125, 125]), kf(op, [125, 125])]);
  return comp('temple_bell', 200, 200, op, [
    layer('Glow', [gr([circle(130, 100, 108), fill('#FFE082', 18)])], { ...pivot(100, 108), s: pulse(op, 5, 2) }),
    layer('TINT_LINE', [
      gr([arc(100, 140, 44, -30, 30, 2), arc(100, 140, 58, -26, 26, 2), stroke(WHITE, 3)], { ...pivot(100, 140), s: waveS, o: waveO }),
      gr([arc(100, 140, 44, 150, 210, 2), arc(100, 140, 58, 154, 206, 2), stroke(WHITE, 3)], { ...pivot(100, 140), s: waveS, o: waveO }),
    ]),
    layer('Bell', [
      ...[24, 34, 44, 54].map((y) => gr([el(8, 12, 100, y), stroke('#B7811A', 2.2)])),
      clapper,
      gr([sh([[100, 60], [142, 140], [58, 140]], [[-26, 0], [-14, -46], [0, 0]], [[26, 0], [0, 0], [14, -46]]), fill('#E0A526')]),
      gr([el(10, 52), fill(WHITE, 28)], { p: [80, 106], r: 14 }),
      gr([rc(62, 4, 2, 100, 92), fill('#B7811A')]),
      gr([rc(80, 4, 2, 100, 120), fill('#B7811A')]),
      gr([rc(96, 10, 5, 100, 141), fill('#C8901E')]),
      gr([circle(12, 100, 60), fill('#C8901E')]),
    ], { a: [100, 18], p: [100, 18], r: swing }),
  ]);
};

// ───────────────────────────── vel (Murugan's spear) ─────────────────────────────
const vel = () => {
  const op = 120;
  const head = () => sh([[100, 14], [130, 66], [100, 100], [70, 66]], [[-10, 22], [0, -26], [16, -8], [0, 16]], [[10, 22], [0, 16], [-16, -8], [0, -26]]);
  const rays = [];
  for (let k = 0; k < 16; k++) { const len = k % 2 ? 22 : 36; rays.push(gr([rc(5, len, 2.5, 0, -(42 + len / 2)), fill('#FFE082', 60)], { r: k * 22.5 })); }
  const bob = sampled((t) => [0, 3 * osc(t, op, 1)], op, { step: 4 });
  return comp('vel', 200, 200, op, [
    layer('Glow', [gr([circle(118, 100, 64), fill('#FFF176', 14)]), gr([circle(84, 100, 64), fill('#FFF176', 22)])], { ...pivot(100, 64), s: pulse(op, 7, 2) }),
    layer('Rays', rays, { p: [100, 64], r: linear(op, 0, 45) }),
    layer('Vel', [
      gr([rc(8, 80, 3, 100, 156), fill('#B8860B')]),
      gr([rc(2.5, 78, 1, 98.5, 156), fill('#E6B84A')]),
      gr([el(18, 7, 100, 112), fill('#B8860B')]),
      gr([el(26, 10, 100, 104), fill('#B8860B')]),
      gr([head(), fill('#FFC107')]),
      gr([head(), fill('#FFE082')], { ...pivot(100, 64), s: [55, 55] }),
      gr([poly([[100, 52], [108, 66], [100, 80], [92, 66]]), fill('#D32F2F')]),
    ], { p: bob }),
    twinkleLayer(op, 61, 5, 200, 200, ['#FFF59D', WHITE], [5, 9]),
  ]);
};

// ───────────────────────────── sale tag ─────────────────────────────
const saleTag = () => {
  const op = 90;
  const swingT = { a: [100, 16], p: [100, 16], r: sampled((t) => 10 * osc(t, op, 1), op, { step: 2 }) };
  return comp('sale_tag', 200, 200, op, [
    layer('String', [gr([poly([[100, 16], [100, 58]], false), stroke('#795548', 2)]), gr([circle(7, 100, 16), fill('#795548')])], swingT),
    layer('TINT_PRIMARY', [gr([poly([[100, 36], [142, 70], [142, 172], [58, 172], [58, 70]]), fill('#E53935')])], swingT),
    layer('TagDetails', [
      gr([poly([[100, 45], [134, 73], [134, 164], [66, 164], [66, 73]]), stroke(WHITE, 1.5, 45)]),
      gr([circle(13, 100, 62), fill(WHITE)]),
      gr([el(17, 17, 84, 104), stroke(WHITE, 5)]),
      gr([el(17, 17, 116, 140), stroke(WHITE, 5)]),
      gr([poly([[118, 96], [82, 148]], false), stroke(WHITE, 6)]),
    ], swingT),
    twinkleLayer(op, 71, 6, 200, 200, ['#FFD54F', '#FFF59D'], [6, 11]),
  ]);
};

// ───────────────────────────── river waves + lotus (Aadi Perukku) ─────────────────────────────
const waves = () => {
  const op = 90;
  const wave = (baseY, amp, period, color, o, dir) => {
    const ptsW = [];
    for (let x = -period; x <= 300 + period; x += 10) ptsW.push([x, baseY + amp * Math.sin(TAU * x / period)]);
    ptsW.push([300 + period, 130], [-period, 130]);
    return layer(`Wave${baseY}`, [gr([poly(ptsW), fill(color, o)])], { p: linear(op, [0, 0], [dir * period, 0]) });
  };
  const lotus = gs([
    gr([el(42, 10, 0, 8), fill('#43A047')]),
    ...[-62, -32, 0, 32, 62].map((r, k) => gr([leaf(k === 2 ? 26 : 22, 8), fill(k % 2 ? '#EC407A' : '#F48FB1')], { p: [0, 4], r })),
    gr([circle(6, 0, -2), fill('#FFD54F')]),
  ], {});
  return comp('waves', 300, 120, op, [
    wave(60, 7, 150, '#80DEEA', 85, 1),
    wave(74, 8, 100, '#26C6DA', 90, -1),
    layer('Lotus', [lotus], { p: sampled((t) => [210, 70 + 3 * osc(t, op, 1)], op, { step: 3 }), r: sampled((t) => 4 * osc(t, op, 1, 0.25), op, { step: 3 }) }),
    wave(90, 6, 75, '#00ACC1', 100, 1),
  ]);
};

// ───────────────────────────── kozhukattai / modak ─────────────────────────────
const modak = () => {
  const op = 90;
  const body = () => sh([[0, -44], [28, 2], [0, 20], [-28, 2]], [[-4, 16], [-2, -22], [16, 0], [0, 12]], [[4, 16], [0, 12], [-16, 0], [2, -22]]);
  const one = () => [
    gr([el(52, 8, 0, 22), fill('#000000', 12)]),
    gr([body(), fill('#FFF3E0')]),
    gr([smooth([[-18, 10], [-12, -16], [0, -42]]), smooth([[-7, 17], [-4, -14], [0, -42]]), smooth([[7, 17], [4, -14], [0, -42]]), smooth([[18, 10], [12, -16], [0, -42]]), stroke('#D7B98E', 1.6)]),
    gr([el(10, 16, -12, -4), fill(WHITE, 45)]),
  ];
  const steam = [88, 100, 112].map((x, k) => gr([smooth([[0, 0], [5, -9], [-5, -19], [0, -28]]), stroke(WHITE, 3)], {
    p: sampled((t) => [x + 2 * osc(t, op, 1, k * 0.3), lerp(92, 56, saw(t, op, 1, k * 0.33))], op, { step: 2, jump: 15 }),
    o: sampled((t) => 80 * Math.sin(Math.PI * saw(t, op, 1, k * 0.33)), op, { step: 2 }),
  }));
  return comp('modak', 200, 200, op, [
    layer('Leaf', [gr([leaf(176, 30), fill('#43A047')], { p: [12, 166], r: 90 }), gr([poly([[16, 166], [184, 166]], false), stroke('#A5D6A7', 1.4)])]),
    layer('Modaks', [
      gs(one(), { p: [60, 150], s: [78, 78] }),
      gs(one(), { p: [140, 150], s: [78, 78] }),
      gs(one(), { p: sampled((t) => [100, 142 - 7 * Math.max(0, osc(t, op, 1)) ** 2], op, { step: 2 }) }),
    ]),
    layer('TINT_LINE', steam),
  ]);
};

const BUILDERS = {
  pongal_pot: pongalPot, sun_rise: sunRise, diya, diya_row: diyaRow, sparkles, petals, kolam, thoranam, string_lights: stringLights,
  lanterns, peacock_feather: peacockFeather, footprints, gift_box: giftBox, confetti, xmas_star: xmasStar, snow, crescent,
  temple_bell: templeBell, vel, sale_tag: saleTag, waves, modak,
};

fs.mkdirSync(OUT, { recursive: true });
let total = 0;
for (const [name, build] of Object.entries(BUILDERS)) {
  const json = JSON.stringify(build());
  fs.writeFileSync(path.join(OUT, `${name}.json`), json);
  total += json.length;
  console.log(`${name.padEnd(16)} ${(json.length / 1024).toFixed(1).padStart(6)} KB`);
}
console.log(`${Object.keys(BUILDERS).length} animations, ${(total / 1024).toFixed(0)} KB -> ${OUT}`);
