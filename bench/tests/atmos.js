// Atmospheric noise: the port of the ITU-R Study Group 3 P372 code (core/atmospheric.js) and the
// coefficients extracted from its data files (core/p372atmos.js).
//
// The anchor is the ITU's own published output: ITURNoise.c in the SG3 software documents a run
// for January, 40°N 165°E, 1 MHz, which lands exactly on time block 0 (13 UTC at 165°E is 00
// local), and gives FaA = 60.732650, DuA = 10.600910, DlA = 8.277667. Everything else here is a
// property P.372 states, checked across all seven sites, four seasons and six blocks, so that
// none of it is just the lab agreeing with itself. The audit re-implements the whole calculation
// in NumPy.

import * as A from '../../core/atmospheric.js';
import { P372_ATMOS } from '../../core/p372atmos.js';

export function atmosChecks(check, mark) {
  mark('atmospheric: the ITU’s published sample');
  const s = A.atmosphericNoise({ lat: 40, lon: 165, season: 'djf', block: 0, f: 1e6 });
  check('FaA for January, 40°N 165°E, 1 MHz, 00–04 local', s.fa, 60.732650, { abs: 1e-6 });
  check('…its upper decile ratio DuA', s.du, 10.600910, { abs: 1e-6 });
  check('…and its lower decile ratio DlA', s.dl, 8.277667, { abs: 1e-6 });

  // the same documented run also gives the total for a city site: atmospheric, man-made and galactic
  // combined by P.372 section 8 (FamT 76.986526, DuT 10.940193, DlT 6.573930)
  const total = A.combineNoise([{ fa: s.fa, du: s.du, dl: s.dl }, { fa: 76.8, du: 11.0, dl: 6.7 }, { fa: 52.0, du: 2.0, dl: 2.0 }]);
  check('…and its combined total FamT', total.fam, 76.986526, { abs: 1e-6 });
  check('…with DuT', total.du, 10.940193, { abs: 1e-6 });
  check('…and DlT', total.dl, 6.573930, { abs: 1e-6 });
  const one = A.combineNoise([{ fa: 40, du: 7, dl: 5 }]);
  check('one source combined with nothing is itself', Math.abs(one.fam - 40) + Math.abs(one.du - 7) + Math.abs(one.dl - 5) < 1e-9, true);
  {
    // P.372 section 8 switches form when any source strays more than 12 dB: then
    // σ_T = c √(2 ln(α/γ)), with α the sum of log-normal means and γ the sum of medians, written out here
    const c = 10 / Math.log(10), parts = [[50, 15], [45, 6]];
    const alpha = parts.reduce((a, [f, d]) => a + Math.exp(f / c + (d / 1.282) ** 2 / (2 * c * c)), 0);
    const gamma = parts.reduce((a, [f]) => a + Math.exp(f / c), 0);
    const sigmaT = c * Math.sqrt(2 * Math.log(alpha / gamma));
    const r = A.combineNoise(parts.map(([fa, du]) => ({ fa, du, dl: 5 })));
    check('a source straying more than 12 dB uses P.372’s other form for σ_T', r.du, 1.282 * sigmaT, 1e-12);
    check('…and its median', r.famUpper, c * (Math.log(alpha) - sigmaT ** 2 / (2 * c * c)), 1e-12);
  }
  check('an absent source (−∞) is skipped', A.combineNoise([{ fa: 40, du: 7, dl: 5 }, { fa: -Infinity, du: 2, dl: 2 }]).fam, 40, 1e-12);

  mark('atmospheric: the coefficient sets');
  for (const [season] of A.SEASONS) {
    const c = P372_ATMOS[season];
    check(`${season}: every array has the size ReadFamDud() reads`, c.fakp.length === 29 * 16 * 6 && c.fakabp.length === 12 && c.dud.length === 300 && c.fam.length === 168, true);
    check(`${season}: every coefficient is a finite number`, [c.fakp, c.fakabp, c.dud, c.fam].every((a) => a.every(Number.isFinite)), true);
  }
  check('the four seasons are four different sets', new Set(A.SEASONS.map(([k]) => P372_ATMOS[k].fakp[0])).size, 4, 0);

  mark('atmospheric: what P.372 says about it');
  const every = (fn) => {
    for (const site of A.SITES) for (const [season] of A.SEASONS) for (let b = 0; b < 6; b++) if (!fn(site, season, b)) return false;
    return true;
  };
  check('at 1 MHz the frequency curve returns the map value, to within the fit (0.3 dB)', every((st, se, b) => { const r = A.atSite(st.id, se, b, 1e6); return Math.abs(r.fa - r.fam1) < 0.3; }), true);
  check('it falls with frequency: quieter at 20 MHz than at 2 MHz, almost everywhere', (() => {
    let n = 0, m = 0; every((st, se, b) => { m++; if (A.atSite(st.id, se, b, 20e6).fa < A.atSite(st.id, se, b, 2e6).fa) n++; return true; }); return n / m;
  })() > 0.95, true);
  check('by 30 MHz it is below galactic noise at nearly every site and hour', (() => {
    let n = 0, m = 0; every((st, se, b) => { m++; if (A.atSite(st.id, se, b, 30e6).fa < 52 - 23 * Math.log10(30)) n++; return true; }); return n / m;
  })() > 0.95, true);
  check('it is louder in the small hours than mid-afternoon at 1 MHz, at nearly every site and season', (() => {
    let n = 0; for (const st of A.SITES) for (const [se] of A.SEASONS) if (A.atSite(st.id, se, 0, 1e6).fa > A.atSite(st.id, se, 3, 1e6).fa) n++;
    return n / (A.SITES.length * 4);
  })() > 0.9, true);
  check('the tropics are louder than the Arctic at 1 MHz, in every season and block', (() => {
    for (const [se] of A.SEASONS) for (let b = 0; b < 6; b++) if (A.atSite('congo', se, b, 1e6).fa <= A.atSite('svalbard', se, b, 1e6).fa) return false;
    return true;
  })(), true);
  check('summer nights are loudest: Green Bank’s Jun–Aug night beats its Dec–Feb night by 10 dB or more', A.atSite('greenbank', 'jja', 0, 1e6).fa - A.atSite('greenbank', 'djf', 0, 1e6).fa > 10, true);
  check('…and at Parkes it is the other way round', A.atSite('parkes', 'djf', 0, 1e6).fa - A.atSite('parkes', 'jja', 0, 1e6).fa > 5, true);
  check('the southern hemisphere uses its own frequency curves', (() => {
    const south = A.atmosphericNoise({ lat: -33, lon: 148.26, season: 'djf', block: 0, f: 10e6 });
    const north = A.atmosphericNoise({ lat: 33, lon: 148.26, season: 'djf', block: 0, f: 10e6 });
    return south.du !== north.du;
  })(), true);
  check('P.372’s decile curves end at 20 MHz: above it Dᵤ and Dₗ are held, not extrapolated', every((st, se, b) => {
    const at20 = A.atSite(st.id, se, b, 20e6), at28 = A.atSite(st.id, se, b, 28e6);
    return at28.du === at20.du && at28.dl === at20.dl;
  }), true);
  check('…and its year-to-year spread curve ends at 10 MHz', every((st, se, b) => A.atSite(st.id, se, b, 15e6).sigmaFam === A.atSite(st.id, se, b, 10e6).sigmaFam), true);
  check('…while the median itself keeps changing up to 30 MHz', A.atSite('congo', 'jja', 0, 28e6).fa !== A.atSite('congo', 'jja', 0, 20e6).fa, true);
  check('outside 10 kHz to 30 MHz there is no value, not an extrapolation', A.atSite('congo', 'djf', 0, 50e6) === null && A.atSite('congo', 'djf', 0, 5e3) === null, true);
  check('…but the band edges themselves count', A.atSite('congo', 'djf', 0, 10 ** Math.log10(30e6)) !== null, true);
  {
    const span = A.presetSpan(3.5e6);
    check('the preset span brackets every preset value', every((st, se, b) => { const v = A.atSite(st.id, se, b, 3.5e6).fa; return v >= span.lo.fa && v <= span.hi.fa; }), true);
  }
  check('Kisangani in Mar–May at night is within 2 dB of the 1 MHz map’s global peak', (() => {
    let peak = -Infinity;
    for (let lat = -80; lat <= 80; lat += 2) for (let lon = -180; lon < 180; lon += 3) peak = Math.max(peak, A.atmosphericNoise({ lat, lon, season: 'mam', block: 5, f: 1e6 }).fam1);
    return peak - A.atSite('congo', 'mam', 5, 1e6).fam1;
  })() < 2, true);
}
