"""Independent re-derivation of the RF Propagation Lab's numbers.

Nothing here imports, transcribes or consults the lab's JavaScript. Every quantity is rebuilt
from its textbook definition with numpy and scipy, and several use scipy's own exact special
functions where the lab uses a fitted approximation:

  * knife-edge diffraction      scipy.special.fresnel   (the lab uses the ITU-R P.526 fit)
  * Rician outage               scipy.stats.rice        (the lab integrates its own density)
  * the normal tail             scipy.stats.norm        (the lab uses a fitted erfc)
  * the exponent fit            scipy.stats.linregress  (the lab has its own least squares)

Link budgets are rebuilt from noise temperatures rather than noise figures, which is the
independent route to the same answer and the one that settles where a feedline loss belongs.

Usage:  python3 -I bench/audit/ref.py bench/audit/lab.json
"""
import json
import os
import sys

import numpy as np
from scipy.special import fresnel
from scipy.stats import rice, norm, linregress

C = 299792458.0
K_B = 1.380649e-23
T0 = 290.0
EARTH_R = 6371000.0

fails, checks = [], 0


def cmp(name, got, want, tol=1e-9, rel=True):
    global checks
    checks += 1
    if want == 0 or not rel:
        ok = abs(got - want) <= tol
    else:
        ok = abs(got - want) <= tol * abs(want)
    if not ok:
        fails.append((name, got, want, (got - want), (got - want) / want if want else float('nan')))


# ---------------------------------------------------------------------------- free space
def fspl(d, f):
    return 20 * np.log10(4 * np.pi * d * f / C)


def audit_pathloss(rows):
    for r in rows:
        if 'fspl' in r:
            cmp(f"fspl({r['d']:g} m, {r['f']:g} Hz)", r['fspl'], fspl(r['d'], r['f']))
            cmp(f"isotropic aperture at {r['f']:g}", r['aperture_iso'], (C / r['f']) ** 2 / (4 * np.pi))
            # distance at which fspl == 140 dB
            cmp(f"range for 140 dB at {r['f']:g}", r['range140'], C / (4 * np.pi * r['f']) * 10 ** (140 / 20))
        else:
            g = 4 * np.pi * r['area'] * r['eta'] / (C / r['f']) ** 2
            cmp(f"gain of {r['area']:g} m2 at {r['f']:g}", r['gain'], 10 * np.log10(g))


# ---------------------------------------------------------------------------- noise
# ITU-R P.372 Table 1 (man-made noise, Fam = c - d log10 f_MHz, fitted over 0.3-250 MHz) and the
# Recommendation's galactic line, 52 - 23 log10 f_MHz. Constants as published in P.372-9 to -13;
# NOT copied from core/noise.js. An earlier version of this file copied the lab's own invented
# table here, which meant the audit could only ever confirm the interpolation, never the numbers.
#
# The two stated modelling choices are applied as the lab documents them: below 0.3 MHz the
# value is held at the band edge, and the result is floored at Fa = 0 dB (antenna at 290 K).
P372_MAN_MADE = {'city': (76.8, 27.7), 'residential': (72.5, 27.7), 'rural': (67.2, 27.7), 'quiet': (53.6, 28.6)}
P372_GALACTIC = (52.0, 23.0)


# Galactic noise reaches the ground only above the F2 critical frequency (P.372: "will not be
# observed at frequencies lower than foF2", reduced up to about 3 foF2). The lab's stated choices:
# foF2 is the plasma frequency of a fixed density (8.98 sqrt(N) Hz, N = 1e11 m^-3 for tabs with no
# time of day), and the power ramps linearly in log f from 0 at foF2 to 1 at 3 foF2.
FOF2_NIGHT = 8.98 * np.sqrt(1e11)


def galactic_fraction(f_hz, fof2=FOF2_NIGHT):
    return float(np.clip(np.log(f_hz / fof2) / np.log(3), 0.0, 1.0))


def fa_ref(f_hz, env, fof2=FOF2_NIGHT):
    mhz = max(f_hz / 1e6, 0.3)
    c, d = P372_GALACTIC
    lin = galactic_fraction(f_hz, fof2) * 10 ** ((c - d * np.log10(mhz)) / 10)
    if env != 'galactic':
        c, d = P372_MAN_MADE[env]
        lin += 10 ** ((c - d * np.log10(mhz)) / 10)
    return max(10 * np.log10(lin), 0.0) if lin > 0 else 0.0


def audit_noise(rows):
    for r in rows:
        cmp(f"Fa {r['env']} at {r['f']:g}", r['fa'], fa_ref(r['f'], r['env']), 1e-9)
        # kT0B from the physical constants, then the two noise factors added minus the shared kT0B
        thermal_dbm = 10 * np.log10(K_B * T0 * r['bw'] * 1000)
        cmp(f"thermal {r['bw']:g} Hz NF {r['nf']}", r['thermal'], thermal_dbm + r['nf'], 1e-6)
        ftot = 10 ** (r['nf'] / 10) + 10 ** (r['fa'] / 10) - 1
        cmp(f"noise floor {r['f']:g}/{r['env']}", r['dBm'], thermal_dbm + 10 * np.log10(ftot), 1e-6)


def audit_chain(rows):
    """Friis' noise formula, built here in noise temperature."""
    for r in rows:
        t_sys, gain = 0.0, 1.0
        parts = []
        for st in r['stages']:
            t = T0 * (10 ** (st['nf'] / 10) - 1) / gain
            parts.append(t)
            t_sys += t
            gain *= 10 ** (st['gain'] / 10)
        cmp(f"chain NF {[s['nf'] for s in r['stages']]}", r['nf'], 10 * np.log10(1 + t_sys / T0), 1e-9)
        cmp(f"chain Tsys {[s['nf'] for s in r['stages']]}", r['tSys'], t_sys, 1e-9)
        cmp(f"chain gain {[s['gain'] for s in r['stages']]}", r['gain'], 10 * np.log10(gain), 1e-9)
        for i, (a, b) in enumerate(zip(r['parts'], parts)):
            cmp(f"chain stage {i} T", a, b, 1e-9)


# ---------------------------------------------------------------------------- link budget
def audit_budget(rows):
    """Rebuilt from noise temperatures, referred to the antenna terminals.

    Antenna -> feedline (loss L, at T0) -> receiver (noise figure F_rx).

        T_sys = T_a + T0(L-1) + L*T0*(F_rx-1)          [referred to the antenna terminals]
        SNR   = S_antenna - 10log10(k*T_sys*B*1000)

    S_antenna is the power at the antenna terminals: everything except the receive feedline.
    """
    for r in rows:
        p = r['p']
        s_ant = p['power'] - p['lineTx'] + p['gTx'] - fspl(p['d'], p['f']) - p['misc'] + p['gRx']
        cmp(f"{r['id']}: EIRP", r['eirp'], p['power'] - p['lineTx'] + p['gTx'], 1e-9)
        cmp(f"{r['id']}: Prx after feedline", r['prx'], s_ant - p['lineRx'], 1e-9)

        L = 10 ** (p['lineRx'] / 10)
        fa = fa_ref(p['f'], p['env'])
        # ITU-R P.372 defines the external noise factor as fa = Ta/T0, so the antenna temperature
        # is T0*fa, NOT T0*(fa-1). With fa = 1 the antenna simply sees 290 K and the system noise
        # factor must collapse to the receiver's own, which only this definition does.
        t_a = T0 * 10 ** (fa / 10)
        t_sys = t_a + T0 * (L - 1) + L * T0 * (10 ** (p['nf'] / 10) - 1)
        n_dbm = 10 * np.log10(K_B * t_sys * p['bw'] * 1000)

        # The lab reports the floor at the RECEIVER INPUT, past the feedline. Both planes are
        # computed here and the two are required to give the same SNR, which is the real test.
        f_eff = (10 ** (fa / 10) - 1) / L + 10 ** (p['nf'] / 10)
        n_rx = 10 * np.log10(K_B * T0 * f_eff * p['bw'] * 1000)
        cmp(f"{r['id']}: floor at the receiver input", r['floor'], n_rx, 0.02, rel=False)
        cmp(f"{r['id']}: the two reference planes agree on SNR",
            (s_ant - p['lineRx']) - n_rx, s_ant - n_dbm, 1e-9, rel=False)
        cmp(f"{r['id']}: SNR", r['snr'], s_ant - n_dbm, 0.02, rel=False)
        cmp(f"{r['id']}: sensitivity", r['sensitivity'], n_rx + p['snr'], 0.02, rel=False)
        cmp(f"{r['id']}: margin", r['margin'], s_ant - (n_dbm + p['snr']), 0.02, rel=False)
        # the most path loss it can stand, from the same inequality: S_ant - L_extra >= sens + fade
        afford = (p['power'] - p['lineTx'] + p['gTx'] + p['gRx'] - p['misc']) - (n_dbm + p['snr']) - p['margin']
        cmp(f"{r['id']}: max path loss", r['maxPathLoss'], afford, 0.02, rel=False)
        # and the reach that follows from it
        cmp(f"{r['id']}: free-space range", r['maxRange'],
            C / (4 * np.pi * p['f']) * 10 ** (afford / 20), 1e-6)


# ---------------------------------------------------------------------------- terrain
def knife_exact(v):
    """Exact single knife-edge loss from the Fresnel integrals: |F|^2 = (A^2+B^2)/2."""
    s, c = fresnel(v)
    a, b = 0.5 - c, 0.5 - s
    return -10 * np.log10((a * a + b * b) / 2)


def audit_terrain(rows):
    prof = None
    for r in rows:
        if r['kind'] == 'horizon':
            cmp(f"horizon h={r['h']} k={r['k']:.3f}", r['v'], np.sqrt(2 * r['k'] * EARTH_R * r['h']))
        elif r['kind'] == 'bulge':
            cmp(f"bulge {r['d1']:g}/{r['d2']:g}", r['v'], r['d1'] * r['d2'] / (2 * r['k'] * EARTH_R))
        elif r['kind'] == 'fresnel':
            lam = C / r['f']
            cmp(f"F{r['n']} {r['d1']:g}/{r['d2']:g}", r['v'], np.sqrt(r['n'] * lam * r['d1'] * r['d2'] / (r['d1'] + r['d2'])))
        elif r['kind'] == 'analyze':
            if r.get('heights'):
                prof = np.array(r['heights'])
            audit_profile(r, prof)


def audit_profile(r, heights):
    n = len(heights)
    d = np.linspace(0, r['length'], n)
    d2 = r['length'] - d
    bulge = 0.0 if r['flat'] else d * d2 / (2 * r['k'] * EARTH_R)
    surface = heights + bulge
    y_tx, y_rx = surface[0] + r['hTx'], surface[-1] + r['hRx']
    ray = np.linspace(y_tx, y_rx, n)
    clear = ray - surface
    lam = C / r['f']
    with np.errstate(divide='ignore', invalid='ignore'):
        f1 = np.sqrt(lam * d * d2 / r['length'])
        v = -clear * np.sqrt(2 * r['length'] / (lam * d * d2))
    v[0] = v[-1] = -np.inf
    worst = int(np.nanargmax(v))
    tag = 'flat' if r['flat'] else 'curved'
    cmp(f"profile {tag}: yTx", r['yTx'], y_tx, 1e-9)
    cmp(f"profile {tag}: yRx", r['yRx'], y_rx, 1e-9)
    cmp(f"profile {tag}: worst edge index", r['worst'], worst, 0, rel=False)
    cmp(f"profile {tag}: v at that edge", r['v'], v[worst], 1e-9)
    # the lab's P.526 fit against the exact Fresnel-integral answer
    cmp(f"profile {tag}: diffraction loss vs exact", r['loss'], knife_exact(v[worst]), 0.15, rel=False)
    ratio = clear[1:-1] / f1[1:-1]
    cmp(f"profile {tag}: tightest clearance", r['pinch'], float(np.min(ratio)), 1e-9)
    if not r['flat']:
        cmp(f"profile {tag}: mid bulge", r['midBulge'], (r['length'] / 2) ** 2 / (2 * r['k'] * EARTH_R), 1e-9)


def audit_knife(rows):
    for r in rows:
        if r['v'] <= -0.78:
            cmp(f"knife J({r['v']}) below cutoff", r['loss'], 0.0, 0, rel=False)
        else:
            cmp(f"knife J({r['v']}) vs Fresnel integrals", r['loss'], knife_exact(r['v']), 0.15, rel=False)


# ---------------------------------------------------------------------------- ground
SURF = {'average': (15, 0.005), 'dry': (3, 0.0001), 'wet': (25, 0.02), 'sea': (81, 5), 'pec': None}


def gamma_ref(theta, f, surface, pol):
    if SURF[surface] is None:
        return -1 + 0j if pol == 'h' else 1 + 0j
    er, sigma = SURF[surface]
    ec = er - 1j * 60 * (C / f) * sigma
    s, c = np.sin(theta), np.cos(theta)
    root = np.sqrt(ec - c * c)
    if pol == 'h':
        return (s - root) / (s + root)
    return (ec * s - root) / (ec * s + root)


def audit_reflection(rows):
    for r in rows:
        g = gamma_ref(r['theta'], r['f'], r['surface'], r['pol'])
        cmp(f"gamma {r['surface']}/{r['pol']} at {r['theta']} re", r['re'], float(g.real), 1e-9, rel=False)
        cmp(f"gamma {r['surface']}/{r['pol']} at {r['theta']} im", r['im'], float(g.imag), 1e-9, rel=False)


def audit_tworay(rows):
    for r in rows:
        lam = C / r['f']
        k = 2 * np.pi / lam
        d_los = np.hypot(r['d'], r['ht'] - r['hr'])
        d_ref = np.hypot(r['d'], r['ht'] + r['hr'])
        delta = d_ref - d_los
        theta = np.arctan2(r['ht'] + r['hr'], r['d'])
        g = gamma_ref(theta, r['f'], r['surface'], r['pol'])
        total = 1 / d_los + g * np.exp(-1j * k * delta) / d_ref
        loss = -10 * np.log10((lam / (4 * np.pi) * abs(total)) ** 2)
        tag = f"{r['d']:g}m {r['surface']}/{r['pol']}"
        cmp(f"two-ray {tag}: delta", r['delta'], delta, 1e-9)
        cmp(f"two-ray {tag}: grazing angle", r['theta'], theta, 1e-9)
        cmp(f"two-ray {tag}: |gamma|", r['gamma'], abs(g), 1e-9)
        cmp(f"two-ray {tag}: loss", r['loss'], float(loss), 1e-9)
        cmp(f"two-ray {tag}: asymptote", r['asym'], -20 * np.log10(r['ht'] * r['hr'] / r['d'] ** 2), 1e-9)
        cmp(f"two-ray {tag}: breakpoint", r['breakpoint'], 4 * r['ht'] * r['hr'] / lam, 1e-9)


def ref_distance(f):
    """A log-distance anchor has to sit in the far field. One metre does below about 48 MHz,
    where lambda/2pi is larger, so the anchor moves out to lambda/2pi there."""
    return max(1.0, C / f / (2 * np.pi))


def audit_clutter(rows):
    for r in rows:
        if r.get('kind') == 'logdistance':
            for q in r['pts']:
                d0 = ref_distance(q['f'])
                cmp(f"log-distance n={q['n']} at {q['d']:g}", q['v'], fspl(d0, q['f']) + 10 * q['n'] * np.log10(q['d'] / d0))
            continue
        ds, ls = np.array(r['ds']), np.array(r['losses'])
        # the lab constrains the intercept to the 1 m free-space value; least squares on the slope
        d0 = ref_distance(r['f'])
        x = 10 * np.log10(ds / d0)
        y = ls - fspl(d0, r['f'])
        n_hat = float(np.sum(x * y) / np.sum(x * x))
        cmp(f"fitted exponent (n={r['n']})", r['fitN'], n_hat, 1e-9)
        resid = ls - (fspl(d0, r['f']) + n_hat * x)
        cmp(f"fitted sigma (sigma={r['sigma']})", r['fitSigma'], float(np.sqrt(np.mean(resid ** 2))), 1e-9)
        # and an unconstrained scipy fit, to confirm the constraint is not hiding anything
        lr = linregress(x, ls)
        if abs(lr.slope - r['fitN']) > 0.25:
            fails.append((f"fitted exponent differs from an unconstrained scipy fit (n={r['n']})",
                          r['fitN'], lr.slope, r['fitN'] - lr.slope, float('nan')))


# ---------------------------------------------------------------------------- fading
def audit_fading(rows):
    for r in rows:
        kind = r['kind']
        if kind == 'rayleigh':
            # exponential power: P(p < x) = 1 - exp(-x), x = 10^(-D/10)
            cmp(f"Rayleigh outage at {r['d']} dB", r['outage'], float(-np.expm1(-(10 ** (-r['d'] / 10)))))
        elif kind == 'rayleighMargin':
            cmp(f"Rayleigh margin for {r['a']}", r['margin'], float(-10 * np.log10(-np.log(r['a']))))
        elif kind == 'rician':
            # scipy's Rice: b = sqrt(2K), scale = sqrt(Omega/(2(K+1))) with Omega = 1
            k = r['k']
            scale = np.sqrt(1 / (2 * (k + 1)))
            want = float(rice.cdf(10 ** (-r['d'] / 20), np.sqrt(2 * k), scale=scale))
            cmp(f"Rician K={k} at {r['d']} dB", r['outage'], want, 2e-5)
        elif kind == 'normalQ':
            cmp(f"Q({r['z']})", r['q'], float(norm.sf(r['z'])), 3e-6)
        elif kind == 'shadowMargin':
            cmp(f"shadow margin sigma={r['sigma']} a={r['a']}", r['margin'], float(r['sigma'] * norm.isf(1 - r['a'])), 1e-5)
        elif kind == 'marginFor':
            a, br = r['a'], r['branches']
            target = (1 - a) ** (1 / br)   # per-branch outage for selection combining
            if r['dist'] == 'rayleigh':
                want = float(-10 * np.log10(-np.log1p(-target)))
            elif r['dist'] == 'shadow':
                want = float(r['sigma'] * norm.isf(target))
            else:
                k = r['k']
                scale = np.sqrt(1 / (2 * (k + 1)))
                lo, hi = -30.0, 120.0
                for _ in range(200):
                    mid = (lo + hi) / 2
                    if rice.cdf(10 ** (-mid / 20), np.sqrt(2 * k), scale=scale) > target:
                        lo = mid
                    else:
                        hi = mid
                want = (lo + hi) / 2
            cmp(f"margin for {r['a']} {r['dist']} x{br}", r['margin'], want, 1e-4)


def audit_boundaries(rows):
    """Where the models stop applying, computed here from the standard definitions."""
    for r in rows:
        if r['kind'] == 'nearField':
            cmp(f"near field at {r['f']:g}", r['v'], C / r['f'] / (2 * np.pi))
        elif r['kind'] == 'farField':
            cmp(f"Fraunhofer for D={r['D']} at {r['f']:g}", r['v'], 2 * r['D'] ** 2 / (C / r['f']))
        elif r['kind'] == 'refDistance':
            cmp(f"log-distance anchor at {r['f']:g}", r['v'], ref_distance(r['f']))
            # and the free-space loss at that anchor is 20log10(2) whenever the boundary binds
            if r['v'] > 1.0:
                cmp(f"anchor loss at {r['f']:g} is 20log10(2)", fspl(r['v'], r['f']), 20 * np.log10(2), 1e-9)


# ---------------------------------------------------------------------------- atmospheric noise
# The ITU-R SG3 P372 calculation (GetFamParameters in P372/Src/P372/Noise.c), re-derived here as
# array algebra rather than ported loop by loop: the map is two matrix products of sine
# harmonics, the frequency and decile curves are np.polyval. The coefficients come from the dump
# (the lab's vendored copy); set ITU_P372_DATA to the ITU's P372/Data folder and they are first
# checked against the ITU's own text files, read by a parser written for this file.
ITU_SAMPLE = dict(lat=40.0, lon=165.0, season='djf', block=0, f=1e6, fa=60.732650, du=10.600910, dl=8.277667)
ITU_SKIP = 1 + 400 + 181 + 84 + 114 + 175 + 114 + 155 + 202 + 138
SEASON_MONTH = {'djf': 1, 'mam': 4, 'jja': 7, 'son': 10}


def itu_arrays(data_dir, month):
    words = []
    with open(os.path.join(data_dir, f'COEFF{month:02d}W.txt')) as fh:
        lines = fh.read().splitlines()[ITU_SKIP:]
    sizes = {'fakp': 2784, 'fakabp': 12, 'dud': 300, 'fam': 168}
    out, i = {}, 0
    for name, n in sizes.items():
        assert lines[i].strip().startswith(name), lines[i]
        i += 1
        words = []
        while len(words) < n:
            words += lines[i].split()
            i += 1
        out[name] = np.array([float(w) for w in words])
    return out


def atmos_ref(C, lat, lon, block, f):
    fakp = np.asarray(C['fakp']).reshape(6, 16, 29)[block]
    fakabp = np.asarray(C['fakabp']).reshape(6, 2)[block]
    dud = np.asarray(C['dud']).reshape(5, 12, 5)
    fam = np.asarray(C['fam']).reshape(12, 14)
    rlat, rlng = np.radians(lat), np.radians(lon)
    q = (rlng % (2 * np.pi)) / 2
    zz = np.sin(np.arange(1, 16) * q) @ fakp[:15] + fakp[15]
    q2 = rlat + np.pi / 2
    fam1 = np.sin(np.arange(1, 30) * q2) @ zz + fakabp[0] + fakabp[1] * q2
    row = block + 6 if rlat < 0 else block
    mhz = f / 1e6
    u0, u = -0.75, (8 * 2 ** np.log10(mhz) - 11) / 4
    pz0, px0 = np.polyval(fam[row, :7], u0), np.polyval(fam[row, 7:], u0)
    cz = fam1 * (2 - pz0) - px0
    fa = cz * np.polyval(fam[row, :7], u) + np.polyval(fam[row, 7:], u)
    x = np.log10(min(mhz, 20.0))
    v = [np.polyval(dud[j, row], 1.0 if (j == 4 and mhz > 10) else x) for j in range(5)]
    return dict(fam1=fam1, fa=fa, du=v[0], dl=v[1], sigmaDu=v[2], sigmaDl=v[3], sigmaFam=v[4])


def combine_ref(parts):
    """P.372 section 8: sum log-normal noise powers, refit as a log-normal. parts: (Fam, Du, Dl) in dB."""
    c = 10 / np.log(10)
    out = {}
    for key, idx in (('u', 1), ('l', 2)):
        f = np.array([p[0] for p in parts])
        sig = np.maximum(np.array([p[idx] for p in parts]), 0) / 1.282
        mean = np.exp(f / c + sig ** 2 / (2 * c ** 2))
        alpha, gamma = mean.sum(), np.exp(f / c).sum()
        var = (mean ** 2 * np.expm1((sig / c) ** 2)).sum()
        wide = np.any(np.array([p[idx] for p in parts]) > 12)
        s_t = c * np.sqrt(2 * np.log(alpha / gamma)) if wide else c * np.sqrt(np.log1p(var / alpha ** 2))
        out[key] = (c * (np.log(alpha) - s_t ** 2 / (2 * c ** 2)), 1.282 * s_t)
    return dict(fam=min(out['u'][0], out['l'][0]), du=out['u'][1], dl=out['l'][1])


def audit_atmos(d):
    coeff = d['coeff']
    data_dir = os.environ.get('ITU_P372_DATA')
    if data_dir:
        for season, month in SEASON_MONTH.items():
            itu = itu_arrays(data_dir, month)
            for name, arr in itu.items():
                cmp(f'vendored {season} {name} equals the ITU file', float(np.max(np.abs(np.asarray(coeff[season][name]) - arr))), 0.0, 0.0)
    else:
        print('  (ITU_P372_DATA not set: vendored coefficients not re-read from the ITU files)')
    smp = atmos_ref(coeff[ITU_SAMPLE['season']], ITU_SAMPLE['lat'], ITU_SAMPLE['lon'], ITU_SAMPLE['block'], ITU_SAMPLE['f'])
    for k in ('fa', 'du', 'dl'):
        cmp(f'reference reproduces the ITU sample {k}', smp[k], ITU_SAMPLE[k], 1e-6, rel=False)
    sample = combine_ref([(ITU_SAMPLE['fa'], ITU_SAMPLE['du'], ITU_SAMPLE['dl']), (76.8, 11.0, 6.7), (52.0, 2.0, 2.0)])
    for k, v in (('fam', 76.986526), ('du', 10.940193), ('dl', 6.573930)):
        cmp(f'reference combination reproduces the ITU sample {k}', sample[k], v, 1e-6, rel=False)
    for r in d.get('combine', []):
        ref = combine_ref([tuple(p) for p in r['parts']])
        for k in ('fam', 'du', 'dl'):
            cmp(f"combine {r['parts']} {k}", r[k], ref[k], 1e-9, rel=False)
    for r in d['rows']:
        ref = atmos_ref(coeff[r['season']], r['lat'], r['lon'], r['block'], r['f'])
        tag = f"atmos {r['season']} b{r['block']} {r['lat']:.2f},{r['lon']:.2f} {r['f']:.4g}"
        for k in ('fam1', 'fa', 'du', 'dl', 'sigmaFam', 'sigmaDu', 'sigmaDl'):
            cmp(f'{tag} {k}', r[k], ref[k], 1e-9, rel=False)


def main():
    lab = json.load(open(sys.argv[1]))
    audit_pathloss(lab['pathloss'])
    audit_noise(lab['noise'])
    audit_chain(lab['chain'])
    audit_budget(lab['budget'])
    audit_terrain(lab['terrain'])
    audit_knife(lab['knife'])
    audit_reflection(lab['reflection'])
    audit_tworay(lab['tworay'])
    audit_clutter(lab['clutter'])
    audit_fading(lab['fading'])
    audit_boundaries(lab['boundaries'])
    audit_atmos(lab['atmos'])
    print(f"{checks} independent checks, {len(fails)} disagreed")
    for name, got, want, diff, rel in fails:
        r = '' if np.isnan(rel) else f"  ({rel * 100:+.3g} %)"
        print(f"  FAIL {name}\n       lab {got!r}\n       ref {want!r}\n       diff {diff:+.6g}{r}")
    return 1 if fails else 0


if __name__ == '__main__':
    sys.exit(main())
