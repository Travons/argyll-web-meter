<script setup lang="ts">
import Cie1931Chart from '@/components/Cie1931Chart.vue';
import DeltaEChart from '@/components/DeltaEChart.vue';
import GammaChart from '@/components/GammaChart.vue';
import SpdChart from '@/components/SpdChart.vue';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';

const measVm = useMeasurementViewModel();

function deClass(de: number): string {
  return de <= 1.5 ? 'de-pass' : de <= 3.0 ? 'de-warn' : 'de-fail';
}
</script>

<template>
  <section id="view-report" class="view-section">
    <div class="section-head no-print">
      <div>
        <h2>色彩精度测量报告</h2>
        <p>完整评估色差 ΔE2000、白点色温、对比度、Gamma 追踪、CIE 1931 色域覆盖及光谱能量分布。</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button id="btn-export-pdf" class="btn btn-primary" :disabled="!measVm.report.value" @click="measVm.printPdf()">
          打印 / 导出 PDF 报告
        </button>
        <button id="btn-export-ti3" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportTi3()">
          导出 Argyll .ti3
        </button>
        <button id="btn-export-csv" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportCsv()">
          导出 CSV
        </button>
        <button id="btn-export-json" class="btn" :disabled="!measVm.report.value" @click="measVm.exportReportJson()">
          导出 JSON
        </button>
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
          <div class="kpi-label">DCI-P3 色域覆盖</div>
          <div class="kpi-value mono">
            {{ measVm.report.value.p3Gamut ? `${measVm.report.value.p3Gamut.coveragePct.toFixed(1)}%` : '—' }}
          </div>
          <div class="kpi-sub">
            {{ measVm.report.value.p3Gamut ? `容积 ${measVm.report.value.p3Gamut.volumePct.toFixed(1)}%` : '需包含 RGB 三原色' }}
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

      <!-- CIE 1931 + Gamma / SPD -->
      <div class="charts-grid-2">
        <div class="panel">
          <div class="panel-title"><span>CIE 1931 xy 色度图与色域边界</span></div>
          <Cie1931Chart :report="measVm.report.value" />
        </div>
        <div style="display:flex;flex-direction:column;gap:18px;">
          <div class="panel">
            <div class="panel-title"><span>灰阶 EOTF / Gamma 响应追踪</span></div>
            <GammaChart :report="measVm.report.value" />
          </div>
          <div class="panel">
            <div class="panel-title"><span>白场光谱功率分布 (SPD · 380–730nm)</span></div>
            <SpdChart :report="measVm.report.value" />
          </div>
        </div>
      </div>

      <!-- Per-Patch Table -->
      <div class="panel">
        <div class="panel-title">
          <span>色块逐项测量明细</span>
          <span style="font-size:11.5px;color:var(--ink-muted);">色块对比：左为目标色 · 右为实测还原色</span>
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
              <tr v-for="(p, i) in measVm.report.value.patches" :key="`${i}-${p.name}`">
                <td class="mono">{{ i + 1 }}</td>
                <td><strong>{{ p.name }}</strong></td>
                <td>
                  <div class="dual-swatch" :title="`左：目标 ${p.hex} / 右：实测还原 ${p.measuredHex}`">
                    <span :style="{ background: p.hex }" />
                    <span :style="{ background: p.measuredHex }" />
                  </div>
                </td>
                <td class="mono">{{ p.rgb.join(', ') }}</td>
                <td class="mono">
                  {{ p.measured.X.toFixed(2) }}, {{ p.measured.Y.toFixed(2) }}, {{ p.measured.Z.toFixed(2) }}
                </td>
                <td class="mono">{{ p.measuredXyY.x.toFixed(4) }}, {{ p.measuredXyY.y.toFixed(4) }}</td>
                <td class="mono">
                  {{ p.targetLab.L.toFixed(1) }}, {{ p.targetLab.a.toFixed(1) }}, {{ p.targetLab.b.toFixed(1) }}
                </td>
                <td class="mono">
                  {{ p.measuredLab.L.toFixed(1) }}, {{ p.measuredLab.a.toFixed(1) }}, {{ p.measuredLab.b.toFixed(1) }}
                </td>
                <td><span class="de-pill" :class="deClass(p.dE2000)">{{ p.dE2000.toFixed(2) }}</span></td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </section>
</template>
