// Ground, clutter, and the aperture side of free space.
//
// The two-ray check recomputes the interference sum here from the definition, with the complex
// Fresnel coefficient built inline from the surface's permittivity, sharing no code with
// core/ground.js:
//
//     |Σ|² = |1/d_los + Γ e^(−jkΔ) / d_ref|²
//
// and the asymptote check holds the model to the textbook (h_t h_r / d²)² it is supposed to
// converge to — including the part students never believe, that the frequency drops out.

import * as G from '../../core/ground.js';
import { fspl, aperture, gainFromAperture, nearField, farField, C } from '../../core/pathloss.js';

export function groundChecks(check, mark) {
  mark('free space: it is the antenna, not the journey');
  check('an isotropic antenna catches λ²/4π', aperture(1, 300e6), (C / 300e6) ** 2 / (4 * Math.PI), 1e-15);
  check('…which is 796 cm² at 300 MHz and a hundredth of that at 3 GHz', aperture(1, 3e9) / aperture(1, 300e6), 0.01, 1e-12);
  check('gain and aperture are inverses of each other', gainFromAperture(aperture(10 ** 1.5, 2e9), 2e9, 1), 15, 1e-9);
  // against the textbook dish form G = (πD/λ)²η, which is the same physics by a different route
  check('a 1.2 m dish at 2.4 GHz matches the (πD/λ)²η form', gainFromAperture(Math.PI * 0.6 ** 2, 2.4e9, 0.55),
    10 * Math.log10((Math.PI * 1.2 / (C / 2.4e9)) ** 2 * 0.55), 1e-9);
  check('…and that is about 27 dBi, as the data sheets say', gainFromAperture(Math.PI * 0.6 ** 2, 2.4e9, 0.55), 27, { abs: 0.5 });
  check('a dish gains 6 dB every time the frequency doubles', gainFromAperture(1, 2e9, 0.55) - gainFromAperture(1, 1e9, 0.55), 6.0206, 1e-4);
  // the three slopes the middle card is built on, each one checked as a difference over a decade
  const slope = (gt, gr) => (d, f) => -fspl(d, f) + gt(f) + gr(f);
  const fixed = () => 10, dish = (f) => gainFromAperture(1, f, 0.55);
  check('fixed gain at both ends: a decade of frequency costs 20 dB', slope(fixed, fixed)(1e4, 1e10) - slope(fixed, fixed)(1e4, 1e9), -20, 1e-9);
  check('a dish at one end: frequency stops mattering', slope(fixed, dish)(1e4, 1e10) - slope(fixed, dish)(1e4, 1e9), 0, 1e-9);
  check('dishes at both ends: a decade of frequency gains 20 dB', slope(dish, dish)(1e4, 1e10) - slope(dish, dish)(1e4, 1e9), 20, 1e-9);

  mark('free space: where the model stops applying');
  // Friis passes through zero loss at d = lambda/4pi and reports a path that amplifies below it.
  // That is the formula being evaluated outside its domain, and the lab has to know where that is.
  check('free-space loss is exactly 0 dB at \u03bb/4\u03c0', fspl((C / 1e6) / (4 * Math.PI), 1e6), 0, 1e-9);
  check('\u2026and goes negative closer in, which is why the boundary matters', fspl(1, 1e6) < 0, true);
  check('the near-field boundary is \u03bb/2\u03c0', nearField(1e6), (C / 1e6) / (2 * Math.PI), 1e-12);
  // at lambda/2pi the free-space loss is 20log10(2), at every frequency without exception
  for (const f of [1e5, 1e6, 1e8, 1e10]) {
    check(`free-space loss at the near-field boundary is 6.02 dB at ${f / 1e6} MHz`, fspl(nearField(f), f), 20 * Math.log10(2), 1e-9);
  }
  check('the Fraunhofer distance is 2D\u00b2/\u03bb', farField(1.2, 2.4e9), (2 * 1.2 ** 2) / (C / 2.4e9), 1e-12);
  check('a bigger dish needs more room to form its beam', farField(30, 1e9) > farField(1.2, 1e9), true);
  check('\u2026and so does a higher frequency', farField(1.2, 1e10) > farField(1.2, 1e9), true);

  mark('clutter: the model is anchored in the far field');
  check('above 48 MHz the anchor is the usual 1 m', G.referenceDistance(9e8), 1, 0);
  check('at 1 MHz 1 m is inside the near field, so the anchor moves out', G.referenceDistance(1e6), nearField(1e6), 1e-12);
  check('the anchor is never inside the near field, at any frequency the lab allows', (() => {
    for (let lf = 5; lf <= 10; lf += 0.05) {
      const f = 10 ** lf;
      if (G.referenceDistance(f) < nearField(f) - 1e-9) return false;
      if (fspl(G.referenceDistance(f), f) < 0) return false;
    }
    return true;
  })(), true);
  // the n = 2 identity has to survive the anchor moving, or the anchor is doing something wrong
  for (const f of [1e6, 1e7, 1e8, 9e8]) {
    check(`an exponent of 2 is still free space at ${f / 1e6} MHz`, G.logDistance(5000, f, 2), fspl(5000, f), 1e-9);
  }
  check('clutter never predicts less loss than free space', (() => {
    for (const f of [1e6, 1e8, 2.4e9]) {
      for (const [, , n] of G.CLUTTER) {
        for (let ld = 1; ld <= 5; ld += 0.1) {
          const d = 10 ** ld;
          if (d < G.referenceDistance(f)) continue;
          if (G.logDistance(d, f, n) < fspl(d, f) - 1e-9) return false;
        }
      }
    }
    return true;
  })(), true);
  check('the clutter band is stated, and it is the VHF-to-6-GHz range these models come from', G.CLUTTER_BAND[0] === 30e6 && G.CLUTTER_BAND[1] === 6e9, true);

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
  check('…and turns the wave upside down', (Math.atan2(...G.reflection(0.0005, 900e6, 'average', 'h').reverse()) * 180) / Math.PI, 180, { abs: 0.1 });
  check('that holds whatever the surface is made of', Math.hypot(...G.reflection(0.0005, 900e6, 'dry', 'v')), 1, 5e-3);
  // the conductivity term enters as -j*60*lambda*sigma, so it dominates at long wavelengths and
  // fades at short ones. Sea water should therefore lose reflectivity as the frequency rises,
  // and dry ground - which has almost no conductivity - should barely change at all.
  const absG = (th, f, surf, pol) => Math.hypot(...G.reflection(th, f, surf, pol));
  check('a conductive surface reflects much better at low frequency', absG(0.17, 1e6, 'sea', 'v') - absG(0.17, 1e9, 'sea', 'v') > 0.4, true);
  check('…and a dry one barely notices the frequency at all', Math.abs(absG(0.17, 1e6, 'dry', 'v') - absG(0.17, 1e9, 'dry', 'v')) < 0.02, true);
  check('sea water out-reflects dry ground at HF by a wide margin', absG(0.17, 1e7, 'sea', 'v') / absG(0.17, 1e7, 'dry', 'v') > 1.8, true);
  check('a perfect mirror is exactly −1 horizontally and +1 vertically', G.reflection(0.4, 1e9, 'pec', 'h')[0] + G.reflection(0.4, 1e9, 'pec', 'v')[0], 0, 0);
  // vertical polarisation has a pseudo-Brewster angle; horizontal has nothing of the kind
  const vmin = (() => { let m = Infinity, at = 0; for (let t = 0.01; t < 1.5; t += 0.005) { const q = Math.hypot(...G.reflection(t, 900e6, 'average', 'v')); if (q < m) { m = q; at = t; } } return { m, at }; })();
  check('vertical polarisation nearly stops reflecting at the pseudo-Brewster angle', vmin.m < 0.15, true);
  // the pseudo-Brewster angle sits near arctan(1/√ε_r) measured from the surface, which for
  // ε_r = 15 is 14.5°. Derived, not read off the lab.
  check('…near arctan(1/√ε_r) from the surface', (vmin.at * 180) / Math.PI, (Math.atan(1 / Math.sqrt(15)) * 180) / Math.PI, { abs: 0.25 });
  check('horizontal polarisation has no such angle', (() => { let m = Infinity; for (let t = 0.01; t < 1.5; t += 0.005) m = Math.min(m, Math.hypot(...G.reflection(t, 900e6, 'average', 'h'))); return m > 0.5; })(), true);

  mark('ground: two rays');
  check('the breakpoint is 4 hₜ hᵣ / λ', G.breakpoint(30, 2, C / 900e6), (4 * 30 * 2) / (C / 900e6), 1e-9);
  // Recomputed here from the definition. The reflection coefficient is built inline from the
  // complex permittivity rather than taken from the lab, because with a real Gamma (a perfect
  // mirror) the sign of the propagation phase is unobservable in the magnitude — the earlier
  // version of this check used only a perfect mirror and could not see a flipped phase at all.
  const SURF = { average: [15, 0.005], dry: [3, 0.0001], wet: [25, 0.02], sea: [81, 5] };
  const csqrt = (re, im) => {
    const r = Math.hypot(re, im);
    return [Math.sqrt(Math.max(0, (r + re) / 2)), (im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - re) / 2))];
  };
  const gammaRef = (theta, f, surf, pol) => {
    const [er, sig] = SURF[surf], lam = C / f;
    const ecR = er, ecI = -60 * lam * sig;
    const [rR, rI] = csqrt(ecR - Math.cos(theta) ** 2, ecI);
    const sn = Math.sin(theta);
    const [nR, nI, dR, dI] = pol === 'h'
      ? [sn - rR, -rI, sn + rR, rI]
      : [ecR * sn - rR, ecI * sn - rI, ecR * sn + rR, ecI * sn + rI];
    const q = dR * dR + dI * dI;
    return [(nR * dR + nI * dI) / q, (nI * dR - nR * dI) / q];
  };
  const independent = (d, f, ht, hr, surf, pol) => {
    const lam = C / f, k = (2 * Math.PI) / lam;
    const dl = Math.hypot(d, ht - hr), dr = Math.hypot(d, ht + hr), delta = dr - dl;
    const [gR, gI] = gammaRef(Math.atan2(ht + hr, d), f, surf, pol);
    const c = Math.cos(k * delta), sI = Math.sin(k * delta);   // e^(-jk delta) = cos - j sin
    const re = 1 / dl + (gR * c + gI * sI) / dr, im = (gI * c - gR * sI) / dr;
    return -10 * Math.log10(((lam / (4 * Math.PI)) * Math.hypot(re, im)) ** 2);
  };
  let worst = 0;
  for (const d of [200, 700, 1500, 4000, 2e4, 1e5]) {
    for (const f of [1e6, 1e8, 9e8, 2.4e9]) {
      for (const surf of ['average', 'dry', 'wet', 'sea']) {
        for (const pol of ['h', 'v']) {
          for (const [ht, hr] of [[30, 2], [200, 10]]) {
            worst = Math.max(worst, Math.abs(independent(d, f, ht, hr, surf, pol) - G.twoRay({ d, f, ht, hr, surface: surf, pol }).loss));
          }
        }
      }
    }
  }
  check('matches the interference sum computed from the definition, over lossy ground in both polarisations', worst, 0, 1e-9);
  // the case that makes the propagation phase observable at all: a complex Gamma, where getting
  // the sign wrong moves the answer by several dB rather than by nothing
  check('the propagation phase has an observable sign', (() => {
    const right = G.twoRay({ d: 4467, f: 1e8, ht: 200, hr: 10, surface: 'sea', pol: 'v' }).loss;
    const ref = independent(4467, 1e8, 200, 10, 'sea', 'v');
    const lam = C / 1e8, k = (2 * Math.PI) / lam;
    const dl = Math.hypot(4467, 190), dr = Math.hypot(4467, 210), delta = dr - dl;
    const [gR, gI] = gammaRef(Math.atan2(210, 4467), 1e8, 'sea', 'v');
    const c = Math.cos(k * delta), sI = Math.sin(k * delta);
    const re = 1 / dl + (gR * c - gI * sI) / dr, im = (gI * c + gR * sI) / dr;  // the wrong sign
    const wrong = -10 * Math.log10(((lam / (4 * Math.PI)) * Math.hypot(re, im)) ** 2);
    return Math.abs(right - ref) < 1e-9 && Math.abs(right - wrong) > 3;
  })(), true);
  check('far out it becomes (hₜ hᵣ / d²)² exactly', G.twoRay({ d: 1e5, f: 900e6, ht: 30, hr: 2, surface: 'pec' }).loss, G.twoRayAsymptote(1e5, 30, 2), { abs: 0.01 });
  check('…which is 40 dB per decade, not 20', G.twoRayAsymptote(1e5, 30, 2) - G.twoRayAsymptote(1e4, 30, 2), 40, 1e-9);
  check('…and has no frequency in it at all', (() => {
    const at = (f) => G.twoRay({ d: 1e5, f, ht: 30, hr: 2, surface: 'pec' }).loss;
    return Math.abs(at(100e6) - at(5.8e9));
  })(), 0, 0.02);
  check('free space has plenty of frequency in it, for contrast', fspl(1e5, 5.8e9) - fspl(1e5, 100e6), 20 * Math.log10(5.8e9 / 100e6), 1e-9);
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

  // two equal rays adding in phase is |1+1|^2 = 4, so two-ray can beat free space by at most
  // 6.02 dB and never by more, whatever the surface, polarisation, geometry or frequency
  check('two-ray never beats free space by more than 6.02 dB', (() => {
    let worst = 0;
    for (const surf of G.SURFACES.map((x) => x[0])) {
      for (const pol of ['h', 'v']) {
        for (const f of [1e6, 1e8, 1e9, 5e9]) {
          for (const ht of [2, 30, 200]) {
            for (const hr of [0.5, 2, 50]) {
              for (let ld = 1; ld <= 5.5; ld += 0.05) {
                const d = 10 ** ld;
                worst = Math.max(worst, fspl(d, f) - G.twoRay({ d, f, ht, hr, surface: surf, pol }).loss);
              }
            }
          }
        }
      }
    }
    return worst <= 6.0206 + 1e-6;
  })(), true);
  // and the bound is reached: vertical polarisation off a perfect mirror has Γ = +1, so at
  // grazing incidence the two rays arrive in phase and the sum is exactly doubled
  check('…and it reaches that bound with a perfect mirror', (() => {
    let worst = 0;
    for (let ld = 1; ld <= 5.5; ld += 0.002) {
      const d = 10 ** ld;
      worst = Math.max(worst, fspl(d, 1e6) - G.twoRay({ d, f: 1e6, ht: 2, hr: 0.5, surface: 'pec', pol: 'v' }).loss);
    }
    return Math.abs(worst - 6.0206) < 0.01;
  })(), true);

  mark('reach: the path models run backwards');
  // Each inverse is checked by running its answer forwards again through the model it inverts,
  // and the anchor against the closed form at a frequency where the breakpoint is in the near field.
  for (const [f, ht, hr] of [[1e6, 30, 2], [14.2e6, 30, 2], [146e6, 30, 2], [2.437e9, 10, 1.5]]) {
    for (const allowed of [40, 90, 140]) {
      const d = G.dualSlopeReach(allowed, f, ht, hr);
      check(`dual slope at ${f / 1e6} MHz, ${allowed} dB: the reach costs exactly the budget`, G.dualSlopeLoss(d, f, ht, hr), allowed, 1e-9);
    }
  }
  check('the dual-slope anchor is never inside the near field', (() => {
    for (let lf = 5; lf <= 10.5; lf += 0.05) for (const [ht, hr] of [[1, 0.5], [30, 2], [300, 50]]) {
      const f = 10 ** lf;
      if (G.dualSlopeAnchor(f, ht, hr) < nearField(f) - 1e-9) return false;
    }
    return true;
  })(), true);
  {
    // AM broadcast with 30 m and 2 m masts: 4hh/λ is 0.8 m, deep in the 47.7 m near field. The
    // slope starts at λ/2π instead, where free space is 20 log₁₀ 2 at any frequency.
    const f = 1e6, lam = C / f, allowed = 115;
    check('at 1 MHz the 40 dB/decade slope starts at λ/2π, not at the breakpoint',
      G.dualSlopeReach(allowed, f, 30, 2), (lam / (2 * Math.PI)) * 10 ** ((allowed - 20 * Math.log10(2)) / 40), 1e-9);
    check('…which is about 25 km for AM broadcast’s budget, not the 3 km a −30 dB anchor gave', G.dualSlopeReach(allowed, f, 30, 2) / 1e3, 25, { abs: 1 });
  }
  check('above the breakpoint, 10 dB more budget is a decade-quarter more reach', G.dualSlopeReach(150, 900e6, 30, 2) / G.dualSlopeReach(140, 900e6, 30, 2), 10 ** 0.25, 1e-9);
  check('inside it, the dual slope is free space', G.dualSlopeReach(60, 900e6, 30, 2), (C / 900e6) / (4 * Math.PI) * 10 ** (60 / 20), 1e-9);
  for (const n of [2, 2.9, 3.8]) for (const f of [1e6, 9e8]) {
    const d = G.logDistanceReach(130, f, n);
    check(`log-distance reach, n = ${n} at ${f / 1e6} MHz, runs forwards to the budget`, G.logDistance(d, f, n), 130, 1e-9);
  }
  check('n = 2 reaches exactly as far as free space', G.logDistanceReach(130, 9e8, 2), (C / 9e8) / (4 * Math.PI) * 10 ** (130 / 20), 1e-9);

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
  check('a fit through 8 dB of scatter still finds the exponent', noisy.n, 3.2, { abs: 0.25 });
  check('…and recovers the spread it was given', noisy.sigma, 8, { abs: 1.5 });
  check('the scatter is the same every time for a seed', G.samples([100, 200], 900e6, 3, 8, 5)[1], G.samples([100, 200], 900e6, 3, 8, 5)[1], 0);
  check('a different seed is different scatter', G.samples([100, 200], 900e6, 3, 8, 5)[1] !== G.samples([100, 200], 900e6, 3, 8, 6)[1], true);
}
