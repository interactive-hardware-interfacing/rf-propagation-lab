# Architecture

How the page is put together, how a tab plugs into the shell, and how to add one.

## The parts

```
index.html ─ app/main.js ─ Shell (app/shell.js) ─┬─ tab modules (app/tabs/*.js)
                                                 ├─ plot cards: one canvas + Plot (app/plot.js) each, or an HTML card
                                                 ├─ readouts, listen buttons, try-this list
                                                 ├─ URL state (app/state.js)
                                                 ├─ schematics (app/schematic.js), drawn into HTML cards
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
shows changes: every tab's schematic card stores the topology it last drew in a `data-` attribute
and returns early if it is the same (see `drawSignal` in `tabs/budget.js`, which rebuilds its
canvases only when the mode changes and redraws into them on every update).

**Modes.** A tab with modes (Regulators: Zener / linear / buck) hides the controls that do not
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
the textbook version is one click away and visibly different.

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
- **Feedline loss at the receiver is charged twice**, once against the signal and once into the
  system noise figure, because everything after it sees a weaker signal against the same noise.
  `linkbudget.budget()` does this, which is why moving a loss from one end to the other changes
  the margin but not the received power. The Budget tab asks the student to notice it.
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

## The independent audit

Not built yet. When it is, it follows `analog-circuits-lab`'s pattern: `bench/audit/dump.mjs`
writes the lab's numbers for a few dozen cases, and `bench/audit/ref.py` recomputes them in
NumPy and SciPy from the textbook definitions, sharing no code with the lab. The cases worth
covering first are the ones where this lab's models have a closed form someone else can check:
free-space loss, the noise floor, the secant law and M(3000), the max single-hop distances, and
the moonbounce path losses.
