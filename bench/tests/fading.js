// Fading: closed forms where they exist, and sampling where they do not.
//
// The Rician outage is integrated from its density, so it gets two independent checks: at K = 0
// it must reproduce the closed-form Rayleigh result exactly, and at K > 0 it is compared against
// a Monte Carlo draw of the channel itself — built here from Gaussian quadrature components,
// which shares nothing with the density function being tested.

import * as F from '../../core/fading.js';
import { mulberry32, gaussian } from '../../core/rng.js';

/** I₀ from its defining series, as a reference for the fitted approximation in core/fading.js. */
function i0series(x) {
  let sum = 0, term = 1;
  for (let m = 0; m < 80; m++) { if (m) term *= (x * x) / (4 * m * m); sum += term; }
  return sum;
}

/** Empirical outage from sampled Rician envelopes: |los + scatter|², no density involved. */
function monteCarlo(marginDb, k, n = 400000, seed = 11) {
  const g = gaussian(mulberry32(seed));
  const los = Math.sqrt(k / (k + 1)), scat = Math.sqrt(1 / (2 * (k + 1)));
  const threshold = 10 ** (-marginDb / 10);
  let hits = 0;
  for (let i = 0; i < n; i++) {
    const re = los + scat * g(), im = scat * g();
    if (re * re + im * im < threshold) hits++;
  }
  return hits / n;
}

export function fadingChecks(check, mark) {
  mark('fading: special functions');
  check('I₀(0) = 1', F.i0e(0), 1, 1e-12);
  check('I₀(1) = 1.26607, scaled', F.i0e(1), 1.2660658 * Math.exp(-1), 1e-7);
  check('I₀(5) = 27.2399, on the other branch of the fit', F.i0e(5), 27.239872 * Math.exp(-5), 1e-6);
  // the fit changes form at x = 3.75; both sides are checked against the series, since the
  // function's own slope there is far larger than any discontinuity would be
  check('matches the defining series on both sides of the branch', (() => {
    let worst = 0;
    for (const x of [0.1, 0.5, 1, 2, 3, 3.7499, 3.7501, 4, 5, 8, 20, 60]) {
      worst = Math.max(worst, Math.abs(F.i0e(x) * Math.exp(x) - i0series(x)) / i0series(x));
    }
    return worst < 1e-6;
  })(), true);
  // Against exact values (scipy.stats.norm.sf / isf), as relative tolerances at the fit's stated
  // accuracy, 1.2e-7 fractional. These used to compare Q at rounded quantiles (1.959964 for 2.5 %)
  // with tolerances of 2e-7 to 2e-6 absolute, explained as the fit's error growing in the tail;
  // the fit is good to 1e-7 relative everywhere, and at Q(4) the old tolerance was a 6 % band.
  check('Q(0) = ½', F.normalQ(0), 0.5, 2e-7);
  check('Q(1.959964) = 2.5 %', F.normalQ(1.959963984540054), 0.025, 2e-7);
  check('Q(2.326348) = 1 %', F.normalQ(2.3263478740408408), 0.01, 2e-7);
  check('Q(3.090232) = 0.1 %', F.normalQ(3.090232306167813), 0.001, 2e-7);
  check('Q(4) = 3.167e-5', F.normalQ(4), 3.167124183311986e-5, 2e-7);
  check('Q(7) = 1.280e-12, the deepest outage the tab can show', F.normalQ(7), 1.279812543885835e-12, 2e-7);
  check('the inverse round-trips', F.normalQ(F.normalQinv(0.013)), 0.013, 1e-12);
  check('…and gives the textbook 1 % quantile', F.normalQinv(0.01), 2.326348, 1e-5);

  mark('fading: Rayleigh');
  check('the closed form is 1 − exp(−10^(−D/10))', F.rayleighOutage(13), 1 - Math.exp(-(10 ** -1.3)), 1e-15);
  check('no margin at all still works 37 % of the time', F.rayleighOutage(0), 1 - Math.exp(-1), 1e-12);
  check('10 dB down about a tenth of the time', F.rayleighOutage(10), 0.0952, 0.001);
  check('20 dB down about a hundredth', F.rayleighOutage(20), 0.00995, 1e-4);
  check('the deep-fade approximation 10^(−D/10) is good past 10 dB', Math.abs(F.rayleighOutage(20) - 0.01) / 0.01 < 0.01, true);
  check('the margin inverse round-trips', F.rayleighOutage(F.rayleighMargin(0.993)), 1 - 0.993, 1e-12);
  // the rule of thumb the whole tab exists to justify
  check('99 % costs 20 dB', F.rayleighMargin(0.99), 19.98, { abs: 0.02 });
  check('99.9 % costs 30 dB', F.rayleighMargin(0.999), 30.0, { abs: 0.02 });
  check('every further nine costs another 10 dB', F.rayleighMargin(0.9999) - F.rayleighMargin(0.999), 10, { abs: 0.03 });

  mark('fading: Rician');
  // the integration must reproduce the closed form when the dominant ray is removed
  for (const d of [3, 10, 20, 30]) {
    check(`K = 0 is Rayleigh exactly at ${d} dB`, F.ricianOutage(d, 1e-12), F.rayleighOutage(d), 1e-9);
  }
  check('a dominant ray always helps', (() => {
    let prev = Infinity;
    for (const k of [0, 0.5, 1, 2, 4, 8, 16, 30]) { const q = F.ricianOutage(12, k); if (q > prev) return false; prev = q; }
    return true;
  })(), true);
  check('deeper fades are always rarer', (() => {
    let prev = Infinity;
    for (let d = 0; d <= 30; d += 1.5) { const q = F.ricianOutage(d, 6); if (q > prev) return false; prev = q; }
    return true;
  })(), true);
  // against a Monte Carlo draw of the channel, which shares no code with the density
  for (const [k, d] of [[2, 6], [4, 6], [4, 10], [8, 8]]) {
    const mc = monteCarlo(d, k), model = F.ricianOutage(d, k);
    check(`K = ${k} at ${d} dB matches a Monte Carlo channel`, Math.abs(model - mc) / mc < 0.06, true);
  }

  mark('fading: shadowing and diversity');
  // against the standard normal table, not against the lab's own normalQ
  check('shadowing at one σ is the normal tail, Q(1) = 0.158655', F.shadowOutage(8, 8), 0.1586553, 3e-6);
  check('…at two σ, Q(2) = 0.0227501', F.shadowOutage(12, 6), 0.02275013, 3e-6);
  check('its margin is σ times the quantile', F.shadowMargin(0.99, 6), 6 * 2.326348, 1e-4);
  check('a wider spread costs more margin', F.shadowMargin(0.99, 10) > F.shadowMargin(0.99, 6), true);
  // the three-branch outage written out from the closed form, not from the lab's one-branch answer
  check('selection diversity raises the outage to the power of the branches',
    F.outage(15, { dist: 'rayleigh', branches: 3 }), (1 - Math.exp(-(10 ** -1.5))) ** 3, 1e-12);
  check('two branches roughly halve the margin in dB', (() => {
    const one = F.marginFor(0.99, { dist: 'rayleigh', branches: 1 });
    const two = F.marginFor(0.99, { dist: 'rayleigh', branches: 2 });
    return Math.abs(two - one / 2) < 0.6;
  })(), true);
  check('…and three help again, by less', (() => {
    const two = F.marginFor(0.99, { dist: 'rayleigh', branches: 2 });
    const three = F.marginFor(0.99, { dist: 'rayleigh', branches: 3 });
    return three < two && two - three < 4;
  })(), true);
  check('marginFor inverts outage', F.outage(F.marginFor(0.995, { dist: 'rician', k: 3 }), { dist: 'rician', k: 3 }), 0.005, 1e-5);

  mark('fading: the time series');
  const s = F.series(40000, { k: 0, seed: 3 });
  const meanPower = Array.from(s).reduce((a, v) => a + 10 ** (v / 10), 0) / s.length;
  check('the envelope has unit mean power', meanPower, 1, 0.05);
  check('it is the same fade every time for a seed', F.series(500, { seed: 4 })[321], F.series(500, { seed: 4 })[321], 0);
  check('a different seed is a different fade', F.series(500, { seed: 4 })[321] !== F.series(500, { seed: 5 })[321], true);
  check('it is correlated in time, not white', (() => {
    const a = Array.from(F.series(20000, { k: 0, seed: 6 }));
    const m = a.reduce((x, y) => x + y, 0) / a.length;
    let num = 0, den = 0;
    for (let i = 1; i < a.length; i++) num += (a[i] - m) * (a[i - 1] - m);
    for (let i = 0; i < a.length; i++) den += (a[i] - m) ** 2;
    // white noise would sit at zero; the envelope is smoothed, so it should be well clear of it
    return num / den > 0.6;
  })(), true);
  // The record has to describe the channel the margin was computed for, or the card shows a
  // margin crossed ten times as often as the readout says. Each case: fraction of a long record
  // below the margin for 99 %, against the 1 % the closed form promises. Records are
  // correlated, so the tolerance is set by the effective number of independent samples.
  const below = (rec, m) => rec.reduce((n, v) => n + (v < -m ? 1 : 0), 0) / rec.length;
  for (const [label, opts, rate] of [
    ['Rayleigh, one branch', { dist: 'rayleigh', branches: 1 }, 0.055],
    ['Rayleigh, two branches', { dist: 'rayleigh', branches: 2 }, 0.055],
    ['Rayleigh, three branches', { dist: 'rayleigh', branches: 3 }, 0.055],
    ['Rician K = 4, two branches', { dist: 'rician', k: 4, branches: 2 }, 0.055],
    ['lognormal σ = 8, one branch', { dist: 'shadow', sigma: 8, branches: 1 }, 0.011],
    ['lognormal σ = 4, two branches', { dist: 'shadow', sigma: 4, branches: 2 }, 0.011],
  ]) {
    const rec = F.series(600000, { ...opts, seed: 21, rate });
    check(`the record matches the margin: ${label}`, below(rec, F.marginFor(0.99, opts)), 0.01, 0.25);
  }
  check('one branch is the record the single-branch series always drew', F.series(300, { k: 0, seed: 9, branches: 1 })[123], F.series(300, { k: 0, seed: 9 })[123], 0);
  check('selection keeps the best branch at every instant', (() => {
    const one = F.series(2000, { k: 0, seed: 9 }), two = F.series(2000, { k: 0, seed: 9, branches: 2 });
    return two.every((v, i) => v >= one[i]);
  })(), true);
  check('shadowing has the σ it was given, in dB', (() => {
    const r = F.series(400000, { dist: 'shadow', sigma: 6, seed: 2, rate: 0.011 });
    const m = r.reduce((a, v) => a + v, 0) / r.length;
    return Math.sqrt(r.reduce((a, v) => a + (v - m) ** 2, 0) / r.length);
  })(), 6, { abs: 0.1 });
  check('a strong dominant ray makes the fading shallow', (() => {
    const deep = Array.from(F.series(20000, { k: 0, seed: 7 }));
    const mild = Array.from(F.series(20000, { k: 20, seed: 7 }));
    return Math.min(...mild) > Math.min(...deep) + 10;
  })(), true);
}
