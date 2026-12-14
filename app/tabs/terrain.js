// Terrain — the ground between the antennas, and the tab the simple/full convention is built on.
//
// The simple model is the one everybody draws first: flat ground, straight ray, and whatever
// hill is in the way. The full model adds one thing and one thing only, the Earth's curvature as
// a bulge under the path. Keeping diffraction in both is deliberate: it makes the error purely
// the curvature's, which is a number a student can check by hand from d1 d2 / 2kR, and it stops
// the comparison turning into "two unrelated models disagree".
//
// Three cards, in the order a path profile is normally read: what the ground does, where the
// first Fresnel zone is pinched, and what another ten metres of mast would buy.

import * as T from '../../core/terrain.js';
import { fspl } from '../../core/pathloss.js';
import { logspace } from '../../core/num.js';
import { slider, select } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const N = 400;
const km = (m) => `${+(m / 1000).toPrecision(3)} km`;

export default {
  id: 'terrain',
  group: 'Path',
  prefix: 'te', // URL keys: te_*
  title: 'Terrain, curvature and clearance',
  short: 'Terrain',
  lead: 'A radio path is not a line between two points: it is a fat ellipsoid over ground that curves away underneath it. This tab adds the obstruction term to the budget, and shows how much of it is the hill and how much is the Earth.',
  models: {
    simple: 'Flat Earth',
    full: 'Curved Earth',
    note: 'Both models see the same terrain and compute the same diffraction. The only difference is the Earth’s bulge under the path, so the error is the curvature’s alone — and it is d₁d₂/2kR, which you can check by hand.',
  },
  cards: [
    { id: 'profile', title: 'The path profile', span: 2, aspect: 3.0 },
    { id: 'clearance', title: 'Clearance, as a fraction of the first Fresnel zone', span: 2, aspect: 3.4 },
    { id: 'mast', title: 'What another metre of mast buys', span: 2, aspect: 3.4 },
  ],
  tryThis: [
    'Start on flat ground at 100 km and switch between the two models. The terrain has not moved — so where did the loss come from, and does d₁d₂/2kR account for all of it?',
    'Put a ridge in the way and raise the transmitter until the loss reaches 6 dB. The ray is now exactly grazing the top. Why is half the signal already gone when nothing is blocking it?',
    'Get the clearance to 0.6 F₁ everywhere, then change the frequency without touching anything else. Which way does the clearance go, and why does a lower frequency need a taller mast?',
    'Switch the refraction from standard to sub-refractive. How much mast height would you need to buy that back? This is why microwave links fail on hot afternoons.',
    'Set ducting, k = 2. The path clears — but a link you can only close in a duct is a link that fails most nights. What margin would you design for instead?',
    'Find a seed where the readouts warn that more than one edge is significant. The single-edge model under-reads there: which way, and would you rather be optimistic or pessimistic about a path?',
  ],

  init(shell, st) {
    this.preset = getStr(st, 'te_p', 'ridge', T.PRESETS.map((p) => p[0]));
    this.seed = getNum(st, 'te_sd', 4, 1, 999);
    this.relief = getNum(st, 'te_rl', 150, 0, 2000);
    this.ld = getNum(st, 'te_d', Math.log10(30e3), 3, 5.7);
    this.lf = getNum(st, 'te_f', Math.log10(900e6), 5, 10);
    this.hTx = getNum(st, 'te_ht', 200, 1, 300);
    this.hRx = getNum(st, 'te_hr', 20, 1, 300);
    this.kId = getStr(st, 'te_k', 'std', T.REFRACTION.map((r) => r[0]));
    const c = shell.controlsEl, up = () => shell.update();
    c.append(select('Terrain', T.PRESETS, this.preset, (v) => { this.preset = v; up(); }));
    c.append(slider('Seed', this.seed, { min: 1, max: 999, step: 1, fmt: (v) => `#${v}`, onInput: (v) => { this.seed = v; up(); }, hint: 'The ground is generated, not measured. The seed is in the share link, so everyone sees the same hills.' }));
    c.append(slider('Terrain relief', this.relief, { min: 0, max: 2000, step: 10, fmt: (v) => `${(+v).toFixed(0)} m`, onInput: (v) => { this.relief = v; up(); } }));
    c.append(slider('Path length', this.ld, { min: 3, max: 5.7, step: 0.01, fmt: (v) => km(10 ** v), onInput: (v) => { this.ld = v; up(); }, hint: 'Logarithmic: 1 km to 500 km.' }));
    c.append(slider('Frequency', this.lf, { min: 5, max: 10, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); } }));
    c.append(slider('Transmitter height', this.hTx, { min: 1, max: 300, step: 1, fmt: (v) => `${(+v).toFixed(0)} m`, onInput: (v) => { this.hTx = v; up(); }, hint: 'Above the ground at its own end. The third card sweeps this one.' }));
    c.append(slider('Receiver height', this.hRx, { min: 1, max: 300, step: 1, fmt: (v) => `${(+v).toFixed(0)} m`, onInput: (v) => { this.hRx = v; up(); } }));
    c.append(select('Refraction', T.REFRACTION.map((r) => [r[0], r[1]]), this.kId, (v) => { this.kId = v; up(); }));
  },

  get k() { return T.REFRACTION.find((r) => r[0] === this.kId)[2]; },

  p() {
    return { length: 10 ** this.ld, f: 10 ** this.lf, hTx: this.hTx, hRx: this.hRx, k: this.k };
  },

  /** Both models, every update: the one not selected is drawn faint and dashed. */
  run(heights, p, flat, hTx = p.hTx) {
    return T.analyze({ heights, length: p.length, hTx, hRx: p.hRx, f: p.f, k: p.k, flat });
  },

  compute() {
    const p = this.p();
    this.heights = T.generate(this.preset, { seed: this.seed, relief: this.relief, n: N });
    this.full = this.run(this.heights, p, false);
    this.simple = this.run(this.heights, p, true);
    this.a = this.model === 's' ? this.simple : this.full;
    this.other = this.model === 's' ? this.full : this.simple;
    this.xs = Array.from({ length: N }, (_, i) => (p.length * i) / (N - 1));
    this.freeSpace = fspl(p.length, p.f);

    // what another metre of mast buys: the same ground, the transmitter raised
    this.hs = Array.from(logspace(1, 300, 70));
    this.mastFull = this.hs.map((h) => this.run(this.heights, p, false, h).loss);
    this.mastSimple = this.hs.map((h) => this.run(this.heights, p, true, h).loss);
  },

  draw(id, P) {
    const p = this.p();
    if (id === 'profile') this.drawProfile(P, p);
    else if (id === 'clearance') this.drawClearance(P, p);
    else if (id === 'mast') this.drawMast(P, p);
  },

  /** Terrain with the bulge on it, the ray, the first Fresnel zone, and the principal edge. */
  drawProfile(P, p) {
    const a = this.a, xs = this.xs;
    const top = Math.max(a.yTx, a.yRx, ...a.surface, ...a.ray) * 1.18 + 10;
    const upper = a.ray.map((r, i) => r + a.f1[i]), lower = a.ray.map((r, i) => r - a.f1[i]);
    const six = a.ray.map((r, i) => r - 0.6 * a.f1[i]);
    P.begin({ x: [0, p.length], y: [0, top], xLabel: 'distance along the path', yLabel: 'height (m)', xFmt: (v) => km(v).replace(' ', '') });
    // the first Fresnel zone, with the 0.6 rule-of-thumb edge inside it
    P.area(xs, upper, lower, { fill: COLORS.blue, alpha: 0.1 });
    P.line(xs, upper, { color: COLORS.blue, width: 1, alpha: 0.5, dash: [4, 3] });
    P.line(xs, lower, { color: COLORS.blue, width: 1, alpha: 0.5, dash: [4, 3] });
    P.line(xs, six, { color: COLORS.blue, width: 1, alpha: 0.75, dash: [2, 3] });
    // the model not selected, so the bulge is visible without clicking
    P.line(xs, this.other.surface, { color: COLORS.faint2, width: 1.2, dash: [5, 4] });
    P.area(xs, a.surface, 0, { fill: COLORS.ink2, alpha: 0.35 });
    P.line(xs, a.surface, { color: COLORS.ink2, width: 1.4 });
    P.line(xs, a.ray, { color: COLORS.red, width: 2 });
    // the masts
    P.segment(0, a.surface[0], 0, a.yTx, { color: COLORS.ink, width: 2 });
    P.segment(p.length, a.surface[N - 1], p.length, a.yRx, { color: COLORS.ink, width: 2 });
    P.points([0, p.length], [a.yTx, a.yRx], { color: COLORS.ink, r: 4 });
    // the principal edge
    if (a.v > -0.78) {
      const x = a.worstDistance, ys = a.surface[a.worst];
      P.segment(x, ys, x, a.ray[a.worst], { color: COLORS.orange, width: 1.5, dash: [3, 3] });
      P.points([x], [ys], { color: COLORS.orange, r: 4.5 });
      P.text(x, Math.max(ys, a.ray[a.worst]), `v = ${a.v.toFixed(2)} · ${a.loss.toFixed(1)} dB`, { align: x > p.length * 0.6 ? 'right' : 'left', dy: -12, color: COLORS.orange, bg: COLORS.labelBg });
    }
    P.legend([
      { label: 'ground + Earth bulge', color: COLORS.ink2 },
      { label: this.model === 's' ? 'with curvature' : 'flat Earth', color: COLORS.faint2, dash: [5, 4] },
      { label: 'the ray', color: COLORS.red },
      { label: 'first Fresnel zone', color: COLORS.blue, dash: [4, 3] },
      { label: '0.6 F₁', color: COLORS.blue, dash: [2, 3] },
    ], { corner: 'tr' });
  },

  /** Clearance divided by F1: one line, and the two numbers that matter marked on it. */
  drawClearance(P, p) {
    const a = this.a, xs = this.xs.slice(1, N - 1);
    // not clamped: F₁ closes to nothing at each antenna, so the ratio runs away there and the
    // curve should leave the top of the plot rather than flatten against it
    const r = (q) => Array.from({ length: N - 2 }, (_, i) => q.clear[i + 1] / q.f1[i + 1]);
    const mine = r(a), theirs = r(this.other);
    P.begin({ x: [0, p.length], y: [-2.5, 3], xLabel: 'distance along the path', yLabel: 'clearance ÷ F₁', xFmt: (v) => km(v).replace(' ', '') });
    P.area(xs, 0, -2.5, { fill: COLORS.red, alpha: 0.07 });
    P.hline(1, { color: COLORS.faint2 });
    P.hline(0.6, { color: COLORS.green });
    P.hline(0, { color: COLORS.red });
    P.line(xs, theirs, { color: COLORS.faint2, width: 1.2, dash: [5, 4] });
    P.line(xs, mine, { color: COLORS.blue, width: 2 });
    if (a.pinch > -2.5 && a.pinch < 3) P.points([this.xs[a.pinchAt]], [a.pinch], { color: COLORS.orange, r: 5 });
    P.text(0, 0.6, ' 0.6 F₁: the rule of thumb', { align: 'left', dy: -9, color: COLORS.green, bg: COLORS.labelBg });
    P.text(0, 0, ' grazing the ray', { align: 'left', dy: 11, color: COLORS.red, bg: COLORS.labelBg });
    P.legend([
      { label: this.model === 's' ? 'flat Earth' : 'curved Earth', color: COLORS.blue },
      { label: this.model === 's' ? 'with curvature' : 'flat Earth', color: COLORS.faint2, dash: [5, 4] },
    ], { corner: 'br' });
  },

  /** Diffraction loss against transmitter height, both models, on a log height axis. */
  drawMast(P, p) {
    const hi = Math.max(2, ...this.mastFull, ...this.mastSimple) * 1.1;
    P.begin({ x: [1, 300], y: [0, hi], xlog: true, xLabel: 'transmitter height above its own ground (m)', yLabel: 'diffraction loss (dB)', xFmt: (v) => `${v}m` });
    P.hline(6, { color: COLORS.faint2 });
    P.text(1.05, 6, ' 6 dB: the ray exactly grazing', { align: 'left', dy: -9, color: COLORS.ink2, bg: COLORS.labelBg });
    P.line(this.hs, this.model === 's' ? this.mastFull : this.mastSimple, { color: COLORS.faint2, width: 1.2, dash: [5, 4] });
    P.line(this.hs, this.model === 's' ? this.mastSimple : this.mastFull, { color: COLORS.blue, width: 2.2 });
    P.vline(this.hTx, { color: COLORS.ink2, dash: [2, 3] });
    P.points([this.hTx], [this.a.loss], { color: COLORS.red, r: 5 });
    P.text(this.hTx, this.a.loss, ` ${this.a.loss.toFixed(1)} dB at ${this.hTx} m `, { align: this.hTx > 40 ? 'right' : 'left', dy: -11, color: COLORS.red, bg: COLORS.labelBg });
    P.legend([
      { label: this.model === 's' ? 'flat Earth' : 'curved Earth', color: COLORS.blue },
      { label: this.model === 's' ? 'with curvature' : 'flat Earth', color: COLORS.faint2, dash: [5, 4] },
    ], { corner: 'tr' });
  },

  modelError() {
    return {
      label: 'Simple-model error',
      value: `${(this.full.loss - this.simple.loss).toFixed(1)} dB`,
      note: 'How much obstruction loss the flat-Earth picture misses. All of it is the bulge: d₁d₂/2kR.',
    };
  },

  readouts() {
    const a = this.a, p = this.p(), out = [];
    const total = this.freeSpace + a.loss;
    out.push(
      { label: 'Free-space loss', value: `${this.freeSpace.toFixed(1)} dB`, note: 'what the path would cost with nothing in the way' },
      { label: 'Diffraction loss', value: `${a.loss.toFixed(1)} dB`, note: a.edges > 1 ? `the principal edge of ${a.edges}` : 'single knife edge' },
      { label: 'Total path loss', value: `${total.toFixed(1)} dB`, note: 'the L_path the Budget tab asks for' },
      { label: 'Line of sight', value: a.lineOfSight ? 'clear' : 'obstructed' },
      { label: 'Tightest clearance', value: `${a.pinch.toFixed(2)} × F₁`, note: `at ${km(this.xs[a.pinchAt])} from the transmitter; the planning rule is 0.6` },
      { label: 'Principal edge', value: a.v > -0.78 ? km(a.worstDistance) : 'none', note: 'the obstacle the diffraction loss is computed from' },
      { label: '  v at that edge', value: a.v > -0.78 ? a.v.toFixed(2) : '—', note: 'the Fresnel–Kirchhoff parameter: √2 × the clearance in F₁ units, with the sign turned round' },
      { label: 'F₁ at that point', value: `${a.worstF1.toFixed(1)} m`, note: `wavelength ${a.lambda < 1 ? `${(a.lambda * 100).toFixed(1)} cm` : `${a.lambda.toFixed(2)} m`}` },
      { label: 'Earth bulge at mid-path', value: `${a.midBulge.toFixed(1)} m`, note: this.model === 's' ? 'what the flat model is leaving out' : `d₁d₂/2kR with k = ${(+this.k.toFixed(3))}` },
      // a flat Earth has no horizon at all, which is worth saying rather than printing infinity
      Number.isFinite(a.horizonTx + a.horizonRx)
        ? { label: 'Radio horizon', value: km(a.horizonTx + a.horizonRx), note: `${km(a.horizonTx)} from the transmitter plus ${km(a.horizonRx)} from the receiver` }
        : { label: 'Radio horizon', value: 'none', note: 'a flat Earth has no horizon: this is the first thing the simple model gets wrong, and it gets it wrong by an infinite amount' },
    );
    if (this.model === 'f' && p.length > a.horizonTx + a.horizonRx) {
      out.push({ warn: `The path is ${km(p.length - a.horizonTx - a.horizonRx)} longer than the radio horizon. What is obstructing it is the Earth itself, and a knife edge is the wrong shape for that \u2014 a smooth sphere diffracts far more than a sharp ridge of the same height, so this loss is optimistic. Past a few hundred km nothing reaches by diffraction at all, which is what the Skywave tab is for.` });
    }
    if (a.v > 5) {
      out.push({ warn: `v = ${a.v.toFixed(1)} is deep in the shadow, where a single ideal knife edge stops describing anything real: the edge\u2019s own shape matters, and so does everything scattering in from the sides. Treat ${a.loss.toFixed(0)} dB as a model\u2019s opinion, not a prediction.` });
    }
    if (a.edges > 1) {
      out.push({ warn: `${a.edges} obstacles are significant, and a single knife edge only accounts for the worst. The real loss is higher — a Deygout or Epstein–Peterson construction would add the others.` });
    }
    if (a.pinch < 0.6 && a.pinch > 0) {
      out.push({ warn: `The first Fresnel zone is squeezed to ${a.pinch.toFixed(2)} of its radius. The link is nominally clear, but it has no room for the terrain or the weather to move.` });
    }
    if (this.model === 's' && this.full.loss - this.simple.loss > 3) {
      out.push({ warn: `The flat model is ${(this.full.loss - this.simple.loss).toFixed(1)} dB optimistic here, and every metre of that is the Earth getting in the way.` });
    }
    if (this.kId === 'duct') {
      out.push({ warn: 'Ducting is weather, not design. A path that only closes at k = 2 is a path that fails most nights.' });
    }
    return out;
  },

  status() {
    const p = this.p();
    return `${T.PRESETS.find((q) => q[0] === this.preset)[1].toLowerCase()} #${this.seed}, ${km(p.length)} at ${fmtEng(p.f, 'Hz')} · ${this.a.loss.toFixed(1)} dB of diffraction`;
  },

  getState() {
    return { te_p: this.preset, te_sd: this.seed, te_rl: this.relief, te_d: this.ld, te_f: this.lf, te_ht: this.hTx, te_hr: this.hRx, te_k: this.kId };
  },

  csv() {
    const a = this.a;
    return toCsv({
      distance_m: this.xs,
      terrain_m: Array.from(this.heights),
      surface_m: Array.from(a.surface),
      ray_m: Array.from(a.ray),
      clearance_m: Array.from(a.clear),
      fresnel1_m: Array.from(a.f1),
      v: Array.from(a.vs).map((v) => (Number.isFinite(v) ? v : '')),
    });
  },
};
