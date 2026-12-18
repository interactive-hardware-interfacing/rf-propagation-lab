// Listening. Propagation is something operators identify by ear — a steady path, the flutter of
// a high-latitude one, the buzz of auroral scatter — so the lab makes those sounds from the same
// models that draw the plots. Nothing here is a recording.
//
// Everything is synthesised at the audio sample rate and moved into a comfortable pitch range;
// the page marks every clip that has been transposed.

const TWO_PI = 2 * Math.PI;

/** Short fades so a clip never clicks, and a peak-normalise to `level`. */
function finish(out, fs, level = 0.35) {
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  const g = peak > 0 ? level / peak : 0, fade = Math.round(0.02 * fs);
  for (let i = 0; i < out.length; i++) out[i] *= g * Math.min(1, i / fade, (out.length - 1 - i) / fade);
  return out;
}

/**
 * A mode, moved into the audio band: 440 Hz carrier, 4 Hz message, so AM is a tremolo and FM a
 * vibrato at a speed the ear can follow.
 */
export function modeClip(mode, fs, { seconds = 2.0, fc = 440, fm = 4 } = {}) {
  const n = Math.round(seconds * fs), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / fs, msg = Math.sin(TWO_PI * fm * t);
    switch (mode) {
      case 'am': out[i] = (1 + 0.8 * msg) * Math.sin(TWO_PI * fc * t); break;
      case 'fm': case 'nbfm': out[i] = Math.sin(TWO_PI * fc * t + 6 * Math.sin(TWO_PI * fm * t)); break;
      // a harmonic series is what a voice is; shift it and the harmonics stop being multiples,
      // which is exactly what mistuning an SSB receiver does to the sound
      case 'ssb': out[i] = harmonics(t, 0); break;
      case 'ssb-off': out[i] = harmonics(t, 70); break;
      case 'cw': out[i] = ((t * 3) % 1 < 0.5 ? 1 : 0) * Math.sin(TWO_PI * 600 * t); break;
      case 'fsk': out[i] = Math.sin(TWO_PI * (Math.floor(t * 8) % 2 ? 500 : 700) * t); break;
      case 'lora': case 'lora12': { const u = (t * 2) % 1; out[i] = Math.sin(TWO_PI * (300 * u + 0.5 * 1400 * u * u) * 1); break; }
      case 'q65': out[i] = Math.sin(TWO_PI * (480 + 30 * Math.floor((t * 2) % 4)) * t); break;
      default: out[i] = Math.sin(TWO_PI * fc * t);
    }
  }
  return finish(out, fs);
}

const harmonics = (t, shift) => {
  let v = 0;
  for (let k = 1; k <= 5; k++) v += Math.sin(TWO_PI * (200 * k + shift) * t) / k;
  return v;
};

/**
 * A carrier heard through a fading path. `rate` is the fading speed in Hz (a slow HF path is
 * under 1 Hz; polar flutter is 5–15 Hz), `depth` how deep the nulls go, and `k` the Rician
 * factor — large k is a steady path, 0 is Rayleigh with no line of sight at all.
 */
export function fadingClip(fs, { seconds = 3, tone = 600, rate = 1.2, k = 0, seed = 1 } = {}) {
  const n = Math.round(seconds * fs), out = new Float32Array(n);
  const rnd = mulberry32(seed);
  // two slow random processes make the in-phase and quadrature parts of a Rayleigh envelope
  const poles = Math.exp(-TWO_PI * rate / fs);
  let xi = 0, xq = 0;
  const los = Math.sqrt(k / (k + 1)), dif = Math.sqrt(1 / (k + 1));
  for (let i = 0; i < n; i++) {
    xi = poles * xi + (1 - poles) * (rnd() * 2 - 1) * 6;
    xq = poles * xq + (1 - poles) * (rnd() * 2 - 1) * 6;
    const env = Math.hypot(los + dif * xi, dif * xq);
    out[i] = env * Math.sin(TWO_PI * tone * (i / fs));
  }
  return finish(out, fs);
}

/** Auroral scatter: the Doppler spread turns a clean tone into a rasp. */
export function auroralClip(fs, { seconds = 2.5, tone = 700, spread = 120, seed = 3 } = {}) {
  const n = Math.round(seconds * fs), out = new Float32Array(n), rnd = mulberry32(seed);
  let ph = 0, drift = 0;
  const poles = Math.exp(-TWO_PI * 300 / fs);
  for (let i = 0; i < n; i++) {
    drift = poles * drift + (1 - poles) * (rnd() * 2 - 1) * spread * 8;
    ph += TWO_PI * (tone + drift) / fs;
    out[i] = ((i / fs * 3) % 1 < 0.5 ? 1 : 0) * Math.sin(ph);   // keyed, as CW on aurora is
  }
  return finish(out, fs);
}

/** A signal dying away as a flare's absorption climbs, then coming back. */
export function fadeoutClip(fs, { seconds = 4, tone = 600 } = {}) {
  const n = Math.round(seconds * fs), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = i / n;
    const absorb = u < 0.25 ? 0 : u < 0.45 ? (u - 0.25) / 0.2 * 40 : 40 * Math.exp(-(u - 0.45) * 4);
    out[i] = 10 ** (-absorb / 20) * Math.sin(TWO_PI * tone * (i / fs));
  }
  return finish(out, fs, 0.4);
}

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
