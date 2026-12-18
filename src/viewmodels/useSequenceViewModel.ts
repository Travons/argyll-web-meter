/**
 * [ViewModel Layer] Color Sequence Configuration & Measurement Settings ViewModel
 */

import { reactive, ref } from 'vue';
import { hexToRgb, rgbToHex } from '@/models/colorScience';
import { SEQUENCE_PRESETS } from '@/models/presets';
import type { ColorPatch, MeasurementSettings, RgbTuple } from '@/models/types';
import { downloadTextFile } from './useAppViewModel';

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
}

// Initialize with default preset
applyPreset('calibration_standard');

export function useSequenceViewModel() {
  const presets = Object.values(SEQUENCE_PRESETS);

  function loadPreset(presetId: string): void {
    applyPreset(presetId);
  }

  function addCustomPatch(): void {
    const rgb = hexToRgb(newPatchHex.value);
    const hex = rgbToHex(rgb[0], rgb[1], rgb[2]);
    const name = newPatchName.value.trim() || `Custom ${hex}`;
    patches.value.push({ name, rgb, hex, group: 'custom' });
    activePresetId.value = 'custom';
    newPatchName.value = '';
  }

  function removePatch(index: number): void {
    patches.value.splice(index, 1);
    activePresetId.value = 'custom';
  }

  function clearPatches(): void {
    if (confirm('确定清空当前所有色块？')) {
      patches.value = [];
      activePresetId.value = 'custom';
    }
  }

  function exportSequenceJson(): void {
    downloadTextFile(
      'color-sequence.json',
      JSON.stringify({ name: 'Custom Color Sequence', patches: patches.value }, null, 2),
      'application/json'
    );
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
    return imported.length;
  }

  return {
    presets,
    activePresetId,
    patches,
    settings,
    newPatchHex,
    newPatchName,
    loadPreset,
    addCustomPatch,
    removePatch,
    clearPatches,
    exportSequenceJson,
    importSequenceFile,
  };
}
