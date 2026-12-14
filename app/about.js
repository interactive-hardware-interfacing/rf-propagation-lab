// The About page: what each tab shows, how its numbers are computed, and the equations.
// Numbers that the tabs and cores own are imported from them, so the text cannot drift from the
// code; the bench checks every equation parses and every tab has an entry. An equation is
// [title, TeX, what it says in a sentence or two, [[symbol in TeX, its meaning], ...]].

import { el } from './ui.js';
import { SEMESTER, REPO } from './version.js';
import { K_DBM_HZ, T0 } from '../core/noise.js';
import { MODES } from '../core/systems.js';
import * as T from '../core/terrain.js';

const S = String.raw;

export const INFO = {
  budget: {
    what: 'The whole link, added up in decibels: the transmitter\u2019s power, what the feedline and the path take away, what the antennas give back, and what is left when it arrives. Underneath, the noise floor the receiver is competing against and the sensitivity that follows from it. The waterfall shows every term as a bar starting where the last one ended; the range plot turns the same budget into a distance. The Signal card shows what the carrier is carrying, and where the bandwidth and the required SNR come from.',
    how: `Free-space loss is the Friis result. The noise floor is kT\u2080B, with kT\u2080 = ${K_DBM_HZ} dBm/Hz at the reference temperature 290 K, raised by whichever of the receiver\u2019s noise figure and the external noise arriving at the antenna is larger (they add as noise factors, not in dB). Sensitivity is that floor plus the SNR the mode needs: ${Object.keys(MODES).length} modes are tabulated, from Q65 at \u221225 dB to Wi-Fi\u2019s fastest rate at +25 dB. Feedline loss at the receiver is charged twice, once against the signal and once into the system noise figure, which is why moving it from one end to the other changes the margin. The Signal card\u2019s traces are drawn far slower than the real thing so the cycles are visible.`,
    eqs: [
      ['The link budget', S`P_{rx} = P_{tx} - L_{feed,tx} + G_{tx} - L_{path} - L_{misc} + G_{rx} - L_{feed,rx}`,
        'Every term in decibels, so the whole chain is one addition. This is the equation the rest of the lab explains: each tab takes one term and says where its value comes from.',
        [[S`P_{rx}`, 'power arriving at the receiver, dBm'], [S`P_{tx}`, 'power leaving the transmitter, dBm'], [S`L_{feed}`, 'loss in the cable between radio and antenna, dB'], [S`G_{tx},\ G_{rx}`, 'antenna gains, dBi'], [S`L_{path}`, 'everything the path takes away, dB'], [S`L_{misc}`, 'walls, trees, rain and anything else in the way, dB']]],
      ['Free-space path loss', S`L_{path} = \left(\frac{4\pi d}{\lambda}\right)^{2} \quad\longrightarrow\quad L\,[\mathrm{dB}] = 32.45 + 20\log_{10} d_{\mathrm{km}} + 20\log_{10} f_{\mathrm{MHz}}`,
        'Nothing absorbs the wave, yet a higher frequency loses more. It does not: a receiving antenna of fixed gain has an aperture A = G\u03bb\u00b2/4\u03c0 that shrinks with the wavelength. Hold the aperture fixed instead, as a dish does, and the higher frequency wins.',
        [[S`d`, 'distance between the antennas'], [S`\lambda`, 'wavelength, c/f'], [S`f`, 'frequency'], [S`A`, 'effective aperture of the receiving antenna, in square metres']]],
      ['Noise floor and sensitivity', S`N = -174\ \mathrm{dBm/Hz} + 10\log_{10} B + NF, \qquad S_{\min} = N + \mathrm{SNR}_{req}`,
        'Thermal noise in a bandwidth B at 290 K, raised by the receiver\u2019s own noise figure. The weakest signal the receiver can use is that floor plus whatever signal-to-noise ratio the mode needs, which is why a narrow, patient mode hears things a fast one cannot.',
        [[S`N`, 'noise power in the receiver\u2019s bandwidth, dBm'], [S`B`, 'bandwidth, Hz'], [S`NF`, 'noise figure: how much the receiver adds to the noise it was given, dB'], [S`S_{\min}`, 'sensitivity, dBm'], [S`\mathrm{SNR}_{req}`, 'what the mode needs at the detector, dB']]],
      ['Margin', S`M = P_{rx} - S_{\min}, \qquad \text{the link closes when } M \ge M_{fade}`,
        'What is left over. A link with no margin works in still air and fails the moment anything moves, which is why the Fading tab exists to say how much slack a given path demands.',
        [[S`M`, 'margin over sensitivity, dB'], [S`P_{rx}`, 'received power, dBm'], [S`S_{\min}`, 'sensitivity, dBm'], [S`M_{fade}`, 'the margin the path\u2019s fading demands, dB']]],
    ],
    look: ['Doubling the distance and doubling the frequency both cost 6 dB, for completely different reasons.', 'Below about 30 MHz the noise floor stops depending on the receiver at all: watch the \u201cset by\u201d readout change as you sweep the frequency.', 'LoRa and Wi-Fi transmit almost the same power. Switch between them and watch the sensitivity, not the power, do the work.'],
  },
  noise: {
    what: 'The budget’s N term on its own. Three cards: what arrives at the antenna against frequency, for four kinds of site, with the receiver’s own noise figure drawn across it; the same three components arranged three ways, to show what Friis’ noise formula is actually for; and every mode placed on the 10 log B floor by the signal-to-noise ratio it needs.',
    how: `Thermal noise is kT₀B with kT₀ = ${K_DBM_HZ} dBm/Hz at the reference temperature T₀ = ${T0} K. External noise is a coarse median table in the style of ITU-R P.372, interpolated in log frequency, and is combined with the receiver by adding noise factors and subtracting the one kT₀B that both of them already count. The receiver chain is Friis’ noise formula evaluated as noise temperature, which is what the bars show: each stage’s own contribution divided by the gain ahead of it. A passive loss of L dB enters as a stage with gain −L dB and noise figure +L dB, which is why a feedline in front of everything adds its loss straight onto the system noise figure. The crossover frequency is found by bisection in log f on the same interpolated table.`,
    eqs: [
      ['Friis’ noise formula', S`F_{sys} = F_1 + \frac{F_2 - 1}{G_1} + \frac{F_3 - 1}{G_1 G_2} + \cdots`,
        'The first stage sets the floor and everything after it is divided by all the gain in front of it. That single division is the whole argument for putting the preamp at the antenna rather than at the radio: it is the same three components either way, and several dB apart.',
        [[S`F_{sys}`, 'system noise factor, referred to the antenna terminals (linear, not dB)'], [S`F_n`, 'noise factor of the nth stage'], [S`G_n`, 'available power gain of the nth stage (linear)'], [S`L`, 'loss of a passive stage: it enters as F = L with G = 1/L']]],
      ['Noise figure as a temperature', S`T = T_0 \left(F - 1\right), \qquad T_{sys} = T_1 + \frac{T_2}{G_1} + \frac{T_3}{G_1 G_2} + \cdots`,
        'The same formula with the ones taken out, which is why the bars on the middle card add up and decibels would not. Temperatures add; noise figures in dB do not, and treating them as if they did is the commonest mistake in this subject.',
        [[S`T`, 'equivalent noise temperature of a stage, kelvin'], [S`T_0`, 'the reference temperature the dB convention hangs on, 290 K'], [S`F`, 'noise factor (linear)'], [S`T_{sys}`, 'system noise temperature at the antenna terminals, kelvin']]],
      ['External noise and the receiver together', S`F_{total} = F_a + F_{rx} - 1, \qquad N = -174\ \mathrm{dBm/Hz} + 10\log_{10} B + 10\log_{10} F_{total}`,
        'Both terms are measured against the same kT₀B, so adding them whole would count it twice; the subtracted one puts it back. Below roughly 30 MHz the first term swamps the second and the receiver stops mattering at all, which is the crossover the first card marks.',
        [[S`F_a`, 'external noise factor: everything arriving at the antenna, from the sky and the neighbours'], [S`F_{rx}`, 'the receiving system’s own noise factor, from the formula above'], [S`B`, 'bandwidth, Hz'], [S`N`, 'the noise floor the signal is actually competing against, dBm']]],
    ],
    look: ['Sweep the frequency and watch the crossover: below it a better receiver buys nothing, above it the receiver is the only thing worth improving.', 'Moving the preamp to the antenna is worth several dB at 1296 MHz and almost exactly nothing at 3 MHz. Both are the same formula.', 'Q65 and LoRa SF12 sit below the noise floor on the mode card, which is what spreading and patience buy.', 'The simple model is the figure on every data sheet. At HF it is tens of dB optimistic.'],
  },
  terrain: {
    what: 'The obstruction term, and the tab the simple/full convention is built on. The path profile card draws the terrain with the Earth’s bulge added to it, the ray straight between the two antennas, and the first Fresnel zone around it; the clearance card reduces the whole path to one number per point, clearance divided by F₁; the mast card sweeps the transmitter’s height so you can see what another ten metres would actually buy.',
    how: `Curvature is handled the way path-profile paper handles it: rather than bend the ray, add the Earth’s bulge d₁d₂/2kR to the terrain and leave the ray straight, so clearances read straight off the plot. k is selectable — ${T.REFRACTION.length} named conditions from sub-refractive to ducting — because 4/3 is a temperate median, not a constant of nature. Diffraction is the ITU-R P.526 single knife-edge approximation at the principal edge, and the tab reports how many other edges are significant rather than pretending there is only ever one. The terrain is generated, not measured: ${T.PRESETS.length} presets built from seeded fractional Brownian motion, with the seed in the share link so a class all sees the same hills. Both models use the same terrain and the same diffraction; the only difference between them is the bulge.`,
    eqs: [
      ['The effective Earth', S`h_{bulge} = \frac{d_1 d_2}{2kR}, \qquad d_{horizon} = \sqrt{2kRh} \;\;\longrightarrow\;\; 4.12\sqrt{h_m}\ \mathrm{km}`,
        'Air’s refractive index falls with height, so a ray bends gently downwards. Under ordinary conditions that almost exactly cancels a third of the Earth’s curvature, which lets you straighten the ray and fatten the Earth instead. The 4.12 is what k = 4/3 leaves behind.',
        [[S`h_{bulge}`, 'how far the Earth rises above the chord at that point, metres'], [S`d_1,\ d_2`, 'distances to the two ends'], [S`k`, 'effective-radius factor: 4/3 in standard conditions, under 1 on a hot afternoon, 2 or more in a duct'], [S`R`, 'the Earth’s mean radius, 6371 km'], [S`h_m`, 'antenna height above ground in metres, for the rule-of-thumb form']]],
      ['The first Fresnel zone', S`F_1 = \sqrt{\frac{\lambda d_1 d_2}{d_1 + d_2}}`,
        'The path is an ellipsoid, not a line: everything within half a wavelength of extra travel arrives close enough in phase to matter. Keeping about 0.6 of that radius clear costs nothing in loss; the remaining 40 % is margin for the ground and the weather to move.',
        [[S`F_1`, 'radius of the first Fresnel zone at that point, metres'], [S`\lambda`, 'wavelength'], [S`d_1,\ d_2`, 'distances to the two ends']]],
      ['Knife-edge diffraction', S`v = h\sqrt{\frac{2(d_1 + d_2)}{\lambda d_1 d_2}} = \sqrt{2}\,\frac{h}{F_1}, \qquad J(v) = 6.9 + 20\log_{10}\left(\sqrt{(v - 0.1)^2 + 1} + v - 0.1\right)`,
        'One obstacle sharp enough to have no top to speak of is the only case with a closed form, and the ITU-R P.526 expression above fits it to a fraction of a dB for v above −0.78. At v = 0 the edge has just touched the ray and the loss is already 6 dB: half the wavefront is gone before anything is in the way.',
        [[S`v`, 'Fresnel–Kirchhoff diffraction parameter, dimensionless'], [S`h`, 'height of the edge above the ray, positive when it blocks'], [S`F_1`, 'first Fresnel radius at the edge'], [S`J(v)`, 'diffraction loss in dB, added to free-space loss']]],
    ],
    look: ['On flat ground at 100 km the simple model loses nothing and the full model loses plenty. All of the difference is the bulge, and d₁d₂/2kR accounts for every metre of it.', 'Raise the mast until the loss reads 6 dB: that is the ray exactly grazing the top of the hill.', 'A lower frequency has a fatter Fresnel zone, so it needs more clearance, not less — the opposite of most people’s intuition.', 'Switch to sub-refractive, k = 0.8, and watch a comfortable path close up. This is why microwave links fail on hot afternoons rather than in storms.'],
  },
};

/** A symbol in a variable list: inline KaTeX when it has loaded, the TeX source as text otherwise. */
function symbol(tex) {
  const s = el('dt', { class: 'eq-sym' });
  if (window.katex) {
    try { window.katex.render(tex, s, { displayMode: false, throwOnError: false, output: 'html' }); } catch { s.textContent = tex; }
  } else {
    s.textContent = tex;
    s.classList.add('eq-sym-fallback');
  }
  return s;
}

/** One equation card: title, the equation (KaTeX when it has loaded, the TeX source as text
 * otherwise), what it says, and what each symbol stands for. */
function equation(title, tex, why, vars = []) {
  const body = el('div', { class: 'eq-tex' });
  if (window.katex) {
    try { window.katex.render(tex, body, { displayMode: true, throwOnError: false, output: 'html' }); } catch { body.textContent = tex; }
  } else {
    body.textContent = tex;
    body.classList.add('eq-fallback');
  }
  return el('div', { class: 'eq' },
    el('div', { class: 'eq-title', text: title }),
    body,
    why ? el('p', { class: 'eq-why', text: why }) : null,
    vars.length ? el('dl', { class: 'eq-vars', 'aria-label': 'Symbols' }, ...vars.flatMap(([sym, meaning]) => [symbol(sym), el('dd', { text: meaning })])) : null);
}

/** Sections after the tabs: conventions, checks, simplifications, source. */
const GENERAL = [
  {
    id: 'conventions', title: 'Conventions used throughout',
    items: [
      'Everything is in decibels: dBm for power, dBi for antenna gain, dB for losses and margins. Adding them up is the whole point.',
      'Frequencies and distances are written with SI prefixes. Sliders that span decades are logarithmic, and say so.',
      'Regulatory and data-sheet numbers are teaching presets carrying the region they describe and the year they were checked. They are not the regulations.',
      'Where a tab models the same thing two ways, the full model is the default and the simple one is the option, so the lab is right before it is approximate.',
    ],
  },
  {
    id: 'models', title: 'How wrong is the simple model?',
    items: [
      'Several tabs carry a Simple / Full control. The point is not either answer but the gap between them, which the readout always shows in the same place.',
      'The full model is always the default: the lab should be right out of the box, and the simplification is something to opt into and watch break.',
      'Whichever model is not selected is still drawn, faint and dashed, so the gap never needs a click to see.',
      'The honest answer to \u201cis this model good enough\u201d is always another question: good enough for what? The same approximation can be fine for one number and useless for the next.',
    ],
  },
  {
    id: 'checks', title: 'How the numbers are checked',
    items: [
      'A numerics bench (`npm test`) checks against closed forms: free-space loss against the textbook constant, the noise floor against kT\u2080B, sensitivity against published data-sheet figures, and the budget cascade against the sum of its own terms.',
      'A golden file holds the numbers every tab shows at its defaults, so a change that moves one is noticed.',
      'A browser test drives every tab and control in headless Chromium, round-trips every share link, and downloads every export.',
    ],
  },
  {
    id: 'simplifications', title: 'Deliberate simplifications',
    items: [
      'Antennas are a gain number. No patterns, no polarisation, no height-gain: a real antenna is a lab of its own.',
      'External noise is a coarse table in the style of ITU-R P.372, interpolated in log frequency. The real curves are fits to decades of measurement.',
      'The link budget is a median. Real links are distributions, which is what the Fading tab is for.',
      'This is a teaching model, not a planning tool. For siting a real station, use Radio Mobile, Splat! or VOACAP.',
    ],
  },
];

export function renderAbout(tabs, go) {
  const page = el('article', { class: 'about-page' });
  const tabLink = (t, text) => { const a = el('a', { href: `?tab=${t.id}`, class: 'link', text }); a.addEventListener('click', (e) => { e.preventDefault(); go(t.id); }); return a; };
  page.append(
    el('h1', { text: 'RF Propagation Lab' }),
    el('p', { text: 'Browser simulations of how a radio signal gets from one antenna to another: the link budget that decides whether it arrives, the noise it competes against, and the paths it takes. The same budget is filled in for AM broadcast, FM broadcast, ham HF, LoRa and Wi-Fi, which is where the six-decade spread in their ranges comes from. Everything runs in the page; no board is needed, and every view can be shared as a link.' }),
    el('p', { text: `Build: ${SEMESTER}. Exported files carry this tag in their names.` }),
  );
  // contents: the tabs in their top-bar groups, then the general sections
  const nav = el('nav', { class: 'about-nav', 'aria-label': 'On this page' });
  const groups = new Map();
  for (const t of tabs) { const g = t.group ?? 'Other'; if (!groups.has(g)) groups.set(g, []); groups.get(g).push(t); }
  for (const [g, ts] of groups) nav.append(el('div', { class: 'about-nav-group' }, el('span', { class: 'about-nav-label', text: g }), ...ts.map((t) => el('a', { href: `#about-${t.id}`, text: t.short ?? t.title }))));
  nav.append(el('div', { class: 'about-nav-group' }, el('span', { class: 'about-nav-label', text: 'Also' }), ...GENERAL.map((sec) => el('a', { href: `#about-${sec.id}`, text: sec.title })), el('a', { href: '#about-source', text: 'Source and reporting' })));
  page.append(nav);
  for (const t of tabs) {
    const info = INFO[t.id];
    page.append(el('h2', { id: `about-${t.id}` }, el('span', {}, el('span', { class: 'about-group', text: t.group ?? '' }), el('span', { text: t.title })), tabLink(t, 'Open tab →')));
    if (!info) continue;
    page.append(
      el('h3', { text: 'What it shows' }), el('p', { text: info.what }),
      el('h3', { text: 'How the numbers are computed' }), el('p', { text: info.how }),
      el('h3', { text: 'Equations' }), ...info.eqs.map((eq) => equation(...eq)),
      el('h3', { text: 'Look for' }), el('ul', {}, ...info.look.map((l) => el('li', { text: l }))),
    );
  }
  for (const sec of GENERAL) page.append(el('h2', { id: `about-${sec.id}`, text: sec.title }), el('ul', {}, ...sec.items.map((l) => el('li', { text: l }))));
  page.append(
    el('h2', { id: 'about-source', text: 'Source, licence and reporting' }),
    el('p', {}, el('span', { text: 'The lab is plain ES modules with no build step, GPL-2.0, at ' }), el('a', { href: REPO, class: 'link', target: '_blank', rel: 'noopener', text: REPO.replace('https://', '') }), el('span', { text: '. Equations are typeset by KaTeX (MIT licence), shipped with the page so nothing is fetched from elsewhere.' })),
    el('p', { text: 'Something wrong or unclear? The Report button at the top opens an issue form with a link to the exact view you were looking at. Instructors: the Assignment link panel under the exports makes a link that starts students at a chosen view with a note.' }),
  );
  return page;
}
