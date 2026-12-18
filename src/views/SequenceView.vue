<script setup lang="ts">
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';
import { useSequenceViewModel } from '@/viewmodels/useSequenceViewModel';

const seqVm = useSequenceViewModel();
const measVm = useMeasurementViewModel();
const instVm = useInstrumentViewModel();

async function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const count = await seqVm.importSequenceFile(file);
    instVm.pushLog(`已导入 ${count} 个色块`);
  } catch (err: unknown) {
    alert(`导入失败：${err instanceof Error ? err.message : String(err)}`);
  } finally {
    input.value = '';
  }
}

function onHexInput(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim();
  seqVm.newPatchHex.value = val;
}
</script>

<template>
  <section id="view-sequence" class="view-section">
    <div class="section-head">
      <div>
        <h2>配置测量颜色序列</h2>
        <p>选择行业标准色块序列或自由增删编辑色块，设置目标色域、Gamma 曲线与测色窗口参数。</p>
      </div>
      <div style="display:flex;gap:10px;">
        <button id="btn-start-measure" class="btn btn-blue" @click="measVm.openOverlay()">
          ▶ 开始自动测量 ({{ seqVm.patches.value.length }} 色块)
        </button>
      </div>
    </div>

    <div class="sequence-layout">
      <!-- Left: Presets & Target Settings -->
      <aside class="panel">
        <div class="panel-title"><span>标准预设序列</span></div>
        <div id="preset-list" class="preset-list">
          <button
            v-for="p in seqVm.presets"
            :key="p.id"
            class="preset-btn"
            :class="{ active: seqVm.activePresetId.value === p.id }"
            @click="seqVm.loadPreset(p.id)"
          >
            <strong>{{ p.name }}</strong>
            <small>{{ p.patches.length }} 个色块 · {{ p.description }}</small>
          </button>
        </div>

        <div class="panel-title" style="margin-top:18px;"><span>目标参考标准</span></div>
        <div class="form-group">
          <label for="cfg-colorspace">目标色域空间</label>
          <select id="cfg-colorspace" v-model="seqVm.settings.colorSpace" class="select">
            <option value="srgb">sRGB / Rec.709 (D65)</option>
            <option value="p3">Display P3 (D65)</option>
            <option value="adobeRgb">Adobe RGB (1998)</option>
            <option value="rec2020">Rec.2020 (UHDTV)</option>
          </select>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="cfg-gamma">目标传递函数</label>
            <select id="cfg-gamma" v-model="seqVm.settings.gammaMode" class="select">
              <option value="srgb">sRGB (分段)</option>
              <option value="2.2">Gamma 2.2</option>
              <option value="2.4">Gamma 2.4 (BT.1886)</option>
              <option value="2.6">Gamma 2.6 (DCI)</option>
            </select>
          </div>
          <div class="form-group">
            <label for="cfg-settle">色块稳定延时 (ms)</label>
            <input
              id="cfg-settle"
              v-model.number="seqVm.settings.settleMs"
              class="input mono"
              type="number"
              min="50"
              max="3000"
              step="50"
            />
          </div>
        </div>
        <div class="form-row-2">
          <div class="form-group">
            <label for="cfg-patch-size">色块窗口尺寸</label>
            <select id="cfg-patch-size" v-model="seqVm.settings.patchSize" class="select">
              <option value="380">标准窗口 (380px)</option>
              <option value="520">大窗口 (520px)</option>
              <option value="full">全屏色块</option>
            </select>
          </div>
          <div class="form-group">
            <label for="cfg-display-name">被测显示器名称</label>
            <input
              id="cfg-display-name"
              v-model="seqVm.settings.displayName"
              class="input"
              type="text"
              placeholder="如 Pro Display XDR"
            />
          </div>
        </div>
      </aside>

      <!-- Right: Patch Sequence Editor -->
      <div class="panel">
        <div class="patch-toolbar">
          <div style="font-weight:600;font-size:14.5px;">
            色块序列明细
            <span class="mono" style="color:var(--ink-muted);font-weight:400;">
              ({{ seqVm.patches.value.length }} 个色块)
            </span>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <label class="btn btn-sm" style="cursor:pointer;">
              导入 JSON/CSV
              <input type="file" accept=".json,.csv,.txt" style="display:none;" @change="onImportFile" />
            </label>
            <button class="btn btn-sm" @click="seqVm.exportSequenceJson()">导出序列 JSON</button>
            <button class="btn btn-sm btn-danger" @click="seqVm.clearPatches()">清空</button>
          </div>
        </div>

        <div class="add-patch-bar">
          <input
            v-model="seqVm.newPatchHex.value"
            class="color-input-native"
            type="color"
            title="选择颜色"
          />
          <input
            v-model="seqVm.newPatchName.value"
            class="input"
            type="text"
            placeholder="色块名称（如 Brand Red）"
            style="flex:1;min-width:140px;"
          />
          <input
            :value="seqVm.newPatchHex.value.toUpperCase()"
            class="input mono"
            type="text"
            style="width:94px;"
            maxlength="7"
            @input="onHexInput"
          />
          <button id="btn-add-patch" class="btn btn-primary btn-sm" @click="seqVm.addCustomPatch()">
            + 添加色块
          </button>
        </div>

        <div id="patch-grid" class="patch-grid">
          <div v-if="seqVm.patches.value.length === 0" class="chart-empty" style="grid-column:1/-1;">
            序列为空，请从左侧选择一个预设序列或在上方添加自定义色块。
          </div>
          <div v-for="(p, idx) in seqVm.patches.value" :key="`${idx}-${p.hex}-${p.name}`" class="patch-item">
            <div class="patch-swatch-top" :style="{ background: p.hex }">
              <span class="patch-index-badge">#{{ String(idx + 1).padStart(2, '0') }}</span>
            </div>
            <div class="patch-body">
              <div style="min-width:0;">
                <div class="patch-name" :title="p.name">{{ p.name }}</div>
                <div class="patch-rgb mono">{{ p.hex }} · {{ p.rgb.join(',') }}</div>
              </div>
              <button class="patch-remove" title="删除色块" :aria-label="`删除 ${p.name}`" @click="seqVm.removePatch(idx)">
                ×
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
