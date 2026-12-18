# Argyll Web Meter

Browser-based display colorimetry and calibration verification tool powered by **ArgyllCMS v3.5.0** compiled to **WebAssembly (Emscripten Asyncify)** + Chrome **WebHID**, **WebUSB**, and **Web Serial**.

## Supported Instruments (16 Driver Families · 30+ Models)

### WebHID (Plug-and-play on Windows/macOS, no driver swap)
- **X-Rite / Calibrite i1Display Series** (`0x0765:0x5020`): i1Display Pro, i1Display Pro Plus, ColorMunki Display, i1Display Studio, Calibrite ColorChecker Display / Pro / Plus *(hardware-verified)*
- **GretagMacbeth / Lenovo Huey** (`0x0971:0x2005`, `0x0765:0x5001/5010`)
- **Hughski ColorHug & ColorHug2** (`0x273F:0x1001/1004`, `0x04D8:0xF8DA`)

### WebUSB (Raw USB endpoints; requires WinUSB via Zadig on Windows)
- **X-Rite i1Pro 3 & i1Pro 3 Plus** (`0x0765:0x6009`) — Spectrophotometer (380–730nm)
- **X-Rite / GretagMacbeth i1Pro 2, Eye-One Pro (Rev A–D), Eye-One Monitor** (`0x0971:0x2000/2001`) — Spectrophotometer (380–730nm)
- **X-Rite / Calibrite ColorMunki Design/Photo, i1Studio, ColorChecker Studio** (`0x0971:0x2007`, `0x0765:0x6008`) — Spectrophotometer (380–730nm)
- **Datacolor SpyderX, SpyderX2, Spyder & SpyderPRO (2024), Spyder 3** (`0x085C:0x0A00/0A0A/0A0B/0300`) — Colorimeter
- **X-Rite Eye-One Display 1 / 2 / LT, ColorMunki Smile, MonacoOPTIX** (`0x0971:0x2003`, `0x0670:0x0001`, `0x0765:0x6003`) — Colorimeter
- **X-Rite DTP94 (Optix XR/XR2/Pro), DTP92Q** (`0x0765:0xD094/D092`) — Colorimeter
- **Image Engineering EX1** (`0x2457:0x4000`) — Spectroradiometer
- **Colorimètre HCFR** (`0x04DB:0x005B`) — Colorimeter

### Web Serial (FTDI Virtual COM / Bluetooth SPP / RS-232, no WinUSB needed)
- **JETI specbos 1211 / 1201 / 2501 & spectraval 1511 / 1501** — Reference Tele-Spectroradiometer (380–730nm)
- **Klein K10-A / K-10 / K-8 / K-1** — Reference High-Speed Colorimeter
- **GretagMacbeth Spectrolino** — Spectrophotometer (emissive mode)
- **X-Rite DTP92 (Serial)** — CRT Colorimeter

## Building the WASM Driver
Requires Emscripten (`emcc`) and the ArgyllCMS v3.5.0 source tree:
```bash
ARGYLL_DIR=/path/to/Argyll bash wasm/build.sh
```

## License
Licensed under **AGPL-3.0** (matching ArgyllCMS v3.5.0). See [LICENSE](./LICENSE).
