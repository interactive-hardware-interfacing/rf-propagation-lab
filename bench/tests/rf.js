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
  // from the SI constants, not from a rounded copy of the lab's own number
  check('kT₀ is 10 log₁₀(k·290·1000) dBm/Hz', N.K_DBM_HZ, 10 * Math.log10(1.380649e-23 * 290 * 1000), 1e-12);
  check('…which is −174 dBm/Hz to the usual precision', Math.round(N.K_DBM_HZ), -174, 0);
  check('ten times the bandwidth is 10 dB more noise', N.thermalNoise(1e4) - N.thermalNoise(1e3), 10, 1e-9);
  check('noise figure adds straight on', N.thermalNoise(1e6, 6) - N.thermalNoise(1e6), 6, 1e-9);
  // These two pin the lab's own mode and preset tables against figures published outside it.
  // They deliberately read the bandwidth, noise figure and required SNR out of the lab rather
  // than restating them, so that a drift in the table is a failure here rather than something
  // only the frozen golden file would notice.
  {
    const m = MODES.lora12, sys = byId('lora');
    check('the LoRa SF12 preset still uses 125 kHz', m.bw, 125e3, 0);
    // SX127x family data sheet: SF12 / 125 kHz sensitivity is quoted at about -137 dBm
    const lora = N.sensitivity(N.thermalNoise(m.bw, sys.nf), m.snr);
    // ±0.5 dB: the data sheet quotes a whole number of dB. (This used to read `0.01`, which looks
    // like a hundredth of a dB but is a relative tolerance in harness.js: ±1.37 dB.)
    check('…and the table reproduces its data-sheet sensitivity of −137 dBm', lora, -137, { abs: 0.5 });
  }
  {
    const m = MODES.ofdmlow, sys = byId('wifi');
    check('the Wi-Fi robust-rate preset still uses 20 MHz', m.bw, 20e6, 0);
    // IEEE 802.11 requires no worse than -82 dBm for BPSK 1/2 in 20 MHz. The thermal floor must
    // be below that - a radio at the spec minimum has to be physically possible - and the gap is
    // the implementation margin, which for a real part is somewhere in 5 to 10 dB.
    const wifi = N.sensitivity(N.thermalNoise(m.bw, sys.nf), m.snr);
    check('\u2026and sits below the \u221282 dBm the 802.11 spec demands', wifi < -82, true);
    const gap = -82 - wifi;
    check('\u2026by a plausible implementation margin of 5 to 10 dB', gap > 5 && gap < 10, true);
  }

  mark('the mode table, against figures published outside this lab');
  // The required-SNR column is data, not physics, so nothing in the lab can derive it. These
  // pin each entry to a range from the literature, wide enough to be honest about how loosely
  // some of them are defined and narrow enough that a typo or a drift fails here.
  const snrIn = (id, lo, hi, source) => {
    const v = MODES[id].snr;
    check(`${id}: needs ${lo} to ${hi} dB (${source})`, v >= lo && v <= hi, true);
  };
  snrIn('lora12', -20.5, -19.5, 'SX127x data sheet, SF12');
  snrIn('lora', -8.5, -6.5, 'SX127x data sheet, SF7');
  snrIn('ofdmlow', 4, 6, '802.11a/g BPSK 1/2 at 6 Mbit/s');
  snrIn('ofdm', 23, 27, '802.11a/g 64-QAM 5/6 at 54 Mbit/s');
  snrIn('q65', -26, -24, 'WSJT-X documentation, Q65-60A');
  snrIn('cw', -1, 1, 'a trained ear copies CW at about 0 dB in 500 Hz');
  snrIn('ssb', 8, 12, 'conventional figure for intelligible voice');
  snrIn('am', 8, 12, 'conventional figure for broadcast envelope detection');
  snrIn('fm', 10, 14, 'broadcast FM, including the capture effect');
  snrIn('nbfm', 10, 14, 'the FM threshold, the same mechanism as broadcast');
  const bwIs = (id, want, source) => check(`${id}: ${want} Hz wide (${source})`, MODES[id].bw, want, 0);
  bwIs('ssb', 2.4e3, 'standard SSB filter');
  bwIs('cw', 500, 'standard narrow CW filter');
  bwIs('am', 10e3, 'broadcast AM channel, one sideband pair');
  bwIs('fm', 200e3, 'broadcast FM channel spacing');
  // Carson's rule for amateur and land-mobile voice FM: 2 × (±5 kHz deviation + 3 kHz audio)
  bwIs('nbfm', 2 * (5e3 + 3e3), 'Carson’s rule, ±5 kHz deviation, 3 kHz audio');
  bwIs('q65', 2.5e3, 'WSJT-X decoder bandwidth');

  mark('noise: Friis’ cascade');
  // the classic results, each one checkable by hand
  check('a single stage is its own noise figure', N.chain([{ gain: 10, nf: 4.7 }]).nf, 4.7, 1e-12);
  check('a noise factor of 2 is exactly 290 K of excess noise', N.tempFromNf(10 * Math.log10(2)), 290, 1e-9);
  check('…and the reference temperature really is 290 K', N.T0, 290, 0);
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
  // the expected gap written out from Friis in linear terms, rather than copied from what the
  // lab happened to print when this tab was built
  check('a preamp at the antenna beats one at the radio', atRadio - mast, (() => {
    const f = (nf) => 10 ** (nf / 10), g = (gain) => 10 ** (gain / 10);
    const at = (a, b, c) => f(a.nf) + (f(b.nf) - 1) / g(a.gain) + (f(c.nf) - 1) / (g(a.gain) * g(b.gain));
    return 10 * Math.log10(at(feed, lna, radio)) - 10 * Math.log10(at(lna, feed, radio));
  })(), 1e-12);
  check('…and either beats none at all', bare > atRadio && atRadio > mast, true);
  check('a preamp at the antenna is close to its own noise figure', mast - lna.nf < 0.3, true);
  check('more preamp gain can only help, never hurt', N.chain([{ gain: 30, nf: 0.5 }, feed, radio]).nf < mast, true);
  check('with enough gain the chain converges on the preamp alone', N.chain([{ gain: 90, nf: 0.5 }, feed, radio]).nf, 0.5, 1e-6);
  // Man-made noise falls monotonically with frequency. Galactic noise on its own does not: it is
  // absent below foF2 and rises to full strength at 3 foF2 before falling. The Noise tab's
  // crossover search has to cope with that (checked in tabs.js).
  const falls = (k, from) => { let prev = Infinity; for (let lf = Math.log10(from); lf <= 10; lf += 0.01) { const v = N.externalNoiseFigure(10 ** lf, k); if (v > prev + 1e-12) return false; prev = v; } return true; };
  check('every man-made environment’s external noise falls monotonically with frequency', ['city', 'residential', 'rural', 'quiet'].every((k) => falls(k, 1e5)), true);
  check('galactic noise alone falls monotonically once the ionosphere is transparent (3 foF2)', falls('galactic', 3 * N.FOF2_DEFAULT), true);

  mark('noise: which end a feedline loss is charged to');
  // With no feedline this is the ITU-R P.372 system noise factor at the antenna terminals.
  check('f = fₐ + f_rx − 1 with no feedline', N.noiseFloor(1e8, 1e4, 6, 'rural', 0).total,
    10 * Math.log10(10 ** (N.externalNoiseFigure(1e8, 'rural') / 10) + 10 ** 0.6 - 1), 1e-12);
  // Given a feedline, the floor moves to the far side of it: the external noise is attenuated
  // along with the signal, so the two reference planes must agree on SNR. They are checked here
  // by the identity L·f_eff = f_a + L·f_rx − 1.
  for (const L of [0, 1, 3, 6]) {
    const lin = 10 ** (L / 10);
    const eff = N.noiseFloor(1e8, 1e4, 6, 'rural', L).total;
    const atAntenna = 10 * Math.log10(10 ** (N.externalNoiseFigure(1e8, 'rural') / 10) + lin * 10 ** 0.6 - 1);
    check(`${L} dB of feedline: both reference planes give the same SNR`, eff + L, atAntenna, 1e-12);
  }
  // a city at 1 MHz is 77 dB above kT0B, so it takes about 100 dB of cable to bury it
  check('enough feedline leaves the receiver’s own figure in charge', N.noiseFloor(1e6, 1e4, 6, 'city', 100).total, 6, { abs: 0.01 });
  check('…and the approach to it is monotonic', (() => {
    let prev = Infinity;
    for (let L = 0; L <= 100; L += 2) { const v = N.noiseFloor(1e6, 1e4, 6, 'city', L).total; if (v > prev) return false; prev = v; }
    return prev > 6 - 1e-9;
  })(), true);
  // ITU-R P.372 Table 1 gives a city 76.8 dB of man-made noise at 1 MHz, and its galactic line
  // 52 dB; written out here from the published constants, not read from the lab. (This check
  // used to compare against 65 dB, described as "the table's own published value": it was the
  // lab's own invented table, so the check could only confirm the lab agreed with itself.)
  // at 1 MHz the night ionosphere (foF2 2.8 MHz) turns all galactic noise back, so it is the city alone
  check('…and none at all leaves the external noise in charge', N.noiseFloor(1e6, 1e4, 6, 'city', 0).total,
    10 * Math.log10(10 ** 7.68 - 1 + 10 ** 0.6), 1e-9);

  mark('budget: what a feedline loss actually costs');
  const marginOf = (over = {}) => {
    const sy = byId(over.id ?? 'wifi'), md = MODES[sy.mode];
    return LB.budget({ power: sy.power, lineTx: sy.lineTx, gTx: sy.gTx, gRx: sy.gRx, lineRx: sy.lineRx,
      misc: 0, f: sy.f, d: sy.d, bw: md.bw, nf: sy.nf, snr: md.snr, env: 'quiet', margin: 10, ...over }).margin;
  };
  for (const id of ['am-broadcast', 'fm-broadcast', 'ham-hf', 'ham-vhf', 'lora', 'wifi']) {
    const base = byId(id);
    check(`${id}: a dB at the transmitter costs exactly a dB`,
      marginOf({ id }) - marginOf({ id, lineTx: base.lineTx + 1 }), 1, 1e-9);
  }
  // At the receiver it depends entirely on where the noise is coming from, which is the whole
  // point. These two are the extremes the Budget tab asks the student to compare.
  check('AM broadcast: a dB at the receiver costs nothing, because the noise is external',
    marginOf({ id: 'am-broadcast' }) - marginOf({ id: 'am-broadcast', lineRx: 1 }), 0, 0.01);
  check('Wi-Fi: a dB at the receiver costs the full dB, because the receiver is the noise',
    marginOf({ id: 'wifi' }) - marginOf({ id: 'wifi', lineRx: byId('wifi').lineRx + 1 }), 1, 0.05);
  // "Never more than the full dB" is not physics, it is a consequence of the lab's stated floor on
  // the antenna temperature (Fa >= 0 dB, i.e. Ta >= 290 K). It holds on every preset because of
  // that floor, and the next two checks say so explicitly rather than presenting it as a law.
  check('…and never more than the full dB, on any preset, given the Fₐ ≥ 0 dB floor', ['am-broadcast', 'fm-broadcast', 'ham-hf', 'ham-vhf', 'lora', 'wifi'].every((id) => {
    const base = byId(id);
    const cost = marginOf({ id }) - marginOf({ id, lineRx: base.lineRx + 1 });
    return cost >= -1e-9 && cost <= 1 + 1e-9;
  }), true);
  check('the floor is the stated one: an antenna never reads colder than 290 K', N.FA_FLOOR_DB, 0, 0);
  {
    // With a cold antenna (Ta = 29 K, Fa = −10 dB, a dish on quiet sky) and a 0.5 dB receiver, a
    // dB of cable ahead of the receiver costs far more than a dB: T_sys goes from 29 + 35 to
    // 29 + 75 + 44 K. The same formula the lab uses, fed that Fa, has to say so.
    const cost = (L) => N.noiseFloorFromFa(-10, 1, 0.5, L).total + L - N.noiseFloorFromFa(-10, 1, 0.5, 0).total;
    const tRx = 290 * (10 ** 0.05 - 1), l = 10 ** 0.1;
    check('with a cold antenna a dB of receive cable costs much more than a dB', cost(1),
      10 * Math.log10((29 + 290 * (l - 1) + l * tRx) / (29 + tRx)), 1e-9);
  }

  mark('noise: external, and where it stops mattering');
  // Against ITU-R P.372 Table 1 (Fam = c − d log10 f_MHz) and its galactic line (52 − 23 log10 f),
  // with the constants written out here from the Recommendation. The man-made and galactic
  // medians add as powers.
  // Galactic noise is shielded by the ionosphere as P.372 states: none below foF2, all of it from
  // 3 foF2, ramped linearly in log f between (the ramp is the lab's stated assumption). foF2 for the
  // night ionosphere is the plasma frequency of 10^11 electrons/m³, written out here.
  const foF2 = 8.98 * Math.sqrt(1e11), shield = (mhz) => { const f = mhz * 1e6; return f <= foF2 ? 0 : f >= 3 * foF2 ? 1 : Math.log(f / foF2) / Math.log(3); };
  const p372 = (c, d, mhz) => 10 * Math.log10(10 ** ((c - d * Math.log10(mhz)) / 10) + shield(mhz) * 10 ** ((52 - 23 * Math.log10(mhz)) / 10));
  check('P.372 residential at 1 MHz: 72.5 dB, galactic shielded at night', N.externalNoiseFigure(1e6, 'residential'), p372(72.5, 27.7, 1), 1e-9);
  check('P.372 city at 10 MHz: 76.8 − 27.7 dB plus galactic', N.externalNoiseFigure(10e6, 'city'), p372(76.8, 27.7, 10), 1e-9);
  check('P.372 rural at 30 MHz', N.externalNoiseFigure(30e6, 'rural'), p372(67.2, 27.7, 30), 1e-9);
  check('P.372 quiet rural at 3 MHz, with its steeper 28.6 dB slope and part of the galactic', N.externalNoiseFigure(3e6, 'quiet'), p372(53.6, 28.6, 3), 1e-9);
  // P.372 Table 2, time variation of man-made noise (upper, lower decile deviations, dB)
  check('man-made deciles are P.372 Table 2’s', JSON.stringify([N.MAN_MADE_DECILES.city, N.MAN_MADE_DECILES.residential, N.MAN_MADE_DECILES.rural]) === JSON.stringify([[11.0, 6.7], [10.6, 5.3], [9.2, 4.6]]), true);
  check('the fixed ionospheres are the plasma frequencies of their densities', N.IONOSPHERE.day.foF2, 8.98e6, 1e-12);
  check('…night, 10^11 m⁻³, about 2.8 MHz', N.IONOSPHERE.night.foF2 / 1e6, 2.84, 0.002);
  check('no galactic noise gets through below foF2', N.galacticTransmission(0.99 * N.IONOSPHERE.day.foF2, N.IONOSPHERE.day.foF2), 0, 0);
  check('all of it gets through above 3 foF2', N.galacticTransmission(3.01 * N.IONOSPHERE.day.foF2, N.IONOSPHERE.day.foF2), 1, 0);
  check('…and half of it at √3 foF2, half-way in log f', N.galacticTransmission(Math.sqrt(3) * 5e6, 5e6), 0.5, 1e-12);
  check('galactic alone below foF2 leaves nothing but the 0 dB floor', N.externalNoiseFigure(2e6, 'galactic'), 0, 0);
  check('a day ionosphere hides galactic noise up to 9 MHz that a night one lets through', N.externalNoiseFigure(8e6, 'quiet', N.IONOSPHERE.day.foF2) < N.externalNoiseFigure(8e6, 'quiet') - 1, true);
  check('galactic alone at 20 MHz is 52 − 23 log₁₀ 20', N.externalNoiseFigure(20e6, 'galactic'), 52 - 23 * Math.log10(20), 1e-9);
  check('below the 0.3 MHz edge of the fits the value is held, not extrapolated', N.externalNoiseFigure(0.1e6, 'city'), p372(76.8, 27.7, 0.3), 1e-9);
  check('by 1 GHz every environment is down to the 0 dB floor', N.ENVIRONMENTS.every(([k]) => N.externalNoiseFigure(1e9, k) === 0), true);
  check('a city is noisier than quiet countryside', N.externalNoiseFigure(3e6, 'city') > N.externalNoiseFigure(3e6, 'quiet'), true);
  check('the four P.372 categories are in order at every frequency below 250 MHz', (() => {
    for (let lf = 5.5; lf <= 8.3; lf += 0.05) {
      const f = 10 ** lf, v = ['city', 'residential', 'rural', 'quiet', 'galactic'].map((k) => N.externalNoiseFigure(f, k));
      for (let i = 1; i < v.length; i++) if (v[i] > v[i - 1] + 1e-9) return false;
    }
    return true;
  })(), true);
  {
    const hf = N.noiseFloor(7e6, 2.4e3, 6, 'residential');
    check('on HF the external noise sets the floor', hf.externalDominates, true);
    const better = N.noiseFloor(7e6, 2.4e3, 1, 'residential');
    check('so a 5 dB better receiver buys almost nothing there', Math.abs(hf.dBm - better.dBm) < 0.2, true);
    const uhf = N.noiseFloor(915e6, 125e3, 6, 'residential');
    check('at 915 MHz the receiver sets the floor', uhf.externalDominates, false);
    const uhfBetter = N.noiseFloor(915e6, 125e3, 1, 'residential');
    check('and 5 dB of noise figure is worth nearly all of it', uhf.dBm - uhfBetter.dBm, 4.9, { abs: 0.3 });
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
  // The Try-this list used to ask why a feedline loss "costs more" at the receiver. It does
  // not: the independent audit showed the lab was charging it against both the signal and the
  // noise, and under-reporting SNR by exactly the loss. What is true is that the cost at the
  // receiver depends on where the noise comes from, and is never more than the loss itself.
  {
    const tx = LB.budget({ ...base, lineTx: 3, lineRx: 0 });
    const rx = LB.budget({ ...base, lineTx: 0, lineRx: 3 });
    check('3 dB of feedline gives the same received power at either end', tx.prx, rx.prx, 1e-9);
    check('at the receiver it still raises the system noise figure', rx.nfSystem - tx.nfSystem, 3, 1e-9);
    check('but the margin is never worse there than at the transmitter', rx.margin >= tx.margin - 1e-9, true);
    check('…and at LoRa’s 915 MHz the two ends are within a tenth of a dB', Math.abs(rx.margin - tx.margin) < 0.1, true);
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
    // was check(…, 6, 1): a relative tolerance of 1 on 6, which passes anything from 0 to 12 dB
    check('LoRa and Wi-Fi transmit within 6 dB of each other', Math.abs(lo.power - wi.power) <= 6, true);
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
  check('the Budget tab’s listen note names the carrier modeClip actually uses', (() => {
    const c = A.modeClip('am', 44100, { seconds: 1 });
    let zc = 0; for (let i = 1; i < c.length; i++) if (c[i - 1] < 0 && c[i] >= 0) zc++;
    return Math.abs(zc - 440) < 3;
  })(), true);
  check('OFDM is drawn in frequency, not time', W.traces('ofdm').airKind === 'spectrum' && W.traces('ofdm').subcarriers.length === 52, true);
  check('AM’s envelope follows its message', (() => {
    const t = W.traces('am');
    let hi = 0, lo = 1;
    for (let i = 0; i < t.air.length; i++) { if (t.message[i] > 0.9) hi = Math.max(hi, Math.abs(t.air[i])); if (t.message[i] < -0.9) lo = Math.min(lo, 1 - Math.abs(t.air[i])); }
    return hi > 0.9 && lo > 0.5;
  })(), true);
  mark('listening');
  for (const m of ['am', 'fm', 'nbfm', 'ssb', 'ssb-off', 'cw', 'fsk', 'lora12', 'q65']) {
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
