// Free space — the baseline every other path tab is measured against, and the one equation in
// this subject that is almost always explained wrongly.
//
// Friis has a frequency in it, and nothing in free space absorbs anything, so where does it come
// from? Not the propagation: it is the receiving antenna. An antenna of a fixed *gain* has an
// effective aperture A = Gλ²/4π, which shrinks with the wavelength, so the same gain figure
// catches less power as the frequency rises. Hold the *aperture* fixed instead — which is what a
// dish of a given diameter does — and the gain rises as f², exactly cancelling the loss. Put
// dishes at both ends and higher frequency is 20 dB per decade better.
//
// The middle card draws all three at once, because the sign of that slope is the whole lesson.

import { fspl, aperture, gainFromAperture, rangeForLoss, nearField, farField, C } from '../../core/pathloss.js';
import { logspace } from '../../core/num.js';
import { slider, segmented } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const km = (m) => (m >= 1e3 ? `${+(m / 1e3).toPrecision(3)} km` : `${+m.toPrecision(3)} m`);
const AREA = (a) => (a >= 0.01 ? `${a.toPrecision(3)} m²` : a >= 1e-6 ? `${(a * 1e4).toPrecision(3)} cm²` : `${(a * 1e6).toPrecision(3)} mm²`);
const ARRANGEMENTS = [['gg', 'Fixed gain at both ends'], ['gd', 'A dish at the receiver'], ['dd', 'Dishes at both ends']];
const MARK = [1e6, 1e8, 1e10]; // three widely spaced references; the bold curve is the one selected

export default {
  id: 'freespace',
  group: 'Path',
  prefix: 'fs', // URL keys: fs_*
  title: 'Free space',
  short: 'Free space',
  lead: 'Nothing in the way, nothing absorbing: the least a path can possibly cost. It still has a frequency in it, and the reason is the antenna rather than the journey.',
  cards: [
    { id: 'distance', title: 'Loss against distance', span: 2, aspect: 3.0 },
    { id: 'frequency', title: 'What a higher frequency really costs', span: 2, aspect: 3.0 },
    { id: 'aperture', title: 'How much of the wave each antenna actually catches', span: 2, aspect: 3.4 },
  ],
  tryThis: [
    'Double the distance: 6 dB. Double the frequency: 6 dB. One of those is the path and one of them is the antenna — which is which?',
    'Set dishes at both ends and sweep the frequency up. The link gets better, not worse. Where did the loss go, given that the path loss is still rising 20 dB a decade?',
    'Hold the dish diameter fixed and halve the wavelength. The aperture has not changed by a square metre — so why did the gain go up 6 dB?',
    'At 100 MHz, what is the capture area of an isotropic antenna? Compare it with 10 GHz. This is the whole frequency term in one number.',
    'A deep-space link runs dish-to-dish. Using the middle card, argue for moving it from S-band to X-band — then say what you gave up.',
    'Free space is the floor, not the answer. Which of the other Path tabs would you expect to beat it, and is that even possible?',
  ],

  init(shell, st) {
    this.ld = getNum(st, 'fs_d', Math.log10(10e3), 0, 9);
    this.lf = getNum(st, 'fs_f', Math.log10(2.4e9), 6, 11);
    this.gain = getNum(st, 'fs_g', 10, -10, 40);
    this.dish = getNum(st, 'fs_dia', 1.2, 0.05, 30);
    this.eta = getNum(st, 'fs_e', 55, 20, 90);
    this.arr = getStr(st, 'fs_a', 'gg', ARRANGEMENTS.map((a) => a[0]));
    const c = shell.controlsEl, up = () => shell.update();
    c.append(slider('Distance', this.ld, { min: 0, max: 9, step: 0.01, fmt: (v) => km(10 ** v), onInput: (v) => { this.ld = v; up(); }, hint: 'Logarithmic: 1 m to a million km, which reaches past the Moon.' }));
    c.append(slider('Frequency', this.lf, { min: 6, max: 11, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); } }));
    c.append(segmented('Antennas', ARRANGEMENTS, this.arr, (v) => { this.arr = v; up(); }, { cols: 1 }));
    c.append(slider('Fixed antenna gain', this.gain, { min: -10, max: 40, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dBi`, onInput: (v) => { this.gain = v; up(); }, hint: 'A gain figure is a promise about a ratio, not about a size. Its aperture shrinks as the frequency rises.' }));
    c.append(slider('Dish diameter', this.dish, { min: 0.05, max: 30, step: 0.05, fmt: (v) => `${(+v).toFixed(2)} m`, onInput: (v) => { this.dish = v; up(); } }));
    c.append(slider('Dish efficiency', this.eta, { min: 20, max: 90, step: 1, fmt: (v) => `${(+v).toFixed(0)} %`, onInput: (v) => { this.eta = v; up(); } }));
  },

  p() {
    return { d: 10 ** this.ld, f: 10 ** this.lf, eta: this.eta / 100, area: Math.PI * (this.dish / 2) ** 2 };
  },

  /** Gain of each end at a frequency, for the selected arrangement. */
  gains(f) {
    const p = this.p();
    const dishGain = gainFromAperture(p.area, f, p.eta);
    if (this.arr === 'gg') return [this.gain, this.gain];
    if (this.arr === 'gd') return [this.gain, dishGain];
    return [dishGain, dishGain];
  },

  /** Received power in dBm for one watt transmitted, which is the quantity the student cares about. */
  received(d, f) {
    const [gt, gr] = this.gains(f);
    return 30 - fspl(d, f) + gt + gr;
  },

  compute() {
    const p = this.p();
    this.ds = Array.from(logspace(1, 1e9, 400));
    this.curves = MARK.map((f) => ({ f, ys: this.ds.map((d) => fspl(d, f)) }));
    this.here = this.ds.map((d) => fspl(d, p.f));

    this.fs = Array.from(logspace(1e6, 1e11, 400));
    this.byArrangement = ARRANGEMENTS.map(([id]) => {
      const keep = this.arr; this.arr = id;
      const ys = this.fs.map((f) => this.received(p.d, f));
      this.arr = keep;
      return { id, ys };
    });

    this.apertures = [
      { label: 'Isotropic', ys: this.fs.map((f) => aperture(1, f)), color: COLORS.gray },
      { label: `${this.gain.toFixed(0)} dBi antenna`, ys: this.fs.map((f) => aperture(10 ** (this.gain / 10), f)), color: COLORS.blue },
      { label: `${this.dish.toFixed(2)} m dish`, ys: this.fs.map(() => p.area * p.eta), color: COLORS.green },
    ];
    const [gt, gr] = this.gains(p.f);
    this.gt = gt; this.gr = gr;
    this.loss = fspl(p.d, p.f);
    this.prx = this.received(p.d, p.f);
    this.lambda = C / p.f;
    this.dishGain = gainFromAperture(p.area, p.f, p.eta);
  },

  draw(id, P) {
    const p = this.p();
    if (id === 'distance') {
      const lo = 0, hi = Math.max(...this.curves[this.curves.length - 1].ys) + 5;
      P.begin({ x: [1, 1e9], y: [lo, hi], xlog: true, xLabel: 'distance', yLabel: 'free-space loss (dB)', xTicks: [1, 100, 1e4, 1e6, 1e8], xFmt: (v) => km(v).replace(' ', '') });
      for (const c of this.curves) {
        P.line(this.ds, c.ys, { color: COLORS.blue, width: 1.1, alpha: 0.3 });
        P.text(1e9, c.ys[c.ys.length - 1], ` ${fmtEng(c.f, 'Hz')}`, { align: 'right', dy: -8, color: COLORS.ink2, bg: COLORS.labelBg });
      }
      P.line(this.ds, this.here, { color: COLORS.blue, width: 2.4 });
      P.points([p.d], [this.loss], { color: COLORS.red, r: 5 });
      P.text(p.d, this.loss, ` ${this.loss.toFixed(1)} dB `, { align: p.d > 1e4 ? 'right' : 'left', dy: 12, color: COLORS.red, bg: COLORS.labelBg });
      // the slope is the message: a decade of distance is 20 dB, every time, at every frequency
      P.text(2, hi - 6, '  every decade of distance costs 20 dB, at any frequency', { align: 'left', color: COLORS.ink2 });
    } else if (id === 'frequency') {
      const all = this.byArrangement.flatMap((a) => a.ys);
      P.begin({ x: [1e6, 1e11], y: [Math.min(...all) - 5, Math.max(...all) + 8], xlog: true, xLabel: 'frequency', yLabel: 'received power (dBm) for 1 W out', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
      const colour = { gg: COLORS.red, gd: COLORS.orange, dd: COLORS.green };
      for (const a of this.byArrangement) {
        const sel = a.id === this.arr;
        P.line(this.fs, a.ys, { color: colour[a.id], width: sel ? 2.4 : 1.2, alpha: sel ? 1 : 0.45, dash: sel ? null : [5, 4] });
      }
      P.vline(p.f, { color: COLORS.ink2, dash: [2, 3] });
      P.points([p.f], [this.prx], { color: COLORS.ink, r: 5 });
      P.legend(ARRANGEMENTS.map(([id, label]) => ({ label: `${label}: ${id === 'gg' ? '−20' : id === 'gd' ? '0' : '+20'} dB/decade`, color: colour[id], dash: id === this.arr ? null : [5, 4] })), { corner: 'bl' });
    } else if (id === 'aperture') {
      const all = this.apertures.flatMap((a) => a.ys);
      P.begin({ x: [1e6, 1e11], y: [Math.min(...all) / 3, Math.max(...all) * 3], xlog: true, ylog: true, xLabel: 'frequency', yLabel: 'effective aperture (m²)', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
      for (const a of this.apertures) P.line(this.fs, a.ys, { color: a.color, width: 2 });
      P.vline(p.f, { color: COLORS.ink2, dash: [2, 3] });
      P.points([p.f, p.f], [aperture(1, p.f), p.area * p.eta], { color: COLORS.ink, r: 4 });
      P.legend(this.apertures.map((a) => ({ label: a.label, color: a.color })), { corner: 'bl' });
    }
  },

  readouts() {
    const p = this.p(), out = [];
    const iso = aperture(1, p.f);
    out.push(
      { label: 'Wavelength', value: this.lambda >= 1 ? `${this.lambda.toPrecision(3)} m` : `${(this.lambda * 100).toPrecision(3)} cm` },
      { label: 'Free-space loss', value: `${this.loss.toFixed(1)} dB`, note: `at ${km(p.d)}` },
      { label: 'Transmit antenna', value: `${this.gt.toFixed(1)} dBi` },
      { label: 'Receive antenna', value: `${this.gr.toFixed(1)} dBi` },
      { label: 'Received power', value: `${this.prx.toFixed(1)} dBm`, note: 'for one watt leaving the transmitter' },
      { label: 'Isotropic aperture', value: AREA(iso), note: 'λ²/4π: what a gain of 1 actually catches at this frequency' },
      { label: `Aperture of the ${this.gain.toFixed(0)} dBi antenna`, value: AREA(aperture(10 ** (this.gain / 10), p.f)) },
      { label: 'Dish aperture', value: AREA(p.area * p.eta), note: `${this.dish.toFixed(2)} m across at ${this.eta.toFixed(0)} % efficiency; it does not change with frequency` },
      { label: 'Dish gain here', value: `${this.dishGain.toFixed(1)} dBi`, note: 'rises 6 dB every time the frequency doubles, which is the f² that cancels the path loss' },
      { label: 'Range at 140 dB of loss', value: km(rangeForLoss(140, p.f)), note: 'a rule-of-thumb budget, to compare frequencies by' },
    );
    // Friis is a far-field result; below these distances the number above is arithmetic only
    const nf = nearField(p.f);
    if (p.d < nf) {
      out.push({ warn: `${km(p.d)} is inside the near field at this frequency (\u03bb/2\u03c0 = ${km(nf)}). Friis does not apply here, and the loss it reports \u2014 ${this.loss.toFixed(1)} dB \u2014 ${this.loss < 0 ? 'is negative, which is a path that amplifies' : 'is not a path loss in any useful sense'}.` });
    }
    const ff = farField(this.dish, p.f);
    if (this.arr !== 'gg' && p.d < ff) {
      out.push({ warn: `A ${this.dish.toFixed(2)} m dish does not have its ${this.dishGain.toFixed(0)} dBi until about ${km(ff)} away (2D\u00b2/\u03bb). Closer than that the beam has not formed and the gain figure is optimistic.` });
    }
    if (this.dish < 3 * this.lambda) {
      const across = this.dish / this.lambda;
      out.push({ warn: `A ${this.dish.toFixed(2)} m dish is only ${across < 0.1 ? across.toPrecision(2) : across.toFixed(1)} wavelengths across. Aperture theory needs a reflector several wavelengths wide; below that it stops being a dish and the gain figure is optimistic.` });
    }
    if (this.arr === 'dd') {
      out.push({ warn: 'Dishes at both ends get better with frequency — on paper. Beamwidth narrows with the same f², so a link that gains 20 dB a decade also needs pointing a hundred times more accurately.' });
    }
    return out;
  },

  status() {
    const p = this.p();
    return `${km(p.d)} at ${fmtEng(p.f, 'Hz')} · ${this.loss.toFixed(1)} dB of path loss · ${this.prx.toFixed(1)} dBm received`;
  },

  getState() {
    return { fs_d: this.ld, fs_f: this.lf, fs_g: this.gain, fs_dia: this.dish, fs_e: this.eta, fs_a: this.arr };
  },

  csv() {
    return toCsv({
      distance_m: this.ds,
      ...Object.fromEntries(this.curves.map((c) => [`loss_${fmtEng(c.f, 'Hz').replace(' ', '')}_dB`, c.ys])),
      frequency_Hz: this.fs,
      ...Object.fromEntries(this.byArrangement.map((a) => [`prx_${a.id}_dBm`, a.ys])),
      isotropic_aperture_m2: this.apertures[0].ys,
    });
  },
};
