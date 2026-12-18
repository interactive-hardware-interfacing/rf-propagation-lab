# rf-propagation-lab — design sketch, draft 4

A standalone simulation lab about **why the same transmit power reaches 30 m on Wi-Fi, 10 km on
LoRa, and 3000 km on 20 m ham**. Still no code.

## Changed from draft 3

| | Draft 3 | Now |
| --- | --- | --- |
| Simple/full toggle | Proposed, phase open | **A v1 shell convention**, specced below so it's built once. |
| WWV | A corner of the Measured tab | **Its own Beacons tab** — and it's richer than I had it: the beacon network is a link-margin meter. |
| Moon noise | Open | **A small table.** Three sky regions plus Moon noise; refine later. |
| Storms | Open | **Kp slider in v2**, the flare → CME timeline sketched as the follow-on. |

---

## The spine

One equation, five radios:

```
P_rx = P_tx − L_feed,tx + G_tx − L_path − L_misc + G_rx − L_feed,rx
link closes when   P_rx  ≥  N + SNR_required + fade margin
                   N     =  −174 dBm/Hz + 10log₁₀(B) + NF   (or external noise, below ~30 MHz)
```

Every tab adds or explains **one term**. The Systems tab fills the same budget in for AM
broadcast, FM broadcast, ham HF, LoRa and Wi-Fi side by side, and the six-decade spread in range
falls out of terms the student has already turned the knobs on.

Running alongside it, a second spine: **how wrong is the simple model?**

---

## Tab map

| Group | Tab | Phase | Adds to the budget |
| --- | --- | --- | --- |
| Link | **Budget** (+ Signal card) | v1, **built** | the whole cascade; B and SNR_req |
| Link | **Noise** | v1, **built** | N, external noise, Friis' cascade, sensitivity |
| Link | **Lightning** | v1, **built** | N below 30 MHz: P.372 atmospheric noise by site, season and hour |
| Path | **Free space** | v1, **built** | L_path, baseline |
| Path | **Ground & clutter** | v1, **built** | L_path, real surfaces |
| Path | **Terrain** | v1, **built** | L_path, obstacles and horizon |
| Path | **Fading** | v1, **built** | fade margin |
| Path | **Measured** | v1.1 | model vs reality, on the ground |
| Sky | **Skywave** | v1.2 | L_path beyond the horizon |
| Sky | **Beacons** | v1.2 | model vs reality, on HF |
| Sky | **Moonbounce** | v2 | the radar-equation path term |
| Systems | **Coverage** | v2 | all of it, in plan view |
| Systems | **Systems** | v1, **built** | all of it, side by side |
| Help | About | — | |

---

## The simple/full convention — build this first

Since it lands in v1 and touches many tabs, it is a **shell feature with a fixed shape**, not a
per-tab decision. Deciding it once is most of the value.

```
┌─ Model ────────────────────────┐
│  [ Simple ] [ Full ✓ ]         │   segmented, top of the controls panel,
│  simple-model error: 1.03 dB   │   above every physical parameter
└────────────────────────────────┘
```

**The rules:**

- **Full is the default.** The lab is correct out of the box; the student *opts into* the
  simplification to watch it break. Never show a wrong answer first.
- **The other model is always drawn**, faint and dashed, behind the selected one. The gap is the
  teaching, so it should never need a click to see.
- **The error readout sits in the same place on every tab**, with the same label and its own
  style — it is the one number the convention exists to show.
- **URL key `<prefix>_mdl`**, values `s` / `f`, in `getState()` like any other control, so an
  assignment link can start a student in either.
- **The bench pins each gap** at a reference setting as a regression value, so a change that
  quietly alters either model gets caught.
- **The About page carries one table of all four pairs**, which doubles as the lab's honest
  statement of its own approximations.

**The four pairs:**

| Tab | Simple | Full | Where the gap bites |
| --- | --- | --- | --- |
| Terrain | flat Earth | 4/3 Earth, curvature + diffraction | horizon distance, long paths |
| Ground | FSPL | two-ray, then measured *n* | everything past the breakpoint |
| Skywave | single hop | multi-hop + ground-reflection loss | paths over ~3800 km |
| Moonbounce | circular orbit | Meeus terms | Doppler, catastrophically |

Terrain is the one to build the pattern on in v1 — flat vs 4/3 Earth is the cheapest pair and the
error is a number students can check by hand.

*Naming:* "Simple / Full" over "Approximate / Exact", because neither one is exact and saying so
is the point.

---

## The Signal card

On the **Budget** tab, under the preset picker:

```
┌─ Signal ───────────────────────────────────────────────┐
│ message    ∿∿∿∿∿∿∿∿∿∿∿∿        [LoRa SF7 ▾]  [▶ hear] │
│ carrier    ||||||||||||||||||||||||||||||||           │
│ on the air ╱╱╱╱╱╱╱  (chirp, 125 kHz sweep)            │
│                                                        │
│ bandwidth 125 kHz · needs −7.5 dB SNR · 5.5 kbit/s     │
└────────────────────────────────────────────────────────┘
```

Deliberately shallow — a reminder of what the carrier carries, not a modulation course. Its job
is to **justify the two numbers that enter the budget**: where bandwidth comes from, and why LoRa
tolerates negative SNR while SSB needs +10 dB.

Presets: AM, FM, SSB, CW, FSK, LoRa, OFDM (drawn in frequency), Q65. Plus **SSB tuned 200 Hz
off** — the fastest possible explanation of why SSB needs frequency accuracy and AM doesn't, for
the price of one slider. A sparkline version becomes a column in the Systems table.

---

## Listening

Audio earns more room here than in the other two labs, because **propagation is something
operators identify by ear**.

| Tab | Sound | What it teaches |
| --- | --- | --- |
| Signal | AM tremolo, FM vibrato, CW, a slowed LoRa chirp, SSB right and 200 Hz off | what's riding on the carrier |
| Fading | a carrier through Rayleigh vs Rician | why the margin exists; the jitter `rssi-demo` shows on screen |
| Skywave | a steady path, then the fast flutter of a high-latitude one; a SID fadeout dying over ~30 s | why operators name these |
| Beacons | a beacon's four dashes fading into the noise floor | the margin measurement, by ear |
| Moonbounce | libration flutter plus the Doppler slide | why EME uses the modes it uses |
| Storms | auroral buzz — Doppler-spread, raspy, CW barely readable | aurora as a propagation mode |

All synthesised from the models that draw the plots, so nothing is a recording and nothing needs
a licence. `app/audio.js` and the tile-a-period helper from `analog-circuits-lab` cover most of
it; flutter needs a noise-modulated envelope, which is a few lines.

---

## Measured — theory vs measurement, on the ground

Its own tab, **fully functional with nothing imported**.

- **Ships with sample datasets**: indoor corridor, open field, wooded path, stairwell. Seeded
  synthetic data from known *n* and σ, so the right answer is knowable and the fit is checkable.
- **Optionally imports** `rssi-demo`'s `distance.csv`, and a generic `distance,rssi` CSV.
- **Plot**: measured points on log-log path loss vs distance, FSPL / two-ray / fitted
  log-distance overlaid, shadowing band shaded.
- **Readouts**: fitted *n* and σ, R², the two-ray breakpoint, and what the physics *predicted*
  for *n* against what the data *gave*.
- **Residuals card**: where the model is biased rather than just noisy.

---

## Beacons — theory vs measurement, on HF

Its own tab, as you called it. Splitting it was right: it grew.

### Why it works as a tab

HF has something indoor propagation doesn't: **free, always-on transmitters at known power from
known places**, running right now.

- **WWV / WWVH** — 2.5 / 5 / 10 / 15 / 20 MHz, continuous, known power, known antennas, known
  sites (Fort Collins CO and Kauai HI).
- **CHU** (Canada) — 3.33 / 7.85 / 14.67 MHz.
- **The NCDXF/IARU beacon network** — 18 stations worldwide on 14.100 / 18.110 / 21.150 /
  24.930 / 28.200 MHz. This one is *designed* for exactly this job.

### The beacon network is a link-margin meter

Each beacon gets a 10-second slot: callsign in CW at 100 W, then **four one-second dashes at
100 W, 10 W, 1 W, 0.1 W**. Which dash is the last one you can hear measures your margin:

| Last dash heard | Your margin at 100 W |
| --- | --- |
| 100 W | 0–10 dB |
| 10 W | 10–20 dB |
| 1 W | 20–30 dB |
| 0.1 W | 30–40 dB |

A 10 dB-resolution link-margin meter requiring **no equipment beyond a receiver**. The student
predicts the margin from the budget, listens, and compares — the same loop as the Measured tab,
over 10,000 km instead of 30 m.

### The schedule needs no network

18 beacons × 10 s = 180 s, so each band carries every beacon once per 3 minutes, and each beacon
is on a different band at any moment. The whole cycle is **deterministic from UTC**, so the page
computes who is transmitting where from the clock alone — no request, no data file, nothing to
go stale but the station list.

### Cards

1. **On air now** — a live 3-minute schedule: which beacon is on which frequency this second and
   next, counting down. Pair it with a predicted SNR per beacon so the student knows which to
   bother listening for.
2. **Great-circle view** — a polar plot centred on the student: bearing and distance to each
   beacon, coloured by predicted margin. No map tiles; an azimuthal plot is both rule-abiding and
   the projection a ham would actually want.
3. **Predicted vs heard** — a log: tick off which dash you heard for each beacon, and the tab
   plots your measured margins against its predictions. The residuals *are* the lesson.
4. **WWV check** — the simpler single-station version, for a class with only one receiver and ten
   minutes.

### Try this

- Predict which beacons should be audible on 20 m right now. Go listen. How many did you get?
- You heard the 1 W dash from a beacon the model said was marginal. Which term was wrong?
- Same beacon, 20 m and 15 m. Which band gives more margin, and does that match the MUF?
- Listen at local noon, then again after dark. Which beacons swapped places?

### Data to source

The station list — call, site, latitude, longitude for 18 beacons — plus WWV/WWVH/CHU powers and
frequencies. Roughly 25 rows. **Beacons do go off air**, so the table needs a checked date like
the regulatory presets, a visible "last verified" note, and a line saying a silent beacon may be
the station's fault rather than the propagation's. NCDXF and NIST are the primary sources.

---

## Skywave

### The physics, and how much of it to model

| Layer | Height | When | What it does here |
| --- | --- | --- | --- |
| **D** | 60–90 km | daylight only | Doesn't reflect — **absorbs**, ∝ 1/f². Kills the low bands by day. |
| **E** | ~110 km | daylight | Reflects low HF. Max single hop ≈ 2350 km. |
| **Es** (sporadic) | ~110 km | patchy, summer | Carries 6 m, occasionally 2 m. A toggle, not a model. |
| **F1** | 150–200 km | daylight | Merges into F2 at night; ignorable here. |
| **F2** | 250–400 km | day and night | The DX layer. `foF2` is the master parameter. Max hop ≈ 3840 km. |

```
plasma / critical frequency   foF2 (MHz) = 8.98×10⁻⁶ √(Nₑ)        Nₑ in electrons/m³
secant law                    MUF = foF2 · sec θ                   θ = incidence at the layer
hop geometry                  sin θ = R cos(e)/(R + h)             e = takeoff elevation
D-layer absorption            L ≈ K · cos(χ)^0.75 / f²  per hop    χ = solar zenith angle
```

**Numbers these produce** (computed; they land where ham experience says they should):

| Takeoff | Hop distance | Incidence | sec θ | MUF (foF2 = 8 MHz) |
| --- | --- | --- | --- | --- |
| 0° | 3836 km | 72.8° | 3.37 | 27.0 MHz |
| 5° | 2877 km | 72.1° | 3.25 | 26.0 MHz |
| 10° | 2193 km | 70.1° | 2.94 | 23.5 MHz |
| 30° | 934 km | 55.8° | 1.78 | 14.2 MHz |
| 45° | 561 km | 42.5° | 1.36 | 10.8 MHz |

M(3000)F2 falls out at **3.20** against the textbook 3.0–3.5.

D-layer absorption per hop, K set so 80 m takes ~30 dB at local noon:

| | 1.8 MHz | 3.5 MHz | 7 MHz | 14 MHz | 21 MHz | 28 MHz |
| --- | --- | --- | --- | --- | --- | --- |
| **noon** | 113 dB | 30 dB | 7.5 dB | 1.9 dB | 0.8 dB | 0.5 dB |
| **dusk** | 18 dB | 4.8 dB | 1.2 dB | 0.3 dB | 0.1 dB | 0.1 dB |

That one table is the whole "why is 160 m useless in the afternoon and alive at midnight" lesson.

### Cards

1. **Path geometry** — curved-Earth cross-section, layers as arcs, the ray and its reflection
   point(s), hop count, **skip zone shaded** with the ground-wave reach marked inside it.
2. **Band openings** — heatmap, hour of day × frequency, colour = predicted SNR.
3. **MUF and LUF vs path distance**, with the operating frequency as a horizontal line.
4. **Absorption** — D-layer loss vs frequency, driven by solar zenith angle.

### Band selection

```
HF ham   ☑160  ☑80  ☐60  ☑40  ☐30  ☑20  ☐17  ☑15  ☐12  ☑10
VHF      ☐6 m (sporadic E)   ☐2 m (aurora, EME)
Other    ☐AM broadcast   ☐shortwave broadcast   ☐WWV (2.5/5/10/15/20)
```

Default is the classic six — 160/80/40/20/15/10 — which tells the story with room to read the
plot. WWV and the beacon frequencies as reference lines tie this tab to Beacons.

### Try this

- At noon 80 m is dead for DX but 20 m works. Which term changed, and by how much?
- Find the skip zone for 40 m at 2 pm. Who can't hear you — and what does reach them?
- Drop the takeoff angle 30° → 5°. How much further is one hop? What does that say about
  antenna height?
- Raise the solar flux 70 → 200. Which band opens that was shut?
- **MUF is physics; LUF is your link budget.** Turn up the power — which one moves?

### Honest limits, on the page

Single hop by default; mirror reflection at a virtual height, no ray bending; no sporadic E
unless toggled; no ground-conductivity map; no storms in v1.2. Points at VOACAP for real work.

---

## Storms and space weather

**v2: the sliders**, so a student can step through it deliberately.

| Control | Physics | What the student sees |
| --- | --- | --- |
| **Flare class** (C / M / X) | X-ray burst spikes D-layer ionisation | The sunlit half of the heatmap goes dark from the bottom up, recovering over ~30–60 min. Lowest frequencies worst — the same 1/f², scaled. |
| **Kp index** (0–9) | foF2 depressed at mid and high latitudes; auroral oval expands equatorward | MUF falls; the oval is drawn and the path reddens when it crosses. **Transpolar paths die first.** |
| **Proton event** | Polar cap absorption | Any polar path wiped out, for days not hours. |

**v3: the timeline.** You said you're interested, and it is the better story, because the lesson
the sliders can't teach is **that the effects arrive in waves**:

```
t = 0        flare                      ── X-rays, 8 min at light speed
t + 8 min    HF dayside fades out       ── SID, recovers in under an hour
t + ~1 hr    energetic protons arrive   ── polar cap absorption, lasts days
t + 1–3 days CME arrives                ── Kp spikes, foF2 collapses, aurora pushes south
t + 3–5 days recovery
```

Students systematically do not know that a solar event is three arrivals, not one. A scrubber and
a play button over five days, with the band-openings heatmap and the geometry card both running,
teaches it in thirty seconds. The model underneath is the same parameterised terms as the
sliders, with time as the driver — the cost is mostly the timeline UI.

**Keep it parameterised, not live.** A NOAA fetch would break the offline rule. A *manual entry*
box — "paste today's SFI and Kp" — costs nothing, makes no request, and lets a class run today's
real conditions.

---

## Moonbounce

```
L_EME = (4π)³ d⁴ / (λ² σ)        σ = 0.065 · π r_moon²  ≈ 6.17 × 10¹¹ m²
```

| Band | Path loss | | Band | Path loss |
| --- | --- | --- | --- | --- |
| 50 MHz | 242.9 dB | | 432 MHz | 261.6 dB |
| 144 MHz | 252.1 dB | | 1296 MHz | 271.2 dB |

### The question that makes the tab

> Two-way free-space loss to the Moon and back would be **375 dB** at 144 MHz. The actual figure
> is **252 dB**. Where did 123 dB come from?

The Moon is a 3500 km reflector with a radar cross-section of 6.2 × 10¹¹ m², not an isotropic
re-radiator. The clearest possible statement of what an aperture *is*, calling straight back to
the Free space tab.

### Both ephemerides, and the gap between them

A **light** model (circular orbit, mean longitude, zero latitude, constant 384,400 km) against a
**full** one (Meeus main periodic terms), 60 days, observer at 40° N:

| Asked for | Light-model error | Verdict |
| --- | --- | --- |
| **Path loss** (will it close?) | **1.03 dB** | Fine. Shrug and move on. |
| **Moonrise time** (when do we call?) | **7 min mean, 20 min worst** | Annoying. Usable with slack. |
| **Doppler** (where do we tune?) | **101 Hz** — *38 JT65 tone widths* | Useless. You'd never find it. |

Distance error reaches 22,130 km; true range over those 60 days runs 362,270 to 405,062 km —
**1.94 dB of free path loss for picking your week**.

One model, three questions, three verdicts. The lesson a student carries into everything else:
**"is this model good enough" has no answer until you say what you're asking it.**

### Cards

1. **The budget**, as the familiar waterfall, with the radar-equation term in place of FSPL.
2. **Moon geometry** — elevation and azimuth over a day, moonrise and moonset, and the **common
   window** where two stations both see it. Light and full plotted together.
3. **Doppler and libration** — Doppler over the day for both models with the gap shaded; libration
   fading as a time series. The card where the light model visibly falls apart.
4. **Noise budget** — a small table, not a sky model:

   | Pointing | T_sky at 144 MHz | at 432 MHz | at 1296 MHz |
   | --- | --- | --- | --- |
   | cold sky | low | low | low |
   | average | — | — | — |
   | galactic plane | high | — | — |
   | + Moon itself | ~210 K, filling part of the beam | | |

   Three sky regions and the Moon, with the figures sourced when it is built. Enough to show that
   *where you point changes your noise floor*, which is the lesson; a real sky map can come later
   if anyone wants it.

### Try this

- Why isn't the round trip just twice the one-way loss?
- Close the link with SSB (2.4 kHz, ~+10 dB), then with Q65 (about −25 dB in 2.5 kHz). **How many
  dB did the mode buy, and where did they come from?**
- Keep the dish the same *size*, 144 → 1296 MHz. Path loss got 19 dB worse — did the link?
- Switch to the **light** ephemeris. Does the link still close? Can you still find the signal?
- Point at the galactic plane. What happened to the noise floor?

Same machinery would later give **meteor scatter** and **tropospheric ducting** nearly free.

---

## Coverage on synthetic terrain

Procedurally generated, **seeded** terrain, reproducible from the URL. Presets: flat, rolling
hills, ridge, valley, coastal plain, mountains.

**I had the cost backwards in draft 2.** The draggable receiver is a strict *subset* of the
contour machinery:

| Needs | Draggable Rx | Contour |
| --- | --- | --- |
| terrain grid | ✓ | ✓ |
| profile extraction along a radial | ✓ (one) | ✓ (thousands) |
| diffraction + clutter | ✓ | ✓ |
| budget comparison | ✓ | ✓ |
| grid sweep + marching squares + worker | — | ✓ |

**Build the draggable receiver first.** Drag it behind a ridge and watch the budget collapse with
the live cross-section underneath — most of the teaching, for the cheap half of the work, reusing
the Terrain tab's plot almost unchanged. The contour is the expensive polish, and needs a worker
(`intro-emf-lab` sets that precedent) plus marching squares. Contours at 0 / 10 / 20 dB margin, so
"coverage" visibly isn't a single edge.

---

## Presets, regions and dated data

Every system preset carries **region and a 2026 date stamp**, US default:

```js
{ id: 'fm-broadcast', name: 'FM broadcast', region: 'US', checked: '2026',
  band: [88e6, 108e6], power_dBm: 80, bandwidth: 200e3, modulation: 'fm',
  source: '47 CFR 73.211' }
```

Region switch covers US / EU / ITU-R 2 and 3 where it matters. Same treatment for the beacon
station table, which additionally needs a "beacons do go off air" note.

> Everything above that is a *regulatory, station or datasheet* number needs verifying against
> primary sources before publishing — FCC Part 15 and 97, ETSI EN 300 220, LoRa Alliance regional
> parameters, SX127x datasheet, NCDXF, NIST. The *physics* numbers in this document I computed
> and checked; the *spec* numbers I did not.

---

## What's new technically

```
core/linkbudget.js   EIRP, the cascade, margin, max range
core/noise.js        kTB, NF, external-noise curves, sensitivity, sky temperature table
core/pathloss.js     FSPL, two-ray, log-distance, indoor, breakpoint
core/terrain.js      earth curvature, horizon, Fresnel, knife-edge, procedural generation
core/fading.js       Rayleigh/Rician, outage vs margin, flutter envelopes
core/ionosphere.js   layers, foF2, secant law, MUF/LUF, skip, absorption, storms
core/beacons.js      station table, great-circle, the UTC-deterministic schedule
core/eme.js          both ephemerides, radar equation, Doppler, libration
core/waveforms.js    the Signal card's traces
core/audio.js        clips for the Listening table
core/fitting.js      least squares for the Measured tab
core/systems.js      the dated, region-tagged preset table
```

Shell addition: **the simple/full control and its error readout**, once, reused by four tabs.

Plotter additions beyond `analog-circuits-lab`: filled areas, ellipse (Fresnel), **arcs** (curved
Earth, ray paths, auroral oval), a **polar/azimuthal plot** (Beacons), a waterfall/cascade bar
helper, and **contours** (Coverage only). Arcs, the polar plot and contours are the real work.

Closed forms the bench can check: FSPL at a known distance, the two-ray breakpoint, Fresnel
radius, the 4.12√h horizon, Rayleigh outage, the secant law and M(3000), max single-hop distances
(2351 km E / 3836 km F2), the EME path losses, the beacon schedule against known UTC instants,
and the light-vs-full gaps (1.03 dB, 101 Hz) as regression values.

---

## Phasing

- **v1 — the complete core.** Budget (+ Signal + audio), Noise, Free space, Ground & clutter,
  Terrain, Fading, Systems. Seven tabs, standalone, **with the simple/full convention established
  on Terrain**.
- **v1.1 —** Measured.
- **v1.2 —** Skywave (band checkboxes, listening clips) and Beacons.
- **v2 —** Moonbounce (both ephemerides), Coverage (draggable Rx **then** contours), storm sliders.
- **v3 —** The flare → CME → storm timeline.

Every open question from drafts 1–3 is now closed. The plan is build-ready.

---

## Next

I'd suggest starting with the **v1 skeleton**: the shell copied from `analog-circuits-lab`, the
simple/full control wired into it, and the Budget tab with its Signal card — that one tab
exercises the cascade, the preset table, the waveform traces and audio, so it shakes out most of
the shared machinery before the other six arrive.

Want me to start building the v1 skeleton and the Budget tab?
