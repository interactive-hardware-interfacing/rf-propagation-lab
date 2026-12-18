// What the signal is competing against, and the sensitivity that follows from it.
//
// Thermal noise in a bandwidth B at the standard reference temperature 290 K is kTB. In dBm:
//     N = −174 dBm/Hz + 10 log₁₀(B) + NF
// The −174 is 10 log₁₀(kT₀ × 1000) with k = 1.380649×10⁻²³ J/K and T₀ = 290 K.
//
// Below about 30 MHz that is the wrong floor to use: man-made and galactic noise arriving at the
// antenna is far above it, and the receiver's own noise figure stops mattering. The external
// noise here is ITU-R P.372's median man-made noise, Table 1 (Fam = c − d log₁₀ f_MHz, fitted
// over 0.3–250 MHz) together with its galactic noise, 52 − 23 log₁₀ f_MHz. Atmospheric noise
// from lightning, which dominates parts of MF and HF at night, is not modelled; nor is the
// galactic noise reaches the ground only through an ionosphere transparent to it; see
// galacticTransmission() below. The About page says both.

// 10 log10(k T0 x 1000) with k = 1.380649e-23 J/K (exact, SI 2019) and T0 = 290 K. Written out
// in full rather than rounded to -173.98: the rounding is only 0.005 dB, but every noise figure
// in the lab is built on this one number and the lab is exact about its other constants.
export const K_DBM_HZ = -173.97518719422812;
export const T0 = 290; // the reference temperature the whole dB-noise-figure convention hangs on

/** Noise figure in dB <-> equivalent noise temperature in kelvin. */
export const tempFromNf = (nf) => T0 * (10 ** (nf / 10) - 1);
export const nfFromTemp = (t) => 10 * Math.log10(1 + t / T0);

/** Thermal noise power in dBm for a bandwidth in Hz, with a receiver noise figure in dB. */
export const thermalNoise = (bw, nf = 0) => K_DBM_HZ + 10 * Math.log10(bw) + nf;

/**
 * The environments P.372 Table 1 tabulates, plus galactic noise on its own (a site with no
 * man-made noise at all). Every environment includes the galactic component.
 */
export const ENVIRONMENTS = [['city', 'City'], ['residential', 'Residential'], ['rural', 'Rural'], ['quiet', 'Quiet rural'], ['galactic', 'Galactic only (no man-made)']];

/** ITU-R P.372 Table 1: Fam = c − d log₁₀(f / 1 MHz), in dB above kT₀B. */
export const MAN_MADE = { city: [76.8, 27.7], residential: [72.5, 27.7], rural: [67.2, 27.7], quiet: [53.6, 28.6] };
export const GALACTIC = [52.0, 23.0];
/**
 * P.372 Table 2: how far man-made noise strays from its median over time, as the upper and lower
 * decile deviations [Dᵤ, Dₗ] in dB. P.372 gives none for quiet rural; like the ITU software, the
 * lab uses the rural values there. Galactic noise varies by ±2 dB.
 */
export const MAN_MADE_DECILES = { city: [11.0, 6.7], residential: [10.6, 5.3], rural: [9.2, 4.6], quiet: [9.2, 4.6] };
export const GALACTIC_DECILES = [2.0, 2.0];
/** The band P.372 fitted the man-made lines over, in Hz. */
export const P372_BAND = [0.3e6, 250e6];

/**
 * The lowest external noise figure a terrestrial antenna is allowed, in dB. Fa = 0 dB is an
 * antenna temperature of T₀ = 290 K. Above a few hundred MHz the P.372 lines fall below it, but an
 * antenna near the ground sees warm ground over much of its pattern, so its temperature does not
 * fall far below 290 K; a dish pointed at the sky (Moonbounce) needs the sky temperature instead.
 * This floor is a stated assumption, and a consequence of it is that a receive feedline never
 * costs more than its own loss: with a colder antenna it would.
 */
export const FA_FLOOR_DB = 0;

const lineDb = ([c, d], mhz) => c - d * Math.log10(mhz);

/**
 * Median external noise figure Fₐ in dB above kT₀B, at a frequency in Hz: the man-made line and
 * the galactic line added as powers, the galactic part only as far as the ionosphere (foF2, Hz)
 * lets it through. Below 0.3 MHz the value is held at the band edge rather than
 * extrapolated upwards; above 250 MHz the lines are extrapolated and the result is floored at
 * FA_FLOOR_DB.
 */
export function externalNoiseFigure(f, env = 'residential', foF2 = FOF2_DEFAULT) {
  const mhz = Math.max(f, P372_BAND[0]) / 1e6;
  let lin = galacticTransmission(f, foF2) * 10 ** (lineDb(GALACTIC, mhz) / 10);
  if (env !== 'galactic') lin += 10 ** (lineDb(MAN_MADE[env] ?? MAN_MADE.residential, mhz) / 10);
  return lin > 0 ? Math.max(10 * Math.log10(lin), FA_FLOOR_DB) : FA_FLOOR_DB;
}

/*
 * Galactic noise comes from outside the ionosphere, so it reaches the ground only at frequencies
 * the ionosphere lets through. P.372 says it "will not be observed at frequencies lower than
 * foF2" and is reduced up to about three times foF2. It gives only those two endpoints; between
 * them the lab ramps the power linearly in log frequency, from none at foF2 to all of it at
 * 3 foF2. That ramp is the lab's assumption, not P.372's.
 *
 * foF2 is not computed. It is fixed at typical values, set from the peak electron density by the
 * plasma frequency, f = 8.98 √N Hz: 10¹¹ m⁻³ at night (the ITU ionosphere handbook's nominal
 * background), 10¹² m⁻³ by day, and 3 × 10¹¹ m⁻³ for the dawn and dusk blocks. Real foF2 moves
 * with latitude, season and the solar cycle, from 2 MHz to over 15 MHz.
 */
export const plasmaFrequency = (n) => 8.98 * Math.sqrt(n);
export const IONOSPHERE = {
  night: { label: 'night', n: 1e11 },
  twilight: { label: 'dawn or dusk', n: 3e11 },
  day: { label: 'day', n: 1e12 },
};
for (const v of Object.values(IONOSPHERE)) v.foF2 = plasmaFrequency(v.n);
/** P.372's six 4-hour local-time blocks, mapped onto the three fixed ionospheres. */
export const BLOCK_IONOSPHERE = ['night', 'twilight', 'day', 'day', 'twilight', 'night'];
/**
 * Tabs with no time of day (Budget, Noise, Systems) assume the night ionosphere: the lowest foF2,
 * so the most galactic noise reaches the antenna, and the floor errs on the noisy side.
 */
export const FOF2_DEFAULT = IONOSPHERE.night.foF2;

/** The fraction of galactic noise power that reaches the ground at f, through a layer with critical frequency foF2. */
export function galacticTransmission(f, foF2 = FOF2_DEFAULT) {
  if (f <= foF2) return 0;
  if (f >= 3 * foF2) return 1;
  return Math.log(f / foF2) / Math.log(3);
}

/**
 * The noise floor a receiver actually sees. Noise factors add in power, not in dB.
 *
 * With no feedline this is the ITU-R P.372 system noise factor at the antenna terminals,
 *
 *     f = f_a + f_rx - 1
 *
 * where f_a is defined as T_a/T0, so the one kT₀B that both terms already carry is subtracted.
 *
 * Given `feedLoss`, the result is referred instead to the **far side of that feedline**, which is
 * where the receiver actually sits and where a received power that has already been through the
 * cable has to be compared with it:
 *
 *     f_eff = (f_a - 1)/L + f_rx
 *
 * The external noise is attenuated along with the signal, the cable contributes its own thermal
 * noise, and the receiver adds its figure on top. This is why a lossy receive feedline costs
 * roughly its own loss when the receiver dominates, and very nearly nothing when the external
 * noise does — it takes the signal and the noise down together.
 */
export function noiseFloor(f, bw, nf, env = 'residential', feedLoss = 0, foF2 = FOF2_DEFAULT) {
  return noiseFloorFromFa(externalNoiseFigure(f, env, foF2), bw, nf, feedLoss);
}

/** The same, from an external noise figure Fₐ in dB directly, for cases no environment covers. */
export function noiseFloorFromFa(fa, bw, nf, feedLoss = 0) {
  const L = 10 ** (feedLoss / 10);
  const fExt = (10 ** (fa / 10) - 1) / L, fRx = 10 ** (nf / 10);
  const total = 10 * Math.log10(fExt + fRx);
  return { dBm: thermalNoise(bw, total), nf, fa, total, feedLoss, externalDominates: fExt > fRx - 1 };
}

/** The weakest signal a receiver can use: its noise floor plus the SNR the mode needs. */
export const sensitivity = (floorDbm, snrRequired) => floorDbm + snrRequired;

/**
 * Friis' noise formula. A chain of stages, each { name, gain, nf } in dB, referred to its input:
 *
 *     T_sys = T₁ + T₂/G₁ + T₃/(G₁G₂) + …        T(NF) = T₀ (10^(NF/10) − 1)
 *
 * The first stage sets the floor and everything after it is divided by the gain in front of it,
 * which is the whole argument for putting the preamp at the antenna. A passive loss of L dB is
 * the stage { gain: −L, nf: +L }: it attenuates the signal and adds exactly enough noise of its
 * own to leave a resistor at room temperature looking the same from either end.
 *
 * Returns the system noise figure, the total gain, and each stage's own contribution in kelvin
 * as seen at the input — which is what the Noise tab stacks into a bar.
 */
export function chain(stages) {
  let g = 1, tSys = 0;
  const parts = stages.map((s) => {
    const t = tempFromNf(s.nf) / g;
    tSys += t;
    g *= 10 ** (s.gain / 10);
    return { name: s.name, gain: s.gain, nf: s.nf, t };
  });
  return { parts, tSys, nf: nfFromTemp(tSys), gain: 10 * Math.log10(g) };
}

/** Sky temperature looking at the Moon, as a coarse table (Moonbounce tab). Kelvin. */
export const SKY_TEMPERATURE = {
  cold: { 144: 200, 432: 30, 1296: 6 },
  average: { 144: 700, 432: 80, 1296: 10 },
  galactic: { 144: 3000, 432: 250, 1296: 20 },
};
export const MOON_TEMPERATURE = 210; // K, filling the part of the beam the Moon subtends
