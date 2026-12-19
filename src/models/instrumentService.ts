/**
 * [Model Layer] Hardware Transport & ArgyllCMS v3.5.0 WASM Service
 * Pure TypeScript service with zero Vue reactivity dependencies.
 */

import { rgbToTargetXYZ } from './colorScience';
import {
  resolveDriverFromUsb,
  SERIAL_DRIVERS,
  WEBHID_FILTERS,
  WEBUSB_FILTERS,
} from './catalog';
import type {
  ArgyllWasmModule,
  ColorSpaceId,
  GammaMode,
  InstrumentConnectionMode,
  InstrumentInfo,
  RawMeasurement,
  RgbTuple,
  SpectralData,
  UsbDeviceFilter,
} from './types';

function decodeRequestType(bmRequestType: number) {
  const typeBits = (bmRequestType >> 5) & 0x03;
  const recipBits = bmRequestType & 0x1f;
  const requestType = typeBits === 0 ? 'standard' : typeBits === 1 ? 'class' : 'vendor';
  const recipient =
    recipBits === 0 ? 'device' :
    recipBits === 1 ? 'interface' :
    recipBits === 2 ? 'endpoint' : 'other';
  return { requestType, recipient } as const;
}

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(50, ms));
  });
  return Promise.race([promise.finally(() => clearTimeout(timer)), timeoutPromise]);
}

interface CloseableTransport {
  close(): Promise<void>;
}

class WebHidTransport implements CloseableTransport {
  private device: any;
  private queue: Uint8Array[] = [];
  private waiters: Array<(val: Uint8Array | null) => void> = [];
  private _onInputReport: (event: any) => void;

  constructor(device: any) {
    this.device = device;
    this._onInputReport = (event: any) => {
      const bytes = new Uint8Array(
        event.data.buffer,
        event.data.byteOffset,
        event.data.byteLength
      ).slice();
      if (this.waiters.length > 0) {
        this.waiters.shift()!(bytes);
      } else {
        this.queue.push(bytes);
      }
    };
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    this.device.addEventListener('inputreport', this._onInputReport);
  }

  async close(): Promise<void> {
    try {
      this.device.removeEventListener('inputreport', this._onInputReport);
      if (this.device.opened) await this.device.close();
    } catch {
      // ignore close errors
    }
    this.queue = [];
    while (this.waiters.length > 0) this.waiters.shift()!(null);
  }

  async hidWrite(data: Uint8Array, _toutSec: number, reportId = 0): Promise<number> {
    const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    await this.device.sendReport(reportId || 0, payload);
    return payload.length;
  }

  async hidRead(_maxLen: number, toutSec = 2.0): Promise<Uint8Array | null> {
    if (this.queue.length > 0) return this.queue.shift()!;
    const ms = Math.max(100, Math.round((toutSec || 2.0) * 1000));
    return new Promise((resolve) => {
      let settled = false;
      const done = (val: Uint8Array | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        const idx = this.waiters.indexOf(done);
        if (idx >= 0) this.waiters.splice(idx, 1);
        resolve(val);
      };
      const timer = setTimeout(() => done(null), ms);
      this.waiters.push(done);
    });
  }
}

class WebUsbTransport implements CloseableTransport {
  private device: any;
  private interfaceNumber = 0;
  public endpointCount = 0;

  constructor(device: any) {
    this.device = device;
  }

  async open(): Promise<void> {
    if (!this.device.opened) await this.device.open();
    if (this.device.configuration === null) {
      await this.device.selectConfiguration(1);
    }
    const iface = this.device.configuration.interfaces[0];
    this.interfaceNumber = iface ? iface.interfaceNumber : 0;
    this.endpointCount = iface?.alternate?.endpoints?.length || 0;
    await this.device.claimInterface(this.interfaceNumber);
  }

  async close(): Promise<void> {
    try {
      if (this.device.opened) {
        try { await this.device.releaseInterface(this.interfaceNumber); } catch { /* ignore */ }
        await this.device.close();
      }
    } catch {
      // ignore
    }
  }

  async usbControlIn(
    bmRequestType: number,
    request: number,
    value: number,
    index: number,
    length: number,
    toutSec = 5.0
  ): Promise<Uint8Array | null> {
    const { requestType, recipient } = decodeRequestType(bmRequestType);
    const res = await withTimeout<any>(
      this.device.controlTransferIn({ requestType, recipient, request, value, index }, length),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || res.status !== 'ok') return null;
    return res.data
      ? new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength).slice()
      : new Uint8Array(0);
  }

  async usbControlOut(
    bmRequestType: number,
    request: number,
    value: number,
    index: number,
    data: Uint8Array,
    toutSec = 5.0
  ): Promise<number> {
    const { requestType, recipient } = decodeRequestType(bmRequestType);
    const res = await withTimeout<any>(
      this.device.controlTransferOut(
        { requestType, recipient, request, value, index },
        data && data.length > 0 ? data : undefined
      ),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || res.status !== 'ok') return -1;
    return res.bytesWritten ?? (data ? data.length : 0);
  }

  async usbRead(ep: number, length: number, toutSec = 5.0): Promise<Uint8Array | null> {
    const res = await withTimeout<any>(
      this.device.transferIn(ep & 0x0f, length),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || (res.status !== 'ok' && res.status !== 'babble')) return null;
    return res.data
      ? new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength).slice()
      : new Uint8Array(0);
  }

  async usbWrite(ep: number, data: Uint8Array, toutSec = 5.0): Promise<number> {
    const res = await withTimeout<any>(
      this.device.transferOut(ep & 0x0f, data),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || res.status !== 'ok') return -1;
    return res.bytesWritten ?? data.length;
  }

  async usbClearHalt(ep: number): Promise<number> {
    const dir = ep & 0x80 ? 'in' : 'out';
    try { await this.device.clearHalt(dir, ep & 0x0f); } catch { /* ignore */ }
    return 0;
  }
}

class WebSerialTransport implements CloseableTransport {
  private port: any;
  private isOpen = false;
  private currentKey = '';
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private readLoopPromise: Promise<void> | null = null;
  private rxBuffer: number[] = [];
  private rxNotify: Array<() => void> = [];

  constructor(port: any) {
    this.port = port;
  }

  async serialConfigure(
    baudRate = 9600,
    dataBits = 8,
    stopBits = 1,
    parityCode = 0,
    flowCtrl = 0
  ): Promise<number> {
    const parity = parityCode === 2 ? 'even' : parityCode === 1 ? 'odd' : 'none';
    const flowControl = flowCtrl ? 'hardware' : 'none';
    const key = `${baudRate}-${dataBits}-${stopBits}-${parity}-${flowControl}`;
    if (this.isOpen && this.currentKey === key) return 0;

    await this._closePortOnly();
    await this.port.open({ baudRate, dataBits, stopBits, parity, flowControl });
    this.isOpen = true;
    this.currentKey = key;
    this.rxBuffer = [];
    this._startReadLoop();
    return 0;
  }

  private _startReadLoop(): void {
    if (!this.port.readable) return;
    this.reader = this.port.readable.getReader();
    const reader = this.reader!;
    this.readLoopPromise = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            for (let i = 0; i < value.length; i++) this.rxBuffer.push(value[i]);
            this.rxNotify.splice(0).forEach((fn) => fn());
          }
        }
      } catch {
        // Stream cancelled on close or baud switch
      } finally {
        try { reader.releaseLock(); } catch { /* ignore */ }
      }
    })();
  }

  private async _closePortOnly(): Promise<void> {
    if (!this.isOpen) return;
    if (this.reader) {
      try { await this.reader.cancel(); } catch { /* ignore */ }
      this.reader = null;
    }
    if (this.readLoopPromise) {
      try { await this.readLoopPromise; } catch { /* ignore */ }
      this.readLoopPromise = null;
    }
    try { await this.port.close(); } catch { /* ignore */ }
    this.isOpen = false;
    this.currentKey = '';
  }

  async close(): Promise<void> {
    await this._closePortOnly();
    this.rxBuffer = [];
    this.rxNotify.splice(0).forEach((fn) => fn());
  }

  async serialFlush(): Promise<void> {
    this.rxBuffer = [];
  }

  async serialWrite(data: Uint8Array, _toutSec = 2.0): Promise<number> {
    if (!this.isOpen) await this.serialConfigure(9600, 8, 1, 0, 0);
    const writer = this.port.writable.getWriter();
    try {
      await writer.write(data);
      return data.length;
    } finally {
      writer.releaseLock();
    }
  }

  async serialRead(
    maxLen: number,
    tcStr: string | null,
    ntc: number,
    toutSec = 2.0
  ): Promise<Uint8Array | null> {
    if (!this.isOpen) await this.serialConfigure(9600, 8, 1, 0, 0);
    const deadline = performance.now() + Math.max(50, Math.round((toutSec || 2.0) * 1000));
    const tcCodes = tcStr ? Array.from(tcStr).map((ch) => ch.charCodeAt(0)) : null;
    const out: number[] = [];
    let tcHits = 0;

    while (out.length < maxLen) {
      while (this.rxBuffer.length > 0 && out.length < maxLen) {
        const b = this.rxBuffer.shift()!;
        out.push(b);
        if (tcCodes && tcCodes.includes(b)) {
          tcHits++;
          if (ntc > 0 && tcHits >= ntc) return new Uint8Array(out);
        }
        if (!tcCodes && ntc > 0 && out.length >= ntc) return new Uint8Array(out);
      }

      const rem = deadline - performance.now();
      if (rem <= 0) {
        if (out.length > 0 && !tcCodes && ntc === 0) return new Uint8Array(out);
        return out.length > 0 ? new Uint8Array(out) : null;
      }

      await new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          clearTimeout(timer);
          resolve();
        };
        const timer = setTimeout(finish, Math.min(rem, 100));
        this.rxNotify.push(finish);
      });
    }
    return new Uint8Array(out);
  }
}

function synthesizeDisplaySpectrum(r: number, g: number, b: number): SpectralData {
  const wlShort = 380;
  const wlLong = 730;
  const count = 36;
  const rLin = Math.pow(r / 255, 2.2);
  const gLin = Math.pow(g / 255, 2.2);
  const bLin = Math.pow(b / 255, 2.2);
  const values: number[] = [];
  for (let i = 0; i < count; i++) {
    const wl = wlShort + i * 10;
    const bPeak = bLin * 1.15 * Math.exp(-Math.pow((wl - 452) / 16, 2));
    const gPeak = gLin * 0.92 * Math.exp(-Math.pow((wl - 534) / 26, 2));
    const rPeak =
      rLin * 1.08 * Math.exp(-Math.pow((wl - 626) / 18, 2)) +
      rLin * 0.18 * Math.exp(-Math.pow((wl - 605) / 30, 2));
    const noise = (Math.random() - 0.5) * 0.004;
    values.push(Math.max(0, (bPeak + gPeak + rPeak) * 180 + noise));
  }
  return { wlShort, wlLong, count, norm: 1.0, values };
}

export class InstrumentService {
  private wasmModule: ArgyllWasmModule | null = null;
  private wasmReady = false;
  private transport: CloseableTransport | null = null;
  private activeNativeDevice: any = null;
  public mode: InstrumentConnectionMode = null;
  public driverId: string | null = null;
  public info: InstrumentInfo | null = null;
  public onLog?: (msg: string, level: 'info' | 'warn' | 'err') => void;
  public onDisconnect?: (deviceName: string) => void;

  constructor() {
    this.installHardwareDisconnectListeners();
  }

  private installHardwareDisconnectListeners(): void {
    if (typeof navigator === 'undefined') return;
    const nav = navigator as any;
    const handleEvent = async (ev: any) => {
      const dev = ev?.device || ev?.target;
      if (!this.activeNativeDevice || (dev && dev !== this.activeNativeDevice)) return;
      const name = this.info?.name || '测色仪器';
      this.emitLog(`检测到仪器物理断开连接: ${name}`, 'warn');
      await this.disconnect();
      this.onDisconnect?.(name);
    };
    try { nav.hid?.addEventListener?.('disconnect', handleEvent); } catch { /* ignore */ }
    try { nav.usb?.addEventListener?.('disconnect', handleEvent); } catch { /* ignore */ }
    try { nav.serial?.addEventListener?.('disconnect', handleEvent); } catch { /* ignore */ }
  }

  private emitLog(msg: string, level: 'info' | 'warn' | 'err' = 'info'): void {
    this.onLog?.(msg, level);
  }

  async ensureWasmLoaded(): Promise<ArgyllWasmModule> {
    if (this.wasmReady && this.wasmModule) return this.wasmModule;
    const baseUrl = import.meta.env.BASE_URL || '/';
    if (typeof window.createArgyllModule !== 'function') {
      await new Promise<void>((resolve, reject) => {
        const script = document.createElement('script');
        script.src = `${baseUrl}wasm/argyll-driver.js`;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error('无法加载仪器驱动模块 (wasm/argyll-driver.js)'));
        document.head.appendChild(script);
      });
    }
    this.wasmModule = await window.createArgyllModule!({
      locateFile: (path: string) => `${baseUrl}wasm/${path}`,
    });
    this.wasmModule.onArgyllLog = (lvl, text) => {
      this.emitLog(text.trim(), lvl >= 2 ? 'warn' : 'info');
    };
    this.wasmReady = true;
    this.emitLog('仪器驱动引擎已就绪（支持 16 个驱动家族）');
    return this.wasmModule;
  }

  async connectWebHID(specificFilters?: UsbDeviceFilter[]): Promise<InstrumentInfo> {
    const nav = navigator as any;
    if (!('hid' in nav)) {
      throw new Error('当前浏览器不支持 WebHID API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    const devices = await nav.hid.requestDevice({
      filters: specificFilters || WEBHID_FILTERS,
    });
    if (!devices || devices.length === 0) throw new Error('未选择任何 WebHID 测色设备。');

    const device = devices[0];
    const match = resolveDriverFromUsb(device.vendorId, device.productId, 2);
    if (!match) {
      throw new Error(`未识别的 WebHID 设备 (VID:0x${device.vendorId.toString(16)}, PID:0x${device.productId.toString(16)})`);
    }

    // Only disconnect any previously active instrument AFTER user confirmed a valid new device
    await this.disconnect();
    this.emitLog(`已授权 WebHID 设备: ${device.productName || match.label} (驱动: ${match.driverId})`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebHidTransport(device);
    await transport.open();
    this.activeNativeDevice = device;
    this.transport = transport;
    mod.webTransport = transport;

    this.emitLog(`正在通过 [${match.driverId}] 驱动初始化握手与 EEPROM 校准数据...`);
    const rc: number = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [match.driverId, device.vendorId, device.productId, 2, 1, 0],
      { async: true }
    );
    if (rc !== 0) {
      const err: string = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${match.driverId} 初始化失败 (code=${rc})`);
    }
    return this.finalizeConnected('webhid', match.driverId, device.productName || match.label, 'WebHID');
  }

  async connectWebUSB(specificFilters?: UsbDeviceFilter[], highRes = false): Promise<InstrumentInfo> {
    const nav = navigator as any;
    if (!('usb' in nav)) {
      throw new Error('当前浏览器不支持 WebUSB API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    let device: any;
    try {
      device = await nav.usb.requestDevice({
        filters: specificFilters || WEBUSB_FILTERS,
      });
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        throw new Error('未选择任何 WebUSB 测色设备。');
      }
      throw new Error(`选择 WebUSB 设备失败：${err?.message || String(err)}`);
    }
    if (!device) throw new Error('未选择任何 WebUSB 测色设备。');

    // Disconnect previous instrument only after user selected a device
    await this.disconnect();

    const mod = await this.ensureWasmLoaded();
    const transport = new WebUsbTransport(device);
    try {
      await transport.open();
    } catch (err: any) {
      const msg = err?.message || String(err);
      if (/access denied/i.test(msg)) {
        throw new Error('WebUSB 权限被拒绝：Windows 请在右上角「支持清单与指南」中下载并运行「一键 WinUSB 配置工具」；Linux 请配置 udev 规则。');
      }
      if (/claimInterface|unable to claim/i.test(msg)) {
        throw new Error('无法占用 USB 接口：请先关闭正在使用该仪器的官方软件或后台服务（如 X-Rite Device Services）。');
      }
      throw new Error(`打开 WebUSB 设备失败：${msg}`);
    }
    const match = resolveDriverFromUsb(device.vendorId, device.productId, transport.endpointCount);
    if (!match) {
      await transport.close();
      throw new Error(`未识别的 WebUSB 设备 (VID:0x${device.vendorId.toString(16)}, PID:0x${device.productId.toString(16)})`);
    }

    this.emitLog(`已授权 WebUSB 设备: ${device.productName || match.label} (驱动: ${match.driverId}, 端点数: ${transport.endpointCount})`);
    this.activeNativeDevice = device;
    this.transport = transport;
    mod.webTransport = transport;

    this.emitLog(`正在通过 [${match.driverId}] 驱动初始化硬件与校准表...`);
    const rc: number = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [match.driverId, device.vendorId, device.productId, transport.endpointCount || 5, 0, highRes ? 1 : 0],
      { async: true }
    );
    if (rc !== 0) {
      const err: string = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${match.driverId} 初始化失败 (code=${rc})`);
    }
    return this.finalizeConnected('webusb', match.driverId, device.productName || match.label, 'WebUSB');
  }

  async connectWebSerial(driverId = 'specbos'): Promise<InstrumentInfo> {
    const nav = navigator as any;
    if (!('serial' in nav)) {
      throw new Error('当前浏览器不支持 Web Serial API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    let port: any;
    try {
      port = await nav.serial.requestPort();
    } catch (err: any) {
      if (err?.name === 'NotFoundError') {
        throw new Error('未选择任何串口测色设备。');
      }
      throw new Error(`选择串口设备失败：${err?.message || String(err)}`);
    }
    if (!port) throw new Error('未选择任何串口测色设备。');

    await this.disconnect();

    const serialMeta = SERIAL_DRIVERS.find((d) => d.id === driverId) || { id: driverId, label: driverId };
    this.emitLog(`已授权 Web Serial 端口，准备以 [${serialMeta.label}] 协议握手...`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebSerialTransport(port);
    this.activeNativeDevice = port;
    this.transport = transport;
    mod.webTransport = transport;

    const rc: number = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [driverId, 0, 0, 0, 2, 0],
      { async: true }
    );
    if (rc !== 0) {
      const err: string = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${driverId} 串口握手失败 (code=${rc})`);
    }
    return this.finalizeConnected('webserial', driverId, serialMeta.label, 'Web Serial');
  }

  async connectSimulator(kind: 'sim-i1pro3' | 'sim-i1d3' = 'sim-i1pro3'): Promise<InstrumentInfo> {
    await this.disconnect();
    try { await this.ensureWasmLoaded(); } catch { /* ignore */ }

    const isSpec = kind === 'sim-i1pro3';
    this.mode = kind;
    this.driverId = kind;
    this.info = {
      name: isSpec ? 'X-Rite i1Pro 3 Plus (模拟)' : 'X-Rite i1Display Pro (模拟)',
      family: isSpec ? '虚拟光谱仪 · 380–730nm' : '虚拟色度计 · 三刺激值',
      serial: isSpec ? 'SIM-I1P3-2026001' : 'SIM-I1D3-2026001',
      hasSpectral: isSpec,
      needsCalibration: isSpec,
      isSimulated: true,
    };
    this.emitLog(`已启动模拟仪器: ${this.info.name}`);
    return this.info;
  }

  async calibrateDark(): Promise<void> {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      await new Promise((r) => setTimeout(r, 600));
      this.info = { ...this.info, needsCalibration: false };
      this.emitLog('模拟暗校准完成');
      return;
    }
    this.emitLog('正在执行仪器暗电流/零点校准...');
    const rc: number = await this.wasmModule!.ccall('argyll_calibrate_dark', 'number', [], [], { async: true });
    if (rc !== 0) {
      const err: string = this.wasmModule!.ccall('argyll_get_last_error', 'string', [], []);
      throw new Error(err || `校准失败 (code=${rc})`);
    }
    this.info = { ...this.info, needsCalibration: false };
    this.emitLog('仪器校准完成');
  }

  async measurePatch(
    rgb: RgbTuple,
    options: { colorSpace?: ColorSpaceId; gammaMode?: GammaMode; fastSim?: boolean } = {}
  ): Promise<RawMeasurement> {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      await new Promise((r) => setTimeout(r, options.fastSim ? 50 : 160));
      const [r, g, b] = rgb;
      const peakY = 248.5;
      const blackY = 0.16;
      const [tx, ty, tz] = rgbToTargetXYZ(
        r, g, b,
        options.colorSpace || 'srgb',
        options.gammaMode || 'srgb',
        peakY
      );
      const noise = () => (Math.random() - 0.5) * 0.006;
      const X = Math.max(0.01, tx * (1.007 + noise()) + blackY * 0.95);
      const Y = Math.max(0.01, ty * (1.000 + noise()) + blackY);
      const Z = Math.max(0.01, tz * (0.986 + noise()) + blackY * 1.12);
      const res: RawMeasurement = { ok: true, X, Y, Z };
      if (this.info.hasSpectral) {
        res.spectrum = synthesizeDisplaySpectrum(r, g, b);
      }
      return res;
    }

    const resStr: string = await this.wasmModule!.ccall('argyll_measure_spot', 'string', [], [], { async: true });
    const parsed: RawMeasurement = JSON.parse(resStr);
    if (!parsed.ok) throw new Error(parsed.error || '测量失败');
    return parsed;
  }

  getDisplayTypes(): Array<{ ix: number; desc: string; isDefault: boolean; isRefresh: boolean }> {
    if (!this.info) return [];
    if (this.info.isSimulated) {
      if (this.mode === 'sim-i1d3') {
        return [
          { ix: 0, desc: 'LCD White LED (WLED) [默认]', isDefault: true, isRefresh: false },
          { ix: 1, desc: 'LCD Wide-Gamut PFS Phosphor (DCI-P3)', isDefault: false, isRefresh: false },
          { ix: 2, desc: 'OLED / QD-OLED', isDefault: false, isRefresh: false },
          { ix: 3, desc: 'LCD Quantum Dot (QLED / Mini-LED)', isDefault: false, isRefresh: false },
        ];
      }
      return [];
    }
    if (!this.wasmModule || !this.wasmReady) return [];
    try {
      const jsonStr: string = this.wasmModule.ccall('argyll_get_display_types', 'string', [], []);
      return JSON.parse(jsonStr || '[]');
    } catch {
      return [];
    }
  }

  async setDisplayType(ix: number): Promise<void> {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      this.emitLog(`已切换模拟面板背光类型 (#${ix})`);
      return;
    }
    const rc: number = await this.wasmModule!.ccall(
      'argyll_set_display_type',
      'number',
      ['number'],
      [ix],
      { async: true }
    );
    if (rc !== 0) {
      const err: string = this.wasmModule!.ccall('argyll_get_last_error', 'string', [], []);
      throw new Error(err || `切换面板类型失败 (code=${rc})`);
    }
    this.emitLog(`已应用仪器面板/背光校准类型 (#${ix})`);
  }

  async loadCcssText(ccssText: string, fileName = 'custom.ccss'): Promise<void> {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      this.emitLog(`模拟模式已加载光谱校正文件: ${fileName}`);
      return;
    }
    const rc: number = await this.wasmModule!.ccall(
      'argyll_load_ccss',
      'number',
      ['string'],
      [ccssText],
      { async: true }
    );
    if (rc !== 0) {
      const err: string = this.wasmModule!.ccall('argyll_get_last_error', 'string', [], []);
      throw new Error(err || `加载 CCSS 光谱校正文件失败 (code=${rc})`);
    }
    this.emitLog(`已加载 CCSS 光谱校正文件: ${fileName}`);
  }

  async disconnect(): Promise<void> {
    if (this.wasmModule && this.wasmReady && !this.info?.isSimulated) {
      try {
        await this.wasmModule.ccall('argyll_close', null, [], [], { async: true });
      } catch {
        /* ignore */
      }
      this.wasmModule.webTransport = undefined;
    }
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
    }
    this.activeNativeDevice = null;
    this.mode = null;
    this.driverId = null;
    this.info = null;
  }

  private finalizeConnected(
    mode: InstrumentConnectionMode,
    driverId: string,
    fallbackName: string,
    protoLabel: string
  ): InstrumentInfo {
    const infoStr: string = this.wasmModule!.ccall('argyll_get_info', 'string', [], []);
    const parsed = JSON.parse(infoStr);
    this.mode = mode;
    this.driverId = driverId;
    this.info = {
      name: parsed.type && parsed.type !== 'Unknown' ? parsed.type : fallbackName,
      family: `${protoLabel} · ${driverId}`,
      serial: parsed.serial || 'N/A',
      hasSpectral: Boolean(parsed.hasSpectral),
      needsCalibration: Boolean(parsed.needsCalibration),
      isSimulated: false,
    };
    this.emitLog(`连接成功: ${this.info.name} (S/N: ${this.info.serial}, 光谱: ${this.info.hasSpectral ? '支持' : '无'})`);
    return this.info;
  }
}

/** Shared singleton Model service instance */
export const instrumentService = new InstrumentService();
