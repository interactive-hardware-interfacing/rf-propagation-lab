// The ground between the antennas: curvature, clearance, and what a hill in the way costs.
//
// Three ideas, in the order a path profile is normally read.
//
// **Curvature.** The Earth bends away under a straight ray. Air bends the ray back down, because
// the refractive index falls with height, and under ordinary conditions the two very nearly
// cancel to a constant: the ray can be drawn straight if the Earth is drawn with an effective
// radius kR, k ≈ 4/3. That single trick is why "4/3 Earth" paper exists. Here it is applied the
// other way round, as a bulge added to the terrain, which leaves the ray straight and the
// clearances readable off the plot:
//
//     bulge(d₁, d₂) = d₁ d₂ / (2 k R)
//
// k is not a constant of nature. 4/3 is a temperate-climate median; cold air over warm sea gives
// k > 2 and ducting, a hot surface gives k < 1 and paths that fail on a sunny afternoon.
//
// **Clearance.** A radio path is not a line, it is a fat ellipsoid, and it wants most of the
// first Fresnel zone free of obstacles:
//
//     F₁(d₁, d₂) = √(λ d₁ d₂ / (d₁ + d₂))
//
// The rule of thumb is 0.6 F₁; at that clearance the loss is about zero, and the extra 40 % is
// margin against the terrain and the weather moving.
//
// **Diffraction.** When something does intrude, a single knife edge is the one obstacle with a
// closed form. Everything is expressed through the Fresnel–Kirchhoff parameter
//
//     v = h √(2(d₁ + d₂) / (λ d₁ d₂))  =  √2 · h / F₁
//
// with h the height of the edge above the ray, positive when it blocks. The loss is the ITU-R
// P.526 approximation to the Fresnel integral. Grazing (v = 0) costs 6 dB, which surprises
// people: the obstacle has not reached the line of sight yet and half the signal is already gone.
//
// Real terrain has several edges. This module finds the principal one and reports how many
// others are significant, which is honest about where the single-edge model stops being right;
// a proper Deygout or Epstein–Peterson construction is a later refinement.

import { C } from './pathloss.js';
import { mulberry32 } from './rng.js';

export const EARTH_R = 6371000; // mean radius, metres
export const K_STANDARD = 4 / 3;

/** Named refraction conditions. k is the factor the Earth's radius is multiplied by. */
export const REFRACTION = [
  ['sub', 'Sub-refractive, k = 0.8', 0.8],
  ['none', 'No refraction, k = 1', 1],
  ['std', 'Standard, k = 4/3', K_STANDARD],
  ['duct', 'Ducting, k = 2', 2],
];

/** Distance to the radio horizon from height h, in metres. With k = 4/3 this is 4.12√h in km. */
export const horizonDistance = (h, k = K_STANDARD) => (h > 0 ? Math.sqrt(2 * k * EARTH_R * h) : 0);

/** How far the Earth bulges above the chord, at a point d1 from one end and d2 from the other. */
export const bulge = (d1, d2, k = K_STANDARD) => (d1 * d2) / (2 * k * EARTH_R);

/** Radius of the nth Fresnel zone at a point d1 from one end and d2 from the other. */
export const fresnelRadius = (d1, d2, lambda, n = 1) => Math.sqrt((n * lambda * d1 * d2) / (d1 + d2));

/** The Fresnel–Kirchhoff parameter. h is the edge's height above the ray, positive when blocking. */
export const fresnelParameter = (h, d1, d2, lambda) => h * Math.sqrt((2 * (d1 + d2)) / (lambda * d1 * d2));

/**
 * Single knife-edge diffraction loss in dB, ITU-R P.526 §4.1:
 *     J(v) = 6.9 + 20 log10( √((v − 0.1)² + 1) + v − 0.1 )   for v > −0.78
 * and zero below, where the expression passes through 0 dB continuously. J(0) = 6.02 dB.
 */
export function knifeEdgeLoss(v) {
  if (!(v > -0.78)) return 0;
  const t = v - 0.1;
  return 6.9 + 20 * Math.log10(Math.sqrt(t * t + 1) + t);
}

// ---------------------------------------------------------------------------------------------
// Synthetic terrain. Seeded, so a share link reproduces the exact ground a student was looking at.

export const PRESETS = [
  ['flat', 'Flat ground'], ['rolling', 'Rolling hills'], ['ridge', 'A ridge in the way'],
  ['valley', 'A valley between'], ['coastal', 'Coastal plain'], ['mountains', 'Mountains'],
];

/** Smoothed value noise: random values on `cells` intervals, smoothstep between them. */
function valueNoise(rnd, n, cells) {
  const pts = Float64Array.from({ length: cells + 1 }, () => rnd() * 2 - 1);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = (i / (n - 1)) * cells, j = Math.min(cells - 1, Math.floor(t)), fr = t - j;
    const s = fr * fr * (3 - 2 * fr);
    out[i] = pts[j] * (1 - s) + pts[j + 1] * s;
  }
  return out;
}

/** Fractional Brownian motion: octaves of value noise, each half the amplitude and twice the detail. */
function fbm(rnd, n, octaves = 5, cells = 2, persistence = 0.5) {
  const out = new Float64Array(n);
  let amp = 1, c = cells, norm = 0;
  for (let o = 0; o < octaves; o++) {
    const v = valueNoise(rnd, n, c);
    for (let i = 0; i < n; i++) out[i] += amp * v[i];
    norm += amp; amp *= persistence; c *= 2;
  }
  for (let i = 0; i < n; i++) out[i] /= norm;
  return out;
}

const bump = (n, centre, width) => Float64Array.from({ length: n }, (_, i) => {
  const t = (i / (n - 1) - centre) / width;
  return Math.exp(-t * t);
});

/**
 * A terrain profile: `n` heights in metres along the path, lowest point at zero, highest at
 * `relief`. Deterministic in `seed`, so the same link always draws the same ground.
 */
export function generate(preset = 'rolling', { seed = 1, relief = 200, n = 400 } = {}) {
  const rnd = mulberry32(seed * 2654435761 + 12345);
  const out = new Float64Array(n);
  if (preset === 'flat') {
    // a ripple rather than a shape, but it keeps the contract: lowest point at zero
    const v = fbm(rnd, n, 3, 2);
    let lo = Infinity;
    for (const q of v) if (q < lo) lo = q;
    for (let i = 0; i < n; i++) out[i] = (v[i] - lo) * relief * 0.015;
    return out;
  }
  const base = fbm(rnd, n, preset === 'mountains' ? 6 : 5, 2);
  if (preset === 'rolling') {
    for (let i = 0; i < n; i++) out[i] = base[i];
  } else if (preset === 'ridge') {
    const b = bump(n, 0.42 + rnd() * 0.16, 0.055 + rnd() * 0.03);
    for (let i = 0; i < n; i++) out[i] = 0.3 * base[i] + b[i];
  } else if (preset === 'valley') {
    // high at both ends, low in the middle: the path is clear, which is the point of the contrast
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 2 * t - 1;
      out[i] = 0.25 * base[i] + u * u;
    }
  } else if (preset === 'coastal') {
    // sea for the first third, then rising ground: the ends are not interchangeable
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), land = Math.max(0, (t - 0.33) / 0.67);
      out[i] = land * land * (1 + 0.5 * base[i]);
    }
  } else if (preset === 'mountains') {
    // ridged noise: fold the fBm about zero so the peaks come to points
    for (let i = 0; i < n; i++) out[i] = 1 - Math.abs(base[i]);
  } else {
    for (let i = 0; i < n; i++) out[i] = base[i];
  }
  let lo = Infinity, hi = -Infinity;
  for (const v of out) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const span = hi - lo || 1;
  for (let i = 0; i < n; i++) out[i] = ((out[i] - lo) / span) * relief;
  return out;
}

// ---------------------------------------------------------------------------------------------

/**
 * Read a path profile: add the Earth's bulge to the terrain, draw the ray straight between the
 * two antennas, and work out what the ground does to it.
 *
 * `flat` is the simple model: the same terrain, the same diffraction, no curvature. Isolating
 * the bulge like that is what makes the simple-model error a number a student can check by hand.
 */
export function analyze({ heights, length, hTx, hRx, f, k = K_STANDARD, flat = false }) {
  const n = heights.length, lambda = C / f;
  const surface = new Float64Array(n), ray = new Float64Array(n);
  const clear = new Float64Array(n), f1 = new Float64Array(n), vs = new Float64Array(n);
  const d = (i) => (length * i) / (n - 1);
  for (let i = 0; i < n; i++) surface[i] = heights[i] + (flat ? 0 : bulge(d(i), length - d(i), k));
  const yTx = surface[0] + hTx, yRx = surface[n - 1] + hRx;
  let worst = 1, vmax = -Infinity;
  for (let i = 0; i < n; i++) {
    ray[i] = yTx + ((yRx - yTx) * i) / (n - 1);
    clear[i] = ray[i] - surface[i];
    const d1 = d(i), d2 = length - d1;
    if (i === 0 || i === n - 1) { f1[i] = 0; vs[i] = -Infinity; continue; }
    f1[i] = fresnelRadius(d1, d2, lambda);
    vs[i] = fresnelParameter(-clear[i], d1, d2, lambda);
    if (vs[i] > vmax) { vmax = vs[i]; worst = i; }
  }
  // how many separate places along the path are obstructing: a single knife edge is only honest
  // while there is one
  let edges = 0;
  for (let i = 2; i < n - 2; i++) {
    if (vs[i] > -0.78 && vs[i] >= vs[i - 1] && vs[i] > vs[i + 1]) edges++;
  }
  // the tightest squeeze on the first Fresnel zone, which is the number a planner actually uses
  let pinch = Infinity, pinchAt = 1;
  for (let i = 1; i < n - 1; i++) {
    const r = clear[i] / f1[i];
    if (r < pinch) { pinch = r; pinchAt = i; }
  }
  const loss = knifeEdgeLoss(vmax);
  return {
    surface, ray, clear, f1, vs, lambda,
    worst, v: vmax, loss, edges,
    pinch, pinchAt,
    worstDistance: d(worst), worstClearance: clear[worst], worstF1: f1[worst],
    yTx, yRx,
    horizonTx: horizonDistance(hTx, flat ? Infinity : k),
    horizonRx: horizonDistance(hRx, flat ? Infinity : k),
    midBulge: flat ? 0 : bulge(length / 2, length / 2, k),
    lineOfSight: vmax <= -0.78,
  };
}
