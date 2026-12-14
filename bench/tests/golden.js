// Golden numbers: what each tab's core computes at the tab's default settings, frozen in
// bench/golden.json. A change that moves one fails here until it is re-frozen on purpose
// (`npm run freeze`, and say why in the commit).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import * as LB from '../../core/linkbudget.js';
import * as N from '../../core/noise.js';
import * as P from '../../core/pathloss.js';
import { byId, MODES } from '../../core/systems.js';

const FILE = join(dirname(fileURLToPath(import.meta.url)), '..', 'golden.json');

/** The defaults each tab starts from (keep in step with the tabs' init). */
function numbers() {
  const out = {};
  const s = byId('lora'), m = MODES[s.mode];
  const p = { power: s.power, lineTx: s.lineTx, gTx: s.gTx, gRx: s.gRx, lineRx: s.lineRx, misc: 0,
    f: s.f, d: s.d, bw: m.bw, nf: s.nf, snr: m.snr, env: 'rural', margin: 10 };
  const b = LB.budget(p);
  Object.assign(out, {
    budget_pathloss: b.pathLoss, budget_prx: b.prx, budget_floor: b.floor.dBm,
    budget_sens: b.sensitivity, budget_margin: b.margin, budget_maxloss: b.maxPathLoss,
    budget_range_km: LB.maxRange(p) / 1000,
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
