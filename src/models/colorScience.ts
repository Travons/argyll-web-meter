/**
 * [Model Layer] Colorimetry & Color Science Engine (Pure TypeScript)
 * Implements CIE XYZ, xyY, L*a*b*, CIEDE2000 (ΔE2000), CCT/Δuv,
 * polygon-clipped gamut coverage, and CGATS .ti3 / CSV / JSON export.
 */

import type {
  CctInfo,
  ColorSpaceDefinition,
  ColorSpaceId,
  GammaMode,
  GamutMetrics,
  LabColor,
  MeasurementReport,
  RgbTuple,
  XyPoint,
  XyY,
  XyzTuple,
} from './types';

export const COLOR_SPACES: Record<ColorSpaceId, ColorSpaceDefinition> = {
  srgb: {
    id: 'srgb',
    name: 'sRGB / Rec.709',
    primaries: { r: [0.6400, 0.3300], g: [0.3000, 0.6000], b: [0.1500, 0.0600] },
    white: [0.3127, 0.3290],
    whiteXYZ: [0.95047, 1.00000, 1.08883],
  },
  p3: {
    id: 'p3',
    name: 'Display P3 (D65)',
    primaries: { r: [0.6800, 0.3200], g: [0.2650, 0.6900], b: [0.1500, 0.0600] },
    white: [0.3127, 0.3290],
    whiteXYZ: [0.95047, 1.00000, 1.08883],
  },
  rec2020: {
    id: 'rec2020',
    name: 'Rec.2020 (UHDTV)',
    primaries: { r: [0.7080, 0.2920], g: [0.1700, 0.7970], b: [0.1310, 0.0460] },
    white: [0.3127, 0.3290],
    whiteXYZ: [0.95047, 1.00000, 1.08883],
  },
  adobeRgb: {
    id: 'adobeRgb',
    name: 'Adobe RGB (1998)',
    primaries: { r: [0.6400, 0.3300], g: [0.2100, 0.7100], b: [0.1500, 0.0600] },
    white: [0.3127, 0.3290],
    whiteXYZ: [0.95047, 1.00000, 1.08883],
  },
};

type Mat3 = [XyzTuple, XyzTuple, XyzTuple];

function invert3x3(m: Mat3): Mat3 {
  const [a, b, c] = m[0];
  const [d, e, f] = m[1];
  const [g, h, i] = m[2];
  const A = e * i - f * h;
  const B = -(d * i - f * g);
  const C = d * h - e * g;
  const D = -(b * i - c * h);
  const E = a * i - c * g;
  const F = -(a * h - b * g);
  const G = b * f - c * e;
  const H = -(a * f - c * d);
  const I = a * e - b * d;
  const det = a * A + b * B + c * C;
  return [
    [A / det, D / det, G / det],
    [B / det, E / det, H / det],
    [C / det, F / det, I / det],
  ];
}

function mulMatVec(m: Mat3, v: XyzTuple): XyzTuple {
  return [
    m[0][0] * v[0] + m[0][1] * v[1] + m[0][2] * v[2],
    m[1][0] * v[0] + m[1][1] * v[1] + m[1][2] * v[2],
    m[2][0] * v[0] + m[2][1] * v[1] + m[2][2] * v[2],
  ];
}

export function buildRgbToXyzMatrix(spaceKey: ColorSpaceId = 'srgb'): Mat3 {
  const cs = COLOR_SPACES[spaceKey] ?? COLOR_SPACES.srgb;
  const { r, g, b } = cs.primaries;
  const xr = r[0] / r[1], yr = 1, zr = (1 - r[0] - r[1]) / r[1];
  const xg = g[0] / g[1], yg = 1, zg = (1 - g[0] - g[1]) / g[1];
  const xb = b[0] / b[1], yb = 1, zb = (1 - b[0] - b[1]) / b[1];

  const M: Mat3 = [
    [xr, xg, xb],
    [yr, yg, yb],
    [zr, zg, zb],
  ];
  const invM = invert3x3(M);
  const [Sr, Sg, Sb] = mulMatVec(invM, cs.whiteXYZ);
  return [
    [Sr * xr, Sg * xg, Sb * xb],
    [Sr * yr, Sg * yg, Sb * yb],
    [Sr * zr, Sg * zg, Sb * zb],
  ];
}

export function eotf(v: number, gammaMode: GammaMode = 'srgb'): number {
  const x = Math.max(0, Math.min(1, v));
  if (gammaMode === 'srgb') {
    return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  }
  const g = parseFloat(gammaMode) || 2.2;
  return Math.pow(x, g);
}

export function oetfSrgb(lin: number): number {
  const x = Math.max(0, Math.min(1, lin));
  return x <= 0.0031308 ? 12.92 * x : 1.055 * Math.pow(x, 1 / 2.4) - 0.055;
}

export function rgbToTargetXYZ(
  r: number,
  g: number,
  b: number,
  spaceKey: ColorSpaceId = 'srgb',
  gammaMode: GammaMode = 'srgb',
  peakY = 1.0
): XyzTuple {
  const M = buildRgbToXyzMatrix(spaceKey);
  const lin: XyzTuple = [eotf(r / 255, gammaMode), eotf(g / 255, gammaMode), eotf(b / 255, gammaMode)];
  const [X, Y, Z] = mulMatVec(M, lin);
  return [X * peakY, Y * peakY, Z * peakY];
}

export function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
}

export function hexToRgb(hex: string): RgbTuple {
  const clean = String(hex || '').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return [128, 128, 128];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

export function xyzToSrgbHex(X: number, Y: number, Z: number, peakY = 1.0): string {
  const scale = peakY > 0 ? 1 / peakY : 1;
  const x = X * scale, y = Y * scale, z = Z * scale;
  const rLin =  3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const gLin = -0.9692660 * x + 1.8760108 * y + 0.0415560 * z;
  const bLin =  0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  return rgbToHex(
    Math.round(oetfSrgb(rLin) * 255),
    Math.round(oetfSrgb(gLin) * 255),
    Math.round(oetfSrgb(bLin) * 255)
  );
}

export function xyzToXyY(X: number, Y: number, Z: number): XyY {
  const sum = X + Y + Z;
  if (sum <= 1e-9) return { x: 0.3127, y: 0.3290, Y: 0 };
  return { x: X / sum, y: Y / sum, Y };
}

export function xyzToUv(X: number, Y: number, Z: number): { u: number; v: number } {
  const denom = X + 15 * Y + 3 * Z;
  if (denom <= 1e-9) return { u: 0.1978, v: 0.4683 };
  return { u: (4 * X) / denom, v: (9 * Y) / denom };
}

export function xyToUv(x: number, y: number): { u: number; v: number } {
  const denom = -2 * x + 12 * y + 3;
  if (Math.abs(denom) <= 1e-9) return { u: 0.1978, v: 0.4683 };
  return { u: (4 * x) / denom, v: (9 * y) / denom };
}

/**
 * Convert a measured gray XYZ into normalized R/G/B channel balance percentages
 * relative to the target color space white point (ideal gray = 100% / 100% / 100%).
 */
export function xyzToRgbBalancePct(
  X: number,
  Y: number,
  Z: number,
  spaceKey: ColorSpaceId = 'srgb'
): { rPct: number; gPct: number; bPct: number } {
  const invM = invert3x3(buildRgbToXyzMatrix(spaceKey));
  const [rLin, gLin, bLin] = mulMatVec(invM, [X, Y, Z]);
  const r = Math.max(0, rLin);
  const g = Math.max(0, gLin);
  const b = Math.max(0, bLin);
  const mean = (r + g + b) / 3;
  if (mean <= 1e-6) return { rPct: 100, gPct: 100, bPct: 100 };
  return {
    rPct: (r / mean) * 100,
    gPct: (g / mean) * 100,
    bPct: (b / mean) * 100,
  };
}

/** Estimate effective display Gamma via least-squares fit on 10%..90% grayscale points */
export function estimateEffectiveGamma(
  grayPoints: Array<{ inputNorm: number; Y: number }>,
  peakY: number,
  blackY: number
): number | null {
  const range = peakY - blackY;
  if (range <= 0.5) return null;
  let sumXY = 0;
  let sumXX = 0;
  let count = 0;
  for (const pt of grayPoints) {
    if (pt.inputNorm < 0.08 || pt.inputNorm > 0.92) continue;
    const yNorm = (pt.Y - blackY) / range;
    if (yNorm <= 0.002 || yNorm >= 0.995) continue;
    const lx = Math.log(pt.inputNorm);
    const ly = Math.log(yNorm);
    sumXY += lx * ly;
    sumXX += lx * lx;
    count++;
  }
  if (count < 2 || sumXX < 1e-6) return null;
  return sumXY / sumXX;
}

export function xyzToLab(
  X: number,
  Y: number,
  Z: number,
  whiteXYZ: XyzTuple = COLOR_SPACES.srgb.whiteXYZ
): LabColor {
  const eps = 216 / 24389;
  const kappa = 24389 / 27;
  const f = (t: number) => (t > eps ? Math.cbrt(t) : (kappa * t + 16) / 116);
  const fx = f(Math.max(0, X) / whiteXYZ[0]);
  const fy = f(Math.max(0, Y) / whiteXYZ[1]);
  const fz = f(Math.max(0, Z) / whiteXYZ[2]);
  return {
    L: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

export function deltaE2000(lab1: LabColor, lab2: LabColor): number {
  const { L: L1, a: a1, b: b1 } = lab1;
  const { L: L2, a: a2, b: b2 } = lab2;
  const rad2deg = 180 / Math.PI;
  const deg2rad = Math.PI / 180;

  const C1 = Math.hypot(a1, b1);
  const C2 = Math.hypot(a2, b2);
  const Cbar = (C1 + C2) / 2;
  const Cbar7 = Math.pow(Cbar, 7);
  const G = 0.5 * (1 - Math.sqrt(Cbar7 / (Cbar7 + Math.pow(25, 7))));

  const a1p = (1 + G) * a1;
  const a2p = (1 + G) * a2;
  const C1p = Math.hypot(a1p, b1);
  const C2p = Math.hypot(a2p, b2);

  const hp = (b: number, ap: number) => {
    if (b === 0 && ap === 0) return 0;
    const h = Math.atan2(b, ap) * rad2deg;
    return h >= 0 ? h : h + 360;
  };
  const h1p = hp(b1, a1p);
  const h2p = hp(b2, a2p);

  const dLp = L2 - L1;
  const dCp = C2p - C1p;

  let dhp = 0;
  if (C1p * C2p !== 0) {
    const diff = h2p - h1p;
    if (Math.abs(diff) <= 180) dhp = diff;
    else if (diff > 180) dhp = diff - 360;
    else dhp = diff + 360;
  }
  const dHp = 2 * Math.sqrt(C1p * C2p) * Math.sin((dhp / 2) * deg2rad);

  const Lbarp = (L1 + L2) / 2;
  const Cbarp = (C1p + C2p) / 2;

  let Hbarp = h1p + h2p;
  if (C1p * C2p !== 0) {
    if (Math.abs(h1p - h2p) <= 180) Hbarp = (h1p + h2p) / 2;
    else if (h1p + h2p < 360) Hbarp = (h1p + h2p + 360) / 2;
    else Hbarp = (h1p + h2p - 360) / 2;
  }

  const T =
    1 -
    0.17 * Math.cos((Hbarp - 30) * deg2rad) +
    0.24 * Math.cos(2 * Hbarp * deg2rad) +
    0.32 * Math.cos((3 * Hbarp + 6) * deg2rad) -
    0.20 * Math.cos((4 * Hbarp - 63) * deg2rad);

  const dTheta = 30 * Math.exp(-Math.pow((Hbarp - 275) / 25, 2));
  const Cbarp7 = Math.pow(Cbarp, 7);
  const RC = 2 * Math.sqrt(Cbarp7 / (Cbarp7 + Math.pow(25, 7)));
  const Lbarp50sq = Math.pow(Lbarp - 50, 2);
  const SL = 1 + (0.015 * Lbarp50sq) / Math.sqrt(20 + Lbarp50sq);
  const SC = 1 + 0.045 * Cbarp;
  const SH = 1 + 0.015 * Cbarp * T;
  const RT = -Math.sin(2 * dTheta * deg2rad) * RC;

  const termL = dLp / SL;
  const termC = dCp / SC;
  const termH = dHp / SH;

  return Math.sqrt(termL * termL + termC * termC + termH * termH + RT * termC * termH);
}

export function xyToCCT(x: number, y: number): CctInfo {
  const n = (x - 0.3320) / (0.1858 - y);
  const cct = 449 * n * n * n + 3525 * n * n + 6823.3 * n + 5520.33;
  const u = (4 * x) / (-2 * x + 12 * y + 3);
  const v = (6 * y) / (-2 * x + 12 * y + 3);
  const T = Math.max(1000, Math.min(25000, cct));
  const u0 =
    (0.860117757 + 1.54118254e-4 * T + 1.28641212e-7 * T * T) /
    (1 + 8.42420235e-4 * T + 7.08145163e-7 * T * T);
  const v0 =
    (0.317398726 + 4.22806245e-5 * T + 4.20481691e-8 * T * T) /
    (1 - 2.89741816e-5 * T + 1.61456053e-7 * T * T);
  const duv = Math.sign(v - v0) * Math.hypot(u - u0, v - v0);
  return {
    cct: Math.round(Math.max(1000, Math.min(25000, cct))),
    duv,
  };
}

function polygonArea(poly: XyPoint[]): number {
  if (poly.length < 3) return 0;
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % poly.length];
    area += x1 * y2 - x2 * y1;
  }
  return Math.abs(area) / 2;
}

function clipPolygon(subject: XyPoint[], clip: XyPoint[]): XyPoint[] {
  let output = subject.slice();
  for (let i = 0; i < clip.length; i++) {
    const cp1 = clip[i];
    const cp2 = clip[(i + 1) % clip.length];
    const input = output;
    output = [];
    if (input.length === 0) break;
    const inside = (p: XyPoint) =>
      (cp2[0] - cp1[0]) * (p[1] - cp1[1]) - (cp2[1] - cp1[1]) * (p[0] - cp1[0]) >= 0;
    const intersect = (s: XyPoint, e: XyPoint): XyPoint => {
      const dc: XyPoint = [cp1[0] - cp2[0], cp1[1] - cp2[1]];
      const dp: XyPoint = [s[0] - e[0], s[1] - e[1]];
      const n1 = cp1[0] * cp2[1] - cp1[1] * cp2[0];
      const n2 = s[0] * e[1] - s[1] * e[0];
      const denom = dc[0] * dp[1] - dc[1] * dp[0];
      if (Math.abs(denom) < 1e-12) return e;
      return [(n1 * dp[0] - n2 * dc[0]) / denom, (n1 * dp[1] - n2 * dc[1]) / denom];
    };
    let s = input[input.length - 1];
    for (const e of input) {
      if (inside(e)) {
        if (!inside(s)) output.push(intersect(s, e));
        output.push(e);
      } else if (inside(s)) {
        output.push(intersect(s, e));
      }
      s = e;
    }
  }
  return output;
}

function ensureCCW(tri: [XyPoint, XyPoint, XyPoint]): XyPoint[] {
  const [a, b, c] = tri;
  const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  return cross >= 0 ? [a, b, c] : [a, c, b];
}

export function computeGamutCoverage(
  measuredTri: [XyPoint, XyPoint, XyPoint],
  refSpaceKey: ColorSpaceId = 'srgb'
): GamutMetrics {
  const cs = COLOR_SPACES[refSpaceKey] ?? COLOR_SPACES.srgb;
  const refTri = ensureCCW([cs.primaries.r, cs.primaries.g, cs.primaries.b]);
  const measTri = ensureCCW(measuredTri);
  const inter = clipPolygon(measTri, refTri);
  const refArea = polygonArea(refTri);
  const measArea = polygonArea(measTri);
  const interArea = polygonArea(inter);
  return {
    coveragePct: refArea > 0 ? Math.min(100, (interArea / refArea) * 100) : 0,
    volumePct: refArea > 0 ? (measArea / refArea) * 100 : 0,
  };
}

export function wavelengthToCss(wl: number): string {
  let r = 0, g = 0, b = 0;
  if (wl >= 380 && wl < 440) { r = -(wl - 440) / 60; b = 1; }
  else if (wl >= 440 && wl < 490) { g = (wl - 440) / 50; b = 1; }
  else if (wl >= 490 && wl < 510) { g = 1; b = -(wl - 510) / 20; }
  else if (wl >= 510 && wl < 580) { r = (wl - 510) / 70; g = 1; }
  else if (wl >= 580 && wl < 645) { r = 1; g = -(wl - 645) / 65; }
  else if (wl >= 645 && wl <= 780) { r = 1; }

  let factor = 1.0;
  if (wl >= 380 && wl < 420) factor = 0.3 + (0.7 * (wl - 380)) / 40;
  else if (wl > 700 && wl <= 780) factor = 0.3 + (0.7 * (780 - wl)) / 80;

  const ch = (c: number) => Math.round(255 * Math.pow(Math.max(0, c * factor), 0.8));
  return `rgb(${ch(r)}, ${ch(g)}, ${ch(b)})`;
}

export function exportToTi3(report: MeasurementReport): string {
  const hasSpec = report.patches.some((p) => (p.measured.spectrum?.values?.length ?? 0) > 0);
  const lines = [
    'CTI3   ',
    '',
    'DESCRIPTOR "Argyll Web Meter Display Measurement"',
    'ORIGINATOR "Argyll Web Meter (ArgyllCMS v3.5.0 WASM)"',
    `CREATED "${new Date(report.timestamp).toISOString()}"`,
    'DEVICE_CLASS "DISPLAY"',
    'COLOR_REP "RGB_XYZ"',
    `INSTRUMENT_TYPE_SPECTRAL "${hasSpec ? 'YES' : 'NO'}"`,
    `TARGET_INSTRUMENT "${report.instrument.name}"`,
    '',
    'NUMBER_OF_FIELDS 7',
    'BEGIN_DATA_FORMAT',
    'SAMPLE_ID RGB_R RGB_G RGB_B XYZ_X XYZ_Y XYZ_Z',
    'END_DATA_FORMAT',
    '',
    `NUMBER_OF_SETS ${report.patches.length}`,
    'BEGIN_DATA',
  ];
  report.patches.forEach((p, idx) => {
    const [r, g, b] = p.rgb;
    const { X, Y, Z } = p.measured;
    lines.push(
      `${idx + 1} ${((r / 255) * 100).toFixed(4)} ${((g / 255) * 100).toFixed(4)} ${((b / 255) * 100).toFixed(4)} ${X.toFixed(4)} ${Y.toFixed(4)} ${Z.toFixed(4)}`
    );
  });
  lines.push('END_DATA');
  return lines.join('\n');
}

export function exportToCsv(report: MeasurementReport): string {
  const headers = [
    'Index', 'Name', 'Hex', 'R', 'G', 'B',
    'Target_L', 'Target_a', 'Target_b',
    'Meas_X', 'Meas_Y', 'Meas_Z', 'Meas_x', 'Meas_y',
    'Meas_L', 'Meas_a', 'Meas_b', 'DeltaE2000',
  ];
  const rows = report.patches.map((p, i) => [
    i + 1,
    `"${(p.name || '').replace(/"/g, '""')}"`,
    p.hex,
    p.rgb[0], p.rgb[1], p.rgb[2],
    p.targetLab.L.toFixed(3), p.targetLab.a.toFixed(3), p.targetLab.b.toFixed(3),
    p.measured.X.toFixed(4), p.measured.Y.toFixed(4), p.measured.Z.toFixed(4),
    p.measuredXyY.x.toFixed(4), p.measuredXyY.y.toFixed(4),
    p.measuredLab.L.toFixed(3), p.measuredLab.a.toFixed(3), p.measuredLab.b.toFixed(3),
    p.dE2000.toFixed(3),
  ]);
  return [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
}
