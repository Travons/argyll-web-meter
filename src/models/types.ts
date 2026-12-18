/**
 * [Model Layer] Core Domain Types for Argyll Web Meter
 */

export type RgbTuple = [number, number, number];
export type XyzTuple = [number, number, number];
export type XyPoint = [number, number];

export type ColorSpaceId = 'srgb' | 'p3' | 'adobeRgb' | 'rec2020';
export type GammaMode = 'srgb' | '2.2' | '2.4' | '2.6';
export type PatchSizeMode = '380' | '520' | 'full';
export type AppViewTab = 'connect' | 'sequence' | 'live' | 'report';
export type ModalTab = 'catalog' | 'guide';

export interface ColorSpaceDefinition {
  id: ColorSpaceId;
  name: string;
  primaries: {
    r: XyPoint;
    g: XyPoint;
    b: XyPoint;
  };
  white: XyPoint;
  whiteXYZ: XyzTuple;
}

export interface XyY {
  x: number;
  y: number;
  Y: number;
}

export interface LabColor {
  L: number;
  a: number;
  b: number;
}

export interface SpectralData {
  wlShort: number;
  wlLong: number;
  count: number;
  norm: number;
  values: number[];
}

export interface ColorPatch {
  name: string;
  rgb: RgbTuple;
  hex: string;
  group: string;
}

export interface SequencePreset {
  id: string;
  name: string;
  description: string;
  patches: Array<{ name: string; rgb: RgbTuple; group: string }>;
}

export interface MeasurementSettings {
  colorSpace: ColorSpaceId;
  gammaMode: GammaMode;
  settleMs: number;
  patchSize: PatchSizeMode;
  displayName: string;
}

export type InstrumentConnectionMode =
  | 'webhid'
  | 'webusb'
  | 'webserial'
  | 'sim-i1pro3'
  | 'sim-i1d3'
  | null;

export interface InstrumentInfo {
  name: string;
  family: string;
  serial: string;
  hasSpectral: boolean;
  needsCalibration: boolean;
  isSimulated: boolean;
}

export interface LogEntry {
  id: number;
  time: string;
  level: 'info' | 'warn' | 'err';
  msg: string;
}

export type BrowserProtocol = 'WebHID' | 'WebUSB' | 'Web Serial';

export interface CatalogEntry {
  brand: string;
  models: string;
  kind: string;
  proto: BrowserProtocol;
  vidPid: string;
  spectral: boolean;
  note: string;
}

export interface SerialDriverOption {
  id: string;
  label: string;
  hasSpectral: boolean;
}

export interface UsbDeviceFilter {
  vendorId: number;
  productId: number;
}

export interface RawMeasurement {
  ok: boolean;
  X: number;
  Y: number;
  Z: number;
  spectrum?: SpectralData;
  error?: string;
}

export interface EvaluatedPatch {
  name: string;
  rgb: RgbTuple;
  hex: string;
  measuredHex: string;
  targetXYZ: XyzTuple;
  targetLab: LabColor;
  measured: RawMeasurement;
  measuredXyY: XyY;
  measuredLab: LabColor;
  dE2000: number;
}

export interface GamutMetrics {
  coveragePct: number;
  volumePct: number;
}

export interface CctInfo {
  cct: number;
  duv: number;
}

export interface DisplayTypeOption {
  ix: number;
  desc: string;
  isDefault: boolean;
  isRefresh: boolean;
}

export type ToastKind = 'info' | 'success' | 'warn' | 'error';

export interface ToastMessage {
  id: number;
  text: string;
  kind: ToastKind;
}

export interface UvPoint {
  u: number;
  v: number;
}

export interface RgbBalancePoint {
  levelPct: number;
  name: string;
  rPct: number;
  gPct: number;
  bPct: number;
}

export interface LiveReading {
  timestamp: number;
  X: number;
  Y: number;
  Z: number;
  x: number;
  y: number;
  u: number;
  v: number;
  cct: number;
  duv: number;
  rPct: number;
  gPct: number;
  bPct: number;
  dE2000: number;
  luminanceDiff: number;
  measuredHex: string;
  spectrum?: SpectralData;
}

export interface MeasurementReport {
  id: string;
  timestamp: number;
  instrument: InstrumentInfo;
  displayTypeLabel?: string;
  settings: MeasurementSettings & { colorSpaceName: string };
  peakLuminance: number;
  blackLuminance: number;
  contrastRatio: number;
  whitePoint: XyY | null;
  cctInfo: CctInfo | null;
  effectiveGamma: number | null;
  meanDE: number;
  maxDE: number;
  maxDEPatchName: string;
  measuredPrimaries: { r: XyPoint; g: XyPoint; b: XyPoint } | null;
  srgbGamut: GamutMetrics | null;
  p3Gamut: GamutMetrics | null;
  targetGamut?: GamutMetrics | null;
  rgbBalance: RgbBalancePoint[];
  patches: EvaluatedPatch[];
}

/** Emscripten WASM module interface */
export interface ArgyllWasmModule {
  ccall: (
    ident: string,
    returnType: 'number' | 'string' | null,
    argTypes: Array<'number' | 'string'>,
    args: Array<number | string>,
    opts?: { async?: boolean }
  ) => any;
  onArgyllLog?: (level: number, text: string) => void;
  webTransport?: unknown;
}

declare global {
  interface Window {
    createArgyllModule?: (opts: { locateFile: (path: string) => string }) => Promise<ArgyllWasmModule>;
  }
}
