// Terrain: the closed forms, and the one case where a genuinely independent answer exists.
//
// The knife-edge check is the interesting one. core/terrain.js uses the ITU-R P.526 fit; here
// the same loss is recomputed from the Fresnel integrals themselves, by numerical integration
// that shares no code and no constants with the lab:
//
//     F(v) = (1+j)/2 ∫ᵥ^∞ exp(−jπt²/2) dt,   |F(v)|² = (A² + B²)/2
//     A = ½ − C(v),  B = ½ − S(v),   loss = −10 log₁₀((A² + B²)/2)
//
// C and S are integrated by Simpson's rule. The two agree to about a tenth of a dB, which is
// the fit's advertised accuracy and is the number the check holds it to.

import * as T from '../../core/terrain.js';
import { C as LIGHT } from '../../core/pathloss.js';

const simpson = (f, a, b, n = 20000) => {
  const h = (b - a) / n;
  let s = f(a) + f(b);
  for (let i = 1; i < n; i++) s += (i % 2 ? 4 : 2) * f(a + i * h);
  return (s * h) / 3;
};
const fresnelC = (v) => simpson((t) => Math.cos((Math.PI * t * t) / 2), 0, v);
const fresnelS = (v) => simpson((t) => Math.sin((Math.PI * t * t) / 2), 0, v);
/** Knife-edge loss straight from the Fresnel integrals, for the lab's fit to be checked against. */
function exactKnifeEdge(v) {
  const A = 0.5 - fresnelC(v), B = 0.5 - fresnelS(v);
  return -10 * Math.log10((A * A + B * B) / 2);
}

export function terrainChecks(check, mark) {
  mark('terrain: the effective Earth');
  check('the horizon is 4.12√h km at k = 4/3', T.horizonDistance(100) / 1000, 4.12 * Math.sqrt(100), { abs: 0.02 });
  check('…at any height', T.horizonDistance(9) / 1000, 4.12 * 3, { abs: 0.02 });
  check('a true sphere brings the horizon in by √(4/3)', T.horizonDistance(50, 4 / 3) / T.horizonDistance(50, 1), Math.sqrt(4 / 3), 1e-12);
  check('ducting pushes it out', T.horizonDistance(50, 2) > T.horizonDistance(50, 4 / 3), true);
  check('an antenna on the ground sees nothing', T.horizonDistance(0), 0, 0);
  check('the bulge at mid-path of a 50 km link is 36.8 m', T.bulge(25e3, 25e3), 36.79, { abs: 0.05 });
  check('the bulge is zero at both ends', T.bulge(0, 50e3) + T.bulge(50e3, 0), 0, 0);
  check('the bulge is symmetric', T.bulge(10e3, 40e3), T.bulge(40e3, 10e3), 1e-12);
  check('the bulge is largest in the middle', T.bulge(25e3, 25e3) > T.bulge(10e3, 40e3), true);
  check('a bigger k is a flatter Earth', T.bulge(25e3, 25e3, 2) < T.bulge(25e3, 25e3, 1), true);
  check('k = 4/3 is the standard condition in the table', T.REFRACTION.find((r) => r[0] === 'std')[2], 4 / 3, 1e-12);

  mark('terrain: Fresnel zones');
  const lambda = LIGHT / 2e9;
  check('F₁ at mid-path of a 50 km link at 2 GHz is 43.3 m', T.fresnelRadius(25e3, 25e3, lambda), 43.29, { abs: 0.05 });
  check('F₁ is widest in the middle', T.fresnelRadius(25e3, 25e3, lambda) > T.fresnelRadius(5e3, 45e3, lambda), true);
  check('F₁ closes to nothing at the antenna', T.fresnelRadius(0, 50e3, lambda), 0, 1e-12);
  check('F₁ goes as √λ: four times the wavelength is twice the radius', T.fresnelRadius(25e3, 25e3, 4 * lambda) / T.fresnelRadius(25e3, 25e3, lambda), 2, 1e-12);
  check('the nth zone goes as √n', T.fresnelRadius(25e3, 25e3, lambda, 4) / T.fresnelRadius(25e3, 25e3, lambda), 2, 1e-12);
  check('v = √2 h / F₁', T.fresnelParameter(20, 25e3, 25e3, lambda), (Math.SQRT2 * 20) / T.fresnelRadius(25e3, 25e3, lambda), 1e-12);
  check('v is negative when the edge is below the ray', T.fresnelParameter(-20, 25e3, 25e3, lambda) < 0, true);

  mark('terrain: knife-edge diffraction');
  check('grazing the ray already costs 6 dB', T.knifeEdgeLoss(0), 6.02, { abs: 0.02 });
  check('the fit meets zero continuously at v = −0.78', T.knifeEdgeLoss(-0.78), 0, 1e-6);
  check('well below the ray there is no diffraction loss', T.knifeEdgeLoss(-3), 0, 0);
  check('loss never falls as the edge rises', (() => {
    let prev = -1;
    for (let v = -1; v < 6; v += 0.01) { const j = T.knifeEdgeLoss(v); if (j < prev - 1e-9) return false; prev = j; }
    return true;
  })(), true);
  // against the Fresnel integrals, computed here from the definition
  let worst = 0;
  for (const v of [-0.7, -0.5, -0.2, 0, 0.2, 0.5, 1, 1.5, 2, 2.5, 3, 4, 5]) {
    worst = Math.max(worst, Math.abs(exactKnifeEdge(v) - T.knifeEdgeLoss(v)));
  }
  check('the P.526 fit matches the Fresnel integrals to a tenth of a dB', worst < 0.15, true);
  check('…at v = 1, where the table says 14 dB', exactKnifeEdge(1), 13.86, { abs: 0.02 });

  mark('terrain: generated ground');
  for (const [id] of T.PRESETS) {
    const g = T.generate(id, { seed: 7, relief: 300, n: 400 });
    const lo = Math.min(...g), hi = Math.max(...g);
    check(`${id}: lands in [0, relief] and is finite`, Array.from(g).every(Number.isFinite) && lo >= -1e-9 && hi <= 300 + 1e-9, true);
    check(`${id}: is the same ground every time for a seed`, T.generate(id, { seed: 7, relief: 300, n: 400 })[137], g[137], 0);
  }
  check('flat ground is flat', Math.max(...T.generate('flat', { seed: 2, relief: 300, n: 400 })) < 10, true);
  check('a ridge reaches the full relief', Math.max(...T.generate('ridge', { seed: 2, relief: 300, n: 400 })), 300, 1e-9);
  check('a different seed is different ground', T.generate('rolling', { seed: 1, relief: 300, n: 400 })[200] !== T.generate('rolling', { seed: 2, relief: 300, n: 400 })[200], true);

  mark('terrain: reading a path profile');
  const flatGround = new Float64Array(400);
  const base = { heights: flatGround, length: 50e3, hTx: 30, hRx: 30, f: 900e6 };
  const flat = T.analyze({ ...base, flat: true }), curved = T.analyze({ ...base, flat: false });
  // 30 m of clearance over 50 km at 900 MHz leaves the line of sight clear and the first Fresnel
  // zone half blocked, which is not free: the whole point of the clearance card
  check('a clear line of sight is not the same as a clear path', flat.loss > 0.5 && flat.loss < 1.5, true);
  check('…and the line of sight really is clear', flat.pinch > 0, true);
  // the model puts the free/not-free boundary at v = -0.78, i.e. 0.55 F1; the 0.6 rule clears it
  check('0.6 F₁ of clearance costs exactly nothing', T.knifeEdgeLoss(-Math.SQRT2 * 0.6), 0, 0);
  check('0.5 F₁ of clearance does not', T.knifeEdgeLoss(-Math.SQRT2 * 0.5) > 0, true);
  check('a genuinely clear path costs nothing', T.analyze({ ...base, hTx: 300, hRx: 300, flat: true }).loss, 0, 0);
  check('the surfaces differ by exactly the bulge at mid-path', curved.surface[200] - flat.surface[200], T.bulge((50e3 * 200) / 399, 50e3 - (50e3 * 200) / 399), 1e-9);
  check('the curved Earth obstructs the same path', curved.loss > 6, true);
  check('the ray is straight between the two antennas', curved.ray[200], (curved.yTx + curved.yRx) / 2, 1e-9);
  check('clearance is the ray less the surface', curved.clear[137], curved.ray[137] - curved.surface[137], 1e-12);
  check('the pinch ratio and v agree: v = −√2 × clearance/F₁', curved.vs[150], (-Math.SQRT2 * curved.clear[150]) / curved.f1[150], 1e-9);
  check('mid-path bulge is reported', curved.midBulge, T.bulge(25e3, 25e3), 1e-9);
  check('the flat model reports no bulge', flat.midBulge, 0, 0);
  // deliberate: a flat Earth has no horizon, and the tab says so rather than printing a number
  check('a flat Earth has no horizon at all', Number.isFinite(flat.horizonTx), false);
  check('a curved one does', Number.isFinite(curved.horizonTx) && curved.horizonTx > 0, true);
  // raising the transmitter lifts the ray everywhere, so it can never cost more diffraction
  check('more mast never costs more loss', (() => {
    const h = T.generate('ridge', { seed: 5, relief: 400, n: 400 });
    let prev = Infinity;
    for (let m = 1; m <= 300; m += 3) {
      const l = T.analyze({ heights: h, length: 40e3, hTx: m, hRx: 10, f: 900e6 }).loss;
      if (l > prev + 1e-9) return false;
      prev = l;
    }
    return true;
  })(), true);
  check('a ridge in the way is found, and it is where the ridge is', (() => {
    const h = T.generate('ridge', { seed: 5, relief: 400, n: 400 });
    const a = T.analyze({ heights: h, length: 40e3, hTx: 30, hRx: 10, f: 900e6 });
    const peak = Array.from(h).indexOf(Math.max(...h));
    return a.loss > 6 && Math.abs(a.worst - peak) < 40;
  })(), true);
  check('diffraction loss is never negative, on any ground the lab can generate', (() => {
    for (const preset of T.PRESETS.map((q) => q[0])) {
      for (const seed of [1, 2, 3]) {
        for (const relief of [50, 500, 2000]) {
          for (const L of [2e3, 3e4, 3e5]) {
            const h = T.generate(preset, { seed, relief, n: 300 });
            for (const ht of [1, 50, 300]) {
              if (T.analyze({ heights: h, length: L, hTx: ht, hRx: 10, f: 9e8 }).loss < 0) return false;
            }
          }
        }
      }
    }
    return true;
  })(), true);
  check('a path with a valley under it stays clear', (() => {
    const h = T.generate('valley', { seed: 4, relief: 300, n: 400 });
    return T.analyze({ heights: h, length: 20e3, hTx: 30, hRx: 30, f: 900e6, flat: true }).lineOfSight;
  })(), true);
}
