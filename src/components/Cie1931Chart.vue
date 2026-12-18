<script setup lang="ts">
import { computed, ref } from 'vue';
import { COLOR_SPACES, xyToUv } from '@/models/colorScience';
import type { MeasurementReport, XyPoint } from '@/models/types';

const props = defineProps<{ report: MeasurementReport }>();
const chartMode = ref<'xy' | 'uv'>('xy');

const SPECTRAL_LOCUS: XyPoint[] = [
  [0.1741, 0.0050], [0.1740, 0.0050], [0.1738, 0.0049], [0.1733, 0.0048],
  [0.1726, 0.0048], [0.1714, 0.0051], [0.1689, 0.0069], [0.1644, 0.0109],
  [0.1566, 0.0177], [0.1440, 0.0297], [0.1241, 0.0578], [0.0913, 0.1327],
  [0.0454, 0.2950], [0.0082, 0.5384], [0.0139, 0.7502], [0.0743, 0.8338],
  [0.1547, 0.8059], [0.2296, 0.7543], [0.3016, 0.6923], [0.3731, 0.6245],
  [0.4441, 0.5547], [0.5125, 0.4866], [0.5752, 0.4242], [0.6270, 0.3725],
  [0.6658, 0.3340], [0.6915, 0.3083], [0.7079, 0.2920], [0.7190, 0.2809],
  [0.7260, 0.2740], [0.7300, 0.2700], [0.7347, 0.2653],
];

const W = 440;
const H = 440;
const pad = { top: 20, right: 24, bottom: 44, left: 48 };
const plotW = W - pad.left - pad.right;
const plotH = H - pad.top - pad.bottom;

const xMax = computed(() => (chartMode.value === 'xy' ? 0.8 : 0.7));
const yMax = computed(() => (chartMode.value === 'xy' ? 0.9 : 0.6));

const xTicks = computed(() =>
  chartMode.value === 'xy'
    ? [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]
    : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7]
);
const yTicks = computed(() =>
  chartMode.value === 'xy'
    ? [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9]
    : [0, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6]
);

function mapCoord(pt: XyPoint): [number, number] {
  if (chartMode.value === 'uv') {
    const uv = xyToUv(pt[0], pt[1]);
    return [uv.u, uv.v];
  }
  return pt;
}

const toX = (v: number) => pad.left + (v / xMax.value) * plotW;
const toY = (v: number) => pad.top + (1 - v / yMax.value) * plotH;

const ptX = (pt: XyPoint) => toX(mapCoord(pt)[0]);
const ptY = (pt: XyPoint) => toY(mapCoord(pt)[1]);

const locusPath = computed(
  () =>
    'M ' +
    SPECTRAL_LOCUS.map((p) => `${ptX(p).toFixed(1)},${ptY(p).toFixed(1)}`).join(' L ') +
    ' Z'
);

const triPath = (p: { r: XyPoint; g: XyPoint; b: XyPoint }) =>
  `M ${ptX(p.r).toFixed(1)},${ptY(p.r).toFixed(1)} ` +
  `L ${ptX(p.g).toFixed(1)},${ptY(p.g).toFixed(1)} ` +
  `L ${ptX(p.b).toFixed(1)},${ptY(p.b).toFixed(1)} Z`;

const srgbPath = computed(() => triPath(COLOR_SPACES.srgb.primaries));
const p3Path = computed(() => triPath(COLOR_SPACES.p3.primaries));

const extraTargetSpace = computed(() => {
  const id = props.report.settings.colorSpace;
  if (id === 'adobeRgb') {
    return { name: 'Adobe RGB', color: '#7c3aed', path: triPath(COLOR_SPACES.adobeRgb.primaries) };
  }
  if (id === 'rec2020') {
    return { name: 'Rec.2020', color: '#0891b2', path: triPath(COLOR_SPACES.rec2020.primaries) };
  }
  return null;
});

const measuredTriPath = computed(() =>
  props.report.measuredPrimaries ? triPath(props.report.measuredPrimaries) : ''
);

const sampleDots = computed(() =>
  props.report.patches
    .filter((p) => p.measured.Y > 0.5)
    .map((p, i) => {
      const [cxVal, cyVal] = mapCoord([p.measuredXyY.x, p.measuredXyY.y]);
      return {
        key: `${i}-${p.name}`,
        cx: toX(cxVal),
        cy: toY(cyVal),
        hex: p.hex,
        title: `${p.name}: (${cxVal.toFixed(4)}, ${cyVal.toFixed(4)}) ΔE=${p.dE2000.toFixed(2)}`,
      };
    })
);

const d65Pos = computed(() => ({
  x: ptX([0.3127, 0.3290]),
  y: ptY([0.3127, 0.3290]),
}));

const wpPos = computed(() =>
  props.report.whitePoint
    ? {
        x: ptX([props.report.whitePoint.x, props.report.whitePoint.y]),
        y: ptY([props.report.whitePoint.x, props.report.whitePoint.y]),
      }
    : null
);
</script>

<template>
  <div>
    <div class="chart-mode-bar no-print">
      <button
        type="button"
        class="chart-mode-btn"
        :class="{ active: chartMode === 'xy' }"
        @click="chartMode = 'xy'"
      >
        CIE 1931 xy
      </button>
      <button
        type="button"
        class="chart-mode-btn"
        :class="{ active: chartMode === 'uv' }"
        @click="chartMode = 'uv'"
      >
        CIE 1976 u'v'
      </button>
    </div>

    <svg
      :viewBox="`0 0 ${W} ${H}`"
      class="chart-svg"
      role="img"
      :aria-label="chartMode === 'xy' ? 'CIE 1931 xy 色度图' : 'CIE 1976 u\'v\' 均匀色度图'"
    >
      <defs>
        <linearGradient id="cieGrad" x1="0%" y1="100%" x2="80%" y2="0%">
          <stop offset="0%" stop-color="#3b82f6" stop-opacity="0.16" />
          <stop offset="48%" stop-color="#22c55e" stop-opacity="0.14" />
          <stop offset="100%" stop-color="#ef4444" stop-opacity="0.16" />
        </linearGradient>
      </defs>

      <g v-for="x in xTicks" :key="`gx-${x}`">
        <line :x1="toX(x)" :y1="pad.top" :x2="toX(x)" :y2="H - pad.bottom" stroke="#e7e5e4" stroke-width="1" />
        <text :x="toX(x)" :y="H - pad.bottom + 16" text-anchor="middle" font-size="10" fill="#78716c">{{ x.toFixed(1) }}</text>
      </g>
      <g v-for="y in yTicks" :key="`gy-${y}`">
        <line :x1="pad.left" :y1="toY(y)" :x2="W - pad.right" :y2="toY(y)" stroke="#e7e5e4" stroke-width="1" />
        <text :x="pad.left - 8" :y="toY(y) + 3" text-anchor="end" font-size="10" fill="#78716c">{{ y.toFixed(1) }}</text>
      </g>

      <path :d="locusPath" fill="url(#cieGrad)" stroke="#a8a29e" stroke-width="1.5" />
      <path
        v-if="extraTargetSpace"
        :d="extraTargetSpace.path"
        fill="none"
        :stroke="extraTargetSpace.color"
        stroke-width="1.7"
        stroke-dasharray="6,3"
      />
      <path :d="p3Path" fill="none" stroke="#d97706" stroke-width="1.5" stroke-dasharray="5,4" />
      <path :d="srgbPath" fill="none" stroke="#2563eb" stroke-width="1.5" stroke-dasharray="3,3" />

      <g v-if="report.measuredPrimaries">
        <path :d="measuredTriPath" fill="rgba(15, 23, 42, 0.08)" stroke="#0f172a" stroke-width="2" />
        <circle :cx="ptX(report.measuredPrimaries.r)" :cy="ptY(report.measuredPrimaries.r)" r="4.5" fill="#dc2626" stroke="#fff" stroke-width="1.5" />
        <circle :cx="ptX(report.measuredPrimaries.g)" :cy="ptY(report.measuredPrimaries.g)" r="4.5" fill="#16a34a" stroke="#fff" stroke-width="1.5" />
        <circle :cx="ptX(report.measuredPrimaries.b)" :cy="ptY(report.measuredPrimaries.b)" r="4.5" fill="#2563eb" stroke="#fff" stroke-width="1.5" />
      </g>

      <circle
        v-for="dot in sampleDots"
        :key="dot.key"
        :cx="dot.cx"
        :cy="dot.cy"
        r="3"
        :fill="dot.hex"
        stroke="#1c1917"
        stroke-width="0.9"
        opacity="0.9"
      >
        <title>{{ dot.title }}</title>
      </circle>

      <g stroke="#57534e" stroke-width="1.2">
        <line :x1="d65Pos.x - 6" :y1="d65Pos.y" :x2="d65Pos.x + 6" :y2="d65Pos.y" />
        <line :x1="d65Pos.x" :y1="d65Pos.y - 6" :x2="d65Pos.x" :y2="d65Pos.y + 6" />
      </g>

      <circle
        v-if="wpPos && report.whitePoint"
        :cx="wpPos.x"
        :cy="wpPos.y"
        r="5"
        fill="#ffffff"
        stroke="#0f172a"
        stroke-width="2"
      >
        <title>实测白点: ({{ report.whitePoint.x.toFixed(4) }}, {{ report.whitePoint.y.toFixed(4) }})</title>
      </circle>

      <text :x="pad.left + plotW / 2" :y="H - 6" text-anchor="middle" font-size="11" fill="#57534e" font-weight="500">
        {{ chartMode === 'xy' ? 'CIE x' : "CIE u'" }}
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
        {{ chartMode === 'xy' ? 'CIE y' : "CIE v'" }}
      </text>
    </svg>

    <div class="chart-legend">
      <span><i class="swatch-line" style="background:#0f172a" />实测色域</span>
      <span><i class="swatch-line dashed" style="border-color:#2563eb" />sRGB</span>
      <span><i class="swatch-line dashed" style="border-color:#d97706" />DCI-P3</span>
      <span v-if="extraTargetSpace">
        <i class="swatch-line dashed" :style="{ borderColor: extraTargetSpace.color }" />{{ extraTargetSpace.name }}
      </span>
      <span><i class="swatch-dot" style="background:#fff;border:2px solid #0f172a" />实测白点</span>
    </div>
  </div>
</template>
