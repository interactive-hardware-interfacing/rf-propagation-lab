// The ground as a mirror, and the clutter on top of it.
//
// **Two rays.** Over a flat reflecting surface the receiver hears the signal twice: once direct,
// once bounced. The two arrive with a path difference, so they add or cancel depending on
// geometry, and the result is nothing like free space:
//
//     P_rx / P_tx = (λ/4π)² · |1/d_los + Γ e^(−jkΔ) / d_ref|²,    Δ = d_ref − d_los
//
// Close in, Δ sweeps through many wavelengths and the received power rings through deep lobes and
// nulls. Far out, Δ → 2 h_t h_r / d, the exponential collapses to its first term, and the whole
// thing simplifies to
//
//     P_rx / P_tx → (h_t h_r / d²)²
//
// which falls at 40 dB per decade instead of 20, and — this is the part worth stopping on — has
// no λ in it at all. Past the breakpoint, two-ray loss does not depend on frequency. The
// crossover between the two regimes is at
//
//     d_break = 4 h_t h_r / λ
//
// **The reflection itself.** Γ is the Fresnel coefficient for the surface, and it depends on the
// grazing angle, the polarisation and what the ground is made of. At grazing incidence every
// surface tends to Γ → −1, which is why the textbook two-ray model gets away with assuming a
// perfect mirror. It is not grazing close in, and vertical polarisation has a pseudo-Brewster
// angle where the reflection nearly vanishes, so the coefficient is computed here properly.
//
// **Clutter.** Real ground has buildings and trees on it, and no deterministic model survives
// that. What survives is a fitted exponent and a spread:
//
//     L(d) = L(d₀) + 10 n log₁₀(d/d₀) + X,    X ~ N(0, σ²) in dB
//
// n and σ are measured, not derived. The values here are the usual textbook ranges; they are
// teaching figures, and the About page says so.

import { fspl, nearField, rangeForLoss, C } from './pathloss.js';
import { mulberry32, gaussian } from './rng.js';

// --- just enough complex arithmetic for one reflection coefficient ---------------------------
const cMul = (a, b) => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cDiv = (a, b) => { const q = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / q, (a[1] * b[0] - a[0] * b[1]) / q]; };
const cSub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cAdd = (a, b) => [a[0] + b[0], a[1] + b[1]];
const cAbs = (a) => Math.hypot(a[0], a[1]);
const cSqrt = (a) => {
  const r = Math.hypot(a[0], a[1]);
  const re = Math.sqrt(Math.max(0, (r + a[0]) / 2));
  const im = Math.sqrt(Math.max(0, (r - a[0]) / 2));
  return [re, a[1] < 0 ? -im : im];
};

/** Surfaces, as relative permittivity and conductivity in S/m. ITU-R P.527 order of magnitude. */
export const SURFACES = [
  ['average', 'Average ground', 15, 0.005],
  ['dry', 'Dry, sandy ground', 3, 0.0001],
  ['wet', 'Wet ground', 25, 0.02],
  ['sea', 'Sea water', 81, 5],
  ['pec', 'A perfect mirror', Infinity, 0],
];

export const POLARISATIONS = [['h', 'Horizontal'], ['v', 'Vertical']];

/**
 * Fresnel reflection coefficient at a grazing angle θ (radians, measured from the surface).
 * The complex permittivity carries the conductivity: ε_c = ε_r − j·60·λ·σ.
 */
export function reflection(theta, f, surfaceId = 'average', pol = 'h') {
  const s = SURFACES.find((q) => q[0] === surfaceId) ?? SURFACES[0];
  if (s[0] === 'pec') return pol === 'h' ? [-1, 0] : [1, 0];
  const lambda = C / f;
  const ec = [s[2], -60 * lambda * s[3]];
  const sin = Math.sin(theta), cos = Math.cos(theta);
  const root = cSqrt(cSub(ec, [cos * cos, 0]));
  if (pol === 'h') return cDiv(cSub([sin, 0], root), cAdd([sin, 0], root));
  const es = cMul(ec, [sin, 0]);
  return cDiv(cSub(es, root), cAdd(es, root));
}

/** Where the two-ray model changes slope: beyond here the lobes stop and the 40 dB/decade starts. */
export const breakpoint = (ht, hr, lambda) => (4 * ht * hr) / lambda;

/**
 * Two-ray path loss in dB over a flat reflecting plane, between isotropic antennas.
 * Returns the loss and the pieces it was built from, so a tab can show its working.
 */
export function twoRay({ d, f, ht, hr, surface = 'average', pol = 'h' }) {
  const lambda = C / f, k = (2 * Math.PI) / lambda;
  const dLos = Math.hypot(d, ht - hr);
  const dRef = Math.hypot(d, ht + hr);
  const delta = dRef - dLos;
  const theta = Math.atan2(ht + hr, d); // grazing angle of the bounced ray
  const G = reflection(theta, f, surface, pol);
  const phase = -k * delta;
  const bounced = cMul(G, [Math.cos(phase) / dRef, Math.sin(phase) / dRef]);
  const sum = cAdd([1 / dLos, 0], bounced);
  const ratio = ((lambda / (4 * Math.PI)) * cAbs(sum)) ** 2;
  return {
    loss: -10 * Math.log10(ratio), dLos, dRef, delta, theta,
    gamma: cAbs(G), gammaPhase: Math.atan2(G[1], G[0]),
    deltaWaves: delta / lambda,
  };
}

/** The far-field asymptote: 40 dB/decade, and no frequency in it anywhere. */
export const twoRayAsymptote = (d, ht, hr) => -20 * Math.log10((ht * hr) / (d * d));

/**
 * The band these empirical models come from. Log-distance exponents and shadowing spreads are
 * fitted to mobile and indoor measurement campaigns, essentially all of them between about
 * 30 MHz and 6 GHz. Outside that the numbers are an extrapolation of somebody else's data.
 */
export const CLUTTER_BAND = [30e6, 6e9];

/** Measured path-loss exponents and shadowing spreads. Teaching ranges, not a standard. */
export const CLUTTER = [
  ['free', 'Free space', 2.0, 0],
  ['open', 'Open / rural', 2.4, 4],
  ['suburban', 'Suburban', 2.9, 6],
  ['urban', 'Urban', 3.2, 8],
  ['dense', 'Dense urban', 3.8, 10],
  ['indoor', 'Indoor, office', 3.0, 7],
];

/**
 * The reference distance a log-distance model is anchored at. One metre is the usual choice and
 * is what this returns across VHF and up — but at 1 MHz one metre is deep inside the near field,
 * where free-space loss is negative and the anchor is nonsense. Below about 48 MHz the reference
 * moves out to λ/2π instead, where the free-space reference loss is 20 log₁₀(2) = 6.02 dB at
 * any frequency.
 */
export const referenceDistance = (f) => Math.max(1, nearField(f));

/** Log-distance path loss: free space to d0, then 10n log10(d/d0). */
export const logDistance = (d, f, n, d0 = referenceDistance(f)) => fspl(d0, f) + 10 * n * Math.log10(Math.max(d, d0) / d0);

/**
 * How far a log-distance path reaches on a budget of `allowed` dB: logDistance run backwards.
 * Below the anchor the model is free space, so the inverse is too.
 */
export function logDistanceReach(allowed, f, n, d0 = referenceDistance(f)) {
  if (!(allowed > 0)) return 0;
  const l0 = fspl(d0, f);
  return allowed <= l0 ? rangeForLoss(allowed, f) : d0 * 10 ** ((allowed - l0) / (10 * n));
}

/**
 * The dual-slope engineering form of two rays: free space out to the breakpoint, 40 dB a decade
 * beyond it. Monotonic, so it can be inverted for a reach, which the exact interference sum
 * cannot.
 *
 * The anchor is never allowed inside the near field. With ordinary masts at MF, 4hₜhᵣ/λ is under
 * a metre (0.8 m for 30 m and 2 m at 1 MHz), where free-space loss is about −30 dB; anchoring
 * the 40 dB/decade slope there under-reads the reach by nearly a decade. This is the same
 * mistake referenceDistance() exists to prevent for the log-distance model.
 */
export const dualSlopeAnchor = (f, ht, hr) => Math.max(breakpoint(ht, hr, C / f), referenceDistance(f));

export function dualSlopeLoss(d, f, ht, hr) {
  const a = dualSlopeAnchor(f, ht, hr);
  return d <= a ? fspl(d, f) : fspl(a, f) + 40 * Math.log10(d / a);
}

export function dualSlopeReach(allowed, f, ht, hr) {
  if (!(allowed > 0)) return 0;
  const a = dualSlopeAnchor(f, ht, hr), la = fspl(a, f);
  return allowed <= la ? rangeForLoss(allowed, f) : a * 10 ** ((allowed - la) / 40);
}

/**
 * Synthetic measurements: the log-distance median with lognormal shadowing on top. Seeded, so a
 * share link reproduces the same scatter — and so the Measured tab has something to fit later.
 */
export function samples(ds, f, n, sigma, seed = 1) {
  const g = gaussian(mulberry32(seed * 2246822519 + 7));
  return Array.from(ds, (d) => logDistance(d, f, n) + sigma * g());
}

/** Least-squares fit of n to (distance, loss) pairs, anchored at referenceDistance(f). Returns n and the residual σ. */
export function fitExponent(ds, losses, f, d0 = referenceDistance(f)) {
  const l0 = fspl(d0, f);
  let sxx = 0, sxy = 0;
  for (let i = 0; i < ds.length; i++) {
    const x = 10 * Math.log10(ds[i] / d0);
    sxx += x * x; sxy += x * (losses[i] - l0);
  }
  const n = sxy / sxx;
  let q = 0;
  for (let i = 0; i < ds.length; i++) q += (losses[i] - (l0 + n * 10 * Math.log10(ds[i] / d0))) ** 2;
  return { n, sigma: Math.sqrt(q / ds.length) };
}
