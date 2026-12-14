// Ground, clutter, and the aperture side of free space.
//
// The two-ray check recomputes the interference sum here from the definition, in plain real
// arithmetic with a perfect mirror (Γ = −1), sharing no code with core/ground.js:
//
//     |Σ|² = (1/d_los − cos kΔ / d_ref)² + (sin kΔ / d_ref)²
//
// and the asymptote check holds the model to the textbook (h_t h_r / d²)² it is supposed to
// converge to — including the part students never believe, that the frequency drops out.

import * as G from '../../core/ground.js';
import { fspl, aperture, gainFromAperture, C } from '../../core/pathloss.js';

export function groundChecks(check, mark) {
  mark('free space: it is the antenna, not the journey');
  check('an isotropic antenna catches λ²/4π', aperture(1, 300e6), (C / 300e6) ** 2 / (4 * Math.PI), 1e-15);
  check('…which is 796 cm² at 300 MHz and a hundredth of that at 3 GHz', aperture(1, 3e9) / aperture(1, 300e6), 0.01, 1e-12);
  check('gain and aperture are inverses of each other', gainFromAperture(aperture(10 ** 1.5, 2e9), 2e9, 1), 15, 1e-9);
  check('a 1.2 m dish at 2.4 GHz is about 27 dBi', gainFromAperture(Math.PI * 0.6 ** 2, 2.4e9, 0.55), 27, 0.5);
  check('a dish gains 6 dB every time the frequency doubles', gainFromAperture(1, 2e9, 0.55) - gainFromAperture(1, 1e9, 0.55), 6.0206, 1e-4);
  // the three slopes the middle card is built on, each one checked as a difference over a decade
  const slope = (gt, gr) => (d, f) => -fspl(d, f) + gt(f) + gr(f);
  const fixed = () => 10, dish = (f) => gainFromAperture(1, f, 0.55);
  check('fixed gain at both ends: a decade of frequency costs 20 dB', slope(fixed, fixed)(1e4, 1e10) - slope(fixed, fixed)(1e4, 1e9), -20, 1e-9);
  check('a dish at one end: frequency stops mattering', slope(fixed, dish)(1e4, 1e10) - slope(fixed, dish)(1e4, 1e9), 0, 1e-9);
  check('dishes at both ends: a decade of frequency gains 20 dB', slope(dish, dish)(1e4, 1e10) - slope(dish, dish)(1e4, 1e9), 20, 1e-9);

  mark('ground: the reflection itself');
  for (const [id] of G.SURFACES) {
    for (const pol of ['h', 'v']) {
      let ok = true;
      for (let t = 0.002; t < Math.PI / 2; t += 0.01) {
        const r = G.reflection(t, 900e6, id, pol);
        if (!(Math.hypot(r[0], r[1]) <= 1 + 1e-9)) ok = false;
      }
      check(`${id}, ${pol}: never reflects more than it was given`, ok, true);
    }
  }
  check('at grazing incidence the ground is a mirror', Math.hypot(...G.reflection(0.0005, 900e6, 'average', 'h')), 1, 2e-3);
  check('…and turns the wave upside down', (Math.atan2(...G.reflection(0.0005, 900e6, 'average', 'h').reverse()) * 180) / Math.PI, 180, 0.1);
  check('that holds whatever the surface is made of', Math.hypot(...G.reflection(0.0005, 900e6, 'dry', 'v')), 1, 5e-3);
  check('a perfect mirror is exactly −1 horizontally and +1 vertically', G.reflection(0.4, 1e9, 'pec', 'h')[0] + G.reflection(0.4, 1e9, 'pec', 'v')[0], 0, 0);
  // vertical polarisation has a pseudo-Brewster angle; horizontal has nothing of the kind
  const vmin = (() => { let m = Infinity, at = 0; for (let t = 0.01; t < 1.5; t += 0.005) { const q = Math.hypot(...G.reflection(t, 900e6, 'average', 'v')); if (q < m) { m = q; at = t; } } return { m, at }; })();
  check('vertical polarisation nearly stops reflecting at the pseudo-Brewster angle', vmin.m < 0.15, true);
  check('…which is around 15° over average ground', (vmin.at * 180) / Math.PI, 15, 4);
  check('horizontal polarisation has no such angle', (() => { let m = Infinity; for (let t = 0.01; t < 1.5; t += 0.005) m = Math.min(m, Math.hypot(...G.reflection(t, 900e6, 'average', 'h'))); return m > 0.5; })(), true);

  mark('ground: two rays');
  check('the breakpoint is 4 hₜ hᵣ / λ', G.breakpoint(30, 2, C / 900e6), (4 * 30 * 2) / (C / 900e6), 1e-9);
  // recomputed here from the definition, in real arithmetic, with a perfect mirror
  const independent = (d, f, ht, hr) => {
    const lam = C / f, k = (2 * Math.PI) / lam;
    const dl = Math.hypot(d, ht - hr), dr = Math.hypot(d, ht + hr), delta = dr - dl;
    const re = 1 / dl - Math.cos(k * delta) / dr, im = Math.sin(k * delta) / dr;
    return -10 * Math.log10(((lam / (4 * Math.PI)) * Math.hypot(re, im)) ** 2);
  };
  let worst = 0;
  for (const d of [200, 700, 1500, 4000, 2e4, 1e5]) {
    for (const f of [150e6, 900e6, 2.4e9]) {
      worst = Math.max(worst, Math.abs(independent(d, f, 30, 2) - G.twoRay({ d, f, ht: 30, hr: 2, surface: 'pec' }).loss));
    }
  }
  check('matches the interference sum computed from the definition', worst, 0, 1e-9);
  check('far out it becomes (hₜ hᵣ / d²)² exactly', G.twoRay({ d: 1e5, f: 900e6, ht: 30, hr: 2, surface: 'pec' }).loss, G.twoRayAsymptote(1e5, 30, 2), 0.01);
  check('…which is 40 dB per decade, not 20', G.twoRayAsymptote(1e5, 30, 2) - G.twoRayAsymptote(1e4, 30, 2), 40, 1e-9);
  check('…and has no frequency in it at all', (() => {
    const at = (f) => G.twoRay({ d: 1e5, f, ht: 30, hr: 2, surface: 'pec' }).loss;
    return Math.abs(at(100e6) - at(5.8e9));
  })(), 0, 0.02);
  check('free space has plenty of frequency in it, for contrast', fspl(1e5, 5.8e9) - fspl(1e5, 100e6), 35.3, 0.2);
  check('doubling either antenna height is worth 6 dB out there', G.twoRayAsymptote(1e5, 30, 2) - G.twoRayAsymptote(1e5, 60, 2), 6.0206, 1e-4);
  check('the path difference is 2 hₜ hᵣ / d far out', G.twoRay({ d: 5e4, f: 900e6, ht: 30, hr: 2 }).delta, (2 * 30 * 2) / 5e4, 1e-3);
  check('inside the breakpoint the loss swings both ways around free space', (() => {
    let above = false, below = false;
    for (let d = 50; d < G.breakpoint(30, 2, C / 900e6); d += 7) {
      const q = G.twoRay({ d, f: 900e6, ht: 30, hr: 2, surface: 'pec' }).loss - fspl(d, 900e6);
      if (q > 1) above = true;
      if (q < -1) below = true;
    }
    return above && below;
  })(), true);
  check('past it, the ground only ever costs', (() => {
    for (let ld = Math.log10(G.breakpoint(30, 2, C / 900e6) * 3); ld < 5.4; ld += 0.05) {
      const d = 10 ** ld;
      if (G.twoRay({ d, f: 900e6, ht: 30, hr: 2, surface: 'pec' }).loss < fspl(d, 900e6) - 0.01) return false;
    }
    return true;
  })(), true);

  mark('ground: clutter');
  check('an exponent of 2 is free space', G.logDistance(5000, 900e6, 2), fspl(5000, 900e6), 1e-9);
  check('an exponent of 4 costs 40 dB a decade', G.logDistance(1e4, 900e6, 4) - G.logDistance(1e3, 900e6, 4), 40, 1e-9);
  check('every clutter preset is worse than free space, bar free space itself', G.CLUTTER.every(([id, , n]) => (id === 'free' ? n === 2 : n > 2)), true);
  check('the exponents rise with how built-up it is', (() => {
    const n = (id) => G.CLUTTER.find((c) => c[0] === id)[2];
    return n('open') < n('suburban') && n('suburban') < n('urban') && n('urban') < n('dense');
  })(), true);
  const ds = Array.from({ length: 60 }, (_, i) => 10 * 10 ** (i / 20));
  check('a fit with no shadowing recovers the exponent exactly', G.fitExponent(ds, G.samples(ds, 900e6, 3.4, 0, 1), 900e6).n, 3.4, 1e-9);
  check('…and reports no spread', G.fitExponent(ds, G.samples(ds, 900e6, 3.4, 0, 1), 900e6).sigma, 0, 1e-9);
  const noisy = G.fitExponent(ds, G.samples(ds, 900e6, 3.2, 8, 4), 900e6);
  check('a fit through 8 dB of scatter still finds the exponent', noisy.n, 3.2, 0.25);
  check('…and recovers the spread it was given', noisy.sigma, 8, 1.5);
  check('the scatter is the same every time for a seed', G.samples([100, 200], 900e6, 3, 8, 5)[1], G.samples([100, 200], 900e6, 3, 8, 5)[1], 0);
  check('a different seed is different scatter', G.samples([100, 200], 900e6, 3, 8, 5)[1] !== G.samples([100, 200], 900e6, 3, 8, 6)[1], true);
}
