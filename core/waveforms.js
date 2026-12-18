// Traces for the Signal card: a reminder of what the carrier is carrying, not a modulation
// course. The card's job is to justify the two numbers that enter the link budget — the
// bandwidth and the SNR the mode needs — so the student sees where they come from instead of
// taking them as constants. (The modulation itself is signal-modulation-lab's subject.)
//
// Everything here is drawn far slower than the real thing so individual cycles are visible, as
// the Overview tab of that lab does. The card says so on screen.

const TWO_PI = 2 * Math.PI;

/** n points from 0 to span. */
const grid = (n, span) => Float64Array.from({ length: n }, (_, i) => (i * span) / (n - 1));

/**
 * Message, carrier and on-air traces for a mode, over `cycles` message periods.
 * Returns { t, message, carrier, air, airKind } with everything in [−1, 1].
 * airKind 'time' draws as a waveform; 'spectrum' draws as lines in frequency (OFDM).
 */
export function traces(mode, { n = 1400, cycles = 2, fc = 24, beta = 4 } = {}) {
  const t = grid(n, cycles);
  const msg = new Float64Array(n), car = new Float64Array(n), air = new Float64Array(n);
  const m = (x) => Math.sin(TWO_PI * x);
  for (let i = 0; i < n; i++) {
    const x = t[i];
    car[i] = Math.cos(TWO_PI * fc * x);
    switch (mode) {
      case 'am': msg[i] = m(x); air[i] = (1 + 0.7 * msg[i]) * car[i] / 1.7; break;
      case 'fm': case 'nbfm': msg[i] = m(x); air[i] = Math.cos(TWO_PI * fc * x - (beta / TWO_PI) * Math.cos(TWO_PI * x) * TWO_PI); break;
      case 'ssb': msg[i] = m(x); air[i] = Math.cos(TWO_PI * (fc + 2) * x); break;
      case 'cw': { const on = (x % 1) < 0.55 ? 1 : 0; msg[i] = on; air[i] = on * car[i]; break; }
      case 'fsk': { const bit = Math.floor(x * 4) % 2; msg[i] = bit ? 1 : -1; air[i] = Math.cos(TWO_PI * (fc + (bit ? 4 : -4)) * x); break; }
      case 'q65': { const tone = Math.floor(x * 2) % 3; msg[i] = tone - 1; air[i] = Math.cos(TWO_PI * (fc + tone * 1.5) * x); break; }
      case 'lora': case 'lora12': {
        const u = x % 1; msg[i] = 2 * u - 1;
        const f0 = fc - 8, k = 16;                  // sweep across the band each symbol
        air[i] = Math.cos(TWO_PI * (f0 * u + 0.5 * k * u * u));
        break;
      }
      case 'ofdm': case 'ofdmlow': { msg[i] = m(x); air[i] = 0; break; }
      default: msg[i] = m(x); air[i] = car[i];
    }
  }
  const spectrum = mode.startsWith('ofdm');
  return { t, message: msg, carrier: car, air, rows: ROWS[mode] ?? ROWS.default,
    airKind: spectrum ? 'spectrum' : 'time', subcarriers: spectrum ? subcarriers(mode) : null };
}

/** What the three rows are called, which is not the same for every mode. */
const ROWS = {
  default: ['message', 'carrier', 'on the air'],
  cw: ['key', 'carrier', 'on the air'],
  fsk: ['bits', 'carrier', 'on the air'],
  q65: ['symbol', 'carrier', 'on the air'],
  lora: ['symbol', 'carrier', 'on the air (a chirp)'],
  lora12: ['symbol', 'carrier', 'on the air (a chirp)'],
  ofdm: ['data', 'one subcarrier', 'on the air (in frequency)'],
  ofdmlow: ['data', 'one subcarrier', 'on the air (in frequency)'],
};

/** OFDM drawn where it makes sense: a comb of equally spaced, equally tall subcarriers. */
function subcarriers(mode) {
  const n = 52, out = [];
  for (let i = -n / 2; i <= n / 2; i++) if (i !== 0) out.push({ f: i, a: mode === 'ofdm' ? 1 : 0.85 });
  return out;
}

/** One line of plain English about what makes this mode cheap or expensive in the budget. */
export const WHY = {
  am: 'The carrier carries no information and most of the power. Simple to detect, wasteful to send.',
  fm: 'Constant amplitude, so the transmitter can run flat out. Pays for it in bandwidth.',
  nbfm: 'The same constant-amplitude trick at a twelfth of broadcast FM’s width: enough for voice, not for music.',
  ssb: 'No carrier, one sideband: all the power in the information, in a third of AM’s bandwidth.',
  cw: 'The narrowest mode here, and the reason a 5 W transmitter can cross an ocean.',
  fsk: 'Two tones. Robust, easy to build, and undemanding of the transmitter.',
  lora: 'A chirp spread across 125 kHz. Spreading is what lets it work below the noise floor.',
  lora12: 'The slowest chirp: 20 dB below the noise floor, at a few hundred bits a second.',
  ofdm: 'Hundreds of narrow carriers at once. Fast, and it wants a clean, wide, quiet channel.',
  ofdmlow: 'The same carriers at the most robust rate Wi-Fi has.',
  q65: 'Built for signals you cannot hear: minutes per message, 25 dB below the noise.',
};
