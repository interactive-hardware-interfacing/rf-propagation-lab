// Fading — the tab that turns every other tab's single number into a distribution.
//
// Everything up to here has produced one figure for a path. Real paths do not have one figure:
// the signal arrives by several routes, the routes move, and the sum wanders over tens of dB.
// The fade margin slider on the Budget tab has been sitting there since the first commit without
// anything to justify its value. This is where its value comes from.

import * as F from '../../core/fading.js';
import { logDistanceReach } from '../../core/ground.js';
import { linspace, logspace } from '../../core/num.js';
import { fadingClip, fadeoutClip } from '../../core/audio.js';
import { sampleRate } from '../audio.js';
import { slider, select, segmented } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const km = (m) => (m >= 1e3 ? `${+(m / 1e3).toPrecision(3)} km` : `${+m.toPrecision(3)} m`);
/** 2 -> 99 %, 3 -> 99.9 %: availability is easier to think about in nines. */
const nines = (n) => 1 - 10 ** -n;
const pct = (a) => `${+(100 * a).toPrecision(Math.max(3, Math.ceil(-Math.log10(1 - a)) + 2))} %`;
const BRANCHES = [['1', 'One'], ['2', 'Two'], ['3', 'Three']];

export default {
  id: 'fading',
  group: 'Path',
  prefix: 'fd', // URL keys: fd_*
  title: 'Fading and fade margin',
  short: 'Fading',
  lead: 'Every path loss in this lab so far has been a median. Half the time the signal is worse than that, and sometimes it is 30 dB worse. The fade margin is what you pay to be on the right side of that distribution, and this tab says how much.',
  cards: [
    { id: 'tail', title: 'How far down the tail the margin has to reach', span: 2, aspect: 3.0 },
    { id: 'series', title: 'A fade, as it happens', span: 2, aspect: 3.4 },
    { id: 'range', title: 'What reliability costs in range', span: 2, aspect: 3.4 },
  ],
  tryThis: [
    'On a Rayleigh path, read the margin for 99 %, then for 99.9 %. The difference is 10 dB, and it is 10 dB again for the next nine. Where does that rule come from?',
    'Switch to two-branch diversity. The margin for 99 % roughly halves, in dB. Two antennas and a bit of cable are worth a tenfold increase in transmitter power — why?',
    'Raise the Rician K factor from 0. At what K does the path stop behaving like Rayleigh in any way that matters to a link budget?',
    'Shadowing is Gaussian in dB and Rayleigh is not. Compare their tails at 30 dB: which mechanism should you be more afraid of, and over what timescale does each one act?',
    'Set 99.99 % on the third card and watch the range collapse. Is it cheaper to buy that reliability with margin, or to accept 99 % and plan for the outage?',
    'Listen to the Rayleigh clip, then set K = 10 and listen again. The second one is a usable channel; the first is why mobile radio needed diversity before it needed anything else.',
  ],

  init(shell, st) {
    this.dist = getStr(st, 'fd_t', 'rayleigh', F.DISTRIBUTIONS.map((d) => d[0]));
    this.k = getNum(st, 'fd_k', 4, 0, 30);
    this.sigma = getNum(st, 'fd_s', 8, 1, 16);
    this.branches = getStr(st, 'fd_b', '1', BRANCHES.map((b) => b[0]));
    this.nines = getNum(st, 'fd_a', 2, 1, 5);
    this.budget = getNum(st, 'fd_l', 140, 80, 200);
    this.n = getNum(st, 'fd_n', 3.2, 2, 4.5);
    this.lf = getNum(st, 'fd_f', Math.log10(900e6), 5, 10);
    this.seed = getNum(st, 'fd_sd', 5, 1, 999);
    const c = shell.controlsEl, up = () => shell.update();
    c.append(select('Distribution', F.DISTRIBUTIONS, this.dist, (v) => { this.dist = v; up(); }));
    c.append(slider('Rician K', this.k, { min: 0, max: 30, step: 0.5, fmt: (v) => (+v === 0 ? '0 (Rayleigh)' : `${(+v).toFixed(1)}  (${(10 * Math.log10(v)).toFixed(1)} dB)`), onInput: (v) => { this.k = v; up(); }, hint: 'The power ratio of the steady component to the scattered one. Only used by the Rician distribution.' }));
    c.append(slider('Shadowing σ', this.sigma, { min: 1, max: 16, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.sigma = v; up(); }, hint: 'The spread the Ground tab fits to measurements. Only used by the lognormal distribution.' }));
    c.append(segmented('Diversity branches', BRANCHES, this.branches, (v) => { this.branches = v; up(); }, { cols: 3 }));
    c.append(slider('Availability wanted', this.nines, { min: 1, max: 5, step: 0.05, fmt: (v) => pct(nines(v)), onInput: (v) => { this.nines = v; up(); }, hint: 'Counted in nines: 2 is 99 %, 3 is 99.9 %.' }));
    c.append(slider('Path loss the budget can afford', this.budget, { min: 80, max: 200, step: 1, fmt: (v) => `${(+v).toFixed(0)} dB`, onInput: (v) => { this.budget = v; up(); }, hint: 'At the median, before any fade margin. The Budget tab calls this the most path loss it can stand.' }));
    c.append(slider('Path-loss exponent', this.n, { min: 2, max: 4.5, step: 0.05, fmt: (v) => `n = ${(+v).toFixed(2)}`, onInput: (v) => { this.n = v; up(); }, hint: '2 is free space; the Ground tab fits 2.4 to 3.8 for real places.' }));
    c.append(slider('Frequency', this.lf, { min: 5, max: 10, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); } }));
    c.append(slider('Fade seed', this.seed, { min: 1, max: 999, step: 1, fmt: (v) => `#${v}`, onInput: (v) => { this.seed = v; up(); } }));
  },

  opts(over = {}) {
    return { dist: this.dist, k: this.k, sigma: this.sigma, branches: +this.branches, ...over };
  },

  /** Reach for a loss budget, under a log-distance model with the chosen exponent. */
  range(allowed) {
    return logDistanceReach(allowed, 10 ** this.lf, this.n);
  },

  compute() {
    const a = nines(this.nines);
    this.margins = Array.from(linspace(0, 45, 300));
    this.curves = [
      { id: 'rayleigh', label: 'Rayleigh', color: COLORS.red, ys: this.margins.map((m) => F.outage(m, this.opts({ dist: 'rayleigh' }))) },
      { id: 'rician', label: `Rician, K = ${this.k}`, color: COLORS.orange, ys: this.margins.map((m) => F.outage(m, this.opts({ dist: 'rician' }))) },
      { id: 'shadow', label: `Lognormal, σ = ${this.sigma} dB`, color: COLORS.green, ys: this.margins.map((m) => F.outage(m, this.opts({ dist: 'shadow' }))) },
    ];
    this.need = F.marginFor(a, this.opts());
    this.needOneBranch = F.marginFor(a, this.opts({ branches: 1 }));
    this.availability = a;

    this.ts = Array.from({ length: 1400 }, (_, i) => i);
    // the record is drawn from the same channel the margin is computed for: the selected
    // distribution and the selected number of branches. Shadowing varies far more slowly than
    // multipath, so it decorrelates at a fifth of the rate.
    this.env = F.series(1400, { ...this.opts(), seed: this.seed, rate: this.dist === 'shadow' ? 0.011 : 0.055 });
    this.below = this.env.reduce((n2, v) => n2 + (v < -this.need ? 1 : 0), 0) / this.env.length;

    this.as = Array.from(logspace(0.5, 5, 200)); // nines, 90 % to 99.999 %
    this.ranges = this.as.map((q) => this.range(this.budget - F.marginFor(nines(q), this.opts())));
    this.rangeMedian = this.range(this.budget);
    this.rangeHere = this.range(this.budget - this.need);
  },

  draw(id, P) {
    if (id === 'tail') this.drawTail(P);
    else if (id === 'series') this.drawSeries(P);
    else if (id === 'range') this.drawRange(P);
  },

  drawTail(P) {
    P.begin({ x: [0, 45], y: [1e-6, 1], ylog: true, xLabel: 'fade margin (dB)', yLabel: 'probability of being this deep' });
    for (const c of this.curves) {
      const sel = c.id === this.dist;
      P.line(this.margins, c.ys.map((v) => Math.max(v, 1e-12)), { color: c.color, width: sel ? 2.4 : 1.2, alpha: sel ? 1 : 0.4, dash: sel ? null : [5, 4] });
    }
    for (const nn of [1, 2, 3, 4, 5]) P.hline(10 ** -nn, { color: COLORS.grid, dash: [2, 4] });
    P.vline(this.need, { color: COLORS.ink2, dash: [2, 3] });
    P.points([this.need], [1 - this.availability], { color: COLORS.ink, r: 5 });
    P.text(this.need, 1 - this.availability, ` ${this.need.toFixed(1)} dB for ${pct(this.availability)} `, { align: this.need > 25 ? 'right' : 'left', dy: -11, color: COLORS.ink, bg: COLORS.labelBg });
    P.legend([...this.curves.map((c) => ({ label: c.label, color: c.color, dash: c.id === this.dist ? null : [5, 4] }))], { corner: 'bl' });
  },

  drawSeries(P) {
    const lo = Math.max(-45, Math.min(...this.env) - 2);
    const hi = Math.max(12, Math.max(...this.env) + 2);
    const about = this.dist === 'shadow' ? 'the median' : this.branches === '1' ? 'the mean' : 'one branch’s mean';
    P.begin({ x: [0, this.ts.length - 1], y: [lo, hi], xLabel: this.dist === 'shadow' ? 'position along a route (arbitrary units)' : 'time (arbitrary; the path decorrelates every few tens of samples)', yLabel: `level about ${about} (dB)`, xTicks: [] });
    P.area(this.ts, -this.need, lo, { fill: COLORS.red, alpha: 0.07 });
    P.hline(0, { color: COLORS.faint2 });
    P.hline(-this.need, { color: COLORS.red });
    P.line(this.ts, Array.from(this.env), { color: COLORS.blue, width: 1.3 });
    P.text(2, -this.need, ` the margin: ${this.need.toFixed(1)} dB below the mean`, { align: 'left', dy: -9, color: COLORS.red, bg: COLORS.labelBg });
    P.text(2, 0, this.dist === 'shadow' ? ' median' : ' mean power', { align: 'left', dy: -9, color: COLORS.ink2, bg: COLORS.labelBg });
  },

  drawRange(P) {
    const hi = Math.max(...this.ranges) * 1.2, lo = Math.max(1, Math.min(...this.ranges) / 1.4);
    P.begin({ x: [0.5, 5], y: [lo, hi], ylog: true, xLabel: 'availability (nines)', yLabel: 'reach', xTicks: [1, 2, 3, 4, 5], xFmt: (v) => pct(nines(v)), yFmt: (v) => km(v).replace(' ', '') });
    P.line(this.as, this.ranges, { color: COLORS.blue, width: 2.2 });
    P.hline(this.rangeMedian, { color: COLORS.faint2 });
    P.text(0.6, this.rangeMedian, ` ${km(this.rangeMedian)} at the median, with no margin at all`, { align: 'left', dy: -9, color: COLORS.ink2, bg: COLORS.labelBg });
    P.vline(this.nines, { color: COLORS.ink2, dash: [2, 3] });
    P.points([this.nines], [this.rangeHere], { color: COLORS.red, r: 5 });
    P.text(this.nines, this.rangeHere, ` ${km(this.rangeHere)} `, { align: this.nines > 3 ? 'right' : 'left', dy: 13, color: COLORS.red, bg: COLORS.labelBg });
  },

  get listen() {
    const out = [
      { label: 'Rayleigh: no line of sight', make: () => fadingClip(sampleRate(), { k: 0, seed: this.seed }) },
      { label: `Rician, K = ${this.k || 4}: a dominant ray`, make: () => fadingClip(sampleRate(), { k: this.k || 4, seed: this.seed }) },
      { label: 'A slow fade, all the way out and back', make: () => fadeoutClip(sampleRate()) },
    ];
    return out;
  },
  listenNote: 'A steady tone put through the same statistics as the plot above it. The Rayleigh clip is what a moving receiver with no line of sight actually hears.',

  readouts() {
    const out = [], a = this.availability;
    const at = (m) => F.outage(m, this.opts());
    out.push(
      { label: 'Margin needed', value: `${this.need.toFixed(1)} dB`, note: `for ${pct(a)} availability on this path` },
      { label: 'Outage at that margin', value: `${(100 * (1 - a)).toPrecision(3)} %`, note: `about ${(525960 * (1 - a)).toPrecision(3)} minutes a year` },
      { label: 'Deeper than 10 dB', value: `${(100 * at(10)).toPrecision(3)} % of the time` },
      { label: 'Deeper than 20 dB', value: `${(100 * at(20)).toPrecision(3)} % of the time` },
      { label: 'Deeper than 30 dB', value: `${(100 * at(30)).toPrecision(3)} % of the time` },
      { label: 'The next nine costs', value: `${(F.marginFor(nines(this.nines + 1), this.opts()) - this.need).toFixed(1)} dB`, note: 'on a Rayleigh path with one branch this is always 10 dB, which is where the rule of thumb comes from' },

      { label: 'Reach at the median', value: km(this.rangeMedian), note: `${this.budget} dB of budget at n = ${this.n}` },
      { label: `Reach at ${pct(a)}`, value: km(this.rangeHere), note: `${(100 * (1 - this.rangeHere / this.rangeMedian)).toFixed(0)} % of the range, spent on reliability` },
      { label: 'In this fade record', value: `${(100 * this.below).toFixed(2)} % below the margin`, note: 'one seeded realisation, so it will not match the theory exactly — that is the point of a distribution' },
    );
    if (this.branches !== '1') {
      out.splice(6, 0, { label: 'Diversity is worth', value: `${(this.needOneBranch - this.need).toFixed(1)} dB`, note: `${this.branches} branches, selection combining, assumed to fade independently — the optimistic bound` });
    }
    if (this.dist === 'rician' && this.k === 0) out.push({ warn: 'Rician with K = 0 is Rayleigh exactly. Raise K to give the path a dominant ray.' });
    if (this.dist === 'rayleigh' && this.branches === '1' && this.nines >= 4) {
      out.push({ warn: `${this.need.toFixed(0)} dB of margin on one Rayleigh branch is not a design, it is a wish. Past about three nines, diversity is the only affordable way to buy reliability.` });
    }
    if (this.dist === 'shadow' && this.branches !== '1') {
      out.push({ warn: 'Diversity against shadowing assumes the branches are shadowed independently, which takes sites tens to hundreds of metres apart. Two antennas on one mast share the same shadow, and buy almost nothing against it.' });
    }
    if (this.dist === 'shadow') {
      out.push({ warn: 'Shadowing is slow: it varies from place to place, not moment to moment. Its margin buys coverage over an area, where Rayleigh margin buys availability over time. A real budget pays for both.' });
    }
    return out;
  },

  status() {
    return `${F.DISTRIBUTIONS.find((d) => d[0] === this.dist)[1].split(' (')[0]}, ${this.branches} branch${this.branches === '1' ? '' : 'es'} · ${this.need.toFixed(1)} dB for ${pct(this.availability)}`;
  },

  getState() {
    return { fd_t: this.dist, fd_k: this.k, fd_s: this.sigma, fd_b: this.branches, fd_a: this.nines, fd_l: this.budget, fd_n: this.n, fd_f: this.lf, fd_sd: this.seed };
  },

  csv() {
    return toCsv({
      margin_dB: this.margins,
      ...Object.fromEntries(this.curves.map((c) => [`outage_${c.id}`, c.ys])),
      availability_nines: this.as, reach_m: this.ranges,
      fade_sample: this.ts, fade_dB: Array.from(this.env),
    });
  },
};
