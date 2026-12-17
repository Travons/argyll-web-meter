/**
 * WebHID (i1Display series) & WebUSB (i1Pro 3 / Plus) transport layer
 * for the compiled ArgyllCMS v3.5.0 WebAssembly driver, plus a high-fidelity
 * simulator mode for testing without physical hardware.
 */

import { rgbToTargetXYZ, COLOR_SPACES } from './color-science.js';

function decodeRequestType(bmRequestType) {
  const typeBits = (bmRequestType >> 5) & 0x03;
  const recipBits = bmRequestType & 0x1f;
  const requestType = typeBits === 0 ? 'standard' : typeBits === 1 ? 'class' : 'vendor';
  const recipient =
    recipBits === 0 ? 'device' :
    recipBits === 1 ? 'interface' :
    recipBits === 2 ? 'endpoint' : 'other';
  return { requestType, recipient };
}

function withTimeout(promise, ms, fallback = null) {
  let timer;
  const timeoutPromise = new Promise((resolve) => {
    timer = setTimeout(() => resolve(fallback), Math.max(50, ms));
  });
  return Promise.race([
    promise.finally(() => clearTimeout(timer)),
    timeoutPromise,
  ]);
}

/** Chrome WebHID transport for X-Rite i1Display Pro / Plus / ColorChecker Display */
class WebHidTransport {
  constructor(device) {
    this.device = device;
    this.queue = [];
    this.waiters = [];
    this._onInputReport = (event) => {
      const bytes = new Uint8Array(
        event.data.buffer,
        event.data.byteOffset,
        event.data.byteLength
      ).slice();
      if (this.waiters.length > 0) {
        const resolve = this.waiters.shift();
        resolve(bytes);
      } else {
        this.queue.push(bytes);
      }
    };
  }

  async open() {
    if (!this.device.opened) {
      await this.device.open();
    }
    this.device.addEventListener('inputreport', this._onInputReport);
  }

  async close() {
    try {
      this.device.removeEventListener('inputreport', this._onInputReport);
      if (this.device.opened) await this.device.close();
    } catch (_) {}
    this.queue = [];
    while (this.waiters.length > 0) {
      this.waiters.shift()(null);
    }
  }

  async hidWrite(data, _toutSec, reportId = 0) {
    const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    await this.device.sendReport(reportId || 0, payload);
    return payload.length;
  }

  async hidRead(_maxLen, toutSec = 2.0) {
    if (this.queue.length > 0) {
      return this.queue.shift();
    }
    const ms = Math.max(100, Math.round((toutSec || 2.0) * 1000));
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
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

/** Chrome WebUSB transport for X-Rite i1Pro 3 / i1Pro 3 Plus */
class WebUsbTransport {
  constructor(device) {
    this.device = device;
    this.interfaceNumber = 0;
  }

  async open() {
    if (!this.device.opened) {
      await this.device.open();
    }
    if (this.device.configuration === null) {
      await this.device.selectConfiguration(1);
    }
    const iface = this.device.configuration.interfaces[0];
    this.interfaceNumber = iface ? iface.interfaceNumber : 0;
    await this.device.claimInterface(this.interfaceNumber);
  }

  async close() {
    try {
      if (this.device.opened) {
        try { await this.device.releaseInterface(this.interfaceNumber); } catch (_) {}
        await this.device.close();
      }
    } catch (_) {}
  }

  async usbControlIn(bmRequestType, request, value, index, length, toutSec = 5.0) {
    const { requestType, recipient } = decodeRequestType(bmRequestType);
    const res = await withTimeout(
      this.device.controlTransferIn({ requestType, recipient, request, value, index }, length),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || res.status !== 'ok') return null;
    return res.data
      ? new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength).slice()
      : new Uint8Array(0);
  }

  async usbControlOut(bmRequestType, request, value, index, data, toutSec = 5.0) {
    const { requestType, recipient } = decodeRequestType(bmRequestType);
    const res = await withTimeout(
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

  async usbRead(ep, length, toutSec = 5.0) {
    const epNum = ep & 0x0f;
    const res = await withTimeout(
      this.device.transferIn(epNum, length),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res) return null;
    if (res.status !== 'ok' && res.status !== 'babble') return null;
    return res.data
      ? new Uint8Array(res.data.buffer, res.data.byteOffset, res.data.byteLength).slice()
      : new Uint8Array(0);
  }

  async usbWrite(ep, data, toutSec = 5.0) {
    const epNum = ep & 0x0f;
    const res = await withTimeout(
      this.device.transferOut(epNum, data),
      (toutSec || 5.0) * 1000,
      null
    );
    if (!res || res.status !== 'ok') return -1;
    return res.bytesWritten ?? data.length;
  }

  async usbClearHalt(ep) {
    const dir = (ep & 0x80) ? 'in' : 'out';
    try {
      await this.device.clearHalt(dir, ep & 0x0f);
    } catch (_) {}
    return 0;
  }
}

/** Realistic simulated spectral power distribution (380..730nm, 36 bands @ 10nm) */
function synthesizeDisplaySpectrum(r, g, b) {
  const wlShort = 380;
  const wlLong = 730;
  const count = 36;
  const rLin = Math.pow(r / 255, 2.2);
  const gLin = Math.pow(g / 255, 2.2);
  const bLin = Math.pow(b / 255, 2.2);
  const values = [];
  for (let i = 0; i < count; i++) {
    const wl = wlShort + i * 10;
    // Wide-gamut WLED / QLED-like 3-channel SPD peaks (450nm B, 535nm G, 628nm R)
    const bPeak = bLin * 1.15 * Math.exp(-Math.pow((wl - 452) / 16, 2));
    const gPeak = gLin * 0.92 * Math.exp(-Math.pow((wl - 534) / 26, 2));
    const rPeak = rLin * 1.08 * Math.exp(-Math.pow((wl - 626) / 18, 2)) +
                  rLin * 0.18 * Math.exp(-Math.pow((wl - 605) / 30, 2));
    const noise = (Math.random() - 0.5) * 0.004;
    values.push(Math.max(0, (bPeak + gPeak + rPeak) * 180 + noise));
  }
  return { wlShort, wlLong, count, norm: 1.0, values };
}

/**
 * Unified Instrument Manager supporting:
 *  - Real X-Rite i1Display series via WebHID + ArgyllCMS WASM
 *  - Real X-Rite i1Pro 3 / i1Pro 3 Plus via WebUSB + ArgyllCMS WASM
 *  - High-fidelity Simulator (i1Pro 3 Plus / i1Display Pro) for demo & verification
 */
export class InstrumentManager {
  constructor() {
    this.wasmModule = null;
    this.wasmReady = false;
    this.transport = null;
    this.mode = null; // 'i1d3' | 'i1pro3' | 'sim-i1pro3' | 'sim-i1d3'
    this.info = null;
    this.logs = [];
    this.onLog = null;
  }

  log(msg, level = 'info') {
    const entry = { time: new Date().toLocaleTimeString(), level, msg };
    this.logs.push(entry);
    if (this.logs.length > 200) this.logs.shift();
    if (this.onLog) this.onLog(entry);
  }

  async ensureWasmLoaded() {
    if (this.wasmReady && this.wasmModule) return this.wasmModule;
    if (typeof window.createArgyllModule !== 'function') {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = './wasm/argyll-driver.js';
        script.onload = resolve;
        script.onerror = () => reject(new Error('无法加载 ArgyllCMS WASM 驱动模块 (wasm/argyll-driver.js)'));
        document.head.appendChild(script);
      });
    }
    this.wasmModule = await window.createArgyllModule({
      locateFile: (path) => `./wasm/${path}`,
    });
    this.wasmModule.onArgyllLog = (lvl, text) => {
      this.log(text.trim(), lvl >= 2 ? 'warn' : 'info');
    };
    this.wasmReady = true;
    this.log('ArgyllCMS v3.5.0 WebAssembly 驱动引擎已就绪');
    return this.wasmModule;
  }

  /** Connect real X-Rite i1Display Pro / Plus / ColorChecker Display via WebHID */
  async connectI1Display() {
    if (!('hid' in navigator)) {
      throw new Error('当前浏览器不支持 WebHID API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    await this.disconnect();
    const devices = await navigator.hid.requestDevice({
      filters: [{ vendorId: 0x0765, productId: 0x5020 }],
    });
    if (!devices || devices.length === 0) {
      throw new Error('未选择任何 i1Display 设备。');
    }
    const device = devices[0];
    this.log(`已授权 WebHID 设备: ${device.productName || 'X-Rite i1Display'} (0x0765:0x5020)`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebHidTransport(device);
    await transport.open();
    this.transport = transport;
    mod.webTransport = transport;

    this.log('正在通过 ArgyllCMS i1d3 驱动初始化握手与 EEPROM 校准矩阵...');
    const rc = await mod.ccall(
      'argyll_open_i1d3',
      'number',
      ['number', 'number'],
      [device.vendorId, device.productId],
      { async: true }
    );
    if (rc !== 0) {
      const err = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `i1d3 初始化失败 (code=${rc})`);
    }

    const infoStr = mod.ccall('argyll_get_info', 'string', [], []);
    const parsed = JSON.parse(infoStr);
    this.mode = 'i1d3';
    this.info = {
      name: device.productName || parsed.type || 'X-Rite i1Display Pro',
      family: 'i1Display 色度计 (WebHID)',
      serial: parsed.serial || 'N/A',
      hasSpectral: false,
      needsCalibration: false,
      isSimulated: false,
    };
    this.log(`连接成功: ${this.info.name} (S/N: ${this.info.serial})`);
    return this.info;
  }

  /** Connect real X-Rite i1Pro 3 / i1Pro 3 Plus via WebUSB */
  async connectI1Pro3(highRes = false) {
    if (!('usb' in navigator)) {
      throw new Error('当前浏览器不支持 WebUSB API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    await this.disconnect();
    const device = await navigator.usb.requestDevice({
      filters: [{ vendorId: 0x0765, productId: 0x6009 }],
    });
    if (!device) {
      throw new Error('未选择任何 i1Pro 3 设备。');
    }
    this.log(`已授权 WebUSB 设备: ${device.productName || 'X-Rite i1Pro 3'} (0x0765:0x6009)`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebUsbTransport(device);
    await transport.open();
    this.transport = transport;
    mod.webTransport = transport;

    this.log('正在通过 ArgyllCMS i1pro3 驱动读取 EEPROM 光谱校准数据...');
    const rc = await mod.ccall(
      'argyll_open_i1pro3',
      'number',
      ['number', 'number', 'number'],
      [device.vendorId, device.productId, highRes ? 1 : 0],
      { async: true }
    );
    if (rc !== 0) {
      const err = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `i1Pro 3 初始化失败 (code=${rc})`);
    }

    const infoStr = mod.ccall('argyll_get_info', 'string', [], []);
    const parsed = JSON.parse(infoStr);
    this.mode = 'i1pro3';
    this.info = {
      name: device.productName || parsed.type || 'X-Rite i1Pro 3',
      family: 'i1Pro 3 光谱仪 (WebUSB)',
      serial: parsed.serial || 'N/A',
      hasSpectral: true,
      needsCalibration: parsed.needsCalibration ?? true,
      isSimulated: false,
    };
    this.log(`连接成功: ${this.info.name} (S/N: ${this.info.serial})`);
    return this.info;
  }

  /** Connect simulated instrument (works without physical hardware) */
  async connectSimulator(kind = 'sim-i1pro3') {
    await this.disconnect();
    // Still load WASM silently if available to verify engine status
    try { await this.ensureWasmLoaded(); } catch (_) {}

    const isSpec = kind === 'sim-i1pro3';
    this.mode = kind;
    this.info = {
      name: isSpec ? 'X-Rite i1Pro 3 Plus (模拟)' : 'X-Rite i1Display Pro (模拟)',
      family: isSpec ? '虚拟光谱仪 · 380–730nm' : '虚拟色度计 · 三刺激值',
      serial: isSpec ? 'SIM-I1P3-2026001' : 'SIM-I1D3-2026001',
      hasSpectral: isSpec,
      needsCalibration: false,
      isSimulated: true,
    };
    this.log(`已启动模拟仪器: ${this.info.name}`);
    return this.info;
  }

  async calibrateDark() {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      await new Promise((r) => setTimeout(r, 600));
      this.info.needsCalibration = false;
      this.log('模拟暗校准完成');
      return;
    }
    this.log('正在执行仪器暗电流校准...');
    const rc = await this.wasmModule.ccall('argyll_calibrate_dark', 'number', [], [], { async: true });
    if (rc !== 0) {
      const err = this.wasmModule.ccall('argyll_get_last_error', 'string', [], []);
      throw new Error(err || `暗校准失败 (code=${rc})`);
    }
    this.info.needsCalibration = false;
    this.log('暗电流校准完成');
  }

  /** Measure currently displayed RGB patch */
  async measurePatch(rgb, options = {}) {
    if (!this.info) throw new Error('尚未连接仪器');
    if (this.info.isSimulated) {
      await new Promise((r) => setTimeout(r, options.fastSim ? 60 : 180));
      const [r, g, b] = rgb;
      const peakY = 248.5;
      const blackY = 0.16;
      const space = options.colorSpace || 'srgb';
      const gamma = options.gammaMode || 'srgb';
      const [tx, ty, tz] = rgbToTargetXYZ(r, g, b, space, gamma, peakY);

      // Add subtle realistic display characteristics: slight warm white shift (+0.8% R, -1.2% B),
      // tiny gamma deviation, black floor, and realistic sensor noise
      const noise = () => (Math.random() - 0.5) * 0.006;
      const X = Math.max(0.01, tx * (1.007 + noise()) + blackY * 0.95);
      const Y = Math.max(0.01, ty * (1.000 + noise()) + blackY);
      const Z = Math.max(0.01, tz * (0.986 + noise()) + blackY * 1.12);

      const res = { ok: true, X, Y, Z };
      if (this.info.hasSpectral) {
        res.spectrum = synthesizeDisplaySpectrum(r, g, b);
      }
      return res;
    }

    const resStr = await this.wasmModule.ccall('argyll_measure_spot', 'string', [], [], { async: true });
    const parsed = JSON.parse(resStr);
    if (!parsed.ok) {
      throw new Error(parsed.error || '测量失败');
    }
    return parsed;
  }

  async disconnect() {
    if (this.wasmModule && this.wasmReady && !this.info?.isSimulated) {
      try {
        this.wasmModule.ccall('argyll_close', null, [], []);
      } catch (_) {}
      this.wasmModule.webTransport = null;
    }
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
    }
    this.mode = null;
    this.info = null;
  }
}
