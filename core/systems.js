// The radio systems the lab compares, as link-budget presets.
//
// Every entry carries the region it describes and the year its regulatory and datasheet numbers
// were checked, because power limits, band edges and duty cycles differ by country and change.
// The About page says the same thing in words: these are teaching presets, not the regulations.
//
// Powers are dBm at the transmitter's output (before feedline and antenna). "sensitivity" is not
// stored: the lab computes it from bandwidth, noise figure and required SNR, so a student can see
// where a data sheet's number comes from instead of taking it on faith.

export const REGIONS = [['us', 'United States'], ['eu', 'Europe'], ['itu3', 'ITU Region 3']];

/** What a mode needs at the detector, in dB. Drawn by core/waveforms.js on the Signal card. */
export const MODES = {
  am: { name: 'AM, double sideband', snr: 10, bw: 10e3, note: 'envelope detection of broadcast speech and music' },
  fm: { name: 'FM, wideband', snr: 12, bw: 200e3, note: 'broadcast FM; the capture effect needs a few dB over the interferer' },
  ssb: { name: 'SSB (upper sideband)', snr: 10, bw: 2.4e3, note: 'voice; needs the receiver tuned within ~50 Hz' },
  cw: { name: 'CW (on/off keyed)', snr: 0, bw: 500, note: 'a trained ear copies CW at about 0 dB in 500 Hz' },
  fsk: { name: 'FSK', snr: 9, bw: 20e3, note: 'two tones; the classic digital link' },
  lora: { name: 'LoRa chirp, SF7', snr: -7.5, bw: 125e3, note: 'spreading buys SNR below the noise floor' },
  lora12: { name: 'LoRa chirp, SF12', snr: -20, bw: 125e3, note: 'the slowest, furthest LoRa setting' },
  ofdm: { name: 'OFDM, 64-QAM 5/6', snr: 25, bw: 20e6, note: 'Wi-Fi at its highest rate: fast, and it wants a clean channel' },
  ofdmlow: { name: 'OFDM, BPSK 1/2', snr: 5, bw: 20e6, note: 'Wi-Fi at its most robust rate' },
  q65: { name: 'Q65', snr: -25, bw: 2.5e3, note: 'a weak-signal digital mode built for moonbounce and meteor scatter' },
};

/**
 * The presets. frequency in Hz, power in dBm, gains in dBi, distance in m.
 * `checked` is the year the regulatory numbers were last verified.
 */
export const SYSTEMS = [
  {
    id: 'am-broadcast', name: 'AM broadcast', region: 'us', checked: 2026,
    f: 1.0e6, power: 77, gTx: 0, gRx: -20, lineTx: 1, lineRx: 0, d: 50e3,
    mode: 'am', nf: 8, note: 'A 50 kW station on a quarter-wave vertical; the receiver is a ferrite rod, which is why its gain is so poor.',
    source: '47 CFR 73.21 (power classes)',
  },
  {
    id: 'fm-broadcast', name: 'FM broadcast', region: 'us', checked: 2026,
    f: 98e6, power: 70, gTx: 10, gRx: 0, lineTx: 2, lineRx: 0, d: 60e3,
    mode: 'fm', nf: 8, note: 'A 10 kW transmitter into a gain antenna on a tall mast. Line of sight plus a little diffraction.',
    source: '47 CFR 73.211 (ERP and HAAT)',
  },
  {
    id: 'ham-hf', name: 'Ham HF (20 m SSB)', region: 'us', checked: 2026,
    f: 14.2e6, power: 50, gTx: 6, gRx: 6, lineTx: 1, lineRx: 1, d: 3000e3,
    mode: 'ssb', nf: 10, note: '100 W into a small beam. Beyond the horizon, so the path loss here is a placeholder until the Skywave tab.',
    source: '47 CFR 97.313 (1500 W PEP limit; 100 W is typical)',
  },
  {
    id: 'ham-vhf', name: 'Ham VHF (2 m FM)', region: 'us', checked: 2026,
    f: 146e6, power: 47, gTx: 3, gRx: 0, lineTx: 2, lineRx: 0, d: 30e3,
    mode: 'fsk', nf: 4, note: '50 W to a repeater. Line of sight, and the repeater is high up on purpose.',
    source: '47 CFR 97.313',
  },
  {
    id: 'lora', name: 'LoRa (915 MHz)', region: 'us', checked: 2026,
    f: 915e6, power: 14, gTx: 2, gRx: 2, lineTx: 0.5, lineRx: 0.5, d: 5e3,
    mode: 'lora12', nf: 6, note: 'A 25 mW node on a whip. The link closes on sensitivity, not power: the chirp works below the noise floor.',
    source: '47 CFR 15.247; LoRa Alliance RP002 US915',
  },
  {
    id: 'wifi', name: 'Wi-Fi (2.4 GHz)', region: 'us', checked: 2026,
    f: 2.437e9, power: 20, gTx: 2, gRx: 0, lineTx: 0.5, lineRx: 0.5, d: 30,
    mode: 'ofdmlow', nf: 6, note: 'A 100 mW access point. Same power as LoRa, a thousandth of the range: the bandwidth is the reason.',
    source: '47 CFR 15.247',
  },
];

export const byId = (id) => SYSTEMS.find((s) => s.id === id) ?? SYSTEMS[0];

/** Presets that belong to a region, with the ones that don't vary kept. */
export const forRegion = (region) => SYSTEMS.filter((s) => s.region === region || region === 'us');
