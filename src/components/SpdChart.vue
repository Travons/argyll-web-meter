<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { wavelengthToCss } from '@/models/colorScience';
import type { MeasurementReport } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();

const W = 440;
const H = 280;
const pad = { top: 26, right: 20, bottom: 42, left: 48 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;
const wlTicks = [400, 450, 500, 550, 600, 650, 700];

const spectralPatches = computed(() =>
  props.report.patches
    .map((p, idx) => ({ idx, patch: p }))
    .filter((item) => (item.patch.measured.spectrum?.values?.length ?? 0) > 0)
);

const selectedPatchIdx = ref<number>(-1);

watch(
  () => props.report.id,
  () => {
    const white = spectralPatches.value.find(
      (item) =>
        item.patch.rgb[0] === 255 &&
        item.patch.rgb[1] === 255 &&
        item.patch.rgb[2] === 255
    );
    selectedPatchIdx.value = white ? white.idx : (spectralPatches.value[0]?.idx ?? -1);
  },
  { immediate: true }
);

const targetPatch = computed(() => {
  const found = spectralPatches.value.find((item) => item.idx === selectedPatchIdx.value);
  return found?.patch ?? spectralPatches.value[0]?.patch ?? null;
});

const chartData = computed(() => {
  const patch = targetPatch.value;
  if (!patch || !patch.measured.spectrum) return null;
  const sp = patch.measured.spectrum;
  const vals = sp.values;
  const n = vals.length;
  const rawMax = Math.max(...vals, 1e-6);
  const maxV = rawMax * 1.15;
  const step = n > 1 ? (sp.wlLong - sp.wlShort) / (n - 1) : 10;
  const toX = (wl: number) =>
    pad.left + ((wl - sp.wlShort) / Math.max(1, sp.wlLong - sp.wlShort)) * plotW;
  const toY = (v: number) => pad.top + (1 - Math.max(0, v) / maxV) * plotH;

  const slices: Array<{ points: string; fill: string }> = [];
  const linePts: string[] = [];
  const base = H - pad.bottom;

  for (let i = 0; i < n; i++) {
    const wl = sp.wlShort + i * step;
    const x = toX(wl);
    const y = toY(vals[i]);
    linePts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    if (i < n - 1) {
      const x2 = toX(wl + step);
      const y2 = toY(vals[i + 1]);
      slices.push({
        points: `${x.toFixed(1)},${base} ${x.toFixed(1)},${y.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${base}`,
        fill: wavelengthToCss(wl),
      });
    }
  }

  // Detect up to 3 prominent local spectral peaks (>= 25% of max, separated by >= 30nm)
  const candidates: Array<{ wl: number; val: number; x: number; y: number; color: string }> = [];
  for (let i = 1; i < n - 1; i++) {
    if (vals[i] >= vals[i - 1] && vals[i] >= vals[i + 1] && vals[i] >= rawMax * 0.25) {
      const wl = Math.round(sp.wlShort + i * step);
      candidates.push({
        wl,
        val: vals[i],
        x: toX(wl),
        y: toY(vals[i]),
        color: wavelengthToCss(wl),
      });
    }
  }
  candidates.sort((a, b) => b.val - a.val);
  const peaks: typeof candidates = [];
  for (const c of candidates) {
    if (peaks.every((p) => Math.abs(p.wl - c.wl) >= 30)) {
      peaks.push(c);
      if (peaks.length >= 3) break;
    }
  }
  peaks.sort((a, b) => a.wl - b.wl);

  return {
    patchName: patch.name,
    toX,
    slices,
    polyline: linePts.join(' '),
    peaks,
  };
});
</script>

<template>
  <div v-if="!chartData" class="chart-empty">
    当前仪器为三刺激值色度计（如 i1Display Pro），无光谱功率分布数据。使用 i1Pro / ColorMunki / JETI 光谱仪即可自动绘制 380–730nm 光谱曲线。
  </div>
  <div v-else>
    <div class="spd-toolbar no-print">
      <div class="spd-peaks">
        <span class="spd-peak-label">主峰波长：</span>
        <span
          v-for="pk in chartData.peaks"
          :key="pk.wl"
          class="spd-peak-pill mono"
        >
          <i class="coord-dot" :style="{ background: pk.color }" />{{ pk.wl }} nm
        </span>
      </div>
      <select
        v-if="spectralPatches.length > 1"
        v-model.number="selectedPatchIdx"
        class="select select-sm"
        style="width:auto;min-width:140px;"
        aria-label="选择光谱采样色块"
      >
        <option v-for="item in spectralPatches" :key="item.idx" :value="item.idx">
          #{{ item.idx + 1 }} {{ item.patch.name }}
        </option>
      </select>
    </div>

    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="光谱功率分布曲线">
      <g v-for="wl in wlTicks" :key="wl">
        <line :x1="chartData.toX(wl)" :y1="pad.top" :x2="chartData.toX(wl)" :y2="H - pad.bottom" stroke="#e7e5e4" stroke-width="1" />
        <text :x="chartData.toX(wl)" :y="H - pad.bottom + 16" text-anchor="middle" font-size="10" fill="#78716c">{{ wl }}</text>
      </g>

      <polygon
        v-for="(s, idx) in chartData.slices"
        :key="idx"
        :points="s.points"
        :fill="s.fill"
        opacity="0.28"
      />
      <polyline :points="chartData.polyline" fill="none" stroke="#0f172a" stroke-width="2" />

      <!-- Peak wavelength annotations -->
      <g v-for="pk in chartData.peaks" :key="`pk-${pk.wl}`">
        <circle :cx="pk.x" :cy="pk.y" r="3.2" fill="#0f172a" stroke="#ffffff" stroke-width="1.2" />
        <text
          :x="pk.x"
          :y="Math.max(12, pk.y - 8)"
          text-anchor="middle"
          font-size="10"
          font-weight="600"
          fill="#18181b"
          class="mono"
        >
          {{ pk.wl }}nm
        </text>
      </g>

      <text :x="pad.left + plotW / 2" :y="H - 6" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">
        波长 λ (nm) · 采样点: {{ chartData.patchName }}
      </text>
      <text
        x="14"
        :y="pad.top + plotH / 2"
        text-anchor="middle"
        font-size="11"
        fill="#57534e"
        font-weight="500"
        :transform="`rotate(-90 14 ${pad.top + plotH / 2})`"
      >
        相对辐射能量
      </text>
    </svg>
  </div>
</template>
