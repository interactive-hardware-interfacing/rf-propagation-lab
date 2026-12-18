// Fading — why a link that works on average still fails, and what that costs in margin.
//
// Everything so far in this lab has produced one number for a path. Real paths do not have one
// number: the signal arrives by several routes at once, the routes move, and the sum of them
// wanders over tens of dB. A median is not a prediction, it is the middle of a distribution, and
// the whole business of a fade margin is buying your way far enough down the tail of it.
//
// **Rayleigh** is the no-line-of-sight case: many scattered components of similar size, no
// dominant one. The envelope is Rayleigh distributed and the received power is exponential, so
//
//     P(power more than D dB below the mean) = 1 − exp(−10^(−D/10)) ≈ 10^(−D/10)
//
// and the approximation is excellent past about 10 dB. That is the origin of the rule every RF
// engineer carries around: on a Rayleigh path, each extra decade of reliability costs 10 dB.
// 20 dB of margin buys 99 %; 30 dB buys 99.9 %.
//
// **Rician** is the case with a dominant component — a line of sight, or a strong reflection —
// plus scatter around it. K is the power ratio of the steady part to the scattered part, so
// K = 0 is Rayleigh and large K is almost no fading at all. The CDF is a Marcum Q function;
// here it is integrated directly from the density, which is simpler to be confident in.
//
// **Shadowing** is a different mechanism and a different distribution: not interference between
// rays but the slow lognormal variation from one location to another, the σ the Ground tab
// fits. It is Gaussian in dB, so its tail falls off far faster than Rayleigh's.
//
// **Diversity** is the cheapest way out. Two antennas far enough apart fade independently, so
// with selection combining the outage is squared — and squaring a small probability is worth
// more than any amount of transmitter power.

import { mulberry32, gaussian } from './rng.js';

export const DISTRIBUTIONS = [['rayleigh', 'Rayleigh (no line of sight)'], ['rician', 'Rician (a dominant ray)'], ['shadow', 'Lognormal shadowing']];

// --- special functions, kept to the two that are needed -------------------------------------

/** I₀(x)·e^(−x), the scaled modified Bessel function (Abramowitz & Stegun 9.8.1 / 9.8.2). */
export function i0e(x) {
  const ax = Math.abs(x);
  if (ax < 3.75) {
    const t = x / 3.75, y = t * t;
    return Math.exp(-ax) * (1 + y * (3.5156229 + y * (3.0899424 + y * (1.2067492 + y * (0.2659732 + y * (0.0360768 + y * 0.0045813))))));
  }
  const t = 3.75 / ax;
  return (1 / Math.sqrt(ax)) * (0.39894228 + t * (0.01328592 + t * (0.00225319 + t * (-0.00157565 + t * (0.00916281 + t * (-0.02057706 + t * (0.02635537 + t * (-0.01647633 + t * 0.00392377))))))));
}

/** The upper tail of the standard normal, Q(z), through the Chebyshev-fitted erfc of Numerical Recipes: fractional error under 1.2e-7 everywhere. */
export function normalQ(z) {
  const t = 1 / (1 + 0.5 * Math.abs(z / Math.SQRT2));
  const e = t * Math.exp(-((z / Math.SQRT2) ** 2) - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418
    + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
  const erfc = z >= 0 ? e : 2 - e;
  return 0.5 * erfc;
}

/** Its inverse, by bisection: slower than a fitted formula and impossible to get subtly wrong. */
export function normalQinv(p) {
  let lo = -40, hi = 40;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (normalQ(mid) > p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// --- the distributions ------------------------------------------------------------------------

/** Rayleigh: probability the power is at least D dB below its mean. Exact. */
export const rayleighOutage = (marginDb) => 1 - Math.exp(-(10 ** (-marginDb / 10)));

/** The margin a Rayleigh path needs for a given availability. Exact inverse of the above. */
export const rayleighMargin = (availability) => -10 * Math.log10(-Math.log(availability));

/**
 * Rician density of the envelope r, with mean power normalised to 1 and K as a power ratio.
 * Written through i0e so the exponent stays near zero and nothing overflows at large K.
 */
export function ricianPdf(r, k) {
  if (r <= 0) return 0;
  const x = 2 * r * Math.sqrt(k * (k + 1));
  return 2 * r * (k + 1) * Math.exp(-k - (k + 1) * r * r + x) * i0e(x);
}

/** Rician outage: the CDF of the envelope at r = 10^(−D/20), by Simpson on the density. */
export function ricianOutage(marginDb, k, steps = 600) {
  if (k <= 0) return rayleighOutage(marginDb);
  const r = 10 ** (-marginDb / 20);
  const h = r / steps;
  let s = ricianPdf(0, k) + ricianPdf(r, k);
  for (let i = 1; i < steps; i++) s += (i % 2 ? 4 : 2) * ricianPdf(i * h, k);
  return Math.min(1, Math.max(0, (s * h) / 3));
}

/** Lognormal shadowing: Gaussian in dB, so the outage is simply the normal tail. */
export const shadowOutage = (marginDb, sigma) => (sigma > 0 ? normalQ(marginDb / sigma) : marginDb >= 0 ? 0 : 1);
export const shadowMargin = (availability, sigma) => sigma * normalQinv(1 - availability);

/** Outage at a given margin, for whichever distribution is selected, with selection diversity. */
export function outage(marginDb, { dist = 'rayleigh', k = 0, sigma = 8, branches = 1 } = {}) {
  const one = dist === 'rician' ? ricianOutage(marginDb, k)
    : dist === 'shadow' ? shadowOutage(marginDb, sigma)
      : rayleighOutage(marginDb);
  return one ** branches; // selection combining over independent branches
}

/** The margin needed for an availability, found by bisection on `outage`. */
export function marginFor(availability, opts = {}) {
  const target = 1 - availability;
  let lo = -30, hi = 120;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    if (outage(mid, opts) > target) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * A fading record against time, in dB, for whichever distribution and diversity is selected, so
 * the record and the margin drawn across it describe the same channel.
 *
 *   rayleigh / rician   two smoothed Gaussian quadrature components plus a steady one, which is
 *                       the definition of Rician; dB about the mean power of one branch
 *   shadow              a smoothed Gaussian in dB with standard deviation σ, about the median
 *
 * `rate` sets how fast the path decorrelates. With `branches` > 1 each branch is an independent
 * record and the best one is kept at every instant: selection combining, the same assumption the
 * outage curves make. Seeded, so a share link draws the same fade; branch 1 is the same record
 * the single-branch case draws.
 */
export function series(n, { k = 0, seed = 1, rate = 0.06, dist = 'rician', sigma = 8, branches = 1 } = {}) {
  const out = branch(n, { k, seed, rate, dist, sigma });
  for (let b = 1; b < branches; b++) {
    const other = branch(n, { k, seed: seed + 104729 * b, rate, dist, sigma });
    for (let t = 0; t < n; t++) if (other[t] > out[t]) out[t] = other[t];
  }
  return out;
}

function branch(n, { k, seed, rate, dist, sigma }) {
  const g = gaussian(mulberry32(seed * 2654435761 + 99));
  const a = Math.exp(-rate), norm = Math.sqrt(1 - a * a);
  const out = new Float64Array(n);
  if (dist === 'shadow') {
    let x = g();
    for (let t = 0; t < n; t++) { x = a * x + norm * g(); out[t] = sigma * x; }
    return out;
  }
  if (dist === 'rayleigh') k = 0;
  let i = g(), q = g();
  const los = Math.sqrt(k / (k + 1)), scat = Math.sqrt(1 / (2 * (k + 1)));
  for (let t = 0; t < n; t++) {
    i = a * i + norm * g();
    q = a * q + norm * g();
    const re = los + scat * i, im = scat * q;
    out[t] = 10 * Math.log10(re * re + im * im);
  }
  return out;
}
