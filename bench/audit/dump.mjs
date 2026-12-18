// Dump the lab's own numbers for every audited case, for bench/audit/ref.py to re-derive from
// scratch. Nothing here checks anything; it only records what the lab says.
//
//   node bench/audit/dump.mjs > bench/audit/lab.json
//   python3 -I bench/audit/ref.py bench/audit/lab.json

import * as P from '../../core/pathloss.js';
import * as N from '../../core/noise.js';
import * as LB from '../../core/linkbudget.js';
import * as T from '../../core/terrain.js';
import * as G from '../../core/ground.js';
import * as F from '../../core/fading.js';
import { SYSTEMS, MODES } from '../../core/systems.js';
import * as AT from '../../core/atmospheric.js';
import { P372_ATMOS } from '../../core/p372atmos.js';
import { mulberry32 } from '../../core/rng.js';

const out = { pathloss: [], noise: [], chain: [], budget: [], terrain: [], knife: [], tworay: [], reflection: [], clutter: [], fading: [], boundaries: [], atmos: { coeff: P372_ATMOS, rows: [] } };

for (const [d, f] of [[1e3, 1e6], [1e4, 9e8], [3.844e8, 1.296e9], [1, 1e10]]) {
  out.pathloss.push({ d, f, fspl: P.fspl(d, f), aperture_iso: P.aperture(1, f), range140: P.rangeForLoss(140, f) });
}
for (const [area, f, eta] of [[1.13097, 2.4e9, 0.55], [7.06858, 1.42e9, 0.6], [0.0314159, 1e10, 0.5]]) {
  out.pathloss.push({ area, f, eta, gain: P.gainFromAperture(area, f, eta) });
}

for (const [f, bw, nf, env] of [[1e6, 1e4, 8, 'rural'], [1e6, 1e4, 8, 'quiet'], [3e6, 2.4e3, 10, 'galactic'], [1.44e8, 2.4e3, 6, 'quiet'], [2e8, 2.4e3, 6, 'city'], [9.15e8, 1.25e5, 6, 'city'], [2.437e9, 2e7, 6, 'residential'], [5e4, 500, 10, 'city'], [2e6, 2.4e3, 10, 'galactic'], [4e6, 2.4e3, 10, 'galactic'], [7e6, 2.4e3, 10, 'quiet'], [20e6, 2.4e3, 10, 'galactic']]) {
  const q = N.noiseFloor(f, bw, nf, env);
  out.noise.push({ f, bw, nf, env, fa: q.fa, total: q.total, dBm: q.dBm, thermal: N.thermalNoise(bw, nf) });
}
for (const stages of [
  [{ gain: -3, nf: 3 }, { gain: 0, nf: 6 }],
  [{ gain: 20, nf: 0.5 }, { gain: -3, nf: 3 }, { gain: 0, nf: 6 }],
  [{ gain: -3, nf: 3 }, { gain: 20, nf: 0.5 }, { gain: 0, nf: 6 }],
  [{ gain: 17, nf: 0.8 }, { gain: -4.5, nf: 4.5 }, { gain: 0, nf: 7 }],
]) {
  const c = N.chain(stages);
  out.chain.push({ stages, nf: c.nf, tSys: c.tSys, gain: c.gain, parts: c.parts.map((p) => p.t) });
}

for (const s of SYSTEMS) {
  const m = MODES[s.mode];
  const p = { power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0,
    f: s.f, d: s.d, bw: m.bw, nf: s.nf, snr: m.snr, env: 'quiet', margin: 10 };
  const b = LB.budget(p);
  out.budget.push({ id: s.id, p, eirp: b.eirp, prx: b.prx, floor: b.floor.dBm, fa: b.floor.fa,
    nfSystem: b.nfSystem, sensitivity: b.sensitivity, snr: b.snr, margin: b.margin,
    maxPathLoss: b.maxPathLoss, maxRange: LB.maxRange(p) });
}

for (const [h, k] of [[30, 4 / 3], [100, 1], [2, 2], [200, 4 / 3]]) out.terrain.push({ kind: 'horizon', h, k, v: T.horizonDistance(h, k) });
for (const [d1, d2, k] of [[25e3, 25e3, 4 / 3], [10e3, 40e3, 1], [15e3, 15e3, 2]]) out.terrain.push({ kind: 'bulge', d1, d2, k, v: T.bulge(d1, d2, k) });
for (const [d1, d2, f, n] of [[25e3, 25e3, 2e9, 1], [5e3, 45e3, 9e8, 1], [25e3, 25e3, 2e9, 3]]) out.terrain.push({ kind: 'fresnel', d1, d2, f, n, v: T.fresnelRadius(d1, d2, P.C / f, n) });
for (const v of [-0.7, -0.4, -0.1, 0, 0.3, 0.8, 1.5, 2.5, 4, 6]) out.knife.push({ v, loss: T.knifeEdgeLoss(v) });
{
  const heights = Array.from(T.generate('ridge', { seed: 4, relief: 150, n: 400 }));
  const base = { length: 30e3, hTx: 200, hRx: 20, f: 9e8, k: 4 / 3 };
  for (const flat of [false, true]) {
    const a = T.analyze({ heights, ...base, flat });
    out.terrain.push({ kind: 'analyze', ...base, flat, heights: flat ? undefined : heights,
      v: a.v, loss: a.loss, pinch: a.pinch, worst: a.worst, midBulge: a.midBulge, yTx: a.yTx, yRx: a.yRx });
  }
}

for (const [d, f, ht, hr, surface, pol] of [
  [3e3, 9e8, 30, 2, 'average', 'h'], [300, 9e8, 30, 2, 'average', 'h'], [1e5, 9e8, 30, 2, 'pec', 'h'],
  [2e3, 2.4e9, 15, 1.5, 'wet', 'v'], [5e3, 1.5e8, 50, 3, 'sea', 'v'], [800, 4.5e8, 25, 2, 'dry', 'h'],
]) {
  const q = G.twoRay({ d, f, ht, hr, surface, pol });
  out.tworay.push({ d, f, ht, hr, surface, pol, loss: q.loss, delta: q.delta, theta: q.theta, gamma: q.gamma, gammaPhase: q.gammaPhase, asym: G.twoRayAsymptote(d, ht, hr), breakpoint: G.breakpoint(ht, hr, P.C / f) });
}
for (const [theta, f, surface, pol] of [
  [0.01, 9e8, 'average', 'h'], [0.3, 9e8, 'average', 'v'], [0.8, 2.4e9, 'wet', 'h'],
  [0.15, 1e8, 'sea', 'v'], [1.2, 1e9, 'dry', 'v'], [0.05, 1e7, 'average', 'v'],
]) {
  const r = G.reflection(theta, f, surface, pol);
  out.reflection.push({ theta, f, surface, pol, re: r[0], im: r[1] });
}
{
  const ds = Array.from({ length: 60 }, (_, i) => 10 * 10 ** (i / 20));
  for (const [n, sigma, seed] of [[3.2, 8, 4], [2.4, 4, 9]]) {
    const ls = G.samples(ds, 9e8, n, sigma, seed);
    const fit = G.fitExponent(ds, ls, 9e8);
    out.clutter.push({ ds, f: 9e8, n, sigma, seed, losses: Array.from(ls), fitN: fit.n, fitSigma: fit.sigma });
  }
  out.clutter.push({ kind: 'logdistance', pts: [[5e3, 9e8, 2], [1e4, 9e8, 3.5], [200, 2.4e9, 2.9]].map(([d, f, n]) => ({ d, f, n, v: G.logDistance(d, f, n) })) });
}

for (const d of [0, 3, 10, 20, 30]) out.fading.push({ kind: 'rayleigh', d, outage: F.rayleighOutage(d) });
for (const a of [0.9, 0.99, 0.999, 0.9999]) out.fading.push({ kind: 'rayleighMargin', a, margin: F.rayleighMargin(a) });
for (const k of [0.5, 2, 4, 10, 25]) for (const d of [3, 6, 10, 15, 20]) out.fading.push({ kind: 'rician', k, d, outage: F.ricianOutage(d, k) });
for (const z of [0, 0.5, 1, 1.96, 2.33, 3.09, 4]) out.fading.push({ kind: 'normalQ', z, q: F.normalQ(z) });
for (const [sigma, a] of [[8, 0.99], [6, 0.999], [10, 0.9]]) out.fading.push({ kind: 'shadowMargin', sigma, a, margin: F.shadowMargin(a, sigma) });
for (const [dist, k, sigma, branches, a] of [['rayleigh', 0, 8, 1, 0.99], ['rayleigh', 0, 8, 2, 0.99], ['rayleigh', 0, 8, 3, 0.999], ['rician', 6, 8, 2, 0.99], ['shadow', 0, 8, 2, 0.99]]) {
  out.fading.push({ kind: 'marginFor', dist, k, sigma, branches, a, margin: F.marginFor(a, { dist, k, sigma, branches }) });
}

for (const f of [1e5, 1e6, 1e7, 4.77e7, 1e8, 9e8, 1e10]) {
  out.boundaries.push({ kind: 'nearField', f, v: P.nearField(f) });
  out.boundaries.push({ kind: 'refDistance', f, v: G.referenceDistance(f) });
}
for (const [D, f] of [[1.2, 2.4e9], [30, 1e11], [30, 1e9], [0.05, 1e11]]) out.boundaries.push({ kind: 'farField', D, f, v: P.farField(D, f) });

// atmospheric noise: every preset site, season, block and a spread of frequencies, then random
// points on the globe so the map is checked away from the presets too. The coefficients go in
// the dump so ref.py can re-read them; ref.py checks them against the ITU's own files when given.
const atmRow = (lat, lon, season, block, f) => ({ lat, lon, season, block, f, ...AT.atmosphericNoise({ lat, lon, season, block, f }) });
for (const site of AT.SITES) for (const [season] of AT.SEASONS) for (let block = 0; block < 6; block++) {
  for (const f of [1e4, 1e5, 5e5, 1e6, 3.5e6, 7e6, 14e6, 25e6, 30e6]) out.atmos.rows.push(atmRow(site.lat, site.lon, season, block, f));
}
{
  const r = mulberry32(372);
  for (let i = 0; i < 200; i++) {
    const lat = -89 + 178 * r(), lon = -180 + 360 * r(), f = 10 ** (4 + (Math.log10(3e7) - 4) * r());
    out.atmos.rows.push(atmRow(lat, lon, AT.SEASONS[i % 4][0], i % 6, f));
  }
}

out.atmos.combine = [];
for (const parts of [
  [[60.73265, 10.60091, 8.277667], [76.8, 11.0, 6.7], [52.0, 2.0, 2.0]],
  [[50, 15, 9], [45, 6, 4]],
  [[88, 16.1, 9.5], [53.6, 9.2, 4.6]],
  [[30, 5, 4], [30, 5, 4], [30, 5, 4]],
  [[70, 3, 13], [20, 11, 6.7]],
]) {
  const r = AT.combineNoise(parts.map(([fa, du, dl]) => ({ fa, du, dl })));
  out.atmos.combine.push({ parts, fam: r.fam, du: r.du, dl: r.dl });
}

process.stdout.write(JSON.stringify(out, null, 1));
