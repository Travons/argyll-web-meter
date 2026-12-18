/**
 * Multi-Protocol Hardware Transport Layer for ArgyllCMS v3.5.0 WebAssembly
 *
 * Supports:
 *  - Chrome WebHID API   (i1Display Pro/Plus/Calibrite, Huey, ColorHug/ColorHug2)
 *  - Chrome WebUSB API   (i1Pro 3/Plus, i1Pro 1/2, i1Monitor, ColorMunki/i1Studio,
 *                         SpyderX/X2/2024/3, i1Display 1/2, ColorMunki Smile,
 *                         DTP94/DTP92, Image Engineering EX1, Colorimètre HCFR)
 *  - Chrome Web Serial   (JETI specbos 1201/1211/2501, JETI spectraval 1501/1511,
 *                         Klein K10-A/K-10/K-8/K-1, Spectrolino, DTP92 Serial)
 *  - Virtual Simulator   (High-fidelity i1Pro 3 Plus & i1Display Pro demo mode)
 */

import { rgbToTargetXYZ } from './color-science.js';

export const WEBHID_FILTERS = [
  { vendorId: 0x0765, productId: 0x5020 }, // X-Rite / Calibrite i1Display Pro / Plus / ColorMunki Display
  { vendorId: 0x0971, productId: 0x2005 }, // GretagMacbeth / Pantone Huey
  { vendorId: 0x0765, productId: 0x5001 }, // Lenovo HueyL (W700ds)
  { vendorId: 0x0765, productId: 0x5010 }, // Lenovo HueyL (W530)
  { vendorId: 0x273f, productId: 0x1001 }, // Hughski ColorHug
  { vendorId: 0x273f, productId: 0x1004 }, // Hughski ColorHug2
  { vendorId: 0x04d8, productId: 0xf8da }, // Hughski ColorHug (legacy)
];

export const WEBUSB_FILTERS = [
  { vendorId: 0x0765, productId: 0x6009 }, // X-Rite i1Pro 3 / i1Pro 3 Plus
  { vendorId: 0x0971, productId: 0x2000 }, // X-Rite i1Pro / i1Pro 2 (EFI ES-1000 / ES-2000)
  { vendorId: 0x0971, productId: 0x2001 }, // GretagMacbeth Eye-One Monitor
  { vendorId: 0x0971, productId: 0x2007 }, // X-Rite ColorMunki Design / Photo
  { vendorId: 0x0765, productId: 0x6008 }, // X-Rite i1Studio / ColorChecker Studio
  { vendorId: 0x085c, productId: 0x0a00 }, // Datacolor SpyderX
  { vendorId: 0x085c, productId: 0x0a0a }, // Datacolor SpyderX2
  { vendorId: 0x085c, productId: 0x0a0b }, // Datacolor Spyder & SpyderPRO (2024)
  { vendorId: 0x085c, productId: 0x0300 }, // Datacolor Spyder 3
  { vendorId: 0x0971, productId: 0x2003 }, // X-Rite Eye-One Display 2 / LT
  { vendorId: 0x0670, productId: 0x0001 }, // Sequel / Eye-One Display 1 / MonacoOPTIX
  { vendorId: 0x0765, productId: 0x6003 }, // X-Rite ColorMunki Smile
  { vendorId: 0x0765, productId: 0xd094 }, // X-Rite DTP94 Optix XR / XR2 / Pro
  { vendorId: 0x0765, productId: 0xd092 }, // X-Rite DTP92Q (USB)
  { vendorId: 0x2457, productId: 0x4000 }, // Image Engineering EX1
  { vendorId: 0x04db, productId: 0x005b }, // Colorimètre HCFR
];

export const SERIAL_DRIVERS = [
  { id: 'specbos', label: 'JETI specbos 1211 / 1201 (FTDI 串口)', hasSpectral: true },
  { id: 'specbos2501', label: 'JETI specbos 2501 (FTDI 串口)', hasSpectral: true },
  { id: 'spectraval', label: 'JETI spectraval 1511 / 1501 (USB/蓝牙串口)', hasSpectral: true },
  { id: 'kleink10', label: 'Klein K10-A / K-10 / K-8 / K-1 (FTDI 串口)', hasSpectral: false },
  { id: 'spectrolino', label: 'GretagMacbeth Spectrolino (RS-232 串口)', hasSpectral: true },
  { id: 'dtp92', label: 'X-Rite DTP92 (RS-232 串口)', hasSpectral: false },
];

export const SUPPORTED_CATALOG = [
  // WebHID
  { brand: 'X-Rite / Calibrite', models: 'i1Display Pro / Pro Plus / Studio、ColorMunki Display、ColorChecker Display (Pro/Plus)', kind: '色度计', proto: 'WebHID', vidPid: '0765:5020', spectral: false, note: '免换驱动，已真机验证' },
  { brand: 'GretagMacbeth / Lenovo', models: 'Huey、Lenovo W 系列笔记本内置 Huey', kind: '色度计', proto: 'WebHID', vidPid: '0971:2005 / 0765:5001,5010', spectral: false, note: '免换驱动' },
  { brand: 'Hughski', models: 'ColorHug、ColorHug2', kind: '色度计', proto: 'WebHID', vidPid: '273F:1001 / 1004', spectral: false, note: '免换驱动' },
  // WebUSB
  { brand: 'X-Rite', models: 'i1Pro 3、i1Pro 3 Plus（含 EFI ES-3000）', kind: '光谱仪', proto: 'WebUSB', vidPid: '0765:6009', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite / GretagMacbeth', models: 'i1Pro 2 (EFI ES-2000)、Eye-One Pro (Rev A–D)、Eye-One Monitor', kind: '光谱仪', proto: 'WebUSB', vidPid: '0971:2000 / 2001', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite / Calibrite', models: 'ColorMunki Design / Photo、i1Studio、ColorChecker Studio', kind: '光谱仪', proto: 'WebUSB', vidPid: '0971:2007 / 0765:6008', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'Datacolor', models: 'SpyderX、SpyderX2、Spyder & SpyderPRO (2024)', kind: '色度计', proto: 'WebUSB', vidPid: '085C:0A00 / 0A0A / 0A0B', spectral: false, note: '免外部校准文件；Win 需 WinUSB' },
  { brand: 'Datacolor', models: 'Spyder 3', kind: '色度计', proto: 'WebUSB', vidPid: '085C:0300', spectral: false, note: 'Win 需 WinUSB（Spyder 2/4/5 需外部固件）' },
  { brand: 'X-Rite / GretagMacbeth', models: 'Eye-One Display 1 / 2 / LT、ColorMunki Smile、MonacoOPTIX', kind: '色度计', proto: 'WebUSB', vidPid: '0971:2003 / 0670:0001 / 0765:6003', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite', models: 'DTP94 (Optix XR / XR2 / Pro)、DTP92Q', kind: '色度计', proto: 'WebUSB', vidPid: '0765:D094 / D092', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'Image Engineering', models: 'EX1 远程光谱辐射计', kind: '光谱仪', proto: 'WebUSB', vidPid: '2457:4000', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'HCFR', models: 'Colorimètre HCFR', kind: '色度计', proto: 'WebUSB', vidPid: '04DB:005B', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  // Web Serial
  { brand: 'JETI', models: 'specbos 1211 / 1201 / 2501、spectraval 1511 / 1501', kind: '光谱辐射计', proto: 'Web Serial', vidPid: 'FTDI VCP / 蓝牙串口', spectral: true, note: '免换 WinUSB，直接选择串口' },
  { brand: 'Klein Instruments', models: 'K10-A、K-10、K-8、K-1', kind: '色度计', proto: 'Web Serial', vidPid: 'FTDI VCP 串口', spectral: false, note: '免换 WinUSB，直接选择串口' },
  { brand: 'GretagMacbeth', models: 'Spectrolino（发射光模式）', kind: '光谱仪', proto: 'Web Serial', vidPid: 'RS-232 串口', spectral: true, note: '需 USB 转串口线' },
];

function resolveDriverFromUsb(vid, pid, nep = 0) {
  if (vid === 0x0765) {
    if (pid === 0x5020) return { driverId: 'i1d3', label: 'X-Rite i1Display 系列' };
    if (pid === 0x5001 || pid === 0x5010) return { driverId: 'huey', label: 'Lenovo Huey 色度计' };
    if (pid === 0x6009) return { driverId: 'i1pro3', label: 'X-Rite i1Pro 3 / Plus' };
    if (pid === 0x6008) return { driverId: 'munki', label: 'X-Rite i1Studio / ColorChecker Studio' };
    if (pid === 0x6003) return { driverId: 'smile', label: 'X-Rite ColorMunki Smile' };
    if (pid === 0xd094) return { driverId: 'dtp94', label: 'X-Rite DTP94 Optix XR' };
    if (pid === 0xd092) return { driverId: 'dtp92', label: 'X-Rite DTP92Q' };
  }
  if (vid === 0x0971) {
    if (pid === 0x2000) return nep >= 5
      ? { driverId: 'i1pro2', label: 'X-Rite i1Pro 2 (EFI ES-2000)' }
      : { driverId: 'i1pro', label: 'GretagMacbeth Eye-One Pro' };
    if (pid === 0x2001) return { driverId: 'i1monitor', label: 'GretagMacbeth Eye-One Monitor' };
    if (pid === 0x2003) return { driverId: 'i1disp2', label: 'X-Rite Eye-One Display 2 / LT' };
    if (pid === 0x2005) return { driverId: 'huey', label: 'GretagMacbeth Huey' };
    if (pid === 0x2007) return { driverId: 'munki', label: 'X-Rite ColorMunki Design / Photo' };
  }
  if (vid === 0x085c) {
    if (pid === 0x0a00) return { driverId: 'spydx', label: 'Datacolor SpyderX' };
    if (pid === 0x0a0a) return { driverId: 'spydx2', label: 'Datacolor SpyderX2' };
    if (pid === 0x0a0b) return { driverId: 'spyd2024', label: 'Datacolor Spyder / SpyderPRO (2024)' };
    if (pid === 0x0300) return { driverId: 'spyd3', label: 'Datacolor Spyder 3' };
  }
  if (vid === 0x0670 && pid === 0x0001) return { driverId: 'i1disp1', label: 'Eye-One Display 1 / MonacoOPTIX' };
  if (vid === 0x2457 && pid === 0x4000) return { driverId: 'ex1', label: 'Image Engineering EX1' };
  if (vid === 0x04db && pid === 0x005b) return { driverId: 'hcfr', label: 'Colorimètre HCFR' };
  if ((vid === 0x273f && pid === 0x1001) || (vid === 0x04d8 && pid === 0xf8da)) {
    return { driverId: 'colorhug', label: 'Hughski ColorHug' };
  }
  if (vid === 0x273f && pid === 0x1004) return { driverId: 'colorhug2', label: 'Hughski ColorHug2' };
  return null;
}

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

/** Chrome WebHID transport (i1Display, Huey, ColorHug) */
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
        this.waiters.shift()(bytes);
      } else {
        this.queue.push(bytes);
      }
    };
  }

  async open() {
    if (!this.device.opened) await this.device.open();
    this.device.addEventListener('inputreport', this._onInputReport);
  }

  async close() {
    try {
      this.device.removeEventListener('inputreport', this._onInputReport);
      if (this.device.opened) await this.device.close();
    } catch (_) {}
    this.queue = [];
    while (this.waiters.length > 0) this.waiters.shift()(null);
  }

  async hidWrite(data, _toutSec, reportId = 0) {
    const payload = data instanceof Uint8Array ? data : new Uint8Array(data);
    await this.device.sendReport(reportId || 0, payload);
    return payload.length;
  }

  async hidRead(_maxLen, toutSec = 2.0) {
    if (this.queue.length > 0) return this.queue.shift();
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

/** Chrome WebUSB transport (i1Pro 1/2/3, ColorMunki, SpyderX/X2/3, i1Disp 1/2, DTP94, EX1, HCFR) */
class WebUsbTransport {
  constructor(device) {
    this.device = device;
    this.interfaceNumber = 0;
    this.endpointCount = 0;
  }

  async open() {
    if (!this.device.opened) await this.device.open();
    if (this.device.configuration === null) {
      await this.device.selectConfiguration(1);
    }
    const iface = this.device.configuration.interfaces[0];
    this.interfaceNumber = iface ? iface.interfaceNumber : 0;
    this.endpointCount = iface?.alternate?.endpoints?.length || 0;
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
    try { await this.device.clearHalt(dir, ep & 0x0f); } catch (_) {}
    return 0;
  }
}

/** Chrome Web Serial transport (JETI specbos/spectraval, Klein K10-A, Spectrolino, DTP92) */
class WebSerialTransport {
  constructor(port) {
    this.port = port;
    this.isOpen = false;
    this.currentKey = '';
    this.reader = null;
    this.readLoopPromise = null;
    this.rxBuffer = [];
    this.rxNotify = [];
  }

  async serialConfigure(baudRate = 9600, dataBits = 8, stopBits = 1, parityCode = 0, flowCtrl = 0) {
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

  _startReadLoop() {
    if (!this.port.readable) return;
    this.reader = this.port.readable.getReader();
    const reader = this.reader;
    this.readLoopPromise = (async () => {
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          if (value && value.length > 0) {
            for (let i = 0; i < value.length; i++) this.rxBuffer.push(value[i]);
            const waiters = this.rxNotify.splice(0);
            waiters.forEach((fn) => fn());
          }
        }
      } catch (_) {
        // Stream cancelled on close or baud switch
      } finally {
        try { reader.releaseLock(); } catch (_) {}
      }
    })();
  }

  async _closePortOnly() {
    if (!this.isOpen) return;
    if (this.reader) {
      try { await this.reader.cancel(); } catch (_) {}
      this.reader = null;
    }
    if (this.readLoopPromise) {
      try { await this.readLoopPromise; } catch (_) {}
      this.readLoopPromise = null;
    }
    try { await this.port.close(); } catch (_) {}
    this.isOpen = false;
    this.currentKey = '';
  }

  async close() {
    await this._closePortOnly();
    this.rxBuffer = [];
    this.rxNotify.splice(0).forEach((fn) => fn());
  }

  async serialFlush() {
    this.rxBuffer = [];
  }

  async serialWrite(data, _toutSec = 2.0) {
    if (!this.isOpen) await this.serialConfigure(9600, 8, 1, 0, 0);
    const writer = this.port.writable.getWriter();
    try {
      await writer.write(data);
      return data.length;
    } finally {
      writer.releaseLock();
    }
  }

  async serialRead(maxLen, tcStr, ntc, toutSec = 2.0) {
    if (!this.isOpen) await this.serialConfigure(9600, 8, 1, 0, 0);
    const deadline = performance.now() + Math.max(50, Math.round((toutSec || 2.0) * 1000));
    const tcCodes = tcStr ? Array.from(tcStr).map((ch) => ch.charCodeAt(0)) : null;
    const out = [];
    let tcHits = 0;

    while (out.length < maxLen) {
      while (this.rxBuffer.length > 0 && out.length < maxLen) {
        const b = this.rxBuffer.shift();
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

      await new Promise((resolve) => {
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
    const bPeak = bLin * 1.15 * Math.exp(-Math.pow((wl - 452) / 16, 2));
    const gPeak = gLin * 0.92 * Math.exp(-Math.pow((wl - 534) / 26, 2));
    const rPeak = rLin * 1.08 * Math.exp(-Math.pow((wl - 626) / 18, 2)) +
                  rLin * 0.18 * Math.exp(-Math.pow((wl - 605) / 30, 2));
    const noise = (Math.random() - 0.5) * 0.004;
    values.push(Math.max(0, (bPeak + gPeak + rPeak) * 180 + noise));
  }
  return { wlShort, wlLong, count, norm: 1.0, values };
}

export class InstrumentManager {
  constructor() {
    this.wasmModule = null;
    this.wasmReady = false;
    this.transport = null;
    this.mode = null; // 'webhid' | 'webusb' | 'webserial' | 'sim-i1pro3' | 'sim-i1d3'
    this.driverId = null;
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
    this.log('ArgyllCMS v3.5.0 WebAssembly 全量驱动引擎已就绪（16 个驱动家族）');
    return this.wasmModule;
  }

  /** Connect any WebHID instrument (i1Display, Huey, ColorHug/2) */
  async connectWebHID(specificFilters = null) {
    if (!('hid' in navigator)) {
      throw new Error('当前浏览器不支持 WebHID API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    await this.disconnect();
    const devices = await navigator.hid.requestDevice({
      filters: specificFilters || WEBHID_FILTERS,
    });
    if (!devices || devices.length === 0) throw new Error('未选择任何 WebHID 测色设备。');

    const device = devices[0];
    const match = resolveDriverFromUsb(device.vendorId, device.productId, 2);
    if (!match) {
      throw new Error(`未识别的 WebHID 设备 (VID:0x${device.vendorId.toString(16)}, PID:0x${device.productId.toString(16)})`);
    }
    this.log(`已授权 WebHID 设备: ${device.productName || match.label} (驱动: ${match.driverId})`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebHidTransport(device);
    await transport.open();
    this.transport = transport;
    mod.webTransport = transport;

    this.log(`正在通过 ArgyllCMS [${match.driverId}] 驱动初始化握手与 EEPROM 校准数据...`);
    const rc = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [match.driverId, device.vendorId, device.productId, 2, 1, 0],
      { async: true }
    );
    if (rc !== 0) {
      const err = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${match.driverId} 初始化失败 (code=${rc})`);
    }

    return this._finalizeConnected('webhid', match.driverId, device.productName || match.label, 'WebHID');
  }

  /** Connect any WebUSB instrument (i1Pro 1/2/3, ColorMunki, SpyderX/X2/2024/3, i1Disp 1/2, DTP94, EX1, HCFR) */
  async connectWebUSB(specificFilters = null, highRes = false) {
    if (!('usb' in navigator)) {
      throw new Error('当前浏览器不支持 WebUSB API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    await this.disconnect();
    const device = await navigator.usb.requestDevice({
      filters: specificFilters || WEBUSB_FILTERS,
    });
    if (!device) throw new Error('未选择任何 WebUSB 测色设备。');

    const mod = await this.ensureWasmLoaded();
    const transport = new WebUsbTransport(device);
    await transport.open();
    const match = resolveDriverFromUsb(device.vendorId, device.productId, transport.endpointCount);
    if (!match) {
      await transport.close();
      throw new Error(`未识别的 WebUSB 设备 (VID:0x${device.vendorId.toString(16)}, PID:0x${device.productId.toString(16)})`);
    }

    this.log(`已授权 WebUSB 设备: ${device.productName || match.label} (驱动: ${match.driverId}, 端点数: ${transport.endpointCount})`);
    this.transport = transport;
    mod.webTransport = transport;

    this.log(`正在通过 ArgyllCMS [${match.driverId}] 驱动初始化硬件与校准表...`);
    const rc = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [match.driverId, device.vendorId, device.productId, transport.endpointCount || 5, 0, highRes ? 1 : 0],
      { async: true }
    );
    if (rc !== 0) {
      const err = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${match.driverId} 初始化失败 (code=${rc})`);
    }

    return this._finalizeConnected('webusb', match.driverId, device.productName || match.label, 'WebUSB');
  }

  /** Connect any Web Serial instrument (JETI specbos/spectraval, Klein K10-A, Spectrolino, DTP92) */
  async connectWebSerial(driverId = 'specbos') {
    if (!('serial' in navigator)) {
      throw new Error('当前浏览器不支持 Web Serial API，请使用桌面版 Chrome 或 Edge (HTTPS 环境)。');
    }
    await this.disconnect();
    const port = await navigator.serial.requestPort();
    if (!port) throw new Error('未选择任何串口设备。');

    const serialMeta = SERIAL_DRIVERS.find((d) => d.id === driverId) || { id: driverId, label: driverId };
    this.log(`已授权 Web Serial 端口，准备以 [${serialMeta.label}] 协议握手...`);

    const mod = await this.ensureWasmLoaded();
    const transport = new WebSerialTransport(port);
    this.transport = transport;
    mod.webTransport = transport;

    const rc = await mod.ccall(
      'argyll_open_instrument',
      'number',
      ['string', 'number', 'number', 'number', 'number', 'number'],
      [driverId, 0, 0, 0, 2, 0],
      { async: true }
    );
    if (rc !== 0) {
      const err = mod.ccall('argyll_get_last_error', 'string', [], []);
      await this.disconnect();
      throw new Error(err || `${driverId} 串口握手失败 (code=${rc})`);
    }

    return this._finalizeConnected('webserial', driverId, serialMeta.label, 'Web Serial');
  }

  _finalizeConnected(mode, driverId, fallbackName, protoLabel) {
    const infoStr = this.wasmModule.ccall('argyll_get_info', 'string', [], []);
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
    this.log(`连接成功: ${this.info.name} (S/N: ${this.info.serial}, 光谱: ${this.info.hasSpectral ? '支持' : '无'})`);
    return this.info;
  }

  /** Convenience shortcuts */
  async connectI1Display() {
    return this.connectWebHID([{ vendorId: 0x0765, productId: 0x5020 }]);
  }

  async connectI1Pro3(highRes = false) {
    return this.connectWebUSB([{ vendorId: 0x0765, productId: 0x6009 }], highRes);
  }

  /** Connect simulated instrument */
  async connectSimulator(kind = 'sim-i1pro3') {
    await this.disconnect();
    try { await this.ensureWasmLoaded(); } catch (_) {}

    const isSpec = kind === 'sim-i1pro3';
    this.mode = kind;
    this.driverId = kind;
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
    this.log('正在执行仪器暗电流/零点校准...');
    const rc = await this.wasmModule.ccall('argyll_calibrate_dark', 'number', [], [], { async: true });
    if (rc !== 0) {
      const err = this.wasmModule.ccall('argyll_get_last_error', 'string', [], []);
      throw new Error(err || `校准失败 (code=${rc})`);
    }
    this.info.needsCalibration = false;
    this.log('仪器校准完成');
  }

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
    if (!parsed.ok) throw new Error(parsed.error || '测量失败');
    return parsed;
  }

  async disconnect() {
    if (this.wasmModule && this.wasmReady && !this.info?.isSimulated) {
      try { this.wasmModule.ccall('argyll_close', null, [], []); } catch (_) {}
      this.wasmModule.webTransport = null;
    }
    if (this.transport) {
      await this.transport.close();
      this.transport = null;
    }
    this.mode = null;
    this.driverId = null;
    this.info = null;
  }
}
