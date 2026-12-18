/**
 * [ViewModel Layer] Color Sequence Configuration, Inline Edit, Reorder & localStorage Persistence
 */

import { reactive, ref, watch } from 'vue';
import { hexToRgb, rgbToHex } from '@/models/colorScience';
import { SEQUENCE_PRESETS } from '@/models/presets';
import type { ColorPatch, MeasurementSettings, RgbTuple } from '@/models/types';
import { downloadTextFile, showToast } from './useAppViewModel';

const STORAGE_KEY = 'wcm_sequence_state_v1';

const activePresetId = ref<string>('calibration_standard');
const patches = ref<ColorPatch[]>([]);
const settings = reactive<MeasurementSettings>({
  colorSpace: 'srgb',
  gammaMode: 'srgb',
  settleMs: 350,
  patchSize: '380',
  displayName: '主显示器',
});

const newPatchHex = ref('#C85046');
const newPatchName = ref('');
const editingIndex = ref<number | null>(null);
const editName = ref('');
const editHex = ref('#808080');

function saveToStorage(): void {
  try {
    const payload = {
      activePresetId: activePresetId.value,
      patches: patches.value,
      settings: { ...settings },
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore storage quota errors
  }
}

function applyPreset(presetId: string): void {
  const preset = SEQUENCE_PRESETS[presetId];
  if (!preset) return;
  activePresetId.value = presetId;
  patches.value = preset.patches.map((p) => ({
    name: p.name,
    rgb: [...p.rgb] as RgbTuple,
    hex: rgbToHex(p.rgb[0], p.rgb[1], p.rgb[2]),
    group: p.group || 'custom',
  }));
  editingIndex.value = null;
}

// Hydrate from localStorage on module load
(function hydrate() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.patches) && parsed.patches.length > 0) {
        patches.value = parsed.patches;
        activePresetId.value = parsed.activePresetId || 'custom';
      } else {
        applyPreset('calibration_standard');
      }
      if (parsed.settings && typeof parsed.settings === 'object') {
        Object.assign(settings, parsed.settings);
      }
      return;
    }
  } catch {
    // fallback to default preset
  }
  applyPreset('calibration_standard');
})();

watch([activePresetId, patches, settings], saveToStorage, { deep: true });

export function useSequenceViewModel() {
  const presets = Object.values(SEQUENCE_PRESETS);

  function loadPreset(presetId: string): void {
    applyPreset(presetId);
    const p = SEQUENCE_PRESETS[presetId];
    if (p) showToast(`已切换预设：${p.name}`, 'info', 2200);
  }

  function addCustomPatch(): void {
    const rgb = hexToRgb(newPatchHex.value);
    const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    const name = newPatchName.value.trim() || `Custom ${hex}`;
    patches.value.push({ name, rgb, hex, group: 'custom' });
    activePresetId.value = 'custom';
    newPatchName.value = '';
    showToast(`已添加色块：${name}`, 'success', 2000);
  }

  function startEditPatch(index: number): void {
    const p = patches.value[index];
    if (!p) return;
    editingIndex.value = index;
    editName.value = p.name;
    editHex.value = p.hex;
  }

  function cancelEditPatch(): void {
    editingIndex.value = null;
  }

  function saveEditPatch(): void {
    const idx = editingIndex.value;
    if (idx === null || !patches.value[idx]) return;
    const rgb = hexToRgb(editHex.value);
    const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    const name = editName.value.trim() || `Patch #${idx + 1}`;
    patches.value[idx] = {
      ...patches.value[idx],
      name,
      rgb,
      hex,
    };
    activePresetId.value = 'custom';
    editingIndex.value = null;
    showToast(`已更新色块 #${idx + 1}`, 'success', 2000);
  }

  function movePatch(index: number, delta: -1 | 1): void {
    const target = index + delta;
    if (target < 0 || target >= patches.value.length) return;
    const arr = patches.value;
    const tmp = arr[index];
    arr[index] = arr[target];
    arr[target] = tmp;
    if (editingIndex.value === index) editingIndex.value = target;
    else if (editingIndex.value === target) editingIndex.value = index;
    activePresetId.value = 'custom';
  }

  function reorderPatch(fromIndex: number, toIndex: number): void {
    const len = patches.value.length;
    if (
      fromIndex === toIndex ||
      fromIndex < 0 ||
      fromIndex >= len ||
      toIndex < 0 ||
      toIndex >= len
    ) {
      return;
    }
    const [moved] = patches.value.splice(fromIndex, 1);
    patches.value.splice(toIndex, 0, moved);
    if (editingIndex.value !== null) {
      if (editingIndex.value === fromIndex) {
        editingIndex.value = toIndex;
      } else if (fromIndex < editingIndex.value && toIndex >= editingIndex.value) {
        editingIndex.value -= 1;
      } else if (fromIndex > editingIndex.value && toIndex <= editingIndex.value) {
        editingIndex.value += 1;
      }
    }
    activePresetId.value = 'custom';
  }

  function removePatch(index: number): void {
    patches.value.splice(index, 1);
    if (editingIndex.value === index) editingIndex.value = null;
    activePresetId.value = 'custom';
  }

  function clearPatches(): void {
    if (patches.value.length === 0) return;
    patches.value = [];
    editingIndex.value = null;
    activePresetId.value = 'custom';
    showToast('已清空当前颜色序列', 'info', 2200);
  }

  function exportSequenceJson(): void {
    downloadTextFile(
      'color-sequence.json',
      JSON.stringify({ name: 'Custom Color Sequence', patches: patches.value }, null, 2),
      'application/json'
    );
    showToast('已导出序列 JSON', 'success', 2200);
  }

  async function importSequenceFile(file: File): Promise<number> {
    const text = await file.text();
    let imported: ColorPatch[] = [];
    if (file.name.endsWith('.json')) {
      const parsed = JSON.parse(text);
      const list = Array.isArray(parsed) ? parsed : parsed.patches;
      if (!Array.isArray(list)) throw new Error('JSON 缺少 patches 数组');
      imported = list.map((item: any, idx: number) => {
        const rgb: RgbTuple = Array.isArray(item.rgb)
          ? [Number(item.rgb[0]), Number(item.rgb[1]), Number(item.rgb[2])]
          : hexToRgb(item.hex);
        return {
          name: item.name || `Patch ${idx + 1}`,
          rgb,
          hex: rgbToHex(rgb[0], rgb[1], rgb[2]),
          group: item.group || 'custom',
        };
      });
    } else {
      const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      lines.forEach((line, idx) => {
        if (idx === 0 && /name|r,g,b/i.test(line)) return;
        const parts = line.split(',').map((s) => s.trim().replace(/^"|"$/g, ''));
        if (parts.length >= 4 && !Number.isNaN(Number(parts[1]))) {
          const rgb: RgbTuple = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
          imported.push({ name: parts[0] || `Patch ${idx + 1}`, rgb, hex: rgbToHex(...rgb), group: 'custom' });
        } else if (parts.length >= 2 && parts[1].startsWith('#')) {
          const rgb = hexToRgb(parts[1]);
          imported.push({ name: parts[0] || `Patch ${idx + 1}`, rgb, hex: rgbToHex(...rgb), group: 'custom' });
        }
      });
    }
    if (imported.length === 0) throw new Error('未能解析出有效色块');
    patches.value = imported;
    activePresetId.value = 'custom';
    editingIndex.value = null;
    showToast(`已导入 ${imported.length} 个色块`, 'success');
    return imported.length;
  }

  return {
    presets,
    activePresetId,
    patches,
    settings,
    newPatchHex,
    newPatchName,
    editingIndex,
    editName,
    editHex,
    loadPreset,
    addCustomPatch,
    startEditPatch,
    cancelEditPatch,
    saveEditPatch,
    movePatch,
    reorderPatch,
    removePatch,
    clearPatches,
    exportSequenceJson,
    importSequenceFile,
  };
}
