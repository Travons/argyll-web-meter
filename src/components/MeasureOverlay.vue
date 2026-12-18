<script setup lang="ts">
import { computed, ref } from 'vue';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';
import { useSequenceViewModel } from '@/viewmodels/useSequenceViewModel';

const measVm = useMeasurementViewModel();
const seqVm = useSequenceViewModel();
const overlayEl = ref<HTMLElement | null>(null);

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
        <div style="display:flex;gap:8px;">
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
      <div
        id="measure-patch-box"
        class="measure-patch-box"
        :class="{ 'fullscreen-patch': seqVm.settings.patchSize === 'full' }"
        :style="patchStyle"
      >
        <div v-if="!measVm.measuring.value" id="reticle-guide" class="reticle-guide">
          <strong style="margin-bottom:4px;">仪器放置区</strong>
          <span>对齐屏幕中央后<br />点击下方开始</span>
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
      <div style="display:flex;gap:10px;">
        <button
          v-if="!measVm.measuring.value"
          id="btn-meas-go"
          class="btn btn-blue"
          @click="measVm.runSequence(false)"
        >
          确认已放置仪器，开始逐块测量
        </button>
      </div>
    </div>
  </div>
</template>
