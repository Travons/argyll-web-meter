# Argyll Web Meter

Browser-based display colorimetry and calibration verification tool powered by **ArgyllCMS v3.5.0** compiled to **WebAssembly (Emscripten Asyncify)** + Chrome **WebHID** & **WebUSB**.

## Supported Instruments
- **X-Rite / Calibrite i1Display Series** (`VID 0x0765 / PID 0x5020` via **WebHID**):
  - i1Display Pro, i1Display Pro Plus, ColorMunki Display, i1Display Studio, Calibrite ColorChecker Display / Pro / Plus
- **X-Rite i1Pro 3 & i1Pro 3 Plus** (`VID 0x0765 / PID 0x6009` via **WebUSB**):
  - Emissive spot XYZ + 380–730nm Spectral Power Distribution (SPD) + Dark Calibration
- **Virtual Simulator Mode**:
  - Built-in high-fidelity simulator for testing color sequences, automated measurement, and report export without physical hardware.

## Features
1. **Instrument Connection**: Direct WebHID/WebUSB connection to ArgyllCMS v3.5.0 WASM drivers (`i1d3.c`, `i1pro3.c`, `i1pro3_imp.c`).
2. **Color Sequence Configurator**: Built-in presets (11-step Grayscale + RGBCMY, ColorChecker Classic 24, Quick 10-Patch), custom patch editor, JSON/CSV import & export, configurable target color space (sRGB / Display P3 / Adobe RGB / Rec.2020), EOTF/Gamma, patch size, and settle delay.
3. **Automated Screen Measurement**: Centered or fullscreen patch runner with neutral surround and real-time XYZ / xyY telemetry.
4. **Professional Measurement Report**:
   - Mean / Max CIEDE2000 (ΔE2000), White Point CCT & Δuv, Peak Luminance, Contrast Ratio, sRGB & DCI-P3 Gamut Coverage.
   - Interactive SVG charts: CIE 1931 xy Chromaticity Diagram, Grayscale EOTF/Gamma Curve, ΔE2000 Distribution Bars, and 380–730nm SPD Spectrum.
   - Export to **Print / PDF**, **ArgyllCMS CGATS `.ti3`**, **CSV**, and **JSON**.

## Building the WASM Driver
Requires Emscripten (`emcc`) and the ArgyllCMS v3.5.0 source tree:
```bash
ARGYLL_DIR=/path/to/Argyll bash wasm/build.sh
```

## License
Licensed under **AGPL-3.0** (matching ArgyllCMS v3.5.0). See [LICENSE](./LICENSE).
