[简体中文](GUIDE.zh-CN.md) | **English**

# Fanjian Notes: user and developer guide

On your phone, take or choose a photo to see Simplified Chinese at the corresponding positions. The photo and text layer share image coordinates and one zoom and pan transform.

## Local setup

Use Node.js 22.12 or later. Dependencies and official model assets require an initial internet connection; inference needs no account, API key or cloud OCR service.

```powershell
pnpm install
pnpm run assets:ocr
pnpm dev
```

Open `http://localhost:5173`. npm is also supported: `npm install` and `npm run dev`; the predev hook prepares model assets automatically. `npm run assets:ocr` can run preparation explicitly. Prepared resources are reused after checking pinned SHA-256 digests. Downloads try Paddle's official asset host first; if it is unreachable, the published site provides the same digest-verified archives. Photos and recognized text are never included in those requests.

Both npm overrides and pnpm-workspace.yaml pin ONNX Runtime to match the SDK's bundled Worker. A pnpm lockfile is provided. For GitHub Pages and a non-root base path, see [deployment instructions](DEPLOYMENT.en.md).

## Reading workflow

1. Install the offline models on first use, or skip setup and select **Prepare Offline Models** later. The two models and runtime total about 97 MiB. Cancelling keeps completed resources. Network diagnostics and source selection are in the model manager.
2. Capture a page with the system camera or import it from your album. If the camera is unavailable, choose a photo instead. The app corrects orientation, flattens the page when needed, enhances the image and recognizes text. The processing screen shows a preview, progress and a cancel button.
3. Use **看原文** to see the Traditional text on the processed photo and **看简体** to restore the Simplified layer. Tap the page to hide or show tools, double-tap to zoom or reset, pinch to zoom and drag to pan. The frame icon in the top right fits the full page.
4. Open **调整** to rotate the preview by 90° in either direction. Tap **自动** to restore orientation detection. Automatic deskew and enhancement can be toggled independently of a manual direction. Tap **重新识别** to process the original import again. Cancel to return to your previous view. Save the new result separately if you want to keep it.
5. **保存** writes the page, recognition results and view to IndexedDB. Returning to the previous screen does not save changes. Opening an older record may upgrade its alignment data. The home screen lists the four most recently saved pages. Choose **查看全部** to open the full list or confirm a deletion. Deleting a record leaves your album untouched.
6. Use **拍下一张** in the center of the toolbar to photograph the next page. Save the current reading first if you want to keep it. Cancellation and failed imports preserve the current page and view. A successful capture and recognition opens the next page.
7. **导出** indicates whether Simplified text will be included. PNG and JPEG export use the complete processed photo regardless of zoom or pan.

The app accepts images up to 30 MB. PaddleOCR.js recognizes lines in a local worker. OpenCC converts whole lines, then recognition timing and pixel gaps refine character positions. The shelf keeps small previews and loads individual records on demand. If IndexedDB rejects Blob writes, the app stores image bytes in the same database and continues to read existing pages.

| Stage | iPhone and iPad limits | Other devices |
| --- | --- | --- |
| Working image | 2048 px long edge, 3 MP | 2600 px, 6 MP |
| UVDoc | 1440 px, 1.5 MP | 1800 px, 2.4 MP |
| OCR sampling | 1664 px, 1.85 MP | 2000 px, 3.2 MP |

On a recoverable WASM allocation failure, the app terminates the affected worker and runs detection and recognition separately. If only final verification fails, the app keeps the transcript, estimates positions from ink projections and hides uncertain replacements. Reduced-memory mode skips UVDoc and enhancement and may miss small text. Save the reading and reload the app to reset this mode. Close other tabs or crop a dense page in half if memory remains tight. Keep the model cache.

- The interface and SVG / Canvas hints use Adobe's unmodified official Source Han Serif Chinese regional variable font. The approximately 9.9 MiB font is hosted with the app and precached for offline use. Copyright and the SIL OFL 1.1 license are in `public/fonts/OFL.txt`.
- `prefers-color-scheme` follows live system light/dark changes, including the browser theme-color metadata. Theme changes affect the interface without inverting photos or changing chosen annotation colors.
- The iOS icon combines a jade book with outlined Source Han Serif 「書 / 书」 hints. Opaque 180, 167 and 152px PNGs are supplied alongside PWA 192/512px icons, a 1024px master and SVG artwork. The OS applies the outer rounded mask; supplied files are full squares.

## HTTPS, installation and offline use

```powershell
pnpm build
pnpm preview
```

Production preview runs at `http://localhost:4173`. Development mode does not enable the Service Worker; test full offline behavior using a production build. `dist/`, including all of `dist/ocr/`, can be served by a trusted HTTPS static host without a backend. Serve `.mjs` as JavaScript and `.wasm` as `application/wasm`; missing model URLs must not return the home page. Single-threaded WASM does not require COOP / COEP.

For local phone tests on the same Wi-Fi, install [mkcert](https://github.com/FiloSottile/mkcert) and create a certificate containing the computer's current LAN IP. Replace this example address:

```powershell
mkcert -install
New-Item -ItemType Directory -Force .cert
mkcert -key-file .cert/dev-key.pem -cert-file .cert/dev.pem localhost 127.0.0.1 192.168.1.100
pnpm run dev:https
```

Open `https://COMPUTER-IP:5173` on the phone. Install and trust the **public rootCA.pem** from `mkcert -CAROOT` on your test phone. Never transfer rootCA-key.pem or dev-key.pem. iOS also requires enabling full certificate trust in Settings → General → About → Certificate Trust Settings. Android installation varies by vendor. Allow LAN access through the computer's firewall.

If `.cert/dev.pem` and `.cert/dev-key.pem` are absent, HTTPS mode generates a temporary self-signed certificate for quick desktop checks. That does not guarantee usable camera permissions or Service Workers on phones. Use trusted certificates or the deployed HTTPS site.

For installation and offline testing, run `pnpm build` followed by `pnpm run preview:https`, then open `https://COMPUTER-IP:4173`. Keep the same base-path environment variable if testing a project deployment.

1. While online, verify that both models and application files are ready. Check and complete the cache after upgrading.
2. Perform a real recognition, close the page, disconnect and open the same address again. Import another photo and recognize it.
3. Check text comparison, re-recognition, saving and export. Storage belongs to the exact protocol, host and port, so switching addresses does not migrate records.
4. On iPhone Safari, use Share → Add to Home Screen. On supported Android browsers, use the install / home-screen menu.

All OCR, text conversion, coordinate computation, export and reading records remain local. There are no analytics SDKs. Static hosting may retain access logs for application/model requests. Browsers may evict caches under storage pressure; persistent-storage requests can be denied. Check readiness before relying on offline use.

## Project layout

```text
src/camera/             camera capture and permission fallback
src/image-processing/   decoding, resizing, rotation/crop, deskew and analysis Worker
src/ocr/                official SDK adapter, normalization and cache management
src/text-conversion/    whole-line OpenCC, sequence alignment and phrase fallback
src/alignment/          CharacterAlignmentEngine, ink-gap segmentation and geometry/view transforms
src/annotation/         in-place text layout and SVG layer
src/export/             Canvas composition
src/storage/            IndexedDB records
src/ui/                 processing, reader, library, model manager and sheets
src/paths.ts            root/project deployment resource paths
src/sw.ts               application precache and scoped OCR resource routing
tests/unit/             conversion, alignment, geometry, normalization and paths
tests/e2e/              key interactions and real offline OCR
scripts/prepare-ocr.mjs official asset preparation, version checks and digests
public/ocr/             generated runtime/model files, excluded from Git
dist/                   production static deployment
```

## Verified SDK contracts

Implementation was checked against the installed SDK README, TypeScript declarations and actual runtime code, and OpenCC's README and types. No character-level detection API is assumed.

- [Official PaddleOCR browser SDK](https://github.com/PaddlePaddle/PaddleOCR/tree/main/paddleocr-js/packages/core): version 0.4.2 explicitly maps `chinese_cht::PP-OCRv5` to the same official mobile pair as `ch`; it is not a separate Traditional-only model.
- The app calls `PaddleOCR.create({worker:false,...})` inside a dedicated worker, builds an RGBA input with `cv.matFromArray` and calls `predict(mat, params)`. Prediction returns an array of results with line items `{text, poly, score}`. The Mat, engine and worker are released after inference.
- Local model URLs require explicit model names matching `model_name` in each archive's `inference.yml`.
- The runtime and cached assets use ONNX Runtime Web 1.24.3 with single-threaded WASM. Reduced-memory mode runs the same detector and recognizer in separate, sequential workers.
- [OpenCC.js](https://github.com/nk2028/opencc-js) provides the typed `Converter({from:'twp',to:'cn'})` configuration.

## Validation and current limits

```powershell
pnpm run typecheck
pnpm test
pnpm exec playwright install chromium
pnpm build
pnpm run test:e2e
```

Set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to use an existing Chromium / Edge binary. Use `PLAYWRIGHT_PORT` to select a local test port. Tests run genuine OCR on generated images and use prepared local records for touch interactions. See the [test report (Chinese)](../TESTING.md) for completed runs and their limits.

- Positions are estimates from recognition timing, pixel segmentation and source matching, not true character detections. Scores are not calibrated probabilities. Latin text, numbers, whitespace, punctuation, irregular fonts and OCR omissions reduce reliability; unreliable hints are suppressed by default.
- Reflective, obscured, double-page or cluttered inputs can distort during rectification. OCR may misread or split vertical columns. Compare with the source and try again with correction or enhancement off. The reader has no character editor.
- Automatic neural rectification is implemented; manual four-corner editing remains unavailable. There is no live video OCR. See [sources and accuracy boundaries (Chinese)](RECTIFICATION.md).
- The current stable backend is single-threaded WASM. WebGPU is not enabled. Initial SDK/model setup remains substantial and needs real-phone memory and timing measurements.
- A browser may decode an entire highly compressed image before downsizing, so a 30 MB file limit does not eliminate all extreme-image memory peaks.
- Real iPhone / Android camera use, Safari memory limits, system PWA installation and physical offline tests require device verification; desktop touch emulation cannot replace them.

Priorities are original-photo / real-device accuracy and memory evaluation, character detection, vertical column merging / reading order, and manual four-corner correction.
