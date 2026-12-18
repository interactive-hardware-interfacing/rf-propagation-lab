// The tabs themselves, run under node through bench/fakedom.js.
//
// Everything else in the bench checks core/. That is where the physics is, but the bugs a student
// actually saw were in app/tabs/: a preset that changed the numbers and not the controls, a fade
// record drawn from a different channel than its margin, a reach anchored inside the near field.
// None of the core checks could see those, because the tab code never ran. These checks run the
// real init/compute/readouts path, with the tab's own defaults, and test what it hands the page.

import { installFakeDom, runTab, recordingPlot } from '../fakedom.js';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

installFakeDom();
const { TABS } = await import('../../app/tabs/index.js');
const { COLORS, PALETTES, setPlotTheme } = await import('../../app/plot.js');
const F = await import('../../core/fading.js');
const G = await import('../../core/ground.js');
const LB = await import('../../core/linkbudget.js');
const N = await import('../../core/noise.js');
const { SYSTEMS, MODES, byId } = await import('../../core/systems.js');

const tab = (id) => TABS.find((t) => t.id === id);
const GOLDEN = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'golden.json'), 'utf8'));

export function tabChecks(check, mark) {
  mark('tabs: every tab runs from its defaults');
  for (const t of TABS) {
    const { readouts } = runTab(t);
    const text = readouts.map((r) => `${r.label ?? ''} ${r.value ?? ''} ${r.warn ?? ''}`).join(' | ');
    check(`${t.id}: readouts are all finite`, !/NaN|undefined|Infinity(?! dB)/.test(text), true);
    // the share link has to reproduce the state: init from getState() and get getState() back
    const st = Object.fromEntries(Object.entries(t.getState()).map(([k, v]) => [k, String(v)]));
    const again = runTab(t, st).tab.getState();
    check(`${t.id}: getState() survives a round trip through init`, JSON.stringify(Object.fromEntries(Object.entries(again).map(([k, v]) => [k, String(v)]))) === JSON.stringify(st), true);
  }

  mark('tabs: golden is computed the way the tabs compute');
  // bench/tests/golden.js re-derives each tab's default numbers from core/ by hand, with a note to
  // "keep in step with the tabs' init". Nothing enforced that; these do.
  {
    const b = runTab(tab('budget')).tab.b;
    check('Budget default margin is the golden one', b.margin, GOLDEN.budget_margin, 1e-12);
    check('Budget default sensitivity is the golden one', b.sensitivity, GOLDEN.budget_sens, 1e-12);
    const n = runTab(tab('noise')).tab;
    check('Noise default floor is the golden one', n.cur.floor, GOLDEN.noise_floor_default, 1e-12);
    const s = runTab(tab('systems')).tab;
    check('Systems default spread is the golden one', s.decades, GOLDEN.sy_reach_spread_decades, 1e-12);
    const fd = runTab(tab('fading')).tab;
    check('Fading default margin is the golden one', fd.need, GOLDEN.fd_rayleigh_99, 1e-9);
    const te = runTab(tab('terrain')).tab;
    check('Terrain default loss is the golden one', te.full.loss, GOLDEN.terrain_loss_full, 1e-12);
    const gr = runTab(tab('ground')).tab;
    check('Ground default two-ray loss is the golden one', gr.here.loss, GOLDEN.gr_two_ray, 1e-12);
  }

  mark('tabs: Budget presets');
  for (const sys of SYSTEMS) {
    const { tab: t, shell } = runTab(tab('budget'));
    const sel = shell.controlsEl.all('select')[0];
    sel.value = sys.id; sel.dispatch('change');
    check(`choosing ${sys.id} asks the shell to rebuild the controls`, shell.reloads, 1, 0);
    const st = Object.fromEntries(Object.entries(t.getState()).map(([k, v]) => [k, String(v)]));
    const re = runTab(tab('budget'), st).tab;
    check(`${sys.id}: the rebuilt tab carries the preset`, re.sys === sys.id && re.mode === sys.mode && re.power === sys.power && re.gRx === sys.gRx && re.nf === sys.nf, true);
  }
  check('the listen note names the carrier the clips use', /\b440 Hz\b/.test(tab('budget').listenNote), true);

  mark('tabs: the Fading record is the channel its margin is for');
  for (const [dist, branches] of [['rayleigh', '1'], ['rayleigh', '2'], ['rician', '3'], ['shadow', '2']]) {
    const t = runTab(tab('fading'), { fd_t: dist, fd_b: branches }).tab;
    const want = F.series(1400, { ...t.opts(), seed: t.seed, rate: dist === 'shadow' ? 0.011 : 0.055 });
    check(`${dist}, ${branches} branch(es): the card draws that channel`, t.env.every((v, i) => v === want[i]), true);
  }
  {
    const one = runTab(tab('fading'), { fd_b: '1' }).tab.env, two = runTab(tab('fading'), { fd_b: '2' }).tab.env;
    check('two branches never draw a deeper fade than one', two.every((v, i) => v >= one[i]), true);
  }

  mark('tabs: Systems reach');
  {
    const t = runTab(tab('systems'), { sy_m: 'tworay' }).tab;
    const am = t.rows.find((r) => r.s.id === 'am-broadcast');
    check('two-ray AM reach is the core dual-slope inverse', am.reach, G.dualSlopeReach(am.b.maxPathLoss, am.s.f, t.ht, t.hr), 1e-12);
    check('…and is not the 3 km an anchor inside the near field gave', am.reach > 20e3, true);
    check('the near-field warning is shown', t.readouts().some((r) => r.warn && r.warn.includes('near field')), true);
    const c = runTab(tab('systems'), { sy_m: 'clutter', sy_n: '3.5' }).tab;
    for (const r of c.rows) check(`clutter reach for ${r.s.id} is the core log-distance inverse`, r.reach, G.logDistanceReach(r.b.maxPathLoss, r.s.f, 3.5), 1e-12);
    // and the table each row comes from is the budget for that preset
    for (const r of c.rows) {
      const m = MODES[r.s.mode];
      const b = LB.budget({ ...byId(r.s.id), misc: 0, bw: m.bw, snr: m.snr, env: c.env, margin: c.fade });
      check(`${r.s.id}: the table row is that preset's budget`, r.b.maxPathLoss, b.maxPathLoss, 1e-12);
    }
  }

  mark('tabs: Ground with a perfect conductor');
  {
    const v = runTab(tab('ground'), { gr_s: 'pec', gr_pol: 'v', gr_d: '4.7' }).readouts;
    const text = v.map((r) => `${r.note ?? ''} ${r.warn ?? ''}`).join(' ');
    check('vertical: the readouts do not claim 40 dB a decade', !/falling at 40 dB a decade/.test(text), true);
    check('…and say the rays add', /Γ = \+1/.test(text), true);
    const h = runTab(tab('ground'), { gr_s: 'pec', gr_pol: 'h', gr_d: '4.7' }).readouts;
    check('horizontal: it is the textbook case and says so', h.some((r) => r.warn && r.warn.includes('textbook two-ray model, Γ = −1')), true);
  }

  mark('tabs: Lightning');
  {
    // tabs are singletons: take what each run computed before the next run overwrites it
    const at = (st) => {
      const t = runTab(tab('atmos'), st).tab;
      return { ...t, a: { ...t.a }, setBy: [...t.setBy], atmHi: [...t.atmHi], atmMed: [...t.atmMed], atmLo: [...t.atmLo], sites: [...t.sites], readouts: (() => { const r = t.readouts(); return () => r; })() };
    };
    const t = at({});
    check('the total is at least each of its parts', t.total >= Math.max(t.a.fa, t.other) - 1e-9, true);
    check('…and no more than 4.8 dB above the largest (three equal powers)', t.total - Math.max(t.a.fa, t.other) <= 10 * Math.log10(3) + 1e-9, true);
    // the ITU Dᵤ fit dips just below zero at 10 kHz in Dec–Feb, 08–12 local: check there, not only at the defaults
    for (const st of [{}, { at_se: 'djf', at_tb: '2' }, { at_s: 'parkes', at_se: 'jja', at_tb: '2' }]) {
      const b = at(st);
      check(`the decile band is never drawn inverted (${JSON.stringify(st)})`, b.atmHi.every((v, i) => v >= b.atmMed[i] && b.atmLo[i] <= b.atmMed[i]), true);
    }
    check('the readout floor is the one the Noise tab would give for that Fₐ', t.floor, (t.floorNoAtmos - 10 * Math.log10(10 ** (t.other / 10) - 1 + 10 ** (t.nf / 10)) + 10 * Math.log10(10 ** (t.total / 10) - 1 + 10 ** (t.nf / 10))), 1e-12);
    check('every site appears on the third card', t.sites.length, 7, 0);
    // where man-made noise dominates, its own variation sets the noisy hours: a city at 14 MHz by day
    const city = at({ at_s: 'jodrell', at_se: 'djf', at_tb: '3', at_f: String(Math.log10(14e6)), at_e: 'city' });
    check('city noise by day: the noisiest 10 % of hours sit about P.372’s 11 dB above the median', city.upper - city.total > 8, true);
    // each time block has its own fixed ionosphere: at 6 MHz the day F2 layer (foF2 9 MHz) hides all
    // galactic noise, the night one (2.8 MHz) lets most of it through
    const day = at({ at_tb: '2', at_f: String(Math.log10(6e6)) }), nightB = at({ at_tb: '5', at_f: String(Math.log10(6e6)) });
    check('08–12 uses the day ionosphere', day.iono.label === 'day' && Math.abs(day.iono.foF2 - 8.98e6) < 1, true);
    check('…which lets no galactic noise down at 6 MHz', day.gal === -Infinity, true);
    check('20–24 uses the night ionosphere, which lets most of it through', nightB.iono.label === 'night' && Number.isFinite(nightB.gal), true);
    // the try-this prompts have to lead somewhere true
    const night = { at_tb: '5', at_m: 'ssb' };
    const zoneQuiet = at({ ...night, at_s: 'greenbank', at_se: 'jja', at_f: String(Math.log10(3.5e6)), at_e: 'quiet' });
    const zoneCity = at({ ...night, at_s: 'greenbank', at_se: 'jja', at_f: String(Math.log10(3.5e6)), at_e: 'city' });
    check('a summer night at 3.5 MHz: the quiet zone buys under 1 dB', zoneCity.total - zoneQuiet.total < 1, true);
    check('…because lightning is the largest term there', zoneQuiet.setBy[0] === 'atmospheric noise', true);
    check('…and the two runs really were different settings', zoneCity.other - zoneQuiet.other > 15, true);
    const congo = at({ ...night, at_s: 'congo', at_se: 'jja', at_f: String(Math.log10(7e6)), at_nf: '10' });
    const congo7 = at({ ...night, at_s: 'congo', at_se: 'jja', at_f: String(Math.log10(7e6)), at_nf: '7' });
    check('at Kisangani at night, 3 dB of receiver noise figure moves the floor by under 0.1 dB', Math.abs(congo.floor - congo7.floor) < 0.1, true);
    check('…while the data-sheet floor moves by the full 3 dB', congo.floorSheet - congo7.floorSheet, 3, { abs: 1e-9 });
    const parkes = at({ ...night, at_s: 'parkes', at_se: 'djf', at_f: String(Math.log10(1.8e6)) });
    const jodrell = at({ ...night, at_s: 'jodrell', at_se: 'djf', at_f: String(Math.log10(1.8e6)) });
    check('in Dec–Feb, Parkes’ summer night is louder than Jodrell Bank’s winter one', parkes.a.fa > jodrell.a.fa + 5, true);
    check('the southern-hemisphere note shows for Parkes', parkes.readouts().some((r) => r.warn && r.warn.includes('southern-hemisphere')), true);
  }
  {
    // the Noise and Budget tabs point at this one where lightning could matter
    const n = runTab(tab('noise'), { no_f: String(Math.log10(3.5e6)) }).readouts;
    check('Noise at 3.5 MHz says its floor leaves out lightning', n.some((r) => r.warn && r.warn.includes('Lightning tab')), true);
    const b = runTab(tab('budget'), { bu_f: String(Math.log10(3.5e6)) }).readouts;
    check('Budget at 3.5 MHz says the same', b.some((r) => r.warn && r.warn.includes('Lightning tab')), true);
    const w = runTab(tab('budget'), { bu_sys: 'wifi', bu_f: String(Math.log10(2.437e9)) }).readouts;
    check('…and at 2.4 GHz neither says anything about it', !w.some((r) => r.warn && r.warn.includes('Lightning tab')), true);
  }

  mark('tabs: Noise crossover with galactic noise alone');
  {
    // galactic noise alone is not monotonic (nothing below foF2), so the crossover is found from the top
    const t = runTab(tab('noise'), { no_e: 'galactic' }).tab;
    const nf = t.cur.c.nf, x = t.crossover;
    check('a galactic-only site still has a crossover', Number.isFinite(x) && x > 10e6, true);
    check('…where the external noise equals the receiver’s', Math.abs(N.externalNoiseFigure(x, 'galactic') - nf) < 1e-6, true);
    check('…and above it the receiver is the noise all the way to 10 GHz', (() => { for (let lf = Math.log10(x) + 0.01; lf <= 10; lf += 0.01) if (N.externalNoiseFigure(10 ** lf, 'galactic') > nf) return false; return true; })(), true);
  }

  mark('tabs: plots follow the theme');
  {
    const t = runTab(tab('noise')).tab;
    for (const theme of ['light', 'dark']) {
      setPlotTheme(theme);
      const P = recordingPlot();
      t.drawCurves(P, t.p());
      const colours = new Set(P.calls.filter((c) => c.m === 'line').map((c) => c.args[2]?.color));
      check(`Noise curves use the ${theme} palette`, colours.has(PALETTES[theme].red) && colours.has(PALETTES[theme].teal), true);
    }
    setPlotTheme('light');
    check('the palette is restored', COLORS.red === PALETTES.light.red, true);
  }
}
