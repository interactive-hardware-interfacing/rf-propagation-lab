// Golden numbers: what each tab's core computes at the tab's default settings, frozen in
// bench/golden.json. A change that moves one fails here until it is re-frozen on purpose
// (`npm run freeze`, and say why in the commit).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as LB from '../../core/linkbudget.js';
import * as N from '../../core/noise.js';
import * as P from '../../core/pathloss.js';
import { byId, MODES, SYSTEMS } from '../../core/systems.js';
import * as TE from '../../core/terrain.js';
import * as GR from '../../core/ground.js';
import * as FD from '../../core/fading.js';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'golden.json');

/** The defaults each tab starts from. bench/tests/tabs.js checks these against the tabs' own compute(). */
function numbers() {
  const out = {};
  const s = byId('lora'), m = MODES[s.mode];
  const p = { power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0,
    f: s.f, d: s.d, bw: m.bw, nf: s.nf, snr: m.snr, env: 'quiet', margin: 10 };
  const b = LB.budget(p);
  Object.assign(out, {
    budget_pathloss: b.pathLoss, budget_prx: b.prx, budget_floor: b.floor.dBm,
    budget_sens: b.sensitivity, budget_margin: b.margin, budget_maxloss: b.maxPathLoss,
    budget_range_km: LB.maxRange(p) / 1000,
  });
  // the Noise tab, at its defaults: 144 MHz, SSB, quiet rural, 6 dB radio, 3 dB feedline, no preamp
  const nm = MODES.ssb, nNone = N.chain([{ gain: -3, nf: 3 }, { gain: 0, nf: 6 }]);
  const nMast = N.chain([{ gain: 20, nf: 0.5 }, { gain: -3, nf: 3 }, { gain: 0, nf: 6 }]);
  const nRadio = N.chain([{ gain: -3, nf: 3 }, { gain: 20, nf: 0.5 }, { gain: 0, nf: 6 }]);
  Object.assign(out, {
    noise_nf_none: nNone.nf, noise_nf_mast: nMast.nf, noise_nf_radio: nRadio.nf,
    noise_tsys_none: nNone.tSys,
    noise_floor_default: N.noiseFloor(144e6, nm.bw, nNone.nf, 'quiet').dBm,
    noise_sens_default: N.sensitivity(N.noiseFloor(144e6, nm.bw, nNone.nf, 'quiet').dBm, nm.snr),
    noise_simple_default: N.thermalNoise(nm.bw, nNone.nf),
  });

  // the Terrain tab, at its defaults: a ridge, seed 4, 150 m of relief, 30 km at 900 MHz,
  // a 200 m mast to a 20 m one, standard refraction
  const th = TE.generate('ridge', { seed: 4, relief: 150, n: 400 });
  const tb = { heights: th, length: 30e3, hTx: 200, hRx: 20, f: 900e6 };
  const tFull = TE.analyze({ ...tb, flat: false }), tFlat = TE.analyze({ ...tb, flat: true });
  Object.assign(out, {
    terrain_loss_full: tFull.loss, terrain_loss_flat: tFlat.loss,
    terrain_v_full: tFull.v, terrain_pinch_full: tFull.pinch,
    terrain_bulge_mid: tFull.midBulge,
    terrain_horizon_30m_km: TE.horizonDistance(30) / 1000,
    terrain_ridge_peak_m: Math.max(...th),
  });

  // the Free space tab at its defaults: 10 km, 2.4 GHz, 10 dBi ends, a 1.2 m dish at 55 %
  Object.assign(out, {
    fs_loss_default: P.fspl(10e3, 2.4e9),
    fs_iso_aperture_2g4: P.aperture(1, 2.4e9),
    fs_dish_gain_2g4: P.gainFromAperture(Math.PI * 0.6 ** 2, 2.4e9, 0.55),
    fs_range_140dB_km: P.rangeForLoss(140, 2.4e9) / 1000,
  });

  // the Ground tab at its defaults: 3 km, 900 MHz, 30 m to 2 m, average ground, horizontal
  const gp = { d: 3e3, f: 900e6, ht: 30, hr: 2, surface: 'average', pol: 'h' };
  const gq = GR.twoRay(gp);
  Object.assign(out, {
    gr_two_ray: gq.loss, gr_free_space: P.fspl(gp.d, gp.f),
    gr_asymptote: GR.twoRayAsymptote(gp.d, gp.ht, gp.hr),
    gr_breakpoint_m: GR.breakpoint(gp.ht, gp.hr, P.C / gp.f),
    gr_gamma: gq.gamma, gr_delta_waves: gq.deltaWaves,
    gr_logdistance_suburban: GR.logDistance(gp.d, gp.f, 2.9),
  });

  // the Fading tab at its defaults: Rayleigh, one branch, 99 % wanted
  Object.assign(out, {
    fd_rayleigh_99: FD.rayleighMargin(0.99),
    fd_rayleigh_999: FD.rayleighMargin(0.999),
    fd_rician_k4_at10: FD.ricianOutage(10, 4),
    fd_shadow_99_sigma8: FD.shadowMargin(0.99, 8),
    fd_two_branch_99: FD.marginFor(0.99, { dist: 'rayleigh', branches: 2 }),
  });

  // the Systems tab at its defaults: free space, 10 dB of fade margin, quiet rural
  const sysRows = SYSTEMS.map((sy) => {
    const mm = MODES[sy.mode];
    return LB.budget({ power: sy.power, lineTx: sy.lineTx, gTx: sy.gTx, gRx: sy.gRx, lineRx: sy.lineRx,
      misc: 0, f: sy.f, d: sy.d, bw: mm.bw, nf: sy.nf, snr: mm.snr, env: 'quiet', margin: 10 });
  });
  const reaches = sysRows.map((b, i) => P.rangeForLoss(b.maxPathLoss, SYSTEMS[i].f));
  Object.assign(out, {
    sy_reach_spread_decades: Math.log10(Math.max(...reaches) / Math.min(...reaches)),
    sy_widest_budget_dB: Math.max(...sysRows.map((b) => b.maxPathLoss)),
    sy_narrowest_budget_dB: Math.min(...sysRows.map((b) => b.maxPathLoss)),
  });

  out.fspl_1km_1MHz = P.fspl(1000, 1e6);
  out.noise_125k_6 = N.thermalNoise(125e3, 6);
  out.external_7MHz_res = N.externalNoiseFigure(7e6, 'residential');
  return out;
}

export function goldenChecks(check, mark, { freeze = false } = {}) {
  mark('golden: default-view numbers');
  const now = numbers();
  if (freeze || !existsSync(FILE)) {
    writeFileSync(FILE, JSON.stringify(now, null, 2) + '\n');
    console.log(`  wrote ${Object.keys(now).length} numbers to bench/golden.json`);
    return;
  }
  const want = JSON.parse(readFileSync(FILE, 'utf8'));
  for (const [k, v] of Object.entries(want)) check(`golden ${k}`, now[k], v, 1e-6);
  check('no golden number dropped or added', Object.keys(now).sort().join() === Object.keys(want).sort().join(), true);
}
