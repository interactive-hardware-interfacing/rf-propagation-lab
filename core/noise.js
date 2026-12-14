// What the signal is competing against, and the sensitivity that follows from it.
//
// Thermal noise in a bandwidth B at the standard reference temperature 290 K is kTB. In dBm:
//     N = −174 dBm/Hz + 10 log₁₀(B) + NF
// The −174 is 10 log₁₀(kT₀ × 1000) with k = 1.380649×10⁻²³ J/K and T₀ = 290 K.
//
// Below about 30 MHz that is the wrong floor to use: atmospheric, galactic and man-made noise
// arriving at the antenna is far above it, and the receiver's own noise figure stops mattering.
// EXTERNAL holds median noise figures Fₐ (dB above kT₀B) in the ITU-R P.372 style, as a coarse
// table the lab interpolates in log frequency. Real P.372 curves are smooth fits to decades of
// measurement; these are a teaching approximation and the About page says so.

export const K_DBM_HZ = -173.98; // 10 log10(k × 290 × 1000)
export const T0 = 290; // the reference temperature the whole dB-noise-figure convention hangs on

/** Noise figure in dB <-> equivalent noise temperature in kelvin. */
export const tempFromNf = (nf) => T0 * (10 ** (nf / 10) - 1);
export const nfFromTemp = (t) => 10 * Math.log10(1 + t / T0);

/** Thermal noise power in dBm for a bandwidth in Hz, with a receiver noise figure in dB. */
export const thermalNoise = (bw, nf = 0) => K_DBM_HZ + 10 * Math.log10(bw) + nf;

/**
 * Median external noise figure Fₐ, dB above kT₀B, by environment. Frequencies in MHz.
 * Man-made noise falls roughly as f^−2.8 and dominates the low end; galactic noise takes over
 * in the VHF range and falls away by UHF, leaving the receiver's own noise figure in charge.
 */
export const ENVIRONMENTS = [['city', 'City'], ['residential', 'Residential'], ['rural', 'Quiet rural'], ['galactic', 'Galactic (no man-made)']];

const EXTERNAL = {
  city: [[0.3, 76], [1, 65], [3, 55], [10, 43], [30, 32], [100, 20], [300, 10], [1000, 2]],
  residential: [[0.3, 72], [1, 60], [3, 50], [10, 38], [30, 27], [100, 15], [300, 6], [1000, 1]],
  rural: [[0.3, 67], [1, 55], [3, 44], [10, 32], [30, 21], [100, 10], [300, 3], [1000, 0.5]],
  galactic: [[0.3, 60], [1, 48], [3, 37], [10, 26], [30, 16], [100, 6], [300, 1], [1000, 0.2]],
};

/** Fₐ in dB at a frequency in Hz, interpolated in log f and clamped at the table's ends. */
export function externalNoiseFigure(f, env = 'residential') {
  const t = EXTERNAL[env] ?? EXTERNAL.residential, mhz = f / 1e6;
  if (mhz <= t[0][0]) return t[0][1];
  if (mhz >= t[t.length - 1][0]) return t[t.length - 1][1];
  for (let i = 1; i < t.length; i++) {
    if (mhz <= t[i][0]) {
      const [f0, a0] = t[i - 1], [f1, a1] = t[i];
      const w = (Math.log10(mhz) - Math.log10(f0)) / (Math.log10(f1) - Math.log10(f0));
      return a0 + w * (a1 - a0);
    }
  }
  return 0;
}

/**
 * The noise floor a receiver actually sees: thermal noise raised by whichever of its own noise
 * figure and the external noise dominates. They add in power, not in dB.
 */
export function noiseFloor(f, bw, nf, env = 'residential') {
  const fa = externalNoiseFigure(f, env);
  const total = 10 * Math.log10(10 ** (nf / 10) + 10 ** (fa / 10) - 1); // noise factors add, minus the one kT₀B both count
  return { dBm: thermalNoise(bw, total), nf, fa, total, externalDominates: fa > nf };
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
