<script setup lang="ts">
import { computed } from 'vue';
import type { MeasurementReport } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();

const W = 880;
const H = 220;
const pad = { top: 20, right: 20, bottom: 38, left: 44 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;

const maxDE = computed(() =>
  Math.max(4, Math.ceil(Math.max(...props.report.patches.map((p) => p.dE2000), 1) * 1.15))
);

const toY = (v: number) => pad.top + (1 - Math.min(maxDE.value, v) / maxDE.value) * plotH;

const ticks = computed(() => [0, 1, 2, 3, maxDE.value]);

const bars = computed(() => {
  const patches = props.report.patches;
  const barGap = Math.max(2, Math.min(8, (plotW / Math.max(1, patches.length)) * 0.2));
  const barW = Math.max(4, (plotW - barGap * patches.length) / Math.max(1, patches.length));
  return patches.map((p, i) => {
    const x = pad.left + i * (barW + barGap) + barGap / 2;
    const y = toY(p.dE2000);
    const h = Math.max(1, H - pad.bottom - y);
    const color = p.dE2000 <= 1.5 ? '#15803d' : p.dE2000 <= 3.0 ? '#d97706' : '#dc2626';
    return {
      idx: i + 1,
      name: p.name,
      hex: p.hex,
      dE2000: p.dE2000,
      x,
      y,
      w: barW,
      h,
      color,
    };
  });
});
</script>

<template>
  <div>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="各色块 ΔE2000 色差分布">
      <g v-for="v in ticks" :key="v">
        <line
          :x1="pad.left"
          :y1="toY(v)"
          :x2="W - pad.right"
          :y2="toY(v)"
          :stroke="v === 2 ? '#d97706' : '#e7e5e4'"
          stroke-width="1"
          :stroke-dasharray="v === 2 ? '4,3' : undefined"
        />
        <text
          :x="pad.left - 8"
          :y="toY(v) + 3"
          text-anchor="end"
          font-size="10"
          :fill="v === 2 ? '#b45309' : '#78716c'"
        >
          {{ v.toFixed(0) }}
        </text>
      </g>

      <g v-for="b in bars" :key="b.idx">
        <rect :x="b.x" :y="b.y" :width="b.w" :height="b.h" rx="2" :fill="b.color">
          <title>#{{ b.idx }} {{ b.name }}: ΔE2000 = {{ b.dE2000.toFixed(2) }}</title>
        </rect>
        <rect
          :x="b.x"
          :y="H - pad.bottom + 5"
          :width="b.w"
          height="10"
          rx="1.5"
          :fill="b.hex"
          stroke="#d6d3d1"
          stroke-width="0.6"
        />
      </g>

      <text
        x="14"
        :y="pad.top + plotH / 2"
        text-anchor="middle"
        font-size="11"
        fill="#57534e"
        font-weight="500"
        :transform="`rotate(-90 14 ${pad.top + plotH / 2})`"
      >
        ΔE2000
      </text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-dot" style="background:#15803d" />优秀 (≤ 1.5)</span>
      <span><i class="swatch-dot" style="background:#d97706" />合格 (1.5 – 3.0)</span>
      <span><i class="swatch-dot" style="background:#dc2626" />偏高 (&gt; 3.0)</span>
    </div>
  </div>
</template>
