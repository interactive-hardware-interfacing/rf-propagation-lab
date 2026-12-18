// The About page: what each tab shows, how its numbers are computed, and the equations.
// Numbers that the tabs and cores own are imported from them, so the text cannot drift from the
// code; the bench checks every equation parses and every tab has an entry. An equation is
// [title, TeX, what it says in a sentence or two, [[symbol in TeX, its meaning], ...]].

import { el } from './ui.js';
import { SEMESTER, REPO } from './version.js';
import { K_DBM_HZ, T0 } from '../core/noise.js';
import { MODES } from '../core/systems.js';
import * as T from '../core/terrain.js';
import * as G from '../core/ground.js';
import * as A from '../core/atmospheric.js';

const S = String.raw;

export const INFO = {
  budget: {
    what: 'The whole link, added up in decibels: the transmitter\u2019s power, what the feedline and the path take away, what the antennas give back, and what is left when it arrives. Underneath, the noise floor the receiver is competing against and the sensitivity that follows from it. The waterfall shows every term as a bar starting where the last one ended; the range plot turns the same budget into a distance. The Signal card shows what the carrier is carrying, and where the bandwidth and the required SNR come from.',
    how: `Free-space loss is the Friis result. The noise floor is kT\u2080B, with kT\u2080 = ${K_DBM_HZ} dBm/Hz at the reference temperature 290 K, raised by the receiver\u2019s noise figure and the external noise arriving at the antenna together: they add as noise factors, not in dB, so whichever is larger sets the floor and the other barely moves it. Sensitivity is that floor plus the SNR the mode needs: ${Object.keys(MODES).length} modes are tabulated, from Q65 at \u221225 dB to Wi-Fi\u2019s fastest rate at +25 dB. Everything in the budget is referred to the receiver’s input, which is where the cascade ends. The receive feedline is charged against the signal there, so it is not charged against the noise as well: what it does to the noise is attenuate the external part of it along with the signal. That is why a dB of receive feedline costs a full dB on Wi-Fi, where the receiver is the noise, and nothing at all on AM broadcast, where the noise comes from outside. The Signal card\u2019s traces are drawn far slower than the real thing so the cycles are visible.`,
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
    look: ['Doubling the distance and doubling the frequency both cost 6 dB, for completely different reasons.', 'Below about 30 MHz the noise floor stops depending on the receiver at all: watch the \u201cset by\u201d readout change as you sweep the frequency.', 'LoRa and Wi-Fi transmit within 6 dB of each other. Switch between them and watch the sensitivity, not the power, do the work.'],
  },
  noise: {
    what: 'The budget’s N term on its own. Three cards: what arrives at the antenna against frequency, for four kinds of site, with the receiver’s own noise figure drawn across it; the same three components arranged three ways, to show what Friis’ noise formula is actually for; and every mode placed on the 10 log B floor by the signal-to-noise ratio it needs.',
    how: `Thermal noise is kT₀B with kT₀ = ${K_DBM_HZ} dBm/Hz at the reference temperature T₀ = ${T0} K. External noise is ITU-R P.372’s median man-made noise (Table 1, Fₐₘ = c − d log₁₀ f, for city, residential, rural and quiet rural sites) with its galactic noise added as a power. Galactic noise reaches the ground only above the F2 layer’s critical frequency: none below foF2, all of it above three times foF2 (P.372’s two endpoints), with a ramp in log frequency between them that is this lab’s assumption. With no time of day on this tab, foF2 is taken as a typical night value, 2.8 MHz, the plasma frequency of 10¹¹ electrons per cubic metre; that lets the most galactic noise through. The total is combined with the receiver by adding noise factors and subtracting the one kT₀B that both of them already count. The receiver chain is Friis’ noise formula evaluated as noise temperature, which is what the bars show: each stage’s own contribution divided by the gain ahead of it. A passive loss of L dB enters as a stage with gain −L dB and noise figure +L dB, which is why a feedline in front of everything adds its loss straight onto the system noise figure. The crossover frequency is found by bisection in log f on the same interpolated table.`,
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
  atmos: {
    what: 'The noise of the world’s thunderstorms, which below 30 MHz the ionosphere carries thousands of kilometres. Three cards: the noise against frequency at one site, season and time of day, with the band it stays inside 80 % of the hours; the same noise through the day in every season; and seven sites side by side at the same hour.',
    how: `ITU-R P.372 gives atmospheric noise as world maps of its median at 1 MHz for each of six 4-hour blocks of local time in each of four seasons, with curves for how it changes with frequency and how far it strays from the median. The lab uses the numerical representation of those maps and curves that the ITU-R Study Group 3 software uses — Fourier series fitted by Lucas and Harper (NBS Technical Note 318, 1965) to the CCIR Report 322 measurements — ported from that software and reading coefficients extracted from its data files. Each time block is shown as P.372’s figures show it, without the hour-by-hour interpolation the ITU software adds. The ${A.SITES.length} sites are presets: one in the Congo basin, one on Svalbard, and five radio observatories. The medians of atmospheric, man-made and galactic noise are added as powers, as the Noise tab adds man-made and galactic noise; the decile band drawn is the atmospheric noise’s own. Each time block gets a fixed typical ionosphere — night, dawn or dusk, or day — whose critical frequency decides how much galactic noise gets down, as on the Noise tab.`,
    eqs: [
      ['What the deciles mean', S`P\left(F_a > F_{am} + D_u\right) = 10\%, \qquad P\left(F_a > F_{am} - D_l\right) = 90\%`,
        'Within one season and one 4-hour block, the noise varies from hour to hour and night to night. The median is the middle of that spread; the upper decile is the level exceeded one hour in ten, which is what a link that must work 90 % of the time has to be built for.',
        [[S`F_a`, 'the external noise figure in a given hour, dB above kT₀B'], [S`F_{am}`, 'its median over the season and time block'], [S`D_u,\ D_l`, 'upper and lower decile ratios, dB']]],
      ['Adding the three sources', S`F_a = 10\log_{10}\left(10^{F_{atm}/10} + 10^{F_{man}/10} + 10^{F_{gal}/10}\right)`,
        'Noise powers add, so the loudest source sets the total and the others barely move it. At night at 2 MHz the atmospheric term is usually tens of dB above the others, which is why the man-made environment hardly matters there.',
        [[S`F_a`, 'the total external noise figure, dB above kT₀B'], [S`F_{atm},\ F_{man},\ F_{gal}`, 'the medians of atmospheric, man-made and galactic noise, dB above kT₀B']]],
    ],
    look: ['On a summer night at Green Bank at 3.5 MHz the lightning is about 30 dB above a quiet site’s man-made noise, and still about 7 dB above a city’s. That is why the quiet zone buys so little after dark.', 'Which season is loudest depends on the site. Green Bank’s nights are loudest in Jun–Aug, Jodrell Bank’s and Svalbard’s in Dec–Feb, Arecibo’s in Sep–Nov: “summer is louder” is not a rule.', 'Loud blocks tend to be the most variable as well: on average the decile band widens as the median rises.', 'By day the F2 layer hides galactic noise up to about 9 MHz, at night only up to about 3 MHz. Even at 20 MHz the noise arriving at a quiet site is more than 20 dB above kT₀B at every site and hour, so a 10 dB receiver still is not what limits it.'],
  },
  freespace: {
    what: 'The baseline the rest of the Path group is measured against, and an answer to the question everyone asks about Friis: if nothing out there absorbs anything, why does a higher frequency cost more? The first card is the familiar 20 dB per decade of distance. The second draws received power against frequency three times over — fixed gain at both ends, a dish at one end, dishes at both — and the slope comes out negative, flat and positive. The third gives the reason in square metres.',
    how: `Free-space loss is the Friis result, computed from 20 log₁₀ d + 20 log₁₀ f − 147.55, where the constant is 20 log₁₀(4π/c). Effective aperture is A = Gλ²/4π and a dish's gain is the same relation read backwards, G = 4πAη/λ², with the efficiency η adjustable because a real reflector never catches all of its own area. Nothing on this tab is approximated: it is all one equation seen from three directions.`,
    eqs: [
      ['Free-space loss', S`L = \left(\frac{4\pi d}{\lambda}\right)^{2} = \left(\frac{4\pi d f}{c}\right)^{2}`,
        'The ratio of transmitted to received power between two isotropic antennas. The wave is not attenuated by anything; the power simply spreads over a sphere that grows as the square of the distance. That accounts for the d, and for nothing else in the expression.',
        [[S`L`, 'path loss as a power ratio, usually quoted in dB'], [S`d`, 'distance between the antennas'], [S`\lambda`, 'wavelength'], [S`f`, 'frequency'], [S`c`, 'speed of light']]],
      ['Where the frequency actually comes from', S`A_{e} = \frac{G\lambda^{2}}{4\pi}, \qquad P_{rx} = P_{tx}\,G_{tx}\,\frac{A_{e,rx}}{4\pi d^{2}}`,
        'An antenna of a given gain has an effective collecting area that shrinks with the square of the wavelength. The frequency term in the loss is that shrinkage, written on the wrong side of the equation. It is a property of the antenna, not of the journey.',
        [[S`A_{e}`, 'effective aperture: the area of wavefront the antenna collects, in square metres'], [S`G`, 'gain as a ratio, not in dB'], [S`\lambda`, 'wavelength'], [S`P_{rx},\ P_{tx}`, 'received and transmitted power'], [S`d`, 'distance between the antennas']]],
      ['Friis written in apertures instead', S`\frac{P_{rx}}{P_{tx}} = \frac{A_{tx}A_{rx}}{\lambda^{2} d^{2}}, \qquad G = \frac{4\pi A \eta}{\lambda^{2}}`,
        'Hold the physical apertures fixed — two dishes of a given diameter — and the same physics says a shorter wavelength is better, by 20 dB per decade rather than worse by 20. Nothing has changed but which quantity is being held constant, which is the whole point of the middle card.',
        [[S`A_{tx},\ A_{rx}`, 'effective apertures at the two ends, in square metres'], [S`\lambda`, 'wavelength'], [S`d`, 'distance between the antennas'], [S`\eta`, 'aperture efficiency: how much of a reflector’s physical area it really uses, typically 0.5 to 0.7']]],
    ],
    look: ['Doubling the distance and doubling the frequency each cost 6 dB, and only one of them is about the path.', 'With dishes at both ends, going up a decade in frequency gains 20 dB — which is how deep-space links ended up where they are.', 'The capture area of an isotropic antenna at 10 GHz is about 72 mm². That number is the entire frequency term.', 'A dish only gains with frequency while it is still many wavelengths across; the readouts say when it is not.'],
  },
  ground: {
    what: 'What a real surface does to the free-space answer, in two incompatible ways. The ground is a mirror, which can be computed exactly: the first card shows the interference lobes close in, the breakpoint, and the 40 dB per decade beyond it, and the second shows the same pattern against receiver height, which is why half a metre can be worth 20 dB. The ground also has buildings on it, which cannot be computed at all — the third card is the fitted exponent and the shadowing spread that measurement actually produces.',
    how: `The two-ray model sums the direct and reflected fields as complex amplitudes, with a real Fresnel reflection coefficient rather than an assumed perfect mirror: the complex permittivity is ε_c = ε_r − j·60λσ, and ${G.SURFACES.length} surfaces are tabulated from dry sand to sea water, in both polarisations. At grazing incidence every surface tends to Γ → −1, which is why the textbook perfect-mirror version works far out and fails close in. The log-distance model and its σ are fitted numbers, not derived ones; the ${G.CLUTTER.length} environments here carry the usual textbook ranges and are teaching figures rather than a standard. The scatter on the third card is generated from the model with seeded lognormal shadowing, and the exponent drawn through it is a least-squares fit to those points — the same operation a measurement campaign performs on real data.`,
    eqs: [
      ['Two rays, added as fields', S`\frac{P_{rx}}{P_{tx}} = \left(\frac{\lambda}{4\pi}\right)^{2}\left|\frac{1}{d_{los}} + \frac{\Gamma e^{-jk\Delta}}{d_{ref}}\right|^{2}, \qquad \Delta = d_{ref} - d_{los}`,
        'The receiver hears the transmitter twice. Amplitudes add, not powers, so the two copies interfere: wherever the extra path is an odd number of half-wavelengths they cancel, and the result rings through deep nulls that have nothing to do with absorption.',
        [[S`\Gamma`, 'Fresnel reflection coefficient of the surface, complex'], [S`d_{los}`, 'length of the direct ray'], [S`d_{ref}`, 'length of the bounced ray'], [S`\Delta`, 'extra distance the bounced ray travels'], [S`k`, 'wavenumber, 2π/λ']]],
      ['The breakpoint, and the exponent after it', S`d_{break} = \frac{4h_t h_r}{\lambda}, \qquad \frac{P_{rx}}{P_{tx}} \longrightarrow \left(\frac{h_t h_r}{d^{2}}\right)^{2}`,
        'Far enough out, the extra path shrinks to 2h_t h_r/d, the two rays very nearly cancel, and what is left falls as the fourth power of distance: 40 dB per decade. The wavelength has vanished from the result, so past the breakpoint two-ray loss does not depend on frequency at all.',
        [[S`d_{break}`, 'distance at which the last interference lobe ends'], [S`h_t,\ h_r`, 'antenna heights above the reflecting plane'], [S`\lambda`, 'wavelength'], [S`d`, 'distance between the antennas']]],
      ['How well the ground reflects', S`\Gamma_h = \frac{\sin\theta - \sqrt{\varepsilon_c - \cos^{2}\theta}}{\sin\theta + \sqrt{\varepsilon_c - \cos^{2}\theta}}, \qquad \Gamma_v = \frac{\varepsilon_c\sin\theta - \sqrt{\varepsilon_c - \cos^{2}\theta}}{\varepsilon_c\sin\theta + \sqrt{\varepsilon_c - \cos^{2}\theta}}`,
        'As the grazing angle goes to zero both expressions go to −1 for any real ground, which is the licence for the textbook perfect mirror. A perfect conductor is the exception: for vertical polarisation its Γ_v is +1 at every angle, so the rays add and there is no 40 dB/decade regime. Vertical polarisation also has a pseudo-Brewster angle where the reflection nearly disappears and the lobes with it; horizontal polarisation has nothing of the kind.',
        [[S`\theta`, 'grazing angle, measured from the surface rather than from the normal'], [S`\varepsilon_c`, 'complex relative permittivity of the ground, carrying its conductivity'], [S`\Gamma_h,\ \Gamma_v`, 'reflection coefficients for horizontal and vertical polarisation']]],
      ['What measurement says instead', S`L(d) = L(d_0) + 10n\log_{10}\frac{d}{d_0} + X_{\sigma}`,
        'No deterministic model survives a city. What survives is a straight line through a logarithmic plot and an honest statement of how far the points scatter about it. Both numbers are fitted; neither is derived from anything.',
        [[S`n`, 'path-loss exponent: 2 in free space, around 3 in suburbs, near 4 in dense city'], [S`d_0`, 'a close-in reference distance where free space still holds'], [S`X_{\sigma}`, 'lognormal shadowing: a zero-mean Gaussian in dB, with standard deviation σ'], [S`\sigma`, 'how far locations at the same range scatter, 4 to 10 dB']]],
    ],
    look: ['Past the breakpoint the loss stops caring about frequency. Change the frequency and watch the far end of the first card refuse to move.', 'Doubling either antenna height is worth 6 dB out there — the only term in the budget where a mast and a power amplifier are interchangeable.', 'Sit in a null on the height card and move half a metre. That is why a dead signal sometimes comes back when you stand up.', 'The shadowing spread is often the bigger of the two clutter numbers. An exponent is a median; σ is what the margin has to pay for.'],
  },
  fading: {
    what: 'Where the fade margin comes from. Every path loss elsewhere in this lab is a median, which means half the time the signal is worse than that and occasionally it is 30 dB worse. The first card is the tail of that distribution, for the three mechanisms that matter; the second is one seeded realisation of it against time, with the margin drawn across it; the third turns the whole thing into the question a designer actually asks, which is how much reach reliability costs.',
    how: `Rayleigh is exact and closed-form: the received power is exponentially distributed, so the probability of being D dB below the mean is 1 − exp(−10^(−D/10)), and the margin for a given availability is its exact inverse. Rician is integrated directly from its density by Simpson's rule rather than going through a Marcum Q function, which is slower and much easier to be sure of; it is written through a scaled Bessel function so that nothing overflows at large K. Lognormal shadowing is a normal tail, with the inverse found by bisection on the forward function for the same reason. Diversity is selection combining over branches assumed to fade independently, so the outage is raised to the power of the number of branches — the most optimistic assumption in the tab, and the About page says so. The time series is two smoothed Gaussian quadrature components plus a steady one, which is the definition of a Rician channel.`,
    eqs: [
      ['Rayleigh fading', S`P(\text{power} < \bar{P} - D\,\mathrm{dB}) = 1 - e^{-10^{-D/10}} \approx 10^{-D/10}`,
        'Many scattered arrivals of similar size and no dominant one. The approximation is excellent past about 10 dB, and it is the origin of the rule every RF engineer carries: on a Rayleigh path each further decade of reliability costs another 10 dB of margin.',
        [[S`D`, 'fade depth below the mean power, in dB'], [S`\bar{P}`, 'mean received power'], [S`P(\cdot)`, 'probability of being at least that far down — the outage']]],
      ['Rician fading', S`p(r) = \frac{2r(K+1)}{\Omega}\exp\left(-K - \frac{(K+1)r^{2}}{\Omega}\right) I_0\!\left(2r\sqrt{\frac{K(K+1)}{\Omega}}\right)`,
        'A dominant arrival with scatter around it. K is the power ratio of the steady part to the scattered part, so K = 0 is Rayleigh exactly and a large K is a channel that barely fades at all. A few dB of K is the difference between a link that needs diversity and one that does not.',
        [[S`r`, 'envelope of the received signal'], [S`K`, 'ratio of steady power to scattered power, a ratio rather than dB'], [S`\Omega`, 'mean power, normalised to 1 here'], [S`I_0`, 'modified Bessel function of the first kind, order zero']]],
      ['Lognormal shadowing', S`P(\text{outage}) = Q\!\left(\frac{D}{\sigma}\right), \qquad Q(z) = \tfrac{1}{2}\,\mathrm{erfc}\!\left(\frac{z}{\sqrt{2}}\right)`,
        'A different mechanism entirely: not interference between rays but the slow variation from one location to another, the σ the Ground tab fits to measurements. Being Gaussian in dB, its tail falls away far faster than Rayleigh’s — but it varies over distance rather than over time, so no amount of waiting fixes it.',
        [[S`D`, 'margin in dB'], [S`\sigma`, 'shadowing standard deviation in dB, typically 4 to 10'], [S`Q(z)`, 'upper tail of the standard normal distribution']]],
      ['Selection diversity', S`P_{out,L} = \left(P_{out,1}\right)^{L}`,
        'Take the best of L branches that fade independently and the outage is raised to the Lth power. Squaring a small probability is worth more than any affordable amount of transmitter power, which is why diversity arrived in mobile radio before almost anything else. Real branches are never quite independent, so this is the optimistic bound.',
        [[S`P_{out,1}`, 'outage probability on one branch'], [S`L`, 'number of branches combined'], [S`P_{out,L}`, 'outage with selection combining']]],
    ],
    look: ['On a Rayleigh path with one branch, every extra nine of availability costs exactly 10 dB. Watch the readout confirm it.', 'Two branches turn 20 dB of margin into about 10. That is the best value in the whole lab.', 'Rayleigh and lognormal tails cross: which one hurts more depends entirely on how much margin you were going to buy anyway.', 'The seeded fade record will not match the theory exactly. That disagreement is what a distribution means.'],
  },
  systems: {
    what: 'The whole lab applied six times over. Nothing new is computed: the same cascade from the Budget tab, the same derived sensitivity from the Noise tab, the same propagation models from the Path tabs, run across the preset table and laid out so the comparisons cannot be avoided. The table is the deliverable; the bar chart shows the spread in reach, which is nearly five decades; the third card draws each system’s sensitivity against its bandwidth, over the thermal floor.',
    how: `Each row is a full link budget at its own frequency, with sensitivity derived from the mode’s bandwidth and required SNR and the receiver’s noise figure — no data-sheet sensitivity is stored anywhere in this lab. The fade margin is subtracted from every budget before the reach is worked out. Reach is computed under whichever of three models is selected: free space, a dual-slope two-ray form (free space to the breakpoint, then 40 dB a decade, which is the monotonic engineering version of the Ground tab’s exact interference sum), or a clutter exponent. The presets carry the region they describe and the year their regulatory numbers were checked, and each one names its source; they are teaching figures, not the regulations.`,
    eqs: [
      ['The whole thing, once more', S`L_{afford} = P_{tx} - L_{feed,tx} + G_{tx} + G_{rx} - L_{feed,rx} - S_{\min} - M_{fade}`,
        'Everything a link can spend on the path: what leaves the transmitter, what the antennas give back, less what the receiver needs and what the fading demands. Every term here has had its own tab. Reach is just this number fed backwards through a propagation model.',
        [[S`L_{afford}`, 'the most path loss this link can stand, dB'], [S`P_{tx}`, 'transmitter power, dBm'], [S`G_{tx},\ G_{rx}`, 'antenna gains, dBi'], [S`S_{\min}`, 'sensitivity, derived rather than quoted'], [S`M_{fade}`, 'fade margin, from the Fading tab']]],
      ['How far each one sits above the thermal floor', S`S_{\min} = kT_0B\,F + \mathrm{SNR}_{req}, \qquad kT_0B\,[\mathrm{dBm}] = -174 + 10\log_{10}B`,
        'Ten times the bandwidth is ten times the noise, which is the sloped line on the third card. Each system sits above it by its noise figure plus the SNR its mode demands — except below about 100 MHz, where external noise lifts it much further and no receiver design can get it back. The reach in the table does not follow bandwidth, because EIRP varies by 60 dB across these six and swamps it.',
        [[S`B`, 'bandwidth, Hz'], [S`F`, 'system noise factor'], [S`\mathrm{SNR}_{req}`, 'what the mode needs at the detector, dB'], [S`S_{\min}`, 'sensitivity, dBm']]],
    ],
    look: ['LoRa and Wi-Fi transmit within 6 dB of each other and differ in reach by orders of magnitude. The readouts show exactly which term does it.', 'AM broadcast’s budget reaches over ten thousand kilometres in free space with no antenna gain at all, into a receiver with −20 dBi — and ham HF, on a tiny fraction of the power, reaches further still. The noise each one faces, not its power, decides the order.', 'Switch from free space to a clutter exponent and the long paths lose far more than the short ones — compounding an exponent hurts most where the distance is largest.', 'The ham HF row is honestly wrong until the Skywave tab exists: 3000 km is nothing like a free-space path.'],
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
    id: 'boundaries', title: 'Where each model stops',
    items: [
      'Free space is a far-field result. Inside \u03bb/2\u03c0 of the antenna there is no propagating wave to speak of, and the Friis expression passes through 0 dB at \u03bb/4\u03c0 and reports gain below that. The lab says so rather than hiding it, because the number it prints there is arithmetic and not propagation.',
      'An antenna does not have its quoted gain until about 2D\u00b2/\u03bb away. A 30 m dish at 100 GHz has not formed its beam for 600 km.',
      'Two rays over a flat plane is a line-of-sight model. Past the radio horizon the Earth curves away under both rays and the Terrain tab is where that belongs.',
      'The clutter exponents come from mobile and indoor measurement campaigns between roughly 30 MHz and 6 GHz. Outside that band the third card on the Ground tab is extrapolating somebody else\u2019s data. Its reference distance is pinned to the far field for the same reason.',
      'A single knife edge describes one sharp isolated obstacle. With several significant edges it under-reads; deep in the shadow, past about v = 5, the edge\u2019s own shape and everything scattering in from the sides matter more than the model does.',
      'Diffraction round the Earth itself is smooth-sphere, not knife-edge, and a sphere diffracts far more than a ridge of the same height. Beyond the horizon this lab is optimistic, and past a few hundred kilometres nothing reaches by diffraction at all.',
      'P.372’s man-made noise lines were fitted between 0.3 and 250 MHz. Above that the lab extrapolates them, and never lets the antenna temperature fall below 290 K (Fₐ = 0 dB), because a terrestrial antenna sees warm ground over much of its pattern. A dish pointed at cold sky is quieter than that; above about 10 GHz water vapour makes the sky noisier again. Neither is modelled.',
      'Atmospheric noise from lightning has its own tab, but it is not in the Budget, Noise or Systems floors, which would need a site, season and hour to include it; those tabs say how much it could add at their frequency. The ionosphere’s critical frequency, which decides how much galactic noise reaches the ground, is a fixed typical value rather than a prediction: 2.8 MHz at night, 4.9 MHz at dawn and dusk, 9 MHz by day. Real values run from about 2 MHz to over 15 MHz with latitude, season and the sunspot cycle.',
      'Selection diversity assumes the branches fade independently, which is the most optimistic assumption in the lab. Real branches are correlated and buy less.',
    ],
  },
  {
    id: 'simplifications', title: 'Deliberate simplifications',
    items: [
      'Antennas are a gain number. No patterns, no polarisation, no height-gain: a real antenna is a lab of its own.',
      'External noise is the median of ITU-R P.372’s man-made and galactic lines. Real noise varies by hour, season and site by tens of dB about that median, and has an impulsive part the median does not describe.',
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
