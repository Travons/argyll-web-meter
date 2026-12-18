# Argyll Web Meter

Browser-based display colorimetry and calibration verification tool powered by **ArgyllCMS v3.5.0 WebAssembly (Emscripten Asyncify)** + Chrome **WebHID**, **WebUSB**, and **Web Serial**, built with **Vue 3 + TypeScript + Vite** following a strict **MVVM** architecture.

Live App: https://travons.github.io/argyll-web-meter/

## MVVM Architecture

```text
src/
├── models/           # [Model] Pure TypeScript domain models, color science & hardware services
│   ├── types.ts              # Strict domain interfaces
│   ├── colorScience.ts       # CIE XYZ, xyY, Lab, CIEDE2000, CCT/Δuv, gamut coverage, .ti3/CSV export
│   ├── presets.ts            # Standard calibration & verification patch sequences
│   ├── catalog.ts            # 16-family / 30+ supported ArgyllCMS instruments & USB VID/PID resolver
│   └── instrumentService.ts  # WebHID, WebUSB, Web Serial, WASM loader & Hardware Simulator
├── viewmodels/       # [ViewModel] Vue 3 Composition API reactive state, computed & commands
│   ├── useAppViewModel.ts
│   ├── useInstrumentViewModel.ts
│   ├── useSequenceViewModel.ts
│   └── useMeasurementViewModel.ts
├── views/            # [View - Pages] Declarative SFCs bound strictly to ViewModels
│   ├── ConnectView.vue
│   ├── SequenceView.vue
│   └── ReportView.vue
├── components/       # [View - Components & Reactive SVG Charts]
│   ├── AppHeader.vue
│   ├── GuideCatalogModal.vue
│   ├── MeasureOverlay.vue
│   ├── DeltaEChart.vue
│   ├── Cie1931Chart.vue
│   ├── GammaChart.vue
│   └── SpdChart.vue
└── styles/main.css
```

## Supported Instruments (16 Driver Families · 30+ Models)
- **WebHID** (Plug-and-play): X-Rite / Calibrite i1Display Pro / Plus / Studio / ColorChecker Display *(hardware-verified)*, Huey, Hughski ColorHug / ColorHug2
- **WebUSB** (Windows requires WinUSB via Zadig): X-Rite i1Pro 3 / Plus, i1Pro 2 / Eye-One Pro / Monitor, ColorMunki / i1Studio, Datacolor SpyderX / X2 / 2024 / 3, Eye-One Display 1 / 2 / Smile, DTP94 / DTP92Q, Image Engineering EX1, HCFR
- **Web Serial** (FTDI VCP / Bluetooth SPP / RS-232): JETI specbos 1211 / 1201 / 2501, JETI spectraval 1511 / 1501, Klein K10-A / K-10 / K-8 / K-1, GretagMacbeth Spectrolino, X-Rite DTP92

## Development & Build

```bash
npm install
npm run dev        # Local dev server
npm run typecheck  # Strict vue-tsc check
npm run build      # Typecheck + production build to dist/
```

To rebuild the ArgyllCMS v3.5.0 WebAssembly driver (`public/wasm/`):
```bash
ARGYLL_DIR=/path/to/Argyll bash wasm/build.sh
```

## License
Licensed under **AGPL-3.0** (matching ArgyllCMS v3.5.0). See [LICENSE](./LICENSE).
