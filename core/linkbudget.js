// The link budget: the one equation the whole lab hangs on.
//
//     P_rx = P_tx − L_feed,tx + G_tx − L_path − L_misc + G_rx − L_feed,rx
//
// and the link closes when P_rx is at least the receiver's sensitivity plus whatever margin the
// path's fading demands. Every tab in this lab explains one of those terms.
//
// cascade() returns the terms in order as segments, each knowing where it starts and ends, so
// the Budget tab can draw them as a waterfall: the picture of a budget being spent.

import { fspl, rangeForLoss } from './pathloss.js';
import { noiseFloor, sensitivity } from './noise.js';

/**
 * p: { power, lineTx, gTx, f, d, misc, gRx, lineRx, bw, nf, snr, env, margin }
 * Powers and gains in dB(m)/dBi, f in Hz, d in metres.
 */
export function cascade(p) {
  const loss = fspl(p.d, p.f);
  const steps = [
    { id: 'tx', label: 'Transmitter', delta: 0, kind: 'start' },
    { id: 'lineTx', label: 'Feedline (Tx)', delta: -p.lineTx, kind: 'loss' },
    { id: 'gTx', label: 'Antenna (Tx)', delta: +p.gTx, kind: 'gain' },
    { id: 'path', label: 'Path', delta: -loss, kind: 'path' },
    { id: 'misc', label: 'Other losses', delta: -(p.misc ?? 0), kind: 'loss' },
    { id: 'gRx', label: 'Antenna (Rx)', delta: +p.gRx, kind: 'gain' },
    { id: 'lineRx', label: 'Feedline (Rx)', delta: -p.lineRx, kind: 'loss' },
  ];
  let level = p.power;
  const segs = [];
  for (const s of steps) {
    const from = level;
    level += s.delta;
    segs.push({ ...s, from, to: level });
  }
  return { segs, pathLoss: loss, prx: level, eirp: p.power - p.lineTx + p.gTx };
}

/** The whole budget: what arrives, what it has to beat, and by how much. */
export function budget(p) {
  const c = cascade(p);
  // Everything below is referred to the receiver's input — where the cascade ends, and what the
  // waterfall's last bar shows. The receive feedline is already charged against the signal
  // there, so it must not be charged against the noise as well. What it does to the noise is
  // attenuate the external part of it along with the signal, which core/noise.js handles when
  // given the loss. `nfSystem` is still reported: it is the standard figure of merit for the
  // receiving system, referred to the antenna terminals.
  const nfSystem = p.nf + p.lineRx;
  const floor = noiseFloor(p.f, p.bw, p.nf, p.env, p.lineRx);
  const sens = sensitivity(floor.dBm, p.snr);
  return {
    ...c, floor, nfSystem, sensitivity: sens,
    snr: c.prx - floor.dBm,
    margin: c.prx - sens,
    closes: c.prx - sens >= (p.margin ?? 0),
    maxPathLoss: p.power - p.lineTx + p.gTx + p.gRx - p.lineRx - (p.misc ?? 0) - sens - (p.margin ?? 0),
    nfReceiver: p.nf,
  };
}

/** How far this link reaches in free space before the margin runs out, in metres. */
export function maxRange(p) {
  const b = budget({ ...p, d: 1 });
  const allowed = b.maxPathLoss;
  return allowed > 0 ? rangeForLoss(allowed, p.f) : 0;
}

/** Received power against distance, for the range plot. Distances in metres. */
export function sweep(p, ds) {
  return ds.map((d) => budget({ ...p, d }).prx);
}
