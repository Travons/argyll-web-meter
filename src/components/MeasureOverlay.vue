<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';
import { useSequenceViewModel } from '@/viewmodels/useSequenceViewModel';

const instVm = useInstrumentViewModel();
const measVm = useMeasurementViewModel();
const seqVm = useSequenceViewModel();
const overlayEl = ref<HTMLElement | null>(null);

const needsDarkCal = computed(() => Boolean(instVm.instrumentInfo.value?.needsCalibration));

const patchStyle = computed(() => {
  const base: Record<string, string> = {
    backgroundColor: measVm.currentPatchHex.value,
  };
  if (seqVm.settings.patchSize !== 'full') {
    const px = `${seqVm.settings.patchSize}px`;
    base.width = px;
    base.height = px;
  }
  return base;
});

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    overlayEl.value?.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
}

function onKeydown(e: KeyboardEvent) {
  if (!measVm.overlayOpen.value) return;
  if (e.code === 'Space' && measVm.measuring.value && measVm.countdownSec.value === 0) {
    e.preventDefault();
    measVm.togglePause();
  } else if (e.key === 'Escape') {
    measVm.closeOverlay();
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown));
onUnmounted(() => window.removeEventListener('keydown', onKeydown));
</script>

<template>
  <div
    v-if="measVm.overlayOpen.value"
    ref="overlayEl"
    id="measure-overlay"
    class="measure-overlay"
    role="dialog"
    aria-modal="true"
    aria-label="自动测量窗口"
  >
    <div>
      <div class="measure-top-bar">
        <div style="display:flex;align-items:center;gap:12px;">
          <strong id="meas-status-title">{{ measVm.statusTitle.value }}</strong>
          <span id="meas-progress-text" class="mono" style="color:#a1a1aa;font-size:12px;">
            {{ measVm.currentIndex.value }} / {{ measVm.totalCount.value }}
          </span>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button
            id="btn-meas-popout"
            class="btn btn-sm"
            :style="
              measVm.popoutOpen.value
                ? 'background:#14532d;border-color:#16a34a;color:#dcfce7;'
                : 'background:#27272a;border-color:#3f3f46;color:#fff;'
            "
            @click="measVm.togglePopout()"
          >
            {{ measVm.popoutOpen.value ? '✓ 副屏窗口已联动' : '弹出副屏窗口' }}
          </button>
          <button
            id="btn-meas-fullscreen"
            class="btn btn-sm"
            style="background:#27272a;border-color:#3f3f46;color:#fff;"
            @click="toggleFullscreen"
          >
            切换全屏
          </button>
          <button
            id="btn-meas-abort"
            class="btn btn-sm"
            style="background:#7f1d1d;border-color:#991b1b;color:#fff;"
            @click="measVm.closeOverlay()"
          >
            停止测量
          </button>
        </div>
      </div>
      <div class="progress-track">
        <div class="progress-fill" :style="{ width: `${measVm.progressPct.value}%` }" />
      </div>
    </div>

    <div class="measure-stage">
      <!-- Dark Calibration Guard Banner -->
      <div
        v-if="!measVm.measuring.value && needsDarkCal"
        id="dark-cal-guard"
        class="dark-cal-guard"
      >
        <div class="dark-cal-guard-text">
          <strong>建议先执行暗电流 / 零点校准</strong>
          <span>
            当前仪器（{{ instVm.instrumentInfo.value?.name }}）尚未完成暗校准，直接测量可能影响暗部与白点精度。请盖好遮光盖或将仪器放回校准底座后点击校准。
          </span>
        </div>
        <button
          id="btn-overlay-dark-cal"
          class="btn btn-sm btn-amber"
          :disabled="instVm.isCalibrating.value"
          @click="instVm.calibrateDark()"
        >
          {{ instVm.isCalibrating.value ? '正在暗校准...' : '立即执行暗校准' }}
        </button>
      </div>

      <div
        id="measure-patch-box"
        class="measure-patch-box"
        :class="{ 'fullscreen-patch': seqVm.settings.patchSize === 'full' }"
        :style="patchStyle"
      >
        <!-- Pre-start Reticle -->
        <div v-if="!measVm.measuring.value" id="reticle-guide" class="reticle-guide">
          <strong style="margin-bottom:4px;">仪器放置区</strong>
          <span>对齐屏幕中央后<br />点击下方开始</span>
        </div>

        <!-- 3-Second Countdown Ring -->
        <div v-else-if="measVm.countdownSec.value > 0" id="countdown-ring" class="countdown-ring">
          <div class="countdown-num mono">{{ measVm.countdownSec.value }}</div>
          <span>请保持仪器紧贴屏幕</span>
        </div>

        <!-- Paused Indicator -->
        <div v-else-if="measVm.paused.value" id="paused-badge" class="paused-badge">
          <strong>已暂停测量</strong>
          <span>可重新对齐仪器，或点击下方「重测当前色块」/「继续测量」</span>
        </div>
      </div>
    </div>

    <div class="measure-bottom-bar">
      <div class="live-telemetry">
        <span>当前色块：<strong>{{ measVm.liveTelemetry.patchName }}</strong></span>
        <span>RGB：<strong>{{ measVm.liveTelemetry.rgbText }}</strong></span>
        <span>亮度 Y：<strong>{{ measVm.liveTelemetry.lumaText }}</strong></span>
        <span>CIE xy：<strong>{{ measVm.liveTelemetry.xyText }}</strong></span>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button
          v-if="!measVm.measuring.value"
          id="btn-meas-go"
          class="btn btn-blue"
          :disabled="instVm.isCalibrating.value"
          @click="measVm.runSequence(false)"
        >
          {{ needsDarkCal ? '跳过暗校准，3 秒后开始测量' : '确认已放置仪器，3 秒后开始测量' }}
        </button>

        <button
          v-else-if="measVm.countdownSec.value > 0"
          id="btn-meas-skip-countdown"
          class="btn btn-sm"
          style="background:#27272a;border-color:#52525b;color:#fff;"
          @click="measVm.skipCountdown()"
        >
          跳过倒计时，立即开始
        </button>

        <template v-else>
          <button
            id="btn-meas-retry"
            class="btn btn-sm"
            style="background:#27272a;border-color:#52525b;color:#fff;"
            @click="measVm.retryCurrentPatch()"
          >
            ↻ 重测当前色块
          </button>
          <button
            id="btn-meas-pause"
            class="btn btn-sm"
            :class="measVm.paused.value ? 'btn-blue' : 'btn-amber'"
            @click="measVm.togglePause()"
          >
            {{ measVm.paused.value ? '▶ 继续测量 (Space)' : '⏸ 暂停测量 (Space)' }}
          </button>
        </template>
      </div>
    </div>
  </div>
</template>
