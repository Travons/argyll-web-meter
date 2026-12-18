/**
 * [Model Layer] ArgyllCMS v3.5.0 Supported Browser Instruments Catalog & USB Resolver
 */

import type { CatalogEntry, SerialDriverOption, UsbDeviceFilter } from './types';

export const WEBHID_FILTERS: UsbDeviceFilter[] = [
  { vendorId: 0x0765, productId: 0x5020 }, // X-Rite / Calibrite i1Display Pro / Plus / ColorMunki Display
  { vendorId: 0x0971, productId: 0x2005 }, // GretagMacbeth / Pantone Huey
  { vendorId: 0x0765, productId: 0x5001 }, // Lenovo HueyL (W700ds)
  { vendorId: 0x0765, productId: 0x5010 }, // Lenovo HueyL (W530)
  { vendorId: 0x273f, productId: 0x1001 }, // Hughski ColorHug
  { vendorId: 0x273f, productId: 0x1004 }, // Hughski ColorHug2
  { vendorId: 0x04d8, productId: 0xf8da }, // Hughski ColorHug (legacy)
];

export const WEBUSB_FILTERS: UsbDeviceFilter[] = [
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

export const SERIAL_DRIVERS: SerialDriverOption[] = [
  { id: 'specbos', label: 'JETI specbos 1211 / 1201 (FTDI 串口)', hasSpectral: true },
  { id: 'specbos2501', label: 'JETI specbos 2501 (FTDI 串口)', hasSpectral: true },
  { id: 'spectraval', label: 'JETI spectraval 1511 / 1501 (USB/蓝牙串口)', hasSpectral: true },
  { id: 'kleink10', label: 'Klein K10-A / K-10 / K-8 / K-1 (FTDI 串口)', hasSpectral: false },
  { id: 'spectrolino', label: 'GretagMacbeth Spectrolino (RS-232 串口)', hasSpectral: true },
  { id: 'dtp92', label: 'X-Rite DTP92 (RS-232 串口)', hasSpectral: false },
];

export const SUPPORTED_CATALOG: CatalogEntry[] = [
  { brand: 'X-Rite / Calibrite', models: 'i1Display Pro / Pro Plus / Studio、ColorMunki Display、ColorChecker Display (Pro/Plus)', kind: '色度计', proto: 'WebHID', vidPid: '0765:5020', spectral: false, note: '免换驱动，已真机验证' },
  { brand: 'GretagMacbeth / Lenovo', models: 'Huey、Lenovo W 系列笔记本内置 Huey', kind: '色度计', proto: 'WebHID', vidPid: '0971:2005 / 0765:5001,5010', spectral: false, note: '免换驱动' },
  { brand: 'Hughski', models: 'ColorHug、ColorHug2', kind: '色度计', proto: 'WebHID', vidPid: '273F:1001 / 1004', spectral: false, note: '免换驱动' },
  { brand: 'X-Rite', models: 'i1Pro 3、i1Pro 3 Plus（含 EFI ES-3000）', kind: '光谱仪', proto: 'WebUSB', vidPid: '0765:6009', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite / GretagMacbeth', models: 'i1Pro 2 (EFI ES-2000)、Eye-One Pro (Rev A–D)、Eye-One Monitor', kind: '光谱仪', proto: 'WebUSB', vidPid: '0971:2000 / 2001', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite / Calibrite', models: 'ColorMunki Design / Photo、i1Studio、ColorChecker Studio', kind: '光谱仪', proto: 'WebUSB', vidPid: '0971:2007 / 0765:6008', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'Datacolor', models: 'SpyderX、SpyderX2、Spyder & SpyderPRO (2024)', kind: '色度计', proto: 'WebUSB', vidPid: '085C:0A00 / 0A0A / 0A0B', spectral: false, note: '免外部校准文件；Win 需 WinUSB' },
  { brand: 'Datacolor', models: 'Spyder 3', kind: '色度计', proto: 'WebUSB', vidPid: '085C:0300', spectral: false, note: 'Win 需 WinUSB（Spyder 2/4/5 需外部固件）' },
  { brand: 'X-Rite / GretagMacbeth', models: 'Eye-One Display 1 / 2 / LT、ColorMunki Smile、MonacoOPTIX', kind: '色度计', proto: 'WebUSB', vidPid: '0971:2003 / 0670:0001 / 0765:6003', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'X-Rite', models: 'DTP94 (Optix XR / XR2 / Pro)、DTP92Q', kind: '色度计', proto: 'WebUSB', vidPid: '0765:D094 / D092', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'Image Engineering', models: 'EX1 远程光谱辐射计', kind: '光谱仪', proto: 'WebUSB', vidPid: '2457:4000', spectral: true, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'HCFR', models: 'Colorimètre HCFR', kind: '色度计', proto: 'WebUSB', vidPid: '04DB:005B', spectral: false, note: 'Windows 需 WinUSB 驱动' },
  { brand: 'JETI', models: 'specbos 1211 / 1201 / 2501、spectraval 1511 / 1501', kind: '光谱辐射计', proto: 'Web Serial', vidPid: 'FTDI VCP / 蓝牙串口', spectral: true, note: '免换 WinUSB，直接选择串口' },
  { brand: 'Klein Instruments', models: 'K10-A、K-10、K-8、K-1', kind: '色度计', proto: 'Web Serial', vidPid: 'FTDI VCP 串口', spectral: false, note: '免换 WinUSB，直接选择串口' },
  { brand: 'GretagMacbeth', models: 'Spectrolino（发射光模式）', kind: '光谱仪', proto: 'Web Serial', vidPid: 'RS-232 串口', spectral: true, note: '需 USB 转串口线' },
];

export function resolveDriverFromUsb(
  vid: number,
  pid: number,
  nep = 0
): { driverId: string; label: string } | null {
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
    if (pid === 0x2000) {
      return nep >= 5
        ? { driverId: 'i1pro2', label: 'X-Rite i1Pro 2 (EFI ES-2000)' }
        : { driverId: 'i1pro', label: 'GretagMacbeth Eye-One Pro' };
    }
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
