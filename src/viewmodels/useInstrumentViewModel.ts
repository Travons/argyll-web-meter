/**
 * [ViewModel Layer] Instrument Connection, Calibration, Logs & Supported Catalog Filtering
 */

import { computed, ref } from 'vue';
import { SERIAL_DRIVERS, SUPPORTED_CATALOG } from '@/models/catalog';
import { instrumentService } from '@/models/instrumentService';
import type {
  BrowserProtocol,
  InstrumentConnectionMode,
  InstrumentInfo,
  LogEntry,
} from '@/models/types';

let logSeq = 1;
let initialized = false;

const connectionMode = ref<InstrumentConnectionMode>(null);
const instrumentInfo = ref<InstrumentInfo | null>(null);
const isCalibrating = ref(false);
const selectedSerialDriver = ref<string>(SERIAL_DRIVERS[0].id);
const logs = ref<LogEntry[]>([]);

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

function syncFromModel(): void {
  connectionMode.value = instrumentService.mode;
  instrumentInfo.value = instrumentService.info ? { ...instrumentService.info } : null;
}

export function useInstrumentViewModel() {
  if (!initialized) {
    initialized = true;
    instrumentService.onLog = (msg, level) => pushLog(msg, level);
    pushLog('Argyll Web Meter 已启动，支持 WebHID / WebUSB / Web Serial 多协议测色仪');
    instrumentService.ensureWasmLoaded().catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(`WASM 预加载提示: ${msg}`, 'warn');
    });
  }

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
      await instrumentService.connectWebHID();
      syncFromModel();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      alert(msg);
    }
  }

  async function connectWebUSB(): Promise<void> {
    try {
      await instrumentService.connectWebUSB(undefined, false);
      syncFromModel();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      alert(msg);
    }
  }

  async function connectI1Pro3(): Promise<void> {
    try {
      await instrumentService.connectWebUSB([{ vendorId: 0x0765, productId: 0x6009 }], false);
      syncFromModel();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      alert(msg);
    }
  }

  async function connectWebSerial(): Promise<void> {
    try {
      await instrumentService.connectWebSerial(selectedSerialDriver.value || 'specbos');
      syncFromModel();
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      alert(msg);
    }
  }

  async function connectSimulator(kind: 'sim-i1pro3' | 'sim-i1d3'): Promise<void> {
    await instrumentService.connectSimulator(kind);
    syncFromModel();
  }

  async function calibrateDark(): Promise<void> {
    if (!instrumentInfo.value || isCalibrating.value) return;
    isCalibrating.value = true;
    try {
      await instrumentService.calibrateDark();
      syncFromModel();
      alert('暗电流/零点校准已完成！');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      pushLog(msg, 'err');
      alert(msg);
    } finally {
      isCalibrating.value = false;
    }
  }

  async function disconnect(): Promise<void> {
    await instrumentService.disconnect();
    syncFromModel();
    pushLog('已断开仪器连接');
  }

  function clearLogs(): void {
    logs.value = [];
  }

  return {
    connectionMode,
    instrumentInfo,
    isCalibrating,
    selectedSerialDriver,
    serialDrivers: SERIAL_DRIVERS,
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
    connectI1Pro3,
    connectWebSerial,
    connectSimulator,
    calibrateDark,
    disconnect,
    clearLogs,
    pushLog,
  };
}
