// Link budget — the master tab, and the one to open on.
//
// The waterfall is the hero: every term in the budget as a bar that starts where the last one
// ended, falling from the transmitter's power to what arrives at the receiver, with the noise
// floor and sensitivity drawn underneath and the margin as the gap between them. The second
// card turns the same budget into range: where the received-power curve crosses the sensitivity
// line is how far this link reaches.
//
// The Signal card exists so that two numbers entering the budget — the bandwidth and the SNR the
// mode needs — come from somewhere the student can see, rather than arriving as constants.

import * as LB from '../../core/linkbudget.js';
import * as N from '../../core/noise.js';
import * as W from '../../core/waveforms.js';
import { modeClip } from '../../core/audio.js';
import { SYSTEMS, MODES, byId } from '../../core/systems.js';
import { presetSpan } from '../../core/atmospheric.js';
import { nearField } from '../../core/pathloss.js';
import { logspace } from '../../core/num.js';
import { sampleRate } from '../audio.js';
import { slider, select, el } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const fmtDist = (m) => (m >= 1e3 ? `${+(m / 1e3).toPrecision(3)} km` : `${+m.toPrecision(3)} m`);

export default {
  id: 'budget',
  group: 'Link',
  prefix: 'bu', // URL keys: bu_*
  title: 'The link budget',
  short: 'Budget',
  lead: 'Everything that happens to a signal between one antenna and the other, added up in decibels. Every other tab in this lab explains one of these terms.',
  cards: [
    { id: 'signal', title: 'The signal', kind: 'html' },
    { id: 'fall', title: 'The budget, term by term', span: 2, aspect: 3.4 },
    { id: 'range', title: 'What arrives, against distance', span: 2, aspect: 3.4 },
  ],
  tryThis: [
    'Double the distance: how many dB did you lose? Now put the distance back and double the frequency instead. Same answer — why?',
    'Add a dB of feedline loss at the transmitter: the margin drops by exactly a dB, on every preset. Now add it at the receiver instead. On AM broadcast it costs nothing at all, on Wi-Fi it costs the full dB. What is different about those two links?',
    'A LoRa node has 14 dBm and needs −20 dB SNR in 125 kHz. What is the most path loss it can stand? Compare with Wi-Fi.',
    'Switch LoRa from SF12 to SF7. The power did not change — what did, and how much range did it cost?',
    'Set the Wi-Fi preset, then change only the mode from BPSK 1/2 to 64-QAM 5/6. The bandwidth is the same 20 MHz: how much sensitivity did the faster rate cost, and how much range?',
    'Every preset closes at its own distance. Take the one with the least margin and push the distance out until the link fails. How far did it get, and what is the cheapest single change that closes it again?',
  ],

  init(shell, st) {
    const ids = SYSTEMS.map((s) => s.id);
    this.sys = getStr(st, 'bu_sys', 'lora', ids);
    const d = byId(this.sys);
    this.power = getNum(st, 'bu_p', d.power, -30, 90);
    this.lineTx = getNum(st, 'bu_lt', d.lineTx, 0, 10);
    this.gTx = getNum(st, 'bu_gt', d.gTx, -30, 40);
    this.gRx = getNum(st, 'bu_gr', d.gRx, -30, 40);
    this.lineRx = getNum(st, 'bu_lr', d.lineRx, 0, 10);
    this.misc = getNum(st, 'bu_mi', 0, 0, 60);
    this.lf = getNum(st, 'bu_f', Math.log10(d.f), 5, 10.5);
    this.ld = getNum(st, 'bu_d', Math.log10(d.d), 0, 7.5);
    this.mode = getStr(st, 'bu_m', d.mode, Object.keys(MODES));
    this.nf = getNum(st, 'bu_nf', d.nf, 0, 20);
    this.env = getStr(st, 'bu_e', 'quiet', N.ENVIRONMENTS.map((e) => e[0]));
    this.fade = getNum(st, 'bu_fm', 10, 0, 40);
    const c = shell.controlsEl, up = () => shell.update();
    // A preset changes almost every control at once, so the panel is rebuilt from the new values
    // rather than patched one slider at a time: otherwise the sliders keep showing the old preset
    // while the readouts show the new one.
    c.append(select('System', SYSTEMS.map((s) => [s.id, s.name]), this.sys, (v) => { this.preset(v); shell.reload(); }));
    this.note = el('p', { class: 'hint', text: byId(this.sys).note });
    c.append(this.note);
    c.append(select('Mode', Object.entries(MODES).map(([k, m]) => [k, m.name]), this.mode, (v) => { this.mode = v; up(); }));
    c.append(slider('Transmitter power', this.power, { min: -30, max: 90, step: 1, fmt: (v) => `${(+v).toFixed(0)} dBm  (${fmtEng(10 ** (v / 10) / 1000, 'W')})`, onInput: (v) => { this.power = v; up(); } }));
    c.append(slider('Frequency', this.lf, { min: 5, max: 10.5, step: 0.01, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); } }));
    c.append(slider('Distance', this.ld, { min: 0, max: 7.5, step: 0.01, fmt: (v) => fmtDist(10 ** v), onInput: (v) => { this.ld = v; up(); }, hint: 'Both sliders are logarithmic: 100 kHz to 30 GHz, 1 m to 30 000 km.' }));
    c.append(slider('Antenna gain, transmitter', this.gTx, { min: -30, max: 40, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dBi`, onInput: (v) => { this.gTx = v; up(); } }));
    c.append(slider('Antenna gain, receiver', this.gRx, { min: -30, max: 40, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dBi`, onInput: (v) => { this.gRx = v; up(); } }));
    c.append(slider('Feedline loss, transmitter', this.lineTx, { min: 0, max: 10, step: 0.1, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.lineTx = v; up(); } }));
    c.append(slider('Feedline loss, receiver', this.lineRx, { min: 0, max: 10, step: 0.1, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.lineRx = v; up(); }, hint: 'It attenuates the external noise along with the signal, so where the noise comes from outside it costs almost nothing — and where the receiver is the noise, it costs its full value.' }));
    c.append(slider('Other losses', this.misc, { min: 0, max: 60, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.misc = v; up(); }, hint: 'Walls, trees, rain, a body in the way: everything the Path tabs will explain.' }));
    c.append(slider('Receiver noise figure', this.nf, { min: 0, max: 20, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.nf = v; up(); } }));
    c.append(select('Noise environment', N.ENVIRONMENTS, this.env, (v) => { this.env = v; up(); }));
    c.append(slider('Fade margin required', this.fade, { min: 0, max: 40, step: 1, fmt: (v) => `${(+v).toFixed(0)} dB`, onInput: (v) => { this.fade = v; up(); }, hint: 'How much slack the path’s fading demands. The Fading tab works out how much you need.' }));
  },

  preset(id) {
    const d = byId(id);
    this.sys = id;
    Object.assign(this, { power: d.power, lineTx: d.lineTx, gTx: d.gTx, gRx: d.gRx, lineRx: d.lineRx, mode: d.mode, nf: d.nf, misc: 0 });
    this.lf = Math.log10(d.f); this.ld = Math.log10(d.d);
  },

  p() {
    const m = MODES[this.mode];
    return {
      power: this.power, lineTx: this.lineTx, gTx: this.gTx, gRx: this.gRx, lineRx: this.lineRx,
      misc: this.misc, f: 10 ** this.lf, d: 10 ** this.ld, bw: m.bw, nf: this.nf, snr: m.snr,
      env: this.env, margin: this.fade,
    };
  },

  compute() {
    const p = this.p();
    this.b = LB.budget(p);
    this.maxRange = LB.maxRange(p);
    // the sweep runs past where the link gives out, so the reach is always on screen
    this.ds = Array.from(logspace(1, Math.max(10 * p.d, 2 * this.maxRange, 1e3), 400));
    this.prx = LB.sweep(p, this.ds);
    this.tr = W.traces(this.mode);
  },

  draw(id, P) {
    const b = this.b, p = this.p();
    if (id === 'signal') return this.drawSignal(P);
    if (id === 'fall') {
      const lo = Math.min(b.sensitivity, b.floor.dBm, b.prx) - 14, hi = Math.max(p.power, b.eirp, 0) + 10;
      const n = b.segs.length;
      P.begin({ x: [-0.6, n - 0.2], y: [lo, hi], xLabel: '', yLabel: 'dBm', xTicks: [] });
      P.hline(b.floor.dBm, { color: COLORS.gray });
      P.hline(b.sensitivity, { color: COLORS.red });
      // the margin: the gap between what arrives and what it has to beat
      if (b.prx > b.sensitivity) {
        P.rect(n - 1.5, b.sensitivity, n - 0.25, b.prx, { fill: COLORS.green, alpha: 0.14 });
        P.text(n - 0.3, (b.prx + b.sensitivity) / 2, `margin\n${b.margin.toFixed(1)} dB`.replace('\n', ' '), { align: 'right', color: COLORS.green });
      }
      // the staircase the eye follows, drawn before the bars so they sit on top of it
      const stair = [], sy = [];
      b.segs.forEach((s2, i) => { stair.push(i - 0.38, i + 0.38); sy.push(s2.to, s2.to); });
      P.line(stair, sy, { color: COLORS.faint, width: 1.4, dash: [3, 3] });
      b.segs.forEach((s2, i) => {
        const col = s2.kind === 'gain' ? COLORS.green : s2.kind === 'path' ? COLORS.red : s2.kind === 'start' ? COLORS.blue : COLORS.orange;
        const a = Math.min(s2.from, s2.to), z = Math.max(s2.from, s2.to);
        if (s2.kind === 'start') P.rect(i - 0.38, lo, i + 0.38, s2.to, { fill: col, alpha: 0.35 });
        else if (Math.abs(s2.delta) < 1e-9) P.segment(i - 0.38, s2.to, i + 0.38, s2.to, { color: COLORS.faint2, width: 2 });
        else P.rect(i - 0.38, a, i + 0.38, z, { fill: col, alpha: 0.8 });
        // every bar labelled with what it did, above a loss and below a gain so nothing collides
        if (i > 0) P.segment(i - 1 + 0.38, s2.from, i - 0.38, s2.from, { color: COLORS.faint2, dash: [2, 3] });
        const lbl = `${s2.delta > 0 ? '+' : ''}${s2.delta.toFixed(1)}`;
        if (s2.kind !== 'start') P.text(i, s2.delta >= 0 ? z : a, lbl, { align: 'center', dy: s2.delta >= 0 ? -9 : 12, color: COLORS.ink2 });
      });
      P.points([n - 1], [b.prx], { color: COLORS.ink, r: 4.5 });
      P.text(0, p.power, `${p.power.toFixed(0)} dBm`, { align: 'center', dy: 12, color: COLORS.blue });
      P.text(n - 1.45, b.prx, `${b.prx.toFixed(1)} dBm arrives`, { align: 'right', dy: -10, color: COLORS.ink, bg: COLORS.labelBg });
      P.text(-0.5, b.floor.dBm, `noise floor ${b.floor.dBm.toFixed(1)}`, { align: 'left', dy: -9, color: COLORS.gray, bg: COLORS.labelBg });
      P.text(-0.5, b.sensitivity, `sensitivity ${b.sensitivity.toFixed(1)}`, { align: 'left', dy: 11, color: COLORS.red, bg: COLORS.labelBg });
      P.end();
      b.segs.forEach((s2, i) => P.text(i, lo, s2.label, { align: 'center', dy: 13, color: COLORS.ink2 }));
    } else if (id === 'range') {
      const lo = Math.min(b.sensitivity, ...this.prx) - 10, hi = Math.max(...this.prx) + 5;
      P.begin({ x: [this.ds[0], this.ds[this.ds.length - 1]], y: [Math.max(lo, -200), hi], xlog: true, xLabel: 'distance', yLabel: 'received power (dBm)', xFmt: (v) => fmtDist(v).replace(' ', '') });
      P.band(this.ds[0], Math.max(this.maxRange, this.ds[0]), { fill: COLORS.okBand });
      P.hline(b.sensitivity, { color: COLORS.red });
      P.hline(b.sensitivity + this.fade, { color: COLORS.orange, dash: [5, 4] });
      P.line(this.ds, this.prx, { color: COLORS.blue, width: 2.2 });
      P.points([p.d], [b.prx], { color: COLORS.ink, r: 5 });
      if (this.maxRange > this.ds[0]) {
        P.vline(this.maxRange, { color: COLORS.green });
        P.text(this.maxRange, Math.max(lo, -200), `reaches ${fmtDist(this.maxRange)}`, { align: 'right', dy: -10, color: COLORS.green, bg: COLORS.labelBg });
      }
      P.legend([{ label: 'received power', color: COLORS.blue }, { label: 'sensitivity', color: COLORS.red }, { label: `+ ${this.fade} dB fade margin`, color: COLORS.orange, dash: [5, 4] }, { label: 'this distance', color: COLORS.ink, dot: true }], { corner: 'tr' });
    }
  },

  /** The Signal card: message, carrier, what goes on the air, and the two numbers it hands the budget. */
  drawSignal(box) {
    const m = MODES[this.mode], tr = this.tr;
    if (box.dataset.mode !== this.mode) {
      box.dataset.mode = this.mode;
      box.replaceChildren();
      const wrap = el('div', { class: 'signal' });
      const names = tr.rows;
      for (const [j, key] of ['message', 'carrier', 'air'].entries()) {
        const label = names[j];
        const row = el('div', { class: 'signal-row' }, el('span', { class: 'signal-label', text: label }));
        const cv = el('canvas', { class: 'signal-canvas', width: 520, height: 38, role: 'img', 'aria-label': `${label}: ${m.name}` });
        row.append(cv); wrap.append(row);
        box['c_' + key] = cv;
      }
      wrap.append(el('p', { class: 'signal-props' },
        el('b', { text: `${fmtEng(m.bw, 'Hz')} wide` }), el('span', { text: ' · needs ' }),
        el('b', { text: `${m.snr > 0 ? '+' : ''}${m.snr} dB SNR` }), el('span', { text: ` · ${m.note}` })));
      wrap.append(el('p', { class: 'hint', text: W.WHY[this.mode] ?? '' }));
      wrap.append(el('p', { class: 'hint', text: 'Drawn far slower than the real thing so the cycles are visible.' }));
      box.append(wrap);
    }
    for (const [key, data] of [['message', tr.message], ['carrier', tr.carrier], ['air', tr.air]]) {
      const cv = box['c_' + key], ctx = cv.getContext('2d'), dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth || 520, h = 38;
      if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.strokeStyle = key === 'air' ? COLORS.blue : key === 'message' ? COLORS.orange : COLORS.faint;
      ctx.lineWidth = key === 'air' ? 1.6 : 1.2;
      ctx.beginPath();
      if (key === 'air' && tr.airKind === 'spectrum') {
        for (const s of tr.subcarriers) {
          const x = w / 2 + (s.f / 30) * (w / 2 - 6);
          ctx.moveTo(x, h - 3); ctx.lineTo(x, h - 3 - s.a * (h - 8));
        }
      } else {
        for (let i = 0; i < data.length; i++) {
          const x = (i / (data.length - 1)) * w, y = h / 2 - data[i] * (h / 2 - 3);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }
  },

  get listen() {
    const m = this.mode;
    const out = [{ label: `${MODES[m].name}, in the audio band`, make: () => modeClip(m, sampleRate()) }];
    if (m === 'ssb') out.push({ label: 'The same, tuned 70 Hz off', make: () => modeClip('ssb-off', sampleRate()) });
    return out;
  },
  listenNote: 'Moved into the audio band: a 440 Hz carrier with a 4 Hz message, so AM is a tremolo and FM a vibrato at a speed the ear can follow.',

  readouts() {
    const b = this.b, p = this.p(), m = MODES[this.mode], out = [];
    out.push(
      { label: 'EIRP', value: `${b.eirp.toFixed(1)} dBm`, note: 'power − feedline + antenna gain' },
      { label: 'Free-space path loss', value: `${b.pathLoss.toFixed(1)} dB` },
      { label: 'Received power', value: `${b.prx.toFixed(1)} dBm` },
      { label: 'Noise floor', value: `${b.floor.dBm.toFixed(1)} dBm`, note: `${fmtEng(m.bw, 'Hz')} bandwidth, at the receiver’s input` },
      { label: 'System noise figure', value: `${b.nfSystem.toFixed(1)} dB`, note: 'the receiver plus its feedline, referred to the antenna terminals' },
      { label: '  set by', value: b.floor.externalDominates ? `external noise (Fₐ ${b.floor.fa.toFixed(0)} dB)` : `the receiver (${b.nfReceiver.toFixed(1)} dB)` },
      { label: 'Sensitivity', value: `${b.sensitivity.toFixed(1)} dBm`, note: 'the noise floor plus the SNR this mode needs' },
      { label: 'SNR at the receiver', value: `${b.snr.toFixed(1)} dB` },
      { label: 'Margin over sensitivity', value: `${b.margin.toFixed(1)} dB` },
      { label: 'Most path loss it can stand', value: `${b.maxPathLoss.toFixed(1)} dB`, note: `including the ${this.fade} dB fade margin` },
      { label: 'Free-space range at that margin', value: this.maxRange > 0 ? fmtDist(this.maxRange) : '—' },
    );
    if (!b.closes) out.push({ warn: `The link does not close: it is ${(this.fade - b.margin).toFixed(1)} dB short of sensitivity plus the fade margin.` });
    else if (b.margin < this.fade + 3) out.push({ warn: 'Only just closing. A passing truck or a wet tree would take it down.' });
    const span = p.f <= 30e6 ? presetSpan(p.f) : null;
    if (span && span.hi.fa > b.floor.fa - 3) out.push({ warn: `The noise floor here has no atmospheric noise in it. At ${fmtEng(p.f, 'Hz')} lightning\u2019s median runs from ${span.lo.fa.toFixed(0)} to ${span.hi.fa.toFixed(0)} dB above kT\u2080B across the Lightning tab\u2019s sites and hours, against ${b.floor.fa.toFixed(0)} dB counted here: at the loudest of those this margin would be about ${Math.max(0, 10 * Math.log10(10 ** (span.hi.fa / 10) + 10 ** (b.floor.fa / 10)) - b.floor.fa).toFixed(0)} dB lower, and lower again in its noisiest hours.` });
    if (b.floor.externalDominates && this.nf > 3) out.push({ warn: `At ${fmtEng(p.f, 'Hz')} the noise arriving at the antenna is ${(b.floor.fa - this.nf).toFixed(0)} dB above the receiver’s own. A better receiver would change nothing here — and neither would a better feedline, since it takes the signal and the noise down together.` });
    if (p.d < nearField(p.f)) out.push({ warn: `At ${fmtEng(p.f, 'Hz')} the near field reaches out to ${fmtDist(nearField(p.f))}, and this link is shorter than that. Free-space loss is not defined here \u2014 the figure above is the formula evaluated outside its domain.` });
    if (this.ld > 5.2) out.push({ warn: 'Past the radio horizon, free-space loss is the wrong model: nothing goes that far in a straight line. The Terrain and Skywave tabs take it from here.' });
    return out;
  },

  status() {
    const p = this.p();
    return `${byId(this.sys).name}, ${MODES[this.mode].name}, ${fmtEng(p.f, 'Hz')} over ${fmtDist(p.d)} · margin ${this.b.margin.toFixed(1)} dB`;
  },

  getState() {
    return { bu_sys: this.sys, bu_p: this.power, bu_lt: this.lineTx, bu_gt: this.gTx, bu_gr: this.gRx, bu_lr: this.lineRx, bu_mi: this.misc, bu_f: this.lf, bu_d: this.ld, bu_m: this.mode, bu_nf: this.nf, bu_e: this.env, bu_fm: this.fade };
  },

  csv() {
    return toCsv({
      term: this.b.segs.map((s) => s.label), from_dBm: this.b.segs.map((s) => s.from), to_dBm: this.b.segs.map((s) => s.to),
      distance_m: this.ds, received_dBm: this.prx,
    });
  },
};
