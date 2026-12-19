/**
 * [ViewModel Layer] Instrument Connection, Display Type / CCSS Correction, Calibration & Catalog
 */

import { computed, ref } from 'vue';
import { SERIAL_DRIVERS, SUPPORTED_CATALOG } from '@/models/catalog';
import { instrumentService } from '@/models/instrumentService';
import type {
  BrowserProtocol,
  DisplayTypeOption,
  InstrumentConnectionMode,
  InstrumentInfo,
  LogEntry,
} from '@/models/types';
import { showToast } from './useAppViewModel';

let logSeq = 1;
let initialized = false;

const connectionMode = ref<InstrumentConnectionMode>(null);
const instrumentInfo = ref<InstrumentInfo | null>(null);
const isCalibrating = ref(false);
const selectedSerialDriver = ref<string>(SERIAL_DRIVERS[0].id);
const logs = ref<LogEntry[]>([]);

// Display / backlight type & CCSS state
const displayTypes = ref<DisplayTypeOption[]>([]);
const selectedDisplayTypeIx = ref<number>(0);
const activeCcssName = ref<string>('');

// Catalog filter reactive state
const catalogSearch = ref('');
const catalogProto = ref<BrowserProtocol | ''>('');
const catalogKind = ref('');
const catalogBrand = ref('');

function pushLog(msg: string, level: 'info' | 'warn' | 'err' = 'info'): void {
  logs.value.push({
    id: logSeq++,
    time: new Date().toLocaleTimeString(),
    level,
    msg,
  });
  if (logs.value.length > 200) logs.value.shift();
}

export interface BrowserCapabilities {
  isSecureContext: boolean;
  webHid: boolean;
  webUsb: boolean;
  webSerial: boolean;
  wasm: boolean;
  allHardwareSupported: boolean;
  anyHardwareSupported: boolean;
}

function detectBrowserCapabilities(): BrowserCapabilities {
  const isSecureContext = typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
  const webHid = Boolean(isSecureContext && nav && 'hid' in nav);
  const webUsb = Boolean(isSecureContext && nav && 'usb' in nav);
  const webSerial = Boolean(isSecureContext && nav && 'serial' in nav);
  const wasm = typeof WebAssembly === 'object';
  return {
    isSecureContext,
    webHid,
    webUsb,
    webSerial,
    wasm,
    allHardwareSupported: isSecureContext && webHid && webUsb && webSerial && wasm,
    anyHardwareSupported: isSecureContext && (webHid || webUsb || webSerial),
  };
}

const browserCapabilities = detectBrowserCapabilities();

function syncFromModel(): void {
  connectionMode.value = instrumentService.mode;
  instrumentInfo.value = instrumentService.info ? { ...instrumentService.info } : null;
  if (instrumentInfo.value) {
    const types = instrumentService.getDisplayTypes();
    displayTypes.value = types;
    const def = types.find((t) => t.isDefault) || types[0];
    selectedDisplayTypeIx.value = def ? def.ix : 0;
  } else {
    displayTypes.value = [];
    selectedDisplayTypeIx.value = 0;
    activeCcssName.value = '';
  }
}

export function useInstrumentViewModel() {
  if (!initialized) {
    initialized = true;
    instrumentService.onLog = (msg, level) => pushLog(msg, level);
    instrumentService.onDisconnect = (name) => {
      syncFromModel();
      showToast(`仪器已断开连接：${name}（请检查 USB 线缆或重新连接）`, 'warn', 5500);
    };
    pushLog('测色引擎已启动，支持 WebHID / WebUSB / Web Serial 多协议测色仪');
    instrumentService.ensureWasmLoaded().catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(`WASM 预加载提示: ${msg}`, 'warn');
    });
  }

  const activeDisplayTypeLabel = computed(() => {
    if (activeCcssName.value) return `CCSS: ${activeCcssName.value}`;
    const found = displayTypes.value.find((t) => t.ix === selectedDisplayTypeIx.value);
    return found ? found.desc : '';
  });

  const catalogBrands = computed(() =>
    Array.from(new Set(SUPPORTED_CATALOG.map((item) => item.brand)))
  );

  const hasCatalogFilter = computed(() =>
    Boolean(
      catalogSearch.value.trim() ||
      catalogProto.value ||
      catalogKind.value ||
      catalogBrand.value
    )
  );

  const filteredCatalog = computed(() => {
    const q = catalogSearch.value.trim().toLowerCase();
    const proto = catalogProto.value;
    const kind = catalogKind.value;
    const brand = catalogBrand.value;

    return SUPPORTED_CATALOG.filter((item) => {
      if (proto && item.proto !== proto) return false;
      if (kind && !item.kind.includes(kind)) return false;
      if (brand && item.brand !== brand) return false;
      if (q) {
        const hay = `${item.brand} ${item.models} ${item.kind} ${item.proto} ${item.vidPid} ${item.note} ${item.spectral ? '380-730nm 光谱' : 'xyz'}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  });

  const catalogCountLabel = computed(() =>
    hasCatalogFilter.value
      ? `已匹配 ${filteredCatalog.value.length} / ${SUPPORTED_CATALOG.length} 项`
      : `共 ${SUPPORTED_CATALOG.length} 项`
  );

  function resetCatalogFilters(): void {
    catalogSearch.value = '';
    catalogProto.value = '';
    catalogKind.value = '';
    catalogBrand.value = '';
  }

  async function connectWebHID(): Promise<void> {
    try {
      const info = await instrumentService.connectWebHID();
      showToast(`已连接 ${info.name}`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(msg, msg.includes('未选择') ? 'info' : 'error', 4500);
    } finally {
      syncFromModel();
    }
  }

  async function connectWebUSB(): Promise<void> {
    try {
      const info = await instrumentService.connectWebUSB(undefined, false);
      showToast(`已连接 ${info.name}`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(msg, msg.includes('未选择') ? 'info' : 'error', 5000);
    } finally {
      syncFromModel();
    }
  }

  async function connectWebSerial(): Promise<void> {
    try {
      const info = await instrumentService.connectWebSerial(selectedSerialDriver.value || 'specbos');
      showToast(`已连接 ${info.name}`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(msg, msg.includes('未选择') ? 'info' : 'error', 4500);
    } finally {
      syncFromModel();
    }
  }

  async function connectSimulator(kind: 'sim-i1pro3' | 'sim-i1d3'): Promise<void> {
    const info = await instrumentService.connectSimulator(kind);
    syncFromModel();
    showToast(`已启动 ${info.name}`, 'success');
  }

  async function selectDisplayType(ix: number): Promise<void> {
    try {
      await instrumentService.setDisplayType(ix);
      selectedDisplayTypeIx.value = ix;
      activeCcssName.value = '';
      const found = displayTypes.value.find((t) => t.ix === ix);
      showToast(`已切换面板校正：${found?.desc || `#${ix}`}`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(msg, 'error', 4500);
    }
  }

  async function importCcssFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      await instrumentService.loadCcssText(text, file.name);
      activeCcssName.value = file.name;
      showToast(`已应用光谱校正文件：${file.name}`, 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(`CCSS 加载失败：${msg}`, 'error', 4500);
    }
  }

  async function calibrateDark(): Promise<void> {
    if (!instrumentInfo.value || isCalibrating.value) return;
    isCalibrating.value = true;
    try {
      await instrumentService.calibrateDark();
      syncFromModel();
      showToast('暗电流 / 零点校准已完成', 'success');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      showToast(msg, 'error', 4500);
    } finally {
      isCalibrating.value = false;
    }
  }

  async function disconnect(): Promise<void> {
    await instrumentService.disconnect();
    syncFromModel();
    pushLog('已断开仪器连接');
    showToast('已断开仪器连接', 'info');
  }

  function clearLogs(): void {
    logs.value = [];
  }

  return {
    browserCapabilities,
    connectionMode,
    instrumentInfo,
    isCalibrating,
    selectedSerialDriver,
    serialDrivers: SERIAL_DRIVERS,
    displayTypes,
    selectedDisplayTypeIx,
    activeCcssName,
    activeDisplayTypeLabel,
    logs,
    catalogSearch,
    catalogProto,
    catalogKind,
    catalogBrand,
    catalogBrands,
    hasCatalogFilter,
    filteredCatalog,
    catalogCountLabel,
    resetCatalogFilters,
    connectWebHID,
    connectWebUSB,
    connectWebSerial,
    connectSimulator,
    selectDisplayType,
    importCcssFile,
    calibrateDark,
    disconnect,
    clearLogs,
    pushLog,
  };
}
