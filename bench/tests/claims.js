// What the page tells students, held to the model.
//
// Two audits found more wrong sentences than wrong numbers: claims in the try-this prompts and
// the About page's "look for" lines that the model contradicted (an isotropic aperture ten times
// too small, a tenfold saving called a hundredfold, a site ranking the presets did not produce,
// a rule about seasons that held at one site). The bench checked the physics and never the words.
//
// Each check here does two things: confirms the page still says the sentence, so rewording it
// without revisiting the check fails, and confirms the model still makes it true, so changing the
// physics under it fails too.

import { installFakeDom, runTab } from '../fakedom.js';

installFakeDom();
const { TABS } = await import('../../app/tabs/index.js');
const { INFO } = await import('../../app/about.js');
const A = await import('../../core/atmospheric.js');
const N = await import('../../core/noise.js');
const P = await import('../../core/pathloss.js');
const F = await import('../../core/fading.js');
const { SYSTEMS, byId } = await import('../../core/systems.js');

const tab = (id) => TABS.find((t) => t.id === id);
const says = (id, phrase) => [...tab(id).tryThis, ...(INFO[id]?.look ?? [])].some((s) => s.includes(phrase));

export function claimChecks(check, mark) {
  mark('claims: Lightning');
  {
    const at = (st) => { const t = runTab(tab('atmos'), st).tab; return { atm: t.a.fa, mm: t.mm, total: t.total }; };
    const gb = (e) => at({ at_s: 'greenbank', at_se: 'jja', at_tb: '5', at_f: String(Math.log10(3.5e6)), at_e: e });
    check('says: Green Bank summer night, 3.5 MHz, about 30 dB over quiet and 7 over a city', says('atmos', 'about 30 dB above a quiet site’s man-made noise, and still about 7 dB above a city’s'), true);
    check('…lightning over quiet-rural man-made noise there: about 30 dB', gb('quiet').atm - gb('quiet').mm, 30, { abs: 2 });
    check('…and over a city’s: about 7 dB', gb('city').atm - gb('city').mm, 7, { abs: 1.5 });

    const loudest = (id) => A.SEASONS.map(([se]) => [se, A.atSite(id, se, 0, 1e6).fa]).sort((a, b) => b[1] - a[1])[0][0];
    check('says: which season is loudest depends on the site', says('atmos', 'Green Bank’s nights are loudest in Jun–Aug, Jodrell Bank’s and Svalbard’s in Dec–Feb, Arecibo’s in Sep–Nov'), true);
    check('…Green Bank’s loudest night season is Jun–Aug', loudest('greenbank') === 'jja', true);
    check('…Jodrell Bank’s is Dec–Feb', loudest('jodrell') === 'djf', true);
    check('…Svalbard’s is Dec–Feb', loudest('svalbard') === 'djf', true);
    check('…Arecibo’s is Sep–Nov', loudest('arecibo') === 'son', true);

    check('says: the decile band widens as the median rises', says('atmos', 'on average the decile band widens as the median rises'), true);
    check('…the median and the band width are positively correlated', (() => {
      const xs = [], ys = [];
      for (const s of A.SITES) for (const [se] of A.SEASONS) for (let b = 0; b < 6; b++) for (const f of [1e6, 3.5e6, 7e6, 14e6]) {
        const r = A.atSite(s.id, se, b, f); xs.push(r.fa); ys.push(Math.max(0, r.du) + Math.max(0, r.dl));
      }
      const mean = (v) => v.reduce((a, x) => a + x, 0) / v.length, mx = mean(xs), my = mean(ys);
      const cov = xs.reduce((a, x, i) => a + (x - mx) * (ys[i] - my), 0);
      return cov / Math.sqrt(xs.reduce((a, x) => a + (x - mx) ** 2, 0) * ys.reduce((a, y) => a + (y - my) ** 2, 0));
    })() > 0.2, true);

    check('says: the F2 layer hides galactic noise to about 9 MHz by day and 3 MHz at night', says('atmos', 'By day the F2 layer hides galactic noise up to about 9 MHz, at night only up to about 3 MHz'), true);
    check('…day foF2 is about 9 MHz', N.IONOSPHERE.day.foF2 / 1e6, 9, { abs: 0.1 });
    check('…night foF2 is about 3 MHz', N.IONOSPHERE.night.foF2 / 1e6, 3, { abs: 0.2 });
    check('says: at 20 MHz a quiet site is over 20 dB above kT₀B at every site and hour', says('atmos', 'more than 20 dB above kT₀B at every site and hour'), true);
    check('…it is', (() => {
      for (const s of A.SITES) for (const [se] of A.SEASONS) for (let b = 0; b < 6; b++) {
        if (at({ at_s: s.id, at_se: se, at_tb: String(b), at_f: String(Math.log10(20e6)), at_e: 'quiet' }).total <= 20) return false;
      }
      return true;
    })(), true);

    check('asks: Parkes against Jodrell Bank, then whether “summer is louder” is a rule', says('atmos', 'Is “summer is louder” a rule?'), true);
    const pk = at({ at_s: 'parkes', at_se: 'djf', at_tb: '5', at_f: String(Math.log10(1.8e6)) });
    const jb = at({ at_s: 'jodrell', at_se: 'djf', at_tb: '5', at_f: String(Math.log10(1.8e6)) });
    check('…Parkes’ summer night is the louder of the two', pk.atm > jb.atm + 5, true);
  }

  mark('claims: Free space');
  check('says: an isotropic antenna at 10 GHz captures about 72 mm²', says('freespace', 'at 10 GHz is about 72 mm²'), true);
  check('…λ²/4π at 10 GHz, in mm²', P.aperture(1, 1e10) * 1e6, 72, { abs: 1 });

  mark('claims: Fading');
  check('says: two branches are worth a tenfold increase in power', says('fading', 'worth a tenfold increase in transmitter power'), true);
  check('…the 99 % margin falls by about 10 dB with a second branch',
    F.marginFor(0.99, { dist: 'rayleigh', branches: 1 }) - F.marginFor(0.99, { dist: 'rayleigh', branches: 2 }), 10, { abs: 0.5 });

  mark('claims: Systems and Budget');
  {
    const rows = runTab(tab('systems')).tab.rows, r = (id) => rows.find((x) => x.s.id === id);
    check('says: AM reaches over ten thousand kilometres in free space', says('systems', 'over ten thousand kilometres in free space'), true);
    check('…it does', r('am-broadcast').reach > 10e6, true);
    check('says: ham HF gets further on a tiny fraction of the power', says('systems', 'Ham HF gets further on a tiny fraction of the power'), true);
    check('…it reaches further than AM', r('ham-hf').reach > r('am-broadcast').reach, true);
    check('…on under 1 % of AM’s power', byId('ham-hf').power < byId('am-broadcast').power - 20, true);
    check('says (twice): LoRa and Wi-Fi transmit within 6 dB of each other', says('systems', 'within 6 dB of each other') && says('budget', 'within 6 dB of each other'), true);
    check('…they do', Math.abs(byId('lora').power - byId('wifi').power) <= 6, true);
    check('says: every preset closes at its own distance', says('budget', 'Every preset closes at its own distance'), true);
    check('…every one does', SYSTEMS.every((s) => { const t = runTab(tab('budget')).tab; t.preset(s.id); t.compute(); return t.b.margin > 0; }), true);
  }
}
