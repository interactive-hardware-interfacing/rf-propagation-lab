// Atmospheric noise — the noise of the world's thunderstorms, which the ionosphere carries
// thousands of kilometres below 30 MHz.
//
// The Noise tab's external noise is man-made plus galactic, and its readouts say that below
// about 10 MHz that leaves out the largest term. This tab is that term. Three cards:
//
//   1. Noise against frequency, at one site, season and time of day: the atmospheric median with
//      the band it stays inside 80 % of the hours, against man-made and galactic noise and the
//      receiver's own noise figure.
//   2. Through the day: the same median at the chosen frequency for all six 4-hour blocks and all
//      four seasons. Night against day is usually the biggest swing on the tab.
//   3. Around the world: the seven preset sites side by side, at the chosen frequency, season and
//      hour.
//
// The numbers are ITU-R P.372's, through core/atmospheric.js. Each time block is shown as P.372's
// own figures show it, without the hour-by-hour interpolation the ITU software adds.

import * as A from '../../core/atmospheric.js';
import * as N from '../../core/noise.js';
import { MODES } from '../../core/systems.js';
import { logspace } from '../../core/num.js';
import { slider, select, segmented, el } from '../ui.js';
import { getNum, getStr, toCsv } from '../state.js';
import { COLORS, fmtEng } from '../plot.js';

const dbSum = (...xs) => 10 * Math.log10(xs.reduce((s, x) => s + 10 ** (x / 10), 0));
const BLOCK_MID = [2, 6, 10, 14, 18, 22];
// read at draw time, so the dark palette applies
const SEASON_COLOR = (k) => ({ djf: COLORS.blue, mam: COLORS.green, jja: COLORS.red, son: COLORS.orange })[k];

/** Man-made noise on its own: P.372 Table 1, held at the 0.3 MHz edge of its fit. */
function manMade(f, env) {
  if (env === 'galactic') return -Infinity;
  const [c, d] = N.MAN_MADE[env];
  return c - d * Math.log10(Math.max(f, N.P372_BAND[0]) / 1e6);
}
/** Galactic noise as far as the ionosphere lets it through: −∞ (nothing) below foF2. */
const galactic = (f, foF2) => {
  const t = N.galacticTransmission(f, foF2);
  return t > 0 ? N.GALACTIC[0] - N.GALACTIC[1] * Math.log10(Math.max(f, N.P372_BAND[0]) / 1e6) + 10 * Math.log10(t) : -Infinity;
};

export default {
  id: 'atmos',
  group: 'Link',
  prefix: 'at', // URL keys: at_*
  title: 'Atmospheric noise',
  short: 'Lightning',
  lead: 'Somewhere on Earth lightning flashes some 40 to 50 times a second, and below 30 MHz the ionosphere carries the noise of it thousands of kilometres. Where you are, the season and the hour change how loud it is by tens of dB — far more than any receiver can.',
  cards: [
    { id: 'freq', title: 'Noise against frequency', span: 2, aspect: 2.9 },
    { id: 'day', title: 'Through the day, every season', span: 1, aspect: 1.6 },
    { id: 'world', title: 'Seven sites, same hour', span: 1, aspect: 1.6 },
  ],
  tryThis: [
    'Green Bank, Jun–Aug, 20–24 local, 1.8 MHz. Now switch to Dec–Feb. How many dB did winter buy, and what is that as a factor in noise power?',
    'Stay at Green Bank on a summer night and sweep the frequency up from 1.8 MHz. Where does atmospheric noise stop being the largest term, and what takes over?',
    'Compare Kisangani and Longyearbyen at 7 MHz between 20 and 24 local time. How far apart are they? At either site, would a receiver with a 3 dB better noise figure make any difference?',
    'Parkes and Jodrell Bank in Dec–Feb, at night: the same calendar months, opposite seasons. Which is louder? Now step each site through its own four seasons. Is “summer is louder” a rule?',
    'Green Bank is inside a radio quiet zone, where man-made noise is restricted by law. On a summer night at 3.5 MHz, set the environment to Quiet rural and then to City. How much does the zone buy, and why so little?',
    'Find a site, season and hour where the upper decile is more than 15 dB above the median. A link built for the median would fail in at least 10 % of those hours: how much more margin would it need to survive 90 % of them?',
  ],

  init(shell, st) {
    this.site = getStr(st, 'at_s', 'greenbank', A.SITES.map((s) => s.id));
    this.season = getStr(st, 'at_se', 'jja', A.SEASONS.map((s) => s[0]));
    this.block = Math.round(getNum(st, 'at_tb', 5, 0, 5));
    this.lf = getNum(st, 'at_f', Math.log10(3.5e6), 4, Math.log10(A.ATMOS_BAND[1]));
    this.env = getStr(st, 'at_e', 'quiet', N.ENVIRONMENTS.map((e) => e[0]));
    this.mode = getStr(st, 'at_m', 'ssb', Object.keys(MODES));
    this.nf = getNum(st, 'at_nf', 10, 0, 20);
    const c = shell.controlsEl, up = () => shell.update();
    c.append(select('Site', A.SITES.map((s) => [s.id, s.name]), this.site, (v) => { this.site = v; up(); }));
    c.append(segmented('Season', A.SEASONS, this.season, (v) => { this.season = v; up(); }, { cols: 4 }));
    c.append(segmented('Local time', A.TIME_BLOCKS.map((t, i) => [String(i), t]), String(this.block), (v) => { this.block = +v; up(); }, { cols: 3 }));
    c.append(el('div', { class: 'ctl' }, el('p', { class: 'hint', text: 'P.372’s local time: the hour in the site’s 15° longitude zone, which can differ from its clock by an hour or more (daylight saving, or a time zone set by politics).' })));
    c.append(slider('Frequency', this.lf, { min: 4, max: Math.log10(A.ATMOS_BAND[1]), step: 0.005, fmt: (v) => fmtEng(10 ** v, 'Hz'), onInput: (v) => { this.lf = v; up(); }, hint: 'Logarithmic: 10 kHz to 30 MHz, the range P.372’s atmospheric noise covers.' }));
    c.append(select('Man-made noise', N.ENVIRONMENTS, this.env, (v) => { this.env = v; up(); }));
    c.append(select('Mode', Object.entries(MODES).map(([k, m]) => [k, m.name]), this.mode, (v) => { this.mode = v; up(); }));
    c.append(slider('Receiver noise figure', this.nf, { min: 0, max: 20, step: 0.5, fmt: (v) => `${(+v).toFixed(1)} dB`, onInput: (v) => { this.nf = v; up(); } }));
  },

  p() {
    const m = MODES[this.mode];
    return { f: 10 ** this.lf, bw: m.bw, snr: m.snr, site: this.site, season: this.season, block: this.block, env: this.env };
  },

  compute() {
    const p = this.p();
    // the fixed ionosphere for this time block decides how much galactic noise gets down
    this.iono = N.IONOSPHERE[N.BLOCK_IONOSPHERE[p.block]];
    const foF2 = this.iono.foF2;
    this.a = A.atSite(p.site, p.season, p.block, p.f);
    this.mm = manMade(p.f, p.env);
    this.gal = galactic(p.f, foF2);
    this.other = N.externalNoiseFigure(p.f, p.env, foF2); // man-made and galactic, through this block's ionosphere
    this.total = Math.max(dbSum(this.other, this.a.fa), N.FA_FLOOR_DB);
    // the noisiest 10 % of hours: every source varies, not just the lightning, so the three are
    // combined as log-normal variables by P.372 section 8 (as the ITU software does), with man-made
    // deciles from P.372 Table 2 and galactic noise at ±2 dB
    const [mDu, mDl] = p.env === 'galactic' ? [0, 0] : N.MAN_MADE_DECILES[p.env];
    this.combined = A.combineNoise([
      { fa: this.a.fa, du: this.a.du, dl: this.a.dl },
      { fa: this.mm, du: mDu, dl: mDl },
      { fa: this.gal, du: N.GALACTIC_DECILES[0], dl: N.GALACTIC_DECILES[1] },
    ]);
    this.upper = Math.max(this.combined.fam + this.combined.du, N.FA_FLOOR_DB);
    this.floor = N.noiseFloorFromFa(this.total, p.bw, this.nf).dBm;
    this.floorUpper = N.noiseFloorFromFa(this.upper, p.bw, this.nf).dBm;
    this.floorNoAtmos = N.noiseFloor(p.f, p.bw, this.nf, p.env, 0, foF2).dBm;
    this.floorSheet = N.thermalNoise(p.bw, this.nf);

    // card 1: sweep the frequency at this site, season and hour
    this.fs = logspace(A.ATMOS_BAND[0], A.ATMOS_BAND[1], 260);
    const sweep = Array.from(this.fs, (f) => A.atSite(p.site, p.season, p.block, f));
    this.atmMed = sweep.map((s) => s.fa);
    // the ITU decile fits dip just below zero at the 10 kHz edge in one block; never draw an inverted band
    this.atmHi = sweep.map((s) => s.fa + Math.max(0, s.du));
    this.atmLo = sweep.map((s) => s.fa - Math.max(0, s.dl));
    this.mmCurve = Array.from(this.fs, (f) => manMade(f, p.env));
    this.galCurve = Array.from(this.fs, (f) => galactic(f, foF2));
    this.totalCurve = Array.from(this.fs, (f, i) => Math.max(dbSum(N.externalNoiseFigure(f, p.env, foF2), this.atmMed[i]), N.FA_FLOOR_DB));

    // card 2: every season and time block at this frequency
    this.day = A.SEASONS.map(([k, label]) => ({ k, label, pts: BLOCK_MID.map((_, b) => A.atSite(p.site, k, b, p.f)) }));
    const here = this.day.find((d) => d.k === p.season).pts.map((s) => s.fa);
    this.daySpread = Math.max(...here) - Math.min(...here);
    const all = this.day.flatMap((d) => d.pts.map((s) => s.fa));
    this.yearSpread = Math.max(...all) - Math.min(...all);

    // card 3: every site at this frequency, season and hour
    this.sites = A.SITES.map((s) => ({ s, n: A.atSite(s.id, p.season, p.block, p.f) }));
    const sorted = [...this.sites].sort((x, y) => y.n.fa - x.n.fa);
    this.loudest = sorted[0]; this.quietest = sorted[sorted.length - 1];

    const parts = [['atmospheric noise', this.a.fa], ['man-made noise', this.mm], ['galactic noise', this.gal], ['the receiver', this.nf]];
    this.setBy = parts.reduce((x, y) => (y[1] > x[1] ? y : x));
  },

  draw(id, P) {
    const p = this.p();
    if (id === 'freq') this.drawFreq(P, p);
    else if (id === 'day') this.drawDay(P, p);
    else if (id === 'world') this.drawWorld(P, p);
  },

  drawFreq(P, p) {
    const hi = Math.max(100, Math.ceil(Math.max(...this.atmHi, ...this.mmCurve.filter(Number.isFinite)) / 10) * 10 + 5);
    const lo = Math.min(-10, Math.floor(Math.min(...this.atmLo) / 10) * 10);
    P.begin({ x: A.ATMOS_BAND, y: [Math.max(lo, -40), hi], xlog: true, xLabel: 'frequency', yLabel: 'dB above kT₀B', xFmt: (v) => fmtEng(v, 'Hz').replace(' ', '') });
    P.area(this.fs, this.atmHi, this.atmLo, { fill: COLORS.purple, alpha: 0.16 });
    P.line(this.fs, this.atmMed, { color: COLORS.purple, width: 2.2 });
    if (p.env !== 'galactic') P.line(this.fs, this.mmCurve, { color: COLORS.orange, width: 1.4, dash: [5, 3] });
    P.line(this.fs, this.galCurve, { color: COLORS.green, width: 1.4, dash: [2, 3] });
    P.line(this.fs, this.totalCurve, { color: COLORS.ink2, width: 1.3, alpha: 0.8 });
    P.hline(this.nf, { color: COLORS.ink, dash: [6, 4] });
    P.text(1.3e4, this.nf, `receiver ${this.nf.toFixed(1)} dB`, { align: 'left', dy: -9, color: COLORS.ink, bg: COLORS.labelBg });
    P.vline(this.iono.foF2, { color: COLORS.green, dash: [1, 3], label: `foF2, ${this.iono.label}`, labelY: 'bottom' });
    P.vline(p.f, { color: COLORS.ink2, dash: [2, 3] });
    P.points([p.f], [this.a.fa], { color: COLORS.purple, r: 5 });
    // on a phone the full legend would cover most of the plot: same five entries, shorter words
    const narrow = P.px.r - P.px.l < 480;
    P.legend([
      { label: narrow ? 'lightning' : 'atmospheric, median', color: COLORS.purple },
      { label: narrow ? '10–90 %' : 'atmospheric, 10–90 % of hours', color: COLORS.purple, width: 8 },
      ...(p.env !== 'galactic' ? [{ label: narrow ? 'man-made' : `man-made, ${N.ENVIRONMENTS.find((e) => e[0] === p.env)[1].toLowerCase()}`, color: COLORS.orange, dash: [5, 3] }] : []),
      { label: narrow ? 'galactic' : 'galactic, through the ionosphere', color: COLORS.green, dash: [2, 3] },
      { label: narrow ? 'total' : 'all three together', color: COLORS.ink2 },
    ], { corner: 'tr' });
  },

  drawDay(P, p) {
    const vals = this.day.flatMap((d) => d.pts.flatMap((s) => [s.fa + s.du, s.fa - s.dl]));
    P.begin({ x: [0, 24], y: [Math.floor(Math.min(...vals) / 10) * 10, Math.ceil(Math.max(...vals) / 10) * 10], xLabel: 'local time (h)', yLabel: 'Fₐₘ (dB)', xTicks: [0, 4, 8, 12, 16, 20, 24] });
    for (const d of this.day) {
      const on = d.k === p.season;
      if (on) d.pts.forEach((s, b) => P.segment(BLOCK_MID[b], s.fa - s.dl, BLOCK_MID[b], s.fa + s.du, { color: SEASON_COLOR(d.k), width: 2 }));
      P.line(BLOCK_MID, d.pts.map((s) => s.fa), { color: SEASON_COLOR(d.k), width: on ? 2.4 : 1.1, alpha: on ? 1 : 0.45 });
      P.points(BLOCK_MID, d.pts.map((s) => s.fa), { color: SEASON_COLOR(d.k), r: on ? 3.5 : 2, alpha: on ? 1 : 0.45 });
    }
    P.band(p.block * 4, p.block * 4 + 4);
    // bottom left: the small hours are loud and midday is quiet, so that corner is always empty
    P.legend(A.SEASONS.map(([k, label]) => ({ label, color: SEASON_COLOR(k), width: k === p.season ? 2.4 : 1.1 })), { corner: 'bl' });
  },

  drawWorld(P, p) {
    const rows = this.sites, n = rows.length;
    const xs = rows.flatMap((r) => [r.n.fa - r.n.dl, r.n.fa + r.n.du]).concat(this.nf, this.other);
    const x0 = Math.floor(Math.min(...xs) / 10) * 10;
    // a row's height of headroom above and below, so the reference lines' labels clear the sites
    P.begin({ x: [x0, Math.ceil(Math.max(...xs) / 10) * 10], y: [-1.2, n + 0.2], xLabel: 'Fₐₘ (dB)', yLabel: '', yTicks: [], padLeft: 92 });
    P.vline(this.other, { color: COLORS.orange, dash: [5, 3], label: 'man-made + galactic' });
    P.vline(this.nf, { color: COLORS.ink, dash: [6, 4], label: 'receiver', labelY: 'bottom' });
    rows.forEach((r, i) => {
      const y = n - 1 - i, on = r.s.id === p.site, col = on ? (COLORS.purple) : COLORS.gray;
      P.segment(r.n.fa - r.n.dl, y, r.n.fa + r.n.du, y, { color: col, width: on ? 3 : 2 });
      P.points([r.n.fa], [y], { color: col, r: on ? 5 : 3.5 });
    });
    P.end();
    rows.forEach((r, i) => P.text(x0, n - 1 - i, r.s.name.split(',')[0].replace('Giant Metrewave Radio Telescope', 'GMRT'), { align: 'right', dx: -8, color: r.s.id === p.site ? COLORS.ink : COLORS.ink2 }));
  },

  readouts() {
    const p = this.p(), a = this.a, s = A.siteById(p.site), out = [];
    const when = `${A.SEASONS.find((x) => x[0] === p.season)[1]}, ${A.TIME_BLOCKS[p.block]} local`;
    out.push(
      { label: 'Atmospheric noise Fₐₘ', value: `${a.fa.toFixed(1)} dB`, note: `median at ${fmtEng(p.f, 'Hz')}, ${s.name}, ${when}` },
      { label: '  exceeded 10 % of the hours', value: `${(a.fa + Math.max(0, a.du)).toFixed(1)} dB`, note: `upper decile: the median plus Dᵤ = ${Math.max(0, a.du).toFixed(1)} dB` },
      { label: '  exceeded 90 % of the hours', value: `${(a.fa - Math.max(0, a.dl)).toFixed(1)} dB`, note: `lower decile: the median minus Dₗ = ${Math.max(0, a.dl).toFixed(1)} dB` },
      { label: '  at 1 MHz, from the map', value: `${a.fam1.toFixed(1)} dB` },
      { label: 'Man-made + galactic', value: `${this.other.toFixed(1)} dB`, note: 'what the Noise tab counts, with this time block’s ionosphere' },
      { label: '  ionosphere assumed', value: `foF2 ${fmtEng(this.iono.foF2, 'Hz')}`, note: `a typical ${this.iono.label}-time F2 layer (${this.iono.n.toExponential(0).replace('e+', ' × 10^')} electrons/m³): no galactic noise gets down below foF2, all of it above 3 foF2` },
      { label: 'All external noise', value: `${this.total.toFixed(1)} dB`, note: 'the three medians added as powers' },
      { label: '  largest term', value: this.setBy[0] },
      { label: 'Noise floor', value: `${this.floor.toFixed(1)} dBm`, note: `${fmtEng(p.bw, 'Hz')} bandwidth, ${this.nf.toFixed(1)} dB receiver` },
      { label: '  in the noisiest 10 % of hours', value: `${this.floorUpper.toFixed(1)} dBm`, note: 'all three sources varying at once, combined as P.372 section 8 does; man-made deciles from its Table 2' },
      { label: 'What lightning adds', value: `${(this.floor - this.floorNoAtmos).toFixed(1)} dB`, note: 'over the Noise tab’s floor, which has man-made and galactic noise only' },
      { label: 'Data-sheet error', value: `${(this.floor - this.floorSheet).toFixed(1)} dB`, note: 'how far kT₀B + NF understates this floor' },
      { label: 'Night-to-day swing', value: `${this.daySpread.toFixed(1)} dB`, note: `across the six time blocks of ${A.SEASONS.find((x) => x[0] === p.season)[1]}, here, at this frequency` },
      { label: 'Loudest and quietest site', value: `${(this.loudest.n.fa - this.quietest.n.fa).toFixed(1)} dB`, note: `${this.loudest.s.name.split(',')[0]} against ${this.quietest.s.name.split(',')[0]}, same months and hour` },
      { label: 'Year-to-year spread', value: `±${a.sigmaFam.toFixed(1)} dB`, note: 'standard deviation of the median itself between years' },
    );
    out.push({ warn: s.note });
    if (this.setBy[0] !== 'the receiver') {
      out.push({ warn: `The noise arriving at the antenna is ${(this.total - this.nf).toFixed(0)} dB above the receiver’s own here. A quieter receiver changes nothing; only a quieter site, season, hour or antenna does.` });
    }
    if (p.f > this.iono.foF2 && p.f < 3 * this.iono.foF2) out.push({ warn: `Between foF2 and three times it the ionosphere lets only part of the galactic noise through. foF2 here is a fixed typical value for the ${this.iono.label}; the real one moves with latitude, season and the sunspot cycle, from about 2 MHz to over 15 MHz.` });
    if (p.f > 20e6) out.push({ warn: 'P.372’s decile curves end at 20 MHz, and its year-to-year spread at 10 MHz; above those the values are held at the curve’s end.' });
    else if (p.f > 10e6) out.push({ warn: 'P.372’s year-to-year spread curve ends at 10 MHz; above it the value is held.' });
    if (s.lat < 0) out.push({ warn: 'A southern-hemisphere site: the seasons are named by the calendar, so Dec–Feb is summer here, and P.372 gives this hemisphere its own frequency curves.' });
    return out;
  },

  status() {
    const p = this.p();
    return `${A.siteById(p.site).name.split(',')[0]} · ${A.SEASONS.find((x) => x[0] === p.season)[1]} ${A.TIME_BLOCKS[p.block]} · ${fmtEng(p.f, 'Hz')} · Fₐₘ ${this.a.fa.toFixed(1)} dB`;
  },

  getState() {
    return { at_s: this.site, at_se: this.season, at_tb: this.block, at_f: this.lf, at_e: this.env, at_m: this.mode, at_nf: this.nf };
  },

  csv() {
    return toCsv({
      frequency_Hz: Array.from(this.fs),
      atmospheric_median_dB: this.atmMed,
      atmospheric_upper_decile_dB: this.atmHi,
      atmospheric_lower_decile_dB: this.atmLo,
      man_made_dB: this.mmCurve.map((v) => (Number.isFinite(v) ? v : '')),
      galactic_dB: this.galCurve.map((v) => (Number.isFinite(v) ? v : '')),
      all_external_dB: this.totalCurve,
    });
  },
};
