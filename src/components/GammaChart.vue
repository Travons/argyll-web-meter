<script setup lang="ts">
import { computed } from 'vue';
import { eotf } from '@/models/colorScience';
import type { MeasurementReport } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();

const W = 440;
const H = 280;
const pad = { top: 20, right: 24, bottom: 42, left: 50 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;

const toX = (v: number) => pad.left + v * plotW;
const toY = (yNorm: number) => pad.top + (1 - Math.max(0, Math.min(1, yNorm))) * plotH;
const gridFracs = [0, 0.2, 0.4, 0.6, 0.8, 1];

const grays = computed(() =>
  props.report.patches
    .filter((p) => p.rgb[0] === p.rgb[1] && p.rgb[1] === p.rgb[2])
    .sort((a, b) => a.rgb[0] - b.rgb[0])
);

const refPoints = computed(() => {
  const pts: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const u = i / 40;
    pts.push(`${toX(u).toFixed(1)},${toY(eotf(u, props.report.settings.gammaMode)).toFixed(1)}`);
  }
  return pts.join(' ');
});

const measPoints = computed(() => {
  const peakY = props.report.peakLuminance || Math.max(...grays.value.map((g) => g.measured.Y), 1);
  const blackY = props.report.blackLuminance || 0;
  return grays.value.map((g) => {
    const u = g.rgb[0] / 255;
    const norm = Math.max(0, Math.min(1, (g.measured.Y - blackY) / Math.max(0.01, peakY - blackY)));
    return {
      x: toX(u),
      y: toY(norm),
      name: g.name,
      Y: g.measured.Y,
      norm,
    };
  });
});

const measPath = computed(() =>
  measPoints.value.length > 0
    ? 'M ' + measPoints.value.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ')
    : ''
);
</script>

<template>
  <div v-if="grays.length < 3" class="chart-empty">
    当前序列包含的灰阶色块少于 3 个，无法绘制 Gamma 追踪曲线。
  </div>
  <div v-else>
    <svg :viewBox="`0 0 ${W} ${H}`" class="chart-svg" role="img" aria-label="灰阶 EOTF 响应曲线">
      <g v-for="frac in gridFracs" :key="frac">
        <line :x1="toX(frac)" :y1="pad.top" :x2="toX(frac)" :y2="H - pad.bottom" stroke="#e7e5e4" stroke-width="1" />
        <text :x="toX(frac)" :y="H - pad.bottom + 16" text-anchor="middle" font-size="10" fill="#78716c">{{ Math.round(frac * 100) }}%</text>
        <line :x1="pad.left" :y1="toY(frac)" :x2="W - pad.right" :y2="toY(frac)" stroke="#e7e5e4" stroke-width="1" />
        <text :x="pad.left - 8" :y="toY(frac) + 3" text-anchor="end" font-size="10" fill="#78716c">{{ Math.round(frac * 100) }}%</text>
      </g>

      <polyline :points="refPoints" fill="none" stroke="#94a3b8" stroke-width="1.8" stroke-dasharray="5,4" />
      <path :d="measPath" fill="none" stroke="#0f172a" stroke-width="2.2" />

      <circle
        v-for="(p, i) in measPoints"
        :key="i"
        :cx="p.x"
        :cy="p.y"
        r="3.5"
        fill="#0f172a"
        stroke="#fff"
        stroke-width="1.2"
      >
        <title>{{ p.name }}: {{ p.Y.toFixed(2) }} cd/m² ({{ (p.norm * 100).toFixed(1) }}%)</title>
      </circle>

      <text :x="pad.left + plotW / 2" :y="H - 6" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">输入灰阶信号 (%)</text>
      <text
        x="14"
        :y="pad.top + plotH / 2"
        text-anchor="middle"
        font-size="11"
        fill="#57534e"
        font-weight="500"
        :transform="`rotate(-90 14 ${pad.top + plotH / 2})`"
      >
        归一化亮度 (%)
      </text>
    </svg>
    <div class="chart-legend">
      <span><i class="swatch-line" style="background:#0f172a" />实测亮度响应</span>
      <span>
        <i class="swatch-line dashed" style="border-color:#94a3b8" />
        目标曲线 ({{ report.settings.gammaMode === 'srgb' ? 'sRGB' : `Gamma ${report.settings.gammaMode}` }})
      </span>
    </div>
  </div>
</template>
