<script setup lang="ts">
import { computed } from 'vue';
import type { MeasurementReport } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();

const W = 440;
const H = 240;
const pad = { top: 18, right: 20, bottom: 38, left: 48 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;

const yMin = 85;
const yMax = 115;

const toX = (levelPct: number) => pad.left + (Math.max(0, Math.min(100, levelPct)) / 100) * plotW;
const toY = (pct: number) => {
  const clamped = Math.max(yMin, Math.min(yMax, pct));
  return pad.top + (1 - (clamped - yMin) / (yMax - yMin)) * plotH;
};

const xTicks = [0, 20, 40, 60, 80, 100];
const yTicks = [85, 90, 95, 100, 105, 110, 115];

const points = computed(() => props.report.rgbBalance || []);

const rPath = computed(() =>
  points.value.map((p) => `${toX(p.levelPct).toFixed(1)},${toY(p.rPct).toFixed(1)}`).join(' ')
);
const gPath = computed(() =>
  points.value.map((p) => `${toX(p.levelPct).toFixed(1)},${toY(p.gPct).toFixed(1)}`).join(' ')
);
const bPath = computed(() =>
  points.value.map((p) => `${toX(p.levelPct).toFixed(1)},${toY(p.bPct).toFixed(1)}`).join(' ')
);
</script>

<template>
  <div v-if="points.length < 2" class="chart-empty">
    当前序列包含的有效灰阶色块不足，无法绘制灰阶 RGB 通道平衡曲线。
  </div>
  <div v-else>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="灰阶 RGB 通道平衡曲线">
      <!-- Vertical grid -->
      <g v-for="xt in xTicks" :key="`x-${xt}`">
        <line :x1="toX(xt)" :y1="pad.top" :x2="toX(xt)" :y2="H - pad.bottom" stroke="#e7e5e4" stroke-width="1" />
        <text :x="toX(xt)" :y="H - pad.bottom + 15" text-anchor="middle" font-size="10" fill="#78716c">{{ xt }}%</text>
      </g>

      <!-- Horizontal grid -->
      <g v-for="yt in yTicks" :key="`y-${yt}`">
        <line
          :x1="pad.left"
          :y1="toY(yt)"
          :x2="W - pad.right"
          :y2="toY(yt)"
          :stroke="yt === 100 ? '#64748b' : '#e7e5e4'"
          :stroke-width="yt === 100 ? 1.3 : 1"
          :stroke-dasharray="yt === 100 ? '4,3' : undefined"
        />
        <text :x="pad.left - 7" :y="toY(yt) + 3" text-anchor="end" font-size="10" :fill="yt === 100 ? '#334155' : '#78716c'">
          {{ yt }}%
        </text>
      </g>

      <!-- RGB Polylines -->
      <polyline :points="rPath" fill="none" stroke="#dc2626" stroke-width="2" />
      <polyline :points="gPath" fill="none" stroke="#16a34a" stroke-width="2" />
      <polyline :points="bPath" fill="none" stroke="#2563eb" stroke-width="2" />

      <!-- Data markers -->
      <g v-for="(p, i) in points" :key="i">
        <circle :cx="toX(p.levelPct)" :cy="toY(p.rPct)" r="2.8" fill="#dc2626">
          <title>{{ p.name }} ({{ p.levelPct }}%) — R: {{ p.rPct.toFixed(1) }}%</title>
        </circle>
        <circle :cx="toX(p.levelPct)" :cy="toY(p.gPct)" r="2.8" fill="#16a34a">
          <title>{{ p.name }} ({{ p.levelPct }}%) — G: {{ p.gPct.toFixed(1) }}%</title>
        </circle>
        <circle :cx="toX(p.levelPct)" :cy="toY(p.bPct)" r="2.8" fill="#2563eb">
          <title>{{ p.name }} ({{ p.levelPct }}%) — B: {{ p.bPct.toFixed(1) }}%</title>
        </circle>
      </g>

      <text :x="pad.left + plotW / 2" :y="H - 5" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">
        灰阶信号电平 (%)
      </text>
      <text
        x="13"
        :y="pad.top + plotH / 2"
        text-anchor="middle"
        font-size="11"
        fill="#57534e"
        font-weight="500"
        :transform="`rotate(-90 13 ${pad.top + plotH / 2})`"
      >
        RGB 相对增益 (%)
      </text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-line" style="background:#dc2626" />R 通道</span>
      <span><i class="swatch-line" style="background:#16a34a" />G 通道</span>
      <span><i class="swatch-line" style="background:#2563eb" />B 通道</span>
      <span><i class="swatch-line dashed" style="border-color:#64748b" />100% 理想平衡</span>
    </div>
  </div>
</template>
