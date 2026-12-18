<script setup lang="ts">
import { computed, ref } from 'vue';
import Cie1931Chart from '@/components/Cie1931Chart.vue';
import DeltaEChart from '@/components/DeltaEChart.vue';
import GammaChart from '@/components/GammaChart.vue';
import RgbBalanceChart from '@/components/RgbBalanceChart.vue';
import SpdChart from '@/components/SpdChart.vue';
import { COLOR_SPACES, xyzToUv } from '@/models/colorScience';
import type { MeasurementReport } from '@/models/types';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';

const measVm = useMeasurementViewModel();

const sortMode = ref<'index' | 'de-desc' | 'de-asc'>('index');
const onlyHighDE = ref(false);

function deClass(de: number): string {
  return de <= 1.5 ? 'de-pass' : de <= 3.0 ? 'de-warn' : 'de-fail';
}

function formatHistoryOption(r: MeasurementReport): string {
  const time = new Date(r.timestamp).toLocaleString([], {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
  return `${time} · ${r.settings.displayName} · ΔE ${r.meanDE.toFixed(2)} (${r.instrument.name})`;
}

const otherHistoryReports = computed(() =>
  measVm.historyReports.value.filter((r) => r.id !== measVm.report.value?.id)
);

const whitePointUv = computed(() => {
  const r = measVm.report.value;
  if (!r) return null;
  const whitePatch = r.patches.find(
    (p) => p.rgb[0] === 255 && p.rgb[1] === 255 && p.rgb[2] === 255
  );
  if (!whitePatch) return null;
  return xyzToUv(whitePatch.measured.X, whitePatch.measured.Y, whitePatch.measured.Z);
});

const targetColorSpace = computed(() => {
  const r = measVm.report.value;
  return COLOR_SPACES[r?.settings.colorSpace || 'srgb'] ?? COLOR_SPACES.srgb;
});

const filteredPatches = computed(() => {
  const r = measVm.report.value;
  if (!r) return [];
  let rows = r.patches.map((patch, origIndex) => ({ patch, origIndex }));
  if (onlyHighDE.value) {
    rows = rows.filter((row) => row.patch.dE2000 > 2.0);
  }
  if (sortMode.value === 'de-desc') {
    rows = [...rows].sort((a, b) => b.patch.dE2000 - a.patch.dE2000);
  } else if (sortMode.value === 'de-asc') {
    rows = [...rows].sort((a, b) => a.patch.dE2000 - b.patch.dE2000);
  }
  return rows;
});

function formatSigned(val: number, digits = 2, suffix = ''): string {
  const sign = val > 0 ? '+' : '';
  return `${sign}${val.toFixed(digits)}${suffix}`;
}

function onSelectHistory(e: Event) {
  const id = (e.target as HTMLSelectElement).value;
  if (id) measVm.selectHistoryReport(id);
}

async function onImportReportJson(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  await measVm.importReportJson(file);
  input.value = '';
}
</script>

<template>
  <section id="view-report" class="view-section">
    <div class="section-head no-print">
      <div>
        <h2>色彩精度测量报告</h2>
        <p>完整评估色差 ΔE2000、白点色温、对比度、Gamma 追踪、灰阶 RGB 平衡、CIE 1931/1976 色域及光谱分布。</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <label id="btn-import-report-json" class="btn" style="cursor:pointer;">
          导入 JSON 报告
          <input type="file" accept=".json" style="display:none;" @change="onImportReportJson" />
        </label>
        <button id="btn-export-pdf" class="btn btn-primary" :disabled="!measVm.report.value" @click="measVm.printPdf()">
          打印 / 导出 PDF 报告
        </button>
        <button id="btn-export-ti3" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportTi3()">
          导出 CGATS .ti3
        </button>
        <button id="btn-export-csv" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportCsv()">
          导出 CSV
        </button>
        <button id="btn-export-json" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportJson()">
          导出 JSON
        </button>
      </div>
    </div>

    <!-- History & Comparison Bar -->
    <div v-if="measVm.historyReports.value.length > 0" class="history-bar panel no-print">
      <div class="history-group">
        <label for="select-history-report">历史报告 ({{ measVm.historyReports.value.length }}/10)</label>
        <select
          id="select-history-report"
          class="select"
          :value="measVm.report.value?.id || ''"
          @change="onSelectHistory"
        >
          <option v-for="item in measVm.historyReports.value" :key="item.id" :value="item.id">
            {{ formatHistoryOption(item) }}
          </option>
        </select>
        <button
          v-if="measVm.report.value"
          class="btn btn-sm btn-danger"
          type="button"
          title="删除当前历史记录"
          @click="measVm.deleteHistoryReport(measVm.report.value.id)"
        >
          删除
        </button>
      </div>

      <div v-if="otherHistoryReports.length > 0" class="history-group">
        <label for="select-compare-report">前后对比基准</label>
        <select id="select-compare-report" v-model="measVm.compareReportId.value" class="select">
          <option value="">不对比</option>
          <option v-for="item in otherHistoryReports" :key="item.id" :value="item.id">
            {{ formatHistoryOption(item) }}
          </option>
        </select>
      </div>
    </div>

    <!-- Before / After Comparison Summary -->
    <div v-if="measVm.report.value && measVm.compareReport.value" class="compare-strip panel">
      <div class="panel-title" style="margin-bottom:10px;">
        <span>
          前后测量对比（当前 vs 基准：{{ new Date(measVm.compareReport.value.timestamp).toLocaleString() }}）
        </span>
        <button class="btn btn-sm no-print" @click="measVm.compareReportId.value = ''">关闭对比</button>
      </div>
      <div class="compare-grid">
        <div class="compare-cell">
          <span class="compare-label">Mean ΔE2000 变化</span>
          <strong
            class="mono"
            :class="
              measVm.report.value.meanDE - measVm.compareReport.value.meanDE <= 0 ? 'diff-better' : 'diff-worse'
            "
          >
            {{ formatSigned(measVm.report.value.meanDE - measVm.compareReport.value.meanDE, 2) }}
          </strong>
          <small class="mono">基准 {{ measVm.compareReport.value.meanDE.toFixed(2) }}</small>
        </div>
        <div class="compare-cell">
          <span class="compare-label">Max ΔE2000 变化</span>
          <strong
            class="mono"
            :class="
              measVm.report.value.maxDE - measVm.compareReport.value.maxDE <= 0 ? 'diff-better' : 'diff-worse'
            "
          >
            {{ formatSigned(measVm.report.value.maxDE - measVm.compareReport.value.maxDE, 2) }}
          </strong>
          <small class="mono">基准 {{ measVm.compareReport.value.maxDE.toFixed(2) }}</small>
        </div>
        <div class="compare-cell">
          <span class="compare-label">白点色温 CCT 变化</span>
          <strong class="mono">
            {{
              measVm.report.value.cctInfo && measVm.compareReport.value.cctInfo
                ? formatSigned(measVm.report.value.cctInfo.cct - measVm.compareReport.value.cctInfo.cct, 0, ' K')
                : '—'
            }}
          </strong>
          <small class="mono">
            基准 {{ measVm.compareReport.value.cctInfo ? `${measVm.compareReport.value.cctInfo.cct} K` : '—' }}
          </small>
        </div>
        <div class="compare-cell">
          <span class="compare-label">峰值亮度变化</span>
          <strong class="mono">
            {{ formatSigned(measVm.report.value.peakLuminance - measVm.compareReport.value.peakLuminance, 1, ' nit') }}
          </strong>
          <small class="mono">基准 {{ measVm.compareReport.value.peakLuminance.toFixed(1) }} nit</small>
        </div>
        <div class="compare-cell">
          <span class="compare-label">sRGB 覆盖率变化</span>
          <strong class="mono">
            {{
              measVm.report.value.srgbGamut && measVm.compareReport.value.srgbGamut
                ? formatSigned(
                    measVm.report.value.srgbGamut.coveragePct - measVm.compareReport.value.srgbGamut.coveragePct,
                    1,
                    '%'
                  )
                : '—'
            }}
          </strong>
          <small class="mono">
            基准
            {{
              measVm.compareReport.value.srgbGamut
                ? `${measVm.compareReport.value.srgbGamut.coveragePct.toFixed(1)}%`
                : '—'
            }}
          </small>
        </div>
      </div>
    </div>

    <div v-if="!measVm.report.value" id="report-empty" class="panel" style="text-align:center;padding:64px 24px;">
      <h3 style="margin:0 0 8px;font-size:16px;">暂无测量报告</h3>
      <p style="margin:0 0 18px;color:var(--ink-secondary);">
        请先连接真实测色仪（或启动虚拟测色仪）并执行一次颜色序列测量。
      </p>
      <button id="btn-quick-demo" class="btn btn-primary" @click="measVm.runQuickDemo()">
        一键运行虚拟 i1Pro 3 Plus 演示报告
      </button>
    </div>

    <div v-else id="report-content">
      <!-- Executive Header -->
      <div class="report-header-card">
        <div>
          <div style="font-size:11px;letter-spacing:0.08em;text-transform:uppercase;color:var(--ink-muted);font-weight:600;">
            DISPLAY COLORIMETRY VERIFICATION REPORT
          </div>
          <h2 style="margin:4px 0 0;font-size:21px;">
            {{ measVm.report.value.settings.displayName }} · 色彩精度检测报告
          </h2>
          <div class="report-meta-grid">
            <span>
              测量仪器：<strong>{{ measVm.report.value.instrument.name }}</strong>
              (S/N: {{ measVm.report.value.instrument.serial }})
            </span>
            <span v-if="measVm.report.value.displayTypeLabel">
              面板校正：<strong>{{ measVm.report.value.displayTypeLabel }}</strong>
            </span>
            <span>
              目标标准：<strong>{{ measVm.report.value.settings.colorSpaceName }}</strong> ·
              {{ measVm.report.value.settings.gammaMode === 'srgb' ? 'sRGB EOTF' : `Gamma ${measVm.report.value.settings.gammaMode}` }}
            </span>
            <span>色块数量：<strong>{{ measVm.report.value.patches.length }}</strong></span>
            <span>时间：<strong>{{ new Date(measVm.report.value.timestamp).toLocaleString() }}</strong></span>
          </div>
        </div>
        <div class="verdict-badge" :class="measVm.verdictInfo.value.cls">
          {{ measVm.verdictInfo.value.label }}
        </div>
      </div>

      <!-- 6 KPIs -->
      <div class="kpi-strip">
        <div class="kpi-card">
          <div class="kpi-label">平均色差 Mean ΔE2000</div>
          <div class="kpi-value mono">{{ measVm.report.value.meanDE.toFixed(2) }}</div>
          <div class="kpi-sub">目标 ≤ 2.00</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">最大色差 Max ΔE2000</div>
          <div class="kpi-value mono">{{ measVm.report.value.maxDE.toFixed(2) }}</div>
          <div class="kpi-sub">峰值：{{ measVm.report.value.maxDEPatchName }}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">白点色温 CCT</div>
          <div class="kpi-value mono">
            {{ measVm.report.value.cctInfo ? `${measVm.report.value.cctInfo.cct} K` : '—' }}
          </div>
          <div class="kpi-sub">
            {{
              measVm.report.value.cctInfo
                ? `Δuv ${measVm.report.value.cctInfo.duv >= 0 ? '+' : ''}${measVm.report.value.cctInfo.duv.toFixed(4)}`
                : '未含白场色块'
            }}
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">峰值亮度 / 对比度</div>
          <div class="kpi-value mono">{{ measVm.report.value.peakLuminance.toFixed(1) }} nit</div>
          <div class="kpi-sub">
            {{
              Number.isFinite(measVm.report.value.contrastRatio)
                ? `对比度 ${Math.round(measVm.report.value.contrastRatio)}:1 · 黑位 ${measVm.report.value.blackLuminance.toFixed(2)}`
                : '对比度 ∞:1'
            }}
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">sRGB 色域覆盖</div>
          <div class="kpi-value mono">
            {{ measVm.report.value.srgbGamut ? `${measVm.report.value.srgbGamut.coveragePct.toFixed(1)}%` : '—' }}
          </div>
          <div class="kpi-sub">
            {{ measVm.report.value.srgbGamut ? `容积 ${measVm.report.value.srgbGamut.volumePct.toFixed(1)}%` : '需包含 RGB 三原色' }}
          </div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">
            {{
              measVm.report.value.settings.colorSpace === 'adobeRgb'
                ? 'Adobe RGB 覆盖'
                : measVm.report.value.settings.colorSpace === 'rec2020'
                  ? 'Rec.2020 覆盖'
                  : 'DCI-P3 色域覆盖'
            }}
          </div>
          <div class="kpi-value mono">
            {{
              (measVm.report.value.settings.colorSpace === 'adobeRgb' || measVm.report.value.settings.colorSpace === 'rec2020')
                ? (measVm.report.value.targetGamut ? `${measVm.report.value.targetGamut.coveragePct.toFixed(1)}%` : '—')
                : (measVm.report.value.p3Gamut ? `${measVm.report.value.p3Gamut.coveragePct.toFixed(1)}%` : '—')
            }}
          </div>
          <div class="kpi-sub">
            {{
              (measVm.report.value.settings.colorSpace === 'adobeRgb' || measVm.report.value.settings.colorSpace === 'rec2020')
                ? (measVm.report.value.targetGamut ? `容积 ${measVm.report.value.targetGamut.volumePct.toFixed(1)}%` : '需包含 RGB 三原色')
                : (measVm.report.value.p3Gamut ? `容积 ${measVm.report.value.p3Gamut.volumePct.toFixed(1)}%` : '需包含 RGB 三原色')
            }}
          </div>
        </div>
      </div>

      <!-- Delta E Chart -->
      <div class="panel" style="margin-bottom:18px;">
        <div class="panel-title">
          <span>各色块 CIEDE2000 (ΔE2000) 色差分布</span>
          <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">虚线为 2.0 专业级容差线</span>
        </div>
        <DeltaEChart :report="measVm.report.value" />
      </div>

      <!-- CIE 1931 + White Point/Primaries Summary | Gamma + RGB Balance + SPD -->
      <div class="charts-grid-2">
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="panel">
            <div class="panel-title"><span>CIE 色度图与色域边界</span></div>
            <Cie1931Chart :report="measVm.report.value" />
          </div>

          <div class="panel">
            <div class="panel-title">
              <span>白点与三原色坐标摘要</span>
              <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">
                目标：{{ targetColorSpace.name }}
              </span>
            </div>

            <div class="coord-summary-pills">
              <div class="coord-pill">
                <label>实测有效 Gamma</label>
                <span class="mono">
                  {{ measVm.report.value.effectiveGamma ? measVm.report.value.effectiveGamma.toFixed(2) : '—' }}
                </span>
              </div>
              <div class="coord-pill">
                <label>白点 CIE 1976 u'v'</label>
                <span class="mono">
                  {{ whitePointUv ? `${whitePointUv.u.toFixed(4)}, ${whitePointUv.v.toFixed(4)}` : '—' }}
                </span>
              </div>
              <div class="coord-pill">
                <label>面板校正配置</label>
                <span>{{ measVm.report.value.displayTypeLabel || (measVm.report.value.instrument.hasSpectral ? '光谱直测' : '仪器默认') }}</span>
              </div>
            </div>

            <table class="coord-table">
              <thead>
                <tr>
                  <th>通道</th>
                  <th>实测 CIE (x, y)</th>
                  <th>目标 CIE (x, y)</th>
                  <th>坐标偏差 (Δx, Δy)</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><span class="coord-dot" style="background:#f8fafc;border-color:#94a3b8" />白点 D65</td>
                  <td class="mono">
                    {{
                      measVm.report.value.whitePoint
                        ? `${measVm.report.value.whitePoint.x.toFixed(4)}, ${measVm.report.value.whitePoint.y.toFixed(4)}`
                        : '—'
                    }}
                  </td>
                  <td class="mono">0.3127, 0.3290</td>
                  <td class="mono">
                    {{
                      measVm.report.value.whitePoint
                        ? `${formatSigned(measVm.report.value.whitePoint.x - 0.3127, 4)}, ${formatSigned(measVm.report.value.whitePoint.y - 0.329, 4)}`
                        : '—'
                    }}
                  </td>
                </tr>
                <tr>
                  <td><span class="coord-dot" style="background:#dc2626" />红原色 R</td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${measVm.report.value.measuredPrimaries.r[0].toFixed(4)}, ${measVm.report.value.measuredPrimaries.r[1].toFixed(4)}`
                        : '—'
                    }}
                  </td>
                  <td class="mono">
                    {{ targetColorSpace.primaries.r[0].toFixed(4) }}, {{ targetColorSpace.primaries.r[1].toFixed(4) }}
                  </td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${formatSigned(measVm.report.value.measuredPrimaries.r[0] - targetColorSpace.primaries.r[0], 4)}, ${formatSigned(measVm.report.value.measuredPrimaries.r[1] - targetColorSpace.primaries.r[1], 4)}`
                        : '—'
                    }}
                  </td>
                </tr>
                <tr>
                  <td><span class="coord-dot" style="background:#16a34a" />绿原色 G</td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${measVm.report.value.measuredPrimaries.g[0].toFixed(4)}, ${measVm.report.value.measuredPrimaries.g[1].toFixed(4)}`
                        : '—'
                    }}
                  </td>
                  <td class="mono">
                    {{ targetColorSpace.primaries.g[0].toFixed(4) }}, {{ targetColorSpace.primaries.g[1].toFixed(4) }}
                  </td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${formatSigned(measVm.report.value.measuredPrimaries.g[0] - targetColorSpace.primaries.g[0], 4)}, ${formatSigned(measVm.report.value.measuredPrimaries.g[1] - targetColorSpace.primaries.g[1], 4)}`
                        : '—'
                    }}
                  </td>
                </tr>
                <tr>
                  <td><span class="coord-dot" style="background:#2563eb" />蓝原色 B</td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${measVm.report.value.measuredPrimaries.b[0].toFixed(4)}, ${measVm.report.value.measuredPrimaries.b[1].toFixed(4)}`
                        : '—'
                    }}
                  </td>
                  <td class="mono">
                    {{ targetColorSpace.primaries.b[0].toFixed(4) }}, {{ targetColorSpace.primaries.b[1].toFixed(4) }}
                  </td>
                  <td class="mono">
                    {{
                      measVm.report.value.measuredPrimaries
                        ? `${formatSigned(measVm.report.value.measuredPrimaries.b[0] - targetColorSpace.primaries.b[0], 4)}, ${formatSigned(measVm.report.value.measuredPrimaries.b[1] - targetColorSpace.primaries.b[1], 4)}`
                        : '—'
                    }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="panel">
            <div class="panel-title"><span>灰阶 EOTF / Gamma 响应追踪</span></div>
            <GammaChart :report="measVm.report.value" />
          </div>
          <div class="panel">
            <div class="panel-title"><span>灰阶 RGB 通道平衡曲线</span></div>
            <RgbBalanceChart :report="measVm.report.value" />
          </div>
          <div class="panel">
            <div class="panel-title"><span>白场光谱功率分布 (SPD · 380–730nm)</span></div>
            <SpdChart :report="measVm.report.value" />
          </div>
        </div>
      </div>

      <!-- Per-Patch Table -->
      <div class="panel">
        <div class="panel-title" style="flex-wrap:wrap;gap:10px;">
          <div>
            <span>色块逐项测量明细</span>
            <span class="mono" style="margin-left:8px;font-size:12px;color:var(--ink-muted);font-weight:400;">
              显示 {{ filteredPatches.length }} / {{ measVm.report.value.patches.length }} 项
            </span>
          </div>
          <div class="table-controls no-print">
            <label class="checkbox-inline">
              <input v-model="onlyHighDE" type="checkbox" />
              <span>仅看 ΔE &gt; 2.0</span>
            </label>
            <select v-model="sortMode" class="select select-sm" aria-label="排序方式">
              <option value="index">按测量序号</option>
              <option value="de-desc">ΔE2000 从高到低</option>
              <option value="de-asc">ΔE2000 从低到高</option>
            </select>
          </div>
        </div>
        <div class="table-wrap">
          <table class="report-table">
            <thead>
              <tr>
                <th>#</th>
                <th>名称</th>
                <th>目标 / 实测</th>
                <th>RGB</th>
                <th>实测 XYZ (cd/m²)</th>
                <th>CIE xy</th>
                <th>目标 L*a*b*</th>
                <th>实测 L*a*b*</th>
                <th>ΔE2000</th>
              </tr>
            </thead>
            <tbody id="rpt-table-body">
              <tr v-if="filteredPatches.length === 0">
                <td colspan="9" style="text-align:center;color:var(--ink-muted);padding:24px;">
                  当前筛选条件下无匹配色块（所有色块 ΔE2000 均 ≤ 2.0）。
                </td>
              </tr>
              <tr v-for="row in filteredPatches" :key="`${row.origIndex}-${row.patch.name}`">
                <td class="mono">{{ row.origIndex + 1 }}</td>
                <td><strong>{{ row.patch.name }}</strong></td>
                <td>
                  <div
                    class="dual-swatch"
                    :title="`左：目标 ${row.patch.hex} / 右：实测还原 ${row.patch.measuredHex}`"
                  >
                    <span :style="{ background: row.patch.hex }" />
                    <span :style="{ background: row.patch.measuredHex }" />
                  </div>
                </td>
                <td class="mono">{{ row.patch.rgb.join(', ') }}</td>
                <td class="mono">
                  {{ row.patch.measured.X.toFixed(2) }}, {{ row.patch.measured.Y.toFixed(2) }}, {{ row.patch.measured.Z.toFixed(2) }}
                </td>
                <td class="mono">{{ row.patch.measuredXyY.x.toFixed(4) }}, {{ row.patch.measuredXyY.y.toFixed(4) }}</td>
                <td class="mono">
                  {{ row.patch.targetLab.L.toFixed(1) }}, {{ row.patch.targetLab.a.toFixed(1) }}, {{ row.patch.targetLab.b.toFixed(1) }}
                </td>
                <td class="mono">
                  {{ row.patch.measuredLab.L.toFixed(1) }}, {{ row.patch.measuredLab.a.toFixed(1) }}, {{ row.patch.measuredLab.b.toFixed(1) }}
                </td>
                <td>
                  <span class="de-pill" :class="deClass(row.patch.dE2000)">{{ row.patch.dE2000.toFixed(2) }}</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>
