<script setup lang="ts">
import { computed, onBeforeUnmount } from 'vue';
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';
import { useLiveMeterViewModel } from '@/viewmodels/useLiveMeterViewModel';

const instVm = useInstrumentViewModel();
const liveVm = useLiveMeterViewModel();

onBeforeUnmount(() => {
  if (liveVm.running.value) liveVm.stopContinuous();
});

function gaugePos(pct: number): string {
  // Map 85%..115% -> 0%..100%
  const clamped = Math.max(85, Math.min(115, pct));
  return `${(((clamped - 85) / 30) * 100).toFixed(1)}%`;
}

function gaugeBarStyle(pct: number, color: string): Record<string, string> {
  const clamped = Math.max(85, Math.min(115, pct));
  const delta = clamped - 100; // -15 .. +15
  const widthPct = (Math.abs(delta) / 30) * 100;
  const leftPct = delta >= 0 ? 50 : 50 - widthPct;
  return {
    left: `${leftPct.toFixed(1)}%`,
    width: `${Math.max(1.2, widthPct).toFixed(1)}%`,
    background: color,
  };
}

const r = computed(() => liveVm.reading.value);

function fmtSigned(v: number, digits = 1, suffix = ''): string {
  return `${v >= 0 ? '+' : ''}${v.toFixed(digits)}${suffix}`;
}
</script>

<template>
  <section id="view-live" class="view-section">
    <div class="section-head">
      <div>
        <h2>实时连续测色 / OSD 调白点助手</h2>
        <p>实时循环读取亮度、色温与 R/G/B 通道增益偏差，配合显示器 OSD 菜单精准对齐目标亮度与 D65 白点。</p>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;">
        <button
          id="btn-live-popout"
          class="btn"
          :class="{ 'btn-popout-active': liveVm.popoutOpen.value }"
          @click="liveVm.togglePopout()"
        >
          {{ liveVm.popoutOpen.value ? '✓ 副屏色块窗口已开启（点击关闭）' : '弹出副屏色块窗口' }}
        </button>
        <button
          id="btn-live-once"
          class="btn"
          :disabled="liveVm.busy.value || liveVm.running.value"
          @click="liveVm.measureOnce()"
        >
          单次点测
        </button>
        <button
          v-if="!liveVm.running.value"
          id="btn-live-start"
          class="btn btn-blue"
          @click="liveVm.startContinuous()"
        >
          ▶ 开始实时连续测色
        </button>
        <button
          v-else
          id="btn-live-stop"
          class="btn btn-danger"
          @click="liveVm.stopContinuous()"
        >
          ■ 停止连续测色
        </button>
      </div>
    </div>

    <div class="live-layout">
      <!-- Left: Target & Patch Controls -->
      <aside class="panel">
        <div class="panel-title">
          <span>调参目标与测试色块</span>
          <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">
            {{ instVm.instrumentInfo.value ? instVm.instrumentInfo.value.name : '未连接仪器' }}
          </span>
        </div>

        <div class="form-row-2">
          <div class="form-group">
            <label for="live-target-luma">目标白场亮度 (cd/m²)</label>
            <input
              id="live-target-luma"
              v-model.number="liveVm.targetLuminance.value"
              class="input mono"
              type="number"
              min="20"
              max="2000"
              step="10"
            />
          </div>
          <div class="form-group">
            <label for="live-interval">采样间隔 (ms)</label>
            <input
              id="live-interval"
              v-model.number="liveVm.intervalMs.value"
              class="input mono"
              type="number"
              min="100"
              max="3000"
              step="50"
            />
          </div>
        </div>

        <div class="form-group">
          <label for="live-colorspace">参考色域标准</label>
          <select id="live-colorspace" v-model="liveVm.targetColorSpace.value" class="select">
            <option value="srgb">sRGB / Rec.709 (D65)</option>
            <option value="p3">Display P3 (D65)</option>
            <option value="adobeRgb">Adobe RGB (1998)</option>
            <option value="rec2020">Rec.2020 (UHDTV)</option>
          </select>
        </div>

        <div class="form-group" style="margin-bottom:10px;">
          <label>快捷测试色块</label>
          <div class="live-preset-grid">
            <button
              v-for="p in liveVm.presets"
              :key="p.hex"
              type="button"
              class="live-preset-btn"
              :class="{ active: liveVm.patchHex.value.toUpperCase() === p.hex }"
              @click="liveVm.patchHex.value = p.hex"
            >
              <span class="live-preset-dot" :style="{ background: p.hex }" />
              <span>{{ p.label }}</span>
            </button>
          </div>
        </div>

        <!-- Built-in Patch Stage for single-monitor tuning -->
        <div class="live-patch-stage" :style="{ background: liveVm.patchHex.value }">
          <div class="live-patch-tag mono">
            {{ liveVm.patchHex.value.toUpperCase() }} · 可将探头贴于此色块或使用副屏弹窗
          </div>
        </div>
      </aside>

      <!-- Right: Live Telemetry & RGB Gain Balance Tuner -->
      <div style="display:flex;flex-direction:column;gap:18px;">
        <!-- 4 Live Readout Cards -->
        <div class="live-kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">实时亮度 Y</div>
            <div class="kpi-value mono">{{ r ? `${r.Y.toFixed(1)} nit` : '—' }}</div>
            <div class="kpi-sub mono">
              {{ r ? `偏差 ${fmtSigned(r.luminanceDiff, 1, ' nit')}` : `目标 ${liveVm.targetLuminance.value} nit` }}
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">白点色温 CCT</div>
            <div class="kpi-value mono">{{ r ? `${r.cct} K` : '—' }}</div>
            <div class="kpi-sub mono">
              {{ r ? `Δuv ${fmtSigned(r.duv, 4)}` : '目标 6500 K (D65)' }}
            </div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">实时色差 ΔE2000</div>
            <div class="kpi-value mono">
              <span v-if="r" :class="r.dE2000 <= 1.5 ? 'diff-better' : r.dE2000 > 3 ? 'diff-worse' : ''">
                {{ r.dE2000.toFixed(2) }}
              </span>
              <span v-else>—</span>
            </div>
            <div class="kpi-sub">目标 ≤ 1.50</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">色度坐标 (xy / u'v')</div>
            <div class="kpi-value mono" style="font-size:15px;padding-top:4px;">
              {{ r ? `${r.x.toFixed(4)}, ${r.y.toFixed(4)}` : '—' }}
            </div>
            <div class="kpi-sub mono">
              {{ r ? `u'v': ${r.u.toFixed(4)}, ${r.v.toFixed(4)}` : 'D65: 0.3127, 0.3290' }}
            </div>
          </div>
        </div>

        <!-- RGB 3-Channel OSD Balance Gauge -->
        <div class="panel">
          <div class="panel-title">
            <span>RGB 三通道实时平衡仪（OSD 增益对齐参考）</span>
            <span class="mono" style="font-size:11.5px;color:var(--ink-muted);">
              {{ liveVm.running.value ? `实时采集中 · 第 ${liveVm.sampleCount.value} 次` : `已采样 ${liveVm.sampleCount.value} 次` }}
            </span>
          </div>

          <div class="rgb-gauge-list">
            <div class="rgb-gauge-row">
              <div class="rgb-gauge-label"><span class="coord-dot" style="background:#dc2626" />R 红通道</div>
              <div class="rgb-gauge-track">
                <div class="rgb-gauge-center" />
                <div v-if="r" class="rgb-gauge-fill" :style="gaugeBarStyle(r.rPct, '#dc2626')" />
                <div v-if="r" class="rgb-gauge-marker" :style="{ left: gaugePos(r.rPct), borderColor: '#dc2626' }" />
              </div>
              <div class="rgb-gauge-val mono">
                {{ r ? `${r.rPct.toFixed(1)}% (${fmtSigned(r.rPct - 100, 1, '%')})` : '—' }}
              </div>
            </div>

            <div class="rgb-gauge-row">
              <div class="rgb-gauge-label"><span class="coord-dot" style="background:#16a34a" />G 绿通道</div>
              <div class="rgb-gauge-track">
                <div class="rgb-gauge-center" />
                <div v-if="r" class="rgb-gauge-fill" :style="gaugeBarStyle(r.gPct, '#16a34a')" />
                <div v-if="r" class="rgb-gauge-marker" :style="{ left: gaugePos(r.gPct), borderColor: '#16a34a' }" />
              </div>
              <div class="rgb-gauge-val mono">
                {{ r ? `${r.gPct.toFixed(1)}% (${fmtSigned(r.gPct - 100, 1, '%')})` : '—' }}
              </div>
            </div>

            <div class="rgb-gauge-row">
              <div class="rgb-gauge-label"><span class="coord-dot" style="background:#2563eb" />B 蓝通道</div>
              <div class="rgb-gauge-track">
                <div class="rgb-gauge-center" />
                <div v-if="r" class="rgb-gauge-fill" :style="gaugeBarStyle(r.bPct, '#2563eb')" />
                <div v-if="r" class="rgb-gauge-marker" :style="{ left: gaugePos(r.bPct), borderColor: '#2563eb' }" />
              </div>
              <div class="rgb-gauge-val mono">
                {{ r ? `${r.bPct.toFixed(1)}% (${fmtSigned(r.bPct - 100, 1, '%')})` : '—' }}
              </div>
            </div>
          </div>

          <div class="rgb-gauge-scale mono">
            <span>85% (偏低)</span>
            <span>95%</span>
            <strong>100% 理想平衡</strong>
            <span>105%</span>
            <span>115% (偏高)</span>
          </div>

          <div class="live-tip-box">
            💡 <strong>OSD 调校建议</strong>：选择「白场 100%」，先调显示器「亮度」使 Y 接近目标值；再进入显示器「色温 → 自定义 RGB」，哪个通道高于 100% 就适当调低该通道增益，直至三通道尽量重合在 <strong>100% ± 1.5%</strong> 以内。
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
