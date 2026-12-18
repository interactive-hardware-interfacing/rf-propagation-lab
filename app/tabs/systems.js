// Systems — the whole lab, applied six times, side by side.
//
// The point of the tab is one number: the spread in reach between an AM broadcast station and a
// Wi-Fi access point is nearly five decades, and every term that produces it is a term the
// student has already turned a knob on. Nothing new is computed here. It is the same cascade from the
// Budget tab, the same noise floor from the Noise tab, the same propagation models from the Path
// tabs, run over the preset table and laid out so the comparisons are forced.
//
// The third card started out as bandwidth against the path loss a link can afford, on the
// assumption that everything would sit on one downward trend. It does not: EIRP varies by 60 dB
// across these six, which swamps the bandwidth term completely. What *is* lawful is sensitivity
// against bandwidth, so the card draws the thermal floor kT₀B and stems each system up to where
// it actually hears — and the size of each stem is the interesting part, because for the two
// low-frequency systems it is mostly external noise rather than anything in the receiver.

import * as LB from '../../core/linkbudget.js';
import * as N from '../../core/noise.js';
import * as GR from '../../core/ground.js';
import { rangeForLoss, nearField, C } from '../../core/pathloss.js';
import { horizonDistance, EARTH_R } from '../../core/terrain.js';
import { SYSTEMS, MODES } from '../../core/systems.js';
import { slider, select, el } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const km = (m) => (m >= 1e6 ? `${+(m / 1e3).toPrecision(3)} km` : m >= 1e3 ? `${+(m / 1e3).toPrecision(3)} km` : `${+m.toPrecision(3)} m`);
const MODELS = [['free', 'Free space'], ['tworay', 'Two-ray, dual slope'], ['clutter', 'Clutter exponent']];

export default {
  id: 'systems',
  group: 'Systems',
  prefix: 'sy', // URL keys: sy_*
  title: 'Six radios, one equation',
  short: 'Systems',
  lead: 'The same link budget filled in for every system in the lab. Nearly five decades separate the shortest reach from the longest — and every term that produces that spread is one you have already turned a knob on.',
  cards: [
    { id: 'table', title: 'Every budget, term by term', kind: 'html', span: 2 },
    { id: 'reach', title: 'How far each one gets', span: 2, aspect: 3.4 },
    { id: 'trade', title: 'Why each one hears what it hears', span: 2, aspect: 3.0 },
  ],
  tryThis: [
    'LoRa and Wi-Fi transmit within 6 dB of each other. Compare their reach, then compare their bandwidths, and say which of those two facts explains the other.',
    'AM broadcast runs 50 kW into an antenna with no gain, to a receiver with −20 dBi, and its budget still reaches over ten thousand kilometres in free space. Ham HF gets further on a tiny fraction of the power. Which terms decide that order, and why is free space the wrong model for both?',
    'Switch the model from free space to a clutter exponent of 3.5. Which systems lose the most reach, and why is it not the ones with the smallest budgets?',
    'Put the fade margin up to 20 dB. Every reach shrinks — but not by the same factor. What decides how much a system loses?',
    'On the third card, two systems sit far above the thermal floor for their bandwidth. Both are below 100 MHz. What is holding their sensitivity up, and which tab explains it?',
    'Design a seventh row: pick a bandwidth and a reach you want, and work backwards to the power and sensitivity it would need. Is it legal?',
  ],

  init(shell, st) {
    this.model = getStr(st, 'sy_m', 'free', MODELS.map((m) => m[0]));
    this.n = getNum(st, 'sy_n', 3.0, 2, 4.5);
    this.fade = getNum(st, 'sy_fm', 10, 0, 40);
    this.env = getStr(st, 'sy_e', 'quiet', N.ENVIRONMENTS.map((e) => e[0]));
    this.ht = getNum(st, 'sy_ht', 30, 1, 300);
    this.hr = getNum(st, 'sy_hr', 2, 0.5, 50);
    const c = shell.controlsEl, up = () => shell.update();
    c.append(select('Propagation model', MODELS, this.model, (v) => { this.model = v; up(); }));
    c.append(slider('Clutter exponent', this.n, { min: 2, max: 4.5, step: 0.05, fmt: (v) => `n = ${(+v).toFixed(2)}`, onInput: (v) => { this.n = v; up(); }, hint: 'Used by the clutter model. The Ground tab fits 2.4 to 3.8 for real places.' }));
    c.append(slider('Fade margin', this.fade, { min: 0, max: 40, step: 1, fmt: (v) => `${(+v).toFixed(0)} dB`, onInput: (v) => { this.fade = v; up(); }, hint: 'Taken off every budget before the reach is worked out. The Fading tab says what it should be.' }));
    c.append(select('Noise environment', N.ENVIRONMENTS, this.env, (v) => { this.env = v; up(); }));
    c.append(slider('Transmitter height', this.ht, { min: 1, max: 300, step: 1, fmt: (v) => `${(+v).toFixed(0)} m`, onInput: (v) => { this.ht = v; up(); }, hint: 'Used by the two-ray model only.' }));
    c.append(slider('Receiver height', this.hr, { min: 0.5, max: 50, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} m`, onInput: (v) => { this.hr = v; up(); }, hint: 'Used by the two-ray model only.' }));
  },

  /**
   * How far a budget of `allowed` dB reaches at frequency f, under the selected model. The
   * inversions live in core/ground.js, where the bench and the mutation harness can reach them.
   */
  reachFor(allowed, f) {
    if (this.model === 'clutter') return GR.logDistanceReach(allowed, f, this.n);
    if (this.model === 'tworay') return GR.dualSlopeReach(allowed, f, this.ht, this.hr);
    return allowed > 0 ? rangeForLoss(allowed, f) : 0;
  },

  compute() {
    this.rows = SYSTEMS.map((s) => {
      const m = MODES[s.mode];
      const p = {
        power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0,
        f: s.f, d: s.d, bw: m.bw, nf: s.nf, snr: m.snr, env: this.env, margin: this.fade,
      };
      const b = LB.budget(p);
      return { s, m, b, reach: this.reachFor(b.maxPathLoss, s.f), freeReach: rangeForLoss(b.maxPathLoss, s.f) };
    });
    this.maxReach = Math.max(...this.rows.map((r) => r.reach), 1);
    this.minReach = Math.min(...this.rows.filter((r) => r.reach > 0).map((r) => r.reach), this.maxReach);
    this.decades = Math.log10(this.maxReach / Math.max(this.minReach, 1e-9));
  },

  draw(id, P) {
    if (id === 'table') return this.drawTable(P);
    if (id === 'reach') return this.drawReach(P);
    if (id === 'trade') return this.drawTrade(P);
  },

  /** The table is the deliverable: everything, for everything, in one place. */
  drawTable(box) {
    const head = ['System', 'Frequency', 'Mode', 'Bandwidth', 'EIRP', 'Sensitivity', 'Can afford', 'Reach'];
    const body = this.rows.map((r) => [
      r.s.name,
      fmtEng(r.s.f, 'Hz'),
      r.m.name.split(',')[0],
      fmtEng(r.m.bw, 'Hz'),
      `${r.b.eirp.toFixed(0)} dBm`,
      `${r.b.sensitivity.toFixed(0)} dBm`,
      `${r.b.maxPathLoss.toFixed(0)} dB`,
      km(r.reach),
    ]);
    box.replaceChildren(el('div', { class: 'table-wrap' },
      el('table', { class: 'sys-table' },
        el('thead', {}, el('tr', {}, ...head.map((h, i) => el('th', { text: h, class: i ? 'num' : '' })))),
        el('tbody', {}, ...body.map((cells) => el('tr', {}, ...cells.map((v, i) => el('td', { text: v, class: i ? 'num' : '' }))))))),
    el('p', { class: 'hint', text: 'Powers and limits are teaching presets, not the regulations. Sensitivity is computed from bandwidth, noise figure and the SNR the mode needs — no data-sheet figure is stored anywhere in this lab.' }),
    // each preset names its region, the year it was checked and its source; the text used to
    // say these were on the About page, where they never were
    el('details', { class: 'sys-sources' }, el('summary', { text: 'Where each row’s numbers come from' }),
      el('ul', {}, ...this.rows.map((r) => el('li', { text: `${r.s.name}: ${r.s.source} (${r.s.region.toUpperCase()}, checked ${r.s.checked})` })))));
  },

  drawReach(P) {
    const n = this.rows.length;
    const lo = Math.max(1, this.minReach / 4), hi = this.maxReach * 8; // room for the longest bar's label
    P.begin({ x: [lo, hi], y: [-0.7, n - 0.3], xlog: true, xLabel: 'reach', yLabel: '', yTicks: [], padLeft: 128, xFmt: (v) => km(v).replace(' ', '') });
    this.rows.forEach((r, i) => {
      const y = n - 1 - i;
      P.rect(lo, y - 0.3, Math.max(r.reach, lo), y + 0.3, { fill: COLORS.blue, alpha: 0.7 });
      if (this.model !== 'free') P.segment(r.freeReach, y - 0.34, r.freeReach, y + 0.34, { color: COLORS.ink2, width: 2 });
      P.text(Math.max(r.reach, lo), y, ` ${km(r.reach)}`, { align: 'left', color: COLORS.ink });
    });
    P.end();
    this.rows.forEach((r, i) => P.text(lo, n - 1 - i, r.s.name, { align: 'right', dx: -8, color: COLORS.ink2 }));
  },

  drawTrade(P) {
    const bws = this.rows.map((r) => r.m.bw), sens = this.rows.map((r) => r.b.sensitivity);
    const floor = (b) => N.thermalNoise(b, 0);
    P.begin({ x: [100, 1e8], y: [Math.min(...sens, floor(100)) - 10, Math.max(...sens) + 14], xlog: true, xLabel: 'bandwidth', yLabel: 'sensitivity (dBm)', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
    // kT0B with no noise figure and no SNR required: the best any receiver could ever do
    P.line([100, 1e8], [floor(100), floor(1e8)], { color: COLORS.gray, width: 1.8 });
    this.rows.forEach((r, i) => {
      P.segment(bws[i], floor(bws[i]), bws[i], sens[i], { color: COLORS.faint2, width: 1.4 });
      P.points([bws[i]], [sens[i]], { color: COLORS.blue, r: 5.5 });
      // LoRa hears below the thermal floor, so the gap is signed; and the labels alternate
      // above and below the point, because six of them on one plot otherwise collide
      const gap = sens[i] - floor(bws[i]);
      P.text(bws[i], sens[i], ` ${r.s.name} ${gap >= 0 ? '+' : '\u2212'}${Math.abs(gap).toFixed(0)} dB `, { align: bws[i] > 1e5 ? 'right' : 'left', dy: i % 2 ? 16 : -13, color: COLORS.ink, bg: COLORS.labelBg });
    });
    P.legend([
      { label: 'kT\u2080B: the thermal floor, 10 dB per decade', color: COLORS.gray },
      { label: 'where each one actually hears', color: COLORS.blue, dot: true },
    ], { corner: 'bl' });
  },

  readouts() {
    const out = [];
    const sorted = [...this.rows].sort((a, b) => b.reach - a.reach);
    const best = sorted[0], worst = sorted[sorted.length - 1];
    out.push(
      { label: 'Furthest', value: `${best.s.name}`, note: km(best.reach) },
      { label: 'Shortest', value: `${worst.s.name}`, note: km(worst.reach) },
      { label: 'Spread', value: `${this.decades.toFixed(1)} decades`, note: `${(this.maxReach / Math.max(this.minReach, 1e-9)).toPrecision(3)}× between them` },
      { label: 'Widest budget', value: `${Math.max(...this.rows.map((r) => r.b.maxPathLoss)).toFixed(0)} dB`, note: 'the most path loss any of these can stand' },
      { label: 'Narrowest', value: `${Math.min(...this.rows.map((r) => r.b.maxPathLoss)).toFixed(0)} dB` },
    );
    const lora = this.rows.find((r) => r.s.id === 'lora'), wifi = this.rows.find((r) => r.s.id === 'wifi');
    if (lora && wifi) {
      out.push(
        { label: 'LoRa over Wi-Fi: power', value: `${(lora.b.eirp - wifi.b.eirp).toFixed(1)} dB`, note: 'almost nothing in it' },
        { label: '… sensitivity', value: `${(wifi.b.sensitivity - lora.b.sensitivity).toFixed(1)} dB`, note: 'this is where the difference actually lives' },
        { label: '… reach', value: `${(lora.reach / Math.max(wifi.reach, 1e-9)).toPrecision(3)}×` },
      );
    }
    // a reach is only meaningful out to the horizon, and the free-space model has no idea
    const horizon = horizonDistance(this.ht) + horizonDistance(this.hr);
    const beyond = this.rows.filter((r) => r.reach > horizon);
    if (beyond.length) {
      out.push({ warn: `${beyond.length} of these ${beyond.length === 1 ? 'reaches' : 'reach'} past the radio horizon for the heights set (${km(horizon)}). Beyond it nothing travels in a straight line, and these models have no idea: the Terrain tab takes over, and above the horizon the Skywave tab will.` });
    }
    const silly = this.rows.filter((r) => r.reach > Math.PI * EARTH_R);
    if (silly.length) {
      out.push({ warn: `${silly.map((r) => r.s.name).join(' and ')} ${silly.length === 1 ? 'reaches' : 'reach'} further than the far side of the Earth. Extrapolating free space that far is arithmetic, not propagation.` });
    }
    if (this.model === 'tworay') {
      const lost = this.rows.filter((r) => GR.breakpoint(this.ht, this.hr, C / r.s.f) < nearField(r.s.f));
      if (lost.length) out.push({ warn: `For ${lost.map((r) => r.s.name).join(' and ')} the two-ray breakpoint falls inside the near field, so the 40 dB/decade slope is anchored at \u03bb/2\u03c0 instead. Over real ground at these frequencies the signal travels as a ground wave, which neither model here describes.` });
    }
    if (this.model === 'free') {
      out.push({ warn: 'Free space is the optimistic bound, not a prediction. Switch the model to see what the ground does to these numbers — the long paths suffer most.' });
    }
    // (the ham HF row used to get a warning of its own here; the two quantitative ones above
    // now say the same thing with numbers attached)
    return out;
  },

  status() {
    return `${this.rows.length} systems, ${MODELS.find((m) => m[0] === this.model)[1].toLowerCase()}, ${this.fade} dB fade margin · ${this.decades.toFixed(1)} decades of spread`;
  },

  getState() {
    return { sy_m: this.model, sy_n: this.n, sy_fm: this.fade, sy_e: this.env, sy_ht: this.ht, sy_hr: this.hr };
  },

  csv() {
    return toCsv({
      system: this.rows.map((r) => r.s.name),
      frequency_Hz: this.rows.map((r) => r.s.f),
      mode: this.rows.map((r) => r.m.name),
      bandwidth_Hz: this.rows.map((r) => r.m.bw),
      eirp_dBm: this.rows.map((r) => r.b.eirp),
      sensitivity_dBm: this.rows.map((r) => r.b.sensitivity),
      max_path_loss_dB: this.rows.map((r) => r.b.maxPathLoss),
      reach_m: this.rows.map((r) => r.reach),
    });
  },
};
