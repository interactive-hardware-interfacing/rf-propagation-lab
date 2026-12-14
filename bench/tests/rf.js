// Numerics checks for the cores, against closed forms, textbook constants and published figures.
import * as P from '../../core/pathloss.js';
import * as N from '../../core/noise.js';
import * as LB from '../../core/linkbudget.js';
import * as W from '../../core/waveforms.js';
import * as A from '../../core/audio.js';
import { SYSTEMS, MODES, byId } from '../../core/systems.js';
import * as NUM from '../../core/num.js';

export function pathlossChecks(check, mark) {
  mark('numeric helpers');
  {
    const ls = NUM.logspace(1, 1000, 4);
    check('logspace hits its endpoints and the decades between', ls[0] === 1 && Math.abs(ls[1] - 10) < 1e-9 && Math.abs(ls[3] - 1000) < 1e-9, true);
    check('linspace is even', NUM.linspace(0, 10, 11)[3], 3, 1e-12);
    const st = NUM.stats([1, 2, 3, 4]);
    check('stats mean, pp, rms', st.mean === 2.5 && st.pp === 3 && Math.abs(st.rms - Math.sqrt(1.25)) < 1e-12, true);
    check('dB and undB invert', NUM.undB(NUM.dB(7)), 7, 1e-12);
    check('two equal powers add to 3 dB more', NUM.addPowersDbm(-100, -100), -96.9897, 1e-4);
    check('a power 20 dB down adds almost nothing', NUM.addPowersDbm(-100, -120) - -100, 0.0432, 1e-3);
    check('clamp', NUM.clamp(5, 0, 3) === 3 && NUM.clamp(-5, 0, 3) === 0, true);
  }

  mark('path loss: free space');
  check('FSPL at 1 km / 1 MHz is the textbook 32.45 dB', P.fspl(1000, 1e6), 32.44778, 1e-5);
  check('and matches the km/MHz form everywhere', P.fspl(12345, 433e6), P.fsplKmMHz(12.345, 433), 1e-9);
  check('doubling the distance costs 6.02 dB', P.fspl(2000, 1e6) - P.fspl(1000, 1e6), 6.0206, 1e-4);
  check('doubling the frequency costs the same 6.02 dB', P.fspl(1000, 2e6) - P.fspl(1000, 1e6), 6.0206, 1e-4);
  check('rangeForLoss inverts fspl', P.rangeForLoss(P.fspl(5000, 915e6), 915e6), 5000, 1e-6);
  mark('path loss: aperture, and why frequency costs');
  // a fixed-gain antenna has a shrinking aperture; a fixed aperture has rising gain
  check('aperture of a 0 dBi antenna at 1 GHz', P.aperture(1, 1e9), (0.299792458 ** 2) / (4 * Math.PI), 1e-9);
  check('aperture falls as 1/f² at fixed gain', P.aperture(1, 2e9) / P.aperture(1, 1e9), 0.25, 1e-9);
  check('a fixed dish gains 6.02 dB per octave', P.gainFromAperture(1, 2e9) - P.gainFromAperture(1, 1e9), 6.0206, 1e-4);
  // the pair of facts that cancel: a fixed dish at the receiver makes higher frequency a win
  const linkFixedGain = (f) => -P.fspl(1e3, f);
  const linkFixedDish = (f) => -P.fspl(1e3, f) + P.gainFromAperture(1, f);
  check('with fixed gain, an octave up costs 6 dB', linkFixedGain(1e9) - linkFixedGain(2e9), 6.0206, 1e-4);
  check('with a fixed dish, an octave up is a wash', linkFixedDish(2e9) - linkFixedDish(1e9), 0, 1e-9);
}

export function noiseChecks(check, mark) {
  mark('noise floor and sensitivity');
  check('kT₀ is −174 dBm/Hz at 290 K', N.K_DBM_HZ, -173.98, 0.01);
  check('ten times the bandwidth is 10 dB more noise', N.thermalNoise(1e4) - N.thermalNoise(1e3), 10, 1e-9);
  check('noise figure adds straight on', N.thermalNoise(1e6, 6) - N.thermalNoise(1e6), 6, 1e-9);
  // the figure every LoRa data sheet quotes: SF12, 125 kHz, about −137 dBm
  const lora = N.sensitivity(N.thermalNoise(125e3, 6), -20);
  check('LoRa SF12 sensitivity lands on the data sheet’s −137 dBm', lora, -137, 0.5);
  // Wi-Fi's spec minimum is −82 dBm for BPSK 1/2 in 20 MHz; the theoretical floor is better,
  // and the gap is implementation margin, which is worth a student noticing
  const wifi = N.sensitivity(N.thermalNoise(20e6, 6), 5);
  check('Wi-Fi BPSK floor is better than the −82 dBm spec minimum', wifi < -82, true);
  check('…by the 5–10 dB a real radio spends on implementation', -82 - wifi, 8, 3);
  mark('noise: Friis’ cascade');
  // the classic results, each one checkable by hand
  check('a single stage is its own noise figure', N.chain([{ gain: 10, nf: 4.7 }]).nf, 4.7, 1e-12);
  check('F = 2 is exactly T₀ above absolute zero', N.tempFromNf(10 * Math.log10(2)), N.T0, 1e-9);
  check('noise figure and temperature round-trip', N.nfFromTemp(N.tempFromNf(3.3)), 3.3, 1e-12);
  check('a lossless, noiseless chain adds nothing', N.chain([{ gain: 20, nf: 0 }, { gain: 0, nf: 0 }]).nf, 0, 1e-12);
  // a passive loss in front of a receiver adds its loss straight onto the receiver's figure
  check('feedline then radio: NF = L + NF_rx', N.chain([{ gain: -3, nf: 3 }, { gain: 0, nf: 6 }]).nf, 9, 1e-9);
  check('…for any loss and any radio', N.chain([{ gain: -1.7, nf: 1.7 }, { gain: 0, nf: 11.2 }]).nf, 12.9, 1e-9);
  // Friis, recomputed here in linear terms from the definition, sharing no code with the core
  check('matches Friis’ formula computed from the definition', (() => {
    const st = [{ gain: 17, nf: 0.8 }, { gain: -4.5, nf: 4.5 }, { gain: 0, nf: 7 }];
    const F = st.map((x) => 10 ** (x.nf / 10)), G = st.map((x) => 10 ** (x.gain / 10));
    const f = F[0] + (F[1] - 1) / G[0] + (F[2] - 1) / (G[0] * G[1]);
    return N.chain(st).nf - 10 * Math.log10(f);
  })(), 0, 1e-12);
  check('the stage contributions are the total', (() => {
    const c = N.chain([{ gain: 17, nf: 0.8 }, { gain: -4.5, nf: 4.5 }, { gain: 0, nf: 7 }]);
    return c.parts.reduce((a, q) => a + q.t, 0) - c.tSys;
  })(), 0, 1e-9);
  check('gain is the product of the stages’', N.chain([{ gain: 17, nf: 0.8 }, { gain: -4.5, nf: 4.5 }]).gain, 12.5, 1e-9);
  // the Noise tab's whole middle card: the same three parts, three ways round
  const lna = { gain: 20, nf: 0.5 }, feed = { gain: -3, nf: 3 }, radio = { gain: 0, nf: 6 };
  const mast = N.chain([lna, feed, radio]).nf, atRadio = N.chain([feed, lna, radio]).nf, bare = N.chain([feed, radio]).nf;
  check('a preamp at the antenna beats one at the radio', atRadio - mast, 2.85, 0.02);
  check('…and either beats none at all', bare > atRadio && atRadio > mast, true);
  check('a preamp at the antenna is close to its own noise figure', mast - lna.nf < 0.3, true);
  check('more preamp gain can only help, never hurt', N.chain([{ gain: 30, nf: 0.5 }, feed, radio]).nf < mast, true);
  check('with enough gain the chain converges on the preamp alone', N.chain([{ gain: 90, nf: 0.5 }, feed, radio]).nf, 0.5, 1e-6);
  // the external-noise table has to fall monotonically for the tab's log-f bisection to be valid
  check('every environment’s external noise falls monotonically with frequency', N.ENVIRONMENTS.every(([k]) => {
    let prev = Infinity;
    for (let lf = 5; lf <= 10; lf += 0.01) { const v = N.externalNoiseFigure(10 ** lf, k); if (v > prev + 1e-12) return false; prev = v; }
    return true;
  }), true);

  mark('noise: external, and where it stops mattering');
  check('external noise is huge at 1 MHz', N.externalNoiseFigure(1e6, 'residential'), 60, 2);
  check('and gone by 1 GHz', N.externalNoiseFigure(1e9, 'residential') < 2, true);
  check('a city is noisier than quiet countryside', N.externalNoiseFigure(3e6, 'city') > N.externalNoiseFigure(3e6, 'rural'), true);
  check('interpolation is monotone in frequency', N.externalNoiseFigure(2e6, 'rural') > N.externalNoiseFigure(20e6, 'rural'), true);
  {
    const hf = N.noiseFloor(7e6, 2.4e3, 6, 'residential');
    check('on HF the external noise sets the floor', hf.externalDominates, true);
    const better = N.noiseFloor(7e6, 2.4e3, 1, 'residential');
    check('so a 5 dB better receiver buys almost nothing there', Math.abs(hf.dBm - better.dBm) < 0.2, true);
    const uhf = N.noiseFloor(915e6, 125e3, 6, 'residential');
    check('at 915 MHz the receiver sets the floor', uhf.externalDominates, false);
    const uhfBetter = N.noiseFloor(915e6, 125e3, 1, 'residential');
    check('and 5 dB of noise figure is worth nearly all of it', uhf.dBm - uhfBetter.dBm, 4.9, 0.3);
  }
}

const base = { power: 14, lineTx: 0.5, gTx: 2, gRx: 2, lineRx: 0.5, misc: 0, f: 915e6, d: 5000, bw: 125e3, nf: 6, snr: -20, env: 'rural', margin: 10 };

export function budgetChecks(check, mark) {
  mark('link budget: the cascade');
  const b = LB.budget(base);
  check('the cascade ends where the terms say it should', b.prx, base.power - base.lineTx + base.gTx - b.pathLoss + base.gRx - base.lineRx, 1e-9);
  check('each segment starts where the last one ended', b.segs.every((s, i) => i === 0 || Math.abs(s.from - b.segs[i - 1].to) < 1e-12), true);
  check('EIRP is power − feedline + gain', b.eirp, 15.5, 1e-9);
  check('margin is what arrives less what it has to beat', b.margin, b.prx - b.sensitivity, 1e-12);
  check('SNR is what arrives over the noise floor', b.snr, b.prx - b.floor.dBm, 1e-12);
  mark('link budget: what the terms do');
  const d = (over) => LB.budget({ ...base, ...over }).prx;
  check('6 dB more antenna gain is 6 dB more signal', d({ gTx: base.gTx + 6 }) - d({}), 6, 1e-9);
  check('doubling the distance costs 6.02 dB', d({ d: 2 * base.d }) - d({}), -6.0206, 1e-4);
  // the question the Try-this list asks: a feedline loss costs more at the receiver
  {
    const tx = LB.budget({ ...base, lineTx: 3, lineRx: 0 });
    const rx = LB.budget({ ...base, lineTx: 0, lineRx: 3 });
    check('3 dB of feedline gives the same received power at either end', tx.prx, rx.prx, 1e-9);
    check('but at the receiver it also raises the system noise figure', rx.nfSystem - tx.nfSystem, 3, 1e-9);
    check('so the margin is worse at the receiver', rx.margin < tx.margin, true);
  }
  mark('link budget: range');
  {
    const r = LB.maxRange(base);
    const atRange = LB.budget({ ...base, d: r });
    check('at the maximum range the margin equals the fade margin', atRange.margin, base.margin, 1e-3);
    check('a little further and the link no longer closes', LB.budget({ ...base, d: r * 1.05 }).closes, false);
    check('range falls by half for 6 dB less power', LB.maxRange({ ...base, power: base.power - 6.0206 }) / r, 0.5, 1e-3);
    check('a sweep is monotone in distance', LB.sweep(base, [10, 100, 1000, 10000]).every((v, i, a) => i === 0 || v < a[i - 1]), true);
  }
  mark('link budget: the systems hold together');
  for (const s of SYSTEMS) {
    const m = MODES[s.mode];
    const p = { power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0, f: s.f, d: s.d, bw: m.bw, nf: s.nf, snr: m.snr, env: 'rural', margin: 0 };
    check(`${s.id}: the preset distance is a sane one (margin between −20 and 80 dB)`, LB.budget(p).margin > -20 && LB.budget(p).margin < 80, true);
    check(`${s.id}: carries its region and the year it was checked`, s.region.length > 0 && s.checked === 2026, true);
    check(`${s.id}: names the mode it uses`, Boolean(MODES[s.mode]), true);
  }
  // the lab's headline comparison: same power, a thousandfold in range
  {
    const lo = byId('lora'), wi = byId('wifi');
    const mk = (s) => ({ power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0, f: s.f, d: s.d, bw: MODES[s.mode].bw, nf: s.nf, snr: MODES[s.mode].snr, env: 'rural', margin: 0 });
    check('LoRa and Wi-Fi transmit within 6 dB of each other', Math.abs(lo.power - wi.power), 6, 1);
    check('but LoRa reaches far further in free space', LB.maxRange(mk(lo)) / LB.maxRange(mk(wi)) > 50, true);
  }
}

export function signalChecks(check, mark) {
  mark('the Signal card');
  for (const mode of Object.keys(MODES)) {
    const tr = W.traces(mode);
    const fin = (a) => Array.from(a).every(Number.isFinite);
    check(`${mode}: traces are finite and in range`, fin(tr.message) && fin(tr.carrier) && fin(tr.air) && Array.from(tr.air).every((v) => Math.abs(v) <= 1.001), true);
    check(`${mode}: has a line explaining what it costs the budget`, typeof W.WHY[mode] === 'string' && W.WHY[mode].length > 20, true);
  }
  check('OFDM is drawn in frequency, not time', W.traces('ofdm').airKind === 'spectrum' && W.traces('ofdm').subcarriers.length === 52, true);
  check('AM’s envelope follows its message', (() => {
    const t = W.traces('am');
    let hi = 0, lo = 1;
    for (let i = 0; i < t.air.length; i++) { if (t.message[i] > 0.9) hi = Math.max(hi, Math.abs(t.air[i])); if (t.message[i] < -0.9) lo = Math.min(lo, 1 - Math.abs(t.air[i])); }
    return hi > 0.9 && lo > 0.5;
  })(), true);
  mark('listening');
  for (const m of ['am', 'fm', 'ssb', 'ssb-off', 'cw', 'fsk', 'lora12', 'q65']) {
    const c = A.modeClip(m, 44100, { seconds: 0.3 });
    check(`${m}: clip is the right length, peaked and silent at both ends`,
      c.length === 13230 && Math.abs(Math.max(...c) - 0.35) < 0.02 && Math.abs(c[0]) < 1e-6 && Math.abs(c[c.length - 1]) < 1e-6, true);
  }
  check('a Rayleigh path fades deeper than a strong Rician one', (() => {
    const spread = (k) => { const c = A.fadingClip(44100, { seconds: 1, k, seed: 2 }); let mn = 1, mx = 0; for (let i = 4410; i < c.length - 4410; i++) { const v = Math.abs(c[i]); mx = Math.max(mx, v); if (v > 1e-5) mn = Math.min(mn, v); } return mx / mn; };
    return spread(0) > spread(20);
  })(), true);
  check('the fade-out clip dies away and comes back', (() => {
    const c = A.fadeoutClip(44100, { seconds: 2 }), n = c.length;
    const pk = (a, b) => { let m = 0; for (let i = Math.floor(a * n); i < Math.floor(b * n); i++) m = Math.max(m, Math.abs(c[i])); return m; };
    return pk(0.05, 0.2) > 0.3 && pk(0.42, 0.48) < 0.02 && pk(0.85, 0.95) > 0.1;
  })(), true);
  check('clips are deterministic', A.fadingClip(44100, { seconds: 0.2, seed: 5 })[1000] === A.fadingClip(44100, { seconds: 0.2, seed: 5 })[1000], true);
}
