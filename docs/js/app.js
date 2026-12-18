/**
 * Argyll Web Meter — Main Application Controller
 */

import {
  COLOR_SPACES,
  rgbToHex,
  hexToRgb,
  rgbToTargetXYZ,
  xyzToSrgbHex,
  xyzToXyY,
  xyzToLab,
  deltaE2000,
  xyToCCT,
  computeGamutCoverage,
  exportToTi3,
  exportToCsv,
} from './color-science.js';
import { SEQUENCE_PRESETS } from './presets.js';
import { InstrumentManager, SERIAL_DRIVERS, SUPPORTED_CATALOG } from './web-transport.js';
import {
  renderCie1931Chart,
  renderGammaChart,
  renderDeltaEChart,
  renderSpdChart,
} from './charts.js';

const manager = new InstrumentManager();

const state = {
  activeView: 'connect',
  activePresetId: 'calibration_standard',
  patches: [],
  settings: {
    colorSpace: 'srgb',
    gammaMode: 'srgb',
    settleMs: 350,
    patchSize: '380',
    displayName: '主显示器',
  },
  measuring: false,
  abortRequested: false,
  report: null,
};

const $ = (id) => document.getElementById(id);

function downloadFile(filename, content, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* =========================================================================
 * Navigation & UI Helpers
 * ========================================================================= */
function switchView(viewName) {
  state.activeView = viewName;
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewName);
  });
  document.querySelectorAll('.view-section').forEach((sec) => {
    sec.classList.toggle('active', sec.id === `view-${viewName}`);
  });
}

function appendLog(entry) {
  const el = $('log-console');
  if (!el) return;
  const div = document.createElement('div');
  if (entry.level === 'warn') div.className = 'log-line-warn';
  if (entry.level === 'err') div.className = 'log-line-err';
  div.textContent = `[${entry.time}] ${entry.msg}`;
  el.appendChild(div);
  el.scrollTop = el.scrollHeight;
}

function updateDeviceUI() {
  const info = manager.info;
  const chip = $('header-device-chip');
  const chipText = $('header-device-text');

  $('card-webhid').classList.toggle('connected', manager.mode === 'webhid');
  $('card-webusb').classList.toggle('connected', manager.mode === 'webusb');
  $('card-webserial').classList.toggle('connected', manager.mode === 'webserial');
  $('card-sim').classList.toggle('connected', Boolean(info?.isSimulated));

  if (info) {
    chip.classList.add('connected');
    chipText.textContent = info.name;
    $('info-name').textContent = info.name;
    $('info-serial').textContent = info.serial;
    $('info-spectral').textContent = info.hasSpectral ? '支持 (380–730nm)' : '三刺激值 XYZ';
    $('info-cal').textContent = info.needsCalibration ? '建议执行暗校准' : '已就绪';
    $('btn-calibrate-dark').disabled = false;
    $('btn-disconnect').disabled = false;
  } else {
    chip.classList.remove('connected');
    chipText.textContent = '未连接仪器';
    $('info-name').textContent = '未连接';
    $('info-serial').textContent = '—';
    $('info-spectral').textContent = '—';
    $('info-cal').textContent = '—';
    $('btn-calibrate-dark').disabled = true;
    $('btn-disconnect').disabled = true;
  }
}

/* =========================================================================
 * View 2: Color Sequence Editor
 * ========================================================================= */
function loadPreset(presetId) {
  const preset = SEQUENCE_PRESETS[presetId];
  if (!preset) return;
  state.activePresetId = presetId;
  state.patches = preset.patches.map((p) => ({
    name: p.name,
    rgb: [...p.rgb],
    hex: rgbToHex(p.rgb[0], p.rgb[1], p.rgb[2]),
    group: p.group || 'custom',
  }));
  renderPresets();
  renderPatchGrid();
}

function renderPresets() {
  const container = $('preset-list');
  container.innerHTML = '';
  Object.values(SEQUENCE_PRESETS).forEach((p) => {
    const btn = document.createElement('button');
    btn.className = `preset-btn ${state.activePresetId === p.id ? 'active' : ''}`;
    btn.innerHTML = `<strong>${p.name}</strong><small>${p.patches.length} 个色块 · ${p.description}</small>`;
    btn.addEventListener('click', () => loadPreset(p.id));
    container.appendChild(btn);
  });
}

function renderPatchGrid() {
  const grid = $('patch-grid');
  $('seq-count-badge').textContent = `(${state.patches.length} 个色块)`;
  $('start-patch-count').textContent = String(state.patches.length);

  if (state.patches.length === 0) {
    grid.innerHTML = `<div class="chart-empty" style="grid-column:1/-1;">序列为空，请从左侧选择一个预设序列或在上方添加自定义色块。</div>`;
    return;
  }

  grid.innerHTML = '';
  state.patches.forEach((p, idx) => {
    const card = document.createElement('div');
    card.className = 'patch-item';
    card.innerHTML = `
      <div class="patch-swatch-top" style="background:${p.hex};">
        <span class="patch-index-badge">#${String(idx + 1).padStart(2, '0')}</span>
      </div>
      <div class="patch-body">
        <div style="min-width:0;">
          <div class="patch-name" title="${p.name}">${p.name}</div>
          <div class="patch-rgb mono">${p.hex} · ${p.rgb.join(',')}</div>
        </div>
        <button class="patch-remove" title="删除色块" aria-label="删除 ${p.name}">×</button>
      </div>
    `;
    card.querySelector('.patch-remove').addEventListener('click', () => {
      state.patches.splice(idx, 1);
      state.activePresetId = 'custom';
      renderPresets();
      renderPatchGrid();
    });
    grid.appendChild(card);
  });
}

/* =========================================================================
 * Measurement Execution & Report Computation
 * ========================================================================= */
function readSettingsFromUI() {
  state.settings = {
    colorSpace: $('cfg-colorspace').value,
    gammaMode: $('cfg-gamma').value,
    settleMs: Math.max(50, Math.min(5000, parseInt($('cfg-settle').value, 10) || 350)),
    patchSize: $('cfg-patch-size').value,
    displayName: $('cfg-display-name').value.trim() || '主显示器',
  };
}

function openMeasurementOverlay() {
  readSettingsFromUI();
  if (!manager.info) {
    alert('请先在「1. 设备连接」页面连接爱色丽测色仪（或启动虚拟测色仪）。');
    switchView('connect');
    return;
  }
  if (state.patches.length === 0) {
    alert('颜色序列为空，请至少添加一个色块。');
    return;
  }

  const overlay = $('measure-overlay');
  const box = $('measure-patch-box');
  box.classList.toggle('fullscreen-patch', state.settings.patchSize === 'full');
  if (state.settings.patchSize !== 'full') {
    const px = `${state.settings.patchSize}px`;
    box.style.width = px;
    box.style.height = px;
  } else {
    box.style.width = '';
    box.style.height = '';
  }

  box.style.backgroundColor = '#808080';
  $('reticle-guide').style.display = 'flex';
  $('btn-meas-go').style.display = 'inline-flex';
  $('btn-meas-go').disabled = false;
  $('meas-status-title').textContent = '准备就绪：请将测色仪紧贴屏幕中央色块';
  $('meas-progress-text').textContent = `0 / ${state.patches.length}`;
  $('meas-progress-bar').style.width = '0%';
  $('live-patch-name').textContent = '—';
  $('live-rgb').textContent = '—';
  $('live-y').textContent = '—';
  $('live-xy').textContent = '—';
  $('live-de').textContent = '—';

  overlay.classList.add('active');
}

async function runMeasurementSequence(fastSim = false) {
  if (state.measuring) return;
  state.measuring = true;
  state.abortRequested = false;

  const box = $('measure-patch-box');
  $('reticle-guide').style.display = 'none';
  $('btn-meas-go').style.display = 'none';

  const rawResults = [];
  const total = state.patches.length;
  const settleMs = fastSim ? 20 : state.settings.settleMs;

  try {
    for (let i = 0; i < total; i++) {
      if (state.abortRequested) break;
      const patch = state.patches[i];
      $('meas-status-title').textContent = `正在测量 (${i + 1}/${total})：${patch.name}`;
      $('meas-progress-text').textContent = `${i + 1} / ${total}`;
      $('meas-progress-bar').style.width = `${((i + 1) / total) * 100}%`;
      $('live-patch-name').textContent = patch.name;
      $('live-rgb').textContent = `${patch.rgb.join(', ')}`;

      box.style.backgroundColor = patch.hex;
      // Wait 2 animation frames + settle delay for LCD/OLED pixel response
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      await new Promise((r) => setTimeout(r, settleMs));
      if (state.abortRequested) break;

      const measured = await manager.measurePatch(patch.rgb, {
        colorSpace: state.settings.colorSpace,
        gammaMode: state.settings.gammaMode,
        fastSim,
      });

      const xyY = xyzToXyY(measured.X, measured.Y, measured.Z);
      $('live-y').textContent = `${measured.Y.toFixed(2)} cd/m²`;
      $('live-xy').textContent = `${xyY.x.toFixed(4)}, ${xyY.y.toFixed(4)}`;

      rawResults.push({ patch, measured });
    }

    if (!state.abortRequested && rawResults.length > 0) {
      state.report = buildReport(rawResults);
      renderReport(state.report);
      closeMeasurementOverlay();
      switchView('report');
    } else {
      closeMeasurementOverlay();
    }
  } catch (err) {
    manager.log(`测量中断: ${err.message}`, 'err');
    alert(`测量过程中发生错误：\n${err.message}`);
    closeMeasurementOverlay();
  } finally {
    state.measuring = false;
  }
}

function closeMeasurementOverlay() {
  state.abortRequested = true;
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  }
  $('measure-overlay').classList.remove('active');
}

/** Build full colorimetry report from raw XYZ/spectral measurements */
function buildReport(rawResults) {
  const { colorSpace, gammaMode } = state.settings;
  const cs = COLOR_SPACES[colorSpace] || COLOR_SPACES.srgb;

  // Determine peak white & black luminance from measured white/black patches or max/min Y
  const whiteEntry = rawResults.find(
    (r) => r.patch.rgb[0] === 255 && r.patch.rgb[1] === 255 && r.patch.rgb[2] === 255
  );
  const blackEntry = rawResults.find(
    (r) => r.patch.rgb[0] === 0 && r.patch.rgb[1] === 0 && r.patch.rgb[2] === 0
  );

  const peakY = whiteEntry
    ? whiteEntry.measured.Y
    : Math.max(...rawResults.map((r) => r.measured.Y), 1);
  const blackY = blackEntry
    ? blackEntry.measured.Y
    : Math.min(...rawResults.map((r) => r.measured.Y));

  const whiteRefXYZ = cs.whiteXYZ.map((v) => v * peakY);

  const patches = rawResults.map(({ patch, measured }) => {
    const [r, g, b] = patch.rgb;
    const targetXYZ = rgbToTargetXYZ(r, g, b, colorSpace, gammaMode, peakY);
    const targetLab = xyzToLab(targetXYZ[0], targetXYZ[1], targetXYZ[2], whiteRefXYZ);
    const measuredLab = xyzToLab(measured.X, measured.Y, measured.Z, whiteRefXYZ);
    const measuredXyY = xyzToXyY(measured.X, measured.Y, measured.Z);
    const dE = deltaE2000(targetLab, measuredLab);
    const measuredHex = xyzToSrgbHex(measured.X, measured.Y, measured.Z, peakY);

    return {
      name: patch.name,
      rgb: patch.rgb,
      hex: patch.hex,
      measuredHex,
      targetXYZ,
      targetLab,
      measured,
      measuredXyY,
      measuredLab,
      dE2000: dE,
    };
  });

  const dEs = patches.map((p) => p.dE2000);
  const meanDE = dEs.reduce((a, b) => a + b, 0) / dEs.length;
  const maxPatch = patches.reduce((best, p) => (p.dE2000 > best.dE2000 ? p : best), patches[0]);

  const wp = whiteEntry
    ? xyzToXyY(whiteEntry.measured.X, whiteEntry.measured.Y, whiteEntry.measured.Z)
    : null;
  const cctInfo = wp ? xyToCCT(wp.x, wp.y) : null;

  // Check if R/G/B primaries exist for gamut coverage calculation
  const pR = patches.find((p) => p.rgb[0] === 255 && p.rgb[1] === 0 && p.rgb[2] === 0);
  const pG = patches.find((p) => p.rgb[0] === 0 && p.rgb[1] === 255 && p.rgb[2] === 0);
  const pB = patches.find((p) => p.rgb[0] === 0 && p.rgb[1] === 0 && p.rgb[2] === 255);

  let measuredPrimaries = null;
  let srgbGamut = null;
  let p3Gamut = null;
  if (pR && pG && pB) {
    measuredPrimaries = {
      r: [pR.measuredXyY.x, pR.measuredXyY.y],
      g: [pG.measuredXyY.x, pG.measuredXyY.y],
      b: [pB.measuredXyY.x, pB.measuredXyY.y],
    };
    const tri = [measuredPrimaries.r, measuredPrimaries.g, measuredPrimaries.b];
    srgbGamut = computeGamutCoverage(tri, 'srgb');
    p3Gamut = computeGamutCoverage(tri, 'p3');
  }

  return {
    timestamp: Date.now(),
    instrument: { ...manager.info },
    settings: { ...state.settings, colorSpaceName: cs.name },
    peakLuminance: peakY,
    blackLuminance: blackY,
    contrastRatio: blackY > 0.0005 ? peakY / blackY : Infinity,
    whitePoint: wp,
    cctInfo,
    meanDE,
    maxDE: maxPatch.dE2000,
    maxDEPatchName: maxPatch.name,
    measuredPrimaries,
    srgbGamut,
    p3Gamut,
    patches,
  };
}

/* =========================================================================
 * View 3: Render Professional Measurement Report
 * ========================================================================= */
function renderReport(report) {
  $('report-empty').style.display = 'none';
  $('report-content').style.display = 'block';
  $('btn-export-pdf').disabled = false;
  $('btn-export-ti3').disabled = false;
  $('btn-export-csv').disabled = false;
  $('btn-export-json').disabled = false;

  $('rpt-title').textContent = `${report.settings.displayName} · 色彩精度检测报告`;
  $('rpt-meta').innerHTML = `
    <span>测量仪器：<strong>${report.instrument.name}</strong> (S/N: ${report.instrument.serial})</span>
    <span>目标标准：<strong>${report.settings.colorSpaceName}</strong> · ${report.settings.gammaMode === 'srgb' ? 'sRGB EOTF' : 'Gamma ' + report.settings.gammaMode}</span>
    <span>色块数量：<strong>${report.patches.length}</strong></span>
    <span>时间：<strong>${new Date(report.timestamp).toLocaleString()}</strong></span>
  `;

  const verdictEl = $('rpt-verdict');
  verdictEl.className = 'verdict-badge';
  if (report.meanDE <= 1.5 && report.maxDE <= 3.0) {
    verdictEl.classList.add('verdict-pass');
    verdictEl.textContent = 'PASS · 参考级色彩精度';
  } else if (report.meanDE <= 2.5 && report.maxDE <= 5.0) {
    verdictEl.classList.add('verdict-warn');
    verdictEl.textContent = 'PASS · 良好色彩精度';
  } else {
    verdictEl.classList.add('verdict-fail');
    verdictEl.textContent = 'ATTENTION · 建议重新校准';
  }

  $('kpi-mean-de').textContent = report.meanDE.toFixed(2);
  $('kpi-max-de').textContent = report.maxDE.toFixed(2);
  $('kpi-max-de-name').textContent = `峰值：${report.maxDEPatchName}`;

  if (report.cctInfo) {
    $('kpi-cct').textContent = `${report.cctInfo.cct} K`;
    $('kpi-duv').textContent = `Δuv ${report.cctInfo.duv >= 0 ? '+' : ''}${report.cctInfo.duv.toFixed(4)}`;
  } else {
    $('kpi-cct').textContent = '—';
    $('kpi-duv').textContent = '未含白场色块';
  }

  $('kpi-luma').textContent = `${report.peakLuminance.toFixed(1)} nit`;
  $('kpi-contrast').textContent = Number.isFinite(report.contrastRatio)
    ? `对比度 ${Math.round(report.contrastRatio)}:1 · 黑位 ${report.blackLuminance.toFixed(2)}`
    : '对比度 ∞:1';

  if (report.srgbGamut) {
    $('kpi-srgb').textContent = `${report.srgbGamut.coveragePct.toFixed(1)}%`;
    $('kpi-srgb-vol').textContent = `容积 ${report.srgbGamut.volumePct.toFixed(1)}%`;
    $('kpi-p3').textContent = `${report.p3Gamut.coveragePct.toFixed(1)}%`;
    $('kpi-p3-vol').textContent = `容积 ${report.p3Gamut.volumePct.toFixed(1)}%`;
  } else {
    $('kpi-srgb').textContent = '—';
    $('kpi-srgb-vol').textContent = '需包含 RGB 三原色';
    $('kpi-p3').textContent = '—';
    $('kpi-p3-vol').textContent = '需包含 RGB 三原色';
  }

  renderDeltaEChart($('chart-deltae'), report);
  renderCie1931Chart($('chart-cie'), report);
  renderGammaChart($('chart-gamma'), report);
  renderSpdChart($('chart-spd'), report);

  const tbody = $('rpt-table-body');
  tbody.innerHTML = report.patches
    .map((p, i) => {
      const cls = p.dE2000 <= 1.5 ? 'de-pass' : p.dE2000 <= 3.0 ? 'de-warn' : 'de-fail';
      return `
        <tr>
          <td class="mono">${i + 1}</td>
          <td><strong>${p.name}</strong></td>
          <td>
            <div class="dual-swatch" title="左：目标 ${p.hex} / 右：实测还原 ${p.measuredHex}">
              <span style="background:${p.hex};"></span>
              <span style="background:${p.measuredHex};"></span>
            </div>
          </td>
          <td class="mono">${p.rgb.join(', ')}</td>
          <td class="mono">${p.measured.X.toFixed(2)}, ${p.measured.Y.toFixed(2)}, ${p.measured.Z.toFixed(2)}</td>
          <td class="mono">${p.measuredXyY.x.toFixed(4)}, ${p.measuredXyY.y.toFixed(4)}</td>
          <td class="mono">${p.targetLab.L.toFixed(1)}, ${p.targetLab.a.toFixed(1)}, ${p.targetLab.b.toFixed(1)}</td>
          <td class="mono">${p.measuredLab.L.toFixed(1)}, ${p.measuredLab.a.toFixed(1)}, ${p.measuredLab.b.toFixed(1)}</td>
          <td><span class="de-pill ${cls}">${p.dE2000.toFixed(2)}</span></td>
        </tr>
      `;
    })
    .join('');
}

/* =========================================================================
 * Event Bindings & Initialization
 * ========================================================================= */
function init() {
  manager.onLog = appendLog;
  manager.log('Argyll Web Meter 已启动，支持 X-Rite i1Display (WebHID) 与 i1Pro 3 (WebUSB)');

  // Pre-warm WASM silently in background
  manager.ensureWasmLoaded().catch((e) => {
    manager.log(`WASM 预加载提示: ${e.message}`, 'warn');
  });

  // Tab navigation
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });
  $('btn-go-sequence').addEventListener('click', () => switchView('sequence'));

  // Guide & Supported Catalog modal (2 tabs)
  function switchModalTab(tabName) {
    document.querySelectorAll('.modal-tab').forEach((btn) => {
      const active = btn.dataset.modalTab === tabName;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-selected', String(active));
    });
    document.querySelectorAll('.modal-pane').forEach((pane) => {
      pane.classList.toggle('active', pane.id === `modal-pane-${tabName}`);
    });
  }

  function openGuideModal(defaultTab = 'catalog') {
    switchModalTab(defaultTab);
    $('guide-modal').classList.add('active');
  }

  $('btn-open-guide')?.addEventListener('click', () => openGuideModal('catalog'));
  $('btn-open-catalog')?.addEventListener('click', () => openGuideModal('catalog'));
  $('btn-close-guide')?.addEventListener('click', () => $('guide-modal').classList.remove('active'));
  $('guide-modal')?.addEventListener('click', (e) => {
    if (e.target === $('guide-modal')) $('guide-modal').classList.remove('active');
  });
  document.querySelectorAll('.modal-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchModalTab(btn.dataset.modalTab));
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('guide-modal')?.classList.contains('active')) {
      $('guide-modal').classList.remove('active');
    }
  });

  // Populate Web Serial driver selector
  const serialSel = $('select-serial-driver');
  SERIAL_DRIVERS.forEach((d) => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = d.label;
    serialSel.appendChild(opt);
  });

  // Populate brand filter options & wire interactive catalog filtering
  const catalogBody = $('catalog-table-body');
  const catalogSearch = $('catalog-search');
  const catalogProto = $('catalog-filter-proto');
  const catalogKind = $('catalog-filter-kind');
  const catalogBrand = $('catalog-filter-brand');
  const catalogCount = $('catalog-match-count');
  const catalogReset = $('btn-catalog-reset');

  if (catalogBrand) {
    const brands = Array.from(new Set(SUPPORTED_CATALOG.map((item) => item.brand)));
    brands.forEach((b) => {
      const opt = document.createElement('option');
      opt.value = b;
      opt.textContent = b;
      catalogBrand.appendChild(opt);
    });
  }

  function renderCatalogTable() {
    if (!catalogBody) return;
    const q = (catalogSearch?.value || '').trim().toLowerCase();
    const proto = catalogProto?.value || '';
    const kind = catalogKind?.value || '';
    const brand = catalogBrand?.value || '';
    const hasFilter = Boolean(q || proto || kind || brand);

    const filtered = SUPPORTED_CATALOG.filter((item) => {
      if (proto && item.proto !== proto) return false;
      if (kind && !item.kind.includes(kind)) return false;
      if (brand && item.brand !== brand) return false;
      if (q) {
        const hay = `${item.brand} ${item.models} ${item.kind} ${item.proto} ${item.vidPid} ${item.note} ${item.spectral ? '380-730nm 光谱' : 'xyz'}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (catalogCount) {
      catalogCount.textContent = hasFilter
        ? `已匹配 ${filtered.length} / ${SUPPORTED_CATALOG.length} 项`
        : `共 ${SUPPORTED_CATALOG.length} 项`;
    }
    if (catalogReset) {
      catalogReset.style.display = hasFilter ? 'inline-flex' : 'none';
    }

    if (filtered.length === 0) {
      catalogBody.innerHTML = `
        <tr>
          <td colspan="7" style="text-align:center;padding:28px 12px;color:var(--ink-muted);">
            没有匹配当前筛选条件的仪器，请尝试调整关键词或点击「重置筛选」。
          </td>
        </tr>
      `;
      return;
    }

    catalogBody.innerHTML = filtered.map((item) => {
      const pillCls =
        item.proto === 'WebHID' ? 'proto-hid' :
        item.proto === 'WebUSB' ? 'proto-usb' : 'proto-ser';
      return `
        <tr>
          <td><strong>${item.brand}</strong></td>
          <td>${item.models}</td>
          <td>${item.kind}</td>
          <td><span class="proto-pill ${pillCls}">${item.proto}</span></td>
          <td class="mono">${item.vidPid}</td>
          <td style="white-space:nowrap;">${item.spectral ? '380–730nm' : 'XYZ'}</td>
          <td style="color:var(--ink-secondary);">${item.note}</td>
        </tr>
      `;
    }).join('');
  }

  catalogSearch?.addEventListener('input', renderCatalogTable);
  catalogSearch?.addEventListener('search', renderCatalogTable);
  catalogSearch?.addEventListener('compositionend', renderCatalogTable);
  catalogProto?.addEventListener('change', renderCatalogTable);
  catalogKind?.addEventListener('change', renderCatalogTable);
  catalogBrand?.addEventListener('change', renderCatalogTable);
  catalogReset?.addEventListener('click', () => {
    if (catalogSearch) catalogSearch.value = '';
    if (catalogProto) catalogProto.value = '';
    if (catalogKind) catalogKind.value = '';
    if (catalogBrand) catalogBrand.value = '';
    renderCatalogTable();
  });

  renderCatalogTable();

  // Device connection buttons
  $('btn-connect-webhid').addEventListener('click', async () => {
    try {
      await manager.connectWebHID();
      updateDeviceUI();
    } catch (e) {
      manager.log(e.message, 'err');
      alert(e.message);
    }
  });

  $('btn-connect-webusb').addEventListener('click', async () => {
    try {
      await manager.connectWebUSB(null, false);
      updateDeviceUI();
    } catch (e) {
      manager.log(e.message, 'err');
      alert(e.message);
    }
  });

  $('btn-connect-i1pro3').addEventListener('click', async () => {
    try {
      await manager.connectI1Pro3(false);
      updateDeviceUI();
    } catch (e) {
      manager.log(e.message, 'err');
      alert(e.message);
    }
  });

  $('btn-connect-webserial').addEventListener('click', async () => {
    try {
      const driverId = $('select-serial-driver').value || 'specbos';
      await manager.connectWebSerial(driverId);
      updateDeviceUI();
    } catch (e) {
      manager.log(e.message, 'err');
      alert(e.message);
    }
  });

  $('btn-connect-sim-pro3').addEventListener('click', async () => {
    await manager.connectSimulator('sim-i1pro3');
    updateDeviceUI();
  });

  $('btn-connect-sim-d3').addEventListener('click', async () => {
    await manager.connectSimulator('sim-i1d3');
    updateDeviceUI();
  });

  $('btn-calibrate-dark').addEventListener('click', async () => {
    const btn = $('btn-calibrate-dark');
    btn.disabled = true;
    btn.textContent = '校准中...';
    try {
      await manager.calibrateDark();
      updateDeviceUI();
      alert('暗电流校准已完成！');
    } catch (e) {
      manager.log(e.message, 'err');
      alert(e.message);
    } finally {
      btn.textContent = '执行暗电流校准';
      btn.disabled = !manager.info;
    }
  });

  $('btn-disconnect').addEventListener('click', async () => {
    await manager.disconnect();
    manager.log('已断开仪器连接');
    updateDeviceUI();
  });

  $('btn-clear-log').addEventListener('click', () => {
    $('log-console').innerHTML = '';
  });

  // Sequence Editor controls
  $('add-color-picker').addEventListener('input', (e) => {
    $('add-patch-hex').value = e.target.value.toUpperCase();
  });
  $('add-patch-hex').addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (/^#?[0-9a-fA-F]{6}$/.test(val)) {
      $('add-color-picker').value = val.startsWith('#') ? val : `#${val}`;
    }
  });

  $('btn-add-patch').addEventListener('click', () => {
    const hexRaw = $('add-patch-hex').value.trim();
    const rgb = hexToRgb(hexRaw);
    const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    const name = $('add-patch-name').value.trim() || `Custom ${hex}`;
    state.patches.push({ name, rgb, hex, group: 'custom' });
    state.activePresetId = 'custom';
    $('add-patch-name').value = '';
    renderPresets();
    renderPatchGrid();
  });

  $('btn-clear-seq').addEventListener('click', () => {
    if (confirm('确定清空当前所有色块？')) {
      state.patches = [];
      state.activePresetId = 'custom';
      renderPresets();
      renderPatchGrid();
    }
  });

  $('btn-export-seq').addEventListener('click', () => {
    downloadFile(
      'color-sequence.json',
      JSON.stringify({ name: 'Custom Color Sequence', patches: state.patches }, null, 2),
      'application/json'
    );
  });

  $('input-import-seq').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      let imported = [];
      if (file.name.endsWith('.json')) {
        const parsed = JSON.parse(text);
        const list = Array.isArray(parsed) ? parsed : parsed.patches;
        if (!Array.isArray(list)) throw new Error('JSON 缺少 patches 数组');
        imported = list.map((item, idx) => {
          const rgb = Array.isArray(item.rgb) ? item.rgb.map(Number) : hexToRgb(item.hex);
          return {
            name: item.name || `Patch ${idx + 1}`,
            rgb,
            hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
            group: item.group || 'custom',
          };
        });
      } else {
        // Simple CSV: Name,R,G,B or Name,#HEX
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        lines.forEach((line, idx) => {
          if (idx === 0 && /name|r,g,b/i.test(line)) return;
          const parts = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
          if (parts.length >= 4 && !Number.isNaN(Number(parts[1]))) {
            const rgb = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
            imported.push({ name: parts[0] || `Patch ${idx + 1}`, rgb, hex: rgbToHex(...rgb), group: 'custom' });
          } else if (parts.length >= 2 && parts[1].startsWith('#')) {
            const rgb = hexToRgb(parts[1]);
            imported.push({ name: parts[0] || `Patch ${idx + 1}`, rgb, hex: rgbToHex(...rgb), group: 'custom' });
          }
        });
      }
      if (imported.length === 0) throw new Error('未能解析出有效色块');
      state.patches = imported;
      state.activePresetId = 'custom';
      renderPresets();
      renderPatchGrid();
      manager.log(`已导入 ${imported.length} 个色块`);
    } catch (err) {
      alert(`导入失败：${err.message}`);
    } finally {
      e.target.value = '';
    }
  });

  // Measurement flow
  $('btn-start-measure').addEventListener('click', openMeasurementOverlay);
  $('btn-meas-go').addEventListener('click', () => runMeasurementSequence(false));
  $('btn-meas-abort').addEventListener('click', closeMeasurementOverlay);
  $('btn-meas-fullscreen').addEventListener('click', () => {
    const el = $('measure-overlay');
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  });

  // Quick Demo Report button
  $('btn-quick-demo').addEventListener('click', async () => {
    await manager.connectSimulator('sim-i1pro3');
    updateDeviceUI();
    readSettingsFromUI();
    openMeasurementOverlay();
    await runMeasurementSequence(true);
  });

  // Report Export buttons
  $('btn-export-pdf').addEventListener('click', () => window.print());
  $('btn-export-ti3').addEventListener('click', () => {
    if (!state.report) return;
    downloadFile(`argyll-measurement-${Date.now()}.ti3`, exportToTi3(state.report));
  });
  $('btn-export-csv').addEventListener('click', () => {
    if (!state.report) return;
    downloadFile(`color-report-${Date.now()}.csv`, exportToCsv(state.report), 'text/csv;charset=utf-8');
  });
  $('btn-export-json').addEventListener('click', () => {
    if (!state.report) return;
    downloadFile(`color-report-${Date.now()}.json`, JSON.stringify(state.report, null, 2), 'application/json');
  });

  // Load default preset
  loadPreset('calibration_standard');
  updateDeviceUI();
}

init();
