// Ground & clutter — what a real surface does to the free-space answer.
//
// Two ideas that pull in opposite directions. The ground is a mirror, which is deterministic and
// can be computed exactly; and the ground has things on it, which cannot be computed at all and
// has to be measured. The tab shows both, and the third card is where the honest answer lives.
//
// The simple/full pair here is free space against two rays. Past the breakpoint the gap is not a
// correction, it is a different exponent: 40 dB per decade rather than 20, which turns a 10 dB
// disagreement at 1 km into 30 dB at 10 km.

import * as G from '../../core/ground.js';
import { fspl, C } from '../../core/pathloss.js';
import { horizonDistance } from '../../core/terrain.js';
import { logspace, linspace } from '../../core/num.js';
import { slider, select, segmented } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const km = (m) => (m >= 1e3 ? `${+(m / 1e3).toPrecision(3)} km` : `${+m.toPrecision(3)} m`);

export default {
  id: 'ground',
  group: 'Path',
  prefix: 'gr', // URL keys: gr_*
  title: 'Ground and clutter',
  short: 'Ground',
  lead: 'The ground reflects, so the receiver hears everything twice and the two copies fight. Further out they settle into a fixed ratio and the path starts costing 40 dB a decade instead of 20. Then there are buildings, which no equation survives.',
  models: {
    simple: 'Free space',
    full: 'Two rays',
    note: 'The simple model is the Friis answer with nothing in the way. The full one adds the ground reflection — one extra ray, with a real Fresnel coefficient — and that is enough to change the exponent.',
  },
  cards: [
    { id: 'distance', title: 'Against distance: the lobes, the breakpoint, and the new slope', span: 2, aspect: 3.0 },
    { id: 'height', title: 'Against receiver height, at this distance', span: 2, aspect: 3.4 },
    { id: 'clutter', title: 'What measurement says instead', span: 2, aspect: 3.4 },
  ],
  tryThis: [
    'Find the breakpoint on the first card. Past it the loss falls at 40 dB a decade — twice the free-space rate. What is the cost of doubling the distance out there?',
    'Change the frequency and watch the far end of the first card. It does not move. Why is two-ray loss past the breakpoint independent of frequency, when free-space loss is not?',
    'Raise the transmitter. The breakpoint moves out and the far-field loss improves by 6 dB per doubling of height, at both ends. Which is cheaper to double — a mast or a transmitter?',
    'On the height card, sit the receiver in a null and then move it half a metre. This is why a dropped signal sometimes comes back when you stand up.',
    'Switch to vertical polarisation and sweep the distance in close. There is a geometry where the reflection nearly vanishes — find it, and say why the lobes go away there.',
    'Set dense urban on the third card. The fitted exponent is near 3.8, and the scatter is ±10 dB. Which of those two numbers would hurt a link budget more?',
  ],

  init(shell, st) {
    this.ld = getNum(st, 'gr_d', Math.log10(3e3), 1, 5.5);
    this.lf = getNum(st, 'gr_f', Math.log10(900e6), 5, 10);
    this.ht = getNum(st, 'gr_ht', 30, 1, 200);
    this.hr = getNum(st, 'gr_hr', 2, 0.5, 50);
    this.surface = getStr(st, 'gr_s', 'average', G.SURFACES.map((s) => s[0]));
    this.pol = getStr(st, 'gr_pol', 'h', G.POLARISATIONS.map((p) => p[0]));
    this.env = getStr(st, 'gr_e', 'suburban', G.CLUTTER.map((c) => c[0]));
    this.seed = getNum(st, 'gr_sd', 7, 1, 999);
    const c = shell.controlsEl, up = () => shell.update();
    c.append(slider('Distance', this.ld, { min: 1, max: 5.5, step: 0.01, fmt: (v) => km(10 ** v), onInput: (v) => { this.ld = v; up(); }, hint: 'Logarithmic: 10 m to 300 km.' }));
    c.append(slider('Frequency', this.lf, { min: 5, max: 10, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); } }));
    c.append(slider('Transmitter height', this.ht, { min: 1, max: 200, step: 1, fmt: (v) => `${(+v).toFixed(0)} m`, onInput: (v) => { this.ht = v; up(); } }));
    c.append(slider('Receiver height', this.hr, { min: 0.5, max: 50, step: 0.1, fmt: (v) => `${(+v).toFixed(1)} m`, onInput: (v) => { this.hr = v; up(); }, hint: 'The second card sweeps this one. Half a metre can be 20 dB.' }));
    c.append(select('Surface', G.SURFACES.map((s) => [s[0], s[1]]), this.surface, (v) => { this.surface = v; up(); }));
    c.append(segmented('Polarisation', G.POLARISATIONS, this.pol, (v) => { this.pol = v; up(); }, { cols: 2 }));
    c.append(select('Clutter', G.CLUTTER.map((q) => [q[0], `${q[1]} (n ≈ ${q[2]})`]), this.env, (v) => { this.env = v; up(); }));
    c.append(slider('Measurement seed', this.seed, { min: 1, max: 999, step: 1, fmt: (v) => `#${v}`, onInput: (v) => { this.seed = v; up(); }, hint: 'The scatter on the third card is generated from the model, not measured. The seed is in the share link.' }));
  },

  p() {
    return { d: 10 ** this.ld, f: 10 ** this.lf, ht: this.ht, hr: this.hr, surface: this.surface, pol: this.pol };
  },

  get clutter() { return G.CLUTTER.find((c) => c[0] === this.env); },

  compute() {
    const p = this.p();
    this.lambda = C / p.f;
    this.dBreak = G.breakpoint(p.ht, p.hr, this.lambda);
    this.here = G.twoRay(p);
    this.fsHere = fspl(p.d, p.f);

    const d0 = Math.max(10, 2 * p.ht);
    this.ds = Array.from(logspace(d0, 3e5, 900));
    this.two = this.ds.map((d) => G.twoRay({ ...p, d }).loss);
    this.free = this.ds.map((d) => fspl(d, p.f));
    this.asym = this.ds.map((d) => G.twoRayAsymptote(d, p.ht, p.hr));

    // height-gain: the lobes a receiver walks through as it stands up
    this.hs = Array.from(linspace(0.5, 50, 500));
    this.byHeight = this.hs.map((h) => G.twoRay({ ...p, hr: h }).loss);

    // what measurement says: the fitted median, its spread, and a seeded sample of it
    const [, , n, sigma] = this.clutter;
    this.cds = Array.from(logspace(10, 3e4, 240));
    this.median = this.cds.map((d) => G.logDistance(d, p.f, n));
    this.hiBand = this.median.map((v) => v + sigma);
    this.loBand = this.median.map((v) => v - sigma);
    this.sampleDs = Array.from(logspace(20, 2.5e4, 90));
    this.sampleLs = G.samples(this.sampleDs, p.f, n, sigma, this.seed);
    this.fit = G.fitExponent(this.sampleDs, this.sampleLs, p.f);
    this.cFree = this.cds.map((d) => fspl(d, p.f));
    this.cTwo = this.cds.map((d) => G.twoRay({ ...p, d }).loss);
  },

  get loss() { return this.model === 's' ? this.fsHere : this.here.loss; },

  draw(id, P) {
    const p = this.p();
    if (id === 'distance') this.drawDistance(P, p);
    else if (id === 'height') this.drawHeight(P, p);
    else if (id === 'clutter') this.drawClutter(P, p);
  },

  drawDistance(P, p) {
    const hi = Math.max(...this.two.slice(-20), ...this.free.slice(-20)) + 6;
    const lo = Math.min(...this.free) - 6;
    P.begin({ x: [this.ds[0], 3e5], y: [lo, hi], xlog: true, xLabel: 'distance', yLabel: 'path loss (dB)', xFmt: (v) => km(v).replace(' ', '') });
    P.line(this.ds, this.asym, { color: COLORS.green, width: 1.2, dash: [5, 4] });
    P.line(this.ds, this.model === 's' ? this.two : this.free, { color: COLORS.faint2, width: 1.3, dash: [5, 4] });
    P.line(this.ds, this.model === 's' ? this.free : this.two, { color: COLORS.blue, width: 1.8 });
    if (this.dBreak > this.ds[0] && this.dBreak < 3e5) {
      P.vline(this.dBreak, { color: COLORS.orange });
      P.text(this.dBreak, lo, ` breakpoint ${km(this.dBreak)}`, { align: this.dBreak > 2e4 ? 'right' : 'left', dy: -10, color: COLORS.orange, bg: COLORS.labelBg });
    }
    P.points([p.d], [this.loss], { color: COLORS.red, r: 5 });
    P.legend([
      { label: this.model === 's' ? 'free space (20 dB/decade)' : 'two rays', color: COLORS.blue },
      { label: this.model === 's' ? 'two rays' : 'free space (20 dB/decade)', color: COLORS.faint2, dash: [5, 4] },
      { label: '40 dB/decade asymptote', color: COLORS.green, dash: [5, 4] },
    ], { corner: 'tl' });
  },

  drawHeight(P, p) {
    const lo = Math.min(...this.byHeight) - 4, hi = Math.max(...this.byHeight.filter(Number.isFinite)) + 4;
    P.begin({ x: [0.5, 50], y: [lo, Math.min(hi, lo + 70)], xLabel: 'receiver height (m)', yLabel: 'path loss (dB)' });
    P.hline(this.fsHere, { color: COLORS.faint2 });
    P.line(this.hs, this.byHeight, { color: COLORS.blue, width: 1.8 });
    P.vline(p.hr, { color: COLORS.ink2, dash: [2, 3] });
    P.points([p.hr], [this.here.loss], { color: COLORS.red, r: 5 });
    P.text(49.4, this.fsHere, 'free space, for comparison ', { align: 'right', dy: -9, color: COLORS.ink2, bg: COLORS.labelBg });
    P.text(p.hr, this.here.loss, ` ${this.here.loss.toFixed(1)} dB at ${p.hr.toFixed(1)} m `, { align: p.hr > 25 ? 'right' : 'left', dy: 12, color: COLORS.red, bg: COLORS.labelBg });
  },

  drawClutter(P, p) {
    const [, label, n, sigma] = this.clutter;
    const all = [...this.hiBand, ...this.loBand, ...this.sampleLs, ...this.cTwo];
    P.begin({ x: [10, 3e4], y: [Math.min(...all) - 5, Math.max(...all) + 5], xlog: true, xLabel: 'distance', yLabel: 'path loss (dB)', xFmt: (v) => km(v).replace(' ', '') });
    P.area(this.cds, this.hiBand, this.loBand, { fill: COLORS.orange, alpha: 0.14 });
    P.line(this.cds, this.cFree, { color: COLORS.faint2, width: 1.2, dash: [5, 4] });
    P.line(this.cds, this.cTwo, { color: COLORS.green, width: 1.2, dash: [2, 3] });
    P.points(this.sampleDs, this.sampleLs, { color: COLORS.blue, r: 2.6, alpha: 0.8 });
    P.line(this.cds, this.median, { color: COLORS.orange, width: 2.2 });
    P.legend([
      { label: `${label}: n = ${n}`, color: COLORS.orange },
      { label: `± σ = ${sigma} dB`, color: COLORS.orange, dash: [6, 3], width: 6 },
      { label: 'free space', color: COLORS.faint2, dash: [5, 4] },
      { label: 'two rays', color: COLORS.green, dash: [2, 3] },
      { label: 'synthetic measurements', color: COLORS.blue, dot: true },
    ], { corner: 'br' });
  },

  /** A perfect conductor with vertical polarisation reflects with Γ = +1: the rays add, not cancel. */
  get inPhaseMirror() { return this.surface === 'pec' && this.pol === 'v'; },

  modelError() {
    return {
      label: 'Simple-model error',
      value: `${(this.here.loss - this.fsHere).toFixed(1)} dB`,
      note: this.inPhaseMirror
        ? 'What the ground reflection does to the free-space answer at this exact geometry. With Γ = +1 the two rays add, so past the breakpoint the ground is a 6 dB gain, not a cost.'
        : 'What the ground reflection does to the free-space answer at this exact geometry. Inside the breakpoint it swings either way; outside it only ever costs.',
    };
  },

  readouts() {
    const p = this.p(), h = this.here, [, label, n, sigma] = this.clutter, out = [];
    out.push(
      // the number this tab hands the budget, under whichever model is selected. Without it the
      // toggle would change the plots and leave every reported figure alone.
      { label: 'Path loss', value: `${this.loss.toFixed(1)} dB`, note: `the L_path the Budget tab asks for, under the ${this.model === 's' ? 'free-space' : 'two-ray'} model` },
      { label: 'Free-space loss', value: `${this.fsHere.toFixed(1)} dB` },
      { label: 'Two-ray loss', value: `${h.loss.toFixed(1)} dB`, note: p.d <= this.dBreak ? 'inside the breakpoint: in the interference lobes' : this.inPhaseMirror ? 'past the breakpoint, but with Γ = +1 the rays add: 6 dB under free space, still 20 dB a decade' : 'past the breakpoint: falling at 40 dB a decade' },
      { label: '40 dB/decade asymptote', value: `${G.twoRayAsymptote(p.d, p.ht, p.hr).toFixed(1)} dB`, note: this.inPhaseMirror ? 'not reached here: it assumes Γ = −1, and this surface reflects vertical polarisation with Γ = +1' : '(d²/hₜ hᵣ)² — note that there is no frequency in it' },
      { label: 'Breakpoint', value: km(this.dBreak), note: '4 hₜ hᵣ / λ: where the last lobe ends and the slope changes' },
      { label: 'Path difference', value: `${h.delta.toFixed(2)} m`, note: `${h.deltaWaves.toFixed(2)} wavelengths between the direct and bounced rays` },
      { label: 'Grazing angle', value: `${((h.theta * 180) / Math.PI).toFixed(2)}°` },
      { label: 'Reflection coefficient', value: `${h.gamma.toFixed(3)} ∠ ${((h.gammaPhase * 180) / Math.PI).toFixed(0)}°`, note: `${G.SURFACES.find((s) => s[0] === this.surface)[1]}, ${this.pol === 'h' ? 'horizontal' : 'vertical'} polarisation` },
      { label: 'Clutter exponent', value: `n = ${n}`, note: `${label}; free space would be 2` },
      { label: 'Shadowing spread', value: `σ = ${sigma} dB` },
      { label: 'Fitted from the samples', value: `n = ${this.fit.n.toFixed(2)}, σ = ${this.fit.sigma.toFixed(1)} dB`, note: 'least squares on the scatter, which is what a measurement campaign actually produces' },
      { label: 'Log-distance loss here', value: `${G.logDistance(p.d, p.f, n).toFixed(1)} dB`, note: 'the median; half of all locations at this range are worse' },
    );
    const horizon = horizonDistance(p.ht) + horizonDistance(p.hr);
    if (p.d > horizon) {
      out.push({ warn: `Two rays over a flat plane is the wrong model ${km(p.d - horizon)} past the radio horizon (${km(horizon)} for these heights). The Earth curves away under both rays here and the Terrain tab is where that is handled.` });
    }
    if (p.f < G.CLUTTER_BAND[0] || p.f > G.CLUTTER_BAND[1]) {
      out.push({ warn: `The clutter exponents are fitted to mobile and indoor measurements between ${fmtEng(G.CLUTTER_BAND[0], 'Hz')} and ${fmtEng(G.CLUTTER_BAND[1], 'Hz')}. At ${fmtEng(p.f, 'Hz')} the third card is extrapolating somebody else\u2019s data well outside where it was taken.` });
    }
    if (p.d < this.dBreak) {
      out.push({ warn: `Inside the breakpoint the answer depends on height to within a fraction of a wavelength (${(this.lambda * 100).toFixed(0)} cm here). Treat any single number from this region as one sample of a lobe pattern, not a prediction.` });
    }
    if (this.pol === 'v' && h.gamma < 0.3) {
      out.push({ warn: `The reflection has nearly vanished (|Γ| = ${h.gamma.toFixed(3)}). Vertical polarisation has a pseudo-Brewster angle where the ground stops being a mirror — the lobes go away, and two-ray collapses towards free space.` });
    }
    if (this.inPhaseMirror) {
      out.push({ warn: 'A perfect conductor reflects vertical polarisation with Γ = +1 at every angle, so the two rays add instead of cancelling and there is no 40 dB/decade regime at all. Real ground of any finite permittivity still tends to Γ = −1 at grazing — which is why this case is not the textbook one. Switch to horizontal for the textbook model.' });
    } else if (this.surface === 'pec') {
      out.push({ warn: 'A perfect mirror with horizontal polarisation is the textbook two-ray model, Γ = −1. It is a good approximation at grazing incidence and a poor one close in, which is exactly where the lobes are.' });
    }
    return out;
  },

  status() {
    const p = this.p();
    return `${km(p.d)} at ${fmtEng(p.f, 'Hz')}, ${p.ht} m to ${p.hr} m · ${this.loss.toFixed(1)} dB · breakpoint ${km(this.dBreak)}`;
  },

  getState() {
    return { gr_d: this.ld, gr_f: this.lf, gr_ht: this.ht, gr_hr: this.hr, gr_s: this.surface, gr_pol: this.pol, gr_e: this.env, gr_sd: this.seed };
  },

  csv() {
    return toCsv({
      distance_m: this.ds, two_ray_dB: this.two, free_space_dB: this.free, asymptote_dB: this.asym,
      rx_height_m: this.hs, loss_vs_height_dB: this.byHeight,
      sample_distance_m: this.sampleDs, sample_loss_dB: this.sampleLs,
    });
  },
};
