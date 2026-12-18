/**
 * [ViewModel Layer] Real-Time Live Spot Meter & OSD White-Point / RGB Gain Tuner
 */

import { computed, ref, watch } from 'vue';
import {
  COLOR_SPACES,
  deltaE2000,
  hexToRgb,
  rgbToTargetXYZ,
  xyToCCT,
  xyzToLab,
  xyzToRgbBalancePct,
  xyzToSrgbHex,
  xyzToUv,
  xyzToXyY,
} from '@/models/colorScience';
import { instrumentService } from '@/models/instrumentService';
import { acquireWakeLock, releaseWakeLock, usePopoutPatchWindow } from '@/models/screenHelpers';
import type { ColorSpaceId, LiveReading } from '@/models/types';
import { showToast, useAppViewModel } from './useAppViewModel';
import { useInstrumentViewModel } from './useInstrumentViewModel';
import { useSequenceViewModel } from './useSequenceViewModel';

const running = ref(false);
const busy = ref(false);
const targetLuminance = ref<number>(120);
const targetColorSpace = ref<ColorSpaceId>('srgb');
const patchHex = ref<string>('#FFFFFF');
const intervalMs = ref<number>(350);
const reading = ref<LiveReading | null>(null);
const sampleCount = ref<number>(0);

let stopRequested = false;

export const LIVE_PATCH_PRESETS = [
  { label: '白场 100% (调白点/亮度)', hex: '#FFFFFF' },
  { label: '中灰 50% (调灰平衡)', hex: '#808080' },
  { label: '深灰 20%', hex: '#333333' },
  { label: '红原色 R', hex: '#FF0000' },
  { label: '绿原色 G', hex: '#00FF00' },
  { label: '蓝原色 B', hex: '#0000FF' },
] as const;

export function useLiveMeterViewModel() {
  const appVm = useAppViewModel();
  const instVm = useInstrumentViewModel();
  const seqVm = useSequenceViewModel();
  const popout = usePopoutPatchWindow();

  watch(patchHex, (hex) => {
    if (popout.popoutOpen.value) {
      popout.updatePopout(hex, `实时调参色块: ${hex.toUpperCase()}`, false, seqVm.settings.patchSize);
    }
  });

  const targetSpace = computed(
    () => COLOR_SPACES[targetColorSpace.value] ?? COLOR_SPACES.srgb
  );

  async function takeSingleSample(): Promise<LiveReading | null> {
    if (!instVm.instrumentInfo.value) {
      showToast('请先在「1. 设备连接」页面连接测色仪（或启动虚拟测色仪）', 'warn');
      appVm.switchView('connect');
      return null;
    }

    const rgb = hexToRgb(patchHex.value);
    const cs = targetSpace.value;
    const peakY = Math.max(10, Number(targetLuminance.value) || 120);

    if (popout.popoutOpen.value) {
      popout.updatePopout(patchHex.value, `实时采样中: ${patchHex.value.toUpperCase()}`, false, seqVm.settings.patchSize);
    }

    const measured = await instrumentService.measurePatch(rgb, {
      colorSpace: targetColorSpace.value,
      gammaMode: seqVm.settings.gammaMode,
      fastSim: true,
    });

    const xyY = xyzToXyY(measured.X, measured.Y, measured.Z);
    const uv = xyzToUv(measured.X, measured.Y, measured.Z);
    const cctInfo = xyToCCT(xyY.x, xyY.y);
    const bal = xyzToRgbBalancePct(measured.X, measured.Y, measured.Z, targetColorSpace.value);

    const whiteRefXYZ: [number, number, number] = [
      cs.whiteXYZ[0] * peakY,
      cs.whiteXYZ[1] * peakY,
      cs.whiteXYZ[2] * peakY,
    ];
    const targetXYZ = rgbToTargetXYZ(rgb[0], rgb[1], rgb[2], targetColorSpace.value, seqVm.settings.gammaMode, peakY);
    const targetLab = xyzToLab(targetXYZ[0], targetXYZ[1], targetXYZ[2], whiteRefXYZ);
    const measuredLab = xyzToLab(measured.X, measured.Y, measured.Z, whiteRefXYZ);
    const dE = deltaE2000(targetLab, measuredLab);
    const measuredHex = xyzToSrgbHex(measured.X, measured.Y, measured.Z, Math.max(measured.Y, peakY));

    const result: LiveReading = {
      timestamp: Date.now(),
      X: measured.X,
      Y: measured.Y,
      Z: measured.Z,
      x: xyY.x,
      y: xyY.y,
      u: uv.u,
      v: uv.v,
      cct: cctInfo.cct,
      duv: cctInfo.duv,
      rPct: bal.rPct,
      gPct: bal.gPct,
      bPct: bal.bPct,
      dE2000: dE,
      luminanceDiff: measured.Y - targetXYZ[1],
      measuredHex,
      spectrum: measured.spectrum,
    };

    reading.value = result;
    sampleCount.value += 1;
    return result;
  }

  async function measureOnce(): Promise<void> {
    if (busy.value || running.value) return;
    busy.value = true;
    try {
      await takeSingleSample();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      instVm.pushLog(`单次测色失败: ${msg}`, 'err');
      showToast(`单次测色失败：${msg}`, 'error', 4500);
    } finally {
      busy.value = false;
    }
  }

  async function startContinuous(): Promise<void> {
    if (running.value) return;
    if (!instVm.instrumentInfo.value) {
      showToast('请先在「1. 设备连接」页面连接测色仪（或启动虚拟测色仪）', 'warn');
      appVm.switchView('connect');
      return;
    }
    running.value = true;
    stopRequested = false;
    await acquireWakeLock();
    showToast('已启动实时连续测色（可边调显示器 OSD 边观察 RGB 平衡）', 'info', 2600);

    try {
      while (!stopRequested && instVm.instrumentInfo.value) {
        busy.value = true;
        await takeSingleSample();
        busy.value = false;
        if (stopRequested) break;
        const delay = Math.max(100, Math.min(3000, Number(intervalMs.value) || 350));
        await new Promise<void>((r) => setTimeout(r, delay));
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      instVm.pushLog(`连续测色中断: ${msg}`, 'err');
      showToast(`连续测色中断：${msg}`, 'error', 4500);
    } finally {
      busy.value = false;
      running.value = false;
      stopRequested = false;
      await releaseWakeLock();
    }
  }

  function stopContinuous(): void {
    stopRequested = true;
    running.value = false;
  }

  function togglePopout(): void {
    if (popout.popoutOpen.value) {
      popout.closePopout();
      showToast('已关闭副屏色块窗口', 'info', 2000);
    } else {
      const ok = popout.openPopout(patchHex.value, seqVm.settings.patchSize);
      if (ok) {
        showToast('已弹出副屏色块窗口，拖至副屏并双击全屏即可测色', 'success', 3200);
      } else {
        showToast('弹窗被浏览器拦截，请允许本站弹出窗口后重试', 'warn', 4500);
      }
    }
  }

  return {
    running,
    busy,
    targetLuminance,
    targetColorSpace,
    patchHex,
    intervalMs,
    reading,
    sampleCount,
    targetSpace,
    popoutOpen: popout.popoutOpen,
    presets: LIVE_PATCH_PRESETS,
    measureOnce,
    startContinuous,
    stopContinuous,
    togglePopout,
  };
}
