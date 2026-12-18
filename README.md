# rf-propagation-lab

Browser simulations of how a radio signal gets from one antenna to another: the **link budget**
that decides whether it arrives, the noise it competes against, and the paths it takes. The same
budget is then filled in for AM broadcast, FM broadcast, ham HF, LoRa and Wi-Fi, which is where
the six-decade spread in their ranges comes from. No board is needed; everything runs in the
page. Served from GitHub Pages; plain ES modules, no build step, no dependencies (KaTeX is
vendored).

Live site: https://interactive-hardware-interfacing.github.io/rf-propagation-lab/

A sibling of [signal-modulation-lab](https://github.com/interactive-hardware-interfacing/signal-modulation-lab),
[analog-circuits-lab](https://github.com/interactive-hardware-interfacing/analog-circuits-lab) and
[intro-emf-lab](https://github.com/interactive-hardware-interfacing/intro-emf-lab): same look,
same conventions (share links, assignment links, semester-tagged exports, bench + smoke test
before every deploy).

> **Build status: v1 complete.** All seven v1 tabs are done: Budget, Noise, Free space, Ground,
> Terrain, Fading and Systems. Next is Measured (v1.1), then Skywave and Beacons (v1.2). See
> [`docs/plan.md`](docs/plan.md) for the full design and what lands when.

## The spine

```
P_rx = P_tx − L_feed,tx + G_tx − L_path − L_misc + G_rx − L_feed,rx
link closes when   P_rx  ≥  N + SNR_required + fade margin
                   N     =  −174 dBm/Hz + 10log₁₀(B) + NF   (or external noise, below ~30 MHz)
```

Every tab adds or explains **one term**.

## Tabs

| Group | Tab | What it shows | Status |
| --- | --- | --- | --- |
| Link | **Budget** | The whole cascade as a waterfall, the range it implies, and a Signal card showing what the carrier carries and where the bandwidth and required SNR come from. | **done** |
| Link | **Noise** | kTB and noise figure; the external noise that takes over below 30 MHz; Friis' formula as the decision of where to put the preamp; and every mode placed on the 10 log B floor by the SNR it needs. | **done** |
| Link | **Lightning** | Atmospheric noise from the world's thunderstorms, from ITU-R P.372's maps: against frequency with its 10–90 % band, through the day in every season, and seven sites side by side (the Congo basin, Svalbard, and five radio observatories). | **done** |
| Path | **Free space** | FSPL against distance; received power against frequency for fixed gain, one dish and two dishes; and effective aperture in square metres, which is where the frequency term actually comes from. | **done** |
| Path | **Ground** | Two-ray interference with real Fresnel reflection coefficients, the breakpoint and the 40 dB/decade beyond it, loss against receiver height, and the fitted exponent and shadowing spread that measurement gives instead. | **done** |
| Path | **Terrain** | The path profile with the Earth's bulge added to the ground, clearance as a fraction of the first Fresnel zone, knife-edge diffraction, and what another metre of mast buys. Seeded synthetic terrain, selectable refraction. | **done** |
| Path | **Fading** | Rayleigh, Rician and lognormal tails; a seeded fade record with the margin drawn across it; selection diversity; and what each extra nine of availability costs in reach. | **done** |
| Path | Measured | Model against measurement, with sample data and an optional `rssi-demo` CSV. | v1.1 |
| Sky | Skywave | The ionosphere: MUF, LUF, skip zone, D-layer absorption, band openings by hour. | v1.2 |
| Sky | Beacons | WWV and the NCDXF network as a link-margin meter you can hear. | v1.2 |
| Sky | Moonbounce | The radar-equation path term, and both lunar ephemerides with the gap between them. | v2 |
| Systems | Coverage | A draggable receiver, then contours, over seeded synthetic terrain. | v2 |
| Systems | **Systems** | All six budgets side by side as a table, their reach over nearly five decades, and each one's sensitivity against the thermal floor. | **done** |

## Two conventions worth knowing

**Every view is reproducible from its URL** (the **Share** button), and the **Assignment link**
panel under the exports starts students at a chosen view with a note. Everything in a link is
treated as untrusted (`app/sanitize.js`).

**How wrong is the simple model?** Several tabs model the same thing two ways and carry a
`Simple / Full` control. The point is the gap between them, which the readout always shows in
the same place. The full model is the default — the lab should be right out of the box, and the
simplification is something to opt into and watch break. Whichever model is not selected is
still drawn, faint and dashed, so the gap never needs a click to see. The shell owns the control
(`Shell.buildModelControl`); a tab opts in by declaring `models: { simple, full }`. The Noise tab
is the first to use it: its simple model is the one on every data sheet, kT₀B + NF, and in a city
at 3 MHz it is about 55 dB optimistic. Terrain is the clearest case: both models see the same ground
and compute the same diffraction, and the only difference between them is the Earth's bulge, so
the error is d₁d₂/2kR and a student can check it by hand.

## Running it

Open `index.html` through any static server (ES modules do not load from `file://`):

```
npm run serve          # python3 -m http.server 8000, then open http://localhost:8000
npm test               # node bench/run.js: several hundred checks, a few seconds
npm run smoke          # headless Chromium through every tab and control (needs playwright)
```

For the smoke test: `npm install --no-save playwright && npx playwright install chromium`, or set
`CHROME_PATH` to an installed Chrome.

## Tests

| File | What it checks |
| --- | --- |
| `rf.js` | Free-space loss against the textbook 32.45 dB constant and against the km/MHz form; the 6 dB an octave of distance or frequency costs; aperture falling as 1/f² at fixed gain while a fixed dish gains 6 dB an octave, and the two cancelling; kT₀ = −174 dBm/Hz; **LoRa SF12 landing on the data sheet's −137 dBm** and Wi-Fi's floor sitting the expected 5–10 dB under its spec minimum; external noise dominating on HF and not at 915 MHz; the cascade summing to its own terms; feedline loss costing more at the receiver than the transmitter; range halving for 6 dB; every preset carrying its region and checked year; the Signal card's traces and every audio clip |
| `about.js` | Every About equation parses in KaTeX strict mode with an explanation and its symbols; every tab has an entry; the numbers the text quotes are the code's |
| `app.js` | Link sanitizing (hostile notes, unknown keys, prototype pollution), URL helpers, CSV and export names, themes and contrast, issue forms, the tab contract, no innerHTML in `app/`, the page skeleton |
| `atmos.js` | The port of the ITU's atmospheric-noise code against the sample output that code documents (to 1e-6 dB), the size of every coefficient array, and what P.372 says the noise does: falls with frequency, is below galactic noise by 30 MHz, is louder at night, in the tropics and in local summer, and holds its decile curves past where P.372's figures end |
| `claims.js` | The sentences: every try-this prompt and About line that states a number or a comparison, checked both that the page still says it and that the model still makes it true |
| `tabs.js` | The tabs themselves, under a minimal fake DOM: every tab from its defaults, share-link round trips, Budget presets, the Fading record against its channel, Systems reach against the core inversions, the Ground conductor case, theme-aware colours, and golden's defaults against the tabs' own compute |
| `golden.js` | The numbers the tabs show at their defaults, frozen in `bench/golden.json` (`npm run freeze` to update, with the reason in the commit). A change detector, never a correctness claim |

**Where a number in a test is allowed to come from.** A test that was written by running the lab
and recording what it printed proves only that the lab is consistent with itself. Every numeric
expectation in `bench/tests/` should be one of: a closed form worked out in the test itself; a
figure published outside this lab, with its source named in a comment; a round-trip or an
invariant that holds regardless of the value; or a cross-check between two independent routes to
the same answer. `bench/golden.json` is the deliberate exception and is treated as a change
detector rather than evidence of correctness.

### Mutation testing

`npm run mutate` is the check on the checks. It takes a scratch copy of the repo, breaks one
thing in a core module — a dropped term, a flipped sign, a constant off by a bit — and runs the
bench. A mutation the bench fails on is *killed*: something was really pinning that behaviour.
A mutation that survives is a hole, and the report names it.

Every mutation is killed, and the report distinguishes a weaker outcome: a mutation caught only
by the frozen golden file, where no check understands the physics and re-freezing golden for an
unrelated reason would let it through. There are currently none of those.

It verifies the unmutated copy passes before doing anything else, because a mutation harness
whose baseline is broken reports every mutation as killed and means nothing.

### The independent audit

`npm run verify` re-derives the lab's numbers from scratch in NumPy and SciPy and compares.
`bench/audit/dump.mjs` writes what the lab says; `bench/audit/ref.py` rebuilds every case from
its textbook definition, sharing no code and no constants with the JavaScript. Where the lab
uses a fitted approximation the reference uses the exact function instead — `scipy.special.fresnel`
against the P.526 knife-edge fit, `scipy.stats.rice` against the integrated Rician density,
`scipy.stats.norm` against the fitted erfc — and link budgets are rebuilt from noise temperatures
rather than noise figures, which is the independent route to the same answer.

It covers free space, noise, Friis' cascade, the link budget, the
path profile, knife-edge diffraction, two-ray interference, Fresnel reflection coefficients,
clutter fitting, all four fading distributions and the atmospheric-noise maps. The last
is rebuilt as array algebra from the coefficients, and its coefficients are checked against the
ITU's own data files when `ITU_P372_DATA` points at them (they are in the ITU-R Study Group 3
repository below, not in this one). It needs Python with NumPy and SciPy, so it
is not part of `npm test`; run it when the physics changes.

`npm run smoke` drives headless Chromium: every slider to both ends, every select and button,
URL round trips, accessible names, CSV and PNG downloads, the report link, About links, reset,
keyboard, assignment links (including hostile ones), dark mode, typeset equations, the Signal
card's traces and audio, the model convention, and a 390 px phone layout.

## Layout

```
index.html              the single page
app/
  main.js               boot: builds the Shell from the tab registry
  shell.js              tab bar, controls, plot cards, readouts, URL state, export,
                        and the simple/full model control
  plot.js               canvas plotter: linear/log axes, lines, bars, bands, legend
  ui.js                 control builders
  sanitize.js           the gate for everything in a URL
  theme.js, audio.js, state.js, version.js, about.js, style.css
  tabs/                 one module per tab; tabs/index.js is the registry
core/                   the numerics, no DOM: everything runs under node in the bench
  num.js                log/linear spacing, stats, dB helpers, adding powers properly
  pathloss.js           free-space loss, aperture, gain from a fixed dish
  noise.js              kTB, noise figure, ITU-R P.372 external noise, sensitivity, sky temperature
  linkbudget.js         the cascade, margin, max range
  waveforms.js          the Signal card's traces
  audio.js              clips: the modes, fading, auroral buzz, a flare fadeout
  systems.js            the dated, region-tagged preset table and the mode table
  ground.js             two rays with Fresnel reflection, clutter, and the reach inversions
  terrain.js            curvature, Fresnel zones, knife-edge diffraction, seeded terrain
  fading.js             Rayleigh, Rician, shadowing, diversity, and the seeded fade record
  rng.js                the seeded generators everything reproducible is built on
  atmospheric.js        ITU-R P.372 atmospheric noise: the 1 MHz maps, frequency and decile curves, the sites
  p372atmos.js          the ITU coefficients, generated by bench/tools/extract_p372_atmos.py; do not edit
bench/                  run.js, harness.js, tests/, golden.json, smoke.mjs, mutate.mjs, audit/, tools/
vendor/katex/           KaTeX 0.16.11 (MIT)
docs/
  plan.md               the full design: every tab, the phasing, the open decisions
  architecture.md       how a tab plugs into the shell, and the numerical choices
.github/                issue forms, PR template, deploy workflow (bench + smoke, then Pages)
```

## Not a planning tool

This is a teaching model. Its regulatory and data-sheet numbers are presets carrying the region
they describe and the year they were checked, not the regulations; its propagation models are
the textbook ones, deliberately simple, with their limits stated on the About page. For siting a
real station use Radio Mobile, Splat! or VOACAP.

## License

GPL-2.0 (see `LICENSE`), as for the other repositories in this organization.

`core/p372atmos.js` holds coefficients extracted from the ITU-R Study Group 3 HF software
(<https://github.com/ITU-R-Study-Group-3/ITU-R-HF>, `P372/Data`), and `core/atmospheric.js` is a
port of its `GetFamParameters()`. That software is published for use "free from any copyright
assertions", provided as is and without warranty; see its README.
