# Architecture

How the page is put together, how a tab plugs into the shell, and how to add one.

## The parts

```
index.html ─ app/main.js ─ Shell (app/shell.js) ─┬─ tab modules (app/tabs/*.js)
                                                 ├─ plot cards: one canvas + Plot (app/plot.js) each, or an HTML card
                                                 ├─ readouts, listen buttons, try-this list
                                                 ├─ URL state (app/state.js)
                                                 └─ audio playback (app/audio.js)
                                                      └─ clips from core/audio.js
```

- **core/** is pure numerics. Nothing in it touches the DOM, so every module runs under node
  in the bench (`bench/run.js`).
- **app/shell.js** owns what the tabs share: the tab bar, the control panel, the grid of plot
  cards, the right-hand panel, URL state, CSV and PNG export. It redraws on the next animation
  frame after any control change, and again whenever the stage is resized.
- **app/tabs/** holds one module per tab; `tabs/index.js` lists them in tab-bar order.

## The tab contract

```js
export default {
  id, title, lead,                 // id is the URL `tab=`; lead is the sentence under the title
  group, short,                    // top-bar group ('Link' | 'Path' | 'Sky' | 'Systems') and optional short button label
  columns,                         // optional: 3 for a three-column stage (default 2)
  prefix,                          // two letters; every URL key the tab reads starts with `${prefix}_`
  cards: [{ id, title, kind: 'plot' | 'html', span: 1 | 2, rows: 1 | 2, aspect }],
  tryThis: ['...'],                // questions for students, shown on the right
  listen: [{ label, make }],       // optional; make() returns a Float32Array at the audio sample rate
  listenNote: '...',               // optional line under the listen buttons

  init(shell, state)               // read state (getNum / getStr / getBool), build controls into shell.controlsEl
  compute()                        // recompute everything the cards and readouts need
  draw(cardId, target)             // target is a Plot (call target.begin(...) first) or the card's HTML element
  readouts()                       // -> [{ label, value, note }] and [{ warn }] rows
  status()                         // one line for the footer
  getState()                       // every control that changes the picture, as URL params
  csv()                            // text for "Traces CSV"
  cardVisible(cardId)              // optional: false hides a card (e.g. the other mode's plots)
  destroy()                        // optional
};
```

Controls call `shell.update()` after a change.

**URL input is untrusted.** The shell passes the query string through `app/sanitize.js` before
`init` sees it: only the shell's keys and keys under a tab's prefix survive, and values are
length-capped. In `init`, read every value with `getNum` (clamped to the control's range),
`getStr` with the list of allowed values, or `getBool`; text goes through a sanitizer (see
`sanitizeText` for the message box, `sanitizeNote` for assignment notes) and is shown with
`textContent` only. There is no `innerHTML` anywhere in `app/`; keep it that way.

**Colours** come from `COLORS` in `app/plot.js`, read at draw time, so the theme toggle can swap
the palette (`PALETTES.light` / `PALETTES.dark`). Don't hard-code colours in a tab. `listen` may be a getter, so its labels can follow
the current settings; the shell only rebuilds the buttons when the labels change.

HTML cards are redrawn on every update too. Build the DOM once and rebuild only when what it
shows changes: store what the card last drew in a `data-` attribute and return early if it is
the same (see `drawSignal` in `tabs/budget.js`, which rebuilds its
canvases only when the mode changes and redraws into them on every update).

**Modes.** A tab with modes (none in this lab yet; the convention is shared with the sibling labs) hides the controls that do not
apply by setting `hidden` on them, and hides cards with `cardVisible(id)`. The smoke test sweeps
each mode's controls separately (it treats the first segmented control as the mode switch).

## Adding a tab

1. Put the numerics in `core/<topic>.js` (no DOM) and their checks in a new `bench/tests/<topic>.js`
   (export `xChecks(check, mark)` and call it from `bench/run.js`), against a closed form or a
   textbook number. Add the tab's default readouts to `bench/tests/golden.js` and re-freeze.
2. Create `app/tabs/<id>.js` following the contract and register it in `app/tabs/index.js`.
3. Add its entry to `INFO` in `app/about.js` (what / how / equations / look for).
4. Prefix its URL keys (`bu_` is taken; `no_`, `fs_`, `gr_`, `te_`, `fa_`, `me_`, `sk_`, `be_`, `em_`, `co_`, `sy_` are reserved for the planned tabs); on/off settings go into the URL as `'1'`/`'0'` (the bench checks this) and put every control in `getState()`.
5. `npm test` and `npm run smoke` must pass; `bench/tests/app.js` also lints the tab against the contract. The smoke test drags every slider to both ends,
   clicks every toggle and button, round-trips the URL and checks every control has a name.

## The simple/full convention

Several tabs model the same thing two ways. A tab opts in by declaring

```js
models: { simple: 'Flat Earth', full: '4/3 Earth + diffraction', note: '...' },
modelError() { return { label: 'Simple-model error', value: '1.03 dB' }; },
```

and the shell (`buildModelControl`) does the rest: one segmented control at the top of the
panel, the choice kept in `<prefix>_mdl` and written into the share link, and `modelError()`
rendered as the first readout row with its own style. The tab reads `this.model`, which is
`'s'` or `'f'`.

Three rules the whole lab follows:

- **Full is the default.** The lab is right out of the box; the simplification is something the
  student opts into to watch it break. Never show a wrong answer first.
- **The unselected model is still drawn**, faint and dashed. The gap is the teaching, so it
  should never need a click to see.
- **The error readout is in the same place with the same label on every tab.** It is the one
  number the convention exists to show.

## Numerical notes

**Invert by bisection on the forward function.** `core/fading.js` needs the inverse normal
tail and the margin for a given availability. Both could be fitted directly; both are instead
found by bisecting the function they invert. It is slower and it cannot drift away from the
forward model, which on a tab whose entire job is reading numbers off a distribution is the
trade worth making. Rayleigh is the exception: its inverse is exact and closed-form, so it is
written out, and the bench checks the two agree.

**Keep the exponent near zero.** The Rician density multiplies a very small exponential by a
very large Bessel function. Written literally it overflows by K = 40; written through the
scaled `i0e(x) = I₀(x)e^(−x)` with the +x folded back into the exponent, it stays finite
everywhere the tab can reach. The same trick is why the lab can show outages down to 1e-12.

**Fields add, powers do not.** `core/ground.js` sums the direct and reflected rays as complex
amplitudes, because that interference is the entire content of the two-ray model. Anywhere two
paths can reach the same receiver, the sum has to be done in field terms first and converted to
power afterwards; `addPowersDbm` is for genuinely uncorrelated sources, and using it here would
erase the lobes completely.

**The reflection coefficient is computed, not assumed.** The textbook two-ray model takes
Γ = −1. That is right at grazing incidence and wrong close in, which is exactly where the lobes
are, so the lab evaluates the Fresnel coefficients from the surface's complex permittivity. It
costs about twenty lines and buys the pseudo-Brewster angle, which is a real effect students can
see and the simplification hides entirely. 'A perfect mirror' is still offered as a surface, so
the textbook version (horizontal polarisation, Γ = −1) is one click away and visibly different. With
vertical polarisation a perfect conductor reflects with Γ = +1, the rays add, and there is no 40 dB/decade
regime; the tab says so rather than drawing the textbook asymptote as if it applied.

**Curvature is drawn, not computed into the ray.** `core/terrain.js` adds the Earth's bulge
d₁d₂/2kR to the terrain and leaves the ray straight, which is what path-profile paper has always
done: clearances then read straight off the plot instead of needing a curved-ray intersection.
It also means the simple model is exactly "the same thing with the bulge set to zero", so the
Simple / Full error on that tab is purely the curvature's.

**One knife edge, and an honest count of the rest.** Diffraction is the ITU-R P.526 fit at the
principal edge. `analyze()` also counts how many other edges are significant and the tab warns
when there is more than one, because a single edge under-reads a multi-hill path. Deygout or
Epstein–Peterson would be the fix, and is deliberately deferred rather than faked.

**Drawing dense traces.** `Plot.line` draws every sample unless there are more than about six
per device pixel; then each device-pixel column keeps its first, lowest, highest and last sample
in order, which draws the same picture as the full trace. `Plot.begin` takes `xlog: true` for
the distance and frequency sweeps this lab is full of.

- **Decibels everywhere.** Powers, gains and losses are in dB and simply add, which is the whole
  reason the link budget is one line. Where powers must actually be *combined* — noise sources,
  multipath components — use `addPowersDbm` in `core/num.js`, which converts to linear and back.
  Adding dB there would be wrong, and it is the easiest mistake to make in this subject.
- **Pick a reference plane and stay on it.** `linkbudget.budget()` works at the receiver's
  input, where the cascade ends and where the waterfall's last bar sits. The receive feedline is
  charged against the signal there, so it must not be charged against the noise as well — an
  earlier version did both, and under-reported SNR by exactly the feedline loss. What the
  feedline actually does to the noise is attenuate the external part of it along with the
  signal: `noise.noiseFloor()` takes the loss and returns f_eff = (f_a − 1)/L + f_rx. The
  consequence is worth a student's time: a dB of receive feedline costs a full dB on Wi-Fi and
  nothing at all on AM broadcast. The independent audit checks both planes give the same SNR.
- **External noise and receiver noise add as noise factors**, not in dB: `noise.noiseFloor()`
  sums the linear factors and subtracts the one kT₀B that both of them count. The same holds
  inside the receiver: `noise.chain()` evaluates Friis' formula in **noise temperature**, where
  the terms genuinely add, rather than trying to cascade decibels.
- **A passive loss is a stage like any other**, with gain −L dB and noise figure +L dB. That one
  convention makes a feedline, an attenuator and a lossy connector all fall out of the same
  cascade, and it is why a feedline ahead of everything adds its loss straight onto the system
  noise figure.
- **Sensitivity is derived, never stored.** No preset carries a data-sheet sensitivity figure;
  the lab computes it from bandwidth, noise figure and the SNR the mode needs, so a student can
  see where the number on a data sheet comes from. The bench checks the result against the
  published figure instead (LoRa SF12 lands on −137 dBm).

## Model boundaries

Every model here has a domain, and a model evaluated outside its domain still returns a number.
The audit pass that added this section found four places where the lab did exactly that, one of
which was changing displayed results rather than just edge cases:

- **Friis below the near field.** `fspl` passes through 0 dB at λ/4π and goes negative inside
  that — a path that amplifies. Reachable on three tabs, because their distance sliders start at
  1 m while their frequency sliders start at 100 kHz, where λ is 3 km.
- **A log-distance model anchored at 1 m.** `logDistance` referenced free space at a flat 1 m,
  so below about 48 MHz the whole curve was built on a negative number. At 1 MHz that moved the
  clutter prediction by 30 dB. The anchor is now `max(1 m, λ/2π)`, where the free-space
  reference loss is 20 log₁₀(2) = 6.02 dB at any frequency, and the n = 2 identity still holds
  exactly. Above 48 MHz nothing changed. The same 1 m anchor was repeated in the Fading and
  Systems tabs and is fixed there too.
- **Two rays past the radio horizon**, and **the P.372 noise lines above 250 MHz**, both of
  which are now stated in the readouts rather than silently extrapolated.
- **A dual-slope two-ray anchored inside the near field.** The Systems tab anchored its
  40 dB/decade slope at the breakpoint, which at 1 MHz is under a metre; AM's two-ray reach read
  3 km instead of 25. `dualSlopeAnchor` in `core/ground.js` now takes the larger of the
  breakpoint and `referenceDistance`.
- **Galactic noise below the ionosphere's critical frequency.** P.372's galactic line is stated
  "neglecting ionospheric shielding", and the lab added it at every frequency, so the Lightning
  tab named galactic noise the largest term at midday on 2 to 7 MHz, when none of it can reach
  the ground. `galacticTransmission` in `core/noise.js` now applies P.372's endpoints (none below
  foF2, all above 3 foF2) through fixed, stated ionospheres; foF2 itself is not predicted.

The lab's response to a boundary is to say where it is, not to clamp the output. Clamping would
produce a plausible number from an inapplicable model, which is the failure this whole pass was
looking for. `nearField` and `farField` live in `core/pathloss.js`, `referenceDistance` and
`CLUTTER_BAND` in `core/ground.js`, and the About page carries the list in words.

## Three layers, and what each one is worth

The bench, the audit and the mutation harness answer different questions, and the weakest of the
three is the one that looks most like a test suite.

1. **`npm test`** — fast, runs on every change, several hundred checks. It is the only layer that runs in CI,
   and the only one that can be written by reading the lab's own output, which is precisely its
   weakness. Every numeric expectation in it should be a closed form worked out in the test, a
   published figure with its source named, a round-trip or invariant, or a cross-check between
   two independent routes. Numbers copied from a run of the lab prove nothing but self-consistency.
   The bench also runs the tabs themselves: `bench/tests/tabs.js` builds each tab under a minimal
   fake DOM (`bench/fakedom.js`), runs its real init → compute → readouts path from its own
   defaults, and checks that golden's hand-written defaults match what the tabs compute. Before
   it existed every bug a review found was in `app/tabs/`, where nothing ran; the mutation
   harness now puts each of those bugs back to prove the bench sees it.
   `bench/tests/claims.js` does the same for the words. Every try-this prompt and About line that
   states a number or a comparison has a check that the page still says it and the model still
   makes it true. A second audit found more false sentences than false numbers — including four
   in a tab whose numbers all checked out — because nothing had ever read the text.
2. **`npm run verify`** — the independent reference, below. Slow, needs SciPy, run it when the
   physics changes. This is the layer that settles disagreements.
3. **`npm run mutate`** — the check on the checks. It breaks the lab on purpose and confirms the
   bench notices. A test suite that passes against a wrong model is worse than no test suite,
   because it is evidence of the wrong thing.

The three are complementary in a specific way: the audit found two bugs the bench's 650-odd
checks had agreed with for weeks, and the mutation harness found four places where the bench
only *appeared* to constrain the lab — including the harness's own copy filter excluding
`.github` along with `.git`, which crashed the bench early and made every mutation look killed.

## The independent audit

`npm run verify`. `bench/audit/dump.mjs` writes the lab's own numbers for every audited case to
`bench/audit/lab.json`; `bench/audit/ref.py` rebuilds each of them in NumPy and SciPy from the
textbook definition and compares. It shares no code and no constants with the lab, and where the
lab uses a fitted approximation the reference deliberately uses the exact function instead:
`scipy.special.fresnel` against the ITU-R P.526 knife-edge fit, `scipy.stats.rice` against the
integrated Rician density, `scipy.stats.norm` against the fitted erfc, `scipy.stats.linregress`
against the lab's own least squares. Link budgets are rebuilt from noise temperatures rather
than noise figures, which is the independent route to the same answer and the one that settles
which end of a link a feedline loss belongs to.

241 checks at the time of writing. It found three things the 600-odd in-process checks did not:

- **The receive feedline was charged twice.** The cascade subtracted it from the signal and the
  noise floor added it to the system noise figure, so every SNR and margin was low by exactly
  the feedline loss, and a bench check and three pieces of teaching copy asserted that this was
  correct and deliberate. See the reference-plane note above.
- **kT₀ was rounded to −173.98 dBm/Hz**, 0.005 dB off the value its own comment derives. The
  bench check that was supposed to catch it compared the constant against the same rounded
  literal; it now checks against 10 log₁₀(k·290·1000) from the SI constants.
- **The audit's own first draft was wrong too**, which is worth recording: it took the external
  noise factor as Tₐ = T₀(fₐ − 1) rather than P.372's Tₐ = T₀ fₐ, and disagreed with the lab on
  six noise floors until that was fixed. An independent reference is only as good as the
  definitions it is built on, and disagreement means *one* of the two is wrong.

What the audit could **not** find, until a later review: the external-noise table. `ref.py`
copied the lab's own table and checked only that the interpolation agreed, so "shares no
constants with the lab" was false for the one input every noise floor depends on. The table
itself matched no published curve — 5 to 15 dB under ITU-R P.372 at MF and HF. The lab now uses
P.372 Table 1 and its galactic line, and `ref.py` carries those constants as published.
Agreement between two implementations is only evidence when their inputs are independent.

Both reference planes are now checked against each other: the audit computes the budget at the
antenna terminals and at the receiver's input and requires them to give the same SNR.
