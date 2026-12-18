<script setup lang="ts">
import { computed } from 'vue';
import { wavelengthToCss } from '@/models/colorScience';
import type { MeasurementReport } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();

const W = 440;
const H = 280;
const pad = { top: 20, right: 20, bottom: 42, left: 48 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;
const wlTicks = [400, 450, 500, 550, 600, 650, 700];

const targetPatch = computed(
  () =>
    props.report.patches.find(
      (p) => p.rgb[0] === 255 && p.rgb[1] === 255 && p.rgb[2] === 255 && p.measured.spectrum
    ) ||
    props.report.patches.find((p) => (p.measured.spectrum?.values?.length ?? 0) > 0) ||
    null
);

const chartData = computed(() => {
  const patch = targetPatch.value;
  if (!patch || !patch.measured.spectrum) return null;
  const sp = patch.measured.spectrum;
  const vals = sp.values;
  const n = vals.length;
  const maxV = Math.max(...vals, 1e-6) * 1.1;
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

  return {
    patchName: patch.name,
    toX,
    slices,
    polyline: linePts.join(' '),
  };
});
</script>

<template>
  <div v-if="!chartData" class="chart-empty">
    当前仪器为三刺激值色度计（如 i1Display Pro），无光谱功率分布数据。使用 i1Pro / ColorMunki / JETI 光谱仪即可自动绘制 380–730nm 光谱曲线。
  </div>
  <div v-else>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="白场光谱功率分布曲线">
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
