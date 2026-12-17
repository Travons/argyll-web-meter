/**
 * Publication-grade vector charts for the Display Colorimetry Report:
 *  1. CIE 1931 xy Chromaticity Diagram
 *  2. Grayscale EOTF / Gamma Tracking Chart
 *  3. Per-Patch ΔE2000 Distribution Bar Chart
 *  4. Spectral Power Distribution (SPD) Chart (380–730nm)
 */

import { COLOR_SPACES, eotf, wavelengthToCss } from './color-science.js';

// CIE 1931 2-degree spectral locus coordinates (380nm to 700nm in 5-10nm steps)
const SPECTRAL_LOCUS = [
  [0.1741, 0.0050], [0.1740, 0.0050], [0.1738, 0.0049], [0.1733, 0.0048],
  [0.1726, 0.0048], [0.1714, 0.0051], [0.1689, 0.0069], [0.1644, 0.0109],
  [0.1566, 0.0177], [0.1440, 0.0297], [0.1241, 0.0578], [0.0913, 0.1327],
  [0.0454, 0.2950], [0.0082, 0.5384], [0.0139, 0.7502], [0.0743, 0.8338],
  [0.1547, 0.8059], [0.2296, 0.7543], [0.3016, 0.6923], [0.3731, 0.6245],
  [0.4441, 0.5547], [0.5125, 0.4866], [0.5752, 0.4242], [0.6270, 0.3725],
  [0.6658, 0.3340], [0.6915, 0.3083], [0.7079, 0.2920], [0.7190, 0.2809],
  [0.7260, 0.2740], [0.7300, 0.2700], [0.7347, 0.2653],
];

/** 1. CIE 1931 xy Chromaticity Diagram */
export function renderCie1931Chart(container, report) {
  const W = 440, H = 440;
  const pad = { top: 20, right: 24, bottom: 44, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const toX = (x) => pad.left + (x / 0.8) * plotW;
  const toY = (y) => pad.top + (1 - y / 0.9) * plotH;

  const locusPath =
    'M ' +
    SPECTRAL_LOCUS.map(([x, y]) => `${toX(x).toFixed(1)},${toY(y).toFixed(1)}`).join(' L ') +
    ' Z';

  const triPath = (p) =>
    `M ${toX(p.r[0]).toFixed(1)},${toY(p.r[1]).toFixed(1)} ` +
    `L ${toX(p.g[0]).toFixed(1)},${toY(p.g[1]).toFixed(1)} ` +
    `L ${toX(p.b[0]).toFixed(1)},${toY(p.b[1]).toFixed(1)} Z`;

  const srgbPath = triPath(COLOR_SPACES.srgb.primaries);
  const p3Path = triPath(COLOR_SPACES.p3.primaries);

  let measuredTriSvg = '';
  if (report.measuredPrimaries) {
    const mp = report.measuredPrimaries;
    const mPath =
      `M ${toX(mp.r[0]).toFixed(1)},${toY(mp.r[1]).toFixed(1)} ` +
      `L ${toX(mp.g[0]).toFixed(1)},${toY(mp.g[1]).toFixed(1)} ` +
      `L ${toX(mp.b[0]).toFixed(1)},${toY(mp.b[1]).toFixed(1)} Z`;
    measuredTriSvg = `
      <path d="${mPath}" fill="rgba(15, 23, 42, 0.08)" stroke="#0f172a" stroke-width="2" />
      <circle cx="${toX(mp.r[0]).toFixed(1)}" cy="${toY(mp.r[1]).toFixed(1)}" r="4.5" fill="#dc2626" stroke="#fff" stroke-width="1.5"/>
      <circle cx="${toX(mp.g[0]).toFixed(1)}" cy="${toY(mp.g[1]).toFixed(1)}" r="4.5" fill="#16a34a" stroke="#fff" stroke-width="1.5"/>
      <circle cx="${toX(mp.b[0]).toFixed(1)}" cy="${toY(mp.b[1]).toFixed(1)}" r="4.5" fill="#2563eb" stroke="#fff" stroke-width="1.5"/>
    `;
  }

  // Grid lines
  let gridSvg = '';
  for (let x = 0; x <= 0.8 + 1e-6; x += 0.1) {
    const px = toX(x);
    gridSvg += `<line x1="${px}" y1="${pad.top}" x2="${px}" y2="${H - pad.bottom}" stroke="#e7e5e4" stroke-width="1"/>`;
    gridSvg += `<text x="${px}" y="${H - pad.bottom + 16}" text-anchor="middle" font-size="10" fill="#78716c">${x.toFixed(1)}</text>`;
  }
  for (let y = 0; y <= 0.9 + 1e-6; y += 0.1) {
    const py = toY(y);
    gridSvg += `<line x1="${pad.left}" y1="${py}" x2="${W - pad.right}" y2="${py}" stroke="#e7e5e4" stroke-width="1"/>`;
    gridSvg += `<text x="${pad.left - 8}" y="${py + 3}" text-anchor="end" font-size="10" fill="#78716c">${y.toFixed(1)}</text>`;
  }

  // Measured sample dots
  const dotsSvg = report.patches
    .filter((p) => p.measured.Y > 0.5)
    .map((p) => {
      const cx = toX(p.measuredXyY.x).toFixed(1);
      const cy = toY(p.measuredXyY.y).toFixed(1);
      return `<circle cx="${cx}" cy="${cy}" r="3" fill="${p.hex}" stroke="#1c1917" stroke-width="0.9" opacity="0.9">
        <title>${p.name}: (${p.measuredXyY.x.toFixed(4)}, ${p.measuredXyY.y.toFixed(4)}) ΔE=${p.dE2000.toFixed(2)}</title>
      </circle>`;
    })
    .join('');

  const d65x = toX(0.3127), d65y = toY(0.3290);
  const wpSvg = report.whitePoint
    ? `<circle cx="${toX(report.whitePoint.x).toFixed(1)}" cy="${toY(report.whitePoint.y).toFixed(1)}" r="5" fill="#ffffff" stroke="#0f172a" stroke-width="2"/>`
    : '';

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="CIE 1931 xy 色度图">
      <defs>
        <linearGradient id="cieGrad" x1="0%" y1="100%" x2="80%" y2="0%">
          <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.16"/>
          <stop offset="48%" stop-color="#22c55e" stop-opacity="0.14"/>
          <stop offset="100%" stop-color="#ef4444" stop-opacity="0.16"/>
        </linearGradient>
      </defs>
      ${gridSvg}
      <path d="${locusPath}" fill="url(#cieGrad)" stroke="#a8a29e" stroke-width="1.5"/>
      <path d="${p3Path}" fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="5,4"/>
      <path d="${srgbPath}" fill="none" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="3,3"/>
      ${measuredTriSvg}
      ${dotsSvg}
      <g stroke="#57534e" stroke-width="1.2">
        <line x1="${d65x - 6}" y1="${d65y}" x2="${d65x + 6}" y2="${d65y}"/>
        <line x1="${d65x}" y1="${d65y - 6}" x2="${d65x}" y2="${d65y + 6}"/>
      </g>
      ${wpSvg}
      <text x="${pad.left + plotW / 2}" y="${H - 8}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">CIE x</text>
      <text x="14" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500" transform="rotate(-90 14 ${pad.top + plotH / 2})">CIE y</text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-line" style="background:#0f172a"></i>实测色域</span>
      <span><i class="swatch-line dashed" style="border-color:#2563eb"></i>sRGB</span>
      <span><i class="swatch-line dashed" style="border-color:#d97706"></i>DCI-P3</span>
      <span><i class="swatch-dot" style="background:#fff;border:2px solid #0f172a"></i>实测白点</span>
    </div>
  `;
}

/** 2. Grayscale EOTF / Gamma Tracking Chart */
export function renderGammaChart(container, report) {
  const grays = report.patches
    .filter((p) => p.rgb[0] === p.rgb[1] && p.rgb[1] === p.rgb[2])
    .sort((a, b) => a.rgb[0] - b.rgb[0]);

  if (grays.length < 3) {
    container.innerHTML = `<div class="chart-empty">当前序列包含的灰阶色块少于 3 个，无法绘制 Gamma 追踪曲线。</div>`;
    return;
  }

  const W = 440, H = 280;
  const pad = { top: 20, right: 24, bottom: 42, left: 50 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const peakY = report.peakLuminance || Math.max(...grays.map((g) => g.measured.Y), 1);
  const blackY = report.blackLuminance || 0;
  const toX = (v) => pad.left + v * plotW;
  const toY = (yNorm) => pad.top + (1 - Math.max(0, Math.min(1, yNorm))) * plotH;

  let gridSvg = '';
  for (let i = 0; i <= 5; i++) {
    const frac = i / 5;
    const px = toX(frac);
    const py = toY(frac);
    gridSvg += `<line x1="${px}" y1="${pad.top}" x2="${px}" y2="${H - pad.bottom}" stroke="#e7e5e4" stroke-width="1"/>`;
    gridSvg += `<text x="${px}" y="${H - pad.bottom + 16}" text-anchor="middle" font-size="10" fill="#78716c">${Math.round(frac * 100)}%</text>`;
    gridSvg += `<line x1="${pad.left}" y1="${py}" x2="${W - pad.right}" y2="${py}" stroke="#e7e5e4" stroke-width="1"/>`;
    gridSvg += `<text x="${pad.left - 8}" y="${py + 3}" text-anchor="end" font-size="10" fill="#78716c">${Math.round(frac * 100)}%</text>`;
  }

  // Reference target curve
  const refPts = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    refPts.push(`${toX(u).toFixed(1)},${toY(eotf(u, report.settings.gammaMode)).toFixed(1)}`);
  }

  // Measured points
  const measPts = grays.map((g) => {
    const u = g.rgb[0] / 255;
    const norm = Math.max(0, Math.min(1, (g.measured.Y - blackY) / Math.max(0.01, peakY - blackY)));
    return { x: toX(u), y: toY(norm), u, norm, Y: g.measured.Y, name: g.name };
  });

  const measPath = 'M ' + measPts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ');
  const dots = measPts
    .map(
      (p) => `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3.5" fill="#0f172a" stroke="#fff" stroke-width="1.2">
        <title>${p.name}: ${p.Y.toFixed(2)} cd/m² (${(p.norm * 100).toFixed(1)}%)</title>
      </circle>`
    )
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="灰阶 EOTF 响应曲线">
      ${gridSvg}
      <polyline points="${refPts.join(' ')}" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-dasharray="5,4"/>
      <path d="${measPath}" fill="none" stroke="#0f172a" stroke-width="2.2"/>
      ${dots}
      <text x="${pad.left + plotW / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">输入灰阶信号 (%)</text>
      <text x="14" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500" transform="rotate(-90 14 ${pad.top + plotH / 2})">归一化亮度 (%)</text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-line" style="background:#0f172a"></i>实测亮度响应</span>
      <span><i class="swatch-line dashed" style="border-color:#94a3b8"></i>目标曲线 (${report.settings.gammaMode === 'srgb' ? 'sRGB' : 'Gamma ' + report.settings.gammaMode})</span>
    </div>
  `;
}

/** 3. Per-Patch ΔE2000 Distribution Bar Chart */
export function renderDeltaEChart(container, report) {
  const patches = report.patches;
  const W = 880, H = 220;
  const pad = { top: 20, right: 20, bottom: 38, left: 44 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxDE = Math.max(4, Math.ceil(Math.max(...patches.map((p) => p.dE2000)) * 1.15));
  const toY = (v) => pad.top + (1 - Math.min(maxDE, v) / maxDE) * plotH;

  let gridSvg = '';
  const ticks = [0, 1, 2, 3, maxDE];
  ticks.forEach((v) => {
    const py = toY(v);
    const isThresh = v === 2;
    gridSvg += `<line x1="${pad.left}" y1="${py}" x2="${W - pad.right}" y2="${py}" stroke="${isThresh ? '#d97706' : '#e7e5e4'}" stroke-width="1" ${isThresh ? 'stroke-dasharray="4,3"' : ''}/>`;
    gridSvg += `<text x="${pad.left - 8}" y="${py + 3}" text-anchor="end" font-size="10" fill="${isThresh ? '#b45309' : '#78716c'}">${v.toFixed(0)}</text>`;
  });

  const barGap = Math.max(2, Math.min(8, plotW / patches.length * 0.2));
  const barW = Math.max(4, (plotW - barGap * patches.length) / patches.length);

  const barsSvg = patches
    .map((p, i) => {
      const x = pad.left + i * (barW + barGap) + barGap / 2;
      const y = toY(p.dE2000);
      const h = Math.max(1, H - pad.bottom - y);
      const color = p.dE2000 <= 1.5 ? '#15803d' : p.dE2000 <= 3.0 ? '#d97706' : '#dc2626';
      return `
        <g>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${color}">
            <title>#${i + 1} ${p.name}: ΔE2000 = ${p.dE2000.toFixed(2)}</title>
          </rect>
          <rect x="${x.toFixed(1)}" y="${H - pad.bottom + 5}" width="${barW.toFixed(1)}" height="10" rx="1.5" fill="${p.hex}" stroke="#d6d3d1" stroke-width="0.6"/>
        </g>
      `;
    })
    .join('');

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="各色块 ΔE2000 色差分布">
      ${gridSvg}
      ${barsSvg}
      <text x="14" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500" transform="rotate(-90 14 ${pad.top + plotH / 2})">ΔE2000</text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-dot" style="background:#15803d"></i>优秀 (≤ 1.5)</span>
      <span><i class="swatch-dot" style="background:#d97706"></i>合格 (1.5 – 3.0)</span>
      <span><i class="swatch-dot" style="background:#dc2626"></i>偏高 (> 3.0)</span>
    </div>
  `;
}

/** 4. Spectral Power Distribution (SPD) Chart for i1Pro 3 / Simulator */
export function renderSpdChart(container, report) {
  const whitePatch =
    report.patches.find((p) => p.rgb[0] === 255 && p.rgb[1] === 255 && p.rgb[2] === 255 && p.measured.spectrum) ||
    report.patches.find((p) => p.measured.spectrum && p.measured.spectrum.values?.length > 0);

  if (!whitePatch || !whitePatch.measured.spectrum) {
    container.innerHTML = `<div class="chart-empty">当前仪器为三刺激值色度计（如 i1Display Pro），无光谱功率分布数据。使用 i1Pro 3 / i1Pro 3 Plus 光谱仪即可自动绘制 380–730nm 光谱曲线。</div>`;
    return;
  }

  const sp = whitePatch.measured.spectrum;
  const vals = sp.values;
  const n = vals.length;
  const W = 440, H = 280;
  const pad = { top: 20, right: 20, bottom: 42, left: 48 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const maxV = Math.max(...vals, 1e-6) * 1.1;
  const step = n > 1 ? (sp.wlLong - sp.wlShort) / (n - 1) : 10;
  const toX = (wl) => pad.left + ((wl - sp.wlShort) / Math.max(1, sp.wlLong - sp.wlShort)) * plotW;
  const toY = (v) => pad.top + (1 - Math.max(0, v) / maxV) * plotH;

  // Spectrum colored vertical bars / slices for authentic optical fill
  let slicesSvg = '';
  const pts = [];
  for (let i = 0; i < n; i++) {
    const wl = sp.wlShort + i * step;
    const x = toX(wl);
    const y = toY(vals[i]);
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (i < n - 1) {
      const x2 = toX(wl + step);
      const y2 = toY(vals[i + 1]);
      const base = H - pad.bottom;
      slicesSvg += `<polygon points="${x.toFixed(1)},${base} ${x.toFixed(1)},${y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${base}" fill="${wavelengthToCss(wl)}" opacity="0.28"/>`;
    }
  }

  let gridSvg = '';
  for (let wl = 400; wl <= 700; wl += 50) {
    const px = toX(wl);
    gridSvg += `<line x1="${px}" y1="${pad.top}" x2="${px}" y2="${H - pad.bottom}" stroke="#e7e5e4" stroke-width="1"/>`;
    gridSvg += `<text x="${px}" y="${H - pad.bottom + 16}" text-anchor="middle" font-size="10" fill="#78716c">${wl}</text>`;
  }

  container.innerHTML = `
    <svg viewBox="0 0 ${W} ${H}" class="chart-svg" role="img" aria-label="白场光谱功率分布曲线">
      ${gridSvg}
      ${slicesSvg}
      <polyline points="${pts.join(' ')}" fill="none" stroke="#0f172a" stroke-width="2"/>
      <text x="${pad.left + plotW / 2}" y="${H - 6}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">波长 λ (nm) · 采样点: ${whitePatch.name}</text>
      <text x="14" y="${pad.top + plotH / 2}" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500" transform="rotate(-90 14 ${pad.top + plotH / 2})">相对辐射能量</text>
    </svg>
  `;
}
