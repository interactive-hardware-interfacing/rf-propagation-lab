// Noise — what the signal is competing against, and the sensitivity that follows from it.
//
// Three cards, three separate lessons that students usually meet as one muddled one:
//
//   1. Noise against frequency. Below about 30 MHz the noise arriving at the antenna is tens of
//      dB above anything the receiver contributes, so the receiver's noise figure is irrelevant
//      and a better radio buys nothing. Above a few hundred MHz the opposite holds. The crossing
//      point is the single most useful number on this tab.
//   2. Where the preamp goes. Friis' noise formula, as the engineering decision it actually is:
//      the same three components in a different order are worth several dB, and at HF worth
//      nothing at all.
//   3. Sensitivity, mode by mode. The noise floor rises 10 dB per decade of bandwidth; each mode
//      then sits above or below that line by the SNR it needs. Q65 and LoRa sit below it, which
//      is the whole reason they exist.
//
// This is the tab the simple/full convention is easiest to see on: the simple model is the one
// every data sheet quotes, kT0B + NF, and in a city at 3 MHz it is over 50 dB optimistic.

import * as N from '../../core/noise.js';
import { presetSpan } from '../../core/atmospheric.js';
import { MODES } from '../../core/systems.js';
import { logspace } from '../../core/num.js';
import { slider, select, segmented } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const PLACES = [['none', 'None'], ['radio', 'At the radio'], ['mast', 'At the antenna']];
const PLACE_NOTE = { none: 'feedline, then radio', radio: 'feedline, then preamp, then radio', mast: 'preamp at the antenna, then feedline, then radio' };
// read at draw time, not when the module loads, so the dark theme's palette applies
const ENV_COLOR = (k) => ({ city: COLORS.red, residential: COLORS.orange, rural: COLORS.green, quiet: COLORS.teal, galactic: COLORS.blue })[k];

export default {
  id: 'noise',
  group: 'Link',
  prefix: 'no', // URL keys: no_*
  title: 'Noise and sensitivity',
  short: 'Noise',
  lead: 'The budget’s N term. Thermal noise sets a floor no receiver can get under, the sky and the neighbours raise it, the receiver raises it again, and the mode decides how far below the result it can still hear.',
  models: {
    simple: 'kT₀B + NF',
    full: 'with external noise',
    note: 'The simple model is the one on every data sheet: thermal noise in the bandwidth, plus the receiver’s noise figure. It ignores everything arriving at the antenna, which below 30 MHz is almost all of the noise.',
  },
  cards: [
    { id: 'curves', title: 'Noise against frequency', span: 2, aspect: 3.0 },
    { id: 'chain', title: 'Where the preamp goes', span: 2, aspect: 4.0 },
    { id: 'modes', title: 'Sensitivity, mode by mode', span: 2, aspect: 3.0 },
  ],
  tryThis: [
    'Sweep the frequency from 100 kHz up. Find where the receiver’s own noise figure overtakes what arrives at the antenna. Below that frequency, what would a better receiver buy you?',
    'At 3 MHz, switch to the simple model. It is the number on the data sheet — how many dB optimistic is it, and which way does that error push a range estimate?',
    'Set 1296 MHz and move the preamp from the radio to the antenna. How many dB did that buy? Now do the same at 3 MHz and explain the difference.',
    'With the preamp at the antenna, make the feedline twice as lossy. The system noise figure barely moves — but the budget’s received power does. Which tab shows that cost?',
    'Q65 and LoRa SF12 both sit below the noise floor on the mode card. If the signal is weaker than the noise, what is being traded away to make that work?',
    'Widen the bandwidth by a factor of 100 and the floor rises 20 dB. Why does a wider channel cost exactly that, and never more?',
  ],

  init(shell, st) {
    this.lf = getNum(st, 'no_f', Math.log10(144e6), 5, 10);
    this.mode = getStr(st, 'no_m', 'ssb', Object.keys(MODES));
    this.env = getStr(st, 'no_e', 'quiet', N.ENVIRONMENTS.map((e) => e[0]));
    this.nf = getNum(st, 'no_nf', 6, 0, 20);
    this.feed = getNum(st, 'no_fl', 3, 0, 12);
    this.pa = getStr(st, 'no_pa', 'none', PLACES.map((p) => p[0]));
    this.pg = getNum(st, 'no_pg', 20, 0, 40);
    this.pn = getNum(st, 'no_pn', 0.5, 0.1, 6);
    const c = shell.controlsEl, up = () => shell.update();
    c.append(slider('Frequency', this.lf, { min: 5, max: 10, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); }, hint: 'Logarithmic: 100 kHz to 10 GHz. The vertical marker on the first card follows it.' }));
    c.append(select('Mode', Object.entries(MODES).map(([k, m]) => [k, m.name]), this.mode, (v) => { this.mode = v; up(); }));
    c.append(select('Noise environment', N.ENVIRONMENTS, this.env, (v) => { this.env = v; up(); }));
    c.append(slider('Radio noise figure', this.nf, { min: 0, max: 20, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.nf = v; up(); } }));
    c.append(slider('Feedline loss', this.feed, { min: 0, max: 12, step: 0.1, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.feed = v; up(); } }));
    c.append(segmented('Preamp', PLACES, this.pa, (v) => { this.pa = v; up(); }, { cols: 3 }));
    c.append(slider('Preamp gain', this.pg, { min: 0, max: 40, step: 1, fmt: (v) => `${(+v).toFixed(0)} dB`, onInput: (v) => { this.pg = v; up(); } }));
    c.append(slider('Preamp noise figure', this.pn, { min: 0.1, max: 6, step: 0.1, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.pn = v; up(); } }));
  },

  /** The receiver chain in signal order, for one preamp placement. */
  stages(place) {
    const feed = { name: 'Feedline', gain: -this.feed, nf: this.feed };
    const lna = { name: 'Preamp', gain: this.pg, nf: this.pn };
    const radio = { name: 'Radio', gain: 0, nf: this.nf };
    return place === 'mast' ? [lna, feed, radio] : place === 'radio' ? [feed, lna, radio] : [feed, radio];
  },

  p() {
    const m = MODES[this.mode];
    return { f: 10 ** this.lf, bw: m.bw, snr: m.snr, env: this.env };
  },

  /** The floor for a chain noise figure and bandwidth, under whichever model is selected. */
  floorFor(nf, bw, f, env, model = this.model) {
    return model === 's' ? N.thermalNoise(bw, nf) : N.noiseFloor(f, bw, nf, env).dBm;
  },

  compute() {
    const p = this.p();
    this.fa = N.externalNoiseFigure(p.f, p.env);
    // all three arrangements every time: the two you did not choose are the comparison
    this.arr = PLACES.map(([place]) => {
      const c = N.chain(this.stages(place));
      const full = N.noiseFloor(p.f, p.bw, c.nf, p.env);
      const simple = N.thermalNoise(p.bw, c.nf);
      const floor = this.model === 's' ? simple : full.dBm;
      return { place, c, full, simple, floor, sens: floor + p.snr };
    });
    this.cur = this.arr.find((a) => a.place === this.pa);
    const nfSys = this.cur.c.nf;

    this.fs = logspace(1e5, 1e10, 320);
    this.curves = N.ENVIRONMENTS.map(([k, label]) => ({ k, label, ys: Array.from(this.fs, (f) => N.externalNoiseFigure(f, k)) }));
    this.totalCurve = Array.from(this.fs, (f) => N.noiseFloor(f, p.bw, nfSys, p.env).total);
    this.crossover = this.findCrossover(nfSys, p.env);

    this.bws = logspace(1, 2e8, 220);
    this.floorCurve = Array.from(this.bws, (b) => this.floorFor(nfSys, b, p.f, p.env));
    this.otherCurve = Array.from(this.bws, (b) => this.floorFor(nfSys, b, p.f, p.env, this.model === 's' ? 'f' : 's'));
    this.modePts = Object.entries(MODES).map(([k, m]) => {
      const fl = this.floorFor(nfSys, m.bw, p.f, p.env);
      return { k, name: m.name, bw: m.bw, snr: m.snr, floor: fl, sens: fl + m.snr };
    });
  },

  /**
   * The highest frequency where the external noise figure falls past the receiver's own: above it
   * the receiver is the noise. Found from the top down, because galactic noise on its own is not
   * monotonic (the ionosphere hides it below foF2), then refined by bisection in log f on the
   * falling stretch. Null when the receiver never wins inside the plotted range, or always does.
   */
  findCrossover(nfSys, env) {
    const g = (f) => N.externalNoiseFigure(f, env) - nfSys;
    const lfs = Array.from({ length: 501 }, (_, i) => 10 - (5 * i) / 500); // 10 GHz down to 100 kHz
    if (g(10 ** lfs[0]) >= 0) return null;
    const k = lfs.findIndex((lf) => g(10 ** lf) > 0);
    if (k < 0) return null;
    let lo = 10 ** lfs[k], hi = 10 ** lfs[k - 1];
    for (let i = 0; i < 60; i++) {
      const mid = Math.sqrt(lo * hi);
      if (g(mid) > 0) lo = mid; else hi = mid;
    }
    return Math.sqrt(lo * hi);
  },

  draw(id, P) {
    const p = this.p();
    if (id === 'curves') this.drawCurves(P, p);
    else if (id === 'chain') this.drawChain(P, p);
    else if (id === 'modes') this.drawModes(P, p);
  },

  /** Fa against frequency for all four environments, with the receiver's own figure across it. */
  drawCurves(P, p) {
    const nfSys = this.cur.c.nf;
    P.begin({ x: [1e5, 1e10], y: [-4, 96], xlog: true, xLabel: 'frequency', yLabel: 'dB above kT₀B', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
    for (const c of this.curves) {
      const sel = c.k === p.env;
      P.line(this.fs, c.ys, { color: ENV_COLOR(c.k), width: sel ? 2.2 : 1.1, alpha: sel ? 1 : 0.4, dash: sel ? null : [4, 3] });
    }
    P.hline(nfSys, { color: COLORS.ink, dash: [6, 4] });
    P.line(this.fs, this.totalCurve, { color: COLORS.ink2, width: 1.4, alpha: 0.75 });
    if (this.crossover) {
      P.vline(this.crossover, { color: COLORS.gray });
      // kept clear of the legend in the top-right corner, and turned round near the right edge
      const right = this.crossover > 3e7;
      P.text(this.crossover, 44, `${right ? '' : ' '}crossover ${fmtEng(this.crossover, 'Hz')}${right ? ' ' : ''}`, { align: right ? 'right' : 'left', color: COLORS.gray, bg: COLORS.labelBg });
    }
    P.vline(p.f, { color: COLORS.ink2, dash: [2, 3] });
    P.points([p.f], [this.fa], { color: ENV_COLOR(p.env), r: 5 });
    P.text(1.3e5, nfSys, `receiver ${nfSys.toFixed(1)} dB`, { align: 'left', dy: -9, color: COLORS.ink, bg: COLORS.labelBg });
    P.legend([
      ...N.ENVIRONMENTS.map(([k, label]) => ({ label, color: ENV_COLOR(k), dash: k === p.env ? null : [4, 3] })),
      { label: 'the two together', color: COLORS.ink2 },
    ], { corner: 'tr' });
  },

  /** Friis' formula as three bars: each stage's noise temperature as seen at the antenna. */
  drawChain(P, p) {
    const rows = this.arr;
    const maxT = Math.max(...rows.map((r) => r.c.tSys)) * 1.38;
    const colour = (name) => (name === 'Preamp' ? COLORS.green : name === 'Feedline' ? COLORS.orange : COLORS.blue);
    P.begin({ x: [0, maxT], y: [-0.7, rows.length - 0.3], xLabel: 'noise temperature at the antenna (K)', yLabel: '', yTicks: [], padLeft: 96 });
    rows.forEach((r, i) => {
      const y = rows.length - 1 - i, on = r.place === this.pa, a = on ? 0.85 : 0.22;
      let x = 0;
      for (const part of r.c.parts) {
        P.rect(x, y - 0.3, x + part.t, y + 0.3, { fill: colour(part.name), alpha: a });
        // label inside the bar only when the bar is actually wide enough for the words;
        // the legend carries the colours for the ones too narrow to take it
        const wide = (part.t / maxT) * (P.px.r - P.px.l);
        if (on && wide > 100) P.text(x + part.t / 2, y, `${part.name} ${Math.round(part.t)} K`, { align: 'center', color: COLORS.labelBg });
        x += part.t;
      }
      P.text(x + maxT * 0.012, y, `NF ${r.c.nf.toFixed(2)} dB · ${r.sens.toFixed(1)} dBm`, { align: 'left', color: on ? COLORS.ink : COLORS.ink2 });
    });
    P.legend([
      { label: 'Preamp', color: COLORS.green }, { label: 'Feedline', color: COLORS.orange }, { label: 'Radio', color: COLORS.blue },
    ], { corner: 'br' });
    P.end();
    rows.forEach((r, i) => P.text(0, rows.length - 1 - i, PLACES.find((q) => q[0] === r.place)[1], { align: 'right', dx: -8, color: r.place === this.pa ? COLORS.ink : COLORS.ink2 }));
  },

  /** The 10log10(B) floor, with every mode placed on it by the SNR it needs. */
  drawModes(P, p) {
    const lo = Math.min(...this.modePts.map((m) => m.sens), ...this.floorCurve) - 8;
    const hi = Math.max(...this.modePts.map((m) => m.sens), ...this.floorCurve) + 8;
    P.begin({ x: [1, 2e8], y: [lo, hi], xlog: true, xLabel: 'bandwidth', yLabel: 'dBm', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
    P.line(this.bws, this.otherCurve, { color: COLORS.faint, width: 1.4, dash: [5, 4] });
    P.line(this.bws, this.floorCurve, { color: COLORS.gray, width: 2 });
    for (const m of this.modePts) {
      const on = m.k === this.mode;
      P.segment(m.bw, m.floor, m.bw, m.sens, { color: on ? COLORS.ink2 : COLORS.faint2, width: on ? 1.6 : 1 });
      P.points([m.bw], [m.sens], { color: on ? COLORS.red : COLORS.blue, r: on ? 5.5 : 3 });
      if (on) P.text(m.bw, m.sens, ` ${m.name}: ${m.sens.toFixed(1)} dBm`, { align: m.bw > 2e5 ? 'right' : 'left', dy: -11, color: COLORS.red, bg: COLORS.labelBg });
    }
    P.legend([
      { label: this.model === 's' ? 'floor, kT₀B + NF' : 'floor, with external noise', color: COLORS.gray },
      { label: this.model === 's' ? 'with external noise' : 'kT₀B + NF alone', color: COLORS.faint, dash: [5, 4] },
      { label: 'what each mode needs', color: COLORS.blue, dot: true },
    ], { corner: 'tl' });
  },

  modelError() {
    const d = this.cur.full.dBm - this.cur.simple;
    return {
      label: 'Simple-model error',
      value: `${d.toFixed(1)} dB`,
      note: 'How much the data-sheet floor, kT₀B + NF, understates the noise once what arrives at the antenna is counted.',
    };
  },

  readouts() {
    const p = this.p(), c = this.cur, m = MODES[this.mode], out = [];
    const none = this.arr.find((a) => a.place === 'none');
    const mast = this.arr.find((a) => a.place === 'mast');
    const radio = this.arr.find((a) => a.place === 'radio');
    out.push(
      { label: 'External noise Fₐ', value: `${this.fa.toFixed(1)} dB`, note: `median for ${N.ENVIRONMENTS.find((e) => e[0] === p.env)[1].toLowerCase()} at ${fmtEng(p.f, 'Hz')}` },
      { label: 'System noise figure', value: `${c.c.nf.toFixed(2)} dB`, note: PLACE_NOTE[this.pa] },
      { label: '  as a temperature', value: `${Math.round(c.c.tSys)} K` },
      { label: 'Noise floor', value: `${c.floor.toFixed(1)} dBm`, note: `${fmtEng(p.bw, 'Hz')} bandwidth, at the antenna terminals — the Budget tab reports its own at the receiver’s input, past the feedline` },
      { label: '  set by', value: c.full.externalDominates ? `external noise (${this.fa.toFixed(0)} dB)` : `the receiver (${c.c.nf.toFixed(1)} dB)` },
      { label: 'Sensitivity', value: `${c.sens.toFixed(1)} dBm`, note: `the floor plus the ${m.snr > 0 ? '+' : ''}${m.snr} dB this mode needs` },
      { label: 'Crossover frequency', value: this.crossover ? fmtEng(this.crossover, 'Hz') : '—', note: 'above here the receiver’s own noise figure is the thing worth improving; below it, nothing in the receiver matters' },
      { label: 'Preamp: antenna vs radio', value: `${(radio.c.nf - mast.c.nf).toFixed(2)} dB`, note: 'how much lower the system noise figure is with the preamp at the antenna instead of at the radio' },
      { label: 'Preamp: antenna vs none', value: `${(none.c.nf - mast.c.nf).toFixed(2)} dB`, note: 'against the same chain with no preamp at all' },
    );
    if (p.f > N.P372_BAND[1]) {
      out.push({ warn: `P.372\u2019s man-made noise lines were fitted up to 250 MHz. Above that the lab extrapolates them and never lets the antenna temperature fall below 290 K (F\u2090 = 0 dB), since an antenna near the ground sees warm ground. A dish pointed at cold sky would be quieter than this; neither that nor the water-vapour noise above 10 GHz is modelled.` });
    }
    const span = p.f <= 30e6 ? presetSpan(p.f) : null;
    if (span && span.hi.fa > this.fa - 3) {
      out.push({ warn: `This floor leaves out atmospheric noise from lightning. At ${fmtEng(p.f, 'Hz')} its median runs from ${span.lo.fa.toFixed(0)} dB to ${span.hi.fa.toFixed(0)} dB across the Lightning tab\u2019s sites, seasons and hours, against ${this.fa.toFixed(0)} dB counted here. The Lightning tab has it.` });
    }
    if (c.full.externalDominates) {
      out.push({ warn: `At ${fmtEng(p.f, 'Hz')} the noise arriving at the antenna is ${(this.fa - c.c.nf).toFixed(0)} dB above the receiver’s own. Moving the preamp, or buying a quieter one, changes the floor by ${(radio.full.dBm - mast.full.dBm).toFixed(2)} dB — a better antenna or a quieter site is the only thing that helps here.` });
    }
    if (this.model === 's' && this.cur.full.dBm - this.cur.simple > 3) {
      out.push({ warn: `The simple model is ${(this.cur.full.dBm - this.cur.simple).toFixed(1)} dB optimistic at this frequency, so every range it predicts is too far.` });
    }
    if (this.pa === 'mast' && this.pg < this.feed) {
      out.push({ warn: 'A preamp with less gain than the feedline loss that follows it cannot lift the signal clear of what comes after. Give it more gain than the cable takes away.' });
    }
    return out;
  },

  status() {
    const p = this.p();
    return `${fmtEng(p.f, 'Hz')}, ${MODES[this.mode].name} · floor ${this.cur.floor.toFixed(1)} dBm · NF ${this.cur.c.nf.toFixed(2)} dB`;
  },

  getState() {
    return { no_f: this.lf, no_m: this.mode, no_e: this.env, no_nf: this.nf, no_fl: this.feed, no_pa: this.pa, no_pg: this.pg, no_pn: this.pn };
  },

  csv() {
    return toCsv({
      frequency_Hz: Array.from(this.fs),
      ...Object.fromEntries(this.curves.map((c) => [`Fa_${c.k}_dB`, c.ys])),
      total_dB: this.totalCurve,
      mode: this.modePts.map((m) => m.name),
      mode_bandwidth_Hz: this.modePts.map((m) => m.bw),
      mode_floor_dBm: this.modePts.map((m) => m.floor),
      mode_sensitivity_dBm: this.modePts.map((m) => m.sens),
    });
  },
};
