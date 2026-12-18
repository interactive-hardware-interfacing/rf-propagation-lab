// Mutation testing: does the bench actually constrain the physics, or does it just agree with
// whatever the lab happens to compute?
//
// Every mutation below is a small, plausible wrong answer - a dropped term, a flipped sign, a
// constant off by a bit - in core/, or a bug of the kind found in app/tabs/. A mutation that the bench FAILS on is "killed": some check was really
// pinning that behaviour. A mutation that SURVIVES is a hole: the lab could be wrong there and
// nothing would notice.
//
//   node bench/mutate.mjs            all of them
//   node bench/mutate.mjs pathloss   just one module's
//
// Runs against a scratch copy of the repo, so the working tree is never touched.

import { cpSync, readFileSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/** [module, label, find, replace] - `find` must appear exactly once in the file. */
const MUTATIONS = [
  ['core/pathloss.js', 'FSPL constant off by 0.05 dB', '- 147.55221677811662;', '- 147.60221677811662;'],
  ['core/pathloss.js', 'aperture uses 2pi instead of 4pi', '(4 * Math.PI)', '(2 * Math.PI)'],
  ['core/pathloss.js', 'gain from aperture drops the efficiency', '4 * Math.PI * area * eta', '4 * Math.PI * area'],

  ['core/pathloss.js', 'near-field boundary uses pi not 2pi', 'nearField = (f) => C / f / (2 * Math.PI)', 'nearField = (f) => C / f / Math.PI'],
  ['core/pathloss.js', 'Fraunhofer distance loses its factor of 2', 'farField = (D, f) => (2 * D * D)', 'farField = (D, f) => (D * D)'],
  ['core/ground.js', 'log-distance anchored at 1 m whatever the frequency', 'Math.max(1, nearField(f))', '1'],
  ['core/ground.js', 'clutter band claimed to run from DC', 'CLUTTER_BAND = [30e6, 6e9]', 'CLUTTER_BAND = [0, 6e9]'],
  ['core/noise.js', 'kT0 off by 0.1 dB', 'K_DBM_HZ = -173.97518719422812', 'K_DBM_HZ = -173.87518719422812'],
  ['core/noise.js', 'bandwidth term uses 20log10 not 10log10', 'K_DBM_HZ + 10 * Math.log10(bw)', 'K_DBM_HZ + 20 * Math.log10(bw)'],
  ['core/noise.js', 'P.372 city line off by a dB', 'city: [76.8, 27.7]', 'city: [77.8, 27.7]'],
  ['core/noise.js', 'P.372 quiet-rural slope copied from the other categories', 'quiet: [53.6, 28.6]', 'quiet: [53.6, 27.7]'],
  ['core/noise.js', 'galactic noise left out of the man-made environments', "if (env !== 'galactic') lin +=", "if (env !== 'galactic') lin ="],
  ['core/noise.js', 'antenna allowed colder than 290 K', 'FA_FLOOR_DB = 0;', 'FA_FLOOR_DB = -20;'],
  ['core/noise.js', 'noise factors added without removing the shared kT0B', '(10 ** (fa / 10) - 1) / L', '(10 ** (fa / 10)) / L'],
  ['core/noise.js', 'feedline raises the external noise instead of attenuating it', '- 1) / L, fRx', '- 1) * L, fRx'],
  ['core/noise.js', 'Friis cascade forgets to divide by the gain ahead', 'tempFromNf(s.nf) / g', 'tempFromNf(s.nf)'],
  ['core/noise.js', 'noise temperature uses T0*F instead of T0*(F-1)', 'T0 * (10 ** (nf / 10) - 1)', 'T0 * (10 ** (nf / 10))'],

  ['core/linkbudget.js', 'the receive feedline is charged twice again', 'noiseFloor(p.f, p.bw, p.nf, p.env, p.lineRx)', 'noiseFloor(p.f, p.bw, p.nf + p.lineRx, p.env, 0)'],
  ['core/linkbudget.js', 'transmit feedline forgotten in EIRP', "prx: level, eirp: p.power - p.lineTx + p.gTx", "prx: level, eirp: p.power + p.gTx"],
  ['core/linkbudget.js', 'the cascade skips the transmit feedline step', "delta: -p.lineTx, kind: 'loss'", "delta: 0, kind: 'loss'"],
  ['core/linkbudget.js', 'sensitivity subtracts the required SNR instead of adding it', 'sensitivity(floor.dBm, p.snr)', 'sensitivity(floor.dBm, -p.snr)'],

  ['core/terrain.js', 'horizon drops the factor of 2', 'Math.sqrt(2 * k * EARTH_R * h)', 'Math.sqrt(k * EARTH_R * h)'],
  ['core/terrain.js', 'bulge uses kR not 2kR', '(d1 * d2) / (2 * k * EARTH_R)', '(d1 * d2) / (k * EARTH_R)'],
  ['core/terrain.js', 'Fresnel radius ignores the zone number', 'Math.sqrt((n * lambda * d1 * d2)', 'Math.sqrt((lambda * d1 * d2)'],
  ['core/terrain.js', 'knife-edge offset 6.9 -> 7.4', 'return 6.9 + 20 * Math.log10', 'return 7.4 + 20 * Math.log10'],
  ['core/terrain.js', 'Fresnel-Kirchhoff parameter loses its factor of 2', '(2 * (d1 + d2)) / (lambda * d1 * d2)', '((d1 + d2)) / (lambda * d1 * d2)'],
  ['core/terrain.js', 'diffraction cutoff moved from -0.78 to 0', 'if (!(v > -0.78)) return 0;', 'if (!(v > 0)) return 0;'],

  ['core/ground.js', 'breakpoint uses 2 h h / lambda', '(4 * ht * hr) / lambda', '(2 * ht * hr) / lambda'],
  ['core/ground.js', 'two-ray phase sign flipped', 'const phase = -k * delta;', 'const phase = k * delta;'],
  ['core/ground.js', 'reflection coefficient sign flipped for horizontal', "return cDiv(cSub([sin, 0], root), cAdd([sin, 0], root));", "return cDiv(cSub(root, [sin, 0]), cAdd([sin, 0], root));"],
  ['core/ground.js', 'conductivity term dropped from the permittivity', 'const ec = [s[2], -60 * lambda * s[3]];', 'const ec = [s[2], 0];'],
  ['core/ground.js', 'asymptote falls as d^3 not d^4', '(ht * hr) / (d * d)', '(ht * hr) / (d * d * d)'],
  ['core/ground.js', 'log-distance uses n not 10n', '10 * n * Math.log10', 'n * Math.log10'],
  ['core/ground.js', 'dual-slope anchored at the breakpoint even inside the near field', 'Math.max(breakpoint(ht, hr, C / f), referenceDistance(f))', 'breakpoint(ht, hr, C / f)'],
  ['core/ground.js', 'dual-slope reach uses 20 dB a decade past the anchor', 'a * 10 ** ((allowed - la) / 40)', 'a * 10 ** ((allowed - la) / 20)'],
  ['core/ground.js', 'log-distance reach forgets the anchor loss', 'd0 * 10 ** ((allowed - l0) / (10 * n))', 'd0 * 10 ** (allowed / (10 * n))'],

  ['core/fading.js', 'Rayleigh outage uses 10^(-D/20)', '-(10 ** (-marginDb / 10))', '-(10 ** (-marginDb / 20))'],
  ['core/fading.js', 'Rician density drops the exp(-K)', 'Math.exp(-k - (k + 1) * r * r + x)', 'Math.exp(-(k + 1) * r * r + x)'],
  ['core/fading.js', 'Rician envelope threshold uses /10 not /20', 'const r = 10 ** (-marginDb / 20);', 'const r = 10 ** (-marginDb / 10);'],
  ['core/fading.js', 'normal tail loses its sqrt(2)', 'Math.abs(z / Math.SQRT2)', 'Math.abs(z)'],
  ['core/fading.js', 'diversity multiplies instead of raising to the power', 'return one ** branches;', 'return one * branches;'],
  ['core/fading.js', 'the fade record ignores the diversity branches', 'for (let b = 1; b < branches; b++) {', 'for (let b = 1; b < 1; b++) {'],
  ['core/fading.js', 'the fade record draws Rayleigh for lognormal shadowing', "if (dist === 'shadow') {", "if (dist === 'never') {"],
  ['core/fading.js', 'fading envelope loses its line-of-sight component', 'const los = Math.sqrt(k / (k + 1))', 'const los = 0 * Math.sqrt(k / (k + 1))'],

  ['core/systems.js', 'a mode needs 3 dB less SNR than it does', "lora12: { name: 'LoRa chirp, SF12', snr: -20", "lora12: { name: 'LoRa chirp, SF12', snr: -23"],
  ['core/systems.js', 'LoRa bandwidth typed as 125 Hz not 125 kHz', "snr: -20, bw: 125e3", "snr: -20, bw: 125"],
  ['core/systems.js', 'Wi-Fi robust rate needs 3 dB more SNR than it does', "ofdmlow: { name: 'OFDM, BPSK 1/2', snr: 5", "ofdmlow: { name: 'OFDM, BPSK 1/2', snr: 8"],
  ['core/systems.js', 'a preset loses 10 dB of transmitter power', "id: 'lora', name: 'LoRa (915 MHz)', region: 'us', checked: 2026,\n    f: 915e6, power: 14", "id: 'lora', name: 'LoRa (915 MHz)', region: 'us', checked: 2026,\n    f: 915e6, power: 4"],

  ['core/atmospheric.js', 'southern sites read the northern frequency curves', 'const row = rlat < 0 ? block + 6 : block;', 'const row = block;'],
  ['core/atmospheric.js', 'longitude series taken over the full east longitude, not half of it', 'let q = rlng < 0 ? (rlng + 2 * Math.PI) / 2 : rlng / 2;', 'let q = rlng < 0 ? rlng + 2 * Math.PI : rlng;'],
  ['core/atmospheric.js', 'map loses its linear normalisation term', 'C.fakabp[2 * block] + C.fakabp[2 * block + 1] * q', 'C.fakabp[2 * block]'],
  ['core/atmospheric.js', 'frequency variable u off by a factor', '(8 * 2 ** Math.log10(mhz) - 11) / 4', '(8 * 2 ** Math.log10(mhz) - 11) / 2'],
  ['core/atmospheric.js', 'decile curves not held at 20 MHz', 'Math.log10(Math.min(mhz, 20))', 'Math.log10(mhz)'],
  ['core/atmospheric.js', 'time blocks read one block late', 'C.fakp[16 * 29 * block + 29 * j + k]', 'C.fakp[16 * 29 * ((block + 1) % 6) + 29 * j + k]'],
  ['app/tabs/atmos.js', 'the decile band drawn inverted where the ITU fit dips below zero', 'this.atmHi = sweep.map((s) => s.fa + Math.max(0, s.du));', 'this.atmHi = sweep.map((s) => s.fa + s.du);'],
  ['app/tabs/atmos.js', 'lightning left out of the total', 'this.total = Math.max(dbSum(this.other, this.a.fa), N.FA_FLOOR_DB);', 'this.total = Math.max(this.other, N.FA_FLOOR_DB);'],

  ['core/noise.js', 'galactic noise not shielded below foF2', 'if (f <= foF2) return 0;', 'if (f <= 0) return 0;'],
  ['core/noise.js', 'galactic noise at full strength from 2 foF2 instead of 3', 'if (f >= 3 * foF2) return 1;', 'if (f >= 2 * foF2) return 1;'],
  ['core/noise.js', 'tabs with no time of day assume the day ionosphere', 'export const FOF2_DEFAULT = IONOSPHERE.night.foF2;', 'export const FOF2_DEFAULT = IONOSPHERE.day.foF2;'],
  ['app/tabs/atmos.js', 'every time block gets the night ionosphere', 'this.iono = N.IONOSPHERE[N.BLOCK_IONOSPHERE[p.block]];', "this.iono = N.IONOSPHERE.night;"],
  ['app/tabs/noise.js', 'crossover searched from the bottom up again', 'const k = lfs.findIndex((lf) => g(10 ** lf) > 0);', 'const k = lfs.length - 1 - [...lfs].reverse().findIndex((lf) => g(10 ** lf) < 0);'],
  ['core/atmospheric.js', 'combined deciles from the variances alone, never the >12 dB form', 'if (d > 12) wide = true;', 'if (d > 1200) wide = true;'],
  ['app/tabs/atmos.js', 'noisiest 10 % of hours ignores man-made variation', 'const [mDu, mDl] = p.env === \'galactic\' ? [0, 0] : N.MAN_MADE_DECILES[p.env];', 'const [mDu, mDl] = [0, 0];'],
  ['app/about.js', 'the isotropic aperture at 10 GHz quoted ten times too small again', 'at 10 GHz is about 72 mm²', 'at 10 GHz is about 7 mm²'],
  ['app/tabs/fading.js', 'two diversity branches called a hundredfold saving again', 'worth a tenfold increase in transmitter power', 'worth a hundredfold increase in transmitter power'],
  ['core/systems.js', 'Wi-Fi given 10 dB more power, so the "within 6 dB" sentence stops being true', "power: 20,", "power: 30,"],
  // The tab layer. These put back, one at a time, the bugs a review found in app/tabs/ that no
  // check could see while the bench only ran core/ (bench/tests/tabs.js runs the real tabs).
  ['app/tabs/budget.js', 'a preset changes the numbers but not the controls', 'this.preset(v); shell.reload(); }));', 'this.preset(v); up(); }));'],
  ['app/tabs/fading.js', 'the fade record ignores the selected channel and diversity', 'this.env = F.series(1400, { ...this.opts(), seed: this.seed,', "this.env = F.series(1400, { k: this.dist === 'rician' ? this.k : 0, seed: this.seed,"],
  ['app/tabs/systems.js', 'two-ray reach anchored at the breakpoint, inside the near field', 'return GR.dualSlopeReach(allowed, f, this.ht, this.hr);', 'return GR.breakpoint(this.ht, this.hr, C / f) * 10 ** ((allowed - (20 * Math.log10(GR.breakpoint(this.ht, this.hr, C / f)) + 20 * Math.log10(f) - 147.55221677811662)) / 40);'],
  ['app/tabs/noise.js', 'environment colours captured from the light palette at load', 'const ENV_COLOR = (k) => ({ city: COLORS.red, residential: COLORS.orange, rural: COLORS.green, quiet: COLORS.teal, galactic: COLORS.blue })[k];', 'const ENV_TABLE = { city: COLORS.red, residential: COLORS.orange, rural: COLORS.green, quiet: COLORS.teal, galactic: COLORS.blue }; const ENV_COLOR = (k) => ENV_TABLE[k];'],
  ['app/tabs/ground.js', 'a perfect conductor with vertical polarisation described as textbook', "get inPhaseMirror() { return this.surface === 'pec' && this.pol === 'v'; },", 'get inPhaseMirror() { return false; },'],
  ['app/tabs/budget.js', 'the listen note names a carrier the clips do not use', 'a 440 Hz carrier', 'an 880 Hz carrier'],
];

const only = process.argv[2];
const picked = MUTATIONS.filter(([file]) => !only || file.includes(only));
const work = mkdtempSync(join(tmpdir(), 'rf-mutate-'));
// Match whole path segments. A substring test on '.git' also excludes '.github', which left the
// copy without .github/ISSUE_TEMPLATE; the bench then crashed in app.js before reaching the
// later checks, and every mutation looked 'killed' whether or not anything had detected it.
const skip = /(^|\/)(\.git|node_modules)(\/|$)/;
cpSync(ROOT, work, { recursive: true, filter: (src) => !skip.test(src.slice(ROOT.length)) });

// A mutation harness is only meaningful if the unmutated copy passes. Check that first, or
// every result below is measuring the copy being broken rather than the mutation being caught.
try {
  execFileSync('node', ['bench/run.js', '--quiet'], { cwd: work, stdio: 'pipe' });
} catch (e) {
  console.error('The unmutated copy does not pass the bench, so no mutation result would mean');
  console.error('anything. Fix this first:\n');
  console.error(`${e.stdout ?? ''}`.split('\n').slice(-25).join('\n'));
  rmSync(work, { recursive: true, force: true });
  process.exit(2);
}
console.log('baseline: the unmutated copy passes\n');

const survived = [], goldenKills = [];
let killed = 0;
for (const [file, label, find, replace] of picked) {
  const path = join(work, file);
  const original = readFileSync(join(ROOT, file), 'utf8');
  const hits = original.split(find).length - 1;
  if (hits !== 1) {
    survived.push([file, label, `PATTERN MATCHED ${hits} TIMES - mutation not applied`]);
    continue;
  }
  writeFileSync(path, original.replace(find, replace));
  let caught = false, detail = '', goldenOnly = false;
  try {
    execFileSync('node', ['bench/run.js', '--quiet'], { cwd: work, stdio: 'pipe' });
  } catch (e) {
    caught = true;
    const out = `${e.stdout ?? ''}${e.stderr ?? ''}`;
    // the Failures: block lists every failing check as "  [section] name: ..."
    const failing = out.split('\n').filter((l) => /^\s+\[/.test(l)).map((l) => l.trim());
    // A mutation caught only by the frozen golden file is a weaker result than one caught by a
    // check that understands the physics: re-freezing golden for an unrelated reason would let
    // it through. Worth knowing about even though the mutation did die.
    goldenOnly = failing.length > 0 && failing.every((l) => l.startsWith('[golden'));
    detail = (failing[0] ?? out.split('\n').find((l) => l.includes('FAIL')) ?? '').replace(/^FAIL\s*/, '').slice(0, 100);
  }
  writeFileSync(path, original);
  if (caught && goldenOnly) { killed++; goldenKills.push([file, label, detail]); process.stdout.write(`  golden   ${file.padEnd(22)} ${label}\n       by  ${detail}\n`); }
  else if (caught) { killed++; process.stdout.write(`  killed   ${file.padEnd(22)} ${label}\n       by  ${detail}\n`); }
  else { survived.push([file, label, 'bench passed with this mutation in place']); process.stdout.write(`  SURVIVED ${file.padEnd(22)} ${label}\n`); }
}
rmSync(work, { recursive: true, force: true });

console.log(`\n${killed} of ${picked.length} mutations killed by the bench`);
if (goldenKills.length) {
  console.log(`\n${goldenKills.length} were caught only by the frozen golden file, not by a check that`);
  console.log('understands the physics. Re-freezing golden would let these through:');
  for (const [f, l] of goldenKills) console.log(`  ${f}: ${l}`);
}
if (survived.length) {
  console.log(`\n${survived.length} survived - the bench does not constrain these:`);
  for (const [f, l, why] of survived) console.log(`  ${f}: ${l}\n    ${why}`);
  process.exit(1);
}
