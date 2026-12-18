/**
 * [ViewModel Layer] Automated Measurement Runner, Report Engine & History Comparison
 */

import { computed, reactive, ref } from 'vue';
import {
  COLOR_SPACES,
  computeGamutCoverage,
  deltaE2000,
  estimateEffectiveGamma,
  exportToCsv,
  exportToTi3,
  rgbToTargetXYZ,
  xyToCCT,
  xyzToLab,
  xyzToRgbBalancePct,
  xyzToSrgbHex,
  xyzToXyY,
} from '@/models/colorScience';
import { instrumentService } from '@/models/instrumentService';
import { acquireWakeLock, releaseWakeLock, usePopoutPatchWindow } from '@/models/screenHelpers';
import type {
  ColorPatch,
  EvaluatedPatch,
  MeasurementReport,
  RawMeasurement,
  RgbBalancePoint,
  XyPoint,
} from '@/models/types';
import { downloadTextFile, showToast, useAppViewModel } from './useAppViewModel';
import { useInstrumentViewModel } from './useInstrumentViewModel';
import { useSequenceViewModel } from './useSequenceViewModel';

const HISTORY_STORAGE_KEY = 'wcm_report_history_v1';
const MAX_HISTORY = 10;

const overlayOpen = ref(false);
const measuring = ref(false);
const countdownSec = ref(0);
const paused = ref(false);
const abortRequested = ref(false);
const retryRequested = ref(false);
const skipCountdownRequested = ref(false);
const statusTitle = ref('准备就绪：请将测色仪紧贴屏幕中央色块');
const currentPatchHex = ref('#808080');
const currentIndex = ref(0);
const totalCount = ref(0);

let resumeWaiters: Array<() => void> = [];

function notifyResumeWaiters(): void {
  const list = resumeWaiters;
  resumeWaiters = [];
  list.forEach((fn) => fn());
}

function waitWhilePaused(): Promise<void> {
  if (!paused.value || abortRequested.value || retryRequested.value) {
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    resumeWaiters.push(resolve);
  });
}

async function sleepInterruptible(ms: number): Promise<void> {
  const step = 50;
  let elapsed = 0;
  while (elapsed < ms) {
    if (abortRequested.value || paused.value || retryRequested.value || skipCountdownRequested.value) {
      return;
    }
    const chunk = Math.min(step, ms - elapsed);
    await new Promise<void>((r) => setTimeout(r, chunk));
    elapsed += chunk;
  }
}

const historyReports = ref<MeasurementReport[]>([]);
const report = ref<MeasurementReport | null>(null);
const compareReportId = ref<string>('');

const liveTelemetry = reactive({
  patchName: '—',
  rgbText: '—',
  lumaText: '—',
  xyText: '—',
});

function persistHistory(): void {
  try {
    // Strip heavy spectral arrays from older stored reports if needed to keep localStorage lean
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(historyReports.value.slice(0, MAX_HISTORY)));
  } catch {
    try {
      const compact = historyReports.value.slice(0, MAX_HISTORY).map((r) => ({
        ...r,
        patches: r.patches.map((p) => ({
          ...p,
          measured: { ok: p.measured.ok, X: p.measured.X, Y: p.measured.Y, Z: p.measured.Z },
        })),
      }));
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore quota failure
    }
  }
}

(function hydrateHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        historyReports.value = list;
        report.value = list[0];
      }
    }
  } catch {
    // ignore corrupted history
  }
})();

export function useMeasurementViewModel() {
  const appVm = useAppViewModel();
  const instVm = useInstrumentViewModel();
  const seqVm = useSequenceViewModel();

  const progressPct = computed(() =>
    totalCount.value > 0 ? (currentIndex.value / totalCount.value) * 100 : 0
  );

  const compareReport = computed(() => {
    if (!compareReportId.value) return null;
    return historyReports.value.find((r) => r.id === compareReportId.value) || null;
  });

  const verdictInfo = computed(() => {
    const r = report.value;
    if (!r) return { cls: 'verdict-pass', label: '' };
    if (r.meanDE <= 1.5 && r.maxDE <= 3.0) {
      return { cls: 'verdict-pass', label: 'PASS · 参考级色彩精度' };
    }
    if (r.meanDE <= 2.5 && r.maxDE <= 5.0) {
      return { cls: 'verdict-warn', label: 'PASS · 良好色彩精度' };
    }
    return { cls: 'verdict-fail', label: 'ATTENTION · 建议重新校准' };
  });

  function buildReport(rawResults: Array<{ patch: ColorPatch; measured: RawMeasurement }>): MeasurementReport {
    const { colorSpace, gammaMode } = seqVm.settings;
    const cs = COLOR_SPACES[colorSpace] ?? COLOR_SPACES.srgb;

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

    const whiteRefXYZ: [number, number, number] = [
      cs.whiteXYZ[0] * peakY,
      cs.whiteXYZ[1] * peakY,
      cs.whiteXYZ[2] * peakY,
    ];

    const evaluated: EvaluatedPatch[] = rawResults.map(({ patch, measured }) => {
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

    const meanDE = evaluated.reduce((sum, p) => sum + p.dE2000, 0) / evaluated.length;
    const maxPatch = evaluated.reduce((best, p) => (p.dE2000 > best.dE2000 ? p : best), evaluated[0]);

    const wp = whiteEntry
      ? xyzToXyY(whiteEntry.measured.X, whiteEntry.measured.Y, whiteEntry.measured.Z)
      : null;
    const cctInfo = wp ? xyToCCT(wp.x, wp.y) : null;

    // Grayscale effective gamma & RGB channel balance
    const grayPatches = evaluated
      .filter((p) => p.rgb[0] === p.rgb[1] && p.rgb[1] === p.rgb[2])
      .sort((a, b) => a.rgb[0] - b.rgb[0]);

    const effectiveGamma = estimateEffectiveGamma(
      grayPatches.map((g) => ({ inputNorm: g.rgb[0] / 255, Y: g.measured.Y })),
      peakY,
      blackY
    );

    const rgbBalance: RgbBalancePoint[] = grayPatches
      .filter((g) => g.rgb[0] >= 20)
      .map((g) => {
        const bal = xyzToRgbBalancePct(g.measured.X, g.measured.Y, g.measured.Z, colorSpace);
        return {
          levelPct: Math.round((g.rgb[0] / 255) * 100),
          name: g.name,
          ...bal,
        };
      });

    const pR = evaluated.find((p) => p.rgb[0] === 255 && p.rgb[1] === 0 && p.rgb[2] === 0);
    const pG = evaluated.find((p) => p.rgb[0] === 0 && p.rgb[1] === 255 && p.rgb[2] === 0);
    const pB = evaluated.find((p) => p.rgb[0] === 0 && p.rgb[1] === 0 && p.rgb[2] === 255);

    let measuredPrimaries: { r: XyPoint; g: XyPoint; b: XyPoint } | null = null;
    let srgbGamut = null;
    let p3Gamut = null;
    let targetGamut = null;
    if (pR && pG && pB) {
      measuredPrimaries = {
        r: [pR.measuredXyY.x, pR.measuredXyY.y],
        g: [pG.measuredXyY.x, pG.measuredXyY.y],
        b: [pB.measuredXyY.x, pB.measuredXyY.y],
      };
      const tri: [XyPoint, XyPoint, XyPoint] = [measuredPrimaries.r, measuredPrimaries.g, measuredPrimaries.b];
      srgbGamut = computeGamutCoverage(tri, 'srgb');
      p3Gamut = computeGamutCoverage(tri, 'p3');
      targetGamut = computeGamutCoverage(tri, colorSpace);
    }

    const now = Date.now();
    return {
      id: `rpt-${now}`,
      timestamp: now,
      instrument: { ...(instVm.instrumentInfo.value!) },
      displayTypeLabel: instVm.activeDisplayTypeLabel.value || undefined,
      settings: {
        ...seqVm.settings,
        displayName: seqVm.settings.displayName.trim() || '主显示器',
        colorSpaceName: cs.name,
      },
      peakLuminance: peakY,
      blackLuminance: blackY,
      contrastRatio: blackY > 0.0005 ? peakY / blackY : Infinity,
      whitePoint: wp,
      cctInfo,
      effectiveGamma,
      meanDE,
      maxDE: maxPatch.dE2000,
      maxDEPatchName: maxPatch.name,
      measuredPrimaries,
      srgbGamut,
      p3Gamut,
      targetGamut,
      rgbBalance,
      patches: evaluated,
    };
  }

  const popout = usePopoutPatchWindow();

  function togglePopout(): void {
    if (popout.popoutOpen.value) {
      popout.closePopout();
      showToast('已关闭副屏色块窗口', 'info', 2000);
    } else {
      const ok = popout.openPopout(currentPatchHex.value, seqVm.settings.patchSize);
      if (ok) {
        showToast('已弹出副屏色块窗口，拖至副屏并双击全屏即可开始测量', 'success', 3200);
      } else {
        showToast('弹窗被浏览器拦截，请允许本站弹出窗口后重试', 'warn', 4500);
      }
    }
  }

  function openOverlay(): boolean {
    if (!instVm.instrumentInfo.value) {
      showToast('请先在「1. 设备连接」页面连接测色仪（或启动虚拟测色仪）', 'warn');
      appVm.switchView('connect');
      return false;
    }
    if (seqVm.patches.value.length === 0) {
      showToast('颜色序列为空，请至少添加一个色块', 'warn');
      return false;
    }
    currentPatchHex.value = '#808080';
    currentIndex.value = 0;
    totalCount.value = seqVm.patches.value.length;
    countdownSec.value = 0;
    paused.value = false;
    retryRequested.value = false;
    skipCountdownRequested.value = false;
    statusTitle.value = '准备就绪：请将测色仪紧贴屏幕中央色块';
    liveTelemetry.patchName = '—';
    liveTelemetry.rgbText = '—';
    liveTelemetry.lumaText = '—';
    liveTelemetry.xyText = '—';
    overlayOpen.value = true;
    void acquireWakeLock();
    if (popout.popoutOpen.value) {
      popout.updatePopout('#808080', '准备就绪：请将测色仪紧贴副屏中央色块', true, seqVm.settings.patchSize);
    }
    return true;
  }

  function closeOverlay(): void {
    abortRequested.value = true;
    paused.value = false;
    countdownSec.value = 0;
    notifyResumeWaiters();
    void releaseWakeLock();
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    overlayOpen.value = false;
  }

  function skipCountdown(): void {
    skipCountdownRequested.value = true;
  }

  function togglePause(): void {
    if (!measuring.value || countdownSec.value > 0) return;
    paused.value = !paused.value;
    if (paused.value) {
      statusTitle.value = `已暂停 (${currentIndex.value}/${totalCount.value})：可调整仪器位置或重测当前色块`;
      showToast('已暂停测量，可调整仪器位置或点击重测当前色块', 'info', 2600);
    } else {
      notifyResumeWaiters();
      showToast('继续测量中...', 'info', 1800);
    }
  }

  function retryCurrentPatch(): void {
    if (!measuring.value || countdownSec.value > 0) return;
    retryRequested.value = true;
    showToast(`正在重测色块 #${currentIndex.value}：${liveTelemetry.patchName}`, 'info', 2000);
    if (paused.value) {
      paused.value = false;
      notifyResumeWaiters();
    }
  }

  async function runSequence(fastSim = false): Promise<void> {
    if (measuring.value) return;
    measuring.value = true;
    abortRequested.value = false;
    paused.value = false;
    retryRequested.value = false;
    skipCountdownRequested.value = false;

    const rawResults: Array<{ patch: ColorPatch; measured: RawMeasurement }> = [];
    const list = seqVm.patches.value;
    totalCount.value = list.length;
    const settleMs = fastSim ? 20 : Math.max(50, Math.min(5000, Number(seqVm.settings.settleMs) || 350));

    try {
      // 3-second countdown before first patch (skipped in fastSim demo mode)
      if (!fastSim) {
        for (let sec = 3; sec >= 1; sec--) {
          if (abortRequested.value || skipCountdownRequested.value) break;
          countdownSec.value = sec;
          statusTitle.value = `即将开始测量 (${sec}s)：请保持测色仪紧贴屏幕中央`;
          if (popout.popoutOpen.value) {
            popout.updatePopout('#808080', `即将开始测量 (${sec}s)...`, true, seqVm.settings.patchSize);
          }
          await sleepInterruptible(1000);
        }
        countdownSec.value = 0;
        skipCountdownRequested.value = false;
      }

      let i = 0;
      while (i < list.length) {
        if (abortRequested.value) break;

        if (paused.value) {
          statusTitle.value = `已暂停 (${i + 1}/${list.length})：${list[i].name}`;
          await waitWhilePaused();
          if (abortRequested.value) break;
        }

        retryRequested.value = false;
        const patch = list[i];
        currentIndex.value = i + 1;
        statusTitle.value = `正在测量 (${i + 1}/${list.length})：${patch.name}`;
        liveTelemetry.patchName = patch.name;
        liveTelemetry.rgbText = patch.rgb.join(', ');
        currentPatchHex.value = patch.hex;
        if (popout.popoutOpen.value) {
          popout.updatePopout(patch.hex, `正在测量 (${i + 1}/${list.length})：${patch.name}`, false, seqVm.settings.patchSize);
        }

        await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
        await sleepInterruptible(settleMs);
        if (abortRequested.value) break;
        if (paused.value || retryRequested.value) {
          retryRequested.value = false;
          continue;
        }

        const measured = await instrumentService.measurePatch(patch.rgb, {
          colorSpace: seqVm.settings.colorSpace,
          gammaMode: seqVm.settings.gammaMode,
          fastSim,
        });
        if (abortRequested.value) break;

        const xyY = xyzToXyY(measured.X, measured.Y, measured.Z);
        liveTelemetry.lumaText = `${measured.Y.toFixed(2)} cd/m²`;
        liveTelemetry.xyText = `${xyY.x.toFixed(4)}, ${xyY.y.toFixed(4)}`;

        if (retryRequested.value) {
          retryRequested.value = false;
          continue;
        }

        rawResults[i] = { patch, measured };

        if (paused.value) {
          statusTitle.value = `已暂停 (${i + 1}/${list.length})：${patch.name}（可重测当前块或继续）`;
          await waitWhilePaused();
          if (abortRequested.value) break;
          if (retryRequested.value) {
            retryRequested.value = false;
            continue;
          }
        }

        i++;
      }

      if (!abortRequested.value && rawResults.length > 0) {
        const newReport = buildReport(rawResults);
        report.value = newReport;
        historyReports.value.unshift(newReport);
        if (historyReports.value.length > MAX_HISTORY) {
          historyReports.value = historyReports.value.slice(0, MAX_HISTORY);
        }
        persistHistory();
        closeOverlay();
        appVm.switchView('report');
        showToast(`测量完成：平均 ΔE2000 = ${newReport.meanDE.toFixed(2)}`, 'success');
      } else {
        closeOverlay();
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      instVm.pushLog(`测量中断: ${msg}`, 'err');
      showToast(`测量中断：${msg}`, 'error', 5000);
      closeOverlay();
    } finally {
      measuring.value = false;
      countdownSec.value = 0;
      paused.value = false;
      retryRequested.value = false;
    }
  }

  async function runQuickDemo(): Promise<void> {
    await instVm.connectSimulator('sim-i1pro3');
    if (openOverlay()) {
      await runSequence(true);
    }
  }

  function selectHistoryReport(id: string): void {
    const found = historyReports.value.find((r) => r.id === id);
    if (found) {
      report.value = found;
      if (compareReportId.value === id) compareReportId.value = '';
    }
  }

  function deleteHistoryReport(id: string): void {
    historyReports.value = historyReports.value.filter((r) => r.id !== id);
    if (compareReportId.value === id) compareReportId.value = '';
    if (report.value?.id === id) {
      report.value = historyReports.value[0] || null;
    }
    persistHistory();
    showToast('已删除该条历史报告', 'info', 2200);
  }

  function exportReportTi3(): void {
    if (!report.value) return;
    downloadTextFile(`color-measurement-${Date.now()}.ti3`, exportToTi3(report.value));
    showToast('已导出 CGATS .ti3 文件', 'success', 2200);
  }

  function exportReportCsv(): void {
    if (!report.value) return;
    downloadTextFile(`color-report-${Date.now()}.csv`, exportToCsv(report.value), 'text/csv;charset=utf-8');
    showToast('已导出 CSV 数据', 'success', 2200);
  }

  function exportReportJson(): void {
    if (!report.value) return;
    downloadTextFile(`color-report-${Date.now()}.json`, JSON.stringify(report.value, null, 2), 'application/json');
    showToast('已导出 JSON 报告', 'success', 2200);
  }

  async function importReportJson(file: File): Promise<void> {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        !Array.isArray(parsed.patches) ||
        parsed.patches.length === 0 ||
        !parsed.instrument ||
        !parsed.settings
      ) {
        throw new Error('文件不是有效的 Web Color Meter 报告 JSON 格式');
      }
      const imported: MeasurementReport = {
        ...parsed,
        id:
          parsed.id && !historyReports.value.some((r) => r.id === parsed.id)
            ? String(parsed.id)
            : `rpt-imp-${Date.now()}`,
        timestamp: Number(parsed.timestamp) || Date.now(),
        rgbBalance: Array.isArray(parsed.rgbBalance) ? parsed.rgbBalance : [],
        effectiveGamma: parsed.effectiveGamma ?? null,
      };
      report.value = imported;
      historyReports.value.unshift(imported);
      if (historyReports.value.length > MAX_HISTORY) {
        historyReports.value = historyReports.value.slice(0, MAX_HISTORY);
      }
      persistHistory();
      showToast(`已导入报告：${imported.settings.displayName} (Mean ΔE ${imported.meanDE.toFixed(2)})`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      showToast(`导入报告失败：${msg}`, 'error', 4500);
    }
  }

  function printPdf(): void {
    window.print();
  }

  return {
    overlayOpen,
    measuring,
    countdownSec,
    paused,
    popoutOpen: popout.popoutOpen,
    statusTitle,
    currentPatchHex,
    currentIndex,
    totalCount,
    progressPct,
    liveTelemetry,
    report,
    historyReports,
    compareReportId,
    compareReport,
    verdictInfo,
    openOverlay,
    closeOverlay,
    togglePopout,
    skipCountdown,
    togglePause,
    retryCurrentPatch,
    runSequence,
    runQuickDemo,
    selectHistoryReport,
    deleteHistoryReport,
    importReportJson,
    exportReportTi3,
    exportReportCsv,
    exportReportJson,
    printPdf,
  };
}
