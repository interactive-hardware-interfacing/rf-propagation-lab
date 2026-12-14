// How much of the signal the path takes away. This module holds the deterministic models; the
// statistical ones (shadowing, fading) live in core/fading.js.
//
// Free-space loss between two isotropic antennas is the Friis result:
//     L = (4π d / λ)²   →   L(dB) = 20 log₁₀(d) + 20 log₁₀(f) + 20 log₁₀(4π/c)
// which with d in km and f in MHz is the familiar
//     L(dB) = 32.44 + 20 log₁₀(d_km) + 20 log₁₀(f_MHz)
//
// The frequency term surprises people: nothing absorbs the wave, so why does a higher frequency
// lose more? It doesn't. A receiving antenna of fixed *gain* has an effective aperture
// A = Gλ²/4π, which shrinks as the wavelength does. Hold the aperture fixed instead — a dish of
// the same size — and the higher frequency wins. The Free space tab is built around that.

export const C = 299792458;

/** Free-space path loss in dB. d in metres, f in Hz. */
export function fspl(d, f) {
  if (!(d > 0) || !(f > 0)) return 0;
  return 20 * Math.log10(d) + 20 * Math.log10(f) - 147.55221677811662; // 20 log10(4π/c)
}

/** The same thing from the textbook constant, for the bench to check against. */
export const fsplKmMHz = (dKm, fMHz) => 32.44778322188338 + 20 * Math.log10(dKm) + 20 * Math.log10(fMHz);

/**
 * Where Friis starts to apply. Below these distances the expression above still returns a
 * number, and that number is meaningless: at d = λ/4π it passes through zero, and closer still
 * it reports a path that amplifies. The far field is the model's domain, not a detail.
 *
 *   nearField(f)    λ/2π, the reactive near-field boundary of an electrically small antenna.
 *                   Inside it there is no propagating wave to speak of.
 *   farField(D, f)  2D²/λ, the Fraunhofer distance of an aperture D across. Inside it the beam
 *                   has not formed and the antenna does not have its quoted gain yet.
 */
export const nearField = (f) => C / f / (2 * Math.PI);
export const farField = (D, f) => (2 * D * D) / (C / f);

/** Effective aperture of an antenna of gain G (linear) at frequency f, in m². */
export const aperture = (gain, f) => gain * (C / f) ** 2 / (4 * Math.PI);

/** Gain (dBi) of an antenna of fixed physical aperture A (m²) and efficiency η at frequency f. */
export const gainFromAperture = (area, f, eta = 0.55) => 10 * Math.log10(4 * Math.PI * area * eta / (C / f) ** 2);

/** Distance at which free-space loss reaches a given value, in metres. */
export const rangeForLoss = (loss, f) => 10 ** ((loss + 147.55221677811662 - 20 * Math.log10(f)) / 20);
