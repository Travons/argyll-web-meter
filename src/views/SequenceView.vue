<script setup lang="ts">
import { onUnmounted, ref } from 'vue';
import { showToast } from '@/viewmodels/useAppViewModel';
import { useInstrumentViewModel } from '@/viewmodels/useInstrumentViewModel';
import { useMeasurementViewModel } from '@/viewmodels/useMeasurementViewModel';
import { useSequenceViewModel } from '@/viewmodels/useSequenceViewModel';

const seqVm = useSequenceViewModel();
const measVm = useMeasurementViewModel();
const instVm = useInstrumentViewModel();

const patchGridEl = ref<HTMLElement | null>(null);
const dragFromIndex = ref<number | null>(null);
const dragOverIndex = ref<number | null>(null);

let lastDragClientY: number | null = null;
let autoScrollRaf = 0;

function stopAutoScroll() {
  if (autoScrollRaf) {
    cancelAnimationFrame(autoScrollRaf);
    autoScrollRaf = 0;
  }
  lastDragClientY = null;
  window.removeEventListener('dragover', onWindowDragOver);
  window.removeEventListener('drop', onWindowDrop);
}

function tickAutoScroll() {
  if (dragFromIndex.value === null) {
    stopAutoScroll();
    return;
  }
  const y = lastDragClientY;
  const grid = patchGridEl.value;
  if (y !== null && grid) {
    const rect = grid.getBoundingClientRect();
    const edge = 72;
    if (y > rect.bottom - edge) {
      const ratio = Math.min(2.2, Math.max(0.25, (y - (rect.bottom - edge)) / edge));
      grid.scrollTop += Math.round(8 + ratio * 14);
      if (y >= rect.bottom - 12 && seqVm.patches.value.length > 0) {
        dragOverIndex.value = seqVm.patches.value.length - 1;
      }
    } else if (y < rect.top + edge) {
      const ratio = Math.min(2.2, Math.max(0.25, (rect.top + edge - y) / edge));
      grid.scrollTop -= Math.round(8 + ratio * 14);
      if (y <= rect.top + 12 && seqVm.patches.value.length > 0) {
        dragOverIndex.value = 0;
      }
    }

    // Also gently scroll the page if pointer is near viewport edges
    const winEdge = 56;
    if (y > window.innerHeight - winEdge) {
      window.scrollBy(0, 10);
    } else if (y < winEdge) {
      window.scrollBy(0, -10);
    }
  }
  autoScrollRaf = requestAnimationFrame(tickAutoScroll);
}

function onWindowDragOver(e: DragEvent) {
  if (dragFromIndex.value === null) return;
  e.preventDefault();
  lastDragClientY = e.clientY;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
}

function onWindowDrop(e: DragEvent) {
  if (dragFromIndex.value === null) return;
  e.preventDefault();
  commitDrop(dragOverIndex.value);
}

function onDragStart(idx: number, e: DragEvent) {
  if (seqVm.editingIndex.value === idx) {
    e.preventDefault();
    return;
  }
  dragFromIndex.value = idx;
  dragOverIndex.value = idx;
  lastDragClientY = e.clientY;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(idx));
  }
  window.addEventListener('dragover', onWindowDragOver);
  window.addEventListener('drop', onWindowDrop);
  if (!autoScrollRaf) {
    autoScrollRaf = requestAnimationFrame(tickAutoScroll);
  }
}

function onDragOver(idx: number, e: DragEvent) {
  if (dragFromIndex.value === null) return;
  e.preventDefault();
  lastDragClientY = e.clientY;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
  dragOverIndex.value = idx;
}

function onGridDragOver(e: DragEvent) {
  if (dragFromIndex.value === null) return;
  e.preventDefault();
  lastDragClientY = e.clientY;
  if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';

  // If pointer is in the empty space below the last card, snap target to the last index
  const grid = patchGridEl.value;
  if (grid && e.target === grid && seqVm.patches.value.length > 0) {
    const cards = grid.querySelectorAll<HTMLElement>('.patch-item');
    const lastCard = cards[cards.length - 1];
    if (lastCard) {
      const lastRect = lastCard.getBoundingClientRect();
      if (e.clientY >= lastRect.top) {
        dragOverIndex.value = seqVm.patches.value.length - 1;
      }
    }
  }
}

function commitDrop(targetIdx: number | null) {
  const from = dragFromIndex.value;
  const to = targetIdx ?? dragOverIndex.value;
  dragFromIndex.value = null;
  dragOverIndex.value = null;
  stopAutoScroll();
  if (from !== null && to !== null && from !== to) {
    seqVm.reorderPatch(from, to);
  }
}

function onDrop(idx: number, e: DragEvent) {
  e.preventDefault();
  e.stopPropagation();
  commitDrop(idx);
}

function onGridDrop(e: DragEvent) {
  e.preventDefault();
  commitDrop(dragOverIndex.value);
}

function onDragEnd() {
  dragFromIndex.value = null;
  dragOverIndex.value = null;
  stopAutoScroll();
}

onUnmounted(stopAutoScroll);

async function onImportFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  if (!file) return;
  try {
    const count = await seqVm.importSequenceFile(file);
    instVm.pushLog(`已导入 ${count} 个色块`);
  } catch (err: unknown) {
    showToast(`导入失败：${err instanceof Error ? err.message : String(err)}`, 'error', 4500);
  } finally {
    input.value = '';
  }
}

function onHexInput(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim();
  seqVm.newPatchHex.value = val;
}

function onEditHexInput(e: Event) {
  const val = (e.target as HTMLInputElement).value.trim();
  seqVm.editHex.value = val;
}
</script>

<template>
  <section id="view-sequence" class="view-section">
    <div class="section-head">
      <div>
        <h2>配置测量颜色序列</h2>
        <p>选择行业标准色块序列或自由增删编辑色块，设置目标色域、Gamma 曲线与测色窗口参数（自动本地保存）。</p>
      </div>
      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button
          id="btn-seq-popout"
          class="btn"
          :class="{ 'btn-popout-active': measVm.popoutOpen.value }"
          @click="measVm.togglePopout()"
        >
          {{ measVm.popoutOpen.value ? '✓ 副屏色块窗口已开启' : '弹出副屏色块窗口' }}
        </button>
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
              ({{ seqVm.patches.value.length }} 个色块 · 支持拖拽排序)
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

        <div
          id="patch-grid"
          ref="patchGridEl"
          class="patch-grid"
          @dragover="onGridDragOver"
          @drop="onGridDrop"
        >
          <div v-if="seqVm.patches.value.length === 0" class="chart-empty" style="grid-column:1/-1;">
            序列为空，请从左侧选择一个预设序列或在上方添加自定义色块。
          </div>
          <div
            v-for="(p, idx) in seqVm.patches.value"
            :key="`${idx}-${p.hex}-${p.name}`"
            class="patch-item"
            :class="{
              editing: seqVm.editingIndex.value === idx,
              draggable: seqVm.editingIndex.value !== idx,
              dragging: dragFromIndex === idx,
              'drag-over': dragOverIndex === idx && dragFromIndex !== null && dragFromIndex !== idx,
            }"
            :draggable="seqVm.editingIndex.value !== idx"
            @dragstart="onDragStart(idx, $event)"
            @dragover="onDragOver(idx, $event)"
            @drop="onDrop(idx, $event)"
            @dragend="onDragEnd"
          >
            <div class="patch-swatch-top" :style="{ background: seqVm.editingIndex.value === idx ? seqVm.editHex.value : p.hex }">
              <span class="patch-index-badge">#{{ String(idx + 1).padStart(2, '0') }}</span>
              <div class="patch-order-btns">
                <button
                  class="patch-mini-btn"
                  type="button"
                  title="前移"
                  :disabled="idx === 0"
                  @click="seqVm.movePatch(idx, -1)"
                >
                  ↑
                </button>
                <button
                  class="patch-mini-btn"
                  type="button"
                  title="后移"
                  :disabled="idx === seqVm.patches.value.length - 1"
                  @click="seqVm.movePatch(idx, 1)"
                >
                  ↓
                </button>
              </div>
            </div>

            <!-- Inline Edit Mode -->
            <div v-if="seqVm.editingIndex.value === idx" class="patch-edit-box">
              <div style="display:flex;gap:6px;align-items:center;">
                <input v-model="seqVm.editHex.value" class="color-input-native sm" type="color" title="选择颜色" />
                <input
                  :value="seqVm.editHex.value.toUpperCase()"
                  class="input mono input-xs"
                  type="text"
                  maxlength="7"
                  @input="onEditHexInput"
                />
              </div>
              <input
                v-model="seqVm.editName.value"
                class="input input-xs"
                type="text"
                placeholder="色块名称"
                @keyup.enter="seqVm.saveEditPatch()"
                @keyup.esc="seqVm.cancelEditPatch()"
              />
              <div style="display:flex;gap:6px;">
                <button class="btn btn-primary btn-xs" style="flex:1;" @click="seqVm.saveEditPatch()">保存</button>
                <button class="btn btn-xs" @click="seqVm.cancelEditPatch()">取消</button>
              </div>
            </div>

            <!-- Default Display Mode -->
            <div v-else class="patch-body">
              <div style="min-width:0;cursor:pointer;" title="点击编辑色块" @click="seqVm.startEditPatch(idx)">
                <div class="patch-name" :title="p.name">{{ p.name }}</div>
                <div class="patch-rgb mono">{{ p.hex }} · {{ p.rgb.join(',') }}</div>
              </div>
              <div class="patch-actions">
                <button
                  class="patch-action-btn"
                  type="button"
                  title="编辑色块"
                  :aria-label="`编辑 ${p.name}`"
                  @click="seqVm.startEditPatch(idx)"
                >
                  ✎
                </button>
                <button
                  class="patch-remove"
                  type="button"
                  title="删除色块"
                  :aria-label="`删除 ${p.name}`"
                  @click="seqVm.removePatch(idx)"
                >
                  ×
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
